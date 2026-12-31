/**
 * Churches of Messina that have a model of their own, San Francesco all'Immacolata further down. San Giuliano: round pink domes of several sizes over pale walls,
 * slim shafts with a point at the corners, battlements, and a row of small arches under every cornice. It comes in three
 * pieces, the end with the apse, the crossing under the large dome, and the front. Their sizes and the places of the
 * domes are those of the aerial photo and the height model; how the front looks up close is not known. It looks along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arcade, figure, prism } from './messina';

type Key = Extract<ArchKey, 'giulianofront' | 'giulianocross' | 'giulianoapse' | 'francescofront' | 'francesconave' | 'francescoapse'>;

const WALL = 0xf7e8c4;
const TRIM = 0xfcf2d8;
const SHADE = 0xb9a582;
const PINK = 0xd89a93;
const ROOF = 0xc4764c;
const PANE = 0x46596a;
const DOOR = 0x5a4436;
const IRON = 0x5b6470;
/** A point of a plan. */
type Spot = readonly [x: number, z: number];
/** A wall from its left end to its right end, as seen from outside. */
type Wall = readonly [Spot, Spot];

const along = ([[ax, az], [bx, bz]]: Wall, t: number): Spot => [ax + (bx - ax) * t, az + (bz - az) * t];
const long = ([[ax, az], [bx, bz]]: Wall): number => Math.hypot(bx - ax, bz - az);
/** The same wall, `by` metres further out. */
const off = (w: Wall, by: number): Wall => {
  const [[ax, az], [bx, bz]] = w;
  const [nx, nz] = [(-(bz - az) / long(w)) * by, ((bx - ax) / long(w)) * by];
  return [[ax + nx, az + nz], [bx + nx, bz + nz]];
};
/** The part of a wall between two shares of its length. */
const part = (w: Wall, t0: number, t1: number): Wall => [along(w, t0), along(w, t1)];
/** The four walls around a box. */
const around = (x0: number, x1: number, z0: number, z1: number): [Wall, Wall, Wall, Wall] => [
  [[x0, z1], [x1, z1]], [[x1, z1], [x1, z0]], [[x1, z0], [x0, z0]], [[x0, z0], [x0, z1]],
];

/** A low slab over an outline of the plan, its corners in turn from left to right as seen from the front. */
function prismPlan(g: Geo, pts: readonly Spot[], y0: number, y1: number): void {
  const at = (k: number, y: number): number[] => [pts[k % pts.length]![0], y, pts[k % pts.length]![1]];
  for (let k = 0; k < pts.length; k++) g.quad(at(k, y0), at(k + 1, y0), at(k + 1, y1), at(k, y1), SHADE);
  for (let k = 1; k + 1 < pts.length; k++) g.tri3(at(0, y1), at(k, y1), at(k + 1, y1), TRIM, 0).tri3(at(0, y0), at(k + 1, y0), at(k, y0), SHADE, 0);
}

/** A round dome: rings that lean in more and more. */
function dome(g: Geo, x: number, y: number, z: number, r: number, h: number, sides: number, rings: number): void {
  for (let k = 0; k < rings; k++) {
    const [a, b] = [(k / rings) * (Math.PI / 2), ((k + 1) / rings) * (Math.PI / 2)];
    g.cyl(x, y + Math.sin(a) * h, z, Math.cos(a) * r, k + 1 < rings ? Math.cos(b) * r : 0, (Math.sin(b) - Math.sin(a)) * h, sides, PINK, 0, 0, false);
  }
  const knob = Math.max(0.16, r * 0.07);
  g.box(x, y + h - 0.1, z, knob, knob * 4, knob, TRIM).ball(x, y + h + knob * 4, z, knob, knob, knob, TRIM);
}

/** A six sided shaft that runs up a corner, with a band and a slim point above it. */
function shaft(g: Geo, x: number, z: number, y0: number, y1: number, r: number): void {
  g.cyl(x, y0, z, r, r, y1 - y0, 6, WALL, 0, 0, false).cyl(x, y1, z, r * 1.5, r * 1.5, 0.25, 6, TRIM).cyl(x, y1 + 0.25, z, r * 0.8, r * 0.8, 0.7, 6, TRIM, 0, 0, false).cyl(x, y1 + 0.95, z, r * 1.1, 0, 1.6, 6, TRIM);
}

