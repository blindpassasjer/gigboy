import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import toast from '../utils/anchoredToast';
import { useAuth } from '../context/AuthContext';
import {
  CHORD_DIAGRAM_OPTIONS,
  CHORD_NAME_OPTIONS,
  DEFAULT_CHORD_DIAGRAM,
  DEFAULT_DOWNBEAT_COLOR,
  DOWNBEAT_COLOR_OPTIONS,
  INSTRUMENT_KEY_OPTIONS,
  chordNotationPreference,
  instrumentKeyOption,
  type DownbeatColor,
  type UserPreferences,
} from '../lib/userPreferences';

/**
 * Profile-page card for per-user app preferences. Saved to the account (not the device),
 * and applied as soon as an option is picked. Group new options by the area they affect.
 */
export default function ProfilePreferences() {
  const { t } = useTranslation();
  const { user, updatePreferences } = useAuth();
  const [saving, setSaving] = useState(false);
  const prefs: UserPreferences = user?.preferences ?? {};
  const chordDiagram = prefs.chordDiagramInstrument ?? DEFAULT_CHORD_DIAGRAM;
  const chordNotation = chordNotationPreference(prefs);
  const instrumentKey = instrumentKeyOption(prefs).value;
  const downbeatColor = prefs.concertDownbeatColor ?? DEFAULT_DOWNBEAT_COLOR;
  const tapToNavigate = prefs.concertTapToNavigate !== false;
  const showNavButtons = prefs.concertShowNavButtons !== false;

  const save = async (update: UserPreferences) => {
    setSaving(true);
    const error = await updatePreferences(update);
    setSaving(false);
    if (error) toast.error(error);
  };

  return (
    <section className="profile-settings-card profile-settings-card--wide profile-prefs-card">
      <div className="profile-section-heading">
        <div>
          <h2><SlidersHorizontal size={18} aria-hidden="true" /> {t('profile.prefs.title')}</h2>
        </div>
      </div>

      <div className="profile-pref-group">
        <h3>{t('profile.prefs.songs')}</h3>
        <div className="profile-pref-row profile-pref-row--stacked">
          <div className="profile-pref-label" id="pref-chord-diagram-label">
            {t('profile.prefs.chordDiagrams')}
            <span className="profile-settings-muted">{t('profile.prefs.chordDiagramsHint')}</span>
          </div>
          <div className="instrument-toggle" role="radiogroup" aria-labelledby="pref-chord-diagram-label">
            {CHORD_DIAGRAM_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={chordDiagram === option.value}
                disabled={saving}
                className={`instrument-toggle-btn${chordDiagram === option.value ? ' instrument-toggle-btn--active' : ''}`}
                onClick={() => {
                  if (option.value !== chordDiagram) void save({ chordDiagramInstrument: option.value });
                }}
              >
                {t(`profile.prefs.diagram.${option.value}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="profile-pref-row profile-pref-row--stacked">
          <div className="profile-pref-label" id="pref-chord-names-label">
            {t('profile.prefs.chordNames')}
            <span className="profile-settings-muted">{t('profile.prefs.chordNamesHint')}</span>
          </div>
          <div className="instrument-toggle" role="radiogroup" aria-labelledby="pref-chord-names-label">
            {CHORD_NAME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={chordNotation === option.value}
                aria-label={`${option.label} (${t(`profile.prefs.chordNameKinds.${option.value}`)})`}
                disabled={saving}
                className={`instrument-toggle-btn${chordNotation === option.value ? ' instrument-toggle-btn--active' : ''}`}
                onClick={() => {
                  if (option.value !== chordNotation) void save({ chordNotation: option.value });
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="profile-pref-row profile-pref-row--stacked">
          <div className="profile-pref-label" id="pref-instrument-key-label">
            {t('profile.prefs.instrumentKey')}
            <span className="profile-settings-muted">{t('profile.prefs.instrumentKeyHint')}</span>
          </div>
          <div className="instrument-toggle" role="radiogroup" aria-labelledby="pref-instrument-key-label">
            {INSTRUMENT_KEY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={instrumentKey === option.value}
                aria-label={`${option.label} (${t(`profile.prefs.instrumentKeys.${option.value}`)})`}
                disabled={saving}
                className={`instrument-toggle-btn${instrumentKey === option.value ? ' instrument-toggle-btn--active' : ''}`}
                onClick={() => {
                  if (option.value !== instrumentKey) void save({ instrumentKey: option.value, showInstrumentKey: true });
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <span className="profile-settings-muted">{t(`profile.prefs.instrumentKeys.${instrumentKey}`)}</span>
        </div>
      </div>

      <div className="profile-pref-group">
        <h3>{t('profile.prefs.concertMode')}</h3>
        <div className="profile-pref-row profile-pref-row--stacked">
          <div className="profile-pref-label" id="pref-downbeat-label">
            {t('profile.prefs.beatOneColor')}
            <span className="profile-settings-muted">{t('profile.prefs.beatOneColorHint')}</span>
          </div>
          <div className="profile-pref-swatches" role="radiogroup" aria-labelledby="pref-downbeat-label">
            {DOWNBEAT_COLOR_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={downbeatColor === option.value}
                aria-label={t(`profile.prefs.colors.${option.value}`)}
                title={t(`profile.prefs.colors.${option.value}`)}
                disabled={saving}
                className={`profile-pref-swatch${option.value === 'accent' ? ' profile-pref-swatch--same' : ''}${downbeatColor === option.value ? ' is-selected' : ''}`}
                style={{ '--swatch-color': option.css } as React.CSSProperties}
                onClick={() => {
                  if (option.value !== downbeatColor) {
                    void save({ concertDownbeatColor: option.value as DownbeatColor });
                  }
                }}
              />
            ))}
            <span className="profile-pref-current" aria-hidden="true">
              {t(`profile.prefs.colors.${downbeatColor}`)}
            </span>
          </div>
        </div>
        <div className="profile-pref-row">
          <div className="profile-pref-label" id="pref-tap-label">
            {t('profile.prefs.tapToTurn')}
            <span className="profile-settings-muted">{t('profile.prefs.tapToTurnHint')}</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="profile-pref-switch"
            checked={tapToNavigate}
            disabled={saving}
            aria-labelledby="pref-tap-label"
            onChange={(e) => { void save({ concertTapToNavigate: e.target.checked }); }}
          />
        </div>
        <div className="profile-pref-row">
          <div className="profile-pref-label" id="pref-nav-buttons-label">
            {t('profile.prefs.navButtons')}
            <span className="profile-settings-muted">{t('profile.prefs.navButtonsHint')}</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="profile-pref-switch"
            checked={showNavButtons}
            disabled={saving}
            aria-labelledby="pref-nav-buttons-label"
            onChange={(e) => { void save({ concertShowNavButtons: e.target.checked }); }}
          />
        </div>
      </div>
    </section>
  );
}
