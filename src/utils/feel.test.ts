import { describe, expect, it } from 'vitest';
import { countHint, offBeatsFor, parseFeel, splitFor } from './feel';

describe('feel', () => {
  it('reads known feels only', () => {
    expect(parseFeel('swing')).toBe('swing');
    expect(parseFeel('waltzy')).toBeUndefined();
    expect(parseFeel(undefined)).toBeUndefined();
  });

  it('puts the small beats where the feel has them', () => {
    expect(offBeatsFor(undefined, '4/4')).toEqual([]);
    expect(offBeatsFor('eighths', '4/4').map((off) => off.at)).toEqual([0.5]);
    expect(offBeatsFor('sixteenths').map((off) => off.label)).toEqual(['e', '&', 'a']);
    expect(offBeatsFor('swing', '4/4')[0].at).toBeCloseTo(2 / 3);
  });

  it('takes the beats of x/8 as eighths already', () => {
    expect(splitFor('eighths', '6/8')).toBe('quarter');
    expect(splitFor('sixteenths', '6/8')).toBe('eighth');
  });

  it('says how it is counted', () => {
    expect(countHint('eighths', '4/4')).toBe('1 & 2 &');
    expect(countHint('sixteenths', '4/4')).toBe('1 e & a');
    expect(countHint('eighths', '6/8')).toBe('1 2 3');
    expect(countHint('sixteenths', '6/8')).toBe('1 & 2 &');
  });
});
