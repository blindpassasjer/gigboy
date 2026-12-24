/** One question to the server for its time: when it was asked and answered on this device's
 * clock, and what the server's clock read in between (ms). */
export interface ClockReading {
  sent: number;
  received: number;
  server: number;
}

/**
 * How far the server's clock is ahead of this device's, from several readings.
 *
 * What each reading says is blurred by its trip there and back, and on mobile data one of the
 * two is often held up. So the quickest trip there and the quickest trip back are picked out
 * separately, usually from different readings: what's left is only the difference between the
 * two at their best, not a delay that happened to hit one of them.
 */
export function clockOffset(readings: ClockReading[]): number | null {
  if (readings.length === 0) return null;
  const there = Math.min(...readings.map((r) => r.server - r.sent));
  const back = Math.min(...readings.map((r) => r.received - r.server));
  return (there - back) / 2;
}