/** The top of a wall: small pointed arches hanging under a cornice, and battlements on it. */
function crown(g: Geo, w: Wall, y: number): void {
  const n = Math.max(1, Math.round(long(w) / 1.25));
  arcade(g, ...off(w, 0.05), y - 0.75, n, 0.65, SHADE, 0.72, 0.6);
  const [[ax, az], [bx, bz]] = off(w, 0.08);
  g.limb(ax, y + 0.05, az, bx + 0.001, y + 0.05, bz, 0.2, TRIM, 0.2);
  const merlons = Math.max(1, Math.round(long(w) / 1.5));
  for (let k = 0; k < merlons; k++) {
    const [x, z] = along(off(w, -0.12), (k + 0.5) / merlons);
    g.box(x, y, z, 0.55, 0.85, 0.55, TRIM, 0, 0, 0.8);
  }
}

/** A round window with a cross in it, flat on a wall. */
function rose(g: Geo, w: Wall, y: number, r: number): void {
  const at = (by: number, u: number, v: number): number[] => {
    const [x, z] = along(off(w, by), 0.5 + u / long(w));
    return [x, y + v, z];
  };
  const disc = (by: number, size: number, hex: number): void => {
    for (let k = 0; k < 8; k++) {
      const [a, b] = [(k / 8) * Math.PI * 2, ((k + 1) / 8) * Math.PI * 2];
      g.tri3(at(by, 0, 0), at(by, Math.cos(a) * size, Math.sin(a) * size), at(by, Math.cos(b) * size, Math.sin(b) * size), hex, 0);
    }
  };
  disc(0.1, r, TRIM);
  disc(0.12, r * 0.72, PANE);
  const t = r * 0.13;
  for (const [u, v] of [[r * 0.72, t], [t, r * 0.72]] as const) g.quad(at(0.14, -u, -v), at(0.14, u, -v), at(0.14, u, v), at(0.14, -u, v), TRIM);
}

/** A large pointed arch that is walled up, with the round window inside of it. */
function blind(g: Geo, w: Wall, y: number, wide: number, high: number): void {
  const t = wide / 2 / long(w);
  arcade(g, ...part(off(w, 0.04), 0.5 - t, 0.5 + t), y, 1, high, SHADE, 1, 0.45);
  arcade(g, ...part(off(w, 0.07), 0.5 - t * 0.78, 0.5 + t * 0.78), y, 1, high - wide * 0.14, WALL, 1, 0.45);
  rose(g, w, y + high * 0.55, wide * 0.24);
}

/** Windows with pointed heads side by side. */
function panes(g: Geo, w: Wall, y: number, n: number, h: number): void {
  arcade(g, ...off(w, 0.05), y, n, h, TRIM, 0.6, 0.35);
  arcade(g, ...off(w, 0.08), y + 0.15, n, h - 0.35, PANE, 0.4, 0.35);
}

/** A portal or a window in frames that step back into the wall, the widest first. */
function frames(g: Geo, w: Wall, y: number, sizes: readonly (readonly [wide: number, high: number])[]): void {
  sizes.forEach(([wide, high], k) => {
    const t = wide / 2 / long(w);
    arcade(g, ...part(off(w, 0.04 + k * 0.03), 0.5 - t, 0.5 + t), y, 1, high, k % 2 ? SHADE : TRIM, 1, 0.42);
  });
}

/** The edge of a gable on a wall: two sloping bands with small arches hanging under them. */
function rake(g: Geo, w: Wall, y: number, rise: number): void {
  const [left, right] = [part(off(w, 0.1), 0, 0.5), part(off(w, 0.1), 0.5, 1)];
  const n = Math.max(2, Math.round(long(left) / 1));
  arcade(g, ...left, y - 0.8, n, 0.65, SHADE, 0.72, 0.6, rise);
  arcade(g, ...right, y - 0.8 + rise, n, 0.65, SHADE, 0.72, 0.6, -rise);
  for (const [[from, to], low, high] of [[left, y, y + rise], [right, y + rise, y]] as const) g.limb(from[0], low, from[1], to[0] + 0.001, high, to[1], 0.22, TRIM, 0.22);
}

