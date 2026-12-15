import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX, Plus, Minus } from 'lucide-react';
import { parseBeatsPerBar } from '../utils/metronome';
import { createResumedAudioContext, resumeAudioContext, setAudioSessionType } from '../lib/webAudio';
import { useTranslation } from 'react-i18next';

interface Props {
  tempo?: number;
  timeSignature?: string;
  className?: string;
  /** When provided, syncs the metronome start/stop to external playback */
  isPlaying?: boolean;
}

export default function VisualMetronome({ tempo, timeSignature, className = '', isPlaying }: Props) {
  const { t } = useTranslation();
  const baseBpm = typeof tempo === 'number' && Number.isFinite(tempo) && tempo > 0
    ? Math.round(tempo)
    : null;
  // BPM is managed locally and never persisted to song data.
  // Tempo overrides are session-only and reset when the song changes.
  const [bpm, setBpm] = useState<number>(baseBpm ?? 80);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(String(bpm));
  const editInputRef = useRef<HTMLInputElement>(null);
  const beatsPerBar = useMemo(() => parseBeatsPerBar(timeSignature), [timeSignature]);
  const [isRunning, setIsRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState(0);
  const [tick, setTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // The click sound is scheduled from a setInterval tick, which is not a user gesture —
  // Safari would create the AudioContext there in the suspended state and never play.
  // Create (and resume) it from the button press that turns sound on / starts the beat.
  function primeAudio() {
    setAudioSessionType('playback');
    if (!audioCtxRef.current) {
      void createResumedAudioContext()
        .then((ctx) => { audioCtxRef.current = ctx; })
        .catch(() => {});
    } else {
      resumeAudioContext(audioCtxRef.current);
    }
  }

  function playClick(isDownbeat: boolean) {
    if (!soundEnabled) return;
    try {
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      resumeAudioContext(ctx);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = isDownbeat ? 1000 : 800;
      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.06);
    } catch {
      // AudioContext may be unavailable in some environments
    }
  }

  useEffect(() => {
    if (!baseBpm) return;
    setBpm(baseBpm);
    setEditValue(String(baseBpm));
  }, [baseBpm]);

  useEffect(() => {
    setActiveBeat(0);
  }, [bpm, beatsPerBar]);

  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close();
    };
  }, []);

  // Sync to external playback: start/stop and reset beat on play
  useEffect(() => {
    if (isPlaying === undefined) return;
    if (isPlaying) {
      setActiveBeat(0);
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isRunning) return;

    const intervalMs = Math.max(80, Math.round(60000 / bpm));
    const intervalId = window.setInterval(() => {
      setActiveBeat((previous) => {
        const next = (previous + 1) % beatsPerBar;
        playClick(next === 0);
        return next;
      });
      setTick((t) => t + 1);
    }, intervalMs);

    return () => window.clearInterval(intervalId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm, beatsPerBar, isRunning, soundEnabled]);

  const handleTempoClick = () => {
    setIsEditing(true);
    setEditValue(String(bpm));
  };

  const handleTempoCommit = () => {
    const parsed = Number.parseInt(editValue, 10);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 300) {
      setBpm(Math.round(parsed));
    }
    setIsEditing(false);
  };

  const handleTempoKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleTempoCommit();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
    }
  };

  const handleTempoIncrement = (delta: number) => {
    const newBpm = Math.max(30, Math.min(300, bpm + delta));
    setBpm(newBpm);
  };

  return (
    <div className={`visual-metronome ${className}`.trim()}>
      <button
        type="button"
        className="visual-metronome-toggle"
        onClick={() => { primeAudio(); setIsRunning((value) => !value); }}
        aria-label={isRunning ? t('metronome.pauseVisual') : t('metronome.startVisual')}
        title={isRunning ? t('metronome.pause') : t('metronome.start')}
      >
        {isRunning ? <Pause size={14} /> : <Play size={14} />}
      </button>

      <button
        type="button"
        className={`visual-metronome-sound${soundEnabled ? ' is-active' : ''}`}
        onClick={() => { primeAudio(); setSoundEnabled((v) => !v); }}
        aria-label={soundEnabled ? t('metronome.disableSound') : t('metronome.enableSound')}
        title={soundEnabled ? t('metronome.soundOn') : t('metronome.soundOff')}
      >
        {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
      </button>

      <div className="visual-metronome-readout">
        <span
          key={isRunning ? tick : 'idle'}
          className={`visual-metronome-light${isRunning ? ' is-running' : ''}${isRunning && activeBeat === 0 ? ' is-downbeat' : ''}`}
          aria-hidden="true"
        />
        <div className="visual-metronome-tempo-controls">
          <button
            type="button"
            className="visual-metronome-tempo-btn"
            onClick={() => handleTempoIncrement(-1)}
            title={t('metronome.decreaseTitle')}
            aria-label={t('metronome.decrease')}
          >
            <Minus size={12} />
          </button>
          {isEditing ? (
            <input
              ref={editInputRef}
              type="number"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={handleTempoCommit}
              onKeyDown={handleTempoKeyDown}
              autoFocus
              className="visual-metronome-tempo-input"
              min="30"
              max="300"
            />
          ) : (
            <button
              type="button"
              className="visual-metronome-tempo-display"
              onClick={handleTempoClick}
              title={t('metronome.editTitle')}
              aria-label={t('metronome.edit')}
            >
              ♩ {bpm} bpm
            </button>
          )}
          <button
            type="button"
            className="visual-metronome-tempo-btn"
            onClick={() => handleTempoIncrement(1)}
            title={t('metronome.increaseTitle')}
            aria-label={t('metronome.increase')}
          >
            <Plus size={12} />
          </button>
        </div>
      </div>

      <div className="visual-metronome-beats" aria-hidden="true">
        {Array.from({ length: beatsPerBar }).map((_, index) => (
          <span
            key={`${beatsPerBar}-${index}`}
            className={`visual-metronome-beat${index === activeBeat ? ' is-active' : ''}${index === 0 ? ' is-downbeat' : ''}`}
          />
        ))}
      </div>
    </div>
  );
}
