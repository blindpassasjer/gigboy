import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CHORD_SITES, chordSiteUrl } from '../utils/chordSites';

/** Opens a chord site's own search in a new tab, ready to copy a chart and paste it into the form. */
export default function FindChordsOnline({ title, artist }: { title: string; artist: string }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  return (
    <div className="form-field form-field--full find-chords" role="group" aria-label={t('songForm.findOnline')}>
      <label htmlFor="find-chords-query">{t('songForm.findOnline')}</label>
      <div className="find-chords-row">
        <input
          id="find-chords-query"
          type="text"
          enterKeyHint="done"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // The box sits inside the song form, where Enter would save the song.
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder={`${title} ${artist}`.trim() || t('songForm.findOnlinePlaceholder')}
          autoComplete="off"
        />
        <div className="find-chords-sites">
          {CHORD_SITES.map((site) => (
            <a
              key={site.id}
              className="preview-toggle"
              href={chordSiteUrl(site, query, title, artist)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {site.name} <ExternalLink size={12} aria-hidden="true" />
            </a>
          ))}
        </div>
      </div>
      <p className="form-hint">{t('songForm.findOnlineHint')}</p>
    </div>
  );
}
