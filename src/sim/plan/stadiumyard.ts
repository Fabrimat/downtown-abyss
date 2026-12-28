/**
 * What stands at a stadium: a car park beside the road, a square in front of the gates, and the stands around the pitch,
 * sector by sector, each with its piece of the wall behind it. The place is in stadium.ts. Whoever plays comes later,
 * see `sim/stadium.ts`.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { Plot, type Pad } from './plot';
import { siteOf, yawAt } from './site';
import { AWAY, BASE, BASES, BEND, CLAY_OUT, COURT, DEEP, FENCE, FIELD, FINISH, GATES, GRASS, GROUNDS, HALF, HALL, HOME, HOME_BASE, HOOP, LAWN, MID, OUTSIDE, PIECE, PIT, R2, RINK, SECTOR, THROWER, TRACK, WALL, WAY, beside, sportOf, type Sport, type Spot, type Stadium } from './stadium';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVING = 0xdccfb6;
const CONCRETE = 0xc4c1b8;
const MOWN = [0x6fb04e, 0x7fbe5a] as const;
const YELLOW = 0xf0b63c;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;

/** How many people sit in a sector, for the count. */
export const SEATS = 40;

/** The middle of the lane between the two rows of cars, how wide it is, and how long the cars stand. */
const LANE = 9;
const AISLE = 6.4;
const BAY = 5;
/** Half as wide as a painted line. */
const THIN = 0.1;

type Put = (key: ArchKey, s: Spot, tint?: number, more?: Partial<Item>) => void;

/** The edge of the square towards the stands, and how far from the wall the middle of a piece of the roof is. */
const FRONT = MID - GRASS[1] - SECTOR[1] - WALL;
const ROOF = 4.5;
/** The outermost parts of the site on which there is anything. */
const SIDE = GRASS[0] + SECTOR[1] + WALL - 0.1;
const REAR = MID + GRASS[1] + SECTOR[1] + WALL - 0.1;

const TARTAN = 0xc9553d;
const SAND = 0xe8d3a0;
const CLAY = 0xc98a5a;
const ICE = 0xe9f5fa;
const PARQUET = [0xd9a566, 0xcf9a5b] as const;
const BRICK = 0xb9603f;

/** A flat piece between corners in turn, from the middle of the pitch or in the frame of the site. */
function flat(p: Plot, l: Lot, pts: readonly (readonly [number, number])[], surface: Pad['surface'], colour: number, layer: Pad['layer'] = 1): void {
  l.pads.push({ layer, pts: pts.flatMap(([a, b]) => p.at(a, b)), surface, colour });
}

/** Part of a ring around a place, in pieces: from one radius to another and from one angle to another. */
function ring(p: Plot, l: Lot, at: readonly [number, number], r0: number, r1: number, from: number, to: number, n: number, surface: Pad['surface'], colour: number, layer: Pad['layer'] = 1): void {
  const on = (k: number, r: number): [number, number] => {
    const t = from + ((to - from) * k) / n;
    return [at[0] + Math.cos(t) * r, at[1] + Math.sin(t) * r];
  };
  for (let k = 0; k < n; k++) flat(p, l, r0 > 0 ? [on(k, r0), on(k, r1), on(k + 1, r1), on(k + 1, r0)] : [at, on(k, r1), on(k + 1, r1)], surface, colour, layer);
}

/** A fence around the site where there is neither a wall nor a gate. */
function enclose(put: Put, sides: readonly number[], front: boolean, rear: readonly number[]): void {
  for (const s of [-1, 1]) {
    for (const b of sides) put('fence', { a: s * SIDE, b, fa: s, fb: 0 });
    for (const a of rear) put('fence', { a: s * a, b: REAR, fa: 0, fb: 1 });
    if (front) for (let a = 2; a < 33; a += 4) put('fence', { a: s * a, b: FRONT + 0.4, fa: 0, fb: -1 });
  }
}
const steps = (from: number, to: number): number[] => Array.from({ length: Math.floor((to - from) / 4) + 1 }, (_, k) => from + k * 4);

/** Trees that are smaller than those in a park, on both sides of the site. */
function trees(l: Lot, put: Put, at: readonly (readonly [a: number, b: number])[], size = 0.8): void {
  for (const s of [-1, 1]) for (const [a, b] of at) put('tree', { a: s * a, b, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: size, sy: size, sz: size });
}

/** Something to eat before the match and between two events, with tables in the shade and a place for the paper. */
function snack(p: Plot, put: Put, stall: Spot, tables: readonly (readonly [a: number, b: number])[], bin: readonly [a: number, b: number], tint: number): void {
  put('stall', stall, tint);
  for (const [a, b] of tables) put('table', { a, b, fa: 0, fb: 1 }, tint);
  put('bin', { a: bin[0], b: bin[1], fa: stall.fa, fb: stall.fb });
  // One who has just been served walks away with it.
  p.someone(stall.a + stall.fa * 3.4, stall.b + 1.2, stall.fa, 0.6, CLOTHES[2], { act: Act.Free, held: 'icecream', day: true });
}

