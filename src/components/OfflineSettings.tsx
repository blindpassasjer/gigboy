import { CloudDownload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useBands } from '../context/BandsContext';
import { useOffline } from '../hooks/useOffline';
import {
  offlineItemBytes,
  offlineKey,
  offlineSupported,
  offlineTotalBytes,
  removeOffline,
  setIncludeRecordings,
} from '../lib/offline/offlineItems';

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}

/** Profile-page card: what is saved on this device, how much space it takes, and removing it. */
export default function OfflineSettings() {
  const { t } = useTranslation();
  const { bands } = useBands();
  const { items, includeRecordings } = useOffline();
  const supported = offlineSupported();

  return (
    <section className="profile-settings-card">
      <div className="profile-section-heading">
        <div>
          <h2><CloudDownload size={18} aria-hidden="true" /> {t('offline.title')}</h2>
          <p className="profile-settings-muted">{t(supported ? 'offline.description' : 'offline.unsupported')}</p>
        </div>
      </div>
      {supported && (
        <>
          <div className="profile-pref-row offline-recordings-row">
            <div className="profile-pref-label" id="offline-recordings-label">
              {t('offline.recordings')}
              <span className="profile-settings-muted">{t('offline.recordingsHint')}</span>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="profile-pref-switch"
              checked={includeRecordings}
              aria-labelledby="offline-recordings-label"
              onChange={(event) => { void setIncludeRecordings(event.target.checked); }}
            />
          </div>
          {items.length === 0 ? (
            <p className="profile-settings-muted">{t('offline.empty')}</p>
          ) : (
            <>
              <ul className="offline-items">
                {items.map((item) => (
                  <li key={offlineKey(item)}>
                    <div className="offline-item-text">
                      <span className="offline-item-name">{item.name}</span>
                      <span className="profile-settings-muted">
                        {[
                          item.rehearsal ? t('gigs.rehearsal') : t(`offline.${item.kind}`),
                          bands.length > 1 ? bands.find((band) => band.id === item.bandId)?.name : null,
                          item.kind === 'rider' || item.kind === 'pressKit' ? null : t('songList.songCount', { count: item.songCount }),
                          formatSize(offlineItemBytes(item)),
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn--quiet btn--icon"
                      onClick={() => void removeOffline(item)}
                      title={t('offline.removeItem', { name: item.name })}
                      aria-label={t('offline.removeItem', { name: item.name })}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              {items.length > 1 && (
                <p className="profile-settings-muted">{t('offline.total', { size: formatSize(offlineTotalBytes(items)) })}</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
