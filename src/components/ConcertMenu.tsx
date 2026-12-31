import { forwardRef, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface ConcertMenuTab {
  id: string;
  label: string;
  icon: ReactNode;
  content: ReactNode;
}

interface MenuProps {
  tabs: ConcertMenuTab[];
  onClose: () => void;
  onPointerDown?: () => void;
  onClickCapture?: (e: React.MouseEvent) => void;
}

// Pulled down this far, letting go of the handle closes the sheet.
const CLOSE_PULL_PX = 70;

/**
 * Concert mode's menu: a sheet at the foot of the screen, so the song stays in view above it.
 * On a phone it shows one tab at a time, with the tabs along its bottom edge: they stay under
 * the thumb while the sheet changes height. On a wide screen every tab shows side by side.
 */
const ConcertMenu = forwardRef<HTMLDivElement, MenuProps>(function ConcertMenu({ tabs, onClose, onPointerDown, onClickCapture }, ref) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState(tabs[0].id);
  // How far the handle is pulled down; null when it isn't held.
  const [pull, setPull] = useState<number | null>(null);
  const pullFromRef = useRef(0);
  const shown = tabs.some((tab) => tab.id === current) ? current : tabs[0].id;

  const startPull = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pullFromRef.current = e.clientY;
    setPull(0);
  };
  const endPull = () => {
    setPull(null);
    if ((pull ?? 0) > CLOSE_PULL_PX) onClose();
  };

  return (
    <div
      ref={ref}
      className="concert-menu"
      role="dialog"
      aria-label={t('concert.quickActions')}
      style={{ '--concert-menu-tabs': tabs.length, ...(pull ? { translate: `0 ${pull}px` } : {}) } as CSSProperties}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
    >
      <div
        className="concert-menu-handle"
        aria-hidden="true"
        onPointerDown={startPull}
        onPointerMove={(e) => { if (pull !== null) setPull(Math.max(0, e.clientY - pullFromRef.current)); }}
        onPointerUp={endPull}
        onPointerCancel={() => setPull(null)}
      />
      <div className="concert-menu-body">
        {tabs.map((tab, index) => (
          <section key={tab.id} className={tab.id === shown ? 'is-current' : ''} aria-label={tab.label}>
            {index > 0 && <h3>{tab.label}</h3>}
            {tab.content}
          </section>
        ))}
      </div>
      <div className="concert-menu-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="concert-menu-tab"
            aria-pressed={tab.id === shown}
            onClick={() => setCurrent(tab.id)}
          >
            {tab.icon}{tab.label}
          </button>
        ))}
        <button type="button" className="concert-menu-round" onClick={onClose} aria-label={t('concert.closeMenu')}>
          <X size={20} />
        </button>
      </div>
    </div>
  );
});

export default ConcertMenu;

interface Choice<T extends string> {
  value: T;
  label: string;
  title?: string;
  icon?: ReactNode;
}

/** One of a few. `buttons`: plain pressed buttons, for a choice that acts rather than sets. */
export function MenuChoice<T extends string>({ label, value, options, onChange, buttons }: {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  buttons?: boolean;
}) {
  return (
    <div className="concert-menu-choice" role={buttons ? 'group' : 'radiogroup'} aria-label={label}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={on ? 'is-active' : ''}
            {...(buttons ? { 'aria-pressed': on } : { role: 'radio', 'aria-checked': on })}
            title={option.title}
            onClick={() => onChange(option.value)}
          >
            {option.icon}<span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** − value +. Shows its name to the left, or under the value with `compact`. */
export function MenuStepper({ label, value, title, lessLabel, moreLabel, onLess, onMore, canLess, canMore, compact }: {
  label: string;
  value: string;
  title?: string;
  lessLabel: string;
  moreLabel: string;
  onLess: () => void;
  onMore: () => void;
  canLess: boolean;
  canMore: boolean;
  compact?: boolean;
}) {
  const id = useId();
  const stepper = (
    <div className="concert-menu-stepper" role="group" aria-labelledby={id}>
      <button type="button" onClick={onLess} disabled={!canLess} aria-label={lessLabel}><Minus size={18} /></button>
      <span className="concert-menu-stepper-value" title={title}>
        <span aria-live="polite">{value}</span>
        {compact && <small id={id}>{label}</small>}
      </span>
      <button type="button" onClick={onMore} disabled={!canMore} aria-label={moreLabel}><Plus size={18} /></button>
    </div>
  );
  if (compact) return stepper;
  return <div className="concert-menu-row"><span id={id}>{label}</span>{stepper}</div>;
}

export function MenuCheckbox({ label, title, checked, onChange }: {
  label: string;
  title?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} className="concert-menu-check" title={title} onClick={() => onChange(!checked)}>
      <i aria-hidden="true">{checked && <Check size={16} strokeWidth={3} />}</i><span>{label}</span>
    </button>
  );
}

export function MenuSwitch({ label, checked, onChange }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="concert-menu-switch" onClick={() => onChange(!checked)}>
      {label}<i aria-hidden="true" />
    </button>
  );
}
