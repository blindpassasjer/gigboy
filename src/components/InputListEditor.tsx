import { useEffect, useRef, useState } from 'react';
import { ClipboardList, Link2, Trash2, PenLine } from 'lucide-react';
import type { InputList, RiderContent } from '../types';
import { showConfirmToast } from '../utils/toastDialogs';
import { useDelayedSave } from '../hooks/useDelayedSave';
import { useTranslation } from 'react-i18next';

interface Props {
  rider: InputList;
  canEdit: boolean;
  showHeader?: boolean;
  onRename: (name: string) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onSaveContent: (content: RiderContent) => Promise<void> | void;
  onCopyPublicLink: () => Promise<void> | void;
}


const FIELDS = ['contactName', 'contactPhone', 'contactEmail', 'logisticsNotes', 'hospitalityNotes'] as const;
type Field = (typeof FIELDS)[number];
type Draft = Partial<Record<Field, string>>;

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
  /** What is typed but not saved yet. Everything else shows what the rider has, bandmates' changes included. */
  const [draft, setDraft] = useState<Draft>({});
  const valueOf = (field: Field) => draft[field] ?? rider[field] ?? '';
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
    setDraft({});
    setSaveState('idle');
  }, [autosave, rider]);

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

  const changed = FIELDS.filter((field) => draft[field] !== undefined && draft[field] !== (rider[field] ?? ''));
  const hasChanges = changed.length > 0;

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
      // Typed back to what the rider has: nothing of ours is left to hide a bandmate's next change.
      setDraft((current) => (Object.keys(current).length > 0 ? {} : current));
      setSaveState((current) => (current === 'saving' ? 'idle' : current));
      return;
    }

    setSaveState('saving');
    const requestId = saveRequestIdRef.current + 1;
    saveRequestIdRef.current = requestId;

    autosave.schedule(() => {
      const sent: Draft = Object.fromEntries(changed.map((field) => [field, draft[field]]));
      void Promise.resolve(onSaveContent(sent))
        .then(() => {
          if (prevRiderIdRef.current === rider.id) {
            // Keep what was typed while this was being saved.
            setDraft((current) => Object.fromEntries(
              Object.entries(current).filter(([field, value]) => sent[field as Field] !== value),
            ));
          }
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
  }, [draft]);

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

  const edit = (field: Field, value: string) => setDraft((current) => ({ ...current, [field]: value }));
  const contactFields = [
    { field: 'contactName' as const, label: t('rider.contactName'), type: 'text' },
    { field: 'contactPhone' as const, label: t('rider.contactPhone'), type: 'tel' },
    { field: 'contactEmail' as const, label: t('rider.contactEmail'), type: 'email' },
  ];
  const noteFields = [
    { field: 'logisticsNotes' as const, title: t('rider.logistics'), placeholder: t('rider.logisticsPlaceholder'), none: t('rider.noLogistics') },
    { field: 'hospitalityNotes' as const, title: t('rider.hospitality'), placeholder: t('rider.hospitalityPlaceholder'), none: t('rider.noHospitality') },
  ];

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
          <h2>{t('rider.contact')}</h2>
        </div>
        {canEdit ? (
          <>
            <div className="technical-rider-contact">
              {contactFields.map(({ field, label, type }) => (
                <label key={field}>
                  <span>{label}</span>
                  <input type={type} value={valueOf(field)} onChange={(event) => edit(field, event.target.value)} />
                </label>
              ))}
            </div>
            <p className="technical-rider-hint">{t('rider.contactHint')}</p>
          </>
        ) : (
          <p className="technical-rider-notes-view">
            {[rider.contactName, rider.contactPhone, rider.contactEmail].filter(Boolean).join(' · ') || t('rider.noContact')}
          </p>
        )}
      </section>

      {noteFields.map(({ field, title, placeholder, none }) => (
        <section key={field} className="technical-rider-section">
          <div className="technical-rider-section-header">
            <h2>{title}</h2>
          </div>
          {canEdit ? (
            <textarea
              className="technical-rider-notes-input"
              aria-label={title}
              value={valueOf(field)}
              onChange={(event) => edit(field, event.target.value)}
              placeholder={placeholder}
              rows={5}
            />
          ) : (
            <p className="technical-rider-notes-view">{rider[field] || none}</p>
          )}
        </section>
      ))}
    </>
  );
}
