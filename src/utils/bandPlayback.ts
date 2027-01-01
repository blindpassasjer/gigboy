import type { OffBeat } from './feel';
import { parseBeatsPerBar } from './metronome';

/**
 * The band's place in a song while the leader's autoscroll runs, shared in a setlist session.
 * It's a time into the song, not a scroll position: screens differ in size and text size, so
 * each works out for itself where that time is on its own chart (see ScrollTimeline).
 * Times (`at`, `downbeatAt`) are on the session's shared clock (see useServerClock).
 */
export interface SessionPlayback {
  songIndex: number;
  /** The song time (s) at `at`; from then on it runs with the clock, if `running`. An `at`
   * still to come (the end of a count-in) means it waits there until then. */
  seconds: number;
  at: number;
  running: boolean;
  /** The leader's scroll time for the whole song (s), saved or not; null: each uses its own. */
  duration: number | null;
  /** When beat one after the count-in falls; null when started without one. Kept afterwards:
   * the metronome counts its bars from it. */
  downbeatAt: number | null;
  countInBeats: number;
  /** The tempo counted in; null for a song without one, which is counted in a beat a second. */
  bpm: number | null;
  beatsPerBar: number;
}

// Time for a count-in to reach every device before its first beat: this, or more for a leader on
// a slow connection, who also has to hear back that it got through.
export const COUNT_IN_LEAD_MS = 700;
const COUNT_IN_LEAD_MAX_MS = 3000;

export function playbackSeconds(playback: SessionPlayback, now: number): number {
  return playback.running ? playback.seconds + Math.max(0, now - playback.at) / 1000 : playback.seconds;
}

function beatMs(bpm: number | null): number {
  return 60000 / (bpm ?? 60);
}

/** The count-in fields for a song counted in from `now` (shared clock) by a leader whose
 * messages take up to `roundTrip` ms there and back. */
export function planCountIn(
  tempo: number | undefined,
  timeSignature: string | undefined,
  now: number,
  roundTrip = 0,
): Pick<SessionPlayback, 'downbeatAt' | 'countInBeats' | 'bpm' | 'beatsPerBar'> {
  // Rounded like the metronome's own beat, so the two stay together.
  const bpm = typeof tempo === 'number' && Number.isFinite(tempo) && Math.round(tempo) > 0 ? Math.round(tempo) : null;
  const beatsPerBar = parseBeatsPerBar(timeSignature);
  const countInBeats = beatsPerBar; // one bar, whatever the tempo
  const leadMs = Math.min(COUNT_IN_LEAD_MAX_MS, Math.max(COUNT_IN_LEAD_MS, roundTrip * 2 + 200));
  return { downbeatAt: now + leadMs + countInBeats * beatMs(bpm), countInBeats, bpm, beatsPerBar };
}

/** When the count-in's first beat falls. */
export function countInStart(playback: Pick<SessionPlayback, 'downbeatAt' | 'countInBeats' | 'bpm'>): number | null {
  return playback.downbeatAt === null ? null : playback.downbeatAt - playback.countInBeats * beatMs(playback.bpm);
}

export interface CountInStep {
  /** Beats counted so far, from 0; -1 just before the first. */
  beat: number;
  /** What to show, counting up: 1 2 3 4 in 4/4; null before the first beat. */
  label: number | null;
  /** How many of the small beats after this beat have passed. */
  offBeats: number;
}

/** Where the count-in is at `now`, with the song's small beats if it has any; null when there's
 * none, or it's over. */
export function countInAt(playback: SessionPlayback, now: number, offBeats: OffBeat[] = []): CountInStep | null {
  const start = countInStart(playback);
  if (start === null || !playback.running || playback.countInBeats <= 0 || now >= playback.downbeatAt!) return null;
  const position = (now - start) / beatMs(playback.bpm);
  const beat = Math.min(playback.countInBeats - 1, Math.floor(position));
  if (beat < 0) return { beat: -1, label: null, offBeats: 0 };
  return {
    beat,
    label: (beat % playback.beatsPerBar) + 1,
    offBeats: offBeats.filter((off) => position - beat >= off.at).length,
  };
}

/**
 * How a song's time maps to places on one screen's chart, in whatever unit `length` is in
 * (px down the chart, or lines). The play position moves at an even pace and stands still at
 * each timed hold; a hold without a time (null) takes none here, the leader stops the clock.
 */
export interface ScrollTimeline {
  speed: number;
  /** In chart order. */
  holds: { at: number; seconds: number | null }[];
}

export function makeTimeline(length: number, duration: number, holds: ScrollTimeline['holds']): ScrollTimeline {
  const held = holds.reduce((sum, hold) => sum + (hold.seconds ?? 0), 0);
  return { speed: Math.max(1e-6, length / Math.max(1, duration - held)), holds };
}

/** The place at `seconds`, and the timed hold it stands at, if any. */
export function placeAt(timeline: ScrollTimeline, seconds: number): { at: number; hold: { index: number; left: number } | null } {
  let left = Math.max(0, seconds);
  let at = 0;
  for (let index = 0; index < timeline.holds.length; index += 1) {
    const hold = timeline.holds[index];
    if (!hold.seconds) continue;
    const reach = (hold.at - at) / timeline.speed;
    if (left < reach) break;
    left -= reach;
    at = hold.at;
    if (left < hold.seconds) return { at, hold: { index, left: hold.seconds - left } };
    left -= hold.seconds;
  }
  return { at: at + left * timeline.speed, hold: null };
}

/** The time at which the play position gets to `at`. */
export function secondsAt(timeline: ScrollTimeline, at: number): number {
  return timeline.holds.reduce(
    (sum, hold) => (hold.at < at ? sum + (hold.seconds ?? 0) : sum),
    Math.max(0, at) / timeline.speed,
  );
}

/** The first hold without a time passed after `from`, up to `to` (seconds). */
export function openHoldBetween(timeline: ScrollTimeline, from: number, to: number): { index: number; seconds: number } | null {
  for (let index = 0; index < timeline.holds.length; index += 1) {
    if (timeline.holds[index].seconds !== null) continue;
    const seconds = secondsAt(timeline, timeline.holds[index].at);
    if (seconds > from && seconds <= to) return { index, seconds };
  }
  return null;
}
