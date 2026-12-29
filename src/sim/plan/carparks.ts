/**
 * Small car parks between the houses, beside squares and at parks: 6 to 11 spaces, one way in from the road, a sign
 * with a P, and some trees or a lamp. They take a corner of a block and never all of it. Next to a few of the squares
 * and beaches there is a bay for a coach as well, along the road, with a way in and a way out of its own.
 */
import { Rng, hash } from '../../core/rng';
import type { ArchKey } from '../archetypes';
import { ranks, type Crowd } from './crowds';
import type { Area } from './face';
import type { Lot } from './fill';
import { SURFACE, type Surface } from './ground';
import { plot, type Plot } from './plot';
import { railed } from './tracks';

const CARS = [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a, 0x8c8f99] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const WHITE = 0xffffff;

interface Look {
  /** Part of the blocks with one, where houses stand. */
  share: number;
  /** Who parks there. */
  when: Crowd;
  surface: Surface;
  colour: number;
  paint: number;
}

const ASPHALT = { surface: SURFACE.asphalt, colour: 0x6f737d, paint: 0xf3efe2 } as const;
const GRAVEL = { surface: SURFACE.loose, colour: 0xc4b695, paint: 0xf6f0de } as const;
const COBBLES = { surface: SURFACE.cobble, colour: 0xa99a84, paint: 0xf1e9d6 } as const;

/** Where they are, and what they are made of. */
const LOOKS: Readonly<Partial<Record<Area, Look>>> = {
  oldtown: { share: 0.1, when: 'dine', ...COBBLES },
  food: { share: 0.35, when: 'dine', ...COBBLES },
  downtown: { share: 0.2, when: 'work', ...ASPHALT },
  suburbs: { share: 0.12, when: 'home', ...ASPHALT },
  industrial: { share: 0.25, when: 'work', ...ASPHALT },
  village: { share: 0.18, when: 'home', ...GRAVEL },
  park: { share: 0.55, when: 'leisure', ...GRAVEL },
  beach: { share: 0.6, when: 'leisure', surface: SURFACE.loose, colour: 0xcdb98c, paint: 0xf6f0de },
};

/** Part of the squares with a car park: there no house has to make room for it. */
const SQUARES = 0.6;
/** Part of the squares of the old town and of the beaches that try to have a bay for a coach. Few of them have a road that is long and straight enough: it is about one in twenty in the end. */
const COACHES = 0.25;
/** Part of the car parks with two rows, where many people come together. */
const DEEP: Readonly<Partial<Record<Area, number>>> = { downtown: 0.3, industrial: 0.3, food: 0.45, beach: 0.3 };
/** Width of a space, and metres of ground beside the last one of a row. */
const BAY = 2.9;
const EDGE = 1.5;
/** Width of the way in. */
const WIDE = 5.6;

/** May a block of this kind have one? */
export const parks = (area: Area): boolean => LOOKS[area] !== undefined;

/**
 * Lays one out, if the block is one of those that have it and there is room at a road. Its luck comes from the place,
 * so that blocks without one stay as they are.
 */
export function carpark(l: Lot, square = false): void {
  const look = LOOKS[l.area];
  if (!look || l.block.use) return;
  const { id } = l.block;
  const rng = new Rng(hash(l.seed, id % 4294967296, Math.floor(id / 4294967296), 790));
  const [luck, coach, large] = [rng.next(), rng.next(), rng.next() < (DEEP[l.area] ?? 0)];
  if (((square && l.area === 'oldtown') || l.area === 'beach') && coach < COACHES) bay(l, look);
  if (luck >= (square ? SQUARES : look.share)) return;
  if (large && deep(l, look, rng)) return;
  const n = 6 + rng.int(2);
  for (let k = n; k >= 6; k--) if (single(l, look, rng, k)) return;
}

/** One row of spaces behind the lane. */
function single(l: Lot, look: Look, rng: Rng, n: number): boolean {
  const half = (n * BAY) / 2 + EDGE;
  const p = plot(l, half * 2, 11.6, undefined, [[0, WIDE]]);
  if (!p) return false;
  begin(p, look);
  p.drive(0, WIDE, [0, 0, 0, 3.4, -half + 1.4, 3.4, half - 1.4, 3.4], 'both', look);
  row(p, look, rng, -half + EDGE, n, 9.1, 1);
  finish(p, rng);
  return true;
}

