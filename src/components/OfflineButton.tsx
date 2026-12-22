import { useEffect, useRef } from 'react';
import { CircleAlert, CircleArrowDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import toast from '../utils/anchoredToast';
import { showConfirmToast } from '../utils/toastDialogs';
import { useOffline } from '../hooks/useOffline';
import {
  cancelSaving,
  offlineKey,
  offlineStatus,
  offlineSupported,
  removeOffline,
  saveOffline,
  type OfflineKind,
} from '../lib/offline/offlineItems';

const UPDATE_AFTER_EDIT_MS = 3000;

interface Props {
  kind: OfflineKind;
  bandId: string;
  id: string;
  name: string;
  /** Changes whenever the item does, so a saved one is brought up to date after an edit. */
  version: string;
}

/** Saves a gig, setlist, songlist, rider or press kit on this device for offline use, shows the progress, and marks it once it is saved. */
export default function OfflineButton({ kind, bandId, id, name, version }: Props) {
  const { t } = useTranslation();
  const key = offlineKey({ kind, bandId, id });
  const status = offlineStatus(useOffline(), key);
  const isSaved = status.state === 'saved';

  const seen = useRef({ key, version });
  useEffect(() => {
    const edited = seen.current.key === key && seen.current.version !== version;
    if (!edited || !isSaved) {
      seen.current = { key, version };
      return;
    }
    const timer = window.setTimeout(() => {
      seen.current = { key, version };
      if (navigator.onLine) void saveOffline({ kind, bandId, id });
    }, UPDATE_AFTER_EDIT_MS);
    return () => window.clearTimeout(timer);
  }, [key, version, isSaved, kind, bandId, id]);

  if (!offlineSupported()) return null;

  const save = async () => {
    const result = await saveOffline({ kind, bandId, id });
    if (result === 'saved') toast.success(t('offline.savedToast', { name }));
    else if (result !== 'cancelled') toast.error(t(`offline.${result}`, { name }));
  };

  const remove = async () => {
    const confirmed = await showConfirmToast(t('offline.removeConfirm', { name }), { confirmLabel: t('offline.remove') });
    if (confirmed) await removeOffline({ kind, bandId, id });
  };

  if (status.state === 'saving') {
    const percent = Math.round(status.progress * 100);
    const title = t('offline.cancelTitle', { name });
    return (
      <button
        type="button"
        className="btn btn--secondary offline-btn offline-btn--saving"
        onClick={() => cancelSaving({ kind, bandId, id })}
        title={title}
        aria-label={title}
      >
        <ProgressRing progress={status.progress} />
        <span className="btn-label">{t('offline.saving', { percent })}</span>
      </button>
    );
  }

  const [label, title, Icon] = {
    none: [t('offline.button'), t('offline.buttonTitle', { name }), CircleArrowDown] as const,
    saved: [t('offline.saved'), t('offline.savedTitle', { name }), CircleArrowDown] as const,
    incomplete: [t('offline.retry'), t('offline.retryTitle', { name }), CircleAlert] as const,
  }[status.state];

  return (
    <button
      type="button"
      className={`btn btn--secondary offline-btn offline-btn--${status.state}`}
      onClick={() => void (isSaved ? remove() : save())}
      title={title}
      aria-label={title}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="btn-label">{label}</span>
    </button>
  );
}

/** A ring that fills as the saving goes, around a stop square. */
function ProgressRing({ progress }: { progress: number }) {
  return (
    <svg className="offline-ring" width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
      <circle className="offline-ring-track" cx={8} cy={8} r={7} />
      <circle className="offline-ring-fill" cx={8} cy={8} r={7} pathLength={100} strokeDasharray={`${progress * 100} 100`} />
      <rect className="offline-ring-stop" x={5.5} y={5.5} width={5} height={5} rx={1} />
    </svg>
  );
}