/** One side chapel: its bay, a tall window under a small gable of its own, and its own small dome. */
function chapel(g: Geo, side: number, x: number, z: number, deep: number): void {
  const [x0, x1] = side > 0 ? [5.25, 9.15] : [-9.15, -5.25];
  g.box((x0 + x1) / 2 + x, 0, z, x1 - x0, 9.2, deep, WALL).box(side * 9.2 + x, 0, z, 0.2, 1, deep - 0.1, SHADE);
  const out = around(x0 + x, x1 + x, z - deep / 2, z + deep / 2)[side > 0 ? 1 : 3];
  crown(g, out, 9.2);
  const half = Math.min(1.9, deep / 2 - 0.4);
  const [[ax, az], [bx, bz]] = part(off(out, 0.12), 0.5 - half / long(out), 0.5 + half / long(out));
  g.tri3([ax, 9, az], [bx, 9, bz], [(ax + bx) / 2, 11, (az + bz) / 2], WALL, 0);
  rake(g, [[ax, az], [bx, bz]], 9, 2);
  frames(g, out, 1.6, [[2.4, 6.8]]);
  arcade(g, ...part(off(out, 0.07), 0.5 - 0.65 / long(out), 0.5 + 0.65 / long(out)), 1.9, 1, 6, PANE, 1, 0.3);
  // The thin columns of the window.
  for (const t of [-0.95, 0, 0.95]) {
    const [px, pz] = along(off(out, 0.14), 0.5 + t / long(out));
    g.limb(px, 1.7, pz, px + 0.001, t ? 6.4 : 6, pz, 0.09, TRIM, 0.09);
  }
  g.cyl(side * 7.25 + x, 9.2, z, 1.75, 1.75, 0.7, 10, TRIM);
  dome(g, side * 7.25 + x, 9.9, z, 1.65, 1.7, 10, 3);
}

/** A stretch of the middle with its tiled roof, from one depth to another. */
function nave(g: Geo, x: number, z0: number, z1: number): void {
  g.box(x, 0, (z0 + z1) / 2, 10.5, 13, z1 - z0, WALL).roofz(x, 13, (z0 + z1) / 2, 10.3, 4, z1 - z0, ROOF);
  const [, east, , west] = around(x - 5.25, x + 5.25, z0, z1);
  for (const w of [east, west]) {
    crown(g, w, 13);
    panes(g, w, 10, Math.round((z1 - z0) / 4.6), 2);
  }
}

/**
 * San Francesco all'Immacolata: a long high nave of tan render with its edges in pale stone, lower chapels, a transept
 * higher than the nave, and behind it three apses of pale stone with deep arches and battlements. It comes in three
 * pieces: the front with the square before it, the middle of the nave, and the end with the transept and the apses.
 * It looks along z, towards the front.
 */
const RENDER = 0xd8c09a;
const STONES = 0xece3cd;
const RECESS = 0xbfa985;
const CHURCHTILE = 0xb8694a;
const GREEN = 0x5d8a4a;
const PATINA = 0x5f7d6c;
const PAVING = 0xc9bfae;

/** Small hanging arches and a cornice, without battlements, along the top of a wall. */
function eaves(g: Geo, w: Wall, y: number): void {
  arcade(g, ...off(w, 0.05), y - 0.7, Math.max(1, Math.round(long(w) / 1.1)), 0.6, RECESS, 0.72, 0.5);
  const [[ax, az], [bx, bz]] = off(w, 0.1);
  g.limb(ax, y, az, bx + 0.001, y, bz, 0.2, STONES, 0.2);
}

/** Tall windows with round heads in frames of stone, side by side. */
function lights(g: Geo, w: Wall, y: number, n: number, h: number, share: number): void {
  arcade(g, ...off(w, 0.05), y, n, h, STONES, share, 0.3);
  arcade(g, ...off(w, 0.08), y + 0.2, n, h - 0.45, PANE, share * 0.6, 0.3);
}

/** Dressed stones up a corner, long and short in turn, on a wall that looks along z. */
function quoins(g: Geo, x: number, z: number, y1: number, inward: number): void {
  for (let y = 0, k = 0; y < y1; y += 0.9, k++) {
    const wide = k % 2 ? 0.8 : 1.4;
    g.box(x + inward * (wide / 2 - 0.03), y, z, wide, Math.min(0.9, y1 - y), 0.14, STONES);
  }
}

