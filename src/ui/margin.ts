/** Signs on the map that never leave the picture: one whose place lies outside stands at the edge and points there. */

/** Left, top, right and bottom in pixels. */
export type Rect = readonly [x0: number, y0: number, x1: number, y1: number];

/** What a sign takes to the sides of its middle, above it and below it. */
export interface Extent {
  side: number;
  up: number;
  down: number;
}

export interface Pinned {
  x: number;
  y: number;
  /** The direction to the place in radians, or null if the sign stands on it. */
  to: number | null;
}

const size = ([x0, y0, x1, y1]: Rect): number => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);

/** The largest part of the sheet that no slip lies on. */
export const largest = (all: readonly Rect[]): Rect => all.reduce((a, b) => (size(b) > size(a) ? b : a));

const meet = (a: Pinned, e: Extent, b: Pinned, f: Extent): boolean => Math.abs(a.x - b.x) < e.side + f.side && a.y - e.up < b.y + f.down && a.y + e.down > b.y - f.up;

/** Puts all signs into the free part. At the edge they move along it until each of them can be read. */
export function pinned(places: readonly { x: number; y: number }[], extents: readonly Extent[], free: Rect): Pinned[] {
  const out: Pinned[] = [];
  const order = places.map((p, k) => {
    const e = extents[k]!;
    // A very narrow part has the sign in its middle.
    const hold = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    const x = hold(p.x, free[0] + e.side, free[2] - e.side);
    const y = hold(p.y, free[1] + e.up, free[3] - e.down);
    return { k, e, x, y, p, off: x !== p.x || y !== p.y };
  });
  // Those that stand on their place do not make room for the others.
  const done: { at: Pinned; e: Extent }[] = [];
  for (const q of order.sort((a, b) => Number(a.off) - Number(b.off))) {
    const { e, p } = q;
    let at: Pinned = { x: q.x, y: q.y, to: q.off ? Math.atan2(p.y - q.y, p.x - q.x) : null };
    if (q.off) {
      const upright = q.x !== p.x;
      const step = 6;
      for (let n = 0; n < 240 && done.some((d) => meet(at, e, d.at, d.e)); n++) {
        const by = (n % 2 ? 1 : -1) * Math.ceil((n + 1) / 2) * step;
        const x = upright ? q.x : q.x + by;
        const y = upright ? q.y + by : q.y;
        if (x < free[0] + e.side || x > free[2] - e.side || y < free[1] + e.up || y > free[3] - e.down) continue;
        const next = { x, y, to: Math.atan2(p.y - y, p.x - x) };
        if (!done.some((d) => meet(next, e, d.at, d.e))) at = next;
      }
    }
    done.push({ at, e });
    out[q.k] = at;
  }
  return out;
}