/** The ground under the stands and in the corners of a football ground, and the grass in the middle, mown in stripes. */
function lawn(p: Plot): void {
  const [ga, gb] = GRASS;
  const [wide, rear] = [ga + SECTOR[1] + WALL, MID + gb + SECTOR[1] + WALL];
  p.pad(-wide, wide, FRONT, MID - gb, SURFACE.concrete, CONCRETE);
  p.pad(-wide, wide, MID + gb, rear, SURFACE.concrete, CONCRETE);
  for (const s of [-1, 1]) p.pad(Math.min(s * ga, s * wide), Math.max(s * ga, s * wide), MID - gb, MID + gb, SURFACE.concrete, CONCRETE);
  for (let k = 0; k < 8; k++) p.pad(-ga + k * 8, -ga + (k + 1) * 8, MID - gb, MID + gb, SURFACE.turf, MOWN[k % 2]!);
}

/** The four lines around something, `a` and `b` metres from the middle to each side. */
function frame(p: Plot, a: number, b: number, surface: Pad['surface'], colour: number, thin = THIN): void {
  for (const s of [-1, 1]) {
    p.pad(-a - thin, a + thin, MID + s * b - thin, MID + s * b + thin, surface, colour, 2);
    p.pad(s * a - thin, s * a + thin, MID - b + thin, MID + b - thin, surface, colour, 2);
  }
}

/** The lines of a tennis court around this place, so much smaller, along the pitch or (`turn`) away from the road. */
function court(p: Plot, a: number, b: number, size: number, turn: 0 | 1): void {
  const [ca, cb] = [LAWN[0] * (turn ? 0.94 : 1), LAWN[1] * size];
  const mark = (a0: number, a1: number, b0: number, b1: number): void => (turn ? p.pad(a + b0, a + b1, b + a0, b + a1, SURFACE.concrete, LINE, 2) : p.pad(a + a0, a + a1, b + b0, b + b1, SURFACE.concrete, LINE, 2));
  const thin = 0.06;
  const inner = cb * 0.75;
  for (const s of [-1, 1]) {
    mark(-ca - thin, ca + thin, s * cb - thin, s * cb + thin);
    mark(-ca, ca, s * inner - thin, s * inner + thin);
    mark(s * ca - thin, s * ca + thin, -cb, cb);
    mark(s * ca * 0.54 - thin, s * ca * 0.54 + thin, -inner, inner);
  }
  mark(-ca * 0.54, ca * 0.54, -thin, thin);
}

/** In front of a hall and behind it: the way in from the square, and trees around. */
function surround(p: Plot, l: Lot, put: Put, back: number): void {
  p.pad(-OUTSIDE[0] - 1.6, OUTSIDE[0] + 1.6, FRONT, back, SURFACE.paving, PAVING);
  for (const s of [-1, 1]) for (const a of [6, 12, 18]) put('tree', { a: s * a, b: FRONT + 3.2, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.7, sy: 0.7, sz: 0.7 });
  enclose(put, steps(25.2, 77.2), true, steps(2.2, 38.2));
}

