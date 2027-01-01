import i18n from '../i18n';
/**
 * Utility functions for parsing and converting different chord formats
 * Supports ChordPro, plain text with chords, and other common formats
 */

import { CHORD_SOURCE, CHORD_TOKEN_RE, CHORD_SCAN_RE, normalizeChordSymbols } from './chordGrammar';

export interface ParsedSong {
  title?: string;
  artist?: string;
  /** Who wrote the music (ChordPro {composer}). */
  composer?: string;
  /** Who wrote the lyrics (ChordPro {lyricist}). */
  lyricist?: string;
  key?: string;
  capo?: number;
  tempo?: number;
  chordpro: string;
}

export interface ParsedImportResult extends ParsedSong {
  warnings: string[];
  detectedSource?: string;
}

// Matches a properly formed inline chord marker [G], [Am7], [C#m/G], etc. (not section labels)
const INLINE_CHORD_MARKER_RE = new RegExp(`\\[${CHORD_SOURCE}\\]`);
const CHORD_ROW_SEPARATOR_RE = /^(?:\||\/)+$/;
const TAB_LINE_RE = /^(?:[A-Ga-gEeBb]|[Dd])\|[-0-9hHpPbBrRsSxX~vV/\\()[\]{}*|:.\s]+$/;
const SOURCE_BOILERPLATE_RE = /^(?:ultimate\s+guitar|chordify|songsterr|songselect|guitartuna|la\s*cuerda|lacuerda(?:\.net)?|cifra\s*club|cifraclub)\b/i;

const SOURCE_MATCHERS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Ultimate Guitar', pattern: /(?:ultimate\s+guitar|\[ch\]|\[tab\])/i },
  { label: 'Chordify', pattern: /(?:^|\n)\|\s*[A-G][^\n]*\|/i },
  { label: 'Songsterr', pattern: /(?:songsterr|songsteer|^(?:e|B|G|D|A|E)\|[-0-9hHpPbBrRsSxX~vV/\\()[\]{}*|:.\s]+)/im },
  { label: 'GuitarTuna', pattern: /(?:guitartuna|\bkey\s+[A-G][#b]?(?:m|maj|min|sus|dim|aug|add)?\d*\b.*\bcapo\s+\d+)/i },
  { label: 'OnSong', pattern: /(?:^|\n)\s*(?:flow|onsong)\s*:/i },
  { label: 'CCLI SongSelect', pattern: /(?:songselect|ccli\s+song\s*#)/i },
  { label: 'LaCuerda', pattern: /(?:la\s*cuerda|lacuerda(?:\.net)?|\btono\s*:|\bestribillo\b)/i },
  { label: 'Cifra Club', pattern: /(?:cifra\s*club|cifraclub|\btom\s*:|capotraste\s+na)/i },
];

function detectLikelySource(text: string): string | undefined {
  for (const matcher of SOURCE_MATCHERS) {
    if (matcher.pattern.test(text)) {
      return matcher.label;
    }
  }
  return undefined;
}

// Section label → ChordPro section type mapping (verse / chorus / bridge / null=generic)
const SECTION_TYPE_MAP: Array<[RegExp, string | null]> = [
  [/^(verse|vers|verso|estrofa|copla|strophe|stanza|couplet|parte|parte\s+\d+|primeira\s+parte|segunda\s+parte)(\s+\d+)?$/i, 'verse'],
  [/^(chorus|coro|refreng|omkved|omkvæd|refrain|refrán|refr[oã]o|estribillo)(\s+\d+)?$/i, 'chorus'],
  [/^pre[ -.]?(chorus|coro|refr[oã]o|estribillo)(\s+\d+)?$/i, 'chorus'],
  [/^post[ -.]?(chorus|coro|refr[oã]o|estribillo)(\s+\d+)?$/i, 'chorus'],
  [/^(bridge|ponte|puente|middle[- ]?8?)(\s+\d+)?$/i, 'bridge'],
  [/^(hook)(\s+\d+)?$/i, 'chorus'],
  [/^(intro|outro|solo|interlude|interludio|mellomspill|mellemspil|coda|tag|instrumental|breakdown)(\s+\d+)?$/i, null],
];

function getSectionType(label: string): string | null | undefined {
  const name = label.replace(/\s*\(\s*[x×]\s*\d+\s*\)$/i, '').trim();
  for (const [re, type] of SECTION_TYPE_MAP) {
    if (re.test(name)) return type;
  }
  return undefined; // unknown — not a recognised section
}

// Returns the section label string if the line is a section marker, otherwise null.
// Handles: [Verse 1], [Chorus], [Estribillo], Estribillo:, Verso:, Verse 1
function parseSectionMarker(line: string): string | null {
  const trimmed = line.trim();

  // Square-bracket format: [Verse 1], [Chorus], [Bridge], [Estribillo]
  // Must have 2+ chars inside brackets and must NOT be a valid chord token.
  // A repeat count may follow it: [Bridge] (x2) → "Bridge (x2)".
  const bracketMatch = trimmed.match(/^\[([^\]]{2,50})\](?:\s*(\(\s*[x×]\s*\d+\s*\)|[x×]\s*\d+))?$/i);
  if (bracketMatch) {
    const label = bracketMatch[1].trim();
    const repeat = bracketMatch[2]?.replace(/\s+/g, '');
    if (!CHORD_TOKEN_RE.test(label) && getSectionType(label) !== undefined) {
      return repeat ? `${label} ${repeat}` : label;
    }
  }

  // Colon-suffix format: Estribillo:, Verso:, Bridge: (only for recognised keywords)
  const colonMatch = trimmed.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 -]{1,30}):$/);
  if (colonMatch) {
    const label = colonMatch[1].trim();
    if (getSectionType(label) !== undefined) return label;
  }

  if (getSectionType(trimmed) !== undefined) {
    return trimmed;
  }

  return null;
}

