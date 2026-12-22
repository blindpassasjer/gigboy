import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSavedResponder } from './savedResponses';

const request = new Request('http://localhost/api/bands/b1/songs');
const saved = () => new Response('saved');

function setup(network: (signal: AbortSignal) => Promise<Response>, isOnline = () => true) {
  const fetch = vi.fn((_request: Request, signal: AbortSignal) => network(signal));
  const update = vi.fn(async () => undefined);
  return { fetch, update, respond: createSavedResponder({ fetch, update, isOnline }) };
}

/** A connection that takes the request and never answers, until it is given up on. */
const stalled = (signal: AbortSignal) =>
  new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));

describe('answering requests that have a saved copy', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('prefers the network and renews the saved copy', async () => {
    const { respond, update } = setup(async () => new Response('fresh'));
    expect(await (await respond(request, saved()).response).text()).toBe('fresh');
    expect(update).toHaveBeenCalledOnce();
  });

  it('uses the copy without trying the network when the device is offline', async () => {
    const { respond, fetch } = setup(async () => new Response('fresh'), () => false);
    expect(await (await respond(request, saved()).response).text()).toBe('saved');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the copy when the network fails or a proxy says the server is away', async () => {
    const failing = setup(async () => { throw new TypeError('Failed to fetch'); });
    expect(await (await failing.respond(request, saved()).response).text()).toBe('saved');
    const gateway = setup(async () => new Response('Bad gateway', { status: 502 }));
    expect(await (await gateway.respond(request, saved()).response).text()).toBe('saved');
    expect(gateway.update).not.toHaveBeenCalled();
  });

  it('passes on a refusal, without saving it', async () => {
    const { respond, update } = setup(async () => new Response('{}', { status: 403 }));
    expect((await respond(request, saved()).response).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('waits a few seconds for a stalled connection once, then answers at once with one request trying', async () => {
    const { respond, fetch } = setup(stalled);
    const first = respond(request, saved());
    await vi.advanceTimersByTimeAsync(4000);
    expect(await (await first.response).text()).toBe('saved');

    expect(await (await respond(request, saved()).response).text()).toBe('saved');
    expect(fetch).toHaveBeenCalledTimes(1);

    // The stalled request is given up on, and the next one tries again in its place.
    await vi.advanceTimersByTimeAsync(11_000);
    await first.done;
    expect(await (await respond(request, saved()).response).text()).toBe('saved');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
