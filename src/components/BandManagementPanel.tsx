import { formatDate as formatLocaleDate } from '../i18n/format';
import { useState } from 'react';
import { copyText } from '../utils/copyText';
import { Copy, QrCode, Share2, UserPlus } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { showConfirmToast } from '../utils/toastDialogs';
import { useAuth } from '../context/AuthContext';
import { useBands } from '../context/BandsContext';
import UserAvatar from './UserAvatar';
import InviteQrModal from './InviteQrModal';
import { dataClient } from '../lib/dataClient';
import type { Band } from '../types';
import { useTranslation } from 'react-i18next';

interface BandManagementPanelProps {
  band: Band;
  canEditBand: boolean;
  isOwner: boolean;
  showLeaveCurrentUser?: boolean;
  onLeaveCurrentUser?: () => Promise<string | null>;
  onLeaveSuccess?: () => void;
}

export default function BandManagementPanel({
  band,
  canEditBand,
  isOwner,
  showLeaveCurrentUser = false,
  onLeaveCurrentUser,
  onLeaveSuccess,
}: BandManagementPanelProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { removeMember } = useBands();

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteLink, setBusyInviteLink] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [lastInviteLinkExpiresAt, setLastInviteLinkExpiresAt] = useState<string | null>(null);
  const [inviteDays, setInviteDays] = useState('7');
  const [inviteAllowSignup, setInviteAllowSignup] = useState(false);
  const [lastInviteAllowsSignup, setLastInviteAllowsSignup] = useState(false);
  // Mirrors server/lib/bandSignup.ts; a site admin sets the band's policy.
  const canInviteWithSignup =
    band.memberSignup === 'owner' ? isOwner
    : band.memberSignup === 'editors' ? isOwner || band.memberRoles[user?.id ?? ''] === 'editor'
    : false;
  const inviteDaysNumber = Number(inviteDays);
  const inviteDaysValid = Number.isInteger(inviteDaysNumber) && inviteDaysNumber >= 1 && inviteDaysNumber <= 365;
  const [showInviteQr, setShowInviteQr] = useState(false);

  const handleRemoveMember = async (memberId: string) => {
    const name = band.memberFullNames[memberId] || band.memberUsernames[memberId] || band.memberEmails[memberId] || memberId;
    const confirmed = await showConfirmToast(t('bandMembers.removeConfirm', { name, band: band.name }), {
      confirmLabel: t('bandMembers.remove'),
    });
    if (!confirmed) return;

    setBusyMemberId(memberId);
    const error = await removeMember(band.id, memberId);
    setBusyMemberId(null);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('bandMembers.removed'));
  };

  const handleCreateInviteLink = async () => {
    if (!user?.id || !user.email) {
      toast.error(t('bandMembers.signInForInvite'));
      return;
    }

    setBusyInviteLink(true);
    try {
      const result = await dataClient.bands.createInviteLink(band.id, {
        expiresInDays: inviteDaysNumber,
        allowSignup: canInviteWithSignup && inviteAllowSignup,
      });

      setLastInviteLink(result.inviteUrl);
      setLastInviteLinkExpiresAt(result.expiresAt ?? null);
      setLastInviteAllowsSignup(result.allowSignup);
      if (await copyText(result.inviteUrl)) toast.success(t('bandMembers.inviteCopied'));
        else toast.success(t('bandMembers.inviteCreated'));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('bandMembers.inviteFailed');
      toast.error(message);
    } finally {
      setBusyInviteLink(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!lastInviteLink) return;
    if (await copyText(lastInviteLink)) toast.success(t('bandMembers.inviteCopied'));
    else toast.error(t('bandMembers.copyFailed'));
  };

  const handleShareInviteLink = async () => {
    if (!lastInviteLink) return;
    try {
      await navigator.share({
        title: t('bandMembers.shareTitle', { band: band.name }),
        text: t('bandMembers.shareText', { band: band.name }),
        url: lastInviteLink,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      toast.error(t('bandMembers.shareFailed'));
    }
  };

  const handleLeaveBand = async () => {
    if (!onLeaveCurrentUser) return;
    const confirmed = await showConfirmToast(t('bandMembers.leaveConfirm', { band: band.name }), {
      confirmLabel: t('bandMembers.leave'),
    });
    if (!confirmed) return;

    setBusyMemberId(user?.id ?? 'self');
    const error = await onLeaveCurrentUser();
    setBusyMemberId(null);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('bandMembers.left'));
    onLeaveSuccess?.();
  };

  return (
    <section className="bands-panel">
      <h3>{t('bandMembers.title')}</h3>
      <div className="bands-invite-form">
        <p className="bands-invite-intro">
          {t('bandMembers.intro')}
        </p>
        {canEditBand ? (
          <div className="bands-invite-options" role="group" aria-label={t('bandMembers.inviteOptions')}>
            <label className="share-menu-field bands-invite-option">
              <div className="bands-invite-days">
                <span className="bands-invite-option-title">{t('bandMembers.expiresAfter')}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  step={1}
                  value={inviteDays}
                  onChange={(e) => setInviteDays(e.target.value)}
                  disabled={busyInviteLink}
                  aria-invalid={!inviteDaysValid}
                  aria-describedby={inviteDaysValid ? undefined : 'band-invite-days-error'}
                />
                <span>{t('bandMembers.days', { count: inviteDaysNumber })}</span>
              </div>
              {!inviteDaysValid ? (
                <span id="band-invite-days-error" className="bands-invite-error">{t('bandMembers.daysError')}</span>
              ) : null}
            </label>
            {canInviteWithSignup ? (
              <label className="bands-invite-signup bands-invite-option">
                <input
                  type="checkbox"
                  checked={inviteAllowSignup}
                  onChange={(e) => setInviteAllowSignup(e.target.checked)}
                  disabled={busyInviteLink}
                />
                <span>
                  <span className="bands-invite-option-title">{t('bandMembers.allowNew')}</span>
                  <small>{t('bandMembers.allowNewHint')}</small>
                </span>
              </label>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className="btn btn--primary"
          disabled={!canEditBand || busyInviteLink || !inviteDaysValid}
          onClick={() => { void handleCreateInviteLink(); }}
        >
          <UserPlus size={15} /> {busyInviteLink ? t('bandMembers.creatingLink') : t('bandMembers.createLink')}
        </button>
      </div>
      {lastInviteLink ? (
        <label className="share-menu-field" style={{ marginTop: '0.75rem' }}>
          <span>
            {t(lastInviteAllowsSignup ? 'bandMembers.linkLabelSignup' : 'bandMembers.linkLabel')}
          </span>
          <div className="share-menu-input-wrap">
            <input type="text" value={lastInviteLink} readOnly />
            <button
              type="button"
              className="share-menu-input-action"
              onClick={() => void handleCopyInviteLink()}
              title={t('bandMembers.copyInvite')}
              aria-label={t('bandMembers.copyInvite')}
            >
              <Copy size={15} />
            </button>
            <button
              type="button"
              className="share-menu-input-action"
              onClick={() => setShowInviteQr(true)}
              title={t('inviteQr.show')}
              aria-label={t('inviteQr.showLink')}
            >
              <QrCode size={15} />
            </button>
            {canNativeShare ? (
              <button
                type="button"
                className="share-menu-input-action"
                onClick={() => void handleShareInviteLink()}
                title={t('bandMembers.shareInvite')}
                aria-label={t('bandMembers.shareInvite')}
              >
                <Share2 size={15} />
              </button>
            ) : null}
          </div>
          {lastInviteLinkExpiresAt ? (
            <span style={{ fontSize: '0.8em', color: 'var(--color-text-muted, #888)', marginTop: '0.25rem' }}>
              {t('bandMembers.expires', { date: formatLocaleDate(lastInviteLinkExpiresAt, { year: 'numeric', month: 'long', day: 'numeric' }) })}
            </span>
          ) : null}
        </label>
      ) : null}
      {showInviteQr && lastInviteLink ? (
        <InviteQrModal url={lastInviteLink} title={t('inviteQr.joinBand', { band: band.name })} onClose={() => setShowInviteQr(false)} />
      ) : null}

      <h3 style={{ marginTop: '1rem' }}>{t('bandMembers.members')}</h3>
      <ul className="bands-members-list">
        {band.memberIds.map((memberId) => {
          const roleLabel = band.ownerId === memberId ? t('bandMembers.roleOwner') : t('bandMembers.roleMember');
          const username = band.memberUsernames[memberId] ?? null;
          const email = band.memberEmails[memberId] ?? t('bandMembers.noEmail');
          const fullName = band.memberFullNames[memberId] ?? null;
          const canRemove = isOwner && memberId !== band.ownerId;
          const inviterId = band.memberInvitedBy?.[memberId];
          const inviterName = inviterId
            ? band.memberFullNames[inviterId] ?? band.memberUsernames[inviterId] ?? null
            : null;
          const isCurrentUser = memberId === user?.id;

          return (
            <li key={memberId} className="bands-member-card">
              <UserAvatar label={fullName || username || email} size="md" />
              <div className="bands-member-copy">
                <strong>{username ?? email}</strong>
                <span>{username ? email : ''}</span>
                <span>{roleLabel}</span>
                {inviterName ? <span>{t('bandMembers.invitedBy', { name: inviterName })}</span> : null}
              </div>
              <div className="bands-member-actions">
                {canRemove ? (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={busyMemberId === memberId}
                    onClick={() => void handleRemoveMember(memberId)}
                  >
                    {busyMemberId === memberId ? t('bandMembers.working') : t('bandMembers.remove')}
                  </button>
                ) : null}
                {showLeaveCurrentUser && !isOwner && isCurrentUser ? (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={busyMemberId === memberId}
                    onClick={() => { void handleLeaveBand(); }}
                  >
                    {busyMemberId === memberId ? t('bandMembers.working') : t('bandMembers.leave')}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}