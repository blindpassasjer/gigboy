import { Fragment, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronDown, ChevronUp, Play, X } from 'lucide-react';
import { GUITAR_CHORDS } from '../data/guitarChords';
import { UKULELE_CHORDS } from '../data/ukuleleChords';
import type { DiagramInstrument } from './ChordDiagram';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { chordDiagramInstrument } from '../lib/userPreferences';
import { playNotes, preloadSampler } from '../lib/midiPlayer';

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

/** Unique note names, lowest first. */
function noteNames(midi: number[]): { name: string; pc: number }[] {
  const pcs = new Set([...midi].sort((a, b) => a - b).map(m => m % 12));
  return Array.from(pcs, pc => ({ name: NOTE_NAMES[pc], pc }));
}

// ─── Interactive fretboard (guitar and ukulele) ───────────────────────────────

const FRETS_SHOWN = 5;
const MAX_START_FRET = 12;
const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15]);

type FrettedInstrument = 'guitar' | 'ukulele';

const TUNINGS: Record<FrettedInstrument, number[]> = { guitar: OPEN_MIDI, ukulele: UKE_OPEN_MIDI };

interface FretboardProps {
  openMidi: number[];
  strings: number[]; // -1=muted, 0=open, 1-16=fret
  startFret: number;
  onStringChange: (i: number, fret: number) => void;
  /** Per string: true when the note it sounds is not in the identified chord. */
  offChord: boolean[];
}

/** The neck drawn like the app's chord diagrams: nut at the top, lowest string at the left, a
 *  ring or cross above each open or muted string (tap to switch) and the string names below.
 *  Tap a fret to place or lift a finger; each dot carries the note it sounds. */
function Fretboard({ openMidi, strings, startFret, onStringChange, offChord }: FretboardProps) {
  const { t } = useTranslation();
  const count = openMidi.length;
  const frets = Array.from({ length: FRETS_SHOWN }, (_, i) => startFret + i);
  const openName = (i: number) => NOTE_NAMES[openMidi[i] % 12];

  return (
    <div
      className={`chord-finder-board${startFret === 1 ? ' has-nut' : ''}`}
      style={{ '--strings': count } as CSSProperties}
    >
      {strings.map((fret, i) => {
        const state = fret === -1 ? 'is-muted' : fret === 0 ? 'is-open' : 'is-fretted';
        return (
          <button
            key={`peg-${i}`}
            type="button"
            className={`chord-finder-peg ${state}${fret === 0 && offChord[i] ? ' is-off-chord' : ''}`}
            style={{ gridColumn: i + 2, gridRow: 1 }}
            onClick={() => onStringChange(i, fret === -1 ? 0 : -1)}
            aria-pressed={fret === -1}
            aria-label={t('chords.muteString', { number: count - i, note: openName(i) })}
          >
            {fret === -1 ? <X size={18} strokeWidth={3} aria-hidden="true" /> : <span />}
          </button>
        );
      })}
      {frets.map((fret, row) => (
        <Fragment key={`row-${row}`}>
          <span className="chord-finder-fret-number" style={{ gridRow: row + 2 }} aria-hidden="true">{fret}</span>
          {INLAY_FRETS.has(fret) && (
            <span
              className={`chord-finder-inlay${fret === 12 ? ' is-double' : ''}`}
              style={{ gridRow: row + 2 }}
              aria-hidden="true"
            />
          )}
          {strings.map((active, i) => {
            const pressed = active === fret;
            return (
              <button
                key={i}
                type="button"
                className={`chord-finder-cell${active === -1 ? ' is-muted' : ''}`}
                style={{
                  gridColumn: i + 2,
                  gridRow: row + 2,
                  '--string-width': `${count === 6 ? 3 - Math.floor(i / 2) : 2}px`,
                } as CSSProperties}
                onClick={() => onStringChange(i, pressed ? 0 : fret)}
                aria-pressed={pressed}
                aria-label={t('chords.stringFret', { number: count - i, note: openName(i), fret })}
              >
                {pressed && (
                  <span className={`chord-finder-dot${offChord[i] ? ' is-off-chord' : ''}`}>
                    {NOTE_NAMES[(openMidi[i] + fret) % 12]}
                  </span>
                )}
              </button>
            );
          })}
        </Fragment>
      ))}
      {strings.map((_, i) => (
        <span
          key={`name-${i}`}
          className="chord-finder-string-name"
          style={{ gridColumn: i + 2 }}
          aria-hidden="true"
        >
          {openName(i)}
        </span>
      ))}
    </div>
  );
}

// ─── Interactive piano ────────────────────────────────────────────────────────

const OCTAVES = 2;
/** The lowest key, C3. */
const PIANO_BASE_MIDI = 48;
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
 *  Laid out in percentages to fill the panel. */
