import { useEffect, useState } from 'react';
import { loadBandCapos, type BandCapos } from '../lib/songMemberPrefs';

/**
 * The current user's own capo for every song in a band, keyed by song id. Loaded once per band; empty object until it resolves (and on failure).
 */
export function useBandCapos(bandId: string | null | undefined): BandCapos {
  const [prefs, setPrefs] = useState<BandCapos>({});

  useEffect(() => {
    if (!bandId) {
      setPrefs({});
      return;
    }
    let cancelled = false;
    loadBandCapos(bandId)
      .then((value) => {
        if (!cancelled) setPrefs(value);
      })
      .catch(() => {
        if (!cancelled) setPrefs({});
      });
    return () => {
      cancelled = true;
    };
  }, [bandId]);

  return prefs;
}
