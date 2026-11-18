import i18n from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { dataClient } from '../lib/dataClient';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { AdminUserListing } from '../lib/dataClient/types';
import { Trans, useTranslation } from 'react-i18next';

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024)).toLocaleString()} MB`;
}

/**
 * Admin-only page listing all users with their storage usage and letting an admin assign a
 * per-user storage quota override. Mirrors `server/routes/adminUsers.ts`'s `adminUsersRouter`,
 * which rejects non-admins with 403. Quota is enforced server-side (see
 * server/lib/storageQuota.ts) against the total usage of bands the user owns.
 */
export default function AdminUsersPage() {
  const { t } = useTranslation();
  useDocumentTitle('Users (admin)');

  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [editEmailId, setEditEmailId] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState('');

  const refreshUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await dataClient.adminUsers.list();
      setUsers(list);
      setDrafts(Object.fromEntries(list.map((u) => [u.id, String(Math.round(u.storageQuotaBytes / (1024 * 1024)))])));
    } catch (error) {
      const message = error instanceof Error ? error.message : i18n.t('admin.loadUsersFailed');
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUsers();
  }, [refreshUsers]);

  const handleSaveQuota = async (user: AdminUserListing) => {
    const draft = drafts[user.id] ?? '';
    const mb = Number(draft);
    if (!Number.isFinite(mb) || mb <= 0) {
      toast.error(t('admin.quotaInvalid'));
      return;
    }
    setBusyId(user.id);
    try {
      const bytes = Math.round(mb * 1024 * 1024);
      await dataClient.adminUsers.setQuota(user.id, bytes);
      toast.success(t('admin.quotaUpdated', { email: user.email }));
      await refreshUsers();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.quotaFailed');
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  };

  const handleResetQuota = async (user: AdminUserListing) => {
    setBusyId(user.id);
    try {
      await dataClient.adminUsers.setQuota(user.id, null);
      toast.success(t('admin.quotaReset', { email: user.email }));
      await refreshUsers();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.quotaResetFailed');
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (user: AdminUserListing) => {
    const nextRole = user.role === 'admin' ? 'member' : 'admin';
    setBusyId(user.id);
    try {
      await dataClient.adminUsers.setRole(user.id, nextRole);
      toast.success(nextRole === 'admin' ? t('admin.nowAdmin', { email: user.email }) : t('admin.nowMember', { email: user.email }));
      await refreshUsers();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.roleFailed');
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeEmail = async (user: AdminUserListing) => {
    const nextEmail = emailDraft.trim();
    if (!nextEmail.includes('@')) {
      toast.error('Enter a valid email address.');
      return;
    }
    setBusyId(user.id);
    try {
      await dataClient.adminUsers.setEmail(user.id, nextEmail);
      toast.success(`Email changed to ${nextEmail}.`);
      setEditEmailId(null);
      setUsers((prev) => prev.map((entry) => (entry.id === user.id ? { ...entry, email: nextEmail } : entry)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to change email.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (user: AdminUserListing) => {
    if (deleteConfirmText.trim().toLowerCase() !== user.email.toLowerCase()) return;
    setBusyId(user.id);
    try {
      await dataClient.adminUsers.remove(user.id);
      toast.success(t('admin.userDeleted', { email: user.email }));
      setConfirmDeleteId(null);
      setDeleteConfirmText('');
      setUsers((prev) => prev.filter((entry) => entry.id !== user.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('admin.deleteUserFailed');
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="profile-invites-page">
      <header className="profile-invites-header">
        <h1>{t('admin.tabUsers')}</h1>
        <p>
          {t('admin.usersIntro')}
        </p>
      </header>

      <nav className="admin-tabs">
        <Link to="/admin/invites">{t('admin.tabInvites')}</Link>
        <Link to="/admin/users" className="active" aria-current="page">{t('admin.tabUsers')}</Link>
        <Link to="/admin/bands">{t('admin.tabBands')}</Link>
      </nav>

      <section className="profile-invites-section">
        <h2>{t('admin.allUsers')}</h2>
        {loading ? (
          <p className="profile-invites-status">{t('admin.loadingUsers')}</p>
        ) : users.length === 0 ? (
          <p className="profile-invites-status">{t('admin.noUsers')}</p>
        ) : (
          <ul className="profile-invites-list">
            {users.map((user) => {
              const busy = busyId === user.id;
              const isSelf = user.id === currentUser?.id;
              const confirming = confirmDeleteId === user.id;
              const inviter = user.invitedById ? users.find((u) => u.id === user.invitedById) : undefined;
              const editingEmail = editEmailId === user.id;
              return (
                <li key={user.id} className={confirming || editingEmail ? 'profile-invite-card profile-invite-card--stacked' : 'profile-invite-card'}>
                  <div className="profile-invite-main">
                    <strong>{user.fullName || user.username || user.email}</strong>
                    <span>
                      {user.email} · {user.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleMember')} · {t('admin.ownsBands', { count: user.ownedBandCount })} · {t('admin.usingStorage', { used: formatMb(user.usedBytes), quota: formatMb(user.storageQuotaBytes) })}
                      {user.hasCustomQuota ? '' : ` ${t('admin.defaultQuota')}`}
                      {inviter ? ` · ${t('admin.invitedBy', { name: inviter.fullName || inviter.username || inviter.email })}` : ''}
                    </span>
                  </div>
                  {editingEmail ? (
                    <form
                      className="admin-user-delete-confirm"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleChangeEmail(user);
                      }}
                    >
                      <label className="share-menu-field">
                        <span>
                          New email for {user.fullName || user.username || user.email}. Sign-in codes go
                          to this address, so this is how to restore access for someone who lost theirs.
                        </span>
                        <input
                          type="email"
                          value={emailDraft}
                          onChange={(e) => setEmailDraft(e.target.value)}
                          disabled={busy}
                          autoFocus
                        />
                      </label>
                      <div className="admin-user-delete-confirm-actions">
                        <button type="submit" className="btn btn--primary" disabled={busy || emailDraft.trim() === user.email}>
                          {busy ? 'Saving…' : 'Change email'}
                        </button>
                        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => setEditEmailId(null)}>
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : confirming ? (
                    <div className="admin-user-delete-confirm">
                      <label className="share-menu-field">
                        <span><Trans i18nKey="admin.typeToDelete" values={{ email: user.email }} components={{ strong: <strong /> }} /></span>
                        <input
                          type="text"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder={user.email}
                          disabled={busy}
                          autoFocus
                        />
                      </label>
                      <div className="admin-user-delete-confirm-actions">
                        <button
                          type="button"
                          className="btn btn--danger"
                          disabled={busy || deleteConfirmText.trim().toLowerCase() !== user.email.toLowerCase()}
                          onClick={() => void handleDeleteUser(user)}
                        >
                          {busy ? t('bandSettings.deleting') : t('admin.deletePermanently')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setDeleteConfirmText('');
                          }}
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="profile-invite-actions">
                      <div className="admin-user-quota">
                        <input
                          type="number"
                          min={1}
                          value={drafts[user.id] ?? ''}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [user.id]: e.target.value }))}
                          disabled={busy}
                          aria-label={t('admin.quotaAria', { email: user.email })}
                        />
                        <span>MB</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary"
                        disabled={busy}
                        onClick={() => void handleSaveQuota(user)}
                      >
                        {busy ? t('bandMembers.working') : t('common.save')}
                      </button>
                      {user.hasCustomQuota ? (
                        <button
                          type="button"
                          className="btn btn--secondary"
                          disabled={busy}
                          onClick={() => void handleResetQuota(user)}
                        >
                          {t('songList.resetToDefault')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn--secondary"
                        disabled={busy}
                        onClick={() => {
                          setEditEmailId(user.id);
                          setEmailDraft(user.email);
                          setConfirmDeleteId(null);
                        }}
                      >
                        Change email
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          className="btn btn--secondary"
                          disabled={busy}
                          onClick={() => void handleToggleRole(user)}
                        >
                          {user.role === 'admin' ? t('admin.removeAdmin') : t('admin.makeAdmin')}
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          className="btn btn--danger"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeleteId(user.id);
                            setEditEmailId(null);
                            setDeleteConfirmText('');
                          }}
                          title={t('admin.deleteUser')}
                          aria-label={t('admin.deleteUser')}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
