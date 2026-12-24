import { useCallback, useEffect, useRef, useState } from 'react';
import { loadMyCapo, saveMyCapo } from '../lib/songMemberPrefs';
import { saveLatest } from '../lib/saveLatest';

/**
 * The current user's own capo for a song (0 = none), remembered on their account. The setter
 * shows the new value at once and resolves to an error message, or null when it's saved.
 */
export function useMyCapo(bandId: string, songId: string): [number, (capo: number) => Promise<string | null>] {
  const [state, setState] = useState({ songId, capo: 0 });
  const touchedRef = useRef('');
  const capo = state.songId === songId ? state.capo : 0;

  useEffect(() => {
    let cancelled = false;
    touchedRef.current = '';
    loadMyCapo(bandId, songId)
      // A capo the member set while this was loading is newer than the answer.
      .then((loaded) => { if (!cancelled && touchedRef.current !== songId) setState({ songId, capo: loaded }); })
      .catch(() => { /* shown without a capo */ });
    return () => { cancelled = true; };
  }, [bandId, songId]);

  const setCapo = useCallback((next: number) => {
    touchedRef.current = songId;
    return saveLatest({
      key: `capo:${songId}`,
      value: next,
      previous: capo,
      write: (value) => saveMyCapo(bandId, songId, value),
      apply: (value) => setState((prev) => (
        value === next || prev.songId === songId ? { songId, capo: value } : prev
      )),
    });
  }, [bandId, songId, capo]);

  return [capo, setCapo];
}
