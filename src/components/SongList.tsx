import i18n from '../i18n';
import { useEffect, useState, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Search,
  Music,
  LayoutGrid,
  Rows3,
  ArrowUpDown,
  Plus,
  X,
  SquarePen,
  PenLine,
  Trash2,
  ListMinus,
  Folder,
  SlidersHorizontal,
} from 'lucide-react';
import type { Song } from '../types';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';
import { languageName } from '../utils/languages';
import SongFilterPanel from './SongFilterPanel';
import SongFilterBar from './SongFilterBar';
import SearchClearButton from './SearchClearButton';
import {
  EMPTY_SONG_FILTERS,
  countActiveFilters,
  getFilterOptions,
  matchesSongFilters,
  normalizeArtist,
  parseArtistUsage,
  parseStoredFilters,
  pickQuickArtists,
} from '../utils/songFilters';
import type { ArtistUsage, SongFilters } from '../utils/songFilters';
import { parseChordPro } from '../utils/chordParser';
import { SONGLIST_ICON_OPTIONS } from '../lib/iconOptions';
import { useSongListBadges } from '../hooks/useSongListBadges';
import { useAuth } from '../context/AuthContext';
import { readStoredString, removeStoredString, writeStoredString } from '../lib/safeStorage';
import { useTranslation } from 'react-i18next';
import MoreMenu from './ui/MoreMenu';
import type { MoreMenuItem } from './ui/MoreMenu';

type SortBy =
  | 'name-asc'
  | 'name-desc'
  | 'artist-asc'
  | 'artist-desc'
  | 'language'
  | 'date-asc'
  | 'date-desc';

const SORT_OPTIONS: SortBy[] = ['name-asc', 'name-desc', 'artist-asc', 'artist-desc', 'language', 'date-asc', 'date-desc'];

function getInitialSortBy(): SortBy {
  const stored = readStoredString('gigboy-sort-by');
  if (!stored) {
    return 'name-asc';
  }

  return SORT_OPTIONS.includes(stored as SortBy) ? (stored as SortBy) : 'name-asc';
}

function getSongPreview(song: Song): string {
  const lyricLines = parseChordPro(song.chordpro)
    .filter((line) => line.type === 'chord-lyric')
    .map((line) => line.segments?.map((segment) => segment.lyric).join('').trim() ?? '')
    .filter(Boolean);

  if (lyricLines.length === 0) {
    return i18n.t('songList.noLyricPreview');
  }

  const preview = lyricLines.slice(0, 2).join(' ');
  return preview.length > 150 ? `${preview.slice(0, 147).trimEnd()}...` : preview;
}

function normalizeEmojiIcon(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return [...trimmed].slice(0, 2).join('');
}

interface Props {
  songs: Song[];
  listName?: string;
  listEntityLabel?: 'songlist' | 'band';
  headerMeta?: string;
  headerVariant?: 'songlist' | 'bands';
  headerActions?: ReactNode;
  /** The page's main action (e.g. Add song), shown first as the filled button. */
  primaryAction?: ReactNode;
  /** Rarer actions for the header's "⋯" menu (delete is added last automatically). */
  moreItems?: MoreMenuItem[];
  onDeleteList?: () => void | Promise<void>;
  deleteListLabel?: string;
  listIcon?: string;
  allSongs?: Song[];
  onDeleteSong: (song: Song) => void | Promise<void>;
  canDeleteSong?: (song: Song) => boolean;
  onRenameList?: (name: string) => void | Promise<void>;
  onUpdateListAppearance?: (appearance: { icon?: string }) => void;
  onRemoveSong?: (song: Song) => void;
  onAddSong?: (songId: string) => void;
  onAddSongsClick?: () => void;
  pickerSourceNote?: string;
  /** When songs belong to a band, pass the bandId so SongView can use band recordings */
  bandId?: string;
  autoStartRenameToken?: string | number | null;
}

