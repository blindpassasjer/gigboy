import { Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, expect, it, vi } from 'vitest';
import { showRichText } from './showRichText';

let editor: Editor;
afterEach(() => editor.destroy());
const open = (content: string, onUpdate = vi.fn()) => { editor = new Editor({ extensions: [StarterKit], content, onUpdate }); return editor; };

it.each([
  ['<p>One</p><p>Two</p>', '<h2>New</h2><p>One</p><p>Two</p>'],
  ['<p>aa</p><p>aa</p>', '<p>aa</p><p>aa</p><p>aa</p>'],
  ['<p>aa</p><p>aa</p><p>aa</p>', '<p>aa</p>'],
  ['<ul><li><p>A</p></li></ul><p>x</p>', '<ul><li><p>A</p></li><li><p>B</p></li></ul><p>y</p>'],
  ['', '<p>Hi</p>'],
  ['<p>Hi</p>', '<p></p>'],
])('turns %s into %s', (from, to) => {
  const onUpdate = vi.fn();
  open(from, onUpdate);
  showRichText(editor, to);
  expect(editor.getHTML()).toBe(to);
  expect(onUpdate).not.toHaveBeenCalled();
});

it('leaves the cursor in the word being typed when text comes in above it', () => {
  open('<p>One</p><p>Two</p>');
  editor.commands.setTextSelection(8);
  showRichText(editor, '<p>Longer one</p><p>Two</p>');
  editor.commands.insertContent('|');
  expect(editor.getHTML()).toBe('<p>Longer one</p><p>Tw|o</p>');
});
