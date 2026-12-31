/**
 * Signs on the map that can always be found. One whose place can be seen stands exactly on it, whatever else is there:
 * only what is written beside it makes room. One whose place cannot be seen stands at the very edge of the sheet, and
 * points there.
 */

/** Left, top, right and bottom in pixels. */
export type Rect = readonly [x0: number, y0: number, x1: number, y1: number];

/** What the text of a sign takes. */
export interface Size {
  wide: number;
  high: number;
}

export interface Place {
  x: number;
  y: number;
  /** The text on its place. */
  home: Size;
  /** The texts that it can have at the edge, the longest first. */
  edge: readonly Size[];
}

export interface Pinned {
  /** The middle of the sign. */
  x: number;
  y: number;
  /** The direction to the place in radians, or null if the sign stands on it. */
  to: number | null;
  /** Where its text goes. Null if there is no room for any. */
  text: Rect | null;
  /** Which of the texts at the edge that is. */
  short: number;
}

/** Pixels from the middle of a sign to its sides, with its rim, and to the tip of its arrow. */
export const SIGN = 15;
export const TIP = 28;
/** Half of the width of the arrow. */
const WING = 11;
/** Between a sign and its text. */
const GAP = 3;
const STEP = 6;
/** How far in from the edge a sign may stand where there is no more room at the edge itself. */
const ROWS = [16, 32, 48, 64, 80, 96];

export const around = (x: number, y: number, r: number): Rect => [x - r, y - r, x + r, y + r];
export const meet = (a: Rect, b: Rect): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const inside = (a: Rect, b: Rect): boolean => a[0] > b[0] - 0.01 && a[1] > b[1] - 0.01 && a[2] < b[2] + 0.01 && a[3] < b[3] + 0.01;

/** Is this place on the sheet, and not under a slip? */
const seen = (x: number, y: number, sheet: Rect, slips: readonly Rect[]): boolean => {
  const on = (r: Rect): boolean => x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3];
  return on(sheet) && !slips.some(on);
};

/** The square of a sign, and the arrow beside it. */
export const footprint = ({ x, y, to }: Pick<Pinned, 'x' | 'y' | 'to'>): Rect[] => {
  const square = around(x, y, SIGN);
  if (to === null) return [square];
  const [c, d] = [Math.cos(to), Math.sin(to)];
  // Its tip, and the two corners at the sign.
  const xs = [TIP * c, SIGN * c - WING * d, SIGN * c + WING * d];
  const ys = [TIP * d, SIGN * d + WING * c, SIGN * d - WING * c];
  return [square, [x + Math.min(...xs), y + Math.min(...ys), x + Math.max(...xs), y + Math.max(...ys)]];
};

/** Around the edge of a rectangle, in steps. */
function* round([x0, y0, x1, y1]: Rect): Generator<[number, number]> {
  for (let x = x0; x <= x1; x += STEP) yield* [[x, y0], [x, y1]] as [number, number][];
  for (let y = y0; y <= y1; y += STEP) yield* [[x0, y], [x1, y]] as [number, number][];
}

/** Where the way from the middle to a place leaves a rectangle around that middle. */
function leaves([mx, my]: readonly [number, number], x: number, y: number, [x0, y0, x1, y1]: Rect): [number, number] {
  const [dx, dy] = [x - mx, y - my];
  const k = Math.min(dx > 0 ? (x1 - mx) / dx : dx < 0 ? (x0 - mx) / dx : Infinity, dy > 0 ? (y1 - my) / dy : dy < 0 ? (y0 - my) / dy : Infinity);
  return k === Infinity ? [mx, y0] : [mx + dx * k, my + dy * k];
}