export default function SongList({
  songs,
  listName,
  listEntityLabel = 'songlist',
  headerMeta,
  headerVariant = 'songlist',
  headerActions,
  primaryAction,
  moreItems,
  onDeleteList,
  deleteListLabel,
  listIcon,
  allSongs,
  onDeleteSong,
  canDeleteSong,
  onRenameList,
  onUpdateListAppearance,
  onRemoveSong,
  onAddSong,
  onAddSongsClick,
  pickerSourceNote,
  bandId,
  autoStartRenameToken = null,
}: Props) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'cards'>(
    () => (readStoredString('gigboy-view-mode') === 'cards' ? 'cards' : 'list')
  );
  const [sortBy, setSortBy] = useState<SortBy>(() => getInitialSortBy());
  // Filters are remembered per list: a key/BPM filter on one band's songs would be confusing on another's.
  const filtersStorageKey = `gigboy-song-filters:${pathname}`;
  const [filters, setFilters] = useState<SongFilters>(() => parseStoredFilters(readStoredString(filtersStorageKey)));
  // Closed on mount: active filters already show as removable chips in the quick-filter bar.
  const [showFilters, setShowFilters] = useState(false);
  const filtersKeyRef = useRef(filtersStorageKey);

  useEffect(() => {
    if (filtersKeyRef.current === filtersStorageKey) return;
    filtersKeyRef.current = filtersStorageKey;
    setFilters(parseStoredFilters(readStoredString(filtersStorageKey)));
  }, [filtersStorageKey]);

  useEffect(() => {
    if (filtersKeyRef.current !== filtersStorageKey) return;
    if (countActiveFilters(filters) === 0) removeStoredString(filtersStorageKey);
    else writeStoredString(filtersStorageKey, JSON.stringify(filters));
  }, [filters, filtersStorageKey]);
  const activeFilterCount = countActiveFilters(filters);

  // Artists you filter or search for often float to the quick-filter row; kept per list, like the filters.
  const usageStorageKey = `gigboy-artist-usage:${pathname}`;
  const [artistUsage, setArtistUsage] = useState<ArtistUsage>(() => parseArtistUsage(readStoredString(usageStorageKey)));
  const usageKeyRef = useRef(usageStorageKey);
  useEffect(() => {
    if (usageKeyRef.current === usageStorageKey) return;
    usageKeyRef.current = usageStorageKey;
    setArtistUsage(parseArtistUsage(readStoredString(usageStorageKey)));
  }, [usageStorageKey]);
  function bumpArtists(keys: string[]) {
    if (keys.length === 0) return;
    setArtistUsage((prev) => {
      const next = { ...prev };
      for (const key of keys) next[key] = (next[key] ?? 0) + 1;
      writeStoredString(usageStorageKey, JSON.stringify(next));
      return next;
    });
  }
  function handleFiltersChange(next: SongFilters) {
    bumpArtists(next.artists.filter((a) => !filters.artists.includes(a)));
    setFilters(next);
  }

  const filterOptions = useMemo(() => {
    return getFilterOptions(songs, languageName);
  }, [songs]);

  function handleSetViewMode(mode: 'list' | 'cards') {
    writeStoredString('gigboy-view-mode', mode);
    setViewMode(mode);
  }

  function handleSetSortBy(sort: SortBy) {
    writeStoredString('gigboy-sort-by', sort);
    setSortBy(sort);
  }
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  // A search that settles on exactly one artist's name counts as looking for that artist.
  useEffect(() => {
    const key = normalizeArtist(query);
    if (!key || !filterOptions.artists.some((a) => a.key === key)) return;
    const timer = window.setTimeout(() => bumpArtists([key]), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  const quickArtists = useMemo(
    () => pickQuickArtists(filterOptions.artists, artistUsage),
    [filterOptions.artists, artistUsage]
  );

  const [pickerFilters, setPickerFilters] = useState<SongFilters>(EMPTY_SONG_FILTERS);
  const [showPickerFilters, setShowPickerFilters] = useState(false);
  const [showListAppearanceEditor, setShowListAppearanceEditor] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(listName ?? '');
  const [listIconDraft, setListIconDraft] = useState(listIcon ?? '');

  useEffect(() => {
    if (!isRenaming) {
      setRenameValue(listName ?? '');
    }
  }, [listName, isRenaming]);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const iconTriggerRef = useRef<HTMLButtonElement | null>(null);
  const songPageStateBase = listName
    ? { backTo: pathname, backLabel: listName, bandId: bandId ?? undefined }
    : undefined;

  const canAddSongsToList = Boolean(allSongs && onAddSong);
  const canTriggerAddSongs = canAddSongsToList || Boolean(onAddSongsClick);

  const availableSongs = useMemo(() => {
    if (!allSongs) return [];

    const songIdsInList = new Set(songs.map((song) => song.id));
    return allSongs
      .filter((song) => !songIdsInList.has(song.id))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [allSongs, songs]);

  const filteredAvailableSongs = useMemo(() => {
    const normalizedQuery = pickerQuery.trim().toLowerCase();

    return availableSongs.filter((song) => {
      if (!matchesSongFilters(song, pickerFilters)) return false;
      if (!normalizedQuery) return true;
      const inTitle = song.title.toLowerCase().includes(normalizedQuery);
      const inArtist = (song.artist ?? '').toLowerCase().includes(normalizedQuery);
      const inTags = (song.tags ?? []).some((tag) => tag.toLowerCase().includes(normalizedQuery));
      return inTitle || inArtist || inTags;
    });
  }, [availableSongs, pickerQuery, pickerFilters]);
  const pickerFilterOptions = useMemo(() => getFilterOptions(availableSongs, languageName), [availableSongs]);
  const pickerActiveFilterCount = countActiveFilters(pickerFilters);

  // Badge counts for every song (not just the filtered ones) so the "Has" filters can narrow the list.
  const songBadgeCounts = useSongListBadges(songs, bandId, user?.id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = songs.filter((s) => {
      const matchesQuery =
        !q ||
        s.title.toLowerCase().includes(q) ||
        (s.artist ?? '').toLowerCase().includes(q) ||
        (s.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        languageName(s.language).toLowerCase().includes(q);
      return matchesQuery && matchesSongFilters(s, filters, songBadgeCounts);
    });

    const sorted = [...base];
    if (sortBy === 'name-asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'name-desc') {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortBy === 'artist-asc') {
      sorted.sort((a, b) => {
        const artistA = (a.artist ?? '').trim().toLowerCase();
        const artistB = (b.artist ?? '').trim().toLowerCase();
        return artistA.localeCompare(artistB) || a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'artist-desc') {
      sorted.sort((a, b) => {
        const artistA = (a.artist ?? '').trim().toLowerCase();
        const artistB = (b.artist ?? '').trim().toLowerCase();
        return artistB.localeCompare(artistA) || a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'language') {
      sorted.sort((a, b) => languageName(a.language).localeCompare(languageName(b.language)) || a.title.localeCompare(b.title));
    } else if (sortBy === 'date-asc') {
      sorted.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.title.localeCompare(b.title));
    } else if (sortBy === 'date-desc') {
      sorted.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.title.localeCompare(b.title));
    }
    return sorted;
  }, [songs, query, sortBy, filters, songBadgeCounts]);

  const songPreviews = useMemo(
    () => Object.fromEntries(filtered.map((song) => [song.id, getSongPreview(song)])),
    [filtered]
  );

  useEffect(() => {
    setListIconDraft(listIcon ?? '');
  }, [listIcon]);

  useEffect(() => {
    if (!isRenaming) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [isRenaming]);

  useEffect(() => {
    if (!onRenameList || !listName || autoStartRenameToken == null) return;
    setRenameValue(listName);
    setIsRenaming(true);
  }, [autoStartRenameToken, listName, onRenameList]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      if (showSongPicker) {
        setShowSongPicker(false);
        setPickerQuery('');
      }

      if (showListAppearanceEditor) {
        setShowListAppearanceEditor(false);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showSongPicker, showListAppearanceEditor]);

  useEffect(() => {
    if (!showListAppearanceEditor) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (iconPickerRef.current?.contains(target)) return;
      if (iconTriggerRef.current?.contains(target)) return;
      setShowListAppearanceEditor(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowListAppearanceEditor(false);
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
  }, [showListAppearanceEditor]);

  const openSongPicker = () => {
    setPickerQuery('');
    setPickerFilters(EMPTY_SONG_FILTERS);
    setShowPickerFilters(false);
    setShowSongPicker(true);
  };

  const closeSongPicker = () => {
    setShowSongPicker(false);
    setPickerQuery('');
  };

  const commitRename = ({ keepEditing = false }: { keepEditing?: boolean } = {}) => {
    if (!onRenameList || !listName) {
      if (!keepEditing) {
        setIsRenaming(false);
      }
      return;
    }

    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== listName) {
      void onRenameList(trimmed);
    }

    if (keepEditing) {
      setRenameValue(trimmed || listName);
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
      return;
    }

    setRenameValue(listName);
    setIsRenaming(false);
  };

  return (
    <div className="song-list-page">
      <div className="list-sticky-header list-sticky-header--scroll-title">
      <div className={`${headerVariant === 'bands' ? 'bands-header' : 'page-section-header'} resource-header page-header`}>
        <div className="setlist-title-block">
          {listName && (
            isRenaming ? (
              <input
                ref={renameInputRef}
                type="text"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitRename({ keepEditing: true });
                  }
                  if (event.key === 'Escape') {
                    setRenameValue(listName);
                    setIsRenaming(false);
                  }
                }}
                onBlur={() => commitRename()}
                className="setlist-name-input"
              />
            ) : (
              <div className="song-list-title-row">
                <h2 className="resource-title setlist-title resource-title--setlist">
                  {onUpdateListAppearance ? (
                    <div className="icon-picker-wrapper" ref={iconPickerRef}>
                      <button
                        ref={iconTriggerRef}
                        type="button"
                        className={`icon-picker-trigger${showListAppearanceEditor ? ' is-open' : ''}`}
                        aria-haspopup="dialog"
                        aria-expanded={showListAppearanceEditor}
                        onClick={(e) => { e.stopPropagation(); setShowListAppearanceEditor((v) => !v); }}
                        title={t('songList.changeIcon', { context: listEntityLabel })}
                        aria-label={t('songList.changeIcon', { context: listEntityLabel })}
                      >
                        {listIcon
                          ? <span className="resource-title-icon" aria-hidden="true">{listIcon}</span>
                          : <Folder size={16} aria-hidden="true" />}
                      </button>
                      {showListAppearanceEditor && (
                        <div className="icon-picker-popover" role="dialog" aria-label={t('songList.chooseIcon', { context: listEntityLabel })}>
                          <div className="emoji-choice-grid" role="radiogroup" aria-label={t('songList.iconOptions', { context: listEntityLabel })}>
                            <button
                              type="button"
                              className={`emoji-choice-btn${!listIcon ? ' active' : ''}`}
                              onClick={() => {
                                setListIconDraft('');
                                void onUpdateListAppearance({ icon: undefined });
                                setShowListAppearanceEditor(false);
                              }}
                              aria-label={t('songList.chooseDefaultIcon')}
                              aria-pressed={!listIcon}
                            >
                              <Folder size={16} />
                            </button>
                            {SONGLIST_ICON_OPTIONS.map((emoji) => {
                              const selected = listIconDraft === emoji;
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  className={`emoji-choice-btn${selected ? ' active' : ''}`}
                                  onClick={() => {
                                    setListIconDraft(emoji);
                                    void onUpdateListAppearance({ icon: normalizeEmojiIcon(emoji) });
                                    setShowListAppearanceEditor(false);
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
                              void onUpdateListAppearance({ icon: undefined });
                              setListIconDraft('🎵');
                              setShowListAppearanceEditor(false);
                            }}
                          >
                            {t('songList.resetToDefault')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="resource-title-icon" aria-hidden="true">{listIcon ?? <Music size={20} />}</span>
                  )}
                  <span>{listName}</span>
                </h2>
                {onRenameList && (
                  <button
                    type="button"
                    className="title-rename-btn"
                    onClick={() => setIsRenaming(true)}
                    title={t('songList.rename', { context: listEntityLabel })}
                    aria-label={t('songList.rename', { context: listEntityLabel })}
                  >
                    <PenLine size={14} />
                  </button>
                )}
              </div>
            )
          )}
          <p className="song-list-summary setlist-song-count">
            {t('songList.songCount', { count: filtered.length })}
            {headerMeta ? ` · ${headerMeta}` : null}
          </p>
        </div>
        <div className="resource-header-actions">
          {primaryAction}
          {canTriggerAddSongs && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={canAddSongsToList ? openSongPicker : onAddSongsClick}
              title={t('songList.addSongs')}
            >
              <Plus size={15} aria-hidden="true" />
              <span className="btn-label">{t('songList.addSongs')}</span>
            </button>
          )}
          {headerActions}
          <MoreMenu
            label={t('pageHeader.moreActions')}
            items={[
              ...(moreItems ?? []),
              onDeleteList && {
                label: deleteListLabel ?? t('pageHeader.deleteSonglist'),
                icon: <Trash2 size={15} aria-hidden="true" />,
                danger: true,
                onSelect: () => void onDeleteList(),
              },
            ]}
          />
        </div>
      </div>
      <div className="song-list-controls">
        <div className="search-box">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            placeholder={t('songList.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="search-input"
          />
          <SearchClearButton value={query} onClear={() => setQuery('')} />
        </div>
        <div className="sort-select-wrapper">
          <ArrowUpDown size={14} className="sort-select-icon" />
          <select
            value={sortBy}
            onChange={(e) => handleSetSortBy(e.target.value as SortBy)}
            className="lang-select sort-select"
            aria-label={t('songList.sortSongs')}
          >
            <option value="name-asc">{t('songList.sortNameAsc')}</option>
            <option value="name-desc">{t('songList.sortNameDesc')}</option>
            <option value="artist-asc">{t('songList.sortArtistAsc')}</option>
            <option value="artist-desc">{t('songList.sortArtistDesc')}</option>
            <option value="language">{t('songList.sortLanguage')}</option>
            <option value="date-desc">{t('songList.sortDateDesc')}</option>
            <option value="date-asc">{t('songList.sortDateAsc')}</option>
          </select>
        </div>
        {(filterOptions.languages.length > 1 || filterOptions.keys.length > 0 || filterOptions.hasTempo || filterOptions.artists.length > 1) && (
          <button
            type="button"
            className={`song-filter-toggle${activeFilterCount > 0 ? ' active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="song-filter-panel"
            aria-label={activeFilterCount > 0 ? t('songList.filtersActive', { count: activeFilterCount }) : t('songList.filters')}
            title={t('songList.filters')}
          >
            <SlidersHorizontal size={14} />
            {activeFilterCount > 0 && activeFilterCount}
          </button>
        )}
        <div className="view-toggle" role="tablist" aria-label={t('songList.viewMode')}>
          <button
            type="button"
            className={`view-toggle-btn${viewMode === 'list' ? ' active' : ''}`}
            onClick={() => handleSetViewMode('list')}
            aria-pressed={viewMode === 'list'}
          >
            <Rows3 size={15} />
          </button>
          <button
            type="button"
            className={`view-toggle-btn${viewMode === 'cards' ? ' active' : ''}`}
            onClick={() => handleSetViewMode('cards')}
            aria-pressed={viewMode === 'cards'}
          >
            <LayoutGrid size={15} />
          </button>
        </div>
      </div>
      <SongFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        artistOptions={filterOptions.artists}
        quickArtists={filterOptions.artists.length > 1 ? quickArtists : []}
        hideActive={showFilters}
      />
      {showFilters && (
        <SongFilterPanel
          id="song-filter-panel"
          songs={songs}
          filters={filters}
          onChange={handleFiltersChange}
          resultCount={filtered.length}
          showHas
        />
      )}
      </div>{/* end song-list-sticky */}

      <div className="song-list-results">
        {filtered.length === 0 ? (
          songs.length === 0 && !query.trim() ? (
            <div className="empty-state">
              <Music size={48} />
              <p>{t('songList.noSongsYet')}</p>
              <p className="empty-state-hint">
                {t('songList.chordProHint')}{' '}
                <span className="chordpro-example">[G]Amazing [C]grace</span>.
              </p>
              {bandId && (
                <Link
                  to="/songs/new"
                  state={{ addSongScope: { kind: 'band', bandId } }}
                  className="btn btn--primary"
                >
                  {t('songList.addFirstSong')}
                </Link>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <Music size={48} />
              <p>{t('songList.noSongsFound')}</p>
            </div>
          )
        ) : viewMode === 'cards' ? (
          <div className="song-card-grid">
            {filtered.map((song) => {
              const songPageState = songPageStateBase
                ? { ...songPageStateBase }
                : undefined;

              return (
              <article
                key={song.id}
                className="song-preview-card"
              >
                <Link to={`/songs/${song.id}`} state={songPageState} className="song-preview-card-link" draggable={false}>
                  <div className="song-preview-card-main">
                    <span className="song-card-title">{song.title}</span>
                    {song.artist && <span className="song-card-artist">{song.artist}</span>}
                  </div>
                  <p className="song-preview-text">{songPreviews[song.id]}</p>
                  <div className="song-card-meta">
                    <LanguageBadge code={song.language} size="sm" />
                    {song.tags?.map((tag) => (
                      <span key={tag} className="tag">
                        {tag}
                      </span>
                    ))}
                    <SongMetaBadges song={song} counts={songBadgeCounts[song.id]} />
                  </div>
                </Link>
                <div className="song-actions song-actions--stacked">
                  <Link
                    to={`/songs/${song.id}/edit`}
                    draggable={false}
                    state={songPageState}
                    className="song-action-btn song-action-btn--edit"
                    title={t('songList.editSong', { title: song.title })}
                    aria-label={t('songList.editSong', { title: song.title })}
                  >
                    <SquarePen size={14} />
                  </Link>
                  {onRemoveSong && (
                    <button
                      className="song-action-btn song-action-btn--remove"
                      onClick={() => onRemoveSong(song)}
                      title={t('songList.removeSong', { title: song.title })}
                      aria-label={t('songList.removeSong', { title: song.title })}
                    >
                      <ListMinus size={14} />
                    </button>
                  )}
                  {(canDeleteSong?.(song) ?? true) ? (
                    <button
                      className="song-action-btn song-action-btn--delete"
                      onClick={() => onDeleteSong(song)}
                      title={t('songList.deleteSong', { title: song.title })}
                      aria-label={t('songList.deleteSong', { title: song.title })}
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>
              </article>
              );
            })}
          </div>
        ) : (
          <ul className="song-list">
            {filtered.map((song) => {
              const songPageState = songPageStateBase
                ? { ...songPageStateBase }
                : undefined;

              return (
              <li
                key={song.id}
              >
                <div className="song-card">
                  <Link to={`/songs/${song.id}`} state={songPageState} className="song-card-link" draggable={false}>
                    <div className="song-card-main">
                      <span className="song-card-title">{song.title}</span>
                      {song.artist && <span className="song-card-artist">{song.artist}</span>}
                    </div>
                    <div className="song-card-meta">
                      <LanguageBadge code={song.language} size="sm" />
                      {song.tags?.map((tag) => (
                        <span key={tag} className="tag">
                          {tag}
                        </span>
                      ))}
                      <SongMetaBadges song={song} counts={songBadgeCounts[song.id]} />
                    </div>
                  </Link>
                  <div className="song-actions">
                    <Link
                      to={`/songs/${song.id}/edit`}
                      draggable={false}
                      state={songPageState}
                      className="song-action-btn song-action-btn--edit"
                      title={t('songList.editSong', { title: song.title })}
                      aria-label={t('songList.editSong', { title: song.title })}
                    >
                      <SquarePen size={14} />
                    </Link>
                    {onRemoveSong && (
                      <button
                        className="song-action-btn song-action-btn--remove"
                        onClick={() => onRemoveSong(song)}
                        title={t('songList.removeSong', { title: song.title })}
                        aria-label={t('songList.removeSong', { title: song.title })}
                      >
                        <ListMinus size={14} />
                      </button>
                    )}
                    {(canDeleteSong?.(song) ?? true) ? (
                      <button
                        className="song-action-btn song-action-btn--delete"
                        onClick={() => onDeleteSong(song)}
                        title={t('songList.deleteSong', { title: song.title })}
                        aria-label={t('songList.deleteSong', { title: song.title })}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>

      {showSongPicker && canAddSongsToList && (
        <div className="song-picker-overlay" role="dialog" aria-modal="true" aria-label={t('songList.addSongsToSonglist')}>
          <div className="song-picker-panel">
            <div className="song-picker-header">
              <h2>{listName ? t('songList.addSongsTo', { name: listName }) : t('songList.addSongsToSonglist')}</h2>
              <button className="song-picker-close" onClick={closeSongPicker} aria-label={t('songList.closeSongPicker')}>
                <X size={16} />
              </button>
            </div>
            {headerVariant === 'bands' && pickerSourceNote && (
              <p className="song-picker-source-note">{pickerSourceNote}</p>
            )}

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
              {(pickerFilterOptions.languages.length > 1 || pickerFilterOptions.keys.length > 0 || pickerFilterOptions.hasTempo || pickerFilterOptions.hasDuration) && (
                <button
                  type="button"
                  className={`song-filter-toggle song-filter-toggle--compact${pickerActiveFilterCount > 0 ? ' active' : ''}`}
                  onClick={() => setShowPickerFilters((v) => !v)}
                  aria-expanded={showPickerFilters}
                  aria-label={pickerActiveFilterCount > 0 ? t('songList.filtersActive', { count: pickerActiveFilterCount }) : t('songList.filters')}
                >
                  <SlidersHorizontal size={14} />
                  {pickerActiveFilterCount > 0 && pickerActiveFilterCount}
                </button>
              )}
            </div>
            {showPickerFilters && (
              <SongFilterPanel
                className="song-filter-panel--picker"
                songs={availableSongs}
                filters={pickerFilters}
                onChange={setPickerFilters}
                resultCount={filteredAvailableSongs.length}
              />
            )}

            <div className="song-picker-results" role="list">
              {filteredAvailableSongs.length === 0 ? (
                <p className="song-picker-empty">{pickerActiveFilterCount > 0 || pickerQuery.trim() ? t('songList.noSongsMatch') : t('songList.noSongsToAdd')}</p>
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
                      onClick={() => onAddSong?.(song.id)}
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