function InteractivePiano({ activeKeys, onToggle, offChordPCs }: PianoProps) {
  const whiteWidth = 100 / (7 * OCTAVES);
  const blackWidth = whiteWidth * 0.64;

  function renderKey(octave: number, pc: number, black: boolean, style: CSSProperties) {
    const key = octave * 12 + pc;
    const pressed = activeKeys.has(key);
    return (
      <button
        key={key}
        type="button"
        className={[
          'chord-finder-key',
          black ? 'is-black' : 'is-white',
          pressed ? 'is-pressed' : '',
          pressed && offChordPCs.has(pc) ? 'is-off-chord' : '',
        ].filter(Boolean).join(' ')}
        style={style}
        aria-label={keyLabel(octave, pc)}
        aria-pressed={pressed}
        onClick={() => onToggle(key)}
      >
        {pressed && <span>{NOTE_NAMES[pc]}</span>}
      </button>
    );
  }

  const octaves = Array.from({ length: OCTAVES }, (_, o) => o);
  return (
    <div className="chord-finder-piano">
      {octaves.flatMap(o => WHITE_PCS.map((pc, w) => renderKey(o, pc, false, {
        left: `${(o * 7 + w) * whiteWidth}%`,
        width: `${whiteWidth}%`,
      })))}
      {octaves.flatMap(o => BLACK_PCS.map(({ pc, wOff }) => renderKey(o, pc, true, {
        left: `${(o * 7 + wOff) * whiteWidth - blackWidth / 2}%`,
        width: `${blackWidth}%`,
      })))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

const INSTRUMENTS: DiagramInstrument[] = ['guitar', 'ukulele', 'piano'];

// All strings open by default — mirrors how a guitar/ukulele actually sits at rest.
const openStrings = (): Record<FrettedInstrument, number[]> => ({
  guitar: OPEN_MIDI.map(() => 0),
  ukulele: UKE_OPEN_MIDI.map(() => 0),
});
const FIRST_POSITION: Record<FrettedInstrument, number> = { guitar: 1, ukulele: 1 };
const UNTOUCHED: Record<DiagramInstrument, boolean> = { guitar: false, ukulele: false, piano: false };

interface ChordFinderProps {
  /** When provided, the chord names become buttons that call back with the picked name. */
  onSelectChord?: (name: string) => void;
}

/**
 * Names the chord you put on a neck or keyboard. Laid out like the metronome: a big readout
 * with a round button that plays it, the instrument to tap on, and pill controls underneath.
 */
export default function ChordFinder({ onSelectChord }: ChordFinderProps = {}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Start on the instrument the user picked for chord diagrams (guitar when they chose
  // none); the toggle below still switches freely for this session.
  const [instrument, setInstrument] = useState<DiagramInstrument>(
    () => chordDiagramInstrument(user?.preferences) ?? 'guitar',
  );
  const [strings, setStrings] = useState(openStrings);
  const [startFrets, setStartFrets] = useState(FIRST_POSITION);
  const [activeKeys, setActiveKeys] = useState<Set<number>>(new Set());
  // Until the user plays something, the open strings (Em7 on guitar) aren't their chord yet.
  const [touched, setTouched] = useState(UNTOUCHED);

  const fretted = instrument === 'piano' ? null : instrument;
  const hasInteracted = touched[instrument];

  function handleStringChange(target: FrettedInstrument, i: number, fret: number) {
    // Fetch the guitar samples now, so the first press of play isn't silent while they load.
    if (!touched[target]) void preloadSampler();
    setTouched(prev => ({ ...prev, [target]: true }));
    setStrings(prev => ({ ...prev, [target]: prev[target].map((f, s) => (s === i ? fret : f)) }));
  }

  function shiftFrets(target: FrettedInstrument, by: number) {
    setStartFrets(prev => ({
      ...prev,
      [target]: Math.min(MAX_START_FRET, Math.max(1, prev[target] + by)),
    }));
  }

  function handleToggleKey(key: number) {
    setTouched(prev => ({ ...prev, piano: true }));
    setActiveKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function handleReset() {
    if (fretted) {
      setStrings(prev => ({ ...prev, [fretted]: openStrings()[fretted] }));
      setStartFrets(prev => ({ ...prev, [fretted]: 1 }));
    } else {
      setActiveKeys(new Set());
    }
    setTouched(prev => ({ ...prev, [instrument]: false }));
  }

  /** Sounding notes in string order (low E first), or key order on the piano. */
  const sounding = useMemo(() => {
    if (instrument === 'piano') return Array.from(activeKeys, k => PIANO_BASE_MIDI + k).sort((a, b) => a - b);
    const openMidi = TUNINGS[instrument];
    return strings[instrument].flatMap((fret, i) => (fret === -1 ? [] : [openMidi[i] + fret]));
  }, [instrument, strings, activeKeys]);

  const matches = useMemo(() => {
    if (!hasInteracted || sounding.length < 2) return [];
    const pcs = new Set(sounding.map(m => m % 12));
    const bassPC = Math.min(...sounding) % 12;
    if (instrument === 'guitar') return identifyGuitarChords(pcs, bassPC);
    if (instrument === 'ukulele') return identifyUkuleleChords(pcs, bassPC);
    return identifyPianoChords(pcs, bassPC);
  }, [instrument, sounding, hasInteracted]);

  const primary = matches.length > 0 ? matches[0] : null;
  const others = matches.slice(1);
  // Notes outside the best match, e.g. an extra F in an otherwise plain C chord. With no
  // match there is nothing to compare against, so nothing is marked then.
  const isOffChord = (pc: number) => primary !== null && !primary.pcs.has(pc);
  const notes = hasInteracted ? noteNames(sounding) : [];
  const hasOffChord = notes.some(({ pc }) => isOffChord(pc));

  const name = primary?.name ?? '–';
  const nameSize = name.length > 8 ? ' is-long' : name.length > 5 ? ' is-medium' : '';

  return (
    <div className="chord-finder">
      <div className="chord-finder-instruments" role="radiogroup" aria-label={t('chords.instrument')}>
        {INSTRUMENTS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={instrument === option}
            className={instrument === option ? 'is-selected' : ''}
            onClick={() => setInstrument(option)}
          >
            {t(`chords.${option}`)}
          </button>
        ))}
      </div>

      <div className="chord-finder-head">
        <div className="chord-finder-readout" aria-live="polite">
          <span className={`chord-finder-name${nameSize}${primary ? '' : ' is-idle'}`}>{name}</span>
          <span className="chord-finder-notes">
            {notes.map(({ name: note, pc }) => (
              <span key={pc} className={isOffChord(pc) ? 'is-off-chord' : ''}>{note}</span>
            ))}
          </span>
        </div>
        <button
          type="button"
          className="chord-finder-play"
          onClick={() => { void playNotes(sounding, instrument === 'piano' ? 'piano' : 'strings').catch(() => {}); }}
          disabled={sounding.length === 0}
          aria-label={t('chords.playChord')}
          title={t('chords.playChord')}
        >
          <Play size={22} className="chord-finder-play-icon" />
        </button>
      </div>

      {fretted ? (
        <Fretboard
          openMidi={TUNINGS[fretted]}
          strings={strings[fretted]}
          startFret={startFrets[fretted]}
          onStringChange={(i, fret) => handleStringChange(fretted, i, fret)}
          offChord={strings[fretted].map((fret, i) => (
            fret !== -1 && isOffChord((TUNINGS[fretted][i] + fret) % 12)
          ))}
        />
      ) : (
        <InteractivePiano
          activeKeys={activeKeys}
          onToggle={handleToggleKey}
          offChordPCs={new Set(notes.map(({ pc }) => pc).filter(isOffChord))}
        />
      )}

      <div className="chord-finder-status">
        {!hasInteracted ? (
          <span>{fretted ? t('chords.fretboardHint') : t('chords.pianoHint')}</span>
        ) : !primary ? (
          sounding.length >= 2 && <span>{t('chords.noMatch')}</span>
        ) : (
          <>
            {hasOffChord && (
              <span className="chord-finder-off-chord-note">{t('chords.notInChord', { chord: primary.name })}</span>
            )}
            {others.length > 0 && (
              <span className="chord-finder-others">
                {t('chords.alsoCalled')}
                {others.map(({ name: other }) => (onSelectChord ? (
                  <button
                    key={other}
                    type="button"
                    className="chord-finder-match"
                    onClick={() => onSelectChord(other)}
                    title={t('chords.useChord', { name: other })}
                  >
                    {other}
                  </button>
                ) : (
                  <span key={other} className="chord-finder-match">{other}</span>
                )))}
              </span>
            )}
          </>
        )}
      </div>

      <div className="chord-finder-controls">
        {fretted && (
          <div className="chord-finder-frets">
            <button
              type="button"
              onClick={() => shiftFrets(fretted, -1)}
              disabled={startFrets[fretted] <= 1}
              aria-label={t('chords.shiftUp')}
            >
              <ChevronUp size={18} />
            </button>
            <span>{t('chords.fretRange', { from: startFrets[fretted], to: startFrets[fretted] + FRETS_SHOWN - 1 })}</span>
            <button
              type="button"
              onClick={() => shiftFrets(fretted, 1)}
              disabled={startFrets[fretted] >= MAX_START_FRET}
              aria-label={t('chords.shiftDown')}
            >
              <ChevronDown size={18} />
            </button>
          </div>
        )}
        <button
          type="button"
          className="chord-finder-reset"
          onClick={handleReset}
          disabled={!hasInteracted && (!fretted || startFrets[fretted] === 1)}
        >
          {t('chords.reset')}
        </button>
      </div>

      {onSelectChord && (
        <button
          type="button"
          className="btn btn--primary chord-finder-use"
          onClick={() => { if (primary) onSelectChord(primary.name); }}
          disabled={!primary}
        >
          {primary ? t('chords.useChord', { name: primary.name }) : t('chords.insertChord')}
        </button>
      )}
    </div>
  );
}
