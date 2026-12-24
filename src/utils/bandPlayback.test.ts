import { describe, expect, it } from 'vitest';
import {
  COUNT_IN_LEAD_MS, countInAt, countInStart, makeTimeline, openHoldBetween, placeAt, planCountIn, playbackSeconds, secondsAt,
  type SessionPlayback,
} from './bandPlayback';

const playback = (patch: Partial<SessionPlayback> = {}): SessionPlayback => ({
  songIndex: 0, seconds: 0, at: 0, running: true, duration: 100, downbeatAt: null, countInBeats: 0, bpm: null, beatsPerBar: 4, ...patch,
});

describe('playbackSeconds', () => {
  it('runs with the clock, waits for a start still to come, and stands still when paused', () => {
    expect(playbackSeconds(playback({ at: 1000, seconds: 5 }), 3000)).toBe(7);
    expect(playbackSeconds(playback({ at: 1000, seconds: 5 }), 0)).toBe(5);
    expect(playbackSeconds(playback({ at: 1000, seconds: 5, running: false }), 9000)).toBe(5);
  });
});

describe('count-in', () => {
  it('counts one bar at a medium tempo and two on a fast song', () => {
    expect(planCountIn(120, '4/4', 0).countInBeats).toBe(4);
    expect(planCountIn(200, '4/4', 0).countInBeats).toBe(8);
    expect(planCountIn(90, '3/4', 0).countInBeats).toBe(3);
  });

  it('counts up beat by beat and is over on the downbeat', () => {
    const plan = planCountIn(120, '4/4', 1000);
    const p = playback({ ...plan, at: plan.downbeatAt! });
    const start = countInStart(p)!;
    expect(start).toBe(1000 + COUNT_IN_LEAD_MS);
    expect(countInAt(p, start - 1)).toEqual({ beat: -1, label: null });
    expect([0, 500, 1000, 1500].map((ms) => countInAt(p, start + ms)?.label)).toEqual([1, 2, 3, 4]);
    expect(countInAt(p, start + 2000)).toBeNull();
  });

  it('leaves a leader on a slow connection more time to reach the band', () => {
    const start = (roundTrip: number) => countInStart(planCountIn(120, '4/4', 0, roundTrip));
    expect(start(50)).toBe(COUNT_IN_LEAD_MS);
    expect(start(600)).toBe(1400);
    expect(start(60_000)).toBe(3000);
  });

  it('starts again from 1 in each bar', () => {
    const p = playback(planCountIn(240, '4/4', 0));
    expect(countInAt(p, countInStart(p)! + 4 * 250)?.label).toBe(1);
  });

  it('counts down in seconds without a tempo', () => {
    const p = playback(planCountIn(undefined, undefined, 0));
    const start = countInStart(p)!;
    expect([0, 1000, 2000].map((ms) => countInAt(p, start + ms)?.label)).toEqual([3, 2, 1]);
  });
});

describe('timeline', () => {
  // 1000 long in 100 s, 20 of them held at 400: 12.5 a second.
  const timeline = makeTimeline(1000, 100, [{ at: 400, seconds: 20 }, { at: 600, seconds: null }]);

  it('moves evenly, stands still at a timed hold, and ends on time', () => {
    expect(placeAt(timeline, 16)).toEqual({ at: 200, hold: null });
    expect(placeAt(timeline, 40)).toEqual({ at: 400, hold: { index: 0, left: 12 } });
    expect(placeAt(timeline, 60).at).toBe(500);
    expect(placeAt(timeline, 100).at).toBe(1000);
  });

  it('holds at the very start too', () => {
    const intro = makeTimeline(100, 20, [{ at: 0, seconds: 10 }]);
    expect(placeAt(intro, 4)).toEqual({ at: 0, hold: { index: 0, left: 6 } });
    expect(placeAt(intro, 15).at).toBe(50);
  });

  it('gives back the time of a place', () => {
    for (const seconds of [0, 10, 31, 55, 99]) {
      expect(secondsAt(timeline, placeAt(timeline, seconds).at)).toBeCloseTo(seconds);
    }
  });

  it('is at the same share of the song on screens of different size', () => {
    const phone = makeTimeline(3000, 100, [{ at: 1200, seconds: 20 }]);
    expect(placeAt(phone, 70).at / 3000).toBeCloseTo(placeAt(timeline, 70).at / 1000);
  });

  it('finds a hold that waits for a tap once, as it is passed', () => {
    expect(openHoldBetween(timeline, 67, 69)).toEqual({ index: 1, seconds: 68 });
    expect(openHoldBetween(timeline, 68, 70)).toBeNull();
  });
});
