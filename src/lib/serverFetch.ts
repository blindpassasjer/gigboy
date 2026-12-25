import i18n from '../i18n';

/**
 * `fetch`, with an error worth showing when the server can't be reached: browsers only say
 * "Failed to fetch" or "Load failed", in English.
 */
export async function serverFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof TypeError) throw new Error(i18n.t('dataErrors.noConnection'));
    throw error;
  }
}
