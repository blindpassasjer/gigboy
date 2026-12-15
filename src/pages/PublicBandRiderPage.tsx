import i18n from '../i18n';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { dataClient } from '../lib/dataClient';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { InputList, SongHandNoteDocument, StageplotItem } from '../types';
import SongHandNotesOverlay from '../components/SongHandNotesOverlay';
import {
  stageplotIconForKind,
  stageplotItemDisplayScale,
  stageplotItemBadge,
  stageplotItemBadgeCorner,
  stageplotIsOutputKind,
  compareStageplotItemsByChannel,
} from '../lib/stageplotIcons';
import { useTranslation } from 'react-i18next';

type Status = 'loading' | 'not-found' | 'error' | 'ready';

interface StageplotData {
  items: StageplotItem[];
  drawingLayers: SongHandNoteDocument[];
}

function normalizeItem(raw: unknown): StageplotItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.id !== 'string') return null;
  return {
    id: data.id,
    kind: typeof data.kind === 'string' ? data.kind : 'custom',
    label: typeof data.label === 'string' ? data.label : i18n.t('publicRider.item'),
    x: typeof data.x === 'number' ? data.x : 0.5,
    y: typeof data.y === 'number' ? data.y : 0.5,
    rotation: typeof data.rotation === 'number' && Number.isFinite(data.rotation)
      ? ((data.rotation % 360) + 360) % 360
      : 0,
    scale: typeof data.scale === 'number' && Number.isFinite(data.scale) ? data.scale : undefined,
    color: typeof data.color === 'string' ? data.color : undefined,
    channel: typeof data.channel === 'string' ? data.channel : undefined,
    description: typeof data.description === 'string' ? data.description : undefined,
    stand: typeof data.stand === 'string' ? data.stand : undefined,
    noChannel: data.noChannel === true ? true : undefined,
  };
}

function normalizeLayer(raw: unknown): SongHandNoteDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.authorUid !== 'string') return null;
  const viewportRaw = data.viewport && typeof data.viewport === 'object'
    ? (data.viewport as Record<string, unknown>)
    : {};
  return {
    authorUid: data.authorUid,
    authorName: typeof data.authorName === 'string' ? data.authorName : null,
    authorAvatar: typeof data.authorAvatar === 'string' ? data.authorAvatar : null,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    viewport: {
      width: typeof viewportRaw.width === 'number' ? viewportRaw.width : 1,
      height: typeof viewportRaw.height === 'number' ? viewportRaw.height : 1,
    },
    strokes: Array.isArray(data.strokes) ? (data.strokes as SongHandNoteDocument['strokes']) : [],
  };
}

function renderPublicLegendRow(item: StageplotItem, index: number) {
  const badge = stageplotItemBadge(item, index);
  const meta = [item.description?.trim(), item.stand?.trim()].filter(Boolean).join(' · ');
  const numberClassName = `stageplot-legend-number${badge.isChannel ? (stageplotIsOutputKind(item.kind) ? ' stageplot-legend-number--output' : ' stageplot-legend-number--input') : ' stageplot-legend-number--index'}`;
  return (
    <li key={item.id}>
      <div className="stageplot-legend-row stageplot-legend-row--static" style={{ color: item.color ?? 'var(--text)' }}>
        <span className="stageplot-legend-row-main">
          <span className={numberClassName}>
            {badge.value}
          </span>
          <img
            src={stageplotIconForKind(item.kind)}
            alt=""
            aria-hidden="true"
            className="stageplot-instrument-icon stageplot-instrument-icon--legend"
          />
          <span className="stageplot-legend-label">{item.label || i18n.t('stageplot.untitled')}</span>
        </span>
        {meta ? <span className="stageplot-legend-meta">{meta}</span> : null}
      </div>
    </li>
  );
}