// Returns true if the line is a section marker (used to guard title/artist detection)
function looksLikeSectionMarker(line: string): boolean {
  return parseSectionMarker(line) !== null;
}

// Convert Ultimate Guitar [tab]...[/tab] blocks to ChordPro {start_of_tab}...{end_of_tab}.
// Handles both block form ([tab] on its own line) and inline form ([tab]content[/tab]).
function convertUGTabBlocks(text: string): string {
  // First handle the inline/single-line case: [tab]content[/tab] on one line
  text = text.replace(/\[tab\]([\s\S]*?)\[\/tab\]/gi, (_, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return '';
    return `{start_of_tab}\n${trimmed}\n{end_of_tab}`;
  });
  return text;
}

function normalizeLabeledMetadataLine(line: string): string {
  return line
    .replace(/^(tom|tono)\s*:/i, 'Key:')
    .replace(/^artist\s*:/i, 'Artist:')
    .replace(/^artista\s*:/i, 'Artist:')
    .replace(/^autor\s*:/i, 'Author:')
    .replace(/^tempo\s*:/i, 'Tempo:')
    .replace(/^bpm\s*:/i, 'Tempo:')
    .replace(/^capotraste\s*:/i, 'Capo:')
    .replace(/^capotraste\s+na\s+/i, 'Capo ')
    .replace(/^capo\s+en\s+/i, 'Capo ');
}

