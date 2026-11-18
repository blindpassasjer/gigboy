import { type AnyPgColumn, pgTable, text, integer, bigint, timestamp, jsonb, boolean, primaryKey, check, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    emailLower: text('email_lower').notNull().unique(),
    username: text('username').notNull().unique(),
    // Null for accounts that sign in only by passkey or emailed link (see server/lib/authConfig.ts).
    passwordHash: text('password_hash'),
    avatar: text('avatar'),
    fullName: text('full_name'),
    // Preferred interface language (BCP 47 code such as 'nb' or 'pt-BR'). Null means "follow the browser".
    language: text('language'),
    role: text('role').notNull().default('member'),
    // Admin-assigned storage cap for this user's uploads. Null means "use the default"
    // (see DEFAULT_STORAGE_QUOTA_BYTES in server/lib/storageQuota.ts). bigint, not integer —
    // quota values in bytes (e.g. 5GB = 5368709120) exceed Postgres's int32 range.
    storageQuotaBytes: bigint('storage_quota_bytes', { mode: 'number' }),
    // Who invited this account to the server: the admin behind a server invite, or the band
    // member behind a band invite that let them sign up. Null for the bootstrap admin, accounts
    // that predate this column, and when the inviter's account is deleted.
    invitedById: text('invited_by_id').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
    // Per-user app preferences (see server/lib/userPreferences.ts). Follows the user across devices.
    preferences: jsonb('preferences').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('users_role_check', sql`${table.role} in ('member', 'admin')`)],
);

