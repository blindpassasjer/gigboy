import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { Music2, ListMusic, Users, MonitorSpeaker, Newspaper, Activity, KeyRound, type LucideIcon } from 'lucide-react';
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, WebAuthnAbortService } from '@simplewebauthn/browser';
import { useAuth, type User } from '../context/AuthContext';
import { dataClient } from '../lib/dataClient';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { Button } from '../components/ui/Button';
import { isDemoMode } from '../lib/demo/demoMode';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BandInviteContext } from '../lib/dataClient/types';
import { getPendingBandInvite } from '../lib/pendingBandInvite';
import { useTranslation } from 'react-i18next';

const REPO_URL = 'https://github.com/blindpassasjer/gigboy';

const LOGIN_FEATURES: { icon: LucideIcon; key: string }[] = [
  {
    icon: Music2,
    key: 'library',
  },
  {
    icon: ListMusic,
    key: 'setlists',
  },
  {
    icon: Users,
    key: 'collaboration',
  },
  {
    icon: MonitorSpeaker,
    key: 'stagePlots',
  },
  {
    icon: Newspaper,
    key: 'pressKits',
  },
  {
    icon: Activity,
    key: 'tuner',
  },
];

function getPostLoginDestination(location: Location): { path: string; state?: unknown } {
  // If the user landed here via a specific deep link (e.g. a band invite link) while
  // signed out, send them back there after auth instead of the generic default landing spot.
  if (location.pathname && location.pathname !== '/' && location.pathname !== '/bands') {
    return { path: `${location.pathname}${location.search}`, state: location.state };
  }

  if (typeof window === 'undefined') {
    return { path: '/profile' };
  }

  try {
    const lastBandId = window.localStorage.getItem('gigboy-active-band-id')?.trim();
    if (lastBandId) {
      return {
        path: `/bands/${lastBandId}/library`,
        state: { bandId: lastBandId },
      };
    }
  } catch {
    // Ignore localStorage failures and fall back to profile.
  }

  return { path: '/' };
}

function LoginHero() {
  const { t } = useTranslation();
  return (
    <aside className="login-hero" aria-label={t('login.featuresLabel')}>
      <div className="login-brand login-brand--hero">
        <BrandLogo size={72} />
        <BrandMark size={90} />
      </div>
      <h1 className="login-hero-title">{t('login.heroTitle')}</h1>
      <p className="login-hero-copy">
        {t('login.heroCopy')}
      </p>
      <ul className="login-feature-list">
        {LOGIN_FEATURES.map(({ icon: Icon, key }) => (
          <li key={key} className="login-feature-item">
            <Icon size={16} className="login-feature-icon" aria-hidden="true" />
            <h2>{t(`login.features.${key}.title`)}</h2>
            <p>{t(`login.features.${key}.description`)}</p>
          </li>
        ))}
      </ul>
      <a className="login-hero-source" href={REPO_URL} target="_blank" rel="noreferrer">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
        </svg>
        {t('login.sourceOnGitHub')}
      </a>
    </aside>
  );
}

const NOTE_SYMBOLS = ['♩', '♪', '♫', '♬', '♭', '♯', '♮'];

interface NoteParticle {
  x: number; y: number;
  vx: number; vy: number;
  symbol: string;
  size: number;
  opacity: number;
  angle: number;
  va: number;
}

function randomNote(w: number, h: number, spreadY = false): NoteParticle {
  return {
    x: Math.random() * w,
    y: spreadY ? Math.random() * h : h + 20 + Math.random() * 120,
    vx: (Math.random() - 0.5) * 0.3,
    vy: -(0.35 + Math.random() * 0.5),
    symbol: NOTE_SYMBOLS[Math.floor(Math.random() * NOTE_SYMBOLS.length)],
    size: 18 + Math.random() * 30,
    opacity: 0.25 + Math.random() * 0.3,
    angle: (Math.random() - 0.5) * 0.5,
    va: (Math.random() - 0.5) * 0.008,
  };
}

