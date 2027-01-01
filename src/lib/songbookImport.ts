import { parseFeel } from '../utils/feel';
import JSZip from 'jszip';
import i18n from '../i18n';
import type { Gig, GigStatus, InputList, PressKit, Setlist, SetlistBreak, Song, SongHandNoteDocument, SongList, StageplotItem, Tour } from '../types';
import type { PressKitImage } from './dataClient/types';
import { generateId } from './uuid';
import { newBreakId } from './setlistBreaks';
import { parseImportedSongText } from '../utils/songImport';
import { parseImportedSongListJson, type ImportedSongListDraft } from '../utils/songListImport';
import { parseImportedSetlistJson, type ImportedSetlistDraft } from '../utils/setlistImport';
import { parseImportedRiderJson, type ImportedRiderDraft } from '../utils/riderImport';
import { parseImportedPressKitJson, type ImportedPressKitDraft } from '../utils/pressKitImport';

/**
 * Reads a whole-account ZIP made by "Export your data" (lib/songbookExport) back in: every band
 * folder becomes a plan the profile page can import into a new or existing band. Matching is by
 * name (title + artist for songs), never by id, since ids are local to the install that exported.
 */

type SongFields = Omit<Song, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'>;

export interface ImportRecording {
  name: string;
  blob: Blob;
}

export interface ImportSong {
  fields: SongFields;
  recordings: ImportRecording[];
}

export interface ImportPressKit extends ImportedPressKitDraft {
  /** Image files from the band's images/ folder that this kit uses, matched by file name. */
  imageFiles: File[];
}

export interface ImportGig {
  kind: 'gig' | 'rehearsal';
  title: string;
  status: GigStatus;
  startsAt: string;
  endsAt?: string;
  getInAt?: string;
  soundCheckAt?: string;
  timezone?: string;
  venue?: string;
  address?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  notes?: string;
  tour?: string;
  setlist?: string;
  technicalRider?: string;
  pressKit?: string;
  songs: { title: string; artist?: string | null }[];
  songLists: string[];
}

export interface ImportBand {
  /** Folder name inside bands/, unique within the archive. */
  folder: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  songs: ImportSong[];
  songLists: ImportedSongListDraft[];
  setlists: ImportedSetlistDraft[];
  riders: ImportedRiderDraft[];
  pressKits: ImportPressKit[];
  tours: { name: string; icon?: string }[];
  gigs: ImportGig[];
  recordingCount: number;
  /** Files in the archive that couldn't be read. */
  problems: string[];
}

export interface SongbookImportPlan {
  bands: ImportBand[];
}

const GIG_STATUSES: GigStatus[] = ['confirmed', 'tentative', 'cancelled'];

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

function mimeFromAudioExtension(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const known: Record<string, string> = {
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
  };
  return known[ext] ?? 'application/octet-stream';
}

function mimeFromImageExtension(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'svg') return 'image/svg+xml';
  return `image/${ext || 'jpeg'}`;
}

const EXPORT_HEADER_LINE = /^\{(title|artist|key|capo|tempo|time):.*\}$/;

/** Undoes songToChordPro in lib/songbookExport: drops the directive block it puts above the chart. */
function stripExportHeader(raw: string): string {
  const text = raw.replace(/\r\n/g, '\n');
  const split = text.indexOf('\n\n');
  if (split < 0) return text;
  const header = text.slice(0, split).split('\n');
  return header.every((line) => EXPORT_HEADER_LINE.test(line)) ? text.slice(split + 2) : text;
}

export function songMatchKey(title: string, artist?: string | null): string {
  return `${title.trim().toLowerCase()}\u0000${(artist ?? '').trim().toLowerCase()}`;
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** The archive isn't a gigboy export (or is damaged). The message is shown to the person as is. */
export class SongbookImportError extends Error {}

export async function readSongbookExport(data: ArrayBuffer | Blob | Uint8Array): Promise<SongbookImportPlan> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new SongbookImportError(i18n.t('dataImport.notZip'));
  }

  const folders = new Set<string>();
  for (const path of Object.keys(zip.files)) {
    const match = /^bands\/([^/]+)\//.exec(path);
    if (match) folders.add(match[1]);
  }
  if (folders.size === 0) {
    throw new SongbookImportError(i18n.t('dataImport.notGigboyExport'));
  }

  const bands: ImportBand[] = [];
  for (const folder of [...folders].sort()) {
    bands.push(await readBandFolder(zip, folder));
  }
  return { bands };
}

