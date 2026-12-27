/**
 * A slider for a list that is scrolled with the thumb. The one of the browser jumps to wherever a finger
 * comes down, so scrolling past it would change a number. This one waits for a sideways start and then
 * moves along with the finger, from the value it has. Up and down is left to the list.
 */

/** Pixels sideways before it counts as sliding. For a finger more than browsers need to decide that they scroll. */
const START = { mouse: 3, finger: 16 };
/** Width of the handle: it cannot go closer to the ends than half of this. */
const HANDLE = 16;

/** A number while it is being moved. */
export interface Held {
  /** What it was at the start, which may be outside of what the slider can show. */
  readonly value: number;
  to(value: number): void;
  /** Exactly as it was. */
  back(): void;
}

export function slide(slider: HTMLInputElement, hold: () => Held): HTMLElement {
  const box = document.createElement('span');
  box.className = 'slide';
  box.append(slider);
  let from: { id: number; x: number; y: number; far: number; held: Held | null; last: number } | null = null;
  box.addEventListener('pointerdown', (e) => {
    if (from || e.button !== 0) return;
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, far: e.pointerType === 'mouse' ? START.mouse : START.finger, held: null, last: 0 };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (from?.id !== e.pointerId) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (!from.held) {
      if (Math.hypot(dx, dy) < from.far) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        from = null;
        return;
      }
      // A field that is still being typed into has its say first, and then follows the slider.
      const root = slider.getRootNode() as Document | ShadowRoot;
      if (root.activeElement instanceof HTMLElement) root.activeElement.blur();
      from.held = hold();
      from.last = from.held.value;
      // Without a jump by the pixels that it took to be sure.
      from.x = e.clientX;
      return;
    }
    const { held } = from;
    const wide = Math.max(1, slider.getBoundingClientRect().width - HANDLE);
    const [low, high] = [Number(slider.min), Number(slider.max)];
    const next = Math.min(Math.max(high, held.value), Math.max(Math.min(low, held.value), held.value + (dx / wide) * (high - low)));
    if (next === from.last) return;
    from.last = next;
    if (next === held.value) held.back();
    else held.to(next);
  });
  box.addEventListener('pointerup', (e) => {
    if (from?.id === e.pointerId) from = null;
  });
  // The browser took the finger away: that was not meant for the number.
  box.addEventListener('pointercancel', (e) => {
    if (from?.id !== e.pointerId) return;
    if (from.held && from.last !== from.held.value) from.held.back();
    from = null;
  });
  return box;
}
