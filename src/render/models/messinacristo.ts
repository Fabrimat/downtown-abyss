/**
 * The shrine of Cristo Re above Messina and what stands round it: a warm stone church in the form of a cross with
 * balustrades and statues, an eight sided drum with tall windows, a row of round ones at the foot of a dark dome and a
 * lantern; in front the old round tower with a great bell in an open iron frame; the long stair between stone walls,
 * cypresses and an umbrella pine. The looks are those of one free photo, places and sizes those of the map, the aerial
 * photo and the height model. Fronts look along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arches, disc, on, type Wall } from './messinaunita';

type Key = Extract<ArchKey, 'cristore' | 'matagrifone' | 'cristostair' | 'cristoclimb' | 'cypress' | 'cristopine'>;

const STONE = 0xdccbab;
const TRIM = 0xece0c6;
const SHADE = 0xb5a285;
const ROCK = 0xc9bc9f;
const ROUGH = 0xab9f88;
const LEAD = 0x565a68;
const RIB = 0x737888;
const PANE = 0x384258;
const BRONZE = 0x41564b;
const IRON = 0x33363d;
const BELL = 0x5d6a55;
const GOLD = 0xe8ab35;
const CYPRESS = 0x2f5137;
const PINE = 0x4f7a3c;
const BARK = 0x7a5b45;

/** The four faces of a square block, each from left to right as seen from outside. */
const sides = (x: number, z: number, w: number, d: number): Wall[] => {
  const [a, c] = [w / 2, d / 2];
  return [[[x - a, z + c], [x + a, z + c]], [[x + a, z + c], [x + a, z - c]], [[x + a, z - c], [x - a, z - c]], [[x - a, z - c], [x - a, z + c]]];
};

/** A rail of little stone posts between two points at one height. */
function balustrade(g: Geo, ax: number, az: number, bx: number, bz: number, y: number): void {
  const long = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(long / 1.1));
  g.limb(ax, y + 1.05, az, bx, y + 1.05, bz, 0.17, TRIM, 0.17);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    g.box(ax + (bx - ax) * t, y, az + (bz - az) * t, k === 0 || k === n ? 0.6 : 0.26, k === 0 || k === n ? 1.35 : 1, k === 0 || k === n ? 0.6 : 0.26, TRIM);
  }
}

/** A statue of dark bronze on a block, one arm out towards the way it looks. */
function statue(g: Geo, x: number, y: number, z: number, a: number): void {
  const [ox, oz] = [Math.cos(a), Math.sin(a)];
  g.box(x, y, z, 1.4, 1.3, 1.4, TRIM);
  g.cyl(x, y + 1.3, z, 0.8, 0.42, 2.9, 6, BRONZE).ball(x, y + 4.75, z, 0.42, 0.48, 0.42, BRONZE);
  g.limb(x, y + 3.8, z, x + ox * 1.3 - oz * 0.45, y + 3.2, z + oz * 1.3 + ox * 0.45, 0.24, BRONZE, 0.18);
}