/** Two rows with the lane between them. */
function deep(l: Lot, look: Look, rng: Rng): boolean {
  const half = 3.5 * BAY + EDGE;
  const p = plot(l, half * 2, 16.6, undefined, [[0, WIDE]]);
  if (!p) return false;
  begin(p, look);
  p.drive(0, WIDE, [0, 0, 0, 8.6, -half + 1.4, 8.6, half - 1.4, 8.6], 'both', look);
  row(p, look, rng, -3.6 - 2 * BAY, 2, 3.1, -1);
  row(p, look, rng, 3.6, 2, 3.1, -1);
  row(p, look, rng, -half + EDGE, 7, 14.1, 1);
  finish(p, rng);
  return true;
}

function begin(p: Plot, look: Look): void {
  p.pad(-p.wide / 2, p.wide / 2, 0, p.deep, look.surface, look.colour);
}

/** Painted spaces from `a0` on, `b` metres in. Whoever drives in looks along `into`. */
function row(p: Plot, look: Look, rng: Rng, a0: number, n: number, b: number, into: 1 | -1): void {
  for (let k = 0; k <= n; k++) p.pad(a0 + k * BAY - 0.07, a0 + k * BAY + 0.07, b - 2.3, b + 2.3, look.surface, look.paint, 2);
  const rank = ranks(rng, n);
  for (let k = 0; k < n; k++) {
    const a = a0 + (k + 0.5) * BAY;
    const there = p.car(look.when, rank[k]!, rng.chance(0.5) ? 'car' : 'sedan', a, b, rng.chance(0.5) ? 1 : -1, rng.pick(CARS));
    p.stand('space', a, b, 0, into, 4.8, 2, there);
  }
}

/** The sign at the way in, and what stands in the corners. */
function finish(p: Plot, rng: Rng): void {
  const a = p.wide / 2 - 0.6;
  p.put('parksign', WIDE / 2 + 2, 0.3, 0, -1, WHITE, 1, 0.02);
  const plant: ArchKey = p.lot.area === 'downtown' ? 'planter' : 'tree';
  p.put(plant, -a, p.deep - 0.8, 0, -1, rng.pick(LEAVES), 1, 0.02);
  const lamp = rng.chance(0.5);
  p.put(lamp ? 'lamp' : plant, a, p.deep - 0.8, 0, -1, lamp ? WHITE : rng.pick(LEAVES), 1, 0.02);
  p.close();
}

/** A place for a coach beside the road, which drives in at one end and out at the other. Its nose swings out far over the ground behind the bay. */
function bay(l: Lot, look: Look): void {
  // It needs more room to swing in than to leave, so its place is not in the middle.
  const [at, wide, a] = [8.25, 10.8, 2.25];
  // Not where trams run: the lane is further away there, and at the end of the tracks a coach would swing out into the buffers.
  const p = plot(l, 30, 8.8, undefined, [[-at, wide], [at, wide]], 0.4, (line) => !railed(line));
  if (!p) return;
  begin(p, look);
  // Traffic keeps right, so whoever comes along the road reaches the way in first.
  const aisle = [-at, 0, -at, 2.9, at, 2.9, at, 0];
  p.drive(-at, wide, aisle, 'in', look);
  p.drive(at, wide, aisle, 'out', look);
  for (const b of [1.25, 4.55]) p.pad(a - 6.5, a + 6.5, b - 0.07, b + 0.07, look.surface, look.paint, 2);
  for (const e of [a - 6.5, a + 6.5]) p.pad(e - 0.07, e + 0.07, 1.25, 4.55, look.surface, look.paint, 2);
  p.stand('coach', a, 2.9, 1, 0, 13, 3.2, false, { into: [-at, 0, -at, 2.9, a, 2.9], out: [a, 2.9, at, 2.9, at, 0] });
  p.put('parksign', 0, 0.3, 0, -1, WHITE, 1, 0.02);
  p.close();
}
