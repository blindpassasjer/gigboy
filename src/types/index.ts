import type { SongFeel } from '../utils/feel';
export interface SongListCategory {
  id: string;
  name: string;
  sortOrder?: number;
}

export type CollaborationPermission = 'viewer' | 'editor';

export interface Band {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  logo?: string;
  logoStoragePath?: string;
  ownerId: string;
  /** Who may create invite links that let newcomers sign up (set by site admins). Absent = 'none'. */
  memberSignup?: 'none' | 'owner' | 'editors';
  memberIds: string[];
  memberRoles: Record<string, CollaborationPermission>;
  memberEmails: Record<string, string>;
  memberUsernames: Record<string, string>;
  memberFullNames: Record<string, string>;
  memberAvatars: Record<string, string>;
  /** Who invited each member (user id → inviter's user id), for members who joined by invite link. */
  memberInvitedBy?: Record<string, string>;
  createdAt: string;
  updatedAt?: string;
}

export interface SongList {
  id: string;
  name: string;
  songIds: string[];
  folderId?: string;
  icon?: string;
  sortOrder?: number;
}

export interface Setlist {
  id: string;
  name: string;
  icon?: string;
  songIds: string[];
  /** Optional note keyed by song ID for setlist-specific performance cues. */
  songNotes?: Record<string, string>;
  /** Breaks between sets, keyed by their `break:` entry in `songIds` (see lib/setlistBreaks). */
  breaks?: Record<string, SetlistBreak>;
  createdAt?: string;
  updatedAt?: string;
  sortOrder?: number;
}

/** A break between two sets of a setlist. */
export interface SetlistBreak {
  /** Shown instead of "Break", e.g. "Encore" or "Speeches". */
  label?: string;
  /** Planned length, for the set times and the concert-mode countdown. */
  minutes?: number;
}

/** A named run of gigs (e.g. "Summer 2026"). Gigs can also stand alone with no tour. */
export interface Tour {
  id: string;
  name: string;
  icon?: string;
  createdAt?: string;
  updatedAt?: string;
  sortOrder?: number;
}

export type GigStatus = 'confirmed' | 'tentative' | 'cancelled';

/** A show, or a band rehearsal. Missing means 'gig' (older data). Rehearsals never appear on press kits. */
export type GigKind = 'gig' | 'rehearsal';

