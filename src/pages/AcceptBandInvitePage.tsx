import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { useBands } from '../context/BandsContext';
import { clearPendingBandInvite } from '../lib/pendingBandInvite';
import { dataClient } from '../lib/dataClient';
import type { BandInviteContext } from '../lib/dataClient/types';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

/**
 * Landing page for band invite links. Served at `/band-invite/:inviteId`, and at the legacy
 * `/profile/invites?bandInvite=<id>` shape that earlier versions put in generated links.
 */
export default function AcceptBandInvitePage() {
  const { t } = useTranslation();
  useDocumentTitle(t('bandSignup.fallbackTitle'));
  const { inviteId: paramId } = useParams<{ inviteId: string }>();
  const [searchParams] = useSearchParams();
  const inviteId = paramId ?? searchParams.get('bandInvite') ?? '';
  const navigate = useNavigate();
  const { refreshBands } = useBands();
  // Once the user is here the stashed invite is consumed; don't bounce them back on later visits.
  useEffect(() => {
    clearPendingBandInvite();
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState<BandInviteContext | null>(null);

  useEffect(() => {
    if (!inviteId) return;
    let cancelled = false;
    void dataClient.bands.getInvite(inviteId).then(({ invite: found, error: lookupError }) => {
      if (cancelled) return;
      setInvite(found);
      if (lookupError) setError(lookupError);
    });
    return () => {
      cancelled = true;
    };
  }, [inviteId]);

  async function handleAccept() {
    setBusy(true);
    setError('');
    try {
      const band = await dataClient.bands.acceptInvite(inviteId);
      // The band list is cached in BandsContext; reload it so the band page can find the new band.
      await refreshBands();
      try {
        window.localStorage.setItem('gigboy-active-band-id', band.id);
      } catch {
        // Ignore localStorage failures.
      }
      navigate(`/bands/${band.id}/library`, { replace: true, state: { bandId: band.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dataErrors.acceptInvite'));
      setBusy(false);
    }
  }

  if (!inviteId) {
    return (
      <div className="app-status" role="alert">
        <h1>{t('bandSignup.unavailableTitle')}</h1>
        <p>{t('bandSignup.missingId')}</p>
        <Link to="/" className="btn btn--primary" style={{ marginTop: '1rem' }}>
          {t('notFound.goHome')}
        </Link>
      </div>
    );
  }

  return (
    <div className="app-status">
      <h1>{invite ? t('invite.invitedToBand', { band: invite.bandName }) : t('invite.invitedToABand')}</h1>
      <p>
        {invite?.inviterName ? `${t('invite.inviterInvited', { name: invite.inviterName })} ` : ''}
        {invite?.role === 'viewer' ? t('invite.addsAsViewer') : t('invite.addsAsEditor')}
      </p>
      {error && <p className="login-error" role="alert">{error}</p>}
      <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem', justifyContent: 'center' }}>
        <Button variant="primary" onClick={handleAccept} disabled={busy}>
          {busy ? t('invite.joining') : t('bandSignup.fallbackTitle')}
        </Button>
        <Button onClick={() => navigate('/', { replace: true })} disabled={busy}>
          {t('invite.notNow')}
        </Button>
      </div>
    </div>
  );
}
