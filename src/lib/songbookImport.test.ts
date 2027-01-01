import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSongbookExportZip } from './songbookExport';
import { importBandIntoBand, readSongbookExport, SongbookImportError, type SongbookImportApi } from './songbookImport';
import { isBreakId } from './setlistBreaks';
import type { Band, Gig, InputList, PressKit, Setlist, Song, SongList, Tour } from '../types';
import type { SongRecording } from './songRecordings';
import JSZip from 'jszip';

const band = { id: 'b1', name: 'The Lakesiders', description: 'Folk duo', icon: '🎻' } as Band;
const songA: Song = {
  id: 'sA', title: 'Morning Tide', artist: 'The Lakesiders', composer: 'Ada', lyricist: 'Bo', language: 'nb',
  tags: ['ballad'], key: 'G', capo: 2, tempo: 84, timeSignature: '3/4', feel: 'sixteenths', durationSeconds: 215, playbackUrl: 'https://example.com/a',
  chordpro: '[G]Morning [C]tide', sortOrder: 0,
};
const songB: Song = { id: 'sB', title: 'Old Pier', language: 'en', chordpro: '[Am]Old pier', sortOrder: 1 };
const songList: SongList = { id: 'l1', name: 'Slow ones', icon: '🌙', songIds: ['sA'] };
const setlist: Setlist = {
  id: 's1', name: 'Festival Set', songIds: ['sA', 'break:1', 'sB'], songNotes: { sB: 'segue' }, breaks: { 'break:1': { label: 'Encore', minutes: 5 } },
};
const rider: InputList = {
  id: 'r1', name: 'Duo rider', bandName: 'The Lakesiders', hospitalityNotes: 'Water', logisticsNotes: 'Parking', contactName: 'Kari', contactPhone: '555 01', contactEmail: 'kari@example.com',
  items: [{ id: 'i1', kind: 'mic', label: 'Vox', x: 1, y: 2 }],
};
const tour: Tour = { id: 't1', name: 'Summer 2027' };
const gig: Gig = {
  id: 'g1', kind: 'gig', tourId: 't1', title: 'Lakeside Days', startsAt: '2027-07-10T13:00:00.000Z', status: 'confirmed',
  venue: 'Lake Meadow', setlistId: 's1', riderId: 'r1', pressKitId: 'k1', songIds: ['sB'], songListIds: ['l1'],
};
const rehearsal: Gig = { id: 'g2', kind: 'rehearsal', title: 'Run-through', startsAt: '2027-07-08T17:00:00.000Z', status: 'confirmed' };
const kit: PressKit = { id: 'k1', name: 'EPK', richText: '<p>Hi</p>', imageIds: ['img1'], videoUrls: ['https://youtu.be/x'], gigIds: ['g1'], tagline: 'Two voices', contactName: 'Kari', contactPhone: '555 01', contactEmail: 'kari@example.com', links: ['https://band.example/'] };
const recording = { id: 'rec1', name: 'Take 1', mimeType: 'audio/webm', downloadUrl: 'https://files.test/rec1' } as SongRecording;

