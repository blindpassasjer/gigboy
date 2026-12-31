import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  AArrowUp, BookOpen, Check, ChevronDown, ChevronsDown, Metronome as MetronomeIcon, Minus, MoveVertical, Music, Pause,
  Play, Plus, SkipBack, SkipForward, SquarePen, Timer, Users, X,
} from 'lucide-react';
import TuningFork from '../../src/components/TuningForkIcon';
import { SONGS, SYNC_TEXT, time, type MenuState } from './state';

type P = { s: MenuState };
type Tab = 'song' | 'display' | 'band';

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string, ReactNode?][]; onChange: (v: T) => void }) {
  return (
    <div className="qm-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text, icon]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{icon}{text}</button>
      ))}
    </div>
  );
}
function Step({ label, value, caption, down, up, disabled }: { label: string; caption?: string; value: string; down: () => void; up: () => void; disabled?: boolean }) {
  return (
    <div className="qm-step" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: less`} disabled={disabled} onClick={down}><Minus size={18} /></button>
      <span aria-live="polite">{value}{caption && <small>{caption}</small>}</span>
      <button type="button" aria-label={`${label}: more`} disabled={disabled} onClick={up}><Plus size={18} /></button>
    </div>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="qm-row"><span>{label}</span>{children}</div>;
}
function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} className="qm-check" onClick={() => onChange(!on)}>
      <i>{on && <Check size={16} strokeWidth={3} />}</i>{label}
    </button>
  );
}
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="qm-toggle" onClick={() => onChange(!on)}>{label}<i className="qm-switch" /></button>
  );
}
function Tool({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return <button type="button" className="qm-tool" onClick={onClick}>{icon}{label}</button>;
}

function SongTab({ s }: P) {
  const auto = s.layout === 'autoscroll';
  const follows = s.sync === 'follow';
  const start = () => {
    s.setOpen(false);
    if (s.scrolling) s.setScrolling(false);
    else if (s.countIn && !follows) s.setCounting(1);
    else s.setScrolling(true);
  };
  return (
    <>
      <div className="qm-song">
        <button type="button" className="qm-round" aria-label="Previous song" disabled={s.song === 0} onClick={() => s.setSong(s.song - 1)}><SkipBack size={20} /></button>
        <button type="button" className="qm-song-name" onClick={() => s.act('The song list opens here')}>
          <b>{SONGS[s.song]}</b><span>Song {s.song + 1} of {SONGS.length} <ChevronDown size={14} /></span>
        </button>
        <button type="button" className="qm-round" aria-label="Next song" disabled={s.song === SONGS.length - 1} onClick={() => s.setSong(s.song + 1)}><SkipForward size={20} /></button>
      </div>
      <div className="qm-group">
        <Seg label="Layout" value={s.layout} onChange={(v) => { s.setLayout(v); s.setScrolling(false); }} options={[
          ['autoscroll', 'Autoscroll', <ChevronsDown size={18} key="i" />], ['scroll', 'Scroll', <MoveVertical size={18} key="i" />], ['pages', 'Pages', <BookOpen size={18} key="i" />]]} />
        {auto && (
          <>
            <button type="button" className="qm-start" onClick={start}>
              {s.scrolling ? <Pause size={22} /> : <Play size={22} />}{s.scrolling ? 'Pause autoscroll' : 'Start autoscroll'}
            </button>
            <div className="qm-row">
              {follows ? <span>Leader sets the speed</span> : <Tick label="Count in first" on={s.countIn} onChange={s.setCountIn} />}
              <Step label="Scroll time" caption="Scroll time" value={time(s.seconds)} disabled={follows} down={() => s.setSeconds(Math.min(600, s.seconds * 1.1))} up={() => s.setSeconds(Math.max(60, s.seconds / 1.1))} />
            </div>
          </>
        )}
        {s.layout === 'pages' && <div className="qm-row qm-wide-only"><Tick label="Columns side by side" on={s.columns} onChange={s.setColumns} /></div>}
      </div>
      <div className="qm-group qm-row qm-metro" role="group" aria-label="Metronome, 80 BPM">
        <span><MetronomeIcon size={18} /><span>Metronome<small>80 BPM</small></span></span>
        <Switch label="Flash" on={s.flash} onChange={s.setFlash} />
        <Switch label="Click" on={s.click} onChange={s.setClick} />
      </div>
      <div className="qm-tools">
        {!auto && !follows && <Tool icon={<Timer size={18} />} label="Count in" onClick={() => { s.setOpen(false); s.setCounting(1); }} />}
        <Tool icon={<TuningFork size={18} />} label="Tuner" onClick={() => s.act('The tuner opens here')} />
        <Tool icon={<SquarePen size={18} />} label="Edit song" onClick={() => s.act('The song editor opens here')} />
      </div>
    </>
  );
}
function DisplayTab({ s }: P) {
  return (
    <div className="qm-group">
      <Row label="Text size"><Step label="Text size" value={`${s.text}%`} down={() => s.setText(Math.max(60, s.text - 10))} up={() => s.setText(Math.min(200, s.text + 10))} /></Row>
      <Row label="Show"><Seg label="Show" value={s.content} onChange={s.setContent} options={[['both', 'Both'], ['lyrics', 'Lyrics'], ['chords', 'Chords']]} /></Row>
      {s.content !== 'lyrics' && <Row label="Chord size"><Step label="Chord size" value={`${s.chord}%`} down={() => s.setChord(Math.max(60, s.chord - 10))} up={() => s.setChord(Math.min(200, s.chord + 10))} /></Row>}
    </div>
  );
}
function BandTab({ s }: P) {
  return (
    <>
      <Seg label="Band sync" value={s.sync} onChange={s.setSync} options={[['solo', 'Solo'], ['follow', 'Follow'], ['lead', 'Lead']]} />
      <p>{SYNC_TEXT[s.sync]}</p>
    </>
  );
}

const TABS: { id: Tab; label: string; icon: ReactNode; Body: (p: P) => ReactNode }[] = [
  { id: 'song', label: 'Song', icon: <Music size={18} />, Body: SongTab },
  { id: 'display', label: 'Display', icon: <AArrowUp size={18} />, Body: DisplayTab },
  { id: 'band', label: 'Band', icon: <Users size={18} />, Body: BandTab },
];

/** The menu as a sheet at the foot of the screen. The tabs sit at its bottom edge, so they stay
 * under the thumb while the sheet changes height. On a wide screen all three show side by side. */
export function SheetMenu({ s }: P) {
  const [tab, setTab] = useState<Tab>('song');
  const [drag, setDrag] = useState(0);
  const from = useRef<number | null>(null);
  const end = () => { if (drag > 70) s.setOpen(false); from.current = null; setDrag(0); };
  return (
    <div className="qm" role="dialog" aria-label="Concert menu" style={drag ? { transform: `translateY(${drag}px)`, animation: 'none' } : undefined}>
      <div className="qm-grab" aria-hidden="true"
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => { from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (from.current !== null) setDrag(Math.max(0, e.clientY - from.current)); }}
        onPointerUp={end} onPointerCancel={end} />
      <div className="qm-body">
        {TABS.map(({ id, label, Body }) => (
          <section key={id} data-tab={id} className={id === tab ? 'is-current' : ''}><h3>{label}</h3><Body s={s} /></section>
        ))}
      </div>
      <div className="qm-tabs">
        {TABS.map(({ id, label, icon }) => (
          <button key={id} type="button" className="qm-tab" aria-pressed={tab === id} onClick={() => setTab(id)}>{icon}{label}</button>
        ))}
        <button type="button" className="qm-round" aria-label="Close menu" onClick={() => s.setOpen(false)}><X size={20} /></button>
      </div>
    </div>
  );
}
