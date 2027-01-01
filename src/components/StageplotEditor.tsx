import i18n from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Maximize2, Plug, Plus, RotateCw, Trash2, Unplug, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { Stageplot, StageplotItem } from '../types';
import { generateId } from '../lib/uuid';
import {
  stageplotIconForKind,
  stageplotItemDisplayScale,
  stageplotItemBadge,
  stageplotItemBadgeSide,
  stageplotItemCaption,
  stageplotIsOutputKind,
  stageplotStartsWithoutChannel,
  stageplotChannelClash,
  stageplotChannelNumbers,
  stageplotChannelsOverlap,
  stageplotLists,
  STAGEPLOT_ITEM_SCALE_MIN,
  STAGEPLOT_ITEM_SCALE_MAX,
  STAGEPLOT_RISER_ASPECT,
  STAGEPLOT_RISER_WIDTH,
  type StageplotListEntry,
} from '../lib/stageplotIcons';
import { clamp01 } from '../lib/lineAnchor';
import { useIsPhone } from '../hooks/useIsPhone';
import { useTranslation } from 'react-i18next';

interface StageplotEditorProps {
  stageplot: Stageplot;
  canEdit: boolean;
  /** Which half to show on a phone, where the stage and the lists take turns. */
  phoneTab?: 'stage' | 'list';
  /** `before` is what the items were before this edit. */
  onSaveContent: (items: StageplotItem[], before: StageplotItem[]) => Promise<void>;
}

const ITEM_DRAG_MIME = 'application/x-gigboy-stageplot-item-template';
/** Movement below this is a tap, not a drag. */
const DRAG_THRESHOLD_PX = 4;
const CUSTOM_ITEM_TEMPLATE = { kind: 'custom', label: 'Custom item', color: '#6b7280' } as const;

/** Palette templates carry English labels; new items get the label in the user's language. */
function paletteLabel(template: { kind: string; label: string }): string {
  return i18n.t(`stageplot.items.${template.kind}`, { defaultValue: template.label });
}

// Cycled through for items added via a palette click (rather than dragged to
// an exact spot), so repeated clicks land near the center without stacking
// exactly on top of each other.
const CLICK_ADD_OFFSETS: Array<{ dx: number; dy: number }> = [
  { dx: 0, dy: 0 },
  { dx: 0.05, dy: 0.04 },
  { dx: -0.05, dy: 0.06 },
  { dx: 0.06, dy: -0.05 },
  { dx: -0.06, dy: -0.04 },
  { dx: 0.03, dy: 0.08 },
  { dx: -0.03, dy: -0.08 },
];

interface PaletteItem {
  kind: string;
  label: string;
  color: string;
}

interface PaletteCategory {
  name: string;
  items: PaletteItem[];
}

const CATEGORY_KEYS: Record<string, string> = { Instruments: 'instruments', 'Drum Kit': 'drumKit', 'Speakers & Amps': 'speakers', 'Stage Gear': 'stageGear' };

const PALETTE_CATEGORIES: PaletteCategory[] = [
  {
    name: 'Instruments',
    items: [
      { kind: 'vocals', label: 'Vocals', color: '#f97316' },
      { kind: 'guitar', label: 'Guitar', color: '#22c55e' },
      { kind: 'bass', label: 'Bass', color: '#0ea5e9' },
      { kind: 'drums', label: 'Drums', color: '#ef4444' },
      { kind: 'keys', label: 'Keys', color: '#a855f7' },
      { kind: 'violin', label: 'Violin', color: '#d946ef' },
      { kind: 'trumpet', label: 'Trumpet', color: '#ea580c' },
      { kind: 'saxophone', label: 'Saxophone', color: '#dc2626' },
    ],
  },
  {
    name: 'Drum Kit',
    items: [
      { kind: 'drum-kick', label: 'Kick', color: '#ef4444' },
      { kind: 'drum-snare', label: 'Snare', color: '#f43f5e' },
      { kind: 'drum-hihat', label: 'Hi-Hat', color: '#fb7185' },
      { kind: 'drum-rack-tom', label: 'Rack Tom', color: '#e11d48' },
      { kind: 'drum-floor-tom', label: 'Floor Tom', color: '#be123c' },
      { kind: 'drum-crash', label: 'Crash', color: '#fb923c' },
      { kind: 'drum-ride', label: 'Ride', color: '#c2410c' },
      { kind: 'drum-overhead', label: 'Overhead', color: '#9f1239' },
    ],
  },
  {
    name: 'Speakers & Amps',
    items: [
      { kind: 'monitor', label: 'Monitor', color: '#f59e0b' },
      { kind: 'pa', label: 'PA', color: '#059669' },
      { kind: 'subs', label: 'Subs', color: '#1e40af' },
      { kind: 'iem', label: 'IEM', color: '#7c3aed' },
      { kind: 'amp', label: 'Amp', color: '#6b7280' },
      { kind: 'guitar-amp', label: 'Guitar Amp', color: '#14b8a6' },
      { kind: 'bass-amp', label: 'Bass Amp', color: '#06b6d4' },
      { kind: 'keyboard-amp', label: 'Keyboard Amp', color: '#8b5cf6' },
    ],
  },
  {
    name: 'Stage Gear',
    items: [
      { kind: 'power', label: 'Power', color: '#6b7280' },
      { kind: 'di', label: 'DI Box', color: '#6b7280' },
      { kind: 'riser', label: 'Riser', color: '#6b7280' },
      { kind: 'laptop', label: 'Laptop', color: '#6b7280' },
      { kind: 'music-stand', label: 'Music Stand', color: '#6b7280' },
    ],
  },
];

