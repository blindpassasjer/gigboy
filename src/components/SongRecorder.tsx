import { formatDateTime as formatLocaleDateTime } from '../i18n/format';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronDown, Loader2, MessageSquare, Pause, Pencil, Play, Repeat, RotateCcw, RotateCw, Square, Trash2, Upload, X,
} from 'lucide-react';
import { useSongRecordings } from '../hooks/useSongRecordings';
import { useRecordingComments } from '../hooks/useRecordingComments';
import { useStorageUsage } from '../hooks/useStorageUsage';
import type { Song } from '../types';
import type { User } from '../context/AuthContext';
import type { SongRecording } from '../lib/songRecordings';
import toast from '../utils/anchoredToast';
import { showConfirmToast } from '../utils/toastDialogs';
import { markReloadUnsafe } from '../lib/reloadGuard';
import { getMicrophoneUnavailableReason } from '../lib/mediaAccess';
import { createResumedAudioContext, pickRecordingMimeType, setAudioSessionType } from '../lib/webAudio';
import { useTranslation } from 'react-i18next';

const WAVEFORM_SAMPLES = 100;
/** Bars kept in the live level strip while recording. */
const LIVE_BARS = 90;
/** Practice speeds; the browser keeps the pitch when it slows down. */
const SPEEDS = [0.5, 0.75, 0.9, 1];
/** Seconds the Loop button loops from the playhead. */
const QUICK_LOOP_S = 8;
/** Shortest loop a drag makes; anything shorter counts as a tap to seek. */
const MIN_LOOP_S = 0.4;

interface Props {
  song: Song;
  user: User;
  /** All songs are band-owned — recordings are stored under this band */
  bandId: string;
}

// 'saving': a take was just stopped (or a file picked) and is uploading on its
// own — there is no confirm step. 'failed': the upload failed, so the take is
// kept in memory with Retry/Discard instead of being lost.
type RecorderState = 'idle' | 'recording' | 'saving' | 'failed';

interface PendingTake {
  blob: Blob;
  name: string;
  durationMs: number;
  waveformBars: number[] | null;
}

interface Loop { a: number; b: number }

function formatTime(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatDateTime(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function RecorderAvatar({ avatar, name, size }: { avatar: string | null; name: string; size?: 'sm' }) {
  const cls = `rec-avatar${size ? ` rec-avatar--${size}` : ''}`;
  if (avatar) {
    return <span className={`${cls} rec-avatar--emoji`} title={name}>{avatar}</span>;
  }
  const initials = name.trim().slice(0, 1).toUpperCase();
  return <span className={`${cls} rec-avatar--initials`} title={name}>{initials}</span>;
}

function computeWaveformPeaks(channelData: Float32Array, samples = WAVEFORM_SAMPLES): number[] {
  if (channelData.length === 0) {
    return Array.from({ length: samples }, () => 0.12);
  }

  const blockSize = Math.max(1, Math.floor(channelData.length / samples));
  const peaks = Array.from({ length: samples }, (_, index) => {
    const start = index * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let peak = 0;

    for (let cursor = start; cursor < end; cursor += 1) {
      const amplitude = Math.abs(channelData[cursor]);
      if (amplitude > peak) peak = amplitude;
    }

    return peak;
  });

  const maxPeak = Math.max(...peaks, 0.01);

  return peaks.map((peak) => {
    const normalized = peak / maxPeak;
    // Power > 1 keeps loud peaks tall and lets quiet parts shrink toward the floor.
    const exaggerated = Math.pow(normalized, 1.8);
    return Math.max(0.04, exaggerated * 0.96);
  });
}

async function computeWaveformPeaksFromBlob(blob: Blob, samples = WAVEFORM_SAMPLES): Promise<number[]> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioContext = new AudioContext();

  try {
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    return computeWaveformPeaks(audioBuffer.getChannelData(0), samples);
  } finally {
    void audioContext.close();
  }
}

// Minimum pixel span (bar + gap) a bar needs to stay visible instead of
// collapsing to sub-pixel width — the floating recorder card is narrow.
const MIN_BAR_SPAN_PX = 4;

function downsampleBars(bars: number[], count: number): number[] {
  if (count >= bars.length) return bars;
  const blockSize = bars.length / count;
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * blockSize);
    const end = Math.max(start + 1, Math.floor((index + 1) * blockSize));
    let peak = 0;
    for (let cursor = start; cursor < end; cursor += 1) {
      if (bars[cursor] > peak) peak = bars[cursor];
    }
    return peak;
  });
}

