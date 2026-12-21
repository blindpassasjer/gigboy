import { Fragment, useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpDown, Check, ChevronUp, ChevronDown, Hourglass, Trash2, Music, Plus, Search, X, PenLine, Play, Printer, FileText, ListMusic } from 'lucide-react';
import type { SetlistBreak, Song, SongList } from '../types';
import { useBands } from '../context/BandsContext';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';
import SearchClearButton from './SearchClearButton';
import toast from '../utils/anchoredToast';
import { showConfirmToast } from '../utils/toastDialogs';
import { SETLIST_ICON_OPTIONS } from '../lib/iconOptions';
import { useSongListBadges } from '../hooks/useSongListBadges';
import { useAuth } from '../context/AuthContext';
import { formatDuration } from '../utils/duration';
import { useTranslation } from 'react-i18next';
import MoreMenu from './ui/MoreMenu';
import type { MoreMenuItem } from './ui/MoreMenu';
import { MAX_BREAK_LABEL_LENGTH, MAX_BREAK_MINUTES, splitIntoSets, totalBreakMinutes, type SetlistEntry } from '../lib/setlistBreaks';

interface Props {
  setlistId: string;
  setlistName: string;
  songs: Song[];
  /** The setlist in order, breaks included. Defaults to `songs` with no breaks. */
  entries?: SetlistEntry[];
  songNotes?: Record<string, string>;
  allSongs: Song[];
  availableSongLists?: SongList[];
  onMoveSong: (songId: string, beforeSongId: string | null) => void;
  onRemoveSong: (songId: string) => void;
  onAddSong: (songId: string) => void | Promise<void>;
  /** Add multiple songs in a single operation (used when adding a whole songlist) */
  onAddSongs?: (songIds: string[]) => void | Promise<void>;
  onUpdateSongNote?: (songId: string, note: string) => void | Promise<void>;
  /** Adds a break after the given song or break, or at the end when null. Breaks are moved and
   * removed through onMoveSong/onRemoveSong with their own ids. */
  onAddBreak?: (afterId: string | null) => void | Promise<void>;
  onUpdateBreak?: (breakId: string, info: SetlistBreak) => void | Promise<void>;
  /** Rarer actions for the header's "⋯" menu (reorder and delete are added automatically). */
  moreItems?: MoreMenuItem[];
  /** Override the concert mode URL (defaults to /bands/:bandId/setlists/:id/concert when bandId is present) */
  concertRoute?: string;
  /** Override the icon displayed for this setlist */
  setlistIconOverride?: string;
  /** Override whether the delete button is shown */
  canDeleteOverride?: boolean;
  /** Whether the current user may rename or change the icon of this setlist (defaults to true) */
  canEdit?: boolean;
  /** Override the rename handler (skips the default band-scoped rename) */
  onRenameOverride?: (name: string) => void;
  /** Override the delete handler (skips the default band-scoped delete) */
  onDeleteOverride?: () => void | Promise<void>;
  /** Override the update-icon handler (skips the default band-scoped icon update) */
  onUpdateIconOverride?: (icon: string | undefined) => void;
  /** Band that owns this setlist — song links carry it as navigation state so SongPage can find band songs */
  bandId: string;
  autoStartRenameToken?: string | number | null;
  /** Controls the header CSS variant. Use 'bands' inside the bands UI to match the songlist header style. */
  headerVariant?: 'default' | 'bands';
}

function normalizeEmojiIcon(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return [...trimmed].slice(0, 2).join('');
}

