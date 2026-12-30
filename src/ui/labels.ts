/**
 * What the museum knows about a thing, as drawings: how large it is beside something that everybody
 * knows, a stamp for how often it was eaten, and the label of the first one. Everything has the same
 * place for every thing. None of it is read out: museum.ts says the same in plain sentences.
 */
import { date, length, metres, t } from '../lang';
import type { Piece } from '../museum';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { el } from './dom';
import { lettering } from './lettering';
import { side, type Curator } from './pictures';

/** Beside what a thing of so many metres stands, and what stands there instead if it is that thing itself. */
const BESIDE: readonly [number, ArchKey, ArchKey][] = [
  [0.9, 'cone', 'person'],
  [8, 'person', 'car'],
  [24, 'bus', 'person'],
  [Infinity, 'lighthouse', 'bus'],
];

export function beside(p: Piece): ArchKey {
  if (p.room === 'people') return 'car';
  const { w, h, d } = ARCH[p.key];
  const [, one, other] = BESIDE.find(([to]) => Math.max(w, h, d) <= to)!;
  return one === p.key ? other : one;
}

/** The drawing is 100 wide and 40 high, and has room for the arrows on its left and below it. */
const WIDE = 100;
const HIGH = 40;
const LEFT = 12;
const BELOW = 10;
const TOP = 2;
const GAP = 7;

/** So many times as wide as the simulation counts is what one sees: rotors, wings, arms and branches. */
export const BROAD: { readonly [K in ArchKey]?: number } = {
  windturbine: 4.2,
  carrier: 1.6,
  sprinkler: 1.6,
  snowman: 1.5,
  windmill: 1.5,
  crane: 1.45,
  chopper: 1.35,
  watchpost: 1.35,
  gull: 1.3,
  steeple: 1.3,
  points: 1.3,
  chestnuts: 1.3,
};

const longOf = (key: ArchKey): number => Math.max(ARCH[key].w, ARCH[key].d);

/** Below this an arrow with two heads is only a blot. */
const SHORT = 7;

/** One head only, pointing down at something flat. */
const down = (x: number, y: number): string => `M${x + 0.3} ${(y - 10).toFixed(1)}L${x} ${y.toFixed(1)}M${x - 2.5} ${(y - 3.1).toFixed(1)}L${x} ${y.toFixed(1)}L${x + 2.6} ${(y - 2.9).toFixed(1)}`;

/** An arrow with two heads between two points that lie on one line, drawn by a quick hand. */
function arrow(x1: number, y1: number, x2: number, y2: number): string {
  const far = Math.hypot(x2 - x1, y2 - y1);
  const [u, v] = [(x2 - x1) / far, (y2 - y1) / far];
  const at = (along: number, out: number): string => `${(x1 + u * along - v * out).toFixed(1)} ${(y1 + v * along + u * out).toFixed(1)}`;
  const head = Math.min(3.4, far * 0.4);
  return [
    `M${at(0, 0)}Q${at(far * 0.4, Math.min(1, far * 0.03))} ${at(far, 0)}`,
    `M${at(head, -head * 0.75)}L${at(0, 0)}L${at(head * 0.9, head * 0.85)}`,
    `M${at(far - head * 0.9, -head * 0.85)}L${at(far, 0)}L${at(far - head, head * 0.75)}`,
  ].join('');
}

/** A length in pieces: before the point, the point, after it, the unit. From ten metres on nobody needs tenths. */
export function figures(n: number): string[] {
  const [, whole = '', point = '', part = '', unit = ''] = /^(\d+)(?:([.,])(\d+))?\s*(.*)$/.exec(n < 9.95 ? metres(n) : length(Math.round(n))) ?? [];
  return [whole, point, part, unit];
}

/**
 * A length in the letters of the game. They have no small ones, and M is not a metre; and their point is
 * so thin that 1.8 would read as 18, so it is drawn larger here.
 */
function sign(n: number): HTMLElement {
  const [whole, point, part, unit] = figures(n);
  const figure = (s: string): SVGSVGElement => lettering(s, { gap: 1.6 });
  return el('span', '', figure(whole!), ...(point ? [el('i', point === ',' ? 'point comma' : 'point'), figure(part!)] : []), el('b', '', unit!));
}