/** Waveform peaks for a take: stored ones if we have them, else decoded from the audio. */
function useWaveformBars(audioUrl: string, stored?: number[] | null): number[] | null {
  const [bars, setBars] = useState<number[] | null>(stored && stored.length > 0 ? stored : null);
  useEffect(() => {
    if (stored && stored.length > 0) {
      setBars(stored);
      return;
    }
    let cancelled = false;
    const abortController = new AbortController();
    setBars(null);
    (async () => {
      try {
        const response = await fetch(audioUrl, { signal: abortController.signal });
        const arrayBuffer = await response.arrayBuffer();
        const audioContext = new AudioContext();
        try {
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
          if (!cancelled) setBars(computeWaveformPeaks(audioBuffer.getChannelData(0)));
        } finally {
          void audioContext.close();
        }
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === 'AbortError')) {
          setBars(Array.from({ length: WAVEFORM_SAMPLES }, () => 0.3));
        }
      }
    })();
    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [audioUrl, stored]);
  return bars;
}

/* ───────────────────────── Player ───────────────────────── */

// Only one take plays at a time across the page.
let activeAudio: HTMLAudioElement | null = null;

/**
 * Drives one take's <audio>: smooth playhead, A–B loop and pitch-safe speed.
 * Times are in seconds.
 */
function useTakePlayer(fallbackDurationS: number) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRateState] = useState(1);
  const [loop, setLoopState] = useState<Loop | null>(null);
  const loopRef = useRef<Loop | null>(null);
  loopRef.current = loop;
  const rafRef = useRef(0);

  const duration = useCallback(() => {
    const el = audioRef.current;
    return el && isFinite(el.duration) && el.duration > 0 ? el.duration : fallbackDurationS;
  }, [fallbackDurationS]);

  const tick = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    const lp = loopRef.current;
    if (lp && el.currentTime >= lp.b) el.currentTime = lp.a;
    setTime(el.currentTime);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    if (activeAudio === audioRef.current) activeAudio = null;
  }, []);

  const play = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (activeAudio && activeAudio !== el) activeAudio.pause();
    activeAudio = el;
    const lp = loopRef.current;
    if (lp && (el.currentTime < lp.a || el.currentTime >= lp.b)) el.currentTime = lp.a;
    void el.play();
  }, []);
  const pause = useCallback(() => audioRef.current?.pause(), []);
  const toggle = useCallback(() => {
    if (audioRef.current?.paused) play();
    else pause();
  }, [play, pause]);
  const seek = useCallback((s: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(duration() - 0.05, s));
    setTime(el.currentTime);
  }, [duration]);
  const skip = useCallback((d: number) => seek((audioRef.current?.currentTime ?? 0) + d), [seek]);
  const setRate = useCallback((v: number) => {
    setRateState(v);
    if (audioRef.current) audioRef.current.playbackRate = v;
  }, []);
  const setLoop = useCallback((lp: Loop | null) => {
    const next = lp && lp.b - lp.a >= MIN_LOOP_S ? lp : null;
    setLoopState(next);
    const el = audioRef.current;
    if (next && el && (el.currentTime < next.a || el.currentTime > next.b)) {
      el.currentTime = next.a;
      setTime(next.a);
    }
  }, []);
  /** Loop a few seconds from a moment, e.g. a timed note, and start playing. */
  const loopFrom = useCallback((s: number, len = QUICK_LOOP_S) => {
    const a = Math.max(0, s);
    setLoop({ a, b: Math.min(duration(), a + len) });
    play();
  }, [duration, setLoop, play]);

  const audioProps = {
    ref: audioRef,
    preload: 'metadata' as const,
    onPlay: () => {
      setPlaying(true);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(tick);
    },
    onPause: () => {
      setPlaying(false);
      cancelAnimationFrame(rafRef.current);
      if (audioRef.current) setTime(audioRef.current.currentTime);
    },
    onEnded: () => {
      const el = audioRef.current;
      const lp = loopRef.current;
      if (el && lp) {
        el.currentTime = lp.a;
        void el.play();
        return;
      }
      setPlaying(false);
      cancelAnimationFrame(rafRef.current);
      if (el) el.currentTime = 0;
      setTime(0);
    },
    onSeeked: () => { if (audioRef.current) setTime(audioRef.current.currentTime); },
    onLoadedMetadata: () => {
      const el = audioRef.current;
      if (!el) return;
      el.playbackRate = rate;
      // Keep pitch when slowed down (on by default; older Safari needs the prefix).
      el.preservesPitch = true;
      (el as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    },
  };

  return { audioProps, playing, time, rate, loop, duration, play, pause, toggle, seek, skip, setRate, setLoop, loopFrom };
}
type TakePlayer = ReturnType<typeof useTakePlayer>;

