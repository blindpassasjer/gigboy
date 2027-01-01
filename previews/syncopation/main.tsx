import { StrictMode, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { Gauge, KeyRound, Music2, Pause, Play } from 'lucide-react';
import '../../src/styles/themeBase.css';
import '../../src/index.css';
import './preview.css';
import { barOf, usePlayer, type Feel } from './engine';

type Mode = 'check' | 'feel' | 'pattern';
const MODES: { id: Mode; name: string; say: string }[] = [
  { id: 'check', name: 'Checkbox', say: 'Quickest to fill in, but it can’t say which small beats to count. The app has to assume “1 & 2 &”, which is wrong for songs built on 16ths or a shuffle.' },
  { id: 'feel', name: 'Feel (recommended)', say: 'Still one choice, but it tells the band what to count, and the metronome which small beats to play. Left on Straight, nothing changes for the song.' },
  { id: 'pattern', name: 'Pattern', say: 'Tap the hits the band leans on. The only one that shows the rhythm itself, but it takes work for every song, and strumming patterns already cover much of it.' },
];
const FEELS: { id: Feel; name: string; badge: string }[] = [
  { id: 'straight', name: 'Straight', badge: '' },
  { id: 'eighths', name: 'Syncopated 8ths (1 & 2 &)', badge: 'Syncopated 8ths' },
  { id: 'sixteenths', name: 'Syncopated 16ths (1 e & a)', badge: 'Syncopated 16ths' },
  { id: 'swing', name: 'Swing / shuffle', badge: 'Swing' },
];
const LINES: [string, string][] = [
  ['Am              F', 'Streetlights hum along the harbour'],
  ['C               G', 'You were always half a beat ahead'],
  ['Am              F', 'I keep stepping in the spaces'],
  ['C         G     Am', 'In between the words you said'],
];

function Seg<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="pv-seg" role="radiogroup" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={id === value} className={id === value ? 'on' : ''} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  );
}

