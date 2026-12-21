import i18n from '.';
import en from './locales/en.json';

/**
 * The server answers with English `error` strings. This maps each known message (the English
 * values under `serverErrors` in en.json) back to its key, so the client can show it in the
 * user's language. Unknown messages are returned unchanged.
 */
const KEYS_BY_MESSAGE = new Map<string, string>(
  Object.entries(en.serverErrors as Record<string, string>)
    .filter(([, message]) => !message.includes('{{'))
    .map(([key, message]) => [message, key]),
);

const PATTERNS: Array<[RegExp, (match: RegExpExecArray) => string]> = [
  [/^File is too large\. Maximum size is (\d+)MB\.$/, (m) => i18n.t('serverErrors.fileTooLarge', { size: m[1] })],
  [
    /^Storage quota exceeded\. You've used ([\d.,]+) MB of your ([\d.,]+) MB limit\.$/,
    (m) => i18n.t('serverErrors.storageQuotaExceeded', { used: m[1], quota: m[2] }),
  ],
  [/^(.+) is already leading this setlist\.$/, (m) => i18n.t('serverErrors.setlistAlreadyLed', { name: m[1] })],
  [/^Request failed with status (\d+)$/, (m) => i18n.t('serverErrors.requestFailed', { status: m[1] })],
  [/^Name must be 1–(\d+) characters\.$/, (m) => i18n.t('serverErrors.passkeyNameLength', { max: m[1] })],
];

export function translateServerError(message: string): string {
  const key = KEYS_BY_MESSAGE.get(message);
  if (key) return i18n.t(`serverErrors.${key}`);
  for (const [pattern, translate] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) return translate(match);
  }
  return message;
}
