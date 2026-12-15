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
3. Translate the user guide: copy each file in `src/help/content/` to
   `src/help/content/<code>/` with the same file name and translate it. Keep the image names
   and `/help/...` links as they are; in-page links (`#...`) must point at the translated
   heading. A missing article falls back to English.
4. Run `npm test`. `src/i18n/i18n.test.tsx` checks that every English key is translated and
   that placeholders match, and `src/help/help.test.tsx` checks the guide translations.

Languages with more plural forms need them too: for example `es`, `it` and `pt-BR` have a
`_many` form next to `_one` and `_other`.

## Adding new text

All screens go through i18next. When you add text:

```tsx
import { useTranslation } from 'react-i18next';

export default function Example() {
  const { t } = useTranslation();
  return <button title={t('example.saveTitle')}>{t('common.save')}</button>;
}
```

Add the new keys to `en.json` (grouped by screen) and to every other locale file.

- Outside React components (and inside `useEffect`/`useCallback` bodies, to keep the hooks lint
  rule happy), use `i18n.t(...)` from `src/i18n`.
- Format dates with `formatDate`/`formatDateTime` from `src/i18n/format.ts`, so they follow the
  app language rather than the browser.
- The server answers in English. `src/i18n/serverErrors.ts` maps each server message to a key
  in the `serverErrors` section; when you add a server error, add its English text there too.
- Exported files (songbook README, press kit ZIP) are deliberately left in English.

## How the language is chosen

1. The language saved on the signed-in account (`users.language`, set from Profile → Language).
   It is applied on sign-in, so it follows the user across devices.
2. Otherwise the last choice in this browser (`localStorage` key `gigboy-language`).
3. Otherwise the browser's language, matched to the closest supported one
   (`pt` and `pt-PT` use `pt-BR`, `no` and `nn` use `nb`, `es-MX` uses `es`, `en-US` uses `en`).
4. Otherwise English.
