// One panel at a time, over the map. Esc or a click outside closes it.

const overlay = document.getElementById('overlay')!;
const panel = document.getElementById('panel')!;
let keyHandler: ((e: KeyboardEvent) => boolean) | undefined;
let closeHandler: (() => void) | undefined;
let returnFocus: Element | null = null;

export function openModal(content: Node[], opts: { label: string; onKey?: (e: KeyboardEvent) => boolean; onClose?: () => void }) {
  if (overlay.hidden) returnFocus = document.activeElement;
  panel.replaceChildren(...content);
  panel.setAttribute('aria-label', opts.label);
  keyHandler = opts.onKey;
  closeHandler = opts.onClose;
  overlay.hidden = false;
  const first = panel.querySelector<HTMLElement | SVGElement>('button:not([disabled]), [tabindex="0"]');
  (first ?? panel).focus({ preventScroll: true });
}

export function closeModal() {
  if (overlay.hidden) return;
  overlay.hidden = true;
  panel.replaceChildren();
  keyHandler = undefined;
  const done = closeHandler;
  closeHandler = undefined;
  if (returnFocus instanceof HTMLElement) returnFocus.focus({ preventScroll: true });
  done?.();
}

export const modalOpen = () => !overlay.hidden;

const DIRECTIONS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
  ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0],
};

type Focusable = HTMLElement | SVGElement;
const focusables = () => [...panel.querySelectorAll<Focusable>('button:not([disabled]), [tabindex="0"]')];
const centre = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Move focus to the nearest option in a direction — works for lists, tabs, shop rows and the
 * places on the world map alike. Up/down wrap around at the ends.
 */
function navigate(dx: number, dy: number) {
  const items = focusables();
  if (!items.length) return;
  const cur = document.activeElement as Focusable | null;
  if (!cur || !items.includes(cur)) return items[dy < 0 || dx < 0 ? items.length - 1 : 0].focus();
  const c = centre(cur);
  let best: Focusable | undefined;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const p = centre(el);
    const along = dx ? (p.x - c.x) * dx : (p.y - c.y) * dy;
    if (along <= 4) continue;
    const across = Math.abs(dx ? p.y - c.y : p.x - c.x);
    const score = along + across * 3;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best && dy) best = dy > 0 ? items[0] : items[items.length - 1];
  if (!best && dx) best = items[(items.indexOf(cur) + (dx > 0 ? 1 : items.length - 1)) % items.length];
  best?.focus();
}

/** Give the open panel first look at a key. Returns true if it was handled. */
export function modalKey(e: KeyboardEvent): boolean {
  if (overlay.hidden) return false;
  if (e.key === 'Escape') {
    closeModal();
    return true;
  }
  if (keyHandler?.(e)) return true;
  const dir = DIRECTIONS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (dir) {
    navigate(dir[0], dir[1]);
    return true;
  }
  // Space or Enter on a focused option picks it (SVG places on the world map included).
  const el = document.activeElement;
  if ((e.key === 'Enter' || e.key === ' ') && el instanceof SVGElement && panel.contains(el)) {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  }
  return false;
}

overlay.addEventListener('mousedown', (e) => {
  if (e.target === overlay) closeModal();
});
