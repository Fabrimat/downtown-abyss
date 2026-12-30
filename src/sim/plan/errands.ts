/**
 * Places that a town has one of and that are laid out as a whole beside a road: petrol station,
 * supermarket, retail park, cinema and market square. Which block gets which, see places.ts.
 */
import { Act } from '../folk';
import { ranks } from './crowds';
import { figure } from './eats';
import { CLOTHES, type Lot } from './fill';
import { SURFACE } from './ground';
import type { Use } from './net';
import { plot, type Plot } from './plot';

const WHITE = 0xffffff;
const CARS = [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a, 0x8c8f99] as const;
const CLOTH = [0xd9574a, 0x3f8f86, 0xf0b63c, 0x2f7fa8, 0x8a5aa8] as const;
const BRANDS = [0x3f8f5a, 0xd9574a, 0x2f7fa8, 0xe0862c] as const;
const ASPHALT = 0x6a6e79;
const PAINT = 0xf3efe2;
const PAVE = 0xd8d0c0;
/** Metres into a car park to the lane between its rows. */
const LANE = 8.6;
/** Width of a space: a car has to get round the corner of its neighbour. */
const BAY = 2.9;
/** Metres to the middle of the two rows. */
const ROWS = [3.1, 14.1] as const;

/** One row of a car park: painted bays `a0` to `a1`, `b` metres in, and cars in some of them. */
function bays(p: Plot, a0: number, a1: number, b: number): void {
  const { rng } = p.lot;
  // Whoever drives in has the lane behind them.
  const into = b < LANE ? -1 : 1;
  const n = Math.floor((a1 - a0) / BAY + 0.01);
  for (let k = 0; k <= n; k++) p.pad(a0 + k * BAY - 0.07, a0 + k * BAY + 0.07, b - 2.3, b + 2.3, SURFACE.asphalt, PAINT, 2);
  const rank = ranks(rng, n);
  for (let k = 0; k < n; k++) {
    const a = a0 + (k + 0.5) * BAY;
    const there = p.car('shop', rank[k]!, rng.chance(0.5) ? 'car' : 'sedan', a, b, rng.chance(0.5) ? 1 : -1, rng.pick(CARS));
    p.stand('space', a, b, 0, into, 4.8, 2, there);
  }
}

/** A car park of one row behind its lane, with a way in from the road. False if there is no room for one. */
export function parking(l: Lot, spaces: number): boolean {
  const half = (spaces * BAY) / 2 + 1.5;
  const p = plot(l, half * 2, 11.6, undefined, [[0, 5.6]]);
  if (!p) return false;
  p.pad(-half, half, 0, 11.6, SURFACE.asphalt, ASPHALT, 0);
  p.drive(0, 5.6, [0, 0, 0, 3.4, 1.4 - half, 3.4, half - 1.4, 3.4]);
  bays(p, 1.5 - half, half - 1.5, 9.1);
  p.close();
  return true;
}

/** Trolleys pushed into one another, and somebody with full bags beside them. */
function trolleys(p: Plot, a: number, b: number, n: number): void {
  const { rng } = p.lot;
  for (let k = 0; k < n; k++) p.under('trolley', a + k * 0.85, b, 0, 1, rng.pick(BRANDS));
  p.under('person', a - 1.1, b - 0.9, 0, 1, rng.pick(CLOTHES), { act: Act.Free, held: 'groceries' });
}

function walkers(p: Plot, n: number, a0: number, a1: number, b: number): void {
  const { rng } = p.lot;
  for (let k = 0; k < n; k++) p.under('person', rng.range(a0, a1), b + rng.range(-1.2, -0.6), rng.chance(0.5) ? 1 : -1, 0, rng.pick(CLOTHES), { act: Act.Use, held: rng.chance(0.6) ? 'groceries' : 'bag', day: k > 0 });
}

