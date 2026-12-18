import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Minus, Pause, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { MAX_BPM, MIN_BPM, tempoName, useMetronome, type Accent, type Metronome } from './engine';

/* ---------------- shared controls ---------------- */

const SUBDIVS: { n: number; label: string; title: string }[] = [
  { n: 1, label: '♩', title: 'Quarter notes' },
  { n: 2, label: '♫', title: 'Eighth notes' },
  { n: 3, label: '3', title: 'Triplets' },
  { n: 4, label: '♬', title: 'Sixteenth notes' },
];

function SubdivPicker({ m }: { m: Metronome }) {
  return (
    <div className="m-seg" role="radiogroup" aria-label="Clicks per beat">
      {SUBDIVS.map((s) => (
        <button key={s.n} type="button" role="radio" aria-checked={m.subdiv === s.n} title={s.title}
          className={m.subdiv === s.n ? 'on' : ''} onClick={() => m.setSubdiv(s.n)}>{s.label}</button>
      ))}
    </div>
  );
}

function TapButton({ m, wide }: { m: Metronome; wide?: boolean }) {
  const [hit, setHit] = useState(0);
  return (
    <button type="button" className={`m-chip m-tap${wide ? ' m-wide' : ''}`} key={hit}
      onPointerDown={() => { m.tap(); setHit((h) => h + 1); }} title="Tap along to set the tempo">
      Tap
    </button>
  );
}

function SoundButton({ m }: { m: Metronome }) {
  return (
    <button type="button" className={`m-chip m-icon${m.sound ? ' on' : ''}`} onClick={() => m.setSound((s) => !s)}
      aria-label={m.sound ? 'Mute click' : 'Play click'} title={m.sound ? 'Click on' : 'Click off'}>
      {m.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
    </button>
  );
}

function PlayButton({ m, size = 48 }: { m: Metronome; size?: number }) {
  return (
    <button type="button" className={`m-play${m.running ? ' on' : ''}`} style={{ width: size, height: size }}
      onClick={m.toggle} aria-label={m.running ? 'Stop' : 'Start'}>
      {m.running ? <Pause size={size * 0.4} /> : <Play size={size * 0.4} style={{ marginLeft: size * 0.05 }} />}
    </button>
  );
}

/** Press and hold to keep stepping. */
function StepButton({ m, delta }: { m: Metronome; delta: number }) {
  const timer = useRef<number>();
  const stopRepeat = () => window.clearTimeout(timer.current);
  const begin = () => {
    m.setBpm((v) => v + delta);
    const repeat = (wait: number) => {
      timer.current = window.setTimeout(() => { m.setBpm((v) => v + delta); repeat(Math.max(40, wait * 0.8)); }, wait);
    };
    repeat(380);
  };
  return (
    <button type="button" className="m-step" onPointerDown={begin} onPointerUp={stopRepeat} onPointerLeave={stopRepeat}
      onPointerCancel={stopRepeat} aria-label={delta > 0 ? 'Faster' : 'Slower'}>
      {delta > 0 ? <Plus size={16} /> : <Minus size={16} />}
    </button>
  );
}

function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM()!.inverse());
}

const flashOf = (frac: number) => Math.max(0, 1 - frac / 0.55);

/* ---------------- A: Pendulum ---------------- */

const LOG_MIN = Math.log(MIN_BPM);
const LOG_SPAN = Math.log(MAX_BPM) - LOG_MIN;
const PIVOT = { x: 120, y: 214 };
const weightDist = (bpm: number) => 168 - ((Math.log(bpm) - LOG_MIN) / LOG_SPAN) * 112;
const bpmFromDist = (d: number) => Math.exp(LOG_MIN + ((168 - d) / 112) * LOG_SPAN);
const SCALE_MARKS = [40, 60, 80, 100, 132, 176, 240];

