/**
 * What people leave on the grass: picnics, ice cream carts, piles of leaves and snowmen.
 * Every chunk has a fixed number of places for them, whatever the season, because eaten
 * things are remembered by their index. Only what stands there depends on the season, so a
 * chunk that comes back later in the year may have something else on offer.
 *
 * They are numbered after everything that the plan put into the chunk, and the plan knows
 * nothing of them.
 */
import { atan2, cos, hypot, sin } from '../core/exact';
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { Cutter, Item, Tile } from './plan/chunk';
import type { Area } from './plan/face';
import type { Season } from './seasons';
import { CH } from './terrain';

const SHARE: Readonly<Partial<Record<Area, number>>> = { park: 4, suburbs: 3, village: 2, walled: 2, alpine: 2, school: 2, hospital: 1, downtown: 1, oldtown: 1, meadow: 1, shore: 1, fishing: 1, food: 1 };
/** Places on a stretch of beach, each for two things. */
const PITCHES = 12;
/** Radius that is kept free around a place, enough for the largest of them. */
export const ROOM = 1.55;
/** And from the edges of the chunk: nobody asks what stands on the other side. */
const INSET = 4;

const BLANKETS = [0xd9574a, 0x3a7ca5, 0xf0b63c, 0x8a5aa8] as const;
const CARTS = [0xf2a7b8, 0x8fd0c4, 0xf6d27a] as const;
const SCARVES = [0xd9483b, 0x2f8f9d, 0xf0a030, 0x5b8e55] as const;

/** Something with a crown: the trunk is all that stands in the way. */
export const crowned = (it: Item): boolean => it.arch.cat === 'nature' && it.arch.h > 5 && it.arch.key !== 'crag';

export function clear(items: readonly Item[], own: readonly { x: number; z: number }[], x: number, z: number, r: number): boolean {
  return (
    items.every((it) => hypot(it.x - x, it.z - z) >= r + (crowned(it) ? 0.6 : hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2)) &&
    // Those of the season all count as equally large, or the season would move them.
    own.every((it) => hypot(it.x - x, it.z - z) >= r * 2)
  );
}

function thing(season: Season, k: number): [key: ArchKey, tints: readonly number[], lo: number, hi: number] {
  if (season === 'winter') return ['snowman', SCARVES, 0.85, 1.15];
  if (season === 'autumn') return ['leafpile', [0xffffff], 0.75, 1.15];
  if (season === 'summer' && k % 2 === 0) return ['icecart', CARTS, 1, 1];
  return ['picnic', BLANKETS, 0.95, 1.05];
}

const CLOTH = [0xd9483b, 0x2f8f9d, 0xf0b63c, 0xffffff, 0xe98a6b, 0x6fae9a] as const;

/** What two things lie at a place on the beach. Always two, see above. */
function strand(season: Season, k: number): readonly [ArchKey, ArchKey] {
  if (season === 'winter') return k % 3 === 0 ? ['driftwood', 'snowman'] : ['driftwood', 'driftwood'];
  if (season === 'summer') return k % 5 === 4 ? ['sandcastle', 'beachball'] : k % 3 === 1 ? ['parasol', 'deckchair'] : ['parasol', 'towel'];
  if (season === 'spring') return k % 3 === 0 ? ['deckchair', 'beachball'] : k % 3 === 1 ? ['driftwood', 'sandcastle'] : ['towel', 'beachball'];
  return k % 3 === 0 ? ['deckchair', 'driftwood'] : ['driftwood', 'driftwood'];
}

