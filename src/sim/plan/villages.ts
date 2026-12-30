/**
 * Villages with a character of their own: one behind old walls, one below the mountains, and one
 * that keeps Christmas, as long as it lasts. A whole village is of one kind, also where four faces
 * meet in it. Pure: always the same for the same plan.
 */
import { cos, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { Act } from '../folk';
import type { Area } from './face';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import type { Macro } from './macro';
import type { Block } from './net';
import { ROUND, circle, largest, type Plot, type Ways } from './plot';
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
  // Around the square of an old village there are more shops than anywhere else in it.
  if (rng.chance(l.heart === 'church' ? 0.45 : 0.14)) return ['cornershop', 0.95, rng.range(0.8, 0.95), 0.9, tint];
  if (l.area === 'walled' && rng.chance(0.42)) return ['stonehouse', s, rng.range(0.9, 1.2), s, tint];
  return [l.area === 'alpine' ? 'chalet' : l.area === 'yule' ? 'gingerhouse' : 'timberhouse', s, rng.range(0.92, 1.06), s, tint];
}

/** The middle of a village, in those blocks that have room for one. Comes before the houses. */
export function square(l: Lot): void {
  if (l.heart === 'castle') castle(l);
  else if (l.heart === 'church') church(l);
  else if (l.area === 'alpine') green(l);
  else if (l.heart === 'fair') (l.area === 'yule' ? market : plaza)(l);
  else if (l.block.festive) corner(l);
}

