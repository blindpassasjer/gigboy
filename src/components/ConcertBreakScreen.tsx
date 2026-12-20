import { useEffect, useState } from 'react';
import { ChevronRight, Hourglass, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SetlistBreak } from '../types';
import { formatDuration } from '../utils/duration';

interface Props {
  info: SetlistBreak;
  /** Number of the set that starts after the break. */
  nextSetNumber: number;
  nextSongTitle: string;
  /** Key and capo cue for the next song, already worded. */
  nextSongHints?: string;
  onStartNextSet: () => void;
  onClose: () => void;
}

/**
 * Concert mode's break between sets: the time left of the planned break (counting on into
 * overtime), or the time since it started when the break has no length, and what comes next.
 * The timer is this screen's own; it starts when the screen opens.
 */
export default function ConcertBreakScreen({ info, nextSetNumber, nextSongTitle, nextSongHints, onStartNextSet, onClose }: Props) {
  const { t } = useTranslation();
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = Math.floor((now - startedAt) / 1000);
  const planned = (info.minutes ?? 0) * 60;
  const remaining = planned - elapsed;
  const overtime = planned > 0 && remaining < 0;
  const label = info.label?.trim() || t('setlists.breakDefault');

  let clock: string;
  let caption: string;
  if (planned === 0) {
    clock = formatDuration(elapsed);
    caption = t('concert.breakElapsed');
  } else if (overtime) {
    clock = `+${formatDuration(-remaining)}`;
    caption = t('concert.breakOver');
  } else {
    clock = formatDuration(remaining);
    caption = t('concert.breakLeft', { minutes: info.minutes });
  }

  return (
    <div className="concert-break" role="dialog" aria-modal="true" aria-labelledby="concert-break-title">
      <button type="button" className="concert-break-close concert-song-nav-close" onClick={onClose} aria-label={t('concert.breakBackToChart')}>
        <X size={16} />
      </button>
      <div className="concert-break-card">
        <h2 id="concert-break-title" className="concert-break-title"><Hourglass size={20} aria-hidden="true" /> {label}</h2>
        <p className={`concert-break-clock${overtime ? ' is-overtime' : ''}`} role="timer" aria-live="off">{clock}</p>
        <p className="concert-break-caption">{caption}</p>
        <div className="concert-break-next">
          <span className="concert-break-next-label">{t('concert.breakNextSet', { number: nextSetNumber })}</span>
          <strong className="concert-break-next-title">{nextSongTitle}</strong>
          {nextSongHints && <span className="concert-break-next-hints">{nextSongHints}</span>}
        </div>
        <button type="button" className="btn btn--concert concert-break-start" onClick={onStartNextSet} autoFocus>
          {t('concert.breakStartSet', { number: nextSetNumber })} <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