function MusicNotesBg() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const COUNT = 16;
    let notes: NoteParticle[] = [];
    let raf: number;
    let accentColor = '#1a6fc4';

    // Capture non-null locals so inner closures don't re-check nullable refs
    const cvs = canvas;
    const context = ctx;

    function syncSize() {
      cvs.width = cvs.parentElement ? cvs.parentElement.offsetWidth : window.innerWidth;
      cvs.height = cvs.parentElement ? cvs.parentElement.offsetHeight : window.innerHeight;
      accentColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--accent').trim() || '#1a6fc4';
      if (reduceMotion) paint();
    }

    syncSize();
    notes = Array.from({ length: COUNT }, (_, i) =>
      randomNote(cvs.width, cvs.height, i < COUNT * 0.8)
    );

    const ro = new ResizeObserver(syncSize);
    ro.observe(document.documentElement);

    function paint() {
      context.clearRect(0, 0, cvs.width, cvs.height);
      for (const n of notes) {
        context.save();
        context.translate(n.x, n.y);
        context.rotate(n.angle);
        context.globalAlpha = n.opacity;
        context.fillStyle = accentColor;
        context.font = `${n.size}px serif`;
        context.fillText(n.symbol, 0, 0);
        context.restore();
      }
    }

    function draw() {
      for (const n of notes) {
        n.x += n.vx;
        n.y += n.vy;
        n.angle += n.va;
        if (n.y < -60) {
          Object.assign(n, randomNote(cvs.width, cvs.height));
        }
      }
      paint();
      raf = requestAnimationFrame(draw);
    }

    if (reduceMotion) {
      // Respect prefers-reduced-motion: render a single static frame, no loop.
      notes = Array.from({ length: COUNT }, () => randomNote(cvs.width, cvs.height, true));
      paint();
    } else {
      draw();
    }

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="login-notes-canvas" aria-hidden="true" />;
}

function LoginBackdrop() {
  return (
    <div className="login-bg" aria-hidden="true">
      <MusicNotesBg />
    </div>
  );
}

const PENDING_SIGN_IN_KEY = 'gigboy-pending-email-sign-in';
const PENDING_SIGN_IN_TTL_MS = 15 * 60_000;
const RESEND_COOLDOWN_MS = 30_000;

/**
 * The address a sign-in code was sent to, kept in localStorage: an installed PWA on iOS is often
 * killed while the user switches to Mail, and should reopen on the code step, not a blank form.
 */
function loadPendingSignIn(): { email: string; sentAt: number } | null {
  try {
    const raw = window.localStorage.getItem(PENDING_SIGN_IN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: unknown; sentAt?: unknown };
    if (typeof parsed.email !== 'string' || typeof parsed.sentAt !== 'number') return null;
    if (Date.now() - parsed.sentAt > PENDING_SIGN_IN_TTL_MS) return null;
    return { email: parsed.email, sentAt: parsed.sentAt };
  } catch {
    return null;
  }
}

