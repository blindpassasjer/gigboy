import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverFetch } from './serverFetch';

describe('serverFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says there is no connection, instead of the browser’s own words for it', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(serverFetch('/api/bands')).rejects.toThrow('No connection to the server. Check your connection and try again.');
  });

  it('leaves a request that was called off as it is', async () => {
    const aborted = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal('fetch', async () => { throw aborted; });
    await expect(serverFetch('/api/bands')).rejects.toBe(aborted);
  });

  it('passes on the server’s answer, errors included', async () => {
    const answer = new Response('{}', { status: 500 });
    vi.stubGlobal('fetch', async () => answer);
    await expect(serverFetch('/api/bands')).resolves.toBe(answer);
  });
});
