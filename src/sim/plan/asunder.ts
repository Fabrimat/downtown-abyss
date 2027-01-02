/**
 * Moves apart what would stand inside something else. Blocks, streets and wild ground are filled without
 * knowing of each other, so a tree of the pavement may end up in the front of a house. Nothing is ever added,
 * left out or put into another place of the list: the city remembers what was eaten by its number.
 *
 * Pure, and only small things move: trees, stones and the furniture of the street.
 */
import { cos, sin } from '../../core/exact';
import { ARCH, type ArchKey } from '../archetypes';
import type { Item } from './fill';
import { CH } from '../terrain';

/** One storey of a thing: an upright box, `off` metres in front of its middle. */
interface Part {
  hw: number;
  hd: number;
  off: number;
  low: number;
  high: number;
}

/** Trunk, crown, and how high up the crown begins, in metres. */
const CROWNS: Readonly<Partial<Record<ArchKey, readonly [trunk: number, crown: number, from: number]>>> = {
  tree: [0.2, 1.12, 1.85],
  pine: [0.2, 1.36, 0.95],
  poplar: [0.2, 0.84, 1.25],
  bigtree: [0.5, 2.5, 2.7],
  magnolia: [0.4, 2.8, 1.5],
  ficus: [0.7, 4.1, 2.6],
  evergreen: [0.6, 4.6, 3],
  datepalm: [0.5, 3.2, 5],
  banyan: [6.4, 14, 2.5],
  greatfig: [1.7, 9, 3],
  columnpine: [0.6, 2.5, 3],
  podocarp: [0.7, 5.5, 3.5],
  jacaranda: [0.3, 2.7, 2.2],
  appletree: [0.2, 1.42, 1.0],
};
/** Restaurants: the awning, and below it pots, baskets and a counter this far in front of the wall. */
const SHOP = [1.1, 2.6] as const;
const POTS = 0.8;
/** Porches and awnings reach out of the box of a building by this much, from this height on. */
const FRONTS: Readonly<Partial<Record<ArchKey, readonly [out: number, from: number]>>> = { house: [0.52, 0], cornershop: [1.1, 2.75], pizzeria: SHOP, trattoria: SHOP, bakery: SHOP, cafe: SHOP, gelateria: SHOP, burgerbar: SHOP, kebabhouse: SHOP, sushibar: SHOP, noodlebar: SHOP, taqueria: SHOP };
/** How far each thing may be moved. Whatever is not named here stays where it is. */
const MOVES: Readonly<Partial<Record<ArchKey, number>>> = {
  tree: 13, pine: 13, poplar: 13, bigtree: 9, appletree: 5,
  rock: 5, log: 4, hedge: 3,
  can: 1.5, cone: 2.6, bin: 0.8, planter: 1.2, bench: 0.8, lamp: 0.9, boxes: 1.5, bag: 1.5, barrel: 1.5, pots: 1.5, fishbox: 1.5, netrack: 2, table: 1.5, swing: 2, postbox: 0.8, bike: 0.8,
};
export const movable = (it: Item): boolean => it.arch.key in MOVES;
/** Soft or flat: nobody minds what grows into them. */
const SOFT: ReadonlySet<ArchKey> = new Set<ArchKey>(['bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'lilies', 'shoal', 'campfire', 'tramdeck', 'straittramdeck', 'busdeck', 'busramp', 'medianbed']);
const STONES: ReadonlySet<ArchKey> = new Set<ArchKey>(['crag', 'rock']);
/** So old and large that no young tree comes up below them: those make way, as they do for a wall. */
const OLD: ReadonlySet<ArchKey> = new Set<ArchKey>(['banyan', 'greatfig']);
/** Sixteen directions, without asking the browser for a sine. */
const RING = [1, 0, 0.92388, 0.38268, 0.70711, 0.70711, 0.38268, 0.92388, 0, 1, -0.38268, 0.92388, -0.70711, 0.70711, -0.92388, 0.38268, -1, 0, -0.92388, -0.38268, -0.70711, -0.70711, -0.38268, -0.92388, 0, -1, 0.38268, -0.92388, 0.70711, -0.70711, 0.92388, -0.38268] as const;
/** Metres that two things keep between them once one of them had to move. */
const GAP = 0.08;
/** Between two tables somebody has to get up from a chair and leave. */
const CHAIRS = 0.8;

interface Body {
  it: Item;
  ux: number;
  uz: number;
  parts: readonly Part[];
  reach: number;
}

function body(it: Item): Body {
  const { key, w, d, h } = it.arch;
  const y = it.y ?? 0;
  const crown = CROWNS[key];
  let parts: Part[];
  if (crown) {
    const s = it.sx;
    parts = [
      { hw: crown[0] * s, hd: crown[0] * s, off: 0, low: y, high: y + crown[2] * it.sy },
      { hw: crown[1] * s * 0.94, hd: crown[1] * s * 0.94, off: 0, low: y + crown[2] * it.sy, high: y + h * it.sy },
    ];
  } else if (key === 'lamp') parts = [{ hw: 0.17, hd: 0.17, off: 0, low: y, high: y + h }];
  else {
    const hw = (w * it.sx) / 2;
    const hd = (d * it.sz) / 2;
    parts = [{ hw, hd, off: 0, low: y, high: y + h * it.sy }];
    const front = FRONTS[key];
    if (front) parts.push({ hw, hd: (front[0] * it.sz) / 2, off: hd + (front[0] * it.sz) / 2, low: y + front[1] * it.sy, high: y + 3.4 * it.sy });
    if (front === SHOP) parts.push({ hw, hd: (POTS * it.sz) / 2, off: hd + (POTS * it.sz) / 2, low: y, high: y + 1.2 * it.sy });
  }
  let reach = 0;
  for (const p of parts) reach = Math.max(reach, Math.sqrt(p.hw * p.hw + p.hd * p.hd) + p.off);
  return { it, ux: cos(it.yaw), uz: -sin(it.yaw), parts, reach };
}

/** Are two bodies inside each other when the first one stands at (x, z)? */
function meets(a: Body, x: number, z: number, b: Body, gap: number): boolean {
  const dx = b.it.x - x;
  const dz = b.it.z - z;
  const r = a.reach + b.reach + gap;
  if (dx * dx + dz * dz > r * r) return false;
  const c = Math.abs(a.ux * b.ux + a.uz * b.uz);
  const s = Math.abs(a.ux * b.uz - a.uz * b.ux);
  for (const p of a.parts) {
    for (const q of b.parts) {
      if (p.high <= q.low + 0.05 || q.high <= p.low + 0.05) continue;
      const ex = dx - b.uz * q.off + a.uz * p.off;
      const ez = dz + b.ux * q.off - a.ux * p.off;
      if (Math.abs(ex * a.ux + ez * a.uz) >= p.hw + gap + q.hw * c + q.hd * s) continue;
      if (Math.abs(-ex * a.uz + ez * a.ux) >= p.hd + gap + q.hw * s + q.hd * c) continue;
      if (Math.abs(ex * b.ux + ez * b.uz) >= q.hw + gap + p.hw * c + p.hd * s) continue;
      if (Math.abs(-ex * b.uz + ez * b.ux) >= q.hd + gap + p.hw * s + p.hd * c) continue;
      return true;
    }
  }
  return false;
}

/** How far something may reach from its middle, at most. */
function size(it: Item): number {
  const crown = CROWNS[it.arch.key];
  return crown ? crown[1] * it.sx * 1.35 : (it.arch.w * it.sx + it.arch.d * it.sz) * 0.5 + (it.arch.key in FRONTS ? 1.3 : 0);
}

const matters = (it: Item): boolean => !SOFT.has(it.arch.key) && it.arch.cat !== 'animals' && it.roam === undefined;

/** Something that others keep away from. Its outline is only worked out when somebody comes close. */
interface Thing {
  it: Item;
  /** Its number, or -1 for something across the edge. */
  k: number;
  r: number;
  moves: boolean;
  body: Body | null;
}

/**
 * Finds another place for everything in `items` that stands inside something else, as close as there is one.
 * `others` stand across the edge of the chunk. Those of them that move as well count where they were planned, so
 * that the result does not depend on which chunk is made first. `may` says whether a thing may stand at a place
 * instead of its own.
 */
export function asunder(items: Item[], cx: number, cz: number, others: readonly Item[], may: (it: Item, x: number, z: number) => boolean): void {
  // Trees may well grow into each other, and stones make heaps. So nobody has to compare a whole wood with itself.
  const trees: Thing[] = [];
  const stones: Thing[] = [];
  const rest: Thing[] = [];
  const movers: Thing[] = [];
  const add = (it: Item, k: number): void => {
    if (!matters(it)) return;
    const { key } = it.arch;
    const t: Thing = { it, k, r: size(it), moves: key in MOVES, body: null };
    (key in CROWNS && !OLD.has(key) ? trees : STONES.has(key) ? stones : rest).push(t);
    if (k >= 0 && t.moves) movers.push(t);
  };
  for (const it of others) add(it, -1);
  items.forEach(add);
  for (const m of movers) {
    const { it } = m;
    const { key } = it.arch;
    const lists = key in CROWNS ? [rest, stones] : STONES.has(key) ? [rest, trees] : [rest, trees, stones];
    const free = (x: number, z: number, gap: number): boolean => {
      for (const list of lists) {
        for (const t of list) {
          const dx = t.it.x - x;
          const dz = t.it.z - z;
          const room = gap > 0 && it.arch === ARCH.table && t.it.arch === ARCH.table ? CHAIRS : gap;
          const r = t.r + m.r + room;
          if (dx > r || dx < -r || dz > r || dz < -r || t === m) continue;
          // Of two that could both move, the later one does.
          if (gap === 0 && t.moves && t.k > m.k) continue;
          // The pieces of a hedge grow into each other, or there would be gaps in it.
          if (key === 'hedge' && t.it.arch.key === key) continue;
          if (meets((m.body ??= body(it)), x, z, (t.body ??= body(t.it)), room)) return false;
        }
      }
      return true;
    };
    if (free(it.x, it.z, 0)) continue;
    // Whoever sits on it would sit on nothing.
    if ((it.arch === ARCH.bench || it.arch === ARCH.table || it.arch === ARCH.log) && items.some((p) => p.arch.cat === 'people' && (p.x - it.x) * (p.x - it.x) + (p.z - it.z) * (p.z - it.z) < 1.7)) continue;
    const most = MOVES[key]!;
    const step = most < 2 ? 0.12 : 0.4;
    search: for (let d = step; d <= most; d += d < 3 ? step : step * 2) {
      for (let k = 0; k < 32; k += 2) {
        const x = it.x + RING[k]! * d;
        const z = it.z + RING[k + 1]! * d;
        if (Math.floor(x / CH) !== cx || Math.floor(z / CH) !== cz || !free(x, z, GAP) || !may(it, x, z)) continue;
        // The block and the street keep theirs: other chunks ask them as well.
        m.it = items[m.k] = { ...it, x, z };
        m.body = null;
        break search;
      }
    }
  }
}
