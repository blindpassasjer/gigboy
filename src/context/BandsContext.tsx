import i18n from '../i18n';
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { generateId } from '../lib/uuid';
import type {
  Band,
  SongHandNoteDocument,
  Setlist,
  SetlistBreak,
  Song,
  SongList,
  StageplotItem,
  InputList,
  PressKit,
  Tour,
  Gig,
} from '../types';
import type { TrashListItem } from '../components/TrashView';
import {
  compareTrashByDeletedAtDesc,
  createTrashTimestamps,
} from '../lib/trash';
import {
  sortInputLists,
  withSequentialInputListSortOrder,
} from '../lib/inputLists';
import { useAuth } from './AuthContext';
import { moveIdBefore } from '../utils/arrayUtils';
import { newBreakId, sanitizeBreaks } from '../lib/setlistBreaks';
import { dataClient } from '../lib/dataClient';
import { selectBandLogo, uploadBandLogoAsset } from '../lib/bandLogos';
import { toUploadableImage } from '../utils/imageThumbnail';
import { compareBands } from '../lib/bandUtils';
import { saveSongScrollSeconds } from '../lib/songScroll';
import { saveBandTranspose } from '../lib/songMemberPrefs';
import { saveLatest } from '../lib/saveLatest';

/** Strip keys with undefined values so the API doesn't choke on them. */
function stripUndefinedFields<T extends object>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj as Record<string, unknown>).filter(([, v]) => v !== undefined),
  ) as T;
}

function canEditBandLibrary(band: Band, userId: string | null) {
  if (!userId) return false;
  return band.ownerId === userId || band.memberRoles[userId] === 'editor';
}

function sortBandSongs(songs: Song[]) {
  return [...songs].sort((a, b) => {
    const aSortOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const bSortOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (aSortOrder !== bSortOrder) return aSortOrder - bSortOrder;
    return a.title.localeCompare(b.title);
  });
}

function sortBandSongLists(songLists: SongList[]) {
  return [...songLists].sort((a, b) => {
    const aSortOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const bSortOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (aSortOrder !== bSortOrder) return aSortOrder - bSortOrder;
    return a.name.localeCompare(b.name);
  });
}

function sortBandSetlists(setlists: Setlist[]) {  return [...setlists].sort((a, b) => {
    const aSortOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const bSortOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (aSortOrder !== bSortOrder) return aSortOrder - bSortOrder;
    return a.name.localeCompare(b.name);
  });
}

function moveSongInArray(songs: Song[], songId: string, beforeSongId: string | null) {
  const currentIndex = songs.findIndex((song) => song.id === songId);
  if (currentIndex < 0) return songs;

  const nextSongs = [...songs];
  const [movingSong] = nextSongs.splice(currentIndex, 1);
  if (!movingSong) return songs;

  if (beforeSongId === null) {
    nextSongs.push(movingSong);
    return nextSongs;
  }

  const targetIndex = nextSongs.findIndex((song) => song.id === beforeSongId);
  if (targetIndex < 0) return songs;

  nextSongs.splice(targetIndex, 0, movingSong);
  return nextSongs;
}

function withSequentialSortOrder(songs: Song[]) {
  return songs.map((song, index) => ({ ...song, sortOrder: index }));
}

function withSequentialSongListSortOrder(songLists: SongList[]) {
  return songLists.map((songList, index) => ({ ...songList, sortOrder: index }));
}

function withSequentialSetlistSortOrder(setlists: Setlist[]) {
  return setlists.map((setlist, index) => ({ ...setlist, sortOrder: index }));
}

interface BandsContextValue {
  bands: Band[];
  bandSongsByBandId: Record<string, Song[]>;
  bandSongListsByBandId: Record<string, SongList[]>;
  bandSetlistsByBandId: Record<string, Setlist[]>;
  bandInputListsByBandId: Record<string, InputList[]>;
  bandPressKitsByBandId: Record<string, PressKit[]>;
  bandToursByBandId: Record<string, Tour[]>;
  bandGigsByBandId: Record<string, Gig[]>;
  bandTrashByBandId: Record<string, TrashListItem[]>;
  loading: boolean;
  refreshBands: () => Promise<void>;
  createBand: (name: string, description?: string, icon?: string) => Promise<{ bandId: string | null; error: string | null }>;
  deleteBand: (bandId: string) => Promise<string | null>;
  renameBand: (bandId: string, name: string) => Promise<string | null>;
  updateBandDescription: (bandId: string, description: string) => Promise<string | null>;
  removeMember: (bandId: string, memberId: string) => Promise<string | null>;
  leaveBand: (bandId: string) => Promise<string | null>;
  refreshBandSongs: (bandId: string) => Promise<void>;
  refreshBandSongLists: (bandId: string) => Promise<void>;
  refreshBandSetlists: (bandId: string) => Promise<void>;
  refreshBandInputLists: (bandId: string) => Promise<void>;
  refreshBandPressKits: (bandId: string) => Promise<void>;
  refreshBandTours: (bandId: string) => Promise<void>;
  refreshBandGigs: (bandId: string) => Promise<void>;
  /** Applies a local change to a band's cached gigs (after the gigs page saves or deletes one). */
  updateBandGigsCache: (bandId: string, update: (gigs: Gig[]) => Gig[]) => void;
  refreshBandTrash: (bandId: string) => Promise<void>;
  addSongToBandLibrary: (bandId: string, song: Song) => Promise<string | null>;
  updateBandSong: (bandId: string, song: Song) => Promise<string | null>;
  /** Saves a song's autoscroll time for the band (editors only). Not a song edit: no revision. */
  saveBandSongScrollSeconds: (bandId: string, songId: string, scrollSeconds: number) => Promise<string | null>;
  /** Saves the key the whole band sees a song in (editors only). Not a song edit: no revision. */
  saveBandSongTranspose: (bandId: string, songId: string, transpose: number) => Promise<string | null>;
  removeSongFromBandLibrary: (bandId: string, songId: string) => Promise<string | null>;
  moveBandSong: (bandId: string, songId: string, beforeSongId: string | null) => Promise<string | null>;
  addBandSongList: (
    bandId: string,
    name: string,
    initial?: { songIds?: string[]; icon?: string },
  ) => Promise<{ songListId: string | null; error: string | null }>;
  renameBandSongList: (bandId: string, songListId: string, name: string) => Promise<string | null>;
  updateBandSongListIcon: (bandId: string, songListId: string, icon?: string) => Promise<string | null>;
  updateBandLibraryAppearance: (bandId: string, appearance: { icon?: string; color?: string }) => Promise<string | null>;
  updateBandLogo: (bandId: string, file: File | null) => Promise<string | null>;
  deleteBandSongList: (bandId: string, songListId: string) => Promise<string | null>;
  addSongToBandSongList: (bandId: string, songListId: string, songId: string) => Promise<string | null>;
  removeSongFromBandSongList: (bandId: string, songListId: string, songId: string) => Promise<string | null>;
  moveSongInBandSongList: (bandId: string, songListId: string, songId: string, beforeSongId: string | null) => Promise<string | null>;
  addBandSetlist: (
    bandId: string,
    name: string,
    initial?: { songIds?: string[]; songNotes?: Record<string, string>; icon?: string },
  ) => Promise<{ setlistId: string | null; error: string | null }>;
  renameBandSetlist: (bandId: string, setlistId: string, name: string) => Promise<string | null>;
  updateBandSetlistIcon: (bandId: string, setlistId: string, icon?: string) => Promise<string | null>;
  deleteBandSetlist: (bandId: string, setlistId: string) => Promise<string | null>;
  addSongToBandSetlist: (bandId: string, setlistId: string, songId: string) => Promise<string | null>;
  addSongsToBandSetlist: (bandId: string, setlistId: string, songIds: string[]) => Promise<string | null>;
  removeSongFromBandSetlist: (bandId: string, setlistId: string, songId: string) => Promise<string | null>;
  moveSongInBandSetlist: (bandId: string, setlistId: string, songId: string, beforeSongId: string | null) => Promise<string | null>;
  updateSongNoteInBandSetlist: (bandId: string, setlistId: string, songId: string, note: string) => Promise<string | null>;
  /** Adds a break after `afterId` (a song or break in the setlist), or at the end when null. */
  addBreakToBandSetlist: (bandId: string, setlistId: string, afterId: string | null, info?: SetlistBreak) => Promise<string | null>;
  updateBreakInBandSetlist: (bandId: string, setlistId: string, breakId: string, info: SetlistBreak) => Promise<string | null>;
  addBandTour: (bandId: string, name: string) => Promise<{ tourId: string | null; error: string | null }>;
  renameBandTour: (bandId: string, tourId: string, name: string) => Promise<string | null>;
  deleteBandTour: (bandId: string, tourId: string) => Promise<string | null>;
  addBandPressKit: (bandId: string, name: string) => Promise<{ kitId: string | null; error: string | null }>;
  deleteBandPressKit: (bandId: string, kitId: string) => Promise<string | null>;
  renameBandPressKit: (bandId: string, kitId: string, name: string) => Promise<string | null>;
  updateBandPressKitIcon: (bandId: string, kitId: string, icon?: string) => Promise<string | null>;
  addBandInputList: (
    bandId: string,
    name: string,
    initial?: {
      icon?: string;
      hospitalityNotes?: string;
      logisticsNotes?: string;
      items?: StageplotItem[];
      drawingLayers?: SongHandNoteDocument[];
    },
  ) => Promise<{ riderId: string | null; error: string | null }>;
  renameBandInputList: (bandId: string, riderId: string, name: string) => Promise<string | null>;
  updateBandInputListIcon: (bandId: string, riderId: string, icon?: string) => Promise<string | null>;
  setBandInputListPublicShare: (bandId: string, riderId: string, enabled: boolean) => Promise<string | null>;
  updateBandInputListContent: (params: {
    bandId: string;
    riderId: string;
    hospitalityNotes: string;
    logisticsNotes: string;
  }) => Promise<string | null>;
  updateBandInputListStageplotContent: (params: {
    bandId: string;
    riderId: string;
    items: StageplotItem[];
    drawingLayers: SongHandNoteDocument[];
  }) => Promise<string | null>;
  deleteBandInputList: (bandId: string, riderId: string) => Promise<string | null>;
  restoreBandTrashItem: (bandId: string, trashId: string) => Promise<string | null>;
  deleteBandTrashItemPermanently: (bandId: string, trashId: string) => Promise<string | null>;
}

