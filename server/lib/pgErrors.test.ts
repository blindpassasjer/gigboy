import { describe, expect, it } from 'vitest';
import { isUniqueViolation, pgErrorCode } from './pgErrors.js';

describe('pgErrors', () => {
  it('reads the code off a driver error', () => {
    expect(pgErrorCode(Object.assign(new Error('dup'), { code: '23505' }))).toBe('23505');
    expect(isUniqueViolation(Object.assign(new Error('dup'), { code: '23505' }))).toBe(true);
  });

  it('reads it through a wrapping error (drizzle-orm >= 0.44 DrizzleQueryError)', () => {
    const driver = Object.assign(new Error('duplicate key'), { code: '23505' });
    expect(isUniqueViolation(new Error('Failed query', { cause: driver }))).toBe(true);
  });

  it('is false for other errors and non-errors', () => {
    expect(isUniqueViolation(Object.assign(new Error('fk'), { code: '23503' }))).toBe(false);
    expect(isUniqueViolation(new Error('plain'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
  });
});
