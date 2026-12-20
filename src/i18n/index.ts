import i18n, { type BackendModule, type ResourceKey } from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';

/**
 * UI languages. To add one: create `locales/<code>.json` with the same keys as
 * `en.json` (missing keys fall back to English) and add it to SUPPORTED_LANGUAGES.
 * English ships in the main bundle as the fallback; every other language is its own
 * chunk, fetched only when it is picked or detected. `label` is shown in the language picker in its own language.
 */
export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'nb', label: 'Norsk (bokmål)' },
  { code: 'da', label: 'Dansk' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];

export const LANGUAGE_STORAGE_KEY = 'gigboy-language';

export const resources = {
  en: { translation: en },
} as const;

// Each non-English locale becomes a separate lazily loaded chunk (~80 kB each), so the
// first page load only carries the language actually in use.
const localeLoaders = import.meta.glob<ResourceKey>(['./locales/*.json', '!./locales/en.json'], { import: 'default' });

const lazyLocaleBackend: BackendModule = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    const load = localeLoaders[`./locales/${language}.json`];
    if (!load) {
      callback(null, {});
      return;
    }
    load().then((bundle) => callback(null, bundle), (error: unknown) => callback(error as Error, false));
  },
};

/** Browsers report Norwegian as no, nb or nn; all of them get the Bokmål translation. */
export function normalizeDetectedLanguage(code: string): string {
  return /^(no|nn)(-|$)/i.test(code) ? 'nb' : code;
}

const isTest = import.meta.env.MODE === 'test';

/** Resolves once the detected language's translations are loaded; render the app after it. */
export const i18nReady = i18n
  .use(lazyLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    // English is bundled above; the backend fills in whichever other language is needed.
    partialBundledLanguages: true,
    // Tests assert on English copy, so never let the jsdom navigator pick a language.
    ...(isTest ? { lng: 'en' } : {}),
    fallbackLng: 'en',
    // Detected codes are matched to the closest supported one (en-US -> en, pt / pt-PT -> pt-BR, es-MX -> es).
    supportedLngs: SUPPORTED_LANGUAGES.map((language) => language.code),
    interpolation: { escapeValue: false },
    returnNull: false,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
      convertDetectedLanguage: normalizeDetectedLanguage,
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
