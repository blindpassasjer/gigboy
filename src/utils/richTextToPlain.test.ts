import { expect, it } from 'vitest';
import { richTextToPlain } from './richTextToPlain';

it('writes the bio as plain text', () => {
  expect(richTextToPlain(
    '<h2>Soul &amp; R&amp;B</h2><p>Six <strong>piece</strong> band<br>from Oslo</p><ul><li><p>Short sets</p><ol><li><p>45 min</p></li></ol></li><li>Own PA</li></ul>'
    + '<p><a href="https://example.com/">example.com</a>, <a href="https://x.no/v">video</a>, <a href="mailto:a@b.no">a@b.no</a></p>',
  )).toBe('Soul & R&B\n\nSix piece band\nfrom Oslo\n\n- Short sets\n  1. 45 min\n- Own PA\n\nexample.com, video (https://x.no/v), a@b.no');
});