function petrol(l: Lot): boolean {
  // Traffic keeps right, so whoever comes along the road reaches the way in first.
  const ways = [[-10.5, 5], [8, 5]] as const;
  // Nobody gets round the corner from a narrow lane.
  const p = plot(l, 28, 17, 'link', ways) ?? plot(l, 28, 17, 'street', ways);
  if (!p) return false;
  const { rng } = l;
  const brand = rng.pick(BRANDS);
  p.pad(-14, 14, 0, 17, SURFACE.asphalt, ASPHALT, 0);
  const aisle = [-10.5, 0, -10.5, 2, 8, 2, 8, 0];
  p.drive(-10.5, 5, aisle, 'in');
  p.drive(8, 5, aisle, 'out');
  p.need(p.put('fuelroof', -4.5, 8.1, 0, -1, brand));
  for (const a of [-9.9, 0.9]) for (const b of [6.5, 9.7]) p.post(a, b);
  for (const a of [-7.8, -4.5, -1.2]) p.under('pump', a, 8.1, 0, -1, brand);
  p.pad(-10, 1, 7.4, 8.8, SURFACE.concrete, PAVE, 1);
  // Behind the pumps somebody fills up. In front of them there is room for those who come along the road.
  p.under(rng.chance(0.5) ? 'car' : 'sedan', -6.2, 11, 1, 0, rng.pick(CARS));
  if (rng.chance(0.6)) p.under('car', -0.9, 11, 1, 0, rng.pick(CARS));
  p.under('person', -4.9, 9.5, -1, 1, rng.pick(CLOTHES), { act: Act.Use, held: 'none' });
  for (const [a, b, at] of [[-5.6, 5.1, -4.5], [2.2, 4.5, -1.2]] as const) {
    p.stand('pump', a, b, 1, 0, 4.8, 2, false, { pump: { at: [at, 8.1], beside: [at + 0.8, 6.8] }, into: [-10.5, 0, -10.5, 2, a, 2], out: [a, 2, 8, 2, 8, 0] });
  }
  p.need(p.put('fuelshop', 8.6, 12.6, 0, -1, brand));
  p.put('priceboard', 12.8, 1.2, 0, -1, brand);
  p.put('bin', 4, 9, 0, -1);
  for (const a of [5.4, 6.3, 7.2]) p.put('barrel', a, 9.2, 0, -1, brand, 1, 0.02);
  walkers(p, 2, 6, 11, 8.6);
  p.close();
  return true;
}

function supermarket(l: Lot): boolean {
  const p = plot(l, 32, 32, undefined, [[0, 6]]);
  if (!p) return false;
  const { rng } = l;
  p.pad(-16, 16, 0, 32, SURFACE.asphalt, ASPHALT, 0);
  const brand = rng.pick(BRANDS);
  p.need(p.put('supermarket', 0, 25, 0, -1, brand));
  // The doors are a little to one side of the middle of the glass front, under their small roof. They have two leaves with a bar in between.
  p.door(1.8, 18.1, 0, 1, 1.1);
  p.put('pylon', 5, 0.45, 0, -1, brand, 1, 0.02);
  p.pad(-11, 11, 16.5, 18.4, SURFACE.concrete, PAVE, 1);
  // In between the first row, then to both sides along all spaces.
  p.drive(0, 6, [0, 0, 0, LANE, -14, LANE, 14, LANE]);
  bays(p, -15.2, -3.6, ROWS[0]);
  bays(p, 3.6, 15.2, ROWS[0]);
  bays(p, -14.5, 0, ROWS[1]);
  bays(p, 0, 14.5, ROWS[1]);
  trolleys(p, 5.5, 17.7, 5);
  trolleys(p, -9.5, 17.7, 3);
  walkers(p, 3, -4, 4, 17.9);
  for (const a of [-15.3, 15.3]) p.put('lamp', a, 7, a < 0 ? 1 : -1, 0, WHITE, 1, 0.02);
  p.put('bin', 12.5, 17.4, 0, -1);
  p.close();
  return true;
}

