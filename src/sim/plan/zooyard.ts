/**
 * What stands at a zoo: a car park beside the road, a gate with ticket booths, seven enclosures along an avenue and a
 * path across, each with something in it that its animals like, a glass house full of birds, and a wall around all of
 * that. The place is in zoo.ts.
 * What the animals do once a fence is gone is in `sim/zoo.ts`.
 */
import { cos, sin } from '../../core/exact';
import { TAU } from '../../core/math';
import type { ArchKey } from '../archetypes';
import { Act } from '../folk';
import { CARS_END, LANE_END, layCars } from './carpark';
import type { Item, Lot } from './fill';
import { SURFACE, type Surface } from './ground';
import { Plot } from './plot';
import { siteOf, yawAt, type Site } from './site';
import { ACROSS, AROUND, ASIDE, AVENUE, BEHIND, DEEP, EDGE, FRONT, HALF, HOUSE, INSIDE, PENS, SERVICE_AT, WALL, WAY, fenceOf, type Beast, type Pen, type Spot } from './zoo';

const WHITE = 0xffffff;
const PAVING = 0xe2d3b4;
const GRAVEL = 0xd8c08f;
const LAWN = 0x86bd5c;
const POOL = 0x4fb3c4;
const WOOD = 0xb98556;
const GREEN = 0x3f8f6b;
const YELLOW = 0xf0b63c;
const ROCK = 0xb9ab96;
const BRICK = 0xc07a58;
const PICTURES = [0x5fb0a8, 0xf0b63c, 0xe98a6b, 0x7fb35c] as const;
/** Half of the width of the car park. */
const CARS = 52;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const PALE = [0x9fb84e, 0xb4b552] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const FLOWERS = [0xf2b8c6, 0xf4d35e, 0xe4574c] as const;

/** What each of them lives on, and what it looks like itself. */
const GROUND: Record<Beast, readonly [Surface, number]> = {
  elephant: [SURFACE.loose, 0xd6b27c],
  penguin: [SURFACE.concrete, 0xdfe8ea],
  flamingo: [SURFACE.grass, 0x7fb35c],
  giraffe: [SURFACE.loose, 0xdcc07e],
  lion: [SURFACE.loose, 0xd9b873],
  kangaroo: [SURFACE.loose, 0xcf9566],
  zebra: [SURFACE.grass, 0xa9b85e],
};
const COATS: Record<Beast, readonly number[]> = {
  elephant: [0x9a9da3, 0x8d9097],
  penguin: [WHITE],
  flamingo: [0xf49aa8, 0xf7b0b4, 0xee8a9c],
  giraffe: [0xeec06a, 0xe6b25c],
  lion: [0xdfaa58, 0xd59c4c],
  kangaroo: [0xb9764a, 0xc98a5c],
  zebra: [WHITE],
};
/** Water in an enclosure, from its middle: half of its width and its depth, and where it is. */
const WATERS: Partial<Record<Beast, readonly [ha: number, hb: number, a: number, b: number]>> = {
  elephant: [3.6, 2.6, 6.5, 3.6],
  penguin: [5, 3.4, 0, 2.6],
  flamingo: [5.4, 3.6, 0, 2.4],
};
/** What grows and lies in them: what, where from the middle, its colour and its size. */
const THINGS: Record<Beast, readonly (readonly [ArchKey, number, number, number, number])[]> = {
  elephant: [['bigtree', -9, 5, PALE[0], 0.7], ['rock', -10, -5, ROCK, 1.2], ['trough', 0, 6, WOOD, 1.2]],
  penguin: [['rock', -5.6, -5, 0xe8eef0, 1.3], ['rock', 5.8, -5.4, 0xe8eef0, 1]],
  flamingo: [['bush', -6, 5.8, LEAVES[0], 1.2], ['bush', 6.2, -5.6, LEAVES[1], 1], ['tree', -6, -5.6, LEAVES[1], 0.8]],
  giraffe: [['bigtree', 8.5, 4.8, PALE[1], 0.75], ['bigtree', -9, 4.6, PALE[0], 0.7], ['trough', 0, -6, WOOD, 1]],
  lion: [['rock', 7, 6.4, ROCK, 2], ['rock', 4.2, 7.4, ROCK, 1.5], ['tree', -9, 7, PALE[1], 0.9], ['rock', -9.4, -7, ROCK, 1]],
  kangaroo: [['bush', -5.6, 7.6, PALE[0], 1.2], ['tree', 5.6, 7.2, PALE[1], 0.8], ['rock', 6, -7.4, 0xc98a62, 0.9]],
  zebra: [['tree', 9.4, 7.4, PALE[0], 0.9], ['trough', -2, 8.4, WOOD, 1], ['bush', -9.8, 7.8, PALE[1], 1.2]],
};

