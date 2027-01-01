import JSZip from 'jszip';
import type { Band, Gig, InputList, PressKit, Setlist, Song, SongList, Tour } from '../types';
import { isBreakId } from './setlistBreaks';
import type { SongRecording } from './songRecordings';
import { extensionFromImageMimeType, riderAsText, sanitizeFileName } from './pressKitZip';
import { saveBlob } from './download';

export interface PressKitImageAsset {
  id: string;
  title: string;
  url: string;
  mimeType: string;
}

export interface SongbookExportInput {
  bands: Band[];
  bandSongsByBandId: Record<string, Song[]>;
  bandSongListsByBandId: Record<string, SongList[]>;
  bandSetlistsByBandId: Record<string, Setlist[]>;
  bandInputListsByBandId: Record<string, InputList[]>;
  bandPressKitsByBandId: Record<string, PressKit[]>;
  bandToursByBandId: Record<string, Tour[]>;
  bandGigsByBandId: Record<string, Gig[]>;
  bandPressKitImagesByBandId: Record<string, PressKitImageAsset[]>;
  /** Recordings for band songs, keyed by band ID then song ID. */
  bandRecordingsBySongId: Record<string, Record<string, SongRecording[]>>;
}

/** A file or folder name for each item, by id. Items with the same name get -2, -3… so none replaces another. */
function uniqueFileNames<T extends { id: string }>(items: T[], nameOf: (item: T) => string): Map<string, string> {
  const used = new Set<string>();
  return new Map(items.map((item) => {
    const base = sanitizeFileName(nameOf(item));
    let name = base;
    for (let counter = 2; used.has(name); counter += 1) name = `${base}-${counter}`;
    used.add(name);
    return [item.id, name];
  }));
}

/** Each image's file name in images/, by image id. */
function imageFileNames(images: PressKitImageAsset[]): Map<string, string> {
  const names = uniqueFileNames(images, (image) => image.title);
  return new Map(images.map((image) => [image.id, `${names.get(image.id)}.${extensionFromImageMimeType(image.mimeType)}`]));
}

function songToChordPro(song: Song): string {
  const directives: string[] = [];
  directives.push(`{title: ${song.title}}`);
  if (song.artist) directives.push(`{artist: ${song.artist}}`);
  if (song.key) directives.push(`{key: ${song.key}}`);
  if (typeof song.capo === 'number') directives.push(`{capo: ${song.capo}}`);
  if (typeof song.tempo === 'number') directives.push(`{tempo: ${song.tempo}}`);
  if (song.timeSignature) directives.push(`{time: ${song.timeSignature}}`);

  return `${directives.join('\n')}\n\n${song.chordpro}`;
}

function songListToManifest(list: SongList, songs: Song[]): string {
  const songById = new Map(songs.map((song) => [song.id, song]));
  const lines = list.songIds.map((songId, index) => {
    const song = songById.get(songId);
    return `${index + 1}. ${song ? `${song.title}${song.artist ? ` — ${song.artist}` : ''}` : `(missing song ${songId})`}`;
  });
  return [`Songlist: ${list.name}`, '', ...lines].join('\n');
}

function setlistToManifest(setlist: Setlist, songs: Song[]): string {
  const songById = new Map(songs.map((song) => [song.id, song]));
  let position = 0;
  const lines = setlist.songIds.map((songId) => {
    if (isBreakId(songId)) {
      const info = setlist.breaks?.[songId];
      const label = info?.label ?? 'Break';
      return `--- ${label}${info?.minutes ? ` (${info.minutes} min)` : ''} ---`;
    }
    position += 1;
    const song = songById.get(songId);
    const note = setlist.songNotes?.[songId];
    const label = song ? `${song.title}${song.artist ? ` — ${song.artist}` : ''}` : `(missing song ${songId})`;
    return `${position}. ${label}${note ? `\n   note: ${note}` : ''}`;
  });
  return [`Setlist: ${setlist.name}`, '', ...lines].join('\n');
}

