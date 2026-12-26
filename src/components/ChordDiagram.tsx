import i18n from '../i18n';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { GUITAR_CHORDS } from '../data/guitarChords';
import { UKULELE_CHORDS } from '../data/ukuleleChords';
import { normalizeChordForLookup, normalizeChordBassForLookup } from '../utils/chordLookup';
import { parseChordModel, type ChordModel } from '../utils/chordIntervals';
import { checkVoicingAgainstChordName } from '../utils/chordVoicingCheck';
import { convertChordNotation, type ChordNotation } from '../utils/chordParser';
import { useTranslation } from 'react-i18next';

export type DiagramInstrument = 'guitar' | 'piano' | 'ukulele';

interface Props {
  chord: string;
  instrument: DiagramInstrument;
  anchorRect: DOMRect;
  onClose: () => void;
  /** Display notation for chord names (letter names vs. solfège). Defaults to 'anglo'. */
  notation?: ChordNotation;
  /** Band's custom fingering for this chord (fret-per-string), overriding the built-in. */
  voicingOverride?: number[];
  /** When true, show the "Edit voicing" control (guitar/ukulele only). */
  canEditVoicing?: boolean;
  /** Persist a custom voicing for this chord. */
  onSaveVoicing?: (frets: number[]) => void | Promise<void>;
  /** Remove the custom voicing, reverting to the built-in. */
  onResetVoicing?: () => void | Promise<void>;
  /**
   * Rewrite just this one chord occurrence in the song to a new chord name. Called
   * automatically, as the voicing is edited, whenever the edited notes stop matching `chord`
   * but exactly match another known chord shape (e.g. a G shape edited into a G add9 shape) —
   * only offered when the caller knows which single occurrence was clicked (see
   * `ChordOccurrence` in ChordDisplay); other instances of `chord` are left untouched.
   */
  onRenameOccurrence?: (newChordName: string, frets: number[]) => void | Promise<void>;
}

const STRINGS_FOR_INSTRUMENT: Record<'guitar' | 'ukulele', string[]> = {
  guitar: ['E', 'A', 'D', 'G', 'B', 'e'],
  ukulele: ['G', 'C', 'E', 'A'],
};

function fretLabel(value: number): string {
  if (value === -1) return '✕';
  if (value === 0) return 'O';
  return String(value);
}