/** Whatever stands between the houses. */
export function gardens(l: Lot): void {
  const { rng } = l;
  const n = l.block.area / 1000;
  if (l.area === 'walled') {
    plots(l);
    common(l);
    l.scatter('barrel', 2 + rng.int(4), [0x9d6b45]);
    l.scatter('woodpile', 1 + rng.int(2), [WHITE]);
    l.scatter('bigtree', Math.round(0.4 * n), LEAVES, 0.7, 0.95);
    l.scatter('tree', Math.round(2 * n), LEAVES, 0.8, 1.15);
    l.scatter('table', rng.int(3), [0xd9574a, 0xf0b63c]);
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

/** Metres along the road and away from it, and the smallest share of both that still works. */
const CASTLE = { wide: 56, deep: 55, least: 0.58 } as const;
const CHURCH = { wide: 40, deep: 38, least: 0.68 } as const;
/** Between the edge of the plot and the middle of the wall. The towers in it stand out this far. */
const MARGIN = 3.2;
const PIECE = ARCH.townwall.w;
/** Pieces of wall from which on there is a second wall inside, with a ward of its own. */
const STRONG = 5;
const pieces = (size: number): number => Math.floor((size - 2 * MARGIN) / PIECE);
/** The gate takes the place of one piece: the one in the middle, or the one beside it. */
const gateOf = (n: number): number => (n % 2 ? 0 : PIECE / 2);
/** Width of the way through the gate. */
const WAY = 4;
const gates: Ways = (wide) => [[gateOf(pieces(wide)), WAY]];
const ward = (l: Lot): Plot | null => largest(l, CASTLE.wide, CASTLE.deep, CASTLE.least, gates);
const churchyard = (l: Lot): Plot | null => largest(l, CHURCH.wide, CHURCH.deep, CHURCH.least);

/** What one block of a village has and no other: the first two behind old walls, the last one where they keep Christmas. */
export type Heart = 'castle' | 'church' | 'fair';
/** So many of the best blocks are asked for a large castle, before a smaller one will do. */
const TRIES = 10;
/** Metres further from the middle of the village that one metre of height is worth. */
const LOFTY = 14;

/**
 * Picks the blocks for the castle and the church among all of a walled village: close to its middle, better high up.
 * The castle asks first. `lot` gives a block as it is before anything stands on it, so what fits now fits later.
 */
export function hearts(x: number, z: number, blocks: readonly Block[], lot: (b: Block) => Lot, high: (x: number, z: number) => number): Map<number, Heart> {
  const out = new Map<number, Heart>();
  const from = (cx: number, cz: number, worth = 0): Block[] =>
    blocks
      .map((b) => {
        const [bx, bz] = centroid(b.pts);
        return { b, d: Math.sqrt((bx - cx) * (bx - cx) + (bz - cz) * (bz - cz)) - (worth ? worth * high(bx, bz) : 0) };
      })
      .sort((p, q) => p.d - q.d || p.b.id - q.b.id)
      .map(({ b }) => b);
  let best: Block | null = null;
  let size = 0;
  for (const [k, b] of from(x, z, LOFTY).entries()) {
    if (size >= STRONG || (best && k >= TRIES)) break;
    if (b.area < CASTLE.wide * CASTLE.deep * CASTLE.least * CASTLE.least) continue;
    const p = ward(lot(b));
    const n = p ? Math.min(pieces(p.wide), pieces(p.deep)) : 0;
    if (n > size) [best, size] = [b, n];
  }
  if (!best) return out;
  out.set(best.id, 'castle');
  const [cx, cz] = centroid(best.pts);
  const church = from(cx, cz).find((b) => b !== best && churchyard(lot(b)));
  if (church) out.set(church.id, 'church');
  return out;
}

const SLATE = 0x7d8fa6;
const PATH = 0xe2d6bd;
const LAWN = 0x93b565;
const SOIL = 0x8f6b48;
const BANNERS = [0xc8372f, 0x2f6f9f, 0x3f7d4f, 0x7a4b8a] as const;

/**
 * The one castle of the village: a wall with a gatehouse at the street and a tower on every corner, a second wall
 * behind the first yard, and behind that the keep, a chapel and the well. A small one has a single yard.
 */
function castle(l: Lot): void {
  const p = ward(l);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  const [n, m] = [pieces(wide), pieces(deep)];
  const [half, near, far] = [(n * PIECE) / 2, MARGIN, MARGIN + m * PIECE];
  const gate = gateOf(n);
  const arms = rng.pick(BANNERS);
  const strong = Math.min(n, m) >= STRONG;
  const size = strong ? 1 : n > 3 && m > 3 ? 0.9 : 0.78;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.grass, LAWN, 0);
  p.pad(-half, half, near, far, SURFACE.cobble, COBBLE);
  p.pad(gate - WAY / 2, gate + WAY / 2, 0, near, SURFACE.cobble, PATH);
  p.drive(gate, WAY, [gate, 0, gate, near - 1], 'both', { surface: SURFACE.cobble, colour: PATH });

  for (let k = 0; k < n; k++) {
    const a = -half + (k + 0.5) * PIECE;
    p.join('townwall', a, far, 0, 1);
    if (Math.abs(a - gate) > 1) p.join('townwall', a, near, 0, -1);
  }
  // The sides stand just outside of the ends of the front and the back.
  for (let k = 0; k < m; k++) for (const s of [-1, 1]) p.join('townwall', s * (half + ARCH.townwall.d / 2 - 0.01), near + (k + 0.5) * PIECE, s, 0);
  p.aloft(p.join('towngate', gate, near, 0, -1, arms), 7.96, 0, -1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Film, held: 'film', day: true });
  p.join('walltower', -half, near, 0, -1, arms);
  p.join('walltower', half, near, 0, -1, arms);
  p.join('walltower', -half, far, 0, 1, arms);
  p.join('roundtower', half, far, 0, 1, arms, n > 3 ? 1 : 0.8);
  // Where the first yard ends.
  const cross = strong ? near + 2 * PIECE : far - 17 * size;
  const inner = gate - PIECE;
  if (strong) {
    for (let k = 0; k < n; k++) {
      const a = -half + (k + 0.5) * PIECE;
      if (Math.abs(a - inner) > 1) p.join('townwall', a, cross, 0, -1);
    }
    for (const s of [-1, 1]) {
      p.join('walltower', inner + (s * PIECE) / 2, cross, 0, -1, arms, 0.78);
      p.join('walltower', s * half, cross, 0, -1, arms, 0.9);
    }
    p.join('roundtower', n % 2 ? PIECE / 2 : 0, far, 0, 1, arms, 0.8);
  }

  // Beside the towers in the corners, not in them.
  const keep = -half + 3 + (ARCH.keep.w * size) / 2;
  const door = far - 1.4 - ARCH.keep.d * size;
  p.put('keep', keep, far - 1.4 - (ARCH.keep.d * size) / 2, 0, -1, arms, size);
  const chapel = half - 7.3;
  if (n > 3 && m > 3) p.put('chapel', chapel, far - 8.4, 0, -1, SLATE);
  const turn = strong ? near + PIECE : near + 5.4;
  const lane = (a0: number, a1: number, b0: number, b1: number): void => p.pad(Math.min(a0, a1) - 1.5, Math.max(a0, a1) + 1.5, b0, b1, SURFACE.cobble, PATH, 2);
  // From the gate to the inner one, and on to the stairs of the keep and the door of the chapel.
  lane(gate, gate, near, turn);
  const before = door - 3.4;
  if (strong) {
    lane(gate, inner, turn, turn + 3);
    lane(inner, inner, turn + 3, before);
  }
  lane(Math.min(gate, keep), Math.max(gate, n > 3 && m > 3 ? chapel : keep), Math.max(before, turn), Math.max(before, turn) + 3);

  // The first yard belongs to those who sell something, and to a horse.
  const right = gate + 7.4;
  for (let a = right, k = 0; a < half - 3; a += 4, k++) if (p.put('marketstall', a, near + 3.2, 0, 1, [0xd9574a, 0xf0b63c, 0x3f8f86][k % 3])) p.someone(a + 0.5, near + 5.8, 0, -1, rng.pick(CLOTHES), { act: Act.Use, held: 'bag', day: true });
  if (strong) {
    for (let a = right - 1; a < half - 4; a += 4.4) {
      if (!p.put('beertable', a, cross - 3.4, 0, 1)) continue;
      for (const [u, v] of [[-0.7, 0.72], [0.6, 0.72], [0.1, -0.72]] as const) p.someone(a + u, cross - 3.4 + v, 0, -v, rng.pick(CLOTHES), { act: Act.Sit });
    }
    p.pad(-half + 1, inner - 3, near + 1, cross - 1, SURFACE.grass, LAWN, 2);
    // An old tree gives shade to the tables, and two have found something to look at.
    p.put('bigtree', half - 5, near + 8.6, 0, 1, rng.pick(LEAVES), 0.7);
    for (const a of [right + 0.4, right + 2.4]) p.put('planter', a, near + 8.6, 0, 1, rng.pick(LEAVES));
    p.someone(right - 1.8, near + 8, 1, 0.4, rng.pick(CLOTHES), { act: Act.Talk, held: 'none', day: true });
    p.someone(right - 0.8, near + 8.4, -1, -0.4, rng.pick(CLOTHES), { act: Act.Chat, held: 'none', day: true });
    p.put('appletree', -half + 10.6, cross - 3.6, 0, 1, rng.pick(LEAVES), 0.8);
  }
  p.put('haystack', -half + 3.8, near + 5, 0, 1, 0xe3c169, 0.85);
  p.put('trough', -half + 3, near + 9.4, 1, 0);
  p.put('horse', -half + 6.6, near + 9.4, -1, 0, rng.pick([0x7a4b32, 0xb9774a, 0xe9e2d4]));
  p.put('woodpile', -half + 4.8, cross - 2, 0, -1);
  for (const a of [gate + 4.6, gate + 5.5]) p.put('barrel', a, near + 3, 0, 1, 0x9d6b45);
  p.put('pretzelcart', gate - 4.6, near + 4.4, 1, 0, 0xd9574a);

  // The inner one: water, shade, and flags on both sides of the stairs.
  const court = (cross + before) / 2;
  p.put('well', ...(strong ? [PIECE / 2 + 0.6, before - 3] as const : n > 3 && m > 3 ? [gate + 7, near + 10.6] as const : [half - 5, far - 6] as const), 0, -1);
  for (const s of [-1, 1]) {
    p.put('banner', keep + s * 3.8 * size, door - 0.8, 0, -1, arms);
    p.put('banner', gate + s * 3.2, 0.7, 0, -1, arms, 0.9);
    if (strong) p.put('banner', inner + s * 2.4, cross + 3.4, 0, -1, arms, 0.9);
    if (n > 3 && m > 3) p.put('flowers', chapel + s * 2.6, far - 15.8, 0, -1, rng.pick(PETALS));
  }
  if (strong) {
    p.pad(PIECE, half - 1, cross + 1, before - 0.4, SURFACE.grass, LAWN, 2);
    p.put('bigtree', half - 4.4, court, 0, 1, rng.pick(LEAVES), 0.8);
    p.put('bench', PIECE + 2.4, court - 0.6, 0, 1);
    p.put('bush', PIECE + 1.6, cross + 2.4, 0, 1, rng.pick(LEAVES));
    p.put('bush', half - 2.4, cross + 2.2, 0, 1, rng.pick(LEAVES), 0.8);
  }

  // Somebody at the gate, somebody who explains it all, and those who listen.
  p.someone(gate - 2.9, 0.5, 0, -1, arms, { role: 'smart', act: Act.Rest, held: 'none' });
  const [ga, gb] = [keep + 5.4 * size, door - 0.2];
  p.someone(ga, gb, 0.6, -1, 0x2f8f9d, { role: 'smart', act: Act.Point, held: 'none', day: true });
  for (let k = 0; k < 5; k++) p.someone(ga - 1.6 + k * 0.95, gb - 1.7 - (k % 2) * 0.8, -0.2, 1, rng.pick(CLOTHES), { role: 'tourist', act: [Act.Film, Act.Chat, Act.Rest, Act.Film, Act.Use][k]!, held: k % 3 === 0 ? 'film' : k === 4 ? 'camera' : 'none', day: true });
  if (n > 3 && m > 3) {
    p.someone(chapel - 0.5, far - 16.6, 1, -0.4, 0xf2efe6, { role: 'smart', act: Act.Talk, held: 'flowers', day: true });
    p.someone(chapel + 0.5, far - 16.6, -1, -0.4, 0x3b4252, { role: 'smart', act: Act.Chat, held: 'none', day: true });
  }
  p.someone(gate + 0.9, near + 4.6, 0, 1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Free });
  p.someone(gate - 0.8, near + 6, 0.2, 1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Free });
  p.close();
}

