import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfflineItem, OfflineSnapshot } from '../lib/offline/offlineItems';
import OfflineButton from './OfflineButton';
import OfflineSettings from './OfflineSettings';

const mocks = vi.hoisted(() => ({
  snapshot: null as unknown,
  listeners: new Set<() => void>(),
  supported: true,
  save: vi.fn(), cancel: vi.fn(), remove: vi.fn(), setRecordings: vi.fn(),
  success: vi.fn(), error: vi.fn(), confirm: vi.fn(),
}));
vi.mock('../lib/offline/offlineItems', async (original) => ({
  ...(await original<typeof import('../lib/offline/offlineItems')>()),
  getOfflineSnapshot: () => mocks.snapshot,
  subscribeOffline: (listener: () => void) => {
    mocks.listeners.add(listener);
    return () => mocks.listeners.delete(listener);
  },
  offlineSupported: () => mocks.supported,
  saveOffline: mocks.save, cancelSaving: mocks.cancel, removeOffline: mocks.remove, setIncludeRecordings: mocks.setRecordings,
}));
vi.mock('../utils/anchoredToast', () => ({ default: { success: mocks.success, error: mocks.error } }));
vi.mock('../utils/toastDialogs', () => ({ showConfirmToast: mocks.confirm }));
vi.mock('../context/BandsContext', () => ({ useBands: () => ({ bands: [{ id: 'b1', name: 'The Band' }, { id: 'b2', name: 'Side project' }] }) }));

const item = (patch: Partial<OfflineItem> = {}): OfflineItem => ({
  kind: 'setlist', bandId: 'b1', id: 'set', name: 'Saturday', songCount: 2, files: { a: 1024 * 1024, b: 1024 * 1024 }, ...patch,
});
const show = (patch: Partial<OfflineSnapshot>) => act(() => {
  mocks.snapshot = { items: [], saving: {}, incomplete: [], includeRecordings: true, ...patch };
  mocks.listeners.forEach((listener) => listener());
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.supported = true;
  show({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const button = (version = '1') => <OfflineButton kind="setlist" bandId="b1" id="set" name="Saturday" version={version} />;
const target = { kind: 'setlist', bandId: 'b1', id: 'set' };

describe('Offline button', () => {
  it('saves, shows how far it is, can be stopped, and says when it is done', async () => {
    let finish: (result: string) => void = () => {};
    mocks.save.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(button());
    fireEvent.click(screen.getByRole('button'));
    expect(mocks.save).toHaveBeenCalledWith(target);

    show({ saving: { 'setlist:b1:set': 0.42 } });
    expect(screen.getByRole('button')).toHaveTextContent('42');
    fireEvent.click(screen.getByRole('button'));
    expect(mocks.cancel).toHaveBeenCalledWith(target);

    await act(async () => finish('saved'));
    expect(mocks.success).toHaveBeenCalledWith(expect.stringContaining('Saturday'));
  });

  it.each(['noSpace', 'failed', 'gone'])('says what went wrong: %s', async (result) => {
    mocks.save.mockResolvedValue(result);
    render(button());
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledOnce());
    // A real sentence, not the name of a missing translation.
    expect(mocks.error.mock.calls[0][0]).toContain('"Saturday"');
  });

  it('keeps quiet when the person stopped it', async () => {
    mocks.save.mockResolvedValue('cancelled');
    render(button());
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('asks before removing a saved item', async () => {
    show({ items: [item()] });
    render(button());
    mocks.confirm.mockResolvedValueOnce(false);
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(mocks.remove).not.toHaveBeenCalled();
    mocks.confirm.mockResolvedValueOnce(true);
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(mocks.remove).toHaveBeenCalledWith(target);
  });

  it('saves again when part of it has gone missing', async () => {
    mocks.save.mockResolvedValue('saved');
    show({ items: [item()], incomplete: ['setlist:b1:set'] });
    render(button());
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it('brings a saved item up to date a moment after the last of a run of edits', () => {
    vi.useFakeTimers();
    show({ items: [item()] });
    const { rerender } = render(button('1'));
    rerender(button('2'));
    act(() => { vi.advanceTimersByTime(2000); });
    rerender(button('3'));
    act(() => { vi.advanceTimersByTime(2000); });
    expect(mocks.save).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(mocks.save).toHaveBeenCalledOnce();
  });

  it('leaves an item that is not saved alone when it is edited', () => {
    vi.useFakeTimers();
    const { rerender } = render(button('1'));
    rerender(button('2'));
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('is not there where nothing can be saved', () => {
    mocks.supported = false;
    render(button());
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Offline on the profile page', () => {
  it('lists what is saved with its band and size, and the total without counting twice', () => {
    show({
      items: [
        item(),
        item({ kind: 'gig', id: 'g', bandId: 'b2', name: 'Practice', rehearsal: true, songCount: 1, files: { b: 1024 * 1024, c: 1000 } }),
        item({ kind: 'rider', id: 'r', name: 'Club rider', songCount: 0, files: { d: 10 } }),
      ],
    });
    render(<OfflineSettings />);
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows[0]).toMatch(/Saturday.*Setlist · The Band · 2 songs · 2\.0 MB/);
    expect(rows[1]).toMatch(/Practice.*Rehearsal · Side project · 1 song · 1\.0 MB/);
    expect(rows[2]).toMatch(/Club rider.*The Band · 1 KB/);
    expect(screen.getByText(/Total|together/i)).toHaveTextContent('2.0 MB');

    fireEvent.click(screen.getByRole('button', { name: /Club rider/ }));
    expect(mocks.remove).toHaveBeenCalledWith(expect.objectContaining({ kind: 'rider', id: 'r' }));
  });

  it('switches recordings off', () => {
    render(<OfflineSettings />);
    fireEvent.click(screen.getByRole('switch'));
    expect(mocks.setRecordings).toHaveBeenCalledWith(false);
  });

  it('explains itself where nothing can be saved', () => {
    mocks.supported = false;
    render(<OfflineSettings />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('heading')).toBeInTheDocument();
  });
});
