import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { placeByAnchor } from '../utils/toastAnchor';
import { cancelToastDialog, getOpenDialog, subscribeToDialog, type OpenDialog } from '../utils/toastDialogs';

/** Draws the question asked by showConfirmToast / showPromptToast. Mounted once, in App. */
export default function ToastDialogHost() {
  const dialog = useSyncExternalStore(subscribeToDialog, getOpenDialog);
  return dialog ? <ToastDialog key={dialog.id} dialog={dialog} /> : null;
}

function ToastDialog({ dialog }: { dialog: OpenDialog }) {
  const boxRef = useRef<HTMLFormElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(dialog.kind === 'prompt' ? dialog.initialValue : '');
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const isConfirm = dialog.kind === 'confirm';

  useLayoutEffect(() => {
    const place = () => {
      const box = boxRef.current;
      if (!box) return;
      setPosition(placeByAnchor(
        dialog.anchor,
        { width: box.offsetWidth, height: box.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight }
      ));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [dialog]);

  useEffect(() => {
    const previous = document.activeElement;
    // Cancel, so that a second Enter on the button that asked doesn't delete anything.
    (inputRef.current ?? cancelRef.current)?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    // Captured and stopped: Escape answers the question and doesn't also leave the page behind it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancelToastDialog();
    };
    // A press elsewhere means no, except while typing, where it would throw the text away.
    const onPointerDown = (event: PointerEvent) => {
      if (isConfirm && !boxRef.current?.contains(event.target as Node)) cancelToastDialog();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [isConfirm]);

  return (
    <form
      ref={boxRef}
      className="toast-dialog"
      style={position}
      role={isConfirm ? 'alertdialog' : 'dialog'}
      aria-labelledby="toast-dialog-message"
      // Keys typed here are not shortcuts for the page behind.
      onKeyDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (dialog.kind === 'confirm') dialog.settle(true);
        else dialog.settle(value);
      }}
    >
      {dialog.kind === 'confirm' ? (
        <p id="toast-dialog-message">{dialog.message}</p>
      ) : (
        <label>
          <span id="toast-dialog-message">{dialog.message}</span>
          <input
            ref={inputRef}
            value={value}
            placeholder={dialog.placeholder}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
      )}
      <div className="toast-dialog-actions">
        <button ref={cancelRef} type="button" className="btn btn--secondary btn--sm" onClick={cancelToastDialog}>
          {dialog.cancelLabel}
        </button>
        <button type="submit" className="btn btn--primary btn--sm">{dialog.confirmLabel}</button>
      </div>
    </form>
  );
}