/** Portable song reference: songs are matched by title+artist on import, since IDs don't carry across accounts/instances. */
function songRef(song: Song, note?: string): { title: string; artist: string | null; note?: string } {
  return note !== undefined
    ? { title: song.title, artist: song.artist ?? null, note }
    : { title: song.title, artist: song.artist ?? null };
}

function songListToJson(list: SongList, songs: Song[], generatedAt: string): string {
  const songById = new Map(songs.map((song) => [song.id, song]));
  const refs = list.songIds
    .map((id) => songById.get(id))
    .filter((song): song is Song => Boolean(song))
    .map((song) => songRef(song));
  return JSON.stringify({
    type: 'gigboy.songlist',
    version: 1,
    exportedAt: generatedAt,
    name: list.name,
    icon: list.icon ?? null,
    songs: refs,
  }, null, 2);
}

function setlistToJson(setlist: Setlist, songs: Song[], generatedAt: string): string {
  const songById = new Map(songs.map((song) => [song.id, song]));
  const refs: ReturnType<typeof songRef>[] = [];
  // Each break says how many songs come before it, so `songs` stays a plain song list.
  const breaks: { afterSongs: number; label?: string; minutes?: number }[] = [];
  for (const id of setlist.songIds) {
    if (isBreakId(id)) {
      breaks.push({ afterSongs: refs.length, ...setlist.breaks?.[id] });
      continue;
    }
    const song = songById.get(id);
    if (song) refs.push(songRef(song, setlist.songNotes?.[song.id]));
  }
  return JSON.stringify({
    type: 'gigboy.setlist',
    version: 1,
    exportedAt: generatedAt,
    name: setlist.name,
    icon: setlist.icon ?? null,
    songs: refs,
    ...(breaks.length > 0 ? { breaks } : {}),
  }, null, 2);
}

function riderToJson(rider: InputList, generatedAt: string): string {
  return JSON.stringify({
    type: 'gigboy.technicalRider',
    version: 1,
    exportedAt: generatedAt,
    name: rider.name,
    icon: rider.icon ?? null,
    hospitalityNotes: rider.hospitalityNotes ?? null,
    logisticsNotes: rider.logisticsNotes ?? null,
    contactName: rider.contactName ?? null,
    contactPhone: rider.contactPhone ?? null,
    contactEmail: rider.contactEmail ?? null,
    items: rider.items ?? [],
    drawingLayers: rider.drawingLayers ?? [],
  }, null, 2);
}

function pressKitToJson(
  kit: PressKit,
  imagesById: Map<string, PressKitImageAsset>,
  imageFileNameById: Map<string, string>,
  gigs: Gig[],
  generatedAt: string,
): string {
  // Gig ids mean nothing outside this install, so the kit records which gigs it lists by title and start instead.
  const listedGigs = gigs
    .filter((gig) => (kit.gigIds ?? []).includes(gig.id))
    .map((gig) => ({ title: gig.title, startsAt: gig.startsAt }));
  const images = kit.imageIds
    .map((id) => imagesById.get(id))
    .filter((img): img is PressKitImageAsset => Boolean(img))
    .map((img) => ({
      title: img.title,
      filename: imageFileNameById.get(img.id),
    }));
  return JSON.stringify({
    type: 'gigboy.pressKit',
    version: 1,
    exportedAt: generatedAt,
    name: kit.name,
    icon: kit.icon ?? null,
    richText: kit.richText,
    images,
    videoUrls: kit.videoUrls ?? [],
    selectedVideoUrls: kit.selectedVideoUrls ?? [],
    presaveReleaseName: kit.presaveReleaseName ?? null,
    presaveReleaseDate: kit.presaveReleaseDate ?? null,
    presaveUrls: kit.presaveUrls ?? [],
    selectedPresaveUrls: kit.selectedPresaveUrls ?? [],
    tagline: kit.tagline ?? null,
    contactName: kit.contactName ?? null,
    contactPhone: kit.contactPhone ?? null,
    contactEmail: kit.contactEmail ?? null,
    links: kit.links ?? [],
    listedGigs,
  }, null, 2);
}

