/** Two helpers instead of a framework. */
export type Child = Node | string | null;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null) e.append(k);
  return e;
}

export function icon(html: string, cls = 'icon'): HTMLSpanElement {
  const s = el('span', cls);
  // Static markup from icons.ts, never user input.
  s.innerHTML = html;
  return s;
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
