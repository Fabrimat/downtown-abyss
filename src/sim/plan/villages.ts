/**
 * Villages with a character of their own: one behind old walls, one below the mountains, and one
 * that keeps Christmas, as long as it lasts. A whole village is of one kind, also where four faces
 * meet in it. Pure: always the same for the same plan.
 */
import { hash01 } from '../../core/rng';
import type { ArchKey } from '../archetypes';
import { Act } from '../folk';
import { wall } from './civic';
import type { Area } from './face';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import type { Macro } from './macro';
import type { Block } from './net';
import { largest, type Plot } from './plot';
import { centroid } from './shape';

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

/** Gives the blocks of the villages in a face their kind. Outside of Christmas its village is one like all the others, with a square in the same places. */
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
  else if (l.area === 'yule') market(l);
  else if (l.block.festive) plaza(l);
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
  for (let k = 0; k < 5; k++) p.someone(wide / 2 - 5 + 2.6 * Math.cos(k * 1.257), deep - 8 + 2.6 * Math.sin(k * 1.257), -Math.sin(k * 1.257), Math.cos(k * 1.257), rng.pick(CLOTHES), { act: Act.Dance, held: 'none', day: true });
  p.someone(wide / 2 - 6, 8.6, 1, 0, rng.pick(CLOTHES), { act: Act.Use, day: true });
  p.close();
}

/** The square of the village that keeps Christmas. It is in the same place all year. */
const fairground = (l: Lot): Plot | null => middle(l, 0.6, 34, 32, 0.8);

/** A fountain, two stalls and somewhere to sit: the square in the rest of the year. */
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
    p.put('marketstall', s * (wide / 2 - 3), deep / 2 - 3, -s, 0, s < 0 ? 0xd9574a : 0x3f8f86);
    p.put('bench', s * 5.4, mid, -s, 0);
    p.put('flowers', s * 5, 2, 0, -1, rng.pick(PETALS));
    p.put('tree', s * (wide / 2 - 2.4), 3, 0, -1, rng.pick(LEAVES), 0.95);
    p.put('bigtree', s * (wide / 2 - 3.6), deep - 4, 0, -1, rng.pick(LEAVES), 0.8);
    p.put('table', s * 4, deep - 3.4, 0, -1, s < 0 ? 0xd9574a : 0xf0b63c);
    p.someone(s * (wide / 2 - 5.4), deep / 2 - 3, s, 0, rng.pick(CLOTHES), { act: Act.Use, day: true });
    p.someone(s * 4, mid - 3, -s, 0.7, rng.pick(CLOTHES), { act: Act.Point, day: true });
  }
  p.close();
}

/** The tree, and everybody who lives from it. All the ground lies under snow, but for the ways that are trodden. */
function market(l: Lot): void {
  const p = fairground(l);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  const mid = deep / 2 + 2;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.snowyCobble, COBBLE, 0);
  // In from the street, once around the tree, and from there to the stands and the sleigh.
  const way = (a0: number, a1: number, b0: number, b1: number): void => p.pad(a0, a1, b0, b1, SURFACE.snowyTrail, TRODDEN);
  way(-1.6, 1.6, -p.verge, mid - 5);
  p.round(0, mid, 7, SURFACE.snowyTrail, TRODDEN);
  for (const s of [-1, 1]) way(Math.min(s * 4, s * (wide / 2 - 4.8)), Math.max(s * 4, s * (wide / 2 - 4.8)), deep / 2 - 4.2, deep / 2 - 1.9);
  way(-1, 1, mid + 5, deep - 4.4);
  // Somebody has cleared them, and what they cleared lies at the edge.
  for (const s of [-1, 1] as const) {
    p.heap([s * 1.6, 0.4, s * 1.6, deep / 2 - 5.4], s);
    p.heap([s * 1.8, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], 1);
    p.heap([s * 1.8, 0.7, s * (wide / 2 - 0.7), 0.7, s * (wide / 2 - 0.7), deep - 0.7, 0, deep - 0.7], -1);
  }
  p.put('yuletree', 0, deep / 2 + 2, 0, -1);
  for (const s of [-1, 1]) {
    p.put('nutcracker', s * 3, 1.8, 0, -1);
    p.put('cocoastand', s * (wide / 2 - 3), deep / 2 - 3, -s, 0, s < 0 ? 0xb8402f : 0x3f7d4f);
    p.put('giftpile', s * 6.4, deep / 2 + 6.4, 0, -1);
    p.put('candycane', s * 6.6, 3.4, 0, -1);
    p.put('candycane', s * (wide / 2 - 2), deep - 3, 0, -1);
    p.someone(s * (wide / 2 - 5.4), deep / 2 - 3, s, 0, rng.pick(CLOTHES), { act: Act.Use, held: 'coffee' });
  }
  p.put('sleigh', 1.6, deep - 3, 1, 0);
  for (const a of [5.2, 8]) p.put('reindeer', a, deep - 3, 1, 0, 0xa9713f);
  for (let k = 0; k < 6; k++) p.someone(6 * Math.cos(k * 1.05 + 0.3), deep / 2 + 2 + 6 * Math.sin(k * 1.05 + 0.3), -Math.cos(k * 1.05 + 0.3), -Math.sin(k * 1.05 + 0.3), rng.pick(CLOTHES), { act: k % 2 ? Act.Film : Act.Point, held: k % 2 ? 'film' : 'none' });
  p.close();
}
