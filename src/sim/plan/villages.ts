/**
 * Villages with a character of their own: one behind old walls, one below the mountains, and one
 * that keeps Christmas, as long as it lasts. A whole village is of one kind, also where four faces
 * meet in it. Pure: always the same for the same plan.
 */
import { cos, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import type { ArchKey } from '../archetypes';
import { Act } from '../folk';
import { wall } from './civic';
import type { Area } from './face';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import type { Macro } from './macro';
import type { Block } from './net';
import { ROUND, largest, type Plot } from './plot';
import { centroid, type Pts } from './shape';

export const VILLAGES = ['walled', 'alpine', 'yule'] as const;
export type Village = (typeof VILLAGES)[number];

const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const PINES = [0x3e7a5a, 0x4a8a5e, 0x356b57] as const;
const PETALS = [0xf2b8c6, 0xf4d35e, 0xffffff] as const;
const COBBLE = 0xcbb692;
/** Where everybody walks, the snow is gone and the stone is wet. */
const TRODDEN = 0xa39884;
const WHITE = 0xffffff;

/** Shares of the villages that are walled, and that keep Christmas. Near a mountain most are alpine. */
const WALLED = 0.3;
const YULE = 0.14;
const ALPINE = 0.75;

/** What kind of village grows around a site, or null for an ordinary one. */
function kindOf(macro: Macro, a: number, b: number): Village | null {
  const roll = hash01(macro.seed, a, b, 690);
  if (roll < YULE) return 'yule';
  // The four faces that meet at the site.
  for (const [i, j] of [[a, b], [a - 1, b], [a, b - 1], [a - 1, b - 1]] as const) if (macro.massif(i, j)) return hash01(macro.seed, a, b, 691) < ALPINE ? 'alpine' : null;
  return roll < YULE + WALLED ? 'walled' : null;
}

/** Gives the blocks of the villages in a face their kind. Outside of Christmas its village is one like all the others, with its square in the same place. */
export function dressUp(macro: Macro, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>, christmas: boolean): void {
  for (const b of blocks) {
    // At the water they stay as they are: the shore has its own plans there. So does a market square.
    if (area.get(b.id) !== 'village' || taken.has(b) || b.use || b.ring.some((s) => s.line.kind === 'shore')) continue;
    const [x, z] = centroid(b.pts);
    const kind = kindOf(macro, ...macro.nearest(x, z));
    if (kind === 'yule') b.festive = true;
    if (kind && (kind !== 'yule' || christmas)) area.set(b.id, kind);
  }
}

type Home = [key: ArchKey, sx: number, sy: number, sz: number, tint: number];

/** The houses along the streets of a village. */
export function home(l: Lot): Home {
  const { rng } = l;
  const tint = rng.pick(l.walls);
  const s = rng.range(0.92, 1.06);
  if (rng.chance(0.14)) return ['cornershop', 0.95, rng.range(0.8, 0.95), 0.9, tint];
  return [l.area === 'alpine' ? 'chalet' : l.area === 'yule' ? 'gingerhouse' : 'timberhouse', s, rng.range(0.92, 1.06), s, tint];
}

/** The middle of a village, in those blocks that have room for one. Comes before the houses. */
export function square(l: Lot): void {
  if (l.area === 'walled') castle(l);
  else if (l.area === 'alpine') green(l);
  else if (l.heart !== 'fair') corner(l);
  else if (l.area === 'yule') market(l);
  else plaza(l);
}

/** Whatever stands between the houses. */
export function gardens(l: Lot): void {
  const { rng } = l;
  const n = l.block.area / 1000;
  if (l.area === 'walled') {
    l.scatter('well', rng.int(2), [WHITE]);
    l.scatter('pretzelcart', 1, [0xd9574a, 0x3f8f86]);
    l.scatter('barrel', 2 + rng.int(4), [0x9d6b45]);
    l.scatter('bigtree', Math.round(0.7 * n), LEAVES, 0.7, 0.95);
    l.scatter('tree', Math.round(3 * n), LEAVES, 0.8, 1.15);
    l.scatter('table', rng.int(4), [0xd9574a, 0xf0b63c]);
  } else if (l.area === 'alpine') {
    l.scatter('woodpile', 1 + Math.round(1.6 * n), [WHITE]);
    l.scatter('cheesestand', rng.int(2), [0xf4c95a, 0xd9574a]);
    l.scatter('pine', Math.round(1.2 * n), PINES, 1.25, 1.55);
    l.scatter('pine', Math.round(4 * n), PINES, 0.7, 1.15);
    l.scatter('cow', 1 + rng.int(3), [0xb9774a, 0x8a5a3a, 0xf6f0e4]);
    l.scatter('trough', 1, [WHITE]);
  } else {
    l.scatter('giftpile', 1 + Math.round(0.8 * n), [WHITE]);
    l.scatter('candycane', 2 + Math.round(1.5 * n), [WHITE]);
    l.scatter('snowman', 1 + rng.int(2), [WHITE]);
    l.scatter('nutcracker', rng.int(3), [WHITE]);
    // Tall ones too, for holes that have outgrown the presents.
    l.scatter('pine', Math.round(1.8 * n), PINES, 1.25, 1.6);
    l.scatter('pine', Math.round(4 * n), PINES, 0.7, 1.1);
  }
  l.scatter('bench', 1 + rng.int(2), [WHITE]);
  l.scatter('bush', Math.round(2.6 * n), LEAVES, 0.7, 1.1);
  l.scatter('flowers', Math.round(1.4 * n), PETALS);
  l.scatter('person', 3 + rng.int(4), CLOTHES);
}

/** Only so many blocks have more than houses. */
const middle = (l: Lot, share: number, wide: number, deep: number, least: number): Plot | null => (l.rng.chance(share) ? largest(l, wide, deep, least) : null);

/** The old yard, with its wall, a gate to the street and a tower with a bell. */
function castle(l: Lot): void {
  const p = middle(l, 0.5, 44, 40, 0.8);
  if (!p) return;
  const { rng } = l;
  p.pad(-p.wide / 2, p.wide / 2, 0, p.deep, SURFACE.cobble, COBBLE, 0);
  p.pad(-3.4, 3.4, -p.verge, 3, SURFACE.cobble, COBBLE);
  const [half, near, far] = wall(p, 'townwall', 2.9, 15.2);
  p.put('towngate', 0, near, 0, -1, 0xf3ead3, 1, -0.4);
  // The corners stand on the ends of the walls.
  for (const s of [-1, 1]) for (const b of [near, far]) p.lot.put('walltower', ...p.at(s * half, b), 0, 0xd9382e);
  p.put('belfry', half - 6, far - 5.4, 0, -1, 0xd9382e);
  p.put('well', -1.6, (near + far) / 2 + 1, 0, -1);
  p.put('pretzelcart', -half + 5, near + 8, 1, 0, 0xd9574a);
  p.put('bigtree', -half + 5.4, far - 5.4, 0, 1, rng.pick(LEAVES), 0.8);
  for (const [a, b] of [[-5.4, far - 4], [0.8, far - 4], [half - 4, near + 8.6]] as const) {
    if (!p.put('beertable', a, b, 0, 1)) continue;
    for (const [u, v] of [[-0.7, 0.72], [0.6, 0.72], [0.1, -0.72]] as const) p.someone(a + u, b + v, 0, -v, rng.pick(CLOTHES), { act: Act.Sit });
  }
  for (const a of [-half + 3.4, half - 3]) p.put('barrel', a, near + 5.6, 0, 1, 0x9d6b45);
  p.someone(-half + 6.4, near + 8, -1, 0, rng.pick(CLOTHES), { role: 'tourist', act: Act.Use, held: 'camera', day: true });
  p.someone(2.4, near + 6.4, 0.4, 1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Film, held: 'film', day: true });
  p.close();
}