export function PendulumMetronome({ beatsPerBar, initialBpm }: { beatsPerBar: number; initialBpm: number }) {
  const m = useMetronome(initialBpm, beatsPerBar);
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);
  const { frame, running } = m;
  const angle = running ? 26 * Math.cos(Math.PI * Math.max(0, frame.pos)) * Math.min(1, Math.max(0, frame.pos + 1)) : 0;
  const d = weightDist(m.bpm);
  const flash = running && frame.pos >= 0 ? flashOf(frame.frac) : 0;
  const side = Math.floor(Math.max(0, frame.pos)) % 2 === 0 ? 1 : -1; // which way the arm swung
  const isDown = frame.beat === 0;

  const onDrag = (e: RPointerEvent<SVGGElement>) => {
    if (!dragging || !svgRef.current) return;
    const p = svgPoint(svgRef.current, e);
    setFloat(Math.hypot(p.x - PIVOT.x, p.y - PIVOT.y));
  };
  const setFloat = (dist: number) => m.setBpm(bpmFromDist(Math.max(56, Math.min(168, dist))));

  return (
    <div className="m-body m-pendulum">
      <svg ref={svgRef} viewBox="0 0 240 244" className="m-pend-svg" role="img" aria-label={`Pendulum at ${m.bpm} beats per minute`}>
        <defs>
          <linearGradient id="pend-case" x1="0" x2="1">
            <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--accent) 14%, var(--surface))' }} />
            <stop offset=".5" style={{ stopColor: 'color-mix(in srgb, var(--accent) 6%, var(--surface))' }} />
            <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--accent) 16%, var(--bg))' }} />
          </linearGradient>
        </defs>
        <path className="m-pend-case" d="M92 14 H148 Q154 14 155 20 L214 228 Q216 236 208 236 H32 Q24 236 26 228 L85 20 Q86 14 92 14 Z" fill="url(#pend-case)" />
        <path className="m-pend-scale" d="M92 36 H152 L160 196 H80 Z" />
        {SCALE_MARKS.map((b) => {
          const y = PIVOT.y - weightDist(b);
          return (
            <g key={b}>
              <line x1={96} x2={104} y1={y} y2={y} className="m-pend-tick" />
              <text x={136} y={y + 3.5} className="m-pend-mark">{b}</text>
            </g>
          );
        })}
        {/* beat lamps: the side the arm swings to lights up */}
        {[-1, 1].map((s) => (
          <circle key={s} cx={120 + s * 70} cy={60} r={7}
            className={`m-pend-lamp${isDown ? ' is-down' : ''}`}
            style={{ opacity: 0.18 + (s === side ? flash : 0) * 0.82, transform: `scale(${1 + (s === side ? flash : 0) * 0.35})`, transformOrigin: `${120 + s * 70}px 60px` }} />
        ))}
        <g transform={`rotate(${angle} ${PIVOT.x} ${PIVOT.y})`}>
          <line x1={PIVOT.x} y1={PIVOT.y} x2={PIVOT.x} y2={PIVOT.y - 186} className="m-pend-arm" />
          <g className={`m-pend-weight${dragging ? ' is-drag' : ''}`}
            onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); setDragging(true); }}
            onPointerMove={onDrag} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}>
            <rect x={PIVOT.x - 26} y={PIVOT.y - d - 22} width={52} height={44} fill="transparent" />
            <path d={`M${PIVOT.x - 11} ${PIVOT.y - d - 8} H${PIVOT.x + 11} L${PIVOT.x + 8} ${PIVOT.y - d + 8} H${PIVOT.x - 8} Z`} className="m-pend-bob" />
          </g>
        </g>
        <circle cx={PIVOT.x} cy={PIVOT.y} r={6} className="m-pend-pivot" />
      </svg>

      <div className="m-tempo">
        <StepButton m={m} delta={-1} />
        <div className="m-tempo-read">
          <span className="m-bpm">{m.bpm}</span>
          <span className="m-tempo-name">{tempoName(m.bpm)} · bpm</span>
        </div>
        <StepButton m={m} delta={1} />
      </div>
      <div className="m-dots" aria-hidden="true">
        {Array.from({ length: beatsPerBar }, (_, i) => (
          <span key={i} className={`m-dot${i === 0 ? ' is-down' : ''}${running && frame.pos >= 0 && i === frame.beat ? ' is-on' : ''}`} />
        ))}
      </div>
      <div className="m-controls">
        <PlayButton m={m} />
        <TapButton m={m} />
        <SubdivPicker m={m} />
        <SoundButton m={m} />
      </div>
      <p className="m-hint">Drag the weight up for slower, down for faster, like a real one.</p>
    </div>
  );
}