/** The square of the village: the church with its tower beside it, the well, and what is sold around it. */
function church(l: Lot): void {
  const p = churchyard(l);
  if (!p) return;
  const { rng } = l;
  const { wide, deep } = p;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.cobble, COBBLE, 0);
  const nave = -wide / 2 + 8;
  p.pad(nave - 1.6, nave + 1.6, -p.verge, deep - 14.6, SURFACE.cobble, PATH);
  p.pad(nave + 1.6, wide / 2 - 2, deep / 2 - 5, deep / 2 - 2, SURFACE.cobble, PATH);
  p.put('chapel', nave, deep - 7.8, 0, -1, SLATE);
  p.put('belfry', nave + 7.9, deep - 5.2, 0, -1, 0xd9382e);
  const mid = nave + 11;
  p.put('well', mid, deep / 2 - 0.4, 0, -1);
  // A strip of grass with old trees beside the tower.
  const green = nave + 12.2;
  if (wide / 2 - 1 - green > 3) {
    p.pad(green, wide / 2 - 1, deep / 2 + 4, deep - 1, SURFACE.grass, LAWN);
    p.put('bigtree', (green + wide / 2 - 1) / 2, deep - 5, 0, 1, rng.pick(LEAVES), 0.85);
    p.put('bench', (green + wide / 2 - 1) / 2, deep / 2 + 5.2, 0, -1);
    p.someone((green + wide / 2 - 1) / 2 - 0.4, deep / 2 + 5.2, 0, -1, rng.pick(CLOTHES), { act: Act.Sit, held: 'book', day: true });
    // A wide one has flowers along its edge, more trees, and room to dance.
    const [side, back] = [wide / 2 - 1, deep / 2 + 4];
    if (side - green > 9) {
      p.put('appletree', side - 2.4, back + 3, 0, 1, rng.pick(LEAVES), 0.95);
      p.put('tree', green + 2, deep - 3, 0, 1, rng.pick(LEAVES), 1.05);
      p.put('appletree', side - 2.6, deep - 3.4, 0, 1, rng.pick(LEAVES), 0.9);
      for (let a = green + 1.4, n = 0; a < side - 5; a += 2, n++) p.put('flowers', a, back + 1, 0, -1, PETALS[n % 3]!);
      const lawn = (green + side) / 2;
      for (const [u, v, act] of [[-3, 5.6, Act.Dance], [-1.6, 6.4, Act.Dance], [-3.2, 7.2, Act.Dance], [2.6, 5.4, Act.Talk], [3.8, 5.6, Act.Chat]] as const) p.someone(lawn + u, back + v, act === Act.Talk ? 1 : act === Act.Chat ? -1 : 0.2, act === Act.Dance ? -1 : 0, rng.pick(CLOTHES), { act, held: 'none', day: true });
    }
  }
  p.put('pretzelcart', nave - 5, deep / 2 - 4, 1, 0, 0xd9574a);
  let k = 0;
  for (let a = nave + 4.4; a < wide / 2 - 2; a += 4.6, k++) {
    if (p.put('marketstall', a, 5.4, 0, -1, [0xf0b63c, 0x3f8f86, 0xd9574a, 0x2f7fa8][k % 4])) p.someone(a - 0.4, 2.8, 0, 1, rng.pick(CLOTHES), { act: Act.Use, held: k % 2 ? 'bag' : 'groceries', day: true });
  }
  for (const [a, b] of [[mid + 5, deep / 2 - 0.6], [mid + 8, deep / 2 + 0.4], [mid - 4.8, deep / 2]] as const) p.put('table', a, b, 0, 1, rng.pick([0xd9574a, 0xf0b63c]));
  // Between the stalls and the way across: trees in a row with benches, and those who have bought something.
  for (let a = nave + 6.7, n = 0; a < wide / 2 - 3; a += 3.6, n++) {
    if (n % 2) p.put('bench', a, deep / 2 - 6.6, 0, -1);
    else p.put('tree', a, deep / 2 - 7, 0, 1, rng.pick(LEAVES), 0.85);
    if (n % 2) p.someone(a + 0.4, 9.4, n % 4 === 1 ? 1 : -1, -0.3, rng.pick(CLOTHES), { role: 'shopper', act: Act.Free });
  }
  for (const b of [3, 7]) p.put('planter', nave - 3.4, b, 1, 0, rng.pick(LEAVES));
  p.put('tree', nave - 5.4, 5, 0, 1, rng.pick(LEAVES), 0.9);
  for (const [a, b, act] of [[mid - 2.2, deep / 2 - 2.4, Act.Film], [mid + 2, deep / 2 - 2.6, Act.Talk], [mid + 2.9, deep / 2 - 2.5, Act.Chat], [nave + 0.6, deep - 16, Act.Rest], [nave - 0.6, deep / 2 - 4, Act.Free]] as const) p.someone(a, b, act === Act.Talk ? 1 : act === Act.Chat ? -1 : 0, 1, rng.pick(CLOTHES), { act, held: act === Act.Film ? 'film' : 'none', day: true });
  p.close();
}

