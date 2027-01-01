import type { Editor } from '@tiptap/react';
import { createNodeFromContent } from '@tiptap/react';
import type { Node } from '@tiptap/pm/model';

/** Puts `html` in the editor by replacing only the part that differs, so the cursor stays where someone is typing. */
export function showRichText(editor: Editor, html: string): void {
  const before = editor.state.doc;
  const after = createNodeFromContent(html, editor.schema, { slice: false }) as Node;
  const start = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (start === null || end === null) return;
  // Repeated text can make the two ends cross; push them back out by as much.
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const { tr } = editor.state;
  tr.replace(start, end.a + overlap, after.slice(start, end.b + overlap));
  // Not something the person did: no save of its own, and nothing for Undo to take back.
  editor.view.dispatch(tr.setMeta('preventUpdate', true).setMeta('addToHistory', false));
}
