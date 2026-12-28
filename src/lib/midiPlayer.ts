/**
 * Tab playback using real acoustic guitar samples via Tone.Sampler.
 * Samples: https://github.com/nbrosowsky/tonejs-instruments (MIT), self-hosted in /guitar-acoustic/
 */
import { parseTabLines } from '../utils/tabParser';
import { strumNotes, type StrumBar } from '../utils/strumParser';
import { setAudioSessionType } from './webAudio';

type ToneModule = typeof import('tone');

let toneModulePromise: Promise<ToneModule> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let samplerPromise: Promise<any> | null = null;

const BASE_URL = '/guitar-acoustic/';

// Spread of samples covering the full guitar range (E2–D5)
// Keys use Tone.js note format (# for sharps); filenames use "s" suffix (e.g. As2.mp3)
const SAMPLE_URLS: Record<string, string> = {
  D2: 'D2.mp3', 'D#2': 'Ds2.mp3', E2: 'E2.mp3', F2: 'F2.mp3',
  'F#2': 'Fs2.mp3', G2: 'G2.mp3', 'G#2': 'Gs2.mp3',
  A2: 'A2.mp3', 'A#2': 'As2.mp3', B2: 'B2.mp3',
  C3: 'C3.mp3', 'C#3': 'Cs3.mp3', D3: 'D3.mp3', 'D#3': 'Ds3.mp3',
  E3: 'E3.mp3', F3: 'F3.mp3', 'F#3': 'Fs3.mp3', G3: 'G3.mp3', 'G#3': 'Gs3.mp3',
  A3: 'A3.mp3', 'A#3': 'As3.mp3', B3: 'B3.mp3',
  C4: 'C4.mp3', 'C#4': 'Cs4.mp3', D4: 'D4.mp3', 'D#4': 'Ds4.mp3',
  E4: 'E4.mp3', F4: 'F4.mp3', 'F#4': 'Fs4.mp3', G4: 'G4.mp3', 'G#4': 'Gs4.mp3',
  A4: 'A4.mp3', 'A#4': 'As4.mp3', B4: 'B4.mp3',
  C5: 'C5.mp3', 'C#5': 'Cs5.mp3', D5: 'D5.mp3',
};

function getTone(): Promise<ToneModule> {
  if (!toneModulePromise) {
    toneModulePromise = import('tone');
  }
  return toneModulePromise;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getSampler(Tone: ToneModule): Promise<any> {
  if (!samplerPromise) {
    samplerPromise = new Promise((resolve) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const s = new (Tone.Sampler as any)({
        urls: SAMPLE_URLS,
        baseUrl: BASE_URL,
        release: 1.2,
        onload: () => resolve(s),
      }).toDestination();
      s.volume.value = -6;
    });
  }
  return samplerPromise;
}

/**
 * Warm the browser's HTTP cache for the sample files without touching Web Audio.
 * Must NOT construct the Tone.Sampler here: that lazily creates the AudioContext,
 * and Safari/iOS require the context to be created (or at least resumed) from inside
 * a user gesture — see webAudio.ts. The Sampler itself is built lazily in playTab().
 */
export async function preloadSampler(): Promise<void> {
  await Promise.all(
    Object.values(SAMPLE_URLS).map((file) =>
      fetch(`${BASE_URL}${file}`).catch(() => {}),
    ),
  );
}

/**
 * Play a tab block represented as an array of raw tab lines.
 * Must be called from a user gesture (Web Audio requirement).
 *
 * @param tabLines  Lines from inside {start_of_tab}...{end_of_tab}
 * @param bpm       Playback tempo (default 120)
 * @param transposeSemitones  Semitone shift applied to playback (default 0)
 * @returns         Expected total duration in milliseconds, or 0 if nothing to play.
 */
export async function playTab(
  tabLines: string[],
  bpm = 120,
  transposeSemitones = 0,
): Promise<number> {
  const Tone = await getTone();
  // Must resume/create the AudioContext before building the Sampler, so the Sampler's
  // toDestination() call attaches to an already-running context on Safari/iOS instead
  // of lazily creating a new suspended one.
  setAudioSessionType('playback');
  await Tone.start();

  const sampler = await getSampler(Tone);

  const transport = Tone.getTransport();
  transport.stop();
  transport.cancel();
  transport.loop = false;
  transport.bpm.value = bpm;

  const events = parseTabLines(tabLines);
  if (events.length === 0) return 0;

  const stepSeconds = (60 / bpm) / 4;

  events.forEach(({ columnIndex, notes }) => {
    const timeOffset = columnIndex * stepSeconds;
    const freqs = notes.map((midi) =>
      Tone.Frequency(midi + transposeSemitones, 'midi').toFrequency(),
    );
    transport.schedule((t) => {
      freqs.forEach((freq) => {
        sampler.triggerAttackRelease(freq, '2n', t);
      });
    }, timeOffset);
  });

  transport.start();

  const lastColumn = events[events.length - 1].columnIndex;
  // Extra time for note release tail (samples decay ~1.2 s after release)
  return (lastColumn + 2) * stepSeconds * 1000 + 2000;
}