/** A church with an onion on top, and the pole that somebody has to climb every spring. */
function green(l: Lot): void {
  const p = middle(l, 0.45, 32, 30, 0.8);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.grass, 0x93c163, 0);
  p.pad(-1.4, 1.4, -p.verge, 6.4, SURFACE.loose, 0xcdbb94);
  p.pad(-wide / 2 + 1, wide / 2 - 1, 6.4, 11, SURFACE.loose, 0xcdbb94);
  p.put('onionchurch', -4.6, deep - 8.2, 0, -1, 0x4f8a72);
  p.put('maypole', wide / 2 - 5, deep - 8, 0, -1);
  p.put('cheesestand', wide / 2 - 4, 8.6, -1, 0, 0xf4c95a);
  p.put('trough', -wide / 2 + 3, 8, 0, 1);
  for (const a of [-6, 5]) p.put('bench', a, 4.6, 0, 1);
  for (const a of [-9, 9]) p.put('flowers', a, 2.4, 0, -1, rng.pick(PETALS));
  for (let k = 0; k < 5; k++) p.someone(wide / 2 - 5 + 2.6 * cos(k * 1.257), deep - 8 + 2.6 * sin(k * 1.257), -sin(k * 1.257), cos(k * 1.257), rng.pick(CLOTHES), { act: Act.Dance, held: 'none', day: true });
  p.someone(wide / 2 - 6, 8.6, 1, 0, rng.pick(CLOTHES), { act: Act.Use, day: true });
  p.close();
}