function filesIn(zip: JSZip, prefix: string): JSZip.JSZipObject[] {
  return Object.values(zip.files).filter((entry) => !entry.dir && entry.name.startsWith(prefix));
}

async function readBandFolder(zip: JSZip, folder: string): Promise<ImportBand> {
  const root = `bands/${folder}/`;
  const problems: string[] = [];
  const band: ImportBand = {
    folder,
    name: folder,
    songs: [],
    songLists: [],
    setlists: [],
    riders: [],
    pressKits: [],
    tours: [],
    gigs: [],
    recordingCount: 0,
    problems,
  };

  // band.json: the band's details and every song's full fields (exports from before it existed
  // have only the .cho files, which still import with title, artist, key, capo, tempo and time).
  let bandRecord: Record<string, unknown> | null = null;
  const bandJson = zip.file(`${root}band.json`);
  if (bandJson) {
    try {
      const parsed = JSON.parse(await bandJson.async('string')) as unknown;
      if (typeof parsed === 'object' && parsed !== null && (parsed as Record<string, unknown>).type === 'gigboy.band') {
        bandRecord = parsed as Record<string, unknown>;
      }
    } catch {
      problems.push(`${folder}/band.json`);
    }
  }
  if (bandRecord) {
    band.name = str(bandRecord.name)?.trim() ?? folder;
    band.description = str(bandRecord.description);
    band.icon = str(bandRecord.icon);
    band.color = str(bandRecord.color);
  } else {
    band.name = folder.replace(/[-_]+/g, ' ').trim() || folder;
  }

  const songMetaByFile = new Map<string, Record<string, unknown>>();
  for (const entry of Array.isArray(bandRecord?.songs) ? bandRecord.songs : []) {
    if (typeof entry === 'object' && entry !== null && typeof (entry as Record<string, unknown>).file === 'string') {
      songMetaByFile.set((entry as Record<string, unknown>).file as string, entry as Record<string, unknown>);
    }
  }

  // Recordings sit in recordings/<song folder>/<file>; group them by that folder first.
  const recordingsByFolder = new Map<string, ImportRecording[]>();
  for (const entry of filesIn(zip, `${root}recordings/`)) {
    const rest = entry.name.slice(`${root}recordings/`.length);
    const [songFolder, fileName] = rest.split('/');
    if (!songFolder || !fileName || fileName.startsWith('_')) continue;
    const bytes = await entry.async('uint8array');
    const blob = new Blob([bytes as BlobPart], { type: mimeFromAudioExtension(fileName) });
    const list = recordingsByFolder.get(songFolder) ?? [];
    list.push({ name: fileName.replace(/\.[^/.]+$/, ''), blob });
    recordingsByFolder.set(songFolder, list);
  }
  const claimedRecordingFolders = new Set<string>();

  for (const entry of filesIn(zip, `${root}songs/`).sort((a, b) => a.name.localeCompare(b.name))) {
    const fileName = baseName(entry.name);
    if (!fileName.toLowerCase().endsWith('.cho')) continue;
    try {
      const raw = await entry.async('string');
      const draft = parseImportedSongText(fileName, raw);
      const meta = songMetaByFile.get(fileName);
      const fields: SongFields = {
        title: str(meta?.title) ?? draft.title,
        artist: meta ? str(meta.artist) : draft.artist,
        composer: meta ? str(meta.composer) : draft.composer,
        lyricist: meta ? str(meta.lyricist) : draft.lyricist,
        language: (str(meta?.language) ?? draft.language ?? 'en') as Song['language'],
        secondaryLanguages: meta ? (strings(meta.secondaryLanguages) as Song['secondaryLanguages']) : draft.secondaryLanguages,
        tags: meta ? strings(meta.tags) : draft.tags,
        key: meta ? str(meta.key) : draft.key,
        capo: meta ? num(meta.capo) : draft.capo,
        preferredTranspose: meta ? num(meta.preferredTranspose) : undefined,
        tempo: meta ? num(meta.tempo) : draft.tempo,
        timeSignature: meta ? str(meta.timeSignature) : draft.timeSignature,
        feel: meta ? parseFeel(meta.feel) : undefined,
        date: meta ? str(meta.date) : undefined,
        durationSeconds: meta ? num(meta.durationSeconds) : undefined,
        scrollSeconds: meta ? num(meta.scrollSeconds) : undefined,
        playbackUrl: meta ? str(meta.playbackUrl) : undefined,
        // With band.json, the chart is exactly what followed the export's header block.
        chordpro: meta ? stripExportHeader(raw) : draft.chordpro,
      };
      const recordingsFolder = str(meta?.recordingsFolder);
      // Two songs with the same title share one recordings folder; give it to the first only.
      let recordings: ImportRecording[] = [];
      if (recordingsFolder && !claimedRecordingFolders.has(recordingsFolder)) {
        recordings = recordingsByFolder.get(recordingsFolder) ?? [];
        claimedRecordingFolders.add(recordingsFolder);
      }
      band.songs.push({ fields, recordings });
      band.recordingCount += recordings.length;
    } catch {
      problems.push(`${folder}/songs/${fileName}`);
    }
  }

  const readJsonItems = async <T>(subfolder: string, parse: (raw: string, name: string) => T): Promise<T[]> => {
    const items: T[] = [];
    for (const entry of filesIn(zip, `${root}${subfolder}/`).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.name.toLowerCase().endsWith('.json')) continue;
      try {
        items.push(parse(await entry.async('string'), baseName(entry.name)));
      } catch {
        problems.push(`${folder}/${entry.name.slice(root.length)}`);
      }
    }
    return items;
  };

  band.songLists = await readJsonItems('songlists', parseImportedSongListJson);
  band.setlists = await readJsonItems('setlists', parseImportedSetlistJson);
  band.riders = await readJsonItems('technical-riders', parseImportedRiderJson);

  const imageEntries = filesIn(zip, `${root}images/`).filter((entry) => !baseName(entry.name).startsWith('_'));
  const kitDrafts = await readJsonItems('press-kits', parseImportedPressKitJson);
  for (const kit of kitDrafts) {
    const imageFiles: File[] = [];
    for (const ref of kit.images) {
      const entry = imageEntries.find((candidate) => baseName(candidate.name).toLowerCase() === ref.filename.toLowerCase());
      if (!entry) continue;
      const bytes = await entry.async('uint8array');
      imageFiles.push(new File([bytes as BlobPart], baseName(entry.name), { type: mimeFromImageExtension(entry.name) }));
    }
    band.pressKits.push({ ...kit, imageFiles });
  }

  const gigsJson = zip.file(`${root}gigs/gigs.json`);
  if (gigsJson) {
    try {
      const record = JSON.parse(await gigsJson.async('string')) as Record<string, unknown>;
      if (record.type !== 'gigboy.gigs') throw new Error('not gigs');
      band.tours = (Array.isArray(record.tours) ? record.tours : [])
        .filter((t): t is Record<string, unknown> => typeof t === 'object' && t !== null && typeof t.name === 'string' && t.name.trim() !== '')
        .map((t) => ({ name: (t.name as string).trim(), icon: str(t.icon) }));
      band.gigs = (Array.isArray(record.gigs) ? record.gigs : [])
        .filter((g): g is Record<string, unknown> => typeof g === 'object' && g !== null)
        .filter((g) => typeof g.startsAt === 'string' && !Number.isNaN(Date.parse(g.startsAt)))
        .map((g) => ({
          kind: g.kind === 'rehearsal' ? 'rehearsal' : 'gig',
          title: typeof g.title === 'string' ? g.title : '',
          status: GIG_STATUSES.find((s) => s === g.status) ?? 'confirmed',
          startsAt: g.startsAt as string,
          endsAt: str(g.endsAt),
          getInAt: str(g.getInAt),
          soundCheckAt: str(g.soundCheckAt),
          timezone: str(g.timezone),
          venue: str(g.venue),
          address: str(g.address),
          contactName: str(g.contactName),
          contactPhone: str(g.contactPhone),
          contactEmail: str(g.contactEmail),
          notes: str(g.notes),
          tour: str(g.tour),
          setlist: str(g.setlist),
          technicalRider: str(g.technicalRider),
          pressKit: str(g.pressKit),
          songs: (Array.isArray(g.songs) ? g.songs : [])
            .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null && typeof s.title === 'string')
            .map((s) => ({ title: s.title as string, artist: typeof s.artist === 'string' ? s.artist : null })),
          songLists: strings(g.songLists),
        }));
    } catch {
      problems.push(`${folder}/gigs/gigs.json`);
    }
  }

  return band;
}

