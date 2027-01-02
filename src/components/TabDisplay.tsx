import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { Pencil, Play, Repeat, Square } from 'lucide-react';
import { playTab, stopPlayback, preloadSampler } from '../lib/midiPlayer';
import { transposeTabLines } from '../utils/tabParser';
import { useTranslation } from 'react-i18next';

interface Props {
  tabLines: string[];
  transpose?: number;
  /** Fret of a capo that moved the song: the frets shown count from it, and sound that much higher. */
  capo?: number;
  bpm?: number;
  timeSignature?: string;
  showPlayback?: boolean;
  onEdit?: () => void;
}

function extractLinePrefix(line: string): { prefix: string; content: string } {
  const match = line.match(/^[eEbBgGdDaA]\s*[|:]\s*/);
  if (!match) return { prefix: '', content: line.replace(/\|$/, '') };
  return { prefix: match[0], content: line.slice(match[0].length).replace(/\|$/, '') };
}


export default function TabDisplay({
  tabLines,
  transpose = 0,
  capo = 0,
  bpm = 120,
  showPlayback = true,
  onEdit,
}: Props) {
  const { t } = useTranslation();
  useEffect(() => { void preloadSampler(); }, []);

  const moved = useMemo(() => transposeTabLines(tabLines, transpose - capo), [tabLines, transpose, capo]);
  const { octaves } = moved;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoopingRef = useRef(false);
  // playRef holds the latest startOnce so the timer callback can recurse without stale closures
  const playRef = useRef<() => Promise<void>>();

  const startOnce = useCallback(async () => {
    const durationMs = await playTab(tabLines, bpm, transpose + octaves * 12);
    if (durationMs > 0) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (isLoopingRef.current) {
          playRef.current?.();
        } else {
          setIsPlaying(false);
        }
      }, durationMs);
    } else {
      setIsPlaying(false);
    }
  }, [tabLines, transpose, octaves, bpm]);

  playRef.current = startOnce;

  const handlePlay = useCallback(async () => {
    if (isPlaying) {
      stopPlayback();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsPlaying(false);
      return;
    }

    setIsPlaying(true);
    await startOnce();
  }, [isPlaying, startOnce]);

  function toggleLoop() {
    const next = !isLooping;
    setIsLooping(next);
    isLoopingRef.current = next;
  }

  const split = moved.lines.map(extractLinePrefix);
  const contents = split.map(({ content }) => content);
  const maxContentLength = contents.reduce((max, c) => Math.max(max, c.length), 0);
  const displayLines = split.map(({ prefix, content }) => `${prefix}${content.padEnd(maxContentLength, '-')}`);

  return (
    <div className="tab-block">
      {octaves > 0 && <p className="tab-octave">{t('tabs.octavesHigher', { count: octaves })}</p>}
      <pre className="tab-content">
        {displayLines.join('\n')}
      </pre>
      {showPlayback && (
        <div className="tab-playback-controls">
          <button
            type="button"
            className={`tab-play-btn${isPlaying ? ' tab-play-btn--playing' : ''}`}
            onClick={handlePlay}
            title={isPlaying ? t('tabs.stopPlayback') : t('tabs.playTab')}
          >
            {isPlaying
              ? <Square size={12} fill="currentColor" />
              : <Play size={12} fill="currentColor" />}
            {isPlaying ? t('tabs.stop') : t('tabs.play')}
          </button>
          <button
            type="button"
            className={`tab-loop-btn${isLooping ? ' tab-loop-btn--active' : ''}`}
            onClick={toggleLoop}
            title={isLooping ? t('tabs.disableLoop') : t('tabs.enableLoop')}
          >
            <Repeat size={12} />
          </button>
          {onEdit && (
            <button
              type="button"
              className="tab-edit-btn"
              onClick={onEdit}
              title={t('tabs.editTab')}
            >
              <Pencil size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
