import i18n from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '../context/AuthContext';
import {
  deleteSongHandNote,
  loadSongHandNotes,
  saveSongHandNote,
  subscribeToSongHandNotes,
} from '../lib/songHandNotes';
import type {
  SongHandNoteAuthor,
  LyricNoteDocument,
  LyricTextNote,
} from '../types';

function displayNameForUser(user: User) {
  return user.fullName?.trim() || user.username?.trim() || user.email || i18n.t('notes.unknownUser');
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
  /** Whether `notes` holds what the server has, and not just what was written here. */
  const loadedRef = useRef(false);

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
    loadedRef.current = false;
    if (!enabled || !bandId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = subscribeToSongHandNotes(bandId, songId, (loaded) => {
      loadedRef.current = true;
      setNotes(loaded);
      setLoading(false);
    });

    return () => {
      unsubscribe();
      setLoading(false);
    };
  }, [enabled, bandId, songId]);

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
      if (authorIds.length === 0) return [];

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
    if (!bandId || !userId || !user) return;

    const nextNote: LyricNoteDocument = {
      authorUid: userId,
      authorName: displayNameForUser(user),
      ...(user.avatar != null ? { authorAvatar: user.avatar } : {}),
      updatedAt: new Date().toISOString(),
      // Hand-drawn strokes from older versions are no longer shown, but are kept as stored.
      strokes: myNote?.strokes ?? [],
      ...(textNotes.length ? { textNotes } : {}),
    };

    setVisibleAuthorIds((prev) => {
      if (!hasManualVisibilitySelectionRef.current) return prev;
      if (prev.includes(userId)) return prev;
      return [...prev, userId];
    });

    setNotes((prev) => {
      const withoutMine = prev.filter((entry) => entry.authorUid !== userId);
      return [nextNote, ...withoutMine];
    });

    setSaveState('saving');
    try {
      let toSave = nextNote;
      if (!loadedRef.current) {
        // Saving replaces all of your notes on the song, so bring along the ones not seen yet.
        const stored = (await loadSongHandNotes(bandId, songId)).find((entry) => entry.authorUid === userId);
        const written = new Set(textNotes.map((entry) => entry.id));
        const allTextNotes = [...(stored?.textNotes ?? []).filter((entry) => !written.has(entry.id)), ...textNotes];
        toSave = { ...nextNote, strokes: stored?.strokes ?? [], textNotes: allTextNotes };
        setNotes((prev) => prev.map((entry) => (entry === nextNote ? toSave : entry)));
      }
      await saveSongHandNote({ bandId, songId, note: toSave });
      setSaveState('saved');
      window.setTimeout(() => {
        setSaveState((current) => (current === 'saved' ? 'idle' : current));
      }, 1500);
    } catch (error) {
      console.error('Failed to save song text notes.', error);
      setSaveState('error');
    }
  }, [myNote, bandId, songId, user, userId]);

  const deleteNotesByAuthor = useCallback(async (authorUid: string) => {
    if (!bandId || !isOwner || authorUid === userId) return;

    const previousNotes = notes;
    setNotes((prev) => prev.filter((entry) => entry.authorUid !== authorUid));

    try {
      await deleteSongHandNote({ bandId, songId, authorUid });
    } catch (error) {
      console.error('Failed to delete notes by author.', error);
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
