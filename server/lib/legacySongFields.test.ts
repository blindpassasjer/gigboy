import { describe, expect, it } from 'vitest';
import { upgradeLegacySongFields } from './legacySongFields.js';

describe('upgradeLegacySongFields', () => {
  it('copies an old author into composer and lyricist', () => {
    expect(upgradeLegacySongFields({ title: 'A', author: 'Jane' })).toEqual({ title: 'A', composer: 'Jane', lyricist: 'Jane' });
  });

  it('keeps composer and lyricist that are already there', () => {
    expect(upgradeLegacySongFields({ author: 'Jane', composer: 'Max', lyricist: null }))
      .toEqual({ composer: 'Max', lyricist: null });
  });

  it('leaves new snapshots alone', () => {
    const snap = { title: 'A', composer: 'Jane', lyricist: 'John' };
    expect(upgradeLegacySongFields(snap)).toBe(snap);
  });
});
