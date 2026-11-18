import { Router } from 'express';
import bcrypt from 'bcrypt';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bands, users, sessions, loginCodes } from '../db/schema.js';
import {
  hashSessionToken,
  startSession,
  clearSessionCookie,
  getSessionToken,
  requireAuth,
  revokeOtherSessions,
} from '../middleware/session.js';
import { toPublicUser } from '../lib/user.js';
import { sanitizeUserPreferences } from '../lib/userPreferences.js';
import { isUniqueViolation } from '../lib/pgErrors.js';
import { getBandStorageKeys } from '../lib/storageQuota.js';
import { localStorageAdapter } from '../storage/localStorageAdapter.js';
import { getAuthConfig } from '../lib/authConfig.js';

/**
 * Checks `currentPassword` from a request body against the signed-in user's password. Changing the
 * sign-in email and deleting the account ask for it, so a session someone else got hold of (a
 * shared computer, a stolen cookie) can't lock the owner out or wipe their data. An account without
 * a password (made by passkey or emailed sign-in) has none to confirm, so it passes.
 */
async function passwordMatches(userId: string, currentPassword: unknown): Promise<boolean> {
  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row) return false;
  if (!row.passwordHash) return true;
  if (typeof currentPassword !== 'string' || !currentPassword) return false;
  return bcrypt.compare(currentPassword, row.passwordHash);
}

/** BCP 47 language tag, e.g. 'en', 'nb' or 'pt-BR'. */
const UI_LANGUAGE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

// A valid-looking bcrypt hash of a random string, compared against on the "no such user" login
// path so response timing doesn't reveal whether an email is registered.
const DUMMY_BCRYPT_HASH = '$2b$12$prhAtXV2Zu8T7dLYsqf0Du.LazNI20TWv/eaXn0/gzNSKEQE/AcxK';


const BCRYPT_ROUNDS = 12;

export const authRouter = Router();

/** Which sign-in methods this server offers, so the login screen shows only those. */
authRouter.get('/config', (_req, res) => {
  const { passwords, magicLinks, passkeys } = getAuthConfig();
  res.set('Cache-Control', 'no-store');
  res.json({ passwords, magicLinks, passkeys });
});