const HOMES: ReadonlySet<ArchKey> = new Set<ArchKey>(['timberhouse', 'stonehouse', 'cornershop']);
const GREENS = [0x9ccb6a, 0x7fb35a, 0xa98bb8] as const;

/** Behind every house of the old village is a garden: vegetables, vines, or a lawn with a tree and the washing. */
function plots(l: Lot): void {
  for (const it of l.out.filter((o) => HOMES.has(o.arch.key))) {
    const [s, c] = [sin(it.yaw), cos(it.yaw)];
    const half = (it.arch.w * it.sx) / 2;
    for (const deep of [11, 8.6, 6.2]) {
      const off = (it.arch.d * it.sz) / 2 + 0.7 + deep / 2;
      const [x, z] = [it.x - s * off, it.z - c * off];
      if (!l.fits(x, z, c, -s, half, deep / 2, 0.15)) continue;
      garden(l, x, z, s, c, half, deep);
      l.boxes.push({ x, z, ux: c, uz: -s, hw: half, hd: deep / 2 });
      break;
    }
  }
}

/** One of them. The house stands in the direction (s, c). */
function garden(l: Lot, x: number, z: number, s: number, c: number, half: number, deep: number): void {
  const { rng } = l;
  const at = (a: number, b: number): [number, number] => [x + c * a + s * b, z - s * a + c * b];
  const put = (key: ArchKey, a: number, b: number, tint: number, scale = 1, along = false): boolean => l.place(key, ...at(a, b), along ? c : s, along ? -s : c, tint, scale, scale, scale, 0.03);
  const kind = rng.int(3);
  const [back, front] = [-deep / 2, deep / 2];
  l.pads.push({ layer: 1, pts: [...at(-half, back), ...at(half, back), ...at(half, front), ...at(-half, front)], surface: kind < 2 ? SURFACE.loose : SURFACE.grass, colour: kind === 0 ? SOIL : kind === 1 ? 0xa98a5e : LAWN });
  const wood = rng.pick(LEAVES);
  const n = Math.floor((2 * half) / 4);
  for (let k = 0; k < n; k++) put('hedge', (k - (n - 1) / 2) * 4.02, back + 0.45, wood);
  if (kind === 0) {
    for (let b = back + 1.9, row = 0; b < front - 1; b += 1.9, row++) {
      const crop = rng.int(4);
      for (let a = -half + 1.2; a < half - 0.9; a += 2.5) put(crop === 3 ? 'pumpkin' : 'cabbage', a, b, crop === 3 ? 0xe88a34 : GREENS[crop]!);
    }
  } else if (kind === 1) {
    for (let b = back + 2.1; b < front - 0.6; b += 2.3) for (const a of [-2.05, 2.05]) put('vine', a, b, wood);
  } else {
    const side = rng.chance(0.5) ? 1 : -1;
    put('appletree', side * (half - 1.9), back + 2.8, wood, 0.9);
    put('washline', -side * (half - 2.4), front - 1.2, rng.pick([WHITE, 0xbcd3e6, 0xf2c4a4]));
    put('flowers', -side * (half - 1.2), back + 1.6, rng.pick(PETALS));
    if (rng.chance(0.4)) put('beehive', -side * (half - 3), back + 1.7, 0xf0c04a);
    else put('table', -side * 1.2, 0, rng.pick([0xd9574a, 0xf0b63c]));
  }
}

