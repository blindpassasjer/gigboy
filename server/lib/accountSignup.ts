import bcrypt from 'bcrypt';

const BCRYPT_ROUNDS = 12;

/** A validated account-creation request, ready to insert into `users`. */
export interface SignupValues {
  email: string;
  emailLower: string;
  username: string;
  passwordHash: string;
  fullName: string | null;
}

/**
 * Validates the account fields of an invite-accept body (server invites and band invites share
 * this). `pinnedEmail` wins over any email in the body. Returns an error message for the form, or
 * the values to insert, with the password already hashed.
 */
export async function validateSignup(
  body: unknown,
  pinnedEmail: string | null,
): Promise<{ error: string; values?: never } | { error?: never; values: SignupValues }> {
  const { username, password, fullName, email: bodyEmail } = (body ?? {}) as Record<string, unknown>;

  if (typeof password !== 'string' || password.length < 8) {
    return { error: 'Password must be at least 8 characters.' };
  }
  if (typeof username !== 'string' || username.trim().length < 2) {
    return { error: 'Username must be at least 2 characters.' };
  }

  // The invite may or may not have an email pinned to it. When it does, that value wins and any
  // email in the body is ignored. When it doesn't, the caller must supply one.
  let email: string;
  if (pinnedEmail) {
    email = pinnedEmail;
  } else {
    if (typeof bodyEmail !== 'string' || !bodyEmail.includes('@')) return { error: 'A valid email is required.' };
    email = bodyEmail;
  }

  return {
    values: {
      email: email.trim(),
      emailLower: email.trim().toLowerCase(),
      username: username.trim(),
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : null,
    },
  };
}

export const DUPLICATE_ACCOUNT_ERROR = 'An account with this email or username already exists.';

const UNIQUE_VIOLATION = '23505';
export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === UNIQUE_VIOLATION;
}
