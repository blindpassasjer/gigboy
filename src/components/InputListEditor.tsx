import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Link2, Trash2, PenLine } from 'lucide-react';
import type { InputList } from '../types';
import { showConfirmToast } from '../utils/toastDialogs';
import { useDelayedSave } from '../hooks/useDelayedSave';
import { useTranslation } from 'react-i18next';

interface Props {
  rider: InputList;
  canEdit: boolean;
  showHeader?: boolean;
  onRename: (name: string) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onSaveContent: (params: {
    hospitalityNotes: string;
    logisticsNotes: string;
  }) => Promise<void> | void;
  onCopyPublicLink: () => Promise<void> | void;
}


export default function InputListEditor({
  rider,
  canEdit,
  showHeader = true,
  onRename,
  onDelete,
  onSaveContent,
  onCopyPublicLink,
}: Props) {
  const { t } = useTranslation();
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(rider.name);
  const [hospitalityNotes, setHospitalityNotes] = useState(rider.hospitalityNotes ?? '');
  const [logisticsNotes, setLogisticsNotes] = useState(rider.logisticsNotes ?? '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saveStateResetTimerRef = useRef<number | null>(null);
  const saveRequestIdRef = useRef(0);
  const autosave = useDelayedSave(1000);

  // Reset ALL local state when the active rider changes (different id).
  const prevRiderIdRef = useRef(rider.id);
  useEffect(() => {
    if (prevRiderIdRef.current === rider.id) return;
    prevRiderIdRef.current = rider.id;
    autosave.flush();
    saveRequestIdRef.current += 1;
    setRenameValue(rider.name);
    setHospitalityNotes(rider.hospitalityNotes ?? '');
    setLogisticsNotes(rider.logisticsNotes ?? '');
    setSaveState('idle');
  }, [autosave, rider.id, rider.name, rider.hospitalityNotes, rider.logisticsNotes]);

  useEffect(() => {
    return () => {
      if (saveStateResetTimerRef.current !== null) {
        window.clearTimeout(saveStateResetTimerRef.current);
      }
    };
  }, []);

  // Keep the rename input in sync when a rename is committed externally.
  useEffect(() => {
    if (!isRenaming) setRenameValue(rider.name);
  }, [isRenaming, rider.name]);

  const hasChanges = useMemo(() => {
    return hospitalityNotes !== (rider.hospitalityNotes ?? '') || logisticsNotes !== (rider.logisticsNotes ?? '');
  }, [hospitalityNotes, logisticsNotes, rider.hospitalityNotes, rider.logisticsNotes]);

  const handleRenameCommit = async () => {
    const trimmed = renameValue.trim().slice(0, 150);
    if (!trimmed) {
      setRenameValue(rider.name);
      setIsRenaming(false);
      return;
    }

    if (trimmed !== rider.name) {
      await onRename(trimmed);
    }
    setIsRenaming(false);
  };

  // Autosave with debounce whenever content changes.
  useEffect(() => {
    if (!canEdit) return;
    if (!hasChanges) {
      autosave.cancel();
      setSaveState((current) => (current === 'saving' ? 'idle' : current));
      return;
    }

    setSaveState('saving');
    const requestId = saveRequestIdRef.current + 1;
    saveRequestIdRef.current = requestId;

    autosave.schedule(() => {
      void Promise.resolve(onSaveContent({ hospitalityNotes, logisticsNotes }))
        .then(() => {
          if (requestId !== saveRequestIdRef.current) return;
          setSaveState('saved');
          if (saveStateResetTimerRef.current !== null) {
            window.clearTimeout(saveStateResetTimerRef.current);
          }
          saveStateResetTimerRef.current = window.setTimeout(() => {
            setSaveState((current) => (current === 'saved' ? 'idle' : current));
          }, 1800);
        })
        .catch(() => {
          if (requestId !== saveRequestIdRef.current) return;
          setSaveState('error');
        });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitalityNotes, logisticsNotes]);

  // Warn before leaving the page while an edit hasn't been autosaved yet.
  useEffect(() => {
    if (!canEdit) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChanges && saveState !== 'saving') return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [canEdit, hasChanges, saveState]);

  const saveStatusLabel = saveState === 'saving'
    ? t('rider.autosaving')
    : saveState === 'saved'
      ? t('rider.allSaved')
      : saveState === 'error'
        ? t('rider.autosaveFailed')
      : t('songForm.autosaveOn');

  const saveStatusClassName = saveState === 'saving'
    ? 'notes-save-status notes-save-status--saving'
    : saveState === 'saved'
      ? 'notes-save-status notes-save-status--saved'
      : saveState === 'error'
        ? 'notes-save-status notes-save-status--error'
        : 'notes-save-status notes-save-status--idle';

  const handleDeleteRider = async () => {
    if (!onDelete) return;
    const confirmed = await showConfirmToast(t('rider.moveToTrashConfirm', { name: rider.name }), {
      confirmLabel: t('common.moveToTrash'),
    });
    if (!confirmed) return;
    await onDelete();
  };

  return (
    <>
      {showHeader ? (
        <div className="list-sticky-header list-sticky-header--scroll-away">
          <div className="page-section-header resource-header page-header">
            <div className="setlist-title-block">
              {isRenaming ? (
                <input
                  type="text"
                  value={renameValue}
                  maxLength={150}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void handleRenameCommit();
                    if (event.key === 'Escape') {
                      setRenameValue(rider.name);
                      setIsRenaming(false);
                    }
                  }}
                  onBlur={() => void handleRenameCommit()}
                  className="setlist-name-input"
                />
              ) : (
                <div className="song-list-title-row">
                  <h1 className="resource-title setlist-title resource-title--setlist">
                    <span className="resource-title-icon" aria-hidden="true"><ClipboardList size={20} /></span>
                    {rider.name}
                  </h1>
                  {canEdit ? (
                    <button type="button" className="title-rename-btn" onClick={() => setIsRenaming(true)} title={t('rider.rename')}>
                      <PenLine size={14} />
                    </button>
                  ) : null}
                </div>
              )}
              <div className="autosave-status-row">
                {canEdit ? (
                  <span className={saveStatusClassName} aria-live="polite">{saveStatusLabel}</span>
                ) : null}
              </div>
            </div>
            <div className="resource-header-actions">
              <button
                type="button"
                className="btn btn--accent"
                onClick={() => void onCopyPublicLink()}
                title={rider.publicShareEnabled ? t('rider.copyPublicLink') : t('rider.createPublicLink')}
              >
                <Link2 size={14} />
              </button>
              {canEdit ? (
                <>
                  {onDelete ? (
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleDeleteRider()}
                      title={t('rider.deleteRider', { name: rider.name })}
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>


        </div>
      ) : null}

      <section className="technical-rider-section">
        <div className="technical-rider-section-header">
          <h2>{t('rider.logistics')}</h2>
        </div>
        {canEdit ? (
          <textarea
            className="technical-rider-notes-input"
            value={logisticsNotes}
            onChange={(event) => setLogisticsNotes(event.target.value)}
            placeholder={t('rider.logisticsPlaceholder')}
            rows={5}
          />
        ) : (
          <p className="technical-rider-notes-view">{logisticsNotes || t('rider.noLogistics')}</p>
        )}
      </section>

      <section className="technical-rider-section">
        <div className="technical-rider-section-header">
          <h2>{t('rider.hospitality')}</h2>
        </div>
        {canEdit ? (
          <textarea
            className="technical-rider-notes-input"
            value={hospitalityNotes}
            onChange={(event) => setHospitalityNotes(event.target.value)}
            placeholder={t('rider.hospitalityPlaceholder')}
            rows={5}
          />
        ) : (
          <p className="technical-rider-notes-view">{hospitalityNotes || t('rider.noHospitality')}</p>
        )}
      </section>
    </>
  );
}
