import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Band } from '../types';

const h = vi.hoisted(() => {
  const list = () => vi.fn(async (): Promise<unknown[]> => []);
  return { songs: list(), gigs: list(), other: list(), images: list(), recordings: list() };
});
vi.mock('./dataClient', () => ({
  dataClient: {
    bandSongs: { list: h.songs }, bandSongLists: { list: h.other }, bandSetlists: { list: h.other }, bandRiders: { list: h.other },
    bandPressKits: { list: h.other }, bandTours: { list: h.other }, bandGigs: { list: h.gigs }, bandPressKitImages: { list: h.images },
  },
}));
vi.mock('./songRecordings', () => ({ loadSongRecordings: h.recordings }));
const { loadSongbookExport } = await import('./songbookExportData');

const bands = [{ id: 'b1', name: 'One' }, { id: 'b2', name: 'Two' }] as Band[];
afterEach(() => { vi.clearAllMocks(); });

describe('loadSongbookExport', () => {
  it('asks the server for everything in every band, never an offline copy', async () => {
    h.songs.mockResolvedValueOnce([{ id: 's1' }]).mockResolvedValueOnce([{ id: 's2' }]);
    h.recordings.mockResolvedValueOnce([{ id: 'r1' }]);
    const data = await loadSongbookExport(bands);
    expect(data.bandSongsByBandId).toEqual({ b1: [{ id: 's1' }], b2: [{ id: 's2' }] });
    expect(data.bandRecordingsBySongId.b1).toEqual({ s1: [{ id: 'r1' }] });
    expect(h.songs).toHaveBeenCalledWith('b1', { fresh: true });
    expect(h.gigs).toHaveBeenCalledWith('b2', { fresh: true });
  });

  it('fails when anything is missing, rather than leaving it out of the backup', async () => {
    h.gigs.mockRejectedValueOnce(new Error('No connection'));
    await expect(loadSongbookExport(bands)).rejects.toThrow('No connection');
    h.songs.mockResolvedValueOnce([{ id: 's1' }]);
    h.recordings.mockRejectedValueOnce(new Error('No recordings'));
    await expect(loadSongbookExport(bands)).rejects.toThrow('No recordings');
  });
});
