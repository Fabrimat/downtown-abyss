/**
 * The page of the museum: a tab for each room, a card for each kind of thing, and on the slip the one
 * that was tapped, on a pedestal that can be turned. What stands where is in src/museum.ts, and the
 * pictures come from render/exhibit.ts.
 */
import { date, metres, t } from '../lang';
import { COUNTED, PIECES, ROOMS, found, has, type Museum, type Piece, type Room } from '../museum';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { binder, headCount, type Card, type Leaf } from './binder';
import { el, type Child } from './dom';
import { CATEGORY_ICON, DISTRICT_PATH, ICON, svg } from './icons';
import { choice } from './parts';

export interface Curator {
  readonly museum: Museum;
  exhibit(key: ArchKey, on: HTMLCanvasElement, turn?: number, bare?: boolean): boolean;
  looked(key: ArchKey): void;
}

const path = (d: string): string => svg(`<path d="${d}"/>`);
const ROOM_SIGN: Record<Room, string> = {
  people: CATEGORY_ICON.people,
  animals: CATEGORY_ICON.animals,
  wild: CATEGORY_ICON.nature,
  farm: path(DISTRICT_PATH.fields),
  street: CATEGORY_ICON.street,
  food: ICON.eat,
  shops: ICON.bag,
  vehicles: CATEGORY_ICON.vehicles,
  lorries: ICON.lorry,
  rail: CATEGORY_ICON.rail,
  port: path(DISTRICT_PATH.harbour),
  beach: path(DISTRICT_PATH.beach),
  camp: path(DISTRICT_PATH.camping),
  homes: path(DISTRICT_PATH.suburbs),
  villages: path(DISTRICT_PATH.walled),
  city: CATEGORY_ICON.buildings,
  public: path(DISTRICT_PATH.power),
  fair: path(DISTRICT_PATH.funfair),
  launch: path(DISTRICT_PATH.launch),
  // A ball of wool, with its thread.
  odd: path('M11 4a7.500 7.500 0 0 1 0 15a7.500 7.500 0 0 1 0-15M5 7.500c5 0 10 3.500 11.500 9M8 4.700c4.500 1 8.500 4 10 8M4 13.500c3.500 0 6 2 7.500 5.400M15 18c2 2.500 4 2.500 6.500 1.500'),
  office: CATEGORY_ICON.civic,
};

/** Pixels along each side of a picture on a card, and on the slip. */
const SMALL = 144;
const LARGE = 360;
/** Milliseconds of a frame that may go into pictures. */
const BUDGET = 7;
/** One press of an arrow key, and one pixel of a finger. */
const STEP = Math.PI / 12;
const DRAG = 0.012;

/** Every picture of a card is made once. */
const kept = new Map<ArchKey, HTMLCanvasElement>();
/** Gives their memory back. A run needs it more, and they are quickly made again. */
export const forget = (): void => kept.clear();

/** `draw` says whether there is a picture now. */
let queue: { canvas: HTMLCanvasElement; draw: () => boolean }[] = [];
/** Milliseconds until it is tried again, if the graphics card has gone for a while. */
const AGAIN = 500;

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

/** Pictures come one by one, so that the page is there at once also on a slow phone. */
function later(canvas: HTMLCanvasElement, draw: () => boolean, first = false): void {
  if (queue.length === 0) requestAnimationFrame(work);
  if (first) queue.unshift({ canvas, draw });
  else queue.push({ canvas, draw });
}

function picture(size: number): HTMLCanvasElement {
  const c = el('canvas');
  c.width = c.height = size;
  return c;
}

/** `bare` for a shape: with a pedestal below it nobody could tell where it ends. */
function small(h: Curator, key: ArchKey, bare = false): HTMLElement {
  const canvas = picture(SMALL);
  canvas.setAttribute('aria-hidden', 'true');
  const show = (): void => canvas.getContext('2d')?.drawImage(kept.get(key)!, 0, 0);
  if (kept.has(key)) show();
  else
    later(canvas, () => {
      const made = picture(SMALL);
      if (!h.exhibit(key, made, undefined, bare)) return false;
      kept.set(key, made);
      show();
      return true;
    });
  return el('span', 'exhibit', canvas);
}

