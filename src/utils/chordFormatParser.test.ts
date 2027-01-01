import { describe, expect, it } from 'vitest';
import { parsePastedSong } from './chordFormatParser';

describe('parsePastedSong', () => {
  it('parses Ultimate Guitar chord and tab markup', () => {
    const parsed = parsePastedSong(`Wonderwall
by Oasis

[Verse 1]
[ch]Em7[/ch]Today is gonna be the day that they're gonna throw it back to [ch]G[/ch]you
[tab]e|--3--|
B|--3--|
G|--0--|
D|--0--|
A|--2--|
E|--3--|[/tab]`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.artist).toBeUndefined();
    expect(parsed.detectedSource).toBe('Ultimate Guitar');
    expect(parsed.chordpro).toContain('{start_of_verse: Verse 1}');
    expect(parsed.chordpro).toContain('[Em7]Today is gonna be the day');
    expect(parsed.chordpro).toContain('{start_of_tab}');
  });

  it('keeps bars and repeats in UG chord-only rows, and repeat counts on section labels', () => {
    const parsed = parsePastedSong([
      '[Intro]',
      '[ch]Em[/ch] [ch]D[/ch]|[ch]Am[/ch] [ch]Em[/ch] (x4)',
      '[ch]Em[/ch] [ch]D[/ch] [ch]Em[/ch]|[ch]Em[/ch] [ch]D[/ch] [ch]Em[/ch]',
      '',
      '[Verse]',
      '[tab][ch]Em[/ch]          [ch]B[/ch]',
      'Some words to sing here[/tab]',
      '',
      '[Bridge] (x2)',
      '[tab][ch]Am[/ch]      [ch]Em[/ch]',
      'More words to sing[/tab]',
    ].join('\n'));

    expect(parsed.chordpro).toContain('{comment: Intro}\n[Em] [D] | [Am] [Em] (x4)\n[Em] [D] [Em] | [Em] [D] [Em]');
    expect(parsed.chordpro).toContain('{end_of_verse}\n\n{start_of_bridge: Bridge (x2)}\n[Am]More wor[Em]ds to sing');
  });

  it('merges UG chord rows into lyrics when UG wraps each pair in [tab]', () => {
    // The shape of a real UG chords page: chord-only rows, and each chord row + lyric line
    // wrapped in [tab]…[/tab]. Columns count with the [ch] tags taking no width. The song is
    // "Amazing Grace" (John Newton, 1779), in the public domain.
    const parsed = parsePastedSong([
      '[Intro]',
      '[ch]G[/ch]   [ch]C[/ch]   [ch]D[/ch]',
      '',
      '[Verse 1]',
      '[tab][ch]G[/ch]       [ch]C[/ch]',
      'Amazing grace, how sweet the sound[/tab]',
      '[tab]             [ch]D[/ch]',
      'That saved a wretch like me[/tab]',
      '',
      '[tab]e|---3---|',
      'B|---3---|[/tab]',
    ].join('\r\n'));

    expect(parsed.chordpro).toContain('{comment: Intro}\n[G] [C] [D]');
    expect(parsed.chordpro).toContain('{start_of_verse: Verse 1}\n[G]Amazing [C]grace, how sweet the sound\nThat saved a [D]wretch like me');
    // Real tablature still becomes a tab block.
    expect(parsed.chordpro).toContain('{start_of_tab}\ne|---3---|\nB|---3---|\n{end_of_tab}');
    expect(parsed.chordpro).not.toMatch(/start_of_tab\}\n\[G\]/);
  });

  // Scandinavian/German sheets call B natural "H". Lyrics: "Der er et yndigt land"
  // (Adam Oehlenschläger, 1819), in the public domain.
  it('reads H chords as B in UG markup, keeping plain B as B natural', () => {
    const parsed = parsePastedSong([
      '[tab][ch]C[/ch]',
      'Der er et yndigt land[/tab]',
      '[tab]    [ch]G[/ch]              [ch]Hm[/ch]',
      'det står med brede bøge[/tab]',
      '[tab][ch]G/H[/ch] [ch]Am[/ch]     [ch]G/B[/ch]',
      'nær salten østerstrand[/tab]',
    ].join('\n'));

    expect(parsed.chordpro).toContain('[C]Der er et yndigt land\ndet [G]står med brede [Bm]bøge\n[G/B]nær [Am]salten [G/B]østerstrand');
  });

  it('reads H chords as B in plain chord rows once a row mixes them with other chords', () => {
    const parsed = parsePastedSong([
      'C',
      'Der er et yndigt land',
      '    G              Hm',
      'det står med brede bøge',
      'Hm7',
      'nær salten østerstrand',
    ].join('\n'));

    expect(parsed.chordpro).toContain('det [G]står med brede [Bm]bøge\n[Bm7]nær salten østerstrand');
  });

  it('reads an H chord right against a bar line', () => {
    expect(parsePastedSong('C  Hm|G\n\nHm|Em').chordpro).toBe('[C] [Bm] | [G]\n\n[Bm] | [Em]');
  });

  it('keeps every repeat count of a chord-only row where it was', () => {
    expect(parsePastedSong('G C x2 | D Em (x4)').chordpro).toBe('[G] [C] x2 | [D] [Em] (x4)');
  });

  it('leaves a lyric "Hm" alone in a song without H chords', () => {
    const parsed = parsePastedSong(['G          D', 'Der er et yndigt land', 'Hm', 'det står med brede bøge'].join('\n'));
    expect(parsed.chordpro).toContain('\nHm\n');
    expect(parsed.chordpro).not.toContain('[Bm]');
  });

  it('parses Chordify-style chord rows with bar separators and metadata labels', () => {
    const parsed = parsePastedSong(`Wonderwall
Artist: Oasis
Key: F#m
Capo: 2

Verse 1
| Em7 | G | Dsus4 | A7sus4 |
Today is gonna be the day that they're gonna throw it back to you`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.artist).toBe('Oasis');
    expect(parsed.key).toBe('F#m');
    expect(parsed.capo).toBe(2);
    expect(parsed.chordpro).toContain('{key: F#m}');
    expect(parsed.chordpro).toContain('{capo: 2}');
    expect(parsed.chordpro).toContain('{start_of_verse: Verse 1}');
  });

  it('parses Songsterr-style pasted tabs into ChordPro tab blocks', () => {
    const parsed = parsePastedSong(`Nothing Else Matters
Metallica
Intro
e|-------0-------|
B|-----0---0-----|
G|---0-------0---|
D|---------------|
A|---------------|
E|-0-------------|`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.artist).toBeUndefined();
    expect(parsed.chordpro).toContain('{comment: Intro}');
    expect(parsed.chordpro).toContain('{start_of_tab}');
    expect(parsed.chordpro).toContain('e|-------0-------|');
  });

  it('does not swallow the e string when a chord annotation sits directly above the tab', () => {
    const parsed = parsePastedSong(`Mi Unicornio Azul
Silvio Rodriguez

   C                   Em
e|----------------------------------------|
B|-1---1-------------1-0---0------------0-|
G|-0---0-----------0---0---0-----------0--|
D|---2---2---2-2/3-------2---2---2-2/3----|
A|-3---3---3------------------------------|
E|---------------------0---0---0----------|`);

    expect(parsed.chordpro).toContain('{start_of_tab}');
    // All 6 strings must be inside the tab block
    expect(parsed.chordpro).toContain('e|--');
    expect(parsed.chordpro).toContain('E|--');
    // The e string must not be merged into a chord-lyric line
    const tabBlockMatch = parsed.chordpro.match(/\{start_of_tab\}([\s\S]*?)\{end_of_tab\}/);
    expect(tabBlockMatch).not.toBeNull();
    const tabBlock = tabBlockMatch![1];
    expect(tabBlock).toContain('e|');
    expect(tabBlock).toContain('E|');
  });

  it('parses GuitarTuna-style key and capo metadata', () => {
    const parsed = parsePastedSong(`Let Her Go
Passenger
Key Bm
Capo 7

[Chorus]
Bm G D A
Only know you've been high when you're feeling low`);

    expect(parsed.key).toBe('Bm');
    expect(parsed.capo).toBe(7);
    expect(parsed.chordpro).toContain('{key: Bm}');
    expect(parsed.chordpro).toContain('{capo: 7}');
    expect(parsed.chordpro).toContain('{start_of_chorus: Chorus}');
  });

  it('parses CCLI SongSelect-style metadata and slash repeats', () => {
    const parsed = parsePastedSong(`Good Good Father
Artist: Chris Tomlin, Pat Barrett
CCLI Song # 7036612
Key: Ab
Tempo: 85

Verse 1
Ab / / / Db / / /
I've heard a thousand stories of what they think You're like`);

    expect(parsed.artist).toBe('Chris Tomlin, Pat Barrett');
    expect(parsed.key).toBe('Ab');
    expect(parsed.tempo).toBe(85);
    expect(parsed.chordpro).toContain('{tempo: 85}');
    expect(parsed.chordpro).toContain('[Ab]');
    expect(parsed.chordpro).toContain('[Db]');
  });

  it('parses LaCuerda-style spanish metadata and inline chords', () => {
    const parsed = parsePastedSong(`La Bamba
Tradicional
Tono: C
Capo en 2do traste

Verso:
(C)Para bailar la (F)bamba`);

    expect(parsed.key).toBe('C');
    expect(parsed.capo).toBe(2);
    expect(parsed.chordpro).toContain('{key: C}');
    expect(parsed.chordpro).toContain('{capo: 2}');
    expect(parsed.chordpro).toContain('{start_of_verse: Verso}');
    expect(parsed.chordpro).toContain('[C]Para bailar la [F]bamba');
  });

  it('parses LaCuerda-style solfège chord rows above lyrics', () => {
    const parsed = parsePastedSong(`Intro: SOL*·RE4·DO9·RE4·SOL*

   SOL
A)Compañeros poetas
                       RE
tomando en cuenta los últimos sucesos
   MIm(VI-0·2·3 V-0)    LA(LA7)
quisiera preguntar -me urge-
         SOL* SI7·MIm
o evidente panfleto
   SOL*     RE4·DO9·RE4
y Playa Giron.`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.warnings).toEqual([]);
    expect(parsed.chordpro).toContain('{comment: Intro}');
    expect(parsed.chordpro).toContain('[G] [Dsus4] [C9] [Dsus4] [G]');
    expect(parsed.chordpro).toContain('[G]A)Compañeros poetas');
    expect(parsed.chordpro).toContain('tomando en cuenta los últimos sucesos');
    expect(parsed.chordpro).toContain('[D]tomando');
    expect(parsed.chordpro).toContain('[Em]quisiera');
    expect(parsed.chordpro).toContain('[A][A7]');
    expect(parsed.chordpro).toContain('[B7][Em]');
  });

  it('parses an OnSong-style file: header metadata, Flow line, and colon section labels', () => {
    const parsed = parsePastedSong(`Amazing Grace
John Newton
Key: G
Tempo: 70
Capo: 0
Flow: Verse 1, Chorus, Verse 2

Verse 1:
[G]Amazing [C]grace how [G]sweet the sound

Chorus:
That [D]saved a [G]wretch like me`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.artist).toBeUndefined();
    expect(parsed.key).toBe('G');
    expect(parsed.tempo).toBe(70);
    expect(parsed.detectedSource).toBe('OnSong');
    expect(parsed.chordpro).toContain('{start_of_verse: Verse 1}');
    expect(parsed.chordpro).toContain('{start_of_chorus: Chorus}');
    expect(parsed.chordpro).toContain('[G]Amazing [C]grace');
    expect(parsed.chordpro).not.toContain('Flow:');
  });

  it('does not guess a title/artist out of lyrics pasted with no header', () => {
    const parsed = parsePastedSong(`Amazing grace how sweet the sound
That saved a wretch like me
I once was lost but now am found
Was blind but now I see`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.artist).toBeUndefined();
    expect(parsed.chordpro).toContain('Amazing grace how sweet the sound');
  });

  it('keeps unlabeled header lines in the body instead of guessing a title', () => {
    const parsed = parsePastedSong(`Amazing Grace
[G]Amazing [C]grace how [G]sweet the sound`);

    expect(parsed.title).toBeUndefined();
    expect(parsed.chordpro).toContain('Amazing Grace\n[G]Amazing');
  });

  it('parses Cifra Club-style portuguese metadata and section labels', () => {
    const parsed = parsePastedSong(`Tempo Perdido
Legião Urbana
Tom: D
Capotraste na 2a casa

Primeira Parte
D A Bm G
Todos os dias quando acordo`);

    expect(parsed.key).toBe('D');
    expect(parsed.capo).toBe(2);
    expect(parsed.chordpro).toContain('{key: D}');
    expect(parsed.chordpro).toContain('{capo: 2}');
    expect(parsed.chordpro).toContain('{start_of_verse: Primeira Parte}');
  });
});