/** The rose window: a wide ring of stone, the dark pane and thin spokes. */
function wheel(g: Geo, y: number, z: number, r: number): void {
  const at = (by: number, size: number, k: number): number[] => [Math.cos((k / 16) * Math.PI * 2) * size, y + Math.sin((k / 16) * Math.PI * 2) * size, z + by];
  for (const [by, size, hex] of [[0.1, r, STONES], [0.13, r * 0.82, RECESS], [0.16, r * 0.68, PANE], [0.22, r * 0.18, STONES]] as const) {
    for (let k = 0; k < 16; k++) g.tri3([0, y, z + by], at(by, size, k), at(by, size, k + 1), hex, 0);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.limb(0, y, z + 0.19, Math.cos(a) * r * 0.68 + 0.001, y + Math.sin(a) * r * 0.68, z + 0.19, 0.07, STONES, 0.07);
  }
}

/** A stretch of the nave with its two rows of chapels, from one depth to another. */
function body(g: Geo, z0: number, z1: number): void {
  const [deep, mid] = [z1 - z0, (z0 + z1) / 2];
  const bays = Math.max(1, Math.round(deep / 5.5));
  g.box(0, 0, mid, 18, 21, deep, RENDER).roofz(0, 21, mid, 18.4, 4.2, deep, CHURCHTILE);
  const [, east, , west] = around(-9, 9, z0, z1);
  for (const w of [east, west]) {
    eaves(g, w, 21);
    lights(g, w, 14, bays, 4.6, 0.3);
  }
  for (const side of [-1, 1]) {
    g.box(side * 10.5, 0, mid, 3, 10, deep, RENDER);
    // The tiles lean from the wall of the nave down over the chapels, and close against it at both ends.
    const [zl, zr] = side > 0 ? [z1, z0] : [z0, z1];
    g.quad([side * 12.1, 10, zl], [side * 12.1, 10, zr], [side * 9, 11.8, zr], [side * 9, 11.8, zl], CHURCHTILE);
    g.tri3([side * 9, 10, zr], [side * 9, 11.8, zr], [side * 12.1, 10, zr], RENDER, 0).tri3([side * 9, 10, zl], [side * 12.1, 10, zl], [side * 9, 11.8, zl], RENDER, 0);
    const out = around(-12, 12, z0, z1)[side > 0 ? 1 : 3];
    eaves(g, out, 10);
    lights(g, out, 3, bays, 5, 0.26);
    for (let k = 0; k <= bays; k++) {
      const z = z0 + 0.45 + (k * (deep - 0.9)) / bays;
      g.box(side * 12.05, 0, z, 0.5, 9.2, 0.8, STONES).box(side * 9.1, 10, z, 0.4, 11, 0.6, RECESS);
    }
  }
}

/** One apse: half of a many sided tower that stands out of the back wall, a deep arch in every side and battlements. */
function apse(g: Geo, x: number, z: number, r: number, h: number, sides: number): void {
  const at = (k: number): Spot => {
    const a = Math.PI + (k / sides) * Math.PI;
    return [x + Math.cos(a) * r, z + Math.sin(a) * r];
  };
  for (let k = 0; k < sides; k++) {
    // From left to right as seen from outside.
    const w: Wall = [at(k + 1), at(k)];
    const [[ax, az], [bx, bz]] = w;
    g.quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], STONES);
    arcade(g, ...off(w, 0.05), 1.2, 1, h - 2.4, RECESS, 0.66, r / h);
    arcade(g, ...off(w, 0.09), h * 0.2, 1, h * 0.55, STONES, 0.26, 0.12);
    arcade(g, ...off(w, 0.12), h * 0.22, 1, h * 0.5, PANE, 0.14, 0.1);
    for (const t of [0.25, 0.75]) {
      const [mx, mz] = along(off(w, -0.2), t);
      g.box(mx, h + 0.3, mz, 0.6, 0.85, 0.6, STONES);
    }
    g.tri3([x, h + 1, z], [ax, h, az], [bx, h, bz], CHURCHTILE, 0).tri3([x, 0, z], [bx, 0, bz], [ax, 0, az], RECESS, 0);
    g.limb(ax, h + 0.1, az, bx + 0.001, h + 0.1, bz, 0.3, STONES, 0.3);
  }
  for (let k = 0; k <= sides; k++) {
    const [px, pz] = at(k);
    g.cyl(px, 0, pz, 0.5, 0.45, h, 6, STONES, 0, 0, false);
  }
}

