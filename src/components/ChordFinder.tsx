import { useMemo, useState } from 'react';
import { GUITAR_CHORDS } from '../data/guitarChords';
import { UKULELE_CHORDS } from '../data/ukuleleChords';
import type { DiagramInstrument } from './ChordDiagram';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { chordDiagramInstrument } from '../lib/userPreferences';

// ─── Chord identification ─────────────────────────────────────────────────────

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Standard tuning: E2 A2 D3 G3 B3 E4
const OPEN_MIDI = [40, 45, 50, 55, 59, 64];

// Standard ukulele tuning: G4 C4 E4 A4 (high-G re-entrant)
const UKE_OPEN_MIDI = [67, 60, 64, 69];

function buildPcLookup(chords: Record<string, number[]>, openMidi: number[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [name, frets] of Object.entries(chords)) {
    const midi = frets
      .map((f, i) => (f === -1 ? null : openMidi[i] + f))
      .filter((m): m is number => m !== null);
    const key = Array.from(new Set(midi.map(m => m % 12)))
      .sort((a, b) => a - b)
      .join(',');
    const list = map.get(key) ?? [];
    list.push(name);
    map.set(key, list);
  }
  return map;
}

// Build reverse lookup: sorted pitch-class signature → chord names from GUITAR_CHORDS.
// This is the same data ChordDiagram uses for the guitar diagram, so results are
// perfectly consistent with what the diagram would show.
const GUITAR_PC_LOOKUP = buildPcLookup(GUITAR_CHORDS, OPEN_MIDI);
const UKULELE_PC_LOOKUP = buildPcLookup(UKULELE_CHORDS, UKE_OPEN_MIDI);

// Interval-based fallback for voicings not in the database, and for piano mode.
// Covers every chord type that ChordDiagram's piano view can render.
const QUALITIES: { suffix: string; intervals: number[] }[] = [
  { suffix: '',      intervals: [0, 4, 7] },
  { suffix: 'm',     intervals: [0, 3, 7] },
  { suffix: '5',     intervals: [0, 7] },
  { suffix: 'sus2',  intervals: [0, 2, 7] },
  { suffix: 'sus4',  intervals: [0, 5, 7] },
  { suffix: '6',     intervals: [0, 4, 7, 9] },
  { suffix: 'm6',    intervals: [0, 3, 7, 9] },
  { suffix: '7',     intervals: [0, 4, 7, 10] },
  { suffix: 'maj7',  intervals: [0, 4, 7, 11] },
  { suffix: 'm7',    intervals: [0, 3, 7, 10] },
  { suffix: 'add9',  intervals: [0, 2, 4, 7] },
  { suffix: 'dim',   intervals: [0, 3, 6] },
  { suffix: 'aug',   intervals: [0, 4, 8] },
  { suffix: 'dim7',  intervals: [0, 3, 6, 9] },
  { suffix: 'm7b5',  intervals: [0, 3, 6, 10] },
  { suffix: '9',     intervals: [0, 2, 4, 7, 10] },
  { suffix: 'maj9',  intervals: [0, 2, 4, 7, 11] },
  { suffix: 'm9',    intervals: [0, 2, 3, 7, 10] },
];

function pcSignature(pcs: Set<number>): string {
  return Array.from(pcs).sort((a, b) => a - b).join(',');
}

/** A chord name and the pitch classes it is made of, to mark notes played outside it. */
interface ChordMatch {
  name: string;
  pcs: Set<number>;
}

function identifyGuitarChords(pcs: Set<number>, bassPC: number): ChordMatch[] {
  if (pcs.size < 2) return [];
  // Primary: exact database match (same source as ChordDiagram). Same notes, so none are extra.
  const dbMatches = GUITAR_PC_LOOKUP.get(pcSignature(pcs)) ?? [];
  if (dbMatches.length > 0) return dbMatches.slice(0, 4).map(name => ({ name, pcs }));
  // Fallback: interval analysis for voicings not in the database
  return identifyByIntervals(pcs, bassPC);
}

