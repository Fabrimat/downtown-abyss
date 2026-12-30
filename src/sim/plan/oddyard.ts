/** What stands at the odd places of a town, see oddities.ts: the thing itself, whoever looks at it, and a way to it. */
import { ARCH, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act } from '../folk';
import { ranks } from './crowds';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { BALL, CLOCK, DISH, GNOME, GNOMES, HOUSE, PAN, SECOND, SIZES, STONE_ROW, TINY, type Odd } from './oddities';
import { Plot } from './plot';
import { siteOf, yawAt } from './site';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVE = 0xd8d0c0;
const GRAVEL = 0xcdbb96;
const TURF = 0x93b866;
export const WOOL = 0xd9484f;
/** The board at the way in: gold for the largest, silver for all others. */
const GOLD = 0xf0b63c;
const SILVER = 0xc3cad3;
const TIMBER = 0x9a5b3c;
const GREENS = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const CLOTH = [0xd9574a, 0x3f8f86, 0xf0b63c, 0x2f7fa8, 0x8a5aa8] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const PETALS = [0xf2b8c6, 0xf4d35e] as const;

/** The lane of the car park, the middle of the row behind it, how long the cars stand, and how wide a space is. */
const LANE = 5.2;
const ROW = 10.8;
const BAY = 4.8;
const SPACE = 2.9;
/** Where the first space begins, to the left of the way in. */
const FIRST = -3.6;

type Put = (key: ArchKey, a: number, b: number, fa: number, fb: number, tint?: number, more?: Partial<Item>) => Item;