export interface Gig {
  id: string;
  kind?: GigKind;
  /** Band songs to play (gig) or work on (rehearsal), in order. */
  songIds?: string[];
  /** Band song lists attached on top of the one setlist. */
  songListIds?: string[];
  /** The tour this gig belongs to, if any. */
  tourId?: string;
  title: string;
  /** Show start (on stage), ISO 8601. The gig's date is derived from this. */
  startsAt: string;
  endsAt?: string;
  getInAt?: string;
  soundCheckAt?: string;
  /** IANA zone the gig was entered in, e.g. "Europe/Oslo". */
  timezone?: string;
  venue?: string;
  address?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  notes?: string;
  /** Attached band resources. */
  setlistId?: string;
  pressKitId?: string;
  riderId?: string;
  status: GigStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface StageplotItem {
  id: string;
  kind: string;
  label: string;
  x: number;
  y: number;
  rotation?: number;
  /** User-adjustable size multiplier on top of the kind's base icon scale,
   * set by dragging the item's resize handle. Defaults to 1 when unset. */
  scale?: number;
  color?: string;
  /** Input-list channel number/name this item feeds, e.g. "8" or "10". Free text so it
   * can hold non-numeric channel labels too. */
  channel?: string;
  /** Who plays or uses it, e.g. "Maja". Shown under the item on the stage. */
  player?: string;
  /** Mic or DI for this input, e.g. "SM58" or "Stereo DI". */
  mic?: string;
  /** True when the input needs 48 V phantom power. */
  phantom?: boolean;
  /** Who brings the gear. Unset until someone picks. */
  broughtBy?: 'venue' | 'band';
  /** Free-text notes. For a monitor mix: what the player wants to hear. Before the fields above
   * existed, mic and DI details were written here too, so older riders still have them here. */
  description?: string;
  /** Stand/clip requirement for this input, e.g. "Short boom", "Tall boom + clip", "Clip". */
  stand?: string;
  /** True for stage-position markers that don't feed their own mixer channel
   * (e.g. a bassist standing at their amp — the amp gets the channel, not
   * the player). Matches real stage-plot convention: unmic'd/DI'd items
   * aren't numbered at all. */
  noChannel?: boolean;
}

export interface Stageplot {
  id: string;
  name: string;
  icon?: string;
  items: StageplotItem[];
  drawingLayers?: SongHandNoteDocument[];
  publicShareEnabled?: boolean;
  /** Band name denormalized for unauthenticated public reads. */
  bandName?: string;
  createdAt?: string;
  updatedAt?: string;
  sortOrder?: number;
}

export interface InputList {
  id: string;
  name: string;
  icon?: string;
  /** Stageplot canvas items embedded in this technical rider. Each item's channel/
   * description/stand fields ARE the input list — there is no separate line-item table. */
  items?: StageplotItem[];
  /** Stageplot freehand drawing layers embedded in this technical rider. */
  drawingLayers?: SongHandNoteDocument[];
  /** Free-text hospitality notes for venues (catering, green room, drink/rider requests, etc). */
  hospitalityNotes?: string;
  /** Free-text logistics notes for venues (load-in time, parking, on-site contact, power, etc). */
  logisticsNotes?: string;
  /** Who the venue's sound engineer can ask. Shown on the shared rider. */
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  publicShareEnabled?: boolean;
  /** The last part of the public link's address, given by the server when sharing is turned on. */
  publicShareId?: string;
  /** Band name denormalized for unauthenticated public reads. */
  bandName?: string;
  createdAt?: string;
  updatedAt?: string;
  sortOrder?: number;
}

/** The written parts of a rider, saved together from its text fields. */
export type RiderContent = Pick<InputList, 'hospitalityNotes' | 'logisticsNotes' | 'contactName' | 'contactPhone' | 'contactEmail'>;

export type TrashItemType = 'song' | 'songlist' | 'setlist' | 'technicalRider' | 'pressKit' | 'pressKitImage' | 'bandLogo' | 'attachment';

export interface PressKit {
  id: string;
  name: string;
  icon?: string;
  richText: string;
  imageIds: string[];
  /** Video URLs (YouTube, Vimeo, VEVO, Spotify, SoundCloud) to embed in the public press kit. */
  videoUrls?: string[];
  /** Selected video URLs to include in shared public press-kit links. */
  selectedVideoUrls?: string[];
  /** Optional label for an upcoming release the presave links below announce (e.g. "New Single — Out Sept 12"). */
  presaveReleaseName?: string;
  /** Optional ISO date for the announced release. */
  presaveReleaseDate?: string;
  /** Presave/pre-order links (Spotify, Apple Music, smart links, etc) for an unreleased track. */
  presaveUrls?: string[];
  /** Selected presave URLs to include in shared public press-kit links. */
  selectedPresaveUrls?: string[];
  /** Only sent when saving the text: the version it was written on (see src/lib/sharedText.ts). */
  richTextBase?: string;
  /** Gigs listed as dates on the shared press kit. Picking a gig here is the opt-in to publish it. */
  gigIds?: string[];
  /** One line about the band, under its name on the shared page. */
  tagline?: string;
  /** Who to write or call about booking and press. Public, like the rest of a shared kit. */
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  /** Website and social links. */
  links?: string[];
  createdAt?: string;
}

export type Language =
  | 'en'
  | 'es'
  | 'no'
  | 'pt'
  | 'da'
  | 'fr'
  | 'de'
  | 'it'
  | 'la'
  | string;

export interface Song {
  id: string;
  title: string;
  artist?: string;
  composer?: string;
  lyricist?: string;
  /** Optional playback URL from YouTube or Spotify. */
  playbackUrl?: string;
  language: Language;
  /** Additional languages present in the song (e.g. bilingual) */
  secondaryLanguages?: Language[];
  tags?: string[];
  /** ChordPro-formatted lyrics. Chords wrapped in [brackets]. */
  chordpro: string;
  capo?: number;
  key?: string;
  /** Persisted semitone offset that should be applied when opening the song. */
  preferredTranspose?: number;
  tempo?: number;
  timeSignature?: string;
  /** How it's counted between the beats; absent = straight. */
  feel?: SongFeel;
  sortOrder?: number;
  /** Free-form, user-editable date for the song itself (written/learned/last performed),
   * as YYYY-MM-DD — distinct from `createdAt`/`updatedAt`, which track this record's own
   * history in gigboy rather than anything about the song. */
  date?: string;
  /** Play length in seconds, used to estimate a setlist's total duration. */
  durationSeconds?: number;
  /** How long autoscroll takes to scroll through the whole chart (pauses included), in
   * seconds. Shared by the band, saved from Concert Mode. */
  scrollSeconds?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface HandNoteStroke {
  id: string;
  color: string;
  /** Stroke width in logical pixels, relative to the viewport width used when drawing. */
  width: number;
  /**
   * Normalized points [x0, y0, x1, y1, ...].
   * v1 (default): x = clientX/viewportWidth ∈ [0,1], y = clientY/viewportHeight ∈ [0,1]
   * v2: both x and y are divided by viewportWidth, so y can exceed 1 on tall canvases.
   *     This preserves the aspect ratio of handwriting across different screen sizes.
   */
  points: number[];
  createdAt: string;
}

export interface SongHandNoteDocument {
  authorUid: string;
  authorName?: string | null;
  authorAvatar?: string | null;
  updatedAt: string;
  viewport: {
    width: number;
    height: number;
  };
  /**
   * Coordinate system used for stroke points.
   * Absent / 'v1': legacy — y is normalised by viewport height.
   * 'v2': both x and y are normalised by viewport width — aspect ratio is preserved but
   *        notes drift when viewed on a screen with a different width.
   */
  coordinateSystem?: 'v2' | 'v3';
  strokes: HandNoteStroke[];
  /** Positioned keyboard-typed text annotations placed on the song canvas. */
  textNotes?: TextNote[];
}

export interface TextNote {
  id: string;
  /** Normalized x position (0–1) relative to canvas width. */
  x: number;
  /** Normalized y position (0–1) relative to canvas height. */
  y: number;
  text: string;
  createdAt: string;
}

/**
 * A position anchored to a specific rendered lyric line, so it stays put across reflow —
 * used for notes drawn on song lyrics (see `LyricNoteDocument`), unlike the stage-plot
 * drawing layers above which use a fixed-canvas x/y fraction (`HandNoteStroke`/`TextNote`).
 */
export interface LineAnchor {
  /** Matches ParsedLine.lineId of the chord-lyric/empty line this point is pinned to. */
  lineId: number;
  /**
   * Position relative to that line's own rendered box, as a multiple of its width/height.
   * Deliberately NOT clamped to [0,1] — free-hand notes (loops, arrows, margin scribbles)
   * routinely extend outside the line's own text box, and the line→page mapping is linear,
   * so an unclamped offset still reproduces the exact drawn position after reflow. Clamping
   * this would squash any stroke that isn't drawn precisely on top of the line's text.
   */
  fx: number;
  fy: number;
}

export interface LyricNoteStroke {
  id: string;
  color: string;
  /** Stroke width in CSS pixels. */
  width: number;
  points: LineAnchor[];
  createdAt: string;
}

export interface LyricTextNote extends LineAnchor {
  id: string;
  text: string;
  /** Bubble width in CSS pixels, set by the resize handle. Auto-sized when unset. */
  width?: number;
  /** Bubble height in CSS pixels, set by the resize handle. Fits the text when unset. */
  height?: number;
  createdAt: string;
}

export interface LyricNoteDocument {
  authorUid: string;
  authorName?: string | null;
  authorAvatar?: string | null;
  updatedAt: string;
  strokes: LyricNoteStroke[];
  /** Positioned keyboard-typed text annotations placed on the song lyrics canvas. */
  textNotes?: LyricTextNote[];
}

export interface SongHandNoteAuthor {
  uid: string;
  name: string;
  avatar?: string | null;
}

export interface ParsedLine {
  type: 'chord-lyric' | 'directive' | 'empty' | 'tab' | 'strum' | 'section';
  segments?: ChordSegment[];
  /** Directive name (e.g. "title", "chorus") */
  directive?: string;
  directiveValue?: string;
  raw: string;
  /** Lines inside a {start_of_tab}...{end_of_tab} block (only present when type === 'tab') */
  tabLines?: string[];
  /** Pattern lines (one bar each) inside a {start_of_strum}...{end_of_strum} block (type === 'strum') */
  strumLines?: string[];
  /** Optional label from {start_of_strum: Verse feel} */
  strumLabel?: string;
  /** Section name, e.g. "verse", "chorus" (only present when type === 'section') */
  sectionType?: string;
  /** Custom label from {start_of_verse: Verse 1}, overrides the default section heading */
  sectionLabel?: string;
  /** Content lines nested inside a section block (only present when type === 'section') */
  sectionLines?: ParsedLine[];
  /**
   * Stable per-render index assigned only to positionable lines (chord-lyric/empty),
   * used as the anchor target for hand-drawn/text notes. Set by ChordDisplay, not the parser.
   */
  lineId?: number;
  /**
   * Index of this line within the original chordpro text's `split('\n')`, so a chord
   * occurrence found while rendering can be traced back to an exact source line for
   * a targeted rewrite (e.g. renaming a single chord instance in place).
   */
  sourceLine?: number;
}

export interface ChordSegment {
  chord: string;
  lyric: string;
}
