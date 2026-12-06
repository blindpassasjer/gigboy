# Translating Gigboy

Gigboy's interface uses [i18next](https://www.i18next.com/) with
[react-i18next](https://react.i18next.com/). Song content (lyrics, chords, titles) is never
translated, only the app's own menus, buttons and messages.

## Where the strings live

- `src/i18n/locales/en.json` is the source of truth. Every key the app uses is here.
- `src/i18n/locales/<code>.json` holds one translation per language, with the same keys.
  A missing key falls back to English, so a partial translation still works.
- `src/i18n/index.ts` registers the languages and sets up detection.

## Adding a language

1. Copy `en.json` to `src/i18n/locales/<code>.json` (a BCP 47 code such as `de`, `es`, `pt-BR`)
   and translate the values. Keep the keys and any `{{placeholders}}` and `<strong>` tags as they are.
2. In `src/i18n/index.ts`, import the file, add it to `resources`, and add
   `{ code, label }` to `SUPPORTED_LANGUAGES`. Write `label` in the language itself (for example
   `Deutsch`).
3. Run `npm test`. `src/i18n/i18n.test.tsx` checks that every English key is translated and
   that placeholders match.

## Translating a screen that still shows English

Not every screen has been converted yet. To convert one:

```tsx
import { useTranslation } from 'react-i18next';

export default function Example() {
  const { t } = useTranslation();
  return <button title={t('example.saveTitle')}>{t('common.save')}</button>;
}
```

Add the new keys to `en.json` (grouped by screen) and to every other locale file.

## How the language is chosen

1. The language saved on the signed-in account (`users.language`, set from Profile → Language).
   It is applied on sign-in, so it follows the user across devices.
2. Otherwise the last choice in this browser (`localStorage` key `gigboy-language`).
3. Otherwise the browser's language, matched to the closest supported one
   (`pt` and `pt-PT` use `pt-BR`, `no` and `nn` use `nb`, `es-MX` uses `es`, `en-US` uses `en`).
4. Otherwise English.
