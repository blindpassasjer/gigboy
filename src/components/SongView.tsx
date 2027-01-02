import i18n from '../i18n';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  RotateCcw,
  ListPlus,
  Headphones,
  SlidersHorizontal,
  FileDown,
  FileUp,
  SquarePen,
  PenLine,
  Trash2,
  Play,
  Mic,
  Paperclip,
  Metronome,
  History,
  Music,
  X,
} from 'lucide-react';
import MoreMenu from './ui/MoreMenu';
import toast from '../utils/anchoredToast';
import type { Song, LyricTextNote } from '../types';
import ChordDisplay, { type ChordOccurrence } from './ChordDisplay';
import ChordDiagram, { type DiagramInstrument } from './ChordDiagram';
import { chordDiagramInstrument, chordNotationPreference, instrumentKeyOption } from '../lib/userPreferences';
import LanguageBadge from './LanguageBadge';
import SongMetaBadges from './SongMetaBadges';
import AddToMenu from './AddToMenu';
import VisualMetronome from './VisualMetronome';
import VisualTuner from './VisualTuner';
import ChordIcon from './ChordIcon';
import TuningFork from './TuningForkIcon';
import { transposeChord, transposeKey, replaceChordOccurrence } from '../utils/chordParser';
import type { ChordNotation } from '../utils/chordParser';
import { useBands } from '../context/BandsContext';
import { useAuth } from '../context/AuthContext';
import { useSongHandNotes } from '../hooks/useSongHandNotes';
import { useSongRecordings } from '../hooks/useSongRecordings';
import { useSongAttachments } from '../hooks/useSongAttachments';
import { useMyCapo } from '../hooks/useMyCapo';
import { capoMovesSong, NO_CAPO, setCapoMovesSong, stepCapo, type CapoChange } from '../utils/capo';
import { useBandChordVoicings } from '../hooks/useBandChordVoicings';
import SongHistoryPanel from './SongHistoryPanel';
import { buildSongSurfaceStyle } from '../utils/songColorStyles';
import { showConfirmToast, showPromptToast } from '../utils/toastDialogs';
import { getUserNoteColor } from '../lib/userColors';
import { extractPinnedLineIds } from '../lib/lineAnchor';
import { saveBlob } from '../lib/download';
import SongTextNotesOverlay from './SongTextNotesOverlay';
import SongMediaPlayer from './SongMediaPlayer';
import SongRecorder from './SongRecorder';
import SongAttachments from './SongAttachments';
import ChordFinder from './ChordFinder';
import { parseSongMedia } from '../utils/songMedia';
import { parseImportedSongFile, SONG_TEXT_IMPORT_ACCEPT } from '../utils/songImport';
import { useTranslation } from 'react-i18next';
import TempoPulse from './TempoPulse';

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
  /** Set when the song was opened from a setlist: Concert starts that setlist from this song. */
  setlistConcertRoute?: string;
};

