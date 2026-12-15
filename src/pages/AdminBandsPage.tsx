import i18n from '../i18n';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from '../utils/anchoredToast';
import { dataClient } from '../lib/dataClient';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { AdminBandListing, MemberSignupPolicy } from '../lib/dataClient/types';
import { Trans, useTranslation } from 'react-i18next';

const SIGNUP_OPTIONS: { value: MemberSignupPolicy; label: string }[] = [
  { value: 'none', label: 'No' },
  { value: 'owner', label: 'Owner' },
  { value: 'editors', label: 'Editors' },
];

/**
 * Admin-only list of every band on the server, where an admin decides per band who may create
 * invite links that let newcomers create an account. Mirrors `server/routes/adminBands.ts`.
 */
export default function AdminBandsPage() {
  const { t } = useTranslation();
  useDocumentTitle('Bands (admin)');

  const [bands, setBands] = useState<AdminBandListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    dataClient.adminBands
      .list()
      .then((list) => {
        if (!cancelled) setBands(list);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : i18n.t('admin.loadBandsFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChange = async (band: AdminBandListing, memberSignup: MemberSignupPolicy) => {
    setBusyId(band.id);
    try {
      await dataClient.adminBands.setMemberSignup(band.id, memberSignup);
      setBands((prev) => prev.map((b) => (b.id === band.id ? { ...b, memberSignup } : b)));
      toast.success(t('admin.signupUpdated', { band: band.name }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('admin.updateBandFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="profile-invites-page">
      <header className="profile-invites-header">
        <h1>{t('admin.tabBands')}</h1>
        <p>
          <Trans i18nKey="admin.bandsIntro" components={{ strong: <strong /> }} />
        </p>
      </header>

      <nav className="admin-tabs">
        <Link to="/admin/invites">{t('admin.tabInvites')}</Link>
        <Link to="/admin/users">{t('admin.tabUsers')}</Link>
        <Link to="/admin/bands" className="active" aria-current="page">{t('admin.tabBands')}</Link>
      </nav>

      <section className="profile-invites-section">
        <h2>{t('admin.allBands')}</h2>
        {loading ? (
          <p className="profile-invites-status">{t('sidebar.loadingBands')}</p>
        ) : bands.length === 0 ? (
          <p className="profile-invites-status">{t('sidebar.noBands')}</p>
        ) : (
          <ul className="profile-invites-list">
            {bands.map((band) => (
              <li key={band.id} className="profile-invite-card">
                <div className="profile-invite-main">
                  <strong>{band.name}</strong>
                  <span>
                    {t('admin.ownedBy', { name: band.ownerName })} · {t('admin.memberCount', { count: band.memberCount })}
                  </span>
                </div>
                <div className="profile-invite-actions">
                  <label className="admin-band-signup">
                    {t('admin.allowSignup')}
                    <select
                      value={band.memberSignup}
                      onChange={(e) => void handleChange(band, e.target.value as MemberSignupPolicy)}
                      disabled={busyId === band.id}
                    >
                      {SIGNUP_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{t(`admin.signup.${o.value}`)}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