// Pre-process common site-specific paste markup before parsing.
const UG_CHORD_TAG_RE = /\[ch\]([^[]*?)\[\/ch\]/gi;

/** A line of guitar tablature staff, like `e|--3--|` or `B|-----0-----`. */
function hasTabStaff(text: string): boolean {
  return /^\s*[A-Ga-g][#b]?\s*\|/m.test(text) || /-{4,}/.test(text.replace(UG_CHORD_TAG_RE, ''));
}

/**
 * UG wraps each chord-row + lyric-line pair in `[tab]…[/tab]` too, not just tablature. Such a
 * block (chords, no staff lines) is unwrapped so its rows merge like any chords-over-lyrics text.
 */
function unwrapUGChordLyricBlocks(text: string): string {
  return text.replace(/\[tab\]([\s\S]*?)\[\/tab\]/gi, (block, content: string) =>
    /\[ch\]/i.test(content) && !hasTabStaff(content) ? content : block,
  );
}

/**
 * A UG line holding only chords (`[ch]Em[/ch]   [ch]G[/ch]`) becomes plain chord names. UG lines
 * them up with the tags taking no width, so dropping the tags keeps each chord above its syllable.
 */
function plainUGChordRows(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (!/\[ch\]/i.test(line)) return line;
      const rest = line.replace(UG_CHORD_TAG_RE, '');
      return /^[\s|x×\d()]*$/i.test(rest) ? line.replace(UG_CHORD_TAG_RE, (_, chord: string) => chord) : line;
    })
    .join('\n');
}

/**
 * Scandinavian/German chord names write B natural as H (`Hm`, `H7`, `G/H`). The rest of the app
 * only knows A–G, so H becomes B. A plain `B` is left alone: these sheets use it for B natural too
 * (`Hm7` next to `G/B`), not for B♭ as classical H notation would.
 */
function hChordToB(token: string): string {
  const converted = token.replace(/^H/, 'B').replace(/\/H$/, '/B');
  return converted !== token && CHORD_TOKEN_RE.test(converted) ? converted : token;
}

function hChordRowToB(line: string): string {
  return line.replace(/[^\s|]+/g, hChordToB);
}

/**
 * Converts H chords to B. Inside UG's `[ch]…[/ch]` tags always (the tag says it's a chord). In
 * plain chord rows only once some row mixes an H chord with ordinary ones, so a lyric line like
 * "Hm, hm" in a song without H chords is never touched.
 */
function convertHNotation(text: string): string {
  text = text.replace(UG_CHORD_TAG_RE, (_, chord: string) => `[ch]${hChordToB(chord.trim())}[/ch]`);

  const lines = text.split('\n');
  const usesHNotation = lines.some((line) => {
    const converted = hChordRowToB(line);
    if (converted === line || !lineLooksLikeChordRow(converted)) return false;
    return line.split(/[\s|]+/).some((token) => CHORD_TOKEN_RE.test(token));
  });
  if (!usesHNotation) return text;

  return lines
    .map((line) => {
      const converted = hChordRowToB(line);
      return converted !== line && lineLooksLikeChordRow(converted) ? converted : line;
    })
    .join('\n');
}

function preprocessSongText(text: string): string {
  text = convertHNotation(text.replace(/\r\n?/g, '\n'));
  text = plainUGChordRows(unwrapUGChordLyricBlocks(text));
  // UG inline chord tags: [ch]G[/ch] → [G]
  text = text.replace(UG_CHORD_TAG_RE, (_, chord) => `[${chord.trim()}]`);
  // UG tab wrappers: [tab] ... [/tab] → ChordPro {start_of_tab} ... {end_of_tab}
  text = convertUGTabBlocks(text);
  // Some sites paste inline metadata in localized labels we can normalize up front.
  text = text
    .split('\n')
    .map((line) => normalizeLabeledMetadataLine(line.trimEnd()))
    .join('\n');
  return text;
}

// Strip repeat annotations (x2, (x2), ×2) that UG appends to chord lines.
function stripRepeatAnnotations(line: string): string {
  return line.replace(/\(?\s*[x×]\s*\d+\s*\)?/gi, '').trim();
}

function normalizeLineEndings(input: string): string {
  return input.replace(/\r\n?/g, '\n');
}

