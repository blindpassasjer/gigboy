import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Band } from '../types';
import type { BandImportResult, ImportBand, ImportKind, SongbookImportPlan } from '../lib/songbookImport';

export const NEW_BAND = '__new__';
export const SKIP_BAND = '__skip__';

export interface DataImportRun {
  /** Band folder → NEW_BAND, SKIP_BAND or an existing band id. */
  targets: Record<string, string>;
}

export interface DataImportOutcome {
  bandName: string;
  result: BandImportResult | null;
  error?: string;
}

interface Props {
  plan: SongbookImportPlan;
  /** Bands the person may add to (owner or editor). */
  editableBands: Band[];
  busy: boolean;
  progress: string | null;
  outcomes: DataImportOutcome[] | null;
  onImport: (run: DataImportRun) => void;
  onClose: () => void;
}

const KINDS: ImportKind[] = ['songs', 'songLists', 'setlists', 'riders', 'pressKits', 'tours', 'gigs', 'recordings', 'images'];

function planCounts(band: ImportBand): Partial<Record<ImportKind, number>> {
  return {
    songs: band.songs.length,
    songLists: band.songLists.length,
    setlists: band.setlists.length,
    riders: band.riders.length,
    pressKits: band.pressKits.length,
    tours: band.tours.length,
    gigs: band.gigs.length,
    recordings: band.recordingCount,
    images: band.pressKits.reduce((sum, kit) => sum + kit.imageFiles.length, 0),
  };
}

export default function DataImportModal({ plan, editableBands, busy, progress, outcomes, onImport, onClose }: Props) {
  const { t } = useTranslation();

  const [targets, setTargets] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const band of plan.bands) {
      const sameName = editableBands.find((existing) => existing.name.trim().toLowerCase() === band.name.trim().toLowerCase());
      initial[band.folder] = sameName?.id ?? NEW_BAND;
    }
    return initial;
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || busy) return;
      e.stopPropagation();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [busy, onClose]);

  const nothingChosen = useMemo(() => plan.bands.every((band) => targets[band.folder] === SKIP_BAND), [plan.bands, targets]);

  const describe = (values: Partial<Record<ImportKind, number>>) => KINDS
    .filter((kind) => (values[kind] ?? 0) > 0)
    .map((kind) => t(`dataImport.kinds.${kind}`, { count: values[kind] }))
    .join(', ');

  return (
    <div className="chord-finder-overlay" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="chord-finder-modal data-import-modal" role="dialog" aria-modal="true" aria-label={t('dataImport.title')}>
        <div className="chord-finder-modal-header">
          <span className="chord-finder-modal-title">{t('dataImport.title')}</span>
          <button type="button" className="chord-finder-modal-close" onClick={onClose} disabled={busy} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </div>
        <div className="chord-finder-modal-body data-import-body">
          {outcomes ? (
            <>
              <ul className="data-import-bands">
                {outcomes.map((outcome) => {
                  const added = outcome.result ? describe(outcome.result.added) : '';
                  const skipped = outcome.result ? describe(outcome.result.skipped) : '';
                  return (
                    <li key={outcome.bandName} className="data-import-band">
                      <strong>{outcome.bandName}</strong>
                      {outcome.error ? (
                        <p className="data-import-error">{outcome.error}</p>
                      ) : (
                        <>
                          <p>{added ? t('dataImport.added', { list: added }) : t('dataImport.nothingNew')}</p>
                          {skipped && <p className="profile-settings-muted">{t('dataImport.skipped', { list: skipped })}</p>}
                          {outcome.result && outcome.result.failed.length > 0 && (
                            <p className="data-import-error">
                              {t('dataImport.failed', {
                                count: outcome.result.failed.length,
                                list: `${outcome.result.failed.slice(0, 3).join(', ')}${outcome.result.failed.length > 3 ? '…' : ''}`,
                              })}
                            </p>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="data-import-actions">
                <button type="button" className="btn btn--primary" onClick={onClose}>{t('dataImport.done')}</button>
              </div>
            </>
          ) : (
            <>
              <p className="profile-settings-muted">{t('dataImport.intro')}</p>
              <ul className="data-import-bands">
                {plan.bands.map((band) => {
                  const selectId = `data-import-target-${band.folder}`;
                  return (
                    <li key={band.folder} className="data-import-band">
                      <strong>{band.icon ? `${band.icon} ` : ''}{band.name}</strong>
                      <p className="profile-settings-muted">{describe(planCounts(band)) || t('dataImport.empty')}</p>
                      {band.problems.length > 0 && (
                        <p className="data-import-error">{t('dataImport.unreadable', { count: band.problems.length })}</p>
                      )}
                      <label htmlFor={selectId} className="form-field data-import-target">
                        <span>{t('dataImport.importInto')}</span>
                      <select
                        id={selectId}
                        value={targets[band.folder]}
                        disabled={busy}
                        onChange={(e) => setTargets((prev) => ({ ...prev, [band.folder]: e.target.value }))}
                      >
                        <option value={NEW_BAND}>{t('dataImport.newBand', { name: band.name })}</option>
                        {editableBands.map((existing) => (
                          <option key={existing.id} value={existing.id}>{existing.name}</option>
                        ))}
                        <option value={SKIP_BAND}>{t('dataImport.skipBand')}</option>
                      </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="profile-settings-muted">{t('dataImport.mergeNote')}</p>
              <div className="data-import-actions">
                {progress && <span className="profile-settings-muted" role="status">{progress}</span>}
                <button type="button" className="btn btn--secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={busy || nothingChosen}
                  onClick={() => onImport({ targets })}
                >
                  {busy ? t('dataImport.importing') : t('dataImport.import')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
