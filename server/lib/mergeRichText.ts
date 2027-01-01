/**
 * Brings two bandmates' changes to the same press kit text together, paragraph by paragraph.
 * Used by the server when saving and by the editor when it shows the result (src/lib/sharedText.ts),
 * so it must stay free of both Node and DOM.
 */

/** More paragraphs than this aren't compared: the work grows with their number squared. */
const MAX_BLOCKS = 2000;

const VOID_TAGS = new Set(['br', 'hr', 'img']);

/** The top-level blocks (paragraphs, headings, lists) of the editor's HTML. */
export function richTextBlocks(html: string): string[] {
  const trimmed = html.trim();
  // What the editor calls empty.
  if (!trimmed || trimmed === '<p></p>') return [];
  const blocks: string[] = [];
  let depth = 0;
  let start = 0;
  const push = (end: number) => {
    const block = trimmed.slice(start, end);
    if (block.trim()) blocks.push(block);
    start = end;
  };
  for (const tag of trimmed.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^<>]*>/gi)) {
    if (VOID_TAGS.has(tag[2].toLowerCase())) {
      if (depth === 0) push(tag.index + tag[0].length);
    } else if (!tag[1]) {
      if (depth === 0) push(tag.index);
      depth += 1;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth === 0) push(tag.index + tag[0].length);
    }
  }
  push(trimmed.length);
  return blocks;
}

/** The editor wraps list items in paragraphs and imported text may not; that is no change. */
const sameKey = (block: string) => block.replace(/<\/?p>/g, '').trim();

/** For each block of `a`, the place in `b` it is unchanged at, or -1 (longest common subsequence). */
function matches(a: string[], b: string[]): number[] {
  const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i][j] = a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const found = new Array<number>(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { found[i] = j; i += 1; j += 1; }
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i += 1;
    else j += 1;
  }
  return found;
}

interface Edits {
  /** What became of each block of the base: the block now in its place, or null when it was deleted. */
  at: (string | null)[];
  /** Blocks added before each block of the base, and (last) after all of them. */
  added: string[][];
}

/** How `base` was turned into `next`. Blocks rewritten side by side are paired up in order. */
function editsFrom(base: string[], next: string[]): Edits {
  const kept = matches(base.map(sameKey), next.map(sameKey));
  const edits: Edits = { at: base.map(() => null), added: Array.from({ length: base.length + 1 }, () => []) };
  let b = 0;
  let n = 0;
  for (let i = 0; i <= base.length; i += 1) {
    if (i < base.length && kept[i] < 0) continue;
    const end = i < base.length ? kept[i] : next.length;
    for (; b < i && n < end; b += 1, n += 1) edits.at[b] = next[n];
    edits.added[b].push(...next.slice(n, end));
    if (i < base.length) edits.at[i] = next[end];
    b = i + 1;
    n = end + 1;
  }
  return edits;
}

/**
 * `mine` and `theirs` both started from `base`. Changes to different paragraphs are both kept. When
 * both changed the same paragraph, both versions are kept, theirs first: nobody's writing is lost.
 * (Except in a text of thousands of paragraphs, where the last one to save wins.)
 */
export function mergeRichText(base: string, mine: string, theirs: string): string {
  const same = (a: string | null, b: string | null) => a === b || (a !== null && b !== null && sameKey(a) === sameKey(b));
  const was = richTextBlocks(base);
  const now = { mine: richTextBlocks(mine), theirs: richTextBlocks(theirs) };
  if (Math.max(was.length, now.mine.length, now.theirs.length) > MAX_BLOCKS) return mine;
  const equal = (a: string[], b: string[]) => a.length === b.length && a.every((block, i) => same(block, b[i]));
  if (equal(was, now.theirs) || equal(now.mine, now.theirs)) return mine;
  if (equal(was, now.mine)) return theirs;

  const my = editsFrom(was, now.mine);
  const their = editsFrom(was, now.theirs);
  const merged: (string | null)[] = [];
  for (let i = 0; i <= was.length; i += 1) {
    merged.push(...their.added[i], ...my.added[i].filter((block) => !their.added[i].some((other) => same(block, other))));
    if (i === was.length) break;
    if (same(my.at[i], was[i])) merged.push(their.at[i]);
    else if (same(their.at[i], was[i]) || same(my.at[i], their.at[i])) merged.push(my.at[i]);
    else merged.push(their.at[i], my.at[i]);
  }
  return merged.filter((block) => block !== null).join('');
}