function savePendingSignIn(value: { email: string; sentAt: number } | null) {
  try {
    if (value) window.localStorage.setItem(PENDING_SIGN_IN_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(PENDING_SIGN_IN_KEY);
  } catch {
    // Storage unavailable: the code step just won't survive a reload.
  }
}

export default function LoginPage() {
  const { login, setUser, authMethods } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // A band invite opened while signed out (remembered across the redirect to this page): say
  // which band signing in joins, and offer sign-up instead when the link allows it.
  const [pendingInviteId] = useState(() => getPendingBandInvite());
  const [pendingInvite, setPendingInvite] = useState<BandInviteContext | null>(null);
  useEffect(() => {
    if (!pendingInviteId) return;
    let cancelled = false;
    void dataClient.bands.getInvite(pendingInviteId).then(({ invite }) => {
      if (!cancelled) setPendingInvite(invite);
    });
    return () => {
      cancelled = true;
    };
  }, [pendingInviteId]);
  const initialPending = useRef(loadPendingSignIn()).current;
  const [email, setEmail] = useState(isDemoMode ? 'demo@example.com' : initialPending?.email ?? '');
  const [password, setPassword] = useState(isDemoMode ? 'demo' : '');
  const [code, setCode] = useState('');
  const [codeSentAt, setCodeSentAt] = useState<number | null>(initialPending?.sentAt ?? null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState('');
  // Kept apart from `error` so a failed passkey attempt shows by the passkey button, not the form.
  const [passkeyError, setPasskeyError] = useState('');
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
  const codeInputRef = useRef<HTMLInputElement>(null);

  const step = authMethods.magicLinks && codeSentAt !== null ? 'code' : 'start';
  const passkeysUsable = authMethods.passkeys && browserSupportsWebAuthn();

  useDocumentTitle(t('login.pageTitle'));

  function finishSignIn(user: User) {
    savePendingSignIn(null);
    setUser(user);
    const destination = getPostLoginDestination(location);
    navigate(destination.path, destination.state ? { state: destination.state } : undefined);
  }

  // Passkey autofill: the browser offers saved passkeys in the email field's suggestions.
  // Restarted after a modal passkey attempt, which replaces (aborts) this ceremony.
  const [autofillRun, setAutofillRun] = useState(0);
  useEffect(() => {
    if (!passkeysUsable || step !== 'start') return;
    let active = true;
    void browserSupportsWebAuthnAutofill().then(async (supported) => {
      if (!supported || !active) return;
      const result = await dataClient.auth.signInWithPasskey({ autofill: true });
      if (active && result.user) finishSignIn(result.user);
    });
    return () => {
      active = false;
      WebAuthnAbortService.cancelCeremony();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finishSignIn only reads current location
  }, [passkeysUsable, step, autofillRun]);

  // Ticks the resend countdown while on the code step.
  useEffect(() => {
    if (step !== 'code') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => {
    if (step === 'code') codeInputRef.current?.focus();
  }, [step]);

  async function handlePasswordSignIn() {
    setBusy(true);
    setError('');
    const err = await login(email, password);
    if (err) {
      setError(err);
      setBusy(false);
    } else {
      savePendingSignIn(null);
      const destination = getPostLoginDestination(location);
      navigate(destination.path, destination.state ? { state: destination.state } : undefined);
    }
  }

  async function handleSendCode() {
    if (!email.includes('@')) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true);
    setError('');
    const { error: sendError } = await dataClient.auth.requestSignInEmail(email.trim());
    setBusy(false);
    if (sendError) {
      setError(sendError);
      return;
    }
    const sentAt = Date.now();
    setCode('');
    setNow(sentAt);
    setCodeSentAt(sentAt);
    savePendingSignIn({ email: email.trim(), sentAt });
  }

  async function handleVerifyCode(value = code) {
    if (value.replace(/\D/g, '').length !== 6) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await dataClient.auth.verifySignInCode(email.trim(), value);
    if (result.user) {
      finishSignIn(result.user);
      return;
    }
    setBusy(false);
    setError(result.error ?? 'Sign-in failed.');
  }

  async function handlePasskeySignIn() {
    setBusy(true);
    setError('');
    setPasskeyError('');
    const result = await dataClient.auth.signInWithPasskey();
    if (result.user) {
      finishSignIn(result.user);
      return;
    }
    setBusy(false);
    if (result.error) setPasskeyError(result.error);
    setAutofillRun((n) => n + 1);
  }

  function handleStartSubmit(e: FormEvent) {
    e.preventDefault();
    setPasskeyError('');
    if (authMethods.passwords) void handlePasswordSignIn();
    else if (authMethods.magicLinks) void handleSendCode();
  }

  function useDifferentEmail() {
    savePendingSignIn(null);
    setCodeSentAt(null);
    setCode('');
    setError('');
  }

  const resendIn = codeSentAt === null ? 0 : Math.max(0, Math.ceil((codeSentAt + RESEND_COOLDOWN_MS - now) / 1000));
  const showStartForm = authMethods.passwords || authMethods.magicLinks;

  return (
    <div className="login-screen">
      <LoginBackdrop />
      <div className="login-shell">
        <LoginHero />
        <div className="login-card">
          <h1 className="login-title">{step === 'code' ? 'Check your email' : t('login.title')}</h1>

          {(pendingInviteId || /band-invite\/|bandInvite=/.test(`${location.pathname}${location.search}`)) && (
            <p className="login-description">
              {pendingInvite?.allowSignup && pendingInviteId ? (
                <>
                  {t('login.bandInviteJoin', { band: pendingInvite.bandName })} {t('login.noAccountYet')}{' '}
                  <Link to={`/band-invite/${encodeURIComponent(pendingInviteId)}/signup`}>{t('login.createAccount')}</Link>
                </>
              ) : pendingInvite ? (
                `${t('login.bandInviteJoin', { band: pendingInvite.bandName })} ${t('login.bandInviteNoAccount')}`
              ) : (
                t('login.bandInviteHint')
              )}
            </p>
          )}

          {isDemoMode && (
            <p className="login-demo-note">
              {t('login.demoNote')}
            </p>
          )}

          {step === 'code' ? (
            <form className="login-form" onSubmit={(e) => { e.preventDefault(); void handleVerifyCode(); }} noValidate>
              <p className="login-description">
                If <strong>{email}</strong> has an account, we&rsquo;ve sent it a 6-digit code.
                Enter it here, or open the link in the email on this device.
              </p>
              <div className="form-field">
                <label htmlFor="sign-in-code">Sign-in code</label>
                <input
                  ref={codeInputRef}
                  id="sign-in-code"
                  className="login-code-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]*"
                  maxLength={7}
                  value={code}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^\d ]/g, '');
                    setCode(next);
                    setError('');
                    // Autofilled or pasted codes go straight through.
                    if (next.replace(/\D/g, '').length === 6 && !busy) void handleVerifyCode(next);
                  }}
                  required
                />
              </div>
              {error && <p className="login-error">{error}</p>}
              <Button type="submit" variant="primary" className="login-submit" disabled={busy}>
                {busy ? t('login.signingIn') : t('login.submit')}
              </Button>
              <div className="login-alt-actions">
                <button type="button" className="login-link-btn" onClick={() => void handleSendCode()} disabled={busy || resendIn > 0}>
                  {resendIn > 0 ? `Send a new code (${resendIn}s)` : 'Send a new code'}
                </button>
                <button type="button" className="login-link-btn" onClick={useDifferentEmail} disabled={busy}>
                  Use a different email
                </button>
              </div>
            </form>
          ) : (
            <>
              {passkeysUsable && (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    className="login-submit"
                    icon={<KeyRound size={16} aria-hidden="true" />}
                    onClick={() => void handlePasskeySignIn()}
                    disabled={busy}
                  >
                    Sign in with a passkey
                  </Button>
                  {passkeyError && <p className="login-error">{passkeyError}</p>}
                </>
              )}

              {showStartForm && (
                <>
                  {passkeysUsable && <div className="login-divider"><span>or</span></div>}
                  <form className="login-form" onSubmit={handleStartSubmit} noValidate>
                    <div className="form-field">
                      <label htmlFor="email">{t('login.email')}</label>
                      <input
                        id="email"
                        type="email"
                        // "webauthn" lets the browser offer saved passkeys in this field's autofill.
                        autoComplete={passkeysUsable ? 'username webauthn' : 'email'}
                        value={email}
                        onChange={(e) => { setEmail(e.target.value); setError(''); }}
                        required
                      />
                    </div>
                    {authMethods.passwords && (
                      <div className="form-field">
                        <label htmlFor="password">{t('login.password')}</label>
                        <input
                          id="password"
                          type="password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => { setPassword(e.target.value); setError(''); }}
                          required
                        />
                      </div>
                    )}
                    {error && <p className="login-error">{error}</p>}
                    <Button type="submit" variant={passkeysUsable ? 'secondary' : 'primary'} className="login-submit" disabled={busy}>
                      {authMethods.passwords
                        ? (busy ? t('login.signingIn') : t('login.submit'))
                        : (busy ? 'Sending...' : 'Email me a sign-in code')}
                    </Button>
                    {authMethods.passwords && authMethods.magicLinks && (
                      <div className="login-alt-actions">
                        <button type="button" className="login-link-btn" onClick={() => void handleSendCode()} disabled={busy}>
                          Forgot your password? Email me a sign-in code
                        </button>
                      </div>
                    )}
                  </form>
                </>
              )}
            </>
          )}

          <footer className="footer">
            <BrandLogo size={14} className="footer-logo" />{t('app.footerTagline')}
          </footer>
        </div>
      </div>
    </div>
  );
}
