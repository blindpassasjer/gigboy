import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDynamicImportFailure, recoverFromDynamicImportFailure } from './chunkRecovery';
import { OFFLINE_CACHE } from './offline/offlineCache';

describe('a part of the app that no longer exists after an update', () => {
  let cachesLeft: string[];
  const replace = vi.fn();

  beforeEach(() => {
    cachesLeft = ['app-files', OFFLINE_CACHE];
    sessionStorage.clear();
    replace.mockReset();
    vi.stubGlobal('caches', {
      keys: async () => [...cachesLeft],
      delete: async (name: string) => { cachesLeft = cachesLeft.filter((entry) => entry !== name); return true; },
    });
    const { href } = window.location;
    vi.stubGlobal('location', { href, replace });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it.each([
    [new TypeError('Failed to fetch dynamically imported module: /assets/x.js'), true],
    [new Error('Importing a module script failed.'), true],
    ['Loading chunk 5 failed', true],
    [new Error('Cannot read properties of undefined'), false],
    [null, false],
  ])('is told apart from other errors: %s', (error, expected) => expect(isDynamicImportFailure(error)).toBe(expected));

  it('loads the app afresh once, keeping what is saved for offline', async () => {
    expect(recoverFromDynamicImportFailure()).toBe(true);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith(expect.stringContaining('chunk-reload=')));
    expect(cachesLeft).toEqual([OFFLINE_CACHE]);
    expect(recoverFromDynamicImportFailure()).toBe(false);
  });

  it('leaves the installed app alone without a connection', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(recoverFromDynamicImportFailure()).toBe(false);
    expect(cachesLeft).toHaveLength(2);
  });
});
