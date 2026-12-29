/**
 * What the museum knows about a thing, as drawings: how large it is beside something that everybody
 * knows, a stamp for how often it was eaten, and the label of the first one. Everything has the same
 * place for every thing. None of it is read out: museum.ts says the same in plain sentences.
 */
import { date, metres, number, t } from '../lang';
import type { Piece } from '../museum';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { el } from './dom';
import { lettering } from './lettering';
import { side, type Curator } from './pictures';

/** Beside what a thing of so many metres stands, and what stands there instead if it is that thing itself. */
const BESIDE: readonly [number, ArchKey, ArchKey][] = [
  [0.9, 'hen', 'person'],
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

const longOf = (key: ArchKey): number => Math.max(ARCH[key].w, ARCH[key].d);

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

/** The number in the letters of the game. They have no small ones, and M is not a metre. */
function sign(n: number): HTMLElement {
  const [, figure, unit] = /^([\d.,\s]*\d)\s*(.*)$/.exec(metres(n))!;
  return el('span', '', lettering(figure!, { gap: 1.6 }), el('b', '', unit!));
}

/** The thing and what everybody knows on one ground, in the same scale. Nobody is as long as their feet, so people only have a height. */
export function measured(h: Curator, p: Piece): HTMLElement {
  const other = beside(p);
  const people = p.room === 'people';
  const { h: high } = ARCH[p.key];
  const long = people ? ARCH[p.key].w : longOf(p.key);
  const scale = Math.min(HIGH / Math.max(high, ARCH[other].h), (WIDE - GAP) / (long + longOf(other)));
  const put = (key: ArchKey, middle: number, className: string): HTMLElement => {
    const { node, metres: span, ground } = side(h, key);
    node.classList.add(className);
    const size = span * scale;
    node.style.left = `${((LEFT + middle - size / 2) / (LEFT + WIDE)) * 100}%`;
    node.style.top = `${((TOP + HIGH - size * (1 - ground)) / (TOP + HIGH + BELOW)) * 100}%`;
    node.style.width = `${(size / (LEFT + WIDE)) * 100}%`;
    return node;
  };
  const w = long * scale;
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('viewBox', `${-LEFT} ${-TOP} ${LEFT + WIDE} ${TOP + HIGH + BELOW}`);
  const draw = (d: string, className: string): void => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    lines.append(path);
  };
  draw(`M${-LEFT + 1} ${HIGH + 0.6}Q${WIDE * 0.3} ${HIGH - 0.1} ${WIDE * 0.6} ${HIGH + 0.7}T${WIDE - 1} ${HIGH + 0.4}`, 'ground');
  draw(arrow(-6, HIGH - 0.8, -6, HIGH - Math.max(high * scale, 2.5)), 'span');
  if (!people) draw(arrow(0, HIGH + 6, Math.max(w, 2.5), HIGH + 6), 'span');

  const drawing = el('div', 'drawing', put(other, w + GAP + (longOf(other) * scale) / 2, 'known'), put(p.key, w / 2, 'piece'));
  drawing.append(lines);
  const tall = el('span', 'metres tall', sign(high));
  // In the middle of its arrow, but never below the ground.
  tall.style.top = `${((TOP + HIGH - Math.max(high * scale, 12) / 2) / (TOP + HIGH + BELOW)) * 100}%`;
  const wide = el('span', 'metres long', people ? '' : sign(long));
  if (people) wide.classList.add('none');
  const box = el('div', 'measured', el('div', 'beside', tall), drawing, wide);
  box.setAttribute('aria-hidden', 'true');
  return box;
}

/** How often it was eaten: a round stamp that comes down when the sheet opens. */
export function stamped(n: number): HTMLElement {
  const box = el('span', 'eaten-stamp', lettering(`${number(n)}x`.replace(/\s/g, ' '), { gap: 1.6 }));
  box.setAttribute('aria-hidden', 'true');
  return box;
}

/** Day and place of the first one, on a label with a pin. */
export function pinned(day: string, city: string): HTMLElement | null {
  if (!day) return null;
  const box = el('span', 'find-label', el('small', '', t('museum.first_one')), el('b', '', date(day)), city ? el('span', '', city) : null);
  box.setAttribute('aria-hidden', 'true');
  return box;
}
