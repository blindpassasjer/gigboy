import { eq, getTableColumns, inArray } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { db } from '../db/client.js';
import {
  attachments,
  handNotes,
  recordingComments,
  songMemberPrefs,
  songRecordings,
  songRevisions,
  users,
} from '../db/schema.js';

type Row = Record<string, unknown>;

/**
 * Everything that hangs on a song and goes with it when its row is deleted (database cascade).
 * In the order it has to be put back: comments refer to their recording.
 */
const BELONGINGS = {
  recordings: { table: songRecordings, songId: songRecordings.songId, person: 'recorderUserId', needsPerson: false },
  recordingComments: { table: recordingComments, songId: recordingComments.songId, person: 'authorUserId', needsPerson: false },
  attachments: { table: attachments, songId: attachments.songId, person: 'uploaderUserId', needsPerson: false },
  handNotes: { table: handNotes, songId: handNotes.songId, person: 'authorUserId', needsPerson: true },
  revisions: { table: songRevisions, songId: songRevisions.songId, person: 'editorUserId', needsPerson: false },
  memberPrefs: { table: songMemberPrefs, songId: songMemberPrefs.songId, person: 'userId', needsPerson: true },
} as const;

type Kind = keyof typeof BELONGINGS;
const KINDS = Object.keys(BELONGINGS) as Kind[];

/** As stored in the trash next to the song: raw rows, with dates as text once they are JSON. */
export type SongBelongings = Partial<Record<Kind, Row[]>>;

export async function collectSongBelongings(songId: string): Promise<SongBelongings> {
  const found = await Promise.all(KINDS.map(async (kind) => {
    const { table, songId: column } = BELONGINGS[kind];
    return [kind, await db.select().from(table as PgTable).where(eq(column, songId))] as const;
  }));
  return Object.fromEntries(found);
}

/** Dates came out of the trash as text; the database wants them as dates again. */
function reviveDates(table: PgTable, row: Row): Row {
  const columns = getTableColumns(table);
  return Object.fromEntries(Object.entries(row)
    .filter(([key]) => key in columns)
    .map(([key, value]) => [key, columns[key].dataType === 'date' && typeof value === 'string' ? new Date(value) : value]));
}

/** Puts back what `collectSongBelongings` found. Call right after the song itself is back, in the same transaction. */
export async function restoreSongBelongings(tx: Pick<typeof db, 'select' | 'insert'>, belongings: SongBelongings): Promise<void> {
  const people = new Set(KINDS.flatMap((kind) => (belongings[kind] ?? []).map((row) => row[BELONGINGS[kind].person] as string | null)));
  const ids = [...people].filter((id): id is string => Boolean(id));
  const existing = new Set(ids.length > 0
    ? (await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids))).map((user) => user.id)
    : []);

  for (const kind of KINDS) {
    const { table, person, needsPerson } = BELONGINGS[kind];
    const rows = (belongings[kind] ?? [])
      .map((row): Row => (existing.has(row[person] as string) ? row : { ...row, [person]: null }))
      // Someone's own notes and capo go with their account.
      .filter((row) => !needsPerson || row[person] !== null)
      .map((row) => reviveDates(table, row));
    if (rows.length > 0) await tx.insert(table as PgTable).values(rows);
  }
}

/** The stored files of a song's recordings and PDFs. */
export function belongingsStorageKeys(belongings: SongBelongings | undefined): string[] {
  return [...(belongings?.recordings ?? []), ...(belongings?.attachments ?? [])]
    .map((row) => row.storageKey)
    .filter((key): key is string => typeof key === 'string' && key !== '');
}
