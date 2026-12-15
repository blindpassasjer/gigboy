import i18n from '../i18n';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { dataClient } from '../lib/dataClient';
import type { InviteContext } from '../lib/dataClient/types';
import { normalizeUsername, validateUsername } from '../lib/userProfiles';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

type LookupState =
  | { status: 'loading' }
  | { status: 'invalid'; message: string }
  | { status: 'valid'; invite: InviteContext };

export default function AcceptInvitePage() {
  const { t } = useTranslation();
  useDocumentTitle(t('invite.docTitle'));
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { setUser } = useAuth();

  const [lookup, setLookup] = useState<LookupState>({ status: 'loading' });
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setLookup({ status: 'invalid', message: i18n.t('invite.missingToken') });
      return;
    }

    let cancelled = false;
    void dataClient.auth.getInvite(token).then(({ invite, error: lookupError }) => {
      if (cancelled) return;
      if (invite) {
        setLookup({ status: 'valid', invite });
      } else {
        setLookup({ status: 'invalid', message: lookupError ?? i18n.t('bandSignup.noLongerValid') });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token || lookup.status !== 'valid') return;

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

    if (!lookup.invite.email && !email.includes('@')) {
      setError(t('bandSignup.emailInvalid'));
      return;
    }

    setBusy(true);
    const { user, error: acceptError } = await dataClient.auth.acceptInvite(token, {
      username: normalizeUsername(username),
      password,
      fullName: fullName.trim() || undefined,
      email: lookup.invite.email ? undefined : email.trim(),
    });

    if (acceptError || !user) {
      setError(acceptError ?? t('dataErrors.acceptInvite'));
      setBusy(false);
      return;
    }

    setUser(user);
    // "/" resolves to the user's last active band (or profile if they have none) via
    // RootRedirect, same destination a fresh login lands on — no deep link to preserve here.
    navigate('/', { replace: true });
  }

  if (lookup.status === 'loading') {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-brand">
            <BrandLogo size={36} />
            <BrandMark size={28} />
          </div>
          <p>{t('bandSignup.checking')}</p>
        </div>
      </div>
    );
  }

  if (lookup.status === 'invalid') {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-brand">
            <BrandLogo size={36} />
            <BrandMark size={28} />
          </div>
          <h1 className="login-title">{t('bandSignup.unavailableTitle')}</h1>
          <p className="login-description">{lookup.message}</p>
          <footer className="footer">
            <span className="footer-links">
              <Link to="/">{t('bandSignup.goToSignIn')}</Link>
            </span>
          </footer>
        </div>
      </div>
    );
  }

  const needsEmail = !lookup.invite.email;

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={36} />
            <BrandMark size={28} />
        </div>
        <h1 className="login-title">{t('invite.joinTitle')}</h1>
        <p className="login-description">
          {lookup.invite.email
            ? t('invite.invitedAs', { email: lookup.invite.email })
              : t('invite.invitedGeneric')}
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
          {needsEmail ? (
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
          ) : null}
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
          {error && <p className="login-error">{error}</p>}
          <Button type="submit" variant="primary" className="login-submit" disabled={busy}>
            {busy ? t('bandSignup.creating') : t('bandSignup.submit')}
          </Button>
        </form>

        <p className="login-description">
          {t('bandSignup.haveAccount')} <Link to="/">{t('login.submit')}</Link>
        </p>

        <footer className="footer"><BrandLogo size={14} className="footer-logo" />{t('app.footerTagline')}</footer>
      </div>
    </div>
  );
}
