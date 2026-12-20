import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n, { LANGUAGE_STORAGE_KEY, SUPPORTED_LANGUAGES, normalizeDetectedLanguage } from '.';
import en from './locales/en.json';
import LanguagePicker from '../components/LanguagePicker';

type Tree = { [key: string]: string | Tree };

function flattenKeys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : flattenKeys(value, `${prefix}${key}.`));
}

function placeholders(text: string): string[] {
  return (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
}

describe('i18n', () => {
  beforeAll(async () => {
    // Non-English locales are lazy chunks; load them all up front for the key checks.
    await i18n.loadLanguages(SUPPORTED_LANGUAGES.map((language) => language.code));
  });

  afterEach(async () => {
    await i18n.changeLanguage('en');
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  });

  it('defaults to English in tests', () => {
    expect(i18n.t('notFound.title')).toBe('Page not found');
  });

  it.each(SUPPORTED_LANGUAGES.filter((language) => language.code !== 'en').map((language) => language.code))(
    '%s translates every English key with matching placeholders',
    (code) => {
      const bundle = i18n.getResourceBundle(code, 'translation') as Tree;
      const translatedKeys = new Set(flattenKeys(bundle));
      const englishKeys = flattenKeys(en as Tree);

      expect(englishKeys.filter((key) => !translatedKeys.has(key))).toEqual([]);
      for (const key of englishKeys) {
        const translated = i18n.getFixedT(code)(key);
        expect(placeholders(translated), key).toEqual(placeholders(i18n.getFixedT('en')(key)));
      }
    },
  );

  it.each([
    ['no', 'nb'], ['nb-NO', 'nb'], ['nn-NO', 'nb'], ['da-DK', 'da'], ['es-MX', 'es'],
    ['it-IT', 'it'], ['pt-PT', 'pt-BR'], ['en-GB', 'en'], ['fr-FR', 'en'],
  ])('resolves browser language %s to %s', async (detected, expected) => {
    await i18n.changeLanguage(normalizeDetectedLanguage(detected));
    expect(i18n.resolvedLanguage).toBe(expected);
  });

  it('switches language from the picker and remembers it', async () => {
    render(<LanguagePicker />);
    fireEvent.change(screen.getByLabelText('Interface language'), { target: { value: 'pt-BR' } });

    await waitFor(() => expect(i18n.resolvedLanguage).toBe('pt-BR'));
    expect(document.documentElement.lang).toBe('pt-BR');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt-BR');
    expect(await screen.findByLabelText('Idioma da interface')).toBeInTheDocument();
  });
});
