import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { resolveValue, useToaster } from 'react-hot-toast/headless';
import toast from '../utils/anchoredToast';

/** Newest first; older ones wait behind these rather than covering a phone screen. */
const MAX_VISIBLE = 4;

/** The stack of messages at the top of the screen. Mounted once, in App. */
export default function Toasts() {
  const { t } = useTranslation();
  const { toasts, handlers } = useToaster();

  const close = (id: string) => {
    // The pointer never "leaves" a toast that disappears under it, so unpause the others here.
    handlers.endPause();
    toast.dismiss(id);
  };

  return (
    <div className="toasts" aria-live="polite">
      {toasts.slice(0, MAX_VISIBLE).map((item) => {
        const isError = item.className === 'toast--error';
        const Icon = isError ? CircleAlert : item.className === 'toast--success' ? CircleCheck : Info;
        return (
          <div
            key={item.id}
            className={`toast ${item.className ?? ''}${item.visible ? '' : ' toast--leaving'}`}
            role={isError ? 'alert' : 'status'}
            // Only a mouse can rest on a toast; a tap would pause it with nothing to resume it.
            onPointerEnter={(event) => { if (event.pointerType === 'mouse') handlers.startPause(); }}
            onPointerLeave={(event) => { if (event.pointerType === 'mouse') handlers.endPause(); }}
          >
            <Icon className="toast-icon" size={18} aria-hidden="true" />
            <span className="toast-message">{resolveValue(item.message, item)}</span>
            <button type="button" className="toast-close" onClick={() => close(item.id)} aria-label={t('common.close')}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