/** What importing needs from the data layer; the app passes dataClient, tests pass fakes. */
export interface SongbookImportApi {
  songs: { list(bandId: string): Promise<Song[]>; create(bandId: string, item: Song): Promise<Song> };
  songLists: { list(bandId: string): Promise<SongList[]>; create(bandId: string, item: SongList): Promise<SongList> };
  setlists: { list(bandId: string): Promise<Setlist[]>; create(bandId: string, item: Setlist): Promise<Setlist> };
  riders: { list(bandId: string): Promise<InputList[]>; create(bandId: string, item: InputList): Promise<InputList> };
  pressKits: { list(bandId: string): Promise<PressKit[]>; create(bandId: string, item: PressKit): Promise<PressKit>; update(bandId: string, item: PressKit): Promise<PressKit> };
  tours: { list(bandId: string): Promise<Tour[]>; create(bandId: string, item: Tour): Promise<Tour> };
  gigs: { list(bandId: string): Promise<Gig[]>; create(bandId: string, item: Gig): Promise<Gig> };
  uploadPressKitImage(bandId: string, file: File): Promise<PressKitImage | null>;
  uploadRecording(bandId: string, songId: string, recording: ImportRecording): Promise<void>;
}

export type ImportKind = 'songs' | 'songLists' | 'setlists' | 'riders' | 'pressKits' | 'tours' | 'gigs' | 'recordings' | 'images';

