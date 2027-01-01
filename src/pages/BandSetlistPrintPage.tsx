import i18n from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import type { Song } from '../types';
import { buildSetlistEntries, splitIntoSets, totalBreakMinutes } from '../lib/setlistBreaks';
import ChordDisplay from '../components/ChordDisplay';
import LanguageBadge from '../components/LanguageBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatDuration } from '../utils/duration';
import { useTranslation } from 'react-i18next';

type PrintLayout = 'sheet' | 'charts';

function songMetaLine(song: Song): string {
  const parts: string[] = [];
  if (song.key) parts.push(i18n.t('setlistPages.metaKey', { key: song.key }));
  if (song.capo && song.capo > 0) parts.push(i18n.t('songView.capoNote', { capo: song.capo }));
  if (song.tempo) parts.push(i18n.t('setlistPages.metaBpm', { tempo: song.tempo }));
  if (song.timeSignature) parts.push(song.timeSignature);
  if (song.feel) parts.push(i18n.t(`feel.${song.feel}`));
  if (song.durationSeconds) parts.push(formatDuration(song.durationSeconds));
  return parts.join(' · ');
}

export default function BandSetlistPrintPage() {
  const { t } = useTranslation();
  const { bandId, setlistId } = useParams<{ bandId: string; setlistId: string }>();
  const {
    bands,
    bandSetlistsByBandId,
    bandSongsByBandId,
    refreshBandSetlists,
    refreshBandSongs,
  } = useBands();

  const [layout, setLayout] = useState<PrintLayout>('sheet');

  const bandSetlists = useMemo(
    () => (bandId ? (bandSetlistsByBandId[bandId] ?? []) : []),
    [bandId, bandSetlistsByBandId],
  );
  const bandSongs = useMemo(
    () => (bandId ? (bandSongsByBandId[bandId] ?? []) : []),
    [bandId, bandSongsByBandId],
  );

  const band = useMemo(() => bands.find((entry) => entry.id === bandId) ?? null, [bands, bandId]);
  const setlist = useMemo(
    () => bandSetlists.find((entry) => entry.id === setlistId) ?? null,
    [bandSetlists, setlistId],
  );
  const songsById = useMemo(() => new Map(bandSongs.map((song) => [song.id, song])), [bandSongs]);
  const sets = useMemo(
    () => splitIntoSets(buildSetlistEntries(setlist?.songIds ?? [], songsById, setlist?.breaks)),
    [setlist?.songIds, setlist?.breaks, songsById],
  );
  const setlistSongs = useMemo(() => sets.flatMap((set) => set.songs), [sets]);
  const breakMinutes = totalBreakMinutes(sets);
  const totalDurationSeconds = useMemo(
    () => setlistSongs.reduce((sum, song) => sum + (song.durationSeconds ?? 0), 0),
    [setlistSongs],
  );

  // Always, not only when nothing is cached: paper can't be corrected afterwards.
  useEffect(() => {
    if (!bandId) return;
    void refreshBandSetlists(bandId).catch(() => {});
    void refreshBandSongs(bandId).catch(() => {});
  }, [bandId, refreshBandSetlists, refreshBandSongs]);

  const backRoute = bandId && setlistId
    ? `/bands/${bandId}/setlists/${setlistId}`
    : '/bands';

  useDocumentTitle(setlist ? t('setlistPages.printDocTitle', { name: setlist.name }) : t('setlistPages.printSetlist'));

  if (!setlist) {
    return (
      <div className="not-found">
        <p>{t('setlistPages.notFound')}</p>
        <Link to={backRoute} className="back-link"><ArrowLeft size={16} /> {t('setlistPages.backToSetlist')}</Link>
      </div>
    );
  }

  return (
    <section className="setlist-print">
      <div className="setlist-print-toolbar">
        <Link to={backRoute} className="back-link"><ArrowLeft size={15} /> {t('setlistPages.back')}</Link>
        <div className="setlist-print-toolbar-controls">
          <div className="setlist-print-layout-toggle" role="group" aria-label={t('setlistPages.printLayout')}>
            <button
              type="button"
              className={layout === 'sheet' ? 'is-active' : ''}
              onClick={() => setLayout('sheet')}
            >
              {t('setlistPages.sheet')}
            </button>
            <button
              type="button"
              className={layout === 'charts' ? 'is-active' : ''}
              onClick={() => setLayout('charts')}
            >
              {t('setlistPages.charts')}
            </button>
          </div>
          <button
            type="button"
            className="btn btn--concert"
            onClick={() => window.print()}
          >
            <Printer size={14} /> {t('setlistPages.printPdf')}
          </button>
        </div>
      </div>

      <div className="setlist-print-sheet">
        <header className="setlist-print-header">
          {band?.name && <p className="setlist-print-band">{band.name}</p>}
          <h1>{setlist.name}</h1>
          <p className="setlist-print-count">
            {t('songList.songCount', { count: setlistSongs.length })}
            {sets.length > 1 && ` · ${t('setlists.setCount', { count: sets.length })}`}
            {totalDurationSeconds > 0 && ` · ${formatDuration(totalDurationSeconds)}`}
            {totalDurationSeconds > 0 && breakMinutes > 0 && ` ${t('setlists.plusBreaks', { minutes: breakMinutes })}`}
          </p>
        </header>

        {setlistSongs.length === 0 ? (
          <p>{t('setlistPages.noSongs')}</p>
        ) : layout === 'sheet' ? (
          sets.map((set, setIndex) => {
            const firstPosition = sets.slice(0, setIndex).reduce((sum, s) => sum + s.songs.length, 0) + 1;
            const breakInfo = setIndex < sets.length - 1 ? set.breakAfter?.info : undefined;
            return (
              <div key={set.number} className="setlist-print-set">
                {sets.length > 1 && (
                  <h2 className="setlist-print-set-heading">
                    {t('setlists.setNumber', { number: set.number })}
                    {set.durationSeconds > 0 && <span className="setlist-print-set-time"> · {formatDuration(set.durationSeconds)}</span>}
                  </h2>
                )}
                <ol className="setlist-print-list" start={firstPosition}>
                  {set.songs.map((song) => {
                    const meta = songMetaLine(song);
                    const note = setlist.songNotes?.[song.id]?.trim();
                    return (
                      <li key={song.id}>
                        <span className="setlist-print-song-title">{song.title}</span>
                        {song.artist && <span className="setlist-print-song-artist"> — {song.artist}</span>}
                        {meta && <span className="setlist-print-song-meta"> ({meta})</span>}
                        {note && <span className="setlist-print-song-note">{note}</span>}
                      </li>
                    );
                  })}
                </ol>
                {breakInfo && (
                  <p className="setlist-print-break">
                    {breakInfo.label?.trim() || t('setlists.breakDefault')}
                    {breakInfo.minutes ? ` · ${t('setlists.breakMinutes', { minutes: breakInfo.minutes })}` : ''}
                  </p>
                )}
              </div>
            );
          })
        ) : (
          <div className="setlist-print-charts">
            {setlistSongs.map((song, index) => (
              <article key={song.id} className="setlist-print-chart">
                <header className="setlist-print-chart-header">
                  <h2>
                    <span className="setlist-print-chart-number">{index + 1}.</span> {song.title}
                  </h2>
                  <p className="setlist-print-chart-meta">
                    {song.artist && <span>{song.artist}</span>}
                    <LanguageBadge code={song.language} />
                    {songMetaLine(song) && <span>{songMetaLine(song)}</span>}
                  </p>
                  {setlist.songNotes?.[song.id]?.trim() && (
                    <p className="setlist-print-chart-note">{setlist.songNotes[song.id]}</p>
                  )}
                </header>
                <ChordDisplay
                  chordpro={song.chordpro}
                  transpose={song.preferredTranspose ?? 0}
                  showChords
                  hideMetaDirectives
                />
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