function identifyUkuleleChords(pcs: Set<number>, bassPC: number): ChordMatch[] {
  if (pcs.size < 2) return [];
  const dbMatches = UKULELE_PC_LOOKUP.get(pcSignature(pcs)) ?? [];
  if (dbMatches.length > 0) return dbMatches.slice(0, 4).map(name => ({ name, pcs }));
  return identifyByIntervals(pcs, bassPC);
}

function identifyPianoChords(pcs: Set<number>, bassPC: number): ChordMatch[] {
  if (pcs.size < 2) return [];
  return identifyByIntervals(pcs, bassPC);
}

function identifyByIntervals(pcs: Set<number>, bassPC: number): ChordMatch[] {
  const results: { name: string; score: number; pcs: Set<number> }[] = [];
  for (let root = 0; root < 12; root++) {
    for (const q of QUALITIES) {
      const required = q.intervals.map(i => (root + i) % 12);
      if (!required.every(pc => pcs.has(pc))) continue;
      const rootName = NOTE_NAMES[root];
      const isSlash = bassPC !== root;
      const name = isSlash
        ? `${rootName}${q.suffix}/${NOTE_NAMES[bassPC]}`
        : `${rootName}${q.suffix}`;
      const score = (bassPC === root ? 10 : 0) - (pcs.size - q.intervals.length) - (isSlash ? 2 : 0);
      // A slash chord's bass note is part of it too.
      results.push({ name, score, pcs: new Set([...required, bassPC]) });
    }
  }
  results.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  return results
    .filter(r => !seen.has(r.name) && seen.add(r.name))
    .map(({ name, pcs: chordPcs }) => ({ name, pcs: chordPcs }))
    .slice(0, 4);
}

// Notes played that are not part of the identified chord.
const OFF_CHORD = 'var(--chord-finder-off-chord, #e8930c)';
const FINGER = '#5c4fa6';

// ─── Interactive guitar fretboard ─────────────────────────────────────────────

const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'];
const NUM_STRINGS = 6;
const FRETS_SHOWN = 5;
const STR_GAP = 24;
const FRET_H = 28;
const GML = 28;
const GMT = 32;
const GMR = 12;
const GRID_W = (NUM_STRINGS - 1) * STR_GAP;
const SVG_W = GML + GRID_W + GMR;
const SVG_H = GMT + FRETS_SHOWN * FRET_H + 20;

interface GuitarFretboardProps {
  strings: number[]; // -1=muted, 0=open, 1-12=fret
  startFret: number;
  onStringChange: (i: number, fret: number) => void;
  /** Per string: true when the note it sounds is not in the identified chord. */
  offChord: boolean[];
}

