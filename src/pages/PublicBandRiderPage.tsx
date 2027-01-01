import i18n from '../i18n';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import BrandMark from '../components/BrandMark';
import BrandLogo from '../components/BrandLogo';
import { dataClient } from '../lib/dataClient';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { InputList, SongHandNoteDocument, StageplotItem } from '../types';
import RiderSheet from '../components/RiderSheet';
import { useTranslation } from 'react-i18next';

type Status = 'loading' | 'not-found' | 'error' | 'ready';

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
    player: typeof data.player === 'string' ? data.player : undefined,
    mic: typeof data.mic === 'string' ? data.mic : undefined,
    phantom: data.phantom === true ? true : undefined,
    broughtBy: data.broughtBy === 'venue' || data.broughtBy === 'band' ? data.broughtBy : undefined,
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

export default function PublicBandRiderPage() {
  const { t } = useTranslation();
  const { bandId, riderId } = useParams<{ bandId: string; riderId: string }>();
  const [status, setStatus] = useState<Status>('loading');
  const [rider, setRider] = useState<InputList | null>(null);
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

        const items = Array.isArray(result.rider.items)
          ? result.rider.items.map(normalizeItem).filter((entry): entry is StageplotItem => Boolean(entry))
          : [];
        const drawingLayers = Array.isArray(result.rider.drawingLayers)
          ? result.rider.drawingLayers.map(normalizeLayer).filter((entry): entry is SongHandNoteDocument => Boolean(entry))
          : [];

        setRider({ ...result.rider, items, drawingLayers });
        setBandLogo(result.bandLogo ?? undefined);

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

  return (
    <main className="public-setlist-page public-setlist-page--wide technical-rider-public-page">
      <div className="rider-print-toolbar">
        <Link to="/" className="public-page-nav-brand public-page-nav-brand--large"><BrandLogo size={26} /><BrandMark size={22} /></Link>
        <button type="button" className="btn btn--primary" onClick={() => window.print()}>
          <Printer size={14} aria-hidden="true" /> {t('setlistPages.printPdf')}
        </button>
      </div>
      <RiderSheet rider={rider} bandName={rider.bandName} bandLogo={bandLogo} />
      <footer className="footer"><BrandLogo size={14} className="footer-logo" />{t('app.footerTagline')}</footer>
    </main>
  );
}
