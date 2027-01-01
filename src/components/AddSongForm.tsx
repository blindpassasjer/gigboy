import i18n from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBeforeUnload, useLocation, useNavigate, useBlocker } from 'react-router-dom';
import { flushSync } from 'react-dom';
import { ChevronDown, FileUp, Minus, Music, Pencil, Plus, Redo2, Save, Undo2, Wand2, X } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { generateId } from '../lib/uuid';
import type { Song } from '../types';
import { Button } from './ui/Button';
import PageHeader from './ui/PageHeader';
import ChordDisplay from './ChordDisplay';
import ChordProToolbar from './ChordProToolbar';
import TabDisplay from './TabDisplay';
import TabSequencerModal from './TabSequencerModal';
import { LANGUAGE_NAMES } from '../utils/languages';
import { parsePastedSong } from '../utils/chordFormatParser';
import { transposeChord } from '../utils/chordParser';
import { normalizeKey } from '../utils/songFilters';
import { extractTabBlocks, replaceNthTabBlock } from '../utils/tabParser';
import { countHint, parseFeel, SONG_FEELS, type SongFeel } from '../utils/feel';
import StrumEditorModal from './StrumEditorModal';
import StrumDisplay from './StrumDisplay';
import { extractStrumBlocks, replaceNthStrumBlock, serializeStrumBar, uniqueChords, type StrumBlock } from '../utils/strumParser';
import { parseSongMedia } from '../utils/songMedia';
import { parseImportedSongFile, SONG_TEXT_IMPORT_ACCEPT } from '../utils/songImport';
import { formatDuration, parseDuration } from '../utils/duration';
import { useTranslation } from 'react-i18next';

interface Props {
  /** `base` is the song as it was last saved, so the caller can tell which fields this save changes. */
  onSave: (song: Song, base?: Song) => Promise<string | null>;
  initialSong?: Song;
  mode?: 'add' | 'edit';
  songListOptions?: Array<{ id: string; label: string }>;
  initialSongListId?: string;
  onSongListChange?: (nextSongListId: string, previousSongListId: string, songId: string) => void;
  songPageState?: {
    backTo?: string;
    backLabel?: string;
    bandId?: string;
    /** Where to go after saving instead of the song page (e.g. back into concert mode). */
    returnTo?: { path: string; state?: unknown };
  };
}

const PLACEHOLDER = `{title: My Song}
{artist: Artist Name}

{start_of_verse}
[G]Amazing [C]grace, how [G]sweet the [D]sound
[G]That saved a [C]wretch like [G]me
{end_of_verse}

{start_of_chorus}
[D]I once was [G]lost but [C]now am [G]found
Was [Em]blind but [D]now I [G]see
{end_of_chorus}`;

const AUTOSAVE_DELAY_MS = 900;

type SongFormValues = {
  title: string;
  artist: string;
  composer: string;
  lyricist: string;
  playbackUrl: string;
  language: string;
  tags: string;
  key: string;
  /** Semitones the band sees the song moved by (`preferredTranspose`). */
  transpose: number;
  /** Note that the chart was written with a capo on this fret; changes no chords. */
  capo: string;
  tempo: string;
  timeSignature: string;
  /** '' = straight. */
  feel: SongFeel | '';
  date: string;
  /** Play length as entered by the user, e.g. "3:45". */
  duration: string;
  chordpro: string;
  songListId: string;
};