/** Parasols and towels in summer, and what the sea left there in winter. */
function bathe(out: Item[], data: Tile, cutter: Cutter, season: Season): void {
  const rng = new Rng(hash(cutter.plan.seed, data.cx, data.cz, 62));
  // Where the places are, not what lies there: that is not the same in every season.
  const places: { x: number; z: number }[] = [];
  for (let k = 0; k < PITCHES * 6 && places.length < PITCHES; k++) {
    const x = (data.cx + rng.range(0.06, 0.94)) * CH;
    const z = (data.cz + rng.range(0.06, 0.94)) * CH;
    const yaw = rng.range(0, 6.283);
    const [t, u] = [rng.next(), rng.next()];
    if (!clear(data.items, places, x, z, ROOM) || cutter.open(x, z, ROOM, STRAND) !== 'beach') continue;
    const [one, two] = strand(season, places.length);
    places.push({ x, z });
    const [s, c] = [sin(yaw), cos(yaw)];
    const add = (key: ArchKey, a: number, f: number): void => void out.push({ arch: ARCH[key], x: x + s * a, z: z + c * a, yaw: yaw + (key === 'driftwood' ? f * 0.5 - 0.25 : 0), sx: 1, sy: 1, sz: 1, tint: key === 'driftwood' || key === 'sandcastle' ? 0xffffff : (key === 'snowman' ? SCARVES : CLOTH)[Math.floor(f * 4)]! });
    // The shade of a parasol falls on whoever lies beside it.
    add(one, one === 'parasol' ? -0.55 : -0.85, t);
    add(two, one === 'parasol' ? 0.6 : 0.75, u);
  }
}

/** The lowest ground where somebody lays a towel. */
const STRAND = -0.7;

/** A fountain or market stalls make a square, and a town square has something on it all year. */
const SQUARE: ReadonlySet<ArchKey> = new Set<ArchKey>(['marketstall', 'fountain']);
const TOWN: ReadonlySet<Area> = new Set<Area>(['oldtown', 'village', 'downtown']);
/** So many places of a square in one chunk, and this far apart. */
const CORNERS = 2;
const APART = 10;
/** Where the first and the second in a queue stand, metres in front of the middle of a kiosk. */
const QUEUE = [1.8, 2.7] as const;

type Stand = [key: ArchKey, tint: number, scale: number, folk?: Item['folk']];

/** The two things of a corner of a square. Winter has the stalls, and one stand for chestnuts in the first corner. When it is not Christmas, they sell pretzels. */
function market(season: Season, corner: number, j: number, christmas: boolean): Stand {
  if (season === 'winter') return j === 1 && corner === 0 ? ['chestnuts', 0xffffff, 1] : christmas ? ['xmasstall', 0xffffff, 1] : ['pretzelcart', corner ? 0x3f8f86 : 0xd9574a, 1];
  if (season === 'summer') return j === 0 ? ['icecart', CARTS[corner % CARTS.length]!, 1] : ['person', 0xffffff, 1, { held: 'icecream', day: true }];
  if (season === 'autumn') return j === 0 ? ['pumpkin', 0xffffff, 1.2] : ['crate', 0xffffff, 1];
  return ['planter', 0xffffff, 0.8];
}

/** What is in front of an ice cream kiosk: a queue in summer, and hardly anything the rest of the year. */
function queue(season: Season, j: number, tidy: boolean): Stand {
  if (season === 'summer') return ['person', 0xffffff, 1, { held: 'icecream', day: true }];
  if (season === 'winter') return ['snowman', SCARVES[j]!, 0.6];
  if (season === 'autumn') return j === 0 ? ['leafpile', 0xffffff, 0.5] : ['bin', 0x5f8f6a, 1];
  if (j === 0) return ['bin', 0x5f8f6a, 1];
  return tidy ? ['planter', 0x4b8a55, 0.46] : ['bag', 0x3b4252, 1];
}

const put = (out: Item[], [key, tint, s, folk]: Stand, x: number, z: number, yaw: number): void =>
  void out.push({ arch: ARCH[key], x, z, yaw, sx: s, sy: s, sz: s, tint, ...(folk && { folk }) });

