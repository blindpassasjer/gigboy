import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Download, Link2, Link2Off, PenLine, Trash2, Upload } from 'lucide-react';
import { parseImportedRiderFile, RIDER_JSON_IMPORT_ACCEPT } from '../utils/riderImport';
import toast from '../utils/anchoredToast';
import type { InputList, Stageplot } from '../types';
import StageplotEditor from './StageplotEditor';
import InputListEditor from './InputListEditor';
import { useBands } from '../context/BandsContext';
import { buildBandPublicShareUrl } from '../utils/publicShare';
import { appOrigin } from '../lib/appOrigin';
import { showConfirmToast } from '../utils/toastDialogs';
import { TECH_RIDER_ICON_OPTIONS } from '../lib/iconOptions';
import { saveBlob } from '../lib/download';
import { generatePressKitZip } from '../lib/pressKitZip';
import { useTranslation } from 'react-i18next';
import MoreMenu from './ui/MoreMenu';

interface Props {
  bandId: string;
  bandName: string;
  riders: InputList[];
  canEdit: boolean;
  initialRiderId?: string | null;
  autoStartRenameToken?: string | number | null;
}

function normalizeEmojiIcon(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return [...trimmed].slice(0, 2).join('');
}

function slugifyFileName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'technical-rider';
}