/**
 * Gigs and tours: `gigs.json` is the full record (tours by name, attachments by name — ids are local to this
 * install) and `gigs.txt` is the same thing for reading by eye. The profile page's import reads `gigs.json` back.
 */
function gigsToJson(
  gigs: Gig[],
  tours: Tour[],
  setlists: Setlist[],
  riders: InputList[],
  kits: PressKit[],
  songs: Song[],
  songLists: SongList[],
  generatedAt: string,
): string {
  const name = (list: Array<{ id: string; name: string }>, id: string | undefined) => (id ? (list.find((x) => x.id === id)?.name ?? null) : null);
  const songById = new Map(songs.map((song) => [song.id, song]));
  return JSON.stringify({
    type: 'gigboy.gigs',
    version: 1,
    exportedAt: generatedAt,
    tours: tours.map((tour) => ({ name: tour.name, icon: tour.icon ?? null })),
    gigs: gigs.map((gig) => ({
      kind: gig.kind ?? 'gig',
      title: gig.title,
      tour: name(tours, gig.tourId),
      status: gig.status,
      startsAt: gig.startsAt,
      endsAt: gig.endsAt ?? null,
      getInAt: gig.getInAt ?? null,
      soundCheckAt: gig.soundCheckAt ?? null,
      timezone: gig.timezone ?? null,
      venue: gig.venue ?? null,
      address: gig.address ?? null,
      contactName: gig.contactName ?? null,
      contactPhone: gig.contactPhone ?? null,
      contactEmail: gig.contactEmail ?? null,
      notes: gig.notes ?? null,
      setlist: name(setlists, gig.setlistId),
      technicalRider: name(riders, gig.riderId),
      pressKit: name(kits, gig.pressKitId),
      songs: (gig.songIds ?? [])
        .map((id) => songById.get(id))
        .filter((song): song is Song => Boolean(song))
        .map((song) => songRef(song)),
      songLists: (gig.songListIds ?? [])
        .map((id) => name(songLists, id))
        .filter((listName): listName is string => Boolean(listName)),
    })),
  }, null, 2);
}

function gigsToText(gigs: Gig[], tours: Tour[]): string {
  const tourName = (id: string | undefined) => tours.find((t) => t.id === id)?.name ?? 'No tour';
  const sorted = [...gigs].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return sorted
    .map((gig) => [
      `${gig.startsAt.slice(0, 10)}  ${gig.title}${gig.status === 'confirmed' ? '' : ` (${gig.status})`}`,
      `  Tour: ${tourName(gig.tourId)}`,
      ...(gig.venue || gig.address ? [`  Venue: ${[gig.venue, gig.address].filter(Boolean).join(', ')}`] : []),
      ...(gig.getInAt ? [`  Get in: ${gig.getInAt}`] : []),
      ...(gig.soundCheckAt ? [`  Sound check: ${gig.soundCheckAt}`] : []),
      `  On stage: ${gig.startsAt}`,
      ...(gig.contactName || gig.contactPhone || gig.contactEmail
        ? [`  Contact: ${[gig.contactName, gig.contactPhone, gig.contactEmail].filter(Boolean).join(' · ')}`]
        : []),
      ...(gig.notes ? [`  Notes: ${gig.notes}`] : []),
    ].join('\n'))
    .join('\n\n');
}

function addGigsFolder(
  zip: JSZip,
  gigs: Gig[],
  tours: Tour[],
  setlists: Setlist[],
  riders: InputList[],
  kits: PressKit[],
  songs: Song[],
  songLists: SongList[],
  generatedAt: string,
) {
  if (gigs.length === 0 && tours.length === 0) return;
  const folder = zip.folder('gigs');
  folder?.file('gigs.txt', gigsToText(gigs, tours));
  folder?.file('gigs.json', gigsToJson(gigs, tours, setlists, riders, kits, songs, songLists, generatedAt));
}