const BandsContext = createContext<BandsContextValue | null>(null);

export function BandsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [bands, setBands] = useState<Band[]>([]);
  const [bandSongsByBandId, setBandSongsByBandId] = useState<Record<string, Song[]>>({});
  const [bandSongListsByBandId, setBandSongListsByBandId] = useState<Record<string, SongList[]>>({});
  const [bandSetlistsByBandId, setBandSetlistsByBandId] = useState<Record<string, Setlist[]>>({});
  const [bandInputListsByBandId, setBandInputListsByBandId] = useState<Record<string, InputList[]>>({});
  const [bandPressKitsByBandId, setBandPressKitsByBandId] = useState<Record<string, PressKit[]>>({});
  const [bandToursByBandId, setBandToursByBandId] = useState<Record<string, Tour[]>>({});
  const [bandGigsByBandId, setBandGigsByBandId] = useState<Record<string, Gig[]>>({});
  const [bandTrashByBandId, setBandTrashByBandId] = useState<Record<string, TrashListItem[]>>({});
  const [fetching, setFetching] = useState(false);
  // The first fetch for a user only starts in an effect, so `fetching` alone is
  // false on the first render after sign-in; treat that gap as loading too, or
  // the root redirect sees "no bands" and lands on the profile page.
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const loading = fetching || (Boolean(userId) && loadedUserId !== userId);

  const refreshBands = useCallback(async () => {
    if (!userId) {
      setBands([]);
      return;
    }
    const nextBands = await dataClient.bands.list();
    setBands(nextBands);
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setBands([]);
      setBandSongsByBandId({});
      setBandSongListsByBandId({});
      setBandSetlistsByBandId({});
      setBandInputListsByBandId({});
      setBandPressKitsByBandId({});
      setBandToursByBandId({});
      setBandGigsByBandId({});
      setBandTrashByBandId({});
      setFetching(false);
      setLoadedUserId(null);
      return;
    }

    // Self-host has no realtime subscriptions: fetch once via the API-backed dataClient.
    setFetching(true);
    void dataClient.bands.list().then((nextBands) => {
      setBands(nextBands);
      setFetching(false);
      setLoadedUserId(userId);
    }).catch((error) => {
      console.error('Failed to load bands.', error);
      setFetching(false);
      setLoadedUserId(userId);
    });
  }, [refreshBands, userId]);

  const refreshBandSongs = useCallback(async (bandId: string) => {
    if (!userId) return;

    const songs = sortBandSongs(await dataClient.bandSongs.list(bandId));

    setBandSongsByBandId((prev) => ({
      ...prev,
      [bandId]: songs,
    }));
  }, [userId]);

  const refreshBandSongLists = useCallback(async (bandId: string) => {
    if (!userId) return;

    const songLists = sortBandSongLists(await dataClient.bandSongLists.list(bandId));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: songLists,
    }));
  }, [userId]);

  const refreshBandSetlists = useCallback(async (bandId: string) => {
    if (!userId) return;

    const setlists = sortBandSetlists(await dataClient.bandSetlists.list(bandId));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: setlists,
    }));
  }, [userId]);

  const refreshBandInputLists = useCallback(async (bandId: string) => {
    if (!userId) return;

    const riders = sortInputLists(await dataClient.bandRiders.list(bandId));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: riders,
    }));
  }, [userId]);

  const refreshBandPressKits = useCallback(async (bandId: string) => {
    if (!userId) return;

    const kits = await dataClient.bandPressKits.list(bandId);

    setBandPressKitsByBandId((prev) => ({ ...prev, [bandId]: kits }));
  }, [userId]);

  const refreshBandTours = useCallback(async (bandId: string) => {
    if (!userId) return;

    const tours = await dataClient.bandTours.list(bandId);

    setBandToursByBandId((prev) => ({ ...prev, [bandId]: tours }));
  }, [userId]);

  const refreshBandGigs = useCallback(async (bandId: string) => {
    if (!userId) return;

    const gigs = await dataClient.bandGigs.list(bandId);

    setBandGigsByBandId((prev) => ({ ...prev, [bandId]: gigs }));
  }, [userId]);

  const updateBandGigsCache = useCallback((bandId: string, update: (gigs: Gig[]) => Gig[]) => {
    setBandGigsByBandId((prev) => ({ ...prev, [bandId]: update(prev[bandId] ?? []) }));
  }, []);

  const addBandTour = useCallback(async (bandId: string, name: string): Promise<{ tourId: string | null; error: string | null }> => {
    if (!userId) return { tourId: null, error: i18n.t('bandErrors.notSignedIn') };

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return { tourId: null, error: i18n.t('serverErrors.bandNotFound') };

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return { tourId: null, error: i18n.t('bandErrors.noPermissionBand') };

    const trimmed = name.trim();
    if (!trimmed) return { tourId: null, error: i18n.t('bandErrors.tourNameIsRequired') };

    try {
      const existing = bandToursByBandId[bandId] ?? [];
      const newTour = await dataClient.bandTours.create(bandId, {
        id: generateId(),
        name: trimmed,
        sortOrder: existing.length,
      });
      setBandToursByBandId((prev) => ({ ...prev, [bandId]: [...(prev[bandId] ?? []), newTour] }));
      return { tourId: newTour.id, error: null };
    } catch (error) {
      return { tourId: null, error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateTour') };
    }
  }, [bandToursByBandId, bands, userId]);

  const renameBandTour = useCallback(async (bandId: string, tourId: string, name: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.notSignedIn');
    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');
    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');
    const trimmed = name.trim();
    if (!trimmed) return i18n.t('bandErrors.tourNameIsRequired');
    const previousTours = bandToursByBandId[bandId] ?? [];
    const target = previousTours.find((tour) => tour.id === tourId);
    if (!target) return i18n.t('bandErrors.tourNotFound');
    const nextTour: Tour = { ...target, name: trimmed };
    setBandToursByBandId((prev) => ({
      ...prev,
      [bandId]: (prev[bandId] ?? []).map((t) => (t.id === tourId ? nextTour : t)),
    }));
    try {
      await dataClient.bandTours.update(bandId, nextTour);
      return null;
    } catch (error) {
      setBandToursByBandId((prev) => ({ ...prev, [bandId]: previousTours }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenameTour');
    }
  }, [bandToursByBandId, bands, userId]);

  const deleteBandTour = useCallback(async (bandId: string, tourId: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.notSignedIn');

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousTours = bandToursByBandId[bandId] ?? [];
    const tourToDelete = previousTours.find((entry) => entry.id === tourId);
    if (!tourToDelete) return null;

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();

    setBandToursByBandId((prev) => ({
      ...prev,
      [bandId]: previousTours.filter((t) => t.id !== tourId),
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        { trashId, itemType: 'tour' as const, name: tourToDelete.name, deletedAt, purgeAt },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call; the tour's gigs are kept, ungrouped.
      await dataClient.bandTours.remove(bandId, tourId);
      // The server keeps the tour's gigs but ungroups them; mirror that in the cache.
      setBandGigsByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).map((g) => (g.tourId === tourId ? { ...g, tourId: undefined } : g)),
      }));
      return null;
    } catch (error) {
      setBandToursByBandId((prev) => ({ ...prev, [bandId]: previousTours }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToMoveTourToTrash');
    }
  }, [bandToursByBandId, bands, userId]);

  const addBandPressKit = useCallback(async (bandId: string, name: string): Promise<{ kitId: string | null; error: string | null }> => {
    if (!userId || !user?.email) return { kitId: null, error: i18n.t('bandErrors.notSignedIn') };

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return { kitId: null, error: i18n.t('serverErrors.bandNotFound') };

    const trimmed = name.trim();
    if (!trimmed) return { kitId: null, error: i18n.t('bandErrors.pressKitNameIsRequired') };

    try {
      const newKit = await dataClient.bandPressKits.create(bandId, {
        id: '',
        name: trimmed,
        richText: '',
        imageIds: [],
        createdAt: new Date().toISOString(),
      });

      setBandPressKitsByBandId((prev) => ({
        ...prev,
        [bandId]: [...(prev[bandId] ?? []), newKit],
      }));

      return { kitId: newKit.id, error: null };
    } catch (error) {
      return { kitId: null, error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreatePressKit') };
    }
  }, [bands, userId, user?.email]);

  const deleteBandPressKit = useCallback(async (bandId: string, kitId: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.notSignedIn');

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousKits = bandPressKitsByBandId[bandId] ?? [];
    const kitToDelete = previousKits.find((entry) => entry.id === kitId);
    if (!kitToDelete) return null;

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();

    const nextKits = previousKits.filter((k) => k.id !== kitId);
    setBandPressKitsByBandId((prev) => ({
      ...prev,
      [bandId]: nextKits,
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        {
          trashId,
          itemType: 'pressKit' as const,
          name: kitToDelete.name,
          deletedAt,
          purgeAt,
        },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call.
      await dataClient.bandPressKits.remove(bandId, kitId);
      return null;
    } catch (error) {
      setBandPressKitsByBandId((prev) => ({
        ...prev,
        [bandId]: previousKits,
      }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToMovePressKitTo');
    }
  }, [bandPressKitsByBandId, bands, userId]);

  const renameBandPressKit = useCallback(async (bandId: string, kitId: string, name: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.bandPressKitsRequireCloudSync');
    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');
    if (!band.memberIds.includes(userId)) return i18n.t('bandErrors.noPermissionBand');
    const trimmed = name.trim();
    if (!trimmed) return i18n.t('bandErrors.pressKitNameIsRequired');
    const previousKits = bandPressKitsByBandId[bandId] ?? [];
    const target = previousKits.find((kit) => kit.id === kitId);
    if (!target) return i18n.t('serverErrors.pressKitNotFound');
    const nextKit: PressKit = { ...target, name: trimmed };
    setBandPressKitsByBandId((prev) => ({
      ...prev,
      [bandId]: (prev[bandId] ?? []).map((k) => k.id === kitId ? nextKit : k),
    }));
    try {
      await dataClient.bandPressKits.update(bandId, nextKit);
      return null;
    } catch (error) {
      setBandPressKitsByBandId((prev) => ({ ...prev, [bandId]: previousKits }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenamePressKit');
    }
  }, [bandPressKitsByBandId, bands, userId]);

  const updateBandPressKitIcon = useCallback(async (bandId: string, kitId: string, icon?: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.bandPressKitsRequireCloudSync');
    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');
    if (!band.memberIds.includes(userId)) return i18n.t('bandErrors.noPermissionBand');
    const previousKits = bandPressKitsByBandId[bandId] ?? [];
    const target = previousKits.find((kit) => kit.id === kitId);
    if (!target) return i18n.t('serverErrors.pressKitNotFound');
    const nextKit: PressKit = { ...target, icon };
    setBandPressKitsByBandId((prev) => ({
      ...prev,
      [bandId]: (prev[bandId] ?? []).map((k) => k.id === kitId ? nextKit : k),
    }));
    try {
      await dataClient.bandPressKits.update(bandId, nextKit);
      return null;
    } catch (error) {
      setBandPressKitsByBandId((prev) => ({ ...prev, [bandId]: previousKits }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdatePressKitIcon');
    }
  }, [bandPressKitsByBandId, bands, userId]);

  const refreshBandTrash = useCallback(async (bandId: string) => {
    if (!userId) return;

    // The server sweeps expired trash rows (and deletes their underlying stored files) as
    // part of this request, so the returned list is already free of expired items.
    const items = await dataClient.bandTrash.list(bandId);

    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: items,
    }));
  }, [userId]);

  const createBand = useCallback(async (name: string, description?: string, icon?: string) => {
    if (!userId) {
      return { bandId: null, error: i18n.t('bandErrors.bandsRequireASignedInAccount') };
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return { bandId: null, error: i18n.t('serverErrors.bandNameIsRequired') };
    }

    try {
      const band = await dataClient.bands.create({ name: trimmedName, description, icon });
      await refreshBands();
      return { bandId: band.id, error: null };
    } catch (error) {
      return {
        bandId: null,
        error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateBand'),
      };
    }
  }, [refreshBands, userId]);

  const deleteBand = useCallback(async (bandId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    try {
      await dataClient.bands.remove(bandId);
      setBands((prev) => prev.filter((entry) => entry.id !== bandId));
      setBandSongsByBandId((prev) => {
        const next = { ...prev };
        delete next[bandId];
        return next;
      });
      setBandSongListsByBandId((prev) => {
        const next = { ...prev };
        delete next[bandId];
        return next;
      });
      setBandSetlistsByBandId((prev) => {
        const next = { ...prev };
        delete next[bandId];
        return next;
      });
      setBandTrashByBandId((prev) => {
        const next = { ...prev };
        delete next[bandId];
        return next;
      });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToDeleteBand');
    }
  }, [bands, userId]);

  const renameBand = useCallback(async (bandId: string, name: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return i18n.t('serverErrors.bandNameIsRequired');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    if (!canEditBandLibrary(band, userId)) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousBands = bands;
    const now = new Date().toISOString();
    const nextBands = bands
      .map((entry) => (entry.id === bandId ? { ...entry, name: trimmedName, updatedAt: now } : entry))
      .sort(compareBands);

    setBands(nextBands);

    try {
      await dataClient.bands.update(bandId, { name: trimmedName });
      return null;
    } catch (error) {
      setBands(previousBands);
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenameBand');
    }
  }, [bands, userId]);

  const updateBandDescription = useCallback(async (bandId: string, description: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    if (!canEditBandLibrary(band, userId)) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const trimmed = description.trim();
    if (trimmed.length > 240) {
      return i18n.t('bandErrors.bandDescriptionMustBe240Characters');
    }

    const previousBands = bands;
    const now = new Date().toISOString();
    const nextDescription = trimmed || undefined;
    const nextBands = bands.map((entry) =>
      entry.id === bandId ? { ...entry, description: nextDescription, updatedAt: now } : entry
    );

    setBands(nextBands);

    try {
      await dataClient.bands.update(bandId, { description: trimmed });
      return null;
    } catch (error) {
      setBands(previousBands);
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandDescription');
    }
  }, [bands, userId]);

  const updateBandLibraryAppearance = useCallback(async (
    bandId: string,
    appearance: { icon?: string; color?: string }
  ) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    if (!canEditBandLibrary(band, userId)) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousBands = bands;
    const now = new Date().toISOString();
    const { icon, color } = appearance;
    const nextBands = bands
      .map((entry) => (entry.id === bandId ? { ...entry, icon, color, updatedAt: now } : entry))
      .sort(compareBands);

    setBands(nextBands);

    try {
      // The self-host schema only persists `icon`; `color` is not (yet) a stored band field.
      await dataClient.bands.update(bandId, { icon });
      return null;
    } catch (error) {
      setBands(previousBands);
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandAppearance');
    }
  }, [bands, userId]);

  const updateBandLogo = useCallback(async (bandId: string, file: File | null) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    if (!canEditBandLibrary(band, userId)) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousBands = bands;
    try {
      if (!file) {
        const updated = await selectBandLogo(bandId, null);
        setBands((prev) => prev.map((entry) => (entry.id === bandId ? { ...entry, logo: updated.logo } : entry)).sort(compareBands));
        return null;
      }
      const uploadable = await toUploadableImage(file);
      if (!uploadable) {
        setBands(previousBands);
        return i18n.t('bandErrors.couldNotReadThatImageTry');
      }
      const asset = await uploadBandLogoAsset(bandId, uploadable);
      const updated = await selectBandLogo(bandId, asset.id);
      setBands((prev) => prev.map((entry) => (entry.id === bandId ? { ...entry, logo: updated.logo } : entry)).sort(compareBands));
      return null;
    } catch (error) {
      setBands(previousBands);
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandLogo');
    }
  }, [bands, userId]);

  const removeMember = useCallback(async (bandId: string, memberId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }

    try {
      await dataClient.bands.removeMember(bandId, memberId);
      setBands((prev) => prev.map((band) => {
        if (band.id !== bandId) return band;
        const nextMemberIds = band.memberIds.filter((entry) => entry !== memberId);
        const nextMemberRoles = { ...band.memberRoles };
        const nextMemberEmails = { ...band.memberEmails };
        const nextMemberUsernames = { ...band.memberUsernames };
        const nextMemberFullNames = { ...band.memberFullNames };
        const nextMemberAvatars = { ...band.memberAvatars };
        delete nextMemberRoles[memberId];
        delete nextMemberEmails[memberId];
        delete nextMemberUsernames[memberId];
        delete nextMemberFullNames[memberId];
        delete nextMemberAvatars[memberId];
        return {
          ...band,
          memberIds: nextMemberIds,
          memberRoles: nextMemberRoles,
          memberEmails: nextMemberEmails,
          memberUsernames: nextMemberUsernames,
          memberFullNames: nextMemberFullNames,
          memberAvatars: nextMemberAvatars,
          updatedAt: new Date().toISOString(),
        };
      }));
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRemoveBandMember');
    }
  }, [userId]);

  const leaveBand = useCallback(async (bandId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandsRequireASignedInAccount');
    }
    return removeMember(bandId, userId);
  }, [removeMember, userId]);

  const addSongToBandLibrary = useCallback(async (bandId: string, song: Song) => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionLibrary');
    }

    const currentBandSongs = bandSongsByBandId[bandId] ?? [];

    const songId = song.id || generateId();
    const nextSortOrder = currentBandSongs.reduce((max, entry) => {
      if (typeof entry.sortOrder !== 'number') return max;
      return Math.max(max, entry.sortOrder);
    }, -1) + 1;
    const nextSong: Song = {
      ...song,
      id: songId,
      sortOrder: nextSortOrder,
      updatedAt: new Date().toISOString(),
    };

    try {
      await dataClient.bandSongs.create(bandId, nextSong);
      await refreshBandSongs(bandId);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToAddSongToBand');
    }
  }, [bandSongsByBandId, bands, refreshBandSongs, userId]);

  const updateBandSong = useCallback(async (bandId: string, song: Song) => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionLibrary');
    }

    const previousSongs = bandSongsByBandId[bandId] ?? [];
    const existingSong = previousSongs.find((entry) => entry.id === song.id);
    if (!existingSong) {
      return i18n.t('bandErrors.songNotFoundInThisBand');
    }

    const nextSong: Song = {
      ...song,
      // Saved separately (saveBandSongScrollSeconds); the song form never touches it.
      scrollSeconds: existingSong.scrollSeconds,
      sortOrder: song.sortOrder ?? existingSong.sortOrder,
      createdAt: existingSong.createdAt ?? song.createdAt,
      updatedAt: new Date().toISOString(),
    };

    const nextSongs = previousSongs.map((entry) => (entry.id === nextSong.id ? nextSong : entry));
    setBandSongsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongs,
    }));

    try {
      await dataClient.bandSongs.update(bandId, nextSong);
      return null;
    } catch (error) {
      setBandSongsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongs,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSong');
    }
  }, [bandSongsByBandId, bands, userId]);

  const saveBandSongScrollSeconds = useCallback(async (bandId: string, songId: string, scrollSeconds: number) => {
    try {
      const saved = await saveSongScrollSeconds(bandId, songId, scrollSeconds);
      setBandSongsByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).map((entry) => (entry.id === songId ? { ...entry, scrollSeconds: saved } : entry)),
      }));
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('dataErrors.saveScrollSpeed');
    }
  }, []);

  const saveBandSongTranspose = useCallback((bandId: string, songId: string, transpose: number) => saveLatest({
    key: `transpose:${songId}`,
    value: transpose,
    previous: bandSongsByBandId[bandId]?.find((entry) => entry.id === songId)?.preferredTranspose ?? 0,
    write: (value) => saveBandTranspose(bandId, songId, value),
    apply: (value) => setBandSongsByBandId((prev) => ({
      ...prev,
      [bandId]: (prev[bandId] ?? []).map((entry) => (
        entry.id === songId ? { ...entry, preferredTranspose: value || undefined } : entry
      )),
    })),
  }), [bandSongsByBandId]);

  const removeSongFromBandLibrary = useCallback(async (bandId: string, songId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionLibrary');
    }

    const previousSongs = bandSongsByBandId[bandId] ?? [];
    const songToDelete = previousSongs.find((song) => song.id === songId);
    if (!songToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();

    setBandSongsByBandId((prev) => ({
      ...prev,
      [bandId]: previousSongs.filter((song) => song.id !== songId),
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        {
          trashId,
          itemType: 'song' as const,
          name: songToDelete.title,
          deletedAt,
          purgeAt,
        },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call.
      await dataClient.bandSongs.remove(bandId, songId);
      return null;
    } catch (error) {
      setBandSongsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongs,
      }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRemoveSongFromBand');
    }
  }, [bandSongsByBandId, bands, userId]);

  const moveBandSong = useCallback(async (bandId: string, songId: string, beforeSongId: string | null) => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return i18n.t('serverErrors.bandNotFound');
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionLibrary');
    }

    const previousSongs = bandSongsByBandId[bandId] ?? [];
    const reorderedSongs = moveSongInArray(previousSongs, songId, beforeSongId);
    if (reorderedSongs === previousSongs) {
      return null;
    }

    const nextSongs = withSequentialSortOrder(reorderedSongs);

    setBandSongsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongs,
    }));

    try {
      await Promise.all(nextSongs.map((song) => dataClient.bandSongs.update(bandId, song)));
      return null;
    } catch (error) {
      setBandSongsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongs,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToReorderSongsInBand');
    }
  }, [bandSongsByBandId, bands, userId]);

  const addBandSongList = useCallback(async (
    bandId: string,
    name: string,
    initial?: { songIds?: string[]; icon?: string },
  ) => {
    if (!userId) {
      return { songListId: null, error: i18n.t('bandErrors.bandSonglistsRequireASignedIn') };
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return { songListId: null, error: i18n.t('serverErrors.bandNotFound') };
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return { songListId: null, error: i18n.t('bandErrors.noPermissionBand') };
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return { songListId: null, error: i18n.t('bandErrors.songlistNameIsRequired') };
    }

    const songListId = generateId();
    const currentSongLists = bandSongListsByBandId[bandId] ?? [];
    const nextSongList: SongList = {
      id: songListId,
      name: trimmedName,
      songIds: initial?.songIds ?? [],
      icon: initial?.icon,
      sortOrder: currentSongLists.length,
    };

    try {
      await dataClient.bandSongLists.create(bandId, nextSongList);
      await refreshBandSongLists(bandId);
      return { songListId, error: null };
    } catch (error) {
      return {
        songListId: null,
        error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateBandSonglist'),
      };
    }
  }, [bandSongListsByBandId, bands, refreshBandSongLists, userId]);

  const renameBandSongList = useCallback(async (bandId: string, songListId: string, name: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return i18n.t('bandErrors.songlistNameIsRequired');
    }

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const targetSongList = previousSongLists.find((songList) => songList.id === songListId);
    if (!targetSongList) return i18n.t('bandErrors.songlistNotFound');
    const nextSongList = { ...targetSongList, name: trimmedName };
    const nextSongLists = previousSongLists.map((songList) => (
      songList.id === songListId ? nextSongList : songList
    ));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));

    try {
      await dataClient.bandSongLists.update(bandId, nextSongList);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenameBandSonglist');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const updateBandSongListIcon = useCallback(async (bandId: string, songListId: string, icon?: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const targetSongList = previousSongLists.find((songList) => songList.id === songListId);
    if (!targetSongList) return i18n.t('bandErrors.songlistNotFound');
    const nextSongList = { ...targetSongList, icon };
    const nextSongLists = previousSongLists.map((songList) => (
      songList.id === songListId ? nextSongList : songList
    ));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));

    try {
      await dataClient.bandSongLists.update(bandId, nextSongList);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSonglistIcon');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const deleteBandSongList = useCallback(async (bandId: string, songListId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const songListToDelete = previousSongLists.find((songList) => songList.id === songListId);
    if (!songListToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextSongLists = withSequentialSongListSortOrder(
      previousSongLists.filter((songList) => songList.id !== songListId)
    );

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        {
          trashId,
          itemType: 'songlist' as const,
          name: songListToDelete.name,
          deletedAt,
          purgeAt,
        },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call.
      await Promise.all([
        dataClient.bandSongLists.remove(bandId, songListId),
        ...nextSongLists.map((songList) => dataClient.bandSongLists.update(bandId, songList)),
      ]);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToDeleteBandSonglist');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const addSongToBandSongList = useCallback(async (bandId: string, songListId: string, songId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const targetSongList = previousSongLists.find((songList) => songList.id === songListId);
    if (!targetSongList || targetSongList.songIds.includes(songId)) {
      return null;
    }

    const nextSongList = { ...targetSongList, songIds: [...targetSongList.songIds, songId] };
    const nextSongLists = previousSongLists.map((songList) => (
      songList.id === songListId ? nextSongList : songList
    ));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));

    try {
      await dataClient.bandSongLists.update(bandId, nextSongList);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSonglist');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const removeSongFromBandSongList = useCallback(async (bandId: string, songListId: string, songId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const targetSongList = previousSongLists.find((songList) => songList.id === songListId);
    if (!targetSongList) return null;

    const nextSongList = {
      ...targetSongList,
      songIds: targetSongList.songIds.filter((entry) => entry !== songId),
    };
    const nextSongLists = previousSongLists.map((songList) => (
      songList.id === songListId ? nextSongList : songList
    ));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));

    try {
      await dataClient.bandSongLists.update(bandId, nextSongList);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSonglist');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const moveSongInBandSongList = useCallback(async (bandId: string, songListId: string, songId: string, beforeSongId: string | null) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSonglistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSongLists = bandSongListsByBandId[bandId] ?? [];
    const targetSongList = previousSongLists.find((songList) => songList.id === songListId);
    if (!targetSongList) return null;

    const nextSongIds = moveIdBefore(targetSongList.songIds, songId, beforeSongId);
    if (nextSongIds === targetSongList.songIds) {
      return null;
    }

    const nextSongList = { ...targetSongList, songIds: nextSongIds };
    const nextSongLists = previousSongLists.map((songList) => (
      songList.id === songListId ? nextSongList : songList
    ));

    setBandSongListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSongLists,
    }));

    try {
      await dataClient.bandSongLists.update(bandId, nextSongList);
      return null;
    } catch (error) {
      setBandSongListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSongLists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToReorderBandSonglist');
    }
  }, [bandSongListsByBandId, bands, userId]);

  const addBandSetlist = useCallback(async (
    bandId: string,
    name: string,
    initial?: { songIds?: string[]; songNotes?: Record<string, string>; icon?: string },
  ) => {
    if (!userId) {
      return { setlistId: null, error: i18n.t('bandErrors.bandSetlistsRequireASignedIn') };
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) {
      return { setlistId: null, error: i18n.t('serverErrors.bandNotFound') };
    }

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return { setlistId: null, error: i18n.t('bandErrors.noPermissionBand') };
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return { setlistId: null, error: i18n.t('bandErrors.setlistNameIsRequired') };
    }

    const now = new Date().toISOString();
    const currentSetlists = bandSetlistsByBandId[bandId] ?? [];

    const setlistId = generateId();
    const nextSetlist: Setlist = {
      id: setlistId,
      name: trimmedName,
      icon: initial?.icon,
      songIds: initial?.songIds ?? [],
      songNotes: initial?.songNotes,
      sortOrder: currentSetlists.length,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await dataClient.bandSetlists.create(bandId, nextSetlist);
      await refreshBandSetlists(bandId);
      return { setlistId, error: null };
    } catch (error) {
      return {
        setlistId: null,
        error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateBandSetlist'),
      };
    }
  }, [bandSetlistsByBandId, bands, refreshBandSetlists, userId]);

  const renameBandSetlist = useCallback(async (bandId: string, setlistId: string, name: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.setlistNameIsRequired');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return i18n.t('serverErrors.setlistNotFound');
    const now = new Date().toISOString();
    const nextSetlist = { ...targetSetlist, name: trimmedName, updatedAt: now };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenameBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const updateBandSetlistIcon = useCallback(async (bandId: string, setlistId: string, icon?: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return i18n.t('serverErrors.setlistNotFound');
    const now = new Date().toISOString();
    const nextSetlist = { ...targetSetlist, icon, updatedAt: now };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlistIcon');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const deleteBandSetlist = useCallback(async (bandId: string, setlistId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const setlistToDelete = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!setlistToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextSetlists = withSequentialSetlistSortOrder(
      previousSetlists.filter((setlist) => setlist.id !== setlistId)
    );

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        {
          trashId,
          itemType: 'setlist' as const,
          name: setlistToDelete.name,
          deletedAt,
          purgeAt,
        },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call.
      await Promise.all([
        dataClient.bandSetlists.remove(bandId, setlistId),
        ...nextSetlists.map((setlist) => dataClient.bandSetlists.update(bandId, setlist)),
      ]);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToDeleteBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const addSongToBandSetlist = useCallback(async (bandId: string, setlistId: string, songId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const now = new Date().toISOString();
    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist || targetSetlist.songIds.includes(songId)) return null;

    const nextSongIds = [...targetSetlist.songIds, songId];
    const nextSetlist = {
      ...targetSetlist,
      songIds: nextSongIds,
      updatedAt: now,
    };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const addSongsToBandSetlist = useCallback(async (bandId: string, setlistId: string, songIds: string[]) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const now = new Date().toISOString();
    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return i18n.t('serverErrors.setlistNotFound');

    const existing = new Set(targetSetlist.songIds);
    const additions: string[] = [];
    for (const songId of songIds) {
      if (existing.has(songId)) continue;
      existing.add(songId);
      additions.push(songId);
    }
    if (additions.length === 0) return null;

    const nextSetlist = {
      ...targetSetlist,
      songIds: [...targetSetlist.songIds, ...additions],
      updatedAt: now,
    };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const removeSongFromBandSetlist = useCallback(async (bandId: string, setlistId: string, songId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return null;

    const now = new Date().toISOString();
    const nextSongIds = targetSetlist.songIds.filter((entry) => entry !== songId);
    const nextSongNotes = { ...(targetSetlist.songNotes ?? {}) };
    delete nextSongNotes[songId];
    const nextBreaks = { ...(targetSetlist.breaks ?? {}) };
    delete nextBreaks[songId];
    const nextSetlist = {
      ...targetSetlist,
      songIds: nextSongIds,
      songNotes: Object.keys(nextSongNotes).length > 0 ? nextSongNotes : undefined,
      breaks: Object.keys(nextBreaks).length > 0 ? nextBreaks : undefined,
      updatedAt: now,
    };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const moveSongInBandSetlist = useCallback(async (bandId: string, setlistId: string, songId: string, beforeSongId: string | null) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return null;

    const nextSongIds = moveIdBefore(targetSetlist.songIds, songId, beforeSongId);
    if (nextSongIds === targetSetlist.songIds) {
      return null;
    }

    const now = new Date().toISOString();
    const nextSetlist = {
      ...targetSetlist,
      songIds: nextSongIds,
      updatedAt: now,
    };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToReorderBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const updateSongNoteInBandSetlist = useCallback(async (
    bandId: string,
    setlistId: string,
    songId: string,
    note: string
  ) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return i18n.t('bandErrors.noPermissionBand');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return null;
    if (!targetSetlist.songIds.includes(songId)) return null;

    const normalizedNote = note.trim();
    const previousNote = targetSetlist.songNotes?.[songId] ?? '';
    if (normalizedNote === previousNote) {
      return null;
    }

    const now = new Date().toISOString();
    const nextSongNotes = { ...(targetSetlist.songNotes ?? {}) };
    if (normalizedNote) {
      nextSongNotes[songId] = normalizedNote;
    } else {
      delete nextSongNotes[songId];
    }

    const nextSetlist = {
      ...targetSetlist,
      songNotes: Object.keys(nextSongNotes).length > 0 ? nextSongNotes : undefined,
      updatedAt: now,
    };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlistSong');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  /** Optimistically replaces one band setlist, rolling back if the save fails. */
  const saveBandSetlistChange = useCallback(async (
    bandId: string,
    setlistId: string,
    change: (setlist: Setlist) => Setlist | null,
  ) => {
    if (!userId) {
      return i18n.t('bandErrors.bandSetlistsRequireASignedIn');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');
    if (!band.memberIds.includes(userId)) return i18n.t('bandErrors.noPermissionBand');

    const previousSetlists = bandSetlistsByBandId[bandId] ?? [];
    const targetSetlist = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!targetSetlist) return i18n.t('serverErrors.setlistNotFound');

    const changed = change(targetSetlist);
    if (!changed) return null;
    const nextSetlist = { ...changed, updatedAt: new Date().toISOString() };
    const nextSetlists = previousSetlists.map((setlist) => (
      setlist.id === setlistId ? nextSetlist : setlist
    ));

    setBandSetlistsByBandId((prev) => ({
      ...prev,
      [bandId]: nextSetlists,
    }));

    try {
      await dataClient.bandSetlists.update(bandId, nextSetlist);
      return null;
    } catch (error) {
      setBandSetlistsByBandId((prev) => ({
        ...prev,
        [bandId]: previousSetlists,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateBandSetlist');
    }
  }, [bandSetlistsByBandId, bands, userId]);

  const addBreakToBandSetlist = useCallback((
    bandId: string,
    setlistId: string,
    afterId: string | null,
    info: SetlistBreak = {},
  ) => saveBandSetlistChange(bandId, setlistId, (setlist) => {
    const breakId = newBreakId();
    const songIds = [...setlist.songIds];
    const afterIndex = afterId === null ? -1 : songIds.indexOf(afterId);
    if (afterIndex >= 0) {
      songIds.splice(afterIndex + 1, 0, breakId);
    } else {
      songIds.push(breakId);
    }
    return { ...setlist, songIds, breaks: { ...(setlist.breaks ?? {}), [breakId]: info } };
  }), [saveBandSetlistChange]);

  const updateBreakInBandSetlist = useCallback((
    bandId: string,
    setlistId: string,
    breakId: string,
    info: SetlistBreak,
  ) => saveBandSetlistChange(bandId, setlistId, (setlist) => {
    if (!setlist.songIds.includes(breakId)) return null;
    const cleaned = sanitizeBreaks({ [breakId]: info })?.[breakId] ?? {};
    return { ...setlist, breaks: { ...(setlist.breaks ?? {}), [breakId]: cleaned } };
  }), [saveBandSetlistChange]);

  const addBandInputList = useCallback(async (
    bandId: string,
    name: string,
    initial?: {
      icon?: string;
      hospitalityNotes?: string;
      logisticsNotes?: string;
      items?: StageplotItem[];
      drawingLayers?: SongHandNoteDocument[];
    },
  ) => {
    if (!userId || !user?.email) {
      return { riderId: null, error: i18n.t('bandErrors.bandRidersRequireCloudSync') };
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return { riderId: null, error: i18n.t('serverErrors.bandNotFound') };

    const isMember = band.memberIds.includes(userId);
    if (!isMember) return { riderId: null, error: i18n.t('bandErrors.noPermissionBand') };

    const currentRiders = bandInputListsByBandId[bandId] ?? [];

    const trimmed = name.trim();
    if (!trimmed) return { riderId: null, error: i18n.t('bandErrors.riderNameIsRequired') };

    const now = new Date().toISOString();
    const draftRider: InputList = {
      id: generateId(),
      name: trimmed,
      icon: initial?.icon,
      bandName: band.name,
      hospitalityNotes: initial?.hospitalityNotes,
      logisticsNotes: initial?.logisticsNotes,
      items: initial?.items,
      drawingLayers: initial?.drawingLayers,
      sortOrder: currentRiders.length,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const newRider = await dataClient.bandRiders.create(bandId, draftRider);

      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: [...(prev[bandId] ?? []), newRider],
      }));

      return { riderId: newRider.id, error: null };
    } catch (error) {
      return { riderId: null, error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateTechnicalRider') };
    }
  }, [bands, bandInputListsByBandId, userId, user?.email]);

  const renameBandInputList = useCallback(async (bandId: string, riderId: string, name: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const trimmed = name.trim();
    if (!trimmed) return i18n.t('bandErrors.riderNameIsRequired');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const target = previousRiders.find((rider) => rider.id === riderId);
    if (!target) return i18n.t('bandErrors.inputListNotFound');

    const now = new Date().toISOString();
    const nextRider: InputList = { ...target, name: trimmed, updatedAt: now };
    const nextRiders = previousRiders.map((rider) => (rider.id === riderId ? nextRider : rider));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));

    try {
      await dataClient.bandRiders.update(bandId, nextRider);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToRenameInputList');
    }
  }, [bandInputListsByBandId, bands, userId]);

  const updateBandInputListIcon = useCallback(async (bandId: string, riderId: string, icon?: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const target = previousRiders.find((rider) => rider.id === riderId);
    if (!target) return i18n.t('bandErrors.inputListNotFound');

    const now = new Date().toISOString();
    const nextRider: InputList = { ...target, icon, updatedAt: now };
    const nextRiders = previousRiders.map((rider) => (rider.id === riderId ? nextRider : rider));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));

    try {
      await dataClient.bandRiders.update(bandId, nextRider);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateInputListIcon');
    }
  }, [bandInputListsByBandId, bands, userId]);

  const setBandInputListPublicShare = useCallback(async (bandId: string, riderId: string, enabled: boolean) => {
    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const target = previousRiders.find((rider) => rider.id === riderId);
    if (!target) return i18n.t('bandErrors.inputListNotFound');

    const now = new Date().toISOString();
    const nextRider: InputList = {
      ...target,
      publicShareEnabled: enabled || undefined,
      bandName: enabled ? band.name : undefined,
      updatedAt: now,
    };
    const nextRiders = previousRiders.map((rider) => (rider.id === riderId ? nextRider : rider));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));

    try {
      await dataClient.bandRiders.update(bandId, nextRider);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateInputListSharing');
    }
  }, [bandInputListsByBandId, bands, userId]);

  const updateBandInputListContent = useCallback(async (params: {
    bandId: string;
    riderId: string;
    hospitalityNotes: string;
    logisticsNotes: string;
  }) => {
    const { bandId, riderId, hospitalityNotes, logisticsNotes } = params;

    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const target = previousRiders.find((rider) => rider.id === riderId);
    if (!target) return i18n.t('bandErrors.inputListNotFound');

    const now = new Date().toISOString();
    const nextRider: InputList = {
      ...target,
      hospitalityNotes: hospitalityNotes || undefined,
      logisticsNotes: logisticsNotes || undefined,
      updatedAt: now,
    };
    const nextRiders = previousRiders.map((rider) => (rider.id === riderId ? nextRider : rider));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));

    try {
      await dataClient.bandRiders.update(bandId, nextRider);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateInputList');
    }
  }, [bandInputListsByBandId, bands, userId]);

  const updateBandInputListStageplotContent = useCallback(async (params: {
    bandId: string;
    riderId: string;
    items: StageplotItem[];
    drawingLayers: SongHandNoteDocument[];
  }) => {
    const { bandId, riderId, items, drawingLayers } = params;

    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const target = previousRiders.find((rider) => rider.id === riderId);
    if (!target) return i18n.t('bandErrors.technicalRiderNotFound');

    const now = new Date().toISOString();
    const sanitizedItems = items.map((item) => stripUndefinedFields(item));
    const sanitizedDrawingLayers = drawingLayers.map((layer) => ({
      ...stripUndefinedFields(layer),
      viewport: stripUndefinedFields(layer.viewport),
      strokes: layer.strokes.map((stroke) => stripUndefinedFields(stroke)),
    }));

    const nextRider: InputList = {
      ...target,
      items: sanitizedItems,
      drawingLayers: sanitizedDrawingLayers,
      updatedAt: now,
    };
    const nextRiders = previousRiders.map((rider) => (rider.id === riderId ? nextRider : rider));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));

    try {
      await dataClient.bandRiders.update(bandId, nextRider);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToUpdateStageplotData');
    }
  }, [bandInputListsByBandId, bands, userId]);

  const deleteBandInputList = useCallback(async (bandId: string, riderId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = bandInputListsByBandId[bandId] ?? [];
    const riderToDelete = previousRiders.find((rider) => rider.id === riderId);
    if (!riderToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextRiders = withSequentialInputListSortOrder(sortInputLists(
      previousRiders.filter((rider) => rider.id !== riderId)
    ));

    setBandInputListsByBandId((prev) => ({
      ...prev,
      [bandId]: nextRiders,
    }));
    setBandTrashByBandId((prev) => ({
      ...prev,
      [bandId]: [
        {
          trashId,
          itemType: 'technicalRider' as const,
          name: riderToDelete.name,
          deletedAt,
          purgeAt,
        },
        ...(prev[bandId] ?? []),
      ].sort(compareTrashByDeletedAtDesc),
    }));

    try {
      // The server writes the trash record as part of this call.
      await Promise.all([
        dataClient.bandRiders.remove(bandId, riderId),
        ...nextRiders.map((rider) => dataClient.bandRiders.update(bandId, rider)),
      ]);
      return null;
    } catch (error) {
      setBandInputListsByBandId((prev) => ({
        ...prev,
        [bandId]: previousRiders,
      }));
      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: (prev[bandId] ?? []).filter((entry) => entry.trashId !== trashId),
      }));
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToMoveInputListTo');
    }
  }, [bandInputListsByBandId, bands, userId]);

  /**
   * Restores a trashed band item via `dataClient.bandTrash` (the self-host Express/Postgres
   * backend's restore route), then refetches the affected band collections from the same
   * source of truth rather than hand-rolling an optimistic per-item-type local patch. This
   * costs a network round trip before the UI updates instead of instant local state, but
   * avoids duplicating per-type restore logic on the client.
   */
  const restoreBandTrashItem = useCallback(async (bandId: string, trashId: string): Promise<string | null> => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isMember = band.memberIds.includes(userId);
    if (!isMember) {
      return i18n.t('bandErrors.noPermissionBand');
    }

    const error = await dataClient.bandTrash.restore(bandId, trashId);
    if (error) return error;

    await Promise.all([
      refreshBandSongs(bandId),
      refreshBandSongLists(bandId),
      refreshBandSetlists(bandId),
      refreshBandInputLists(bandId),
      refreshBandTours(bandId),
      refreshBandGigs(bandId),
      refreshBandTrash(bandId),
    ]).catch((refreshError) => {
      console.warn('Restored trash item, but failed to refresh band data.', refreshError);
    });

    return null;
  }, [bands, refreshBandInputLists, refreshBandSetlists, refreshBandSongLists, refreshBandSongs, refreshBandTours, refreshBandGigs, refreshBandTrash, userId]);

  const deleteBandTrashItemPermanently = useCallback(async (bandId: string, trashId: string): Promise<string | null> => {
    if (!userId) {
      return i18n.t('bandErrors.bandLibrariesRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    if (band.ownerId !== userId) {
      return i18n.t('bandErrors.onlyTheBandOwnerCanPermanently');
    }

    const error = await dataClient.bandTrash.remove(bandId, trashId);
    if (error) return error;

    await refreshBandTrash(bandId).catch((refreshError) => {
      console.warn('Deleted trash item, but failed to refresh band trash.', refreshError);
    });

    return null;
  }, [bands, refreshBandTrash, userId]);


  const value = useMemo<BandsContextValue>(() => ({
    bands,
    bandSongsByBandId,
    bandSongListsByBandId,
    bandSetlistsByBandId,
    bandInputListsByBandId,
    bandPressKitsByBandId,
    bandToursByBandId,
    bandGigsByBandId,
    bandTrashByBandId,
    loading,
    refreshBands,
    createBand,
    deleteBand,
    renameBand,
    updateBandDescription,
    removeMember,
    leaveBand,
    refreshBandSongs,
    refreshBandSongLists,
    refreshBandSetlists,
    refreshBandInputLists,
    refreshBandPressKits,
    refreshBandTours,
    refreshBandGigs,
    updateBandGigsCache,
    addBandTour,
    renameBandTour,
    deleteBandTour,
    refreshBandTrash,
    addSongToBandLibrary,
    updateBandSong,
    saveBandSongScrollSeconds,
    saveBandSongTranspose,
    removeSongFromBandLibrary,
    updateBandLibraryAppearance,
    updateBandLogo,
    moveBandSong,
    addBandSongList,
    renameBandSongList,
    updateBandSongListIcon,
    deleteBandSongList,
    addSongToBandSongList,
    removeSongFromBandSongList,
    moveSongInBandSongList,
    addBandSetlist,
    renameBandSetlist,
    updateBandSetlistIcon,
    deleteBandSetlist,
    addSongToBandSetlist,
    addSongsToBandSetlist,
    removeSongFromBandSetlist,
    moveSongInBandSetlist,
    updateSongNoteInBandSetlist,
    addBreakToBandSetlist,
    updateBreakInBandSetlist,
    addBandPressKit,
    deleteBandPressKit,
    renameBandPressKit,
    updateBandPressKitIcon,
    addBandInputList,
    renameBandInputList,
    updateBandInputListIcon,
    setBandInputListPublicShare,
    updateBandInputListContent,
    updateBandInputListStageplotContent,
    deleteBandInputList,
    restoreBandTrashItem,
    deleteBandTrashItemPermanently,
  }), [
    addBandSetlist,
    addBandSongList,
    addBandInputList,
    bandInputListsByBandId,
    addSongToBandSetlist,
    addSongsToBandSetlist,
    addSongToBandSongList,
    addSongToBandLibrary,
    updateBandSong,
    saveBandSongScrollSeconds,
    saveBandSongTranspose,
    bandSetlistsByBandId,
    bandSongListsByBandId,
    bandSongsByBandId,
    bandTrashByBandId,
    bands,
    refreshBands,
    createBand,
    deleteBandSetlist,
    deleteBandInputList,
    deleteBandSongList,
    deleteBandTrashItemPermanently,
    deleteBand,
    leaveBand,
    loading,
    moveSongInBandSetlist,
    updateSongNoteInBandSetlist,
    addBreakToBandSetlist,
    updateBreakInBandSetlist,
    moveSongInBandSongList,
    moveBandSong,
    refreshBandSetlists,
    refreshBandSongLists,
    refreshBandInputLists,
    refreshBandTrash,
    renameBand,
    renameBandSetlist,
    renameBandSongList,
    updateBandLogo,
    renameBandInputList,
    updateBandDescription,
    updateBandSongListIcon,
    refreshBandSongs,
    removeMember,
    removeSongFromBandSetlist,
    removeSongFromBandSongList,
    removeSongFromBandLibrary,
    restoreBandTrashItem,
    updateBandLibraryAppearance,
    updateBandSetlistIcon,
    setBandInputListPublicShare,
    updateBandInputListContent,
    updateBandInputListStageplotContent,
    updateBandInputListIcon,
    addBandPressKit,
    deleteBandPressKit,
    renameBandPressKit,
    updateBandPressKitIcon,
    refreshBandPressKits,
    bandPressKitsByBandId,
    bandToursByBandId,
    refreshBandTours,
    bandGigsByBandId,
    refreshBandGigs,
    updateBandGigsCache,
    addBandTour,
    renameBandTour,
    deleteBandTour,
  ]);

  return <BandsContext.Provider value={value}>{children}</BandsContext.Provider>;
}

export function useBands() {
  const context = useContext(BandsContext);
  if (!context) {
    throw new Error('useBands must be used inside BandsProvider');
  }
  return context;
}

