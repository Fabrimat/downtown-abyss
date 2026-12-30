/** Signs on the map that never leave the picture: one whose place cannot be seen stands at the edge and points there. */

/** Left, top, right and bottom in pixels. */
export type Rect = readonly [x0: number, y0: number, x1: number, y1: number];

/** What a sign takes to the sides of its middle, above it and below it. */
export interface Extent {
  side: number;
  up: number;
  down: number;
}

export interface Place {
  x: number;
  y: number;
  /** What the sign takes on its place, and at the edge, where it says other things. */
  home: Extent;
  edge: Extent;
}

export interface Pinned {
  x: number;
  y: number;
  /** The direction to the place in radians, or null if the sign stands on it. */
  to: number | null;
}

const STEP = 6;

const size = ([x0, y0, x1, y1]: Rect): number => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);

/** The largest part of the sheet that no slip lies on. */
export const largest = (all: readonly Rect[]): Rect => all.reduce((a, b) => (size(b) > size(a) ? b : a));

export const boxOf = (x: number, y: number, e: Extent): Rect => [x - e.side, y - e.up, x + e.side, y + e.down];
export const meet = (a: Rect, b: Rect): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Around the edge of a rectangle, in steps. */
function* round([x0, y0, x1, y1]: Rect): Generator<[number, number]> {
  for (let x = x0; x <= x1; x += STEP) yield* [[x, y0], [x, y1]] as [number, number][];
  for (let y = y0; y <= y1; y += STEP) yield* [[x0, y], [x1, y]] as [number, number][];
}

/**
 * Where all signs go. `sheet` is what can be seen, `slips` lie on it, and `free` is the part without them at whose edge
 * the others stand. There they keep clear of each other, and of `hole` as long as there is room.
 */
export function pinned(places: readonly Place[], sheet: Rect, slips: readonly Rect[], free: Rect, hole: Rect): Pinned[] {
  const out: Pinned[] = [];
  const taken: Rect[] = [];
  places.forEach(({ x, y, home }, k) => {
    const b = boxOf(x, y, home);
    if (b[0] < sheet[0] || b[1] < sheet[1] || b[2] > sheet[2] || b[3] > sheet[3] || slips.some((s) => meet(b, s))) return;
    out[k] = { x, y, to: null };
    taken.push(b);
  });
  places.forEach(({ x: px, y: py, edge: e }, k) => {
    if (out[k]) return;
    // A very narrow part has the sign in its middle.
    const hold = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    const inner: Rect = [free[0] + e.side, free[1] + e.up, free[2] - e.side, free[3] - e.down];
    const nx = hold(px, inner[0], inner[2]);
    const ny = hold(py, inner[1], inner[3]);
    // The closest spot to that, along the whole edge if need be. Rather on the hole than on another sign.
    const spots = [[nx, ny] as [number, number], ...round(inner)].sort((a, b) => Math.hypot(a[0] - nx, a[1] - ny) - Math.hypot(b[0] - nx, b[1] - ny));
    const alone = ([x, y]: [number, number]): boolean => !taken.some((t) => meet(boxOf(x, y, e), t));
    const [x, y] = spots.find((s) => alone(s) && !meet(boxOf(...s, e), hole)) ?? spots.find(alone) ?? spots[0]!;
    out[k] = { x, y, to: Math.atan2(py - y, px - x) };
    taken.push(boxOf(x, y, e));
  });
  return out;
}