/** A lane to the left of the way in, with spaces on one side of it. */
function parking(p: Plot, way: number, spaces: number): void {
  const { rng } = p.lot;
  const end = FIRST - spaces * SPACE;
  const near = ROW - BAY / 2;
  p.pad(-way / 2, way / 2, 0, 2.2, SURFACE.asphalt, ASPHALT);
  p.pad(end, 4.6, 2.2, near, SURFACE.asphalt, ASPHALT);
  p.pad(end, FIRST, near, ROW + BAY / 2, SURFACE.asphalt, ASPHALT);
  p.drive(0, way, [0, 0, 0, LANE, end + 1, LANE, 3.4, LANE]);
  for (let k = 0; k <= spaces; k++) p.pad(end + k * SPACE - 0.06, end + k * SPACE + 0.06, near + 0.3, ROW + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
  const rank = ranks(rng, spaces);
  for (let k = 0; k < spaces; k++) {
    const a = end + (k + 0.5) * SPACE;
    const [drawn, colour] = parked(rng, 'visit');
    // Anything larger would stand in the way of whoever turns into the next space.
    const [key, tint] = ARCH[drawn].w > 1.9 || ARCH[drawn].d > 4.6 ? (['sedan', paint(rng, 'sedan')] as const) : ([drawn, colour] as const);
    const there = p.car('leisure', rank[k]!, key, a, ROW, rng.chance(0.7) ? 1 : -1, tint);
    p.stand('space', a, ROW, 0, 1, BAY, 2, there);
  }
}

/** Those who take pictures of what stands at (a, b), or point at it. Some of them only by day. */
function tourists(p: Plot, a: number, b: number, at: readonly (readonly [number, number])[]): void {
  const { rng } = p.lot;
  at.forEach(([u, v], k) => {
    const points = k % 3 === 2;
    p.linger(u, v, a - u, b - v, rng.pick(CLOTHES), { role: 'tourist', act: points ? Act.Point : Act.Film, held: points ? 'none' : k % 2 ? 'film' : 'camera', day: k > 1 });
  });
}

/** The largest ball of wool in the world, under a roof of its own. */
function wool(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = BALL;
  parking(p, SIZES.wool.way, 6);
  // From the cars to the opening in the fence, and once around the ball.
  p.pad(-21, a - 6, ROW + BAY / 2 + 0.3, 16.8, SURFACE.loose, GRAVEL);
  p.pad(a - 6, a + 6, b - 6, b + 6, SURFACE.loose, GRAVEL);
  const size = q.first ? 1 : SECOND;
  p.need(put('woolball', a, b, 0, -1, WOOL, { sx: size, sy: size, sz: size }));
  put('woolroof', a, b, 0, -1, TIMBER);
  // The two share their ground.
  p.lot.boxes.pop();
  const step = ARCH.fence.w + 0.05;
  for (const k of [-1, 0, 1]) {
    for (const s of [-1, 1]) put('fence', a + k * step, b + s * 6.3, 0, s);
    put('fence', a + 6.3, b + k * step, 1, 0);
    if (k !== 0) put('fence', a - 6.3, b + k * step, -1, 0);
  }
  put('prideboard', 6.4, 5.6, -0.4, -1, q.first ? GOLD : SILVER);
  p.put('marketstall', -4.4, 20.4, 0, -1, WOOL);
  for (const [u, v] of [[-7.2, 20.2], [-7.6, 21.4], [-6.6, 21.6]] as const) p.put('boxes', u, v, rng.range(-1, 1), 1, rng.pick(CLOTH));
  p.someone(-4.4, 21.7, 0, -1, rng.pick(CLOTHES), { act: Act.Rest });
  p.someone(-5, 18.4, 0, 1, rng.pick(CLOTHES), { act: Act.Use, held: 'bag', day: true });
  for (const u of [-13, 1.6]) p.put('bench', u, 18.6, 0, -1);
  p.put('bin', 3.4, 18.4, 0, -1);
  for (const [u, v] of [[-18, 21.4], [-10, 25.4], [2, 26.4], [21.6, 25.6], [11, 26.6]] as const) p.put('tree', u, v, 0, 1, rng.pick(GREENS), rng.range(0.85, 1.1));
  for (const [u, v] of [[-3, 14.6], [5.6, 22.6], [-22.6, 14.4]] as const) p.put('lamp', u, v, 0, -1);
  for (const u of [10, 20]) p.put('flowers', u, 6.6, 0, -1, rng.pick(PETALS));
  tourists(p, a, b, [[6.6, 15.6], [6.9, 13.4], [6.2, 17.6], [4.9, 14.6], [9.2, 11.2], [9.1, 19.7]]);
}

/** A cuckoo clock as large as a house. */
function cuckoo(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = CLOCK;
  parking(p, SIZES.cuckoo.way, 3);
  p.pad(FIRST, 14.4, ROW - BAY / 2, b - 3.4, SURFACE.cobble, PAVE);
  p.pad(-14.4, -0.4, ROW + BAY / 2 + 0.3, 22.4, SURFACE.cobble, PAVE);
  p.need(put('cuckoohouse', a, b, 0, -1, TIMBER));
  put('prideboard', 12.2, 4.6, -0.4, -1, q.first ? GOLD : SILVER);
  p.put('marketstall', -8.4, 18.6, 0, -1, CLOTH[1]);
  p.someone(-8.4, 19.9, 0, -1, rng.pick(CLOTHES), { act: Act.Rest });
  p.someone(-7.8, 16.7, 0, 1, rng.pick(CLOTHES), { act: Act.Use, held: 'bag', day: true });
  p.put('bench', -2.8, 17.8, 1, -0.4);
  p.put('bin', -2.6, 19.8, 0, -1);
  for (const [u, v] of [[-12.8, 21.4], [-2.8, 22.4], [13.2, 21.8]] as const) p.put('tree', u, v, 0, 1, rng.pick(GREENS), rng.range(0.8, 0.95));
  p.put('lamp', -2.4, 14.6, 0, -1);
  for (const u of [1.6, 11.2]) p.put('flowers', u, b - 4.8, 0, -1, rng.pick(PETALS));
  tourists(p, a, b, [[4, 9.6], [6.6, 8.9], [8.4, 9.9], [2.2, 9.4], [9.8, 8.8]]);
}

/** Nobody has ever dared to push the first one. */
function dominoes(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const { half, deep } = SIZES.domino;
  p.pad(-half, half, 0, deep, SURFACE.cobble, PAVE, 0);
  p.round(-1.5, 14.5, 12.4, SURFACE.paving, 0xe9dfc9);
  for (const s of STONE_ROW) put('domino', s.a, s.b, s.fa, s.fb, WHITE, { sx: s.size, sy: s.size, sz: s.size });
  // What keeps everybody away from the first one.
  for (const a of [1.4, 5.2]) put('railing', a, 3.2, 0, -1);
  put('prideboard', -4, 2, 0, -1, q.first ? GOLD : SILVER);
  p.put('marketstall', 13.4, 22.6, -1, -0.3, GOLD);
  p.someone(14.6, 22.9, -1, 0, rng.pick(CLOTHES), { act: Act.Rest });
  for (const [u, v, fa] of [[-14.6, 5, 1], [14.8, 9, -1], [14.8, 14, -1]] as const) p.put('bench', u, v, fa, 0);
  for (const [u, v] of [[-15, 1.8], [15.2, 2], [15, 26.2], [4, 26.4]] as const) p.put('tree', u, v, 0, 1, rng.pick(GREENS), 0.85);
  for (const u of [-10.6, 11]) p.put('lamp', u, 2, 0, 1);
  // Where the last one comes down there is a table with a cake for the jubilee.
  p.put('table', -13.4, 18.4, 0, 1, rng.pick(CLOTH));
  p.put('planter', -15, 14.4, 1, 0, rng.pick(GREENS));
  tourists(p, STONE_ROW[0]!.a, STONE_ROW[0]!.b, [[2.6, 1.9], [4.4, 1.6], [6.4, 1.9], [0.2, 2], [9.4, 3.6], [12.4, 11.4]]);
}

/** What these have in common: the car park, ground to walk on around the thing itself, its board, and trees behind it. */
function beside(p: Plot, q: Odd, put: Put, [a, b]: readonly [number, number], r: number): void {
  const { rng } = p.lot;
  parking(p, SIZES[q.kind].way, 3);
  p.round(a, b, r, SURFACE.loose, GRAVEL);
  p.pad(FIRST, a + 1, ROW - BAY / 2, ROW + 0.6, SURFACE.loose, GRAVEL);
  if (b - r * 0.9 > ROW + 0.6) p.pad(a - 1, a + 1, ROW + 0.6, b - r * 0.9, SURFACE.loose, GRAVEL);
  put('prideboard', 12.6, 4.4, -0.4, -1, q.first ? GOLD : SILVER);
  for (const [u, v] of [[-13.6, 22], [-8.4, 22.4], [14, 23]] as const) p.put('tree', u, v, 0, 1, rng.pick(GREENS), rng.range(0.8, 0.95));
  p.put('lamp', -2.6, 14.8, 0, -1);
  p.put('lamp', 14.6, 8.6, -1, 0);
}

/** Once a year the whole town is asked to breakfast. */
function pan(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = PAN;
  beside(p, q, put, [a + DISH, b], 5.2);
  p.need(put('frypan', a, b, -1, 0));
  put('pancake', a + DISH, b, 0, -1);
  // It lies in the pan, and goes where that goes.
  Object.assign(p.lot.out[p.lot.out.length - 1]!, { y: 1.05, on: true });
  p.lot.boxes.pop();
  p.put('table', -4.6, 18.6, 0, 1, CLOTH[0]);
  p.put('table', -8, 18.8, 0, 1, CLOTH[2]);
  p.put('marketstall', -11.8, 17.8, 1, -0.6, GOLD);
  p.someone(-12.8, 18.6, 1, -0.6, rng.pick(CLOTHES), { act: Act.Rest });
  for (const u of [9.4, 11.6]) p.put('flowers', u, 6.4, 0, -1, rng.pick(PETALS));
  tourists(p, a + DISH, b, [[8, 11.4], [10.4, 11], [5.4, 11.2], [12.8, 11.8], [-1.6, 18.4], [1.6, 21.6]]);
}

/** The tallest garden gnome, and everybody who looks up to him. */
function gnomes(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = GNOME;
  beside(p, q, put, [a, b], 3.4);
  p.need(put('tallgnome', a, b, 0, -1));
  for (const [u, v] of GNOMES) put('gnome', u, v, 0, -1, rng.pick(CLOTH));
  for (const [u, v] of [[-4.6, 17.4], [-8, 17.4]] as const) p.put('bench', u, v, 1, -0.2);
  for (const u of [-11.4, -8.8]) p.put('flowers', u, 19.8, 0, -1, rng.pick(PETALS));
  p.put('bin', -1.4, 18.4, 0, -1);
  tourists(p, a, b, [[5.6, 7.6], [8, 7.2], [10.6, 7.8], [0.6, 11.6], [-1.4, 13]]);
}

/** Whoever built it held the drawing the wrong way round. */
function topsy(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = HOUSE;
  beside(p, q, put, [a, b], 6.4);
  p.need(put('topsyhouse', a, b, 0, -1, rng.pick(CLOTH)));
  p.put('marketstall', -8.4, 18.4, 0, -1, CLOTH[1]);
  p.someone(-8.4, 19.7, 0, -1, rng.pick(CLOTHES), { act: Act.Rest });
  p.someone(-7.8, 16.5, 0, 1, rng.pick(CLOTHES), { act: Act.Use, held: 'bag', day: true });
  p.put('bench', -2.6, 18, 1, -0.2);
  tourists(p, a, b, [[4.4, 9.6], [6.6, 9.1], [9, 9.4], [11.4, 10], [-0.6, 12.4]]);
}

/** One room, one exhibit, and a queue. */
function tiny(p: Plot, q: Odd, put: Put): void {
  const { rng } = p.lot;
  const [a, b] = TINY;
  beside(p, q, put, [a, b], 3);
  p.need(put('tinymuseum', a, b, 0, -1));
  p.pad(a - 0.7, a + 0.7, 8.6, b - 1.4, SURFACE.paving, 0xb8434a, 2);
  for (const v of [10.1, 13.75]) for (const s of [-1, 1]) put('railing', a + s * 1.3, v, s, 0);
  for (const s of [-1, 1]) p.put('planter', a + s * 2.6, b - 0.4, 0, -1, rng.pick(GREENS));
  p.put('kiosk', -8.4, 18.6, 0, -1, CLOTH[0]);
  p.put('bench', -2.6, 18.4, 1, -0.2);
  // Whoever is next, one behind the other.
  for (let k = 0; k < 6; k++) p.linger(a, 14.4 - k * 1.1, 0, 1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Free, day: k > 2 });
  tourists(p, a, b, [[3.8, 12.6], [12.6, 12.8], [4.4, 14.8]]);
}

const LAY = { wool, cuckoo, domino: dominoes, pan, gnome: gnomes, topsy, tiny } as const;

export function layOdd(l: Lot, q: Odd): void {
  const ahead = q.side > 0;
  const { half, deep } = SIZES[q.kind];
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, half * 2, deep, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  if (q.kind !== 'domino') p.pad(-half, half, 0, deep, SURFACE.grass, TURF, 0);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  LAY[q.kind](p, q, (key, a, b, fa, fb, tint = WHITE, more = {}) => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint, more.sx, more.sy, more.sz);
    return l.out[l.out.length - 1]!;
  });
  p.close();
}
