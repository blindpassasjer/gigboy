/**
 * Chord sites the New song page can open a search on. These are plain links to each site's own
 * search page, opened in the visitor's browser: Gigboy itself never requests anything from them,
 * because Ultimate Guitar and LaCuerda forbid copying their content automatically, and Nortabs
 * asks to be contacted before its API is used.
 */
export type ChordSite = {
  id: string;
  name: string;
  /** Opened when there is nothing to search for yet. */
  homeUrl: string;
  searchUrl: (query: string) => string;
  /** The site's search finds a song better by its title alone than by title and artist. */
  titleOnly?: boolean;
};

export const CHORD_SITES: ChordSite[] = [
  {
    id: 'ultimate-guitar',
    name: 'Ultimate Guitar',
    homeUrl: 'https://www.ultimate-guitar.com/',
    searchUrl: (query) => `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query)}`,
  },
  {
    id: 'nortabs',
    name: 'Nortabs',
    homeUrl: 'https://nortabs.net/',
    searchUrl: (query) => `https://nortabs.net/search/?q=${encodeURIComponent(query)}`,
    titleOnly: true,
  },
  {
    id: 'lacuerda',
    name: 'LaCuerda',
    homeUrl: 'https://lacuerda.net/',
    searchUrl: (query) => `https://acordes.lacuerda.net/busca.php?exp=${encodeURIComponent(query)}`,
  },
];

/** The address to open on a site: a search for `typed`, or else for the song's title and artist. */
export function chordSiteUrl(site: ChordSite, typed: string, title: string, artist: string): string {
  const fromSong = site.titleOnly && title.trim() ? title : `${title} ${artist}`;
  const query = (typed.trim() || fromSong).trim().replace(/\s+/g, ' ');
  return query ? site.searchUrl(query) : site.homeUrl;
}
