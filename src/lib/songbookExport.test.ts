import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { buildSongbookExportZip } from './songbookExport';
import { generatePressKitZip, pressKitDateLine } from './pressKitZip';
import type { SongRecording } from './songRecordings';
import type { Band, Gig, PressKit, Setlist, Song, Tour } from '../types';

const band = { id: 'b1', name: 'Demo Band' } as Band;
const tour: Tour = { id: 't1', name: 'Tour 2027', icon: '🎸' };
const setlist: Setlist = { id: 's1', name: 'Festival Set', songIds: [] };
const gig: Gig = {
  id: 'g1',
  tourId: 't1',
  title: 'Lakeside Acoustic Days',
  startsAt: '2027-07-10T13:00:00.000Z',
  timezone: 'Europe/Oslo',
  venue: 'Lake Meadow',
  contactName: 'Priya',
  contactEmail: 'p@example.com',
  notes: 'Bring ear plugs',
  setlistId: 's1',
  status: 'confirmed',
};
const kit: PressKit = { id: 'k1', name: 'EPK', richText: '', imageIds: [], gigIds: ['g1'] };

const empty = {
  bands: [band],
  bandSongsByBandId: {},
  bandSongListsByBandId: {},
  bandSetlistsByBandId: { b1: [setlist] },
  bandInputListsByBandId: {},
  bandPressKitsByBandId: { b1: [kit] },
  bandToursByBandId: { b1: [tour] },
  bandGigsByBandId: { b1: [gig] },
  bandPressKitImagesByBandId: {},
  bandRecordingsBySongId: {},
};

// jsdom's Blob has no arrayBuffer(), so read it the old way.
function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function unzip(blob: Blob) {
  return JSZip.loadAsync(await readBlob(blob));
}

describe('songbook export', () => {
  it('includes gigs and tours, with tour and attachments by name', async () => {
    const zip = await unzip(await buildSongbookExportZip(empty));
    const json = JSON.parse(await zip.file('bands/demo-band/gigs/gigs.json')!.async('string'));
    expect(json.type).toBe('gigboy.gigs');
    expect(json.tours).toEqual([{ name: 'Tour 2027', icon: '🎸' }]);
    expect(json.gigs[0]).toMatchObject({
      title: 'Lakeside Acoustic Days',
      tour: 'Tour 2027',
      setlist: 'Festival Set',
      contactName: 'Priya',
      notes: 'Bring ear plugs',
    });
    const text = await zip.file('bands/demo-band/gigs/gigs.txt')!.async('string');
    expect(text).toContain('Lakeside Acoustic Days');
    expect(text).toContain('Tour: Tour 2027');
  });

  it('records which gigs a press kit lists by title, not by local id', async () => {
    const zip = await unzip(await buildSongbookExportZip(empty));
    const json = JSON.parse(await zip.file('bands/demo-band/press-kits/epk/kit.json')!.async('string'));
    expect(json.listedGigs).toEqual([{ title: 'Lakeside Acoustic Days', startsAt: '2027-07-10T13:00:00.000Z' }]);
    expect(JSON.stringify(json)).not.toContain('"g1"');
  });

  it('keeps everything when names are the same', async () => {
    const song = (id: string) => ({ id, title: 'Intro', language: 'en', chordpro: `[C]${id}` }) as Song;
    const image = (id: string) => ({ id, title: 'Band photo', url: `/${id}`, mimeType: 'image/jpeg' });
    const recording = (id: string) => ({ id, name: 'Take', downloadUrl: `/${id}`, mimeType: 'audio/mpeg' }) as SongRecording;
    vi.stubGlobal('fetch', async (url: string) => new Response(url));
    const zip = await unzip(await buildSongbookExportZip({
      ...empty,
      bands: [band, { id: 'b2', name: 'Demo band!' } as Band],
      bandSongsByBandId: { b1: [song('s1'), song('s2')], b2: [song('s3')] },
      bandSongListsByBandId: { b1: [{ id: 'l1', name: 'New', songIds: [] }, { id: 'l2', name: 'new', songIds: ['s1'] }] },
      bandSetlistsByBandId: { b1: [setlist, { ...setlist, id: 's2' }] },
      bandInputListsByBandId: { b1: [{ id: 'r1', name: 'Rider', items: [] }, { id: 'r2', name: 'Rider', items: [] }] },
      bandPressKitsByBandId: { b1: [{ ...kit, imageIds: ['i1'] }, { ...kit, id: 'k2', imageIds: ['i2'] }] },
      bandPressKitImagesByBandId: { b1: [image('i1'), image('i2')] },
      bandRecordingsBySongId: { b1: { s1: [recording('a')], s2: [recording('b')] } },
    }));
    vi.unstubAllGlobals();
    const files = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
    const inFolder = (folder: string, extension: string) =>
      files.filter((name) => name.startsWith(`bands/${folder}/`) && name.endsWith(extension)).length;
    expect(files.filter((name) => name.endsWith('band.json'))).toHaveLength(2);
    expect(inFolder('demo-band/songlists', '.json')).toBe(2);
    expect(inFolder('demo-band/setlists', '.json')).toBe(2);
    expect(inFolder('demo-band/technical-riders', '.json')).toBe(2);
    expect(inFolder('demo-band/press-kits', 'kit.json')).toBe(2);
    expect(inFolder('demo-band/recordings', '.mp3')).toBe(2);

    // band.json and kit.json point at the right files.
    const json = async (name: string) => JSON.parse(await zip.file(`bands/demo-band/${name}`)!.async('string'));
    const { songs } = await json('band.json');
    expect(await zip.file(`bands/demo-band/recordings/${songs[1].recordingsFolder}/take.mp3`)!.async('string')).toBe('/b');
    const { images } = await json('press-kits/epk-2/kit.json');
    expect(await zip.file(`bands/demo-band/images/${images[0].filename}`)!.async('string')).toBe('/i2');
  });

  it('still exports a band that only has gigs', async () => {
    const zip = await unzip(
      await buildSongbookExportZip({ ...empty, bandSetlistsByBandId: {}, bandPressKitsByBandId: {}, bandToursByBandId: {} }),
    );
    expect(zip.file('bands/demo-band/gigs/gigs.json')).toBeTruthy();
  });
});

