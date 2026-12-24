import { describe, expect, it } from 'vitest';
import { clockOffset, type ClockReading } from './clockSync';

// The server is 5000 ms ahead; `there` and `back` are the two trips' lengths.
const reading = (sent: number, there: number, back: number): ClockReading => ({
  sent, server: sent + there + 5000, received: sent + there + back,
});

describe('clockOffset', () => {
  it('is unknown without readings', () => {
    expect(clockOffset([])).toBeNull();
  });

  it('is exact when both trips take equally long', () => {
    expect(clockOffset([reading(0, 40, 40)])).toBe(5000);
  });

  it('sees through delays that hit one way at a time', () => {
    // Every single reading is off by 50 ms or more; together they aren't.
    expect(clockOffset([reading(0, 40, 140), reading(500, 160, 40), reading(900, 240, 90)])).toBe(5000);
  });
});