authRouter.post('/login', async (req, res) => {
  try {
    if (!getAuthConfig().passwords) {
      res.json({ user: null, error: 'Password sign-in is disabled on this server.' });
      return;
    }

    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string') {
      res.json({ user: null, error: 'Email and password are required.' });
      return;
    }

    const emailLower = email.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.emailLower, emailLower)).limit(1);
    const row = rows[0];

    if (!row?.passwordHash) {
      // No such user, or one without a password: spend comparable time to a real bcrypt check
      // so timing doesn't leak account existence.
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      res.json({ user: null, error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, row.passwordHash);
    if (!valid) {
      res.json({ user: null, error: 'Invalid email or password.' });
      return;
    }

    await startSession(res, row.id);

    res.json({ user: toPublicUser(row), error: null });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

authRouter.post('/logout', async (req, res) => {
  try {
    const token = getSessionToken(req);
    if (token) {
      await db.delete(sessions).where(eq(sessions.token, hashSessionToken(token)));
    }
    clearSessionCookie(res);
    res.json({});
  } catch (err) {
    console.error('Logout failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

authRouter.get('/me', async (req, res) => {
  try {
    if (!req.userId) {
      res.json({ user: null });
      return;
    }
    const rows = await db.select().from(users).where(eq(users.id, req.userId)).limit(1);
    const row = rows[0];
    res.json({ user: row ? toPublicUser(row) : null });
  } catch (err) {
    console.error('Me lookup failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  try {
    const { email, username, avatar, fullName, language, preferences, currentPassword } = (req.body ?? {}) as Record<string, unknown>;
    const updates: Partial<typeof users.$inferInsert> = {};

    if (email !== undefined) {
      if (typeof email !== 'string' || !email.includes('@')) {
        res.json({ user: null, error: 'A valid email is required.' });
        return;
      }
      const [current] = await db.select({ email: users.email }).from(users).where(eq(users.id, req.userId!)).limit(1);
      if (current && current.email !== email.trim() && !(await passwordMatches(req.userId!, currentPassword))) {
        res.json({ user: null, error: 'Enter your current password to change your email.' });
        return;
      }
      updates.email = email.trim();
      updates.emailLower = email.trim().toLowerCase();
    }

    if (username !== undefined) {
      if (typeof username !== 'string' || username.trim().length < 2) {
        res.json({ user: null, error: 'Username must be at least 2 characters.' });
        return;
      }
      updates.username = username.trim();
    }

    if (avatar !== undefined) {
      if (typeof avatar !== 'string' || avatar.length === 0 || avatar.length > 8) {
        res.json({ user: null, error: 'Invalid avatar selection.' });
        return;
      }
      updates.avatar = avatar;
    }

    if (fullName !== undefined) {
      const trimmed = typeof fullName === 'string' ? fullName.trim() : '';
      if (!trimmed) {
        res.json({ user: null, error: 'Full name is required.' });
        return;
      }
      if (trimmed.length > 80) {
        res.json({ user: null, error: 'Full name must be 80 characters or fewer.' });
        return;
      }
      updates.fullName = trimmed;
    }

    if (language !== undefined) {
      // The translations live in the client, so only check the shape of the code here.
      // null clears the preference (the app then follows the browser language).
      if (language !== null && (typeof language !== 'string' || !UI_LANGUAGE_PATTERN.test(language))) {
        res.json({ user: null, error: 'Invalid language.' });
        return;
      }
      updates.language = language;
    }

    if (preferences !== undefined) {
      // A partial update: merged into the stored preferences. Every given key must be valid.
      const given = preferences && typeof preferences === 'object' && !Array.isArray(preferences)
        ? Object.keys(preferences)
        : null;
      const valid = sanitizeUserPreferences(preferences);
      if (!given || given.length === 0 || given.some((key) => !(key in valid))) {
        res.json({ user: null, error: 'Invalid preferences.' });
        return;
      }
      const [current] = await db.select({ preferences: users.preferences }).from(users).where(eq(users.id, req.userId!)).limit(1);
      updates.preferences = { ...sanitizeUserPreferences(current?.preferences), ...valid };
    }

    if (Object.keys(updates).length === 0) {
      res.json({ user: null, error: 'No changes provided.' });
      return;
    }

    const [row] = await db.update(users).set(updates).where(eq(users.id, req.userId!)).returning();
    if (updates.email) {
      // A pending sign-in email went to the old address; it shouldn't outlive the change.
      await db.delete(loginCodes).where(eq(loginCodes.userId, req.userId!));
    }
    res.json({ user: row ? toPublicUser(row) : null, error: null });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.json({ user: null, error: 'An account with this email or username already exists.' });
      return;
    }
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

authRouter.post('/password', requireAuth, async (req, res) => {
  try {
    if (!getAuthConfig().passwords) {
      res.status(403).json({ error: 'Passwords are disabled on this server.' });
      return;
    }

    const { currentPassword, newPassword } = (req.body ?? {}) as Record<string, unknown>;

    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      res.json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const rows = await db.select().from(users).where(eq(users.id, req.userId!)).limit(1);
    const row = rows[0];
    if (!row) {
      res.json({ error: 'Account not found.' });
      return;
    }

    // An account without a password (made by passkey or emailed sign-in) can set one directly.
    if (row.passwordHash) {
      if (typeof currentPassword !== 'string' || !currentPassword) {
        res.json({ error: 'Current password is required.' });
        return;
      }
      const valid = await bcrypt.compare(currentPassword, row.passwordHash);
      if (!valid) {
        res.json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await db.update(users).set({ passwordHash }).where(eq(users.id, req.userId!));
    // Invalidate every other session for this user so a leaked/stolen one can't survive the change.
    await revokeOtherSessions(req.userId!, getSessionToken(req));
    res.json({ error: null });
  } catch (err) {
    console.error('Password update failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

authRouter.delete('/me', requireAuth, async (req, res) => {
  try {
    const { currentPassword } = (req.body ?? {}) as Record<string, unknown>;
    if (!(await passwordMatches(req.userId!, currentPassword))) {
      res.json({ error: 'Enter your current password to delete your account.' });
      return;
    }
    const [me] = await db.select({ role: users.role }).from(users).where(eq(users.id, req.userId!)).limit(1);
    if (me?.role === 'admin') {
      const [otherAdmin] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), ne(users.id, req.userId!)))
        .limit(1);
      if (!otherAdmin) {
        res.json({ error: 'You are the only admin. Make someone else an admin before deleting your account.' });
        return;
      }
    }
    // Bands this user owns are deleted with the account (database cascade), but their files on disk
    // aren't, so remove those first, as the admin's delete-user does.
    const owned = await db.select({ id: bands.id }).from(bands).where(eq(bands.ownerId, req.userId!));
    const keys = (await Promise.all(owned.map((band) => getBandStorageKeys(band.id)))).flat();
    await Promise.all(keys.map((key) => localStorageAdapter.delete(key)));

    await db.delete(users).where(eq(users.id, req.userId!));
    clearSessionCookie(res);
    res.json({ error: null });
  } catch (err) {
    console.error('Account deletion failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