describe('press kit zip dates', () => {
  it('writes upcoming-dates.txt grouped by tour', async () => {
    const dates = [
      { title: 'A', startsAt: '2027-07-10T13:00:00.000Z', timezone: 'Europe/Oslo', venue: 'Lake', tourName: 'Tour 2027' },
      { title: 'B', startsAt: '2027-08-10T13:00:00.000Z', venue: 'Hall', tourName: 'Tour 2027' },
      { title: 'C', startsAt: '2028-01-10T13:00:00.000Z', tourName: null },
    ];
    const zip = await unzip(
      await generatePressKitZip({ bandName: 'Demo Band', stageplots: [], riders: [], texts: [], images: [], tourDates: dates }),
    );
    const text = await zip.file('demo-band/upcoming-dates.txt')!.async('string');
    expect(text.match(/Tour 2027/g)).toHaveLength(1); // one heading for both dates
    expect(text).toContain('Lake');
    expect(text).toContain('— C');
    expect(await zip.file('demo-band/README.txt')!.async('string')).toContain('Upcoming dates: 3');
  });

  it('omits the file when there are no dates', async () => {
    const zip = await unzip(await generatePressKitZip({ bandName: 'Demo Band', stageplots: [], riders: [], texts: [], images: [] }));
    expect(zip.file('demo-band/upcoming-dates.txt')).toBeNull();
  });

  it('formats in the gig timezone and survives an unknown one', () => {
    expect(pressKitDateLine({ title: 'X', startsAt: '2027-07-10T13:00:00.000Z', timezone: 'Europe/Oslo' })).toContain('15:00');
    expect(() => pressKitDateLine({ title: 'X', startsAt: '2027-07-10T13:00:00.000Z', timezone: 'Not/AZone' })).not.toThrow();
  });
});