function InteractiveGuitarFretboard({ strings, startFret, onStringChange, offChord }: GuitarFretboardProps) {
  const showNut = startFret === 1;
  const cx = (i: number) => GML + i * STR_GAP;
  const dotCy = (f: number) => GMT + (f - startFret + 0.5) * FRET_H;

  function handleFretClick(si: number, fret: number) {
    // Toggle: clicking an active fret goes to open; else place finger
    onStringChange(si, strings[si] === fret ? 0 : fret);
  }

  function handleHeaderClick(si: number) {
    // Cycle: open (0) → muted (-1) → open (0)
    onStringChange(si, strings[si] === -1 ? 0 : -1);
  }

  return (
    <svg
      width={SVG_W}
      height={SVG_H}
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      style={{ display: 'block', userSelect: 'none' }}
    >
      {/* Fret bars */}
      {Array.from({ length: FRETS_SHOWN + 1 }, (_, i) => (
        <line
          key={i}
          x1={GML} y1={GMT + i * FRET_H}
          x2={GML + GRID_W} y2={GMT + i * FRET_H}
          stroke="var(--chord-finder-fret, #555)"
          strokeWidth={i === 0 && showNut ? 4 : 1}
        />
      ))}

      {/* Strings */}
      {Array.from({ length: NUM_STRINGS }, (_, i) => (
        <line
          key={i}
          x1={cx(i)} y1={GMT}
          x2={cx(i)} y2={GMT + FRETS_SHOWN * FRET_H}
          stroke="var(--chord-finder-string, #777)"
          strokeWidth={1}
        />
      ))}

      {/* Fret position label */}
      {!showNut && (
        <text x={GML - 4} y={GMT + FRET_H * 0.5}
          textAnchor="end" dominantBaseline="middle"
          fontSize={10} fill="var(--muted)" fontFamily="sans-serif">
          {startFret}fr
        </text>
      )}

      {/* Clickable header areas */}
      {Array.from({ length: NUM_STRINGS }, (_, i) => (
        <rect key={i}
          x={cx(i) - STR_GAP / 2} y={0}
          width={STR_GAP} height={GMT}
          fill="transparent" style={{ cursor: 'pointer' }}
          onClick={() => handleHeaderClick(i)}
        />
      ))}

      {/* X / O string indicators */}
      {strings.map((fret, i) => {
        if (fret === -1) return (
          <text key={i} x={cx(i)} y={GMT - 10}
            textAnchor="middle" dominantBaseline="middle"
            fontSize={13} fill="#c0392b" fontWeight="bold" fontFamily="sans-serif"
            style={{ cursor: 'pointer', pointerEvents: 'none' }}>
            ✕
          </text>
        );
        return (
          <circle key={i} cx={cx(i)} cy={GMT - 10} r={5}
            fill="none" stroke={fret === 0 && offChord[i] ? OFF_CHORD : 'var(--chord-finder-open, #777)'}
            strokeWidth={fret === 0 && offChord[i] ? 2.5 : 1.5}
            style={{ cursor: 'pointer', pointerEvents: 'none' }}
          />
        );
      })}

      {/* Clickable fret cells */}
      {Array.from({ length: NUM_STRINGS }, (_, si) =>
        Array.from({ length: FRETS_SHOWN }, (_, fi) => {
          const fret = startFret + fi;
          const active = strings[si] === fret;
          return (
            <rect key={`${si}-${fi}`}
              x={cx(si) - STR_GAP / 2} y={GMT + fi * FRET_H}
              width={STR_GAP} height={FRET_H}
              fill={active ? 'rgba(92,79,166,0.12)' : 'transparent'}
              style={{ cursor: 'pointer' }}
              onClick={() => handleFretClick(si, fret)}
            />
          );
        })
      )}

      {/* Finger dots */}
      {strings.map((fret, i) => {
        if (fret <= 0) return null;
        if (fret < startFret || fret >= startFret + FRETS_SHOWN) return null;
        return <circle key={i} cx={cx(i)} cy={dotCy(fret)} r={9} fill={offChord[i] ? OFF_CHORD : FINGER} style={{ pointerEvents: 'none' }} />;
      })}

      {/* String labels */}
      {STRING_LABELS.map((label, i) => (
        <text key={i} x={cx(i)} y={GMT + FRETS_SHOWN * FRET_H + 14}
          textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="sans-serif">
          {label}
        </text>
      ))}
    </svg>
  );
}

// ─── Interactive ukulele fretboard ────────────────────────────────────────────

const UKE_STRING_LABELS = ['G', 'C', 'E', 'A'];
const UKE_NUM_STRINGS = 4;
const UKE_GRID_W = (UKE_NUM_STRINGS - 1) * STR_GAP;
const UKE_SVG_W = GML + UKE_GRID_W + GMR;
const UKE_SVG_H = GMT + FRETS_SHOWN * FRET_H + 20;

interface UkuleleFretboardProps {
  strings: number[];
  startFret: number;
  onStringChange: (i: number, fret: number) => void;
  /** Per string: true when the note it sounds is not in the identified chord. */
  offChord: boolean[];
}

