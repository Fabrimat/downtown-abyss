/**
 * The plan of the cork foundry: the outline of every area, and the doorways between them. The outlines fit into each
 * other like the pieces of a puzzle. Their edges run along x, along z or at 45 degrees, and every edge that two of
 * them share is a partition. Whatever belongs to no area is the main way.
 */
export type Corner = readonly [number, number];

export type AreaId =
  | 'loading' | 'store' | 'packing' | 'production' | 'furnaces' | 'workshop' | 'painting' | 'lab'
  | 'canteen' | 'changing' | 'control' | 'office' | 'meeting' | 'archive' | 'anteroom' | 'boss';

/** The corners of a round end between two places on the same line along z, `deep` metres out to the left of it. */
function round([x, z0]: Corner, z1: number, deep: number, n: number): Corner[] {
  const half = Math.abs(z1 - z0) / 2;
  const r = (half * half + deep * deep) / (2 * deep);
  const mid = [x - deep + r, (z0 + z1) / 2] as const;
  const wide = Math.asin(half / r);
  const all = deep > r ? Math.PI - wide : wide;
  const s = Math.sign(z1 - z0);
  const near = (v: number): number => Math.round(v * 100) / 100;
  return Array.from({ length: n - 1 }, (_, k) => {
    const a = all * ((2 * (k + 1)) / n - 1);
    return [near(mid[0] - Math.cos(a) * r), near(mid[1] + s * Math.sin(a) * r)] as const;
  });
}

/**
 * The outlines of the areas. Where an edge belongs to one of them alone the building ends: so the outer wall and the
 * two courts follow from them, see `SHELL`. The works have grown over the years: the loading bay is a wing beside
 * the entrance, the furnaces end round, the office of the boss is the head at the far end.
 */
export const OUTLINES: Readonly<Record<AreaId, readonly Corner[]>> = {
  loading: [[-58, 60], [-20, 60], [-20, 50], [-9, 50], [-5, 46], [0, 46], [-7, 39], [-19, 39], [-25, 33], [-38, 33], [-46, 41], [-62, 41], [-70, 33], [-78, 33], [-78, 37], [-66, 49], [-58, 49]],
  store: [[12, 52], [46, 52], [46, 49], [36, 39], [5, 39], [12, 46]],
  packing: [[46, 60], [64, 60], [75, 49], [75, 33], [62, 33], [56, 39], [36, 39], [46, 49]],
  production: [[-70, 33], [-62, 41], [-46, 41], [-38, 33], [-25, 33], [-25, 21], [-19, 15], [-27, 7], [-36, -2], [-62, -2], [-70, 6]],
  canteen: [[5, 39], [36, 39], [36, 19], [30, 19], [21, 10], [10, 10], [-1, 21], [-1, 33]],
  // With the yard between it, the canteen and the painters.
  changing: [[36, 39], [56, 39], [62, 33], [75, 33], [83, 25], [83, 13], [50, 13], [44, 19], [44, 25], [41, 28], [36, 28]],
  painting: [[21, 10], [30, 19], [44, 19], [50, 13], [50, 0], [42, -8], [27, -8], [27, 4]],
  lab: [[50, 13], [83, 13], [83, -12], [62, -12], [58, -8], [42, -8], [50, 0]],
  furnaces: [[-70, 6], [-62, -2], [-36, -2], [-36, -18], [-44, -26], [-70, -26], ...round([-70, -26], 6, 13, 10)],
  workshop: [[-19, 15], [-7, 15], [3, 5], [3, -8], [-7, -18], [-12, -18], [-18, -24], [-30, -24], [-36, -18], [-36, -2], [-27, 7]],
  control: [[27, -8], [42, -8], [46, -12], [46, -21], [36, -31], [18, -31], [5, -18], [9, -14], [21, -14]],
  office: [[42, -8], [58, -8], [62, -12], [70, -12], [70, -27], [83, -27], [83, -55], [78, -60], [46, -60], [46, -48], [40, -42], [40, -35], [36, -31], [46, -21], [46, -12]],
  meeting: [[18, -31], [36, -31], [40, -35], [40, -42], [46, -48], [46, -52], [18, -52]],
  // Around the shaft that brings light to it.
  archive: [[-70, -26], [-57, -26], [-57, -32], [-54, -35], [-46, -35], [-46, -26], [-44, -26], [-36, -18], [-30, -24], [-18, -24], [-18, -50], [-34, -50], [-34, -58], [-64, -58], [-76, -46], [-76, -32]],
  anteroom: [[-7, -18], [5, -18], [18, -31], [18, -42], [-18, -42], [-18, -24], [-12, -18]],
  boss: [[-18, -60], [18, -60], [18, -42], [-18, -42]],
};

/** The main way: the entrance, the place of the stamp, the place of the great cork, and what lies between. */
export const WAY: readonly Corner[] = [
  [-9, 60], [-9, 50], [-5, 46], [0, 46], [-7, 39], [-19, 39], [-25, 33], [-25, 21], [-19, 15], [-7, 15], [3, 5], [3, -8], [-7, -18],
  [5, -18], [9, -14], [21, -14], [27, -8], [27, 4], [21, 10], [10, 10], [-1, 21], [-1, 33], [12, 46], [12, 52], [12, 60],
];

/** Where one goes who follows the way: from the door by way of the places to the office of the boss. */
export const PATH: readonly Corner[] = [[0, 60], [6, 46], [-13, 27], [15.5, -1.5], [-1, -18], [0, -42]];

