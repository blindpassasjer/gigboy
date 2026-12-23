import type { ReactNode } from 'react';
import hotToast from 'react-hot-toast/headless';

/**
 * Short messages about something that just happened. They stack at the top of the screen (see
 * components/Toasts.tsx) and survive moving to another page, because "Moved to trash" and the like
 * are shown right before the page changes. Questions belong in toastDialogs.tsx.
 */
export type ToastKind = 'info' | 'success' | 'error';

export interface ToastOptions {
  /** Milliseconds on screen. */
  duration?: number;
}

const DURATION: Record<ToastKind, number> = { info: 4000, success: 4000, error: 8000 };

/** How long the fade-out in index.css (.toast--leaving) gets before the toast is removed. */
const REMOVE_DELAY = 180;

function show(kind: ToastKind, message: ReactNode, options?: ToastOptions): string {
  return hotToast(<>{message}</>, {
    // The same message again restarts the one on screen instead of piling up copies.
    id: typeof message === 'string' ? `${kind}:${message}` : undefined,
    className: `toast--${kind}`,
    duration: options?.duration ?? DURATION[kind],
    removeDelay: REMOVE_DELAY,
  });
}

const toast = Object.assign(
  (message: ReactNode, options?: ToastOptions) => show('info', message, options),
  {
    success: (message: ReactNode, options?: ToastOptions) => show('success', message, options),
    error: (message: ReactNode, options?: ToastOptions) => show('error', message, options),
    dismiss: (id?: string) => hotToast.dismiss(id),
  }
);

export default toast;
