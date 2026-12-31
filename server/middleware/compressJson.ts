import compression from 'compression';

/**
 * Compresses the API's JSON answers: a band's songs arrive with all their lyrics and chords.
 * Nothing else: recordings are sent in byte ranges, pictures and PDFs are compressed already, and a
 * setlist session's event stream has to go out as it is written.
 */
export const compressJson = compression({
  filter: (_req, res) => /^application\/json\b/.test(String(res.getHeader('Content-Type') ?? '')),
});