/** Things that stand by something the plan has put there. Two for each place, see above. */
function anchored(out: Item[], data: Tile, cutter: Cutter, season: Season, date: Season): void {
  const rng = new Rng(hash(cutter.plan.seed, data.cx, data.cz, 63));
  const here = (x: number, z: number): boolean => Math.floor(x / CH) === data.cx && Math.floor(z / CH) === data.cz;

  // Stalls go by the calendar, but nobody sells ice cream in the snow.
  const stalls = season === 'winter' && date === 'summer' ? 'spring' : date;
  const corners: Item[] = [];
  for (const it of data.items) {
    if (corners.length >= CORNERS) break;
    if (!SQUARE.has(it.arch.key) || corners.some((q) => hypot(q.x - it.x, q.z - it.z) < APART)) continue;
    let placed = 0;
    for (let k = 0; k < 16 && placed < 2; k++) {
      const a = rng.range(0, 6.283);
      const d = rng.range(3.5, 9);
      const x = it.x + cos(a) * d;
      const z = it.z + sin(a) * d;
      const area = here(x, z) && clear(data.items, out, x, z, ROOM) ? cutter.open(x, z, ROOM) : null;
      if (!area || !TOWN.has(area)) continue;
      put(out, market(stalls, corners.length, placed++, cutter.plan.christmas), x, z, atan2(it.x - x, it.z - z));
    }
    if (placed > 0) corners.push(it);
  }

  for (const it of data.items) {
    if (it.arch.key !== 'icekiosk') continue;
    const [s, c] = [sin(it.yaw), cos(it.yaw)];
    const others = data.items.filter((q) => q !== it);
    QUEUE.forEach((d, j) => {
      const x = it.x + s * d * it.sz;
      const z = it.z + c * d * it.sz;
      if (!here(x, z) || !others.every((q) => hypot(q.x - x, q.z - z) >= 0.4 + Math.min(q.arch.w * q.sx, q.arch.d * q.sz) / 2) || !cutter.open(x, z, 0.1)) return;
      // Faces the window.
      put(out, queue(season, j, cutter.plan.real), x, z, it.yaw + Math.PI);
    });
  }
}

/** The things of the season for one chunk, in world coordinates. `season` is what the ground looks like and `date` what the calendar says: stalls do not wait for snow, snowmen do. */
export function dress(data: Tile, cutter: Cutter, season: Season, date: Season = season): Item[] {
  const out: Item[] = [];
  if (data.beach) bathe(out, data, cutter, season);
  if (out.length === 0) scatter(out, data, cutter, season);
  anchored(out, data, cutter, season, date);
  return out;
}

/** Picnics, snowmen and the like, under the trees. */
function scatter(out: Item[], data: Tile, cutter: Cutter, season: Season): void {
  const share = SHARE[data.area] ?? 0;
  if (share === 0) return;
  const trees = data.items.filter(crowned);
  if (trees.length === 0) return;
  const rng = new Rng(hash(cutter.plan.seed, data.cx, data.cz, 61));
  const x0 = data.cx * CH + INSET;
  const z0 = data.cz * CH + INSET;
  const x1 = x0 + CH - INSET * 2;
  const z1 = z0 + CH - INSET * 2;
  for (let k = 0; k < share * 4 && out.length < share; k++) {
    // Close to a tree: in the shade, and where the leaves are.
    const tree = rng.pick(trees);
    const a = rng.range(0, 6.283);
    const d = rng.range(2.4, 4.5);
    const x = tree.x + cos(a) * d;
    const z = tree.z + sin(a) * d;
    const yaw = rng.range(-0.9, 0.9);
    const tint = rng.next();
    const size = rng.next();
    if (x < x0 || z < z0 || x > x1 || z > z1 || !clear(data.items, out, x, z, ROOM)) continue;
    const area = cutter.open(x, z, ROOM);
    if (!area || !SHARE[area]) continue;
    const [key, tints, lo, hi] = thing(season, out.length + data.cx + data.cz);
    const s = lo + (hi - lo) * size;
    out.push({ arch: ARCH[key], x, z, yaw, sx: s, sy: s, sz: s, tint: tints[Math.floor(tint * tints.length)]! });
  }
}
