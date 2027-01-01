import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useBands } from '../context/BandsContext';
import { useDelayedSave } from '../hooks/useDelayedSave';
import type { PressKit } from '../types';
import toast from '../utils/anchoredToast';
import { linkLabel, normalizePresaveUrl } from '../utils/pressKitMedia';

type Field = 'tagline' | 'contactName' | 'contactEmail' | 'contactPhone';
type Draft = Partial<Record<Field, string>>;

interface Props {
  bandId: string;
  kit: PressKit;
  canEdit: boolean;
}

/** Who to contact, and the band's links. Give it the kit's id as `key`: what is typed belongs to one kit. */
export default function PressKitContactCard({ bandId, kit, canEdit }: Props) {
  const { t } = useTranslation();
  const { updateBandPressKit } = useBands();
  /** What is typed but not saved yet. Everything else shows what the kit has, bandmates' changes included. */
  const [draft, setDraft] = useState<Draft>({});
  const latest = useRef<Draft>({});
  const autosave = useDelayedSave(1000);
  const [newLink, setNewLink] = useState('');
  const links = kit.links ?? [];

  const change = (next: Draft) => { latest.current = next; setDraft(next); };

  const save = async () => {
    const sent = latest.current;
    if (Object.keys(sent).length === 0) return;
    const error = await updateBandPressKit(bandId, kit.id, sent);
    if (error) { toast.error(error); return; }
    // Keep what was typed while this was being saved.
    change(Object.fromEntries(Object.entries(latest.current).filter(([field, value]) => sent[field as Field] !== value)));
  };

  const saveLinks = async (next: string[]) => {
    const error = await updateBandPressKit(bandId, kit.id, { links: next }, kit);
    if (error) toast.error(error);
    return !error;
  };

  const addLink = async () => {
    if (!newLink.trim()) return;
    const url = normalizePresaveUrl(newLink);
    if (!url) { toast.error(t('pressKit.invalidLink')); return; }
    if (links.includes(url)) { toast.error(t('pressKit.linkExists')); return; }
    if (await saveLinks([...links, url])) setNewLink('');
  };

  const fields: { field: Field; label: string; type: string }[] = [
    { field: 'tagline', label: t('pressKit.tagline'), type: 'text' },
    { field: 'contactName', label: t('rider.contactName'), type: 'text' },
    { field: 'contactEmail', label: t('rider.contactEmail'), type: 'email' },
    { field: 'contactPhone', label: t('rider.contactPhone'), type: 'tel' },
  ];

  const shown = canEdit ? fields : fields.filter(({ field }) => kit[field]);
  if (!canEdit && shown.length === 0 && links.length === 0) return null;

  return (
    <div className="press-kit-section-card">
      <section className="press-kit-videos-section">
        <header className="press-kit-section-header">
          <p className="press-kit-section-title">{t('pressKit.contactAndLinks')}</p>
          {canEdit && <p className="press-kit-section-hint">{t('pressKit.contactHint')}</p>}
        </header>
        <div className="setlist-notes-editor">
          <div className="press-kit-contact-fields">
            {shown.map(({ field, label, type }) => (
              <label key={field} className={field === 'tagline' || field === 'contactName' ? 'press-kit-contact-wide' : undefined}>
                <span>{label}</span>
                <input
                  type={type}
                  value={draft[field] ?? kit[field] ?? ''}
                  readOnly={!canEdit}
                  maxLength={200}
                  placeholder={field === 'tagline' && canEdit ? t('pressKit.taglinePlaceholder') : undefined}
                  onChange={(event) => {
                    change({ ...latest.current, [field]: event.target.value });
                    autosave.schedule(() => void save());
                  }}
                  onBlur={autosave.flush}
                  className="press-kit-video-url-input"
                />
              </label>
            ))}
          </div>

          {(canEdit || links.length > 0) && <p className="press-kit-links-title">{t('pressKit.links')}</p>}
          {links.length > 0 && (
            <ul className="press-kit-links">
              {links.map((url) => (
                <li key={url}>
                  <strong>{linkLabel(url)}</strong>
                  <span>{url}</span>
                  {canEdit && (
                    <button
                      type="button"
                      className="title-rename-btn"
                      aria-label={t('pressKit.removeLink', { name: linkLabel(url) })}
                      title={t('pressKit.removeLink', { name: linkLabel(url) })}
                      onClick={() => void saveLinks(links.filter((entry) => entry !== url))}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <div className="press-kit-add-link">
              <input
                type="url"
                value={newLink}
                aria-label={t('pressKit.addLink')}
                placeholder={t('pressKit.linkPlaceholder')}
                onChange={(event) => setNewLink(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  void addLink();
                }}
                className="press-kit-video-url-input"
              />
              <button type="button" className="btn btn--secondary" onClick={() => void addLink()}>{t('common.add')}</button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
