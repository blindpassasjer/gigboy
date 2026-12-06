import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, getCurrentLanguage } from '../i18n';

/** Interface-language selector. The choice is persisted in localStorage by the i18n detector. */
export default function LanguagePicker() {
  const { t, i18n } = useTranslation();
  const current = getCurrentLanguage();

  return (
    <label className="form-field">
      <span>{t('language.label')}</span>
      <select
        value={current}
        onChange={(event) => { void i18n.changeLanguage(event.target.value); }}
      >
        {SUPPORTED_LANGUAGES.map((language) => (
          <option key={language.code} value={language.code} lang={language.code}>
            {language.label}
          </option>
        ))}
      </select>
    </label>
  );
}
