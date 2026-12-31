import i18n from '../i18n';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from '../utils/anchoredToast';
import { Folder, FolderInput, Plus, Search, Settings, Upload, X } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import { generateId } from '../lib/uuid';
import { useAuth } from '../context/AuthContext';
import SongList from '../components/SongList';
import OfflineButton from '../components/OfflineButton';
import SearchClearButton from '../components/SearchClearButton';
import SetlistsView from '../components/SetlistsView';
import BandTechRiderPanel from '../components/BandTechRiderPanel';
import TrashView, { type TrashListItem } from '../components/TrashView';
import { isSameSong } from '../lib/sameSong';
import { dataClient } from '../lib/dataClient';
import type { Song } from '../types';
import { showConfirmToast } from '../utils/toastDialogs';
import { expandSongImportSelection, SONG_IMPORT_ACCEPT } from '../utils/songImport';
import { parseImportedSongListFile, SONGLIST_JSON_IMPORT_ACCEPT } from '../utils/songListImport';
import { parseImportedSetlistFile, SETLIST_JSON_IMPORT_ACCEPT } from '../utils/setlistImport';
import { useRefreshOnReturn } from '../hooks/useRefreshOnReturn';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';
import { buildSetlistEntries } from '../lib/setlistBreaks';

// Brings a whole text editor along, which the library and setlists have no use for.
const PressKitView = lazy(() => import('../components/PressKitView'));

