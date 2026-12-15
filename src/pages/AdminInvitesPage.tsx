import { formatDate as formatLocaleDate } from '../i18n/format';
import i18n from '../i18n';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, QrCode, UserPlus } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { dataClient } from '../lib/dataClient';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import InviteQrModal from '../components/InviteQrModal';
import type { UserInvite } from '../lib/dataClient/types';
import { useTranslation } from 'react-i18next';

/**
 * Admin-only page for generating invite links so new accounts can join. Self-host has no open
 * self-registration — this is the only way to bring new users in besides a direct API call.
 * Mirrors `server/routes/invites.ts`'s `adminInvitesRouter`, which rejects non-admins with 403.
 */
export default function AdminInvitesPage() {
  const { t } = useTranslation();
  useDocumentTitle('Invites (admin)');

  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [busyCreate, setBusyCreate] = useState(false);
  const [busyRevokeId, setBusyRevokeId] = useState<string | null>(null);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<string | null>(null);

  const refreshInvites = useCallback(async () => {
    setLoading(true);
    try {
      setInvites(await dataClient.adminInvites.list());
    } catch (error) {
      const message = error instanceof Error ? error.message : i18n.t('admin.loadInvitesFailed');
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshInvites();
  }, [refreshInvites]);

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setBusyCreate(true);
    try {
      const result = await dataClient.adminInvites.create({
        email: email.trim() || undefined,
      });
      setLastInviteLink(result.inviteUrl);
      setEmail('');
      await refreshInvites();
      try {
        await navigator.clipboard.writeText(result.inviteUrl);
        toast.success(t('admin.inviteCreatedCopied'));
      } catch {
        toast.success(t('bandMembers.inviteCreated'));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.createInviteFailed');
      toast.error(message);
    } finally {
      setBusyCreate(false);
    }
  };

  const handleCopyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('bandMembers.inviteCopied'));
    } catch {
      toast.error(t('bandMembers.copyFailed'));
    }
  };

  const handleRevoke = async (invite: UserInvite) => {
    setBusyRevokeId(invite.id);
    try {
      await dataClient.adminInvites.revoke(invite.id);
      setInvites((prev) => prev.filter((entry) => entry.id !== invite.id));
      toast.success(t('admin.revoked'));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.revokeFailed');
      toast.error(message);
    } finally {
      setBusyRevokeId(null);
    }
  };

  const inviteLinkFor = (invite: UserInvite) => `${window.location.origin}/invite/${invite.id}`;

  return (
    <section className="profile-invites-page">
      <header className="profile-invites-header">
        <h1>{t('admin.tabInvites')}</h1>
        <p>{t('admin.invitesIntro')}</p>
      </header>

      <nav className="admin-tabs">
        <Link to="/admin/invites" className="active" aria-current="page">{t('admin.tabInvites')}</Link>
        <Link to="/admin/users">{t('admin.tabUsers')}</Link>
        <Link to="/admin/bands">{t('admin.tabBands')}</Link>
      </nav>

      <section className="profile-invites-section">
        <h2>{t('admin.createInvite')}</h2>
        <form className="bands-invite-form" onSubmit={(e) => void handleCreateInvite(e)}>
          <label className="share-menu-field">
            <span>{t('admin.emailOptional')}</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('admin.emailPlaceholder')}
              disabled={busyCreate}
            />
          </label>
          <button type="submit" className="btn btn--primary" disabled={busyCreate}>
            <UserPlus size={15} /> {busyCreate ? t('bandMembers.creatingLink') : t('bandMembers.createLink')}
          </button>
        </form>

        {lastInviteLink ? (
          <label className="share-menu-field" style={{ marginTop: '0.75rem' }}>
            <span>{t('admin.inviteLink7Days')}</span>
            <div className="share-menu-input-wrap">
              <input type="text" value={lastInviteLink} readOnly />
              <button
                type="button"
                className="share-menu-input-action"
                onClick={() => void handleCopyLink(lastInviteLink)}
                title={t('bandMembers.copyInvite')}
                aria-label={t('bandMembers.copyInvite')}
              >
                <Copy size={15} />
              </button>
              <button
                type="button"
                className="share-menu-input-action"
                onClick={() => setQrLink(lastInviteLink)}
                title={t('inviteQr.show')}
                aria-label={t('inviteQr.showLink')}
              >
                <QrCode size={15} />
              </button>
            </div>
          </label>
        ) : null}
      </section>

      <section className="profile-invites-section">
        <h2>{t('admin.pendingInvites')}</h2>
        {loading ? (
          <p className="profile-invites-status">{t('admin.loadingInvites')}</p>
        ) : invites.length === 0 ? (
          <p className="profile-invites-status">{t('admin.noInvites')}</p>
        ) : (
          <ul className="profile-invites-list">
            {invites.map((invite) => {
              const busy = busyRevokeId === invite.id;
              return (
                <li key={invite.id} className="profile-invite-card">
                  <div className="profile-invite-main">
                    <strong>{invite.email ?? t('admin.anyEmail')}</strong>
                    <span>
                      {invite.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleMember')} · {t('admin.expiresOn', { date: formatLocaleDate(invite.expiresAt) })}
                    </span>
                  </div>
                  <div className="profile-invite-actions">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleCopyLink(inviteLinkFor(invite))}
                      title={t('bandMembers.copyInvite')}
                    >
                      <Copy size={15} /> {t('gigs.copyLink')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => setQrLink(inviteLinkFor(invite))}
                      title={t('inviteQr.showLink')}
                    >
                      <QrCode size={15} /> {t('inviteQr.qrCode')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      disabled={busy}
                      onClick={() => void handleRevoke(invite)}
                    >
                      {busy ? t('bandMembers.working') : t('admin.revoke')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {qrLink ? <InviteQrModal url={qrLink} onClose={() => setQrLink(null)} /> : null}
    </section>
  );
}
