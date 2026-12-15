import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Music2, Repeat2, GitBranch, ArrowRight, Guitar, ArrowDownUp } from 'lucide-react';
import TabSequencerModal from './TabSequencerModal';
import StrumEditorModal from './StrumEditorModal';
import { serializeStrumBlock, uniqueChords, type StrumBlock } from '../utils/strumParser';
import ChordFinderModal from './ChordFinderModal';
import ChordSearchPanel from './ChordSearchPanel';
import { extractRecentChords } from '../utils/chordNames';
import { diatonicChords } from '../utils/musicTheory';
import { insertChordAtSelection } from '../utils/chordInsertion';
import { useTranslation } from 'react-i18next';

interface Props {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  tempo?: number;
  timeSignature?: string;
  /** Song key, e.g. "G" or "Am" — used to surface likely diatonic chords. */
  songKey?: string;
}

type Section = { label: string; name: string; icon: React.ReactNode; color: string };

const SECTIONS: Section[] = [
  { label: 'Intro',      name: 'intro',      icon: <Music2 size={13} />,   color: 'section-intro' },
  { label: 'Verse',      name: 'verse',      icon: <Music2 size={13} />,   color: 'section-verse' },
  { label: 'Chorus',     name: 'chorus',     icon: <Repeat2 size={13} />,  color: 'section-chorus' },
  { label: 'Bridge',     name: 'bridge',     icon: <GitBranch size={13} />,color: 'section-bridge' },
  { label: 'Pre-chorus', name: 'pre_chorus', icon: <ArrowRight size={13} />,color: 'section-prechorus' },
  { label: 'Interlude',  name: 'interlude',  icon: <Music2 size={13} />,   color: 'section-interlude' },
  { label: 'Solo',       name: 'solo',       icon: <Guitar size={13} />,   color: 'section-solo' },
  { label: 'Outro',      name: 'outro',      icon: <Repeat2 size={13} />,  color: 'section-outro' },
];

function insertAtCursor(
  textarea: HTMLTextAreaElement,
  text: string,
  value: string,
  onChange: (v: string) => void,
  newCursorOffset?: number,
) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const before = value.slice(0, start);
  const after = value.slice(end);
  onChange(before + text + after);
  const pos = newCursorOffset !== undefined ? start + newCursorOffset : start + text.length;
  requestAnimationFrame(() => {
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(pos, pos);
  });
}

function insertSection(
  sectionName: string,
  textarea: HTMLTextAreaElement,
  value: string,
  onChange: (v: string) => void,
) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selectedText = value.slice(start, end);

  if (selectedText) {
    const before = value.slice(0, start);
    const after = value.slice(end);
    const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const body = selectedText.endsWith('\n') ? selectedText : `${selectedText}\n`;
    const block = `${prefix}{start_of_${sectionName}}\n${body}{end_of_${sectionName}}\n`;
    onChange(before + block + after);
    const newPos = start + block.length;
    requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(newPos, newPos);
    });
  } else {
    const before = value.slice(0, start);
    const needsNewline = before.length > 0 && !before.endsWith('\n');
    const prefix = needsNewline ? '\n' : '';
    const block = `${prefix}{start_of_${sectionName}}\n\n{end_of_${sectionName}}\n`;
    // Place cursor on the blank line between start and end
    const cursorOffset = prefix.length + `{start_of_${sectionName}}\n`.length;
    insertAtCursor(textarea, block, value, onChange, cursorOffset);
  }
}

