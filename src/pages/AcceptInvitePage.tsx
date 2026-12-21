import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import InviteSignupForm, { AuthCard } from '../components/InviteSignupForm';
import { useAuth } from '../context/AuthContext';
import { dataClient } from '../lib/dataClient';
import type { InviteContext } from '../lib/dataClient/types';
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
  const { loading: authLoading } = useAuth();
  const [lookup, setLookup] = useState<LookupState>({ status: 'loading' });

  useEffect(() => {
    if (!token) {
      setLookup({ status: 'invalid', message: t('invite.missingToken') });
      return;
    }

    let cancelled = false;
    void dataClient.auth.getInvite(token).then(({ invite, error: lookupError }) => {
      if (cancelled) return;
      if (invite) {
        setLookup({ status: 'valid', invite });
      } else {
        setLookup({ status: 'invalid', message: lookupError ?? t('bandSignup.noLongerValid') });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  if (lookup.status === 'loading' || authLoading) {
    return (
      <AuthCard>
        <p>{t('bandSignup.checking')}</p>
      </AuthCard>
    );
  }

  if (lookup.status === 'invalid' || !token) {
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
        <p className="login-description">
          {lookup.status === 'invalid' ? lookup.message : t('invite.missingToken')}
        </p>
      </AuthCard>
    );
  }

  const { email } = lookup.invite;
  return (
    <InviteSignupForm
      title={t('invite.joinTitle')}
      description={
        email
          ? t('invite.invitedAs', { email })
          : t('invite.invitedGeneric')
      }
      pinnedEmail={email}
      submit={(input) => dataClient.auth.acceptInvite(token, input)}
      // "/" resolves to the user's last active band (or profile if they have none) via
      // RootRedirect, same destination a fresh login lands on — no deep link to preserve here.
      onDone={() => navigate('/', { replace: true })}
      signInPrompt={<>{t('bandSignup.haveAccount')} <Link to="/">{t('login.submit')}</Link></>}
    />
  );
}
