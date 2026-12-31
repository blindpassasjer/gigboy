import { StrictMode, useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import '@radix-ui/themes/tokens.css';
import '../../src/styles/fonts.css';
import '../../src/index.css';
import './preview.css';
import { GroupsMenu, NowMenu, SheetMenu, StageMenu } from './menus';
import { SONGS, useMenuState, type MenuState } from './state';

const THEMES = ['light', 'dark', 'stage'] as const;
const CHART: [string, string][] = [
  ['G           G7     C        G', 'Amazing grace, how sweet the sound'],
  ['G         Em      D', 'That saved a wretch like me'],
  ['G      G7      C       G', 'I once was lost, but now am found'],
  ['    Em    D      G', 'Was blind, but now I see'],
  ['G             G7       C       G', '’Twas grace that taught my heart to fear'],
  ['G         Em        D', 'And grace my fears relieved'],
  ['G     G7       C         G', 'How precious did that grace appear'],
  ['    Em     D       G', 'The hour I first believed'],
];

const VERSIONS: { id: string; name: string; text: string; Menu: ComponentType<{ s: MenuState }> }[] = [
  { id: 'now', name: 'Now', text: 'Nine tiles and six settings in one long list, all with the same weight. “Autoscroll” is cut off.', Menu: NowMenu },
  { id: 'groups', name: 'Named groups', text: 'Everything still on one panel, sorted under Beat, On screen and Band. Names on the left, controls on the right.', Menu: GroupsMenu },
  { id: 'stage', name: 'Stage first', text: 'What you need mid-song comes first. Song display and Band sync show their setting and open with one tap.', Menu: StageMenu },
  { id: 'sheet', name: 'Bottom sheet', text: 'Three tabs at the foot of the screen, so you see the text change size while you press.', Menu: SheetMenu },
];

function Phone({ Menu }: { Menu: ComponentType<{ s: MenuState }> }) {
  const s = useMenuState();
  return (
    <div className="pv-phone">
      <div className="pv-chart" onClick={() => { if (s.open) s.setOpen(false); else { s.setNote(''); s.setOpen(true); } }}
        style={{ '--t': s.text / 100, '--c': s.chord / 100 } as CSSProperties}>
        <h2>{SONGS[s.song]}</h2>
        {CHART.map(([chords, lyric]) => (
          <div key={lyric}>
            {s.content !== 'lyrics' && <pre className="c">{chords}</pre>}
            {s.content !== 'chords' && <pre>{lyric}</pre>}
          </div>
        ))}
      </div>
      {s.open ? <Menu s={s} /> : (
        <button type="button" className="pv-reopen" onClick={() => { s.setNote(''); s.setOpen(true); }}>{s.note && <b>{s.note}</b>}Tap to open the menu again</button>
      )}
    </div>
  );
}

function Preview() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]>('light');
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  return (
    <main className="pv">
      <header className="pv-head">
        <h1>Concert menu, three clearer versions</h1>
        <p>All four menus work, so press anything. In the app, two fingers, M or a right-click opens them.</p>
        <div className="pv-bar">
          <nav className="pv-seg" aria-label="Versions">
            {VERSIONS.map((v, i) => (
              <button key={v.id} type="button" onClick={() => strip.current?.children[i].scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })}>{v.name}</button>
            ))}
          </nav>
          <div className="pv-seg" role="radiogroup" aria-label="Theme">
            {THEMES.map((o) => (
              <button key={o} type="button" role="radio" aria-checked={theme === o} className={theme === o ? 'on' : ''} onClick={() => setTheme(o)}>{o[0].toUpperCase() + o.slice(1)}</button>
            ))}
          </div>
        </div>
      </header>
      <div className="pv-strip" ref={strip} tabIndex={0} aria-label="Menu versions">
        {VERSIONS.map((v) => (
          <section key={v.id} id={v.id}>
            <h2>{v.name}</h2><p>{v.text}</p>
            <Phone Menu={v.Menu} />
          </section>
        ))}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
