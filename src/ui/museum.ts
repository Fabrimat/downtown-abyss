/**
 * The museum: six halls at the entrance, and in each of them its rooms one below the other in one
 * long list, with a row of names that jumps to them. Whatever is tapped tells about itself on a sheet:
 * over the list on a phone, beside it on a wide screen. There is one way through all that is new, and
 * a search by name. What stands where is in src/museum.ts, and the pictures come from pictures.ts.
 */
import { date, t, thingSize } from '../lang';
import { COUNTED, HALLS, PIECES, ROOMS, found, has, kinOf, type Hall, type Museum, type Piece, type Room } from '../museum';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { headCount } from './binder';
import { el, type Child } from './dom';
import { ICON } from './icons';
import { measured, pinned, stamped } from './labels';
import { button, choice, signButton } from './parts';
import { shape, small, turntable, watch, type Curator } from './pictures';

export interface Keeper extends Curator {
  readonly museum: Museum;
  looked(key: ArchKey): void;
}

/** Puts a page on the screen: its name, where back leads, the number at its head, what helps to find the way, and the rest. */
export type Open = (title: string, back: () => void, count: HTMLElement | null, beside: readonly Child[], ...body: HTMLElement[]) => void;

type Place = Hall | 'entrance' | 'news' | 'search';
type Filter = 'all' | 'eaten' | 'missing';
/** Stays until the game is closed. */
let filter: Filter = 'all';

const NAMES = Object.keys(HALLS) as Hall[];
const isHall = (p: Place): p is Hall => p in HALLS;
const inRooms = (list: readonly Piece[], rooms: readonly Room[]): Piece[] => list.filter((p) => rooms.includes(p.room));

/** Room for the halls on the left and for the sheet on the right. The same numbers are in museum.css. */
const wide = matchMedia('(orientation: landscape) and (min-width: 1000px) and (min-height: 560px)');
/** So far below the upper edge of the list a room begins to be the one that somebody looks at. */
const NEAR = 60;

/** A kind of people is also found by other words than its name, such as those for a woman or a man. */
const also = (key: ArchKey): string => {
  const kin = kinOf(key);
  return kin ? t(`museum.also_${kin}`) : '';
};

/** Without accents and capitals, as people type. */
const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** When and where the first one was, as far as anybody knows. */
function first(day: string, city: string): string {
  if (!day) return t('museum.first_lost');
  return city ? t('museum.first', { day: date(day), city }) : t('museum.first_day', { day: date(day) });
}