function normalizeRotation(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return ((value % 360) + 360) % 360;
}

type ItemPatch = Partial<Pick<StageplotItem, 'label' | 'channel' | 'player' | 'mic' | 'phantom' | 'stand' | 'broughtBy' | 'description' | 'noChannel'>>;
type TextField = 'label' | 'channel' | 'player' | 'mic' | 'stand' | 'description';

const MIC_LIST = 'stageplot-mics';
const STAND_LIST = 'stageplot-stands';
/** Suggestions only: anything can be typed. */
const MICS = ['SM58', 'SM57', 'Beta 52', 'e604', 'DI', 'Stereo DI'];

interface DraftInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onCommit: (value: string) => void;
}

/**
 * A text field that keeps what is typed to itself until it is left, so typing doesn't fight updates
 * from elsewhere. Also saves when it disappears while still in use, as iPhones keep a field focused
 * when a button is tapped.
 */
function DraftInput({ value, onCommit, ...props }: DraftInputProps) {
  const [draft, setDraft] = useState(value);
  const latest = useRef({ draft, value, onCommit });
  latest.current = { draft, value, onCommit };

  useEffect(() => setDraft(value), [value]);

  const commit = useCallback(() => {
    const { draft: typed, value: saved, onCommit: save } = latest.current;
    if (typed.trim() !== saved) save(typed.trim());
  }, []);
  useEffect(() => commit, [commit]);

  return (
    <input
      type="text"
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    />
  );
}

interface FieldProps {
  item: StageplotItem;
  onCommit: (patch: ItemPatch) => void;
}

function ItemTextInput({ item, field, onCommit, label, ...props }: FieldProps & { field: TextField; label: string } & Omit<DraftInputProps, 'value' | 'onCommit'>) {
  const list = field === 'mic' ? MIC_LIST : field === 'stand' ? STAND_LIST : undefined;
  return (
    <DraftInput
      list={list}
      {...props}
      aria-label={label}
      value={item[field] ?? ''}
      // An item always keeps a name.
      onCommit={(value) => onCommit({ [field]: value || (field === 'label' ? item.label : undefined) })}
    />
  );
}

function BroughtBySelect({ item, onCommit, label }: FieldProps & { label: string }) {
  const { t } = useTranslation();
  return (
    <select
      aria-label={label}
      value={item.broughtBy ?? ''}
      onChange={(event) => onCommit({ broughtBy: (event.target.value || undefined) as StageplotItem['broughtBy'] })}
    >
      <option value="">–</option>
      <option value="venue">{t('stageplot.venue')}</option>
      <option value="band">{t('stageplot.band')}</option>
    </select>
  );
}

function PhantomCheckbox({ item, onCommit, label }: FieldProps & { label?: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={item.phantom === true}
      onChange={(event) => onCommit({ phantom: event.target.checked || undefined })}
    />
  );
}

function StageplotIcon({ kind, className }: { kind: string; className: string }) {
  return <img src={stageplotIconForKind(kind)} alt="" aria-hidden="true" draggable={false} className={`stageplot-instrument-icon ${className}`} />;
}

interface ListProps {
  items: StageplotItem[];
  canEdit: boolean;
  selectedItemId: string | null;
  onSelect: (itemId: string) => void;
  onCommit: (itemId: string, patch: ItemPatch) => void;
  onRemove: (itemId: string) => void;
}

