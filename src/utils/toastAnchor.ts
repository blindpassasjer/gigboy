/**
 * Remembers the control that was last pressed, so a question can open next to it. This is not
 * document.activeElement: Safari doesn't focus a button when it is clicked, and a menu item is
 * already gone by the time its question opens.
 */
export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const CONTROL = 'button, a, label, input, select, textarea, summary, [role="button"], [role="menuitem"]';

let last: { element: Element; rect: AnchorRect } | null = null;

function remember(target: EventTarget | null) {
  if (!(target instanceof Element) || target === document.body) return;
  // The press often lands on the icon inside a button.
  const element = target.closest(CONTROL);
  if (!element) return;
  const { top, bottom, left, right } = element.getBoundingClientRect();
  last = { element, rect: { top, bottom, left, right } };
}

if (typeof document !== 'undefined') {
  // Capture phase, so a control that stops the event is still noticed.
  document.addEventListener('pointerdown', (event) => remember(event.target), true);
  document.addEventListener('keydown', () => remember(document.activeElement), true);
}

/** Where the last pressed control is, or was if it has left the page. Null if nothing was pressed. */
export function getToastAnchor(): AnchorRect | null {
  if (!last) return null;
  const rect = last.element.getBoundingClientRect();
  if (!last.element.isConnected || (rect.width === 0 && rect.height === 0)) return last.rect;
  return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
}

const MARGIN = 12;
const GAP = 10;

/** Below the control, above it when there is no room, and always inside the window. */
export function placeByAnchor(
  anchor: AnchorRect | null,
  size: { width: number; height: number },
  viewport: { width: number; height: number }
): { top: number; left: number } {
  const maxLeft = Math.max(MARGIN, viewport.width - MARGIN - size.width);
  const maxTop = Math.max(MARGIN, viewport.height - MARGIN - size.height);
  const clamp = (value: number, max: number) => Math.min(Math.max(value, MARGIN), max);
  if (!anchor) {
    return { top: clamp(viewport.height * 0.2, maxTop), left: clamp((viewport.width - size.width) / 2, maxLeft) };
  }
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - size.height;
  return {
    top: clamp(below > maxTop && above >= MARGIN ? above : below, maxTop),
    left: clamp((anchor.left + anchor.right - size.width) / 2, maxLeft),
  };
}
