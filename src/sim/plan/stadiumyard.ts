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
import { AWAY, BASE, BASES, BEND, CLAY_OUT, DEEP, FENCE, FIELD, FINISH, GATES, GRASS, GROUNDS, HALF, HALL, HOME, HOME_BASE, MID, OUTSIDE, PIECE, PIT, R2, RINK, SECTOR, THROWER, TRACK, WALL, WAY, beside, sportOf, type Sport, type Spot, type Stadium } from './stadium';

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

/** The ground of each sport, with its lines, and what only that one has. */
const FLOORS: Readonly<Record<Sport, (p: Plot, l: Lot, put: Put) => void>> = {
  football: (p, l, put) => {
    // The ground under the stands and in the corners, and the grass in the middle, mown in stripes.
    const [ga, gb] = GRASS;
    const [wide, rear] = [ga + SECTOR[1] + WALL, MID + gb + SECTOR[1] + WALL];
    p.pad(-wide, wide, FRONT, MID - gb, SURFACE.concrete, CONCRETE);
    p.pad(-wide, wide, MID + gb, rear, SURFACE.concrete, CONCRETE);
    for (const s of [-1, 1]) p.pad(Math.min(s * ga, s * wide), Math.max(s * ga, s * wide), MID - gb, MID + gb, SURFACE.concrete, CONCRETE);
    for (let k = 0; k < 8; k++) p.pad(-ga + k * 8, -ga + (k + 1) * 8, MID - gb, MID + gb, SURFACE.turf, MOWN[k % 2]!);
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
        p.pad(-half, half, MID + s * r - 0.05, MID + s * r + 0.05, SURFACE.concrete, LINE, 2);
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
    enclose(put, steps(25.2, 77.2), false, [34.2, 38.2]);
  },

  baseball: (p, l, put) => {
    const home: [number, number] = [0, HOME_BASE];
    const [left, right] = [-TAU * 0.375, -TAU * 0.125];
    // The clay of the diamond, the grass behind it in two shades, and clay again in front of the fence, so that one feels it coming.
    ring(p, l, home, 0, CLAY_OUT, left, right, 12, SURFACE.concrete, CLAY);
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
          put('rinkboard', { a: s * (ra - BEND + Math.sin(t) * (BEND + 0.12)), b: MID + e * (rb - BEND + Math.cos(t) * (BEND + 0.12)), fa: -s * Math.sin(t), fb: -e * Math.cos(t) }, WHITE, { sx: 0.68 });
        }
      }
      for (let k = 0; k < 8; k++) put('rinkboard', { a: (k - 3.5) * ((ra - BEND) / 4), b: MID + s * (rb + 0.12), fa: 0, fb: -s }, WHITE, { sx: (ra - BEND) / 16 });
      for (let k = -1; k <= 1; k++) put('rinkboard', { a: s * (ra + 0.12), b: MID + (k * (rb - BEND) * 2) / 3, fa: -s, fb: 0 }, WHITE, { sx: (rb - BEND) / 6 });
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
    put(ground.shell, s, ground.guests.has(k) ? AWAY : HOME);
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