/** The widest place that is left between the gardens is a green, with a tree that is older than the houses. */
function common(l: Lot): void {
  const { rng } = l;
  let [x, z, r] = [0, 0, 0];
  for (let k = 0; k < 24; k++) {
    const [u, v] = [rng.range(l.x0, l.x1), rng.range(l.z0, l.z1)];
    if (!l.fits(u, v, 1, 0, 0.5, 0.5)) continue;
    const by = l.room(u, v);
    if (by > r) [x, z, r] = [u, v, by];
  }
  if (r < 4.4) return;
  r = Math.min(r, 12);
  l.pads.push({ layer: 1, pts: circle(x, z, r), surface: SURFACE.grass, colour: LAWN });
  l.place('bigtree', x, z, 0, 1, rng.pick(LEAVES), 0.95);
  for (const s of [-1, 1]) l.place('bench', x + s * 3.2, z, s, 0, WHITE);
  if (r > 7) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) l.place(rng.pick(['appletree', 'flowers', 'haystack', 'flowers'] as const), x + a * r * 0.6, z + b * r * 0.6, 0, 1, rng.pick(PETALS), 0.85);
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

/** So many of the blocks closest to the middle are asked for the largest square. */
const ASKED = 8;

/** Picks the block for the one square of the village that keeps Christmas: close to its middle, and as large as there is one. It is in the same place all year. `lot` gives a block as it is before anything stands on it. */
export function fair(x: number, z: number, blocks: readonly Block[], lot: (b: Block) => Lot): Map<number, Heart> {
  const near = blocks
    .map((b) => {
      const [bx, bz] = centroid(b.pts);
      return { b, d: (bx - x) * (bx - x) + (bz - z) * (bz - z) };
    })
    .sort((p, q) => p.d - q.d || p.b.id - q.b.id);
  let best: Block | null = null;
  let size = 0;
  for (const [k, { b }] of near.entries()) {
    if (size >= FAIR.wide * 0.95 || (best && k >= ASKED)) break;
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
