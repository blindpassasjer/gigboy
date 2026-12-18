import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Metronome as MetronomeIcon, X } from 'lucide-react';
import '@radix-ui/themes/tokens.css';
import '../../src/index.css';
import '../../src/i18n';
import './preview.css';
import VisualMetronome from '../../src/components/VisualMetronome';
import { PadsMetronome, PendulumMetronome, RingMetronome } from './concepts';

const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'stage', label: 'Stage' },
];
const SIGS = ['3/4', '4/4', '6/8', '7/8'];

function ToolCard({ title, blurb, children, old }: { title: string; blurb: string; children: ReactNode; old?: boolean }) {
  return (
    <article className={`pv-card${old ? ' pv-old' : ''}`}>
      <h2>{title}</h2>
      <p className="pv-blurb">{blurb}</p>
      <div className="pv-tool">
        <div className="pv-tool-head">
          <span><MetronomeIcon size={13} /> Metronome</span>
          <X size={14} aria-hidden="true" />
        </div>
        {children}
      </div>
    </article>
  );
}

function Preview() {
  const [theme, setTheme] = useState('dark');
  const [sig, setSig] = useState('4/4');
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  const beats = Number(sig.split('/')[0]);
  const bpm = 96;
  return (
    <main className="pv">
      <header className="pv-head">
        <h1>Metronome preview</h1>
        <p>
          Three directions for the song metronome, each working, next to the one in the app now (C, the pads, shipped in 0.5.4). Press play on any of them
          (only one plays at a time) and try changing the tempo while it runs.
        </p>
      </header>
      <section className="pv-panel" aria-label="Preview settings">
        <div className="pv-row">
          <span>Theme</span>
          <div className="pv-seg" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} className={theme === t.id ? 'on' : ''} onClick={() => setTheme(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
        <div className="pv-row">
          <span>Song in</span>
          <div className="pv-seg" role="radiogroup" aria-label="Time signature">
            {SIGS.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={sig === s} className={sig === s ? 'on' : ''} onClick={() => setSig(s)}>{s}</button>
            ))}
          </div>
        </div>
      </section>
      <section className="pv-grid">
        <ToolCard title="A · Pendulum" blurb="A classic wind-up metronome. The arm swings to the beat and the lamp on each side lights as it lands. The sliding weight is the tempo control.">
          <PendulumMetronome beatsPerBar={beats} initialBpm={bpm} />
        </ToolCard>
        <ToolCard title="B · Beat ring" blurb="One lap of the ring is one bar. Each arc is a beat, a light runs round it, and the ring itself turns like a knob to set the tempo.">
          <RingMetronome beatsPerBar={beats} initialBpm={bpm} />
        </ToolCard>
        <ToolCard title="C · Pads" blurb="Drum machine style: a big pad per beat that flashes as it plays, each one tappable for accent, soft or silent, with a sliding tempo ruler.">
          <PadsMetronome beatsPerBar={beats} initialBpm={bpm} />
        </ToolCard>
        <ToolCard title="In the app now" blurb="The metronome in the song view today, for comparison." old>
          <VisualMetronome tempo={bpm} timeSignature={sig} className="song-view-metronome" />
        </ToolCard>
      </section>
      <p className="pv-foot">All three also get: tap tempo, clicks per beat (quarters, eighths, triplets, sixteenths), and a click that is timed on the audio clock so it stays steady.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
