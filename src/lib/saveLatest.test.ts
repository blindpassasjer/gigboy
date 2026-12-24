import { describe, expect, it, vi } from 'vitest';
import { saveLatest, savesSettled } from './saveLatest';

describe('saveLatest', () => {
  it('shows every step but only sends the first and the newest', async () => {
    const shown: number[] = [];
    const sent: number[] = [];
    const write = async (value: number) => { sent.push(value); await Promise.resolve(); return value; };
    const step = (value: number) => saveLatest({ key: 'a', value, previous: value - 1, write, apply: (v) => shown.push(v) });
    const first = step(1);
    await Promise.resolve();
    void step(2);
    void step(3);
    await first;
    await savesSettled();
    expect(shown).toEqual([1, 2, 3]);
    expect(sent).toEqual([1, 3]);
  });

  it('puts the last saved value back when the newest write fails', async () => {
    const apply = vi.fn();
    const write = vi.fn().mockResolvedValueOnce(1).mockRejectedValueOnce(new Error('offline'));
    const first = saveLatest({ key: 'b', value: 1, previous: 0, write, apply });
    await Promise.resolve();
    const second = saveLatest({ key: 'b', value: 2, previous: 1, write, apply });
    expect(await first).toBeNull();
    expect(await second).toBe('offline');
    expect(apply).toHaveBeenLastCalledWith(1);
  });
});
