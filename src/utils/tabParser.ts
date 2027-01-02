/**
 * Utilities for parsing guitar tablature in ChordPro {start_of_tab}...{end_of_tab} blocks.
 * Supports standard 6-string guitar in standard E-A-D-G-B-e tuning.
 */

/** Standard tuning MIDI base notes, top-to-bottom (high-e first as written in tabs). */
const STRING_MIDI_BASE = [64, 59, 55, 50, 45, 40]; // e B G D A E

export interface TabNoteEvent {
  /**
   * Step index (0-based iteration count through the tab).
   * Each step represents one 16th-note slot regardless of how many
   * characters the step occupies (1 for single-digit frets, 2 for frets ≥ 10).
   * Used to compute the time offset: stepIndex × stepSeconds.
   */
  columnIndex: number;
  /** MIDI note numbers (one per string that has a note at this column). */
  notes: number[];
}

/**
 * Convert a string index + fret number to a MIDI note.
 * stringIndex 0 = high-e (MIDI 64), 5 = low-E (MIDI 40).
 */
export function fretToMidi(stringIndex: number, fret: number): number {
  if (stringIndex < 0 || stringIndex >= STRING_MIDI_BASE.length) return -1;
  return STRING_MIDI_BASE[stringIndex] + fret;
}

/**
 * Strip the string label prefix and all bar-separator | characters from a tab line.
 * Handles formats like "e|", "B |", "G:", "e", etc.
 * Bar separators (| within or at the end of the content) are removed so they
 * don't introduce phantom timing steps during MIDI parsing.
 */
export function stripStringLabel(line: string): string {
  return line.replace(/^[eEbBgGdDaA]\s*[|:]\s*/, '').replace(/\|/g, '');
}

/**
 * Parse an array of raw tab lines (the content between {start_of_tab} and {end_of_tab})
 * into a sequence of note events with column-based timing.
 *
 * Notes at the same column index play simultaneously.
 *
 * Multi-section tabs (groups of up to 6 string lines separated by blank lines within
 * the block) are parsed sequentially — each section's events are offset by the step
 * count of all preceding sections so they play in order.
 */