/** Stop any currently playing tab and cancel scheduled events. */
export function stopPlayback(): void {
  if (!toneModulePromise) {
    return;
  }

  void toneModulePromise.then((Tone) => {
    const transport = Tone.getTransport();
    transport.stop();
    transport.cancel();
    transport.loop = false;
  });
}

export interface PlayStrumOptions {
  bars: StrumBar[];
  /** Fret per string, low E → high e (-1 = not played), as in GUITAR_CHORDS. */
  frets: number[];
  bpm?: number;
  beatsPerBar?: number;
  transposeSemitones?: number;
  /** Repeat the whole pattern seamlessly until stopPlayback() is called. */
  loop?: boolean;
  /** Called (audio-synced) as each slot sounds, so the UI can highlight it. */
  onSlot?: (bar: number, slot: number) => void;
}

/** Seconds between the first and last string of one strum, so it sounds raked, not blocked. */
const STRING_STAGGER = 0.014;

/**
 * Play a strumming pattern over one chord voicing. Must be called from a user gesture.
 * Each bar spans `beatsPerBar` beats, divided evenly among that bar's slots.
 * @returns Pattern length in milliseconds (plus a release tail unless looping), or 0 if empty.
 */
export async function playStrum({
  bars,
  frets,
  bpm = 100,
  beatsPerBar = 4,
  transposeSemitones = 0,
  loop = false,
  onSlot,
}: PlayStrumOptions): Promise<number> {
  const Tone = await getTone();
  await Tone.start();
  const sampler = await getSampler(Tone);

  const transport = Tone.getTransport();
  transport.stop();
  transport.cancel();
  transport.bpm.value = bpm;

  const barSeconds = beatsPerBar * (60 / bpm);
  let any = false;

  bars.forEach((bar, barIndex) => {
    const slotSeconds = barSeconds / bar.length;
    bar.forEach((slot, slotIndex) => {
      const at = barIndex * barSeconds + slotIndex * slotSeconds;
      const notes = strumNotes(frets, slot, transposeSemitones);
      if (onSlot) {
        transport.schedule((t) => {
          Tone.getDraw().schedule(() => onSlot(barIndex, slotIndex), t);
        }, at);
      }
      if (!slot.stroke || notes.length === 0) return;
      any = true;
      const velocity = slot.muted ? 0.25 : slot.accent ? 1 : slot.stroke === 'U' ? 0.55 : 0.75;
      const duration = slot.muted ? 0.06 : Math.max(slotSeconds * 2, 0.4);
      transport.schedule((t) => {
        notes.forEach((midi, i) => {
          sampler.triggerAttackRelease(
            Tone.Frequency(midi, 'midi').toFrequency(),
            duration,
            t + i * STRING_STAGGER,
            velocity,
          );
        });
      }, at);
    });
  });

  if (!any) return 0;

  const patternSeconds = bars.length * barSeconds;
  transport.loop = loop;
  if (loop) {
    transport.loopStart = 0;
    transport.loopEnd = patternSeconds;
  }
  transport.start();

  return patternSeconds * 1000 + (loop ? 0 : 1500);
}

let pianoSynth: PolyVoice | null = null;

/** The part of Tone's Sampler and PolySynth that playNotes needs. */
interface PolyVoice {
  releaseAll: () => unknown;
  triggerAttackRelease: (notes: number, duration: number, time: number, velocity: number) => unknown;
}

function getPianoSynth(Tone: ToneModule): PolyVoice {
  pianoSynth ??= new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle8' },
    envelope: { attack: 0.004, decay: 1.4, sustain: 0.04, release: 0.6 },
    volume: -12,
  }).toDestination();
  return pianoSynth;
}

/**
 * Sound one chord: a strum in the given order for strings, all keys together for piano.
 * Must be called from a user gesture (Web Audio requirement).
 */
export async function playNotes(midi: number[], voice: 'strings' | 'piano'): Promise<void> {
  if (midi.length === 0) return;
  setAudioSessionType('playback');
  const Tone = await getTone();
  await Tone.start();
  const instrument: PolyVoice = voice === 'piano' ? getPianoSynth(Tone) : await getSampler(Tone);
  instrument.releaseAll();
  const at = Tone.now() + 0.03;
  midi.forEach((note, i) => {
    instrument.triggerAttackRelease(
      Tone.Frequency(note, 'midi').toFrequency(),
      1.8,
      at + (voice === 'strings' ? i * STRING_STAGGER * 2 : 0),
      0.75,
    );
  });
}
