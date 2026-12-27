import i18n from '../i18n';
import { withoutReload } from './reloadGuard';

/**
 * `fetch`, with an error worth showing when the server can't be reached: browsers only say
 * "Failed to fetch" or "Load failed", in English. The app doesn't reload itself while something is
 * being saved.
 */
export function serverFetch(input: string, init?: RequestInit): Promise<Response> {
  const send = () => fetch(input, init);
  const isRead = !init?.method || init.method === 'GET';
  return (isRead ? send() : withoutReload(send)).catch((error: unknown) => {
    throw error instanceof TypeError ? new Error(i18n.t('dataErrors.noConnection')) : error;
  });
}
