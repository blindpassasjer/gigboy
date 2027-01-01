import type { InputList, StageplotItem } from '../types';
import { stageplotChannelNumbers, stageplotItemBadge, stageplotLists, type StageplotListEntry } from '../lib/stageplotIcons';
import { emailHref, phoneHref } from '../lib/gigs';
import { formatDate } from '../i18n/format';
import SongHandNotesOverlay from './SongHandNotesOverlay';
import StageplotPicture from './StageplotPicture';
import { useTranslation } from 'react-i18next';

interface Props {
  rider: InputList;
  bandName?: string;
  bandLogo?: string;
}

interface Column {
  key: string;
  title: string;
  value: (item: StageplotItem) => string;
}

/** Equal items are written once with a count: "Power × 3". */
function countEqual(lines: string[]): string[] {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, count]) => (count > 1 ? `${line} × ${count}` : line));
}

/** What the sound engineer gets: stage, input list, monitor mixes and notes, made to fit one A4 page. */
export default function RiderSheet({ rider, bandName, bandLogo }: Props) {
  const { t } = useTranslation();
  const phoneLink = phoneHref(rider.contactPhone ?? '');
  const emailLink = emailHref(rider.contactEmail ?? '');
  const items = rider.items ?? [];
  const drawingLayers = rider.drawingLayers ?? [];
  const { inputs, monitors, others } = stageplotLists(items);

  const broughtBy = (item: StageplotItem) => (item.broughtBy ? t(`stageplot.${item.broughtBy}`) : '');
  const text = (value?: string) => value?.trim() ?? '';
  const filled = (columns: Column[], entries: StageplotListEntry[]) => (
    columns.filter((column) => entries.some(({ item }) => column.value(item)))
  );

  // A column nobody has filled in would only take room from the others.
  const inputColumns = filled([
    { key: 'label', title: t('stageplot.source'), value: (item) => text(item.label) || t('stageplot.untitled') },
    { key: 'player', title: t('stageplot.player'), value: (item) => text(item.player) },
    { key: 'mic', title: t('stageplot.mic'), value: (item) => text(item.mic) },
    { key: 'phantom', title: t('stageplot.phantomShort'), value: (item) => (item.phantom ? t('stageplot.yes') : '') },
    { key: 'stand', title: t('stageplot.stand'), value: (item) => text(item.stand) },
    { key: 'broughtBy', title: t('stageplot.broughtByShort'), value: broughtBy },
    { key: 'notes', title: t('stageplot.notes'), value: (item) => text(item.description) },
  ], inputs);
  const monitorColumns = filled([
    { key: 'label', title: t('stageplot.type'), value: (item) => text(item.label) || t('stageplot.untitled') },
    { key: 'player', title: t('stageplot.for'), value: (item) => text(item.player) },
    { key: 'hear', title: t('stageplot.wantsToHear'), value: (item) => text(item.description) },
    { key: 'stand', title: t('stageplot.stand'), value: (item) => text(item.stand) },
    { key: 'broughtBy', title: t('stageplot.broughtByShort'), value: broughtBy },
  ], monitors);
  const otherLines = countEqual(others.map(({ item }) => {
    const details = [item.player, item.description, item.mic, item.stand, broughtBy(item)].map((value) => text(value)).filter(Boolean).join(', ');
    return `${text(item.label) || t('stageplot.untitled')}${details ? ` (${details})` : ''}`;
  }));

  const channelCount = inputs.reduce((sum, { item }) => sum + (stageplotChannelNumbers(item.channel).length || 1), 0);
  const powerCount = others.filter(({ item }) => item.kind === 'power').length;
  const summary = [
    channelCount > 0 && t('riderSheet.inputCount', { number: channelCount }),
    monitors.length > 0 && t('riderSheet.mixCount', { number: monitors.length }),
    powerCount > 0 && t('riderSheet.powerCount', { number: powerCount }),
  ].filter(Boolean).join(' · ');

  const table = (numberTitle: string, columns: Column[], entries: StageplotListEntry[]) => (
    <div className="rider-sheet-table">
      <table>
        <thead>
          <tr><th>{numberTitle}</th>{columns.map((column) => <th key={column.key}>{column.title}</th>)}</tr>
        </thead>
        <tbody>
          {entries.map(({ item, index }) => (
            <tr key={item.id}>
              <td>{stageplotItemBadge(item, index).value}</td>
              {columns.map((column) => <td key={column.key}>{column.value(item)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <article className="rider-sheet">
      <header className="rider-sheet-header">
        {bandLogo ? <img src={bandLogo} alt="" className="rider-sheet-logo" /> : null}
        <div>
          <h1>{bandName || rider.name}</h1>
          {bandName ? <p>{rider.name}</p> : null}
          {summary ? <p>{summary}</p> : null}
        </div>
        {rider.contactName || rider.contactPhone || rider.contactEmail ? (
          <address>
            {rider.contactName ? <strong>{rider.contactName}</strong> : null}
            {rider.contactPhone ? (phoneLink ? <a href={phoneLink}>{rider.contactPhone}</a> : <span>{rider.contactPhone}</span>) : null}
            {rider.contactEmail ? (emailLink ? <a href={emailLink}>{rider.contactEmail}</a> : <span>{rider.contactEmail}</span>) : null}
          </address>
        ) : null}
      </header>

      {items.length > 0 || drawingLayers.length > 0 ? (
        <div className="rider-sheet-stage-scroll">
          <div className="rider-sheet-stage">
            <StageplotPicture items={items} />
            {drawingLayers.length > 0 ? (
              <SongHandNotesOverlay visible drawEnabled={false} notes={drawingLayers} myStrokes={[]} onMyStrokesChange={() => {}} />
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="rider-sheet-lists">
        {inputs.length > 0 ? (
          <section>
            <h2>{t('stageplot.inputList')}</h2>
            {table(t('stageplot.channelShort'), inputColumns, inputs)}
          </section>
        ) : null}
        {monitors.length > 0 || otherLines.length > 0 ? (
          <div>
            {monitors.length > 0 ? (
              <section>
                <h2>{t('stageplot.monitorMixes')}</h2>
                {table(t('stageplot.mix'), monitorColumns, monitors)}
              </section>
            ) : null}
            {otherLines.length > 0 ? (
              <section>
                <h2>{t('stageplot.alsoOnStage')}</h2>
                <ul>{otherLines.map((line) => <li key={line}>{line}</li>)}</ul>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      {rider.logisticsNotes || rider.hospitalityNotes ? (
        <div className="rider-sheet-notes">
          {rider.logisticsNotes ? <section><h2>{t('rider.logistics')}</h2><p>{rider.logisticsNotes}</p></section> : null}
          {rider.hospitalityNotes ? <section><h2>{t('rider.hospitality')}</h2><p>{rider.hospitalityNotes}</p></section> : null}
        </div>
      ) : null}

      <footer className="rider-sheet-footer">
        {rider.updatedAt ? <span>{t('riderSheet.lastChanged', { date: formatDate(rider.updatedAt, { dateStyle: 'long' }) })}</span> : <span />}
        <span>{t('riderSheet.madeWith')}</span>
      </footer>
    </article>
  );
}