/* ---------------- B: Beat ring ---------------- */

const C = 130;
const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
};
function arc(r: number, from: number, to: number) {
  const a = polar(r, from);
  const b = polar(r, to);
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}
const SEG_WIDTH: Record<Accent, number> = { 3: 16, 2: 11, 1: 6, 0: 2 };

export function RingMetronome({ beatsPerBar, initialBpm }: { beatsPerBar: number; initialBpm: number }) {
  const m = useMetronome(initialBpm, beatsPerBar);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ last: number; acc: number } | null>(null);
  const { frame, running } = m;
  const live = running && frame.pos >= 0;
  const span = 360 / beatsPerBar;
  const gap = beatsPerBar > 8 ? 5 : 7;
  const head = frame.barFrac * 360;

  const angleAt = (e: { clientX: number; clientY: number }) => {
    const p = svgPoint(svgRef.current!, e);
    return (Math.atan2(p.y - C, p.x - C) * 180) / Math.PI;
  };
  const onDown = (e: RPointerEvent<SVGCircleElement>) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { last: angleAt(e), acc: 0 };
  };
  const onMove = (e: RPointerEvent<SVGCircleElement>) => {
    if (!drag.current) return;
    const a = angleAt(e);
    let delta = a - drag.current.last;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    drag.current.last = a;
    drag.current.acc += delta / 3; // 3° of turn per bpm
    const whole = Math.trunc(drag.current.acc);
    if (whole) { m.setBpm((v) => v + whole); drag.current.acc -= whole; }
  };

  return (
    <div className="m-body m-ring">
      <svg ref={svgRef} viewBox="0 0 260 260" className="m-ring-svg" role="img" aria-label={`Beat ring at ${m.bpm} beats per minute`}>
        {/* knob grip: drag around it to change the tempo */}
        {Array.from({ length: 72 }, (_, i) => {
          const a = polar(121, i * 5 + (m.bpm % 12) * (5 / 12));
          const b = polar(126, i * 5 + (m.bpm % 12) * (5 / 12));
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="m-ring-grip" />;
        })}
        <circle cx={C} cy={C} r={112} className="m-ring-track" />
        {live && Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={arc(112, Math.max(0, head - 48 + i * 6) , Math.max(0.01, head - 42 + i * 6))}
            className="m-ring-trail" style={{ opacity: (i + 1) / 10 }} />
        ))}
        {live && <circle cx={polar(112, head).x} cy={polar(112, head).y} r={6} className="m-ring-head" />}
        <circle cx={C} cy={C} r={123} className="m-ring-hit" onPointerDown={onDown} onPointerMove={onMove}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />

        {m.accents.map((acc, i) => {
          const from = i * span + gap / 2;
          const to = (i + 1) * span - gap / 2;
          const on = live && frame.beat === i;
          const glow = on ? flashOf(frame.frac) : 0;
          return (
            <g key={i}>
              <path d={arc(92, from, to)} className="m-ring-hitseg" onClick={() => m.cycleAccent(i)} />
              <path d={arc(92, from, to)}
                className={`m-ring-seg${i === 0 ? ' is-down' : ''}${acc === 0 ? ' is-mute' : ''}`}
                style={{ strokeWidth: SEG_WIDTH[acc] + glow * 6, opacity: 0.22 + glow * 0.78 }}
                onClick={() => m.cycleAccent(i)} />
              {m.subdiv > 1 && Array.from({ length: m.subdiv }, (_, s) => {
                const p = polar(72, from + ((to - from) * (s + 0.5)) / m.subdiv);
                const lit = on && frame.frac * m.subdiv >= s;
                return <circle key={s} cx={p.x} cy={p.y} r={2.4} className={`m-ring-sub${lit ? ' is-on' : ''}`} />;
              })}
            </g>
          );
        })}

        <g className="m-ring-center" onClick={m.toggle} role="button" aria-label={running ? 'Stop' : 'Start'}>
          <circle cx={C} cy={C} r={62} className="m-ring-face" />
          <text x={C} y={C + 6} className="m-ring-bpm">{m.bpm}</text>
          <text x={C} y={C + 30} className="m-ring-name">{tempoName(m.bpm).toUpperCase()}</text>
          {running
            ? <g transform={`translate(${C - 6} ${C - 40})`} className="m-ring-icon"><rect width="4" height="13" rx="1" /><rect x="8" width="4" height="13" rx="1" /></g>
            : <path transform={`translate(${C - 5} ${C - 40})`} d="M0 0 L12 6.5 L0 13 Z" className="m-ring-icon" />}
        </g>
      </svg>
      <div className="m-controls">
        <TapButton m={m} />
        <SubdivPicker m={m} />
        <SoundButton m={m} />
      </div>
      <p className="m-hint">Tap the middle to start. Turn the outer ring to change the tempo. Tap a beat to make it louder, softer or silent.</p>
    </div>
  );
}

