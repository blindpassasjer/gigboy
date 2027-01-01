import i18n from '../i18n';
/* eslint-disable react-refresh/only-export-components */
import { mergeItems, mergeList } from '../lib/mergeEdits';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { generateId } from '../lib/uuid';
import type {
  RiderContent,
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
} from '../lib/inputLists';
import { useAuth } from './AuthContext';
import { nextSortOrder, useBandItems } from './useBandItems';
import { useSharedLoads, type SharedLoadOptions } from './useSharedLoads';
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
const PRESS_KIT_LISTS = ['imageIds', 'videoUrls', 'selectedVideoUrls', 'presaveUrls', 'selectedPresaveUrls', 'gigIds', 'links'] as const;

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

function withoutBand<V>(byBandId: Record<string, V>, bandId: string): Record<string, V> {
  return Object.fromEntries(Object.entries(byBandId).filter(([id]) => id !== bandId));
}

/** `record` without one key, or undefined when that leaves it empty. */
function withoutKey<V>(record: Record<string, V> | undefined, key: string): Record<string, V> | undefined {
  const rest = { ...record };
  delete rest[key];
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** Not part of a song edit: saved on their own, or kept by the server. */
const NOT_SONG_EDITS = new Set(['id', 'createdAt', 'updatedAt', 'scrollSeconds']);

/** The fields of `song` that differ from `base`; one missing from `song` is given as undefined. */
function changedSongFields(base: Song, song: Song): Partial<Song> {
  const before = base as unknown as Record<string, unknown>;
  const after = song as unknown as Record<string, unknown>;
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return Object.fromEntries(
    fields
      .filter((field) => !NOT_SONG_EDITS.has(field) && JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      .map((field) => [field, after[field]]),
  );
}

/** Fetches a band's items again. With `join`, a fetch under way or just finished will do: for a first load. */
type RefreshBandItems = (bandId: string, options?: SharedLoadOptions) => Promise<void>;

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
  refreshBandSongs: RefreshBandItems;
  refreshBandSongLists: RefreshBandItems;
  refreshBandSetlists: RefreshBandItems;
  refreshBandInputLists: RefreshBandItems;
  refreshBandPressKits: RefreshBandItems;
  refreshBandTours: RefreshBandItems;
  refreshBandGigs: RefreshBandItems;
  /** Applies a local change to a band's cached gigs (after the gigs page saves or deletes one). */
  updateBandGigsCache: (bandId: string, update: (gigs: Gig[]) => Gig[]) => void;
  refreshBandTrash: RefreshBandItems;
  addSongToBandLibrary: (bandId: string, song: Song) => Promise<string | null>;
  /** Copies a song from another band. The copy is a song of its own, with a new id. */
  copySongToBandLibrary: (bandId: string, song: Song) => Promise<{ songId: string | null; error: string | null }>;
  /**
   * Saves what was edited in `song`: the fields that differ from `base`, the song as it was when
   * editing began (default: the cached one). Fields a bandmate changed meanwhile are left alone.
   */
  updateBandSong: (bandId: string, song: Song, base?: Song) => Promise<string | null>;
  /** Saves a song's autoscroll time for the band (editors only). Not a song edit: no revision. */
  saveBandSongScrollSeconds: (bandId: string, songId: string, scrollSeconds: number) => Promise<string | null>;
  /** Saves the key the whole band sees a song in (editors only). Not a song edit: no revision. */
  saveBandSongTranspose: (bandId: string, songId: string, transpose: number) => Promise<string | null>;
  removeSongFromBandLibrary: (bandId: string, songId: string) => Promise<string | null>;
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
  /** Saves only the given parts of a press kit, leaving the rest as the server has it. */
  /** `shown` is the kit the changes were made on. With it, pictures and links a bandmate added or removed since are kept. */
  updateBandPressKit: (bandId: string, kitId: string, changes: Partial<PressKit>, shown?: PressKit) => Promise<string | null>;
  /** Saves the text written on top of `base`. Returns it as stored, which may include a bandmate's changes, or null on failure. */
  saveBandPressKitText: (bandId: string, kitId: string, text: string, base: string) => Promise<string | null>;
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
  } & RiderContent) => Promise<string | null>;
  updateBandInputListStageplotContent: (params: {
    bandId: string;
    riderId: string;
    items: StageplotItem[];
    /** Replaces the drawings; without it they are left alone. */
    drawingLayers?: SongHandNoteDocument[];
    /** The items as they were before this edit. With it, what a bandmate changed since is kept. */
    itemsBefore?: StageplotItem[];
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
  const sharedLoad = useSharedLoads();
  const { byBandId: bandSongsByBandId, set: setBandSongsByBandId, load: loadSongs, add: addSong, get: getSongs, edit: editSong } = useBandItems(dataClient.bandSongs);
  const { byBandId: bandSongListsByBandId, set: setBandSongListsByBandId, load: loadSongLists, add: addSongList, get: getSongLists, edit: editSongList } = useBandItems(dataClient.bandSongLists);
  const { byBandId: bandSetlistsByBandId, set: setBandSetlistsByBandId, load: loadSetlists, add: addSetlist, get: getSetlists, edit: editSetlist } = useBandItems(dataClient.bandSetlists);
  const { byBandId: bandInputListsByBandId, set: setBandInputListsByBandId, load: loadRiders, get: getRiders, edit: editRider } = useBandItems(dataClient.bandRiders);
  const { byBandId: bandPressKitsByBandId, set: setBandPressKitsByBandId, load: loadPressKits, get: getPressKits, edit: editPressKit } = useBandItems(dataClient.bandPressKits);
  const { byBandId: bandToursByBandId, set: setBandToursByBandId, load: loadTours, get: getTours, edit: editTour } = useBandItems(dataClient.bandTours);
  const [bandGigsByBandId, setBandGigsByBandId] = useState<Record<string, Gig[]>>({});
  const [bandTrashByBandId, setBandTrashByBandId] = useState<Record<string, TrashListItem[]>>({});
  const [fetching, setFetching] = useState(false);
  // The first fetch for a user only starts in an effect, so `fetching` alone is
  // false on the first render after sign-in; treat that gap as loading too, or
  // the root redirect sees "no bands" and lands on the profile page.
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const loading = fetching || (Boolean(userId) && loadedUserId !== userId);

  /** Why the signed-in member may not do this in the band, or null when they may. */
  const whyNot = useCallback((
    bandId: string,
    role: 'member' | 'editor',
    signedOutKey: string,
    refusedKey: string = 'bandErrors.noPermissionBand',
  ): string | null => {
    if (!userId) return i18n.t(signedOutKey);
    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');
    const allowed = role === 'editor' ? canEditBandLibrary(band, userId) : band.memberIds.includes(userId);
    return allowed ? null : i18n.t(refusedKey);
  }, [bands, userId]);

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
  }, [refreshBands, setBandInputListsByBandId, setBandPressKitsByBandId, setBandSetlistsByBandId, setBandSongListsByBandId, setBandSongsByBandId, setBandToursByBandId, userId]);

  const refreshBandSongs = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`songs/${userId}/${bandId}`, options, async () => {
      const songs = sortBandSongs(await dataClient.bandSongs.list(bandId));

      loadSongs(bandId, songs);
    });
  }, [loadSongs, sharedLoad, userId]);

  const refreshBandSongLists = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`songLists/${userId}/${bandId}`, options, async () => {
      const songLists = sortBandSongLists(await dataClient.bandSongLists.list(bandId));

      loadSongLists(bandId, songLists);
    });
  }, [loadSongLists, sharedLoad, userId]);

  const refreshBandSetlists = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`setlists/${userId}/${bandId}`, options, async () => {
      const setlists = sortBandSetlists(await dataClient.bandSetlists.list(bandId));

      loadSetlists(bandId, setlists);
    });
  }, [loadSetlists, sharedLoad, userId]);

  const refreshBandInputLists = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`inputLists/${userId}/${bandId}`, options, async () => {
      const riders = sortInputLists(await dataClient.bandRiders.list(bandId));

      loadRiders(bandId, riders);
    });
  }, [loadRiders, sharedLoad, userId]);

  const refreshBandPressKits = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`pressKits/${userId}/${bandId}`, options, async () => {
      const kits = await dataClient.bandPressKits.list(bandId);

      loadPressKits(bandId, kits);
    });
  }, [loadPressKits, sharedLoad, userId]);

  const refreshBandTours = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`tours/${userId}/${bandId}`, options, async () => {
      const tours = await dataClient.bandTours.list(bandId);

      loadTours(bandId, tours);
    });
  }, [loadTours, sharedLoad, userId]);

  const refreshBandGigs = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`gigs/${userId}/${bandId}`, options, async () => {
      const gigs = await dataClient.bandGigs.list(bandId);

      setBandGigsByBandId((prev) => ({ ...prev, [bandId]: gigs }));
    });
  }, [sharedLoad, userId]);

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
      const existing = getTours(bandId);
      const newTour = await dataClient.bandTours.create(bandId, {
        id: generateId(),
        name: trimmed,
        sortOrder: nextSortOrder(existing),
      });
      setBandToursByBandId((prev) => ({ ...prev, [bandId]: [...(prev[bandId] ?? []), newTour] }));
      return { tourId: newTour.id, error: null };
    } catch (error) {
      return { tourId: null, error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateTour') };
    }
  }, [bands, getTours, setBandToursByBandId, userId]);

  const renameBandTour = useCallback(async (bandId: string, tourId: string, name: string) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.notSignedIn');
    if (refused) return refused;

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.tourNameIsRequired');

    return editTour(bandId, tourId, { name: trimmedName }, {
      missing: i18n.t('bandErrors.tourNotFound'),
      failed: i18n.t('bandErrors.failedToRenameTour'),
    });
  }, [editTour, whyNot]);

  const deleteBandTour = useCallback(async (bandId: string, tourId: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.notSignedIn');

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousTours = getTours(bandId);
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
  }, [bands, getTours, setBandToursByBandId, userId]);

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
  }, [userId, user?.email, bands, setBandPressKitsByBandId]);

  const deleteBandPressKit = useCallback(async (bandId: string, kitId: string): Promise<string | null> => {
    if (!userId) return i18n.t('bandErrors.notSignedIn');

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousKits = getPressKits(bandId);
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
  }, [bands, getPressKits, setBandPressKitsByBandId, userId]);

  const renameBandPressKit = useCallback(async (bandId: string, kitId: string, name: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandPressKitsRequireCloudSync');
    if (refused) return refused;

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.pressKitNameIsRequired');

    return editPressKit(bandId, kitId, { name: trimmedName }, {
      missing: i18n.t('serverErrors.pressKitNotFound'),
      failed: i18n.t('bandErrors.failedToRenamePressKit'),
    });
  }, [editPressKit, whyNot]);

  const updateBandPressKit = useCallback(async (bandId: string, kitId: string, changes: Partial<PressKit>, shown?: PressKit) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandPressKitsRequireCloudSync');
    if (refused) return refused;
    const lists = PRESS_KIT_LISTS.filter((field) => changes[field]);
    const change = shown && lists.length > 0
      ? (current: PressKit) => ({
        ...changes,
        ...Object.fromEntries(lists.map((field) => [field, mergeList(shown[field] ?? [], changes[field] ?? [], current[field] ?? [])])),
      })
      : changes;
    return editPressKit(bandId, kitId, change, {
      missing: i18n.t('serverErrors.pressKitNotFound'),
      failed: i18n.t('serverErrors.somethingWentWrongPleaseTryAgain'),
    });
  }, [editPressKit, whyNot]);

  const saveBandPressKitText = useCallback(async (bandId: string, kitId: string, text: string, base: string) => {
    const error = await updateBandPressKit(bandId, kitId, { richText: text, richTextBase: base });
    if (error) return null;
    return getPressKits(bandId).find((kit) => kit.id === kitId)?.richText ?? text;
  }, [getPressKits, updateBandPressKit]);

  const updateBandPressKitIcon = useCallback((bandId: string, kitId: string, icon?: string) => (
    updateBandPressKit(bandId, kitId, { icon })
  ), [updateBandPressKit]);

  const refreshBandTrash = useCallback<RefreshBandItems>(async (bandId, options) => {
    if (!userId) return;

    await sharedLoad(`trash/${userId}/${bandId}`, options, async () => {
      // The server sweeps expired trash rows (and deletes their underlying stored files) as
      // part of this request, so the returned list is already free of expired items.
      const items = await dataClient.bandTrash.list(bandId);

      setBandTrashByBandId((prev) => ({
        ...prev,
        [bandId]: items,
      }));
    });
  }, [sharedLoad, userId]);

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

  /** Drops a band that is deleted or left, and everything loaded for it. */
  const forgetBand = useCallback((bandId: string) => {
    setBands((prev) => prev.filter((entry) => entry.id !== bandId));
    setBandSongsByBandId((prev) => withoutBand(prev, bandId));
    setBandSongListsByBandId((prev) => withoutBand(prev, bandId));
    setBandSetlistsByBandId((prev) => withoutBand(prev, bandId));
    setBandInputListsByBandId((prev) => withoutBand(prev, bandId));
    setBandPressKitsByBandId((prev) => withoutBand(prev, bandId));
    setBandToursByBandId((prev) => withoutBand(prev, bandId));
    setBandGigsByBandId((prev) => withoutBand(prev, bandId));
    setBandTrashByBandId((prev) => withoutBand(prev, bandId));
  }, [setBandInputListsByBandId, setBandPressKitsByBandId, setBandSetlistsByBandId, setBandSongListsByBandId, setBandSongsByBandId, setBandToursByBandId]);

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
      forgetBand(bandId);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToDeleteBand');
    }
  }, [bands, forgetBand, userId]);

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
      if (memberId === userId) {
        forgetBand(bandId);
        return null;
      }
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
  }, [forgetBand, userId]);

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

    const currentBandSongs = getSongs(bandId);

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
      const created = await dataClient.bandSongs.create(bandId, nextSong);
      if (!addSong(bandId, created)) await refreshBandSongs(bandId);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : i18n.t('bandErrors.failedToAddSongToBand');
    }
  }, [addSong, bands, getSongs, refreshBandSongs, userId]);

  const copySongToBandLibrary = useCallback(async (bandId: string, song: Song) => {
    const songId = generateId();
    const error = await addSongToBandLibrary(bandId, { ...song, id: songId });
    return error ? { songId: null, error } : { songId, error: null };
  }, [addSongToBandLibrary]);

  const updateBandSong = useCallback(async (bandId: string, song: Song, base?: Song) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandLibrariesRequireASignedIn', 'bandErrors.noPermissionLibrary');
    if (refused) return refused;

    const missing = i18n.t('bandErrors.songNotFoundInThisBand');
    const editedFrom = base ?? getSongs(bandId).find((entry) => entry.id === song.id);
    if (!editedFrom) return missing;
    const changes = changedSongFields(editedFrom, song);
    if (Object.keys(changes).length === 0) return null;

    return editSong(bandId, song.id, changes, { missing, failed: i18n.t('bandErrors.failedToUpdateBandSong') });
  }, [editSong, getSongs, whyNot]);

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
  }, [setBandSongsByBandId]);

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
  }), [bandSongsByBandId, setBandSongsByBandId]);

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

    const previousSongs = getSongs(bandId);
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
  }, [bands, getSongs, setBandSongsByBandId, userId]);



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
    const currentSongLists = getSongLists(bandId);
    const nextSongList: SongList = {
      id: songListId,
      name: trimmedName,
      songIds: initial?.songIds ?? [],
      icon: initial?.icon,
      sortOrder: nextSortOrder(currentSongLists),
    };

    try {
      const created = await dataClient.bandSongLists.create(bandId, nextSongList);
      if (!addSongList(bandId, created)) await refreshBandSongLists(bandId);
      return { songListId, error: null };
    } catch (error) {
      return {
        songListId: null,
        error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateBandSonglist'),
      };
    }
  }, [addSongList, bands, getSongLists, refreshBandSongLists, userId]);

  const renameBandSongList = useCallback(async (bandId: string, songListId: string, name: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSonglistsRequireASignedIn');
    if (refused) return refused;

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.songlistNameIsRequired');

    return editSongList(bandId, songListId, { name: trimmedName }, {
      missing: i18n.t('bandErrors.songlistNotFound'),
      failed: i18n.t('bandErrors.failedToRenameBandSonglist'),
    });
  }, [editSongList, whyNot]);

  const updateBandSongListIcon = useCallback(async (bandId: string, songListId: string, icon?: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSonglistsRequireASignedIn');
    if (refused) return refused;
    return editSongList(bandId, songListId, { icon }, {
      missing: i18n.t('bandErrors.songlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSonglistIcon'),
    });
  }, [editSongList, whyNot]);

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

    const previousSongLists = getSongLists(bandId);
    const songListToDelete = previousSongLists.find((songList) => songList.id === songListId);
    if (!songListToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextSongLists = previousSongLists.filter((songList) => songList.id !== songListId);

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
      await dataClient.bandSongLists.remove(bandId, songListId);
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
  }, [bands, getSongLists, setBandSongListsByBandId, userId]);

  const addSongToBandSongList = useCallback(async (bandId: string, songListId: string, songId: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSonglistsRequireASignedIn');
    if (refused) return refused;
    return editSongList(bandId, songListId, (songList) => (
      songList.songIds.includes(songId) ? null : { songIds: [...songList.songIds, songId] }
    ), {
      missing: i18n.t('bandErrors.songlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSonglist'),
    });
  }, [editSongList, whyNot]);

  const removeSongFromBandSongList = useCallback(async (bandId: string, songListId: string, songId: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSonglistsRequireASignedIn');
    if (refused) return refused;
    return editSongList(bandId, songListId, (songList) => (
      songList.songIds.includes(songId) ? { songIds: songList.songIds.filter((entry) => entry !== songId) } : null
    ), {
      missing: i18n.t('bandErrors.songlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSonglist'),
    });
  }, [editSongList, whyNot]);

  const moveSongInBandSongList = useCallback(async (bandId: string, songListId: string, songId: string, beforeSongId: string | null) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSonglistsRequireASignedIn');
    if (refused) return refused;
    return editSongList(bandId, songListId, (songList) => {
      const songIds = moveIdBefore(songList.songIds, songId, beforeSongId);
      return songIds === songList.songIds ? null : { songIds };
    }, {
      missing: i18n.t('bandErrors.songlistNotFound'),
      failed: i18n.t('bandErrors.failedToReorderBandSonglist'),
    });
  }, [editSongList, whyNot]);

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
    const currentSetlists = getSetlists(bandId);

    const setlistId = generateId();
    const nextSetlist: Setlist = {
      id: setlistId,
      name: trimmedName,
      icon: initial?.icon,
      songIds: initial?.songIds ?? [],
      songNotes: initial?.songNotes,
      sortOrder: nextSortOrder(currentSetlists),
      createdAt: now,
      updatedAt: now,
    };

    try {
      const created = await dataClient.bandSetlists.create(bandId, nextSetlist);
      if (!addSetlist(bandId, created)) await refreshBandSetlists(bandId);
      return { setlistId, error: null };
    } catch (error) {
      return {
        setlistId: null,
        error: error instanceof Error ? error.message : i18n.t('bandErrors.failedToCreateBandSetlist'),
      };
    }
  }, [addSetlist, bands, getSetlists, refreshBandSetlists, userId]);

  const renameBandSetlist = useCallback(async (bandId: string, setlistId: string, name: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.setlistNameIsRequired');

    return editSetlist(bandId, setlistId, { name: trimmedName }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToRenameBandSetlist'),
    });
  }, [editSetlist, whyNot]);

  const updateBandSetlistIcon = useCallback(async (bandId: string, setlistId: string, icon?: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;
    return editSetlist(bandId, setlistId, { icon }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlistIcon'),
    });
  }, [editSetlist, whyNot]);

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

    const previousSetlists = getSetlists(bandId);
    const setlistToDelete = previousSetlists.find((setlist) => setlist.id === setlistId);
    if (!setlistToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextSetlists = previousSetlists.filter((setlist) => setlist.id !== setlistId);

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
      await dataClient.bandSetlists.remove(bandId, setlistId);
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
  }, [bands, getSetlists, setBandSetlistsByBandId, userId]);



  const addSongsToBandSetlist = useCallback(async (bandId: string, setlistId: string, songIds: string[]) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;
    return editSetlist(bandId, setlistId, (setlist) => {
      const additions = [...new Set(songIds)].filter((songId) => !setlist.songIds.includes(songId));
      return additions.length > 0 ? { songIds: [...setlist.songIds, ...additions] } : null;
    }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlist'),
    });
  }, [editSetlist, whyNot]);

  const addSongToBandSetlist = useCallback((bandId: string, setlistId: string, songId: string) => (
    addSongsToBandSetlist(bandId, setlistId, [songId])
  ), [addSongsToBandSetlist]);

  const removeSongFromBandSetlist = useCallback(async (bandId: string, setlistId: string, songId: string) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;
    return editSetlist(bandId, setlistId, (setlist) => {
      if (!setlist.songIds.includes(songId)) return null;
      return {
        songIds: setlist.songIds.filter((entry) => entry !== songId),
        songNotes: withoutKey(setlist.songNotes, songId),
        breaks: withoutKey(setlist.breaks, songId),
      };
    }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlist'),
    });
  }, [editSetlist, whyNot]);

  const moveSongInBandSetlist = useCallback(async (bandId: string, setlistId: string, songId: string, beforeSongId: string | null) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;
    return editSetlist(bandId, setlistId, (setlist) => {
      const songIds = moveIdBefore(setlist.songIds, songId, beforeSongId);
      return songIds === setlist.songIds ? null : { songIds };
    }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToReorderBandSetlist'),
    });
  }, [editSetlist, whyNot]);

  const updateSongNoteInBandSetlist = useCallback(async (
    bandId: string,
    setlistId: string,
    songId: string,
    note: string,
  ) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;

    const normalizedNote = note.trim();
    return editSetlist(bandId, setlistId, (setlist) => {
      if (!setlist.songIds.includes(songId)) return null;
      if (normalizedNote === (setlist.songNotes?.[songId] ?? '')) return null;
      return {
        songNotes: normalizedNote
          ? { ...setlist.songNotes, [songId]: normalizedNote }
          : withoutKey(setlist.songNotes, songId),
      };
    }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlistSong'),
    });
  }, [editSetlist, whyNot]);

  const addBreakToBandSetlist = useCallback(async (
    bandId: string,
    setlistId: string,
    afterId: string | null,
    info: SetlistBreak = {},
  ) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;

    const breakId = newBreakId();
    return editSetlist(bandId, setlistId, (setlist) => {
      const songIds = [...setlist.songIds];
      const afterIndex = afterId === null ? -1 : songIds.indexOf(afterId);
      songIds.splice(afterIndex >= 0 ? afterIndex + 1 : songIds.length, 0, breakId);
      return { songIds, breaks: { ...setlist.breaks, [breakId]: info } };
    }, {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlist'),
    });
  }, [editSetlist, whyNot]);

  const updateBreakInBandSetlist = useCallback(async (
    bandId: string,
    setlistId: string,
    breakId: string,
    info: SetlistBreak,
  ) => {
    const refused = whyNot(bandId, 'member', 'bandErrors.bandSetlistsRequireASignedIn');
    if (refused) return refused;

    const cleaned = sanitizeBreaks({ [breakId]: info })?.[breakId] ?? {};
    return editSetlist(bandId, setlistId, (setlist) => (
      setlist.songIds.includes(breakId) ? { breaks: { ...setlist.breaks, [breakId]: cleaned } } : null
    ), {
      missing: i18n.t('serverErrors.setlistNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateBandSetlist'),
    });
  }, [editSetlist, whyNot]);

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

    const currentRiders = getRiders(bandId);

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
      sortOrder: nextSortOrder(currentRiders),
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
  }, [userId, user?.email, bands, getRiders, setBandInputListsByBandId]);

  const renameBandInputList = useCallback(async (bandId: string, riderId: string, name: string) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.bandRidersRequireCloudSync');
    if (refused) return refused;

    const trimmedName = name.trim();
    if (!trimmedName) return i18n.t('bandErrors.riderNameIsRequired');

    return editRider(bandId, riderId, { name: trimmedName }, {
      missing: i18n.t('bandErrors.inputListNotFound'),
      failed: i18n.t('bandErrors.failedToRenameInputList'),
    });
  }, [editRider, whyNot]);

  const updateBandInputListIcon = useCallback(async (bandId: string, riderId: string, icon?: string) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.bandRidersRequireCloudSync');
    if (refused) return refused;
    return editRider(bandId, riderId, { icon }, {
      missing: i18n.t('bandErrors.inputListNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateInputListIcon'),
    });
  }, [editRider, whyNot]);

  const setBandInputListPublicShare = useCallback(async (bandId: string, riderId: string, enabled: boolean) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.bandRidersRequireCloudSync');
    if (refused) return refused;
    return editRider(bandId, riderId, { publicShareEnabled: enabled }, {
      missing: i18n.t('bandErrors.inputListNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateInputListSharing'),
    });
  }, [editRider, whyNot]);

  const updateBandInputListContent = useCallback(async ({ bandId, riderId, ...content }: {
    bandId: string;
    riderId: string;
  } & RiderContent) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.bandRidersRequireCloudSync');
    if (refused) return refused;
    return editRider(bandId, riderId, content, {
      missing: i18n.t('bandErrors.inputListNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateInputList'),
    });
  }, [editRider, whyNot]);

  const updateBandInputListStageplotContent = useCallback(async ({ bandId, riderId, items, drawingLayers, itemsBefore }: {
    bandId: string;
    riderId: string;
    items: StageplotItem[];
    drawingLayers?: SongHandNoteDocument[];
    itemsBefore?: StageplotItem[];
  }) => {
    const refused = whyNot(bandId, 'editor', 'bandErrors.bandRidersRequireCloudSync');
    if (refused) return refused;
    const content = (next: StageplotItem[]): Partial<InputList> => ({
      items: next.map((item) => stripUndefinedFields(item)),
      ...(drawingLayers ? {
        drawingLayers: drawingLayers.map((layer) => ({
          ...stripUndefinedFields(layer),
          viewport: stripUndefinedFields(layer.viewport),
          strokes: layer.strokes.map((stroke) => stripUndefinedFields(stroke)),
        })),
      } : {}),
    });
    const change = itemsBefore
      ? (rider: InputList) => content(mergeItems(itemsBefore, items, rider.items ?? []))
      : content(items);
    return editRider(bandId, riderId, change, {
      missing: i18n.t('bandErrors.technicalRiderNotFound'),
      failed: i18n.t('bandErrors.failedToUpdateStageplotData'),
    });
  }, [editRider, whyNot]);

  const deleteBandInputList = useCallback(async (bandId: string, riderId: string) => {
    if (!userId) {
      return i18n.t('bandErrors.bandRidersRequireCloudSync');
    }

    const band = bands.find((entry) => entry.id === bandId);
    if (!band) return i18n.t('serverErrors.bandNotFound');

    const isEditor = band.ownerId === userId || band.memberRoles[userId] === 'editor';
    if (!isEditor) return i18n.t('bandErrors.noPermissionBand');

    const previousRiders = getRiders(bandId);
    const riderToDelete = previousRiders.find((rider) => rider.id === riderId);
    if (!riderToDelete) {
      return null;
    }

    const { deletedAt, purgeAt } = createTrashTimestamps();
    const trashId = generateId();
    const nextRiders = previousRiders.filter((rider) => rider.id !== riderId);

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
      await dataClient.bandRiders.remove(bandId, riderId);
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
  }, [bands, getRiders, setBandInputListsByBandId, userId]);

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
      refreshBandPressKits(bandId),
      refreshBandTours(bandId),
      refreshBandGigs(bandId),
      refreshBandTrash(bandId),
    ]).catch((refreshError) => {
      console.warn('Restored trash item, but failed to refresh band data.', refreshError);
    });

    return null;
  }, [bands, refreshBandInputLists, refreshBandPressKits, refreshBandSetlists, refreshBandSongLists, refreshBandSongs, refreshBandTours, refreshBandGigs, refreshBandTrash, userId]);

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
    copySongToBandLibrary,
    updateBandSong,
    saveBandSongScrollSeconds,
    saveBandSongTranspose,
    removeSongFromBandLibrary,
    updateBandLibraryAppearance,
    updateBandLogo,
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
    updateBandPressKit,
    saveBandPressKitText,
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
    copySongToBandLibrary,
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
    updateBandPressKit,
    saveBandPressKitText,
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