// Spanish/Latin solfège chords as written on LaCuerda: DO RE MI FA SOL LA SI, with
// optional #/b, quality, number and a trailing "*" (variant marker). Uppercase only,
// so lowercase lyrics ("la", "si", "mi") are never mistaken for chords.
const SOLFEGE_ROOTS: Record<string, string> = { DO: 'C', RE: 'D', MI: 'E', FA: 'F', SOL: 'G', LA: 'A', SI: 'B' };
const SOLFEGE_ITEM = '(?:SOL|DO|RE|MI|FA|LA|SI)(?:#|b)?(?:m|maj|min|sus|dim|aug|add)?\\d*\\*?';
const SOLFEGE_ITEM_RE = new RegExp(`^(SOL|DO|RE|MI|FA|LA|SI)(#|b)?(m|maj|min|sus|dim|aug|add)?(\\d*)\\*?$`);
// One chord cell: items joined by "·" (quick changes), optionally followed by a
// parenthetical — either an alternate chord "LA(LA7)" or a bass note annotation
// "MIm(VI-0·2·3 V-0)" which we drop.
const SOLFEGE_GROUP_RE = new RegExp(
  `(?<![A-Za-zÀ-ÿ0-9])${SOLFEGE_ITEM}(?:·${SOLFEGE_ITEM})*(?:\\([^)]*\\))?(?![A-Za-zÀ-ÿ])`,
  'g',
);

function solfegeToChord(item: string): string | null {
  const m = item.trim().match(SOLFEGE_ITEM_RE);
  if (!m) return null;
  const [, root, accidental = '', quality = '', digits] = m;
  // Bare "4" (RE4) means suspended fourth.
  const suffix = !quality && digits === '4' ? 'sus4' : `${quality}${digits}`;
  return `${SOLFEGE_ROOTS[root]}${accidental}${suffix}`;
}

function solfegeChordsInGroup(group: string): string[] {
  const parenAt = group.indexOf('(');
  const main = parenAt === -1 ? group : group.slice(0, parenAt);
  const chords = main.split('·').map(solfegeToChord).filter((c): c is string => c !== null);
  if (parenAt !== -1) {
    const alt = group.slice(parenAt + 1, group.lastIndexOf(')'));
    const altChords = alt.split('·').map(solfegeToChord);
    if (altChords.length > 0 && altChords.every((c) => c !== null)) {
      chords.push(...(altChords as string[]));
    }
  }
  return chords;
}

// Returns chord positions if the whole line is a row of solfège chords, else null.
function parseSolfegeRow(line: string): Array<{ chord: string; index: number; end: number }> | null {
  const cleaned = stripRepeatAnnotations(line);
  const tokens: Array<{ chord: string; index: number; end: number }> = [];
  for (const match of cleaned.matchAll(SOLFEGE_GROUP_RE)) {
    const index = match.index ?? 0;
    const end = index + match[0].length;
    for (const chord of solfegeChordsInGroup(match[0])) tokens.push({ chord, index, end });
  }
  if (tokens.length === 0) return null;
  const rest = cleaned.replace(SOLFEGE_GROUP_RE, '').replace(/[\s|/]+/g, '');
  return rest === '' ? tokens : null;
}

function tokenizeWithIndexes(line: string): Array<{ chord: string; index: number; end: number }> {
  const solfege = parseSolfegeRow(line);
  if (solfege) return solfege;
  const tokens: Array<{ chord: string; index: number; end: number }> = [];
  const matches = line.matchAll(CHORD_SCAN_RE);
  for (const match of matches) {
    const raw = match[0];
    const index = match.index ?? 0;
    const end = index + raw.length;
    if (CHORD_TOKEN_RE.test(raw)) {
      tokens.push({ chord: normalizeChord(raw), index, end });
    }
  }
  return tokens;
}

// "Intro: SOL·RE4·DO9" → { label: 'Intro', row: 'SOL·RE4·DO9' } when the rest is a chord row.
function parseLabeledChordRow(line: string): { label: string; row: string } | null {
  const m = line.trim().match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 -]{1,30}):\s+(.+)$/);
  if (!m || getSectionType(m[1].trim()) === undefined || !lineLooksLikeChordRow(m[2])) return null;
  return { label: m[1].trim(), row: m[2] };
}