export const sessions = pgTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** WebAuthn credentials. `id` is the credential ID (base64url), as the browser reports it. */
export const passkeys = pgTable('passkeys', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  publicKey: text('public_key').notNull(), // base64url COSE public key
  counter: bigint('counter', { mode: 'number' }).notNull().default(0),
  transports: jsonb('transports').$type<string[]>().notNull().default([]),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

/**
 * A pending emailed sign-in: a link token and a 6-digit code, either of which signs in once.
 * Only hashes are stored. At most one row per user — requesting a new email replaces it.
 */
export const loginCodes = pgTable('login_codes', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  linkTokenHash: text('link_token_hash').notNull().unique(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bands = pgTable('bands', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  icon: text('icon'),
  logo: text('logo'),
  ownerId: text('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // Who may create band invite links that let newcomers create an account on the server:
  // 'none', 'owner' (the band's owner) or 'editors' (owner and editors). Set by site admins only.
  memberSignup: text('member_signup').notNull().default('none'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('bands_member_signup_check', sql`${table.memberSignup} in ('none', 'owner', 'editors')`),
]);

export const bandMembers = pgTable(
  'band_members',
  {
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('editor'),
    // The member whose band invite link this member joined through. Null for the band's creator
    // and for members who joined before this column existed.
    invitedById: text('invited_by_id').references(() => users.id, { onDelete: 'set null' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.bandId, table.userId] }),
    check('band_members_role_check', sql`${table.role} in ('editor', 'viewer')`),
  ],
);

export const bandInvites = pgTable('band_invites', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  inviterId: text('inviter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('editor'),
  status: text('status').notNull().default('pending'),
  // Lets someone without an account create one from this link (joining the band in the same
  // step), instead of needing a separate server invite from an admin first.
  allowSignup: boolean('allow_signup').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (table) => [
  check('band_invites_status_check', sql`${table.status} in ('pending', 'revoked')`),
]);

export const userInvites = pgTable('user_invites', {
  id: text('id').primaryKey(),
  inviterId: text('inviter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  email: text('email'),
  role: text('role').notNull().default('member'),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedUserId: text('accepted_user_id').references(() => users.id, { onDelete: 'set null' }),
}, (table) => [
  check('user_invites_status_check', sql`${table.status} in ('pending', 'revoked', 'accepted')`),
]);

export const songs = pgTable(
  'songs',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    artist: text('artist'),
    /** Who wrote the music / the lyrics; exported as ChordPro {composer} and {lyricist}. */
    composer: text('composer'),
    lyricist: text('lyricist'),
    playbackUrl: text('playback_url'),
    language: text('language').notNull(),
    secondaryLanguages: jsonb('secondary_languages').$type<string[]>(),
    tags: jsonb('tags').$type<string[]>(),
    chordpro: text('chordpro').notNull(),
    capo: integer('capo'),
    key: text('key'),
    preferredTranspose: integer('preferred_transpose'),
    tempo: integer('tempo'),
    timeSignature: text('time_signature'),
    sortOrder: integer('sort_order'),
    /** Free-form, user-editable date for the song itself (e.g. when it was written, learned,
     * or last performed) — distinct from `createdAt`/`updatedAt`, which track this row's
     * own history in gigboy. Stored as plain YYYY-MM-DD text, not a timestamp. */
    date: text('date'),
    /** Play length in seconds, used to estimate a setlist's total duration. */
    durationSeconds: integer('duration_seconds'),
    /** How long autoscroll takes to scroll through the whole chart, pauses included. Shared by
     * the band and saved from Concert Mode, not the song form (so not part of song revisions). */
    scrollSeconds: integer('scroll_seconds'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

/**
 * Per-member overrides for a song. Today just a personal transpose offset (e.g. a horn
 * player reading in a different key than the shared chart's `songs.preferred_transpose`).
 * One row per (song, user); absence means "use the band default".
 */
export const songMemberPrefs = pgTable(
  'song_member_prefs',
  {
    songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    transpose: integer('transpose').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.songId, table.userId] })],
);

/**
 * Append-only edit history for a song. Each row is a full snapshot of the editable fields
 * as they stood after a save. Newest row = current state. Rapid successive saves by the
 * same editor are coalesced (see server/lib/songRevisions.ts) and the list is capped per
 * song, so this stays text-only and small.
 */
export const songRevisions = pgTable(
  'song_revisions',
  {
    id: text('id').primaryKey(),
    songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    editorUserId: text('editor_user_id').references(() => users.id, { onDelete: 'set null' }),
    editorDisplayName: text('editor_display_name'),
    editorAvatar: text('editor_avatar'),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const songLists = pgTable(
  'song_lists',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    songIds: jsonb('song_ids').$type<string[]>().notNull().default([]),
    folderId: text('folder_id'),
    icon: text('icon'),
    sortOrder: integer('sort_order'),
  },
);

export const setlists = pgTable(
  'setlists',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    icon: text('icon'),
    songIds: jsonb('song_ids').$type<string[]>().notNull().default([]),
    songNotes: jsonb('song_notes').$type<Record<string, string>>(),
    /** Breaks between sets, keyed by their `break:<id>` entry in song_ids. */
    breaks: jsonb('breaks').$type<Record<string, { label?: string; minutes?: number }>>(),
    sortOrder: integer('sort_order'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

/** A named run of gigs (e.g. "Summer 2026"). Gigs may also stand alone, with no tour. */
export const tours = pgTable('tours', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon'),
  sortOrder: integer('sort_order'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A show or a rehearsal on the band calendar (see `kind`). */
export const gigs = pgTable(
  'gigs',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    /** 'gig' (a show) or 'rehearsal'. Rehearsals are never listed on press kits or other public pages. */
    kind: text('kind').notNull().default('gig'),
    /** Band songs to play (a gig) or work on (a rehearsal), in order. Stored loosely (not FKs), like setlist song ids. */
    songIds: jsonb('song_ids').$type<string[]>(),
    /** Band song lists attached the same way, on top of the one setlist in setlistId. */
    songListIds: jsonb('song_list_ids').$type<string[]>(),
    /** Deleting a tour keeps its gigs; they just become ungrouped. */
    tourId: text('tour_id').references(() => tours.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    /** Show start (on stage) — the date of the gig is derived from this. */
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** Day-of-show schedule, all optional. */
    getInAt: timestamp('get_in_at', { withTimezone: true }),
    soundCheckAt: timestamp('sound_check_at', { withTimezone: true }),
    /** IANA zone the gig was entered in, e.g. "Europe/Oslo" — kept for display; feed times are UTC. */
    timezone: text('timezone'),
    venue: text('venue'),
    address: text('address'),
    /** Venue-side contact (promoter, sound engineer, ...). */
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    notes: text('notes'),
    /** Attached band resources; set null if the resource is later deleted. */
    setlistId: text('setlist_id').references(() => setlists.id, { onDelete: 'set null' }),
    pressKitId: text('press_kit_id').references(() => pressKits.id, { onDelete: 'set null' }),
    riderId: text('rider_id').references(() => bandRiders.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('confirmed'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('gigs_status_check', sql`${table.status} in ('confirmed', 'tentative', 'cancelled')`),
    check('gigs_kind_check', sql`${table.kind} in ('gig', 'rehearsal')`),
  ],
);

/**
 * One member's answer to "can you make it?" for one gig or rehearsal: 'yes', 'no' or 'maybe'.
 * No row means the member hasn't answered. Rows of members who later leave the band are kept but
 * not listed (the API joins band_members), so they reappear if the member rejoins.
 */
export const gigAvailability = pgTable(
  'gig_availability',
  {
    gigId: text('gig_id').notNull().references(() => gigs.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.gigId, table.userId] }),
    check('gig_availability_status_check', sql`${table.status} in ('yes', 'no', 'maybe')`),
  ],
);

/**
 * Per-member iCal subscription token. Calendar apps can't send cookies, so the URL token is the
 * credential — but it's bound to a user and re-checked against band_members on every fetch, so a
 * member who is removed from the band loses the feed even though they still know the URL.
 */
export const calendarFeeds = pgTable(
  'calendar_feeds',
  {
    token: text('token').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('calendar_feeds_status_check', sql`${table.status} in ('active', 'revoked')`),
    // At most one live link per member per band, even if two requests race to create one.
    uniqueIndex('calendar_feeds_one_active_idx').on(table.bandId, table.userId).where(sql`${table.status} = 'active'`),
  ],
);

/** One hand-drawn/typed note document per (song, author) — mirrors src/lib/songHandNotes.ts's Firestore shape. */
export const handNotes = pgTable(
  'hand_notes',
  {
    id: text('id').primaryKey(),
    songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    authorUserId: text('author_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    authorName: text('author_name'),
    authorAvatar: text('author_avatar'),
    strokes: jsonb('strokes').$type<unknown[]>().notNull().default([]),
    textNotes: jsonb('text_notes').$type<unknown[]>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('hand_notes_song_author_unique').on(table.songId, table.authorUserId),
  ],
);

/** Voice-memo style recordings attached to a song — mirrors src/lib/songRecordings.ts's Firestore + Storage shape. */
export const songRecordings = pgTable(
  'song_recordings',
  {
    id: text('id').primaryKey(),
    songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    storageKey: text('storage_key').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    mimeType: text('mime_type').notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    waveformBars: jsonb('waveform_bars').$type<number[]>(),
    recorderUserId: text('recorder_user_id').references(() => users.id, { onDelete: 'set null' }),
    recorderDisplayName: text('recorder_display_name'),
    recorderAvatar: text('recorder_avatar'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

/**
 * Per-band chord voicing overrides — the fingering a band actually plays for a given chord
 * name, replacing the built-in diagram in `src/data/{guitar,ukulele}Chords.ts` (and filling
 * gaps where there's no built-in). `frets` uses the same shape as those tables: one entry
 * per string, `-1` muted, `0` open, otherwise the fret number.
 */
export const bandChordVoicings = pgTable(
  'band_chord_voicings',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    instrument: text('instrument').notNull(),
    chordName: text('chord_name').notNull(),
    frets: jsonb('frets').$type<number[]>().notNull(),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('band_chord_voicings_band_instrument_chord_unique').on(table.bandId, table.instrument, table.chordName),
    check('band_chord_voicings_instrument_check', sql`${table.instrument} in ('guitar', 'ukulele')`),
  ],
);

/**
 * Comments on a song recording — either a general note (`atMs` null) or one pinned to a
 * moment in the take (`atMs` set). Any band member can post; edit/delete is author-only
 * (or a band editor). `songId`/`bandId` are denormalized for cheap auth scoping.
 */
export const recordingComments = pgTable(
  'recording_comments',
  {
    id: text('id').primaryKey(),
    recordingId: text('recording_id').notNull().references(() => songRecordings.id, { onDelete: 'cascade' }),
    songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    authorUserId: text('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    authorDisplayName: text('author_display_name'),
    authorAvatar: text('author_avatar'),
    atMs: integer('at_ms'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const attachments = pgTable('attachments', {
  id: text('id').primaryKey(),
  songId: text('song_id').notNull().references(() => songs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  storageKey: text('storage_key').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  uploaderUserId: text('uploader_user_id').references(() => users.id, { onDelete: 'set null' }),
  uploaderDisplayName: text('uploader_display_name'),
  uploaderAvatar: text('uploader_avatar'),
});

export const trashItems = pgTable(
  'trash_items',
  {
    id: text('id').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(),
    payload: jsonb('payload').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
    purgeAt: timestamp('purge_at', { withTimezone: true }).notNull(),
  },
);

/**
 * Ephemeral "now playing" state for a live setlist run — one row per setlist. The host's
 * Concert Mode pushes song/page/transpose here; followers' screens read it. Only the
 * position fields matter; the live subscriber list + current host are tracked in-process
 * (see server/routes/setlistSessions.ts), not here.
 */
export const setlistSessions = pgTable('setlist_sessions', {
  setlistId: text('setlist_id').primaryKey().references(() => setlists.id, { onDelete: 'cascade' }),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  songIndex: integer('song_index').notNull().default(0),
  pageIndex: integer('page_index').notNull().default(0),
  /** The chart line at the top of the leader's page. Page breaks depend on each screen's
   * size and text size, so followers turn to the page holding this line, not to pageIndex. */
  lineId: integer('line_id'),
  /** The last chart line on the leader's page, so a follower with smaller pages knows the
   * leader's page carries on past its own. */
  lastLineId: integer('last_line_id'),
  transpose: integer('transpose').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bandRiders = pgTable('band_riders', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon'),
  hospitalityNotes: text('hospitality_notes'),
  logisticsNotes: text('logistics_notes'),
  items: jsonb('items').$type<unknown[]>().notNull().default([]),
  drawingLayers: jsonb('drawing_layers').$type<unknown[]>().notNull().default([]),
  publicShareEnabled: boolean('public_share_enabled').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const pressKits = pgTable('press_kits', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon'),
  richText: text('rich_text').notNull().default(''),
  imageIds: jsonb('image_ids').$type<string[]>().notNull().default([]),
  videoUrls: jsonb('video_urls').$type<string[]>().notNull().default([]),
  selectedVideoUrls: jsonb('selected_video_urls').$type<string[]>().notNull().default([]),
  presaveReleaseName: text('presave_release_name'),
  presaveReleaseDate: text('presave_release_date'),
  presaveUrls: jsonb('presave_urls').$type<string[]>().notNull().default([]),
  selectedPresaveUrls: jsonb('selected_presave_urls').$type<string[]>().notNull().default([]),
  /** Gigs listed as dates on the shared press kit. Picking a gig here is the opt-in to publish it. */
  gigIds: jsonb('gig_ids').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
});

export const pressKitImages = pgTable('press_kit_images', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  storageKey: text('storage_key').notNull(),
  thumbStorageKey: text('thumb_storage_key').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  thumbSizeBytes: integer('thumb_size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
});

export const pressKitShares = pgTable(
  'press_kit_shares',
  {
    token: text('token').primaryKey(),
    bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
    kitId: text('kit_id').notNull().references(() => pressKits.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('press_kit_shares_status_check', sql`${table.status} in ('active', 'revoked')`)],
);

/** Band logo asset library — clones press_kit_images' shape. bands.logo stores the selected asset's servable URL. */
export const bandLogos = pgTable('band_logos', {
  id: text('id').primaryKey(),
  bandId: text('band_id').notNull().references(() => bands.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  thumbStorageKey: text('thumb_storage_key').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  thumbSizeBytes: integer('thumb_size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
});

export const feedback = pgTable('feedback', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  email: text('email'),
  message: text('message').notNull(),
  page: text('page'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
