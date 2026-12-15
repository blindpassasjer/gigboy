import i18n from '../i18n';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronUp,
  ChevronDown,
  RotateCcw,
  ListPlus,
  Wrench,
  SlidersHorizontal,
  FileDown,
  FileUp,
  SquarePen,
  PenLine,
  Trash2,
  Play,
  Mic,
  Paperclip,
  AudioLines,
  Metronome,
  Search,
  History,
  X,
} from 'lucide-react';
import toast from '../utils/anchoredToast';
import type { Song, LyricTextNote } from '../types';
import ChordDisplay, { type ChordOccurrence } from './ChordDisplay';
import ChordDiagram, { type DiagramInstrument } from './ChordDiagram';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';
import AddToMenu from './AddToMenu';
import VisualMetronome from './VisualMetronome';
import VisualTuner from './VisualTuner';
import { transposeChord, replaceChordOccurrence } from '../utils/chordParser';
import type { ChordNotation } from '../utils/chordParser';
import { readStoredString, writeStoredString } from '../lib/safeStorage';
import { useBands } from '../context/BandsContext';
import { useAuth } from '../context/AuthContext';
import { useSongHandNotes } from '../hooks/useSongHandNotes';
import { useSongRecordings } from '../hooks/useSongRecordings';
import { useSongAttachments } from '../hooks/useSongAttachments';
import { useSongTranspose } from '../hooks/useSongTranspose';
import { useBandChordVoicings } from '../hooks/useBandChordVoicings';
import SongHistoryPanel from './SongHistoryPanel';
import { buildSongSurfaceStyle } from '../utils/songColorStyles';
import { showConfirmToast, showPromptToast } from '../utils/toastDialogs';
import { getUserNoteColor } from '../lib/userColors';
import { extractPinnedLineIds } from '../lib/lineAnchor';
import { saveBlob } from '../lib/download';
import LyricHandNotesOverlay from './LyricHandNotesOverlay';
import SongTextNotesOverlay from './SongTextNotesOverlay';
import SongMediaPlayer from './SongMediaPlayer';
import SongRecorder from './SongRecorder';
import SongAttachments from './SongAttachments';
import ChordFinder from './ChordFinder';
import { parseSongMedia } from '../utils/songMedia';
import { parseImportedSongFile, SONG_TEXT_IMPORT_ACCEPT } from '../utils/songImport';
import { useTranslation } from 'react-i18next';

interface Props {
  song: Song;
  accentColor?: string;
  /** All songs are band-owned */
  bandId: string;
}

interface ActiveChord {
  chord: string;
  rect: DOMRect;
  element: HTMLElement;
  occurrence: ChordOccurrence;
}

type SongPageState = {
  backTo?: string;
  backLabel?: string;
  bandId?: string;
};

function notationStorageKey(songId: string): string {
  return `gigboy-song-notation-${songId}`;
}

// Drawing is gone; existing strokes render read-only, so nothing ever changes them.
const NOOP = () => {};

