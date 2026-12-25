import { dateTimeFormat } from '../i18n/format';
import i18n from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Calendar,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleArrowDown,
  CalendarPlus,
  Copy,
  LayoutGrid,
  List as ListIcon,
  MapPin,
  Music,
  Pencil,
  PenLine,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import toast from '../utils/anchoredToast';
import { useBands } from '../context/BandsContext';
import { useAuth } from '../context/AuthContext';
import { dataClient } from '../lib/dataClient';
import type { CalendarFeed } from '../lib/dataClient/types';
import { generateId } from '../lib/uuid';
import { readStoredString, writeStoredString } from '../lib/safeStorage';
import { isDemoMode } from '../lib/demo/demoMode';
import { showConfirmToast } from '../utils/toastDialogs';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRefreshOnReturn } from '../hooks/useRefreshOnReturn';
import GigsCalendar from '../components/GigsCalendar';
import GigAvailabilityPanel, { AvailabilitySummary } from '../components/GigAvailabilityPanel';
import SearchClearButton from '../components/SearchClearButton';
import type { AvailabilityStatus, Gig, GigAvailability, GigKind, GigStatus, InputList, PressKit, Setlist, Song, SongList } from '../types';
import { useTranslation } from 'react-i18next';
import MoreMenu from '../components/ui/MoreMenu';
import OfflineButton from '../components/OfflineButton';
import { offlineKey, offlineStatus } from '../lib/offline/offlineItems';
import { useOffline } from '../hooks/useOffline';

type ViewMode = 'calendar' | 'cards' | 'list';

const VIEW_STORAGE_KEY = 'gigboy-gigs-view';
const VIEWS: { mode: ViewMode; icon: typeof CalendarDays }[] = [
  { mode: 'calendar', icon: CalendarDays },
  { mode: 'cards', icon: LayoutGrid },
  { mode: 'list', icon: ListIcon },
];

function readStoredView(): ViewMode {
  const stored = readStoredString(VIEW_STORAGE_KEY);
  return stored === 'cards' || stored === 'list' ? stored : 'calendar';
}

const GIG_STATUSES: GigStatus[] = ['confirmed', 'tentative', 'cancelled'];

function statusLabel(status: GigStatus): string {
  return i18n.t(`gigs.status.${status}`);
}

const GIG_KINDS: GigKind[] = ['gig', 'rehearsal'];

function isRehearsal(gig: Pick<Gig, 'kind'>): boolean {
  return gig.kind === 'rehearsal';
}

/**
 * ISO → the "YYYY-MM-DDTHH:mm" local string a datetime-local input expects. The year needs all four
 * digits: while someone types 2027 it is first 0002, and "2-05-12T…" would empty the field.
 */
function toLocalInput(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number, length = 2) => String(n).padStart(length, '0');
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

// Hoisted: toLocale*String builds a new formatter on every call, and search formats every gig's date per keystroke.
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
const TIME_OPTIONS: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

function formatDate(iso: string): string {
  return dateTimeFormat(DATE_OPTIONS).format(new Date(iso));
}

function formatTime(iso: string): string {
  return dateTimeFormat(TIME_OPTIONS).format(new Date(iso));
}

type Draft = Omit<Gig, 'createdAt' | 'updatedAt'>;

function emptyDraft(tourId?: string, kind: GigKind = 'gig'): Draft {
  // Start from the next full hour; the user picks the real time.
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  if (kind === 'rehearsal') start.setHours(18);
  return {
    id: generateId(),
    kind,
    tourId,
    title: '',
    startsAt: start.toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    status: 'confirmed',
  };
}

/** Empty strings become undefined so the server stores null instead of "". */
function cleanDraft(draft: Draft): Draft {
  const trimmed = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);
  if (isRehearsal(draft)) {
    // A rehearsal has no get-in, sound check, venue contact, rider or press kit; an untitled one is just "Rehearsal".
    return {
      ...draft,
      title: draft.title.trim() || i18n.t('gigs.rehearsal'),
      venue: trimmed(draft.venue),
      address: trimmed(draft.address),
      notes: trimmed(draft.notes),
      tourId: draft.tourId || undefined,
      setlistId: draft.setlistId || undefined,
      songIds: draft.songIds?.length ? draft.songIds : undefined,
      songListIds: draft.songListIds?.length ? draft.songListIds : undefined,
      getInAt: undefined,
      soundCheckAt: undefined,
      contactName: undefined,
      contactPhone: undefined,
      contactEmail: undefined,
      pressKitId: undefined,
      riderId: undefined,
    };
  }
  return {
    ...draft,
    kind: 'gig',
    songIds: draft.songIds?.length ? draft.songIds : undefined,
    songListIds: draft.songListIds?.length ? draft.songListIds : undefined,
    title: draft.title.trim(),
    venue: trimmed(draft.venue),
    address: trimmed(draft.address),
    contactName: trimmed(draft.contactName),
    contactPhone: trimmed(draft.contactPhone),
    contactEmail: trimmed(draft.contactEmail),
    notes: trimmed(draft.notes),
    tourId: draft.tourId || undefined,
    setlistId: draft.setlistId || undefined,
    pressKitId: draft.pressKitId || undefined,
    riderId: draft.riderId || undefined,
  };
}

