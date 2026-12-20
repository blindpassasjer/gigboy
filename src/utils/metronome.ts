export function parseBeatsPerBar(timeSignature?: string): number {
  if (!timeSignature) return 4;
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*\d+$/);
  if (!match) return 4;
  const numerator = Number.parseInt(match[1], 10);
  if (!Number.isFinite(numerator) || numerator < 1) return 4;
  return Math.min(numerator, 12);
}

export const MIN_BPM = 30;
export const MAX_BPM = 300;

export function clampBpm(value: number): number {
  if (!Number.isFinite(value)) return MIN_BPM;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(value)));
}

/** How loud a beat clicks: 3 = accent, 2 = normal, 1 = soft, 0 = silent. */
export type BeatAccent = 0 | 1 | 2 | 3;

/** Beat one accented, the rest normal. */
export function defaultAccents(beatsPerBar: number): BeatAccent[] {
  return Array.from({ length: beatsPerBar }, (_, i) => (i === 0 ? 3 : 2));
}

/** Tapping a pad steps it down: accent → normal → soft → silent → accent. */
export function nextAccent(accent: BeatAccent): BeatAccent {
  return ((accent + 3) % 4) as BeatAccent;
}

/** Taps further apart than this start a new count. */
export const TAP_RESET_MS = 2500;
const TAPS_KEPT = 6;

/**
 * Adds a tap (a timestamp in ms) to the recent ones and works out the tempo from them.
 * Returns the taps to keep and the tempo, or null until there are two taps to measure.
 */
export function addTap(taps: number[], now: number): { taps: number[]; bpm: number | null } {
  const last = taps[taps.length - 1];
  const kept = last !== undefined && now - last < TAP_RESET_MS ? [...taps, now].slice(-TAPS_KEPT) : [now];
  if (kept.length < 2) return { taps: kept, bpm: null };
  const average = (kept[kept.length - 1] - kept[0]) / (kept.length - 1);
  return { taps: kept, bpm: clampBpm(60000 / average) };
}

/** The classical name for a tempo, shown under the number (the same in every language). */
export function tempoMarking(bpm: number): string {
  if (bpm < 60) return 'Largo';
  if (bpm < 66) return 'Larghetto';
  if (bpm < 76) return 'Adagio';
  if (bpm < 108) return 'Andante';
  if (bpm < 120) return 'Moderato';
  if (bpm < 156) return 'Allegro';
  if (bpm < 176) return 'Vivace';
  if (bpm < 200) return 'Presto';
  return 'Prestissimo';
}

// How long a flash takes to fade (ms), at most, and as a share of the beat at most, so that
// at any tempo the edge goes dark between two beats instead of blurring into a steady glow.
const FLASH_MS = 320;
const DOWNBEAT_FLASH_MS = 400;
const FLASH_SHARE_OF_BEAT = 0.6;
// Above this tempo every beat would flash more than three times a second, the line WCAG 2.3.1
// draws for flashing over a large area; then only beat one of the bar flashes.
export const MAX_FLASH_EVERY_BEAT_BPM = 180;

/**
 * Whether beat `n` of the song (counted from 0) flashes, and for how long (ms). null = no
 * flash on this beat (between the beat ones of a fast song).
 */
export function flashFor(n: number, bpm: number, beatsPerBar: number): { isDownbeat: boolean; durationMs: number } | null {
  const isDownbeat = n % beatsPerBar === 0;
  const fastSong = bpm > MAX_FLASH_EVERY_BEAT_BPM;
  if (fastSong && !isDownbeat) return null;
  // On a fast song beat one has the whole bar to fade in, but still keeps to its own length.
  const gapMs = (60000 / bpm) * (fastSong ? beatsPerBar : 1);
  const longest = isDownbeat ? DOWNBEAT_FLASH_MS : FLASH_MS;
  return { isDownbeat, durationMs: Math.round(Math.min(longest, gapMs * FLASH_SHARE_OF_BEAT)) };
}

/** One step of a tempo badge's pulse: how far into the bar (0–1) and how strong (0 = at rest). */
export interface PulseStep {
  offset: number;
  level: number;
  isDownbeat: boolean;
}

/**
 * One bar of the pulse on a tempo badge, laid out like the Concert Mode edge flash: each beat
 * lights at once on the beat (beat one strongest) and fades over the same time the flash takes
 * (see flashFor), then rests until the next. Above MAX_FLASH_EVERY_BEAT_BPM only beat one
 * lights. Steps come in order, from offset 0 to 1, ready to turn into keyframes.
 */
export function pulseBar(bpm: number, beatsPerBar: number): PulseStep[] {
  const barMs = (60000 / bpm) * beatsPerBar;
  const steps: PulseStep[] = [];
  for (let n = 0; n < beatsPerBar; n += 1) {
    const beat = flashFor(n, bpm, beatsPerBar);
    if (!beat) continue;
    const start = n / beatsPerBar;
    // Held at rest right up to the beat, then lit at once (two steps at the same offset).
    if (start > 0) steps.push({ offset: start, level: 0, isDownbeat: false });
    steps.push({ offset: start, level: beat.isDownbeat ? 1 : 0.6, isDownbeat: beat.isDownbeat });
    steps.push({ offset: Math.min(1, start + beat.durationMs / barMs), level: 0, isDownbeat: beat.isDownbeat });
  }
  if (steps[steps.length - 1].offset < 1) steps.push({ offset: 1, level: 0, isDownbeat: false });
  return steps;
}