export default function BandDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    bands,
    bandSongsByBandId,
    bandSongListsByBandId,
    bandSetlistsByBandId,
    bandInputListsByBandId,
    loading,
    renameBand,
    refreshBandSongs,
    refreshBandSongLists,
    refreshBandSetlists,
    refreshBandInputLists,
    addSongToBandLibrary,
    copySongToBandLibrary,
    removeSongFromBandLibrary,
    renameBandSongList,
    deleteBandSongList,
    addSongToBandSongList,
    removeSongFromBandSongList,
    addBandSetlist,
    renameBandSetlist,
    deleteBandSetlist,
    addSongToBandSetlist,
    addSongsToBandSetlist,
    moveSongInBandSetlist,
    removeSongFromBandSetlist,
    updateSongNoteInBandSetlist,
    addBreakToBandSetlist,
    updateBreakInBandSetlist,
    restoreBandTrashItem,
    deleteBandTrashItemPermanently,
    bandPressKitsByBandId,
    refreshBandPressKits,
    renameBandPressKit,
    updateBandPressKitIcon,
    addBandPressKit,
    addBandInputList,
  } = useBands();

  const band = bands.find((entry) => entry.id === id) ?? null;

  useDocumentTitle(band ? band.name : t('bandDetail.band'));

  const bandSongs = useMemo(() => (id ? (bandSongsByBandId[id] ?? []) : []), [bandSongsByBandId, id]);
  const bandSongLists = id ? (bandSongListsByBandId[id] ?? []) : [];
  const bandSetlists = id ? (bandSetlistsByBandId[id] ?? []) : [];
  const bandInputLists = id ? (bandInputListsByBandId[id] ?? []) : [];
  const bandPressKits = id ? (bandPressKitsByBandId[id] ?? []) : [];

  const [bandTrashItems, setBandTrashItems] = useState<TrashListItem[]>([]);
  const loadBandTrash = useCallback(async () => {
    if (!id) return;
    try {
      const items = await dataClient.bandTrash.list(id);
      setBandTrashItems(items);
    } catch (error) {
      console.error('Failed to load band trash.', error);
    }
  }, [id]);

  const allBandsSongs = useMemo(() => {
    return Object.entries(bandSongsByBandId)
      .filter(([bandId]) => bandId !== id)
      .flatMap(([, bandSongList]) => bandSongList);
  }, [bandSongsByBandId, id]);

  const routeSegments = pathname.split('/').filter(Boolean);
  const routeBandId = routeSegments[0] === 'bands' ? routeSegments[1] : null;
  const bandSection = routeBandId === id ? (routeSegments[2] ?? 'library') : 'library';
  const bandResourceId = routeBandId === id ? (routeSegments[3] ?? null) : null;
  const autoRenameState = (() => {
    if (!state || typeof state !== 'object') return null;
    const autoRename = (state as {
      autoRename?: {
        kind?: unknown;
        resourceId?: unknown;
        token?: unknown;
      };
    }).autoRename;
    if (!autoRename || typeof autoRename !== 'object') return null;
    const kind = autoRename.kind;
    const resourceId = autoRename.resourceId;
    const token = autoRename.token;
    if (kind !== 'songlist' && kind !== 'setlist' && kind !== 'rider') return null;
    if (typeof resourceId !== 'string' || !resourceId.trim()) return null;
    if (typeof token !== 'number' && typeof token !== 'string') return null;
    return { kind, resourceId, token };
  })();

  const activeBandSongList = bandSection === 'songlists'
    ? bandSongLists.find((entry) => entry.id === bandResourceId) ?? null
    : null;
  const activeBandSetlist = bandSection === 'setlists'
    ? bandSetlists.find((entry) => entry.id === bandResourceId) ?? null
    : null;
  const activeBandPressKit = bandSection === 'press-kit'
    ? bandPressKits.find((entry) => entry.id === bandResourceId) ?? null
    : null;
  const importInputRef = useRef<HTMLInputElement>(null);
  const [isImportingSongs, setIsImportingSongs] = useState(false);
  const songListImportInputRef = useRef<HTMLInputElement>(null);
  const [isImportingSongList, setIsImportingSongList] = useState(false);
  const setlistImportInputRef = useRef<HTMLInputElement>(null);
  const [isImportingSetlist, setIsImportingSetlist] = useState(false);
  const [showBandPicker, setShowBandPicker] = useState(false);
  const [bandPickerQuery, setBandPickerQuery] = useState('');
  const songsById = useMemo(() => new Map(bandSongs.map((song) => [song.id, song])), [bandSongs]);
  const availableForImport = useMemo(() => {
    const base = allBandsSongs
      .filter((s) => !bandSongs.some((own) => isSameSong(own, s)))
      .sort((a, b) => a.title.localeCompare(b.title));
    const q = bandPickerQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.artist ?? '').toLowerCase().includes(q) ||
        (s.tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  }, [allBandsSongs, bandSongs, bandPickerQuery]);

  // Not `band` itself, which is a new object whenever the list of bands is fetched or changed.
  const bandFound = Boolean(band);

  useEffect(() => {
    if (!id || !bandFound) return;
    void refreshBandSongs(id, { join: true }).catch((error) => {
      console.error('Failed to load band songs.', error);
      toast.error(i18n.t('bandDetail.loadLibraryFailed'));
    });
  }, [bandFound, id, refreshBandSongs]);

  useEffect(() => {
    if (!id || !bandFound) return;
    void refreshBandSongLists(id, { join: true }).catch((error) => {
      console.error('Failed to load band songlists.', error);
    });
  }, [bandFound, id, refreshBandSongLists]);

  useEffect(() => {
    if (!id || !bandFound) return;
    void refreshBandSetlists(id, { join: true }).catch((error) => {
      console.error('Failed to load band setlists.', error);
    });
  }, [bandFound, id, refreshBandSetlists]);

  useEffect(() => {
    if (!id || !bandFound) return;
    void refreshBandInputLists(id, { join: true }).catch((error: unknown) => {
      console.error('Failed to load band technical riders.', error);
    });
  }, [bandFound, id, refreshBandInputLists]);

  useEffect(() => {
    if (!id || !bandFound) return;
    void loadBandTrash();
  }, [bandFound, id, loadBandTrash]);

  useEffect(() => {
    if (!id || !bandFound) return;
    void refreshBandPressKits(id, { join: true }).catch((error) => {
      console.error('Failed to load band press kits.', error);
    });
  }, [bandFound, id, refreshBandPressKits]);

  useRefreshOnReturn(() => {
    if (!id || !band) return;
    void Promise.all([
      refreshBandSongs(id), refreshBandSongLists(id), refreshBandSetlists(id), refreshBandInputLists(id), refreshBandPressKits(id),
    ]).catch(() => {}); // What is on screen stays as it was.
  });

  if (loading && !band) {
    return <p className="bands-status">{t('bandDetail.loading')}</p>;
  }

  if (!band || !id) {
    return (
      <section className="bands-page">
        <p className="bands-status">{t('serverErrors.bandNotFound')}</p>
        <Link to="/profile" className="btn btn--secondary">{t('bandDetail.backToBands')}</Link>
      </section>
    );
  }

  const isOwner = band.ownerId === user?.id;
  const canEditBand = isOwner || band.memberRoles[user?.id ?? ''] === 'editor';

  const handleAddSong = async (songId: string) => {
    const selectedSong = allBandsSongs.find((song) => song.id === songId);
    if (!selectedSong) {
      toast.error(t('bandDetail.selectSong'));
      return;
    }

    const { error } = await copySongToBandLibrary(band.id, selectedSong);

    if (error) {
      toast.error(error);
      return;
    }
  };

  const handleDeleteSong = async (song: Song) => {
    if (!canEditBand) {
      toast.error(t('bandErrors.noPermissionLibrary'));
      return;
    }

    const confirmed = await showConfirmToast(t('bandDetail.removeSongConfirm', { title: song.title }), {
      confirmLabel: t('common.moveToTrash'),
    });
    if (!confirmed) return;

    const error = await removeSongFromBandLibrary(band.id, song.id);
    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('songView.movedToTrash'));
  };

  const handleImportSongs = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!canEditBand) {
      toast.error(t('bandErrors.noPermissionLibrary'));
      return;
    }

    setIsImportingSongs(true);

    // Loose song files, .zip archives and SongbookPro backups all flatten to a list of
    // parsed drafts; per-entry parse failures are collected, not fatal.
    const { items, setlists, errors: parseErrors } = await expandSongImportSelection(files);
    const failedFiles: string[] = parseErrors.map((entry) => entry.name);
    const songIdByRef = new Map<string, string>();
    let failedAttachments = 0;

    const results = await Promise.allSettled(
      items.map(async ({ draft, attachments, ref }) => {
        const now = new Date().toISOString();
        const song: Song = {
          id: generateId(),
          title: draft.title,
          artist: draft.artist,
          composer: draft.composer,
          lyricist: draft.lyricist,
          language: draft.language ?? 'en',
          secondaryLanguages: draft.secondaryLanguages,
          tags: draft.tags,
          key: draft.key,
          capo: draft.capo,
          tempo: draft.tempo,
          timeSignature: draft.timeSignature,
          durationSeconds: draft.durationSeconds,
          preferredTranspose: draft.preferredTranspose,
          playbackUrl: draft.playbackUrl,
          chordpro: draft.chordpro,
          createdAt: now,
          updatedAt: now,
        };

        const linkError = await addSongToBandLibrary(band.id, song);
        if (linkError) {
          throw new Error(linkError);
        }
        if (ref) songIdByRef.set(ref, song.id);

        for (const attachment of attachments ?? []) {
          try {
            await dataClient.bandAttachments.upload(band.id, song.id, attachment);
          } catch {
            failedAttachments += 1;
          }
        }
      })
    );

    let importedSetlists = 0;
    for (const setlist of setlists) {
      const songIds: string[] = [];
      const songNotes: Record<string, string> = {};
      for (const entry of setlist.songs) {
        const songId = songIdByRef.get(entry.ref);
        if (!songId || songIds.includes(songId)) continue;
        songIds.push(songId);
        if (entry.note) songNotes[songId] = entry.note;
      }
      const { error } = await addBandSetlist(band.id, setlist.name, { songIds, songNotes });
      if (error) {
        failedFiles.push(t('bandDetail.failedSetlistItem', { name: setlist.name }));
      } else {
        importedSetlists += 1;
      }
    }

    let importedCount = 0;
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        importedCount += 1;
      } else {
        failedFiles.push(items[index].name);
      }
    });

    const setlistSuffix = importedSetlists > 0
      ? t('bandDetail.importSetlistSuffix', { count: importedSetlists })
      : '';
    if (importedCount > 0 && failedFiles.length === 0) {
      toast.success(t('bandDetail.importedTo', { count: importedCount, suffix: setlistSuffix, band: band.name }));
    } else if (importedCount > 0) {
      toast.success(t('bandDetail.importedWithFailures', { count: importedCount, suffix: setlistSuffix, failed: failedFiles.length }));
    } else {
      toast.error(t('bandDetail.noneImported'));
    }

    if (failedFiles.length > 0) {
      const examples = failedFiles.slice(0, 2).join(', ');
      toast.error(t('bandDetail.failedExamples', { examples: `${examples}${failedFiles.length > 2 ? '…' : ''}` }));
    }
    if (failedAttachments > 0) {
      toast.error(t('bandDetail.attachmentsFailed', { count: failedAttachments }));
    }

    setIsImportingSongs(false);
    if (importInputRef.current) {
      importInputRef.current.value = '';
    }
  };

  const handleImportSongListMerge = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !activeBandSongList) return;
    if (!canEditBand) {
      toast.error(t('bandDetail.noPermissionSonglist'));
      return;
    }

    setIsImportingSongList(true);
    try {
      const draft = await parseImportedSongListFile(file);
      const existingIds = new Set(activeBandSongList.songIds);
      let addedCount = 0;
      let alreadyPresentCount = 0;
      let unmatchedCount = 0;

      for (const ref of draft.songs) {
        const match = bandSongs.find((song) => isSameSong(song, ref));
        if (!match) { unmatchedCount += 1; continue; }
        if (existingIds.has(match.id)) { alreadyPresentCount += 1; continue; }
        const error = await addSongToBandSongList(band.id, activeBandSongList.id, match.id);
        if (error) { toast.error(error); continue; }
        existingIds.add(match.id);
        addedCount += 1;
      }

      const parts = [t('bandDetail.songsAdded', { count: addedCount })];
      if (alreadyPresentCount > 0) parts.push(t('bandDetail.alreadyInSonglist', { count: alreadyPresentCount }));
      if (unmatchedCount > 0) parts.push(t('bandDetail.notInLibrary', { count: unmatchedCount }));
      toast.success(t('bandDetail.importedList', { name: draft.name, details: parts.join(', ') }), { duration: 8000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('bandDetail.importSonglistFailed'), { duration: 8000 });
    } finally {
      setIsImportingSongList(false);
      if (songListImportInputRef.current) songListImportInputRef.current.value = '';
    }
  };

  const handleImportSetlistMerge = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !activeBandSetlist) return;
    if (!canEditBand) {
      toast.error(t('bandDetail.noPermissionSetlist'));
      return;
    }

    setIsImportingSetlist(true);
    try {
      const draft = await parseImportedSetlistFile(file);
      const existingIds = new Set(activeBandSetlist.songIds);
      let addedCount = 0;
      let alreadyPresentCount = 0;
      let unmatchedCount = 0;

      for (const ref of draft.songs) {
        const match = bandSongs.find((song) => isSameSong(song, ref));
        if (!match) { unmatchedCount += 1; continue; }
        if (existingIds.has(match.id)) { alreadyPresentCount += 1; continue; }
        const error = await addSongToBandSetlist(band.id, activeBandSetlist.id, match.id);
        if (error) { toast.error(error); continue; }
        if (ref.note) {
          await updateSongNoteInBandSetlist(band.id, activeBandSetlist.id, match.id, ref.note);
        }
        existingIds.add(match.id);
        addedCount += 1;
      }

      const parts = [t('bandDetail.songsAdded', { count: addedCount })];
      if (alreadyPresentCount > 0) parts.push(t('bandDetail.alreadyInSetlist', { count: alreadyPresentCount }));
      if (unmatchedCount > 0) parts.push(t('bandDetail.notInLibrary', { count: unmatchedCount }));
      toast.success(t('bandDetail.importedList', { name: draft.name, details: parts.join(', ') }), { duration: 8000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('bandDetail.importSetlistFailed'), { duration: 8000 });
    } finally {
      setIsImportingSetlist(false);
      if (setlistImportInputRef.current) setlistImportInputRef.current.value = '';
    }
  };

  const handleRenameBand = async (name: string) => {
    const error = await renameBand(band.id, name);
    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('bandDetail.renamed'));
  };

  const handleDeleteBandSongList = async () => {
    if (!activeBandSongList) return;

    const confirmed = await showConfirmToast(
      t('bandDetail.trashSonglistConfirm', { name: activeBandSongList.name }),
        { confirmLabel: t('common.moveToTrash') }
    );
    if (!confirmed) return;

    const error = await deleteBandSongList(band.id, activeBandSongList.id);
    if (error) {
      toast.error(error);
      return;
    }

    navigate(`/bands/${band.id}/library`);
  };

  const handleDeleteBandSetlist = async () => {
    if (!activeBandSetlist) return;

    const confirmed = await showConfirmToast(
      t('setlists.moveToTrashConfirm', { name: activeBandSetlist.name }),
        { confirmLabel: t('common.moveToTrash') }
    );
    if (!confirmed) return;

    const error = await deleteBandSetlist(band.id, activeBandSetlist.id);
    if (error) {
      toast.error(error);
      return;
    }

    navigate(`/bands/${band.id}/library`);
  };

  if (bandSection === 'songlists') {
    if (!activeBandSongList) {
      return (
        <section className="bands-page">
          <p className="bands-status">{t('bandDetail.songlistNotFound')}</p>
          <Link to={`/bands/${band.id}/library`} className="btn btn--secondary">{t('bandDetail.backToLibrary')}</Link>
        </section>
      );
    }

    const songListSongs = activeBandSongList.songIds
      .map((songId) => songsById.get(songId))
      .filter((song): song is Song => Boolean(song));

    return (
      <section className="bands-page bands-page--library">
        <input
          ref={songListImportInputRef}
          type="file"
          accept={SONGLIST_JSON_IMPORT_ACCEPT}
          onChange={(event) => { void handleImportSongListMerge(event.target.files); }}
          style={{ display: 'none' }}
        />
        <SongList
          songs={songListSongs}
          listName={activeBandSongList.name}
          listIcon={<Folder size={20} />}
          headerMeta={undefined}
          headerActions={songListSongs.length > 0 && (
            <OfflineButton
              kind="songlist"
              bandId={band.id}
              id={activeBandSongList.id}
              name={activeBandSongList.name}
              version={JSON.stringify([activeBandSongList.name, activeBandSongList.songIds])}
            />
          )}
          headerVariant="bands"
          allSongs={bandSongs}
          pickerSourceNote={t('bandDetail.pickerSourceNote')}
          moreItems={canEditBand ? [{
            label: isImportingSongList ? t('bandDetail.importingSonglist') : t('bandDetail.importSonglist'),
            icon: <Upload size={15} aria-hidden="true" />,
            onSelect: () => songListImportInputRef.current?.click(),
            disabled: isImportingSongList,
          }] : undefined}
          onAddSong={async (songId) => {
            const error = await addSongToBandSongList(band.id, activeBandSongList.id, songId);
            if (error) {
              toast.error(error);
            }
          }}
          onDeleteSong={handleDeleteSong}
          onRenameList={canEditBand ? async (name) => {
            const error = await renameBandSongList(band.id, activeBandSongList.id, name);
            if (error) {
              toast.error(error);
            }
          } : undefined}
          onDeleteList={canEditBand ? () => void handleDeleteBandSongList() : undefined}
          onRemoveSong={canEditBand ? async (song) => {
            const error = await removeSongFromBandSongList(band.id, activeBandSongList.id, song.id);
            if (error) {
              toast.error(error);
            }
          } : undefined}
          bandId={band.id}
          autoStartRenameToken={
            autoRenameState?.kind === 'songlist' && autoRenameState.resourceId === activeBandSongList.id
              ? autoRenameState.token
              : null
          }
        />
      </section>
    );
  }

  if (bandSection === 'setlists') {
    if (!activeBandSetlist) {
      return (
        <section className="bands-page">
          <p className="bands-status">{t('bandDetail.setlistNotFound')}</p>
          <Link to={`/bands/${band.id}/library`} className="btn btn--secondary">{t('bandDetail.backToLibrary')}</Link>
        </section>
      );
    }

    const setlistEntries = buildSetlistEntries(activeBandSetlist.songIds, songsById, activeBandSetlist.breaks);
    const setlistSongs = setlistEntries.flatMap((entry) => (entry.kind === 'song' ? [entry.song] : []));

    return (
      <section className="bands-page bands-page--library">
        <input
          ref={setlistImportInputRef}
          type="file"
          accept={SETLIST_JSON_IMPORT_ACCEPT}
          onChange={(event) => { void handleImportSetlistMerge(event.target.files); }}
          style={{ display: 'none' }}
        />
        <SetlistsView
          headerVariant="bands"
          setlistId={activeBandSetlist.id}
          setlistName={activeBandSetlist.name}
          songs={setlistSongs}
          entries={setlistEntries}
          songNotes={activeBandSetlist.songNotes}
          allSongs={bandSongs}
          availableSongLists={bandSongLists}
          bandId={band.id}
          canDeleteOverride={canEditBand}
          canEdit={canEditBand}
          concertRoute={`/bands/${band.id}/setlists/${activeBandSetlist.id}/concert`}
          moreItems={canEditBand ? [{
            label: isImportingSetlist ? t('bandDetail.importingSetlist') : t('bandDetail.importSetlist'),
            icon: <Upload size={15} aria-hidden="true" />,
            onSelect: () => setlistImportInputRef.current?.click(),
            disabled: isImportingSetlist,
          }] : undefined}
          onRenameOverride={canEditBand ? async (name) => {
            const error = await renameBandSetlist(band.id, activeBandSetlist.id, name);
            if (error) {
              toast.error(error);
            }
          } : undefined}
          onDeleteOverride={canEditBand ? () => void handleDeleteBandSetlist() : undefined}
          onMoveSong={async (songId, beforeSongId) => {
            if (!canEditBand) return;
            const error = await moveSongInBandSetlist(band.id, activeBandSetlist.id, songId, beforeSongId);
            if (error) {
              toast.error(error);
            }
          }}
          onAddSong={async (songId) => {
            const error = await addSongToBandSetlist(band.id, activeBandSetlist.id, songId);
            if (error) {
              toast.error(error);
            }
          }}
          onAddSongs={async (songIds) => {
            const error = await addSongsToBandSetlist(band.id, activeBandSetlist.id, songIds);
            if (error) {
              toast.error(error);
            }
          }}
          onUpdateSongNote={async (songId, note) => {
            if (!canEditBand) return;
            const error = await updateSongNoteInBandSetlist(band.id, activeBandSetlist.id, songId, note);
            if (error) {
              toast.error(error);
            }
          }}
          onAddBreak={canEditBand ? async (afterId) => {
            const error = await addBreakToBandSetlist(band.id, activeBandSetlist.id, afterId, { minutes: 15 });
            if (error) toast.error(error);
          } : undefined}
          onUpdateBreak={canEditBand ? async (breakId, info) => {
            const error = await updateBreakInBandSetlist(band.id, activeBandSetlist.id, breakId, info);
            if (error) toast.error(error);
          } : undefined}
          onRemoveSong={async (songId) => {
            if (!canEditBand) return;
            const error = await removeSongFromBandSetlist(band.id, activeBandSetlist.id, songId);
            if (error) {
              toast.error(error);
            }
          }}
          autoStartRenameToken={
            autoRenameState?.kind === 'setlist' && autoRenameState.resourceId === activeBandSetlist.id
              ? autoRenameState.token
              : null
          }
        />
      </section>
    );
  }

  const createRider = async () => {
    if (!band) return;
    const result = await addBandInputList(band.id, t('layout.newRider'));
    if (result.error) {
      toast.error(result.error, { duration: 8000 });
      return;
    }
    if (result.riderId) {
      navigate(`/bands/${band.id}/riders/${result.riderId}`, {
        state: { autoRename: { kind: 'rider', resourceId: result.riderId, token: Date.now() } },
      });
    }
  };

  const createPressKit = async () => {
    if (!band) return;
    const result = await addBandPressKit(band.id, t('layout.newPressKit'));
    if (result.error) {
      toast.error(result.error, { duration: 8000 });
      return;
    }
    if (result.kitId) navigate(`/bands/${band.id}/press-kit/${result.kitId}`);
  };

  if (bandSection === 'riders') {
    return (
      <BandTechRiderPanel
        bandId={band.id}
        bandName={band.name}
        riders={bandInputLists}
        canEdit={canEditBand}
        onCreateNew={canEditBand ? () => void createRider() : undefined}
        initialRiderId={bandResourceId}
        autoStartRenameToken={
          autoRenameState?.kind === 'rider' && autoRenameState.resourceId === bandResourceId
            ? autoRenameState.token
            : null
        }
      />
    );
  }

  if (bandSection === 'press-kit' && activeBandPressKit) {
    return (
      <Suspense fallback={<p className="bands-status">{t('common.loading')}</p>}>
        <PressKitView
          bandId={band.id}
          bandName={band.name}
          kit={activeBandPressKit}
          canEdit={canEditBand}
          userId={user?.id ?? null}
          userEmail={user?.email ?? null}
          onDelete={() => { navigate(`/bands/${band.id}/press-kit`); }}
          onCreateNew={canEditBand ? () => void createPressKit() : undefined}
          onRename={canEditBand ? async (name) => {
            const error = await renameBandPressKit(band.id, activeBandPressKit.id, name);
            if (error) toast.error(error);
          } : undefined}
          onUpdateIcon={canEditBand ? async (icon) => {
            const error = await updateBandPressKitIcon(band.id, activeBandPressKit.id, icon);
            if (error) toast.error(error);
          } : undefined}
        />
      </Suspense>
    );
  }

  if (bandSection === 'trash') {
    return (
      <TrashView
        headerVariant="bands"
        title={t('bandDetail.trashTitle', { band: band.name })}
        emptyMessage={t('bandDetail.trashEmpty')}
        items={bandTrashItems}
        onRestore={canEditBand ? async (trashId) => {
          const error = await restoreBandTrashItem(band.id, trashId);
          await loadBandTrash();
          return error;
        } : undefined}
        onDeletePermanently={isOwner ? async (trashId) => {
          const error = await deleteBandTrashItemPermanently(band.id, trashId);
          await loadBandTrash();
          return error;
        } : undefined}
        onEmptyTrash={isOwner ? async () => {
          const error = await dataClient.bandTrash.empty(band.id);
          await loadBandTrash();
          return error;
        } : undefined}
      />
    );
  }

  const closeBandPicker = () => {
    setShowBandPicker(false);
    setBandPickerQuery('');
  };

  return (
    <section className="bands-page bands-page--library">
      <input
        ref={importInputRef}
        type="file"
        accept={SONG_IMPORT_ACCEPT}
        multiple
        onChange={(event) => {
          void handleImportSongs(event.target.files);
        }}
        style={{ display: 'none' }}
      />
      <SongList
        songs={bandSongs}
        listName={band.name}
        listEntityLabel="band"
        headerMeta={t('bandDetail.memberCount', { count: band.memberIds.length })}
        headerVariant="bands"
        onRenameList={canEditBand ? (name) => void handleRenameBand(name) : undefined}
        primaryAction={(
          <Link
            to="/songs/new"
            state={{ addSongScope: { kind: 'band', bandId: band.id } }}
            className="btn btn--primary"
            title={t('layout.createSong')}
          >
            <Plus size={15} aria-hidden="true" />
            <span className="btn-label">{t('pageHeader.newSong')}</span>
          </Link>
        )}
        headerActions={(
          <>
            {canEditBand && (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => importInputRef.current?.click()}
                title={isImportingSongs ? t('bandDetail.importingSongs') : t('bandDetail.importSongsTitle')}
                aria-label={isImportingSongs ? t('bandDetail.importingSongs') : t('bandDetail.importSongsAria')}
                disabled={isImportingSongs}
              >
                <Upload size={15} aria-hidden="true" />
                <span className="btn-label">{t('pageHeader.import')}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn--secondary btn--icon"
              onClick={() => navigate(isOwner ? `/bands/${band.id}/settings` : `/bands/${band.id}/members`)}
              title={t('bandDetail.settings')}
              aria-label={t('bandDetail.settings')}
            >
              <Settings size={15} aria-hidden="true" />
            </button>
          </>
        )}
        moreItems={canEditBand && allBandsSongs.length > 0 ? [{
          label: t('bandDetail.addFromOtherBand'),
          icon: <FolderInput size={15} aria-hidden="true" />,
          onSelect: () => setShowBandPicker(true),
        }] : undefined}
        onDeleteSong={handleDeleteSong}
        bandId={band.id}
      />

      {showBandPicker && (
        <div className="song-picker-overlay" role="dialog" aria-modal="true" aria-label={t('bandDetail.addFromOtherBand')}>
          <div className="song-picker-panel">
            <div className="song-picker-header">
              <h2>{t('bandDetail.addFromOtherBandHeading')}</h2>
              <button className="song-picker-close" onClick={closeBandPicker} aria-label={t('common.close')}>
                <X size={16} />
              </button>
            </div>
            <p className="song-picker-source-note">{t('bandDetail.otherBandsNote')}</p>
            <div className="song-picker-search-wrap">
              <Search size={15} className="song-picker-search-icon" />
              <input
                type="text"
                className="song-picker-search"
                value={bandPickerQuery}
                onChange={(e) => setBandPickerQuery(e.target.value)}
                placeholder={t('songList.pickerSearchPlaceholder')}
                autoFocus
              />
              <SearchClearButton value={bandPickerQuery} onClear={() => setBandPickerQuery('')} className="search-clear--picker" />
            </div>
            <div className="song-picker-results" role="list">
              {availableForImport.length === 0 ? (
                <p className="song-picker-empty">{t('songList.noSongsToAdd')}</p>
              ) : (
                availableForImport.map((song) => (
                  <div key={song.id} className="song-picker-item" role="listitem">
                    <div className="song-picker-item-main">
                      <span className="song-picker-song-title">{song.title}</span>
                      {song.artist && <span className="song-picker-song-artist">{song.artist}</span>}
                    </div>
                    <button
                      className="song-picker-add-btn"
                      onClick={() => void handleAddSong(song.id)}
                      title={t('songList.addSong', { title: song.title })}
                    >
                      <Plus size={14} /> {t('common.add')}
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="song-picker-footer">
              <button className="btn btn--primary" onClick={closeBandPicker}>{t('common.done')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}