describe('songwriter credits (composer / lyricist)', () => {
  it('reads ChordPro {composer} and {lyricist}', () => {
    const parsed = parsePastedSong('{title: Song}\n{composer: Jane Doe}\n{lyricist: John Roe}\n[G]Hello');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('John Roe');
  });

  it('reads the generic {meta: composer ...} form', () => {
    const parsed = parsePastedSong('{meta: composer Jane Doe}\n{meta: lyricist John Roe}\n[G]Hello');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('John Roe');
  });

  it('treats the old {author} export as both music and lyrics', () => {
    const parsed = parsePastedSong('{title: Song}\n{author: Jane Doe}\n[G]Hello');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('Jane Doe');
  });

  it('lets an explicit {lyricist} win over an old {author}', () => {
    const parsed = parsePastedSong('{lyricist: John Roe}\n{author: Jane Doe}\n[G]Hello');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('John Roe');
  });

  it('reads labelled credits above a chord sheet', () => {
    const parsed = parsePastedSong('Music by: Jane Doe\nLyrics by: John Roe\n\nG   C\nHello there');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('John Roe');
    expect(parsed.chordpro).toContain('{composer: Jane Doe}');
    expect(parsed.chordpro).toContain('{lyricist: John Roe}');
  });

  it('reads a single songwriter credit as both', () => {
    const parsed = parsePastedSong('Written by: Jane Doe\n\nG   C\nHello there');
    expect(parsed.composer).toBe('Jane Doe');
    expect(parsed.lyricist).toBe('Jane Doe');
  });

  it('reads Norwegian section names', () => {
    const { chordpro } = parsePastedSong('Vers 1:\nG     Hm\nEn liten sang\n\nRefreng:\nC     D\nSyng den med meg');
    expect(chordpro).toContain('{start_of_verse: Vers 1}');
    expect(chordpro).toContain('{start_of_chorus: Refreng}');
  });
});
