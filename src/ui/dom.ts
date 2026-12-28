/** A few helpers instead of a framework. */
export type Child = Node | string | null;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null) e.append(k);
  return e;
}

/** Words with a part between two stars, which gets a tag of its own. */
export const marked = (text: string, tag: 'b' | 'strong' = 'b'): Child[] => text.split('*').map((part, k) => (k % 2 ? el(tag, '', part) : part));

export function icon(html: string, cls = 'icon'): HTMLSpanElement {
  const s = el('span', cls);
  // Static markup from icons.ts, never user input.
  s.innerHTML = html;
  return s;
}

/**
 * For a button that something else can take the place of at any moment. The click of a finger comes a
 * little after the finger has left, on a slow device with a picture in between, and goes to whatever is
 * there by then. So this calls back, once, when a finger leaves the place of the button it came down on.
 * Whatever is below gets the click instead, so there must be nothing there that it could press.
 */
export function onTouch(b: HTMLElement, run: () => void): void {
  let place: DOMRect | null = null;
  let done = false;
  const once = (): void => {
    if (!done) run();
    done = true;
  };
  b.addEventListener('pointerdown', (e) => (place = e.pointerType === 'mouse' ? null : b.getBoundingClientRect()));
  b.addEventListener('pointercancel', () => (place = null));
  b.addEventListener('pointerup', (e) => {
    if (place && e.clientX >= place.left && e.clientX <= place.right && e.clientY >= place.top && e.clientY <= place.bottom) once();
    place = null;
  });
  b.addEventListener('click', once);
}

/** Calls back when a button is pressed, also by a second finger: browsers only report clicks for the first. */
export function onPress(b: HTMLElement, run: () => void): void {
  let handled = -Infinity;
  b.addEventListener('pointerup', (e) => {
    if (e.isPrimary || !b.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
    handled = e.timeStamp;
    run();
  });
  b.addEventListener('click', (e) => {
    if (e.timeStamp - handled > 500) run();
  });
}