/** Metres along the road and away from it, and the smallest share of both that still works. */
const FAIR = { wide: 48, deep: 46, least: 0.6 } as const;
/** From this width on there is room for a second row of stands. */
const ROOMY = 38;
const fairground = (l: Lot): Plot | null => largest(l, FAIR.wide, FAIR.deep, FAIR.least);

/** What one block of a village has and no other. */
export type Heart = 'fair';
/** So many of the blocks closest to the middle are asked for the largest square. */
const TRIES = 8;

/** Picks the block for the one square of the village that keeps Christmas: close to its middle, and as large as there is one. It is in the same place all year. `lot` gives a block as it is before anything stands on it. */
export function hearts(x: number, z: number, blocks: readonly Block[], lot: (b: Block) => Lot): Map<number, Heart> {
  const near = blocks
    .map((b) => {
      const [bx, bz] = centroid(b.pts);
      return { b, d: (bx - x) * (bx - x) + (bz - z) * (bz - z) };
    })
    .sort((p, q) => p.d - q.d || p.b.id - q.b.id);
  let best: Block | null = null;
  let size = 0;
  for (const [k, { b }] of near.entries()) {
    if (size >= FAIR.wide * 0.95 || (best && k >= TRIES)) break;
    if (b.area < FAIR.wide * FAIR.deep * FAIR.least * FAIR.least) continue;
    const wide = fairground(lot(b))?.wide ?? 0;
    // A little more room is not worth a longer way.
    if (wide > size * 1.15) [best, size] = [b, wide];
  }
  return new Map(best ? [[best.id, 'fair' as const]] : []);
}

/** A fountain, stalls and somewhere to sit: the square in the rest of the year. */
function plaza(l: Lot): void {
  const p = fairground(l);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  const mid = deep / 2 + 2;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.cobble, COBBLE, 0);
  p.pad(-2, 2, -p.verge, 1, SURFACE.cobble, COBBLE);
  p.put('fountain', 0, mid, 0, -1);
  for (const s of [-1, 1]) {
    const stalls = wide > ROOMY ? [deep / 2 - 3, mid + 6] : [deep / 2 - 3];
    for (const [k, b] of stalls.entries()) {
      p.put('marketstall', s * (wide / 2 - 3), b, -s, 0, (s < 0) === (k === 0) ? 0xd9574a : 0x3f8f86);
      p.someone(s * (wide / 2 - 5.4), b, s, 0, rng.pick(CLOTHES), { act: Act.Use, day: true });
    }
    p.put('bench', s * 5.4, mid, -s, 0);
    p.put('flowers', s * 5, 2, 0, -1, rng.pick(PETALS));
    p.put('tree', s * (wide / 2 - 2.4), 3, 0, -1, rng.pick(LEAVES), 0.95);
    p.put('bigtree', s * (wide / 2 - 3.6), deep - 4, 0, -1, rng.pick(LEAVES), 0.8);
    p.put('table', s * 4, deep - 3.4, 0, -1, s < 0 ? 0xd9574a : 0xf0b63c);
    if (wide > ROOMY) {
      p.put('table', s * 9.6, mid - 1, 0, -1, s < 0 ? 0xf0b63c : 0xd9574a);
      p.put('tree', s * 9.6, 5, 0, -1, rng.pick(LEAVES), 0.9);
    }
    p.someone(s * 4, mid - 3, -s, 0.7, rng.pick(CLOTHES), { act: Act.Point, day: true });
  }
  p.close();
}