// Items marked "no channel" (e.g. a player position — the amp gets the
// channel, not the performer) aren't part of the actual patch list, so they
// get a lightweight unnumbered reference row instead of a legend slot, just
// enough to identify the icon on the diagram.
function renderPublicReferenceRow(item: StageplotItem) {
  return (
    <li key={item.id} className="stageplot-reference-row" style={{ color: item.color ?? 'var(--text)' }}>
      <img
        src={stageplotIconForKind(item.kind)}
        alt=""
        aria-hidden="true"
        className="stageplot-instrument-icon stageplot-instrument-icon--legend"
      />
      <span className="stageplot-legend-label">{item.label || i18n.t('stageplot.untitled')}</span>
    </li>
  );
}

export default function PublicBandRiderPage() {
  const { t } = useTranslation();
  const { bandId, riderId } = useParams<{ bandId: string; riderId: string }>();
  const [status, setStatus] = useState<Status>('loading');
  const [rider, setRider] = useState<InputList | null>(null);
  const [stageplot, setStageplot] = useState<StageplotData | null>(null);
  const [bandLogo, setBandLogo] = useState<string | undefined>();

  useDocumentTitle(rider ? `${rider.name}${rider.bandName ? ` — ${rider.bandName}` : ''}` : t('rider.technicalRider'));

  useEffect(() => {
    if (!bandId || !riderId) {
      setStatus('error');
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        const result = await dataClient.publicRiders.get(bandId, riderId);
        if (cancelled) return;

        if (!result) {
          setStatus('not-found');
          return;
        }

        setRider(result.rider);
        setBandLogo(result.bandLogo ?? undefined);

        const items = Array.isArray(result.rider.items)
          ? result.rider.items.map(normalizeItem).filter((entry): entry is StageplotItem => Boolean(entry))
          : [];
        const drawingLayers = Array.isArray(result.rider.drawingLayers)
          ? result.rider.drawingLayers.map(normalizeLayer).filter((entry): entry is SongHandNoteDocument => Boolean(entry))
          : [];

        if (items.length > 0 || drawingLayers.length > 0) {
          setStageplot({ items, drawingLayers });
        }

        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [bandId, riderId]);

  if (status === 'loading') {
    return <div className="public-setlist-page public-setlist-page--wide"><p className="public-setlist-status">{t('publicRider.loading')}</p></div>;
  }

  if (status === 'not-found') {
    return <div className="public-setlist-page public-setlist-page--wide"><p className="public-setlist-status">{t('bandErrors.technicalRiderNotFound')}</p></div>;
  }

  if (status === 'error' || !rider) {
    return <div className="public-setlist-page public-setlist-page--wide"><p className="public-setlist-status">{t('publicRider.loadFailed')}</p></div>;
  }

  const stageplotItems = stageplot?.items ?? [];
  const stageplotInputListItems = stageplotItems
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !stageplotIsOutputKind(item.kind) && !item.noChannel)
    .sort(compareStageplotItemsByChannel);
  const stageplotOutputListItems = stageplotItems
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => stageplotIsOutputKind(item.kind) && !item.noChannel)
    .sort(compareStageplotItemsByChannel);
  const stageplotReferenceItems = stageplotItems.filter((item) => item.noChannel === true);

  return (
    <main className="public-setlist-page public-setlist-page--wide technical-rider-public-page">
      <header className="public-setlist-header public-share-header">
        <Link to="/" className="public-page-nav-brand public-page-nav-brand--large"><BrandLogo size={26} /><BrandMark size={22} /></Link>
        <div className="public-share-branding-row public-share-branding-row--header">
          {(rider.bandName || bandLogo) ? (
            <div className="public-share-band-stack public-share-band-stack--header">
              {bandLogo ? (
                <img
                  src={bandLogo}
                  alt={t('publicPressKit.logoAlt', { band: rider.bandName ?? t('bandDetail.band') })}
                  className="public-setlist-band-logo public-setlist-band-logo--large"
                  loading="lazy"
                />
              ) : null}
              {rider.bandName ? <p className="public-share-band-name">{rider.bandName}</p> : null}
            </div>
          ) : null}
        </div>
        <h1 className="public-setlist-title">
          {rider.icon ? <span aria-hidden="true">{rider.icon} </span> : null}
          {rider.name}
        </h1>
      </header>

      <div className="public-presskit-body">
        {stageplot && (stageplot.items.length > 0 || stageplot.drawingLayers.length > 0) ? (
          <section className="technical-rider-section technical-rider-public-section">
            <h2>{t('rider.stagePlot')}</h2>
          <div className="stageplot-content-row">
          <div className="stageplot-stage song-notes-stage stageplot-stage--public">
            <div className="stageplot-stage-grid" />
            <div className="stageplot-front-edge" aria-hidden="true" />
            <div className="stageplot-audience-marker" aria-label={t('stageplot.audienceSide')}>
              {t('stageplot.audience')}
            </div>
            {stageplot.items.map((item, index) => {
              const badge = stageplotItemBadge(item, index);
              return (
              <div
                key={item.id}
                className="stageplot-item stageplot-item--public"
                style={{
                  left: `${item.x * 100}%`,
                  top: `${item.y * 100}%`,
                  color: item.color ?? 'var(--text)',
                  ['--item-scale' as string]: stageplotItemDisplayScale(item),
                }}
              >
                <div
                  className="stageplot-item-icon-wrap"
                  style={{ transform: `rotate(${item.rotation ?? 0}deg)` }}
                >
                  <img
                    src={stageplotIconForKind(item.kind)}
                    alt=""
                    aria-hidden="true"
                    className="stageplot-instrument-icon stageplot-instrument-icon--item"
                  />
                </div>
                {item.noChannel ? null : (
                  <span
                    className={`stageplot-item-number stageplot-item-number--${stageplotItemBadgeCorner(item, stageplot.items)}${badge.isChannel ? (stageplotIsOutputKind(item.kind) ? ' stageplot-item-number--output' : ' stageplot-item-number--input') : ' stageplot-item-number--index'}`}
                    aria-hidden="true"
                  >
                    {badge.value}
                  </span>
                )}
              </div>
              );
            })}
            <SongHandNotesOverlay
              visible
              drawEnabled={false}
              notes={stageplot.drawingLayers}
              myStrokes={[]}
              onMyStrokesChange={() => {}}
            />
          </div>
          {stageplotInputListItems.length > 0 || stageplotOutputListItems.length > 0 ? (
            <div className="stageplot-legend-section">
              {stageplotInputListItems.length > 0 ? (
                <div className="stageplot-legend-group">
                  <div className="stageplot-legend-heading">{t('stageplot.inputs')}</div>
                  <ol className="stageplot-legend">
                    {stageplotInputListItems.map(({ item, index }) => renderPublicLegendRow(item, index))}
                  </ol>
                </div>
              ) : null}
              {stageplotInputListItems.length > 0 && stageplotOutputListItems.length > 0 ? (
                <div className="stageplot-legend-divider" aria-hidden="true" />
              ) : null}
              {stageplotOutputListItems.length > 0 ? (
                <div className="stageplot-legend-group">
                  <div className="stageplot-legend-heading">{t('stageplot.monitors')}</div>
                  <ol className="stageplot-legend">
                    {stageplotOutputListItems.map(({ item, index }) => renderPublicLegendRow(item, index))}
                  </ol>
                </div>
              ) : null}
            </div>
          ) : null}
          </div>
          {stageplotReferenceItems.length > 0 ? (
            <div className="stageplot-reference-group">
              <div className="stageplot-legend-heading">{t('stageplot.alsoOnStage')}</div>
              <ul className="stageplot-reference-list">
                {stageplotReferenceItems.map((item) => renderPublicReferenceRow(item))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

        {rider.logisticsNotes ? (
          <section className="technical-rider-section technical-rider-public-section">
            <h2>{t('rider.logistics')}</h2>
            <p className="technical-rider-notes-view">{rider.logisticsNotes}</p>
          </section>
        ) : null}

        {rider.hospitalityNotes ? (
          <section className="technical-rider-section technical-rider-public-section">
            <h2>{t('rider.hospitality')}</h2>
            <p className="technical-rider-notes-view">{rider.hospitalityNotes}</p>
          </section>
        ) : null}
      </div>

      <footer className="footer"><BrandLogo size={14} className="footer-logo" />{t('app.footerTagline')}</footer>
    </main>
  );
}
