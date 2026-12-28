import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { X } from 'lucide-react';
import '@radix-ui/themes/tokens.css';
import '../../src/index.css';
import '../../src/i18n';
import './preview.css';
import ChordFinder from '../../src/components/ChordFinder';
import ChordFinderModal from '../../src/components/ChordFinderModal';
import ChordIcon from '../../src/components/ChordIcon';
import VisualMetronome from '../../src/components/VisualMetronome';

const THEMES = ['light', 'dark', 'stage'] as const;

function Preview() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]>('light');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <main className="pv">
      <header className="pv-head">
        <h1>Chord finder preview</h1>
        <p>Tap frets or keys to build a chord, and press play to hear it. Tempo is beside it to compare.</p>
        <div className="pv-seg" role="radiogroup" aria-label="Theme">
          {THEMES.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={theme === option}
              className={theme === option ? 'on' : ''}
              onClick={() => setTheme(option)}
            >
              {option[0].toUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>
      </header>

      <section className="pv-grid">
        <div className="song-toolbar-tool-card">
          <div className="song-toolbar-tool-card-header">
            <span className="song-toolbar-tool-card-title"><ChordIcon size={13} /> Chords</span>
            <X size={14} aria-hidden="true" />
          </div>
          <ChordFinder />
        </div>
        <div className="song-toolbar-tool-card">
          <div className="song-toolbar-tool-card-header">
            <span className="song-toolbar-tool-card-title">Tempo</span>
            <X size={14} aria-hidden="true" />
          </div>
          <VisualMetronome tempo={72} timeSignature="3/4" />
        </div>
      </section>

      <section className="pv-editor">
        <button type="button" className="btn" onClick={() => setPicking(true)}>Open it as in the song editor</button>
        {picked && <span>Inserted: <b>[{picked}]</b></span>}
      </section>

      {picking && (
        <ChordFinderModal
          onSelect={(name) => { setPicked(name); setPicking(false); }}
          onClose={() => setPicking(false)}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>);