/** Writes one .cho per song and returns each song's file name, so band.json can point at it. */
function addSongsFolder(zip: JSZip, songs: Song[]): Map<string, string> {
  const names = uniqueFileNames(songs, (song) => song.title);
  const fileNameBySongId = new Map(songs.map((song) => [song.id, `${names.get(song.id)}.cho`]));
  if (songs.length === 0) return fileNameBySongId;
  const folder = zip.folder('songs');
  songs.forEach((song) => folder?.file(fileNameBySongId.get(song.id)!, songToChordPro(song)));
  return fileNameBySongId;
}

/**
 * `band.json` carries what the .cho files can't: the band's own details and every song field
 * (composer, tags, language, duration…), keyed to its file in songs/. The profile page's
 * "Import" reads it to restore songs as they were; without it the .cho files still import.
 */
function bandToJson(band: Band, songs: Song[], fileNameBySongId: Map<string, string>, generatedAt: string): string {
  const recordingsFolders = uniqueFileNames(songs, (song) => song.title);
  return JSON.stringify({
    type: 'gigboy.band',
    version: 1,
    exportedAt: generatedAt,
    name: band.name,
    description: band.description ?? null,
    icon: band.icon ?? null,
    color: band.color ?? null,
    songs: songs.map((song) => ({
      file: fileNameBySongId.get(song.id) ?? null,
      recordingsFolder: recordingsFolders.get(song.id),
      title: song.title,
      artist: song.artist ?? null,
      composer: song.composer ?? null,
      lyricist: song.lyricist ?? null,
      language: song.language,
      secondaryLanguages: song.secondaryLanguages ?? [],
      tags: song.tags ?? [],
      key: song.key ?? null,
      capo: song.capo ?? null,
      preferredTranspose: song.preferredTranspose ?? null,
      tempo: song.tempo ?? null,
      timeSignature: song.timeSignature ?? null,
      feel: song.feel ?? null,
      date: song.date ?? null,
      durationSeconds: song.durationSeconds ?? null,
      scrollSeconds: song.scrollSeconds ?? null,
      playbackUrl: song.playbackUrl ?? null,
    })),
  }, null, 2);
}

function addSongListsFolder(zip: JSZip, songLists: SongList[], songs: Song[], generatedAt: string) {
  if (songLists.length === 0) return;
  const folder = zip.folder('songlists');
  const names = uniqueFileNames(songLists, (list) => list.name);
  songLists.forEach((list) => {
    const baseName = names.get(list.id);
    folder?.file(`${baseName}.txt`, songListToManifest(list, songs));
    folder?.file(`${baseName}.json`, songListToJson(list, songs, generatedAt));
  });
}

function addSetlistsFolder(zip: JSZip, setlists: Setlist[], songs: Song[], generatedAt: string) {
  if (setlists.length === 0) return;
  const folder = zip.folder('setlists');
  const names = uniqueFileNames(setlists, (setlist) => setlist.name);
  setlists.forEach((setlist) => {
    const baseName = names.get(setlist.id);
    folder?.file(`${baseName}.txt`, setlistToManifest(setlist, songs));
    folder?.file(`${baseName}.json`, setlistToJson(setlist, songs, generatedAt));
  });
}

function addInputListsFolder(zip: JSZip, riders: InputList[], generatedAt: string) {
  if (riders.length === 0) return;
  const folder = zip.folder('technical-riders');
  const names = uniqueFileNames(riders, (rider) => rider.name);
  riders.forEach((rider) => {
    const baseName = names.get(rider.id);
    folder?.file(`${baseName}.txt`, riderAsText(rider));
    folder?.file(`${baseName}.json`, riderToJson(rider, generatedAt));
  });
}