/** Where a text can go: below its sign, above it or beside it, and at the sides of the sheet a little further in. */
function* spots(x: number, y: number, { wide, high }: Size, sheet: Rect): Generator<Rect> {
  const left = Math.min(sheet[2] - wide - 2, Math.max(sheet[0] + 2, x - wide / 2));
  const top = Math.min(sheet[3] - high - 2, Math.max(sheet[1] + 2, y - high / 2));
  const off = SIGN + GAP;
  yield [left, y + off, left + wide, y + off + high];
  yield [left, y - off - high, left + wide, y - off];
  yield [x + off, top, x + off + wide, top + high];
  yield [x - off - wide, top, x - off, top + high];
}

/**
 * Where all signs go. `sheet` is what can be seen, `slips` lie on it, and `middle` is the place that the map looks at.
 * Signs at the edge keep clear of the slips, of each other, and of `hole` as long as there is room.
 * Where it is crowded all of them say less, and only then a second row stands behind the first.
 */
export function pinned(places: readonly Place[], sheet: Rect, slips: readonly Rect[], middle: readonly [number, number], hole: Rect): Pinned[] {
  const out: Pinned[] = [];
  const taken: Rect[] = [];
  const free = (r: Rect, more: readonly Rect[] = []): boolean => inside(r, sheet) && ![...slips, ...taken, ...more].some((t) => meet(r, t));
  const text = (p: Pick<Pinned, 'x' | 'y' | 'to'>, size: Size, more: readonly Rect[]): Rect | undefined => {
    for (const r of spots(p.x, p.y, size, sheet)) if (free(r, more)) return r;
    return undefined;
  };
  const here = places.map(({ x, y }) => seen(x, y, sheet, slips));
  places.forEach(({ x, y }, k) => here[k] && taken.push(around(x, y, SIGN)));
  places.forEach(({ x, y, home }, k) => {
    if (!here[k]) return;
    const r = text({ x, y, to: null }, home, [hole]) ?? text({ x, y, to: null }, home, []) ?? [...spots(x, y, home, sheet)][0]!;
    out[k] = { x, y, to: null, text: r, short: 0 };
    taken.push(r);
  });
  const rim: Rect = [sheet[0] + TIP, sheet[1] + TIP, sheet[2] - TIP, sheet[3] - TIP];
  const edge = [...round(rim)];
  const behind = ROWS.map((r) => [...round([rim[0] + r, rim[1] + r, rim[2] - r, rim[3] - r])]);
  const before = taken.length;
  const least = Math.max(...places.map((p) => p.edge.length));
  for (let short = 0; short <= least; short++) {
    taken.length = before;
    const all = places.map(({ x, y, edge: sizes }, k): Pinned | undefined => {
      if (here[k]) return out[k];
      const [ex, ey] = leaves(middle, x, y, rim);
      const far = ([a, b]: readonly [number, number]): number => Math.hypot(a - ex, b - ey);
      const near = (spots: [number, number][]): [number, number][] => spots.sort((a, b) => far(a) - far(b));
      const size = sizes[short];
      const way = near([[ex, ey], ...edge]);
      if (!size) way.push(...behind.flatMap((r) => near([...r])));
      const stand = (more: readonly Rect[]): Pinned | undefined => {
        for (const [a, b] of way) {
          const p = { x: a, y: b, to: Math.atan2(y - b, x - a), short };
          const own = footprint(p);
          if (!own.every((r) => free(r, more))) continue;
          if (!size) return { ...p, text: null };
          const r = text(p, size, [...more, ...own]);
          if (r) return { ...p, text: r };
        }
        return undefined;
      };
      const p = stand([hole]) ?? stand([]);
      if (p) taken.push(...footprint(p), ...(p.text ? [p.text] : []));
      return p;
    });
    if (short < least && all.includes(undefined)) continue;
    // Not even room for the signs alone: then they lie on each other, but still at the edge.
    return all.map((p, k) => p ?? bare(places[k]!, leaves(middle, places[k]!.x, places[k]!.y, rim), short));
  }
  return out;
}

const bare = ({ x, y }: Place, [a, b]: readonly [number, number], short: number): Pinned => ({ x: a, y: b, to: Math.atan2(y - b, x - a), text: null, short });