export function layZoo(l: Lot, q: Site): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, HALF * 2, DEEP, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put = (key: ArchKey, { a, b, fa, fb }: Spot, tint: number = WHITE, size = 1, more: Partial<Item> = {}): void => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint, size, size, size);
    Object.assign(l.out[l.out.length - 1]!, more);
  };
  p.pad(-HALF, HALF, 0, DEEP, SURFACE.grass, LAWN, 0);
  layCars(p, rng, CARS, WAY, 'leisure', SERVICE_AT);

  // From the cars to the gate, the avenue, and the paths around the enclosures.
  const path = (a0: number, a1: number, b0: number, b1: number, colour = GRAVEL): void => p.pad(a0, a1, b0, b1, colour === PAVING ? SURFACE.paving : SURFACE.loose, colour);
  p.pad(-3.6, 3.6, LANE_END, CARS_END, SURFACE.paving, PAVING);
  // The drive of the keepers goes on through the paving, as far as their gate.
  path(-HALF + 1, SERVICE_AT - 2, CARS_END, FRONT, PAVING);
  path(SERVICE_AT + 2, HALF - 1, CARS_END, FRONT, PAVING);
  p.pad(SERVICE_AT - 2, SERVICE_AT + 2, CARS_END, FRONT + 0.4, SURFACE.asphalt, 0x6a6e78);
  path(-AVENUE, AVENUE, FRONT, BEHIND + 2, PAVING);
  for (const s of [-1, 1]) {
    const across = (a0: number, a1: number, b0: number, b1: number): void => path(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), b0, b1);
    across(AVENUE, AROUND + 1, FRONT + 0.4, INSIDE + 1.6);
    across(AVENUE, AROUND + 1, ACROSS - 3.6, ACROSS + 3.6);
    across(AVENUE, AROUND + 1, BEHIND - 1.6, BEHIND + 2);
    across(AROUND - 1.6, AROUND + 1, INSIDE + 1.6, ACROSS - 3.6);
    across(AROUND - 1.6, AROUND + 1, ACROSS + 3.6, BEHIND - 1.6);
    across(ASIDE - 1.6, ASIDE + 1.6, INSIDE + 1.6, ACROSS - 3.6);
    across(ASIDE - 1.6, ASIDE + 1.6, ACROSS + 3.6, BEHIND - 1.6);
  }

  put('zoogate', { a: 0, b: FRONT, fa: 0, fb: -1 }, GREEN);
  for (const s of [-1, 1]) {
    put('ticketbooth', { a: s * 9.4, b: FRONT - 1.4, fa: 0, fb: -1 }, s < 0 ? YELLOW : GREEN);
    // In front of the pillars, so that the pictures between them can be seen.
    for (const a of [14.2, 22.4, 38.6, 51]) p.put('tree', s * a, FRONT - 1.7, 0, -1, rng.pick(LEAVES), rng.range(0.7, 0.8));
    for (const a of [18.3, 30.5]) p.put('lamp', s * a, FRONT - 1.4, 0, -1);
    for (const a of [26.4, 34.6]) p.put('bush', s * a, FRONT - 1.2, 0, -1, rng.pick(LEAVES), 0.9);
    p.put('bin', s * 12.4, FRONT - 1, 0, -1);
    for (let k = 0; k < 3; k++) p.linger(s * rng.range(7, 22), rng.range(CARS_END + 0.6, FRONT - 3), rng.range(-1, 1), 1, rng.pick(CLOTHES), { act: rng.pick([Act.Free, Act.Talk]), day: true });
  }

  for (const [k, w] of WALL.entries()) {
    const [x, z] = siteOf(q, w.a, w.b);
    l.put(w.key, x, z, yawAt(q, w.fa, w.fb), w.key === 'zoomural' ? PICTURES[k % PICTURES.length]! : w.key === 'zooservice' ? GREEN : BRICK, w.long, 1, 1);
  }
  // Behind the wall something green looks over it, and in front of it at the sides something small grows, each beside a pillar.
  for (const s of [-1, 1]) {
    for (let b = FRONT + 8.2, k = 0; b < BEHIND; b += 7.9, k++) {
      p.put(k % 3 === 2 ? 'poplar' : 'tree', s * (AROUND + 2), b, -s, 0, rng.pick(LEAVES), k % 3 === 2 ? 0.7 : rng.range(0.72, 0.78), 0);
      p.put('bush', s * (EDGE + 0.95), b + 3.9, s, 0, rng.pick(LEAVES), rng.range(0.6, 0.75), 0);
    }
    for (let a = 6.1, k = 0; a < AROUND; a += 8.1, k++) p.put(k % 3 === 1 ? 'bush' : 'tree', s * a, BEHIND + 3.9, 0, -1, rng.pick(LEAVES), rng.range(0.8, 0.95));
  }

  for (const pen of PENS) enclosure(p, pen, put);

  // The glass house, with flowers around it and a bench on either side of its door.
  const [ha, hb] = HOUSE;
  path(ha - 8, ha + 8, hb - 10, hb + 10, PAVING);
  put('birdhouse', { a: ha, b: hb, fa: 0, fb: -1 });
  for (const s of [-1, 1]) {
    p.put('bench', ha + s * 4.4, hb - 8.6, 0, -1);
    for (const b of [-6, -2, 2, 6]) p.put('flowers', ha + s * 7.2, hb + b, s, 0, rng.pick(FLOWERS));
  }

  // Along the avenue and where the paths meet: lamps, benches, something to eat, and a statue of the one that got away.
  for (const b of [29, 39, 54, 66]) for (const s of [-1, 1]) p.put(b % 2 ? 'lamp' : 'bench', s * (AVENUE - 0.8), b, -s, 0);
  p.put('icekiosk', -9, ACROSS + 2.2, 0, -1, YELLOW);
  p.put('kiosk', 11, ACROSS + 2.2, 0, -1, GREEN);
  p.put('balloonstand', 16, ACROSS + 2, 0, -1, 0xe4574c);
  p.put('foodtruck', -33, ACROSS + 2, 0, -1, YELLOW);
  p.put('zoosign', 5.6, ACROSS - 2.6, -1, -1, GREEN);
  p.put('statue', 0, BEHIND + 3.6, 0, -1);
  for (const a of [-42, -16, 30, 42]) p.put('bench', a, ACROSS + 2.8, 0, -1);
  // Each with a clear way to the avenue, see call() in sim/zoo.ts.
  for (const [a, b] of [[-3.4, 32], [3.2, 57], [28, ACROSS - 2], [-20, ACROSS - 2.2], [-37, INSIDE], [37, INSIDE], [-38, ACROSS - 2.2], [15, ACROSS - 2.4], [-3, 67], [40, ACROSS - 2.4]] as const) p.someone(a, b, -Math.sign(a), 0.4, GREEN, { role: 'zookeeper', act: Act.Free, held: 'none' });
  for (let k = 0; k < 16; k++) {
    const s = k % 2 ? 1 : -1;
    const along = k % 4 < 2;
    const [a, b] = along ? [s * rng.range(1.8, 3.6), rng.range(FRONT + 3, BEHIND - 4)] : [s * rng.range(7, 46), ACROSS - rng.range(0.4, 2.9)];
    p.linger(a, b, along ? s : rng.range(-0.4, 0.4), along ? rng.range(-0.3, 0.3) : -1, rng.pick(CLOTHES), { act: rng.pick([Act.Free, Act.Point, Act.Film, Act.Talk]), held: rng.pick(['none', 'balloon', 'icecream', 'none'] as const), day: k > 2 });
  }
  p.close();
}