function Preview() {
  const [theme, setTheme] = useState<'light' | 'dark' | 'stage'>('light');
  const [mode, setMode] = useState<Mode>('feel');
  const [checked, setChecked] = useState(true);
  const [feel, setFeel] = useState<Feel>('eighths');
  const [hits, setHits] = useState(() => new Set(['0:0', '1:1', '3:0']));
  const [sig, setSig] = useState<'4/4' | '3/4'>('4/4');
  const [bpm, setBpm] = useState(84);
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);

  const beats = Number(sig[0]);
  const shownFeel: Feel = mode === 'feel' ? feel : mode === 'check' ? (checked ? 'eighths' : 'straight') : 'eighths';
  const bar = useMemo(
    () => barOf(beats, shownFeel, mode === 'pattern' ? hits : undefined),
    [beats, shownFeel, mode, hits],
  );
  const player = usePlayer(bar, beats, bpm);
  const tick = player.now.tick;
  const at = tick >= 0 ? bar[tick] : null;
  const counting = player.kind === 'countIn' && player.now.bar < 1;
  const badge = mode === 'feel' ? FEELS.find((f) => f.id === feel)!.badge : mode === 'check' ? (checked ? 'Syncopated' : '') : 'Syncopated';
  const toggle = (id: string) => setHits((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <main className="pv">
      <header>
        <h1>Syncopation in Gigboy</h1>
        <p className="pv-lead">Pick a version, then press play. It changes the song form, the song page, the metronome and the count-in together. The song is a made-up sample.</p>
      </header>

      <section className="pv-bar" aria-label="Preview settings">
        <Seg label="Version" value={mode} options={MODES.map((m) => [m.id, m.name])} onChange={setMode} />
        <Seg label="Theme" value={theme} options={[['light', 'Light'], ['dark', 'Dark'], ['stage', 'Stage']]} onChange={setTheme} />
        <p>{MODES.find((m) => m.id === mode)!.say}</p>
      </section>

      <div className="pv-grid">
        <div className="pv-col">
          <section>
            <h2>Editing the song</h2>
            <div className="pv-box">
              <div className="form-row">
                <div className="form-field">
                  <label htmlFor="bpm">BPM</label>
                  <input id="bpm" type="number" min={40} max={200} value={bpm}
                    onChange={(e) => { const v = Number(e.target.value); if (v >= 30 && v <= 300) setBpm(v); }} />
                </div>
                <div className="form-field">
                  <label htmlFor="sig">Time signature</label>
                  <select id="sig" value={sig} onChange={(e) => setSig(e.target.value as '4/4' | '3/4')}><option>4/4</option><option>3/4</option></select>
                </div>
                {mode === 'feel' && (
                  <div className="form-field">
                    <label htmlFor="feel">Feel</label>
                    <select id="feel" value={feel} onChange={(e) => setFeel(e.target.value as Feel)}>
                      {FEELS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </div>
                )}
                {mode === 'check' && (
                  <label className="pv-check"><input id="sync" type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> Syncopated</label>
                )}
              </div>
              {mode === 'pattern' && (
                <div className="pv-pattern" role="group" aria-label="Accented hits">
                  <p>Tap the hits the band leans on</p>
                  <div>
                    {bar.map((t, i) => {
                      const id = `${t.beat}:${t.big ? 0 : 1}`;
                      return (
                        <button key={id} type="button" aria-pressed={hits.has(id)} aria-label={`${t.big ? 'Beat' : 'After beat'} ${t.beat + 1}`}
                          className={`${hits.has(id) ? 'on' : ''}${t.big ? '' : ' small'}${i === tick ? ' now' : ''}`} onClick={() => toggle(id)}>{t.label}</button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section>
            <h2>On the song page</h2>
            <div className="pv-box pv-song">
              <strong>Half a Beat Ahead</strong>
              <span className="pv-badges">
                <span className="song-meta-badge song-meta-badge--key"><KeyRound size={11} /> Am</span>
                <span className="song-meta-badge song-meta-badge--tempo"><Gauge size={11} /> {bpm}</span>
                <span className="song-meta-badge"><Music2 size={11} /> {sig}{badge && ` · ${badge}`}</span>
              </span>
            </div>
          </section>

          <section>
            <h2>Metronome</h2>
            <div className="pv-box metronome" style={{ '--metronome-flash-ms': `${Math.min(500, Math.round(51000 / bpm))}ms` } as CSSProperties}>
              <div className="metronome-head">
                <span className="metronome-tempo-value">{bpm}<span className="metronome-tempo-unit">bpm</span></span>
                <button type="button" className={`metronome-play${player.kind === 'loop' ? ' is-running' : ''}`}
                  aria-label={player.kind === 'loop' ? 'Stop metronome' : 'Play metronome'}
                  onClick={() => (player.kind === 'loop' ? player.stop() : player.play('loop'))}>
                  {player.kind === 'loop' ? <Pause size={22} /> : <Play size={22} className="metronome-play-icon" />}
                </button>
              </div>
              <div className="pv-pads">
                {Array.from({ length: beats }, (_, beat) => {
                  const active = player.kind === 'loop' && at?.beat === beat;
                  const level = beat === 0 || (mode === 'pattern' && hits.has(`${beat}:0`)) ? 3 : 2;
                  return (
                    <div key={beat} className="pv-beat">
                      <div className={`metronome-pad${beat === 0 ? ' is-downbeat' : ''}${active && at?.big ? ' is-active' : ''}`}>
                        {active && <span key={player.now.bar} className="metronome-pad-flash" />}
                        <span className="metronome-pad-level">{[3, 2, 1].map((l) => <span key={l} className={`metronome-pad-bar${level >= l ? ' is-on' : ''}`} />)}</span>
                        <span className="metronome-pad-number">{beat + 1}</span>
                      </div>
                      {bar.map((t, i) => (t.beat === beat && !t.big ? (
                        <span key={i} className={`pv-off${t.loud ? ' is-loud' : ''}${player.kind === 'loop' && i === tick ? ' is-on' : ''}`}>{t.label}</span>
                      ) : null))}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <section className="pv-stage-col">
          <h2>Count-in, concert mode</h2>
          <div className="pv-stage">
            <div className="pv-chart" aria-hidden="true">
              {LINES.map(([chords, words]) => <p key={words}><b>{chords}</b>{words}</p>)}
            </div>
            {counting ? (
              <div className="concert-count-in" role="timer" aria-label="Count-in">
                <div key={at?.beat ?? -1} className={`concert-count-in-number${at ? '' : ' is-waiting'}${at?.beat === 0 ? ' is-downbeat' : ''}`}>{at ? at.beat + 1 : '·'}</div>
                <div className="pv-count-row" aria-hidden="true">
                  {bar.map((t, i) => (
                    <span key={i} className={`${t.big ? 'big' : 'small'}${t.loud && !t.big ? ' loud' : ''}${i <= tick ? ' done' : ''}${i === tick ? ' now' : ''}`}>
                      <i />{t.label}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <button type="button" className="pv-count-btn" onClick={() => player.play('countIn', 3)}>
                <Play size={18} /> {player.kind === 'countIn' ? 'Playing, tap to count in again' : 'Count me in'}
              </button>
            )}
          </div>
          <p className="pv-note">The big number stays on 1, 2, 3, 4 so it can be read from behind the kit. The small beats only light up in the row below it. After the bar, the beat carries on for two more bars.</p>
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