/** The church: a cross 31 across, its dome 40 high. */
function church(g: Geo): void {
  g.cyl(0, 0, 0, 12.6, 12.6, 1.6, 8, ROUGH).cyl(0, 1.6, 0, 12, 12, 14.4, 8, STONE, 0, 0, false);
  g.cyl(0, 16, 0, 12.7, 12.7, 0.7, 8, TRIM);
  // The four arms, each with pilasters, dark windows with grilles, a cornice and a balustrade.
  for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    const [x, z] = [sx * 10.9, sz * 10.9];
    const [w, d] = sx === 0 ? [10, 8.4] : [8.4, 10];
    g.box(x, 0, z, w + 0.5, 1.6, d + 0.5, ROUGH).box(x, 1.6, z, w, 14.4, d, STONE);
    g.box(x, 15.75, z, w + 0.4, 0.35, d + 0.4, SHADE).box(x, 16.1, z, w + 0.9, 0.6, d + 0.9, TRIM);
    const [ex, ez] = [sx * 15.1, sz * 15.1];
    const end: Wall = sx === 0 ? [[-5 * sz, ez], [5 * sz, ez]] : [[ex, 5 * sx], [ex, -5 * sx]];
    for (const u of [0.55, 2, 8, 9.45]) on(g, end, u, 1.6, 0.8, 14.1, 0.22, TRIM);
    on(g, end, 5, 1.6, sz === 1 ? 3.6 : 2.8, sz === 1 ? 6.6 : 4.4, 0.18, TRIM);
    on(g, end, 5, 1.6, sz === 1 ? 2.6 : 1.9, sz === 1 ? 5.8 : 3.7, 0.26, IRON);
    on(g, end, 5, 10.2, 3.3, 3.9, 0.18, TRIM);
    on(g, end, 5, 10.5, 2.5, 3.2, 0.26, PANE);
    // The flanks of the arm.
    for (const w2 of sides(x, z, w, d)) {
      const along = Math.abs(w2[1][0] - w2[0][0]) + Math.abs(w2[1][1] - w2[0][1]);
      if (along > 9) continue;
      for (const y of [4, 10.5]) {
        on(g, w2, along * 0.62, y, 2.1, 3.1, 0.14, TRIM);
        on(g, w2, along * 0.62, y + 0.25, 1.5, 2.6, 0.22, PANE);
      }
    }
    // Round the roof of the arm.
    const [a, c] = [w / 2 + 0.2, d / 2 + 0.2];
    if (sx === 0) {
      balustrade(g, -a, sz * 15.2, a, sz * 15.2, 16.7);
      for (const s of [-1, 1]) balustrade(g, s * a, sz * 11.2, s * a, sz * 15.2, 16.7);
    } else {
      balustrade(g, sx * 15.2, -c, sx * 15.2, c, 16.7);
      for (const s of [-1, 1]) balustrade(g, sx * 11.2, s * c, sx * 15.2, s * c, 16.7);
    }
    statue(g, sx * 14, 16.7, sz * 14, Math.atan2(sz, sx));
  }
  // The flat roof of the middle and the statues at its slanting sides, round the foot of the drum.
  for (const a of [1, 3, 5, 7].map((k) => (k * Math.PI) / 4)) statue(g, Math.cos(a) * 10, 16.7, Math.sin(a) * 10, a);
  // The drum: tall windows between paired shafts.
  const [r, turn] = [8.4, Math.PI / 8];
  g.cyl(0, 16.7, 0, r + 0.6, r + 0.6, 1.8, 8, STONE, 0, 0, false).cyl(0, 18.5, 0, r, r, 8.4, 8, STONE, 0, 0, false);
  g.cyl(0, 26.9, 0, r + 0.7, r + 0.7, 0.6, 8, TRIM).cyl(0, 27.5, 0, r - 0.1, r - 0.1, 1.7, 8, STONE, 0, 0, false);
  const apothem = r * Math.cos(turn);
  for (let k = 0; k < 8; k++) {
    // The corners of the eight sides lie along the points of the compass of the church, its faces between.
    const c = (k * Math.PI) / 4;
    const a = c + turn;
    for (const s of [-0.09, 0.09]) g.cyl(Math.cos(c + s) * (r + 0.1), 18.5, Math.sin(c + s) * (r + 0.1), 0.34, 0.3, 8.4, 5, TRIM, 0, 0, false);
    const [nx, nz] = [Math.cos(a), Math.sin(a)];
    // From left to right as seen from outside: the other way round it would look into the drum.
    const face = (out: number): Wall => [[nx * out - nz * 2.5, nz * out + nx * 2.5], [nx * out + nz * 2.5, nz * out - nx * 2.5]];
    const w = face(apothem);
    arches(g, w, 2.5, 20, 3, 5.9, TRIM, 0.06, 0.12);
    arches(g, w, 2.5, 20.3, 2.2, 5.3, PANE, 0.1, 0.12);
    // A round window in its frame with a bowed top, before the foot of the dome.
    const attic = face(apothem + 0.05);
    on(g, attic, 2.5, 27.5, 3.3, 2.3, 0.45, STONE);
    const front = face(apothem + 0.5);
    disc(g, front, 2.5, 29.4, 1.65, 1.65, 0, TRIM);
    // Its back, for the one on the far side of the dome.
    disc(g, [front[1], front[0]], 2.5, 29.4, 1.65, 1.65, 0, STONE);
    disc(g, front, 2.5, 29.4, 1.05, 1.05, 0.06, PANE);
  }
  // The dome of lead with its ribs.
  const [base, h, foot] = [8.1, 7, 28.8];
  for (let k = 0; k < 5; k++) {
    const [a, b] = [(k / 5) * 1.3, ((k + 1) / 5) * 1.3];
    const [r0, r1] = [Math.cos(a) * base, Math.cos(b) * base];
    const [y0, y1] = [foot + (Math.sin(a) / Math.sin(1.3)) * h, foot + (Math.sin(b) / Math.sin(1.3)) * h];
    g.cyl(0, y0, 0, r0, r1, y1 - y0, 16, LEAD, 0, 0, k === 4);
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4;
      g.limb(Math.cos(t) * r0, y0, Math.sin(t) * r0, Math.cos(t) * r1, y1, Math.sin(t) * r1, 0.2, RIB, 0.2);
    }
  }
  // The lantern with its iron walk, the small dome, the ball and the cross.
  const top = foot + h;
  g.cyl(0, top - 0.2, 0, 3.4, 3.4, 0.4, 8, TRIM).cyl(0, top + 0.2, 0, 2.1, 2.1, 3.4, 8, STONE, 0, 0, false);
  for (let k = 0; k < 8; k++) {
    const [a, b] = [(k * Math.PI) / 4, ((k + 1) * Math.PI) / 4];
    g.box(Math.cos(a) * 3.2, top + 0.2, Math.sin(a) * 3.2, 0.14, 1.2, 0.14, IRON);
    g.limb(Math.cos(a) * 3.2, top + 1.4, Math.sin(a) * 3.2, Math.cos(b) * 3.2, top + 1.4, Math.sin(b) * 3.2, 0.08, IRON, 0.08);
    const m = a + turn;
    g.box(Math.cos(m) * 1.92, top + 0.9, Math.sin(m) * 1.92, 0.55, 1.9, 0.55, PANE);
  }
  g.cyl(0, top + 3.6, 0, 2.6, 2.6, 0.35, 8, TRIM).cyl(0, top + 3.95, 0, 2.1, 1.3, 1.1, 8, STONE, 0, 0, false).cyl(0, top + 5.05, 0, 1.3, 0.25, 1, 8, RIB);
  g.ball(0, top + 6.4, 0, 0.55, 0.6, 0.55, GOLD).box(0, top + 6.9, 0, 0.22, 2.2, 0.22, IRON).box(0, top + 8.1, 0, 1.3, 0.22, 0.22, IRON);
}

