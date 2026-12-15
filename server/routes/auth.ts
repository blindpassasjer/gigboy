import { Router } from 'express';
import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users, sessions } from '../db/schema.js';
import {
  generateSessionToken,
  sessionExpiry,
  setSessionCookie,
  clearSessionCookie,
  getSessionToken,
  requireAuth,
  revokeOtherSessions,
} from '../middleware/session.js';
import { toPublicUser } from '../lib/user.js';
import { sanitizeUserPreferences } from '../lib/userPreferences.js';

/** BCP 47 language tag, e.g. 'en', 'nb' or 'pt-BR'. */
const UI_LANGUAGE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

// A valid-looking bcrypt hash of a random string, compared against on the "no such user" login
// path so response timing doesn't reveal whether an email is registered.
const DUMMY_BCRYPT_HASH = '$2b$12$prhAtXV2Zu8T7dLYsqf0Du.LazNI20TWv/eaXn0/gzNSKEQE/AcxK';

const UNIQUE_VIOLATION = '23505';
function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === UNIQUE_VIOLATION;
}

const BCRYPT_ROUNDS = 12;

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string') {
      res.json({ user: null, error: 'Email and password are required.' });
      return;
    }

    const emailLower = email.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.emailLower, emailLower)).limit(1);
    const row = rows[0];

    if (!row) {
      // Spend comparable time to a real bcrypt check so timing doesn't leak account existence.
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      res.json({ user: null, error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, row.passwordHash);
    if (!valid) {
      res.json({ user: null, error: 'Invalid email or password.' });
      return;
    }

    const token = generateSessionToken();
    const expiresAt = sessionExpiry();
    await db.insert(sessions).values({ token, userId: row.id, expiresAt });
    setSessionCookie(res, token, expiresAt);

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
      await db.delete(sessions).where(eq(sessions.token, token));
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
    const { email, username, avatar, fullName, language, preferences } = (req.body ?? {}) as Record<string, unknown>;
    const updates: Partial<typeof users.$inferInsert> = {};

    if (email !== undefined) {
      if (typeof email !== 'string' || !email.includes('@')) {
        res.json({ user: null, error: 'A valid email is required.' });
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
    const { currentPassword, newPassword } = (req.body ?? {}) as Record<string, unknown>;

    if (typeof currentPassword !== 'string' || !currentPassword) {
      res.json({ error: 'Current password is required.' });
      return;
    }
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

    const valid = await bcrypt.compare(currentPassword, row.passwordHash);
    if (!valid) {
      res.json({ error: 'Current password is incorrect.' });
      return;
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
    await db.delete(users).where(eq(users.id, req.userId!));
    clearSessionCookie(res);
    res.json({ error: null });
  } catch (err) {
    console.error('Account deletion failed:', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});
