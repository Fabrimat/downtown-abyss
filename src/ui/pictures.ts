/**
 * The pictures of the museum: small ones on the cards, and a large one that can be turned. They are
 * made by render/exhibit.ts, one after the other and only once they come into sight, so that a hall
 * with many things is there at once also on a slow phone.
 */
import { t } from '../lang';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { el } from './dom';

export interface Curator {
  /** False if there is no picture now. `guest` is for people: which one of the kind. */
  exhibit(key: ArchKey, on: HTMLCanvasElement, turn?: number, bare?: boolean, guest?: number): boolean;
  /** Straight from the side, for a comparison of sizes. */
  aside(key: ArchKey, on: HTMLCanvasElement): boolean;
}

/** The same as SIDE in render/exhibit.ts, which the pages do not load. */
export const ROOM = 1.6;
export const GROUND = 0.08;

/** Pixels along each side of a picture on a card, and of the large one. */
const SMALL = 144;
const LARGE = 360;
/** One from the side has more room around it. */
const ASIDE = 440;
/** Milliseconds of a frame that may go into pictures. */
const BUDGET = 7;
/** Milliseconds until it is tried again, if the graphics card has gone for a while. */
const AGAIN = 500;
/** One press of an arrow key, and one pixel of a finger. */
const STEP = Math.PI / 12;
const DRAG = 0.012;

/** Every picture of a card is made once. */
const kept = new Map<ArchKey, HTMLCanvasElement>();
/** Gives their memory back. A run needs it more, and they are quickly made again. */
export const forget = (): void => kept.clear();

/** `draw` says whether there is a picture now. */
let queue: { canvas: HTMLCanvasElement; draw: () => boolean }[] = [];

function work(): void {
  const end = performance.now() + BUDGET;
  // Whatever is not on the page any more is not needed.
  queue = queue.filter((q) => q.canvas.isConnected);
  while (queue.length > 0 && performance.now() < end) {
    if (!queue[0]!.draw()) {
      setTimeout(work, AGAIN);
      return;
    }
    queue.shift();
  }
  if (queue.length > 0) requestAnimationFrame(work);
}

function later(canvas: HTMLCanvasElement, draw: () => boolean, first = false): void {
  if (queue.length === 0) requestAnimationFrame(work);
  if (first) queue.unshift({ canvas, draw });
  else queue.push({ canvas, draw });
}

/** What still has to be drawn once it can be seen. */
const waiting = new WeakMap<Element, () => boolean>();
let sight: IntersectionObserver | null = null;

/** From now on pictures wait until they are nearly in sight in this list. */
export function watch(list: HTMLElement): void {
  sight?.disconnect();
  sight = new IntersectionObserver(
    (all) => {
      for (const { target, isIntersecting } of all) {
        const draw = waiting.get(target);
        if (!isIntersecting || !draw) continue;
        waiting.delete(target);
        sight?.unobserve(target);
        later(target as HTMLCanvasElement, draw);
      }
    },
    { root: list, rootMargin: '300px 0px' },
  );
}

function picture(size: number): HTMLCanvasElement {
  const c = el('canvas');
  c.width = c.height = size;
  c.setAttribute('aria-hidden', 'true');
  return c;
}

/** `bare` for a shape: with a pedestal below it nobody could tell where it ends. */
export function small(h: Curator, key: ArchKey, bare = false): HTMLElement {
  const canvas = picture(SMALL);
  const show = (): void => canvas.getContext('2d')?.drawImage(kept.get(key)!, 0, 0);
  if (kept.has(key)) show();
  else {
    waiting.set(canvas, () => {
      if (!kept.has(key)) {
        const made = picture(SMALL);
        if (!h.exhibit(key, made, undefined, bare)) return false;
        kept.set(key, made);
      }
      show();
      return true;
    });
    sight?.observe(canvas);
  }
  return el('span', bare ? 'exhibit shape' : 'exhibit', canvas);
}

/** The thing itself. A finger, the mouse and the arrow keys turn it. */
export function turntable(h: Curator, key: ArchKey, guest = 0): HTMLElement {
  const canvas = picture(LARGE);
  const stand = el('div', 'exhibit large', canvas);
  stand.tabIndex = 0;
  stand.setAttribute('role', 'slider');
  stand.setAttribute('aria-label', t('museum.turn'));
  stand.setAttribute('aria-valuemin', '0');
  stand.setAttribute('aria-valuemax', '360');
  let turn = 0;
  let asked = false;
  const show = (): void => {
    if (!asked) later(canvas, () => ((asked = false), h.exhibit(key, canvas, turn, false, guest)), true);
    asked = true;
    const n = ((Math.round((turn * 180) / Math.PI) % 360) + 360) % 360;
    stand.setAttribute('aria-valuenow', String(n));
    stand.setAttribute('aria-valuetext', t('museum.turned', { n }));
  };
  stand.addEventListener('keydown', (e) => {
    const to = { ArrowRight: turn + STEP, ArrowUp: turn + STEP, ArrowLeft: turn - STEP, ArrowDown: turn - STEP, Home: 0 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    turn = to;
    show();
  });
  let at: number | null = null;
  stand.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    at = e.clientX;
    stand.setPointerCapture(e.pointerId);
  });
  stand.addEventListener('pointermove', (e) => {
    if (at === null || !e.isPrimary) return;
    turn += (e.clientX - at) * DRAG;
    at = e.clientX;
    show();
  });
  for (const end of ['pointerup', 'pointercancel'] as const) stand.addEventListener(end, () => (at = null));
  show();
  return stand;
}

/** A thing straight from the side: how many metres its picture is wide and high, and which part of that is below the ground. */
export function side(h: Curator, key: ArchKey): { node: HTMLElement; metres: number; ground: number } {
  const canvas = picture(ASIDE);
  later(canvas, () => h.aside(key, canvas));
  const { w, h: high, d } = ARCH[key];
  return { node: el('span', 'aside-view', canvas), metres: Math.max(w, high, d) * ROOM, ground: GROUND };
}

/** The dark shape of something that nobody has eaten yet. */
export function shape(h: Curator, key: ArchKey): HTMLElement {
  const canvas = picture(LARGE);
  later(canvas, () => h.exhibit(key, canvas, undefined, true), true);
  return el('div', 'exhibit large shape', canvas);
}