/** One of the three lists under the stage, as a table to fill in. */
function ItemTable({ list, entries, items, canEdit, selectedItemId, onSelect, onCommit, onRemove }: ListProps & {
  list: 'inputs' | 'monitors' | 'others';
  entries: StageplotListEntry[];
}) {
  const { t } = useTranslation();
  const columns: Array<{ field: TextField | 'phantom' | 'broughtBy'; title: string }> = [
    { field: 'label', title: t(list === 'inputs' ? 'stageplot.source' : list === 'monitors' ? 'stageplot.type' : 'stageplot.itemTitle') },
    { field: 'player', title: t(list === 'inputs' ? 'stageplot.player' : 'stageplot.for') },
    ...(list === 'inputs' ? [
      { field: 'mic' as const, title: t('stageplot.mic') },
      { field: 'phantom' as const, title: t('stageplot.phantomShort') },
      { field: 'stand' as const, title: t('stageplot.stand') },
    ] : []),
    ...(list === 'monitors' ? [{ field: 'description' as const, title: t('stageplot.wantsToHear') }] : []),
    { field: 'broughtBy', title: t('stageplot.broughtBy') },
    ...(list === 'monitors' ? [] : [{ field: 'description' as const, title: t('stageplot.notes') }]),
  ];

  const readOnly = (item: StageplotItem, field: (typeof columns)[number]['field']) => {
    if (field === 'phantom') return item.phantom ? t('stageplot.yes') : '';
    if (field === 'broughtBy') return item.broughtBy ? t(`stageplot.${item.broughtBy}`) : '';
    return item[field] ?? '';
  };

  return (
    <div className="stageplot-table-scroll">
      <table className={`stageplot-table stageplot-table--${list}`}>
        <thead>
          <tr>
            {list === 'others' ? null : <th>{t(list === 'inputs' ? 'stageplot.channelShort' : 'stageplot.mix')}</th>}
            <th aria-label={t('stageplot.selectOnStage')} />
            {columns.map(({ field, title }) => <th key={field}>{title}</th>)}
            {canEdit ? <th aria-label={t('pageHeader.moreActions')} /> : null}
          </tr>
        </thead>
        <tbody>
          {entries.map(({ item, index }) => {
            const commit = (patch: ItemPatch) => onCommit(item.id, patch);
            const clash = stageplotChannelClash(item, items);
            const clashNote = clash ? t('stageplot.channelInUse', { channel: item.channel, label: clash.label || t('stageplot.anotherItem') }) : undefined;
            const numberClass = `stageplot-channel${list === 'monitors' ? ' stageplot-channel--output' : ''}${item.channel?.trim() ? '' : ' stageplot-channel--unset'}${clash ? ' stageplot-channel--clash' : ''}`;
            return (
              <tr key={item.id} className={selectedItemId === item.id ? 'is-selected' : undefined}>
                {list === 'others' ? null : (
                  <td>
                    {canEdit ? (
                      <ItemTextInput item={item} field="channel" label={t('stageplot.channelNumber')} placeholder={`#${index + 1}`} title={clashNote} aria-invalid={clash ? true : undefined} className={numberClass} onCommit={commit} />
                    ) : (
                      <span className={numberClass} title={clashNote}>{stageplotItemBadge(item, index).value}</span>
                    )}
                  </td>
                )}
                <td>
                  <button
                    type="button"
                    className="stageplot-row-btn"
                    onClick={() => onSelect(item.id)}
                    title={t('stageplot.selectOnStage')}
                    aria-label={t('stageplot.selectItemOnStage', { label: item.label || t('stageplot.item') })}
                  >
                    <StageplotIcon kind={item.kind} className="stageplot-instrument-icon--legend" />
                  </button>
                </td>
                {columns.map(({ field, title }) => (
                  <td key={field} className={`stageplot-cell--${field}`}>
                    {!canEdit ? <span className="stageplot-cell-text">{readOnly(item, field)}</span>
                      : field === 'phantom' ? <PhantomCheckbox item={item} label={t('stageplot.phantom')} onCommit={commit} />
                        : field === 'broughtBy' ? <BroughtBySelect item={item} label={title} onCommit={commit} />
                          : <ItemTextInput item={item} field={field} label={title} onCommit={commit} />}
                  </td>
                ))}
                {canEdit ? (
                  <td className="stageplot-row-actions">
                    <button
                      type="button"
                      className="stageplot-row-btn"
                      onClick={() => commit({ noChannel: !item.noChannel })}
                      title={item.noChannel ? t('stageplot.needsChannel') : t('stageplot.noOwnChannelLong')}
                      aria-label={item.noChannel ? t('stageplot.needsChannel') : t('stageplot.noOwnChannel')}
                    >
                      {item.noChannel ? <Plug size={15} aria-hidden="true" /> : <Unplug size={15} aria-hidden="true" />}
                    </button>
                    <button type="button" className="stageplot-row-btn stageplot-row-btn--remove" onClick={() => onRemove(item.id)} title={t('stageplot.removeItem')} aria-label={t('stageplot.removeItem')}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The same list on a phone: one line per item, which opens it for editing. */
function PhoneList({ entries, canEdit, onOpen }: { entries: StageplotListEntry[]; canEdit: boolean; onOpen: (itemId: string) => void }) {
  const { t } = useTranslation();
  return (
    <ul className="stageplot-phone-list">
      {entries.map(({ item, index }) => {
        const details = [
          item.player,
          item.mic,
          item.phantom && t('stageplot.phantomShort'),
          item.stand,
          item.broughtBy === 'band' && t('stageplot.bandBringsIt'),
          item.description,
        ].filter(Boolean).join(' · ');
        const line = (
          <>
            {item.noChannel ? <span className="stageplot-channel stageplot-channel--none">–</span> : (
              <span className={`stageplot-channel${stageplotIsOutputKind(item.kind) ? ' stageplot-channel--output' : ''}${item.channel?.trim() ? '' : ' stageplot-channel--unset'}`}>
                {stageplotItemBadge(item, index).value}
              </span>
            )}
            <StageplotIcon kind={item.kind} className="stageplot-instrument-icon--legend" />
            <span className="stageplot-phone-line">
              {item.label || t('stageplot.untitled')}
              {details ? <small>{details}</small> : null}
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {canEdit ? <button type="button" onClick={() => onOpen(item.id)}>{line}</button> : <div>{line}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** A panel at the bottom of a phone's screen, with the stage still in sight above it. */
function PhonePanel({ title, icon, actions, onClose, children }: { title: string; icon?: React.ReactNode; actions?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return createPortal(
    <div className="stageplot-panel" role="dialog" aria-label={title}>
      <div className="stageplot-panel-header">
        {icon}
        <strong>{title}</strong>
        {actions}
        <button type="button" className="stageplot-panel-btn" onClick={onClose} aria-label={t('common.close')}><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="stageplot-panel-body">{children}</div>
    </div>,
    document.body,
  );
}

function ItemPanel({ item, items, onCommit, onRemove, onStep, onClose }: FieldProps & { items: StageplotItem[]; onRemove: () => void; onStep: (by: 1 | -1) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const isOutput = stageplotIsOutputKind(item.kind);
  const clash = stageplotChannelClash(item, items);
  const field = (name: TextField, label: string) => (
    <label>
      <span>{label}</span>
      <ItemTextInput item={item} field={name} label={label} onCommit={onCommit} />
    </label>
  );
  return (
    <PhonePanel
      title={item.label || t('stageplot.untitled')}
      icon={<StageplotIcon kind={item.kind} className="stageplot-instrument-icon--legend" />}
      onClose={onClose}
      actions={(
        <>
          <button type="button" className="stageplot-panel-btn" onClick={() => onStep(-1)} aria-label={t('stageplot.previousItem')}><ChevronLeft size={18} aria-hidden="true" /></button>
          <button type="button" className="stageplot-panel-btn" onClick={() => onStep(1)} aria-label={t('stageplot.nextItem')}><ChevronRight size={18} aria-hidden="true" /></button>
        </>
      )}
    >
      {/* Keyed by item, so that what was being typed is saved to the item it was typed in. */}
      <div key={item.id} className="stageplot-panel-fields">
        {field('label', t('stageplot.name'))}
        {field('player', t(isOutput ? 'stageplot.for' : 'stageplot.player'))}
        {item.noChannel ? null : field('channel', t(isOutput ? 'stageplot.mix' : 'stageplot.channel'))}
        {isOutput || item.noChannel ? null : field('mic', t('stageplot.mic'))}
        {isOutput || item.noChannel ? null : field('stand', t('stageplot.stand'))}
        <label>
          <span>{t('stageplot.broughtBy')}</span>
          <BroughtBySelect item={item} label={t('stageplot.broughtBy')} onCommit={onCommit} />
        </label>
        {clash ? <p className="stageplot-panel-wide stageplot-panel-warning">{t('stageplot.channelInUse', { channel: item.channel, label: clash.label || t('stageplot.anotherItem') })}</p> : null}
        <div className="stageplot-panel-wide">{field('description', t(isOutput && !item.noChannel ? 'stageplot.wantsToHear' : 'stageplot.notes'))}</div>
        {isOutput || item.noChannel ? null : (
          <label className="stageplot-panel-check stageplot-panel-wide"><PhantomCheckbox item={item} onCommit={onCommit} />{t('stageplot.phantom')}</label>
        )}
        <label className="stageplot-panel-check stageplot-panel-wide">
          <input type="checkbox" checked={!item.noChannel} onChange={(event) => onCommit({ noChannel: !event.target.checked })} />
          {t('stageplot.needsChannel')}
        </label>
        <button type="button" className="stageplot-panel-remove" onClick={onRemove}><Trash2 size={15} aria-hidden="true" /> {t('stageplot.removeItem')}</button>
      </div>
    </PhonePanel>
  );
}

function showStage(stage: HTMLElement | null, block: ScrollLogicalPosition) {
  stage?.scrollIntoView?.({
    block,
    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

export default function StageplotEditor({ stageplot, canEdit, phoneTab = 'stage', onSaveContent }: StageplotEditorProps) {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const stageRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<StageplotItem[]>(stageplot.items);
  // What the next edit builds on. State alone is a render behind when two edits come at once, as
  // when leaving a field by pressing a button.
  const itemsRef = useRef(items);
  /** Whether the press that is ending moved something, so that its click isn't taken for a tap. */
  const draggedRef = useRef(false);
  /** While something is being moved, what comes in from outside waits, so it doesn't jump back. */
  const draggingRef = useRef(false);
  const waitingItemsRef = useRef<StageplotItem[] | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [category, setCategory] = useState(PALETTE_CATEGORIES[0].name);
  const [panel, setPanel] = useState<'item' | 'add' | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const showItems = useCallback((next: StageplotItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const shownItems = stageplot.items;
  useEffect(() => {
    if (draggingRef.current) waitingItemsRef.current = shownItems;
    else showItems(shownItems);
  }, [showItems, shownItems]);
  useEffect(() => { setSelectedItemId(null); setPanel(null); }, [stageplot.id]);

  const saveItems = useCallback((next: StageplotItem[], before = itemsRef.current) => {
    showItems(next);
    // The page says so when saving fails.
    void onSaveContent(next, before).catch(() => {});
  }, [onSaveContent, showItems]);

  const lists = useMemo(() => stageplotLists(items), [items]);
  const selectedItem = items.find((item) => item.id === selectedItemId);

  // Lowest channel number not already claimed by another item on the same
  // list, so new items (or items switched back to needing a channel) get
  // patched in numerically rather than left blank for the user to fill in
  // by hand. Inputs and outputs (monitors/PA/subs/IEM) are numbered as two
  // separate sequences, matching how a real input list vs. monitor list works.
  // Items currently marked "no channel" don't count as occupying their old
  // number — that number is free for anyone else to claim while it's unused.
  const nextAvailableChannel = (isOutput: boolean, excludeItemId?: string): string => {
    const usedChannels = new Set(
      itemsRef.current
        .filter((item) => item.id !== excludeItemId && !item.noChannel && stageplotIsOutputKind(item.kind) === isOutput)
        .flatMap((item) => stageplotChannelNumbers(item.channel))
    );
    let candidate = 1;
    while (usedChannels.has(candidate)) candidate += 1;
    return String(candidate);
  };

  const addItemAtPosition = (template: PaletteItem, x: number, y: number) => {
    const item: StageplotItem = {
      id: generateId(),
      kind: template.kind,
      label: paletteLabel(template),
      color: template.color,
      x,
      y,
      rotation: 0,
      ...(stageplotStartsWithoutChannel(template.kind)
        ? { noChannel: true }
        : { channel: nextAvailableChannel(stageplotIsOutputKind(template.kind)) }),
    };
    saveItems([...itemsRef.current, item]);
    setSelectedItemId(item.id);
    if (isPhone) setPanel('item');
  };

  const handlePaletteDragStart = (event: React.DragEvent<HTMLButtonElement>, template: PaletteItem) => {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(ITEM_DRAG_MIME, JSON.stringify(template));
    event.dataTransfer.setData('text/plain', paletteLabel(template));
  };

  const handlePaletteAddClick = (template: PaletteItem) => {
    if (!canEdit) return;
    // Stagger successive click-added items around the center instead of
    // dropping every one on the exact same spot, so they don't perfectly
    // overlap and need to be dragged apart by hand.
    const offset = CLICK_ADD_OFFSETS[itemsRef.current.length % CLICK_ADD_OFFSETS.length];
    addItemAtPosition(template, clamp01(0.5 + offset.dx), clamp01(0.5 + offset.dy));
  };

  const handleStageDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canEdit) return;
    const raw = event.dataTransfer.getData(ITEM_DRAG_MIME);
    if (!raw) return;

    event.preventDefault();

    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    try {
      const template = JSON.parse(raw) as { kind?: unknown; label?: unknown; color?: unknown };
      if (typeof template.kind !== 'string' || typeof template.label !== 'string') return;
      addItemAtPosition(
        {
          kind: template.kind,
          label: template.label,
          color: typeof template.color === 'string' ? template.color : '#6b7280',
        },
        clamp01((event.clientX - rect.left) / rect.width),
        clamp01((event.clientY - rect.top) / rect.height)
      );
    } catch {
      // Ignore malformed drag payloads.
    }
  };

  /**
   * Follows a finger or mouse from where it went down until it lets go, then saves. A touch that
   * hardly moves is a tap to select, so it changes and saves nothing.
   */
  const dragItem = (
    event: React.PointerEvent<HTMLElement>,
    itemId: string,
    begin: (item: StageplotItem, rect: DOMRect) => (moveEvent: PointerEvent) => Partial<StageplotItem>,
  ) => {
    const rect = stageRef.current?.getBoundingClientRect();
    const start = itemsRef.current.find((item) => item.id === itemId);
    if (!canEdit || !rect || !start) return;

    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const { clientX, clientY } = event;
    const patchFor = begin(start, rect);
    const before = itemsRef.current;
    let latestItems: StageplotItem[] | null = null;
    draggingRef.current = true;

    const move = (moveEvent: PointerEvent) => {
      const distance = Math.hypot(moveEvent.clientX - clientX, moveEvent.clientY - clientY);
      if (!latestItems && distance < DRAG_THRESHOLD_PX) return;
      const patch = patchFor(moveEvent);
      latestItems = itemsRef.current.map((item) => (item.id === itemId ? { ...item, ...patch } : item));
      showItems(latestItems);
    };

    const release = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', release);
      target.removeEventListener('pointercancel', release);
      draggedRef.current = latestItems !== null;
      draggingRef.current = false;
      if (latestItems) saveItems(latestItems, before);
      else if (waitingItemsRef.current) showItems(waitingItemsRef.current);
      waitingItemsRef.current = null;
    };

    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', release);
    target.addEventListener('pointercancel', release);
  };

  const moveItem = (itemId: string, event: React.PointerEvent<HTMLButtonElement>) => {
    const { clientX, clientY } = event;
    dragItem(event, itemId, (item, rect) => (moveEvent) => ({
      x: clamp01(item.x + (moveEvent.clientX - clientX) / rect.width),
      y: clamp01(item.y + (moveEvent.clientY - clientY) / rect.height),
    }));
  };

  const updateItemFields = (itemId: string, patch: ItemPatch) => {
    const current = itemsRef.current.find((item) => item.id === itemId);
    if (!canEdit || !current) return;
    const nextPatch = { ...patch };
    if (typeof patch.noChannel === 'boolean') {
      const isOutput = stageplotIsOutputKind(current.kind);
      const remembered = current.channel?.trim();
      // Switched off, an item remembers its number (or the one it was shown with), to get it back
      // if it is switched on again before another item has taken it.
      const taken = !patch.noChannel && itemsRef.current.some((item) => (
        item.id !== itemId && !item.noChannel && stageplotIsOutputKind(item.kind) === isOutput && stageplotChannelsOverlap(item.channel, remembered)
      ));
      if (!remembered || taken) nextPatch.channel = nextAvailableChannel(isOutput, itemId);
    }
    saveItems(itemsRef.current.map((item) => (item.id === itemId ? { ...item, ...nextPatch } : item)));
  };

  const removeItem = useCallback((itemId: string) => {
    if (!canEdit) return;
    saveItems(itemsRef.current.filter((item) => item.id !== itemId));
    setSelectedItemId((current) => (current === itemId ? null : current));
    setPanel(null);
  }, [canEdit, saveItems]);

  const openItem = (itemId: string) => {
    setSelectedItemId(itemId);
    setPanel('item');
  };

  // With a panel open, the stage moves up to stay in sight above it.
  useEffect(() => {
    if (panel === 'item' && phoneTab === 'stage') showStage(stageRef.current, 'start');
  }, [panel, phoneTab]);

  const selectFromTable = (itemId: string) => {
    setSelectedItemId(itemId);
    showStage(stageRef.current, 'nearest');
  };

  const stepItem = (by: 1 | -1) => {
    const order = [...lists.inputs, ...lists.monitors, ...lists.others].map(({ item }) => item.id);
    const at = order.indexOf(selectedItemId ?? '');
    setSelectedItemId(order[(at + by + order.length) % order.length] ?? null);
  };

  const rotateItemWithHandle = (itemId: string, event: React.PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY } = event;
    dragItem(event, itemId, (item, rect) => {
      const centerX = rect.left + item.x * rect.width;
      const centerY = rect.top + item.y * rect.height;
      const angleTo = (x: number, y: number) => (Math.atan2(y - centerY, x - centerX) * 180) / Math.PI;
      const angleOffset = angleTo(clientX, clientY) - normalizeRotation(item.rotation);
      return (moveEvent) => ({ rotation: normalizeRotation(angleTo(moveEvent.clientX, moveEvent.clientY) - angleOffset) });
    });
  };

  const resizeItemWithHandle = (itemId: string, event: React.PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY } = event;
    dragItem(event, itemId, (item, rect) => {
      const distanceTo = (x: number, y: number) =>
        Math.hypot(x - (rect.left + item.x * rect.width), y - (rect.top + item.y * rect.height));
      // Scales relative to where the handle was grabbed rather than jumping to an absolute size.
      const startDistance = Math.max(1, distanceTo(clientX, clientY));
      const startScale = typeof item.scale === 'number' && Number.isFinite(item.scale) ? item.scale : 1;
      return (moveEvent) => ({
        scale: Math.min(
          STAGEPLOT_ITEM_SCALE_MAX,
          Math.max(STAGEPLOT_ITEM_SCALE_MIN, startScale * (distanceTo(moveEvent.clientX, moveEvent.clientY) / startDistance)),
        ),
      });
    });
  };

  useEffect(() => {
    if (!canEdit || !selectedItemId) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      event.preventDefault();
      removeItem(selectedItemId);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, selectedItemId, removeItem]);

  const paletteButton = (entry: PaletteItem) => (
    <button
      key={entry.kind}
      type="button"
      className="stageplot-palette-btn"
      draggable
      onDragStart={(event) => handlePaletteDragStart(event, entry)}
      onClick={() => handlePaletteAddClick(entry)}
      title={t('stageplot.dragToStage', { label: paletteLabel(entry) })}
    >
      <StageplotIcon kind={entry.kind} className="stageplot-instrument-icon--palette" />
      <span>{paletteLabel(entry)}</span>
    </button>
  );
  const categoryName = (name: string) => t(`stageplot.categories.${CATEGORY_KEYS[name]}`);
  const customButton = (
    <button
      type="button"
      className="stageplot-palette-btn stageplot-palette-btn--custom"
      draggable
      onDragStart={(event) => handlePaletteDragStart(event, CUSTOM_ITEM_TEMPLATE)}
      onClick={() => handlePaletteAddClick(CUSTOM_ITEM_TEMPLATE)}
      title={t('stageplot.addCustom')}
    >
      <Plus size={14} aria-hidden="true" />
      <span>{t('stageplot.custom')}</span>
    </button>
  );

  const stageItem = (item: StageplotItem, index: number) => {
    const badge = stageplotItemBadge(item, index);
    const caption = stageplotItemCaption(item);
    const selected = selectedItemId === item.id;
    const isRiser = item.kind === 'riser';
    return (
      <button
        key={item.id}
        type="button"
        draggable={false}
        className={`stageplot-item${isRiser ? ' stageplot-item--riser' : ''}${selected ? ' stageplot-item--selected' : ''}`}
        style={{
          left: `${item.x * 100}%`,
          top: `${item.y * 100}%`,
          ['--item-scale' as string]: stageplotItemDisplayScale(item),
          ...(isRiser ? {
            ['--riser-width' as string]: `${STAGEPLOT_RISER_WIDTH * 100}cqw`,
            aspectRatio: STAGEPLOT_RISER_ASPECT,
          } : null),
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          setSelectedItemId(item.id);
          moveItem(item.id, event);
        }}
        onClick={() => {
          setSelectedItemId(item.id);
          if (isPhone && canEdit && !draggedRef.current) setPanel('item');
          draggedRef.current = false;
        }}
        title={[item.label, item.noChannel ? null : (badge.isChannel ? t('stageplot.chBadge', { value: badge.value }) : t('stageplot.itemBadge', { value: badge.value }))].filter(Boolean).join(' — ')}
      >
        <span className="stageplot-item-icon-wrap" style={{ transform: `rotate(${normalizeRotation(item.rotation)}deg)` }}>
          {isRiser ? <span className="stageplot-riser-label">{item.label}</span> : <StageplotIcon kind={item.kind} className="stageplot-instrument-icon--item" />}
          {canEdit && selected ? (
            <span
              className="stageplot-rotation-handle"
              aria-label={t('stageplot.rotate')}
              title={t('stageplot.dragRotate')}
              onPointerDown={(event) => rotateItemWithHandle(item.id, event)}
            >
              <RotateCw size={13} strokeWidth={2.5} aria-hidden="true" />
            </span>
          ) : null}
        </span>
        {canEdit && selected ? (
          <span
            className="stageplot-resize-handle"
            aria-label={t('stageplot.resize')}
            title={t('stageplot.dragResize')}
            onPointerDown={(event) => resizeItemWithHandle(item.id, event)}
          >
            <Maximize2 size={13} strokeWidth={2.5} aria-hidden="true" />
          </span>
        ) : null}
        {!isRiser && (caption.name || caption.player) ? (
          <span className="stageplot-item-caption">
            {caption.name}
            {caption.player ? <small>{caption.player}</small> : null}
          </span>
        ) : null}
        {item.noChannel ? null : (
          <span
            className={`stageplot-item-number stageplot-item-number--${stageplotItemBadgeSide(item, items)}${badge.isChannel ? (stageplotIsOutputKind(item.kind) ? ' stageplot-item-number--output' : ' stageplot-item-number--input') : ' stageplot-item-number--index'}`}
            aria-hidden="true"
          >
            {badge.value}
          </span>
        )}
      </button>
    );
  };

  const listSections = [
    { list: 'inputs' as const, title: t('stageplot.inputList') },
    { list: 'monitors' as const, title: t('stageplot.monitorMixes') },
    { list: 'others' as const, title: t('stageplot.alsoOnStage') },
  ].filter(({ list }) => lists[list].length > 0);

  return (
    <>
      {isPhone && phoneTab !== 'stage' ? null : (
        <section className="technical-rider-section">
          <div className="technical-rider-section-header"><h2>{t('rider.stagePlot')}</h2></div>
          {canEdit && !isPhone ? (
            <div className="stageplot-palette" role="region" aria-label={t('stageplot.tools')}>
              <div className="stageplot-categories">
                {PALETTE_CATEGORIES.map(({ name }) => (
                  <button key={name} type="button" className="stageplot-category" aria-pressed={category === name} onClick={() => setCategory(name)}>
                    {categoryName(name)}
                  </button>
                ))}
              </div>
              <div className="stageplot-palette-items">
                {PALETTE_CATEGORIES.find(({ name }) => name === category)?.items.map(paletteButton)}
                {customButton}
              </div>
            </div>
          ) : null}
          <div className={`stageplot-stage-scroll${isPhone && zoomed ? ' stageplot-stage-scroll--zoomed' : ''}`}>
            <div
              ref={stageRef}
              className="stageplot-stage"
              onDragOver={(event) => {
                if (!canEdit) return;
                if (!event.dataTransfer.types.includes(ITEM_DRAG_MIME)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={handleStageDrop}
            >
              <div className="stageplot-stage-grid" />
              <div className="stageplot-front-edge">
                <span>{t('stageplot.stageRight')}</span>
                <strong>{t('stageplot.audience')}</strong>
                <span>{t('stageplot.stageLeft')}</span>
              </div>
              {items.map(stageItem)}
            </div>
          </div>
          {isPhone ? (
            <>
              <div className="stageplot-phone-actions">
                {canEdit ? <button type="button" className="btn btn--primary" onClick={() => setPanel('add')}><Plus size={15} aria-hidden="true" /> {t('stageplot.addItem')}</button> : null}
                <button type="button" className="btn btn--secondary" aria-pressed={zoomed} onClick={() => setZoomed((current) => !current)}>
                  {zoomed ? <ZoomOut size={15} aria-hidden="true" /> : <ZoomIn size={15} aria-hidden="true" />} {t(zoomed ? 'stageplot.fitToScreen' : 'stageplot.zoomIn')}
                </button>
              </div>
              <p className="stageplot-phone-hint">{canEdit ? t('stageplot.phoneHint') : t('stageplot.phoneNamesHint')}</p>
            </>
          ) : null}
        </section>
      )}

      {isPhone && phoneTab !== 'list' ? null : listSections.map(({ list, title }) => (
        <section key={list} className="technical-rider-section">
          <div className="technical-rider-section-header"><h2>{title}</h2></div>
          {isPhone ? <PhoneList entries={lists[list]} canEdit={canEdit} onOpen={openItem} /> : (
            <ItemTable
              list={list}
              entries={lists[list]}
              items={items}
              canEdit={canEdit}
              selectedItemId={selectedItemId}
              onSelect={selectFromTable}
              onCommit={updateItemFields}
              onRemove={removeItem}
            />
          )}
        </section>
      ))}
      {isPhone && phoneTab === 'list' && items.length === 0 ? <p className="bands-status">{t('stageplot.emptyList')}</p> : null}

      <datalist id={MIC_LIST}>
        {[...MICS, t('stageplot.condenser'), t('stageplot.wireless')].map((mic) => <option key={mic} value={mic} />)}
      </datalist>
      <datalist id={STAND_LIST}>
        {(['tallBoom', 'shortBoom', 'straight', 'clip'] as const).map((stand) => <option key={stand} value={t(`stageplot.stands.${stand}`)} />)}
      </datalist>

      {/* Room to scroll the stage up above the panel. */}
      {isPhone && panel ? <div className="stageplot-panel-room" /> : null}
      {isPhone && panel === 'item' && selectedItem ? (
        <ItemPanel
          item={selectedItem}
          items={items}
          onCommit={(patch) => updateItemFields(selectedItem.id, patch)}
          onRemove={() => removeItem(selectedItem.id)}
          onStep={stepItem}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {isPhone && panel === 'add' ? (
        <PhonePanel title={t('stageplot.addItem')} onClose={() => setPanel(null)}>
          {PALETTE_CATEGORIES.map(({ name, items: entries }) => (
            <div key={name} className="stageplot-palette-category">
              <div className="stageplot-palette-category-name">{categoryName(name)}</div>
              <div className="stageplot-palette-items">{entries.map(paletteButton)}</div>
            </div>
          ))}
          {customButton}
        </PhonePanel>
      ) : null}
    </>
  );
}