/** The thing itself. A finger, the mouse and the arrow keys turn it. */
function turntable(h: Curator, key: ArchKey): HTMLElement {
  const canvas = picture(LARGE);
  canvas.setAttribute('aria-hidden', 'true');
  const stand = el('div', 'exhibit large', canvas);
  stand.tabIndex = 0;
  stand.setAttribute('role', 'slider');
  stand.setAttribute('aria-label', t('museum.turn'));
  stand.setAttribute('aria-valuemin', '0');
  stand.setAttribute('aria-valuemax', '360');
  let turn = 0;
  let asked = false;
  const show = (): void => {
    if (!asked) later(canvas, () => ((asked = false), h.exhibit(key, canvas, turn)), true);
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

/** The dark shape of something that nobody has eaten yet. */
function shape(h: Curator, key: ArchKey): HTMLElement {
  const canvas = picture(LARGE);
  canvas.setAttribute('aria-hidden', 'true');
  later(canvas, () => h.exhibit(key, canvas, undefined, true), true);
  return el('div', 'exhibit large', canvas);
}

type Filter = 'all' | 'eaten' | 'missing';
/** Stays until the game is closed, like the tab. */
let filter: Filter = 'all';

/** When and where the first one was, as far as anybody knows. */
function first(day: string, city: string): string {
  if (!day) return t('museum.first_lost');
  return city ? t('museum.first', { day: date(day), city }) : t('museum.first_day', { day: date(day) });
}

export function museumPage(h: Curator): { count: HTMLElement; body: HTMLElement[] } {
  const { museum } = h;
  /** The marks on the tabs, by room. */
  const marks = new Map<Room, HTMLElement>();
  const fresh = (p: Piece): boolean => museum.kinds[p.key]?.fresh === true;

  const card = (p: Piece): Card => {
    const { w, h: high, d } = ARCH[p.key];
    const known = has(museum, p) ? museum.kinds[p.key]! : null;
    const rare = (): HTMLElement | null => (p.rare ? el('small', 'tag', t('museum.rare')) : null);
    if (!known)
      return {
        id: p.key,
        cls: 'piece unknown',
        name: t('museum.unknown'),
        sign: () => small(h, p.key, true),
        large: () => shape(h, p.key),
        // They all have the same name, so whoever cannot see the shapes hears the hint at once.
        state: () => el('span', 'below', rare(), el('span', 'sr-only', t(`museum.hint_${p.hint}`))),
        more: () => [el('p', '', t(`museum.hint_${p.hint}`)), rare()],
      };
    let mark: HTMLElement | null = null;
    return {
      id: p.key,
      cls: 'piece',
      name: t(`thing.${p.key}`),
      sign: () => small(h, p.key),
      large: () => turntable(h, p.key),
      state: () => (mark = known.fresh ? el('small', 'tag new', t('museum.new')) : null) ?? rare(),
      more: (): Child[] => [
        el('p', '', t(`piece.${p.key}`)),
        // Nobody is as long as their feet.
        el('p', 'data', p.room === 'people' ? t('museum.tall', { high: metres(high) }) : t('museum.size', { long: metres(Math.max(w, d)), high: metres(high) })),
        el('p', 'data', t('museum.times', { n: known.n })),
        el('p', 'data', first(known.day, known.city)),
        rare(),
      ],
      told: () => {
        if (!known.fresh) return;
        h.looked(p.key);
        // That it is rare had to wait.
        mark?.replaceWith(rare() ?? '');
        if (!PIECES.some((q) => q.room === p.room && fresh(q))) marks.get(p.room)?.remove();
      },
    };
  };

  const rooms = (): HTMLElement[] => {
    const leaves = ROOMS.map((room): Leaf => {
      const all = PIECES.filter((p) => p.room === room);
      const counted = COUNTED.filter((p) => p.room === room);
      const shown = all.filter((p) => filter === 'all' || has(museum, p) === (filter === 'eaten'));
      const start = shown.find(fresh) ?? shown.find((p) => has(museum, p)) ?? shown[0];
      return {
        id: room,
        name: t(`museum.room_${room}`),
        word: t(`museum.tab_${room}`),
        sign: ROOM_SIGN[room],
        sum: [found(museum, counted), counted.length],
        cards: shown.map(card),
        first: start?.key ?? '',
        none: t(filter === 'missing' ? 'museum.nothing_missing' : 'museum.nothing_eaten'),
      };
    });
    marks.clear();
    const news = ROOMS.filter((room) => PIECES.some((p) => p.room === room && fresh(p)));
    const parts = binder('museum', t('page.museum'), leaves, museum.late ? el('p', 'aside', t('museum.late', { day: date(museum.opened) })) : null);
    for (const room of news) {
      if (!PIECES.some((p) => p.room === room && fresh(p))) continue;
      const mark = el('i', 'fresh-mark', el('span', 'sr-only', t('museum.new')));
      marks.set(room, mark);
      parts[0]!.children[ROOMS.indexOf(room)]!.append(mark);
    }
    return parts;
  };

  let parts = rooms();
  const pick = choice(
    t('museum.show'),
    (['all', 'eaten', 'missing'] as const).map((value) => ({ value, name: t(`museum.${value}`) })),
    filter,
    (value) => {
      filter = value;
      const old = parts;
      parts = rooms();
      // Only what the filter is about, so that the focus stays on it.
      old[0]!.before(...parts);
      for (const e of old) e.remove();
    },
  );
  return { count: headCount(found(museum), t('museum.of', { all: COUNTED.length })), body: [pick, ...parts] };
}
