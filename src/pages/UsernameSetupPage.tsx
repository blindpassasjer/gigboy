import { FormEvent, useState } from 'react';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { normalizeUsername, validateUsername } from '../lib/userProfiles';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

export default function UsernameSetupPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('invite.chooseUsername'));
  const { completeUsername, user, logout } = useAuth();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');

    const usernameError = validateUsername(username);
    if (usernameError) {
      setError(usernameError);
      return;
    }

    setBusy(true);
    const saveError = await completeUsername(normalizeUsername(username));
    if (saveError) {
      setError(saveError);
      setBusy(false);
      return;
    }

    setBusy(false);
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={36} />
            <BrandMark size={28} />
        </div>
        <h1 className="login-title">{t('invite.chooseUsername')}</h1>
        <p className="login-subtitle">
          {user?.email ? `${t('invite.signedInAs', { email: user.email })} ` : ''}
          {t('invite.usernameNeeded')}
        </p>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor="setup-username">{t('bandSignup.username')}</label>
            <input
              id="setup-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => { setUsername(event.target.value); setError(''); }}
              required
            />
          </div>
          {error ? <p className="login-error">{error}</p> : null}
          <Button type="submit" variant="primary" className="login-submit" disabled={busy}>
            {busy ? t('invite.savingUsername') : t('invite.continue')}
          </Button>
          <Button className="login-submit" onClick={() => { void logout(); }} disabled={busy}>
            {t('invite.signOut')}
          </Button>
        </form>
        <footer className="footer"><BrandLogo size={14} className="footer-logo" />{t('app.footerTagline')}</footer>
      </div>
    </div>
  );
}