interface TakeWaveformProps {
  audioUrl: string;
  storedBars?: number[] | null;
  player: TakePlayer;
  durationS: number;
  ariaLabel: string;
  pins?: { id: string; atS: number; label: string; onClick: () => void; jumpLabel: string }[];
}

/** Tap to seek, drag across to loop that section; timed notes sit on it as pins. */
function TakeWaveform({ audioUrl, storedBars, player, durationS, ariaLabel, pins = [] }: TakeWaveformProps) {
  const bars = useWaveformBars(audioUrl, storedBars);
  const [visibleBarCount, setVisibleBarCount] = useState(WAVEFORM_SAMPLES);
  const [selection, setSelection] = useState<Loop | null>(null);
  const barsContainerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x0: number; s0: number; moved: boolean; rect: DOMRect } | null>(null);

  useEffect(() => {
    const el = barsContainerRef.current;
    if (!el) return;
    function updateVisibleCount(width: number) {
      const fitted = Math.floor(width / MIN_BAR_SPAN_PX);
      setVisibleBarCount(Math.max(16, Math.min(WAVEFORM_SAMPLES, fitted)));
    }
    updateVisibleCount(el.offsetWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => updateVisibleCount(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fullBars = bars ?? Array.from({ length: WAVEFORM_SAMPLES }, () => 0.24);
  const renderedBars = downsampleBars(fullBars, visibleBarCount);
  const dur = durationS > 0 ? durationS : 1;
  const progress = Math.min(1, player.time / dur);
  const region = selection ?? player.loop;

  const toS = (clientX: number, rect: DOMRect) => Math.max(0, Math.min(1, (clientX - rect.left) / (rect.width || 1))) * dur;

  return (
    <div className="take-wave">
      <div
        className="take-wave__hit"
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(player.time)}
        aria-valuetext={formatTime(player.time * 1000)}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          dragRef.current = { x0: e.clientX, s0: toS(e.clientX, rect), moved: false, rect };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          if (Math.abs(e.clientX - d.x0) > 6) d.moved = true;
          if (d.moved) {
            const s = toS(e.clientX, d.rect);
            setSelection({ a: Math.min(d.s0, s), b: Math.max(d.s0, s) });
          }
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          dragRef.current = null;
          setSelection(null);
          if (!d) return;
          if (d.moved) {
            const s = toS(e.clientX, d.rect);
            player.setLoop({ a: Math.min(d.s0, s), b: Math.max(d.s0, s) });
            player.play();
          } else {
            player.seek(d.s0);
          }
        }}
        onPointerCancel={() => { dragRef.current = null; setSelection(null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); player.skip(5); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); player.skip(-5); }
          if (e.key === 'Home') { e.preventDefault(); player.seek(0); }
          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); player.toggle(); }
        }}
      >
        {region && (
          <span
            className="take-wave__loop"
            style={{ left: `${(region.a / dur) * 100}%`, width: `${((region.b - region.a) / dur) * 100}%` }}
          />
        )}
        <div className="take-wave__bars" aria-hidden="true" ref={barsContainerRef}>
          {renderedBars.map((height, index) => (
            <span
              key={index}
              className={`take-wave__bar${(index + 0.5) / renderedBars.length <= progress ? ' take-wave__bar--played' : ''}`}
              style={{ height: `${Math.round(height * 100)}%` }}
            />
          ))}
        </div>
        <span className="take-wave__head" style={{ left: `${progress * 100}%` }} aria-hidden="true" />
      </div>
      {pins.map((pin) => (
        <button
          key={pin.id}
          type="button"
          className="take-wave__pin"
          style={{ left: `${Math.min(100, (pin.atS / dur) * 100)}%` }}
          title={pin.label}
          aria-label={pin.jumpLabel}
          onClick={pin.onClick}
        />
      ))}
    </div>
  );
}