/** A trodden way from the middle of a round place: along the road at `at` metres into the plot, or into the plot at the middle of the road. It ends at `to`. */
interface Trail {
  along: 'road' | 'plot';
  at: number;
  to: number;
  half: number;
}
/** The snow beside it lies this far from its edge and falls in over it. */
const LIP = 0.5;

/** Where a direction lies on the way around, from 0 to 4. Not in degrees, but in the same order. */
function turn(x: number, y: number): number {
  const t = y / (Math.abs(x) + Math.abs(y) || 1);
  if (x < 0) return 2 - t;
  return t < 0 ? 4 + t : t;
}

/**
 * A round place in the snow at (0, mid) and the ways to it, which must not run into each other. Nobody cuts snow with a
 * ruler, so no edge of them is straight: from each way to the next one there is a single heap, along the one, around the
 * place and along the other, and it falls in over their edges.
 */
function tread(p: Plot, mid: number, r: number, trails: readonly Trail[]): void {
  const out = r + LIP;
  p.round(0, mid, r, SURFACE.snowyTrail, TRODDEN);
  /** Both edges of each way from its far end to the round place, seen from its middle, and where they arrive there. */
  const ways: { first: Pts; last: Pts; from: number; to: number }[] = [];
  for (const { along, at, to, half } of trails) {
    const road = along === 'road';
    const long = Math.abs(road ? to : to - mid);
    // So short that it ends in the round place.
    if (long < out + 1.5) continue;
    const sign = (road ? to : to - mid) < 0 ? -1 : 1;
    const side = road ? at - mid : 0;
    if (road) p.pad(Math.min(0, to), Math.max(0, to), at - half, at + half, SURFACE.snowyTrail, TRODDEN);
    else p.pad(-half, half, Math.min(mid, to), Math.max(mid, to), SURFACE.snowyTrail, TRODDEN);
    const place = (far: number, across: number): [number, number] => (road ? [sign * far, mid + across] : [across, mid + sign * far]);
    // The one that leads to the street stays open, and nothing falls out over the pavement. The others end in the snow.
    const open = !road && to < 0;
    const edge = (t: number): { pts: Pts; turn: number } => {
      const across = side + t * (half + LIP);
      const begin = Math.sqrt(Math.max(0, out * out - across * across));
      const end = open ? mid - 0.7 : long + LIP;
      const [a, b] = place(begin, across);
      return { pts: [...(open ? [] : place(end, side)), ...place(end, across), ...place(begin + 2, across), a, b], turn: turn(a, b - mid) };
    };
    // Which edge comes first on the way around depends on where it leads.
    const [one, two] = road === (sign > 0) ? [edge(-1), edge(1)] : [edge(1), edge(-1)];
    ways.push({ first: one.pts, last: two.pts, from: one.turn, to: two.turn });
  }
  ways.sort((v, w) => v.from - w.from);
  for (const [k, w] of ways.entries()) {
    const next = ways[(k + 1) % ways.length]!;
    const after = (t: number): number => (((t - w.to) % 4) + 4) % 4;
    const arc = ROUND.map(([u, v]) => ({ a: u * out, b: mid + v * out, t: after(turn(u, v)) }))
      // Not right beside the corners, where the heap would bend twice.
      .filter(({ t }) => t > 0.12 && t < after(next.from) - 0.12)
      .sort((g, h) => g.t - h.t);
    const back: number[] = [];
    for (let i = next.first.length - 2; i >= 0; i -= 2) back.push(next.first[i]!, next.first[i + 1]!);
    p.heap([...w.last, ...arc.flatMap(({ a, b }) => [a, b]), ...back], -1);
  }
}

