import { StrictMode, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import '@radix-ui/themes/tokens.css';
import '../../src/styles/fonts.css';
import '../../src/index.css';
import './preview.css';
import { SheetMenu } from './menus';
import { SONGS, useMenuState } from './state';

const THEMES = ['light', 'dark', 'stage'] as const;
const VERSES: [string, string][][] = [
  [['G           G7     C        G', 'Amazing grace, how sweet the sound'], ['G         Em      D', 'That saved a wretch like me'],
    ['G      G7      C       G', 'I once was lost, but now am found'], ['    Em    D      G', 'Was blind, but now I see']],
  [['G             G7       C     G', '’Twas grace that taught my heart'], ['G         Em        D', 'And grace my fears relieved'],
    ['G     G7       C         G', 'How precious did that grace appear'], ['    Em     D       G', 'The hour I first believed']],
  [['G            G7        C     G', 'Through many dangers, toils, snares'], ['G      Em        D', 'I have already come'],
    ['G         G7         C       G', '’Tis grace hath brought me safe'], ['    Em         D       G', 'And grace will lead me home']],
];
const BEAT_MS = 750; // 80 BPM

function Screen({ kind }: { kind: 'phone' | 'wide' }) {
  const s = useMenuState();
  const { counting, setCounting, scrolling, setScrolling, seconds, layout, song } = s;
  const chart = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Set<number>());

  useEffect(() => { chart.current?.scrollTo(0, 0); setScrolling(false); setCounting(0); }, [song, layout, setScrolling, setCounting]);
  // Count one bar, then scroll.
  useEffect(() => {
    if (!counting) return;
    const timer = window.setTimeout(() => {
      if (counting < 3) setCounting(counting + 1);
      else { setCounting(0); if (layout === 'autoscroll') setScrolling(true); }
    }, BEAT_MS);
    return () => window.clearTimeout(timer);
  }, [counting, layout, setCounting, setScrolling]);
  useEffect(() => {
    const el = chart.current;
    if (!scrolling || !el) return;
    let raf = 0; let last = performance.now(); let pos = el.scrollTop;
    const tick = (now: number) => {
      pos += ((now - last) / 1000) * (el.scrollHeight / seconds) * 3; // sped up: this song is short
      last = now;
      el.scrollTop = pos;
      if (pos >= el.scrollHeight - el.clientHeight) setScrolling(false); else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scrolling, seconds, setScrolling]);

  const openMenu = () => { s.setNote(''); setCounting(0); s.setOpen(true); };
  return (
    <div className={`pv-screen pv-screen--${kind}`}>
      <div ref={chart} className={`pv-chart${layout === 'pages' && s.columns ? ' pv-chart--columns' : ''}${s.open ? ' pv-chart--menu' : ''}`}
        style={{ '--t': s.text / 100, '--c': s.chord / 100 } as CSSProperties}
        onContextMenu={(e) => { e.preventDefault(); openMenu(); }}
        onPointerDown={(e) => { fingers.current.add(e.pointerId); if (fingers.current.size === 2) openMenu(); else if (s.open) s.setOpen(false); }}
        onPointerUp={(e) => fingers.current.delete(e.pointerId)} onPointerCancel={(e) => fingers.current.delete(e.pointerId)}>
        <h2>{SONGS[song]}</h2>
        <div className="pv-verses">
          {VERSES.map((verse, i) => (
            <div key={i} className="pv-verse"><h4>Verse {i + 1}</h4>
              {verse.map(([chords, lyric]) => (
                <div key={lyric}>
                  {s.content !== 'lyrics' && <pre className="c">{chords}</pre>}
                  {s.content !== 'chords' && <pre>{lyric}</pre>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      {s.flash && (scrolling || counting > 0) && <div className="pv-flash" aria-hidden="true" />}
      {counting > 0 && <div className="pv-count" role="status">{counting}</div>}
      {s.open ? <SheetMenu s={s} /> : !counting && (
        <button type="button" className="pv-reopen" onClick={openMenu}>{s.note || (scrolling ? 'Scrolling' : 'Menu closed')}<b>Open menu</b></button>
      )}
    </div>
  );
}

function Preview() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]>('light');
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  return (
    <main className="pv">
      <header className="pv-head">
        <h1>Concert menu as a bottom sheet</h1>
        <p>Press anything. Tap the song or pull the handle down to close the menu; tap with two fingers or right-click the song to open it.</p>
        <div className="pv-seg" role="radiogroup" aria-label="Theme">
          {THEMES.map((o) => (
            <button key={o} type="button" role="radio" aria-checked={theme === o} className={theme === o ? 'on' : ''} onClick={() => setTheme(o)}>{o[0].toUpperCase() + o.slice(1)}</button>
          ))}
        </div>
      </header>
      <section><h2>Phone</h2><p>Three tabs. They stay at the bottom edge, under your thumb.</p><Screen kind="phone" /></section>
      <section><h2>Laptop or tablet</h2><p>No tabs: there is room to show all three side by side.</p><div className="pv-scroll"><Screen kind="wide" /></div></section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