function PlayerTools({ player, durationS }: { player: TakePlayer; durationS: number }) {
  const { t } = useTranslation();
  return (
    <div className="take-tools">
      <button
        type="button"
        className={`take-chip${player.loop ? ' take-chip--on' : ''}`}
        onClick={() => (player.loop ? player.setLoop(null) : player.loopFrom(player.time, Math.min(QUICK_LOOP_S, durationS)))}
        title={player.loop ? t('recorder.stopLoop') : t('recorder.loopHint')}
        aria-pressed={!!player.loop}
      >
        <Repeat size={14} />
        {player.loop
          ? `${formatTime(player.loop.a * 1000)}–${formatTime(player.loop.b * 1000)}`
          : t('recorder.loop')}
      </button>
      <div className="take-speed" role="radiogroup" aria-label={t('recorder.speed')}>
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={player.rate === s}
            className={player.rate === s ? 'take-speed--on' : ''}
            onClick={() => player.setRate(s)}
          >
            {Math.round(s * 100)}%
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── A take in the list ───────────────────────── */

interface TakeRowProps {
  recording: SongRecording;
  title: string;
  number: number;
  open: boolean;
  fresh: boolean;
  currentUserId: string;
  bandId: string;
  songId: string;
  onToggleOpen: () => void;
  onDelete: (r: SongRecording) => void;
  onRename: (r: SongRecording, newName: string) => void;
}

function TakeRow({
  recording, title, number, open, fresh, currentUserId, bandId, songId, onToggleOpen, onDelete, onRename,
}: TakeRowProps) {
  const { t } = useTranslation();
  const durationS = recording.durationMs / 1000;
  const player = useTakePlayer(durationS);
  const [playWhenOpen, setPlayWhenOpen] = useState(false);
  const comments = useRecordingComments({ bandId, songId, recordingId: recording.id, enabled: open });
  const commentCount = comments.comments.length || recording.commentCount || 0;
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const { pause } = player;

  useEffect(() => {
    if (!open) pause();
  }, [open, pause]);

  // Play pressed on a closed row: open it, then play once its player exists.
  useEffect(() => {
    if (open && playWhenOpen) {
      setPlayWhenOpen(false);
      player.play();
    }
  }, [open, playWhenOpen, player]);

  function openRename() {
    setRenameValue(recording.name);
    setRenaming(true);
    setTimeout(() => renameInputRef.current?.select(), 0);
  }

  function confirmRename() {
    const nextName = renameValue.trim() || recording.name;
    if (nextName !== recording.name) onRename(recording, nextName);
    setRenaming(false);
  }

  async function confirmDelete() {
    const confirmed = await showConfirmToast(t('recorder.deleteConfirm', { name: recording.name }), {
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
    });
    if (confirmed) onDelete(recording);
  }

  const isMine = recording.recorder?.userId === currentUserId;
  const timedComments = comments.comments.filter((c) => c.atMs !== null);

  return (
    <li className={`take-row${open ? ' take-row--open' : ''}${fresh ? ' take-row--fresh' : ''}`}>
      {open && <audio src={recording.downloadUrl} {...player.audioProps} />}
      <div className="take-row__head">
        <button
          type="button"
          className="take-row__play"
          onClick={() => {
            if (open) player.toggle();
            else { setPlayWhenOpen(true); onToggleOpen(); }
          }}
          aria-label={player.playing ? t('recorder.pause') : t('recorder.playTake', { n: number })}
        >
          {player.playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" className="take-row__title" onClick={onToggleOpen} aria-expanded={open}>
          <strong>
            <span className="take-row__name">{title}</span>
            {fresh && <span className="take-saved"><Check size={12} /> {t('recorder.saved')}</span>}
          </strong>
          <span className="take-row__meta">
            {recording.recorder && (
              <RecorderAvatar avatar={recording.recorder.avatar} name={recording.recorder.displayName} size="sm" />
            )}
            {recording.recorder?.displayName && <span>{recording.recorder.displayName} ·</span>}
            <span>{formatLocaleDateTime(recording.createdAt)}</span>
          </span>
        </button>
        <span className="take-row__dur">{formatTime(open ? player.time * 1000 : recording.durationMs)}</span>
        {!open && commentCount > 0 && (
          <span className="take-row__badge" title={t('recorder.commentCount', { count: commentCount })}>
            <MessageSquare size={11} />{commentCount}
          </span>
        )}
        <ChevronDown size={16} className="take-row__chev" aria-hidden="true" />
      </div>

      {open && (
        <div className="take-row__body">
          <TakeWaveform
            audioUrl={recording.downloadUrl}
            storedBars={recording.waveformBars}
            player={player}
            durationS={durationS}
            ariaLabel={t('recorder.seekOrLoop')}
            pins={durationS > 0 ? timedComments.map((c) => ({
              id: c.id,
              atS: c.atMs! / 1000,
              label: `${formatTime(c.atMs!)} — ${c.body}`,
              jumpLabel: t('recorder.jumpToComment', { time: formatTime(c.atMs!) }),
              onClick: () => player.seek(c.atMs! / 1000),
            })) : []}
          />
          <div className="take-times">
            <span>{formatTime(player.time * 1000)}</span>
            <span>{formatTime(recording.durationMs)}</span>
          </div>
          <div className="take-transport">
            <button type="button" className="take-icon" onClick={() => player.skip(-5)} aria-label={t('recorder.back5')}>
              <RotateCcw size={18} />
            </button>
            <button type="button" className="take-transport__play" onClick={player.toggle} aria-label={player.playing ? t('recorder.pause') : t('recorder.play')}>
              {player.playing ? <Pause size={22} /> : <Play size={22} />}
            </button>
            <button type="button" className="take-icon" onClick={() => player.skip(5)} aria-label={t('recorder.forward5')}>
              <RotateCw size={18} />
            </button>
          </div>
          <PlayerTools player={player} durationS={durationS} />

          <div className="take-file">
            {renaming ? (
              <input
                ref={renameInputRef}
                className="player-name-input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={confirmRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') confirmRename();
                  if (e.key === 'Escape') setRenaming(false);
                }}
                aria-label={t('recorder.renameRecording')}
              />
            ) : (
              <span className="take-file__name" title={recording.name}>{recording.name}</span>
            )}
            {isMine && !renaming && (
              <button
                type="button"
                className="take-icon"
                onClick={openRename}
                aria-label={t('recorder.renameRecordingName', { name: recording.name })}
                title={t('common.rename')}
              >
                <Pencil size={14} />
              </button>
            )}
            {isMine && (
              <button
                type="button"
                className="take-icon take-icon--danger"
                onClick={() => { void confirmDelete(); }}
                aria-label={t('recorder.deleteRecordingName', { name: recording.name })}
                title={t('common.delete')}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>

          <RecordingCommentsSection
            comments={comments}
            currentUserId={currentUserId}
            currentPlayheadMs={player.time * 1000}
            onSeek={(ms) => player.seek(ms / 1000)}
            onLoopFrom={(ms) => player.loopFrom(ms / 1000, Math.min(QUICK_LOOP_S, durationS))}
          />
        </div>
      )}
    </li>
  );
}

interface RecordingCommentsSectionProps {
  comments: ReturnType<typeof useRecordingComments>;
  currentUserId: string;
  currentPlayheadMs: number;
  onSeek: (ms: number) => void;
  onLoopFrom: (ms: number) => void;
}

function RecordingCommentsSection({
  comments,
  currentUserId,
  currentPlayheadMs,
  onSeek,
  onLoopFrom,
}: RecordingCommentsSectionProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const [pinToTime, setPinToTime] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const body = draft.trim();
    if (!body || submitting) return;
    setSubmitting(true);
    try {
      if (await comments.add(body, pinToTime ? Math.round(currentPlayheadMs) : null)) setDraft('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="recording-comments">
      {comments.loading ? (
        <p className="recording-comments-empty">{t('common.loading')}</p>
      ) : comments.error ? (
        <p className="recording-comments-empty">{comments.error}</p>
      ) : comments.comments.length === 0 ? (
        <p className="recording-comments-empty">{t('recorder.noComments')}</p>
      ) : (
        <ul className="recording-comments-list">
          {comments.comments.map((comment) => (
            <li key={comment.id} className="recording-comment">
              {comment.atMs !== null && (
                <button
                  type="button"
                  className="recording-comment-timestamp"
                  onClick={() => onSeek(comment.atMs!)}
                >
                  {formatTime(comment.atMs)}
                </button>
              )}
              <div className="recording-comment-text">
                <strong>{comment.authorDisplayName || t('songHistory.someone')}</strong>
                <p className="recording-comment-body">{comment.body}</p>
              </div>
              {comment.atMs !== null && (
                <button
                  type="button"
                  className="take-icon take-icon--sm"
                  onClick={() => onLoopFrom(comment.atMs!)}
                  aria-label={t('recorder.loopFrom', { time: formatTime(comment.atMs) })}
                  title={t('recorder.loopFrom', { time: formatTime(comment.atMs) })}
                >
                  <Repeat size={13} />
                </button>
              )}
              {comment.authorUserId === currentUserId && (
                <button
                  type="button"
                  className="take-icon take-icon--sm"
                  onClick={() => { void comments.remove(comment.id); }}
                  aria-label={t('recorder.deleteComment')}
                >
                  <X size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="recording-comment-form">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('recorder.commentPlaceholder')}
          rows={2}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <label className="recording-comment-pin">
          <input type="checkbox" checked={pinToTime} onChange={(e) => setPinToTime(e.target.checked)} />
          {t('recorder.pinTo', { time: formatTime(currentPlayheadMs) })}
        </label>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => { void submit(); }}
          disabled={!draft.trim() || submitting}
        >
          {submitting ? t('recorder.posting') : t('recorder.post')}
        </button>
      </div>
    </div>
  );
}

/* ───────────────────────── Recorder ───────────────────────── */

export default function SongRecorder({ song, user, bandId }: Props) {
  const { t } = useTranslation();
  const { recordings, loading, uploading, uploadError, uploadRecording, deleteRecording, renameRecording } = useSongRecordings({
    bandId,
    songId: song.id,
  });
  const storageQuotaBytes = user.storageQuotaBytes;
  const { usedBytes } = useStorageUsage(user.id, storageQuotaBytes, bandId);
  // The recorder's onstop handler is created when recording starts, so read
  // values that can change meanwhile through refs.
  const usedBytesRef = useRef(usedBytes);
  usedBytesRef.current = usedBytes;

  const [recState, setRecState] = useState<RecorderState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [liveBars, setLiveBars] = useState<number[]>([]);

  // A take that failed to save, kept so it can be played, renamed and retried.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [failedTake, setFailedTake] = useState<PendingTake | null>(null);
  const [failedName, setFailedName] = useState('');
  const [error, setError] = useState<string | null>(uploadError);

  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const openedFirstRef = useRef(false);

  useEffect(() => {
    if (uploadError) setError(uploadError);
  }, [uploadError]);

  // Open the newest take once the list first loads.
  useEffect(() => {
    if (!openedFirstRef.current && recordings.length > 0) {
      openedFirstRef.current = true;
      setOpenId(recordings[0].id);
    }
  }, [recordings]);

  // The "Saved" mark fades after a few seconds; the take stays open at the top.
  useEffect(() => {
    if (!freshId) return;
    const id = setTimeout(() => setFreshId(null), 4000);
    return () => clearTimeout(id);
  }, [freshId]);

  // Recording/unsaved state lives only in memory (MediaRecorder blob, not yet
  // saved) — a background app reload would silently drop it with no warning.
  useEffect(() => {
    if (recState === 'idle') return;
    const askFirst = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', askFirst);
    const markSafe = markReloadUnsafe();
    return () => {
      window.removeEventListener('beforeunload', askFirst);
      markSafe();
    };
  }, [recState]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const elapsedStartRef = useRef<number>(0);
  const meterRafRef = useRef(0);
  const lastLivePushRef = useRef(0);
  const failedUrlRef = useRef<string | null>(null);
  failedUrlRef.current = failedUrl;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const failedPlayer = useTakePlayer((failedTake?.durationMs ?? 0) / 1000);

  // Default names look like "Song - 2026-12-18 09:34"; those show as "Take N".
  const defaultNamePattern = useMemo(
    () => new RegExp(`^${escapeRegExp(song.title)} - \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$`),
    [song.title],
  );

  const stopStream = useCallback(() => {
    cancelAnimationFrame(meterRafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  }, []);

  // Closing the recorder, or moving to another song, ends the recording like Stop does, so the take is saved.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
      stopStream();
      if (failedUrlRef.current) URL.revokeObjectURL(failedUrlRef.current);
    };
  }, [stopStream]);

  const meterTick = useCallback(() => {
    const now = performance.now();
    setElapsed(Date.now() - elapsedStartRef.current);
    const analyser = analyserRef.current;
    if (analyser && now - lastLivePushRef.current > 70) {
      lastLivePushRef.current = now;
      const buf = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i += 1) peak = Math.max(peak, Math.abs(buf[i]));
      const level = Math.min(1, peak * 1.3);
      setLiveBars((prev) => [...prev.slice(-(LIVE_BARS - 1)), Math.max(0.06, level)]);
    }
    meterRafRef.current = requestAnimationFrame(meterTick);
  }, []);

  function clearFailedTake() {
    if (failedUrlRef.current) URL.revokeObjectURL(failedUrlRef.current);
    setFailedUrl(null);
    setFailedTake(null);
  }

  /** Keep a take that could not be saved, so it can be played, renamed and retried. */
  function keepFailedTake(take: PendingTake, message: string) {
    if (!mountedRef.current) {
      toast.error(t('recorder.closedTakeFailed', { title: song.title, error: message }));
      return;
    }
    if (failedUrlRef.current) URL.revokeObjectURL(failedUrlRef.current);
    setFailedUrl(URL.createObjectURL(take.blob));
    setFailedTake(take);
    setFailedName(take.name);
    setError(message);
    setRecState('failed');
  }

  /** Save a take straight away: stopping a recording (or picking a file) saves it, no confirm step. */
  async function saveTake(take: PendingTake) {
    setError(null);
    setRecState('saving');
    if (usedBytesRef.current + take.blob.size > storageQuotaBytes) {
      keepFailedTake(take, t('serverErrors.storageQuotaExceeded', {
        used: Math.round(usedBytesRef.current / (1024 * 1024)),
        quota: Math.round(storageQuotaBytes / (1024 * 1024)),
      }));
      return;
    }
    const displayName = user.fullName?.trim() || user.username?.trim() || user.email;
    const name = take.name.trim() || `${song.title} - ${formatDateTime(new Date())}`;
    try {
      const saved = await uploadRecording(
        take.blob,
        name,
        take.durationMs,
        { userId: user.id, displayName, avatar: user.avatar },
        take.waveformBars ?? undefined,
      );
      if (!mountedRef.current) {
        toast.success(t('recorder.closedTakeSaved', { title: song.title }));
        return;
      }
      clearFailedTake();
      if (saved) {
        openedFirstRef.current = true;
        setOpenId(saved.id);
        setFreshId(saved.id);
      }
      setRecState('idle');
    } catch (err) {
      keepFailedTake(take, err instanceof Error ? err.message : t('recorder.saveFailed'));
    }
  }

  const startingRef = useRef(false);

  async function startRecording() {
    if (startingRef.current) return;
    setError(null);
    const unavailableReason = getMicrophoneUnavailableReason();
    if (unavailableReason) {
      setError(unavailableReason);
      return;
    }
    startingRef.current = true;
    try {
      setAudioSessionType('play-and-record');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 48000,
        },
      });

      streamRef.current = stream;
      const ctx = await createResumedAudioContext({ sampleRate: 48000 });
      audioCtxRef.current = ctx;
      if (!mountedRef.current) {
        stopStream();
        return;
      }
      const source = ctx.createMediaStreamSource(stream);

      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 80;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.1;

      const dest = ctx.createMediaStreamDestination();
      source.connect(hpf);
      hpf.connect(limiter);
      limiter.connect(dest);

      // Level meter for the live strip; taps the same signal that is recorded.
      if (typeof ctx.createAnalyser === 'function') {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        limiter.connect(analyser);
        analyserRef.current = analyser;
      }

      // Safari's MediaRecorder only produces MP4/AAC — it cannot make WebM at all, and
      // passing an unsupported mimeType throws. Negotiate a format the browser can
      // actually record (or let it pick its own and read it back).
      const preferredMime = pickRecordingMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(dest.stream, { mimeType: preferredMime })
        : new MediaRecorder(dest.stream);
      const mime = recorder.mimeType || preferredMime || 'audio/webm';
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const durationMs = Date.now() - elapsedStartRef.current;
        // Prefer the recorder's own reported type (most accurate after recording); fall
        // back to the negotiated one. Strip codec params for a clean, server-accepted mime.
        const recordedMime = (recorder.mimeType || mime).split(';')[0].trim() || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        const name = `${song.title} - ${formatDateTime(new Date())}`;
        stopStream();
        setRecState('saving');
        const saved = markReloadUnsafe();
        void computeWaveformPeaksFromBlob(blob)
          .catch((err) => {
            console.error('Failed to compute waveform peaks:', err);
            return null;
          })
          .then((waveformBars) => saveTake({ blob, name, durationMs, waveformBars }))
          .finally(saved);
      };

      // Stop any take that's playing so it isn't recorded too.
      activeAudio?.pause();
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      elapsedStartRef.current = Date.now();
      lastLivePushRef.current = 0;
      setElapsed(0);
      setLiveBars([]);
      meterRafRef.current = requestAnimationFrame(meterTick);

      setRecState('recording');
    } catch (err) {
      stopStream();
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg.toLowerCase().includes('denied') ? t('recorder.micDenied') : t('recorder.micError', { error: msg }));
    } finally {
      startingRef.current = false;
    }
  }

  function stopRecording() {
    cancelAnimationFrame(meterRafRef.current);
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    if (!file.type.startsWith('audio/')) {
      setError(t('recorder.selectAudio'));
      return;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioContext = new AudioContext();
      let audioBuffer: AudioBuffer;
      try {
        audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      } finally {
        void audioContext.close();
      }

      await saveTake({
        blob: file,
        name: file.name.replace(/\.[^./]+$/, ''),
        durationMs: audioBuffer.duration * 1000,
        waveformBars: computeWaveformPeaks(audioBuffer.getChannelData(0)),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(t('recorder.readAudioFailed', { error: msg }));
    }
  }

  function discardFailedTake() {
    clearFailedTake();
    setError(null);
    setRecState('idle');
  }

  function retrySave() {
    if (!failedTake) return;
    void saveTake({ ...failedTake, name: failedName });
  }

  return (
    <div className="song-recorder">
      {/* ── Record deck ─────────────────────────────── */}
      <div className={`take-deck take-deck--${recState}`}>
        {recState === 'idle' && (
          <>
            <button type="button" className="take-deck__rec" onClick={() => { void startRecording(); }} aria-label={t('recorder.recordTake')}>
              <span />
            </button>
            <p className="take-deck__hint">{t('recorder.tapToRecord')}</p>
            <button type="button" className="take-deck__upload" onClick={() => fileInputRef.current?.click()}>
              <Upload size={13} /> {t('recorder.uploadFile')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => { void handleFileSelected(e); }}
              style={{ display: 'none' }}
              aria-label={t('recorder.uploadAudio')}
            />
          </>
        )}

        {(recState === 'recording' || recState === 'saving') && (
          <>
            <div className="take-deck__live" aria-hidden="true">
              {liveBars.map((v, i) => <span key={i} style={{ height: `${Math.round(v * 100)}%` }} />)}
            </div>
            <div className="take-deck__row">
              {recState === 'recording' ? (
                <>
                  <span className="take-deck__dot" aria-hidden="true" />
                  <span className="take-deck__time" role="timer">{formatTime(elapsed)}</span>
                  <button type="button" className="take-deck__stop" onClick={stopRecording} aria-label={t('recorder.stopAndSave')}>
                    <Square size={18} fill="currentColor" />
                  </button>
                </>
              ) : (
                <span className="take-deck__saving" role="status">
                  <Loader2 size={15} className="recorder-spinner" /> {t('recorder.savingTake')}
                </span>
              )}
            </div>
          </>
        )}

        {recState === 'failed' && failedUrl && failedTake && (
          <div className="take-failed">
            <audio src={failedUrl} {...failedPlayer.audioProps} />
            <div className="take-failed__player">
              <button
                type="button"
                className="take-row__play"
                onClick={failedPlayer.toggle}
                aria-label={failedPlayer.playing ? t('recorder.pausePreview') : t('recorder.playPreview')}
              >
                {failedPlayer.playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <TakeWaveform
                audioUrl={failedUrl}
                storedBars={failedTake.waveformBars}
                player={failedPlayer}
                durationS={failedTake.durationMs / 1000}
                ariaLabel={t('recorder.seekPreview')}
              />
              <span className="take-row__dur">{formatTime(failedTake.durationMs)}</span>
            </div>
            <input
              className="recorder-name-input"
              value={failedName}
              onChange={(e) => setFailedName(e.target.value)}
              placeholder={t('recorder.namePlaceholder')}
              aria-label={t('recorder.namePlaceholder')}
            />
            <div className="recorder-save-actions">
              <button className="rec-btn rec-btn--save" onClick={retrySave} disabled={uploading}>
                <RotateCw size={14} /> {uploading ? t('common.saving') : t('recorder.retrySave')}
              </button>
              <button className="rec-btn rec-btn--reset" onClick={discardFailedTake}>
                <X size={14} /> {t('recorder.discard')}
              </button>
            </div>
          </div>
        )}

        {error && <p className="recorder-error">{error}</p>}
      </div>

      {/* ── Takes ───────────────────────────────────── */}
      <div className="recordings-section">
        <div className="recordings-header">
          <h2><span>{t('recorder.title')}</span></h2>
        </div>
        {loading ? (
          <p className="no-recordings">{t('common.loading')}</p>
        ) : recordings.length === 0 ? (
          <p className="no-recordings">{t('recorder.none')}</p>
        ) : (
          <ul className="take-list">
            {recordings.map((rec, index) => {
              const number = recordings.length - index;
              return (
                <TakeRow
                  key={rec.id}
                  recording={rec}
                  number={number}
                  title={defaultNamePattern.test(rec.name) ? t('recorder.takeN', { n: number }) : rec.name}
                  open={openId === rec.id}
                  fresh={freshId === rec.id}
                  currentUserId={user.id}
                  bandId={bandId}
                  songId={song.id}
                  onToggleOpen={() => setOpenId((cur) => (cur === rec.id ? null : rec.id))}
                  onDelete={deleteRecording}
                  onRename={renameRecording}
                />
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