async function exportZip(): Promise<ArrayBuffer> {
  const blob = await buildSongbookExportZip({
    bands: [band],
    bandSongsByBandId: { b1: [songA, songB] },
    bandSongListsByBandId: { b1: [songList] },
    bandSetlistsByBandId: { b1: [setlist] },
    bandInputListsByBandId: { b1: [rider] },
    bandPressKitsByBandId: { b1: [kit] },
    bandToursByBandId: { b1: [tour] },
    bandGigsByBandId: { b1: [gig, rehearsal] },
    bandPressKitImagesByBandId: { b1: [{ id: 'img1', title: 'Promo', url: 'https://files.test/img1', mimeType: 'image/png' }] },
    bandRecordingsBySongId: { b1: { sA: [recording] } },
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

/** An in-memory band store that behaves like the API for create/list/update. */
function fakeApi() {
  let next = 0;
  const id = () => `new-${(next += 1)}`;
  const store = {
    songs: [] as Song[], songLists: [] as SongList[], setlists: [] as Setlist[], riders: [] as InputList[],
    pressKits: [] as PressKit[], tours: [] as Tour[], gigs: [] as Gig[], images: [] as string[], recordings: [] as { songId: string; name: string }[],
  };
  const crud = <T extends { id: string }>(list: T[]) => ({
    list: async () => [...list],
    create: async (_bandId: string, item: T) => { const created = { ...item, id: id() }; list.push(created); return created; },
    update: async (_bandId: string, item: T) => { list.splice(list.findIndex((x) => x.id === item.id), 1, item); return item; },
  });
  const api: SongbookImportApi = {
    songs: crud(store.songs),
    songLists: crud(store.songLists),
    setlists: crud(store.setlists),
    riders: crud(store.riders),
    pressKits: crud(store.pressKits),
    tours: crud(store.tours),
    gigs: crud(store.gigs),
    uploadPressKitImage: async (_bandId, file) => { store.images.push(file.name); return { id: id(), title: file.name, url: '', mimeType: file.type } as never; },
    uploadRecording: async (_bandId, songId, rec) => { store.recordings.push({ songId, name: rec.name }); },
  };
  return { api, store };
}

describe('songbook import', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads every part of a band from an export', async () => {
    const plan = await readSongbookExport(await exportZip());
    expect(plan.bands).toHaveLength(1);
    const [b] = plan.bands;
    expect(b).toMatchObject({ name: 'The Lakesiders', description: 'Folk duo', icon: '🎻', recordingCount: 1, problems: [] });
    expect(b.songs.map((s) => s.fields.title)).toEqual(['Morning Tide', 'Old Pier']);
    expect(b.songs[0].fields).toMatchObject({ composer: 'Ada', lyricist: 'Bo', language: 'nb', tags: ['ballad'], durationSeconds: 215, key: 'G', capo: 2 });
    // The directives the export adds on top are not left in the chart.
    expect(b.songs[0].fields.chordpro).not.toContain('{title');
    expect(b.songs[0].fields.chordpro).toBe('[G]Morning [C]tide');
    expect(b.setlists[0].breaks).toEqual([{ afterSongs: 1, label: 'Encore', minutes: 5 }]);
    expect(b.pressKits[0].imageFiles.map((f) => f.name)).toEqual(['promo.png']);
    expect(b.gigs.map((g) => g.kind)).toEqual(['gig', 'rehearsal']);
  });

  it('rebuilds the band with links between items, and a second run adds nothing', async () => {
    const plan = await readSongbookExport(await exportZip());
    const { api, store } = fakeApi();
    const result = await importBandIntoBand(api, 'target', 'The Lakesiders', plan.bands[0]);

    expect(result.failed).toEqual([]);
    expect(result.added).toMatchObject({ songs: 2, songLists: 1, setlists: 1, riders: 1, pressKits: 1, tours: 1, gigs: 2, recordings: 1, images: 1 });

    const idOf = (title: string) => store.songs.find((s) => s.title === title)!.id;
    expect(store.songLists[0].songIds).toEqual([idOf('Morning Tide')]);
    const [importedSetlist] = store.setlists;
    expect(importedSetlist.songIds[0]).toBe(idOf('Morning Tide'));
    expect(isBreakId(importedSetlist.songIds[1])).toBe(true);
    expect(importedSetlist.breaks?.[importedSetlist.songIds[1]]).toEqual({ label: 'Encore', minutes: 5 });
    expect(importedSetlist.songIds[2]).toBe(idOf('Old Pier'));
    expect(importedSetlist.songNotes).toEqual({ [idOf('Old Pier')]: 'segue' });
    expect(store.riders[0]).toMatchObject({ hospitalityNotes: 'Water', contactName: 'Kari', contactPhone: '555 01', contactEmail: 'kari@example.com', items: [{ label: 'Vox' }] });
    expect(store.recordings).toEqual([{ songId: idOf('Morning Tide'), name: 'take-1' }]);

    const importedGig = store.gigs.find((g) => g.title === 'Lakeside Days')!;
    expect(importedGig).toMatchObject({
      tourId: store.tours[0].id,
      setlistId: importedSetlist.id,
      riderId: store.riders[0].id,
      pressKitId: store.pressKits[0].id,
      songIds: [idOf('Old Pier')],
      songListIds: [store.songLists[0].id],
    });
    expect(store.gigs.find((g) => g.title === 'Run-through')?.kind).toBe('rehearsal');
    expect(store.pressKits[0].gigIds).toEqual([importedGig.id]);
    expect(store.pressKits[0]).toMatchObject({ tagline: 'Two voices', contactName: 'Kari', contactPhone: '555 01', contactEmail: 'kari@example.com', links: ['https://band.example/'] });

    const again = await importBandIntoBand(api, 'target', 'The Lakesiders', plan.bands[0]);
    expect(Object.values(again.added).every((n) => n === 0)).toBe(true);
    expect(again.skipped).toMatchObject({ songs: 2, setlists: 1, gigs: 2, recordings: 1 });
    expect(store.songs).toHaveLength(2);
  });

  it('brings back items that share a name, and links to the first', async () => {
    const plan = await readSongbookExport(await exportZip());
    const [b] = plan.bands;
    const twice = {
      ...b,
      songs: [...b.songs, b.songs[0]], songLists: [...b.songLists, b.songLists[0]], setlists: [...b.setlists, b.setlists[0]],
      riders: [...b.riders, b.riders[0]], pressKits: [...b.pressKits, b.pressKits[0]], tours: [...b.tours, b.tours[0]],
      gigs: [...b.gigs, b.gigs[0]],
    };
    const { api, store } = fakeApi();
    const result = await importBandIntoBand(api, 'target', 'The Lakesiders', twice);
    expect(result.added).toMatchObject({ songs: 3, songLists: 2, setlists: 2, riders: 2, pressKits: 2, tours: 2, gigs: 3 });
    expect(Object.values(result.skipped).every((n) => n === 0)).toBe(true);
    expect(store.setlists.map((s) => s.sortOrder)).toEqual([0, 1]);
    expect(store.gigs[0].setlistId).toBe(store.setlists[0].id);

    const again = await importBandIntoBand(api, 'target', 'The Lakesiders', twice);
    expect(Object.values(again.added).every((n) => n === 0)).toBe(true);
  });

  it('turns away a ZIP that is not a gigboy export', async () => {
    const zip = new JSZip();
    zip.file('song.cho', '{title: Hi}');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(readSongbookExport(bytes)).rejects.toBeInstanceOf(SongbookImportError);
  });
});
