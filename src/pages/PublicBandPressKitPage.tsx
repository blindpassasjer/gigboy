import { dateLocale, formatDate } from '../i18n/format';
import i18n from '../i18n';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDownToLine, ChevronLeft, ChevronRight, Download, Mail, X } from 'lucide-react';
import DOMPurify from 'dompurify';
import BrandLogo from '../components/BrandLogo';
import { dataClient } from '../lib/dataClient';
import type { PublicTourDate } from '../lib/dataClient/types';
import { generatePressKitZip } from '../lib/pressKitZip';
import { saveBlob } from '../lib/download';
import { linkLabel, parsePressKitMedia, normalizePresaveUrl } from '../utils/pressKitMedia';
import { richTextToPlain } from '../utils/richTextToPlain';
import { emailHref, phoneHref } from '../lib/gigs';
import toast from '../utils/anchoredToast';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

/**
 * Normalized shape this page renders, adapted from `DataClient['publicPressKits']['get']`'s
 * `{ kit, bandName, bandLogo, images }` response — the band press kit's rich text is a single
 * HTML blob rather than the old multi-stageplot/rider `texts` array, and only the video/presave
 * URLs the owner selected for public sharing are included.
 */
interface PublicPressKitPayload {
  bandName: string;
  bandLogo?: string;
  createdAt?: string;
  texts: Array<{ title: string; body: string }>;
  /** `url` is the original; the smaller copies are what the page shows. */
  images: Array<{ id: string; title: string; url: string; smallUrl: string; largeUrl: string; mimeType: string }>;
  videoUrls: string[];
  presaveReleaseName?: string;
  presaveReleaseDate?: string;
  presaveUrls: string[];
  tourDates: PublicTourDate[];
  tagline?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  links: string[];
}

/** Web links only: these become hrefs on a public page. */
const isWebLink = (url: string) => /^https?:\/\//i.test(url) && normalizePresaveUrl(url) !== null;

async function fetchPublicPressKit(token: string): Promise<PublicPressKitPayload> {
  const result = await dataClient.publicPressKits.get(token);
  if (!result) throw new Error(i18n.t('serverErrors.pressKitNotFound'));
  const { kit, bandName, bandLogo, images, tourDates } = result;
  return {
    bandName,
    bandLogo: bandLogo ?? undefined,
    createdAt: kit.createdAt,
    // An emptied text is still a paragraph to the editor.
    texts: kit.richText && richTextToPlain(kit.richText) ? [{ title: kit.name, body: kit.richText }] : [],
    images: images.map((image) => ({
      id: image.id, title: image.title, url: image.url, mimeType: image.mimeType,
      smallUrl: image.smallUrl ?? image.url, largeUrl: image.largeUrl ?? image.url,
    })),
    videoUrls: kit.selectedVideoUrls ?? kit.videoUrls ?? [],
    presaveReleaseName: kit.presaveReleaseName,
    presaveReleaseDate: kit.presaveReleaseDate,
    presaveUrls: (kit.selectedPresaveUrls ?? kit.presaveUrls ?? []).filter(isWebLink),
    tourDates: tourDates ?? [],
    tagline: kit.tagline?.trim(),
    contactName: kit.contactName?.trim(),
    contactPhone: kit.contactPhone?.trim(),
    contactEmail: kit.contactEmail?.trim(),
    links: (kit.links ?? []).filter(isWebLink),
  };
}

/** "Sat 14 Nov 2026, 20:00" in the gig's own timezone, falling back to the viewer's if that zone is unknown. */
function formatTourDate(date: PublicTourDate): string {
  const when = new Date(date.startsAt);
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  };
  try {
    return when.toLocaleString(dateLocale(), { ...options, timeZone: date.timezone ?? undefined });
  } catch {
    return when.toLocaleString(dateLocale(), options);
  }
}

/** "2027-02-01" as "1 February 2027" in the reader's language. */
function formatReleaseDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? date : formatDate(day, { dateStyle: 'long', timeZone: 'UTC' });
}

