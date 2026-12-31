import { useState, type ReactNode } from 'react';
import {
  AArrowUp, ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, ChevronsDown, List, Minus, MoveVertical, Music, Pause, Play, Plus,
  SkipBack, SkipForward, SquarePen, Timer, Users, Volume2, VolumeX, X, Zap, ZapOff,
} from 'lucide-react';
import TuningFork from '../../src/components/TuningForkIcon';
import { CONTENT_NAME, LAYOUT_NAME, SONGS, SYNC_TEXT, time, type MenuState } from './state';

type P = { s: MenuState };

/* ---- The menu as it is in the app now (same markup and classes). ---- */
function OldSeg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="concert-session-toggle">
      {options.map(([v, label]) => (
        <button key={v} type="button" className={v === value ? 'is-active' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}
function OldStep({ value, down, up }: { value: string; down: () => void; up: () => void }) {
  return (
    <div className="concert-settings-stepper">
      <button type="button" aria-label="Less" onClick={down}><Minus size={14} /></button>
      <span className="concert-settings-stepper-value">{value}</span>
      <button type="button" aria-label="More" onClick={up}><Plus size={14} /></button>
    </div>
  );
}
export function NowMenu({ s }: P) {
  const tile = (icon: ReactNode, label: string, onClick: () => void, o: { on?: boolean; state?: string; disabled?: boolean } = {}) => (
    <button type="button" className={`concert-quick-tile${o.on ? ' is-on' : ''}`} disabled={o.disabled} onClick={onClick}>
      {icon}<span>{label}</span>{o.state && <span className="concert-quick-tile-state">{o.state}</span>}
    </button>
  );
  return (
    <div className="concert-quick-menu" role="dialog" aria-label="Current menu">
      <div className="concert-quick-menu-row">
        {tile(<SkipBack size={20} />, 'Previous', () => s.setSong(s.song - 1), { disabled: s.song === 0 })}
        {tile(<List size={20} />, `${s.song + 1}/${SONGS.length}`, () => s.act('Song list opens'))}
        {tile(<SkipForward size={20} />, 'Next', () => s.setSong(s.song + 1), { disabled: s.song === SONGS.length - 1 })}
      </div>
      <div className="concert-quick-menu-row">
        {s.layout === 'autoscroll' && tile(
          s.scrolling ? <Pause size={20} /> : <Play size={20} style={{ transform: 'rotate(90deg)' }} />,
          s.scrolling ? 'Pause' : 'Autoscroll', () => { s.setScrolling(!s.scrolling); s.act(s.scrolling ? 'Autoscroll paused' : 'Autoscroll started'); }, { on: s.scrolling })}
        {s.sync !== 'follow' && tile(<Timer size={20} />, 'Count in', () => s.act('Counting in'))}
        {tile(<SquarePen size={20} />, 'Edit song', () => s.act('Song editor opens'))}
        {tile(<TuningFork size={20} />, 'Tuner', () => s.act('Tuner opens'))}
      </div>
      <div className="concert-quick-menu-row">
        {tile(s.flash ? <Zap size={20} /> : <ZapOff size={20} />, 'Flash', () => s.setFlash(!s.flash), { on: s.flash, state: s.flash ? 'On' : 'Off' })}
        {tile(s.click ? <Volume2 size={20} /> : <VolumeX size={20} />, 'Click', () => s.setClick(!s.click), { on: s.click, state: s.click ? 'On' : 'Off' })}
      </div>
      <div className="concert-settings-panel concert-quick-menu-settings">
        <span className="concert-settings-caption">Show song as</span>
        <OldSeg value={s.layout} onChange={s.setLayout} options={[['pages', 'Pages'], ['scroll', 'Scroll'], ['autoscroll', 'Autoscroll']]} />
        {s.layout === 'autoscroll' && <>
          <span className="concert-settings-caption">Scroll speed</span>
          <OldStep value={time(s.seconds)} down={() => s.setSeconds(Math.min(600, s.seconds * 1.1))} up={() => s.setSeconds(Math.max(60, s.seconds / 1.1))} />
        </>}
        <span className="concert-settings-caption">Text size</span>
        <OldStep value={`${s.text}%`} down={() => s.setText(Math.max(60, s.text - 10))} up={() => s.setText(Math.min(200, s.text + 10))} />
        <span className="concert-settings-caption">Show</span>
        <OldSeg value={s.content} onChange={s.setContent} options={[['both', 'Both'], ['lyrics', 'Lyrics'], ['chords', 'Chords']]} />
        {s.content !== 'lyrics' && <>
          <span className="concert-settings-caption">Chord size</span>
          <OldStep value={`${s.chord}%`} down={() => s.setChord(Math.max(60, s.chord - 10))} up={() => s.setChord(Math.min(200, s.chord + 10))} />
        </>}
        <span className="concert-settings-caption">Setlist sync</span>
        <OldSeg value={s.sync} onChange={s.setSync} options={[['solo', 'Solo'], ['follow', 'Follow'], ['lead', 'Lead']]} />
      </div>
    </div>
  );
}

/* ---- Pieces shared by the new versions. ---- */
function SongBar({ s }: P) {
  return (
    <div className="qm-song">
      <button type="button" className="qm-round" aria-label="Previous song" disabled={s.song === 0} onClick={() => s.setSong(s.song - 1)}><SkipBack size={20} /></button>
      <button type="button" className="qm-song-name" onClick={() => s.act('Song list opens')}>
        <b>{SONGS[s.song]}</b>
        <span>Song {s.song + 1} of {SONGS.length} <ChevronDown size={14} /></span>
      </button>
      <button type="button" className="qm-round" aria-label="Next song" disabled={s.song === SONGS.length - 1} onClick={() => s.setSong(s.song + 1)}><SkipForward size={20} /></button>
    </div>
  );
}
function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string, ReactNode?][]; onChange: (v: T) => void }) {
  return (
    <div className="qm-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text, icon]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{icon}{text}</button>
      ))}
    </div>
  );
}
function Step({ label, value, down, up, less, more }: { label: string; value: string; down: () => void; up: () => void; less?: ReactNode; more?: ReactNode }) {
  return (
    <div className="qm-step" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: less`} onClick={down}>{less ?? <Minus size={18} />}</button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label={`${label}: more`} onClick={up}>{more ?? <Plus size={18} />}</button>
    </div>
  );
}
const TextStep = ({ s }: P) => <Step label="Text size" value={`${s.text}%`} down={() => s.setText(Math.max(60, s.text - 10))} up={() => s.setText(Math.min(200, s.text + 10))} />;
const ChordStep = ({ s }: P) => <Step label="Chord size" value={`${s.chord}%`} down={() => s.setChord(Math.max(60, s.chord - 10))} up={() => s.setChord(Math.min(200, s.chord + 10))} />;
const SpeedStep = ({ s }: P) => <Step label="Scroll time" value={time(s.seconds)} down={() => s.setSeconds(Math.min(600, s.seconds * 1.1))} up={() => s.setSeconds(Math.max(60, s.seconds / 1.1))} />;
const LayoutSeg = ({ s, icons }: P & { icons?: boolean }) => (
  <Seg label="Layout" value={s.layout} onChange={s.setLayout} options={[
    ['pages', 'Pages', icons && <BookOpen size={18} />], ['scroll', 'Scroll', icons && <MoveVertical size={18} />], ['autoscroll', icons ? 'Autoscroll' : 'Auto', icons && <ChevronsDown size={18} />]]} />
);
const ContentSeg = ({ s }: P) => <Seg label="Show" value={s.content} onChange={s.setContent} options={[['both', 'Both'], ['lyrics', 'Lyrics'], ['chords', 'Chords']]} />;
const SyncSeg = ({ s }: P) => <Seg label="Band sync" value={s.sync} onChange={s.setSync} options={[['solo', 'Solo'], ['follow', 'Follow'], ['lead', 'Lead']]} />;
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="qm-row"><span>{label}</span>{children}</div>;
}
function SwitchRow({ icon, label, on, onChange }: { icon: ReactNode; label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="qm-row qm-row--switch" onClick={() => onChange(!on)}>
      <span>{icon}{label}</span><i className="qm-switch" />
    </button>
  );
}
function Action({ icon, label, onClick, main }: { icon: ReactNode; label: string; onClick: () => void; main?: boolean }) {
  return <button type="button" className={`qm-action${main ? ' qm-action--main' : ''}`} onClick={onClick}>{icon}<span>{label}</span></button>;
}
const toggleScroll = (s: MenuState) => {
  s.setScrolling(!s.scrolling);
  s.act(s.scrolling ? 'Autoscroll paused' : s.countIn && s.sync !== 'follow' ? 'Counts one bar, then scrolls' : 'Autoscroll started');
};
/** Counting in also starts the scroll, so with autoscroll it is a tick on the start button. The
 * other layouts have nothing to start: there it stays a button of its own. */
function Actions({ s }: P) {
  const auto = s.layout === 'autoscroll';
  const counts = s.sync !== 'follow';
  return (
    <>
      {auto && (
        <div className="qm-start">
          <Action main icon={s.scrolling ? <Pause size={22} /> : <Play size={22} />} label={s.scrolling ? 'Pause autoscroll' : 'Start autoscroll'} onClick={() => toggleScroll(s)} />
          {counts && !s.scrolling && (
            <button type="button" role="checkbox" aria-checked={s.countIn} className="qm-check" onClick={() => s.setCountIn(!s.countIn)}>
              <i>{s.countIn && <Check size={16} strokeWidth={3} />}</i>Count in first<span>1 bar</span>
            </button>
          )}
        </div>
      )}
      <div className="qm-actions">
        {!auto && counts && <Action icon={<Timer size={22} />} label="Count in" onClick={() => s.act('Counting in')} />}
        <Action icon={<TuningFork size={22} />} label="Tuner" onClick={() => s.act('Tuner opens')} />
        <Action icon={<SquarePen size={22} />} label="Edit song" onClick={() => s.act('Song editor opens')} />
      </div>
    </>
  );
}
function Beat({ s }: P) {
  return (
    <>
      <SwitchRow icon={<Zap size={18} />} label="Flash on the beat" on={s.flash} onChange={s.setFlash} />
      <SwitchRow icon={<Volume2 size={18} />} label="Click sound" on={s.click} onChange={s.setClick} />
    </>
  );
}

/* ---- A: everything on one panel, in named groups. ---- */
export function GroupsMenu({ s }: P) {
  return (
    <div className="qm qm--panel" role="dialog" aria-label="Quick menu, named groups">
      <SongBar s={s} />
      <Actions s={s} />
      <h3>Beat</h3>
      <div className="qm-group"><Beat s={s} /></div>
      <h3>On screen</h3>
      <div className="qm-group">
        <Row label="Layout"><LayoutSeg s={s} /></Row>
        {s.layout === 'autoscroll' && <Row label="Scroll time"><SpeedStep s={s} /></Row>}
        <Row label="Show"><ContentSeg s={s} /></Row>
        <Row label="Text size"><TextStep s={s} /></Row>
        {s.content !== 'lyrics' && <Row label="Chord size"><ChordStep s={s} /></Row>}
      </div>
      <h3>Band</h3>
      <div className="qm-group"><Row label="Sync"><SyncSeg s={s} /></Row></div>
    </div>
  );
}

/* ---- B: what you need mid-song first; the set-once settings one tap away. ---- */
export function StageMenu({ s }: P) {
  const [page, setPage] = useState<'main' | 'screen' | 'band'>('main');
  if (page !== 'main') {
    return (
      <div className="qm qm--panel" role="dialog" aria-label="Quick menu, stage first">
        <button type="button" className="qm-back" onClick={() => setPage('main')}><ArrowLeft size={20} />{page === 'screen' ? 'Song display' : 'Band sync'}</button>
        {page === 'screen' ? (
          <>
            <h3>Layout</h3><LayoutSeg s={s} icons />
            {s.layout === 'autoscroll' && <><h3>Scroll through the song in</h3><SpeedStep s={s} /></>}
            <h3>Show</h3><ContentSeg s={s} />
            {s.content !== 'lyrics' && <><h3>Chord size</h3><ChordStep s={s} /></>}
          </>
        ) : (
          <><SyncSeg s={s} /><p>{SYNC_TEXT[s.sync]}</p></>
        )}
      </div>
    );
  }
  return (
    <div className="qm qm--panel" role="dialog" aria-label="Quick menu, stage first">
      <SongBar s={s} />
      <Actions s={s} />
      <div className="qm-group">
        <Beat s={s} />
        <div className="qm-row"><span><AArrowUp size={18} />Text size</span><TextStep s={s} /></div>
      </div>
      <div className="qm-group">
        <button type="button" className="qm-row qm-row--link" onClick={() => setPage('screen')}>
          <span><Music size={18} /><span>Song display<small>{LAYOUT_NAME[s.layout]}, {CONTENT_NAME[s.content].toLowerCase()}</small></span></span><ChevronRight size={18} />
        </button>
        <button type="button" className="qm-row qm-row--link" onClick={() => setPage('band')}>
          <span><Users size={18} /><span>Band sync<small>{{ solo: 'Solo', follow: 'Following the leader', lead: 'You’re leading' }[s.sync]}</small></span></span><ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

/* ---- C: a sheet at the foot of the screen with tabs, the song still in view above it. ---- */
export function SheetMenu({ s }: P) {
  const [tab, setTab] = useState<'song' | 'display' | 'band'>('song');
  return (
    <div className="qm qm--sheet" role="dialog" aria-label="Quick menu, sheet">
      <div className="qm-tabs" role="tablist">
        {([['song', 'Song', <Music size={18} key="i" />], ['display', 'Display', <AArrowUp size={18} key="i" />], ['band', 'Band', <Users size={18} key="i" />]] as const).map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{icon}{label}</button>
        ))}
        <button type="button" className="qm-round" aria-label="Close menu" onClick={() => s.setOpen(false)}><X size={20} /></button>
      </div>
      <div className="qm-tabpanel" role="tabpanel">
        {tab === 'song' && <><SongBar s={s} /><Actions s={s} /><div className="qm-group"><Beat s={s} /></div></>}
        {tab === 'display' && (
          <div className="qm-group">
            <Row label="Text size"><TextStep s={s} /></Row>
            {s.content !== 'lyrics' && <Row label="Chord size"><ChordStep s={s} /></Row>}
            <Row label="Show"><ContentSeg s={s} /></Row>
            <Row label="Layout"><LayoutSeg s={s} /></Row>
            {s.layout === 'autoscroll' && <Row label="Scroll time"><SpeedStep s={s} /></Row>}
          </div>
        )}
        {tab === 'band' && <><SyncSeg s={s} /><p>{SYNC_TEXT[s.sync]}</p></>}
      </div>
    </div>
  );
}