export function museumPage(h: Keeper, leave: () => void, open: Open): void {
  const { museum } = h;
  const isNew = (p: Piece): boolean => museum.kinds[p.key]?.fresh === true;
  const sum = (list: readonly Piece[]): string => t('permits.of', { n: found(museum, list), all: list.length });

  let place: Place = 'entrance';
  /** Where the search and the way through the news lead back to. */
  let origin: Place = 'entrance';
  /** The hall that somebody has just come out of. */
  let last: Hall | null = null;
  /** What was new when the way through it began. */
  let news: readonly Piece[] = [];
  let query = '';
  /** Where every list was left, and what the sheet was about. */
  const spots = new Map<Place, number>();
  const told = new Map<Place, Piece>();

  let list = el('div', 'list');
  const go = (to: Place): void => {
    if (list.isConnected) spots.set(place, list.scrollTop);
    if ((to === 'news' || to === 'search') && to !== place) origin = place;
    if (isHall(place)) last = place;
    place = to;
    show();
  };
  const show = (): void => {
    wide.onchange = () => {
      if (list.isConnected) go(place);
    };
    list = el('div', 'list');
    watch(list);
    if (place === 'entrance') entrance();
    else things(place);
    if (spots.has(place)) list.scrollTop = spots.get(place)!;
  };

  const search = (): HTMLButtonElement => signButton(ICON.search, t('museum.search'), () => go('search'), 'seek');

  // The entrance

  const door = (hall: Hall): HTMLElement => {
    const { rooms, door: three } = HALLS[hall];
    const counted = inRooms(COUNTED, rooms);
    const fresh = inRooms(PIECES, rooms).filter(isNew).length;
    const share = el('i', 'share');
    share.style.setProperty('--share', `${(100 * found(museum, counted)) / counted.length}%`);
    const trio = three.map((key) => small(h, key, !museum.kinds[key]));
    const b = el('button', 'hall', el('span', 'trio', ...trio), el('b', '', t(`museum.hall_${hall}`)), el('small', '', sum(counted)), fresh > 0 ? el('small', 'tag new', t('museum.news_n', { n: fresh })) : null, share);
    b.type = 'button';
    if (hall === last) b.dataset['focus'] = '';
    b.addEventListener('click', () => go(hall));
    return el('li', '', b);
  };

  const entrance = (): void => {
    const n = PIECES.filter(isNew).length;
    const begin = (): void => {
      news = ROOMS.flatMap((room) => PIECES.filter((p) => p.room === room && isNew(p)));
      told.delete('news');
      spots.delete('news');
      go('news');
    };
    const walk = n > 0 ? button(t('museum.news', { n }), begin) : null;
    walk?.classList.add('walk');
    list.append(el('ul', 'halls', ...NAMES.map(door)));
    if (museum.late) list.append(el('p', 'aside', t('museum.late', { day: date(museum.opened) })));
    open(t('page.museum'), leave, headCount(found(museum), t('museum.of', { all: COUNTED.length })), [walk, search()], list);
  };

  // A list of things: a hall, what is new, or what was searched for

  const things = (here: Exclude<Place, 'entrance'>): void => {
    /** All that is in the list, from its first room to its last. */
    let order: Piece[] = [];
    const cards = new Map<Piece, HTMLButtonElement>();
    const heads = new Map<Room, HTMLElement>();
    const ways = new Map<Room, HTMLButtonElement>();
    /** Looks again whether there is still something new in a room. */
    const marks: (() => void)[] = [];
    let now: Room | null = null;
    /** Where a jump has ended: a short room at the end never gets to the upper edge. */
    let landed = -1;

    const rare = (p: Piece): HTMLElement | null => (p.rare ? el('small', 'tag', t('museum.rare')) : null);

    const cardOf = (p: Piece): HTMLElement => {
      const known = has(museum, p);
      const b = el(
        'button',
        known ? 'card piece' : 'card piece unknown',
        small(h, p.key, !known),
        el('b', '', known ? t(`thing.${p.key}`) : t('museum.unknown')),
        isNew(p) ? el('small', 'tag new', t('museum.new')) : rare(p),
        // They all have the same name, so whoever cannot see the shapes hears the hint at once.
        known ? null : el('span', 'sr-only', t(`museum.hint_${p.hint}`)),
      );
      b.type = 'button';
      b.addEventListener('click', () => tell(p));
      cards.set(p, b);
      return el('li', '', b);
    };

    const stand = (room: Room | null): void => {
      if (room === now) return;
      now = room;
      for (const [r, b] of ways) {
        if (r === room) {
          b.setAttribute('aria-current', 'true');
          // Only the row itself goes by, and only sideways: in a column nothing moves.
          const row = b.parentElement!;
          row.scrollLeft += b.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - b.offsetWidth) / 2;
        } else b.removeAttribute('aria-current');
      }
    };
    const jump = (room: Room): void => {
      const head = heads.get(room);
      if (!head) return;
      list.scrollTop = head.offsetTop;
      landed = list.scrollTop;
      stand(room);
    };
    list.addEventListener(
      'scroll',
      () => {
        if (Math.abs(list.scrollTop - landed) < 1) return;
        landed = -1;
        let at: Room | null = null;
        for (const [room, head] of heads) if (at === null || head.offsetTop <= list.scrollTop + NEAR) at = room;
        stand(at);
      },
      { passive: true },
    );

    /** Says how much a search has found. */
    const status = el('p', 'aside');
    status.setAttribute('role', 'status');

    /** Everything below the way finder. */
    const fill = (): void => {
      cards.clear();
      heads.clear();
      list.replaceChildren();
      if (isHall(here)) order = inRooms(PIECES, HALLS[here].rooms).filter((p) => filter === 'all' || has(museum, p) === (filter === 'eaten'));
      else if (here === 'news') order = [...news];
      else {
        const words = plain(query).split(/\s+/).filter(Boolean);
        const hit = (p: Piece): boolean => words.length > 0 && has(museum, p) && words.every((w) => plain(`${t(`thing.${p.key}`)} ${also(p.key)}`).includes(w));
        order = ROOMS.flatMap((room) => PIECES.filter((p) => p.room === room && hit(p)));
        status.textContent = words.length === 0 ? t('museum.search_hint') : order.length > 0 ? t('museum.search_n', { n: order.length }) : t('museum.search_none');
      }
      for (const room of isHall(here) ? HALLS[here].rooms : ROOMS.filter((r) => order.some((p) => p.room === r))) {
        const own = order.filter((p) => p.room === room);
        const head = el('h3', 'leaf', t(`museum.room_${room}`), isHall(here) ? el('small', '', sum(inRooms(COUNTED, [room]))) : null);
        head.tabIndex = -1;
        heads.set(room, head);
        list.append(head);
        if (room === 'people' && isHall(here)) list.append(el('p', 'aside', t('museum.people_note')));
        list.append(own.length > 0 ? el('ul', 'cards', ...own.map(cardOf)) : el('p', 'aside', t(filter === 'missing' ? 'museum.nothing_missing' : 'museum.nothing_eaten')));
      }
    };

    // The sheet

    const where = el('p', 'where');
    const stage = el('div', 'stage');
    const words = el('div', 'telling');
    words.setAttribute('role', 'status');
    const step = (by: number): void => {
      const at = order.indexOf(told.get(here)!) + by;
      if (here === 'news' && at === order.length) return go(origin);
      const p = order[(at + order.length) % order.length]!;
      tell(p);
      cards.get(p)!.scrollIntoView({ block: 'nearest' });
    };
    const after = button(t('museum.after'), () => step(1));
    /** On a phone nothing below the sheet can be reached. */
    const cover = (on: boolean): void => {
      veil.hidden = !on;
      list.inert = on;
      const guide = list.parentElement?.querySelector<HTMLElement>('.finding');
      if (guide) guide.inert = on;
    };
    const shut = (): void => {
      sheet.hidden = true;
      cover(false);
      cards.get(told.get(here)!)?.focus({ preventScroll: true });
    };
    const veil = el('div', 'veil');
    veil.addEventListener('click', shut);
    const sheet = el('section', 'placard', where, stage, words, signButton(ICON.close, t('museum.shut'), shut, 'shut'), el('div', 'leaves', button(t('museum.before'), () => step(-1)), after));
    sheet.hidden = veil.hidden = true;
    sheet.tabIndex = -1;
    if (!wide.matches) {
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
    }

    const facts = (p: Piece): HTMLElement[] => {
      const { w, h: high, d } = ARCH[p.key];
      const { n, day, city } = museum.kinds[p.key]!;
      // Drawn above, see labels.ts. These are the same facts for whoever listens.
      return [
        el('p', '', t(`piece.${p.key}`)),
        // Nobody is as long as their feet.
        el('p', 'sr-only large-as', p.room === 'people' ? t('museum.tall', { high: thingSize(high) }) : t('museum.size', { long: thingSize(Math.max(w, d)), high: thingSize(high) })),
        el('p', 'sr-only said', t('museum.times', { n })),
        // Without a day there is no label to pin.
        el('p', day ? 'sr-only said' : 'data', first(day, city)),
      ];
    };

    /** A kind is only one of many people: this shows the others. */
    const someone = (key: ArchKey): HTMLElement => {
      let n = 0;
      const said = el('span', 'sr-only');
      said.setAttribute('role', 'status');
      const b = button(t('museum.other'), () => {
        n++;
        stage.querySelector('.exhibit')!.replaceWith(turntable(h, key, n));
        said.textContent = t('museum.other_now', { n: n + 1 });
      });
      return el('div', 'other', b, said);
    };

    /** `asked` is false for what stands beside a list by itself: that is not read out, or it would talk into every letter of a search. */
    const tell = (p: Piece, asked = true): void => {
      words.setAttribute('aria-live', asked ? 'polite' : 'off');
      cards.get(told.get(here)!)?.removeAttribute('aria-current');
      told.set(here, p);
      cards.get(p)!.setAttribute('aria-current', 'true');
      const at = order.indexOf(p);
      const known = has(museum, p);
      const name = known ? t(`thing.${p.key}`) : t('museum.unknown');
      sheet.setAttribute('aria-label', name);
      where.replaceChildren(el('span', '', t(`museum.room_${p.room}`)));
      if (here === 'news') where.append(' ', el('small', '', t('permits.of', { n: at + 1, all: order.length })));
      stage.replaceChildren(known ? turntable(h, p.key) : shape(h, p.key));
      if (known) {
        const { n, day, city } = museum.kinds[p.key]!;
        const drawn = measured(h, p, p.room === 'people' ? someone(p.key) : null);
        stage.append(pinned(day, city), stamped(n), drawn);
      } else stage.append(pinned('', ''), measured(h, null));
      words.replaceChildren(el('strong', '', name));
      words.append(...(known ? facts(p) : [el('p', '', t(`museum.hint_${p.hint}`))]));
      // Beside the room it can always be seen. It is said where it was.
      const mark = rare(p);
      if (mark) {
        mark.setAttribute('aria-hidden', 'true');
        where.append(' ', mark);
        words.append(el('p', 'sr-only', t('museum.rare')));
      }
      words.scrollTop = 0;
      after.querySelector('.btn-text')!.textContent = here === 'news' && at === order.length - 1 ? t('museum.done') : t('museum.after');
      if (isNew(p)) {
        h.looked(p.key);
        // That it is rare had to wait.
        cards.get(p)!.querySelector('.tag')?.replaceWith(rare(p) ?? '');
        for (const again of marks) again();
      }
      if (!sheet.hidden) return;
      sheet.hidden = false;
      if (wide.matches) return;
      cover(true);
      sheet.focus({ preventScroll: true });
    };

    /** Beside a list there is always something, but never something new that nobody has asked for. */
    const settle = (): void => {
      sheet.hidden = veil.hidden = true;
      const before = told.get(here);
      const p = before && order.includes(before) ? before : (order.find((q) => has(museum, q) && !isNew(q)) ?? order.find((q) => !has(museum, q)));
      if (wide.matches && p) tell(p, false);
    };

    // The way finder

    const way = (room: Room): HTMLElement => {
      const b = el('button', 'way', t(wide.matches ? `museum.room_${room}` : `museum.tab_${room}`));
      b.type = 'button';
      b.addEventListener('click', () => {
        jump(room);
        heads.get(room)?.focus({ preventScroll: true });
      });
      ways.set(room, b);
      if (!isHall(here)) return b;
      const mark = el('i', 'fresh-mark', el('span', 'sr-only', t('museum.new')));
      const again = (): void => {
        if (PIECES.some((p) => p.room === room && isNew(p))) b.append(mark);
        else mark.remove();
      };
      again();
      marks.push(again);
      return b;
    };
    const hallWay = (hall: Hall): HTMLElement => {
      const b = el('button', 'way of-hall', el('b', '', t(`museum.hall_${hall}`)), el('small', '', sum(inRooms(COUNTED, HALLS[hall].rooms))));
      b.type = 'button';
      b.addEventListener('click', () => (hall === here ? (list.scrollTop = 0) : go(hall)));
      if (hall === here) {
        b.setAttribute('aria-current', 'page');
        b.dataset['focus'] = '';
      }
      return b;
    };
    /** On a wide screen every hall is there, and the rooms of this list below them. */
    const guide = (rooms: readonly Room[]): HTMLElement => {
      const all = rooms.map(way);
      const nav = el('nav', rooms.length > 4 ? 'names many' : 'names', ...(wide.matches ? [...NAMES.map(hallWay), all.length > 0 ? el('div', 'ways', ...all) : null] : all));
      nav.setAttribute('aria-label', t('museum.rooms'));
      return nav;
    };

    const put = (title: string, count: HTMLElement | null, ...beside: Child[]): void => {
      const back = (): void => {
        if (sheet.hidden || wide.matches) go(isHall(here) ? 'entrance' : origin);
        else shut();
      };
      open(title, back, count, beside, list, veil, sheet);
      stand([...heads.keys()][0] ?? null);
    };

    fill();
    if (isHall(here)) {
      const { rooms } = HALLS[here];
      const pick = choice(
        t('museum.show'),
        (['all', 'eaten', 'missing'] as const).map((value) => ({ value, name: t(`museum.${value}`) })),
        filter,
        (value) => {
          filter = value;
          fill();
          // Somebody is still in the same room.
          if (now) jump(now);
          settle();
        },
      );
      put(t(`museum.hall_${here}`), el('p', 'count', sum(inRooms(COUNTED, rooms))), pick, search(), guide(rooms));
      settle();
    } else if (here === 'news') {
      put(t('museum.news_title'), null, guide(ROOMS.filter((room) => news.some((p) => p.room === room))));
      if (!told.has('news') && order[0]) tell(order[0]);
      else settle();
    } else {
      const field = el('input', 'find');
      field.type = 'text';
      field.value = query;
      field.autocomplete = 'off';
      field.enterKeyHint = 'search';
      field.placeholder = t('museum.search');
      field.setAttribute('aria-label', t('museum.search'));
      field.addEventListener('input', () => {
        query = field.value;
        fill();
        list.scrollTop = 0;
        settle();
      });
      put(t('museum.search_title'), null, el('div', 'finder', field, status), wide.matches ? guide([]) : null);
      settle();
      field.focus({ preventScroll: true });
    }
  };

  show();
}
