import { describe, expect, it } from 'vitest';
import { sanitizeUserPreferences } from './userPreferences.js';

describe('sanitizeUserPreferences', () => {
  it('keeps a known instrument key and drops anything else', () => {
    expect(sanitizeUserPreferences({ instrumentKey: 'Eb' })).toEqual({ instrumentKey: 'Eb' });
    expect(sanitizeUserPreferences({ instrumentKey: 'A' })).toEqual({});
    expect(sanitizeUserPreferences({ instrumentKey: 2 })).toEqual({});
    expect(sanitizeUserPreferences({ showInstrumentKey: false })).toEqual({ showInstrumentKey: false });
    expect(sanitizeUserPreferences({ showInstrumentKey: 'no' })).toEqual({});
  });
});