function InteractiveUkuleleFretboard({ strings, startFret, onStringChange, offChord }: UkuleleFretboardProps) {
  const showNut = startFret === 1;
  const cx = (i: number) => GML + i * STR_GAP;
  const dotCy = (f: number) => GMT + (f - startFret + 0.5) * FRET_H;

  function handleFretClick(si: number, fret: number) {
    onStringChange(si, strings[si] === fret ? 0 : fret);
  }

  function handleHeaderClick(si: number) {
    onStringChange(si, strings[si] === -1 ? 0 : -1);
  }

  return (
    <svg
      width={UKE_SVG_W}
      height={UKE_SVG_H}
      viewBox={`0 0 ${UKE_SVG_W} ${UKE_SVG_H}`}
      style={{ display: 'block', userSelect: 'none' }}
    >
      {Array.from({ length: FRETS_SHOWN + 1 }, (_, i) => (
        <line
          key={i}
          x1={GML} y1={GMT + i * FRET_H}
          x2={GML + UKE_GRID_W} y2={GMT + i * FRET_H}
          stroke="var(--chord-finder-fret, #555)"
          strokeWidth={i === 0 && showNut ? 4 : 1}
        />
      ))}
      {Array.from({ length: UKE_NUM_STRINGS }, (_, i) => (
        <line
          key={i}
          x1={cx(i)} y1={GMT}
          x2={cx(i)} y2={GMT + FRETS_SHOWN * FRET_H}
          stroke="var(--chord-finder-string, #777)"
          strokeWidth={1}
        />
      ))}
      {!showNut && (
        <text x={GML - 4} y={GMT + FRET_H * 0.5}
          textAnchor="end" dominantBaseline="middle"
          fontSize={10} fill="var(--muted)" fontFamily="sans-serif">
          {startFret}fr
        </text>
      )}
      {Array.from({ length: UKE_NUM_STRINGS }, (_, i) => (
        <rect key={i}
          x={cx(i) - STR_GAP / 2} y={0}
          width={STR_GAP} height={GMT}
          fill="transparent" style={{ cursor: 'pointer' }}
          onClick={() => handleHeaderClick(i)}
        />
      ))}
      {strings.map((fret, i) => {
        if (fret === -1) return (
          <text key={i} x={cx(i)} y={GMT - 10}
            textAnchor="middle" dominantBaseline="middle"
            fontSize={13} fill="#c0392b" fontWeight="bold" fontFamily="sans-serif"
            style={{ cursor: 'pointer', pointerEvents: 'none' }}>
            ✕
          </text>
        );
        return (
          <circle key={i} cx={cx(i)} cy={GMT - 10} r={5}
            fill="none" stroke={fret === 0 && offChord[i] ? OFF_CHORD : 'var(--chord-finder-open, #777)'}
            strokeWidth={fret === 0 && offChord[i] ? 2.5 : 1.5}
            style={{ cursor: 'pointer', pointerEvents: 'none' }}
          />
        );
      })}
      {Array.from({ length: UKE_NUM_STRINGS }, (_, si) =>
        Array.from({ length: FRETS_SHOWN }, (_, fi) => {
          const fret = startFret + fi;
          const active = strings[si] === fret;
          return (
            <rect key={`${si}-${fi}`}
              x={cx(si) - STR_GAP / 2} y={GMT + fi * FRET_H}
              width={STR_GAP} height={FRET_H}
              fill={active ? 'rgba(92,79,166,0.12)' : 'transparent'}
              style={{ cursor: 'pointer' }}
              onClick={() => handleFretClick(si, fret)}
            />
          );
        })
      )}
      {strings.map((fret, i) => {
        if (fret <= 0) return null;
        if (fret < startFret || fret >= startFret + FRETS_SHOWN) return null;
        return <circle key={i} cx={cx(i)} cy={dotCy(fret)} r={9} fill={offChord[i] ? OFF_CHORD : FINGER} style={{ pointerEvents: 'none' }} />;
      })}
      {UKE_STRING_LABELS.map((label, i) => (
        <text key={i} x={cx(i)} y={GMT + FRETS_SHOWN * FRET_H + 14}
          textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="sans-serif">
          {label}
        </text>
      ))}
    </svg>
  );
}

// ─── Interactive piano ────────────────────────────────────────────────────────

