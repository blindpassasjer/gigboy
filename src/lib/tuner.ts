/**
 * Pitch detection and smoothing for the visual tuner.
 *
 * Everything here works on "midi floats": 69 is A4 (440 Hz), 69.5 is A4 + 50 cents.
 * Working in that log domain lets the smoothing treat a 5-cent wobble the same on a
 * low bass string as on a high ukulele string.
 */

export const NOTE_LABELS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export type TunerInstrument = 'chromatic' | 'guitar' | 'bass' | 'ukulele';

export interface TunerString {
  midi: number;
  label: string;
}

function noteOf(midi: number): TunerString {
  return { midi, label: `${NOTE_LABELS[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}` };
}

/** Open strings, lowest (or, for ukulele, the order they sit on the neck) first. */
export const TUNINGS: Record<TunerInstrument, TunerString[]> = {
  chromatic: [],
  guitar: [40, 45, 50, 55, 59, 64].map(noteOf),
  bass: [28, 33, 38, 43].map(noteOf),
  ukulele: [67, 60, 64, 69].map(noteOf),
};

export const TUNER_INSTRUMENTS: TunerInstrument[] = ['guitar', 'bass', 'ukulele', 'chromatic'];

export interface TuningPreset {
  /** Stable id, also the translation key under tuner.tunings. */
  id: string;
  strings: TunerString[];
}

/** Tunings per instrument; the first one is the default. */
export const TUNING_PRESETS: Record<TunerInstrument, TuningPreset[]> = {
  chromatic: [{ id: 'chromatic', strings: [] }],
  guitar: [
    { id: 'standard', strings: TUNINGS.guitar },
    { id: 'dropD', strings: [38, 45, 50, 55, 59, 64].map(noteOf) },
    { id: 'halfStepDown', strings: [39, 44, 49, 54, 58, 63].map(noteOf) },
    { id: 'fullStepDown', strings: [38, 43, 48, 53, 57, 62].map(noteOf) },
    { id: 'dropC', strings: [36, 43, 48, 53, 57, 62].map(noteOf) },
    { id: 'dadgad', strings: [38, 45, 50, 55, 57, 62].map(noteOf) },
    { id: 'openG', strings: [38, 43, 50, 55, 59, 62].map(noteOf) },
    { id: 'openD', strings: [38, 45, 50, 54, 57, 62].map(noteOf) },
    { id: 'openE', strings: [40, 47, 52, 56, 59, 64].map(noteOf) },
  ],
  bass: [
    { id: 'standard', strings: TUNINGS.bass },
    { id: 'dropD', strings: [26, 33, 38, 43].map(noteOf) },
    { id: 'halfStepDown', strings: [27, 32, 37, 42].map(noteOf) },
    { id: 'fiveString', strings: [23, 28, 33, 38, 43].map(noteOf) },
  ],
  ukulele: [
    { id: 'standard', strings: TUNINGS.ukulele },
    { id: 'lowG', strings: [55, 60, 64, 69].map(noteOf) },
    { id: 'baritone', strings: [50, 55, 59, 64].map(noteOf) },
    { id: 'dTuning', strings: [69, 62, 66, 71].map(noteOf) },
  ],
};

export function findTuning(instrument: TunerInstrument, id: string | null | undefined): TuningPreset {
  const presets = TUNING_PRESETS[instrument];
  return presets.find((preset) => preset.id === id) ?? presets[0];
}

/**
 * Where each string's tuning peg sits on a two-sided headstock, like a real 3+3 guitar
 * head seen from the front: the lower-numbered half of the strings on the left, listed
 * top to bottom (so the lowest string's peg is nearest the nut), the rest on the right.
 */
export function headstockLayout(count: number): { left: number[]; right: number[] } {
  const leftCount = Math.ceil(count / 2);
  const left = Array.from({ length: leftCount }, (_, i) => leftCount - 1 - i);
  const right = Array.from({ length: count - leftCount }, (_, i) => leftCount + i);
  return { left, right };
}

