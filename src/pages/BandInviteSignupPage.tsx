import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { dataClient } from '../lib/dataClient';
import type { BandInviteContext } from '../lib/dataClient/types';
import { clearPendingBandInvite, savePendingBandInvite } from '../lib/pendingBandInvite';
import { normalizeUsername, validateUsername } from '../lib/userProfiles';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type LookupState =
  | { status: 'loading' }
  | { status: 'invalid'; message: string }
  | { status: 'valid'; invite: BandInviteContext };

/** The centred sign-in card the invite pages are drawn in. */
function AuthCard({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={36} />
          <BrandMark size={28} />
        </div>
        {children}
        {footer}
      </div>
    </div>
  );
}

/**
 * Where a signed-out visitor lands from a band invite link (`/band-invite/:id/signup`). If the
 * link allows it, they create an account and join the band in one step; otherwise, or if they
 * already have an account, they sign in, and the remembered invite resumes afterwards.
 */
export default function BandInviteSignupPage() {
  const { t } = useTranslation();
  const { inviteId = '' } = useParams<{ inviteId: string }>();
  const navigate = useNavigate();
  const { user, setUser, loading: authLoading } = useAuth();
  const [lookup, setLookup] = useState<LookupState>({ status: 'loading' });
  // Set while the account is being created, so the signed-in redirect below doesn't race the
  // navigation to the band once sign-up succeeds.
  const [signingUp, setSigningUp] = useState(false);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');

  useDocumentTitle(
    lookup.status === 'valid' ? t('bandSignup.title', { band: lookup.invite.bandName }) : t('bandSignup.fallbackTitle'),
  );

  // Signing in instead of signing up should still land on the invite afterwards.
  useEffect(() => {
    if (inviteId) savePendingBandInvite(inviteId);
  }, [inviteId]);

  useEffect(() => {
    if (!inviteId) {
      setLookup({ status: 'invalid', message: t('bandSignup.missingId') });
      return;
    }
    let cancelled = false;
    void dataClient.bands.getInvite(inviteId).then(({ invite, error: lookupError }) => {
      if (cancelled) return;
      if (invite) {
        setLookup({ status: 'valid', invite });
      } else {
        // A dead link shouldn't bounce the visitor back here after they sign in.
        clearPendingBandInvite();
        setLookup({ status: 'invalid', message: lookupError ?? t('bandSignup.noLongerValid') });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [inviteId, t]);

  // Already signed in: the regular invite page lets them join with one click.
  if (user && !signingUp) return <Navigate to={`/band-invite/${encodeURIComponent(inviteId)}`} replace />;

  if (lookup.status === 'loading' || authLoading) {
    return (
      <AuthCard>
        <p>{t('bandSignup.checking')}</p>
      </AuthCard>
    );
  }

  if (lookup.status === 'invalid') {
    return (
      <AuthCard
        footer={
          <footer className="footer">
            <span className="footer-links">
              <Link to="/">{t('bandSignup.goToSignIn')}</Link>
            </span>
          </footer>
        }
      >
        <h1 className="login-title">{t('bandSignup.unavailableTitle')}</h1>
        <p className="login-description">{lookup.message}</p>
      </AuthCard>
    );
  }

  const { invite } = lookup;
  // Links for existing accounts only: straight to sign-in, which names the band.
  if (!invite.allowSignup) return <Navigate to="/" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const usernameError = validateUsername(username);
    if (usernameError) {
      setError(usernameError);
      return;
    }
    if (password.length < 8) {
      setError(t('bandSignup.passwordTooShort'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('bandSignup.passwordMismatch'));
      return;
    }
    if (!email.includes('@')) {
      setError(t('bandSignup.emailInvalid'));
      return;
    }

    setSigningUp(true);
    const result = await dataClient.bands.signUpWithInvite(inviteId, {
      username: normalizeUsername(username),
      password,
      fullName: fullName.trim() || undefined,
      email: email.trim(),
    });
    if (result.error || !result.user) {
      setError(result.error ?? t('bandSignup.failed'));
      setSigningUp(false);
      return;
    }

    clearPendingBandInvite();
    setUser(result.user);
    const { bandId } = result;
    if (!bandId) {
      navigate('/', { replace: true });
      return;
    }
    try {
      window.localStorage.setItem('gigboy-active-band-id', bandId);
    } catch {
      // Ignore localStorage failures.
    }
    navigate(`/bands/${bandId}/library`, { replace: true, state: { bandId } });
  }

  return (
    <AuthCard
      footer={
        <footer className="footer">
          <BrandLogo size={14} className="footer-logo" />
          {t('app.footerTagline')}
        </footer>
      }
    >
      <h1 className="login-title">{t('bandSignup.title', { band: invite.bandName })}</h1>
      <p className="login-description">
        {invite.inviterName
          ? t('bandSignup.descriptionWithInviter', { inviter: invite.inviterName, band: invite.bandName })
          : t('bandSignup.description', { band: invite.bandName })}
      </p>

      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <label htmlFor="username">{t('bandSignup.username')}</label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => { setUsername(e.target.value); setError(''); }}
            required
          />
        </div>
        <div className="form-field">
          <label htmlFor="fullName">{t('bandSignup.fullName')}</label>
          <input
            id="fullName"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => { setFullName(e.target.value); setError(''); }}
          />
        </div>
        <div className="form-field">
          <label htmlFor="email">{t('bandSignup.email')}</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setError(''); }}
            required
          />
        </div>
        <div className="form-field">
          <label htmlFor="password">{t('bandSignup.password')}</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(''); }}
            required
          />
        </div>
        <div className="form-field">
          <label htmlFor="confirm-password">{t('bandSignup.confirmPassword')}</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }}
            required
          />
        </div>
        {error && <p className="login-error" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="login-submit" disabled={signingUp}>
          {signingUp ? t('bandSignup.creating') : t('bandSignup.submit')}
        </Button>
      </form>

      <p className="login-description">
        {t('bandSignup.haveAccount')} <Link to="/">{t('bandSignup.signInToJoin')}</Link>
      </p>
    </AuthCard>
  );
}
