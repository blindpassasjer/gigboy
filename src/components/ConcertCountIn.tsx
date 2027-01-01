import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { OffBeat } from '../utils/feel';
import { countInAt, type CountInStep, type SessionPlayback } from '../utils/bandPlayback';

interface Props {
  playback: SessionPlayback;
  /** The clock its times are on, as its lead over `performance.now()` (ms). */
  clock: number;
  /** Where the song's lines are, to keep clear of them. */
  chart: RefObject<HTMLElement>;
  /** The song's small beats after each beat, shown in the row under the number. */
  offBeats: OffBeat[];
  /** Tapping it calls the count-in off; not given to followers, who only watch. */
  onCancel?: () => void;
}

// The narrowest strip beside the lines worth using (px), and the space kept to them.
const MIN_SIDE_PX = 170;
const GAP_PX = 12;

/** The strip beside the lines on screen, on a wide screen with room for it. */
function roomBeside(chart: HTMLElement | null): { side: 'left' | 'right'; width: number } | null {
  const { innerWidth, innerHeight } = window;
  if (!chart || innerWidth <= innerHeight) return null;
  // Lines of other pages lie off screen; blank ones need no room.
  const lines = Array.from(chart.querySelectorAll('.chord-display [data-line-id]'))
    .filter((el) => el.textContent?.trim())
    .map((el) => el.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.right > 0 && rect.left < innerWidth);
  if (lines.length === 0) return null;
  const left = Math.min(...lines.map((rect) => rect.left)) - GAP_PX;
  const right = innerWidth - Math.max(...lines.map((rect) => rect.right)) - GAP_PX;
  const room = Math.max(left, right);
  return room < MIN_SIDE_PX ? null : { side: right >= left ? 'right' : 'left', width: Math.min(room, innerWidth / 3) };
}

/**
 * The count-in in Concert Mode: one bar, a big number per beat, readable from behind a drum kit,
 * gone on the downbeat. A syncopated or swung song has its small beats (1 & 2 &) under the number,
 * which itself stays on the beat. It keeps beside the song's lines where a wide screen has room, else to
 * the foot of the screen, so everyone can read the lines they're about to play. Read off the shared clock every frame rather
 * than counted here, so every device shows the same beat, also one that joins halfway through.
 */
export default function ConcertCountIn({ playback, clock, chart, offBeats, onCancel }: Props) {
  const { t } = useTranslation();
  const [step, setStep] = useState<CountInStep | null>(() => countInAt(playback, performance.now() + clock, offBeats));

  // Settled as the count-in starts: it shouldn't move about while counting.
  const [room, setRoom] = useState<ReturnType<typeof roomBeside>>(null);
  useLayoutEffect(() => setRoom(roomBeside(chart.current)), [chart, playback.downbeatAt]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const next = countInAt(playback, performance.now() + clock, offBeats);
      setStep((prev) => (prev?.beat === next?.beat && prev?.label === next?.label && prev?.offBeats === next?.offBeats ? prev : next));
      if (next) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playback, clock, offBeats]);

  if (!step) return null;

  return createPortal(
    <div
      data-side={room?.side}
      style={room ? { width: room.width } : undefined}
      className={`concert-count-in${onCancel ? ' is-cancellable' : ''}${offBeats.length ? ' has-offbeats' : ''}${playback.countInBeats * (offBeats.length + 1) > 16 ? ' is-long' : ''}`}
      role="timer"
      aria-label={t('concert.countIn')}
      onClick={onCancel}
    >
      <div
        key={step.beat}
        className={`concert-count-in-number${step.label === null ? ' is-waiting' : ''}${step.label === 1 ? ' is-downbeat' : ''}`}
      >
        {step.label ?? '·'}
      </div>
      {offBeats.length === 0 ? (
        <div className="concert-count-in-beats" aria-hidden="true">
          {Array.from({ length: playback.countInBeats }, (_, i) => (
            <span key={i} className={i <= step.beat ? 'is-done' : ''} />
          ))}
        </div>
      ) : (
        <div className="concert-count-in-row" aria-hidden="true">
          {Array.from({ length: playback.countInBeats }, (_, beat) => (
            <span key={beat} className="concert-count-in-group">
              {[(beat % playback.beatsPerBar) + 1, ...offBeats.map((off) => off.label)].map((label, part) => {
                const done = beat < step.beat || (beat === step.beat && part <= step.offBeats);
                const now = beat === step.beat && part === step.offBeats;
                return (
                  <span key={part} className={`concert-count-in-tick${part === 0 ? ' is-beat' : ''}${done ? ' is-done' : ''}${now ? ' is-now' : ''}`}>
                    {label}
                  </span>
                );
              })}
            </span>
          ))}
        </div>
      )}
      {onCancel && <p className="concert-count-in-hint">{t('concert.countInCancel')}</p>}
    </div>,
    document.body,
  );
}
