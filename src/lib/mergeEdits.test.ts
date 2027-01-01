import { describe, expect, it } from 'vitest';
import { mergeItems, mergeList } from './mergeEdits';

describe('mergeList', () => {
  it('keeps what a bandmate added and removed', () => {
    expect(mergeList(['a', 'b'], ['a', 'b', 'mine'], ['b', 'theirs'])).toEqual(['b', 'theirs', 'mine']);
    expect(mergeList(['a', 'b'], ['b'], ['a', 'b', 'theirs'])).toEqual(['b', 'theirs']);
  });
  it('keeps a new order, with what the bandmate added last', () => {
    expect(mergeList(['a', 'b', 'c'], ['c', 'a', 'b'], ['a', 'b', 'c', 'theirs'])).toEqual(['c', 'a', 'b', 'theirs']);
  });
  it('keeps the order a bandmate made when only adding', () => {
    expect(mergeList(['a', 'b'], ['a', 'b', 'mine'], ['b', 'a'])).toEqual(['b', 'a', 'mine']);
  });
  it('adds something both added only once', () => {
    expect(mergeList([], ['x'], ['x'])).toEqual(['x']);
  });
});

describe('mergeItems', () => {
  const vocals = { id: 'v', label: 'Vocals', x: 0.1, mic: 'SM58' as string | undefined };
  const bass = { id: 'b', label: 'Bass', x: 0.5, mic: undefined as string | undefined };

  it('keeps an item a bandmate added while another was moved', () => {
    expect(mergeItems([vocals], [{ ...vocals, x: 0.9 }], [vocals, bass])).toEqual([{ ...vocals, x: 0.9 }, bass]);
  });
  it('keeps both changes to one item, and clears a field that was emptied', () => {
    expect(mergeItems([vocals], [{ ...vocals, mic: undefined }], [{ ...vocals, x: 0.3 }])).toEqual([{ ...vocals, x: 0.3, mic: undefined }]);
  });
  it('does not bring back an item a bandmate removed', () => {
    expect(mergeItems([vocals, bass], [{ ...vocals, x: 0.9 }, bass], [vocals])).toEqual([{ ...vocals, x: 0.9 }]);
  });
});
