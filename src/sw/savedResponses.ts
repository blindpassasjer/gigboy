/** How long to wait for the network before showing the saved copy instead. */
const NETWORK_PATIENCE_MS = 4000;
/** After the network has failed or stalled once, how long to stop waiting for it at all. */
const DISTRUST_NETWORK_MS = 20_000;

/** When to give up on a request that got the copy instead: stalled ones block the ones after. */
const GIVE_UP_MS = 15_000;

const GATEWAY_ERRORS = [502, 503, 504];

interface Options {
  fetch: (request: Request, signal: AbortSignal) => Promise<Response>;
  /** Replaces the saved copy with a newer answer. */
  update: (request: Request, response: Response) => Promise<void>;
  isOnline: () => boolean;
  now?: () => number;
}

/**
 * Answers API requests that have a saved copy: the network's answer when it comes quickly,
 * otherwise the copy. One stalled request is enough to use the copies right away for a while, so
 * opening a page on a dead venue connection doesn't wait once per request. Meanwhile one request
 * at a time keeps trying the network, to notice when it is back.
 */
export function createSavedResponder({ fetch, update, isOnline, now = Date.now }: Options) {
  let distrustUntil = 0;
  let underWay = 0;

  return function respond(request: Request, saved: Response): { response: Promise<Response>; done: Promise<unknown> } {
    const distrusted = now() < distrustUntil;
    if (!isOnline() || (distrusted && underWay > 0)) {
      return { response: Promise.resolve(saved), done: Promise.resolve() };
    }

    let answered = false;
    const controller = new AbortController();
    const giveUp = setTimeout(() => controller.abort(), GIVE_UP_MS);
    underWay += 1;
    const network = fetch(request, controller.signal).then(async (response) => {
      if (GATEWAY_ERRORS.includes(response.status)) throw new Error(`Gateway error ${response.status}`);
      answered = true;
      distrustUntil = 0;
      if (response.ok) await update(request, response.clone()).catch(() => undefined);
      return response;
    });
    const done = network.catch(() => {
      answered = true;
      distrustUntil = now() + DISTRUST_NETWORK_MS;
    }).finally(() => {
      clearTimeout(giveUp);
      underWay -= 1;
    });

    if (distrusted) return { response: Promise.resolve(saved), done };

    const response = new Promise<Response>((resolve) => {
      const timer = setTimeout(() => {
        if (!answered) distrustUntil = now() + DISTRUST_NETWORK_MS;
        resolve(saved);
      }, NETWORK_PATIENCE_MS);
      network.then(resolve, () => resolve(saved)).finally(() => clearTimeout(timer));
    });
    return { response, done };
  };
}