export default function SetlistsView({
  setlistId,
  setlistName,
  songs,
  entries: entriesProp,
  songNotes,
  allSongs,
  availableSongLists = [],
  onMoveSong,
  onRemoveSong,
  onAddSong,
  onAddSongs,
  onUpdateSongNote,
  onAddBreak,
  onUpdateBreak,
  moreItems,
  concertRoute,
  setlistIconOverride,
  canDeleteOverride,
  canEdit = true,
  onRenameOverride,
  onDeleteOverride,
  onUpdateIconOverride,
  bandId,
  autoStartRenameToken = null,
  headerVariant = 'default',
}: Props) {
  const { t } = useTranslation();
  const { bandSetlistsByBandId, renameBandSetlist, updateBandSetlistIcon, deleteBandSetlist } = useBands();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const songBadgeCounts = useSongListBadges(songs, bandId, user?.id);
  const currentSetlist = (bandSetlistsByBandId[bandId] ?? []).find((l) => l.id === setlistId);
  const effectiveIcon = setlistIconOverride !== undefined ? setlistIconOverride : currentSetlist?.icon;
  const canDeleteSetlist = canDeleteOverride !== undefined ? canDeleteOverride : true;
  const effectiveConcertRoute = concertRoute
    ?? `/bands/${bandId}/setlists/${setlistId}/concert`;
  const [reorderMode, setReorderMode] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(setlistName);
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [addingSongListId, setAddingSongListId] = useState<string | null>(null);
  const [showIconEditor, setShowIconEditor] = useState(false);
  const [iconDraft, setIconDraft] = useState(effectiveIcon ?? '');
  const [editingSongNoteId, setEditingSongNoteId] = useState<string | null>(null);
  const [songNoteDraft, setSongNoteDraft] = useState('');
  const [editingBreakId, setEditingBreakId] = useState<string | null>(null);
  const [breakLabelDraft, setBreakLabelDraft] = useState('');
  const [breakMinutesDraft, setBreakMinutesDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const iconTriggerRef = useRef<HTMLButtonElement | null>(null);

  const startRenaming = useCallback(() => {
    setRenameValue(setlistName);
    setIsRenaming(true);
  }, [setlistName]);

  useEffect(() => {
    setIconDraft(effectiveIcon ?? '');
  }, [effectiveIcon]);

  useEffect(() => {
    setEditingSongNoteId(null);
    setSongNoteDraft('');
    setEditingBreakId(null);
  }, [setlistId]);

  const totalDurationSeconds = useMemo(
    () => songs.reduce((sum, song) => sum + (song.durationSeconds ?? 0), 0),
    [songs],
  );

  const entries = useMemo<SetlistEntry[]>(
    () => entriesProp ?? songs.map((song) => ({ kind: 'song', id: song.id, song })),
    [entriesProp, songs],
  );
  const sets = useMemo(() => splitIntoSets(entries), [entries]);
  const breakMinutes = useMemo(() => totalBreakMinutes(sets), [sets]);
  /** The set each break ends, keyed by the break's id. */
  const setEndingAtBreak = useMemo(
    () => new Map(sets.flatMap((set) => (set.breakAfter ? [[set.breakAfter.id, set] as const] : []))),
    [sets],
  );

  const availableSongs = useMemo(() => {
    const songIdsInSetlist = new Set(songs.map((song) => song.id));
    return allSongs
      .filter((song) => !songIdsInSetlist.has(song.id))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [allSongs, songs]);

  const filteredAvailableSongs = useMemo(() => {
    const query = pickerQuery.trim().toLowerCase();
    if (!query) return availableSongs;

    return availableSongs.filter((song) => {
      const inTitle = song.title.toLowerCase().includes(query);
      const inArtist = (song.artist ?? '').toLowerCase().includes(query);
      const inTags = (song.tags ?? []).some((tag) => tag.toLowerCase().includes(query));
      return inTitle || inArtist || inTags;
    });
  }, [availableSongs, pickerQuery]);

  const songListPickerEntries = useMemo(() => {
    const availableSongIds = new Set(availableSongs.map((song) => song.id));
    const query = pickerQuery.trim().toLowerCase();

    return availableSongLists
      .map((songList) => {
        const addableSongIds = songList.songIds.filter((songId) => availableSongIds.has(songId));
        return {
          songList,
          addableSongIds,
        };
      })
      .filter(({ songList, addableSongIds }) => {
        if (addableSongIds.length === 0) return false;
        if (!query) return true;
        return songList.name.toLowerCase().includes(query);
      })
      .sort((a, b) => a.songList.name.localeCompare(b.songList.name));
  }, [availableSongLists, availableSongs, pickerQuery]);

  useEffect(() => {
    if (isRenaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isRenaming]);

  useEffect(() => {
    if (autoStartRenameToken == null) return;
    startRenaming();
  }, [autoStartRenameToken, startRenaming]);

  useEffect(() => {
    if (!showSongPicker) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSongPicker(false);
        setPickerQuery('');
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showSongPicker]);

  useEffect(() => {
    if (!showIconEditor) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (iconPickerRef.current?.contains(target)) return;
      if (iconTriggerRef.current?.contains(target)) return;
      setShowIconEditor(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowIconEditor(false);
      iconTriggerRef.current?.focus();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showIconEditor]);

  const openSongPicker = () => {
    setPickerQuery('');
    setShowSongPicker(true);
  };

  const closeSongPicker = () => {
    setShowSongPicker(false);
    setPickerQuery('');
  };

  const handleAddSongList = async (sourceSongListId: string, songIds: string[]) => {
    if (songIds.length === 0) return;

    setAddingSongListId(sourceSongListId);
    try {
      if (onAddSongs) {
        await Promise.resolve(onAddSongs(songIds));
      } else {
        for (const songId of songIds) {
          await Promise.resolve(onAddSong(songId));
        }
      }
    } finally {
      setAddingSongListId((current) => (current === sourceSongListId ? null : current));
    }
  };

  const startEditingSongNote = (songId: string) => {
    const currentNote = songNotes?.[songId] ?? '';
    setEditingSongNoteId(songId);
    setSongNoteDraft(currentNote);
  };

  const cancelEditingSongNote = () => {
    setEditingSongNoteId(null);
    setSongNoteDraft('');
  };

  const saveSongNote = async (songId: string) => {
    if (!onUpdateSongNote) return;

    try {
      await onUpdateSongNote(songId, songNoteDraft);
      cancelEditingSongNote();
    } catch {
      toast.error(t('setlists.saveNoteFailed'));
    }
  };

  const deleteSongNote = async (songId: string) => {
    if (!onUpdateSongNote) return;

    try {
      await onUpdateSongNote(songId, '');
      cancelEditingSongNote();
    } catch {
      toast.error(t('setlists.deleteNoteFailed'));
    }
  };

  const handleDeleteSetlist = async () => {
    if (!canDeleteSetlist) {
      toast.error(t('setlists.onlyOwnerCanTrash'));
      return;
    }

    if (onDeleteOverride) {
      await onDeleteOverride();
      return;
    }

    const confirmed = await showConfirmToast(t('setlists.moveToTrashConfirm', { name: setlistName }), {
      confirmLabel: t('common.moveToTrash'),
    });
    if (!confirmed) return;

    const error = await deleteBandSetlist(bandId, setlistId);
    if (error) toast.error(error);
  };

  const handleRenameCommit = () => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== setlistName) {
      if (onRenameOverride) {
        onRenameOverride(trimmed);
      } else {
        void renameBandSetlist(bandId, setlistId, trimmed).then((error) => {
          if (error) toast.error(error);
        });
      }
    }
    setRenameValue(setlistName);
    setIsRenaming(false);
  };

  const moveEntryUp = useCallback((index: number) => {
    if (index === 0) return;
    onMoveSong(entries[index].id, entries[index - 1].id);
  }, [entries, onMoveSong]);

  const moveEntryDown = useCallback((index: number) => {
    if (index === entries.length - 1) return;
    onMoveSong(entries[index].id, entries[index + 2]?.id ?? null);
  }, [entries, onMoveSong]);

  const breakLabel = (info: SetlistBreak) => info.label?.trim() || t('setlists.breakDefault');

  const startEditingBreak = (breakId: string, info: SetlistBreak) => {
    setEditingBreakId(breakId);
    setBreakLabelDraft(info.label ?? '');
    setBreakMinutesDraft(info.minutes ? String(info.minutes) : '');
  };

  const saveBreak = async (breakId: string) => {
    if (!onUpdateBreak) return;
    const minutes = Number.parseInt(breakMinutesDraft, 10);
    await onUpdateBreak(breakId, {
      label: breakLabelDraft.trim() || undefined,
      minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
    });
    setEditingBreakId(null);
  };

  const setSummary = (set: { number: number; songs: Song[]; durationSeconds: number }) => [
    t('setlists.setNumber', { number: set.number }),
    t('songList.songCount', { count: set.songs.length }),
    set.durationSeconds > 0 ? formatDuration(set.durationSeconds) : null,
  ].filter(Boolean).join(' · ');

  let songPosition = 0;

  return (
    <div className="setlist-view">
      <div className="list-sticky-header list-sticky-header--scroll-away">
        <div className={`${headerVariant === 'bands' ? 'bands-header' : 'page-section-header'} resource-header page-header`}>
          <div className="setlist-title-block">
            {isRenaming ? (
              <input
                ref={renameInputRef}
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameCommit();
                  if (e.key === 'Escape') {
                    setRenameValue(setlistName);
                    setIsRenaming(false);
                  }
                }}
                onBlur={handleRenameCommit}
                className="setlist-name-input"
              />
            ) : (
              <div className="song-list-title-row">
                <h1 className="resource-title setlist-title resource-title--setlist" onDoubleClick={canEdit ? startRenaming : undefined}>
                  <div className="icon-picker-wrapper" ref={iconPickerRef}>
                    {canEdit ? (
                    <button
                      ref={iconTriggerRef}
                      type="button"
                      className={`icon-picker-trigger${showIconEditor ? ' is-open' : ''}`}
                      aria-haspopup="dialog"
                      aria-expanded={showIconEditor}
                      onClick={(e) => { e.stopPropagation(); setShowIconEditor((v) => !v); }}
                      title={t('setlists.changeIcon')}
                      aria-label={t('setlists.changeIcon')}
                    >
                      {effectiveIcon
                        ? <span className="resource-title-icon" aria-hidden="true">{effectiveIcon}</span>
                        : <ListMusic size={16} aria-hidden="true" />}
                    </button>
                    ) : (
                      effectiveIcon
                        ? <span className="resource-title-icon" aria-hidden="true">{effectiveIcon}</span>
                        : <ListMusic size={16} aria-hidden="true" />
                    )}
                    {canEdit && showIconEditor && (
                      <div className="icon-picker-popover" role="dialog" aria-label={t('setlists.chooseIcon')}>
                        <div className="emoji-choice-grid" role="radiogroup" aria-label={t('setlists.iconOptions')}>
                          <button
                            type="button"
                            className={`emoji-choice-btn${!effectiveIcon ? ' active' : ''}`}
                            onClick={() => {
                              if (onUpdateIconOverride) {
                                onUpdateIconOverride(undefined);
                              } else {
                                void updateBandSetlistIcon(bandId, setlistId, undefined);
                              }
                              setIconDraft('');
                              setShowIconEditor(false);
                            }}
                            aria-label={t('songList.chooseDefaultIcon')}
                            aria-pressed={!effectiveIcon}
                          >
                            <ListMusic size={16} />
                          </button>
                          {SETLIST_ICON_OPTIONS.map((emoji) => {
                            const selected = iconDraft === emoji;
                            return (
                              <button
                                key={emoji}
                                type="button"
                                className={`emoji-choice-btn${selected ? ' active' : ''}`}
                                onClick={() => {
                                  const icon = normalizeEmojiIcon(emoji);
                                  if (onUpdateIconOverride) {
                                    onUpdateIconOverride(icon);
                                  } else {
                                    void updateBandSetlistIcon(bandId, setlistId, icon);
                                  }
                                  setIconDraft(emoji);
                                  setShowIconEditor(false);
                                }}
                                aria-label={t('songList.chooseIconEmoji', { emoji })}
                                aria-pressed={selected}
                              >
                                {emoji}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          className="icon-picker-reset-btn"
                          onClick={() => {
                            if (onUpdateIconOverride) {
                              onUpdateIconOverride(undefined);
                            } else {
                              void updateBandSetlistIcon(bandId, setlistId, undefined);
                            }
                            setIconDraft('');
                            setShowIconEditor(false);
                          }}
                        >
                          {t('songList.resetToDefault')}
                        </button>
                      </div>
                    )}
                  </div>
                  {setlistName}
                </h1>
                {canEdit && (
                  <button
                    type="button"
                    className="title-rename-btn"
                    onClick={startRenaming}
                    title={t('setlists.rename')}
                    aria-label={t('setlists.rename')}
                  >
                    <PenLine size={14} />
                  </button>
                )}
              </div>
            )}
            <p className="song-list-summary setlist-song-count">
              {t('songList.songCount', { count: songs.length })}
              {sets.length > 1 && ` · ${t('setlists.setCount', { count: sets.length })}`}
              {totalDurationSeconds > 0 && ` · ${formatDuration(totalDurationSeconds)}`}
              {totalDurationSeconds > 0 && breakMinutes > 0 && ` ${t('setlists.plusBreaks', { minutes: breakMinutes })}`}
            </p>
          </div>
          <div className="resource-header-actions">
            {songs.length > 0 ? (
              <Link
                className="btn btn--concert"
                to={effectiveConcertRoute}
                title={t('setlists.startConcert', { name: setlistName })}
              >
                <Play size={15} fill="currentColor" aria-hidden="true" />
                <span className="btn-label">{t('songView.concert')}</span>
              </Link>
            ) : (
              <button
                className="btn btn--concert"
                type="button"
                disabled
                title={t('setlists.addSongsForConcert')}
              >
                <Play size={15} fill="currentColor" aria-hidden="true" />
                <span className="btn-label">{t('songView.concert')}</span>
              </button>
            )}
            {reorderMode ? (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setReorderMode(false)}
                aria-pressed
              >
                <Check size={15} aria-hidden="true" />
                <span className="btn-label">{t('setlists.doneReordering')}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--secondary"
              onClick={openSongPicker}
              title={t('songList.addSongs')}
            >
              <Plus size={15} aria-hidden="true" />
              <span className="btn-label">{t('songList.addSongs')}</span>
            </button>
            {onAddBreak && songs.length > 0 && (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => void onAddBreak(null)}
                title={t('setlists.addBreak')}
              >
                <Hourglass size={15} aria-hidden="true" />
                <span className="btn-label">{t('setlists.addBreak')}</span>
              </button>
            )}
            {songs.length > 0 && (
              <Link
                className="btn btn--secondary"
                to={`/bands/${bandId}/setlists/${setlistId}/print`}
                title={t('setlists.printTitle', { name: setlistName })}
                aria-label={t('setlists.printAria', { name: setlistName })}
              >
                <Printer size={15} aria-hidden="true" />
                <span className="btn-label">{t('pageHeader.print')}</span>
              </Link>
            )}
            <MoreMenu
              label={t('pageHeader.moreActions')}
              items={[
                ...(moreItems ?? []),
                entries.length > 1 && !reorderMode && {
                  label: t('setlists.reorder'),
                  icon: <ArrowUpDown size={15} aria-hidden="true" />,
                  onSelect: () => setReorderMode(true),
                },
                canDeleteSetlist && {
                  label: t('pageHeader.deleteSetlist'),
                  icon: <Trash2 size={15} aria-hidden="true" />,
                  danger: true,
                  onSelect: () => void handleDeleteSetlist(),
                },
              ]}
            />
          </div>
        </div>

      </div>{/* end song-list-sticky */}

      {songs.length === 0 ? (
        <div className="empty-state">
          <Music size={48} />
          <p>{t('setlists.empty')}</p>
        </div>
      ) : (
        <ul className={`setlist-songs${reorderMode ? ' is-reordering' : ''}`}>
          {entries.map((entry, index) => {
            if (entry.kind === 'break') {
              const endedSet = setEndingAtBreak.get(entry.id);
              const label = breakLabel(entry.info);
              const isEditingBreak = editingBreakId === entry.id;
              return (
                <li key={entry.id} className="setlist-song-item setlist-break-item">
                  <div className="setlist-song-card setlist-break-card">
                    {reorderMode && (
                      <div className="setlist-reorder-btns">
                        <button
                          type="button"
                          className="setlist-reorder-btn"
                          onClick={() => moveEntryUp(index)}
                          disabled={index === 0}
                          aria-label={t('setlists.moveUp', { title: label })}
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          className="setlist-reorder-btn"
                          onClick={() => moveEntryDown(index)}
                          disabled={index === entries.length - 1}
                          aria-label={t('setlists.moveDown', { title: label })}
                        >
                          <ChevronDown size={16} />
                        </button>
                      </div>
                    )}
                    <div className="setlist-song-position setlist-break-icon" aria-hidden="true"><Hourglass size={14} /></div>
                    <div className="setlist-break-info">
                      <span className="setlist-break-label">
                        {label}
                        {entry.info.minutes ? <span className="setlist-break-minutes"> · {t('setlists.breakMinutes', { minutes: entry.info.minutes })}</span> : null}
                      </span>
                      {endedSet && sets.length > 1 && (
                        <span className="setlist-break-set-summary">{t('setlists.setEnds', { summary: setSummary(endedSet) })}</span>
                      )}
                    </div>
                    {onUpdateBreak ? (
                      <button
                        type="button"
                        className="setlist-note-btn"
                        onClick={() => (isEditingBreak ? setEditingBreakId(null) : startEditingBreak(entry.id, entry.info))}
                        title={t('setlists.editBreak', { label })}
                        aria-label={t('setlists.editBreak', { label })}
                      >
                        <PenLine size={14} />
                      </button>
                    ) : null}
                    {canEdit && (
                      <button
                        type="button"
                        className="setlist-remove-btn"
                        onClick={() => onRemoveSong(entry.id)}
                        title={t('setlists.removeBreak', { label })}
                        aria-label={t('setlists.removeBreak', { label })}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {isEditingBreak ? (
                    <form
                      className="setlist-song-note-editor setlist-break-editor"
                      onSubmit={(event) => { event.preventDefault(); void saveBreak(entry.id); }}
                    >
                      <label className="setlist-break-field">
                        <span className="setlist-song-note-label">{t('setlists.breakName')}</span>
                        <input
                          type="text"
                          className="setlist-song-note-input"
                          value={breakLabelDraft}
                          maxLength={MAX_BREAK_LABEL_LENGTH}
                          onChange={(event) => setBreakLabelDraft(event.target.value)}
                          placeholder={t('setlists.breakNamePlaceholder')}
                          autoFocus
                        />
                      </label>
                      <label className="setlist-break-field setlist-break-field--minutes">
                        <span className="setlist-song-note-label">{t('setlists.breakLength')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_BREAK_MINUTES}
                          className="setlist-song-note-input"
                          value={breakMinutesDraft}
                          onChange={(event) => setBreakMinutesDraft(event.target.value)}
                        />
                      </label>
                      <div className="setlist-song-note-actions">
                        <button type="submit" className="btn btn--primary">{t('common.save')}</button>
                        <button type="button" className="btn btn--secondary" onClick={() => setEditingBreakId(null)}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </li>
              );
            }

            const song = entry.song;
            songPosition += 1;
            const note = (songNotes?.[song.id] ?? '').trim();
            const isEditingNote = editingSongNoteId === song.id;

            return (
            <Fragment key={song.id}>
              <li className="setlist-song-item">
                <div className="setlist-song-card">
                  {reorderMode && (
                    <div className="setlist-reorder-btns">
                      <button
                        type="button"
                        className="setlist-reorder-btn"
                        onClick={() => moveEntryUp(index)}
                        disabled={index === 0}
                        aria-label={t('setlists.moveUp', { title: song.title })}
                      >
                        <ChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="setlist-reorder-btn"
                        onClick={() => moveEntryDown(index)}
                        disabled={index === entries.length - 1}
                        aria-label={t('setlists.moveDown', { title: song.title })}
                      >
                        <ChevronDown size={16} />
                      </button>
                    </div>
                  )}
                  <div className="setlist-song-position">{songPosition}</div>

                  <Link
                    to={`/songs/${song.id}`}
                    state={{ backTo: pathname, backLabel: setlistName, bandId, setlistConcertRoute: effectiveConcertRoute }}
                    className="setlist-song-link"
                  >
                    <div className="setlist-song-info">
                      <span className="setlist-song-title">{song.title}</span>
                      {song.artist && <span className="setlist-song-artist">{song.artist}</span>}
                      {note ? <span className="setlist-song-note-preview">{t('setlists.notePreview', { note })}</span> : null}
                    </div>
                    <div className="setlist-song-meta">
                      <LanguageBadge code={song.language} size="sm" />
                      {song.tags?.map((tag) => (
                        <span key={tag} className="tag">
                          {tag}
                        </span>
                      ))}
                      <SongMetaBadges song={song} counts={songBadgeCounts[song.id]} pulseTempo />
                    </div>
                  </Link>

                  {onUpdateSongNote ? (
                    <button
                      type="button"
                      className={`setlist-note-btn${note ? ' has-note' : ''}`}
                      onClick={() => {
                        if (isEditingNote) {
                          cancelEditingSongNote();
                        } else {
                          startEditingSongNote(song.id);
                        }
                      }}
                      title={note ? t('setlists.editNote', { title: song.title }) : t('setlists.addNote', { title: song.title })}
                      aria-label={note ? t('setlists.editNote', { title: song.title }) : t('setlists.addNote', { title: song.title })}
                    >
                      <FileText size={14} />
                    </button>
                  ) : null}

                  {reorderMode && onAddBreak && entries[index + 1]?.kind !== 'break' && (
                    <button
                      type="button"
                      className="setlist-note-btn"
                      onClick={() => void onAddBreak(song.id)}
                      title={t('setlists.addBreakAfter', { title: song.title })}
                      aria-label={t('setlists.addBreakAfter', { title: song.title })}
                    >
                      <Hourglass size={14} />
                    </button>
                  )}

                  <button
                    className="setlist-remove-btn"
                    onClick={() => onRemoveSong(song.id)}
                    title={t('setlists.removeFromSetlist', { title: song.title })}
                    aria-label={t('songList.removeSong', { title: song.title })}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                  {isEditingNote ? (
                    <div className="setlist-song-note-editor">
                      <label htmlFor={`song-note-${song.id}`} className="setlist-song-note-label">{t('setlists.songNote')}</label>
                      <textarea
                        id={`song-note-${song.id}`}
                        className="setlist-song-note-input"
                        value={songNoteDraft}
                        onChange={(event) => setSongNoteDraft(event.target.value)}
                        placeholder={t('setlists.songNotePlaceholder')}
                        rows={2}
                      />
                      <div className="setlist-song-note-actions">
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => void saveSongNote(song.id)}
                        >
                          {t('setlists.saveNote')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={() => void deleteSongNote(song.id)}
                        >
                          {t('notes.delete')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary"
                          onClick={cancelEditingSongNote}
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  ) : null}
              </li>
            </Fragment>
            );
          })}
          {sets.length > 1 && (
            <li className="setlist-set-footer">{setSummary(sets[sets.length - 1])}</li>
          )}
        </ul>
      )}

      {showSongPicker && (
        <div className="song-picker-overlay" role="dialog" aria-modal="true" aria-label={t('setlists.addSongsToSetlist')}>
          <div className="song-picker-panel">
            <div className="song-picker-header">
              <h2>{t('songList.addSongsTo', { name: setlistName })}</h2>
              <button className="song-picker-close" onClick={closeSongPicker} aria-label={t('songList.closeSongPicker')}>
                <X size={16} />
              </button>
            </div>

            <div className="song-picker-search-wrap">
              <Search size={15} className="song-picker-search-icon" />
              <input
                type="text"
                className="song-picker-search"
                value={pickerQuery}
                onChange={(event) => setPickerQuery(event.target.value)}
                placeholder={t('songList.pickerSearchPlaceholder')}
              />
              <SearchClearButton value={pickerQuery} onClear={() => setPickerQuery('')} className="search-clear--picker" />
            </div>

            <div className="song-picker-results" role="list">
              {songListPickerEntries.length > 0 ? (
                <>
                  <p className="song-picker-section-title">{t('songView.songlists')}</p>
                  {songListPickerEntries.map(({ songList, addableSongIds }) => (
                    <div
                      key={songList.id}
                      className="song-picker-item"
                      role="listitem"
                    >
                      <div className="song-picker-item-main">
                        <span className="song-picker-song-title">{songList.name}</span>
                        <span className="song-picker-song-artist">
                          {t('setlists.addFromList', { count: addableSongIds.length })}
                        </span>
                      </div>
                      <button
                        className="song-picker-add-btn"
                        onClick={() => void handleAddSongList(songList.id, addableSongIds)}
                        disabled={addingSongListId === songList.id}
                        title={t('setlists.addAllFrom', { name: songList.name })}
                      >
                        <Plus size={14} /> {addingSongListId === songList.id ? t('setlists.adding') : t('setlists.addList')}
                      </button>
                    </div>
                  ))}
                </>
              ) : null}

              {songListPickerEntries.length > 0 && filteredAvailableSongs.length > 0 ? (
                <p className="song-picker-section-title">{t('setlists.songs')}</p>
              ) : null}

              {filteredAvailableSongs.length === 0 ? (
                <p className="song-picker-empty">{t('songList.noSongsToAdd')}</p>
              ) : (
                filteredAvailableSongs.map((song) => (
                  <div
                    key={song.id}
                    className="song-picker-item"
                    role="listitem"
                  >
                    <div className="song-picker-item-main">
                      <span className="song-picker-song-title">{song.title}</span>
                      {song.artist && <span className="song-picker-song-artist">{song.artist}</span>}
                    </div>
                    <button
                      className="song-picker-add-btn"
                      onClick={() => onAddSong(song.id)}
                      title={t('songList.addSong', { title: song.title })}
                    >
                      <Plus size={14} /> {t('common.add')}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="song-picker-footer">
              <button className="btn btn--primary" onClick={closeSongPicker}>{t('common.done')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
