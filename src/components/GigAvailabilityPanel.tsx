import { Check, CircleHelp, Minus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AvailabilityStatus, Band, GigAvailability } from '../types';
import { AVAILABILITY_STATUSES, countAnswers, memberAnswers } from '../lib/gigAvailability';

const ICONS = { yes: Check, maybe: CircleHelp, no: X, none: Minus } as const;

/** Compact "✓3 ?1 ✗1" summary for list rows. Renders nothing until someone has answered. */
export function AvailabilitySummary({ band, answers }: { band: Band; answers: GigAvailability[] }) {
  const { t } = useTranslation();
  const counts = countAnswers(band, answers);
  if (counts.yes + counts.maybe + counts.no === 0) return null;
  const label = t('gigs.availability.summary', { ...counts });
  return (
    <span className="gigs-avail-summary" title={label} aria-label={label}>
      {AVAILABILITY_STATUSES.filter((s) => counts[s] > 0).map((s) => {
        const Icon = ICONS[s];
        return (
          <span key={s} className={`gigs-avail-count gigs-avail--${s}`}>
            <Icon size={12} aria-hidden="true" />
            {counts[s]}
          </span>
        );
      })}
    </span>
  );
}

interface PanelProps {
  band: Band;
  currentUserId: string | undefined;
  /** This gig's answers. */
  answers: GigAvailability[];
  /** False for past gigs: the answers are shown, but can't be changed. */
  canAnswer: boolean;
  /** Called with the new answer, or null when the member taps their current answer again to clear it. */
  onAnswer: (status: AvailabilityStatus | null) => void;
}

/** "Can you make it?" buttons for the signed-in member, and everyone's answers underneath. */
export default function GigAvailabilityPanel({ band, currentUserId, answers, canAnswer, onAnswer }: PanelProps) {
  const { t } = useTranslation();
  const members = memberAnswers(band, answers);
  const mine = answers.find((a) => a.userId === currentUserId)?.status ?? null;
  const counts = countAnswers(band, answers);
  if (!canAnswer && counts.yes + counts.maybe + counts.no === 0) return null;
  const isMember = currentUserId !== undefined && band.memberIds.includes(currentUserId);

  return (
    <div className="gigs-avail">
      <div className="gigs-avail-head">
        <span className="gigs-avail-label">{canAnswer ? t('gigs.availability.question') : t('gigs.availability.title')}</span>
        {canAnswer && isMember && (
          <div className="view-toggle gigs-avail-toggle" role="group" aria-label={t('gigs.availability.question')}>
            {AVAILABILITY_STATUSES.map((status) => {
              const Icon = ICONS[status];
              const active = mine === status;
              return (
                <button
                  key={status}
                  type="button"
                  className={`view-toggle-btn gigs-avail--${status}${active ? ' active' : ''}`}
                  aria-pressed={active}
                  title={active ? t('gigs.availability.clear') : undefined}
                  onClick={() => onAnswer(active ? null : status)}
                >
                  <Icon size={14} aria-hidden="true" /> {t(`gigs.availability.${status}`)}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <p className="gigs-avail-counts">{t('gigs.availability.summary', { ...counts })}</p>
      <ul className="gigs-avail-members" aria-label={t('gigs.availability.title')}>
        {members.map((member) => {
          const Icon = ICONS[member.status];
          const you = member.userId === currentUserId;
          return (
            <li
              key={member.userId}
              className={`gigs-avail-member gigs-avail--${member.status}`}
              title={`${member.name}: ${t(`gigs.availability.${member.status}`)}`}
            >
              <Icon size={12} aria-label={t(`gigs.availability.${member.status}`)} />
              {you ? t('gigs.availability.you', { name: member.name }) : member.name}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
