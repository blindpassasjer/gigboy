import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, getCurrentLanguage } from '../i18n';

interface Props {
  /** Called with the new code instead of switching directly, e.g. to also save it to the account. */
  onChange?: (language: string) => void;
}

/** Interface-language selector. The choice is always kept in localStorage by the i18n detector. */
export default function LanguagePicker({ onChange }: Props = {}) {
  const { t, i18n } = useTranslation();
  const current = getCurrentLanguage();

  return (
    <label className="form-field">
      <span>{t('language.label')}</span>
      <select
        value={current}
        onChange={(event) => {
          const next = event.target.value;
          if (onChange) onChange(next);
          else void i18n.changeLanguage(next);
        }}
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
