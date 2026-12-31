/**
 * The plan of the cork foundry: the outline of every area, and the doorways between them. The outlines fit into each
 * other like the pieces of a puzzle. Their edges run along x, along z or at 45 degrees, and every edge that two of
 * them share is a partition. Whatever belongs to no area is the main way.
 */
export type Corner = readonly [number, number];

export type AreaId =
  | 'loading' | 'store' | 'packing' | 'production' | 'furnaces' | 'workshop' | 'painting' | 'lab'
  | 'canteen' | 'changing' | 'control' | 'office' | 'meeting' | 'archive' | 'anteroom' | 'boss';

export const OUTLINES: Readonly<Record<AreaId, readonly Corner[]>> = {
  loading: [[-83, 60], [-9, 60], [-9, 50], [-5, 46], [0, 46], [-7, 39], [-19, 39], [-25, 33], [-38, 33], [-46, 41], [-62, 41], [-70, 33], [-83, 33]],
  store: [[12, 60], [46, 60], [46, 49], [36, 39], [5, 39], [12, 46]],
  packing: [[46, 60], [83, 60], [83, 33], [62, 33], [56, 39], [36, 39], [46, 49]],
  production: [[-83, 33], [-70, 33], [-62, 41], [-46, 41], [-38, 33], [-25, 33], [-25, 21], [-19, 15], [-27, 7], [-36, -2], [-62, -2], [-70, 6], [-83, 6]],
  canteen: [[5, 39], [36, 39], [36, 19], [30, 19], [21, 10], [10, 10], [-1, 21], [-1, 33]],
  changing: [[36, 39], [56, 39], [62, 33], [83, 33], [83, 13], [50, 13], [44, 19], [36, 19]],
  painting: [[21, 10], [30, 19], [44, 19], [50, 13], [50, 0], [42, -8], [27, -8], [27, 4]],
  lab: [[50, 13], [83, 13], [83, -12], [62, -12], [58, -8], [42, -8], [50, 0]],
  furnaces: [[-83, 6], [-70, 6], [-62, -2], [-36, -2], [-36, -18], [-44, -26], [-83, -26]],
  workshop: [[-19, 15], [-7, 15], [3, 5], [3, -8], [-7, -18], [-12, -18], [-18, -24], [-30, -24], [-36, -18], [-36, -2], [-27, 7]],
  control: [[27, -8], [42, -8], [46, -12], [46, -21], [36, -31], [18, -31], [5, -18], [9, -14], [21, -14]],
  office: [[42, -8], [58, -8], [62, -12], [83, -12], [83, -60], [46, -60], [46, -48], [40, -42], [40, -35], [36, -31], [46, -21], [46, -12]],
  meeting: [[18, -31], [36, -31], [40, -35], [40, -42], [46, -48], [46, -60], [18, -60]],
  archive: [[-83, -26], [-44, -26], [-36, -18], [-30, -24], [-18, -24], [-18, -60], [-83, -60]],
  anteroom: [[-7, -18], [5, -18], [18, -31], [18, -42], [-18, -42], [-18, -24], [-12, -18]],
  boss: [[-18, -60], [18, -60], [18, -42], [-18, -42]],
};

/** The main way: the entrance, the place of the stamp, the place of the great cork, and what lies between. */
export const WAY: readonly Corner[] = [
  [-9, 60], [-9, 50], [-5, 46], [0, 46], [-7, 39], [-19, 39], [-25, 33], [-25, 21], [-19, 15], [-7, 15], [3, 5], [3, -8], [-7, -18],
  [5, -18], [9, -14], [21, -14], [27, -8], [27, 4], [21, 10], [10, 10], [-1, 21], [-1, 33], [12, 46], [12, 60],
];

/** Where one goes who follows the way: from the door by way of the places to the office of the boss. */
export const PATH: readonly Corner[] = [[0, 60], [6, 46], [-13, 27], [15.5, -1.5], [-1, -18], [0, -42]];

/** An opening in a partition: its middle and how wide it is. */
export type Doorway = readonly [number, number, number];

export const DOORWAYS: readonly Doorway[] = [
  // From the way into the areas.
  [-9, 54, 6], [-13, 39, 7], [-25, 27, 7], [-13, 15, 7], [3, -1.5, 7], [12, 53, 7], [-1, 27, 7], [15.5, 10, 6.4], [27, -2, 7], [15, -14, 7],
  // From one area into the next, on the left.
  [-54, 41, 7], [-76.5, 33, 7], [-31.5, 2.5, 6.6], [-50, -2, 7], [-76.5, 6, 7], [-36, -10, 7], [-62, -26, 7], [-24, -24, 7], [-18, -33, 7],
  // And on the right.
  [20, 39, 7], [46, 53.9, 6.2], [46, 39, 7], [73, 33, 7], [36, 29, 7], [25.5, 14.5, 6.6], [66, 13, 7], [50, 6.5, 7], [66, -12, 6], [46, -16.5, 6], [11.5, -24.5, 7], [27, -31, 7], [43, -45, 5.6], [18, -36.5, 6.4],
];

/** Is a place within an outline? */
export function within(outline: readonly Corner[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i]!;
    const [bx, bz] = outline[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on;
  }
  return on;
}

export interface Edge {
  a: Corner;
  b: Corner;
}

/**
 * Every partition once, from corner to corner: the edges of all outlines, cut where another one meets them. What
 * lies on the outer walls or round the closed office is left out, and the open side of the anteroom.
 */
export function edges(outlines: readonly (readonly Corner[])[], w: number, d: number, open: (e: Edge) => boolean): Edge[] {
  const corners = [...new Map(outlines.flat().map((c) => [c.join(), c])).values()];
  const seen = new Map<string, Edge>();
  for (const o of outlines) {
    o.forEach((a, i) => {
      const b = o[(i + 1) % o.length]!;
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const long = dx * dx + dz * dz;
      const at = corners
        .map((c) => ({ c, t: ((c[0] - a[0]) * dx + (c[1] - a[1]) * dz) / long, off: Math.abs((c[0] - a[0]) * dz - (c[1] - a[1]) * dx) }))
        .filter(({ t, off }) => off < 1e-6 && t > -1e-9 && t < 1 + 1e-9)
        .sort((p, q) => p.t - q.t);
      for (let k = 0; k + 1 < at.length; k++) {
        const [p, q] = [at[k]!.c, at[k + 1]!.c].sort((m, n) => m[0] - n[0] || m[1] - n[1]) as [Corner, Corner];
        const outer = (Math.abs(p[0]) >= w / 2 && p[0] === q[0]) || (Math.abs(p[1]) >= d / 2 && p[1] === q[1]);
        const e = { a: p, b: q };
        if (!outer && !open(e)) seen.set(`${p.join()} ${q.join()}`, e);
      }
    });
  }
  return [...seen.values()];
}
