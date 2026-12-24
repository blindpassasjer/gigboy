import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { countInAt, type CountInStep, type SessionPlayback } from '../utils/bandPlayback';

interface Props {
  playback: SessionPlayback;
  /** The clock its times are on, as its lead over `performance.now()` (ms). */
  clock: number;
  songTitle: string;
  /** Tapping it calls the count-in off; not given to followers, who only watch. */
  onCancel?: () => void;
}

/**
 * The count-in, over the whole screen in Concert Mode: one huge number per beat, readable from
 * behind a drum kit, gone on the downbeat. Read off the shared clock every frame rather than
 * counted here, so every device shows the same beat, also one that joins halfway through.
 */
export default function ConcertCountIn({ playback, clock, songTitle, onCancel }: Props) {
  const { t } = useTranslation();
  const [step, setStep] = useState<CountInStep | null>(() => countInAt(playback, performance.now() + clock));

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const next = countInAt(playback, performance.now() + clock);
      setStep((prev) => (prev?.beat === next?.beat && prev?.label === next?.label ? prev : next));
      if (next) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playback, clock]);

  if (!step) return null;

  return createPortal(
    <div
      className={`concert-count-in${onCancel ? ' is-cancellable' : ''}`}
      role="timer"
      aria-label={t('concert.countIn')}
      onClick={onCancel}
    >
      <p className="concert-count-in-song">{songTitle}</p>
      <div
        key={step.beat}
        className={`concert-count-in-number${step.label === null ? ' is-waiting' : ''}${step.label === 1 && playback.bpm !== null ? ' is-downbeat' : ''}`}
      >
        {step.label ?? '·'}
      </div>
      <div className="concert-count-in-beats" aria-hidden="true">
        {Array.from({ length: playback.countInBeats }, (_, i) => (
          <span key={i} className={i <= step.beat ? 'is-done' : ''} />
        ))}
      </div>
      {onCancel && <p className="concert-count-in-hint">{t('concert.countInCancel')}</p>}
    </div>,
    document.body,
  );
}
