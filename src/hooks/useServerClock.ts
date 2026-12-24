import { useEffect, useState } from 'react';
import { clockOffset, type ClockReading } from '../utils/clockSync';
import { isDemoMode } from '../lib/demo/demoMode';

// Questions per measurement. On mobile data trips vary a lot (the radio waking up, a busy
// cell), so ask several times (see clockOffset for what's made of the answers).
const SAMPLES = 8;
// Enough to go by for a start, while the rest come in.
const FIRST_SAMPLES = 3;
// Measured often at first, to be exact by the first song. After that now and then, as clocks
// drift apart (and a device can sleep).
const RESYNC_MS = [2_000, 5_000, 10_000, 20_000];
const RESYNC_LATER_MS = 60_000;
// The readings of the last few rounds count, not just the latest, so one slow round on a poor
// connection doesn't knock the beat off. Not longer: the clocks drift.
const KEEP_MS = 3 * 60_000;
// Smaller changes than this aren't worth shifting the beat for.
const MIN_CHANGE_MS = 3;
// An answer slower than this says nothing useful, and would hold up the others.
const TIMEOUT_MS = 4_000;

async function readServerClock(): Promise<ClockReading | null> {
  try {
    const sent = performance.now();
    const response = await fetch('/api/time', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const received = performance.now();
    if (!response.ok) return null;
    const { now } = (await response.json()) as { now: number };
    return typeof now === 'number' ? { sent, received, server: now } : null;
  } catch {
    return null; // offline or a blip
  }
}

export interface ServerClock {
  /** The server's lead over `performance.now()` (ms); null until measured. */
  offset: number | null;
  /** How long a question and its answer take at worst lately (ms). */
  roundTrip: number;
}

/**
 * How far the server's clock (epoch ms) is ahead of this page's `performance.now()`, so
 * that `performance.now() + offset` reads the same on every device. null until measured,
 * and while `enabled` is false. Lets devices share a beat without sending it around.
 * In the demo (no server; its sessions are tabs on one device) the device's own clock is it.
 */
export function useServerClock(enabled: boolean): ServerClock {
  const [offset, setOffset] = useState<number | null>(null);
  const [roundTrip, setRoundTrip] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setOffset(null);
      return;
    }
    if (isDemoMode) {
      setOffset(performance.timeOrigin);
      return;
    }
    let cancelled = false;
    let timer = 0;
    let measuring = false;
    let round = 0;
    let readings: ClockReading[] = [];
    const run = async () => {
      if (measuring) return;
      measuring = true;
      window.clearTimeout(timer);
      const trips: number[] = [];
      for (let i = 0; i < SAMPLES && !cancelled; i += 1) {
        const reading = await readServerClock();
        if (cancelled) return;
        if (!reading) continue;
        trips.push(reading.received - reading.sent);
        readings = [...readings.filter((r) => reading.received - r.received < KEEP_MS), reading];
        const best = clockOffset(readings);
        if (best !== null && (readings.length >= FIRST_SAMPLES || i === SAMPLES - 1)) {
          setOffset((current) => (current === null || Math.abs(current - best) >= MIN_CHANGE_MS ? best : current));
        }
      }
      if (trips.length > 0) setRoundTrip(Math.round(Math.max(...trips)));
      measuring = false;
      timer = window.setTimeout(run, RESYNC_MS[round] ?? RESYNC_LATER_MS);
      round += 1;
    };
    // Back from the background (or a locked screen): the clocks may have moved apart, so
    // the readings from before don't count.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      readings = [];
      round = 0;
      void run();
    };
    void run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  return { offset, roundTrip };
}