/** The ground of each sport, with its lines, and what only that one has. */
const FLOORS: Readonly<Record<Sport, (p: Plot, l: Lot, put: Put) => void>> = {
  football: (p, l, put) => {
    const gb = GRASS[1];
    lawn(p);
    const mark = (a0: number, a1: number, b0: number, b1: number): void => p.pad(a0, a1, MID + b0, MID + b1, SURFACE.turf, LINE, 2);
    const [fa, fb] = FIELD;
    for (const b of [-fb, fb]) mark(-fa - THIN, fa + THIN, b - THIN, b + THIN);
    for (const a of [-fa, 0, fa]) mark(a - THIN, a + THIN, -fb + THIN, fb - THIN);
    for (const s of [-1, 1]) {
      for (const [reach, half] of [[7, 7.5], [2.6, 4]] as const) {
        const a = s * (fa - reach);
        mark(a - THIN, a + THIN, -half, half);
        for (const b of [-half, half]) mark(Math.min(a + s * THIN, s * (fa - THIN)), Math.max(a + s * THIN, s * (fa - THIN)), b - THIN, b + THIN);
      }
      mark(s * (fa - 5) - 0.2, s * (fa - 5) + 0.2, -0.2, 0.2);
    }
    mark(-0.35, 0.35, -0.35, 0.35);
    ring(p, l, [0, MID], 4.6 - THIN, 4.6 + THIN, 0, TAU, 18, SURFACE.turf, LINE, 2);
    enclose(put, [25.2, 29.2, 33.2, 69.2, 73.2, 77.2], false, [34.2, 38.2]);
    // Those who may play later sit beside the pitch.
    for (const s of [-1, 1]) {
      put('bench', { a: s * 5, b: MID - gb + 1.3, fa: 0, fb: 1 });
      for (const e of [-0.45, 0.45]) p.someone(s * 5 + e, MID - gb + 1.3, 0, 1, s < 0 ? HOME : AWAY, { role: s < 0 ? 'home' : 'guest', act: Act.Sit, held: 'none' });
    }
  },

  athletics: (p, l, put) => {
    const { half, inner, lane, lanes } = TRACK;
    const [r0, r1] = [inner - lane / 2, inner + lane * (lanes - 0.5)];
    const ga = half + r1;
    for (const s of [-1, 1]) p.pad(-ga, ga, s < 0 ? FRONT : MID + r1, s < 0 ? MID - r1 : REAR, SURFACE.concrete, CONCRETE);
    // The grass inside, mown in stripes, and the track around it, with a line between two lanes.
    for (let k = 0; k < 4; k++) p.pad(-half + (k * half) / 2, -half + ((k + 1) * half) / 2, MID - r0, MID + r0, SURFACE.turf, MOWN[k % 2]!);
    for (const s of [-1, 1]) {
      const [from, to] = s < 0 ? [TAU / 4, (TAU * 3) / 4] : [-TAU / 4, TAU / 4];
      ring(p, l, [s * half, MID], 0, r0, from, to, 14, SURFACE.turf, MOWN[s < 0 ? 1 : 0]);
      ring(p, l, [s * half, MID], r0, r1, from, to, 14, SURFACE.concrete, TARTAN);
      p.pad(-half, half, MID + (s < 0 ? -r1 : r0), MID + (s < 0 ? -r0 : r1), SURFACE.concrete, TARTAN);
      for (let k = 0; k <= lanes; k++) {
        const r = r0 + k * lane;
        ring(p, l, [s * half, MID], r - 0.05, r + 0.05, from, to, 14, SURFACE.concrete, LINE, 2);
        // The finish has squares of its own.
        const pieces = s < 0 ? [[-half, FINISH - 0.4], [FINISH + 0.4, half]] as const : [[-half, half]] as const;
        for (const [a0, a1] of pieces) p.pad(a0, a1, MID + s * r - 0.05, MID + s * r + 0.05, SURFACE.concrete, LINE, 2);
      }
      // Behind the bends there is grass, and those without a ticket would look over the fence.
      for (const b of [-13, -6.5, 6.5, 13]) put('tree', { a: s * 39.6, b: MID + b, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.8, sy: 0.8, sz: 0.8 });
    }
    // The finish.
    for (let k = 0; k < lanes * 2; k++) for (const e of [0, 1]) p.pad(FINISH + e * 0.4 - 0.4, FINISH + e * 0.4, MID - r1 + (k * lane) / 2, MID - r1 + ((k + 1) * lane) / 2, SURFACE.concrete, (k + e) % 2 ? 0x2b2f3a : LINE, 2);
    // The long jump, and the lines that tell how far a javelin has gone.
    p.pad(PIT.a0 - PIT.run, PIT.a0 - 0.5, MID + PIT.b - 0.6, MID + PIT.b + 0.6, SURFACE.concrete, TARTAN, 2);
    p.pad(PIT.a0, PIT.a1, MID + PIT.b - PIT.half, MID + PIT.b + PIT.half, SURFACE.loose, SAND, 2);
    for (const d of [10, 14, 18, 22]) ring(p, l, [THROWER[0], MID + THROWER[1]], d - 0.07, d + 0.07, -0.3, 0.3, 6, SURFACE.turf, LINE, 2);
    for (const s of [-1, 1]) {
      const tint = s < 0 ? HOME : AWAY;
      // Behind each bend there is something to eat, beside the way in.
      p.pad(Math.min(s * 33.4, s * 42.4), Math.max(s * 33.4, s * 42.4), 36.2, 46.6, SURFACE.paving, PAVING);
      snack(p, put, { a: s * 40.2, b: 41.4, fa: -s, fb: 0 }, [[s * 35, 38.2], [s * 35, 44.6]], [s * 37.2, 37.2], tint);
      put('bench', { a: s * 32.2, b: 48.6, fa: -s, fb: 0 });
      put('bench', { a: s * 32.2, b: 54, fa: -s, fb: 0 });
      put('planter', { a: s * 32.2, b: 51.3, fa: -s, fb: 0 });
      // Two lanes to warm up on, with cones to run around, for those whose turn is still to come.
      const [w0, w1, from, to] = [32.2, 36.2, 57, 76];
      p.pad(Math.min(s * w0, s * w1), Math.max(s * w0, s * w1), from, to, SURFACE.concrete, TARTAN);
      for (const a of [w0 + 0.1, (w0 + w1) / 2, w1 - 0.1]) p.pad(s * a - 0.05, s * a + 0.05, from, to, SURFACE.concrete, LINE, 2);
      for (const b of [61, 64.5, 68, 71.5]) put('cone', { a: s * 33.2, b, fa: 0, fb: 1 }, YELLOW);
      put('bench', { a: s * 37.4, b: 68, fa: -s, fb: 0 });
      put('bag', { a: s * 37.4, b: 69.6, fa: -s, fb: 0 }, tint);
      p.someone(s * 35.2, 59, 0, 1, tint, { role: 'sport', act: Act.Rest, held: 'none' });
      p.someone(s * 35.2, 66, 0, -1, tint, { role: 'sport', act: Act.Wave, held: 'none' });
      p.someone(s * 33.2, 74, 0, -1, tint, { role: 'sport', act: Act.Rest, held: 'none' });
      p.someone(s * 37.4, 68, -s, 0, tint, { role: 'sport', act: Act.Sit, held: 'none' });
    }
    trees(l, put, [[33.4, 27.2], [41, 34.4], [39.8, 70.4]], 0.75);
    enclose(put, steps(25.2, 77.2), false, [34.2, 38.2]);
  },

  baseball: (p, l, put) => {
    const home: [number, number] = [0, HOME_BASE];
    const [left, right] = [-TAU * 0.375, -TAU * 0.125];
    // The clay of the diamond, the grass behind it in two shades, and clay again in front of the fence, so that one feels it coming.
    ring(p, l, home, 0, CLAY_OUT, left, right, 14, SURFACE.concrete, CLAY);
    for (let k = 0; k < 3; k++) {
      const wide = (FENCE - 2.4 - CLAY_OUT) / 3;
      ring(p, l, home, CLAY_OUT + k * wide, CLAY_OUT + (k + 1) * wide, left, right, 14, SURFACE.turf, MOWN[k % 2]!);
    }
    ring(p, l, home, FENCE - 2.4, FENCE - 0.2, left, right, 14, SURFACE.concrete, CLAY);
    // Behind home there is clay as well: half of a circle.
    ring(p, l, home, 0, 4.4, right, TAU * 0.625, 12, SURFACE.concrete, CLAY);
    // The grass between the bases, around the mound.
    const [c, half] = [BASE * R2, BASE / 2 - 1.5];
    const to = (t: number): [number, number] => {
      const [u, v] = [Math.cos(t), Math.sin(t)];
      const k = half / Math.max(Math.abs(u), Math.abs(v));
      // The square stands on its corner.
      return [(u - v) * R2 * k, HOME_BASE - c + (u + v) * R2 * k];
    };
    const from = (t: number): [number, number] => [(Math.cos(t) - Math.sin(t)) * R2 * 2.3, HOME_BASE - c + (Math.cos(t) + Math.sin(t)) * R2 * 2.3];
    for (let k = 0; k < 16; k++) flat(p, l, [from((k / 16) * TAU + TAU / 32), to((k / 16) * TAU + TAU / 32), to(((k + 1) / 16) * TAU + TAU / 32), from(((k + 1) / 16) * TAU + TAU / 32)], SURFACE.turf, MOWN[1], 2);
    // The lines, the bases, and the plate of who throws.
    for (const s of [-1, 1]) flat(p, l, [beside(s, 1, -0.09), beside(s, FENCE, -0.09), beside(s, FENCE, 0.09), beside(s, 1, 0.09)], SURFACE.turf, LINE, 2);
    for (const [a, b] of BASES) flat(p, l, [[a, b - 0.7], [a + 0.7, b], [a, b + 0.7], [a - 0.7, b]], SURFACE.concrete, LINE, 2);
    p.pad(-0.5, 0.5, HOME_BASE - c - 0.14, HOME_BASE - c + 0.14, SURFACE.concrete, LINE, 2);
    // The ground under the stands.
    p.pad(-8, 8, HOME_BASE + 4.4, HOME_BASE + 13.4, SURFACE.concrete, CONCRETE);
    for (const s of [-1, 1]) flat(p, l, [beside(s, 4.4, 3.4), beside(s, 36.8, 3.4), beside(s, 36.8, 14.2), beside(s, 4.4, 14.2)], SURFACE.concrete, CONCRETE);
    for (const s of [-1, 1]) for (const [a, b] of [[38.6, 47], [39.4, 56], [38, 64], [27, 74.6], [20, 76.6]] as const) put('tree', { a: s * a, b, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.85, sy: 0.85, sz: 0.85 });
    for (const s of [-1, 1]) {
      const tint = s < 0 ? HOME : AWAY;
      // Between the gate and the end of the stands there is something to eat.
      flat(p, l, [[s * 29, FRONT], [s * 42.4, FRONT], [s * 42.4, 45], [s * 33.2, 44.8], [s * 29.4, 38.5]], SURFACE.paving, PAVING);
      snack(p, put, { a: s * 31.2, b: 34.6, fa: s, fb: 0 }, [[s * 40.6, 32.6], [s * 40.6, 36]], [s * 40.8, 34.3], tint);
      put('bench', { a: s * 40.8, b: 38.6, fa: -s, fb: 0 });
      put('planter', { a: s * 40.8, b: 40.8, fa: -s, fb: 0 });
      put('planter', { a: s * 30.2, b: 30.6, fa: s, fb: 0 });
      // Behind the stands the next throwers get ready: two strips of clay, each with a plate and somebody who catches.
      const [from, to] = [61.6, 74.4];
      for (const [k, a] of [30, 33.4].entries()) {
        p.pad(s * a - 1.2, s * a + 1.2, from, to, SURFACE.concrete, CLAY);
        p.pad(s * a - 0.35, s * a + 0.35, from + 1.4, from + 1.7, SURFACE.concrete, LINE, 2);
        p.pad(s * a - 0.3, s * a + 0.3, to - 2, to - 1.4, SURFACE.concrete, LINE, 2);
        p.someone(s * a, from + 1.2, 0, 1, tint, { role: s < 0 ? 'fielder' : 'fielderguest', act: k ? Act.Rest : Act.Wave, held: 'none' });
        p.someone(s * a, to - 0.8, 0, -1, tint, { role: s < 0 ? 'fielder' : 'fielderguest', act: k ? Act.Point : Act.Rest, held: 'none' });
      }
      put('bench', { a: s * 36, b: 69, fa: -s, fb: 0 });
      put('bag', { a: s * 36, b: 70.6, fa: -s, fb: 0 }, tint);
      p.someone(s * 36, 69, -s, 0, tint, { role: s < 0 ? 'fielder' : 'fielderguest', act: Act.Sit, held: 'none' });
    }
    trees(l, put, [[20, 27], [25.4, 29.8], [40.6, 43.2], [34.6, 57.4], [39.6, 68.6], [33.6, 77]], 0.75);
    enclose(put, steps(25.2, 77.2), true, steps(2.2, 38.2));
  },

  hockey: (p, l, put) => {
    const [ra, rb] = RINK;
    const [oa, ob] = [OUTSIDE[0] + 1.6, OUTSIDE[1] + 1.6];
    // The ice with its round corners, and concrete around it, below the seats.
    const bend = (s: number, e: number, k: number, r = BEND): [number, number] => [s * (ra - BEND + Math.sin((k / 6) * (TAU / 4)) * r), MID + e * (rb - BEND + Math.cos((k / 6) * (TAU / 4)) * r)];
    p.pad(-ra + BEND, ra - BEND, MID - rb, MID + rb, SURFACE.plain, ICE);
    for (const s of [-1, 1]) {
      p.pad(Math.min(s * ra, s * (ra - BEND)), Math.max(s * ra, s * (ra - BEND)), MID - rb + BEND, MID + rb - BEND, SURFACE.plain, ICE);
      p.pad(Math.min(s * ra, s * oa), Math.max(s * ra, s * oa), MID - rb, MID + rb, SURFACE.concrete, CONCRETE);
      p.pad(-oa, oa, MID + (s < 0 ? -ob : rb), MID + (s < 0 ? -rb : ob), SURFACE.concrete, CONCRETE);
      for (const e of [-1, 1]) {
        for (let k = 0; k < 6; k++) {
          flat(p, l, [[s * (ra - BEND), MID + e * (rb - BEND)], bend(s, e, k), bend(s, e, k + 1)], SURFACE.plain, ICE);
          flat(p, l, [[s * ra, MID + e * rb], bend(s, e, k), bend(s, e, k + 1)], SURFACE.concrete, CONCRETE);
        }
        // The boards around the ice, with glass on top. In the corners they are shorter, and in those
        // towards the road there is a gap for whoever plays.
        for (let k = 0; k < 3; k++) {
          if (k === 1 && e < 0) continue;
          const t = ((k + 0.5) / 3) * (TAU / 4);
          put('rinkboard', { a: s * (ra - BEND + Math.sin(t) * (BEND + 0.12)), b: MID + e * (rb - BEND + Math.cos(t) * (BEND + 0.12)), fa: -s * Math.sin(t), fb: -e * Math.cos(t) }, WHITE, { sx: 0.65 });
        }
      }
      for (let k = 0; k < 8; k++) put('rinkboard', { a: (k - 3.5) * ((ra - BEND) / 4), b: MID + s * (rb + 0.12), fa: 0, fb: -s }, WHITE, { sx: (ra - BEND) / 16 - 0.02 });
      for (let k = -1; k <= 1; k++) put('rinkboard', { a: s * (ra + 0.12), b: MID + (k * (rb - BEND) * 2) / 3, fa: -s, fb: 0 }, WHITE, { sx: (rb - BEND) / 6 - 0.02 });
    }
    // Lines and circles.
    const [red, blue] = [0xd9483b, 0x3f6fb0];
    p.pad(-0.18, 0.18, MID - rb, MID + rb, SURFACE.plain, red, 2);
    for (const s of [-1, 1]) {
      p.pad(s * 7 - 0.18, s * 7 + 0.18, MID - rb, MID + rb, SURFACE.plain, blue, 2);
      p.pad(s * (ra - 3) - 0.08, s * (ra - 3) + 0.08, MID - rb + 0.9, MID + rb - 0.9, SURFACE.plain, red, 2);
      for (const e of [-1, 1]) ring(p, l, [s * 13, MID + e * 5], 2.3, 2.46, 0, TAU, 14, SURFACE.plain, red, 2);
    }
    for (const s of [-1, 1]) ring(p, l, [0, MID], 2.3, 2.46, s < 0 ? TAU / 4 + 0.08 : -TAU / 4 + 0.08, s < 0 ? (TAU * 3) / 4 - 0.08 : TAU / 4 - 0.08, 7, SURFACE.plain, blue, 2);
    // The way in from the square, and what stands behind the hall.
    p.pad(-oa, oa, FRONT, MID - ob, SURFACE.paving, PAVING);
    for (const s of [-1, 1]) for (const a of [6, 12, 18]) put('tree', { a: s * a, b: FRONT + 3.2, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.7, sy: 0.7, sz: 0.7 });
    put('icemachine', { a: 38, b: MID + 3, fa: 0.2, fb: -1 }, HOME);
    for (const [a, b] of [[-38, 44], [-38.4, 52], [-37.6, 60], [38.4, 64], [38.2, 72], [-38, 70]] as const) put('tree', { a, b, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.85, sy: 0.85, sz: 0.85 });
    enclose(put, steps(25.2, 77.2), true, steps(2.2, 38.2));
  },

  gridiron: (p, _l, put) => {
    const [fa, fb] = FIELD;
    const gb = GRASS[1];
    lawn(p);
    // The ends are in the colours of the two teams. Across the rest there is a line every five metres, and short ones in between.
    for (const s of [-1, 1]) p.pad((s < 0 ? -fa : fa - 5) + THIN, (s < 0 ? -fa + 5 : fa) - THIN, MID - fb + THIN, MID + fb - THIN, SURFACE.turf, s < 0 ? HOME : AWAY, 2);
    frame(p, fa, fb, SURFACE.turf, LINE);
    for (let a = -fa + 5; a <= fa - 5; a += 4) {
      p.pad(a - THIN, a + THIN, MID - fb + THIN, MID + fb - THIN, SURFACE.turf, LINE, 2);
      if (a < fa - 5) for (let k = 1; k < 4; k++) for (const b of [-2.6, 2.6]) p.pad(a + k - 0.05, a + k + 0.05, MID + b - 0.35, MID + b + 0.35, SURFACE.turf, LINE, 2);
    }
    enclose(put, [25.2, 29.2, 33.2, 69.2, 73.2, 77.2], false, [34.2, 38.2]);
    for (const s of [-1, 1]) {
      for (const a of [5, 8]) {
        put('bench', { a: s * a, b: MID - gb + 1.3, fa: 0, fb: 1 });
        for (const e of [-0.45, 0.45]) p.someone(s * a + e, MID - gb + 1.3, 0, 1, s < 0 ? HOME : AWAY, { role: s < 0 ? 'skater' : 'skaterguest', act: Act.Sit, held: 'none' });
      }
    }
  },

  basketball: (p, l, put) => {
    const [ca, cb] = COURT;
    const [oa, ob] = [OUTSIDE[0] + 1.6, OUTSIDE[1] + 1.6];
    const [ra, rb] = [RINK[0], RINK[1]];
    // Wood in the middle, in long strips, and a coloured border around it.
    for (let k = 0; k < 10; k++) p.pad(-ca, ca, MID - cb + (k * cb) / 5, MID - cb + ((k + 1) * cb) / 5, SURFACE.plain, PARQUET[k % 2]!);
    for (const s of [-1, 1]) {
      p.pad(s < 0 ? -ra : ca, s < 0 ? -ca : ra, MID - rb, MID + rb, SURFACE.plain, 0x2f6f86);
      p.pad(-ca, ca, s < 0 ? MID - rb : MID + cb, s < 0 ? MID - cb : MID + rb, SURFACE.plain, 0x2f6f86);
      p.pad(s < 0 ? -oa : ra, s < 0 ? -ra : oa, MID - rb, MID + rb, SURFACE.concrete, CONCRETE);
      p.pad(-oa, oa, s < 0 ? MID - ob : MID + rb, s < 0 ? MID - rb : MID + ob, SURFACE.concrete, CONCRETE);
      // Below the ring, and the line from beyond which it counts more.
      p.pad(s < 0 ? -ca + 0.07 : ca - 5.8, s < 0 ? -ca + 5.8 : ca - 0.07, MID - 2.4, MID + 2.4, SURFACE.plain, 0xc8553d, 2);
      ring(p, l, [s * (ca - 5.8), MID], 1.72, 1.86, s < 0 ? -TAU / 4 : TAU / 4, s < 0 ? TAU / 4 : (TAU * 3) / 4, 8, SURFACE.plain, LINE, 2);
      ring(p, l, [s * HOOP, MID], 6.55, 6.69, s < 0 ? -1.4 : Math.PI - 1.4, s < 0 ? 1.4 : Math.PI + 1.4, 16, SURFACE.plain, LINE, 2);
      // Beside the ring it goes on straight to the end of the court.
      const [from, to] = [ca - 0.07, HOOP - Math.cos(1.4) * 6.62];
      for (const e of [-1, 1]) p.pad(s < 0 ? -from : to, s < 0 ? -to : from, MID + e * Math.sin(1.4) * 6.62 - 0.07, MID + e * Math.sin(1.4) * 6.62 + 0.07, SURFACE.plain, LINE, 2);
      // Those who may play later, beside the court.
      put('bench', { a: s * 7, b: MID - cb - 2.1, fa: 0, fb: 1 });
      for (const e of [-0.45, 0.45]) p.someone(s * 7 + e, MID - cb - 2.1, 0, 1, s < 0 ? HOME : AWAY, { role: s < 0 ? 'home' : 'guest', act: Act.Sit, held: 'none' });
    }
    frame(p, ca, cb, SURFACE.plain, LINE, 0.07);
    p.pad(-0.07, 0.07, MID - cb, MID + cb, SURFACE.plain, LINE, 2);
    ring(p, l, [0, MID], 1.72, 1.86, 0, TAU, 14, SURFACE.plain, LINE, 2);
    surround(p, l, put, MID - ob);
    for (const [a, b] of [[-38, 44], [-38.4, 52], [-37.6, 60], [38.4, 64], [38.2, 72], [-38, 70], [38, 46], [37.8, 55]] as const) put('tree', { a, b, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.85, sy: 0.85, sz: 0.85 });
  },

  tennis: (p, l, put) => {
    const [ca, cb] = LAWN;
    const [ra, rb] = [RINK[0] + 0.7, RINK[1] + 0.7];
    const [oa, ob] = [ra + SECTOR[1] + WALL, rb + SECTOR[1] + WALL];
    p.pad(-ca, ca, MID - cb, MID + cb, SURFACE.concrete, 0xc96c45);
    for (const s of [-1, 1]) {
      p.pad(s < 0 ? -ra : ca, s < 0 ? -ca : ra, MID - rb, MID + rb, SURFACE.concrete, BRICK);
      p.pad(-ca, ca, s < 0 ? MID - rb : MID + cb, s < 0 ? MID - cb : MID + rb, SURFACE.concrete, BRICK);
      p.pad(s < 0 ? -oa : ra, s < 0 ? -ra : oa, MID - rb, MID + rb, SURFACE.concrete, CONCRETE);
      p.pad(-oa, oa, s < 0 ? MID - ob : MID + rb, s < 0 ? MID - rb : MID + ob, SURFACE.concrete, CONCRETE);
    }
    court(p, 0, MID, 1, 0);
    surround(p, l, put, MID - ob);
    // Two smaller courts beside the stands, where everybody else plays.
    for (const s of [-1, 1]) {
      const a = s * 38;
      p.pad(a - 4.2, a + 4.2, MID - 15, MID + 13, SURFACE.concrete, BRICK);
      court(p, a, MID - 1, 0.62, 1);
      put('tennisnet', { a, b: MID - 1, fa: 0, fb: 1 }, WHITE, { sx: 0.62 });
      for (const e of [-1, 1]) p.someone(a + e * 1.2, MID - 1 + e * 9.4, 0, -e, s < 0 ? HOME : AWAY, { role: e < 0 ? 'fielder' : 'fielderguest', act: Act.Rest, held: 'racket', day: true });
      put('tree', { a: s * 38, b: 69.4, fa: 0, fb: 1 }, l.rng.pick(LEAVES), { sx: 0.85, sy: 0.85, sz: 0.85 });
    }
  },
};

