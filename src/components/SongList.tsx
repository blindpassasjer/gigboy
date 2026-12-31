import { useCallback, useDeferredValue, useEffect, useState, useMemo, useRef } from 'react';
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
  PenLine,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import type { Song } from '../types';
import { SongPreviewCard, SongRow } from './SongListItem';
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

interface Props {
  songs: Song[];
  listName?: string;
  listEntityLabel?: 'songlist' | 'band';
  headerMeta?: string;
  headerVariant?: 'songlist' | 'bands';
  headerActions?: ReactNode;
  /** The page's main action (e.g. New song), shown first as the filled button. */
  primaryAction?: ReactNode;
  /** Rarer actions for the header's "⋯" menu (delete is added last automatically). */
  moreItems?: MoreMenuItem[];
  onDeleteList?: () => void | Promise<void>;
  deleteListLabel?: string;
  listIcon?: ReactNode;
  allSongs?: Song[];
  onDeleteSong: (song: Song) => void | Promise<void>;
  canDeleteSong?: (song: Song) => boolean;
  onRenameList?: (name: string) => void | Promise<void>;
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
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(listName ?? '');

  useEffect(() => {
    if (!isRenaming) {
      setRenameValue(listName ?? '');
    }
  }, [listName, isRenaming]);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const songPageState = useMemo(
    () => (listName ? { backTo: pathname, backLabel: listName, bandId } : undefined),
    [listName, pathname, bandId],
  );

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

  const sorted = useMemo(() => {
    const sorted = [...songs];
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
  }, [songs, sortBy]);

  // The letters show up in the search box at once; the list follows when there is time.
  const listQuery = useDeferredValue(query);
  const filtered = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return sorted.filter((s) => {
      const matchesQuery =
        !q ||
        s.title.toLowerCase().includes(q) ||
        (s.artist ?? '').toLowerCase().includes(q) ||
        (s.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        languageName(s.language).toLowerCase().includes(q);
      return matchesQuery && matchesSongFilters(s, filters, songBadgeCounts);
    });
  }, [sorted, listQuery, filters, songBadgeCounts]);

  // The parent's callbacks are new on every render; these stay the same, so the rows needn't render again.
  const actions = useRef({ onDeleteSong, onRemoveSong });
  useEffect(() => { actions.current = { onDeleteSong, onRemoveSong }; });
  const deleteSong = useCallback((song: Song) => void actions.current.onDeleteSong(song), []);
  const removeSong = useCallback((song: Song) => actions.current.onRemoveSong?.(song), []);
  const itemProps = (song: Song) => ({
    song,
    counts: songBadgeCounts[song.id],
    pageState: songPageState,
    canDelete: canDeleteSong?.(song) ?? true,
    onDelete: deleteSong,
    onRemove: onRemoveSong && removeSong,
  });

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
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showSongPicker]);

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
                  <span className="resource-title-icon" aria-hidden="true">{listIcon ?? <Music size={20} />}</span>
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
            {filtered.map((song) => <SongPreviewCard key={song.id} {...itemProps(song)} />)}
          </div>
        ) : (
          <ul className="song-list">
            {filtered.map((song) => <SongRow key={song.id} {...itemProps(song)} />)}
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
