import i18n from '../i18n';
import { getToastAnchor, type AnchorRect } from './toastAnchor';

/**
 * Small questions that open next to the control that asked for them. One at a time: a new question
 * answers the previous one with "cancel", so pressing Delete twice can't leave two on top of each
 * other. They wait until answered; components/ToastDialog.tsx draws them.
 */
interface BaseDialog {
  id: number;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  anchor: AnchorRect | null;
}

export type OpenDialog =
  | (BaseDialog & { kind: 'confirm'; settle: (value: boolean) => void })
  | (BaseDialog & { kind: 'prompt'; initialValue: string; placeholder?: string; settle: (value: string | null) => void });

let current: OpenDialog | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function setCurrent(dialog: OpenDialog | null) {
  current = dialog;
  listeners.forEach((listener) => listener());
}

export function subscribeToDialog(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getOpenDialog() {
  return current;
}

/** Answers the open question, if any, with "cancel". */
export function cancelToastDialog() {
  if (!current) return;
  if (current.kind === 'confirm') current.settle(false);
  else current.settle(null);
}

function open<T>(build: (base: { id: number; anchor: AnchorRect | null }, settle: (value: T) => void) => OpenDialog): Promise<T> {
  cancelToastDialog();
  return new Promise((resolve) => {
    const id = nextId++;
    setCurrent(build({ id, anchor: getToastAnchor() }, (value) => {
      if (current?.id === id) setCurrent(null);
      resolve(value);
    }));
  });
}

export function showConfirmToast(
  message: string,
  options?: { confirmLabel?: string; cancelLabel?: string }
): Promise<boolean> {
  return open<boolean>((base, settle) => ({
    ...base,
    kind: 'confirm',
    message,
    confirmLabel: options?.confirmLabel ?? i18n.t('common.confirm'),
    cancelLabel: options?.cancelLabel ?? i18n.t('common.cancel'),
    settle,
  }));
}

export function showPromptToast(
  label: string,
  options?: { initialValue?: string; placeholder?: string; confirmLabel?: string; cancelLabel?: string }
): Promise<string | null> {
  return open<string | null>((base, settle) => ({
    ...base,
    kind: 'prompt',
    message: label,
    initialValue: options?.initialValue ?? '',
    placeholder: options?.placeholder,
    confirmLabel: options?.confirmLabel ?? i18n.t('common.save'),
    cancelLabel: options?.cancelLabel ?? i18n.t('common.cancel'),
    settle,
  }));
}