export function layStadium(l: Lot, q: Stadium): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, HALF * 2, DEEP, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put: Put = (key, { a, b, fa, fb }, tint = WHITE, more = {}) => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint);
    Object.assign(l.out[l.out.length - 1]!, more);
  };
  p.pad(-HALF, HALF, 0, DEEP, SURFACE.grass, 0x86bd5c, 0);

  // Beside the road everybody parks, in two rows with a lane between them.
  const [near, far] = [LANE - AISLE / 2, LANE + AISLE / 2];
  const end = HALF - 1;
  p.pad(-WAY / 2, WAY / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-end, end, near, far, SURFACE.asphalt, ASPHALT);
  p.drive(0, WAY, [0, 0, 0, LANE, -end + 1, LANE, end - 1, LANE, 0, LANE], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[near - BAY / 2, -1], [far + BAY / 2, 1]] as const) {
    for (const s of [-1, 1]) {
      const [a0, a1] = [WAY / 2 + 1, end];
      p.pad(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
      for (let a = a0 + 0.3; a < a1; a += 3) {
        p.pad(s * a - 0.06, s * a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
        // On the day of a match hardly a space is left.
        if (a + 3 < a1 && rng.chance(0.82)) {
          const [key, tint] = parked(rng, 'visit');
          p.put(key, s * (a + 1.5), b, 0, rng.chance(0.7) ? look : -look, tint);
        }
      }
    }
  }

  // The square in front of the gates.
  const back = far + BAY;
  const front = FRONT;
  p.pad(-3.6, 3.6, far, back, SURFACE.paving, PAVING);
  p.pad(-end, end, back, front, SURFACE.paving, PAVING);

  const sport = sportOf(l.seed);
  const ground = GROUNDS[sport];
  FLOORS[sport](p, l, put);
  for (const [k, s] of ground.stands.entries()) put('stand', s, ground.guests.has(k) ? AWAY : HOME, { riders: SEATS });
  for (const [k, s] of ground.shells.entries()) {
    // Walls that meet leave a crack that nobody sees.
    put(ground.shell, s, ground.guests.has(k) ? AWAY : HOME, ground.shell === 'hallwall' ? { sx: 0.996 } : {});
    // The roof lies on the wall, and over those who sit in front of it.
    if (ground.shell === 'hallwall') put('hallroof', { ...s, a: s.a + s.fa * ROOF, b: s.b + s.fb * ROOF }, WHITE, { y: HALL.eaves, on: true });
  }
  for (const { key, ...s } of ground.gear) put(key, s, key === 'padwall' ? 0x2f6f5a : WHITE, key === 'padwall' ? { sx: PIECE } : {});
  for (const s of ground.masts) put('stadiummast', s);
  for (const s of ground.boards) put('matchboard', s, YELLOW);
  for (const s of GATES) put('stadiumgate', s, HOME);

  // Before they go in, people buy something that they will wave or spill.
  const row = back + 1.7;
  for (const s of [-1, 1]) {
    put('ticketbooth', { a: s * 29.6, b: front - 1.2, fa: 0, fb: -1 }, YELLOW);
    p.put('fairstall', s * 21, front - 1.5, 0, -1, s < 0 ? HOME : AWAY);
    p.put('foodtruck', s * 11.5, front - 1.7, 0, -1, s < 0 ? YELLOW : HOME);
    p.put('balloonstand', s * 26, front - 1, 0, -1, s < 0 ? HOME : AWAY);
    p.put('bench', s * 6, front - 0.6, 0, -1);
    p.put('bin', s * 7.7, front - 0.6, 0, -1);
    for (const a of [3, 16, 31]) p.put('lamp', s * a, back + 0.5, 0, 1);
    for (const a of [9.5, 23.5]) p.put('tree', s * a, back + 0.9, 0, 1, rng.pick(LEAVES), rng.range(0.7, 0.8));
    for (const e of [-0.6, 0.5]) p.someone(s * 29.6 + e, front - 3 - Math.abs(e), 0, 1, rng.pick(CLOTHES), { act: e < 0 ? Act.Talk : Act.Chat, day: true });
    for (let k = 0; k < 9; k++) p.linger(s * rng.range(8, 40), rng.range(row, front - 2.8), rng.range(-1, 1), rng.range(-0.4, 1), rng.pick(CLOTHES), { act: rng.pick([Act.Free, Act.Talk, Act.Point, Act.Film]), held: rng.pick(['none', 'balloon', 'none', 'icecream', 'film'] as const), day: k > 3 });
  }
  p.close();
}