export default function SongView({ song, accentColor, bandId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const pageState = location.state as SongPageState | null;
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
    saveBandSongTranspose,
    refreshBandSongs,
    addSongToBandSongList,
    removeSongFromBandSongList,
    addSongToBandSetlist,
    removeSongFromBandSetlist,
    removeSongFromBandLibrary,
  } = useBands();
  const bandSongLists = bandSongListsByBandId[bandId] ?? [];
  const bandSetlists = bandSetlistsByBandId[bandId] ?? [];
  const { user, updatePreferences } = useAuth();
  // Personal: bandmates play different instruments, so it's a profile preference. Null = none.
  const chordInstrument: DiagramInstrument | null = chordDiagramInstrument(user?.preferences);
  const chordNotation: ChordNotation = chordNotationPreference(user?.preferences);
  const availableBands = bands ?? [];

  const band = availableBands.find((b) => b.id === bandId) ?? null;
  const canEditBand = !user || !band ? true : band.memberRoles?.[user.id] !== 'viewer';

  // The key is the band's: moving it here moves it for everyone. The capo is this member's
  // own. It takes the key along, or turns the chords into the shapes they play above it.
  const transpose = song.preferredTranspose ?? 0;
  const [myCapo, saveCapo] = useMyCapo(bandId, song.id);
  const capo = myCapo.fret;
  const capoMoves = canEditBand && capoMovesSong(myCapo, transpose);
  const capoDown = stepCapo(myCapo, transpose, -1, canEditBand);
  const capoUp = stepCapo(myCapo, transpose, 1, canEditBand);
  const capoMovesToggled = setCapoMovesSong(myCapo, transpose, !capoMoves);
  // A horn player has no capo: their instrument's key moves the chords instead, the other way.
  const instrumentKey = instrumentKeyOption(user?.preferences);
  // The checkbox moves the chords at once; the account is saved behind it.
  const [savingReading, setSavingReading] = useState<boolean | null>(null);
  const reading = savingReading ?? user?.preferences?.showInstrumentKey !== false;
  const chordCapo = instrumentKey.reads > 0 ? (reading ? -instrumentKey.reads : 0) : capo;
  async function setTranspose(next: number) {
    const err = await saveBandSongTranspose(bandId, song.id, next);
    if (err) toast.error(t('songView.updateKeyFailed', { error: err }));
  }
  async function setReading(next: boolean) {
    setSavingReading(next);
    const err = await updatePreferences({ showInstrumentKey: next });
    setSavingReading(null);
    if (err) toast.error(err);
  }

  async function changeCapo(next: CapoChange | null) {
    if (!next) return;
    const savingKey = next.transpose === transpose ? null : setTranspose(next.transpose);
    const err = await saveCapo(next.capo);
    if (err) toast.error(t('songView.updateCapoFailed', { error: err }));
    await savingKey;
  }

  function resetKey() {
    // A capo that moved the song comes off with it, so the chart is the original again.
    if (canEditBand && capo > 0 && (capoMoves || myCapo.movesSong)) void changeCapo({ capo: NO_CAPO, transpose: 0 });
    else void setTranspose(0);
  }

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

  // Your own notes always show on the sheet. Opening the Notes panel switches to the
  // panel's author selection (and makes your notes editable).
  const displayedNotes = useMemo(
    () => (showNotes
      ? handNotes.visibleNotes
      : handNotes.visibleNotes.filter((note) => note.authorUid === user?.id)),
    [showNotes, handNotes.visibleNotes, user?.id],
  );
  const myNotesDisplayed = Boolean(user && displayedNotes.some((note) => note.authorUid === user.id));

  const pinnedLineIds = useMemo(() => extractPinnedLineIds(displayedNotes), [displayedNotes]);

  const hasNotes = handNotes.notes.some((note) => (note.textNotes?.length ?? 0) > 0);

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
    notes: handNotes.notes.filter((note) => (note.textNotes?.length ?? 0) > 0).length,
    attachments: attachments.length,
    recordings: recordings.length,
  }), [handNotes.notes, attachments.length, recordings.length]);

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
  }, [song.id]);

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
      if (!activeChord || !chordInstrument || chordInstrument === 'piano') return;
      await chordVoicings.save(chordInstrument, newChordName, frets);
      const rawNewChord = transposeChord(newChordName, chordCapo - transpose);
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
    [activeChord, chordInstrument, chordVoicings, transpose, chordCapo, song, bandId, updateBandSong],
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

  // Close the chord diagram when the key or capo changes so it can't show a stale chord name
  useEffect(() => {
    setActiveChord(null);
  }, [transpose, chordCapo]);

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
        composer: imported.composer ?? song.composer,
        lyricist: imported.lyricist ?? song.lyricist,
        language: imported.language ?? song.language,
        secondaryLanguages: imported.secondaryLanguages ?? song.secondaryLanguages,
        tags: imported.tags ?? song.tags,
        key: imported.key ?? song.key,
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
    if (song.composer) lines.push(`{composer: ${song.composer}}`);
    if (song.lyricist) lines.push(`{lyricist: ${song.lyricist}}`);
    if (song.key) lines.push(`{key: ${song.key}}`);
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
  const canResetTranspose = canEditBand && transpose !== 0;

  return (
    <div className="song-view">
      <div className="song-view-header" style={headerStyle}>
        <div className="song-view-heading">
        <div className="song-view-title-block">
          <div className="song-view-title-row">
            <span className="page-header-icon" aria-hidden="true"><Music size={20} /></span>
            <h1 className="song-view-title">{song.title}</h1>
            <button
              type="button"
              className="page-header-rename"
              onClick={handleRename}
              title={t('songView.renameTitle', { title: song.title })}
              aria-label={t('songView.renameTitle', { title: song.title })}
            >
              <PenLine size={14} />
            </button>
          </div>
          {song.artist && <p className="song-view-artist">{song.artist}</p>}
          {(song.composer || song.lyricist) && (
            <p className="song-view-author">
              {song.composer === song.lyricist
                ? song.composer
                : [
                    song.composer && t('songView.musicBy', { name: song.composer }),
                    song.lyricist && t('songView.lyricsBy', { name: song.lyricist }),
                  ].filter(Boolean).join(' · ')}
            </p>
          )}
          <div className="song-view-badges">
            <LanguageBadge size="sm" code={song.language} />
            {song.secondaryLanguages?.map((l) => <LanguageBadge size="sm" key={l} code={l} />)}
            {song.tags?.map((t) => <span key={t} className="tag">{t}</span>)}
            <SongMetaBadges song={song} counts={badgeCounts} showTime />
          </div>
        </div>

          <div className="page-header-actions song-view-heading-actions">
              <AddToMenu
                label={t('songView.addTo')}
                title={t('songView.addToTitle')}
                icon={<ListPlus size={15} aria-hidden="true" />}
                buttonClassName="btn btn--secondary"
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
                type="button"
                className="btn btn--secondary"
                onClick={() => navigate(`/songs/${song.id}/edit`, songPageState ? { state: songPageState } : undefined)}
                title={t('songList.editSong', { title: song.title })}
                aria-label={t('songList.editSong', { title: song.title })}
              >
                <SquarePen size={15} aria-hidden="true" />
                <span className="btn-label">{t('common.edit')}</span>
              </button>
              <MoreMenu
                label={t('pageHeader.moreActions')}
                items={[
                  {
                    label: updatingFromFile ? t('songView.updating') : t('songView.updateFromFile'),
                    icon: <FileUp size={15} aria-hidden="true" />,
                    onSelect: () => updateFromFileInputRef.current?.click(),
                    disabled: updatingFromFile,
                  },
                  {
                    label: t('songView.download'),
                    icon: <FileDown size={15} aria-hidden="true" />,
                    onSelect: handleExport,
                  },
                  Boolean(user) && {
                    label: showHistory ? t('songView.hideEditHistory') : t('songView.history'),
                    icon: <History size={15} aria-hidden="true" />,
                    onSelect: () => setShowHistory((prev) => !prev),
                  },
                  canDeleteSong && {
                    label: t('pageHeader.deleteSong'),
                    icon: <Trash2 size={15} aria-hidden="true" />,
                    danger: true,
                    onSelect: handleDelete,
                  },
                ]}
              />
              <input
                ref={updateFromFileInputRef}
                type="file"
                accept={SONG_TEXT_IMPORT_ACCEPT}
                onChange={(event) => {
                  void handleUpdateFromFile(event.target.files);
                }}
                style={{ display: 'none' }}
              />
          </div>
        </div>

        <div className="song-view-toolbar" ref={toolbarRef}>
          <section className="song-toolbar-section song-toolbar-section--tools">
            <div className="song-toolbar-section-head">
              <h2 className="song-toolbar-section-title"><SlidersHorizontal size={14} /> {t('songView.settingsAndTools')}</h2>
            </div>

            {/* One row: key and capo steppers, then the tools as square icon buttons, then
                Concert. Every control has its name in a caption underneath. */}
            <div className="song-tools-row">
              <div className="song-tools-steppers">
                <div className="song-tool song-tool--stepper">
                  <div className={`key-stepper${transpose !== 0 ? ' key-stepper--changed' : ''}`} role="group" aria-label={t('songView.keyCaption')}>
                    <button
                      type="button"
                      onClick={() => { void setTranspose(transpose - 1); }}
                      disabled={!canEditBand || transpose <= -11}
                      aria-label={t('songForm.transposeDown')}
                      title={t('songForm.transposeDown')}
                      className="key-stepper-btn"
                    >
                      −
                    </button>
                    <span className="key-stepper-value" aria-live="polite">
                      <b>
                        {song.key
                          ? transposeChord(song.key.replace(/^H/i, 'B'), transpose)
                          : transpose === 0 ? '0' : `${transpose > 0 ? '+' : '−'}${Math.abs(transpose)}`}
                        {song.key && transpose !== 0 && (
                          <i>{`${transpose > 0 ? '+' : '−'}${Math.abs(transpose)}`}</i>
                        )}
                      </b>
                    </span>
                    <button
                      type="button"
                      onClick={() => { void setTranspose(transpose + 1); }}
                      disabled={!canEditBand || transpose >= 11}
                      aria-label={t('songForm.transposeUp')}
                      title={t('songForm.transposeUp')}
                      className="key-stepper-btn"
                    >
                      +
                    </button>
                  </div>
                  {/* Once the key is moved, its caption becomes the way back to the original. */}
                  {canResetTranspose ? (
                    <button
                      type="button"
                      onClick={resetKey}
                      aria-label={t('songView.resetToOriginalKey')}
                      title={t('songView.resetToOriginalKey')}
                      className="song-tool-caption key-stepper-reset"
                    >
                      <RotateCcw size={11} />
                      {song.key ? t('songView.originalShortKey', { key: song.key }) : t('songView.originalShort')}
                    </button>
                  ) : (
                    <span className="song-tool-caption">{t('songView.keyCaption')}</span>
                  )}
                </div>

                {instrumentKey.reads > 0 ? (
                  <div className="song-tool song-tool--stepper">
                    <label
                      className={`key-stepper key-stepper--readout${reading ? '' : ' key-stepper--off'}`}
                      title={t('songView.youReadHint', { key: instrumentKey.label })}
                    >
                      <input
                        type="checkbox"
                        checked={reading}
                        disabled={savingReading !== null}
                        onChange={(e) => { void setReading(e.target.checked); }}
                        aria-label={t('songView.youReadCaption', { key: instrumentKey.label })}
                      />
                      <b>
                        {!reading
                          ? t('songView.capoOff')
                          : song.key ? transposeKey(song.key, transpose + instrumentKey.reads) : `+${instrumentKey.reads}`}
                      </b>
                    </label>
                    <span className="song-tool-caption">{t('songView.youReadCaption', { key: instrumentKey.label })}</span>
                  </div>
                ) : (
                  <div className="song-tool song-tool--stepper">
                    <div className={`key-stepper${capo > 0 ? ' key-stepper--changed' : ''}`} role="group" aria-label={t('songView.myCapoCaption')}>
                      <button
                        type="button"
                        className="key-stepper-btn"
                        onClick={() => { void changeCapo(capoDown); }}
                        disabled={!capoDown}
                        aria-label={t('songView.decreaseCapo')}
                        title={t('songView.decreaseCapo')}
                      >
                        −
                      </button>
                      <span className="key-stepper-value" aria-live="polite">
                        <b>{capo === 0 ? t('songView.capoOff') : capo}</b>
                      </span>
                      <button
                        type="button"
                        className="key-stepper-btn"
                        onClick={() => { void changeCapo(capoUp); }}
                        disabled={!capoUp}
                        aria-label={t('songView.increaseCapo')}
                        title={t('songView.increaseCapo')}
                      >
                        +
                      </button>
                    </div>
                    <span className="song-tool-caption">{t('songView.myCapoCaption')}</span>
                  </div>
                )}
                {canEditBand && instrumentKey.reads === 0 && (
                  <label className="toggle-label song-tools-capo-moves" title={t('songView.capoMovesSongHint')}>
                    <input
                      type="checkbox"
                      checked={capoMoves}
                      disabled={!capoMovesToggled}
                      onChange={() => { void changeCapo(capoMovesToggled); }}
                    />
                    {t('songView.capoMovesSong')}
                  </label>
                )}
              </div>

              <span className="song-tools-divider" aria-hidden="true" />

              <div className="song-tools-icons">
                <ToolButton
                  icon={<TuningFork size={20} />}
                  label={t('songView.tunerCaption')}
                  active={showTuner}
                  onClick={() => setShowTuner((prev) => !prev)}
                  ariaLabel={showTuner ? t('songView.hideTuner') : t('songView.showTuner')}
                />

                <ToolButton
                  icon={<Metronome size={20} />}
                  label={t('songView.tempo')}
                  active={showMetronome}
                  onClick={() => setShowMetronome((prev) => !prev)}
                  ariaLabel={showMetronome ? t('songView.hideTempo') : t('songView.showTempo')}
                  extra={song.tempo ? <span className="song-tool-pulse"><TempoPulse bpm={song.tempo} timeSignature={song.timeSignature} /></span> : null}
                />

                {user && (
                  <ToolButton
                    icon={<PenLine size={20} />}
                    label={t('songView.notesTitle')}
                    active={showNotes}
                    hasContent={hasNotes}
                    onClick={() => handleToggleNotes(!showNotes)}
                    ariaLabel={showNotes ? t('songView.hideNotes') : t('songView.showNotes')}
                  />
                )}

                {media && (
                  <ToolButton
                    icon={<Headphones size={20} />}
                    label={t('songView.playback')}
                    active={showMediaPlayer}
                    onClick={() => {
                      setShowMediaPlayer((prev) => {
                        const next = !prev;
                        if (next) {
                          setAutoPlayMediaOnOpen(true);
                        }
                        return next;
                      });
                    }}
                    ariaLabel={showMediaPlayer ? t('songView.hidePlayback') : t('songView.openPlayback')}
                  />
                )}

                {user && (
                  <ToolButton
                    icon={<Mic size={20} />}
                    label={t('songView.recorderCaption')}
                    active={showRecorder}
                    hasContent={hasRecordings}
                    onClick={() => setShowRecorder((prev) => !prev)}
                    ariaLabel={showRecorder ? t('songView.hideRecorder') : t('songView.showRecorder')}
                  />
                )}

                {user && (
                  <ToolButton
                    icon={<Paperclip size={20} />}
                    label={t('songView.attachments')}
                    active={showAttachments}
                    hasContent={hasAttachments}
                    onClick={() => setShowAttachments((prev) => !prev)}
                    ariaLabel={showAttachments ? t('songView.hideAttachments') : t('songView.showAttachments')}
                  />
                )}

                <ToolButton
                  icon={<ChordIcon size={20} />}
                  label={t('songView.chordFinder')}
                  active={showChordFinder}
                  onClick={() => setShowChordFinder((prev) => !prev)}
                  ariaLabel={showChordFinder ? t('songView.hideChordFinder') : t('songView.showChordFinder')}
                />

              </div>

              {/* A filled square at the end of the row; a full-width bar on phones. */}
              <div className="song-tool song-tool--concert">
                <button
                  type="button"
                  className="song-tool-btn song-tool-btn--primary"
                  onClick={() => {
                    if (pageState?.setlistConcertRoute) {
                      navigate(pageState.setlistConcertRoute, {
                        state: { concertSongId: song.id, returnTo: { path: location.pathname, state: pageState } },
                      });
                    } else {
                      navigate(`/songs/${song.id}/concert`, { state: { backTo: location.pathname, bandId } });
                    }
                  }}
                  title={t('songView.openConcertMode')}
                  aria-label={t('songView.openConcertMode')}
                >
                  <Play size={20} fill="currentColor" />
                  <span className="song-tool-btn-label">{t('songView.concert')}</span>
                </button>
                <span className="song-tool-caption" aria-hidden="true">{t('songView.concert')}</span>
              </div>
            </div>

            {(showMetronome || showTuner || (media && showMediaPlayer && song.playbackUrl) || (user && showNotes) || (user && showRecorder) || (user && showAttachments) || showChordFinder || (user && showHistory)) && (
              <div className={`song-toolbar-tools-grid${!toolbarVisible ? ' song-toolbar-tools-grid--floating' : ''}`}>
                {showTuner && (
                  <div className="song-toolbar-tool-card">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <TuningFork size={13} />
                        {t('songView.tuner')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowTuner(false)} aria-label={t('songView.closeTuner')}><X size={14} /></button>
                    </div>
                    <VisualTuner className="song-view-tuner" autoStart />
                  </div>
                )}

                {showMetronome && (
                  <div className="song-toolbar-tool-card">
                    <div className="song-toolbar-tool-card-header">
                      <span className="song-toolbar-tool-card-title">
                        <Metronome size={13} />
                        {t('songView.tempo')}
                      </span>
                      <button className="floating-tool-close" onClick={() => setShowMetronome(false)} aria-label={t('songView.closeTempo')}><X size={14} /></button>
                    </div>
                    <VisualMetronome
                      tempo={song.tempo}
                      timeSignature={song.timeSignature}
                      feel={song.feel}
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
                    <SongRecorder key={song.id} song={song} user={user} bandId={bandId} />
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
                        <ChordIcon size={13} />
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

        </div>
      </div>

      <div className="song-view-body">
        <div className="song-notes-stage">
          <ChordDisplay
            chordpro={song.chordpro}
            transpose={transpose}
            capo={chordCapo}
            notation={chordNotation}
            timeSignature={song.timeSignature}
            instrument={chordInstrument ?? undefined}
            onChordClick={!showNotes && chordInstrument ? handleChordClick : undefined}
            pinnedLineIds={pinnedLineIds}
          />
          {user && (
            <SongTextNotesOverlay
              visible
              typeEnabled={showNotes}
              notes={displayedNotes}
              myTextNotes={handNotes.myTextNotes}
              myAuthorUid={user.id}
              myNotesVisible={myNotesDisplayed}
              noteColor={getUserNoteColor(user.id)}
              onMyTextNotesChange={handleTextNotesChange}
            />
          )}
        </div>
      </div>

      {activeChord && chordInstrument && (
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

/** A square icon button in the song page's tools row, with its name in a caption underneath.
 *  A dot in the corner means the tool already has something for this song (notes, takes, files). */
function ToolButton({ icon, label, active, hasContent = false, onClick, ariaLabel, extra }: {
  icon: ReactNode;
  label: string;
  active: boolean;
  hasContent?: boolean;
  onClick: () => void;
  ariaLabel: string;
  extra?: ReactNode;
}) {
  return (
    <div className={`song-tool${active ? ' song-tool--active' : ''}`}>
      <button
        type="button"
        className="song-tool-btn"
        onClick={onClick}
        title={ariaLabel}
        aria-label={ariaLabel}
        aria-pressed={active}
      >
        {icon}
        {hasContent && <span className="song-tool-dot" aria-hidden="true" />}
        {extra}
      </button>
      <span className="song-tool-caption" aria-hidden="true">{label}</span>
    </div>
  );
}