async function addPressKitImagesFolder(zip: JSZip, images: PressKitImageAsset[], fileNameById: Map<string, string>) {
  if (images.length === 0) return;
  const folder = zip.folder('images');
  const failedDownloads: string[] = [];

  await Promise.all(images.map(async (image) => {
    try {
      const response = await fetch(image.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      folder?.file(fileNameById.get(image.id)!, bytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      failedDownloads.push(`${image.title}: ${image.url} (${message})`);
    }
  }));

  if (failedDownloads.length > 0) {
    folder?.file('_failed-downloads.txt', failedDownloads.join('\n'));
  }
}

function addPressKitsFolder(
  zip: JSZip,
  kits: PressKit[],
  imagesById: Map<string, PressKitImageAsset>,
  imageFileNameById: Map<string, string>,
  gigs: Gig[],
  generatedAt: string,
) {
  if (kits.length === 0) return;
  const folder = zip.folder('press-kits');
  const names = uniqueFileNames(kits, (kit) => kit.name);
  kits.forEach((kit) => {
    const kitFolder = folder?.folder(names.get(kit.id)!);
    if (!kitFolder) return;
    if (kit.richText) kitFolder.file('content.html', kit.richText);
    kitFolder.file('kit.json', pressKitToJson(kit, imagesById, imageFileNameById, gigs, generatedAt));
    const attachedImageNames = kit.imageIds
      .map((id) => imagesById.get(id)?.title)
      .filter((title): title is string => Boolean(title));
    const videoUrls = kit.selectedVideoUrls ?? kit.videoUrls ?? [];
    const presaveUrls = kit.selectedPresaveUrls ?? kit.presaveUrls ?? [];
    kitFolder.file(
      'info.txt',
      [
        `Press Kit: ${kit.name}`,
        '',
        'Attached images (see ../../images):',
        attachedImageNames.length > 0 ? attachedImageNames.map((t) => `- ${t}`).join('\n') : '- None',
        '',
        'Music & Videos:',
        videoUrls.length > 0 ? videoUrls.map((u) => `- ${u}`).join('\n') : '- None',
        '',
        'Presaves:',
        presaveUrls.length > 0 ? presaveUrls.map((u) => `- ${u}`).join('\n') : '- None',
      ].join('\n'),
    );
  });
}

function extensionFromMimeType(mimeType: string): string {
  const normalized = mimeType.split(';')[0].trim().toLowerCase();
  if (normalized === 'audio/mpeg') return 'mp3';
  if (normalized === 'audio/wav' || normalized === 'audio/x-wav') return 'wav';
  if (normalized === 'audio/ogg') return 'ogg';
  if (normalized === 'audio/webm') return 'webm';
  if (normalized === 'audio/mp4' || normalized === 'audio/x-m4a') return 'm4a';
  return normalized.includes('/') ? normalized.split('/')[1] : 'bin';
}

async function addRecordingsFolder(
  zip: JSZip,
  songs: Song[],
  recordingsBySongId: Record<string, SongRecording[]>,
) {
  const entries = songs
    .map((song) => ({ song, recordings: recordingsBySongId[song.id] ?? [] }))
    .filter((entry) => entry.recordings.length > 0);
  if (entries.length === 0) return;

  const folder = zip.folder('recordings');
  const folderNames = uniqueFileNames(songs, (song) => song.title);
  const failedDownloads: string[] = [];

  await Promise.all(entries.map(async ({ song, recordings }) => {
    const songFolder = folder?.folder(folderNames.get(song.id)!);
    const names = uniqueFileNames(recordings, (recording) => recording.name);
    await Promise.all(recordings.map(async (recording) => {
      if (!recording.downloadUrl) {
        failedDownloads.push(`${song.title} / ${recording.name}: missing download URL`);
        return;
      }
      try {
        const response = await fetch(recording.downloadUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const bytes = await response.arrayBuffer();
        songFolder?.file(`${names.get(recording.id)}.${extensionFromMimeType(recording.mimeType)}`, bytes);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        failedDownloads.push(`${song.title} / ${recording.name}: ${message}`);
      }
    }));
  }));

  if (failedDownloads.length > 0) {
    folder?.file('_failed-downloads.txt', failedDownloads.join('\n'));
  }
}

/**
 * Bundles every band a user belongs to into a single ZIP, so nothing is
 * locked into gigboy's own storage. Songs export as plain ChordPro/text
 * files; recordings, press kit images, technical riders, and press kits
 * export as their native files.
 */
export async function buildSongbookExportZip(input: SongbookExportInput): Promise<Blob> {
  const zip = new JSZip();
  const generatedAt = new Date().toISOString();

  const bandFolderNames = uniqueFileNames(input.bands, (band) => band.name);

  await Promise.all(input.bands.map(async (band) => {
    const bandSongs = input.bandSongsByBandId[band.id] ?? [];
    const bandSongLists = input.bandSongListsByBandId[band.id] ?? [];
    const bandSetlists = input.bandSetlistsByBandId[band.id] ?? [];
    const bandRiders = input.bandInputListsByBandId[band.id] ?? [];
    const bandPressKits = input.bandPressKitsByBandId[band.id] ?? [];
    const bandTours = input.bandToursByBandId[band.id] ?? [];
    const bandGigs = input.bandGigsByBandId[band.id] ?? [];
    const bandImages = input.bandPressKitImagesByBandId[band.id] ?? [];
    const bandRecordings = input.bandRecordingsBySongId[band.id] ?? {};

    const isEmpty = bandSongs.length === 0
      && bandSongLists.length === 0
      && bandSetlists.length === 0
      && bandRiders.length === 0
      && bandPressKits.length === 0
      && bandTours.length === 0
      && bandGigs.length === 0
      && bandImages.length === 0
      && Object.keys(bandRecordings).length === 0;
    if (isEmpty) return;

    const bandFolder = zip.folder(`bands/${bandFolderNames.get(band.id)}`);
    if (!bandFolder) return;
    const fileNameBySongId = addSongsFolder(bandFolder, bandSongs);
    bandFolder.file('band.json', bandToJson(band, bandSongs, fileNameBySongId, generatedAt));
    addSongListsFolder(bandFolder, bandSongLists, bandSongs, generatedAt);
    addSetlistsFolder(bandFolder, bandSetlists, bandSongs, generatedAt);
    addInputListsFolder(bandFolder, bandRiders, generatedAt);
    const imagesById = new Map(bandImages.map((img) => [img.id, img]));
    const imageFileNameById = imageFileNames(bandImages);
    addPressKitsFolder(bandFolder, bandPressKits, imagesById, imageFileNameById, bandGigs, generatedAt);
    addGigsFolder(bandFolder, bandGigs, bandTours, bandSetlists, bandRiders, bandPressKits, bandSongs, bandSongLists, generatedAt);
    await addPressKitImagesFolder(bandFolder, bandImages, imageFileNameById);
    await addRecordingsFolder(bandFolder, bandSongs, bandRecordings);
  }));

  zip.file(
    'README.txt',
    [
      'GIGBOY export',
      `Generated: ${generatedAt}`,
      '',
      'Each song is a plain ChordPro (.cho) file — chords in [brackets] above the lyrics they belong to.',
      'Songlists, setlists, technical riders, and press kits each ship as a human-readable .txt/.html',
      'file AND a matching .json file; the .txt/.html is just for reading by eye.',
      'Gigs and tours are in each band\'s gigs/ folder (gigs.txt to read, gigs.json for the full record).',
      'Each band\'s band.json holds the band\'s details and every song\'s full details.',
      '',
      'To restore this whole archive, open Profile → "Import data" in gigboy and pick this ZIP.',
      'Single .json files can also be imported from that item\'s page (Songlists, Setlists, Riders, Press Kits).',
      '',
      'Recordings are exported as their original audio files, grouped by song.',
      'Press kit images live in each band\'s images/ folder.',
      'This archive is portable: the .cho files can be opened by any ChordPro-compatible app.',
    ].join('\n')
  );

  return zip.generateAsync({ type: 'blob' });
}

export function triggerSongbookExportDownload(blob: Blob): void {
  void saveBlob(blob, `gigboy-export-${new Date().toISOString().slice(0, 10)}.zip`);
}
