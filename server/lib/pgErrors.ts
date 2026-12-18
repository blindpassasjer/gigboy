const UNIQUE_VIOLATION = '23505';

/**
 * The Postgres SQLSTATE of a failed query, or undefined. Since drizzle-orm 0.44 a failed query
 * throws a DrizzleQueryError whose `cause` is the driver's error (which carries `code`), so this
 * looks down the cause chain rather than only at the error itself.
 */
export function pgErrorCode(err: unknown): string | undefined {
  for (let e = err, depth = 0; typeof e === 'object' && e !== null && depth < 5; depth += 1) {
    const { code, cause } = e as { code?: unknown; cause?: unknown };
    if (typeof code === 'string') return code;
    e = cause;
  }
  return undefined;
}

/** True when a query failed on a unique constraint (e.g. a taken email or username). */
export function isUniqueViolation(err: unknown): boolean {
  return pgErrorCode(err) === UNIQUE_VIOLATION;
}
