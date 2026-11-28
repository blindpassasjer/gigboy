/**
 * Per-user app preferences, saved on the account so they follow the user across devices.
 * The server validates the same keys (server/lib/userPreferences.ts).
 */
export type DownbeatColor = 'amber' | 'red' | 'green' | 'blue' | 'purple' | 'accent';
/** Which chord diagram tapping a chord shows; 'none' = chords aren't tappable. */
export type ChordDiagramChoice = 'guitar' | 'ukulele' | 'piano' | 'none';
/** How chord names are written: letters (C D E) or solfège (Do Re Mi). */
export type ChordNameChoice = 'anglo' | 'spanish';

export interface UserPreferences {
  /** The instrument whose chord diagram pops up when a chord is tapped. Default guitar. */
  chordDiagramInstrument?: ChordDiagramChoice;
  /** Letter or solfège chord names, on the song page and in concert mode. Default letters. */
  chordNotation?: ChordNameChoice;
  /** Colour of beat one in the concert-mode beat flash. 'accent' = same as the other beats. */
  concertDownbeatColor?: DownbeatColor;
  /** Whether tapping the chart turns pages in concert mode's page mode. Default on. */
  concertTapToNavigate?: boolean;
  /** Whether concert mode shows the Previous / Next buttons at the bottom. Default on. */
  concertShowNavButtons?: boolean;
}

export const DEFAULT_CHORD_DIAGRAM: ChordDiagramChoice = 'guitar';

export const CHORD_DIAGRAM_OPTIONS: { value: ChordDiagramChoice; label: string }[] = [
  { value: 'guitar', label: 'Guitar' },
  { value: 'ukulele', label: 'Ukulele' },
  { value: 'piano', label: 'Piano' },
  { value: 'none', label: 'None' },
];

export const CHORD_NAME_OPTIONS: { value: ChordNameChoice; label: string; description: string }[] = [
  { value: 'anglo', label: 'C D E', description: 'Letter names' },
  { value: 'spanish', label: 'Do Re Mi', description: 'Solfège' },
];

/** How to write chord names for these preferences. */
export function chordNotationPreference(prefs: UserPreferences | undefined): ChordNameChoice {
  return prefs?.chordNotation ?? 'anglo';
}

/** The chord diagram instrument to show for these preferences, or null for none. */
export function chordDiagramInstrument(
  prefs: UserPreferences | undefined,
): Exclude<ChordDiagramChoice, 'none'> | null {
  const choice = prefs?.chordDiagramInstrument ?? DEFAULT_CHORD_DIAGRAM;
  return choice === 'none' ? null : choice;
}

export const DEFAULT_DOWNBEAT_COLOR: DownbeatColor = 'amber';

export const DOWNBEAT_COLOR_OPTIONS: { value: DownbeatColor; label: string; css: string }[] = [
  { value: 'amber', label: 'Amber', css: '#f5a524' },
  { value: 'red', label: 'Red', css: '#ef4444' },
  { value: 'green', label: 'Green', css: '#22c55e' },
  { value: 'blue', label: 'Blue', css: '#3b82f6' },
  { value: 'purple', label: 'Purple', css: '#a855f7' },
  { value: 'accent', label: 'Same as other beats', css: 'var(--accent)' },
];

export function downbeatColorCss(color: DownbeatColor | undefined): string {
  const option = DOWNBEAT_COLOR_OPTIONS.find((o) => o.value === (color ?? DEFAULT_DOWNBEAT_COLOR));
  return option?.css ?? DOWNBEAT_COLOR_OPTIONS[0].css;
}
