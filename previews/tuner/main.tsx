import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@radix-ui/themes/tokens.css';
import '../../src/index.css';
import '../../src/i18n';
import './preview.css';
import VisualTuner from '../../src/components/VisualTuner';
import OldVisualTuner from './OldVisualTuner';
import { TUNINGS, midiToFrequency } from '../../src/lib/tuner';

/* ---------- Test tone: a fake "microphone" both tuners listen to ---------- */

type Source = 'tone' | 'mic';
const state = { source: 'tone' as Source };

let ctx: AudioContext | null = null;
let osc: OscillatorNode | null = null;
let lfoGain: GainNode | null = null;
let noiseGain: GainNode | null = null;
let monitor: GainNode | null = null;
let level: GainNode | null = null;
let dest: MediaStreamAudioDestinationNode | null = null;

function ensureTone(): MediaStreamAudioDestinationNode {
  if (ctx && dest) {
    void ctx.resume();
    return dest;
  }
  ctx = new AudioContext();
  osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  level = ctx.createGain();
  level.gain.value = 0.45;

  // Vibrato: an LFO swinging the pitch by a few cents, like a wobbly real string.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5.5;
  lfoGain = ctx.createGain();
  lfoGain.gain.value = 0;
  lfo.connect(lfoGain).connect(osc.detune);

  // Room noise.
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const channel = noiseBuffer.getChannelData(0);
  for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;
  noiseGain = ctx.createGain();
  noiseGain.gain.value = 0;

  dest = ctx.createMediaStreamDestination();
  monitor = ctx.createGain();
  monitor.gain.value = 0;
  osc.connect(filter).connect(level);
  noise.connect(noiseGain).connect(level);
  level.connect(dest);
  level.connect(monitor).connect(ctx.destination);
  osc.start();
  lfo.start();
  noise.start();
  void ctx.resume();
  return dest;
}

const realGetUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
if (!navigator.mediaDevices) {
  // Sandboxed frames may hide mediaDevices entirely; the test string still needs it.
  try { Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true }); } catch { /* ignore */ }
}
if (navigator.mediaDevices) {
  navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    if (state.source === 'tone') {
      const stream = ensureTone().stream.clone();
      applyLatest();
      return stream;
    }
    if (!realGetUserMedia) throw new Error('No microphone');
    return realGetUserMedia(constraints);
  };
}
// Browsers only let audio start after a click; any click on the page will do.
// Once the tone exists, push the current controls into it.
let applyLatest = () => {};
document.addEventListener('pointerdown', () => {
  if (state.source === 'tone') ensureTone();
  window.setTimeout(() => applyLatest(), 0);
}, true);

/* ---------- Page ---------- */

const NOTES = [
  { group: 'Guitar', strings: TUNINGS.guitar },
  { group: 'Bass', strings: TUNINGS.bass },
  { group: 'Ukulele', strings: [...TUNINGS.ukulele].sort((a, b) => a.midi - b.midi) },
];

function Preview() {
  const [source, setSource] = useState<Source>('tone');
  const [target, setTarget] = useState(40);
  const [detune, setDetune] = useState(-25);
  const [wobble, setWobble] = useState(true);
  const [noisy, setNoisy] = useState(false);
  const [hear, setHear] = useState(false);
  const [silent, setSilent] = useState(false);
  const [runKey, setRunKey] = useState(0);

  // Push the controls into the running tone (it starts on the first click).
  const apply = () => {
    if (!ctx || !osc) return;
    const now = ctx.currentTime;
    osc.frequency.setTargetAtTime(midiToFrequency(target + detune / 100), now, 0.03);
    lfoGain!.gain.setTargetAtTime(wobble ? 9 : 0, now, 0.03);
    noiseGain!.gain.setTargetAtTime(noisy ? 0.18 : 0, now, 0.03);
    level!.gain.setTargetAtTime(silent ? 0 : 0.45, now, 0.01);
    monitor!.gain.setTargetAtTime(hear ? 0.5 : 0, now, 0.03);
  };
  applyLatest = apply;
  useEffect(apply);

  const changeSource = (next: Source) => {
    state.source = next;
    setSource(next);
    setRunKey((k) => k + 1); // remount the tuners so they pick up the new input
  };

  return (
    <main className="pv">
      <header className="pv-head">
        <h1>Tuner preview</h1>
        <p>
          The headstock tuner next to the one it replaced, both listening to the same sound. Press
          <b> Start tuner</b> on both, then move the pitch slider. On the new one, tap a peg to pick that
          string and hear its note, or leave <b>Auto</b> on and it finds the string for you.
        </p>
      </header>

      <section className="pv-panel" aria-label="Sound source">
        <div className="pv-seg" role="radiogroup" aria-label="Listen to">
          <button type="button" role="radio" aria-checked={source === 'tone'} className={source === 'tone' ? 'on' : ''} onClick={() => changeSource('tone')}>Test string</button>
          <button type="button" role="radio" aria-checked={source === 'mic'} className={source === 'mic' ? 'on' : ''} onClick={() => changeSource('mic')}>My microphone</button>
        </div>

        {source === 'tone' ? (
          <>
            <label className="pv-row">
              <span>String</span>
              <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
                {NOTES.map((group) => (
                  <optgroup key={group.group} label={group.group}>
                    {group.strings.map((s) => <option key={`${group.group}-${s.midi}`} value={s.midi}>{group.group} {s.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="pv-row pv-slider">
              <span>Pitch</span>
              <input type="range" min={-60} max={60} value={detune} onChange={(e) => setDetune(Number(e.target.value))} />
              <output>{detune > 0 ? '+' : ''}{detune} cents</output>
            </label>
            <div className="pv-quick">
              <button type="button" onClick={() => setDetune(-25)}>Flat</button>
              <button type="button" onClick={() => setDetune(0)}>In tune</button>
              <button type="button" onClick={() => setDetune(18)}>Sharp</button>
              <button type="button" onClick={() => setSilent((s) => !s)}>{silent ? 'Play again' : 'Stop playing'}</button>
            </div>
            <div className="pv-checks">
              <label><input type="checkbox" checked={wobble} onChange={(e) => setWobble(e.target.checked)} /> Wobbly string (±9 cents vibrato)</label>
              <label><input type="checkbox" checked={noisy} onChange={(e) => setNoisy(e.target.checked)} /> Noisy room</label>
              <label><input type="checkbox" checked={hear} onChange={(e) => setHear(e.target.checked)} /> Let me hear it</label>
            </div>
          </>
        ) : (
          <p className="pv-note">
            Inside the Claude viewer the browser blocks the microphone, so the tuners will say access was denied.
            To try it with a real instrument, open this page as a downloaded file in Chrome, or use the test string here.
          </p>
        )}
      </section>

      <section className="pv-grid" key={runKey}>
        <div className="pv-card">
          <h2>Headstock tuner (in the app since 0.5.2)</h2>
          <VisualTuner />
        </div>
        <div className="pv-card pv-old">
          <h2>Before (up to 0.5.1)</h2>
          <OldVisualTuner />
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
