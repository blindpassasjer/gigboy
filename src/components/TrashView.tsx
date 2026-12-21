import { formatDateTime } from '../i18n/format';
import i18n from '../i18n';
import { useMemo, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import toast from '../utils/anchoredToast';
import { showConfirmToast } from '../utils/toastDialogs';
import { useTranslation } from 'react-i18next';

export interface TrashListItem {
  trashId: string;
  itemType: 'song' | 'songlist' | 'setlist' | 'gig' | 'tour' | 'stageplot' | 'technicalRider' | 'pressKit' | 'pressKitImage' | 'bandLogo' | 'attachment';
  name: string;
  deletedAt: string;
  purgeAt: string;
}

interface Props {
  title: string;
  emptyMessage: string;
  items: TrashListItem[];
  onRestore?: (trashId: string) => Promise<string | null>;
  onDeletePermanently?: (trashId: string) => Promise<string | null>;
  onEmptyTrash?: () => Promise<string | null>;
  headerVariant?: 'default' | 'bands';
}

function formatDate(iso: string) {
  const value = Date.parse(iso);
  if (Number.isNaN(value)) return i18n.t('trash.unknownDate');
  return formatDateTime(value);
}

function labelForType(itemType: TrashListItem['itemType']) {
  if (itemType === 'song') return i18n.t('trash.types.song');
  if (itemType === 'songlist') return i18n.t('trash.types.songlist');
  if (itemType === 'gig') return i18n.t('trash.types.gig');
  if (itemType === 'tour') return i18n.t('trash.types.tour');
  if (itemType === 'stageplot') return i18n.t('trash.types.stageplot');
  if (itemType === 'technicalRider') return i18n.t('trash.types.technicalRider');
  if (itemType === 'pressKit') return i18n.t('trash.types.pressKit');
  if (itemType === 'pressKitImage') return i18n.t('trash.types.pressKitImage');
  if (itemType === 'bandLogo') return i18n.t('trash.types.bandLogo');
  if (itemType === 'attachment') return i18n.t('trash.types.attachment');
  return i18n.t('trash.types.setlist');
}

export default function TrashView({
  title,
  emptyMessage,
  items,
  onRestore,
  onDeletePermanently,
  onEmptyTrash,
  headerVariant = 'default',
}: Props) {
  const { t } = useTranslation();
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isEmptyingTrash, setIsEmptyingTrash] = useState(false);

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)),
    [items]
  );

  const isBusy = busyItemId !== null || isEmptyingTrash;

  const handleRestore = async (trashId: string) => {
    if (!onRestore) return;
    setBusyItemId(trashId);
    const error = await onRestore(trashId);
    setBusyItemId(null);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('trash.restored'));
  };

  const handleDeletePermanently = async (trashId: string) => {
    if (!onDeletePermanently) return;
    const confirmed = await showConfirmToast(t('trash.deleteConfirm'), {
      confirmLabel: t('trash.deleteForever'),
    });
    if (!confirmed) return;

    setBusyItemId(trashId);
    const error = await onDeletePermanently(trashId);
    setBusyItemId(null);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('trash.deleted'));
  };

  const handleEmptyTrash = async () => {
    if (!onEmptyTrash || sortedItems.length === 0) return;

    const confirmed = await showConfirmToast(
      t('trash.emptyConfirm', { count: sortedItems.length }),
      {
        confirmLabel: t('trash.emptyTrash'),
      }
    );
    if (!confirmed) return;

    setIsEmptyingTrash(true);
    const error = await onEmptyTrash();
    setIsEmptyingTrash(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(t('trash.emptied'));
  };

  return (
    <section className="bands-page bands-page--library trash-page">
      <div className={`${headerVariant === 'bands' ? 'bands-header' : 'page-section-header'} resource-header page-header`}>
        <div className="setlist-title-block">
          <h1 className="resource-title">{title}</h1>
          <p className="song-list-summary">{t('trash.autoRemoveNote')}</p>
        </div>
        {onEmptyTrash && sortedItems.length > 0 ? (
          <div className="resource-header-actions">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void handleEmptyTrash()}
              disabled={isBusy}
            >
              <Trash2 size={14} />
              {t('trash.emptyTrash')}
            </button>
          </div>
        ) : null}
      </div>

      {sortedItems.length === 0 ? (
        <p className="bands-status">{emptyMessage}</p>
      ) : (
        <ul className="trash-list" aria-label={t('trash.deletedItems')}>
          {sortedItems.map((item) => (
            <li key={item.trashId} className="trash-list-item">
              <div className="trash-item-copy">
                <p className="trash-item-title">{item.name}</p>
                <p className="trash-item-meta">
                  {labelForType(item.itemType)}
                  {' · '}
                  {t('trash.deletedAt', { date: formatDate(item.deletedAt) })}
                  {' · '}
                  {t('trash.expiresAt', { date: formatDate(item.purgeAt) })}
                </p>
              </div>
              {onRestore || onDeletePermanently ? (
                <div className="trash-item-actions">
                  {onRestore ? (
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleRestore(item.trashId)}
                      disabled={isBusy}
                    >
                      <RotateCcw size={14} />
                      {t('songHistory.restore')}
                    </button>
                  ) : null}
                  {onDeletePermanently ? (
                    <button
                      type="button"
                      className="btn btn--danger"
                      onClick={() => void handleDeletePermanently(item.trashId)}
                      disabled={isBusy}
                    >
                      <Trash2 size={14} />
                      {t('trash.deleteForever')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