/** An opening in a partition: its middle and how wide it is. */
export type Doorway = readonly [number, number, number];

export const DOORWAYS: readonly Doorway[] = [
  // From the way into the areas.
  [-13, 39, 7], [-25, 27, 7], [-13, 15, 7], [3, -1.5, 7], [8.5, 42.5, 6.4], [-1, 27, 7], [15.5, 10, 6.4], [27, -2, 7], [15, -14, 7],
  // From one area into the next, on the left.
  [-54, 41, 7], [-31.5, 2.5, 6.6], [-50, -2, 7], [-36, -10, 7], [-62, -26, 7], [-24, -24, 7], [-18, -33, 7],
  // And on the right.
  [20, 39, 7], [41, 44, 6.4], [46, 39, 7], [68.5, 33, 7], [36, 33.5, 7], [25.5, 14.5, 6.6], [66, 13, 7], [50, 6.5, 7], [66, -12, 6], [46, -16.5, 6], [11.5, -24.5, 7], [27, -31, 7], [43, -45, 5.6], [18, -36.5, 6.4],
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

/** A piece of the outer wall, or of the wall around a court. The building lies to its right, where `nx`, `nz` points. */
export interface Side extends Edge {
  of: AreaId | 'way';
  nx: number;
  nz: number;
}

/** Every edge of all outlines once, from corner to corner, cut where another one meets it, and whose it is. */
const parts: readonly (Edge & { of: (AreaId | 'way')[] })[] = (() => {
  const all = [...(Object.entries(OUTLINES) as [AreaId, readonly Corner[]][]), ['way', WAY] as const];
  const corners = [...new Map(all.flatMap(([, o]) => o).map((c) => [c.join(), c])).values()];
  const seen = new Map<string, Edge & { of: (AreaId | 'way')[] }>();
  for (const [id, o] of all) {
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
        const key = `${p.join()} ${q.join()}`;
        const e = seen.get(key) ?? { a: p, b: q, of: [] };
        e.of.push(id);
        seen.set(key, e);
      }
    });
  }
  return [...seen.values()];
})();

/**
 * Every partition once: the edges that two outlines share. What lies round the closed office is left out, and the
 * open side of the anteroom, as `open` says.
 */
export const edges = (open: (e: Edge) => boolean): (Edge & { of: readonly (AreaId | 'way')[] })[] => parts.filter((e) => e.of.length > 1 && !open(e));

/** The walls that hold everything in, one closed ring after the other: the outer one first, then those of the courts. */
export const SHELL: readonly (readonly Side[])[] = (() => {
  const left = parts.filter((e) => e.of.length === 1).map(({ a, b, of }): Side => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, nz] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    const own = of[0] === 'way' ? WAY : OUTLINES[of[0]!];
    const inside = within(own, (a[0] + b[0]) / 2 + nx * 0.05, (a[1] + b[1]) / 2 + nz * 0.05);
    return inside ? { a, b, of: of[0]!, nx, nz } : { a: b, b: a, of: of[0]!, nx: -nx, nz: -nz };
  });
  const rings: Side[][] = [];
  while (left.length) {
    const ring = [left.pop()!];
    for (;;) {
      const end = ring.at(-1)!.b;
      const k = left.findIndex(({ a }) => a[0] === end[0] && a[1] === end[1]);
      if (k < 0) break;
      ring.push(...left.splice(k, 1));
    }
    rings.push(ring);
  }
  return rings.sort((p, q) => q.length - p.length);
})();

/** The walls of a plain hall around 0, 0. */
export function boxed(w: number, d: number): readonly (readonly Side[])[] {
  const [x, z] = [w / 2, d / 2];
  const side = (a: Corner, b: Corner, nx: number, nz: number): Side => ({ a, b, of: 'way', nx, nz });
  return [[side([-x, -z], [x, -z], 0, 1), side([x, -z], [x, z], -1, 0), side([x, z], [-x, z], 0, -1), side([-x, z], [-x, -z], 1, 0)]];
}

/** What is held: a place, and how fast it goes. */
export interface Held {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/**
 * Holds something at least `r` from every wall and within them, and takes the speed that leads into a wall. Along a
 * wall it slides, round a corner that points into the building it glides, and in a corner it comes to rest.
 */
export function keepIn(sides: readonly Side[], p: Held, r: number): void {
  // One wall after the other, the nearest first: in a corner it takes two of them, in a blunt one a few more.
  for (let k = 0; k < 12; k++) {
    let near = Infinity;
    let [cx, cz] = [0, 0];
    let by: Side | null = null;
    let on = false;
    for (const s of sides) {
      const [ax, az] = s.a;
      const [bx, bz] = s.b;
      if (az > p.z !== bz > p.z && p.x < ((bx - ax) * (p.z - az)) / (bz - az) + ax) on = !on;
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t);
      if (d < near) {
        near = d;
        cx = ax + dx * t;
        cz = az + dz * t;
        by = s;
      }
    }
    if (!by || (on && near >= r - 1e-6)) return;
    // From outside, or right on the wall, the wall itself says where in is.
    const out = !on || near < 1e-9;
    const nx = out ? by.nx : (p.x - cx) / near;
    const nz = out ? by.nz : (p.z - cz) / near;
    p.x = cx + nx * r;
    p.z = cz + nz * r;
    const into = Math.min(0, p.vx * nx + p.vz * nz);
    p.vx -= into * nx;
    p.vz -= into * nz;
  }
}