/** The next string after `from` (wrapping round) that isn't tuned yet, or null when all are. */
export function nextUntunedString(count: number, tuned: ReadonlySet<number>, from: number): number | null {
  for (let step = 1; step <= count; step += 1) {
    const index = (from + step) % count;
    if (!tuned.has(index)) return index;
  }
  return null;
}

export function frequencyToMidiFloat(frequency: number): number {
  return 69 + 12 * Math.log2(frequency / 440);
}

export function midiToFrequency(midi: number): number {
  return 440 * (2 ** ((midi - 69) / 12));
}

export function midiLabel(midi: number): { note: string; octave: number } {
  const rounded = Math.round(midi);
  return { note: NOTE_LABELS[((rounded % 12) + 12) % 12], octave: Math.floor(rounded / 12) - 1 };
}

/**
 * Averages each group of `factor` samples. Lets the tuner analyse a longer window
 * (needed for low bass notes) at the same cost as a short one.
 */
export function downsample(buffer: Float32Array, factor: number, out?: Float32Array): Float32Array {
  const length = Math.floor(buffer.length / factor);
  const result = out && out.length === length ? out : new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    let sum = 0;
    for (let j = 0; j < factor; j += 1) sum += buffer[i * factor + j];
    result[i] = sum / factor;
  }
  return result;
}

export interface PitchDetection {
  frequency: number;
  /** 0..1, how periodic the signal is. Noise and chord strums score low. */
  clarity: number;
}

const MIN_FREQUENCY = 30;
const MAX_FREQUENCY = 1500;

/**
 * Autocorrelation pitch detector. Returns null for silence, and the detected
 * frequency with a clarity score otherwise; callers should ignore low-clarity results.
 */
export function detectPitch(buffer: Float32Array, sampleRate: number): PitchDetection | null {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i += 1) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.01) return null;

  // Trim the noisy edges of the window so the correlation is less biased by them.
  let start = 0;
  let end = size - 1;
  const threshold = 0.2;
  for (let i = 0; i < size / 2; i += 1) {
    if (Math.abs(buffer[i]) < threshold) { start = i; break; }
  }
  for (let i = 1; i < size / 2; i += 1) {
    if (Math.abs(buffer[size - i]) < threshold) { end = size - i; break; }
  }

  const clipped = buffer.subarray(start, end);
  const n = clipped.length;
  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / MIN_FREQUENCY));
  if (maxLag < 2) return null;

  const correlations = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) {
    let sum = 0;
    for (let i = 0; i + lag < n; i += 1) sum += clipped[i] * clipped[i + lag];
    correlations[lag] = sum;
  }
  if (correlations[0] <= 0) return null;

  // Skip the initial slope down from lag 0, then take the highest peak after it.
  let dip = 0;
  while (dip + 1 <= maxLag && correlations[dip] > correlations[dip + 1]) dip += 1;
  const minLag = Math.max(dip, Math.floor(sampleRate / MAX_FREQUENCY));
  let peak = -1;
  for (let lag = minLag; lag < maxLag; lag += 1) {
    if (peak < 0 || correlations[lag] > correlations[peak]) peak = lag;
  }
  if (peak <= 0) return null;

  const prev = correlations[peak - 1];
  const center = correlations[peak];
  const next = correlations[peak + 1] ?? center;
  const denominator = 2 * (2 * center - prev - next);
  const shift = denominator !== 0 ? (next - prev) / denominator : 0;
  const period = peak + shift;
  if (period <= 0) return null;

  // Normalise for the shrinking overlap at larger lags so clarity is ~1 for a clean tone.
  const clarity = Math.max(0, Math.min(1, (center / correlations[0]) * (n / (n - peak))));
  return { frequency: sampleRate / period, clarity };
}

export interface PitchSmootherOptions {
  /** Readings kept for the median filter. */
  windowSize?: number;
  /** EMA weight for each new reading (0..1); lower is steadier. */
  alpha?: number;
  /** A jump bigger than this (in semitones) is a new note: snap instead of easing. */
  snapSemitones?: number;
  /** Keep showing the last pitch this long after the signal drops out. */
  holdMs?: number;
}

