import { useCallback, useEffect, useRef, useState } from 'react';
import { loadMyCapo, saveMyCapo } from '../lib/songMemberPrefs';
import { saveLatest } from '../lib/saveLatest';
import { NO_CAPO, type MyCapo } from '../utils/capo';

/**
 * The current user's own capo for a song, remembered on their account. The setter
 * shows the new value at once and resolves to an error message, or null when it's saved.
 */
export function useMyCapo(bandId: string, songId: string): [MyCapo, (capo: MyCapo) => Promise<string | null>] {
  const [state, setState] = useState({ songId, capo: NO_CAPO });
  const touchedRef = useRef('');
  const capo = state.songId === songId ? state.capo : NO_CAPO;

  useEffect(() => {
    let cancelled = false;
    touchedRef.current = '';
    loadMyCapo(bandId, songId)
      // A capo the member set while this was loading is newer than the answer.
      .then((loaded) => { if (!cancelled && touchedRef.current !== songId) setState({ songId, capo: loaded }); })
      .catch(() => { /* shown without a capo */ });
    return () => { cancelled = true; };
  }, [bandId, songId]);

  const setCapo = useCallback((next: MyCapo) => {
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