function lineLooksLikeChordRow(line: string): boolean {
  if (parseSolfegeRow(line)) return true;
  // Strip repeat markers (x2, ×2) before checking — UG appends these to chord lines.
  const trimmed = stripRepeatAnnotations(line).trim();
  if (!trimmed) return false;
  // Bars may sit right against the chords (`Em D|Am Em`), so they split tokens too.
  const tokens = trimmed.replace(/\|/g, ' | ').split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  const chordTokens = tokens.filter((token) => CHORD_TOKEN_RE.test(token)).length;
  const separatorTokens = tokens.filter((token) => CHORD_ROW_SEPARATOR_RE.test(token)).length;
  return chordTokens > 0 && (chordTokens + separatorTokens) / tokens.length >= 0.8;
}

/**
 * A row of chords with no lyrics under it (an intro, a riff): `[Em] [D] | [Am] [Em] (x4)`. Bar
 * lines and repeat counts are kept, since they tell the player how the chords fall.
 */
function chordOnlyRow(chordRow: string, tokens: Array<{ chord: string; index: number }>): string {
  const bars = [...chordRow.matchAll(/\|/g)].map((m) => ({ text: '|', index: m.index ?? 0 }));
  const repeats = [...chordRow.matchAll(/\(\s*[x×]\s*\d+\s*\)|[x×]\s*\d+/gi)]
    .map((m) => ({ text: m[0].replace(/\s+/g, ''), index: m.index ?? 0 }));
  return [...tokens.map((t) => ({ text: `[${t.chord}]`, index: t.index })), ...bars, ...repeats]
    .sort((a, b) => a.index - b.index)
    .map((item) => item.text)
    .join(' ');
}

function mergeChordRowWithLyrics(chordRow: string, lyricRow: string): string {
  const tokens = tokenizeWithIndexes(chordRow).sort((a, b) => a.index - b.index);
  if (tokens.length === 0) return lyricRow;

  if (!lyricRow.trim()) return chordOnlyRow(chordRow, tokens);

  let out = '';
  let cursor = 0;
  for (const token of tokens) {
    const insertionPoint = Math.max(0, Math.min(token.index, lyricRow.length));
    if (insertionPoint > cursor) {
      out += lyricRow.slice(cursor, insertionPoint);
      cursor = insertionPoint;
    }
    out += `[${token.chord}]`;
  }
  out += lyricRow.slice(cursor);
  return out.trimEnd();
}

function looksLikeTabLine(line: string): boolean {
  return TAB_LINE_RE.test(line.trim());
}

function extractChordValue(input: string): string | undefined {
  const match = input.match(new RegExp(CHORD_SOURCE));
  return match ? normalizeChordSymbols(match[0]) : undefined;
}

function extractFirstInteger(input: string): number | undefined {
  const match = input.match(/(\d{1,3})/);
  return match ? Number.parseInt(match[1], 10) : undefined;
}