function retail(l: Lot): boolean {
  const p = plot(l, 50, 38, 'link', [[-7, 6]]);
  if (!p) return false;
  const { rng } = l;
  p.pad(-25, 25, 0, 38, SURFACE.asphalt, ASPHALT, 0);
  const brand = rng.pick(BRANDS);
  p.need(p.put('mall', -6.5, 28.6, 0, -1, brand));
  // Three doors under three canopies. Two of them are a little to one side, to pass beside the trolleys.
  for (const a of [-17.9, -5.6, 5.4]) p.door(a, 19.2, 0, 1, 2.1);
  p.pad(-23.5, 10.5, 17.2, 19.4, SURFACE.concrete, PAVE, 1);
  // A restaurant of its own at the corner of the car park.
  p.put('burgerbar', 16.6, 7, -1, 0, rng.pick(BRANDS));
  figure(l);
  p.put('pylon', -1.7, 0.45, 0, -1, brand, 1, 0.02);
  for (const b of [3, 7.5]) {
    p.put('table', 9.4, b + 0.3, 0, -1, rng.pick(CLOTH), 1, 0.05);
    p.under('person', 8.6, b + 0.3, 1, 0, rng.pick(CLOTHES), { act: Act.Sit });
  }
  p.drive(-7, 6, [-7, 0, -7, LANE, -22.5, LANE, 5.5, LANE]);
  bays(p, -22.2, -10.6, ROWS[0]);
  bays(p, -3.4, 5.3, ROWS[0]);
  bays(p, -21.7, -7.2, ROWS[1]);
  bays(p, -7.2, 4.4, ROWS[1]);
  // Behind the restaurant, where no car gets to.
  p.pad(12, 24, 13.4, 19, SURFACE.grass, 0x8fb56a, 1);
  for (const a of [14, 18, 22]) p.put('tree', a, 16.2, 0, -1, 0x79b052, 1, 0.02);
  trolleys(p, -16.5, 18.3, 6);
  trolleys(p, 1.5, 18.3, 4);
  walkers(p, 5, -15, 6, 18);
  p.put('billboard', 21, 33, 0, -1, rng.pick(BRANDS));
  for (const [a, b] of [[-24.4, 7], [8.6, 14], [24.4, 21]] as const) p.put('lamp', a, b, a < 0 ? 1 : -1, 0, WHITE, 1, 0.02);
  p.close();
  return true;
}

function cinema(l: Lot): boolean {
  const p = plot(l, 17, 16);
  if (!p) return false;
  const { rng } = l;
  p.pad(-8.5, 8.5, 0, 16, SURFACE.paving, PAVE, 0);
  p.pad(-1.6, 1.6, 0, 3, SURFACE.paving, 0xb8324a, 1);
  p.put('cinema', 0, 9.2, 0, -1, rng.pick([0x8c2f45, 0x35404a, 0x5b3a6e, 0x2f5a8a]), 1, 0);
  // The queue for the evening show.
  for (let k = 0; k < 5; k++) p.under('person', -2.6 - k * 0.85, 0.9, 1, 0, rng.pick(CLOTHES), { act: k % 2 ? Act.Use : Act.Free, day: k > 2 });
  p.close();
  return true;
}

/** Rows of stalls under coloured cloth, open towards the street. */
function market(l: Lot): boolean {
  const p = plot(l, 22, 17) ?? plot(l, 17, 13);
  if (!p) return false;
  const { rng } = l;
  const half = p.wide / 2;
  p.pad(-half, half, 0, p.deep, SURFACE.cobble, 0xc7b091, 0);
  const cloth = rng.int(CLOTH.length);
  for (let row = 0, b = 2.6; b < p.deep - 3; row++, b += 5.2) {
    for (let k = 0, a = -half + 2.4; a < half - 2; k++, a += 4) {
      p.put('marketstall', a, b, 0, -1, CLOTH[(cloth + row + k) % CLOTH.length]!);
      if (rng.chance(0.55)) p.under('person', a + rng.range(-1, 1), b - 1.9, 0, 1, rng.pick(CLOTHES), { act: Act.Use, held: rng.chance(0.5) ? 'groceries' : 'bag', day: true });
      if (rng.chance(0.35)) p.under('person', a + rng.range(-0.5, 0.5), b + 1.5, 0, -1, rng.pick(CLOTHES), { act: Act.Rest, held: 'none', day: true });
    }
    for (let a = -half + 4.4; a < half - 3; a += 8) p.put(rng.chance(0.5) ? 'crate' : 'barrel', a, b + 2.3, 0, -1, rng.chance(0.5) ? WHITE : 0x9d6b45, 1, 0.02);
  }
  p.close();
  return true;
}

const ERRANDS: Readonly<Record<Use, (l: Lot) => boolean>> = {
  petrol,
  supermarket,
  // Where the whole park does not fit, a supermarket alone still does.
  retail: (l) => retail(l) || supermarket(l),
  cinema,
  market,
};

export function errand(l: Lot, use: Use): void {
  ERRANDS[use](l);
}