function slugifyFileName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'press-kit';
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer nofollow');
  }
});

function sanitizePressKitHtml(raw: string): string {
  if (!raw.trim()) return '';
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: ['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'u', 's', 'code', 'pre', 'blockquote', 'br', 'hr', 'a'],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
    FORCE_BODY: true,
    ALLOW_DATA_ATTR: false,
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  void saveBlob(blob, filename);
}

function inferImageExtension(url: string, mimeType: string): string {
  const normalizedMime = mimeType.split(';')[0].trim().toLowerCase();
  const fromMime = normalizedMime.startsWith('image/') ? normalizedMime.slice(6) : '';
  if (fromMime) return fromMime;

  const pathname = new URL(url, window.location.origin).pathname;
  const fileName = pathname.split('/').pop() ?? '';
  const ext = fileName.includes('.') ? fileName.split('.').pop() ?? '' : '';
  return ext.toLowerCase() || 'jpg';
}

export default function PublicBandPressKitPage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyDownload, setBusyDownload] = useState(false);
  const [downloadingImage, setDownloadingImage] = useState<string | null>(null);
  const [openPhoto, setOpenPhoto] = useState<number | null>(null);
  const [payload, setPayload] = useState<PublicPressKitPayload | null>(null);

  useDocumentTitle(payload ? t('publicPressKit.docTitle', { band: payload.bandName }) : t('publicPressKit.title'));

  useEffect(() => {
    if (!token) {
      setError(i18n.t('publicPressKit.missingToken'));
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    void fetchPublicPressKit(token)
      .then((result) => {
        if (!isMounted) return;
        setPayload(result);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : i18n.t('publicPressKit.loadFailed'));
      })
      .finally(() => {
        if (!isMounted) return;
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleImageDownload = async (url: string, title: string) => {
    setDownloadingImage(url);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(t('pressKit.downloadFailed'));
      const blob = await response.blob();
      const ext = inferImageExtension(url, blob.type);
      triggerBlobDownload(blob, `${slugifyFileName(title)}.${ext}`);
    } catch {
      toast.error(t('pressKit.downloadFailed'));
    } finally {
      setDownloadingImage(null);
    }
  };

  const handleDownload = async () => {
    if (!payload) return;
    setBusyDownload(true);
    try {
      const blob = await generatePressKitZip({
        bandName: payload.bandName,
        stageplots: [],
        riders: [],
        texts: payload.texts,
        images: payload.images,
        videoUrls: payload.videoUrls,
        presaveReleaseName: payload.presaveReleaseName,
        presaveReleaseDate: payload.presaveReleaseDate,
        presaveUrls: payload.presaveUrls,
        tagline: payload.tagline,
        contactName: payload.contactName,
        contactPhone: payload.contactPhone,
        contactEmail: payload.contactEmail,
        links: payload.links,
        tourDates: payload.tourDates,
        generatedAt: new Date().toISOString(),
      });
      triggerBlobDownload(blob, `${slugifyFileName(payload.bandName)}-press-kit.zip`);
    } catch {
      toast.error(t('rider.zipFailed'));
    } finally {
      setBusyDownload(false);
    }
  };

  useEffect(() => {
    if (openPhoto === null) return;
    const count = payload?.images.length ?? 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPhoto(null);
      if (event.key === 'ArrowRight') setOpenPhoto((openPhoto + 1) % count);
      if (event.key === 'ArrowLeft') setOpenPhoto((openPhoto + count - 1) % count);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openPhoto, payload]);

  if (loading) {
    return <main className="public-setlist-page"><p className="public-setlist-status">{t('publicPressKit.loading')}</p></main>;
  }

  if (error || !payload) {
    return <main className="public-setlist-page"><p className="public-setlist-status">{error ?? t('serverErrors.pressKitNotFound')}</p></main>;
  }

  const hasTexts = payload.texts.length > 0;
  const hasImages = payload.images.length > 0;
  const hasPresaves = payload.presaveUrls.length > 0;
  const hasDates = payload.tourDates.length > 0;
  const hasContact = Boolean(payload.contactName || payload.contactEmail || payload.contactPhone);
  const hasLinks = payload.links.length > 0;
  const emailLink = emailHref(payload.contactEmail ?? '');
  const phoneLink = phoneHref(payload.contactPhone ?? '');
  const heroImage = payload.images[0];
  const photo = openPhoto === null ? undefined : payload.images[openPhoto];
  const media = payload.videoUrls.flatMap((url) => parsePressKitMedia(url) ?? []);
  const mediaTitle = {
    youtube: t('publicPressKit.youtubeVideo'), vevo: t('publicPressKit.vevoVideo'), vimeo: t('publicPressKit.vimeoVideo'),
    spotify: t('mediaPlayer.spotify'), soundcloud: t('pressKit.soundcloudPlayer'),
  };
  // Group by tour (dates arrive soonest-first), with single gigs that have no tour under "Other dates". When all
  // dates share one label there's nothing to separate, so no heading is shown.
  const dateGroups = (() => {
    const groups = new Map<string, PublicTourDate[]>();
    for (const date of payload.tourDates) {
      const label = date.tourName ?? t('publicPressKit.otherDates');
      groups.set(label, [...(groups.get(label) ?? []), date]);
    }
    const single = groups.size === 1;
    return [...groups].map(([label, dates]) => ({ label: single ? null : label, dates }));
  })();

  return (
    <main className="presskit">
      <header className={`presskit-hero${heroImage ? ' presskit-hero--photo' : ''}`}>
        {heroImage && <img className="presskit-hero-image" src={heroImage.largeUrl} alt="" fetchPriority="high" />}
        <div className="presskit-wrap">
          <div className="presskit-name">
            {payload.bandLogo && <img src={payload.bandLogo} alt={t('publicPressKit.logoAlt', { band: payload.bandName })} />}
            <h1>{payload.bandName || t('publicPressKit.title')}</h1>
          </div>
          {payload.tagline && <p className="presskit-tagline">{payload.tagline}</p>}
          <div className="presskit-actions">
            {hasContact && (
              <a className="btn btn--primary" href="#contact">
                <Mail size={16} aria-hidden="true" />
                <span>{t('rider.contact')}</span>
              </a>
            )}
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void handleDownload()}
              disabled={busyDownload}
              title={t('publicPressKit.downloadZipTitle')}
            >
              <Download size={16} aria-hidden="true" />
              <span>{busyDownload ? t('publicPressKit.downloading') : t('songView.download')}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="presskit-wrap">
        {(hasTexts || hasContact || hasLinks) && (
          <div className={`presskit-intro${hasTexts && (hasContact || hasLinks) ? ' presskit-intro--two' : ''}`}>
            {payload.texts.map((entry) => (
              <article
                key={entry.title}
                className="public-presskit-rich-text"
                dangerouslySetInnerHTML={{ __html: sanitizePressKitHtml(entry.body) || `<p>${escapeHtml(entry.body)}</p>` }}
              />
            ))}
            {(hasContact || hasLinks) && (
              <aside className="presskit-contact" id="contact">
                {hasContact && (
                  <>
                    <h2>{t('publicPressKit.bookingAndPress')}</h2>
                    {payload.contactName && <p>{payload.contactName}</p>}
                    {payload.contactEmail && <p>{emailLink ? <a href={emailLink}>{payload.contactEmail}</a> : payload.contactEmail}</p>}
                    {payload.contactPhone && <p>{phoneLink ? <a href={phoneLink}>{payload.contactPhone}</a> : payload.contactPhone}</p>}
                  </>
                )}
                {hasLinks && (
                  <ul className="presskit-links">
                    {payload.links.map((url) => (
                      <li key={url}><a href={url} target="_blank" rel="noreferrer">{linkLabel(url)}</a></li>
                    ))}
                  </ul>
                )}
              </aside>
            )}
          </div>
        )}

        {media.length > 0 && (
          <section className="presskit-section">
            <h2>{t('pressKit.musicVideos')}</h2>
            <div className="presskit-media">
              {media.map(({ provider, originalUrl, embedUrl, embedHeight }) => (
                <iframe
                  key={originalUrl}
                  src={embedUrl}
                  title={mediaTitle[provider]}
                  height={embedHeight}
                  className={embedHeight ? undefined : 'presskit-video'}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ))}
            </div>
          </section>
        )}

        {hasImages && (
          <section className="presskit-section">
            <h2>{t('publicPressKit.photos')}</h2>
            <ul className="presskit-photos">
              {payload.images.map((entry, index) => (
                <li key={entry.id}>
                  <button type="button" className="presskit-photo" onClick={() => setOpenPhoto(index)} aria-label={t('bandSettings.preview', { title: entry.title })}>
                    <img src={entry.smallUrl} alt={entry.title} loading="lazy" />
                  </button>
                  <button
                    type="button"
                    className="presskit-photo-download"
                    disabled={downloadingImage === entry.url}
                    onClick={() => void handleImageDownload(entry.url, entry.title)}
                    title={t('publicPressKit.downloadHighRes')}
                    aria-label={t('pressKit.downloadTitle', { title: entry.title })}
                  >
                    <ArrowDownToLine size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {hasDates && (
          <section className="presskit-section">
            <h2>{t('publicPressKit.upcomingDates')}</h2>
            {dateGroups.map((group) => (
              <div key={group.label ?? 'ungrouped'}>
                {group.label && <h3>{group.label}</h3>}
                <ul className="presskit-dates">
                  {group.dates.map((date) => (
                    <li key={date.id}>
                      <strong>{formatTourDate(date)}</strong>
                      <span>{date.title}</span>
                      <span className="presskit-muted">{[date.venue, date.address].filter(Boolean).join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {hasPresaves && (
          <section className="presskit-section">
            <h2>{payload.presaveReleaseName || t('publicPressKit.presaveDefault')}</h2>
            <div className="presskit-release">
              {payload.presaveReleaseDate && <p>{t('publicPressKit.outOn', { date: formatReleaseDate(payload.presaveReleaseDate) })}</p>}
              <ul className="presskit-links">
                {payload.presaveUrls.map((url) => (
                  <li key={url}><a href={url} target="_blank" rel="noreferrer">{linkLabel(url)}</a></li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {!hasTexts && !hasImages && media.length === 0 && !hasPresaves && !hasDates && !hasContact && !hasLinks && (
          <p className="public-setlist-status">{t('publicPressKit.empty')}</p>
        )}
      </div>

      <footer className="presskit-footer"><Link to="/"><BrandLogo size={14} />{t('riderSheet.madeWith')}</Link></footer>

      {photo && (
        <div className="image-lightbox-overlay" onClick={() => setOpenPhoto(null)} role="dialog" aria-modal="true" aria-label={t('bandSettings.previewOf', { title: photo.title })}>
          <div className="image-lightbox" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="image-lightbox-close" onClick={() => setOpenPhoto(null)} aria-label={t('bandSettings.closePreview')} autoFocus>
              <X size={18} aria-hidden="true" />
            </button>
            <img src={photo.largeUrl} alt={photo.title} className="image-lightbox-image" />
            <div className="presskit-lightbox-actions">
              {payload.images.length > 1 && (
                <button type="button" className="btn btn--secondary" onClick={() => setOpenPhoto((openPhoto! + payload.images.length - 1) % payload.images.length)} aria-label={t('concert.previous')}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="btn btn--secondary" disabled={downloadingImage === photo.url} onClick={() => void handleImageDownload(photo.url, photo.title)}>
                <ArrowDownToLine size={16} aria-hidden="true" />
                <span>{downloadingImage === photo.url ? t('publicPressKit.downloading') : t('songView.download')}</span>
              </button>
              {payload.images.length > 1 && (
                <button type="button" className="btn btn--secondary" onClick={() => setOpenPhoto((openPhoto! + 1) % payload.images.length)} aria-label={t('concert.next')}>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