function parseMetadataLine(line: string): Partial<ParsedSong> | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const artistMatch = trimmed.match(/^artist\s*:\s*(.+)$/i);
  if (artistMatch) {
    return { artist: artistMatch[1].trim() };
  }

  // A songwriter credit with no split means the same people wrote music and lyrics.
  const writerMatch = trimmed.match(/^(?:author|authors|writer|writers|songwriter|songwriters|written\s+by|words\s+(?:and|&)\s+music(?:\s+by)?)\s*:\s*(.+)$/i);
  if (writerMatch) {
    const name = writerMatch[1].trim();
    return { composer: name, lyricist: name };
  }

  const composerMatch = trimmed.match(/^(?:composer|composers|music(?:\s+by)?)\s*:\s*(.+)$/i);
  if (composerMatch) {
    return { composer: composerMatch[1].trim() };
  }

  const lyricistMatch = trimmed.match(/^(?:lyricist|lyricists|lyrics\s+by|words(?:\s+by)?)\s*:\s*(.+)$/i);
  if (lyricistMatch) {
    return { lyricist: lyricistMatch[1].trim() };
  }

  const keyMatch = trimmed.match(/^(?:key|original\s+key|tonality|tone)\s*:?\s*(.+)$/i);
  if (keyMatch) {
    const key = extractChordValue(keyMatch[1]);
    return key ? { key } : null;
  }

  const capoMatch = trimmed.match(/^(?:capo|capotraste)\b\s*:?\s*(.*)$/i);
  if (capoMatch) {
    const capo = extractFirstInteger(capoMatch[1]);
    return typeof capo === 'number' ? { capo } : null;
  }

  const tempoMatch = trimmed.match(/^(?:tempo|bpm)\s*:?\s*(.+)$/i);
  if (tempoMatch) {
    const tempo = extractFirstInteger(tempoMatch[1]);
    return typeof tempo === 'number' ? { tempo } : null;
  }

  return null;
}

function isMetadataNoise(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return SOURCE_BOILERPLATE_RE.test(trimmed)
    || /^ccli\s+song\s*#/i.test(trimmed)
    || /^copyright\b/i.test(trimmed)
    || /^transpos(e|ition)\b/i.test(trimmed)
    || /^tuning\b/i.test(trimmed)
    // OnSong metadata directives we don't model (Flow = section order, Time = time signature).
    || /^(?:flow|time|duration|number|book|midi|topic|ccli|copyright|restrictions)\s*:/i.test(trimmed);
}

const PAREN_CHORD_RE = new RegExp(`\\((${CHORD_SOURCE})\\)`, 'g');

function lineStartsContent(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('{')
    || looksLikeSectionMarker(trimmed)
    || looksLikeTabLine(trimmed)
    || lineLooksLikeChordRow(trimmed)
    || parseLabeledChordRow(trimmed) !== null
    || INLINE_CHORD_MARKER_RE.test(trimmed);
}

// Pulls labeled metadata (Artist:, Key:, Capo:, ...) out of the lines before the first
// chord/section/tab content. Title and artist are never guessed from plain lines: those
// stay in the body, since guessing from unlabeled text is wrong too often.
function parseLeadingMetadata(lines: string[]): {
  artist?: string;
  composer?: string;
  lyricist?: string;
  key?: string;
  capo?: number;
  tempo?: number;
  content: string[];
} {
  let artist: string | undefined;
  let composer: string | undefined;
  let lyricist: string | undefined;
  let key: string | undefined;
  let capo: number | undefined;
  let tempo: number | undefined;
  const kept: string[] = [];

  let i = 0;
  for (; i < lines.length; i += 1) {
    const current = lines[i]?.trim() ?? '';
    if (lineStartsContent(current)) break;
    if (!current) {
      kept.push(lines[i]);
      continue;
    }
    if (isMetadataNoise(current)) continue;
    const parsedMetadata = parseMetadataLine(current);
    if (parsedMetadata) {
      artist = parsedMetadata.artist ?? artist;
      composer = parsedMetadata.composer ?? composer;
      lyricist = parsedMetadata.lyricist ?? lyricist;
      key = parsedMetadata.key ?? key;
      capo = parsedMetadata.capo ?? capo;
      tempo = parsedMetadata.tempo ?? tempo;
      continue;
    }
    kept.push(lines[i]);
  }

  return { artist, composer, lyricist, key, capo, tempo, content: [...kept, ...lines.slice(i)] };
}

/**
 * Parse pasted lyrics/chords and convert into editable ChordPro.
 * Supports:
 * - Existing ChordPro
 * - Inline [Chord]lyrics
 * - Chord-row above lyric-row formats
 * - Ultimate Guitar: [ch]Chord[/ch] tags, [tab] blocks, [Verse 1] / [Chorus] section labels
 * - cuerdas.net: [Estribillo] / Estribillo: section labels, (Chord)lyrics inline format
 */
