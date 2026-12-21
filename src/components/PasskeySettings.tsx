import { useEffect, useState } from 'react';
import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import toast from '../utils/anchoredToast';
import { dataClient } from '../lib/dataClient';
import type { Passkey } from '../lib/dataClient/types';
import { useTranslation } from 'react-i18next';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Profile section listing the user's passkeys, with add, rename and remove. */
export default function PasskeySettings() {
  const { t } = useTranslation();
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const supported = browserSupportsWebAuthn();

  useEffect(() => {
    let cancelled = false;
    dataClient.auth
      .listPasskeys()
      .then((list) => {
        if (!cancelled) setPasskeys(list);
      })
      .catch(() => {
        if (!cancelled) setPasskeys([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAdd() {
    setBusy(true);
    const { passkey, error } = await dataClient.auth.addPasskey();
    setBusy(false);
    if (error) toast.error(error);
    if (passkey) {
      setPasskeys((list) => [...(list ?? []), passkey]);
      toast.success(t('passkeys.addedToast'));
    }
  }

  async function handleRename(id: string) {
    const name = editingName.trim();
    if (!name) return;
    try {
      await dataClient.auth.renamePasskey(id, name);
      setPasskeys((list) => list?.map((p) => (p.id === id ? { ...p, name } : p)) ?? null);
      setEditingId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('passkeys.renameFailed'));
    }
  }

  async function handleRemove(passkey: Passkey) {
    if (!window.confirm(t('passkeys.confirmRemove', { name: passkey.name }))) return;
    try {
      await dataClient.auth.deletePasskey(passkey.id);
      setPasskeys((list) => list?.filter((p) => p.id !== passkey.id) ?? null);
      toast.success(t('passkeys.removedToast'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('passkeys.removeFailed'));
    }
  }

  return (
    <section className="profile-settings-card">
      <div className="profile-section-heading">
        <div>
          <h2><KeyRound size={18} aria-hidden="true" /> {t('passkeys.title')}</h2>
          <p className="profile-settings-muted">
            {t('passkeys.description')}
          </p>
        </div>
      </div>

      {passkeys === null ? (
        <p className="profile-settings-muted">{t('common.loading')}</p>
      ) : passkeys.length === 0 ? (
        <p className="profile-settings-muted">{t('passkeys.none')}</p>
      ) : (
        <ul className="passkey-list">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="passkey-item">
              {editingId === passkey.id ? (
                <form
                  className="passkey-rename"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRename(passkey.id);
                  }}
                >
                  <input
                    type="text"
                    value={editingName}
                    maxLength={60}
                    aria-label={t('passkeys.nameLabel')}
                    autoFocus
                    onChange={(e) => setEditingName(e.target.value)}
                  />
                  <button type="submit" className="btn btn--primary btn--sm">{t('common.save')}</button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingId(null)}>{t('common.cancel')}</button>
                </form>
              ) : (
                <>
                  <div className="passkey-info">
                    <strong>{passkey.name}</strong>
                    <span className="profile-settings-muted">
                      {t('passkeys.added', { date: formatDate(passkey.createdAt) })}
                      {passkey.lastUsedAt ? ` · ${t('passkeys.lastUsed', { date: formatDate(passkey.lastUsedAt) })}` : ''}
                    </span>
                  </div>
                  <div className="passkey-actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm btn--icon"
                      aria-label={t('passkeys.renameLabel', { name: passkey.name })}
                      onClick={() => {
                        setEditingId(passkey.id);
                        setEditingName(passkey.name);
                      }}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm btn--icon"
                      aria-label={t('passkeys.removeLabel', { name: passkey.name })}
                      onClick={() => void handleRemove(passkey)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {supported ? (
        <button type="button" className="btn btn--secondary" onClick={() => void handleAdd()} disabled={busy}>
          <KeyRound size={16} aria-hidden="true" /> {busy ? t('passkeys.waiting') : t('passkeys.addOnDevice')}
        </button>
      ) : (
        <p className="profile-settings-muted">{t('passkeys.unsupported')}</p>
      )}
    </section>
  );
}