/**
 * Turns the jittery per-frame detections into a steady reading: a median filter
 * drops one-off spikes (octave jumps, pick attack), then an exponential moving
 * average settles the remaining wobble. Short dropouts keep the last value.
 */
export class PitchSmoother {
  private readonly windowSize: number;
  private readonly alpha: number;
  private readonly snapSemitones: number;
  private readonly holdMs: number;
  private window: number[] = [];
  private value: number | null = null;
  private lastSignalAt = -Infinity;

  constructor(options: PitchSmootherOptions = {}) {
    this.windowSize = options.windowSize ?? 7;
    this.alpha = options.alpha ?? 0.2;
    this.snapSemitones = options.snapSemitones ?? 0.6;
    this.holdMs = options.holdMs ?? 400;
  }

  reset(): void {
    this.window = [];
    this.value = null;
    this.lastSignalAt = -Infinity;
  }

  /** Feed one detection (midi float, or null for no usable signal); returns the smoothed pitch. */
  update(midi: number | null, now: number): number | null {
    if (midi === null || !Number.isFinite(midi)) {
      if (now - this.lastSignalAt > this.holdMs) this.reset();
      return this.value;
    }

    if (now - this.lastSignalAt > this.holdMs) this.window = [];
    this.lastSignalAt = now;
    this.window.push(midi);
    if (this.window.length > this.windowSize) this.window.shift();

    const median = [...this.window].sort((a, b) => a - b)[Math.floor(this.window.length / 2)];
    if (this.value === null || Math.abs(median - this.value) > this.snapSemitones) {
      this.value = median;
    } else {
      this.value += this.alpha * (median - this.value);
    }
    return this.value;
  }
}

export interface InTuneOptions {
  /** Become "in tune" once within this many cents. */
  enterCents?: number;
  /** Stop being "in tune" only once further off than this (hysteresis). */
  exitCents?: number;
  /** How long to stay in tune before the reading counts as tuned. */
  confirmMs?: number;
}

export interface InTuneState {
  inTune: boolean;
  /** In tune and held there for confirmMs. */
  confirmed: boolean;
}

/** In-tune detection with hysteresis, so the green state doesn't flicker at the edge. */
export class InTuneTracker {
  private readonly enterCents: number;
  private readonly exitCents: number;
  private readonly confirmMs: number;
  private inTune = false;
  private since = 0;

  constructor(options: InTuneOptions = {}) {
    this.enterCents = options.enterCents ?? 4;
    this.exitCents = options.exitCents ?? 8;
    this.confirmMs = options.confirmMs ?? 600;
  }

  reset(): void {
    this.inTune = false;
  }

  update(cents: number | null, now: number): InTuneState {
    if (cents === null) {
      this.inTune = false;
    } else if (this.inTune) {
      if (Math.abs(cents) > this.exitCents) this.inTune = false;
    } else if (Math.abs(cents) <= this.enterCents) {
      this.inTune = true;
      this.since = now;
    }
    return { inTune: this.inTune, confirmed: this.inTune && now - this.since >= this.confirmMs };
  }
}

/**
 * Which open string the player is most likely tuning. Sticks with the current string
 * unless another is clearly closer, and gives up when the pitch is far from every string.
 */
export function pickString(
  midi: number,
  strings: TunerString[],
  current: number | null,
  { margin = 0.5, maxDistance = 3.5 }: { margin?: number; maxDistance?: number } = {},
): number | null {
  if (strings.length === 0) return null;
  let best = 0;
  for (let i = 1; i < strings.length; i += 1) {
    if (Math.abs(midi - strings[i].midi) < Math.abs(midi - strings[best].midi)) best = i;
  }
  if (Math.abs(midi - strings[best].midi) > maxDistance) return null;
  if (current !== null && current !== best && strings[current]) {
    const currentDistance = Math.abs(midi - strings[current].midi);
    if (currentDistance <= maxDistance && currentDistance - Math.abs(midi - strings[best].midi) < margin) return current;
  }
  return best;
}
