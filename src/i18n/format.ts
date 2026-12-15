import { getCurrentLanguage } from '.';

/**
 * The locale dates and times are formatted in. It follows the interface language, but keeps the
 * browser's regional variant when it is the same language (so English users still get en-GB or
 * en-US dates, Spanish users es-MX, and so on).
 */
export function dateLocale(): string {
  const language = getCurrentLanguage();
  const base = language === 'nb' ? /^(nb|no|nn)(-|$)/i : new RegExp(`^${language.split('-')[0]}(-|$)`, 'i');
  const browserLocales = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language];
  return browserLocales.find((locale) => base.test(locale)) ?? language;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** A cached `Intl.DateTimeFormat` in the current `dateLocale()`. Building one per call is slow. */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = dateLocale();
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' };
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'short' };

/** Short date and time, like `toLocaleString()` but in the interface language. */
export function formatDateTime(value: string | number | Date): string {
  return dateTimeFormat(DATE_TIME_OPTIONS).format(new Date(value));
}

/** Short date, like `toLocaleDateString()` but in the interface language. */
export function formatDate(value: string | number | Date, options: Intl.DateTimeFormatOptions = DATE_OPTIONS): string {
  return dateTimeFormat(options).format(new Date(value));
}
