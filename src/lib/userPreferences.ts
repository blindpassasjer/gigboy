/**
 * Per-user app preferences, saved on the account so they follow the user across devices.
 * The server validates the same keys (server/lib/userPreferences.ts).
 */
export type DownbeatColor = 'amber' | 'red' | 'green' | 'blue' | 'purple' | 'accent';
/** Which chord diagram tapping a chord shows; 'none' = chords aren't tappable. */
export type ChordDiagramChoice = 'guitar' | 'ukulele' | 'piano' | 'none';
/** How chord names are written: letters (C D E) or solfège (Do Re Mi). */
export type ChordNameChoice = 'anglo' | 'spanish';
/** The key an instrument is written in: C (concert pitch), B flat, E flat or F. */
export type InstrumentKey = 'C' | 'Bb' | 'Eb' | 'F';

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

export const DEFAULT_CHORD_DIAGRAM: ChordDiagramChoice = 'guitar';

/** Labels: profile.prefs.diagram.<value>. */
export const CHORD_DIAGRAM_OPTIONS: { value: ChordDiagramChoice }[] = [
  { value: 'guitar' },
  { value: 'ukulele' },
  { value: 'piano' },
  { value: 'none' },
];

/** The label is the notation itself; the description is profile.prefs.chordNames.<value>. */
export const CHORD_NAME_OPTIONS: { value: ChordNameChoice; label: string }[] = [
  { value: 'anglo', label: 'C D E' },
  { value: 'spanish', label: 'Do Re Mi' },
];

/** How to write chord names for these preferences. */
export function chordNotationPreference(prefs: UserPreferences | undefined): ChordNameChoice {
  return prefs?.chordNotation ?? 'anglo';
}

/** Semitones from what sounds to what the player reads. A trumpet (B flat) reads D to sound C.
 * The description is profile.prefs.instrumentKeys.<value>. */
export const INSTRUMENT_KEY_OPTIONS: { value: InstrumentKey; label: string; reads: number }[] = [
  { value: 'C', label: 'C', reads: 0 },
  { value: 'Bb', label: 'B♭', reads: 2 },
  { value: 'Eb', label: 'E♭', reads: 9 },
  { value: 'F', label: 'F', reads: 7 },
];

/** The instrument key for these preferences, with how far above concert pitch it's read. */
export function instrumentKeyOption(prefs: UserPreferences | undefined) {
  return INSTRUMENT_KEY_OPTIONS.find((o) => o.value === prefs?.instrumentKey) ?? INSTRUMENT_KEY_OPTIONS[0];
}

/** The chord diagram instrument to show for these preferences, or null for none. */
export function chordDiagramInstrument(
  prefs: UserPreferences | undefined,
): Exclude<ChordDiagramChoice, 'none'> | null {
  const choice = prefs?.chordDiagramInstrument ?? DEFAULT_CHORD_DIAGRAM;
  return choice === 'none' ? null : choice;
}

export const DEFAULT_DOWNBEAT_COLOR: DownbeatColor = 'amber';

/** Labels: profile.prefs.colors.<value>. */
export const DOWNBEAT_COLOR_OPTIONS: { value: DownbeatColor; css: string }[] = [
  { value: 'amber', css: '#f5a524' },
  { value: 'red', css: '#ef4444' },
  { value: 'green', css: '#22c55e' },
  { value: 'blue', css: '#3b82f6' },
  { value: 'purple', css: '#a855f7' },
  { value: 'accent', css: 'var(--accent)' },
];

export function downbeatColorCss(color: DownbeatColor | undefined): string {
  const option = DOWNBEAT_COLOR_OPTIONS.find((o) => o.value === (color ?? DEFAULT_DOWNBEAT_COLOR));
  return option?.css ?? DOWNBEAT_COLOR_OPTIONS[0].css;
}