/** What is left of the castle: a round stone tower with its battlements, and the bell in the iron frame on top. */
function tower(g: Geo): void {
  // One piece from the ground up, so that on the edge of the terrace the whole round of it reaches down to the street.
  g.cyl(0, 0, 0, 5.4, 4.9, 6, 14, ROCK, 0, 0, false);
  g.cyl(0, 2.4, 0, 5.4, 5.4, 0.35, 14, SHADE).cyl(0, 6, 0, 5.25, 5.25, 0.9, 14, ROCK);
  for (let k = 0; k < 14; k++) {
    const a = ((k + 0.5) / 14) * Math.PI * 2;
    g.box(Math.cos(a) * 4.65, 6.9, Math.sin(a) * 4.65, 0.95, 1.1, 0.95, ROCK);
    if (k % 2) g.box(Math.cos(a) * 4.9, 3.4, Math.sin(a) * 4.9, 0.3, 1.5, 0.3, IRON);
  }
  // Four legs that lean together, tied across, with the beam on top.
  const [y0, y1, a, b] = [6.9, 16.8, 3.4, 1.7];
  const leg = (sx: number, sz: number, t: number): [number, number, number] => {
    const half = a + (b - a) * t;
    return [sx * half, y0 + (y1 - y0) * t, sz * half * 0.8];
  };
  const round = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  for (let k = 0; k < 4; k++) {
    const [p, q] = [round[k]!, round[(k + 1) % 4]!];
    g.limb(...leg(p[0], p[1], 0), ...leg(p[0], p[1], 1), 0.28, IRON, 0.24);
    for (const t of [0.62, 1]) g.limb(...leg(p[0], p[1], t), ...leg(q[0], q[1], t), 0.18, IRON, 0.18);
    g.limb(...leg(p[0], p[1], 0.05), ...leg(q[0], q[1], 0.6), 0.1, IRON, 0.1).limb(...leg(q[0], q[1], 0.05), ...leg(p[0], p[1], 0.6), 0.1, IRON, 0.1);
    g.limb(...leg(p[0], p[1], 0.64), ...leg(q[0], q[1], 0.98), 0.1, IRON, 0.1).limb(...leg(q[0], q[1], 0.64), ...leg(p[0], p[1], 0.98), 0.1, IRON, 0.1);
  }
  g.box(0, 14.1, 0, 4.4, 0.5, 0.7, IRON);
  g.cyl(0, 10.4, 0, 2, 1.45, 0.7, 12, BELL, 0, 0, false).cyl(0, 11.1, 0, 1.45, 1, 2.2, 12, BELL, 0, 0, false).cyl(0, 13.3, 0, 1, 0.35, 0.8, 12, BELL);
}