export default function BandTechRiderPanel({
  bandId,
  bandName,
  riders,
  canEdit,
  initialRiderId = null,
  autoStartRenameToken = null,
}: Props) {
  const { t } = useTranslation();
  const [activeRiderId, setActiveRiderId] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [showIconEditor, setShowIconEditor] = useState(false);
  const [iconDraft, setIconDraft] = useState('🎤');
  const [toolbarPortalTarget, setToolbarPortalTarget] = useState<HTMLElement | null>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const iconTriggerRef = useRef<HTMLButtonElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const riderImportInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingRider, setIsImportingRider] = useState(false);
  const toolbarPortalRef = useCallback((el: HTMLDivElement | null) => {
    setToolbarPortalTarget(el);
  }, []);

  const activeRider = useMemo(
    () => riders.find((entry) => entry.id === activeRiderId) ?? null,
    [activeRiderId, riders],
  );

  const activeRiderAsStageplot = useMemo<Stageplot | null>(() => {
    if (!activeRider) return null;
    return {
      id: activeRider.id,
      name: activeRider.name,
      icon: activeRider.icon,
      items: activeRider.items ?? [],
      drawingLayers: activeRider.drawingLayers ?? [],
      publicShareEnabled: activeRider.publicShareEnabled,
      bandName: activeRider.bandName,
      sortOrder: activeRider.sortOrder,
      createdAt: activeRider.createdAt,
      updatedAt: activeRider.updatedAt,
    };
  }, [activeRider]);

  const {
    renameBandInputList,
    updateBandInputListIcon,
    setBandInputListPublicShare,
    updateBandInputListContent,
    updateBandInputListStageplotContent,
    deleteBandInputList,
  } = useBands();

  useEffect(() => {
    setActiveRiderId((current) => {
      // The URL is the source of truth for which rider is open, so a new
      // initialRiderId must win over the rider that was already showing.
      if (initialRiderId && riders.some((entry) => entry.id === initialRiderId)) return initialRiderId;
      if (current && riders.some((entry) => entry.id === current)) return current;
      return riders[0]?.id ?? null;
    });
  }, [initialRiderId, riders]);

  useEffect(() => {
    if (!activeRider) {
      setRenameValue('');
      setIsRenaming(false);
      setShowIconEditor(false);
      return;
    }
    setRenameValue(activeRider.name);
    setIsRenaming(false);
    setIconDraft(activeRider.icon ?? '🎤');
  }, [activeRider]);

  useEffect(() => {
    if (!showIconEditor) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (iconPickerRef.current?.contains(target)) return;
      if (iconTriggerRef.current?.contains(target)) return;
      setShowIconEditor(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowIconEditor(false);
      iconTriggerRef.current?.focus();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showIconEditor]);

  useEffect(() => {
    if (!isRenaming) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [isRenaming]);

  useEffect(() => {
    if (!canEdit || !activeRider || autoStartRenameToken == null) return;
    setRenameValue(activeRider.name);
    setIsRenaming(true);
  }, [activeRider, autoStartRenameToken, canEdit]);

  const handleUpdateRiderIcon = async (icon?: string) => {
    if (!activeRider) return;
    const error = await updateBandInputListIcon(bandId, activeRider.id, icon);
    if (error) { toast.error(error); return; }
    setIconDraft(icon ?? '🎤');
    setShowIconEditor(false);
  };

  const handleRenameCommit = async () => {
    if (!activeRider) return;
    const trimmed = renameValue.trim();
    if (!trimmed) { setRenameValue(activeRider.name); setIsRenaming(false); return; }
    if (trimmed !== activeRider.name) {
      const error = await renameBandInputList(bandId, activeRider.id, trimmed);
      if (error) { toast.error(error); return; }
    }
    setIsRenaming(false);
  };

  const handleDeleteActiveRider = async () => {
    if (!activeRider || !canEdit) return;
    const confirmed = await showConfirmToast(t('rider.moveToTrashConfirm', { name: activeRider.name }), {
      confirmLabel: t('common.moveToTrash'),
    });
    if (!confirmed) return;
    const error = await deleteBandInputList(bandId, activeRider.id);
    if (error) { toast.error(error); return; }
    setActiveRiderId(null);
  };

  const handleCopyRiderPublicLink = async (riderId: string, alreadyEnabled: boolean | undefined) => {
    if (!alreadyEnabled) {
      const error = await setBandInputListPublicShare(bandId, riderId, true);
      if (error) { toast.error(error); return; }
    }
    const publicUrl = buildBandPublicShareUrl(
      appOrigin(),
      bandId,
      bandName,
      'riders',
      riderId,
    );
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success(t('rider.linkCopied'));
    } catch {
      toast.error(t('rider.copyFailedShare', { url: publicUrl }));
    }
  };

  const [busyDownload, setBusyDownload] = useState(false);

  const handleDownloadRider = async () => {
    if (!activeRider) return;
    setBusyDownload(true);
    try {
      const blob = await generatePressKitZip({
        bandName,
        stageplots: [{
          id: activeRider.id,
          name: activeRider.name,
          icon: activeRider.icon,
          items: activeRider.items ?? [],
          drawingLayers: activeRider.drawingLayers ?? [],
          updatedAt: activeRider.updatedAt,
        }],
        riders: [{
          id: activeRider.id,
          name: activeRider.name,
          icon: activeRider.icon,
          items: activeRider.items ?? [],
          hospitalityNotes: activeRider.hospitalityNotes,
          logisticsNotes: activeRider.logisticsNotes,
          updatedAt: activeRider.updatedAt,
        }],
        texts: [],
        images: [],
        generatedAt: new Date().toISOString(),
      });
      await saveBlob(blob, `${slugifyFileName(activeRider.name)}-technical-rider.zip`);
    } catch {
      toast.error(t('rider.zipFailed'));
    } finally {
      setBusyDownload(false);
    }
  };

  const handleDisableRiderPublicLink = async (riderId: string) => {
    const error = await setBandInputListPublicShare(bandId, riderId, false);
    if (error) { toast.error(error); return; }
    toast.success(t('rider.linkDisabled'));
  };

  const handleImportRider = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !activeRider) return;

    setIsImportingRider(true);
    try {
      const draft = await parseImportedRiderFile(file);

      const contentError = await updateBandInputListContent({
        bandId,
        riderId: activeRider.id,
        hospitalityNotes: draft.hospitalityNotes ?? '',
        logisticsNotes: draft.logisticsNotes ?? '',
      });
      if (contentError) { toast.error(contentError); return; }

      if (draft.items || draft.drawingLayers) {
        const stageplotError = await updateBandInputListStageplotContent({
          bandId,
          riderId: activeRider.id,
          items: draft.items ?? activeRider.items ?? [],
          drawingLayers: (draft.drawingLayers as typeof activeRider.drawingLayers) ?? activeRider.drawingLayers ?? [],
        });
        if (stageplotError) { toast.error(stageplotError); return; }
      }

      if (draft.icon) {
        const iconError = await updateBandInputListIcon(bandId, activeRider.id, draft.icon);
        if (iconError) toast.error(iconError);
      }

      toast.success(t('rider.imported', { name: draft.name }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('rider.importFailed'));
    } finally {
      setIsImportingRider(false);
      if (riderImportInputRef.current) riderImportInputRef.current.value = '';
    }
  };

  return (
    <section className="bands-page bands-page--library">
      <input
        ref={riderImportInputRef}
        type="file"
        accept={RIDER_JSON_IMPORT_ACCEPT}
        onChange={(event) => { void handleImportRider(event.target.files); }}
        style={{ display: 'none' }}
      />
      <div className="setlist-shell">

        <div className="list-sticky-header list-sticky-header--scroll-away">
          <header className="page-section-header bands-header resource-header page-header">
            <div className="setlist-title-block">
              {isRenaming && canEdit && activeRider ? (
                <input
                  ref={renameInputRef}
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRenameCommit();
                    if (e.key === 'Escape') { setRenameValue(activeRider.name); setIsRenaming(false); }
                  }}
                  onBlur={() => void handleRenameCommit()}
                  className="setlist-name-input"
                  autoFocus
                />
              ) : (
                <div className="song-list-title-row">
                  <h1 className="resource-title setlist-title resource-title--setlist">
                    {canEdit && activeRider ? (
                      <div className="icon-picker-wrapper" ref={iconPickerRef}>
                        <button
                          ref={iconTriggerRef}
                          type="button"
                          className={`icon-picker-trigger${showIconEditor ? ' is-open' : ''}`}
                          aria-haspopup="dialog"
                          aria-expanded={showIconEditor}
                          onClick={(e) => { e.stopPropagation(); setShowIconEditor((v) => !v); }}
                          title={t('rider.changeIcon')}
                          aria-label={t('rider.changeIcon')}
                        >
                          <span className="resource-title-icon" aria-hidden="true">
                            {activeRider.icon ? activeRider.icon : <ClipboardList size={20} />}
                          </span>
                        </button>
                        {showIconEditor && (
                          <div className="icon-picker-popover" role="dialog" aria-label={t('rider.chooseIcon')}>
                            <div className="emoji-choice-grid" role="radiogroup" aria-label={t('rider.iconOptions')}>
                              <button
                                type="button"
                                className={`emoji-choice-btn${!activeRider.icon ? ' active' : ''}`}
                                onClick={() => void handleUpdateRiderIcon(undefined)}
                                aria-pressed={!activeRider.icon}
                              >
                                <ClipboardList size={16} />
                              </button>
                              {TECH_RIDER_ICON_OPTIONS.map((emoji) => {
                                const selected = iconDraft === emoji;
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    className={`emoji-choice-btn${selected ? ' active' : ''}`}
                                    onClick={() => void handleUpdateRiderIcon(normalizeEmojiIcon(emoji))}
                                    aria-pressed={selected}
                                  >
                                    {emoji}
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              className="icon-picker-reset-btn"
                              onClick={() => void handleUpdateRiderIcon(undefined)}
                            >
                              {t('songList.resetToDefault')}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : activeRider?.icon ? (
                      <span className="resource-title-icon" aria-hidden="true">{activeRider.icon}</span>
                    ) : null}
                    {activeRider?.name ?? t('rider.technicalRider')}
                  </h1>
                  {canEdit && activeRider ? (
                    <button
                      type="button"
                      className="title-rename-btn"
                      onClick={() => setIsRenaming(true)}
                      title={t('rider.rename')}
                    >
                      <PenLine size={14} />
                    </button>
                  ) : null}
                </div>
              )}
              <p className="setlist-subtitle">{t('rider.subtitle')}</p>
            </div>
            <div className="resource-header-actions">
              {activeRider ? (
                activeRider.publicShareEnabled ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => void handleCopyRiderPublicLink(activeRider.id, true)}
                      title={t('rider.copyPublicLink')}
                    >
                      <Link2 size={15} aria-hidden="true" />
                      <span className="btn-label">{t('gigs.copyLink')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleDisableRiderPublicLink(activeRider.id)}
                      title={t('rider.disablePublicLink')}
                    >
                      <Link2Off size={15} aria-hidden="true" />
                      <span className="btn-label">{t('rider.disableLink')}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => void handleCopyRiderPublicLink(activeRider.id, false)}
                    title={t('rider.createPublicLink')}
                  >
                    <Link2 size={15} aria-hidden="true" />
                    <span className="btn-label">{t('rider.share')}</span>
                  </button>
                )
              ) : null}
              {activeRider ? (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => void handleDownloadRider()}
                  disabled={busyDownload}
                  title={t('rider.downloadZip')}
                >
                  <Download size={15} aria-hidden="true" />
                  <span className="btn-label">{t('songView.download')}</span>
                </button>
              ) : null}
              <MoreMenu
                label={t('pageHeader.moreActions')}
                items={[
                  canEdit && activeRider && {
                    label: isImportingRider ? t('rider.importing') : t('rider.importFromFile'),
                    icon: <Upload size={15} aria-hidden="true" />,
                    onSelect: () => riderImportInputRef.current?.click(),
                    disabled: isImportingRider,
                  },
                  canEdit && activeRider && {
                    label: t('pageHeader.deleteRider'),
                    icon: <Trash2 size={15} aria-hidden="true" />,
                    danger: true,
                    onSelect: () => void handleDeleteActiveRider(),
                  },
                ]}
              />
            </div>
          </header>
        </div>

        <div className="tech-rider-panels">
          <section className="tech-rider-panel" aria-label={t('rider.stageplotView')}>
            <section className="technical-rider-section">
              <div className="technical-rider-section-header">
                <h2>{t('rider.stagePlot')}</h2>
              </div>
            <div ref={toolbarPortalRef} />
            {activeRiderAsStageplot ? (
              <StageplotEditor
                stageplot={activeRiderAsStageplot}
                canEdit={canEdit}
                toolbarPortalTarget={toolbarPortalTarget}
                onRename={async (name) => {
                  const error = await renameBandInputList(bandId, activeRiderAsStageplot.id, name);
                  if (error) toast.error(error);
                }}
                onUpdateIcon={async (icon) => {
                  const error = await updateBandInputListIcon(bandId, activeRiderAsStageplot.id, icon);
                  if (error) toast.error(error);
                }}
                onDelete={async () => {
                  const error = await deleteBandInputList(bandId, activeRiderAsStageplot.id);
                  if (error) { toast.error(error); return; }
                  setActiveRiderId(null);
                }}
                onSaveContent={async (items, drawingLayers) => {
                  const error = await updateBandInputListStageplotContent({
                    bandId,
                    riderId: activeRiderAsStageplot.id,
                    items,
                    drawingLayers,
                  });
                  if (error) { toast.error(error); throw new Error(error); }
                }}
                onCopyPublicLink={async () => {
                  await handleCopyRiderPublicLink(activeRiderAsStageplot.id, activeRiderAsStageplot.publicShareEnabled);
                }}
                showHeader={false}
              />
            ) : null}
            </section>
          </section>

          <section className="tech-rider-panel" aria-label={t('rider.riderView')}>
            {activeRider ? (
              <InputListEditor
                rider={activeRider}
                canEdit={canEdit}
                onRename={async (name) => {
                  const error = await renameBandInputList(bandId, activeRider.id, name);
                  if (error) toast.error(error);
                }}
                onUpdateIcon={async (icon) => {
                  const error = await updateBandInputListIcon(bandId, activeRider.id, icon);
                  if (error) toast.error(error);
                }}
                onDelete={canEdit ? async () => {
                  const error = await deleteBandInputList(bandId, activeRider.id);
                  if (error) { toast.error(error); return; }
                  setActiveRiderId(null);
                } : undefined}
                onSaveContent={async (content) => {
                  const error = await updateBandInputListContent({
                    bandId,
                    riderId: activeRider.id,
                    hospitalityNotes: content.hospitalityNotes,
                    logisticsNotes: content.logisticsNotes,
                  });
                  if (error) { toast.error(error); throw new Error(error); }
                }}
                onCopyPublicLink={async () => {
                  await handleCopyRiderPublicLink(activeRider.id, activeRider.publicShareEnabled);
                }}
                showHeader={false}
              />
            ) : (
              <p className="bands-status">{t('rider.none')}</p>
            )}
          </section>
        </div>

      </div>
    </section>
  );
}
