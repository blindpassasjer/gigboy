import i18n from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '../context/AuthContext';
import toast from '../utils/anchoredToast';
import {
  deleteSongHandNote,
  loadSongHandNotes,
  saveSongHandNote,
  subscribeToSongHandNotes,
} from '../lib/songHandNotes';
import type {
  SongHandNoteAuthor,
  LyricNoteDocument,
  LyricNoteStroke,
  LyricTextNote,
} from '../types';

function displayNameForUser(user: User) {
  return user.fullName?.trim() || user.username?.trim() || user.email || i18n.t('notes.unknownUser');
}

/** One song's notes while they are open: what has loaded, and what still has to be saved. */
interface NotesSession {
  bandId: string;
  songId: string;
  /** False until the band's notes have arrived; saving before that would replace notes not seen yet. */
  loaded: boolean;
  saving: boolean;
  /** The newest notes not saved yet, also after a save that failed. */
  unsaved: LyricTextNote[] | null;
  savedAt: number;
  /** Hand-drawn strokes from older versions are no longer shown, but are kept as stored. */
  strokes: LyricNoteStroke[];
}

export function useSongHandNotes(params: {
  bandId: string | null;
  songId: string;
  user: User | null;
  enabled: boolean;
  isOwner?: boolean;
  /** When true, only the current user's notes are visible by default (others can be toggled on) */
  defaultToCurrentUser?: boolean;
}) {
  const { bandId, songId, user, enabled, isOwner = false, defaultToCurrentUser = false } = params;
  const userId = user?.id ?? null;

  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<LyricNoteDocument[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [visibleAuthorIds, setVisibleAuthorIds] = useState<string[]>([]);
  const hasManualVisibilitySelectionRef = useRef(false);
  const sessionRef = useRef<NotesSession | null>(null);

  const authorName = user ? displayNameForUser(user) : null;
  const authorAvatar = user?.avatar ?? null;
  const author = useMemo(
    () => (userId && authorName ? { authorUid: userId, authorName, ...(authorAvatar != null ? { authorAvatar } : {}) } : null),
    [userId, authorName, authorAvatar],
  );

  const showMine = useCallback((session: NotesSession, textNotes: LyricTextNote[]) => {
    if (!author || sessionRef.current !== session) return;
    const mine = { ...author, updatedAt: new Date().toISOString(), strokes: session.strokes, textNotes };
    setNotes((prev) => [mine, ...prev.filter((entry) => entry.authorUid !== author.authorUid)]);
  }, [author]);

  /** Sends what is unsaved, one save at a time and the newest last. */
  const saveUnsaved = useCallback(async (session: NotesSession) => {
    if (!author || session.saving || !session.unsaved) return;
    const { bandId, songId } = session;
    const show = (state: 'saving' | 'saved' | 'error') => {
      if (sessionRef.current === session) setSaveState(state);
    };

    session.saving = true;
    show('saving');
    let sending: LyricTextNote[] | null = null;
    try {
      if (!session.loaded) {
        const stored = (await loadSongHandNotes(bandId, songId)).find((note) => note.authorUid === author.authorUid);
        const written: LyricTextNote[] = session.unsaved;
        const unseen = (stored?.textNotes ?? []).filter((note) => !written.some((mine) => mine.id === note.id));
        session.loaded = true;
        session.strokes = stored?.strokes ?? [];
        session.unsaved = [...unseen, ...written];
        showMine(session, session.unsaved);
      }
      while (session.unsaved) {
        sending = session.unsaved;
        session.unsaved = null;
        await saveSongHandNote({
          bandId,
          songId,
          note: { ...author, updatedAt: new Date().toISOString(), strokes: session.strokes, textNotes: sending },
        });
        session.savedAt = Date.now();
      }
      show('saved');
      window.setTimeout(() => {
        setSaveState((current) => (current === 'saved' ? 'idle' : current));
      }, 1500);
    } catch (error) {
      console.error('Failed to save song text notes.', error);
      session.unsaved ??= sending;
      show('error');
    } finally {
      session.saving = false;
    }
  }, [author, showMine]);

  useEffect(() => {
    if (!enabled) {
      setVisibleAuthorIds([]);
      hasManualVisibilitySelectionRef.current = false;
      return;
    }

    if (!userId) {
      setVisibleAuthorIds([]);
      hasManualVisibilitySelectionRef.current = false;
      return;
    }

    hasManualVisibilitySelectionRef.current = false;
    setVisibleAuthorIds([]);
  }, [enabled, bandId, songId, userId]);

  useEffect(() => {
    // Another song's notes don't belong here, however long this song's take to load.
    setNotes([]);
    if (!enabled || !bandId) {
      setLoading(false);
      return;
    }

    const session: NotesSession = { bandId, songId, loaded: false, saving: false, unsaved: null, savedAt: 0, strokes: [] };
    sessionRef.current = session;
    setNotes([]);
    setLoading(true);
    const unsubscribe = subscribeToSongHandNotes(bandId, songId, (loaded, askedAt) => {
      setLoading(false);
      if (!session.unsaved && !session.saving && askedAt >= session.savedAt) {
        session.loaded = true;
        session.strokes = loaded.find((note) => note.authorUid === userId)?.strokes ?? [];
        setNotes(loaded);
        return;
      }
      // This answer may be older than what was just written here, so only the others' notes are taken from it.
      setNotes((prev) => [
        ...prev.filter((note) => note.authorUid === userId),
        ...loaded.filter((note) => note.authorUid !== userId),
      ]);
      void saveUnsaved(session);
    });
    const onOnline = () => void saveUnsaved(session);
    window.addEventListener('online', onOnline);

    return () => {
      unsubscribe();
      window.removeEventListener('online', onOnline);
      setLoading(false);
    };
  }, [enabled, bandId, songId, userId, saveUnsaved]);

  useEffect(() => {
    if (!userId) {
      setVisibleAuthorIds([]);
      return;
    }

    const authorIds = Array.from(new Set(notes.map((note) => note.authorUid).filter(Boolean)));

    if (!hasManualVisibilitySelectionRef.current) {
      setVisibleAuthorIds(defaultToCurrentUser && userId ? [userId] : authorIds);
      return;
    }

    setVisibleAuthorIds((prev) => {
      if (authorIds.length === 0 || prev.length === 0) return [];

      const validIds = new Set(authorIds);
      const next = prev.filter((authorId) => validIds.has(authorId));

      if (next.length > 0) {
        return next;
      }

      return authorIds;
    });
  }, [notes, userId, defaultToCurrentUser]);

  const authors = useMemo<SongHandNoteAuthor[]>(() => {
    return notes.map((note) => ({
      uid: note.authorUid,
      name: note.authorName?.trim() || (note.authorUid === userId ? displayNameForUser(user as User) : `User ${note.authorUid.slice(0, 6)}`),
      avatar: note.authorAvatar ?? null,
    }));
  }, [notes, user, userId]);

  const visibleNotes = useMemo(() => {
    if (visibleAuthorIds.length === 0) {
      if (defaultToCurrentUser || hasManualVisibilitySelectionRef.current) return [];
      return notes;
    }

    const visible = new Set(visibleAuthorIds);
    return notes.filter((note) => visible.has(note.authorUid));
  }, [notes, visibleAuthorIds, defaultToCurrentUser]);

  const myNote = useMemo(() => {
    if (!userId) return null;
    return notes.find((note) => note.authorUid === userId) ?? null;
  }, [notes, userId]);

  const saveMyTextNotes = useCallback(async (textNotes: LyricTextNote[]) => {
    const session = sessionRef.current;
    if (!session || !userId) return;

    setVisibleAuthorIds((prev) => {
      if (!hasManualVisibilitySelectionRef.current) return prev;
      if (prev.includes(userId)) return prev;
      return [...prev, userId];
    });

    session.unsaved = textNotes;
    showMine(session, textNotes);
    await saveUnsaved(session);
  }, [saveUnsaved, showMine, userId]);

  const deleteNotesByAuthor = useCallback(async (authorUid: string) => {
    if (!bandId || !isOwner || authorUid === userId) return;

    const previousNotes = notes;
    setNotes((prev) => prev.filter((entry) => entry.authorUid !== authorUid));

    try {
      await deleteSongHandNote({ bandId, songId, authorUid });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : i18n.t('serverErrors.somethingWentWrongPleaseTryAgain'));
      setNotes(previousNotes);
    }
  }, [notes, bandId, songId, isOwner, userId]);

  const showAll = useCallback(() => {
    hasManualVisibilitySelectionRef.current = true;
    setVisibleAuthorIds(authors.map((author) => author.uid));
  }, [authors]);

  const toggleVisibleAuthor = useCallback((authorId: string) => {
    hasManualVisibilitySelectionRef.current = true;
    setVisibleAuthorIds((prev) => {
      if (prev.includes(authorId)) {
        return prev.filter((entry) => entry !== authorId);
      }
      return [...prev, authorId];
    });
  }, []);

  return {
    loading,
    notes,
    authors,
    visibleNotes,
    visibleAuthorIds,
    saveState,
    myTextNotes: myNote?.textNotes ?? [],
    saveMyTextNotes,
    deleteNotesByAuthor,
    showAll,
    toggleVisibleAuthor,
  };
}