function enclosure(p: Plot, pen: Pen, put: (key: ArchKey, s: Spot, tint?: number, size?: number, more?: Partial<Item>) => void): void {
  const { lot: l } = p;
  const { rng } = l;
  const { beast, a0, a1, b0, b1 } = pen;
  const [ma, mb] = [(a0 + a1) / 2, (b0 + b1) / 2];
  p.pad(a0, a1, b0, b1, ...GROUND[beast]);
  const pool = WATERS[beast];
  if (pool) {
    const [ha, hb, a, b] = pool;
    const n = 12;
    const ring = (k: number, r: number): [number, number] => p.at(ma + a + cos((k / n) * TAU) * ha * r, mb + b + sin((k / n) * TAU) * hb * r);
    l.pads.push({ layer: 2, pts: Array.from({ length: n }, (_, k) => ring(k, 1)).flat(), surface: SURFACE.concrete, colour: POOL });
    // The rim lies around the water and not below it: two things in one layer must not share a place.
    for (let k = 0; k < n; k++) l.pads.push({ layer: 2, pts: [...ring(k, 1), ...ring(k, 1.12), ...ring(k + 1, 1.12), ...ring(k + 1, 1)], surface: SURFACE.concrete, colour: ROCK });
  }
  for (const s of fenceOf(pen)) put('zoofence', s, WOOD);
  put('zoosign', { a: a0 + 1.2 < 0 ? a1 - 1.2 : a0 + 1.2, b: b0 - 0.5, fa: 0, fb: -1 }, GREEN);
  for (const [key, a, b, tint, size] of THINGS[beast]) put(key, { a: ma + a, b: mb + b, fa: 0, fb: -1 }, tint, size);
  // One place for each, in rows, so that nobody stands in anybody else.
  const cols = Math.ceil(Math.sqrt((pen.n * (a1 - a0)) / (b1 - b0)));
  const rows = Math.ceil(pen.n / cols);
  for (let k = 0; k < pen.n; k++) {
    const a = ma + ((k % cols) - (cols - 1) / 2) * ((a1 - a0 - 6) / cols) + rng.range(-0.4, 0.4);
    const b = mb - 1.6 + (Math.floor(k / cols) - (rows - 1) / 2) * ((b1 - b0 - 8) / rows) + rng.range(-0.4, 0.4);
    // The last one of a family is still small.
    const size = k === pen.n - 1 && beast !== 'penguin' && beast !== 'flamingo' ? 0.6 : rng.range(0.94, 1.06);
    const turn = rng.range(0, TAU);
    // How far it may go is known once everything else stands, see settle() in farm.ts.
    put(beast, { a, b, fa: cos(turn), fb: sin(turn) }, rng.pick(COATS[beast]), size, { roam: 0 });
    l.fenced.add(l.out.at(-1)!);
    // It moves about, so it takes no place.
    l.boxes.pop();
  }
}
