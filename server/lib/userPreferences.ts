/**
 * Per-user app preferences, stored as JSON on the user row. Each option is validated here;
 * unknown keys and invalid values are dropped so stored JSON stays clean. Mirrors
 * src/lib/userPreferences.ts on the client.
 */
export const DOWNBEAT_COLORS = ['amber', 'red', 'green', 'blue', 'purple', 'accent'] as const;
export type DownbeatColor = (typeof DOWNBEAT_COLORS)[number];
export const CHORD_DIAGRAM_CHOICES = ['guitar', 'ukulele', 'piano', 'none'] as const;
export type ChordDiagramChoice = (typeof CHORD_DIAGRAM_CHOICES)[number];
export const CHORD_NAME_CHOICES = ['anglo', 'spanish'] as const;
export type ChordNameChoice = (typeof CHORD_NAME_CHOICES)[number];
/** The key the member's instrument is written in: C (concert pitch), B flat, E flat or F. */
export const INSTRUMENT_KEYS = ['C', 'Bb', 'Eb', 'F'] as const;
export type InstrumentKey = (typeof INSTRUMENT_KEYS)[number];

export interface UserPreferences {
  /** The instrument whose chord diagram pops up when a chord is tapped. Default guitar. */
  chordDiagramInstrument?: ChordDiagramChoice;
  /** Letter or solfège chord names, on the song page and in concert mode. Default letters. */
  chordNotation?: ChordNameChoice;
  /** Shows chords and keys as this member's instrument reads them. Default C, as written. */
  instrumentKey?: InstrumentKey;
  /** Off: shows the band's chords for now, without forgetting `instrumentKey`. Default on. */
  showInstrumentKey?: boolean;
  /** Colour of beat one in the concert-mode beat flash. 'accent' = same as the other beats. */
  concertDownbeatColor?: DownbeatColor;
  /** Whether tapping the chart turns pages in concert mode's page mode. Default on. */
  concertTapToNavigate?: boolean;
  /** Whether concert mode shows the Previous / Next buttons at the bottom. Default on. */
  concertShowNavButtons?: boolean;
}

export function sanitizeUserPreferences(input: unknown): UserPreferences {
  const prefs: UserPreferences = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return prefs;
  const raw = input as Record<string, unknown>;
  if (typeof raw.concertDownbeatColor === 'string'
    && (DOWNBEAT_COLORS as readonly string[]).includes(raw.concertDownbeatColor)) {
    prefs.concertDownbeatColor = raw.concertDownbeatColor as DownbeatColor;
  }
  if (typeof raw.chordDiagramInstrument === 'string'
    && (CHORD_DIAGRAM_CHOICES as readonly string[]).includes(raw.chordDiagramInstrument)) {
    prefs.chordDiagramInstrument = raw.chordDiagramInstrument as ChordDiagramChoice;
  }
  if (typeof raw.chordNotation === 'string'
    && (CHORD_NAME_CHOICES as readonly string[]).includes(raw.chordNotation)) {
    prefs.chordNotation = raw.chordNotation as ChordNameChoice;
  }
  if (typeof raw.instrumentKey === 'string'
    && (INSTRUMENT_KEYS as readonly string[]).includes(raw.instrumentKey)) {
    prefs.instrumentKey = raw.instrumentKey as InstrumentKey;
  }
  if (typeof raw.showInstrumentKey === 'boolean') prefs.showInstrumentKey = raw.showInstrumentKey;
  if (typeof raw.concertTapToNavigate === 'boolean') prefs.concertTapToNavigate = raw.concertTapToNavigate;
  if (typeof raw.concertShowNavButtons === 'boolean') prefs.concertShowNavButtons = raw.concertShowNavButtons;
  return prefs;
}