/**
 * A stone wall of the stair along one side, its top following the climb from `low` to `high` over `long`, with the
 * pale rail on it. The foot lies on the ground.
 */
function cheek(g: Geo, x: number, long: number, low: number, high: number): void {
  const n = 4;
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    g.box(x, 0, long / 2 - long * t, 0.55, low + (high - low) * t + 0.5, long / n, ROCK);
  }
  g.limb(x, low + 1.35, long / 2, x, high + 1.35, -long / 2, 0.18, TRIM, 0.18);
  for (let k = 0; k <= n * 2; k++) {
    const t = k / (n * 2);
    g.box(x, low + (high - low) * t + 0.4, long / 2 - long * t, 0.24, 0.9, 0.24, TRIM);
  }
}

/** Steps from `low` up to `high`, the foot towards z. */
function steps(g: Geo, wide: number, long: number, low: number, high: number, n: number): void {
  for (let k = 0; k < n; k++) {
    g.box(0, 0, long / 2 - (long * (k + 0.5)) / n, wide, low + ((high - low) * (k + 1)) / n, long / n, k % 2 ? ROCK : STONE);
  }
}

/** One short flight of the long stair, 1.8 up in 4: it follows the slope, several in a row. */
function stair(g: Geo): void {
  steps(g, 3.1, 4, 0, 1.8, 8);
  for (const s of [-1, 1]) cheek(g, s * 1.87, 4, 0, 1.8);
}

/** The last flight, up against the wall of the terrace: 5.6 up in 10. */
function climb(g: Geo): void {
  steps(g, 3.1, 10, 0, 5.6, 20);
  for (const s of [-1, 1]) cheek(g, s * 1.87, 10, 0.2, 5.6);
}

/** A dark slim cypress. */
function cypress(g: Geo): void {
  g.cyl(0, 0, 0, 0.25, 0.2, 1.2, 5, BARK, 0, 0, false).cyl(0, 0.9, 0, 0.8, 1.35, 2.6, 7, CYPRESS).cyl(0, 3.5, 0, 1.35, 0.95, 4, 7, CYPRESS, 0, 0, false).cyl(0, 7.5, 0, 0.95, 0.05, 4.2, 7, CYPRESS);
}

/** The umbrella pine at the foot of the stair: a leaning trunk and a flat crown. */
function pine(g: Geo): void {
  g.limb(-0.9, 0, 0, 0.3, 3.4, 0, 0.34, BARK, 0.26).limb(0.3, 3.4, 0, 0, 5.9, 0, 0.26, BARK, 0.2);
  for (const [x, z] of [[-2, 0.5], [1.8, -0.4], [0.2, 1.6], [0.4, -1.6]] as const) g.limb(0.1, 5, 0, x * 0.75, 6.4, z * 0.75, 0.14, BARK, 0.1);
  g.ball(0, 6.9, 0, 3.4, 1.15, 3, PINE).ball(-1.9, 6.7, 0.7, 1.8, 0.9, 1.6, PINE).ball(1.9, 7, -0.6, 1.9, 0.95, 1.7, PINE);
}

export const MESSINACRISTO: Record<Key, (g: Geo) => void> = {
  cristore: church,
  matagrifone: tower,
  cristostair: stair,
  cristoclimb: climb,
  cypress,
  cristopine: pine,
};