export function parsePastedSong(text: string): ParsedImportResult {
  const normalized = normalizeLineEndings(text).trim();
  if (!normalized) {
    return { chordpro: '', warnings: [] };
  }

  const detectedSource = detectLikelySource(normalized);

  // Step 1: strip site-specific markup (UG [ch]/[tab] tags, etc.)
  const input = preprocessSongText(normalized);

  const warnings: string[] = [];

  // Detect existing ChordPro: directive syntax OR properly formed inline chord markers.
  // Use INLINE_CHORD_MARKER_RE instead of /\[[A-G]/i to avoid false matches on
  // section labels like [Chorus] or [Bridge] that start with a letter in A–G.
  const hasChordProMarkers = /\{\s*[a-z_]+\s*:/.test(input);

  const lines = input.split('\n');
  const meta = parseLeadingMetadata(lines);
  const content = meta.content;

  if (hasChordProMarkers) {
    const parsed = parseChordPro(input);
    return {
      ...parsed,
      artist: parsed.artist ?? meta.artist,
      composer: parsed.composer ?? meta.composer,
      lyricist: parsed.lyricist ?? meta.lyricist,
      key: parsed.key ?? meta.key,
      capo: parsed.capo ?? meta.capo,
      tempo: parsed.tempo ?? meta.tempo,
      warnings,
      detectedSource,
    };
  }

  const out: string[] = [];
  let openSection: string | null = null; // currently open verse/chorus/bridge type
  // Inside a tab block that preprocessing already made from UG's [tab]…[/tab]: copy it as-is,
  // so its staff lines aren't wrapped in a second tab block.
  let inExplicitTab = false;

  for (let i = 0; i < content.length; i += 1) {
    const current = content[i] ?? '';
    const next = i + 1 < content.length ? content[i + 1] ?? '' : '';

    const directive = current.trim();
    if (directive === '{start_of_tab}') inExplicitTab = true;
    if (inExplicitTab) {
      out.push(current.trimEnd());
      if (directive === '{end_of_tab}') inExplicitTab = false;
      continue;
    }

    // Section marker: [Verse 1], [Chorus], Estribillo:, etc.
    const sectionLabel = parseSectionMarker(current);
    if (sectionLabel !== null) {
      if (openSection) {
        out.push(`{end_of_${openSection}}`);
        out.push('');
        openSection = null;
      }
      const sectionType = getSectionType(sectionLabel);
      if (sectionType) {
        openSection = sectionType;
        out.push(`{start_of_${sectionType}: ${sectionLabel}}`);
      } else {
        // Intro, Outro, Solo, etc. — use a comment label
        out.push(`{comment: ${sectionLabel}}`);
      }
      continue;
    }

    const labeledRow = parseLabeledChordRow(current);
    if (labeledRow) {
      if (openSection) {
        out.push(`{end_of_${openSection}}`);
        out.push('');
        openSection = null;
      }
      out.push(`{comment: ${labeledRow.label}}`);
      out.push(mergeChordRowWithLyrics(labeledRow.row, ''));
      continue;
    }

    if (looksLikeTabLine(current)) {
      const tabBlock: string[] = [];
      while (i < content.length && looksLikeTabLine(content[i] ?? '')) {
        tabBlock.push((content[i] ?? '').trimEnd());
        i += 1;
      }
      i -= 1;
      if (tabBlock.length > 0) {
        out.push('{start_of_tab}');
        out.push(...tabBlock);
        out.push('{end_of_tab}');
      }
      continue;
    }

    if (lineLooksLikeChordRow(current)) {
      if (looksLikeTabLine(next)) {
        // Chord annotation sits directly above a tab string line — output the
        // chords alone and leave the tab line to be picked up as a tab block.
        const chordsOnly = mergeChordRowWithLyrics(current, '');
        if (chordsOnly.trim()) out.push(chordsOnly);
      } else {
        // Only pair with the next line when it is actually lyrics — not another chord row,
        // a section label, a labeled row, tab, or a directive.
        const nextIsLyrics = next.trim() !== '' && !lineStartsContent(next);
        const merged = mergeChordRowWithLyrics(current, nextIsLyrics ? next : '');
        if (merged.trim()) {
          out.push(merged);
        }
        if (nextIsLyrics) {
          i += 1;
        }
      }
      continue;
    }

    // Convert inline (G)Lyrics → [G]Lyrics (cuerdas.net and similar sites).
    const convertedInline = current.replace(PAREN_CHORD_RE, (_, chord: string) => `[${normalizeChordSymbols(chord)}]`);
    out.push(convertedInline);
  }

  if (openSection) {
    out.push(`{end_of_${openSection}}`);
  }

  const chordproBody = out.join('\n').trim();
  if (!INLINE_CHORD_MARKER_RE.test(chordproBody)) {
    warnings.push(i18n.t('importErrors.noClearChordTokensWereDetected'));
  }

  const withDirectives = [
    meta.artist ? `{artist: ${meta.artist}}` : '',
    meta.composer ? `{composer: ${meta.composer}}` : '',
    meta.lyricist ? `{lyricist: ${meta.lyricist}}` : '',
    meta.key ? `{key: ${meta.key}}` : '',
    typeof meta.capo === 'number' ? `{capo: ${meta.capo}}` : '',
    typeof meta.tempo === 'number' ? `{tempo: ${meta.tempo}}` : '',
    chordproBody,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    artist: meta.artist,
    composer: meta.composer,
    lyricist: meta.lyricist,
    key: meta.key,
    capo: meta.capo,
    tempo: meta.tempo,
    chordpro: withDirectives,
    warnings,
    detectedSource,
  };
}

/**
 * Parse ChordPro format text
 * Handles directives like {title: ...}, {artist: ...}, {key: ...}, {capo: ...}
 */
function parseChordPro(text: string): ParsedSong {
  const lines = text.split('\n');
  let title = '';
  let artist = '';
  let composer = '';
  let lyricist = '';
  let key = '';
  let capo = 0;
  let tempo = 0;
  const content: string[] = [];

  for (const line of lines) {
    // Check for directives
    const directiveMatch = line.match(/^\{\s*(\w+)\s*:\s*([^}]+)\s*\}$/);
    if (directiveMatch) {
      let [, directive, value] = directiveMatch;
      // ChordPro also allows the generic form {meta: composer Jane Doe}.
      const metaMatch = directive.toLowerCase() === 'meta' ? value.trim().match(/^(\w+)\s+(.+)$/) : null;
      if (metaMatch) [, directive, value] = metaMatch;
      const val = value.trim();
      switch (directive.toLowerCase()) {
        case 'title':
          title = val;
          break;
        case 'artist':
          artist = val;
          break;
        case 'composer':
          composer = val;
          break;
        case 'lyricist':
          lyricist = val;
          break;
        // Not a ChordPro directive, but older gigboy exports wrote the songwriter this way.
        case 'author':
          composer ||= val;
          lyricist ||= val;
          break;
        case 'key':
          key = val;
          break;
        case 'capo':
          capo = parseInt(val) || 0;
          break;
        case 'tempo':
          tempo = parseInt(val) || 0;
          break;
      }
    }
    content.push(line);
  }

  return {
    title: title || undefined,
    artist: artist || undefined,
    composer: composer || undefined,
    lyricist: lyricist || undefined,
    key: key || undefined,
    capo: capo || undefined,
    tempo: tempo || undefined,
    chordpro: content.join('\n').trim(),
  };
}

/**
 * Normalize chord names to consistent format
 */
function normalizeChord(chord: string): string {
  // Convert common variations
  const normalized = normalizeChordSymbols(chord)
    .replace(/flat/gi, 'b')
    .replace(/sharp/gi, '#');

  // Only uppercase the root note; preserve case of quality suffix (m, maj, dim, etc.)
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