/** `cleaned` with everything the form left alone taken from `current`, so a bandmate's edits stay. */
function onTopOf(current: Gig, cleaned: Draft, opened: Draft): Draft {
  const keys = new Set([...Object.keys(cleaned), ...Object.keys(opened)]) as Set<keyof Draft>;
  const changes = [...keys].filter((key) => JSON.stringify(cleaned[key]) !== JSON.stringify(opened[key]));
  return { ...current, ...Object.fromEntries(changes.map((key) => [key, cleaned[key]])) };
}

export default function BandGigsPage() {
  const { t } = useTranslation();
  const { id, tourId } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const {
    bands,
    loading,
    bandToursByBandId,
    bandGigsByBandId,
    bandSongsByBandId,
    refreshBandSongs,
    refreshBandTours,
    refreshBandGigs,
    updateBandGigsCache,
    renameBandTour,
    deleteBandTour,
  } = useBands();
  const band = bands.find((entry) => entry.id === id) ?? null;
  const tours = useMemo(() => (id ? (bandToursByBandId[id] ?? []) : []), [bandToursByBandId, id]);
  const toursLoaded = id ? bandToursByBandId[id] !== undefined : false;
  const tour = tourId ? (tours.find((t) => t.id === tourId) ?? null) : null;
  useDocumentTitle(band ? `${tour ? tour.name : t('gigs.gigs')} · ${band.name}` : t('gigs.gigs'));

  // Gigs live in the shared band cache so the sidebar's tour counts stay in step with this page.
  const gigs = useMemo(() => (id ? (bandGigsByBandId[id] ?? []) : []), [bandGigsByBandId, id]);
  const bandSongs = useMemo<Song[]>(() => (id ? (bandSongsByBandId[id] ?? []) : []), [bandSongsByBandId, id]);
  const songsLoaded = id ? bandSongsByBandId[id] !== undefined : false;
  const songById = useMemo(() => new Map(bandSongs.map((song) => [song.id, song])), [bandSongs]);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [songLists, setSongLists] = useState<SongList[]>([]);
  const [pressKits, setPressKits] = useState<PressKit[]>([]);
  const [riders, setRiders] = useState<InputList[]>([]);
  const [availability, setAvailability] = useState<GigAvailability[]>([]);
  // Gigs the signed-in member answered while the band's answers were still loading, so the load can't undo them.
  const answeredWhileLoading = useRef(new Set<string>());
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The draft as it was opened: tells whether anything was typed, and what to save.
  const openedDraft = useRef<Draft | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [feed, setFeed] = useState<CalendarFeed | null>(null);
  const [feedBusy, setFeedBusy] = useState(false);
  const [showFeed, setShowFeed] = useState(false);
  const feedMenuRef = useRef<HTMLDivElement>(null);
  const feedButtonRef = useRef<HTMLButtonElement>(null);
  const feedPanelRef = useRef<HTMLDivElement>(null);
  const [showPast, setShowPast] = useState(false);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ViewMode>(readStoredView);
  const [month, setMonth] = useState(() => new Date());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renamingTour, setRenamingTour] = useState<string | null>(null);

  useEffect(() => {
    if (!showFeed) return;
    const onDown = (e: MouseEvent) => {
      if (!feedMenuRef.current?.contains(e.target as Node)) setShowFeed(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFeed(false);
        feedButtonRef.current?.focus();
      }
    };
    feedPanelRef.current?.focus();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showFeed]);
  const canEdit = band
    ? band.ownerId === user?.id || band.memberRoles[user?.id ?? ''] === 'editor'
    : false;

  const offline = useOffline();

  const load = useCallback(async (bandId: string) => {
    try {
      const [, s, l, p, r, f] = await Promise.all([
        refreshBandGigs(bandId),
        dataClient.bandSetlists.list(bandId),
        dataClient.bandSongLists.list(bandId),
        dataClient.bandPressKits.list(bandId),
        dataClient.bandRiders.list(bandId),
        dataClient.calendarFeed.get(bandId),
      ]);
      setSetlists(s);
      setSongLists(l);
      setPressKits(p);
      setRiders(r);
      setFeed(f);
    } catch (error) {
      console.error('Failed to load gigs.', error);
      toast.error(i18n.t('gigs.loadFailed'));
    } finally {
      setLoaded(true);
    }
    // Loaded on its own so a failure here never hides the gigs themselves.
    try {
      answeredWhileLoading.current.clear();
      const answers = await dataClient.gigAvailability.list(bandId);
      const touched = answeredWhileLoading.current;
      const mineTouched = (a: GigAvailability) => a.userId === user?.id && touched.has(a.gigId);
      setAvailability((prev) => [...answers.filter((a) => !mineTouched(a)), ...prev.filter(mineTouched)]);
    } catch (error) {
      console.error('Failed to load availability.', error);
    }
  }, [refreshBandGigs, user?.id]);

  useEffect(() => {
    if (id && band) void load(id);
  }, [id, band?.id, load]); // eslint-disable-line react-hooks/exhaustive-deps -- reload per band, not per band-object identity

  useRefreshOnReturn(() => {
    if (id && band) void load(id);
  });

  // Rehearsals name the songs to work on, so the band's library is needed for titles and the picker.
  useEffect(() => {
    if (id && band && !songsLoaded) {
      void refreshBandSongs(id).catch((error) => console.error('Failed to load band songs.', error));
    }
  }, [id, band, songsLoaded, refreshBandSongs]);

  useEffect(() => {
    if (id && band && !toursLoaded) {
      void refreshBandTours(id).catch((error) => console.error('Failed to load tours.', error));
    }
  }, [id, band, toursLoaded, refreshBandTours]);

  // Switching tour (or band) starts from a clean slate.
  useEffect(() => {
    setSelectedId(null);
    setQuery('');
    setDraft(null);
    setRenamingTour(null);
  }, [id, tourId]);

  const changeView = (next: ViewMode) => {
    setView(next);
    writeStoredString(VIEW_STORAGE_KEY, next);
  };

  const nameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of setlists) map.set(s.id, s.name);
    for (const l of songLists) map.set(l.id, l.name);
    for (const p of pressKits) map.set(p.id, p.name);
    for (const r of riders) map.set(r.id, r.name);
    for (const t of tours) map.set(t.id, t.name);
    return (resourceId: string | undefined) => (resourceId ? map.get(resourceId) : undefined);
  }, [setlists, songLists, pressKits, riders, tours]);

  const searching = query.trim().length > 0;

  /** Gigs in scope (this tour, or all) that match the search. Every word must match somewhere in the gig. */
  const visibleGigs = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (gig: Gig) => {
      if (terms.length === 0) return true;
      const haystack = [
        gig.title,
        gig.venue,
        gig.address,
        gig.contactName,
        gig.contactPhone,
        gig.contactEmail,
        gig.notes,
        isRehearsal(gig) ? t('gigs.rehearsal') : null,
        ...(gig.songIds ?? []).map((songId) => songById.get(songId)?.title),
        ...(gig.songListIds ?? []).map((listId) => nameOf(listId)),
        statusLabel(gig.status),
        nameOf(gig.tourId),
        nameOf(gig.setlistId),
        nameOf(gig.riderId),
        nameOf(gig.pressKitId),
        formatDate(gig.startsAt),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    };
    return gigs
      .filter((g) => !tourId || g.tourId === tourId)
      .filter(matches)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }, [gigs, query, tourId, nameOf, songById, t]);

  const { upcoming, past } = useMemo(() => {
    const nowMs = Date.now();
    return {
      upcoming: visibleGigs.filter((g) => new Date(g.startsAt).getTime() >= nowMs),
      past: visibleGigs.filter((g) => new Date(g.startsAt).getTime() < nowMs).reverse(),
    };
  }, [visibleGigs]);

  const selectedGig = visibleGigs.find((g) => g.id === selectedId) ?? null;

  const availabilityByGig = useMemo(() => {
    const map = new Map<string, GigAvailability[]>();
    for (const answer of availability) map.set(answer.gigId, [...(map.get(answer.gigId) ?? []), answer]);
    return map;
  }, [availability]);

  if (loading && !band) return <p className="bands-status">{t('bandDetail.loading')}</p>;

  if (!band || !id) {
    return (
      <section className="bands-page">
        <p className="bands-status">{t('serverErrors.bandNotFound')}</p>
        <Link to="/bands" className="btn btn--secondary">{t('bandDetail.backToBands')}</Link>
      </section>
    );
  }

  if (tourId && toursLoaded && !tour) {
    return (
      <section className="bands-page">
        <p className="bands-status">{t('bandErrors.tourNotFound')}</p>
        <Link to={`/bands/${band.id}/gigs`} className="btn btn--secondary">{t('gigs.allGigs')}</Link>
      </section>
    );
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));

  const openDraft = async (next: Draft) => {
    if (draft?.id === next.id) {
      titleRef.current?.focus();
      return;
    }
    if (draft && JSON.stringify(draft) !== JSON.stringify(openedDraft.current)) {
      const discard = await showConfirmToast(t('songForm.unsavedChanges'), { confirmLabel: t('recorder.discard') });
      if (!discard) return;
    }
    openedDraft.current = next;
    setDraft(next);
  };

  const handleSave = async () => {
    if (!draft) return;
    const cleaned = cleanDraft(draft);
    if (!cleaned.title) {
      // Only gigs can get here: an untitled rehearsal is named "Rehearsal" by cleanDraft.
      toast.error(t('gigs.titleRequired'));
      return;
    }
    if (cleaned.endsAt && new Date(cleaned.endsAt).getTime() <= new Date(cleaned.startsAt).getTime()) {
      toast.error(t('gigs.endAfterStart'));
      return;
    }
    setSaving(true);
    try {
      const exists = gigs.some((g) => g.id === cleaned.id);
      const current = exists
        ? (await dataClient.bandGigs.list(id, { fresh: true })).find((g) => g.id === cleaned.id)
        : undefined;
      const saved = exists
        ? await dataClient.bandGigs.update(id, current ? onTopOf(current, cleaned, openedDraft.current ?? cleaned) : cleaned)
        : await dataClient.bandGigs.create(id, cleaned);
      updateBandGigsCache(id, (prev) => (exists ? prev.map((g) => (g.id === saved.id ? saved : g)) : [...prev, saved]));
      setDraft(null);
      setSelectedId(saved.id);
      // Bring the calendar to the gig's month so a newly added gig is visible.
      setMonth(new Date(saved.startsAt));
      toast.success(exists ? t('gigs.updated') : t('gigs.added'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('gigs.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (gig: Gig) => {
    const confirmed = await showConfirmToast(t('gigs.deleteConfirm', { title: gig.title }), {
      confirmLabel: t('gigs.deleteGig'),
    });
    if (!confirmed) return;
    try {
      await dataClient.bandGigs.remove(id, gig.id);
      updateBandGigsCache(id, (prev) => prev.filter((g) => g.id !== gig.id));
      setSelectedId((prev) => (prev === gig.id ? null : prev));
      toast.success(t('gigs.movedToTrash'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('gigs.deleteFailed'));
    }
  };

  const handleRenameTour = async () => {
    if (!tour || renamingTour === null) return;
    const name = renamingTour.trim();
    setRenamingTour(null);
    if (!name || name === tour.name) return;
    const error = await renameBandTour(id, tour.id, name);
    if (error) toast.error(error);
  };

  const handleDeleteTour = async () => {
    if (!tour) return;
    const confirmed = await showConfirmToast(
      t('gigs.deleteTourConfirm', { name: tour.name }),
      { confirmLabel: t('gigs.deleteTour') },
    );
    if (!confirmed) return;
    const error = await deleteBandTour(id, tour.id);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(t('gigs.tourMovedToTrash'));
    navigate(`/bands/${id}/gigs`);
  };

  /** Saves the signed-in member's answer, showing it at once and rolling back if the save fails. */
  const handleAnswer = async (gig: Gig, status: AvailabilityStatus | null) => {
    const userId = user?.id;
    if (!userId) return;
    const isMine = (a: GigAvailability) => a.gigId === gig.id && a.userId === userId;
    const previous = availability.find(isMine);
    const answer = status ? { gigId: gig.id, userId, status, updatedAt: new Date().toISOString() } : undefined;
    const replaceMine = (all: GigAvailability[], mine: GigAvailability | undefined) =>
      [...all.filter((a) => !isMine(a)), ...(mine ? [mine] : [])];
    answeredWhileLoading.current.add(gig.id);
    setAvailability((all) => replaceMine(all, answer));
    try {
      await dataClient.gigAvailability.set(id, gig.id, status);
    } catch (error) {
      // A newer answer to the same gig stays.
      setAvailability((all) => (all.find(isMine) === answer ? replaceMine(all, previous) : all));
      toast.error(error instanceof Error ? error.message : t('gigs.availability.saveFailed'));
    }
  };

  /** Who's in: hidden for cancelled entries, read-only once the gig or rehearsal has started. */
  const renderAvailability = (gig: Gig) =>
    gig.status !== 'cancelled' && (
      <GigAvailabilityPanel
        band={band}
        currentUserId={user?.id}
        answers={availabilityByGig.get(gig.id) ?? []}
        canAnswer={new Date(gig.startsAt).getTime() > Date.now()}
        onAnswer={(status) => void handleAnswer(gig, status)}
      />
    );

  const runFeed = async (action: () => Promise<CalendarFeed | null>, success?: string) => {
    setFeedBusy(true);
    try {
      setFeed(await action());
      if (success) toast.success(success);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('gigs.feedFailed'));
    } finally {
      setFeedBusy(false);
    }
  };

  const copyFeedUrl = async () => {
    if (!feed) return;
    try {
      await navigator.clipboard.writeText(feed.feedUrl);
      toast.success(t('gigs.feedCopied'));
    } catch {
      toast.error(t('gigs.copyFailed'));
    }
  };

  const gigActions = (gig: Gig) =>
    canEdit && (
      <div className="gigs-item-actions">
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => void openDraft({ ...gig })}
          aria-label={t('songList.editSong', { title: gig.title })}
          title={t('common.edit')}
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => void handleDelete(gig)}
          aria-label={t('songList.deleteSong', { title: gig.title })}
          title={t('common.delete')}
        >
          <Trash2 size={14} />
        </button>
      </div>
    );

  /** The full-detail card, used by Cards view, the Calendar's selected gig and an expanded List row. */
  const renderGigCard = (gig: Gig) => {
    if (isRehearsal(gig)) return renderRehearsalCard(gig);
    const attachments = [
      { label: t('gigs.setlist'), name: nameOf(gig.setlistId) },
      { label: t('gigs.techRider'), name: nameOf(gig.riderId) },
      { label: t('gigs.pressKit'), name: nameOf(gig.pressKitId) },
    ].filter((a) => a.name);
    const schedule = [
      gig.getInAt ? t('gigs.getInAt', { time: formatTime(gig.getInAt) }) : null,
      gig.soundCheckAt ? t('gigs.soundCheckAt', { time: formatTime(gig.soundCheckAt) }) : null,
      t('gigs.onStageAt', { time: formatTime(gig.startsAt) }),
    ].filter(Boolean);
    const tourName = tourId ? null : nameOf(gig.tourId);
    return (
      <div key={gig.id} className={`gigs-item gigs-item--${gig.status}`}>
        <div className="gigs-item-main">
          <div className="gigs-item-date">
            {formatDate(gig.startsAt)}
            {tourName && <span className="gigs-item-tour"> · {tourName}</span>}
          </div>
          <h3 className="gigs-item-title">
            {gig.title}
            {gig.status !== 'confirmed' && <span className="gigs-status">{statusLabel(gig.status)}</span>}
          </h3>
          {(gig.venue || gig.address) && (
            <p className="gigs-item-line">
              <MapPin size={13} /> {[gig.venue, gig.address].filter(Boolean).join(', ')}
            </p>
          )}
          <p className="gigs-item-line">{schedule.join(' · ')}</p>
          {(gig.contactName || gig.contactPhone || gig.contactEmail) && (
            <p className="gigs-item-line">
              <UserIcon size={13} />{' '}
              {[gig.contactName, gig.contactPhone, gig.contactEmail].filter(Boolean).join(' · ')}
            </p>
          )}
          {attachments.length > 0 && (
            <p className="gigs-item-line">{attachments.map((a) => `${a.label}: ${a.name}`).join(' · ')}</p>
          )}
          {renderMusic(gig)}
          {gig.notes && <p className="gigs-item-notes">{gig.notes}</p>}
          {renderAvailability(gig)}
          {gig.status !== 'cancelled' && (
            <div className="gigs-item-offline">
              <OfflineButton kind="gig" bandId={id} id={gig.id} name={gig.title} version={JSON.stringify(gig)} />
            </div>
          )}
        </div>
        {gigActions(gig)}
      </div>
    );
  };

  const songLinkState = { backTo: pathname, backLabel: tour ? tour.name : t('gigs.gigs'), bandId: id };

  /** The gig's song lists and songs, linked; shared by show and rehearsal cards. */
  const renderMusic = (gig: Gig) => {
    const lists = (gig.songListIds ?? []).flatMap((listId) => {
      const name = nameOf(listId);
      return name ? [{ id: listId, name }] : [];
    });
    const gigSongs = (gig.songIds ?? []).flatMap((songId) => songById.get(songId) ?? []);
    if (lists.length === 0 && gigSongs.length === 0) return null;
    return (
      <>
        {lists.length > 0 && (
          <p className="gigs-item-line">
            {t('gigs.songLists')}:{' '}
            {lists.map((list, i) => (
              <span key={list.id}>
                {i > 0 && ', '}
                <Link to={`/bands/${id}/songlists/${list.id}`}>{list.name}</Link>
              </span>
            ))}
          </p>
        )}
        {gigSongs.length > 0 && (
          <div className="gigs-rehearsal-songs">
            <span className="gigs-rehearsal-songs-label">
              <Music size={13} /> {isRehearsal(gig) ? t('gigs.songsToWorkOn') : t('gigs.songs')}
            </span>
            <ol>
              {gigSongs.map((song) => (
                <li key={song.id}>
                  <Link to={`/songs/${song.id}`} state={songLinkState}>{song.title}</Link>
                </li>
              ))}
            </ol>
          </div>
        )}
      </>
    );
  };

  const renderRehearsalCard = (gig: Gig) => {
    const setlistName = nameOf(gig.setlistId);
    const tourName = tourId ? null : nameOf(gig.tourId);
    const times = gig.endsAt
      ? t('gigs.timeRange', { start: formatTime(gig.startsAt), end: formatTime(gig.endsAt) })
      : t('gigs.startsAt', { time: formatTime(gig.startsAt) });
    return (
      <div key={gig.id} className={`gigs-item gigs-item--rehearsal gigs-item--${gig.status}`}>
        <div className="gigs-item-main">
          <div className="gigs-item-date">
            {formatDate(gig.startsAt)}
            {tourName && <span className="gigs-item-tour"> · {tourName}</span>}
          </div>
          <h3 className="gigs-item-title">
            {gig.title}
            <span className="gigs-kind-badge">{t('gigs.rehearsal')}</span>
            {gig.status !== 'confirmed' && <span className="gigs-status">{statusLabel(gig.status)}</span>}
          </h3>
          <p className="gigs-item-line">
            {times}
            {(gig.venue || gig.address) && (
              <>
                {' · '}
                <MapPin size={13} /> {[gig.venue, gig.address].filter(Boolean).join(', ')}
              </>
            )}
          </p>
          {setlistName && <p className="gigs-item-line">{t('gigs.setlist')}: {setlistName}</p>}
          {renderMusic(gig)}
          {gig.notes && <p className="gigs-item-notes">{gig.notes}</p>}
          {renderAvailability(gig)}
          {gig.status !== 'cancelled' && (
            <div className="gigs-item-offline">
              <OfflineButton kind="gig" bandId={id} id={gig.id} name={gig.title} version={JSON.stringify(gig)} />
            </div>
          )}
        </div>
        {gigActions(gig)}
      </div>
    );
  };

  /** Compact one-line row; click to expand the full card underneath. */
  const renderGigRow = (gig: Gig) => {
    const expanded = selectedId === gig.id;
    return (
      <li key={gig.id} className={`gigs-row gigs-row--${gig.status}${isRehearsal(gig) ? ' gigs-row--rehearsal' : ''}`}>
        <button
          type="button"
          className="gigs-row-main"
          aria-expanded={expanded}
          onClick={() => setSelectedId(expanded ? null : gig.id)}
        >
          <span className="gigs-row-date">{formatDate(gig.startsAt)}</span>
          <span className="gigs-row-title">
            {gig.title}
            {isRehearsal(gig) && <span className="gigs-kind-badge">{t('gigs.rehearsal')}</span>}
          </span>
          <span className="gigs-row-venue">{gig.venue ?? ''}</span>
          <span className="gigs-row-time">{formatTime(gig.startsAt)}</span>
          <span className="gigs-row-end">
            {gig.status !== 'confirmed' && <span className="gigs-status">{statusLabel(gig.status)}</span>}
            {offlineStatus(offline, offlineKey({ kind: 'gig', bandId: id, id: gig.id })).state === 'saved' && (
              <span className="gigs-row-offline" title={t('offline.saved')}>
                <CircleArrowDown size={16} role="img" aria-label={t('offline.saved')} />
              </span>
            )}
            {gig.status !== 'cancelled' && <AvailabilitySummary band={band} answers={availabilityByGig.get(gig.id) ?? []} />}
          </span>
        </button>
        {expanded && <div className="gigs-row-detail">{renderGigCard(gig)}</div>}
      </li>
    );
  };

  const attachmentSelect = (
    label: string,
    key: 'setlistId' | 'riderId' | 'pressKitId',
    options: { id: string; name: string }[],
  ) => (
    <label className="share-menu-field">
      <span>{label}</span>
      <select value={draft?.[key] ?? ''} onChange={(e) => set(key, e.target.value || undefined)}>
        <option value="">{t('gigs.none')}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
    </label>
  );

  const renderCollection = (items: Gig[]) =>
    view === 'cards' ? (
      <div className="gigs-cards">{items.map(renderGigCard)}</div>
    ) : (
      <ul className="gigs-list">{items.map(renderGigRow)}</ul>
    );

  const draftIsRehearsal = draft ? isRehearsal(draft) : false;
  const draftExists = draft ? gigs.some((g) => g.id === draft.id) : false;
  const formTitle = draftIsRehearsal
    ? (draftExists ? t('gigs.editRehearsal') : t('gigs.newRehearsal'))
    : (draftExists ? t('gigs.editGig') : t('gigs.newGig'));
  const draftSongIds = new Set(draft?.songIds ?? []);

  /** Picked items as a removable, ordered list, plus a select to add one more. Used for songs and song lists. */
  const renderMultiPicker = ({
    key,
    label,
    addLabel,
    emptyLabel,
    options,
    extra,
  }: {
    key: 'songIds' | 'songListIds';
    label: string;
    addLabel: string;
    emptyLabel: string;
    options: { id: string; name: string }[];
    extra?: React.ReactNode;
  }) => {
    if (!draft) return null;
    const picked = draft[key] ?? [];
    const byId = new Map(options.map((o) => [o.id, o]));
    const pickedItems = picked.flatMap((pickedId) => byId.get(pickedId) ?? []);
    const choices = options.filter((o) => !picked.includes(o.id));
    const labelId = `gigs-picker-${key}`;
    return (
      <div className="share-menu-field gigs-form-wide gigs-song-picker">
        <span id={labelId}>{label}</span>
        {pickedItems.length > 0 && (
          <ol className="gigs-song-picker-list" aria-labelledby={labelId}>
            {pickedItems.map((item) => (
              <li key={item.id}>
                <span>{item.name}</span>
                <button
                  type="button"
                  className="share-menu-input-action"
                  onClick={() => set(key, picked.filter((pid) => pid !== item.id))}
                  aria-label={t('gigs.removeItem', { name: item.name })}
                  title={t('gigs.removeItem', { name: item.name })}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="gigs-song-picker-add">
          <select
            value=""
            aria-label={addLabel}
            disabled={choices.length === 0}
            onChange={(e) => {
              if (e.target.value) set(key, [...picked, e.target.value]);
            }}
          >
            <option value="">{options.length === 0 ? emptyLabel : addLabel}</option>
            {choices.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
          {extra}
        </div>
      </div>
    );
  };
  // "Add the setlist's songs": the attached setlist's songs not already on the rehearsal.
  const draftSetlist = draft?.setlistId ? setlists.find((sl) => sl.id === draft.setlistId) : undefined;
  const setlistSongsToAdd = (draftSetlist?.songIds ?? []).filter((songId) => songById.has(songId) && !draftSongIds.has(songId));

  const webcalUrl = feed ? feed.feedUrl.replace(/^https?:/, 'webcal:') : null;
  const heading = tour ? tour.name : t('pageHeader.gigs');

  return (
    <section className="bands-page">
      <header className="bands-header page-header">
        <div className="page-header-main">
          {tour && renamingTour !== null ? (
            <input
              className="gigs-rename-input"
              value={renamingTour}
              onChange={(e) => setRenamingTour(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRenameTour();
                if (e.key === 'Escape') setRenamingTour(null);
              }}
              onBlur={() => void handleRenameTour()}
              aria-label={t('gigs.tourName')}
              autoFocus
            />
          ) : (
            <div className="song-list-title-row">
              <span className="page-header-icon" aria-hidden="true">{tour?.icon ?? <Calendar size={20} />}</span>
              <h1>{heading}</h1>
              {canEdit && tour && (
                <button
                  type="button"
                  className="title-rename-btn"
                  onClick={() => setRenamingTour(tour.name)}
                  aria-label={t('gigs.renameTour')}
                  title={t('gigs.renameTour')}
                >
                  <PenLine size={14} />
                </button>
              )}
            </div>
          )}
          <p className="page-header-subtitle">
            {tour
              ? t('gigs.tourIntro')
            : t('gigs.allIntro')}
          </p>
        </div>
        <div className="gigs-header-actions page-header-actions">
          {canEdit && !draft && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void openDraft(emptyDraft(tourId))}
            >
              <Plus size={15} aria-hidden="true" />
              <span className="btn-label">{t('gigs.newGig')}</span>
            </button>
          )}
          {!tourId && (
            <div className="share-menu" ref={feedMenuRef}>
              <button
                ref={feedButtonRef}
                type="button"
                className="btn btn--secondary"
                onClick={() => setShowFeed((v) => !v)}
                aria-haspopup="dialog"
                aria-expanded={showFeed}
                title={t('gigs.calendarFeed')}
              >
                <Rss size={15} aria-hidden="true" />
                <span className="btn-label">{t('pageHeader.calendarFeed')}</span>
              </button>
              {showFeed && (
                <div className="share-menu-panel" role="dialog" aria-label={t('gigs.calendarSubscription')} ref={feedPanelRef} tabIndex={-1}>
                  <span className="share-menu-title">{t('gigs.subscribeTitle')}</span>
                  {isDemoMode ? (
                    <p className="bands-status">
                      {t('gigs.demoFeedNote')}
                    </p>
                  ) : (
                    <>
                      <p className="bands-status">
                        {t('gigs.feedNote')}
                      </p>
                      {feed ? (
                        <>
                          <div className="share-menu-input-wrap">
                            <input type="text" readOnly value={feed.feedUrl} aria-label={t('gigs.feedLink')} onFocus={(e) => e.currentTarget.select()} />
                            <button type="button" className="share-menu-input-action" onClick={() => void copyFeedUrl()} aria-label={t('gigs.copyLink')} title={t('gigs.copyLink')}>
                              <Copy size={14} />
                            </button>
                          </div>
                          <div className="bands-delete-confirm-actions">
                            <a className="btn btn--primary" href={webcalUrl ?? undefined}>
                              <CalendarPlus size={14} /> {t('gigs.addToCalendar')}
                            </a>
                            <button
                              type="button"
                              className="btn btn--secondary"
                              disabled={feedBusy}
                              onClick={() => void runFeed(() => dataClient.calendarFeed.regenerate(id), t('gigs.newLinkCreated'))}
                            >
                              <RefreshCw size={14} /> {t('gigs.newLink')}
                            </button>
                            <button
                              type="button"
                              className="btn btn--secondary"
                              disabled={feedBusy}
                              onClick={() => void runFeed(async () => { await dataClient.calendarFeed.disable(id); return null; }, t('gigs.linkOff'))}
                            >
                              {t('gigs.turnOff')}
                            </button>
                          </div>
                        </>
                      ) : (
                        <div>
                          <button
                            type="button"
                            className="btn btn--primary"
                            disabled={feedBusy}
                            onClick={() => void runFeed(() => dataClient.calendarFeed.create(id))}
                          >
                            <CalendarPlus size={14} /> {t('gigs.createLink')}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <MoreMenu
            label={t('pageHeader.moreActions')}
            items={[
              canEdit && tour && {
                label: t('gigs.deleteTour'),
                icon: <Trash2 size={15} aria-hidden="true" />,
                danger: true,
                onSelect: () => void handleDeleteTour(),
              },
            ]}
          />
        </div>
      </header>

      <div className="gigs-toolbar">
        <div className="search-box gigs-search">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('gigs.searchPlaceholder')}
            aria-label={t('gigs.search')}
          />
          <SearchClearButton value={query} onClear={() => setQuery('')} />
        </div>
        <div className="view-toggle" role="group" aria-label={t('gigs.gigView')}>
          {VIEWS.map(({ mode, icon: Icon }) => (
            <button
              key={mode}
              type="button"
              className={`view-toggle-btn${view === mode ? ' active' : ''}`}
              aria-pressed={view === mode}
              onClick={() => changeView(mode)}
              title={t(`gigs.view.${mode}`)}
              aria-label={t(`gigs.view.${mode}`)}
            >
              <Icon size={14} />
            </button>
          ))}
        </div>
      </div>

      {draft && (
        <section key={draft.id} className="bands-panel gigs-form" aria-label={formTitle}>
          <h3>{formTitle}</h3>
          <div className="view-toggle gigs-kind-toggle" role="group" aria-label={t('gigs.fieldKind')}>
            {GIG_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`view-toggle-btn${(draft.kind ?? 'gig') === kind ? ' active' : ''}`}
                aria-pressed={(draft.kind ?? 'gig') === kind}
                onClick={() => set('kind', kind)}
              >
                {t(`gigs.kind.${kind}`)}
              </button>
            ))}
          </div>
          <div className="gigs-form-grid">
            <label className="share-menu-field gigs-form-wide">
              <span>{t('gigs.fieldTitle')}</span>
              <input
                ref={titleRef}
                type="text"
                value={draft.title}
                placeholder={draftIsRehearsal ? t('gigs.rehearsal') : undefined}
                onChange={(e) => set('title', e.target.value)}
                autoFocus
              />
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldTour')}</span>
              <select value={draft.tourId ?? ''} onChange={(e) => set('tourId', e.target.value || undefined)}>
                <option value="">{t('gigs.noTour')}</option>
                {tours.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldStatus')}</span>
              <select value={draft.status} onChange={(e) => set('status', e.target.value as GigStatus)}>
                {GIG_STATUSES.map((s) => (
                  <option key={s} value={s}>{statusLabel(s)}</option>
                ))}
              </select>
            </label>
            <label className="share-menu-field">
              <span>{draftIsRehearsal ? t('gigs.fieldPlace') : t('gigs.fieldVenue')}</span>
              <input type="text" value={draft.venue ?? ''} onChange={(e) => set('venue', e.target.value)} />
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldAddress')}</span>
              <input type="text" value={draft.address ?? ''} onChange={(e) => set('address', e.target.value)} />
            </label>
            {!draftIsRehearsal && (<>
            <label className="share-menu-field">
              <span>{t('gigs.fieldGetIn')}</span>
              <input
                type="datetime-local"
                value={toLocalInput(draft.getInAt)}
                onChange={(e) => set('getInAt', fromLocalInput(e.target.value))}
              />
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldSoundCheck')}</span>
              <input
                type="datetime-local"
                value={toLocalInput(draft.soundCheckAt)}
                onChange={(e) => set('soundCheckAt', fromLocalInput(e.target.value))}
              />
            </label>
            </>)}
            <label className="share-menu-field">
              <span>{draftIsRehearsal ? t('gigs.fieldStarts') : t('gigs.fieldOnStage')}</span>
              <input
                type="datetime-local"
                value={toLocalInput(draft.startsAt)}
                onChange={(e) => {
                  const next = fromLocalInput(e.target.value);
                  if (next) set('startsAt', next);
                }}
              />
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldEnds')}</span>
              <input
                type="datetime-local"
                value={toLocalInput(draft.endsAt)}
                onChange={(e) => set('endsAt', fromLocalInput(e.target.value))}
              />
            </label>
            {draftIsRehearsal ? (
              attachmentSelect(t('gigs.setlist'), 'setlistId', setlists)
            ) : (<>
            <label className="share-menu-field">
              <span>{t('gigs.fieldContactName')}</span>
              <input type="text" value={draft.contactName ?? ''} onChange={(e) => set('contactName', e.target.value)} />
            </label>
            <label className="share-menu-field">
              <span>{t('gigs.fieldContactPhone')}</span>
              <input type="tel" value={draft.contactPhone ?? ''} onChange={(e) => set('contactPhone', e.target.value)} />
            </label>
            <label className="share-menu-field gigs-form-wide">
              <span>{t('gigs.fieldContactEmail')}</span>
              <input type="email" value={draft.contactEmail ?? ''} onChange={(e) => set('contactEmail', e.target.value)} />
            </label>
            {attachmentSelect(t('gigs.setlist'), 'setlistId', setlists)}
            {attachmentSelect(t('gigs.technicalRider'), 'riderId', riders)}
            {attachmentSelect(t('gigs.pressKit'), 'pressKitId', pressKits)}
            </>)}
            {renderMultiPicker({
              key: 'songListIds',
              label: t('gigs.songLists'),
              addLabel: t('gigs.addSongList'),
              emptyLabel: t('gigs.noSongLists'),
              options: songLists.map((list) => ({ id: list.id, name: list.name })),
            })}
            {renderMultiPicker({
              key: 'songIds',
              label: draftIsRehearsal ? t('gigs.songsToWorkOn') : t('gigs.songs'),
              addLabel: t('gigs.addSong'),
              emptyLabel: t('gigs.noBandSongs'),
              options: bandSongs.map((song) => ({ id: song.id, name: song.artist ? `${song.title} — ${song.artist}` : song.title })),
              extra:
                setlistSongsToAdd.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => set('songIds', [...(draft.songIds ?? []), ...setlistSongsToAdd])}
                  >
                    {t('gigs.addSetlistSongs', { count: setlistSongsToAdd.length })}
                  </button>
                ) : null,
            })}
            <label className="share-menu-field gigs-form-wide">
              <span>{t('gigs.fieldNotes')}</span>
              <textarea rows={3} value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
            </label>
          </div>
          <div className="bands-delete-confirm-actions">
            <button type="button" className="btn btn--primary" disabled={saving} onClick={() => void handleSave()}>
              {saving ? t('common.saving') : draftIsRehearsal ? t('gigs.saveRehearsal') : t('gigs.saveGig')}
            </button>
            <button type="button" className="btn btn--secondary" disabled={saving} onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </section>
      )}

      {!loaded ? (
        <p className="bands-status">{t('gigs.loading')}</p>
      ) : view === 'calendar' ? (
        <section className="bands-panel">
          <GigsCalendar
            gigs={visibleGigs}
            month={month}
            onMonthChange={setMonth}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          {searching && (
            <p className="bands-status">
              {visibleGigs.length === 0
                ? t('gigs.noMatches')
                : t('gigs.matchingCount', { count: visibleGigs.length })}
            </p>
          )}
          {!searching && visibleGigs.length === 0 && (
            <p className="bands-status">{canEdit ? t('gigs.noGigsAdd') : t('gigs.noGigs')}</p>
          )}
          {selectedGig && renderGigCard(selectedGig)}
        </section>
      ) : (
        <>
          <section className="bands-panel">
            <h3>{t('gigs.upcoming')}</h3>
            {upcoming.length === 0 ? (
              <p className="bands-status">
                {searching
                  ? t('gigs.noUpcomingMatches')
                  : canEdit ? t('gigs.noUpcomingAdd') : t('gigs.noUpcoming')}
              </p>
            ) : (
              renderCollection(upcoming)
            )}
          </section>

          {past.length > 0 && (
            <section className="bands-panel gigs-archive" aria-label={t('gigs.archive')}>
              <button
                type="button"
                className="gigs-archive-toggle"
                aria-expanded={showPast || searching}
                disabled={searching}
                onClick={() => setShowPast((v) => !v)}
              >
                {showPast || searching ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <h3>{t('gigs.archive')}</h3>
                <span className="gigs-archive-count">{t('gigs.pastCount', { count: past.length })}</span>
              </button>
              {(showPast || searching) && renderCollection(past)}
            </section>
          )}
        </>
      )}
    </section>
  );
}