export default function ChordProToolbar({ textareaRef, value, onChange, tempo, timeSignature, songKey }: Props) {
  const { t } = useTranslation();
  const [showTabSequencer, setShowTabSequencer] = useState(false);
  const [showStrumEditor, setShowStrumEditor] = useState(false);
  const [showChordFinder, setShowChordFinder] = useState(false);
  const [showChordPopover, setShowChordPopover] = useState(false);
  const chordWrapRef = useRef<HTMLDivElement>(null);
  const showChordFinderRef = useRef(false);

  // Capture the cursor position when the modal opens so we insert at the right spot
  const pendingCursorRef = useRef(0);

  const recentChords = useMemo(() => extractRecentChords(value), [value]);
  const songChords = useMemo(() => uniqueChords(value), [value]);
  const keyChords = useMemo(() => (songKey ? diatonicChords(songKey) : []), [songKey]);

  useEffect(() => {
    showChordFinderRef.current = showChordFinder;
  }, [showChordFinder]);

  useEffect(() => {
    if (!showChordPopover) return;
    function handleOutside(e: MouseEvent) {
      // The chord-finder modal renders outside chordWrapRef (it's a fixed,
      // full-screen overlay) and handles its own dismissal.
      if (showChordFinderRef.current) return;
      if (chordWrapRef.current?.contains(e.target as Node)) return;
      setShowChordPopover(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showChordPopover]);

  function handleSectionClick(name: string) {
    if (!textareaRef.current) return;
    insertSection(name, textareaRef.current, value, onChange);
  }

  function handleInsertTab() {
    if (!textareaRef.current) return;
    pendingCursorRef.current = textareaRef.current.selectionStart;
    setShowTabSequencer(true);
  }

  function handleTabSequencerInsert(tabLines: string[]) {
    setShowTabSequencer(false);
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = pendingCursorRef.current;
    const before = value.slice(0, start);
    const after = value.slice(start);
    const needsNewline = before.length > 0 && !before.endsWith('\n');
    const prefix = needsNewline ? '\n' : '';
    const block = `${prefix}{start_of_tab}\n${tabLines.join('\n')}\n{end_of_tab}\n`;
    onChange(before + block + after);
    const newPos = start + block.length;
    requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(newPos, newPos);
    });
  }

  function handleInsertStrum() {
    if (!textareaRef.current) return;
    pendingCursorRef.current = textareaRef.current.selectionStart;
    setShowStrumEditor(true);
  }

  function handleStrumInsert(strum: StrumBlock) {
    setShowStrumEditor(false);
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const start = pendingCursorRef.current;
    const before = value.slice(0, start);
    const after = value.slice(start);
    const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const block = `${prefix}${serializeStrumBlock(strum)}\n`;
    onChange(before + block + after);
    const newPos = start + block.length;
    requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(newPos, newPos);
    });
  }

  function handleChordInsert(chordName: string) {
    if (!textareaRef.current) return;
    insertChordAtSelection(textareaRef.current, chordName, value, onChange);
    setShowChordPopover(false);
    setShowChordFinder(false);
  }

  return (
    <>
    {showTabSequencer && (
      <TabSequencerModal
        onInsert={handleTabSequencerInsert}
        onClose={() => setShowTabSequencer(false)}
        tempo={tempo}
      />
    )}
    {showStrumEditor && (
      <StrumEditorModal
        chords={songChords}
        tempo={tempo}
        timeSignature={timeSignature}
        onInsert={handleStrumInsert}
        onClose={() => setShowStrumEditor(false)}
      />
    )}
    {showChordFinder && (
      <ChordFinderModal
        onSelect={handleChordInsert}
        onClose={() => setShowChordFinder(false)}
      />
    )}
    <div className="chordpro-toolbar">
      <div className="toolbar-group">
        <div className="toolbar-chord-btn-wrap" ref={chordWrapRef}>
          <button
            type="button"
            className="toolbar-btn toolbar-btn--chord"
            onClick={() => setShowChordPopover((v) => !v)}
            title={t('chords.insertChord')}
          >
            <Music2 size={13} />
            {t('chords.chord')}
          </button>
          {showChordPopover && (
            <div className="toolbar-chord-popover-anchor">
              <ChordSearchPanel
                keyChords={keyChords}
                keyLabel={songKey ? t('songView.keyOf', { key: songKey }) : t('songFilters.key')}
                recentChords={recentChords}
                onSelect={handleChordInsert}
                onRequestFinder={() => setShowChordFinder(true)}
                onEscape={() => setShowChordPopover(false)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <span className="toolbar-label">{t('chords.section')}</span>
        {SECTIONS.map((s) => (
          <button
            key={s.name}
            type="button"
            className={`toolbar-btn toolbar-btn--section ${s.color}`}
            onClick={() => handleSectionClick(s.name)}
            title={t('chords.insertBlock', { section: t(`chords.sections.${s.name}`) })}
          >
            {s.icon}
            {t(`chords.sections.${s.name}`)}
          </button>
        ))}
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <span className="toolbar-label">{t('chords.tab')}</span>
        <button
          type="button"
          className="toolbar-btn toolbar-btn--section section-tab"
          onClick={handleInsertTab}
          title={t('chords.insertTabTitle')}
        >
          <Guitar size={13} />
          {t('chords.insertTab')}
        </button>
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <span className="toolbar-label">{t('chords.strum')}</span>
        <button
          type="button"
          className="toolbar-btn toolbar-btn--section section-tab"
          onClick={handleInsertStrum}
          title={t('chords.insertStrumTitle')}
        >
          <ArrowDownUp size={13} />
          {t('chords.insertStrum')}
        </button>
      </div>
    </div>
    </>
  );
}
