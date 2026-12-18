export function parseBeatsPerBar(timeSignature?: string): number {
  if (!timeSignature) return 4;
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*\d+$/);
  if (!match) return 4;
  const numerator = Number.parseInt(match[1], 10);
  if (!Number.isFinite(numerator) || numerator < 1) return 4;
  return Math.min(numerator, 12);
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
