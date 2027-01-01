import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Download, Link2, Link2Off, PenLine, Printer, Trash2, Upload, Plus } from 'lucide-react';
import { parseImportedRiderFile, RIDER_JSON_IMPORT_ACCEPT } from '../utils/riderImport';
import toast from '../utils/anchoredToast';
import type { InputList, Stageplot } from '../types';
import StageplotEditor from './StageplotEditor';
import InputListEditor from './InputListEditor';
import { useBands } from '../context/BandsContext';
import { buildBandPublicShareUrl } from '../utils/publicShare';
import { dataClient } from '../lib/dataClient';
import { appOrigin } from '../lib/appOrigin';
import { showConfirmToast } from '../utils/toastDialogs';
import { copyText } from '../utils/copyText';
import { saveBlob } from '../lib/download';
import { stageplotPng } from '../lib/stageplotPng';
import { generatePressKitZip } from '../lib/pressKitZip';
import { useTranslation } from 'react-i18next';
import MoreMenu from './ui/MoreMenu';
import OfflineButton from './OfflineButton';

interface Props {
  /** Creates a new one and opens it; shown as a header button when set. */
  onCreateNew?: () => void;
  bandId: string;
  bandName: string;
  riders: InputList[];
  canEdit: boolean;
  initialRiderId?: string | null;
  autoStartRenameToken?: string | number | null;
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
  onCreateNew,
}: Props) {
  const { t } = useTranslation();
  const [activeRiderId, setActiveRiderId] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const navigate = useNavigate();
  /** On a phone the stage, the lists and the notes take turns; a wider screen shows them all. */
  const [phoneTab, setPhoneTab] = useState<'stage' | 'list' | 'notes'>('stage');
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const riderImportInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingRider, setIsImportingRider] = useState(false);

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

  // By id and name, not by the rider itself: that is a new object after every save, also a bandmate's.
  const shownRiderId = activeRider?.id;
  const shownRiderName = activeRider?.name ?? '';
  useEffect(() => { setIsRenaming(false); }, [shownRiderId]);
  useEffect(() => { if (!isRenaming) setRenameValue(shownRiderName); }, [isRenaming, shownRiderId, shownRiderName]);

  useEffect(() => {
    if (!isRenaming) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [isRenaming]);

  useEffect(() => {
    if (!canEdit || !shownRiderId || autoStartRenameToken == null) return;
    setIsRenaming(true);
  }, [shownRiderId, autoStartRenameToken, canEdit]);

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
    // The server picks the address when sharing is turned on, so what is on screen may not have it yet.
    let shareId = alreadyEnabled ? riders.find((entry) => entry.id === riderId)?.publicShareId : undefined;
    if (!shareId) {
      try {
        const fresh = (await dataClient.bandRiders.list(bandId, { fresh: true })).find((entry) => entry.id === riderId);
        shareId = fresh?.publicShareId ?? riderId;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t('bandErrors.failedToUpdateInputListSharing'));
        return;
      }
    }
    const publicUrl = buildBandPublicShareUrl(
      appOrigin(),
      bandId,
      bandName,
      'riders',
      shareId,
    );
    if (await copyText(publicUrl)) toast.success(t('rider.linkCopied'));
    else toast.error(t('rider.copyFailedShare', { url: publicUrl }));
  };

  const [busyDownload, setBusyDownload] = useState(false);

  const handleDownloadRider = async () => {
    if (!activeRider) return;
    setBusyDownload(true);
    try {
      const blob = await generatePressKitZip({
        bandName,
        stageplots: [{
          picture: await stageplotPng(activeRider.items ?? []),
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
          contactName: activeRider.contactName,
          contactPhone: activeRider.contactPhone,
          contactEmail: activeRider.contactEmail,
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
    // Sharing again makes a new link, so this one can't be brought back.
    const confirmed = await showConfirmToast(t('pressKit.disableConfirm'), { confirmLabel: t('rider.disableLink') });
    if (!confirmed) return;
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
        // Riders exported before there was a contact leave the one that is here alone.
        ...(draft.contactName != null ? { contactName: draft.contactName } : {}),
        ...(draft.contactPhone != null ? { contactPhone: draft.contactPhone } : {}),
        ...(draft.contactEmail != null ? { contactEmail: draft.contactEmail } : {}),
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
                    <span className="resource-title-icon" aria-hidden="true"><ClipboardList size={20} /></span>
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
              {onCreateNew ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={onCreateNew}
                  title={t('layout.newRider')}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span className="btn-label">{t('layout.newRider')}</span>
                </button>
              ) : null}
              {activeRider ? (
                activeRider.publicShareEnabled ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleCopyRiderPublicLink(activeRider.id, true)}
                      title={t('rider.copyPublicLink')}
                    >
                      <Link2 size={15} aria-hidden="true" />
                      <span className="btn-label">{t('gigs.copyLink')}</span>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => void handleDisableRiderPublicLink(activeRider.id)}
                        title={t('rider.disablePublicLink')}
                      >
                        <Link2Off size={15} aria-hidden="true" />
                        <span className="btn-label">{t('rider.disableLink')}</span>
                      </button>
                    )}
                  </>
                ) : canEdit && (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => void handleCopyRiderPublicLink(activeRider.id, false)}
                    title={t('rider.createPublicLink')}
                  >
                    <Link2 size={15} aria-hidden="true" />
                    <span className="btn-label">{t('rider.share')}</span>
                  </button>
                )
              ) : null}
              {activeRider ? (
                <OfflineButton
                  kind="rider"
                  bandId={bandId}
                  id={activeRider.id}
                  name={activeRider.name}
                  version={JSON.stringify(activeRider)}
                />
              ) : null}
              <MoreMenu
                label={t('pageHeader.moreActions')}
                items={[
                  activeRider && {
                    label: t('setlistPages.printPdf'),
                    icon: <Printer size={15} aria-hidden="true" />,
                    onSelect: () => navigate(`/bands/${bandId}/riders/${activeRider.id}/print`),
                  },
                  activeRider && {
                    label: t('rider.downloadZip'),
                    icon: <Download size={15} aria-hidden="true" />,
                    onSelect: () => void handleDownloadRider(),
                    disabled: busyDownload,
                  },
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

        <div className="tech-rider-panels" data-phone-tab={phoneTab}>
          {activeRider ? (
            <div className="tech-rider-tabs" role="group" aria-label={t('rider.technicalRider')}>
              {(['stage', 'list', 'notes'] as const).map((tab) => (
                <button key={tab} type="button" aria-pressed={phoneTab === tab} onClick={() => setPhoneTab(tab)}>{t(`rider.tabs.${tab}`)}</button>
              ))}
            </div>
          ) : null}
          <section className="tech-rider-panel tech-rider-panel--stageplot" aria-label={t('rider.stageplotView')}>
            {activeRiderAsStageplot ? (
              <StageplotEditor
                stageplot={activeRiderAsStageplot}
                canEdit={canEdit}
                phoneTab={phoneTab === 'list' ? 'list' : 'stage'}
                onSaveContent={async (items, itemsBefore) => {
                  const error = await updateBandInputListStageplotContent({
                    bandId,
                    riderId: activeRiderAsStageplot.id,
                    items,
                    itemsBefore,
                  });
                  if (error) { toast.error(error); throw new Error(error); }
                }}
              />
            ) : null}
          </section>

          <section className="tech-rider-panel tech-rider-panel--notes" aria-label={t('rider.riderView')}>
            {activeRider ? (
              <InputListEditor
                rider={activeRider}
                canEdit={canEdit}
                onRename={async (name) => {
                  const error = await renameBandInputList(bandId, activeRider.id, name);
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
                    ...content,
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
