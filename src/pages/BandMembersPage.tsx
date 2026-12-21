import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import toast from '../utils/anchoredToast';
import { useBands } from '../context/BandsContext';
import { useAuth } from '../context/AuthContext';
import BandManagementPanel from '../components/BandManagementPanel';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { Trans, useTranslation } from 'react-i18next';

export default function BandMembersPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    bands,
    loading,
    leaveBand,
    deleteBand,
  } = useBands();

  const band = bands.find((entry) => entry.id === id) ?? null;

  useDocumentTitle(band ? t('bandSettings.membersDocTitle', { band: band.name }) : t('bandSettings.membersTitle'));
  const [busyDeleteBand, setBusyDeleteBand] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');

  if (loading && !band) {
    return <p className="bands-status">{t('bandDetail.loading')}</p>;
  }

  if (!band || !id) {
    return (
      <section className="bands-page">
        <p className="bands-status">{t('serverErrors.bandNotFound')}</p>
        <Link to="/bands" className="btn btn--secondary">{t('bandDetail.backToBands')}</Link>
      </section>
    );
  }

  const isOwner = band.ownerId === user?.id;
  const canEditBand = isOwner || band.memberRoles[user?.id ?? ''] === 'editor';

  const handleDeleteBand = async () => {
    if (deleteConfirmName !== band.name) return;

    setBusyDeleteBand(true);
    const error = await deleteBand(band.id);
    setBusyDeleteBand(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('bandSettings.deleted'));
    navigate('/bands');
  };

  return (
    <section className="bands-page">
      <div className="page-header-stack">
        <PageHeader
          back={{ to: `/bands/${band.id}/library`, label: t('bandDetail.backToLibrary') }}
          icon={<Users size={20} />}
          title={t('pageHeader.members')}
          subtitle={`${band.name} · ${t('bandSettings.membersIntro')}`}
        />
      </div>

      <div className="modal-content">
        <BandManagementPanel
          band={band}
          canEditBand={canEditBand}
          isOwner={isOwner}
          showLeaveCurrentUser
          onLeaveCurrentUser={() => leaveBand(band.id)}
          onLeaveSuccess={() => navigate('/bands')}
        />

        {isOwner && (
          <section className="bands-panel bands-panel--danger">
            <h3>{t('bandSettings.dangerZone')}</h3>
            {showDeleteConfirm ? (
              <div className="bands-delete-confirm">
                <p><Trans i18nKey="bandSettings.typeToConfirm" values={{ name: band.name }} components={{ strong: <strong /> }} /></p>
                <label className="share-menu-field">
                  <input
                    type="text"
                    value={deleteConfirmName}
                    onChange={(e) => setDeleteConfirmName(e.target.value)}
                    placeholder={band.name}
                    autoFocus
                  />
                </label>
                <div className="bands-delete-confirm-actions">
                  <button
                    type="button"
                    className="btn btn--danger"
                    disabled={busyDeleteBand || deleteConfirmName !== band.name}
                    onClick={() => void handleDeleteBand()}
                  >
                    {busyDeleteBand ? t('bandSettings.deleting') : t('bandSettings.deleteBand')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={busyDeleteBand}
                    onClick={() => { setShowDeleteConfirm(false); setDeleteConfirmName(''); }}
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => setShowDeleteConfirm(true)}
              >
                {t('bandSettings.deleteBand')}
              </button>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
