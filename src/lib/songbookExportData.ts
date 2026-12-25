import type { Band } from '../types';
import { dataClient } from './dataClient';
import type { SongbookExportInput } from './songbookExport';
import { loadSongRecordings } from './songRecordings';

/**
 * Everything the export ZIP holds, straight from the server. Any part that can't be loaded fails the
 * whole export: a backup that quietly lacks something is worse than none.
 */
export async function loadSongbookExport(bands: Band[]): Promise<SongbookExportInput> {
  const fresh = { fresh: true };
  const perBand = await Promise.all(bands.map(async ({ id }) => {
    const [songs, songLists, setlists, riders, pressKits, tours, gigs, images] = await Promise.all([
      dataClient.bandSongs.list(id, fresh),
      dataClient.bandSongLists.list(id, fresh),
      dataClient.bandSetlists.list(id, fresh),
      dataClient.bandRiders.list(id, fresh),
      dataClient.bandPressKits.list(id, fresh),
      dataClient.bandTours.list(id, fresh),
      dataClient.bandGigs.list(id, fresh),
      dataClient.bandPressKitImages.list(id),
    ]);
    const recordings = Object.fromEntries(
      await Promise.all(songs.map(async (song) => [song.id, await loadSongRecordings(id, song.id)] as const)),
    );
    return {
      id, songs, songLists, setlists, riders, pressKits, tours, gigs, recordings,
      images: images
        .map((image) => ({ id: image.id, title: image.title, url: image.url, mimeType: image.mimeType }))
        .filter((image) => image.url.length > 0),
    };
  }));
  const byBand = <K extends keyof (typeof perBand)[number]>(key: K) =>
    Object.fromEntries(perBand.map((band) => [band.id, band[key]])) as Record<string, (typeof perBand)[number][K]>;

  return {
    bands,
    bandSongsByBandId: byBand('songs'),
    bandSongListsByBandId: byBand('songLists'),
    bandSetlistsByBandId: byBand('setlists'),
    bandInputListsByBandId: byBand('riders'),
    bandPressKitsByBandId: byBand('pressKits'),
    bandToursByBandId: byBand('tours'),
    bandGigsByBandId: byBand('gigs'),
    bandPressKitImagesByBandId: byBand('images'),
    bandRecordingsBySongId: byBand('recordings'),
  };
}