function VoicingEditor({
  instrument,
  value,
  onChange,
}: {
  instrument: 'guitar' | 'ukulele';
  value: number[];
  onChange: (next: number[]) => void;
}) {
  const { t } = useTranslation();
  const labels = STRINGS_FOR_INSTRUMENT[instrument];
  const setString = (i: number, next: number) => {
    const copy = [...value];
    copy[i] = next;
    onChange(copy);
  };
  return (
    <div className="voicing-editor" role="group" aria-label={t('chords.editVoicing')}>
      {labels.map((label, i) => {
        const current = value[i] ?? -1;
        return (
          <div key={i} className="voicing-editor-string">
            <span className="voicing-editor-label">{label}</span>
            <button
              type="button"
              aria-label={t('chords.lowerString', { string: label })}
              onClick={() => setString(i, Math.max(-1, current - 1))}
            >
              −
            </button>
            <span className="voicing-editor-value">{fretLabel(current)}</span>
            <button
              type="button"
              aria-label={t('chords.raiseString', { string: label })}
              onClick={() => setString(i, Math.min(15, current + 1))}
            >
              +
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * The chord tones to show on the piano: the triad and seventh/sixth in the first octave, with
 * the other extensions (9ths, 11ths, altered tensions — anything below the fifth that isn't
 * part of the triad) raised an octave, so e.g. G7 shows G B D F and Cadd9 shows C E G D.
 */
function getPianoIntervals(model: ChordModel): number[] {
  const triad = new Set(model.triadIntervals);
  return model.fullIntervals
    .map((n) => (!triad.has(n) && n < 7 ? n + 12 : n))
    .sort((a, b) => a - b);
}

function inversionLabel(index: number): string {
  if (index === 0) return i18n.t('chords.root');
  return i18n.t('chords.inversion', { count: index, ordinal: true });
}

function buildPianoNotes(rootPc: number, intervals: number[], inversion: number): number[] {
  if (intervals.length === 0) return [];

  const MIDI_START = 48; // C3
  const MIDI_END = 83;   // B5
  const base = MIDI_START + rootPc;
  const sorted = [...intervals].sort((a, b) => a - b);
  const bass = sorted[((inversion % sorted.length) + sorted.length) % sorted.length];

  // Raise the notes below the bass above it. A ninth sits more than an octave over the root,
  // so one octave up isn't always enough.
  let notes = sorted.map((intv) => base + (intv < bass ? intv + 12 * Math.ceil((bass - intv) / 12) : intv));
  while (Math.max(...notes) > MIDI_END && Math.min(...notes) - 12 >= MIDI_START) {
    notes = notes.map((n) => n - 12);
  }
  while (Math.min(...notes) < MIDI_START && Math.max(...notes) + 12 <= MIDI_END) {
    notes = notes.map((n) => n + 12);
  }

  return notes;
}

// ─── Guitar diagram ───────────────────────────────────────────────────────────

const NUM_STRINGS = 6;
const FRETS_SHOWN = 5;
const STR_GAP = 24;   // px between strings
const FRET_H = 28;    // px per fret slot
const GML = 28;       // left margin (fret label)
const GMT = 30;       // top margin (X/O indicators)
const GMR = 12;       // right margin
const GRID_W = (NUM_STRINGS - 1) * STR_GAP;
const SVG_W = GML + GRID_W + GMR;
const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'];

function GuitarDiagram({ frets }: { frets: number[] }) {
  const played = frets.filter(f => f > 0);
  const minFret = played.length ? Math.min(...played) : 0;
  const maxFret = played.length ? Math.max(...played) : 4;

  // Keep most shapes anchored to the first fret, except third-fret shapes.
  const startFret = minFret === 3 ? 3 : 1;
  const showNut = startFret === 1;

  // Expand window if chord spans more than FRETS_SHOWN
  const window = Math.max(FRETS_SHOWN, maxFret - startFret + 2);
  const svgH = GMT + window * FRET_H + 20;

  const dotCy = (f: number) => GMT + (f - startFret + 0.5) * FRET_H;

  return (
    <svg width={SVG_W} height={svgH} viewBox={`0 0 ${SVG_W} ${svgH}`} style={{ display: 'block' }}>
      {/* Fret bars */}
      {Array.from({ length: window + 1 }, (_, i) => (
        <line
          key={i}
          x1={GML} y1={GMT + i * FRET_H}
          x2={GML + GRID_W} y2={GMT + i * FRET_H}
          stroke="#333"
          strokeWidth={i === 0 && showNut ? 4 : 1}
        />
      ))}

      {/* Strings */}
      {Array.from({ length: NUM_STRINGS }, (_, i) => (
        <line
          key={i}
          x1={GML + i * STR_GAP} y1={GMT}
          x2={GML + i * STR_GAP} y2={GMT + window * FRET_H}
          stroke="#555" strokeWidth={1}
        />
      ))}

      {/* Fret position label for barre chords */}
      {!showNut && (
        <text
          x={GML - 4} y={GMT + FRET_H * 0.5}
          textAnchor="end" dominantBaseline="middle"
          fontSize={10} fill="#666" fontFamily="sans-serif"
        >
          {startFret}fr
        </text>
      )}

      {/* String indicators (X, O) and finger dots */}
      {frets.map((fret, i) => {
        const cx = GML + i * STR_GAP;
        if (fret === -1) {
          return (
            <text
              key={i} x={cx} y={GMT - 10}
              textAnchor="middle" dominantBaseline="middle"
              fontSize={13} fill="#c0392b" fontWeight="bold" fontFamily="sans-serif"
            >
              ✕
            </text>
          );
        }
        if (fret === 0) {
          return (
            <circle key={i} cx={cx} cy={GMT - 10} r={5}
              fill="none" stroke="#555" strokeWidth={1.5} />
          );
        }
        if (fret < startFret || fret >= startFret + window) return null;
        return <circle key={i} cx={cx} cy={dotCy(fret)} r={9} fill="#5c4fa6" />;
      })}

      {/* String labels at bottom */}
      {STRING_LABELS.map((label, i) => (
        <text
          key={i}
          x={GML + i * STR_GAP} y={GMT + window * FRET_H + 14}
          textAnchor="middle" fontSize={10} fill="#888" fontFamily="sans-serif"
        >
          {label}
        </text>
      ))}
    </svg>
  );
}

// ─── Ukulele diagram ──────────────────────────────────────────────────────────

const UKE_NUM_STRINGS = 4;
const UKE_GRID_W = (UKE_NUM_STRINGS - 1) * STR_GAP;
const UKE_SVG_W = GML + UKE_GRID_W + GMR;
const UKE_STRING_LABELS = ['G', 'C', 'E', 'A'];

function UkuleleDiagram({ frets }: { frets: number[] }) {
  const played = frets.filter(f => f > 0);
  const minFret = played.length ? Math.min(...played) : 0;
  const maxFret = played.length ? Math.max(...played) : 4;

  const startFret = minFret === 3 ? 3 : 1;
  const showNut = startFret === 1;
  const window = Math.max(FRETS_SHOWN, maxFret - startFret + 2);
  const svgH = GMT + window * FRET_H + 20;

  const dotCy = (f: number) => GMT + (f - startFret + 0.5) * FRET_H;

  return (
    <svg width={UKE_SVG_W} height={svgH} viewBox={`0 0 ${UKE_SVG_W} ${svgH}`} style={{ display: 'block' }}>
      {Array.from({ length: window + 1 }, (_, i) => (
        <line
          key={i}
          x1={GML} y1={GMT + i * FRET_H}
          x2={GML + UKE_GRID_W} y2={GMT + i * FRET_H}
          stroke="#333"
          strokeWidth={i === 0 && showNut ? 4 : 1}
        />
      ))}
      {Array.from({ length: UKE_NUM_STRINGS }, (_, i) => (
        <line
          key={i}
          x1={GML + i * STR_GAP} y1={GMT}
          x2={GML + i * STR_GAP} y2={GMT + window * FRET_H}
          stroke="#555" strokeWidth={1}
        />
      ))}
      {!showNut && (
        <text
          x={GML - 4} y={GMT + FRET_H * 0.5}
          textAnchor="end" dominantBaseline="middle"
          fontSize={10} fill="#666" fontFamily="sans-serif"
        >
          {startFret}fr
        </text>
      )}
      {frets.map((fret, i) => {
        const cx = GML + i * STR_GAP;
        if (fret === -1) {
          return (
            <text
              key={i} x={cx} y={GMT - 10}
              textAnchor="middle" dominantBaseline="middle"
              fontSize={13} fill="#c0392b" fontWeight="bold" fontFamily="sans-serif"
            >
              ✕
            </text>
          );
        }
        if (fret === 0) {
          return (
            <circle key={i} cx={cx} cy={GMT - 10} r={5}
              fill="none" stroke="#555" strokeWidth={1.5} />
          );
        }
        if (fret < startFret || fret >= startFret + window) return null;
        return <circle key={i} cx={cx} cy={dotCy(fret)} r={9} fill="#5c4fa6" />;
      })}
      {UKE_STRING_LABELS.map((label, i) => (
        <text
          key={i}
          x={GML + i * STR_GAP} y={GMT + window * FRET_H + 14}
          textAnchor="middle" fontSize={10} fill="#888" fontFamily="sans-serif"
        >
          {label}
        </text>
      ))}
    </svg>
  );
}

// ─── Piano diagram ────────────────────────────────────────────────────────────

// White key pitch classes per octave: C D E F G A B
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
// Black key pitch class → position (# of white keys from start of octave, used for x offset)
const BLACK_PCS: { pc: number; wOff: number }[] = [
  { pc: 1, wOff: 1 },  // C#
  { pc: 3, wOff: 2 },  // D#
  { pc: 6, wOff: 4 },  // F#
  { pc: 8, wOff: 5 },  // G#
  { pc: 10, wOff: 6 }, // A#
];

// buildPianoNotes places every chord within C3–B5.
const PIANO_LOWEST_C = 48; // C3
const PIANO_OCTAVES_AVAILABLE = 3;

/**
 * The octaves to draw, always from a C: just those the chord uses, but at least two so
 * the diagram keeps its width from chord to chord. A chord never spans two octaves, but
 * one starting late in an octave (Bm9: B3–C#5) can touch three.
 */
function pianoOctaveRange(notes: Iterable<number>): { firstC: number; octaves: number } {
  const list = Array.from(notes);
  if (list.length === 0) return { firstC: PIANO_LOWEST_C, octaves: 2 };
  const octaveOf = (n: number) =>
    Math.min(PIANO_OCTAVES_AVAILABLE - 1, Math.max(0, Math.floor((n - PIANO_LOWEST_C) / 12)));
  let low = octaveOf(Math.min(...list));
  const high = octaveOf(Math.max(...list));
  if (high === low) {
    // Pad with the octave above when there is one, otherwise the one below.
    if (low + 1 >= PIANO_OCTAVES_AVAILABLE) low -= 1;
    return { firstC: PIANO_LOWEST_C + low * 12, octaves: 2 };
  }
  return { firstC: PIANO_LOWEST_C + low * 12, octaves: high - low + 1 };
}

function PianoDiagram({ activeNotes }: { activeNotes: Set<number> }) {
  const { firstC: MIDI_START, octaves: OCTAVES } = pianoOctaveRange(activeNotes);
  const WKW = 20;  // white key width
  const WKH = 68;  // white key height
  const BKW = 13;  // black key width
  const BKH = 40;  // black key height
  const ACCENT = '#5c4fa6';
  const totalW = OCTAVES * 7 * WKW;

  return (
    <div className="piano-diagram" data-octaves={OCTAVES} style={{ position: 'relative', width: totalW, height: WKH, userSelect: 'none' }}>
      {Array.from({ length: OCTAVES }, (_, oct) => (
        WHITE_PCS.map((pc, wOff) => {
          const note = MIDI_START + oct * 12 + pc;
          return (
          <div key={`w-${oct}-${wOff}`} style={{
            position: 'absolute',
            left: (oct * 7 + wOff) * WKW + 1,
            top: 0,
            width: WKW - 2,
            height: WKH,
            background: activeNotes.has(note) ? ACCENT : '#fff',
            border: '1px solid #ccc',
            borderRadius: '0 0 var(--radius-xs) var(--radius-xs)',
          }} />
          );
        })
      ))}
      {Array.from({ length: OCTAVES }, (_, oct) => (
        BLACK_PCS.map(({ pc, wOff }) => {
          const note = MIDI_START + oct * 12 + pc;
          return (
          <div key={`b-${oct}-${pc}`} style={{
            position: 'absolute',
            left: (oct * 7 + wOff) * WKW - BKW / 2,
            top: 0,
            width: BKW,
            height: BKH,
            background: activeNotes.has(note) ? ACCENT : '#222',
            borderRadius: '0 0 var(--radius-xs) var(--radius-xs)',
            zIndex: 1,
          }} />
          );
        })
      ))}
    </div>
  );
}

// ─── Popup ────────────────────────────────────────────────────────────────────

export default function ChordDiagram({
  chord,
  instrument,
  anchorRect,
  onClose,
  notation = 'anglo',
  voicingOverride,
  canEditVoicing = false,
  onSaveVoicing,
  onResetVoicing,
  onRenameOccurrence,
}: Props) {
  const { t } = useTranslation();
  const popupRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: anchorRect.bottom + 8, left: anchorRect.left + anchorRect.width / 2 });
  const [showInversions, setShowInversions] = useState(false);
  const [inversionIndex, setInversionIndex] = useState(0);
  const [editingVoicing, setEditingVoicing] = useState<number[] | null>(null);
  /** Tracks a chord name we just renamed *this* occurrence to, so the reset-on-`chord`-change
   * effect below doesn't mistake our own rename for the user picking a different chord and
   * close the editor mid-edit. */
  const lastRenamedToRef = useRef<string | null>(null);

  // Auto-position: flip above if popup would overflow viewport bottom
  useLayoutEffect(() => {
    if (!popupRef.current) return;
    const rect = popupRef.current.getBoundingClientRect();
    let top = anchorRect.bottom + 8;
    let left = anchorRect.left + anchorRect.width / 2;
    if (top + rect.height > window.innerHeight - 8) {
      top = anchorRect.top - rect.height - 8;
    }
    left = Math.max(rect.width / 2 + 8, Math.min(left, window.innerWidth - rect.width / 2 - 8));
    setPos({ top, left });
  }, [anchorRect]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [onClose]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // handled, so e.g. concert mode doesn't also act on it
      onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  useEffect(() => {
    if (lastRenamedToRef.current === chord) {
      lastRenamedToRef.current = null;
      return;
    }
    setShowInversions(false);
    setInversionIndex(0);
    setEditingVoicing(null);
  }, [chord]);

  const normalized = normalizeChordForLookup(chord);
  const bassNote = normalizeChordBassForLookup(chord);
  const slashKey = bassNote ? `${normalized}/${bassNote}` : undefined;
  const fretInstrument = instrument === 'ukulele' ? 'ukulele' : 'guitar';
  const guitarFrets = (instrument === 'guitar' ? voicingOverride : undefined)
    ?? (slashKey ? GUITAR_CHORDS[slashKey] : undefined)
    ?? GUITAR_CHORDS[normalized];
  const ukuleleFrets = (instrument === 'ukulele' ? voicingOverride : undefined)
    ?? (slashKey ? UKULELE_CHORDS[slashKey] : undefined)
    ?? UKULELE_CHORDS[normalized];
  const stringCount = fretInstrument === 'ukulele' ? 4 : 6;
  const canEditThisVoicing = canEditVoicing && instrument !== 'piano' && Boolean(onSaveVoicing);
  const chordModel = useMemo(() => parseChordModel(chord), [chord]);
  const pianoIntervals = useMemo(() => (chordModel ? getPianoIntervals(chordModel) : []), [chordModel]);
  const inversionSteps = Math.max(1, pianoIntervals.length);
  const effectiveInversion = showInversions ? inversionIndex : 0;

  const pianoNotes = useMemo(() => {
    if (!chordModel) return [];
    return buildPianoNotes(chordModel.rootPc, pianoIntervals, effectiveInversion);
  }, [chordModel, pianoIntervals, effectiveInversion]);

  const activePianoNotes = useMemo(() => new Set(pianoNotes), [pianoNotes]);

  const liveVoicingCheck = useMemo(
    () => (editingVoicing ? checkVoicingAgainstChordName(fretInstrument, chord, editingVoicing) : null),
    [editingVoicing, fretInstrument, chord],
  );
  const displayedChordName = convertChordNotation(
    liveVoicingCheck && !liveVoicingCheck.matches && liveVoicingCheck.suggestedName
      ? liveVoicingCheck.suggestedName
      : chord,
    notation,
  );
  const displayedChord = convertChordNotation(chord, notation);

  const handleVoicingChange = (next: number[]) => {
    setEditingVoicing(next);
    const check = checkVoicingAgainstChordName(fretInstrument, chord, next);
    if (!check.matches && check.suggestedName && onRenameOccurrence) {
      lastRenamedToRef.current = check.suggestedName;
      void onRenameOccurrence(check.suggestedName, next);
      return;
    }
    void onSaveVoicing?.(next);
  };

  useEffect(() => {
    if (!showInversions) {
      setInversionIndex(0);
      return;
    }
    setInversionIndex((prev) => Math.max(0, Math.min(prev, inversionSteps - 1)));
  }, [showInversions, inversionSteps]);

  return createPortal(
    <div
      ref={popupRef}
      className="chord-diagram-popup"
      style={{ top: pos.top, left: pos.left, transform: 'translateX(-50%)' }}
    >
      <div className="chord-diagram-header">
        <span className="chord-diagram-name">{displayedChordName}</span>
        <button className="chord-diagram-close" onClick={onClose} aria-label={t('chords.closeDiagram')}>
          <X size={13} />
        </button>
      </div>

      {instrument === 'guitar' || instrument === 'ukulele' ? (
        (() => {
          const frets = instrument === 'guitar' ? guitarFrets : ukuleleFrets;
          const Diagram = instrument === 'guitar' ? GuitarDiagram : UkuleleDiagram;
          return (
            <>
              {editingVoicing ? (
                <Diagram frets={editingVoicing} />
              ) : frets ? (
                <Diagram frets={frets} />
              ) : (
                <p className="chord-diagram-unavailable">{instrument === 'ukulele' ? t('chords.noUkuleleDiagram', { chord: displayedChord }) : t('chords.noDiagram', { chord: displayedChord })}</p>
              )}

              {voicingOverride && !editingVoicing && (
                <p className="chord-diagram-hint">{t('chords.customVoicing')}</p>
              )}

              {editingVoicing && displayedChordName !== chord && (
                <p className="chord-diagram-hint">{t('chords.renamedTo', { name: displayedChordName })}</p>
              )}

              {editingVoicing && (
                <VoicingEditor
                  instrument={fretInstrument}
                  value={editingVoicing}
                  onChange={handleVoicingChange}
                />
              )}

              {canEditThisVoicing && (
                <div className="chord-diagram-voicing-actions">
                  {editingVoicing ? (
                    <button type="button" className="piano-inversion-btn" onClick={() => setEditingVoicing(null)}>
                      {t('common.done')}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="piano-inversion-btn"
                        onClick={() => setEditingVoicing(frets ? [...frets] : Array(stringCount).fill(-1))}
                      >
                        {t('chords.editVoicingButton')}
                      </button>
                      {voicingOverride && onResetVoicing && (
                        <button
                          type="button"
                          className="piano-inversion-btn"
                          onClick={() => { void onResetVoicing(); }}
                        >
                          {t('songList.resetToDefault')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          );
        })()
      ) : (
        chordModel && pianoIntervals.length > 0 ? (
          <>
            <div className="piano-diagram-controls">
              <label className="piano-diagram-toggle">
                <input
                  type="checkbox"
                  checked={showInversions}
                  onChange={(e) => setShowInversions(e.target.checked)}
                />
                {t('chords.invertedChords')}
              </label>
              {showInversions && inversionSteps > 1 && (
                <div className="piano-inversion-group" role="group" aria-label={t('chords.pianoInversion')}>
                  {Array.from({ length: inversionSteps }, (_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`piano-inversion-btn${inversionIndex === idx ? ' piano-inversion-btn--active' : ''}`}
                      onClick={() => setInversionIndex(idx)}
                    >
                      {inversionLabel(idx)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <PianoDiagram activeNotes={activePianoNotes} />
            {showInversions && inversionSteps > 1 && (
              <p className="chord-diagram-hint">{inversionLabel(inversionIndex)}</p>
            )}
          </>
        ) : (
          <p className="chord-diagram-unavailable">{t('chords.noPianoDiagram', { chord: displayedChord })}</p>
        )
      )}
    </div>,
    document.body
  );
}
