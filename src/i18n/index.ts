import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ptBR from './locales/pt-BR.json';

/**
 * UI languages. To add one: create `locales/<code>.json` with the same keys as
 * `en.json` (missing keys fall back to English), import it below and add it to
 * SUPPORTED_LANGUAGES. `label` is shown in the language picker in its own language.
 */
export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];

export const LANGUAGE_STORAGE_KEY = 'gigboy-language';

export const resources = {
  en: { translation: en },
  'pt-BR': { translation: ptBR },
} as const;

const isTest = import.meta.env.MODE === 'test';

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    // Tests assert on English copy, so never let the jsdom navigator pick a language.
    ...(isTest ? { lng: 'en' } : {}),
    fallbackLng: 'en',
    // Detected codes are matched to the closest supported one (en-US -> en, pt / pt-PT -> pt-BR).
    supportedLngs: SUPPORTED_LANGUAGES.map((language) => language.code),
    interpolation: { escapeValue: false },
    returnNull: false,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
    },
    react: { useSuspense: false },
  });

function syncDocumentLanguage(language: string) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
}

syncDocumentLanguage(i18n.resolvedLanguage ?? i18n.language ?? 'en');
i18n.on('languageChanged', syncDocumentLanguage);

/** The supported language code currently in use (falls back to English). */
export function getCurrentLanguage(): LanguageCode {
  const resolved = i18n.resolvedLanguage ?? i18n.language;
  return SUPPORTED_LANGUAGES.some((language) => language.code === resolved)
    ? (resolved as LanguageCode)
    : 'en';
}

export default i18n;
