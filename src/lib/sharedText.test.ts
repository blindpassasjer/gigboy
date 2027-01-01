import { describe, expect, it, vi } from 'vitest';
import { mergeRichText } from '../../server/lib/mergeRichText';
import { createSharedText } from './sharedText';

describe('mergeRichText', () => {
  const base = '<h2>Us</h2><p>One</p><p>Two</p>';

  it('keeps changes to different paragraphs from both', () => {
    expect(mergeRichText(base, '<h2>Us</h2><p>One!</p><p>Two</p>', '<h2>Us</h2><p>One</p><p>Two</p><p>Three</p>'))
      .toBe('<h2>Us</h2><p>One!</p><p>Two</p><p>Three</p>');
  });
  it('keeps both versions of a paragraph both changed', () => {
    expect(mergeRichText(base, '<h2>Us</h2><p>Mine</p><p>Two</p>', '<h2>Us</h2><p>Theirs</p><p>Two</p>'))
      .toBe('<h2>Us</h2><p>Theirs</p><p>Mine</p><p>Two</p>');
  });
  it('lets one person delete what the other left alone', () => {
    expect(mergeRichText(base, '<p>One</p><p>Two</p>', '<h2>Us</h2><p>One</p><p>2</p>')).toBe('<p>One</p><p>2</p>');
  });
  it('treats lists as one block, and does not mind the paragraphs the editor puts in them', () => {
    const list = '<ul><li>A</li><li>B</li></ul><p>x</p>';
    expect(mergeRichText(list, '<ul><li><p>A</p></li><li><p>B</p></li></ul><p>mine</p>', '<ul><li>A</li><li>C</li></ul><p>x</p>'))
      .toBe('<ul><li>A</li><li>C</li></ul><p>mine</p>');
  });
  it('puts a new last paragraph after the one the other person is rewriting', () => {
    expect(mergeRichText('<p>One</p>', '<p>One!</p>', '<p>One</p><p>New</p>')).toBe('<p>One!</p><p>New</p>');
  });
  it('starts from nothing', () => {
    expect(mergeRichText('', '<p>Mine</p>', '<p>Theirs</p>')).toBe('<p>Theirs</p><p>Mine</p>');
    expect(mergeRichText('<p></p>', '<p>Mine</p>', '')).toBe('<p>Mine</p>');
  });
});

describe('createSharedText', () => {
  it('shows a bandmate’s text without losing what was typed while saving', async () => {
    let answer!: (stored: string) => void;
    const show = vi.fn();
    const save = vi.fn<(text: string, base: string) => Promise<string | null>>(() => new Promise<string | null>((resolve) => { answer = resolve; }));
    const text = createSharedText({ base: '<p>a</p><p>b</p>', save, show });
    text.typed('<p>a1</p><p>b</p>');
    const saving = text.save();
    text.typed('<p>a12</p><p>b</p>');
    void text.save();
    answer('<p>a1</p><p>b theirs</p>');
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(show).toHaveBeenCalledWith('<p>a12</p><p>b theirs</p>');
    expect(save).toHaveBeenLastCalledWith('<p>a12</p><p>b theirs</p>', '<p>a1</p><p>b theirs</p>');
    answer('<p>a12</p><p>b theirs</p>');
    await saving;
  });
  it('keeps the text after a failed save, and sends it with the next', async () => {
    const save = vi.fn(async (): Promise<string | null> => null);
    const show = vi.fn();
    const text = createSharedText({ base: '<p>a</p>', save, show });
    text.typed('<p>b</p>');
    await text.save();
    await text.save();
    expect(save.mock.calls).toEqual([['<p>b</p>', '<p>a</p>'], ['<p>b</p>', '<p>a</p>']]);
    expect(show).not.toHaveBeenCalled();
  });
});