export function parseTabLines(tabLines: string[]): TabNoteEvent[] {
  // Split into sections at blank lines; each section holds up to 6 string lines.
  const sections: string[][] = [];
  let current: string[] = [];

  for (const rawLine of tabLines) {
    const line = rawLine.trimEnd();
    if (line.trim().length === 0) {
      if (current.length > 0) {
        sections.push(current);
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) sections.push(current);

  if (sections.length === 0) return [];

  const allEvents: TabNoteEvent[] = [];
  let stepOffset = 0;

  for (const section of sections) {
    const sectionLines = section.slice(0, 6);
    if (sectionLines.length === 0) continue;

    // stripStringLabel removes the string label and all | bar-separator characters
    const contents = sectionLines.map(stripStringLabel);
    const maxLen = Math.max(...contents.map(s => s.length));
    if (maxLen === 0) continue;

    const padded = contents.map(s => s.padEnd(maxLen, '-'));
    let col = 0;
    let stepIndex = 0;

    while (col < maxLen) {
      const notes: number[] = [];
      let advance = 1;

      for (let si = 0; si < padded.length; si++) {
        const ch = padded[si][col];
        if (/\d/.test(ch)) {
          // Check for two-digit fret number (e.g. 12, 15, 22)
          let fretStr = ch;
          if (col + 1 < maxLen && /\d/.test(padded[si][col + 1])) {
            fretStr += padded[si][col + 1];
            advance = Math.max(advance, 2);
          }
          const fret = parseInt(fretStr, 10);
          if (si < STRING_MIDI_BASE.length) {
            notes.push(fretToMidi(si, fret));
          }
        }
      }

      if (notes.length > 0) {
        // stepIndex (iteration count) keeps timing correct across two-digit frets.
        allEvents.push({ columnIndex: stepIndex + stepOffset, notes });
      }

      col += advance;
      stepIndex++;
    }

    stepOffset += stepIndex;
  }

  return allEvents;
}

const STRING_LABEL_RE = /^[eEbBgGdDaA]\s*[|:]/;

/**
 * Moves the frets of a tab by a number of semitones. When that would put a note below its open
 * string, the whole tab goes up by as many octaves as it takes: the same notes and fingering,
 * higher up the neck. Strings stay lined up when a fret gets a digit more or less.
 */
export function transposeTabLines(tabLines: string[], semitones: number): { lines: string[]; octaves: number } {
  if (semitones === 0) return { lines: tabLines, octaves: 0 };

  // Without any string names, every line is taken for a string; with them, the rest is remarks.
  const labelled = tabLines.some((line) => STRING_LABEL_RE.test(line));
  const isString = (line: string) => !labelled || STRING_LABEL_RE.test(line);
  const frets = tabLines.filter(isString).flatMap((line) => line.match(/\d+/g) ?? []).map(Number);
  const octaves = frets.length > 0 ? Math.max(0, Math.ceil(-(Math.min(...frets) + semitones) / 12)) : 0;
  const shift = semitones + octaves * 12;

  const lines: string[] = [];
  let section: string[] = [];
  const flush = () => {
    lines.push(...moveFrets(section, shift, isString));
    section = [];
  };
  for (const line of tabLines) {
    if (line.trim()) section.push(line);
    else {
      flush();
      lines.push(line);
    }
  }
  flush();
  return { lines, octaves };
}

/** Adds `shift` to every fret of strings written under each other. */
function moveFrets(section: string[], shift: number, isString: (line: string) => boolean): string[] {
  // One cell per column; a fret sits in its first column, and its other columns are empty.
  const cells = section.map((line) => [...line]);
  /** How many characters wider the frets that end in a column have become. */
  const grown = new Map<number, number>();
  const ends = section.map(() => new Map<number, number>());
  section.forEach((line, row) => {
    if (!isString(line)) return;
    for (const match of line.matchAll(/\d+/g)) {
      const [old] = match;
      const moved = String(Number(old) + shift);
      const end = match.index + old.length - 1;
      cells[row].fill('', match.index, end + 1);
      cells[row][match.index] = moved.padEnd(old.length, '-');
      const extra = Math.max(0, moved.length - old.length);
      ends[row].set(end, extra);
      if (extra > 0) grown.set(end, Math.max(grown.get(end) ?? 0, extra));
    }
  });

  for (const [column, extra] of grown) {
    // A wider fret takes the dash after it, which leaves the timing as written, or makes room
    // on every string when there's none to spare.
    const hasRoom = extra === 1 && section.every((line, row) => (
      !ends[row].get(column) || (line[column + 1] === '-' && !/\d/.test(line[column + 2] ?? ''))
    ));
    section.forEach((line, row) => {
      const own = ends[row].get(column) ?? 0;
      if (hasRoom) {
        if (own) cells[row][column + 1] = '';
      } else if (column < line.length) {
        cells[row][column] += (/\s/.test(line[column]) ? ' ' : '-').repeat(extra - own);
      }
    });
  }
  return cells.map((row) => row.join(''));
}

const TAB_START_RE = /^\{(?:start_of_tab|sot)\s*(?::[^}]*)?\}$/i;
const TAB_END_RE = /^\{(?:end_of_tab|eot)\}$/i;

/** Where the lines of each tab with something in it sit: from `start` up to `end`. */
function findTabBlocks(lines: string[]): { start: number; end: number }[] {
  const blocks: { start: number; end: number }[] = [];
  let start = -1;
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (TAB_START_RE.test(trimmed)) {
      start = i + 1;
    } else if (TAB_END_RE.test(trimmed)) {
      if (start !== -1 && i > start) blocks.push({ start, end: i });
      start = -1;
    }
  });
  return blocks;
}

/**
 * Extract all {start_of_tab}...{end_of_tab} blocks from a ChordPro string.
 * Returns an array of blocks, each block being an array of raw lines.
 */
export function extractTabBlocks(chordpro: string): string[][] {
  const lines = chordpro.split('\n');
  return findTabBlocks(lines).map(({ start, end }) => lines.slice(start, end));
}

/** Replaces the lines of the nth tab, counted as `extractTabBlocks` lists them. */
export function replaceNthTabBlock(chordpro: string, index: number, tabLines: string[]): string {
  const lines = chordpro.split('\n');
  const block = findTabBlocks(lines)[index];
  if (!block) return chordpro;
  return [...lines.slice(0, block.start), ...tabLines, ...lines.slice(block.end)].join('\n');
}