export interface BandImportResult {
  added: Record<ImportKind, number>;
  /** Already in the band (same name, or same title and artist for songs), so left alone. */
  skipped: Record<ImportKind, number>;
  failed: string[];
}

function counts(): Record<ImportKind, number> {
  return { songs: 0, songLists: 0, setlists: 0, riders: 0, pressKits: 0, tours: 0, gigs: 0, recordings: 0, images: 0 };
}

function gigKey(title: string, startsAt: string): string {
  return `${title.trim().toLowerCase()}\u0000${new Date(startsAt).getTime()}`;
}

/** Items may share a name; links by name go to the first. */
function remember(idByKey: Map<string, string>, key: string, id: string) {
  if (!idByKey.has(key)) idByKey.set(key, id);
}

/**
 * Adds one band folder's content to `bandId`. Safe to run twice: anything the band already has
 * (matched by name) is skipped, so a second import only fills in what's missing. Songs are
 * created first so lists, setlists and gigs can point at them.
 */
export async function importBandIntoBand(
  api: SongbookImportApi,
  bandId: string,
  bandName: string,
  plan: ImportBand,
  onProgress?: (done: number, total: number) => void,
): Promise<BandImportResult> {
  const result: BandImportResult = { added: counts(), skipped: counts(), failed: [] };
  const total = plan.songs.length + plan.recordingCount + plan.songLists.length + plan.setlists.length
    + plan.riders.length + plan.pressKits.length + plan.tours.length + plan.gigs.length;
  let done = 0;
  const step = () => { done += 1; onProgress?.(done, total); };

  const [songs, songLists, setlists, riders, pressKits, tours, gigs] = await Promise.all([
    api.songs.list(bandId),
    api.songLists.list(bandId),
    api.setlists.list(bandId),
    api.riders.list(bandId),
    api.pressKits.list(bandId),
    api.tours.list(bandId),
    api.gigs.list(bandId),
  ]);

  const songIdByKey = new Map(songs.map((song) => [songMatchKey(song.title, song.artist), song.id]));
  const songsBefore = new Set(songIdByKey.keys());
  let songOrder = songs.reduce((max, song) => Math.max(max, song.sortOrder ?? -1), -1) + 1;
  for (const { fields, recordings } of plan.songs) {
    const key = songMatchKey(fields.title, fields.artist);
    if (songsBefore.has(key)) {
      result.skipped.songs += 1;
      result.skipped.recordings += recordings.length;
      step();
      recordings.forEach(step);
      continue;
    }
    const now = new Date().toISOString();
    try {
      const created = await api.songs.create(bandId, { ...fields, id: generateId(), sortOrder: songOrder, createdAt: now, updatedAt: now });
      songOrder += 1;
      remember(songIdByKey, key, created.id);
      result.added.songs += 1;
      step();
      for (const recording of recordings) {
        try {
          await api.uploadRecording(bandId, created.id, recording);
          result.added.recordings += 1;
        } catch {
          result.failed.push(`${fields.title} / ${recording.name}`);
        }
        step();
      }
    } catch {
      result.failed.push(fields.title);
      step();
      recordings.forEach(step);
    }
  }

  const songIdsFor = (refs: { title: string; artist?: string | null }[]) => {
    const ids: string[] = [];
    for (const ref of refs) {
      const id = songIdByKey.get(songMatchKey(ref.title, ref.artist));
      if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
  };

  const songListIdByName = new Map(songLists.map((list) => [nameKey(list.name), list.id]));
  const songListsBefore = new Set(songListIdByName.keys());
  for (const list of plan.songLists) {
    if (songListsBefore.has(nameKey(list.name))) { result.skipped.songLists += 1; step(); continue; }
    try {
      const created = await api.songLists.create(bandId, {
        id: generateId(),
        name: list.name,
        icon: list.icon,
        songIds: songIdsFor(list.songs),
        sortOrder: songLists.length + result.added.songLists,
      });
      remember(songListIdByName, nameKey(list.name), created.id);
      result.added.songLists += 1;
    } catch {
      result.failed.push(list.name);
    }
    step();
  }

  const setlistIdByName = new Map(setlists.map((setlist) => [nameKey(setlist.name), setlist.id]));
  const setlistsBefore = new Set(setlistIdByName.keys());
  for (const setlist of plan.setlists) {
    if (setlistsBefore.has(nameKey(setlist.name))) { result.skipped.setlists += 1; step(); continue; }
    // Rebuild the order with breaks, counting only the songs this band actually has.
    const songIds: string[] = [];
    const songNotes: Record<string, string> = {};
    const breaks: Record<string, SetlistBreak> = {};
    const breaksByPosition = new Map<number, NonNullable<ImportedSetlistDraft['breaks']>>();
    for (const entry of setlist.breaks ?? []) {
      breaksByPosition.set(entry.afterSongs, [...(breaksByPosition.get(entry.afterSongs) ?? []), entry]);
    }
    const addBreaksAt = (position: number, placed: number) => {
      for (const entry of breaksByPosition.get(position) ?? []) {
        if (placed === 0 && position > 0) continue;
        const id = newBreakId();
        songIds.push(id);
        breaks[id] = { ...(entry.label ? { label: entry.label } : {}), ...(entry.minutes !== undefined ? { minutes: entry.minutes } : {}) };
      }
    };
    let placed = 0;
    addBreaksAt(0, placed);
    setlist.songs.forEach((ref, index) => {
      const id = songIdByKey.get(songMatchKey(ref.title, ref.artist));
      if (id && !songIds.includes(id)) {
        songIds.push(id);
        if (ref.note) songNotes[id] = ref.note;
        placed += 1;
      }
      addBreaksAt(index + 1, placed);
    });
    try {
      const created = await api.setlists.create(bandId, {
        id: generateId(),
        name: setlist.name,
        icon: setlist.icon,
        songIds,
        songNotes: Object.keys(songNotes).length > 0 ? songNotes : undefined,
        breaks: Object.keys(breaks).length > 0 ? breaks : undefined,
        sortOrder: setlists.length + result.added.setlists,
      });
      remember(setlistIdByName, nameKey(setlist.name), created.id);
      result.added.setlists += 1;
    } catch {
      result.failed.push(setlist.name);
    }
    step();
  }

  const riderIdByName = new Map(riders.map((rider) => [nameKey(rider.name), rider.id]));
  const ridersBefore = new Set(riderIdByName.keys());
  for (const rider of plan.riders) {
    if (ridersBefore.has(nameKey(rider.name))) { result.skipped.riders += 1; step(); continue; }
    const now = new Date().toISOString();
    try {
      const created = await api.riders.create(bandId, {
        id: generateId(),
        name: rider.name,
        icon: rider.icon,
        bandName,
        hospitalityNotes: rider.hospitalityNotes,
        logisticsNotes: rider.logisticsNotes,
        contactName: rider.contactName,
        contactPhone: rider.contactPhone,
        contactEmail: rider.contactEmail,
        items: rider.items as StageplotItem[] | undefined,
        drawingLayers: rider.drawingLayers as SongHandNoteDocument[] | undefined,
        sortOrder: riders.length + result.added.riders,
        createdAt: now,
        updatedAt: now,
      });
      remember(riderIdByName, nameKey(rider.name), created.id);
      result.added.riders += 1;
    } catch {
      result.failed.push(rider.name);
    }
    step();
  }

  const tourIdByName = new Map(tours.map((tour) => [nameKey(tour.name), tour.id]));
  const toursBefore = new Set(tourIdByName.keys());
  for (const tour of plan.tours) {
    if (toursBefore.has(nameKey(tour.name))) { result.skipped.tours += 1; step(); continue; }
    try {
      const created = await api.tours.create(bandId, { id: generateId(), name: tour.name, icon: tour.icon, sortOrder: tours.length + result.added.tours });
      remember(tourIdByName, nameKey(tour.name), created.id);
      result.added.tours += 1;
    } catch {
      result.failed.push(tour.name);
    }
    step();
  }

  // Press kits before gigs so a gig can attach its kit; the kits' listed gigs are linked after.
  const kitIdByName = new Map(pressKits.map((kit) => [nameKey(kit.name), kit.id]));
  const pressKitsBefore = new Set(kitIdByName.keys());
  const newKits: { kit: PressKit; listedGigs: ImportPressKit['listedGigs'] }[] = [];
  for (const kit of plan.pressKits) {
    if (pressKitsBefore.has(nameKey(kit.name))) { result.skipped.pressKits += 1; step(); continue; }
    const imageIds: string[] = [];
    for (const file of kit.imageFiles) {
      try {
        const uploaded = await api.uploadPressKitImage(bandId, file);
        if (uploaded) { imageIds.push(uploaded.id); result.added.images += 1; }
      } catch {
        result.failed.push(`${kit.name} / ${file.name}`);
      }
    }
    try {
      const created = await api.pressKits.create(bandId, {
        id: '',
        name: kit.name,
        icon: kit.icon,
        richText: kit.richText,
        imageIds,
        videoUrls: kit.videoUrls,
        selectedVideoUrls: kit.selectedVideoUrls,
        presaveReleaseName: kit.presaveReleaseName,
        presaveReleaseDate: kit.presaveReleaseDate,
        presaveUrls: kit.presaveUrls,
        selectedPresaveUrls: kit.selectedPresaveUrls,
        tagline: kit.tagline,
        contactName: kit.contactName,
        contactPhone: kit.contactPhone,
        contactEmail: kit.contactEmail,
        links: kit.links,
        createdAt: new Date().toISOString(),
      });
      remember(kitIdByName, nameKey(kit.name), created.id);
      newKits.push({ kit: created, listedGigs: kit.listedGigs });
      result.added.pressKits += 1;
    } catch {
      result.failed.push(kit.name);
    }
    step();
  }

  const gigIdByKey = new Map(gigs.map((gig) => [gigKey(gig.title, gig.startsAt), gig.id]));
  const gigsBefore = new Set(gigIdByKey.keys());
  const lookup = (map: Map<string, string>, name: string | undefined) => (name ? map.get(nameKey(name)) : undefined);
  for (const gig of plan.gigs) {
    const key = gigKey(gig.title, gig.startsAt);
    if (gigsBefore.has(key)) { result.skipped.gigs += 1; step(); continue; }
    const songListIds = gig.songLists
      .map((name) => lookup(songListIdByName, name))
      .filter((id): id is string => Boolean(id));
    try {
      const created = await api.gigs.create(bandId, {
        id: generateId(),
        kind: gig.kind,
        title: gig.title,
        status: gig.status,
        startsAt: gig.startsAt,
        endsAt: gig.endsAt,
        getInAt: gig.getInAt,
        soundCheckAt: gig.soundCheckAt,
        timezone: gig.timezone,
        venue: gig.venue,
        address: gig.address,
        contactName: gig.contactName,
        contactPhone: gig.contactPhone,
        contactEmail: gig.contactEmail,
        notes: gig.notes,
        tourId: lookup(tourIdByName, gig.tour),
        setlistId: lookup(setlistIdByName, gig.setlist),
        riderId: lookup(riderIdByName, gig.technicalRider),
        pressKitId: lookup(kitIdByName, gig.pressKit),
        songIds: gig.songs.length > 0 ? songIdsFor(gig.songs) : undefined,
        songListIds: songListIds.length > 0 ? songListIds : undefined,
      });
      remember(gigIdByKey, key, created.id);
      result.added.gigs += 1;
    } catch {
      result.failed.push(gig.title || gig.startsAt.slice(0, 10));
    }
    step();
  }

  // Now that the gigs exist, point new press kits at the dates they listed.
  for (const { kit, listedGigs } of newKits) {
    const gigIds = listedGigs
      .map((ref) => gigIdByKey.get(gigKey(ref.title, ref.startsAt)))
      .filter((id): id is string => Boolean(id));
    if (gigIds.length === 0) continue;
    try {
      await api.pressKits.update(bandId, { ...kit, gigIds });
    } catch {
      result.failed.push(kit.name);
    }
  }

  return result;
}
