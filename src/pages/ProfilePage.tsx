import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, LogOut, Mail, ShieldCheck, Sparkles, Trash2, Users } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { useAuth } from '../context/AuthContext';
import { useBands } from '../context/BandsContext';
import UserAvatar from '../components/UserAvatar';
import ProfilePreferences from '../components/ProfilePreferences';
import { normalizeUsername, validateUsername } from '../lib/userProfiles';
import { dataClient } from '../lib/dataClient';
import { loadSongRecordings, type SongRecording } from '../lib/songRecordings';
import { buildSongbookExportZip, triggerSongbookExportDownload, type PressKitImageAsset } from '../lib/songbookExport';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Gig, Tour } from '../types';
import { writeStoredString } from '../lib/safeStorage';
import { Trans, useTranslation } from 'react-i18next';
import LanguagePicker from '../components/LanguagePicker';

// Kept in English in every UI language so the confirmation phrase stays unambiguous.
const DELETE_CONFIRM_PHRASE = 'DELETE MY ACCOUNT';

export default function ProfilePage() {
  const { t } = useTranslation();
  useDocumentTitle(t('profile.pageTitle'));
  const { user, updateEmailAddress, updateUsername, updateFullName, updateLanguage, updatePassword, deleteAccount, logout } = useAuth();
  const {
    bands,
    loading: bandsLoading,
    createBand,
    bandSongsByBandId,
    bandSongListsByBandId,
    bandSetlistsByBandId,
    bandInputListsByBandId,
    bandPressKitsByBandId,
  } = useBands();
  const navigate = useNavigate();
  const [newBandName, setNewBandName] = useState('');
  const [busyCreateBand, setBusyCreateBand] = useState(false);
  const [busyExport, setBusyExport] = useState(false);
  const [email, setEmail] = useState(user?.email ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [busyEmail, setBusyEmail] = useState(false);
  const [emailPassword, setEmailPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [busyUsername, setBusyUsername] = useState(false);
  const [busyFullName, setBusyFullName] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busyPassword, setBusyPassword] = useState(false);
  const [busyLogout, setBusyLogout] = useState(false);
  const [busyDeleteAccount, setBusyDeleteAccount] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteStepOneConfirmed, setDeleteStepOneConfirmed] = useState(false);
  const [deleteStepTwoPhrase, setDeleteStepTwoPhrase] = useState('');

  const displayName = useMemo(() => user?.fullName || user?.username || user?.email || t('profile.fallbackName'), [t, user?.email, user?.fullName, user?.username]);
  const deletePhraseMatches = deleteStepTwoPhrase.trim().toUpperCase() === DELETE_CONFIRM_PHRASE;

  if (!user) {
    return <p className="profile-settings-status">{t('profile.signInRequired')}</p>;
  }

  const onEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextEmail = email.trim();
    if (!nextEmail) {
      toast.error(t('profile.emailRequired'));
      return;
    }

    setBusyEmail(true);
    const error = await updateEmailAddress(nextEmail, emailPassword);
    setBusyEmail(false);
    if (error) {
      toast.error(error);
      return;
    }
    setEmailPassword('');

    toast.success(t('profile.emailUpdated'));
  };

  const onUsernameSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = normalizeUsername(username);
    const validationError = validateUsername(candidate);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setBusyUsername(true);
    const error = await updateUsername(candidate);
    setBusyUsername(false);
    if (error) {
      toast.error(error);
      return;
    }

    setUsername(candidate);
    toast.success(t('profile.usernameUpdated'));
  };

  const onFullNameSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = fullName.trim();
    if (!candidate) {
      toast.error(t('profile.fullNameRequired'));
      return;
    }

    setBusyFullName(true);
    const error = await updateFullName(candidate);
    setBusyFullName(false);
    if (error) {
      toast.error(error);
      return;
    }

    setFullName(candidate);
    toast.success(t('profile.fullNameUpdated'));
  };

  const onPasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      toast.error(t('profile.passwordTooShort'));
      return;
    }

    setBusyPassword(true);
    const error = await updatePassword(currentPassword, newPassword);
    setBusyPassword(false);
    if (error) {
      toast.error(error);
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    toast.success(t('profile.passwordUpdated'));
  };

  const onLogout = async () => {
    setBusyLogout(true);
    try {
      await logout();
    } finally {
      setBusyLogout(false);
    }
  };

  const onStartDeleteAccount = () => {
    setDeleteConfirmOpen(true);
    setDeleteStepOneConfirmed(false);
    setDeleteStepTwoPhrase('');
    setDeletePassword('');
  };

  const onCancelDeleteAccount = () => {
    setDeleteConfirmOpen(false);
    setDeleteStepOneConfirmed(false);
    setDeleteStepTwoPhrase('');
    setDeletePassword('');
  };

  const onDeleteAccount = async () => {
    if (!deleteStepOneConfirmed || !deletePhraseMatches || !deletePassword) {
      return;
    }

    setBusyDeleteAccount(true);
    const error = await deleteAccount(deletePassword);
    setBusyDeleteAccount(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('profile.accountDeleted'));
  };

  const handleExportData = async () => {
    setBusyExport(true);
    try {
      const bandRecordingsBySongId: Record<string, Record<string, SongRecording[]>> = {};
      const bandPressKitImagesByBandId: Record<string, PressKitImageAsset[]> = {};
      const bandToursByBandId: Record<string, Tour[]> = {};
      const bandGigsByBandId: Record<string, Gig[]> = {};
      await Promise.all(bands.map(async (band) => {
        const bandSongs = bandSongsByBandId[band.id] ?? [];
        const recordingsBySongId: Record<string, SongRecording[]> = {};
        await Promise.all(bandSongs.map(async (song) => {
          try {
            recordingsBySongId[song.id] = await loadSongRecordings(band.id, song.id);
          } catch {
            recordingsBySongId[song.id] = [];
          }
        }));
        bandRecordingsBySongId[band.id] = recordingsBySongId;

        // Gigs and tours aren't cached for every band (only the ones opened this session), so fetch them here.
        try {
          [bandToursByBandId[band.id], bandGigsByBandId[band.id]] = await Promise.all([
            dataClient.bandTours.list(band.id),
            dataClient.bandGigs.list(band.id),
          ]);
        } catch {
          bandToursByBandId[band.id] = [];
          bandGigsByBandId[band.id] = [];
        }

        try {
          const images = await dataClient.bandPressKitImages.list(band.id);
          bandPressKitImagesByBandId[band.id] = images
            .map((image) => ({ id: image.id, title: image.title, url: image.url, mimeType: image.mimeType }))
            .filter((image) => image.url.length > 0);
        } catch {
          bandPressKitImagesByBandId[band.id] = [];
        }
      }));

      const blob = await buildSongbookExportZip({
        bands,
        bandSongsByBandId,
        bandSongListsByBandId,
        bandSetlistsByBandId,
        bandInputListsByBandId,
        bandPressKitsByBandId,
        bandToursByBandId,
        bandGigsByBandId,
        bandPressKitImagesByBandId,
        bandRecordingsBySongId,
      });
      triggerSongbookExportDownload(blob);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('profile.exportFailed');
      toast.error(message);
    } finally {
      setBusyExport(false);
    }
  };

  const handleCreateFirstBand = async (e: FormEvent) => {
    e.preventDefault();
    const name = newBandName.trim();
    if (!name || busyCreateBand) return;
    setBusyCreateBand(true);
    const result = await createBand(name, undefined, undefined);
    setBusyCreateBand(false);
    if (result.bandId) {
      writeStoredString('gigboy-active-band-id', result.bandId);
      navigate(`/bands/${result.bandId}/library`, { state: { bandId: result.bandId } });
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  return (
    <section className="profile-settings-page profile-settings-page--account">
      {!bandsLoading && bands.length === 0 && (
        <div className="profile-welcome-card profile-welcome-card--highlight">
          <div className="profile-welcome-card-icon">
            <Sparkles size={22} />
          </div>
          <h2>{t('profile.welcomeTitle')}</h2>
          <p>
            {t('profile.welcomeBody')}
          </p>
          <p className="profile-welcome-card-cta">
            {t('profile.welcomeCta')}
          </p>
          <form className="profile-welcome-card-form" onSubmit={handleCreateFirstBand}>
            <input
              type="text"
              value={newBandName}
              onChange={(e) => setNewBandName(e.target.value)}
              placeholder={t('profile.bandNamePlaceholder')}
              aria-label={t('profile.bandNameLabel')}
              disabled={busyCreateBand}
              autoFocus
            />
            <button type="submit" disabled={busyCreateBand || !newBandName.trim()}>
              {busyCreateBand ? t('profile.creating') : t('profile.createWorkspace')}
            </button>
          </form>
        </div>
      )}
      <header className="profile-account-hero">
        <div className="profile-account-hero-main">
          <UserAvatar label={displayName} size="lg" />
          <div className="profile-account-hero-copy">
            <h1>{displayName}</h1>
            <p>@{user.username ?? 'setup'} · {user.email}</p>
            <button
              type="button"
              className="btn btn--ghost profile-logout-btn"
              disabled={busyLogout}
              onClick={() => { void onLogout(); }}
            >
              <LogOut size={16} /> {busyLogout ? t('profile.signingOut') : t('profile.logOut')}
            </button>
          </div>
        </div>
      </header>

      <div className="profile-account-grid">
        <section className="profile-settings-card profile-settings-card--wide profile-account-info-card">
          <div className="profile-section-heading">
            <div>
              <h2>{t('profile.accountInfoTitle')}</h2>
              <p className="profile-settings-muted">{t('profile.accountInfoDescription')}</p>
            </div>
          </div>
          <form className="profile-settings-form profile-settings-form--inline" onSubmit={onFullNameSubmit}>
            <label className="form-field">
              <span>{t('profile.fullName')}</span>
              <input
                type="text"
                value={fullName}
                autoComplete="name"
                onChange={(event) => setFullName(event.target.value)}
                required
                maxLength={80}
              />
            </label>
            <button type="submit" className="btn btn--primary profile-settings-save-btn" disabled={busyFullName}>
              {busyFullName ? t('common.saving') : t('common.save')}
            </button>
          </form>
          <form className="profile-settings-form profile-settings-form--inline" onSubmit={onUsernameSubmit}>
            <label className="form-field">
              <span>{t('profile.username')}</span>
              <input
                type="text"
                value={username}
                autoComplete="username"
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </label>
            <button type="submit" className="btn btn--primary profile-settings-save-btn" disabled={busyUsername}>
              {busyUsername ? t('common.saving') : t('common.save')}
            </button>
          </form>
          <form className="profile-settings-form profile-settings-form--inline profile-settings-form--full" onSubmit={onEmailSubmit}>
            <label className="form-field">
              <span>{t('profile.email')}</span>
              <input
                type="email"
                value={email}
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            {email.trim() !== user.email && (
              <label className="form-field">
                <span>{t('profile.currentPassword')}</span>
                <input
                  type="password"
                  value={emailPassword}
                  autoComplete="current-password"
                  onChange={(event) => setEmailPassword(event.target.value)}
                  required
                />
              </label>
            )}
            <button type="submit" className="btn btn--primary profile-settings-save-btn" disabled={busyEmail}>
              {busyEmail ? t('common.saving') : t('common.save')}
            </button>
          </form>
          <form className="profile-settings-form profile-settings-form--inline profile-settings-form--full" onSubmit={onPasswordSubmit}>
            <label className="form-field">
              <span>{t('profile.currentPassword')}</span>
              <input
                type="password"
                value={currentPassword}
                autoComplete="current-password"
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>{t('profile.newPassword')}</span>
              <input
                type="password"
                value={newPassword}
                autoComplete="new-password"
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>
            <button type="submit" className="btn btn--primary profile-settings-save-btn" disabled={busyPassword}>
              {busyPassword ? t('common.saving') : t('profile.changePassword')}
            </button>
          </form>
        </section>

        <ProfilePreferences />

        {user?.role === 'admin' && (
          <section className="profile-settings-card profile-admin-card">
            <div className="profile-section-heading">
              <div>
                <h2><ShieldCheck size={18} aria-hidden="true" /> {t('profile.adminTitle')}</h2>
                <p className="profile-settings-muted">{t('profile.adminDescription')}</p>
              </div>
            </div>
            <div className="profile-admin-links">
              <Link to="/admin/invites" className="btn btn--secondary"><Mail size={16} /> {t('profile.invites')}</Link>
              <Link to="/admin/users" className="btn btn--secondary"><Users size={16} /> {t('profile.users')}</Link>
            </div>
          </section>
        )}

        <section className="profile-settings-card">
          <div className="profile-section-heading">
            <div>
              <h2>{t('profile.exportTitle')}</h2>
              <p className="profile-settings-muted">{t('profile.exportDescription')}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busyExport}
            onClick={() => { void handleExportData(); }}
          >
            <Download size={16} /> {busyExport ? t('profile.preparingExport') : t('profile.exportZip')}
          </button>
        </section>

        <section className="profile-settings-card">
          <div className="profile-section-heading">
            <div>
              <h2>{t('language.title')}</h2>
              <p className="profile-settings-muted">{t('language.description')}</p>
            </div>
          </div>
          <LanguagePicker
            onChange={(language) => {
              void updateLanguage(language).then((error) => {
                if (error) toast.error(error);
              });
            }}
          />
          <p className="profile-settings-muted">{t('language.helpTranslate')}</p>
        </section>

        <section className="profile-settings-card profile-danger-card">
          <div className="profile-section-heading">
            <div>
              <h2>{t('profile.dangerTitle')}</h2>
              <p className="profile-settings-muted">{t('profile.dangerDescription')}</p>
            </div>
          </div>

          <div className="profile-account-danger-zone" aria-label={t('profile.dangerZoneLabel')}>
            {!deleteConfirmOpen ? (
              <button
                type="button"
                className="btn btn--danger"
                onClick={onStartDeleteAccount}
              >
                <Trash2 size={16} /> {t('profile.deleteAccount')}
              </button>
            ) : (
              <div className="profile-account-delete-confirm">
                <label className="profile-account-delete-check">
                  <input
                    type="checkbox"
                    checked={deleteStepOneConfirmed}
                    onChange={(event) => setDeleteStepOneConfirmed(event.target.checked)}
                    disabled={busyDeleteAccount}
                  />
                  <span>{t('profile.deleteConfirmCheck')}</span>
                </label>

                <label className="form-field">
                  <span><Trans i18nKey="profile.deleteConfirmPhrase" values={{ phrase: DELETE_CONFIRM_PHRASE }} components={{ strong: <strong /> }} /></span>
                  <input
                    type="text"
                    value={deleteStepTwoPhrase}
                    onChange={(event) => setDeleteStepTwoPhrase(event.target.value)}
                    placeholder={DELETE_CONFIRM_PHRASE}
                    autoComplete="off"
                    disabled={busyDeleteAccount}
                  />
                </label>

                <label className="form-field">
                  <span>{t('profile.currentPassword')}</span>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    autoComplete="current-password"
                    disabled={busyDeleteAccount}
                  />
                </label>

                <div className="profile-danger-actions">
                  <button
                    type="button"
                    className="btn btn--danger"
                    disabled={busyDeleteAccount || !deleteStepOneConfirmed || !deletePhraseMatches || !deletePassword}
                    onClick={() => { void onDeleteAccount(); }}
                  >
                    <Trash2 size={16} /> {busyDeleteAccount ? t('profile.deleting') : t('profile.deletePermanently')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={busyDeleteAccount}
                    onClick={onCancelDeleteAccount}
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