const SANFRANCESCO: Record<Extract<ArchKey, 'francescofront' | 'francesconave' | 'francescoapse'>, (g: Geo) => void> = {
  // The front and the first stretch of the nave, and the square before it with the statue of the saint.
  francescofront: (g) => {
    body(g, -15.5, 4.5);
    const z = 5.5;
    g.box(0, 0, 5, 18, 21, 1, RENDER);
    prism(g, [[-9, 21], [9, 21], [0, 25.6]], 4.5, z, RENDER);
    rake(g, [[-9, z], [9, z]], 21, 4.6);
    for (const side of [-1, 1]) {
      quoins(g, side * 9, z - 0.01, 21, -side);
      g.box(side * 10.6, 0, 5, 2.8, 11, 1.2, RENDER);
      const [a, b] = side > 0 ? [9, 12] : [-12, -9];
      eaves(g, [[a, 5.63], [b, 5.63]], 11);
      quoins(g, side * 12, 5.62, 10, -side);
    }
    wheel(g, 16.4, z, 2.6);
    // The pointed portal in its field of dressed stone.
    const door: Wall = [[-4, z], [4, z]];
    g.box(0, 0, z + 0.02, 5.6, 10.4, 0.1, STONES);
    frames(g, off(door, 0.05), 0, [[4.4, 9.4], [3.6, 8.4], [3, 7.6]]);
    arcade(g, ...part(off(door, 0.2), 0.34, 0.66), 0, 1, 5, DOOR, 1, 0.2);
    g.box(0, 25.5, 5, 0.18, 2, 0.18, IRON).box(0, 26.6, 5, 0.95, 0.18, 0.18, IRON);
    // The raised square with its low walls, the statue on a pedestal and two small olives.
    g.box(0, 0, 10.5, 22, 0.25, 10, PAVING);
    for (const side of [-1, 1]) g.box(side * 11.2, 0, 10.45, 0.6, 1.2, 9.8, RECESS);
    g.box(0, 0.25, 11, 4.6, 0.35, 3.6, RECESS).box(0, 0.6, 11, 1.2, 1.6, 1.2, STONES);
    figure(g, 0, 2.2, 11, 2.6, PATINA);
    for (const side of [-1, 1]) g.ball(side * 1.6, 1.3, 11, 0.8, 0.8, 0.8, GREEN);
  },
  // The middle of the nave.
  francesconave: (g) => body(g, -12, 12),
  // The transept, higher than the nave, and the three apses behind it.
  francescoapse: (g) => {
    const [back, ahead] = [-4.3, 12.7];
    const mid = (back + ahead) / 2;
    g.box(0, 0, mid, 28, 28.5, ahead - back, RENDER).roof(0, 28.5, mid, 28, 3.6, ahead - back + 0.4, CHURCHTILE, 0, RENDER);
    const [south, east, north, west] = around(-14, 14, back, ahead);
    for (const w of [south, north]) eaves(g, w, 28.5);
    for (const w of [east, west]) {
      lights(g, w, 7, 3, 14, 0.26);
      rose(g, w, 24.5, 1.1);
    }
    for (const x of [-9, 9]) rose(g, part(north, 0.5 - x / 28 - 0.05, 0.5 - x / 28 + 0.05), 24, 1.1);
    for (const x of [-13.6, 13.6]) for (const z of [back, ahead]) g.box(x, 0, z, 1.1, 28.5, 0.7, STONES);
    apse(g, 0, back, 6.4, 21.5, 5);
    for (const x of [-9.6, 9.6]) apse(g, x, back, 3.9, 16.5, 4);
  },
};