/**
 * The thing and what everybody knows on one ground, in the same scale. Nobody is as long as their feet,
 * so people only have a height. `instead` stands where the length of the others is. Of something that
 * is still missing (null) it only says that there is a size, in the same place and the same for all.
 */
export function measured(h: Curator, p: Piece | null, instead: HTMLElement | null = null): HTMLElement {
  const other = p ? beside(p) : 'person';
  const people = p?.room === 'people';
  const high = p ? ARCH[p.key].h : ARCH.person.h;
  const long = !p ? ARCH.person.h : people ? ARCH[p.key].w : longOf(p.key);
  const broad = long * ((p && BROAD[p.key]) ?? 1);
  const scale = Math.min(HIGH / Math.max(high, ARCH[other].h), (WIDE - GAP) / (broad + longOf(other)));
  const put = (key: ArchKey, middle: number, className: string): HTMLElement => {
    const { node, metres: span, ground } = side(h, key);
    node.classList.add(className);
    // Beside a thing somebody is only a shape, or their eyes would look like a second piece.
    if (ARCH[key].cat === 'people') node.classList.add('living');
    const size = span * scale;
    node.style.left = `${((LEFT + middle - size / 2) / (LEFT + WIDE)) * 100}%`;
    node.style.top = `${((TOP + HIGH - size * (1 - ground)) / (TOP + HIGH + BELOW)) * 100}%`;
    node.style.width = `${(size / (LEFT + WIDE)) * 100}%`;
    return node;
  };
  const w = broad * scale;
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('viewBox', `${-LEFT} ${-TOP} ${LEFT + WIDE} ${TOP + HIGH + BELOW}`);
  const draw = (d: string, className: string): void => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    lines.append(path);
  };
  draw(`M${-LEFT + 1} ${HIGH + 0.6}Q${WIDE * 0.3} ${HIGH - 0.1} ${WIDE * 0.6} ${HIGH + 0.7}T${WIDE - 1} ${HIGH + 0.4}`, 'ground');
  const top = HIGH - high * scale;
  const half = Math.max(long * scale, SHORT) / 2;
  if (p) {
    draw(HIGH - top < SHORT ? down(-4.5, Math.min(top, HIGH - 1.5)) : arrow(-4.5, HIGH - 0.8, -4.5, top), 'span');
    if (!people) draw(arrow(w / 2 - half, HIGH + 6, w / 2 + half, HIGH + 6), 'span');
  }

  const drawing = el('div', 'drawing', put(other, w + GAP + (longOf(other) * scale) / 2, 'known'), p && put(p.key, w / 2, 'piece'));
  drawing.append(lines);
  const tall = el('span', 'metres tall', p ? sign(high) : el('b', '', '?'));
  // In the middle of its arrow, and not much below the ground.
  tall.style.top = `${((TOP + HIGH - Math.max(high * scale, 12) / 2) / (TOP + HIGH + BELOW)) * 100}%`;
  const wide = el('span', 'metres long', people ? '' : p ? sign(long) : el('b', '', '?'));
  if (people) wide.classList.add('none');
  const box = el('div', 'measured', el('div', 'beside', tall), drawing, wide);
  box.setAttribute('aria-hidden', 'true');
  return el('div', 'sizes', box, instead);
}

/** How often it was eaten: a round stamp that comes down when the sheet opens. A separator would be as thin as the point, so there is none. */
export function stamped(n: number): HTMLElement {
  // A long number needs the whole width, and the sign goes below it.
  const long = n > 9999;
  const figure = (s: string): SVGSVGElement => lettering(s, { gap: 1.6 });
  const box = el('span', long ? 'eaten-stamp long' : 'eaten-stamp', ...(long ? [figure(String(n)), figure('x')] : [figure(`${n}x`)]));
  box.setAttribute('aria-hidden', 'true');
  return box;
}

/** Day and place of the first one, on a label with a pin. Without a day it cannot be seen, but keeps its place. */
export function pinned(day: string, city: string): HTMLElement {
  const box = el('span', day ? 'find-label' : 'find-label none', el('small', '', t('museum.first_one')), el('b', '', day ? date(day) : '\u00a0'), el('span', '', city || '\u00a0'));
  box.setAttribute('aria-hidden', 'true');
  return box;
}