const OCTAVES = 2;
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
// Black keys sit on the boundary after this many white keys within the octave.
const BLACK_PCS: { pc: number; wOff: number }[] = [
  { pc: 1, wOff: 1 },
  { pc: 3, wOff: 2 },
  { pc: 6, wOff: 4 },
  { pc: 8, wOff: 5 },
  { pc: 10, wOff: 6 },
];

/** Scientific pitch name, with the keyboard spanning C3–B4 (middle C is the second C). */
function keyLabel(octave: number, pc: number): string {
  return `${NOTE_NAMES[pc]}${octave + 3}`;
}

interface PianoProps {
  /** Pressed keys, as semitones from the lowest C (0 … 12 × OCTAVES − 1). */
  activeKeys: Set<number>;
  onToggle: (key: number) => void;
  /** Pitch classes played that are not in the identified chord. */
  offChordPCs: Set<number>;
}

/** Two octaves from C, so wide voicings like Em9 fit and the lowest key sets the bass.
 *  Laid out in percentages to fill the panel, which is narrow on desktop. */
function InteractivePiano({ activeKeys, onToggle, offChordPCs }: PianoProps) {
  const WKH = 72;
  const BKH = 44;
  const keyColour = (key: number, idle: string) =>
    !activeKeys.has(key) ? idle : offChordPCs.has(key % 12) ? OFF_CHORD : FINGER;
  const whiteCount = 7 * OCTAVES;
  const wkw = 100 / whiteCount;
  const bkw = wkw * 0.62;
  const octaves = Array.from({ length: OCTAVES }, (_, o) => o);

  return (
    <div style={{ position: 'relative', width: '100%', minWidth: whiteCount * 14, height: WKH, userSelect: 'none' }}>
      {octaves.flatMap(o => WHITE_PCS.map((pc, w) => {
        const key = o * 12 + pc;
        return (
          <div key={key}
            style={{
              position: 'absolute',
              left: `${(o * 7 + w) * wkw}%`,
              top: 0,
              width: `calc(${wkw}% - 2px)`,
              marginLeft: 1,
              height: WKH,
              background: keyColour(key, 'var(--chord-finder-white-key, #fff)'),
              border: '1px solid #ccc',
              borderRadius: '0 0 var(--radius-xs) var(--radius-xs)',
              cursor: 'pointer',
            }}
            role="button"
            aria-label={keyLabel(o, pc)}
            aria-pressed={activeKeys.has(key)}
            onClick={() => onToggle(key)}
          />
        );
      }))}
      {octaves.flatMap(o => BLACK_PCS.map(({ pc, wOff }) => {
        const key = o * 12 + pc;
        return (
          <div key={key}
            style={{
              position: 'absolute',
              left: `${(o * 7 + wOff) * wkw - bkw / 2}%`,
              top: 0,
              width: `${bkw}%`,
              height: BKH,
              background: keyColour(key, 'var(--chord-finder-black-key, #222)'),
              borderRadius: '0 0 var(--radius-xs) var(--radius-xs)',
              zIndex: 1,
              cursor: 'pointer',
            }}
            role="button"
            aria-label={keyLabel(o, pc)}
            aria-pressed={activeKeys.has(key)}
            onClick={(e) => { e.stopPropagation(); onToggle(key); }}
          />
        );
      }))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

// All strings open by default — mirrors how a guitar/ukulele actually sits at rest.
const DEFAULT_GUITAR_STRINGS = [0, 0, 0, 0, 0, 0];
const DEFAULT_UKE_STRINGS = [0, 0, 0, 0];

interface ChordFinderProps {
  /** When provided, matched chord names become clickable and call back instead of just displaying. */
  onSelectChord?: (name: string) => void;
}

export default function ChordFinder({ onSelectChord }: ChordFinderProps = {}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Start on the instrument the user picked for chord diagrams (guitar when they chose
  // none); the toggle below still switches freely for this session.
  const [instrument, setInstrument] = useState<DiagramInstrument>(
    () => chordDiagramInstrument(user?.preferences) ?? 'guitar',
  );
  const [guitarStrings, setGuitarStrings] = useState<number[]>([...DEFAULT_GUITAR_STRINGS]);
  const [ukeStrings, setUkeStrings] = useState<number[]>([...DEFAULT_UKE_STRINGS]);
  const [startFret, setStartFret] = useState(1);
  const [ukeStartFret, setUkeStartFret] = useState(1);
  const [activeKeys, setActiveKeys] = useState<Set<number>>(new Set());
  const [hasInteracted, setHasInteracted] = useState(false);

  function handleGuitarStringChange(i: number, fret: number) {
    setHasInteracted(true);
    setGuitarStrings(prev => { const next = [...prev]; next[i] = fret; return next; });
  }

  function handleUkeStringChange(i: number, fret: number) {
    setHasInteracted(true);
    setUkeStrings(prev => { const next = [...prev]; next[i] = fret; return next; });
  }

  function handleToggleKey(key: number) {
    setHasInteracted(true);
    setActiveKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function handleReset() {
    setGuitarStrings([...DEFAULT_GUITAR_STRINGS]);
    setUkeStrings([...DEFAULT_UKE_STRINGS]);
    setStartFret(1);
    setUkeStartFret(1);
    setActiveKeys(new Set());
    setHasInteracted(false);
  }

  function handleInstrumentChange(next: DiagramInstrument) {
    setInstrument(next);
    setHasInteracted(false);
  }

  const guitarMatches = useMemo(() => {
    const sounding = guitarStrings
      .map((fret, i) => fret === -1 ? null : OPEN_MIDI[i] + fret)
      .filter((m): m is number => m !== null);
    if (sounding.length < 2) return [];
    const pcs = new Set(sounding.map(m => m % 12));
    const bassPC = Math.min(...sounding) % 12;
    return identifyGuitarChords(pcs, bassPC);
  }, [guitarStrings]);

  const ukeMatches = useMemo(() => {
    const sounding = ukeStrings
      .map((fret, i) => fret === -1 ? null : UKE_OPEN_MIDI[i] + fret)
      .filter((m): m is number => m !== null);
    if (sounding.length < 2) return [];
    const pcs = new Set(sounding.map(m => m % 12));
    const bassPC = Math.min(...sounding) % 12;
    return identifyUkuleleChords(pcs, bassPC);
  }, [ukeStrings]);

  const pianoMatches = useMemo(() => {
    if (activeKeys.size < 2) return [];
    const pcs = new Set(Array.from(activeKeys, k => k % 12));
    const bassPC = Math.min(...activeKeys) % 12;
    return identifyPianoChords(pcs, bassPC);
  }, [activeKeys]);

  const matches = instrument === 'guitar' ? guitarMatches : instrument === 'ukulele' ? ukeMatches : pianoMatches;
  const primary = matches[0];
  // Notes outside the best match, e.g. an extra F in an otherwise plain C chord. With no
  // match there is nothing to compare against, and the untouched open strings (read as Em7
  // on guitar) aren't the user's chord yet, so nothing is marked then.
  const isOffChord = (pc: number) => hasInteracted && Boolean(primary) && !primary.pcs.has(pc);
  const offStrings = (strs: number[], open: number[]) =>
    strs.map((fret, i) => fret !== -1 && isOffChord((open[i] + fret) % 12));
  const offChordPCs = new Set(Array.from(activeKeys, k => k % 12).filter(isOffChord));
  const hasOffChord = instrument === 'piano'
    ? offChordPCs.size > 0
    : offStrings(instrument === 'guitar' ? guitarStrings : ukeStrings, instrument === 'guitar' ? OPEN_MIDI : UKE_OPEN_MIDI).some(Boolean);
  const soundingCount = instrument === 'guitar'
    ? guitarStrings.filter(f => f !== -1).length
    : instrument === 'ukulele'
      ? ukeStrings.filter(f => f !== -1).length
      : activeKeys.size;
  const hasInput = hasInteracted && soundingCount >= 2;

  const fretboardHint = instrument === 'guitar' || instrument === 'ukulele'
    ? t('chords.fretboardHint')
    : t('chords.pianoHint');

  return (
    <div className="chord-finder">
      <div className="chord-finder-instrument-toggle">
        <button
          className={`instrument-toggle-btn${instrument === 'guitar' ? ' instrument-toggle-btn--active' : ''}`}
          onClick={() => handleInstrumentChange('guitar')}
        >
          {t('chords.guitar')}
        </button>
        <button
          className={`instrument-toggle-btn${instrument === 'ukulele' ? ' instrument-toggle-btn--active' : ''}`}
          onClick={() => handleInstrumentChange('ukulele')}
        >
          {t('chords.ukulele')}
        </button>
        <button
          className={`instrument-toggle-btn${instrument === 'piano' ? ' instrument-toggle-btn--active' : ''}`}
          onClick={() => handleInstrumentChange('piano')}
        >
          {t('chords.piano')}
        </button>
      </div>
      <div className="chord-finder-diagram">
        {instrument === 'guitar' ? (
          <>
            <InteractiveGuitarFretboard
              strings={guitarStrings}
              startFret={startFret}
              onStringChange={handleGuitarStringChange}
              offChord={offStrings(guitarStrings, OPEN_MIDI)}
            />
            <div className="chord-finder-fret-nav">
              <button
                className="chord-finder-nav-btn"
                onClick={() => setStartFret(f => Math.max(1, f - 1))}
                disabled={startFret <= 1}
                aria-label={t('chords.shiftUp')}
              >▲</button>
              <button
                className="chord-finder-nav-btn"
                onClick={() => setStartFret(f => Math.min(12, f + 1))}
                disabled={startFret >= 12}
                aria-label={t('chords.shiftDown')}
              >▼</button>
            </div>
          </>
        ) : instrument === 'ukulele' ? (
          <>
            <InteractiveUkuleleFretboard
              strings={ukeStrings}
              startFret={ukeStartFret}
              onStringChange={handleUkeStringChange}
              offChord={offStrings(ukeStrings, UKE_OPEN_MIDI)}
            />
            <div className="chord-finder-fret-nav">
              <button
                className="chord-finder-nav-btn"
                onClick={() => setUkeStartFret(f => Math.max(1, f - 1))}
                disabled={ukeStartFret <= 1}
                aria-label={t('chords.shiftUp')}
              >▲</button>
              <button
                className="chord-finder-nav-btn"
                onClick={() => setUkeStartFret(f => Math.min(12, f + 1))}
                disabled={ukeStartFret >= 12}
                aria-label={t('chords.shiftDown')}
              >▼</button>
            </div>
          </>
        ) : (
          <InteractivePiano activeKeys={activeKeys} onToggle={handleToggleKey} offChordPCs={offChordPCs} />
        )}
      </div>

      <div className="chord-finder-result-row">
        {matches.length > 0 ? (
          <div className="chord-finder-matches">
            {matches.map(({ name }, i) => {
              const className = `chord-finder-match${i === 0 ? ' chord-finder-match--primary' : ''}`;
              return onSelectChord ? (
                <button
                  key={name}
                  type="button"
                  className={`${className} chord-finder-match--selectable`}
                  onClick={() => onSelectChord(name)}
                  title={t('chords.useChord', { name })}
                >
                  {name}
                </button>
              ) : (
                <span key={name} className={className}>
                  {name}
                </span>
              );
            })}
          </div>
        ) : hasInput ? (
          <span className="chord-finder-no-match">{t('chords.noMatch')}</span>
        ) : (
          <span className="chord-finder-hint">{fretboardHint}</span>
        )}
        {hasInteracted && (
          <button className="chord-finder-reset" onClick={handleReset} aria-label={t('chords.reset')}>
            {t('chords.reset')}
          </button>
        )}
      </div>
      {hasOffChord && (
        <span className="chord-finder-hint">
          <span className="chord-finder-off-chord-swatch" aria-hidden="true" /> {t('chords.notInChord', { chord: primary.name })}
        </span>
      )}
    </div>
  );
}