export const MESSINACHURCHES: Record<Key, (g: Geo) => void> = {
  ...SANFRANCESCO,
  // The end away from the square: three chapels on either side and the round apse. From -29.8 to -8 of the whole.
  giulianoapse: (g) => {
    const mid = -18.9;
    nave(g, 0, -24.4 - mid, -8 - mid);
    for (const side of [-1, 1]) {
      for (const [z, deep] of [[-10.35, 4.7], [-15.05, 4.7], [-20.95, 7.1]] as const) chapel(g, side, 0, z - mid, deep);
      for (const z of [-12.7, -17.4, -24.3]) shaft(g, side * 9, z - mid, 0, 10.2, 0.34);
    }
    const c = -24.6 - mid;
    g.cyl(0, 0, c, 5.2, 5.2, 10.5, 14, WALL, 0, 0, false).cyl(0, 10.5, c, 5.45, 5.45, 0.35, 14, TRIM);
    // Only the half that stands out of the walls has windows.
    for (let k = 7; k < 14; k++) {
      const [a, b] = [(k / 14) * Math.PI * 2, ((k + 1) / 14) * Math.PI * 2];
      const w: Wall = [[Math.cos(b) * 5.2, c + Math.sin(b) * 5.2], [Math.cos(a) * 5.2, c + Math.sin(a) * 5.2]];
      panes(g, w, 4.2, 1, 3.4);
      arcade(g, ...off(w, 0.05), 9.75, 2, 0.65, SHADE, 0.72, 0.6);
    }
    dome(g, 0, 10.85, c, 5, 4.4, 14, 4);
  },
  // The crossing: a square tower with a drum of arches, and the largest dome on it. From -8 to 3.
  giulianocross: (g) => {
    g.box(0, 0, 0, 18.6, 13, 10.9, WALL).roof(0, 13, 0, 18.6, 2.6, 10.3, ROOF, 0, WALL);
    for (const side of [-1, 1]) {
      const end = around(-9.3, 9.3, -5.45, 5.45)[side > 0 ? 1 : 3];
      crown(g, end, 13);
      if (side < 0) blind(g, end, 2.2, 5, 9);
      for (const z of [-5.25, 5.25]) shaft(g, side * 9.1, z, 0, 14, 0.42);
    }
    // The side entrance: a gabled block that stands out, with its own tiles and a very large portal.
    g.box(9.5, 0, 0, 0.6, 13.2, 8.4, WALL).roof(9.45, 13.2, 0, 0.7, 2.8, 8.8, ROOF, 0, WALL);
    const portal: Wall = [[9.8, 4.2], [9.8, -4.2]];
    rake(g, portal, 13.2, 2.8);
    frames(g, portal, 0, [[6.6, 11.6], [5.6, 10.6], [4.6, 9.6], [3.6, 8.6], [2.8, 7.6]]);
    arcade(g, ...part(off(portal, 0.2), 0.36, 0.64), 0, 1, 4.6, DOOR, 1, 0.3);
    for (const z of [-4.2, 4.2]) shaft(g, 9.6, z, 0, 14, 0.34);
    g.box(0, 13, 0, 11.2, 4.6, 10.6, WALL);
    for (const w of around(-5.6, 5.6, -5.3, 5.3)) crown(g, w, 17.6);
    for (const x of [-5.4, 5.4]) for (const z of [-5.1, 5.1]) shaft(g, x, z, 13, 18.6, 0.45);
    g.cyl(0, 17.6, 0, 5, 5, 2.4, 16, WALL, 0, 0, false).cyl(0, 20, 0, 5.2, 5.2, 0.3, 16, TRIM);
    for (let k = 0; k < 16; k++) {
      const [a, b] = [(k / 16) * Math.PI * 2, ((k + 1) / 16) * Math.PI * 2];
      panes(g, [[Math.cos(b) * 5, Math.sin(b) * 5], [Math.cos(a) * 5, Math.sin(a) * 5]], 17.9, 1, 1.9);
    }
    dome(g, 0, 20.3, 0, 4.6, 4.4, 16, 5);
    g.box(0, 24.7, 0, 0.2, 2.4, 0.2, IRON).box(0, 26.3, 0, 1.1, 0.2, 0.2, IRON);
  },
  // Towards the square: the last chapels, the largest dome on its round drum, the tall tower beside it towards the
  // street, a low block with a dome at each corner and between them the main front with its huge arch. From 3 to 31.7,
  // and 1.7 metres to the side, where the low wing stands out.
  giulianofront: (g) => {
    const [dx, mid] = [1.7, 17.35];
    nave(g, dx, 3 - mid, 17.2 - mid);
    for (const z of [5.5, 10.5, 15.5]) for (const side of [-1, 1]) {
      chapel(g, side, dx, z - mid, 5);
      shaft(g, side * 9 + dx, z - mid + 2.5, 0, 10.2, 0.34);
    }
    // The largest dome: a high bay, a round drum with battlements on it.
    const c = 21.4 - mid;
    g.box(dx, 0, c, 10.6, 14.4, 8.6, WALL);
    for (const w of around(dx - 5.3, dx + 5.3, 17.1 - mid, 25.7 - mid)) crown(g, w, 14.4);
    for (const x of [-5.1, 5.1]) shaft(g, x + dx, 17.3 - mid, 9, 15.4, 0.42);
    g.cyl(dx, 14.4, c, 4.9, 4.9, 1.4, 16, WALL, 0, 0, false).cyl(dx, 15.8, c, 5.1, 5.1, 0.25, 16, TRIM);
    for (let k = 0; k < 16; k++) g.box(dx + Math.cos((k / 16) * Math.PI * 2) * 4.9, 16.05, c + Math.sin((k / 16) * Math.PI * 2) * 4.9, 0.55, 0.75, 0.55, TRIM, 0, 0, 0.8);
    dome(g, dx, 16.05, c, 4.7, 4.5, 16, 5);
    g.box(dx, 20.5, c, 0.18, 1.6, 0.18, IRON).box(dx, 21.5, c, 0.8, 0.16, 0.16, IRON);
    // The tall square tower towards the street, massive and plain, the highest wall of the building: as high as the drum
    // of the dome over the crossing, and its own dome is the second highest point.
    const [tx, tz] = [6.9 + dx, 21.6 - mid];
    g.box(tx, 0, tz, 5.4, 20, 5.4, WALL);
    const tower = around(tx - 2.7, tx + 2.7, tz - 2.7, tz + 2.7);
    for (const w of tower) {
      crown(g, w, 20);
      panes(g, w, 14.6, 2, 3.4);
    }
    for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) shaft(g, tx + x, tz + z, 17, 21, 0.38);
    g.cyl(tx, 20, tz, 2.45, 2.45, 1, 12, TRIM);
    dome(g, tx, 21, tz, 2.35, 2.5, 12, 4);
    // The low blocks at the two corners, each with a large dome.
    for (const [x, z, r, high] of [[6, 27, 2.75, 9.6], [-7.8, 21.3, 2.65, 10.2]] as const) {
      const size = r * 1.9;
      g.box(x + dx, 0, z - mid, size, high, size, WALL);
      const walls = around(x + dx - size / 2, x + dx + size / 2, z - mid - size / 2, z - mid + size / 2);
      for (const w of walls) {
        crown(g, w, high);
        panes(g, w, 3, 2, 4.2);
      }
      g.cyl(x + dx, high, z - mid, r * 0.95, r * 0.95, 0.6, 12, TRIM);
      dome(g, x + dx, high + 0.6, z - mid, r, r, 12, 4);
    }
    // The main front: a gable almost as high as the nave, and in it a deep pointed arch of nearly its full height.
    g.box(dx - 0.9, 0, 26.3 - mid, 8.4, 13.6, 1.4, WALL);
    prism(g, [[dx - 5.1, 13.6], [dx + 3.3, 13.6], [dx - 0.9, 17]], 25.6 - mid, 27 - mid, WALL);
    const front: Wall = [[dx - 5.1, 27 - mid], [dx + 3.3, 27 - mid]];
    rake(g, front, 13.6, 3.4);
    frames(g, front, 0, [[7.4, 13.8], [6.4, 12.8], [5.4, 11.8], [4.4, 10.8], [3.4, 9.8]]);
    arcade(g, ...part(off(front, 0.2), 0.36, 0.64), 0, 1, 4.4, DOOR, 1, 0.3);
    rose(g, off(front, 0.14), 6.8, 1);
    for (const t of [0, 1]) {
      const [x, z] = along(off(front, -0.2), t);
      shaft(g, x, z, 0, 14.4, 0.4);
    }
    g.box(dx - 0.9, 17, 26.6 - mid, 0.16, 1.3, 0.16, IRON).box(dx - 0.9, 17.8, 26.6 - mid, 0.7, 0.14, 0.14, IRON);
    // The low wing beside the church, away from the street.
    g.box(dx - 10.7, 0, 19.8 - mid, 3.8, 6, 7.2, WALL);
    for (const w of around(dx - 12.6, dx - 8.8, 16.2 - mid, 23.4 - mid)) crown(g, w, 6);
    // Two steps up from the square, along its slanting edge.
    for (const [y, back] of [[0, 0], [0.25, 0.5]] as const) {
      prismPlan(g, [[dx - 12.5, 23.6 - mid - back], [dx + 6.6, 31 - mid - back], [dx + 8.8, 29.4 - mid - back], [dx + 8.8, 23 - mid], [dx - 12.5, 16.4 - mid]], y, y + 0.25);
    }
  },
};