/* ---------------- C: Pads ---------------- */

const TICK_PX = 9;

export function PadsMetronome({ beatsPerBar, initialBpm }: { beatsPerBar: number; initialBpm: number }) {
  const m = useMetronome(initialBpm, beatsPerBar);
  const drag = useRef<{ x: number; acc: number } | null>(null);
  const { frame, running } = m;
  const live = running && frame.pos >= 0;
  const cols = beatsPerBar <= 6 ? beatsPerBar : Math.ceil(beatsPerBar / 2);

  const ticks = [];
  for (let b = m.bpm - 22; b <= m.bpm + 22; b += 1) {
    if (b < MIN_BPM || b > MAX_BPM) continue;
    ticks.push(
      <span key={b} className={`m-ruler-tick${b % 10 === 0 ? ' is-ten' : b % 5 === 0 ? ' is-five' : ''}`}
        style={{ left: `calc(50% + ${(b - m.bpm) * TICK_PX}px)` }}>
        {b % 10 === 0 && <em>{b}</em>}
      </span>,
    );
  }

  return (
    <div className="m-body m-pads">
      <div className="m-pads-head">
        <div className="m-tempo-read m-left">
          <span className="m-bpm m-bpm-xl">{m.bpm}<small>bpm</small></span>
          <span className="m-tempo-name">{tempoName(m.bpm)}</span>
        </div>
        <PlayButton m={m} size={58} />
      </div>
      <div className="m-ruler" role="slider" aria-label="Tempo" aria-valuemin={MIN_BPM} aria-valuemax={MAX_BPM} aria-valuenow={m.bpm} tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') m.setBpm((v) => v + 1); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') m.setBpm((v) => v - 1); }}
        onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, acc: 0 }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          drag.current.acc += (drag.current.x - e.clientX) / TICK_PX;
          drag.current.x = e.clientX;
          const whole = Math.trunc(drag.current.acc);
          if (whole) { m.setBpm((v) => v + whole); drag.current.acc -= whole; }
        }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        {ticks}
        <span className="m-ruler-needle" />
      </div>
      <div className="m-pad-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {m.accents.map((acc, i) => {
          const on = live && frame.beat === i;
          const glow = on ? flashOf(frame.frac) : 0;
          return (
            <button key={i} type="button" onClick={() => m.cycleAccent(i)}
              className={`m-pad${i === 0 ? ' is-down' : ''}${on ? ' is-on' : ''}${acc === 0 ? ' is-mute' : ''}`}
              style={{ ['--glow' as string]: glow }}
              aria-label={`Beat ${i + 1}: ${['silent', 'soft', 'normal', 'accent'][acc]}`}>
              <span className="m-pad-bars">
                {[3, 2, 1].map((lvl) => <span key={lvl} className={`m-pad-bar${acc >= lvl ? ' is-fill' : ''}`} />)}
              </span>
              <span className="m-pad-num">{i + 1}</span>
              {m.subdiv > 1 && (
                <span className="m-pad-subs">
                  {Array.from({ length: m.subdiv }, (_, s) => <i key={s} className={on && frame.frac * m.subdiv >= s ? 'is-on' : ''} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="m-controls">
        <TapButton m={m} wide />
        <SubdivPicker m={m} />
        <SoundButton m={m} />
      </div>
      <p className="m-hint">Slide the ruler to change the tempo. Tap a pad to cycle accent, normal, soft and silent.</p>
    </div>
  );
}
