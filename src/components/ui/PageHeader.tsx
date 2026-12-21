import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export interface PageHeaderBack {
  to: string;
  label: string;
  state?: unknown;
}

interface Props {
  title: ReactNode;
  /** One muted line under the title. */
  subtitle?: ReactNode;
  /** An icon (lucide element, emoji or avatar) shown in the tile left of the title. */
  icon?: ReactNode;
  /** A small "← label" link shown above the header card. */
  back?: PageHeaderBack;
  /** Buttons on the right (under the title on narrow screens). */
  actions?: ReactNode;
  /** Extra content under the subtitle, e.g. badges. */
  children?: ReactNode;
  /** Rendered right after the title text, e.g. a rename button. */
  titleAddon?: ReactNode;
  titleLevel?: 1 | 2;
  className?: string;
}

/**
 * The one page header every page uses: optional back link above, then a card with an icon tile,
 * the title, a muted subtitle and the page's actions. Lists (songlists, setlists, riders, press kits)
 * build the same markup themselves because their title has rename and icon-picker controls; both
 * share the `.page-header*` classes in index.css.
 */
export default function PageHeader({
  title, subtitle, icon, back, actions, children, titleAddon, titleLevel = 1, className,
}: Props) {
  const Title = titleLevel === 1 ? 'h1' : 'h2';
  return (
    <>
      {back && <PageBackLink {...back} />}
      <header className={['page-header', className].filter(Boolean).join(' ')}>
        <div className="page-header-main">
          <div className="page-header-text">
            <div className="page-header-title-row">
              {icon && <span className="page-header-icon" aria-hidden="true">{icon}</span>}
              <Title className="page-header-title">{title}</Title>
              {titleAddon}
            </div>
            {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
            {children}
          </div>
        </div>
        {actions && <div className="page-header-actions">{actions}</div>}
      </header>
    </>
  );
}

export function PageBackLink({ to, label, state }: PageHeaderBack) {
  return (
    <Link to={to} state={state} className="back-link page-back-link">
      <ArrowLeft size={14} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}