export default function AddSongForm({
  onSave,
  initialSong,
  mode = 'add',
  songListOptions,
  initialSongListId,
  onSongListChange,
  songPageState,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [allowNavigation, setAllowNavigation] = useState(false);
  const [title, setTitle] = useState(initialSong?.title ?? '');
  const [artist, setArtist] = useState(initialSong?.artist ?? '');
  const [composer, setComposer] = useState(initialSong?.composer ?? '');
  const [lyricist, setLyricist] = useState(initialSong?.lyricist ?? '');
  const [playbackUrl, setPlaybackUrl] = useState(initialSong?.playbackUrl ?? '');
  const [language, setLanguage] = useState(initialSong?.language ?? 'en');
  const [tags, setTags] = useState((initialSong?.tags ?? []).join(', '));
  const [key, setKey] = useState(initialSong?.key ?? '');
  const [transpose, setTranspose] = useState(initialSong?.preferredTranspose ?? 0);
  const [capo, setCapo] = useState(initialSong?.capo ? String(initialSong.capo) : '');
  // Keys are free text; anything the library's key filter can't read is flagged. For the
  // transpose hint, a plainly written key (Bb, F#m) is kept as typed, others normalized.
  const normalizedKey = normalizeKey(key);
  const keyInvalid = key.trim() !== '' && !normalizedKey;
  const hintKey = /^[A-G][#b]?m?$/.test(key.trim()) ? key.trim() : normalizedKey;
const [tempo, setTempo] = useState(initialSong?.tempo !== undefined ? String(initialSong.tempo) : '');
  const [timeSignature, setTimeSignature] = useState(initialSong?.timeSignature ?? '');
  const [feel, setFeel] = useState<SongFeel | ''>(initialSong?.feel ?? '');
  const [date, setDate] = useState(initialSong?.date ?? '');
  const [duration, setDuration] = useState(
    initialSong?.durationSeconds !== undefined ? formatDuration(initialSong.durationSeconds) : '',
  );
  const [chordpro, setChordpro] = useState(initialSong?.chordpro ?? '');
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parseStatus, setParseStatus] = useState<string | null>(null);
  const [detectedSource, setDetectedSource] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [songListId, setSongListId] = useState(initialSongListId ?? '');
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const saveGenerationRef = useRef(0);
  /** Settles when the save now on its way does. */
  const lastSaveRef = useRef<Promise<unknown>>(Promise.resolve());
  /** A new song keeps its id when a failed save is tried again, so it can't end up in the library twice. */
  const [newSongId] = useState(generateId);
  const tabBlocks = useMemo(() => extractTabBlocks(chordpro), [chordpro]);
  const [editingTabIdx, setEditingTabIdx] = useState<number | null>(null);
  const strumBlocks = useMemo(() => extractStrumBlocks(chordpro), [chordpro]);
  const songChords = useMemo(() => uniqueChords(chordpro), [chordpro]);
  const [editingStrumIdx, setEditingStrumIdx] = useState<number | null>(null);

  function handleEditStrumInsert(block: StrumBlock) {
    if (editingStrumIdx === null) return;
    setChordpro(prev => replaceNthStrumBlock(prev, editingStrumIdx, block));
    setEditingStrumIdx(null);
  }

  function handleEditTabInsert(newTabLines: string[]) {
    if (editingTabIdx === null) return;
    setChordpro(prev => replaceNthTabBlock(prev, editingTabIdx, newTabLines));
    setEditingTabIdx(null);
  }

  // A stable string, so the memo below doesn't re-run just because `tags` is a new array each render.
  const initialTags = (initialSong?.tags ?? []).join(', ');

  const initialValues = useMemo<SongFormValues>(() => ({
    title: initialSong?.title ?? '',
    artist: initialSong?.artist ?? '',
    composer: initialSong?.composer ?? '',
    lyricist: initialSong?.lyricist ?? '',
    playbackUrl: initialSong?.playbackUrl ?? '',
    language: initialSong?.language ?? 'en',
    tags: initialTags,
    key: initialSong?.key ?? '',
    transpose: initialSong?.preferredTranspose ?? 0,
    capo: initialSong?.capo ? String(initialSong.capo) : '',
    tempo: initialSong?.tempo !== undefined ? String(initialSong.tempo) : '',
    timeSignature: initialSong?.timeSignature ?? '',
    feel: initialSong?.feel ?? '',
    date: initialSong?.date ?? '',
    duration: initialSong?.durationSeconds !== undefined ? formatDuration(initialSong.durationSeconds) : '',
    chordpro: initialSong?.chordpro ?? '',
    songListId: initialSongListId ?? '',
  }), [
    initialSong?.title,
    initialSong?.artist,
    initialSong?.composer,
    initialSong?.lyricist,
    initialSong?.playbackUrl,
    initialSong?.language,
    initialTags,
    initialSong?.key,
    initialSong?.preferredTranspose,
    initialSong?.capo,
    initialSong?.tempo,
    initialSong?.timeSignature,
    initialSong?.feel,
    initialSong?.date,
    initialSong?.durationSeconds,
    initialSong?.chordpro,
    initialSongListId,
  ]);

  const [lastSavedValues, setLastSavedValues] = useState<SongFormValues>(initialValues);
  const lastSavedValuesRef = useRef(lastSavedValues);
  const markSaved = useCallback((values: SongFormValues) => {
    lastSavedValuesRef.current = values;
    setLastSavedValues(values);
  }, []);
  const historyRef = useRef<SongFormValues[]>([initialValues]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const skipHistoryRef = useRef(false);
  const historyDebounceRef = useRef<number | null>(null);

  const formValues = useMemo<SongFormValues>(() => ({
    title,
    artist,
    composer,
    lyricist,
    playbackUrl,
    language,
    tags,
    key,
    transpose,
    capo,
    tempo,
    timeSignature,
    feel,
    date,
    duration,
    chordpro,
    songListId,
  }), [
    title,
    artist,
    composer,
    lyricist,
    playbackUrl,
    language,
    tags,
    key,
    transpose,
    capo,
    tempo,
    timeSignature,
    feel,
    date,
    duration,
    chordpro,
    songListId,
  ]);

  // Reset the undo/redo history only when a *different* song is loaded (by id),
  // not on every `initialValues` recompute — autosave round-trips the saved song
  // back through `initialSong` on every save, which would otherwise wipe the
  // history stack seconds after the user starts typing.
  useEffect(() => {
    markSaved(initialValues);
    setSaveState('idle');
    historyRef.current = [initialValues];
    setHistoryIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSong?.id]);

  // Opened directly on the edit page, the songlists arrive after the form does.
  useEffect(() => {
    const saved = lastSavedValuesRef.current;
    if (!initialSongListId || saved.songListId) return;
    markSaved({ ...saved, songListId: initialSongListId });
    setSongListId((current) => current || initialSongListId);
  }, [initialSongListId, markSaved]);

  const isDirty = useMemo(() => {
    return formValues.title !== lastSavedValues.title
      || formValues.artist !== lastSavedValues.artist
      || formValues.composer !== lastSavedValues.composer
      || formValues.lyricist !== lastSavedValues.lyricist
      || formValues.playbackUrl !== lastSavedValues.playbackUrl
      || formValues.language !== lastSavedValues.language
      || formValues.tags !== lastSavedValues.tags
      || formValues.key !== lastSavedValues.key
      || formValues.transpose !== lastSavedValues.transpose
      || formValues.capo !== lastSavedValues.capo
      || formValues.tempo !== lastSavedValues.tempo
      || formValues.timeSignature !== lastSavedValues.timeSignature
      || formValues.feel !== lastSavedValues.feel
      || formValues.date !== lastSavedValues.date
      || formValues.duration !== lastSavedValues.duration
      || formValues.chordpro !== lastSavedValues.chordpro
      || formValues.songListId !== lastSavedValues.songListId;
  }, [formValues, lastSavedValues]);

  const shouldBlockNavigation = isDirty && !allowNavigation;
  const blocker = useBlocker(shouldBlockNavigation);

  useBeforeUnload((event) => {
    if (!shouldBlockNavigation) return;
    event.preventDefault();
    event.returnValue = '';
  });

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (mode === 'add') {
      if (window.confirm(i18n.t('songForm.discardConfirm'))) blocker.proceed();
      else blocker.reset();
      return;
    }
    toast(i18n.t('songForm.unsavedChanges'));
    blocker.reset();
  }, [blocker, mode]);

  function validate(values: SongFormValues) {
    const errs: string[] = [];
    if (!values.title.trim()) errs.push(i18n.t('songForm.titleRequired'));
    if (!values.chordpro.trim()) errs.push(i18n.t('songForm.contentRequired'));
    if (values.playbackUrl.trim() && !parseSongMedia(values.playbackUrl)) {
      errs.push(i18n.t('songForm.invalidPlaybackLink'));
    }
    return errs;
  }

  const buildSong = useCallback((values: SongFormValues): Song => {
    return {
      id: initialSong?.id ?? newSongId,
      title: values.title.trim(),
      artist: values.artist.trim() || undefined,
      composer: values.composer.trim() || undefined,
      lyricist: values.lyricist.trim() || undefined,
      playbackUrl: values.playbackUrl.trim() || undefined,
      language: values.language.trim() || 'other',
      tags: values.tags.split(',').map((t) => t.trim()).filter(Boolean),
      key: values.key.trim() || undefined,
      preferredTranspose: values.transpose || undefined,
      capo: Math.min(12, Math.max(0, parseInt(values.capo, 10) || 0)) || undefined,
      // Not edited here, but the save replaces the whole song, so carry them over.
      secondaryLanguages: initialSong?.secondaryLanguages,
      tempo: values.tempo && !Number.isNaN(parseInt(values.tempo, 10)) ? parseInt(values.tempo, 10) : undefined,
      timeSignature: values.timeSignature.trim() || undefined,
      feel: values.feel || undefined,
      date: values.date.trim() || undefined,
      durationSeconds: parseDuration(values.duration),
      chordpro: values.chordpro.trim(),
      createdAt: initialSong?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [initialSong?.id, initialSong?.createdAt, initialSong?.secondaryLanguages, newSongId]);

  function applyParsedSong(rawText: string, source: 'manual' | 'paste') {
    const parsed = parsePastedSong(rawText);
    if (parsed.title) setTitle(parsed.title);
    if (parsed.artist) setArtist(parsed.artist);
    if (parsed.composer) setComposer(parsed.composer);
    if (parsed.lyricist) setLyricist(parsed.lyricist);
    if (parsed.key) setKey(parsed.key);
    if (typeof parsed.tempo === 'number') setTempo(String(parsed.tempo));
    setChordpro(parsed.chordpro);
    setParseWarnings(parsed.warnings);
    setDetectedSource(parsed.detectedSource ?? null);
    setParseStatus(source === 'paste' ? t('songForm.pastedParsed') : t('songForm.textParsed'));
    setErrors([]);
    setPreview(false);
  }

  async function handleSongFileImport(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;

    setIsImportingFile(true);
    try {
      const imported = await parseImportedSongFile(file);
      setTitle(imported.title);
      setArtist(imported.artist ?? '');
      if (imported.composer !== undefined) setComposer(imported.composer);
      if (imported.lyricist !== undefined) setLyricist(imported.lyricist);
      if (imported.language) {
        setLanguage(imported.language);
      }
      setTags((imported.tags ?? []).join(', '));
      setKey(imported.key ?? '');
      setTranspose(imported.preferredTranspose ?? 0);
      setCapo(imported.capo ? String(imported.capo) : '');
      setTempo(typeof imported.tempo === 'number' ? String(imported.tempo) : '');
      setTimeSignature(imported.timeSignature ?? '');
      setChordpro(imported.chordpro);
      setParseWarnings(imported.warnings);
      setDetectedSource(imported.detectedSource ?? null);
      setParseStatus(mode === 'edit' ? t('songView.updatedFromFile', { file: file.name }) : t('songForm.importedFrom', { file: file.name }));
      setPreview(false);
      setErrors([]);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('songView.importFailed');
      setErrors([message]);
      toast.error(message);
    } finally {
      setIsImportingFile(false);
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  }

  function handleParsePasted() {
    if (!chordpro.trim()) {
      setErrors([t('songForm.addContentFirst')]);
      return;
    }

    applyParsedSong(chordpro, 'manual');
  }

  function handleChordproPaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pastedText = event.clipboardData.getData('text/plain');
    if (!pastedText.trim()) {
      return;
    }
    // A word or a line added to a chart has nothing to parse, and replacing the whole text would
    // send the cursor to the end and lose undo.
    if (chordpro.trim() && !/[\r\n]/.test(pastedText.trim())) {
      return;
    }

    event.preventDefault();

    const textarea = event.currentTarget;
    const selectionStart = textarea.selectionStart ?? 0;
    const selectionEnd = textarea.selectionEnd ?? selectionStart;
    const nextValue = `${chordpro.slice(0, selectionStart)}${pastedText}${chordpro.slice(selectionEnd)}`;

    applyParsedSong(nextValue, 'paste');
  }

  function handleChordproChange(value: string) {
    setChordpro(value);
    setParseStatus(null);
    setDetectedSource(null);

    if (!key.trim()) {
      const match = value.match(/\{\s*key\s*:\s*([^}]+)\s*\}/i);
      if (match) {
        const extracted = match[1].trim();
        if (extracted) setKey(extracted);
      }
    }
  }

  function applyValues(values: SongFormValues) {
    skipHistoryRef.current = true;
    setTitle(values.title);
    setArtist(values.artist);
    setComposer(values.composer);
    setLyricist(values.lyricist);
    setPlaybackUrl(values.playbackUrl);
    setLanguage(values.language);
    setTags(values.tags);
    setKey(values.key);
    setTranspose(values.transpose);
    setCapo(values.capo);
    setTempo(values.tempo);
    setTimeSignature(values.timeSignature);
    setFeel(values.feel);
    setDate(values.date);
    setDuration(values.duration);
    setChordpro(values.chordpro);
    setSongListId(values.songListId);
  }

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < historyRef.current.length - 1;

  function handleUndo() {
    if (!canUndo) return;
    const newIndex = historyIndex - 1;
    applyValues(historyRef.current[newIndex]);
    setHistoryIndex(newIndex);
  }

  function handleRedo() {
    if (!canRedo) return;
    const newIndex = historyIndex + 1;
    applyValues(historyRef.current[newIndex]);
    setHistoryIndex(newIndex);
  }

  useEffect(() => {
    if (mode !== 'edit') return;

    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      return;
    }

    if (historyDebounceRef.current) {
      window.clearTimeout(historyDebounceRef.current);
    }

    historyDebounceRef.current = window.setTimeout(() => {
      setHistoryIndex(prev => {
        const currentValues = historyRef.current[prev];
        if (JSON.stringify(formValues) === JSON.stringify(currentValues)) return prev;
        const newStack = historyRef.current.slice(0, prev + 1).concat(formValues).slice(-50);
        historyRef.current = newStack;
        return newStack.length - 1;
      });
    }, 500);

    return () => {
      if (historyDebounceRef.current) {
        window.clearTimeout(historyDebounceRef.current);
        historyDebounceRef.current = null;
      }
    };
  }, [mode, formValues]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(formValues);
    if (errs.length) { setErrors(errs); return; }

    const song = buildSong(formValues);

    const saveError = await onSave(song);
    if (saveError) {
      setErrors([t('songForm.saveFailed', { error: saveError })]);
      return;
    }

    if (songListId !== initialValues.songListId) {
      onSongListChange?.(songListId, initialValues.songListId, song.id);
    }

    flushSync(() => {
      setAllowNavigation(true);
    });
    if (songPageState?.returnTo) {
      navigate(songPageState.returnTo.path, { replace: true, state: songPageState.returnTo.state });
    } else {
      navigate(`/songs/${song.id}`, { state: songPageState });
    }
  }

  const handleCancel = useCallback(() => {
    if (isDirty && !window.confirm(i18n.t('songForm.discardConfirm'))) return;
    flushSync(() => {
      setAllowNavigation(true);
    });
    // No in-app history (e.g. opened directly): fall back to the library.
    if (location.key === 'default') {
      navigate(songPageState?.backTo ?? '/');
    } else {
      navigate(-1);
    }
  }, [isDirty, location.key, navigate, songPageState?.backTo]);

  useEffect(() => {
    if (mode !== 'add') return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (editingTabIdx !== null || editingStrumIdx !== null) return;
      event.preventDefault();
      handleCancel();
    };

    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [mode, editingTabIdx, editingStrumIdx, handleCancel]);

  const performSave = useCallback((valuesToSave: SongFormValues) => {
    const generation = ++saveGenerationRef.current;
    const isNewest = () => generation === saveGenerationRef.current;
    setSaveState('saving');

    // One save at a time: what this one changes depends on whether the one before it got through.
    const save = lastSaveRef.current.then(async () => {
      const base = lastSavedValuesRef.current;
      const song = buildSong(valuesToSave);
      let saveError: string | null;
      try {
        saveError = await onSave(song, buildSong(base));
      } catch (error: unknown) {
        saveError = error instanceof Error ? error.message : String(error);
      }

      if (saveError) {
        if (isNewest()) {
          setErrors([i18n.t('songForm.saveFailed', { error: saveError })]);
          setSaveState('error');
        }
        return saveError;
      }

      if (valuesToSave.songListId !== base.songListId) {
        onSongListChange?.(valuesToSave.songListId, base.songListId, song.id);
      }

      markSaved(valuesToSave);
      if (isNewest()) {
        setSaveState('saved');
        window.setTimeout(() => {
          setSaveState((current) => (current === 'saved' ? 'idle' : current));
        }, 1200);
      }
      return null;
    });
    lastSaveRef.current = save;
    return save;
  }, [onSave, onSongListChange, buildSong, markSaved]);

  useEffect(() => {
    if (mode !== 'edit') return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (editingTabIdx !== null || editingStrumIdx !== null) return;
      event.preventDefault();

      const goBack = () => {
        flushSync(() => {
          setAllowNavigation(true);
        });
        if (songPageState?.returnTo) {
          navigate(songPageState.returnTo.path, { replace: true, state: songPageState.returnTo.state });
        } else {
          navigate(initialSong?.id ? `/songs/${initialSong.id}` : '/', { state: songPageState });
        }
      };

      if (isDirty) {
        if (autosaveTimerRef.current) {
          window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = null;
        }
        const errs = validate(formValues);
        if (errs.length > 0) {
          toast.error(i18n.t('songForm.unsavedChanges'));
          setErrors(errs);
          setSaveState('error');
          return;
        }
        void performSave({ ...formValues }).then((saveError) => {
          if (saveError) {
            toast.error(i18n.t('songForm.unsavedChanges'));
            return;
          }
          goBack();
        });
        return;
      }

      goBack();
    };

    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [mode, isDirty, navigate, initialSong?.id, songPageState, editingTabIdx, editingStrumIdx, formValues, lastSavedValues, performSave]);

  useEffect(() => {
    if (mode !== 'edit') return;

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    if (!isDirty) {
      return;
    }

    const errs = validate(formValues);
    if (errs.length > 0) {
      setErrors(errs);
      setSaveState('error');
      return;
    }

    setErrors([]);
    autosaveTimerRef.current = window.setTimeout(() => {
      void performSave({ ...formValues });
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [mode, isDirty, formValues, lastSavedValues, performSave]);

  return (
    <>
    {editingTabIdx !== null && (
      <TabSequencerModal
        initialTabLines={tabBlocks[editingTabIdx]}
        onInsert={handleEditTabInsert}
        onClose={() => setEditingTabIdx(null)}
        tempo={tempo ? parseInt(tempo, 10) : undefined}
      />
    )}
    {editingStrumIdx !== null && (
      <StrumEditorModal
        initial={strumBlocks[editingStrumIdx]}
        chords={songChords}
        tempo={tempo ? parseInt(tempo, 10) : undefined}
        timeSignature={timeSignature.trim() || undefined}
        onInsert={handleEditStrumInsert}
        onClose={() => setEditingStrumIdx(null)}
      />
    )}
    <div className="add-song-page">
      <PageHeader
        title={mode === 'edit' ? t('songPages.editSong') : t('songPages.newSong')}
        subtitle={mode === 'edit' && initialSong
          ? [initialSong.title, initialSong.artist].filter(Boolean).join(' · ')
          : undefined}
        icon={mode === 'edit' ? <Pencil size={20} /> : <Music size={20} />}
        actions={mode === 'add' ? (
          <>
            <button type="button" className="btn btn--quiet" onClick={handleCancel}>
              <span className="btn-label">{t('common.cancel')}</span>
            </button>
            <button type="submit" form="add-song-form" className="btn btn--primary">
              <Save size={15} aria-hidden="true" />
              <span className="btn-label">{t('songForm.saveSong')}</span>
            </button>
          </>
        ) : undefined}
      />
      <form id="add-song-form" onSubmit={mode === 'edit' ? (e) => e.preventDefault() : handleSubmit} className="add-song-form">
        {errors.length > 0 && (
          <ul className="form-errors">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}

        <div className="form-metadata-section">
          <button
            type="button"
            className="form-metadata-toggle"
            onClick={() => setMetadataOpen((v) => !v)}
            aria-expanded={metadataOpen}
          >
            <span className="form-metadata-toggle-label">
              {t('songForm.metadata')}
              {!metadataOpen && (title || artist || key || tempo) && (
                <span className="form-metadata-summary">
                  {[title, artist, key && `Key: ${key}`, tempo && `${tempo} BPM`].filter(Boolean).join(' · ')}
                </span>
              )}
            </span>
            <ChevronDown size={16} className={`form-metadata-chevron${metadataOpen ? ' form-metadata-chevron--open' : ''}`} />
          </button>

          {metadataOpen && (
            <div className="form-metadata-body">
              <div className="form-row">
                <div className="form-field">
                  <label>{t('songForm.title')}</label>
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('songForm.titlePlaceholder')} />
                </div>
                <div className="form-field">
                  <label>{t('songForm.artist')}</label>
                  <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder={t('songForm.artistPlaceholder')} />
                </div>
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label>{t('songForm.composer')}</label>
                  <input value={composer} onChange={(e) => setComposer(e.target.value)} placeholder={t('songForm.composerPlaceholder')} />
                </div>
                <div className="form-field">
                  <label>{t('songForm.lyricist')}</label>
                  <input value={lyricist} onChange={(e) => setLyricist(e.target.value)} placeholder={t('songForm.lyricistPlaceholder')} />
                </div>
              </div>

              <div className="form-row">
                <div className="form-field">
                  <label>{t('songForm.language')}</label>
                  <select
                    value={language in LANGUAGE_NAMES ? language : 'other'}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {Object.entries(LANGUAGE_NAMES).map(([code, name]) => (
                      <option key={code} value={code}>{name}</option>
                    ))}
                    <option value="other">{t('songForm.otherLanguage')}</option>
                  </select>
                  {!(language in LANGUAGE_NAMES) && (
                    <input
                      value={language === 'other' ? '' : language}
                      onChange={(e) => setLanguage(e.target.value || 'other')}
                      placeholder={t('songForm.customLanguagePlaceholder')}
                      maxLength={40}
                      aria-label={t('songForm.customLanguage')}
                    />
                  )}
                </div>
                <div className="form-field">
                  <label>{t('songForm.key')}</label>
                  <div className="key-transpose">
                    <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="e.g. G" maxLength={4} />
                    <Button
                      iconOnly
                      size="sm"
                      variant="ghost"
                      icon={<Minus size={14} />}
                      aria-label={t('songForm.transposeDown')}
                      disabled={transpose <= -11}
                      onClick={() => setTranspose((n) => n - 1)}
                    />
                    <span className="key-transpose-value" aria-live="polite">
                      {transpose === 0 ? '±0' : `${transpose > 0 ? '+' : ''}${transpose}`}
                    </span>
                    <Button
                      iconOnly
                      size="sm"
                      variant="ghost"
                      icon={<Plus size={14} />}
                      aria-label={t('songForm.transposeUp')}
                      disabled={transpose >= 11}
                      onClick={() => setTranspose((n) => n + 1)}
                    />
                  </div>
                  {keyInvalid && (
                    <p className="form-hint form-hint--error" role="alert">
                      {t('songForm.keyInvalid', { key: key.trim() })}
                    </p>
                  )}
                  {transpose !== 0 && (
                    <p className="form-hint">
                      {hintKey
                        ? t('songForm.bandSeesIn', { key: transposeChord(hintKey, transpose) })
                        : t(transpose > 0 ? 'songForm.bandSeesUp' : 'songForm.bandSeesDown', { count: Math.abs(transpose) })}
                    </p>
                  )}
                </div>
                <div className="form-field">
                  <label htmlFor="song-capo-note">{t('songForm.capoNote')}</label>
                  <input id="song-capo-note" type="number" value={capo} onChange={(e) => setCapo(e.target.value)} min={0} max={12} placeholder="0" />
                  {parseInt(capo, 10) > 0 && <p className="form-hint">{t('songView.capoNoteHint')}</p>}
                </div>
                <div className="form-field">
                  <label>{t('songForm.bpm')}</label>
                  <input type="number" value={tempo} onChange={(e) => setTempo(e.target.value)} min={20} max={300} placeholder="120" />
                </div>
                <div className="form-field">
                  <label>{t('songForm.timeSignature')}</label>
                  <input value={timeSignature} onChange={(e) => setTimeSignature(e.target.value)} placeholder="4/4" maxLength={7} />
                </div>
                <div className="form-field">
                  <label htmlFor="song-feel">{t('songForm.feel')}</label>
                  <select id="song-feel" value={feel} onChange={(e) => setFeel(parseFeel(e.target.value) ?? '')}>
                    <option value="">{t('feel.straight')}</option>
                    {SONG_FEELS.map((f) => (
                      <option key={f} value={f}>{t(`feel.${f}`)}</option>
                    ))}
                  </select>
                  {feel && <p className="form-hint">{t('songForm.feelHint', { pattern: countHint(feel, timeSignature) })}</p>}
                </div>
                <div className="form-field">
                  <label>{t('songForm.date')}</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>{t('songForm.duration')}</label>
                  <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="3:45" maxLength={6} />
                </div>
              </div>

              <div className="form-field">
                <label>{t('songForm.playbackLink')}</label>
                <input
                  value={playbackUrl}
                  onChange={(e) => setPlaybackUrl(e.target.value)}
                  placeholder={t('songForm.playbackLinkPlaceholder')}
                />
                <p className="form-hint">{t('songForm.playbackLinkHint')}</p>
              </div>

              <div className="form-field">
                <label>{t('songForm.tags')}</label>
                <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t('songForm.tagsPlaceholder')} />
              </div>

              <div className="form-field">
                <label>{t('songForm.saveToList')}</label>
                <select value={songListId} onChange={(e) => setSongListId(e.target.value)}>
                  <option value="">{t('songForm.doNotAddToList')}</option>
                  {songListOptions?.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="form-field form-field--full">
          <div className="chordpro-label-row">
            <label>{t('songForm.chordproLyrics')}</label>
            <div className="chordpro-label-actions">
              <button
                type="button"
                className="preview-toggle"
                onClick={() => importInputRef.current?.click()}
                disabled={isImportingFile}
              >
                <FileUp size={14} /> {isImportingFile ? t('songForm.importing') : mode === 'edit' ? t('songView.updateFromFile') : t('songForm.importFile')}
              </button>
              {mode === 'add' && (
                <button type="button" className="preview-toggle" onClick={handleParsePasted}>
                  <Wand2 size={14} /> {t('songForm.parse')}
                </button>
              )}
              <button type="button" className="preview-toggle" onClick={() => setPreview((v) => !v)}>
                {preview ? t('common.edit') : t('songForm.preview')}
              </button>
              {mode === 'add' && (
                <>
                  <Button type="button" className="form-submit-inline" icon={<X size={14} />} onClick={handleCancel}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" variant="primary" className="form-submit-inline" icon={<Save size={14} />}>
                    {t('songForm.saveSong')}
                  </Button>
                </>
              )}
              {mode === 'edit' && !preview && (
                <>
                  <button
                    type="button"
                    className="preview-toggle"
                    onClick={handleUndo}
                    disabled={!canUndo}
                    title={t('songForm.undo')}
                    aria-label={t('songForm.undo')}
                  >
                    <Undo2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="preview-toggle"
                    onClick={handleRedo}
                    disabled={!canRedo}
                    title={t('songForm.redo')}
                    aria-label={t('songForm.redo')}
                  >
                    <Redo2 size={14} />
                  </button>
                  <span
                    className={`notes-save-status ${
                      saveState === 'saving'
                        ? 'notes-save-status--saving'
                        : saveState === 'saved'
                          ? 'notes-save-status--saved'
                          : saveState === 'error'
                            ? 'notes-save-status--error'
                            : ''
                    }`}
                  >
                    {saveState === 'saving'
                      ? t('common.saving')
                      : saveState === 'saved'
                        ? t('songView.saved')
                        : saveState === 'error'
                          ? t('songForm.autosaveFailed')
                          : t('songForm.autosaveOn')}
                  </span>
                </>
              )}
            </div>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept={SONG_TEXT_IMPORT_ACCEPT}
            onChange={(event) => {
              void handleSongFileImport(event.target.files);
            }}
            style={{ display: 'none' }}
          />
          {!preview && (
            <ChordProToolbar
              textareaRef={textareaRef}
              value={chordpro}
              onChange={handleChordproChange}
              tempo={tempo ? parseInt(tempo, 10) : undefined}
              timeSignature={timeSignature.trim() || undefined}
              songKey={key || undefined}
            />
          )}
          {preview ? (
            <div className="chordpro-preview">
              <ChordDisplay
                chordpro={chordpro || PLACEHOLDER}
                showChords
                timeSignature={timeSignature.trim() || undefined}
              />
            </div>
          ) : (
            <>
              <textarea
                ref={textareaRef}
                value={chordpro}
                onChange={(e) => handleChordproChange(e.target.value)}
                onPaste={handleChordproPaste}
                placeholder={PLACEHOLDER}
                rows={16}
                spellCheck={false}
              />
              {tabBlocks.length > 0 && (
                <div className="tab-editor-guides">
                  <p className="form-hint tab-guide-hint">
                    {t('songForm.tabPreview')} <strong>|</strong>.
                  </p>
                  {tabBlocks.map((block, idx) => (
                    <TabDisplay
                      key={`tab-guide-${idx}`}
                      tabLines={block}
                      bpm={tempo ? parseInt(tempo, 10) : undefined}
                      timeSignature={timeSignature.trim() || undefined}
                      onEdit={() => setEditingTabIdx(idx)}
                    />
                  ))}
                </div>
              )}
              {strumBlocks.length > 0 && (
                <div className="tab-editor-guides">
                  {strumBlocks.map((block, idx) => (
                    <StrumDisplay
                      key={`strum-guide-${idx}`}
                      strumLines={block.bars.map(serializeStrumBar)}
                      label={block.label}
                      chords={songChords}
                      bpm={tempo ? parseInt(tempo, 10) : undefined}
                      timeSignature={timeSignature.trim() || undefined}
                      onEdit={() => setEditingStrumIdx(idx)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
          {parseWarnings.length > 0 && (
            <div className="paste-import-warnings" role="status">
              {parseWarnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}
          {parseStatus && (
            <p className="form-hint" role="status">{parseStatus}</p>
          )}
          {detectedSource && (
            <p className="form-hint" role="status">{t('songForm.detectedFormat', { format: detectedSource })}</p>
          )}
          <p className="form-hint">
            {mode === 'add' ? t('songForm.contentHintAdd') : t('songForm.contentHintEdit')}{' '}
            <code>[G]Amazing [C]grace</code>, <code>&#123;start_of_chorus&#125;</code>.
          </p>
        </div>

        {mode === 'add' && (
          <div className="form-actions">
            <Button type="button" icon={<X size={16} />} onClick={handleCancel}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={<Save size={16} />}>
              {t('songForm.saveSong')}
            </Button>
          </div>
        )}
      </form>
    </div>
    </>
  );
}