/** The one great tree of the village, and everybody who lives from it. All the ground lies under snow, but for the ways that are trodden. */
function market(l: Lot): void {
  const p = fairground(l);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  const mid = deep / 2 + 2;
  const roomy = wide > ROOMY;
  const grown = roomy ? 1.25 : 1;
  // Around the tree, for those who look up at it.
  const ring = 4.5 * grown + 1.5;
  const round = ring + 1;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.snowyCobble, COBBLE, 0);
  const stands = roomy ? [deep / 2 - 3, mid + 6] : [deep / 2 - 3];
  // In from the street, once around the tree, and from there to the stands and the sleigh.
  tread(p, mid, round, [
    { along: 'plot', at: 0, to: -p.verge, half: 1.7 },
    { along: 'plot', at: 0, to: deep - 4.4, half: 1.4 },
    ...stands.flatMap((at) => [-1, 1].map((s) => ({ along: 'road' as const, at, to: s * (wide / 2 - 4.8), half: 1.4 }))),
  ]);
  // Somebody has cleared the square, and what they cleared lies at the edge.
  for (const s of [-1, 1] as const) {
    p.heap([s * 1.8, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], 1);
    p.heap([s * 1.8, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], -1);
  }
  p.put('yuletree', 0, mid, 0, -1, WHITE, grown);
  for (const s of [-1, 1]) {
    p.put('nutcracker', s * 3, 1.8, 0, -1);
    p.put('cocoastand', s * (wide / 2 - 3), stands[0]!, -s, 0, s < 0 ? 0xb8402f : 0x3f7d4f);
    if (roomy) {
      p.put('xmasstall', s * (wide / 2 - 3), stands[1]!, -s, 0);
      p.put('giftpile', s * (round + 1.8), mid + 1, 0, -1);
      p.put('snowman', s * (wide / 2 - 4), 5, 0, -1);
      p.put('bench', s * 9.6, 4, 0, 1);
    } else p.put('giftpile', s * 6.4, mid + 4.4, 0, -1);
    p.put('candycane', s * 6.6, 3.4, 0, -1);
    p.put('candycane', s * (wide / 2 - 2), deep - 3, 0, -1);
    for (const b of stands) p.someone(s * (wide / 2 - 5.4), b, s, 0, rng.pick(CLOTHES), { act: Act.Use, held: 'coffee' });
  }
  p.put('sleigh', 1.6, deep - 3, 1, 0);
  for (const a of [5.2, 8]) p.put('reindeer', a, deep - 3, 1, 0, 0xa9713f);
  // Beside the ways, not on them.
  for (let k = 0; k < 8; k++) {
    const [c, s] = ROUND[k * 2 + 1]!;
    p.someone(ring * c, mid + ring * s, -c, -s, rng.pick(CLOTHES), { act: k % 2 ? Act.Film : Act.Point, held: k % 2 ? 'film' : 'none' });
  }
  p.close();
}

/** A small square in some of the other blocks: a well, two benches and a few people. At Christmas it lies under snow. */
function corner(l: Lot): void {
  const p = middle(l, 0.4, 20, 18, 0.8);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  const mid = deep / 2 + 1;
  const snow = l.area === 'yule';
  p.pad(-wide / 2, wide / 2, 0, deep, snow ? SURFACE.snowyCobble : SURFACE.cobble, COBBLE, 0);
  if (snow) tread(p, mid, 3.6, [{ along: 'plot', at: 0, to: -p.verge, half: 1.4 }]);
  else p.pad(-1.3, 1.3, -p.verge, 1, SURFACE.cobble, COBBLE);
  p.put('well', 0, mid, 0, -1);
  for (const s of [-1, 1] as const) {
    p.put('bench', s * 4.6, mid, -s, 0);
    if (snow) {
      p.heap([s * 1.5, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], 1);
      p.heap([s * 1.5, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], -1);
      p.put(s < 0 ? 'snowman' : 'giftpile', s * 4.8, deep - 3, 0, -1);
      p.put('candycane', s * 3, 1.8, 0, -1);
    } else {
      p.put('flowers', s * 4, 2, 0, -1, rng.pick(PETALS));
      p.put('tree', s * (wide / 2 - 2.6), deep - 2.8, 0, -1, rng.pick(LEAVES), 0.95);
    }
    p.someone(s * 2.4, mid - 1.6, -s, 0.5, rng.pick(CLOTHES), { act: Act.Point, day: true });
  }
  p.close();
}
