import { songs } from '../db/schema.js';
import { buildBandCrudRouter } from './bandResources.js';
import { removeNullish } from '../lib/serialize.js';
import { recordSongRevision } from '../lib/songRevisions.js';
import { deleteSongFiles } from '../lib/songFiles.js';
import { httpUrlOrNull } from '../lib/safeUrl.js';

type SongRow = typeof songs.$inferSelect;

export function toApi(row: SongRow) {
  return removeNullish({
    id: row.id,
    title: row.title,
    artist: row.artist,
    composer: row.composer,
    lyricist: row.lyricist,
    playbackUrl: row.playbackUrl,
    language: row.language,
    secondaryLanguages: row.secondaryLanguages,
    tags: row.tags,
    chordpro: row.chordpro,
    capo: row.capo,
    key: row.key,
    preferredTranspose: row.preferredTranspose,
    tempo: row.tempo,
    timeSignature: row.timeSignature,
    sortOrder: row.sortOrder,
    date: row.date,
    durationSeconds: row.durationSeconds,
    scrollSeconds: row.scrollSeconds,
    createdAt: row.createdAt?.toISOString(),
    updatedAt: row.updatedAt?.toISOString(),
  });
}

// scrollSeconds is deliberately absent: it's saved through songScroll.ts, so a song-form save
// (a full replace) leaves it alone.
function fromBody(body: Record<string, unknown>, id: string, bandId: string) {
  return {
    id,
    bandId,
    userId: null,
    title: typeof body.title === 'string' ? body.title : '',
    artist: (body.artist as string | undefined) ?? null,
    composer: (body.composer as string | undefined) ?? null,
    lyricist: (body.lyricist as string | undefined) ?? null,
    playbackUrl: httpUrlOrNull(body.playbackUrl),
    language: typeof body.language === 'string' ? body.language : 'en',
    secondaryLanguages: (body.secondaryLanguages as string[] | undefined) ?? null,
    tags: (body.tags as string[] | undefined) ?? null,
    chordpro: typeof body.chordpro === 'string' ? body.chordpro : '',
    capo: (body.capo as number | undefined) ?? null,
    key: (body.key as string | undefined) ?? null,
    preferredTranspose: (body.preferredTranspose as number | undefined) ?? null,
    tempo: (body.tempo as number | undefined) ?? null,
    timeSignature: (body.timeSignature as string | undefined) ?? null,
    sortOrder: (body.sortOrder as number | undefined) ?? null,
    date: (body.date as string | undefined) ?? null,
    durationSeconds: (body.durationSeconds as number | undefined) ?? null,
    updatedAt: new Date(),
  };
}

export const bandSongsRouter = buildBandCrudRouter({
  table: songs,
  idColumn: songs.id,
  bandIdColumn: songs.bandId,
  resourceKey: 'song',
  pluralKey: 'songs',
  itemType: 'song',
  toApi,
  fromBody,
  partialUpdates: true,
  afterWrite: async ({ row, prevRow, req }) => {
    await recordSongRevision({
      songRow: row as SongRow,
      prevSongRow: prevRow as SongRow | null,
      editorUserId: req.userId ?? null,
    });
  },
  // song_recordings/attachments cascade-delete their DB rows with the song; their files don't
  // clean up on their own (see deleteSongFiles). Query them before the row — and its cascade — is gone.
  beforeDelete: async ({ row }) => {
    await deleteSongFiles((row as SongRow).id);
  },
});
