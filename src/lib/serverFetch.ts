import i18n from '../i18n';

/**
 * `fetch`, with an error worth showing when the server can't be reached: browsers only say
 * "Failed to fetch" or "Load failed", in English.
 */
export function serverFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, init).catch((error: unknown) => {
    throw error instanceof TypeError ? new Error(i18n.t('dataErrors.noConnection')) : error;
  });
}