export default function SongView({ song, accentColor, bandId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const pageState = location.state as SongPageState | null;
  const [transpose, setTranspose] = useState(0);
  const [chordInstrument, setChordInstrument] = useState<DiagramInstrument>('guitar');
  const [chordNotation, setChordNotationState] = useState<ChordNotation>(
    () => (readStoredString(notationStorageKey(song.id)) as ChordNotation | null) ?? 'anglo',
  );
  const setChordNotation = useCallback((next: ChordNotation) => {
    setChordNotationState(next);
    writeStoredString(notationStorageKey(song.id), next);
  }, [song.id]);
  const [activeChord, setActiveChord] = useState<ActiveChord | null>(null);
  const [updatingFromFile, setUpdatingFromFile] = useState(false);
  const updateFromFileInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const {
    bands,
    bandSongListsByBandId,
    bandSetlistsByBandId,
    updateBandSong,
    refreshBandSongs,
    addSongToBandSongList,
    removeSongFromBandSongList,
    addSongToBandSetlist,
    removeSongFromBandSetlist,
    removeSongFromBandLibrary,
  } = useBands();
  const bandSongLists = bandSongListsByBandId[bandId] ?? [];
  const bandSetlists = bandSetlistsByBandId[bandId] ?? [];
  const { user } = useAuth();
  const availableBands = bands ?? [];

  const band = availableBands.find((b) => b.id === bandId) ?? null;
  const canEditBand = !user || !band ? true : band.memberRoles?.[user.id] !== 'viewer';

  const {
    myTranspose,
    seed: transposeSeed,
    pinForMe: pinTransposeForMe,
    clearMine: clearMyTransposePref,
  } = useSongTranspose({ bandId, songId: song.id, bandDefault: song.preferredTranspose });

  const chordVoicings = useBandChordVoicings(bandId, canEditBand);

  // Hand notes state
  const [showNotes, setShowNotes] = useState(false);
  const [showMetronome, setShowMetronome] = useState(false);
  const [showTuner, setShowTuner] = useState(false);
  const [showMediaPlayer, setShowMediaPlayer] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [showChordFinder, setShowChordFinder] = useState(false);
  const [autoPlayMediaOnOpen, setAutoPlayMediaOnOpen] = useState(false);
  const media = song.playbackUrl ? parseSongMedia(song.playbackUrl) : null;
  const canDeleteSong = true;
  const songPageState = pageState ?? {
    backTo: `/bands/${bandId}/library`,
    backLabel: t('songView.bandLibrary'),
    bandId,
  };

  const isBandOwner = Boolean(band && user && band.ownerId === user.id);

  const handNotes = useSongHandNotes({
    bandId,
    songId: song.id,
    user,
    enabled: Boolean(user && song.id),
    isOwner: isBandOwner,
  });

  const pinnedLineIds = useMemo(() => extractPinnedLineIds(handNotes.visibleNotes), [handNotes.visibleNotes]);

  const hasNotes = handNotes.notes.some((note) => note.strokes.length > 0 || (note.textNotes?.length ?? 0) > 0);

  const { recordings } = useSongRecordings({
    bandId,
    songId: user ? song.id : '',
  });
  const { attachments } = useSongAttachments({
    bandId,
    songId: user ? song.id : '',
  });
  const hasRecordings = recordings.length > 0;
  const hasAttachments = attachments.length > 0;

  const badgeCounts = useMemo(() => ({
    notes: handNotes.notes.filter((note) => note.strokes.length > 0 || (note.textNotes?.length ?? 0) > 0).length,
    attachments: attachments.length,
    recordings: recordings.length,
  }), [handNotes.notes, attachments.length, recordings.length]);

  const handleClearNotes = useCallback(async () => {
    await handNotes.clearMyNotes();
  }, [handNotes]);

  const handleDeleteNotesForAuthor = useCallback(async (authorUid: string, authorName: string) => {
    const confirmed = await showConfirmToast(i18n.t('songView.deleteAuthorNotesConfirm', { name: authorName }), {
      confirmLabel: i18n.t('common.delete'),
    });
    if (!confirmed) return;
    await handNotes.deleteNotesByAuthor(authorUid);
  }, [handNotes]);

  const handleToggleNotes = useCallback((next: boolean) => {
    setShowNotes(next);
  }, []);

  const handleTextNotesChange = useCallback((textNotes: LyricTextNote[]) => {
    void handNotes.saveMyTextNotes(textNotes);
  }, [handNotes]);

  // Track toolbar visibility to show floating tools when scrolled away
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setToolbarVisible(entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reset transient UI state when song changes
  useEffect(() => {
    setActiveChord(null);
    setShowMetronome(false);
    setShowTuner(false);
    setShowMediaPlayer(false);
    setShowRecorder(false);
    setAutoPlayMediaOnOpen(false);
    setShowNotes(false);
    setShowChordFinder(false);
    setShowHistory(false);
    setChordNotationState((readStoredString(notationStorageKey(song.id)) as ChordNotation | null) ?? 'anglo');
  }, [song.id]);

  // Set while the member is working the +/- controls, so the auto-save effect below only
  // persists deliberate adjustments and never the initial seed.
  const transposeInteractedRef = useRef(false);

  // Seed the live transpose from the member's saved override for this song (or the song's
  // stored fallback / original key). Also fires when they reset (clearMine bumps the token).
  useEffect(() => {
    transposeInteractedRef.current = false;
    setTranspose(transposeSeed.value);
  }, [transposeSeed]);

  // Transpose is per-member and sticky: whatever the member dials in is saved for them,
  // debounced so a run of +/- taps is one write. No explicit "save" button.
  useEffect(() => {
    if (!transposeInteractedRef.current) return;
    if (myTranspose === transpose) return;
    const id = setTimeout(() => { void pinTransposeForMe(transpose); }, 800);
    return () => clearTimeout(id);
  }, [transpose, myTranspose, pinTransposeForMe]);

  const adjustTranspose = useCallback((next: (t: number) => number) => {
    transposeInteractedRef.current = true;
    setTranspose(next);
  }, []);

  const handleChordClick = useCallback(
    (chord: string, rect: DOMRect, element: HTMLElement, occurrence: ChordOccurrence) => {
      setActiveChord(prev =>
        prev?.chord === chord && prev.element === element ? null : { chord, rect, element, occurrence }
      );
    },
    [],
  );

  const handleRenameChordOccurrence = useCallback(
    async (newChordName: string, frets: number[]) => {
      if (!activeChord || chordInstrument === 'piano') return;
      await chordVoicings.save(chordInstrument, newChordName, frets);
      const rawNewChord = transposeChord(newChordName, -transpose);
      const nextChordpro = replaceChordOccurrence(
        song.chordpro,
        activeChord.occurrence.sourceLine,
        activeChord.occurrence.occurrenceIndex,
        rawNewChord,
      );
      const err = await updateBandSong(bandId, {
        ...song,
        chordpro: nextChordpro,
        updatedAt: new Date().toISOString(),
      });
      if (err) {
        toast.error(i18n.t('songView.renameChordFailed', { error: err }));
        return;
      }
      setActiveChord(prev => (prev ? { ...prev, chord: newChordName } : prev));
    },
    [activeChord, chordInstrument, chordVoicings, transpose, song, bandId, updateBandSong],
  );

  // Keyed on the element, not the whole activeChord: its rect changes on every scroll and must not re-attach listeners.
  const activeChordElement = activeChord?.element ?? null;
  useEffect(() => {
    if (!activeChordElement) return;
    const el = activeChordElement;
    const update = () => setActiveChord(prev => prev ? { ...prev, rect: el.getBoundingClientRect() } : null);
    window.addEventListener('scroll', update, { passive: true, capture: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, [activeChordElement]);

  // Close the chord diagram when transpose changes so it can't show a stale chord name
  useEffect(() => {
    setActiveChord(null);
  }, [transpose]);

  async function handleRename() {
    const nextTitle = await showPromptToast(t('songView.renameSong'), {
      initialValue: song.title,
      confirmLabel: t('common.rename'),
    });
    if (nextTitle === null) return;
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === song.title) return;
    const nextSong = {
      ...song,
      title: trimmed,
      updatedAt: new Date().toISOString(),
    };
    const err = await updateBandSong(bandId, nextSong);
    if (err) {
      toast.error(t('songView.renameSongFailed', { error: err }));
    }
  }

  async function handleDelete() {
    if (!canDeleteSong) {
      toast.error(t('songView.onlyOwnerCanTrash'));
      return;
    }

    const confirmed = await showConfirmToast(t('songView.moveToTrashConfirm', { title: song.title }), {
      confirmLabel: t('common.moveToTrash'),
    });
    if (!confirmed) return;

    const error = await removeSongFromBandLibrary(bandId, song.id);
    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('songView.movedToTrash'));
    navigate(songPageState.backTo ?? `/bands/${bandId}/library`, { state: songPageState });
  }

  async function handleResetTranspose() {
    transposeInteractedRef.current = false;
    setTranspose(0);
    try {
      await clearMyTransposePref();
    } catch (err) {
      toast.error(t('songView.resetTransposeFailed', { error: err instanceof Error ? err.message : String(err) }));
    }
  }

  async function handleUpdateCapo(newCapo: number) {
    const nextSong: Song = {
      ...song,
      capo: newCapo,
      updatedAt: new Date().toISOString(),
    };
    const err = await updateBandSong(bandId, nextSong);
    if (err) toast.error(t('songView.updateCapoFailed', { error: err }));
  }

  async function handleUpdateFromFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;

    const confirmed = await showConfirmToast(
      t('songView.replaceFromFileConfirm', { title: song.title, file: file.name }),
      { confirmLabel: t('songView.update') },
    );
    if (!confirmed) {
      if (updateFromFileInputRef.current) {
        updateFromFileInputRef.current.value = '';
      }
      return;
    }

    setUpdatingFromFile(true);
    try {
      const imported = await parseImportedSongFile(file);
      const nextSong: Song = {
        ...song,
        title: imported.title || song.title,
        artist: imported.artist ?? song.artist,
        author: imported.author ?? song.author,
        language: imported.language ?? song.language,
        secondaryLanguages: imported.secondaryLanguages ?? song.secondaryLanguages,
        tags: imported.tags ?? song.tags,
        key: imported.key ?? song.key,
        capo: imported.capo ?? song.capo,
        tempo: imported.tempo ?? song.tempo,
        timeSignature: imported.timeSignature ?? song.timeSignature,
        chordpro: imported.chordpro,
        updatedAt: new Date().toISOString(),
      };

      const error = await updateBandSong(bandId, nextSong);

      if (error) {
        toast.error(t('songView.updateFromFileFailed', { error }));
        return;
      }

      if (imported.warnings.length > 0) {
        toast.success(t('songView.updatedFromFileWarnings', { file: file.name, count: imported.warnings.length }));
      } else {
        toast.success(t('songView.updatedFromFile', { file: file.name }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('songView.importFailed');
      toast.error(message);
    } finally {
      setUpdatingFromFile(false);
      if (updateFromFileInputRef.current) {
        updateFromFileInputRef.current.value = '';
      }
    }
  }

  function handleExport() {
    const lines: string[] = [];
    if (song.title) lines.push(`{title: ${song.title}}`);
    if (song.artist) lines.push(`{artist: ${song.artist}}`);
    if (song.author) lines.push(`{author: ${song.author}}`);
    if (song.key) lines.push(`{key: ${song.key}}`);
    if (typeof song.capo === 'number') lines.push(`{capo: ${song.capo}}`);
    if (typeof song.tempo === 'number') lines.push(`{tempo: ${song.tempo}}`);
    if (song.timeSignature) lines.push(`{time: ${song.timeSignature}}`);
    lines.push('');
    lines.push(song.chordpro);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'song';
    void saveBlob(blob, `${slug}.chordpro`);
  }

  const headerStyle = accentColor
    ? ({
      ...buildSongSurfaceStyle(accentColor),
      '--song-header-accent': accentColor,
    } as CSSProperties)
    : undefined;
  const canResetTranspose = transpose !== 0;

  return (
    <div className="song-view">
      <div className="song-view-header" style={headerStyle}>
        <div className="song-view-title-block">
          <div className="song-view-title-row">
            <h1 className="song-view-title">{song.title}</h1>
            <button
              className="song-action-btn song-action-btn--rename"
              onClick={handleRename}
              title={t('songView.renameTitle', { title: song.title })}
              aria-label={t('songView.renameTitle', { title: song.title })}
            >
              <PenLine size={14} />
            </button>
          </div>
          {song.artist && <p className="song-view-artist">{song.artist}</p>}
          {song.author && <p className="song-view-author">{song.author}</p>}
          <div className="song-view-badges">
            <LanguageBadge size="sm" code={song.language} />
            {song.secondaryLanguages?.map((l) => <LanguageBadge size="sm" key={l} code={l} />)}
            {song.tags?.map((t) => <span key={t} className="tag">{t}</span>)}
            <SongMetaBadges song={song} counts={badgeCounts} />
          </div>
        </div>

        <div className="song-view-toolbar" ref={toolbarRef}>
          <section className="song-toolbar-section song-toolbar-section--settings">
            <div className="song-toolbar-section-head">
              <h2 className="song-toolbar-section-title"><SlidersHorizontal size={14} /> {t('songView.settings')}</h2>
            </div>

            <div className="song-toolbar-row song-toolbar-row--controls">
              <div className="transpose-control song-toolbar-controls-group">
                <button
                  onClick={() => adjustTranspose((t) => t - 1)}
                  aria-label={t('songView.transposeDown')}
                  className="transpose-btn song-toolbar-tool-btn song-toolbar-setting-btn"
                >
                  <ChevronDown size={16} />
                </button>
                <span className="transpose-label song-toolbar-tool-btn song-toolbar-setting-label">
                  {song.key
                    ? transpose === 0
                      ? t('songView.keyOf', { key: song.key })
                      : t('songView.keyOf', { key: transposeChord(song.key.replace(/^H/i, 'B'), transpose) })
                    : transpose === 0
                      ? t('songView.originalKey')
                      : t('songView.semitones', { count: Math.abs(transpose), value: `${transpose > 0 ? '+' : ''}${transpose}` })}
                </span>
                <button
                  onClick={() => adjustTranspose((t) => t + 1)}
                  aria-label={t('songView.transposeUp')}
                  className="transpose-btn song-toolbar-tool-btn song-toolbar-setting-btn"
                >
                  <ChevronUp size={16} />
                </button>
                {canResetTranspose && (
                  <button
                    onClick={() => { void handleResetTranspose(); }}
                    aria-label={t('songView.resetToOriginalKey')}
                    className="transpose-btn transpose-btn--reset song-toolbar-tool-btn song-toolbar-setting-btn"
                    title={t('songView.resetToOriginalKey')}
                  >
                    <RotateCcw size={13} />
                  </button>
                )}
              </div>

              <div className="transpose-control song-toolbar-controls-group">
                <button
                  className="transpose-btn song-toolbar-tool-btn song-toolbar-setting-btn"
                  onClick={() => { void handleUpdateCapo(Math.max(0, (song.capo ?? 0) - 1)); }}
                  aria-label={t('songView.decreaseCapo')}
                >
                  −
                </button>
                <span className="transpose-label song-toolbar-tool-btn song-toolbar-setting-label">
                  {(song.capo ?? 0) === 0 ? t('songView.noCapo') : t('songView.capo', { capo: song.capo })}
                </span>
                <button
                  className="transpose-btn song-toolbar-tool-btn song-toolbar-setting-btn"
                  onClick={() => { void handleUpdateCapo(Math.min(12, (song.capo ?? 0) + 1)); }}
                  aria-label={t('songView.increaseCapo')}
                >
                  +
                </button>
              </div>

              <div className="instrument-toggle song-toolbar-controls-group">
                <button
                  className={`instrument-toggle-btn${chordInstrument === 'guitar' ? ' instrument-toggle-btn--active' : ''}`}
                  onClick={() => { setChordInstrument('guitar'); setActiveChord(null); }}
                >
                  {t('chords.guitar')}
                </button>
                <button
                  className={`instrument-toggle-btn${chordInstrument === 'ukulele' ? ' instrument-toggle-btn--active' : ''}`}
                  onClick={() => { setChordInstrument('ukulele'); setActiveChord(null); }}
                >
                  {t('chords.ukulele')}
                </button>
                <button
                  className={`instrument-toggle-btn${chordInstrument === 'piano' ? ' instrument-toggle-btn--active' : ''}`}
                  onClick={() => { setChordInstrument('piano'); setActiveChord(null); }}
                >
                  {t('chords.piano')}
                </button>
              </div>

              <div className="instrument-toggle song-toolbar-controls-group">
                <button
                  className={`instrument-toggle-btn${chordNotation === 'anglo' ? ' instrument-toggle-btn--active' : ''}`}
                  onClick={() => setChordNotation('anglo')}
                  aria-label={t('songView.useLetterNames')}
                >
                  C D E
                </button>
                <button
                  className={`instrument-toggle-btn${chordNotation === 'spanish' ? ' instrument-toggle-btn--active' : ''}`}
                  onClick={() => setChordNotation('spanish')}
                  aria-label={t('songView.useSolfegeNames')}
                >
                  Do Re Mi
                </button>
              </div>
            </div>


          </section>

          <section className="song-toolbar-section song-toolbar-section--tools">
            <div className="song-toolbar-section-head">
              <h2 className="song-toolbar-section-title"><Wrench size={14} /> {t('songView.tools')}</h2>
            </div>

            <div className="song-toolbar-row song-toolbar-row--tool-switches">
              <button
                type="button"
                className="song-toolbar-tool-btn song-toolbar-tool-btn--concert"
                onClick={() => navigate(`/songs/${song.id}/concert`, { state: { backTo: location.pathname, bandId } })}
                title={t('songView.openConcertMode')}
                aria-label={t('songView.openConcertMode')}
              >
                <Play size={14} />
                {t('songView.concert')}
              </button>

              <button
                type="button"
                className={`song-toolbar-tool-btn${showTuner ? ' song-toolbar-tool-btn--active' : ''}`}
                onClick={() => setShowTuner((prev) => !prev)}
                title={showTuner ? t('songView.hideTuner') : t('songView.showTuner')}
                aria-label={showTuner ? t('songView.hideTuner') : t('songView.showTuner')}
              >
                <AudioLines size={14} />
                {t('songView.tuner')}
              </button>

              <button
                type="button"
                className={`song-toolbar-tool-btn${showMetronome ? ' song-toolbar-tool-btn--active' : ''}`}
                onClick={() => setShowMetronome((prev) => !prev)}
                title={showMetronome ? t('songView.hideMetronome') : t('songView.showMetronome')}
                aria-label={showMetronome ? t('songView.hideMetronome') : t('songView.showMetronome')}
              >
                <Metronome size={14} />
                {t('songView.metronome')}
                {song.tempo ? (
                  <span
                    className="tempo-pulse-dot"
                    style={{ animationDuration: `${60000 / song.tempo}ms` }}
                    aria-hidden="true"
                  />
                ) : null}
              </button>

              {user && (
                <button
                  type="button"
                  className={`song-toolbar-tool-btn${showNotes ? ' song-toolbar-tool-btn--active' : ''}${hasNotes ? ' song-toolbar-tool-btn--has-content' : ''}`}
                  onClick={() => handleToggleNotes(!showNotes)}
                  title={showNotes ? t('songView.hideNotes') : t('songView.showNotes')}
                  aria-label={showNotes ? t('songView.hideNotes') : t('songView.showNotes')}
                >
                  <PenLine size={14} />
                  {t('songView.notesTitle')}
                </button>
              )}

              {media && (
                <button
                  type="button"
                  className={`song-toolbar-tool-btn${showMediaPlayer ? ' song-toolbar-tool-btn--active' : ''}`}
                  onClick={() => {
                    setShowMediaPlayer((prev) => {
                      const next = !prev;
                      if (next) {
                        setAutoPlayMediaOnOpen(true);
                      }
                      return next;
                    });
                  }}
                  title={showMediaPlayer ? t('songView.hidePlayback') : t('songView.openPlayback')}
                  aria-label={showMediaPlayer ? t('songView.hidePlayback') : t('songView.openPlayback')}
                >
                  <Play size={14} />
                  {t('songView.playback')}
                </button>
              )}

              {user && (
                <button
                  type="button"
                  className={`song-toolbar-tool-btn${showRecorder ? ' song-toolbar-tool-btn--active' : ''}${hasRecordings ? ' song-toolbar-tool-btn--has-content' : ''}`}
                  onClick={() => setShowRecorder((prev) => !prev)}
                  title={showRecorder ? t('songView.hideRecorder') : t('songView.showRecorder')}
                  aria-label={showRecorder ? t('songView.hideRecorder') : t('songView.showRecorder')}
                >
                  <Mic size={14} />
                  {t('songView.recorder')}
                </button>
              )}

              {user && (
                <button
                  type="button"
                  className={`song-toolbar-tool-btn${showAttachments ? ' song-toolbar-tool-btn--active' : ''}${hasAttachments ? ' song-toolbar-tool-btn--has-content' : ''}`}
                  onClick={() => setShowAttachments((prev) => !prev)}
                  title={showAttachments ? t('songView.hideAttachments') : t('songView.showAttachments')}
                  aria-label={showAttachments ? t('songView.hideAttachments') : t('songView.showAttachments')}
                >
                  <Paperclip size={14} />
                  {t('songView.attachments')}
                </button>
              )}

              <button
                type="button"
                className={`song-toolbar-tool-btn${showChordFinder ? ' song-toolbar-tool-btn--active' : ''}`}
                onClick={() => setShowChordFinder((prev) => !prev)}
                title={showChordFinder ? t('songView.hideChordFinder') : t('songView.showChordFinder')}
                aria-label={showChordFinder ? t('songView.hideChordFinder') : t('songView.showChordFinder')}
              >
                <Search size={14} />
                {t('songView.chordFinder')}
              </button>

            </div>

            {(showMetronome || showTuner || (media && showMediaPlayer && song.playbackUrl) || (user && showNotes) || (user && showRecorder) || (user && showAttachments) || showChordFinder || (user && showHistory)) && (
              <div className={`song-toolbar-tools-grid${!toolbarVisible ? ' song-toolbar-tools-grid--floating' : ''}`}>
                {showTuner && (
                  <div className="song-toolbar-tool-card">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <AudioLines size={13} />
                        {t('songView.tuner')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowTuner(false)} aria-label={t('songView.closeTuner')}><X size={14} /></button>
                    </div>
                    <VisualTuner className="song-view-tuner" />
                  </div>
                )}

                {showMetronome && (
                  <div className="song-toolbar-tool-card">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <Metronome size={13} />
                        {t('songView.metronome')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowMetronome(false)} aria-label={t('songView.closeMetronome')}><X size={14} /></button>
                    </div>
                    <VisualMetronome
                      tempo={song.tempo}
                      timeSignature={song.timeSignature}
                      className="song-view-metronome"
                    />
                  </div>
                )}

                {user && showNotes && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--notes">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">{t('songView.notesTitle')}</span>
                      <button className="floating-tool-close" onClick={() => handleToggleNotes(false)} aria-label={t('songView.closeNotes')}><X size={14} /></button>
                    </div>
                    <div className="song-notes-panel">
                      <span className="song-notes-hint">{t('songView.notesHint')}</span>

                      {handNotes.myStrokes.length > 0 && (
                        <button
                          className="notes-toolbar-btn notes-toolbar-btn--danger"
                          onClick={handleClearNotes}
                          title={t('songView.clearDrawingsTitle')}
                        >
                          {t('songView.clearDrawings')}
                        </button>
                      )}

                      {handNotes.authors.length > 0 && (
                        <div className="notes-author-filters">
                          {handNotes.authors.length > 1 && (
                            <button
                              className={`notes-author-chip${handNotes.visibleAuthorIds.length === handNotes.authors.length ? ' notes-author-chip--active' : ''}`}
                              onClick={handNotes.showAll}
                              title={t('songView.showAllNotes')}
                            >
                              {t('songView.all')}
                            </button>
                          )}
                          {handNotes.authors.map((author) => (
                            <span key={author.uid} className="notes-author-chip-group">
                              <button
                                className={`notes-author-chip${handNotes.visibleAuthorIds.includes(author.uid) ? ' notes-author-chip--on' : ''}`}
                                onClick={() => handNotes.toggleVisibleAuthor(author.uid)}
                                title={t('songView.toggleNotesBy', { name: author.name })}
                              >
                                {author.avatar ? (
                                  <span className="notes-author-chip-avatar">{author.avatar}</span>
                                ) : (
                                  <span className="notes-author-chip-initials">
                                    {author.name.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                                {author.uid === user.id ? t('songView.me') : author.name}
                              </button>
                              {isBandOwner && author.uid !== user.id && (
                                <button
                                  className="notes-author-chip-delete"
                                  onClick={() => handleDeleteNotesForAuthor(author.uid, author.name)}
                                  title={t('songView.deleteNotesBy', { name: author.name })}
                                  aria-label={t('songView.deleteNotesBy', { name: author.name })}
                                >
                                  <X size={10} />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}

                      {handNotes.saveState === 'saving' && (
                        <span className="notes-save-status notes-save-status--saving">{t('common.saving')}</span>
                      )}
                      {handNotes.saveState === 'saved' && (
                        <span className="notes-save-status notes-save-status--saved">{t('songView.saved')}</span>
                      )}
                      {handNotes.saveState === 'error' && (
                        <span className="notes-save-status notes-save-status--error">{t('songView.saveFailed')}</span>
                      )}
                    </div>
                  </div>
                )}

                {media && showMediaPlayer && song.playbackUrl && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--media">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">{t('songView.playback')}</span>
                      <button className="floating-tool-close" onClick={() => setShowMediaPlayer(false)} aria-label={t('songView.closePlayback')}><X size={14} /></button>
                    </div>
                    <SongMediaPlayer
                      mediaUrl={song.playbackUrl}
                      autoPlay={autoPlayMediaOnOpen}
                      onAutoPlayHandled={() => setAutoPlayMediaOnOpen(false)}
                    />
                  </div>
                )}

                {user && showRecorder && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--recorder">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">{t('songView.recorder')}</span>
                      <button className="floating-tool-close" onClick={() => setShowRecorder(false)} aria-label={t('songView.closeRecorder')}><X size={14} /></button>
                    </div>
                    <SongRecorder song={song} user={user} bandId={bandId} />
                  </div>
                )}

                {user && showAttachments && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--attachments">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">{t('songView.attachments')}</span>
                      <button className="floating-tool-close" onClick={() => setShowAttachments(false)} aria-label={t('songView.closeAttachments')}><X size={14} /></button>
                    </div>
                    <SongAttachments song={song} user={user} bandId={bandId} />
                  </div>
                )}

                {showChordFinder && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--chord-finder">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <Search size={13} />
                        {t('songView.chordFinder')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowChordFinder(false)} aria-label={t('songView.closeChordFinder')}><X size={14} /></button>
                    </div>
                    <ChordFinder />
                  </div>
                )}

                {user && showHistory && (
                  <div className="song-toolbar-tool-card song-toolbar-tool-card--history">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <History size={13} />
                        {t('songView.editHistory')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowHistory(false)} aria-label={t('songView.closeEditHistory')}><X size={14} /></button>
                    </div>
                    <SongHistoryPanel
                      bandId={bandId}
                      song={song}
                      canRestore={canEditBand}
                      onRestored={() => { void refreshBandSongs(bandId); }}
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="song-toolbar-row song-toolbar-row--actions">
            <div className="song-actions">
              <AddToMenu
                label={t('songView.addTo')}
                title={t('songView.addToTitle')}
                icon={<ListPlus size={15} />}
                songId={song.id}
                sections={[
                  {
                    title: t('songView.songlists'),
                    emptyText: t('songView.noSonglists'),
                    lists: bandSongLists,
                    onAdd: (listId, songId) => addSongToBandSongList(bandId, listId, songId),
                    onRemove: (listId, songId) => removeSongFromBandSongList(bandId, listId, songId),
                  },
                  {
                    title: t('songView.setlists'),
                    emptyText: t('songView.noSetlists'),
                    lists: bandSetlists,
                    onAdd: (listId, songId) => addSongToBandSetlist(bandId, listId, songId),
                    onRemove: (listId, songId) => removeSongFromBandSetlist(bandId, listId, songId),
                  },
                ]}
              />

              <button
                className="song-action-btn song-action-btn--import song-action-btn--labeled"
                onClick={() => updateFromFileInputRef.current?.click()}
                title={t('songView.updateFromFileTitle', { title: song.title })}
                aria-label={t('songView.updateFromFileTitle', { title: song.title })}
                disabled={updatingFromFile}
              >
                <FileUp size={14} />
                <span className="song-action-label">{updatingFromFile ? t('songView.updating') : t('songView.updateFromFile')}</span>
              </button>

              <button
                className="song-action-btn song-action-btn--labeled song-action-btn--download"
                onClick={handleExport}
                title={t('songView.downloadTitle', { title: song.title })}
                aria-label={t('songView.downloadTitle', { title: song.title })}
              >
                <FileDown size={14} />
                <span className="song-action-label">{t('songView.download')}</span>
              </button>
              <input
                ref={updateFromFileInputRef}
                type="file"
                accept={SONG_TEXT_IMPORT_ACCEPT}
                onChange={(event) => {
                  void handleUpdateFromFile(event.target.files);
                }}
                style={{ display: 'none' }}
              />

              {user && (
                <button
                  className={`song-action-btn song-action-btn--labeled song-action-btn--history${showHistory ? ' song-action-btn--active' : ''}`}
                  onClick={() => setShowHistory((prev) => !prev)}
                  title={showHistory ? t('songView.hideEditHistory') : t('songView.showEditHistory')}
                  aria-label={showHistory ? t('songView.hideEditHistory') : t('songView.showEditHistory')}
                  aria-pressed={showHistory}
                >
                  <History size={14} />
                  <span className="song-action-label">{t('songView.history')}</span>
                </button>
              )}

              <button
                className="song-action-btn song-action-btn--edit song-action-btn--labeled"
                onClick={() => navigate(`/songs/${song.id}/edit`, songPageState ? { state: songPageState } : undefined)}
                title={t('songList.editSong', { title: song.title })}
                aria-label={t('songList.editSong', { title: song.title })}
              >
                <SquarePen size={14} />
                <span className="song-action-label">{t('common.edit')}</span>
              </button>
              {canDeleteSong ? (
                <button
                  className="song-action-btn song-action-btn--delete song-action-btn--labeled"
                  onClick={handleDelete}
                  title={t('songList.deleteSong', { title: song.title })}
                  aria-label={t('songList.deleteSong', { title: song.title })}
                >
                  <Trash2 size={14} />
                  <span className="song-action-label">{t('common.delete')}</span>
                </button>
              ) : null}
            </div>
          </div>

        </div>
      </div>

      <div className="song-view-body">
        <div className="song-notes-stage">
          <ChordDisplay
            chordpro={song.chordpro}
            transpose={transpose}
            notation={chordNotation}
            timeSignature={song.timeSignature}
            instrument={chordInstrument}
            onChordClick={!showNotes ? handleChordClick : undefined}
            pinnedLineIds={pinnedLineIds}
          />
          <LyricHandNotesOverlay
            visible={showNotes}
            drawEnabled={false}
            notes={handNotes.visibleNotes}
            myStrokes={handNotes.myStrokes}
            onMyStrokesChange={NOOP}
          />
          {user && (
            <SongTextNotesOverlay
              visible={showNotes}
              typeEnabled={showNotes}
              notes={handNotes.visibleNotes}
              myTextNotes={handNotes.myTextNotes}
              myAuthorUid={user.id}
              myNotesVisible={handNotes.visibleNotes.some((n) => n.authorUid === user.id)}
              noteColor={getUserNoteColor(user.id)}
              onMyTextNotesChange={handleTextNotesChange}
            />
          )}
        </div>
      </div>

      {activeChord && (
        <ChordDiagram
          chord={activeChord.chord}
          instrument={chordInstrument}
          anchorRect={activeChord.rect}
          notation={chordNotation}
          onClose={() => setActiveChord(null)}
          voicingOverride={
            chordInstrument === 'piano'
              ? undefined
              : chordVoicings.overrideFor(chordInstrument, activeChord.chord)
          }
          canEditVoicing={chordInstrument !== 'piano' && chordVoicings.canEdit}
          onSaveVoicing={
            chordInstrument === 'piano'
              ? undefined
              : (frets) => chordVoicings.save(chordInstrument, activeChord.chord, frets)
          }
          onResetVoicing={
            chordInstrument === 'piano'
              ? undefined
              : () => chordVoicings.remove(chordInstrument, activeChord.chord)
          }
          onRenameOccurrence={chordInstrument === 'piano' ? undefined : handleRenameChordOccurrence}
        />
      )}

    </div>
  );
}
