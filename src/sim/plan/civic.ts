/**
 * What a city needs one of: something that makes the light and a landfill, a building site, a hospital, police
 * and firemen, a prison, a school, playing fields, a cemetery, an airfield. Picks a block for each
 * once all streets are there, and lays it out. Pure: always the same for the same face.
 */
import { cos, hypot, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { paint } from '../fleet';
import { Act, type Held } from '../folk';
import type { Area } from './face';
import type { Item, Lot } from './fill';
import { SURFACE, paved } from './ground';
import type { Macro } from './macro';
import { ROADS, type Block, type Line } from './net';
import { largest, seat, type Plot, type Way, type Ways } from './plot';
import { centroid, type Pts } from './shape';
import { WALK } from './streets';

export const CIVIC = ['power', 'landfill', 'site', 'hospital', 'precinct', 'firestation', 'prison', 'school', 'sports', 'cemetery', 'airfield', 'wind', 'solar'] as const;
export type Civic = (typeof CIVIC)[number];

const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const HIVIS = [0xf08a2c, 0xf4d35e] as const;
const PETALS = [0xf2b8c6, 0xf4d35e, 0xffffff] as const;
const STONES = [0xc3bfb5, 0xaeb0ad, 0xd6d0c2] as const;
const BRICK = [0xd98f6c, 0xe6c79c, 0xc9b9a6] as const;
const WHITE = 0xffffff;

const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const GRAVEL = 0xcdbb94;
/** Where all wind turbines look, to the east and to the south. */
const WIND = [0.45, 0.89] as const;
const PAVING = 0xd2cabb;
const CONCRETE = 0xb8b3a6;
const DIRT = 0xb4946a;
const TURF = 0x6fb255;

const TOWN = new Set<Area>(['downtown', 'oldtown', 'suburbs']);
const HOMES = new Set<Area>(['suburbs']);
const WORKS = new Set<Area>(['downtown', 'industrial']);
const EDGE = new Set<Area>(['industrial', 'fields', 'meadow']);
const OPEN = new Set<Area>(['fields', 'meadow']);

interface Place {
  /** Metres along the road and away from it, and the smallest share of both that still works. */
  wide: number;
  deep: number;
  least: number;
  /** Share of the faces that have one, if there is a place for it. For the stations see `stationOf`. */
  share?: number;
  on: ReadonlySet<Area>;
  /** How well a block suits, 0 if not at all. `d` is how built up it is there. */
  suits: (b: Block, d: number) => number;
  /** Where vehicles come in from the road. With two of them the first is the way in: traffic keeps right. */
  ways: Ways;
  lay: (p: Plot, ways: readonly Way[]) => void;
}

/** One way in the middle, and one at each end. */
const middle = (wide: number): Ways => () => [[0, wide]];
const ends = (wide: number): Ways => (w) => [[4 - w / 2, wide], [w / 2 - 4, wide]];

const main = (b: Block): boolean => b.ring.some((s) => s.line.kind === 'link');
const beside = (b: Block, kind: Line['kind']): boolean => b.ring.some((s) => s.line.kind === kind);
/** Just outside of the houses. */
const edge = (d: number): number => (d > 0.5 ? 0 : 1 - Math.abs(d - 0.15));
/** Far from everybody. */
const lonely = (d: number): number => (d < 0.06 ? 1 : 0);

/** The largest ones choose first. */
const PLACES: Readonly<Record<Civic, Place>> = {
  airfield: { wide: 120, deep: 66, least: 0.8, share: 0.3, on: OPEN, suits: (_, d) => lonely(d), ways: middle(5.6), lay: airfield },
  prison: { wide: 82, deep: 72, least: 0.8, share: 0.3, on: OPEN, suits: (b, d) => lonely(d) * (beside(b, 'river') ? 0.6 : 1), ways: middle(6), lay: prison },
  power: { wide: 100, deep: 70, least: 0.8, on: OPEN, suits: (b, d) => lonely(d) * (beside(b, 'river') ? 1.6 : 1), ways: middle(6), lay: power },
  landfill: { wide: 84, deep: 64, least: 0.7, share: 0.35, on: EDGE, suits: (_, d) => edge(d), ways: middle(6), lay: landfill },
  sports: { wide: 76, deep: 56, least: 0.8, share: 0.5, on: HOMES, suits: () => 1, ways: (w) => [[5 - w / 2, 5]], lay: sports },
  hospital: { wide: 40, deep: 36, least: 0.9, share: 0.5, on: TOWN, suits: (b, d) => (main(b) ? 1 + d : beside(b, 'rail') ? 0 : 0.3), ways: ends(5), lay: hospital },
  school: { wide: 42, deep: 42, least: 0.85, share: 0.55, on: HOMES, suits: (b) => (beside(b, 'rail') ? 0 : 1), ways: ends(5), lay: school },
  cemetery: { wide: 44, deep: 42, least: 0.75, share: 0.45, on: HOMES, suits: (_, d) => 1.4 - d, ways: middle(3.2), lay: cemetery },
  precinct: { wide: 30, deep: 30, least: 0.95, share: 0.5, on: TOWN, suits: (b, d) => (main(b) ? 1 + d : 0.3), ways: (w) => [[w / 2 - 3.2, 4.8]], lay: precinct },
  // The doors are side by side, and so is the way out of them.
  firestation: { wide: 28, deep: 28, least: 0.9, share: 0.4, on: TOWN, suits: (b, d) => (main(b) ? 1.4 - d * 0.4 : 0.3), ways: middle(17), lay: firestation },
  site: { wide: 34, deep: 36, least: 0.85, share: 0.5, on: WORKS, suits: (_, d) => 0.5 + d, ways: middle(5.2), lay: site },
  wind: { wide: 110, deep: 80, least: 0.75, on: OPEN, suits: (_, d) => lonely(d), ways: middle(4.4), lay: wind },
  solar: { wide: 92, deep: 62, least: 0.75, on: OPEN, suits: (_, d) => (d > 0.4 ? 0 : 1 - d), ways: middle(4.4), lay: solar },
};
/** Stations come first. The other numbers stay what they were. */
const ORDER = (Object.entries(PLACES) as [Civic, Place][]).map(([name, q], n) => ({ name, q, n })).sort((a, b) => Number(isStation(b.name)) - Number(isStation(a.name)));

/** What makes the light: never more than two kinds in a region, and never side by side with those of the next one. */
type Station = 'power' | 'wind' | 'solar';
export function isStation(area: Area): area is Station {
  return area === 'power' || area === 'wind' || area === 'solar';
}
/** Faces along each side of a region. The last ones of each row and column stay without. */
const REGION = 3;
/** What there may be in a region. The large one is the rarest. */
const PAIRS: readonly (readonly [Station, Station])[] = [['wind', 'solar'], ['solar', 'wind'], ['wind', 'solar'], ['power', 'wind'], ['solar', 'power']];

/** The station that this face may have. Of two faces beside each other the one with more land and fewer houses gets it. */
export function stationOf(macro: Macro, i: number, j: number): Station | null {
  const { seed } = macro;
  const [ri, rj] = [Math.floor(i / REGION), Math.floor(j / REGION)];
  const row = j - rj * REGION;
  const column = i - ri * REGION;
  if (row > 1 || column > 1) return null;
  const full = (u: number): number => macro.wet(u, j) + macro.density(...macro.centre(u, j)) + 0.1 * hash01(seed, u, j, 761);
  const west = ri * REGION;
  if (column !== (full(west) <= full(west + 1) ? 0 : 1)) return null;
  return PAIRS[Math.floor(hash01(seed, ri, rj, 760) * PAIRS.length)]![row]!;
}

/** Blocks that are tried for each before it is given up. */
const TRIES = 6;
/** Metres to the middle of a block at the water within which a nuclear plant counts as standing by it. */
const COAST = 260;

/**
 * How far a place stays from the middle of a line, a little more than what fill.ts asks for in the
 * end. That one cannot be asked here: it knows the animals, and they know the whole world.
 */
const margin = (l: Line): number => (paved(l) ? l.half + WALK : l.kind === 'river' ? l.half + 14 : ROADS[l.kind] || l.kind === 'rail' ? l.half + 1.6 : 0.6) + 0.5;

/** Picks the blocks. `taken` are those that are kept free for something special. */
export function* found(macro: Macro, i: number, j: number, blocks: readonly Block[], area: Map<number, Area>, taken: ReadonlySet<Block>): Generator<undefined> {
  const { seed } = macro;
  const free = blocks.filter((b) => !taken.has(b) && !beside(b, 'shore'));
  const own = stationOf(macro, i, j);
  for (const { name, q, n } of ORDER) {
    if (isStation(name) ? name !== own : hash01(seed, i, j, 680 + n) >= (q.share ?? 0)) continue;
    const room = q.wide * q.deep * q.least * q.least;
    const list: [score: number, b: Block][] = [];
    // The cooling towers want water: a plant of that kind stands close to the sea or a lake where there is one, though not right at it.
    const coast = name === 'power' ? blocks.filter((b) => beside(b, 'shore')).map((b) => centroid(b.pts)) : [];
    for (const b of free) {
      if (b.use || b.area < room || !q.on.has(area.get(b.id) ?? 'fields')) continue;
      const [x, z] = centroid(b.pts);
      const s = q.suits(b, macro.density(x, z));
      // Not on a field of the size of a village: most of it would be left over.
      const wet = coast.some(([u, v]) => (u - x) * (u - x) + (v - z) * (v - z) < COAST * COAST) ? 1 : 0;
      if (s > 0) list.push([s + wet - b.area / 200000 + 0.8 * hash01(seed, b.id % 65536, i * 64 + j, 700 + n), b]);
    }
    list.sort((a, b) => b[0] - a[0]);
    for (const [, b] of list.slice(0, TRIES)) {
      yield;
      const limits = b.ring.map((s) => ({ pts: s.line.pts, keep: margin(s.line) }));
      if (!seat(b, limits, (l) => margin(l) + 0.4, q.wide, q.deep, q.least, q.ways)) continue;
      area.set(b.id, name);
      break;
    }
  }
}

export const isCivic = (area: Area): area is Civic => area in PLACES;

/** Lays a place out. False if its block has no room for it after all. */
export function civic(l: Lot): boolean {
  if (!isCivic(l.area)) return false;
  const q = PLACES[l.area];
  // Corners and platforms may have taken a little since the block was picked.
  const p = largest(l, q.wide, q.deep, q.least - 0.1, q.ways);
  if (!p) return false;
  q.lay(p, q.ways(p.wide));
  p.close();
  if (isStation(l.area)) cable(p);
  return true;
}

/**
 * Pieces of wall or fence all around, `inset` metres from the edge of a plot, with a gap for the
 * gate in the middle of the front. Returns half of the width and the near and far side.
 */
export function wall(p: Plot, key: ArchKey, inset: number, gate: number, tint = WHITE): [half: number, near: number, far: number] {
  const { w, d } = ARCH[key];
  let across = Math.floor((p.wide - 2 * inset) / w);
  // As many pieces to the left of the gate as to the right, and no more left out than it needs.
  if ((across - Math.ceil((gate - 0.1) / w)) % 2 !== 0) across--;
  const down = Math.floor((p.deep - 2 * inset) / w);
  const half = (across * w) / 2;
  const [near, far] = [inset, inset + down * w];
  for (let k = 0; k < across; k++) {
    const a = -half + (k + 0.5) * w;
    p.put(key, a, far, 0, 1, tint, 1, -0.02);
    if (Math.abs(a) > (gate + w) / 2 - 0.05) p.put(key, a, near, 0, -1, tint, 1, -0.02);
  }
  // The sides stand just outside of the ends of the front and the back. In line with them there would be no room at the corners.
  for (let k = 0; k < down; k++) for (const s of [-1, 1]) p.put(key, s * (half + d / 2 - 0.01), near + (k + 0.5) * w, s, 0, tint, 1, -0.02);
  return [half, near, far];
}

/**
 * The way in from the road and `to` metres into the plot, all of one colour. `on` is where the lane goes
 * from there, in pairs. Pads that look different must not lie on each other, other than on the base: they
 * are all at the same height.
 */
function drive(p: Plot, [a, wide]: Way, to: number, colour = ASPHALT, on: Pts = [], way: 'both' | 'in' | 'out' = 'both'): void {
  const surface = colour === GRAVEL ? SURFACE.loose : SURFACE.asphalt;
  p.pad(a - wide / 2, a + wide / 2, 0, to, surface, colour);
  p.drive(a, wide, [a, 0, ...(on.length > 0 ? on : [a, to - 1])], way, { surface, colour });
}

/** In at one end, along the front, and out at the other end. */
function loop(p: Plot, ways: readonly Way[], to: number, lane: number): void {
  const [i, o] = ways as [Way, Way];
  for (const w of ways) drive(p, w, to, ASPHALT, w === i ? [i[0], lane, o[0], lane, o[0], 0] : [o[0], lane, i[0], lane, i[0], 0], w === i ? 'in' : 'out');
}

const base = (p: Plot, surface: (typeof SURFACE)[keyof typeof SURFACE], colour: number): void => p.pad(-p.wide / 2, p.wide / 2, 0, p.deep, surface, colour, 0);

const FLEECE = [0xf2efe6, 0xe6dfcf, 0x6b5f55] as const;
/** Metres from one pylon to the next, and how many there may be. */
const SPANS = 26;
const PYLONS = 9;

const worker = (p: Plot, a: number, b: number, fa: number, fb: number, act: Act, held: Held = 'none'): void => p.someone(a, b, fa, fb, p.lot.rng.pick(HIVIS), { role: 'builder', act, held, day: true });

/** Pylons from the middle of a station towards the town that it feeds, as far as its block goes. */
function cable(p: Plot): void {
  const { lot } = p;
  const [x, z] = p.at(0, p.deep / 2);
  const [ex, ez] = p.at(1, p.deep / 2);
  const known = lot.town[0] !== 0 || lot.town[1] !== 0;
  const [tx, tz] = known ? lot.town : [ex - x, ez - z];
  const slant = Math.sqrt(0.5);
  // Straight there, or a little to one side of it if the block ends right behind the fence.
  for (const [dx, dz] of [[tx, tz], [slant * (tx - tz), slant * (tx + tz)], [slant * (tx + tz), slant * (tz - tx)]] as const) {
    let n = 0;
    for (let k = 1; k <= PYLONS; k++) if (lot.place('powerpylon', x + dx * k * SPANS, z + dz * k * SPANS, dx, dz, WHITE, 1, 1, 1, 1)) n++;
    if (n > 0) return;
  }
}

/** Open ground, a track, and a few very tall things that turn weather into light. */
function wind(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.grass, 0xa9bf6e);
  const mid = deep * 0.5;
  const spots: [a: number, b: number][] = [[-0.36, 0.27], [0.36, 0.27], [-0.17, 0.76], [0.2, 0.8]];
  if (wide > 86) spots.push([-0.42, 0.82], [0.44, 0.75]);
  for (const s of spots) [s[0], s[1]] = [s[0] * wide, s[1] * deep];
  const half = Math.max(...spots.map(([a]) => Math.abs(a))) + 1.3;
  // Along the middle, and from there to the foot of each of them.
  const [, broad] = ways[0]!;
  drive(p, ways[0]!, mid + 1.6, GRAVEL, [0, mid, half - 3, mid]);
  for (const s of [-1, 1]) p.pad(Math.min(s * half, (s * broad) / 2), Math.max(s * half, (s * broad) / 2), mid - 1.6, mid + 1.6, SURFACE.loose, GRAVEL);
  for (const [a, b] of spots) {
    p.pad(a - 1.3, a + 1.3, b < mid ? b : mid + 1.6, b < mid ? mid - 1.6 : b, SURFACE.loose, GRAVEL);
    p.round(a, b, 3.4, SURFACE.loose, GRAVEL);
    // All of them, everywhere, look into the same wind. It comes from where the camera is, so nobody sees them from the side.
    p.lot.place('windturbine', ...p.at(a, b), WIND[0], WIND[1], WHITE, 1, 1, 1, 0.1);
  }
  // The only house here belongs to a transformer.
  p.pad(broad / 2, 9.4, 3.4, 8, SURFACE.loose, GRAVEL);
  p.put('inverter', 6.6, 5.8, 0, -1, WHITE);
  p.put('powerpylon', 14, 5.8, 1, 0);
  p.pad(-9.6, -broad / 2, 3.4, 8, SURFACE.loose, GRAVEL);
  p.put('van', -6.2, 5.8, 1, 0, paint(rng, 'van'));
  worker(p, -5.2, 9.2, -0.4, 1, Act.Point);
  worker(p, -4, 9, -0.8, 1, Act.Rest, 'coffee');
  // Whoever comes up here comes for the view.
  seated(p, 7, mid - 3.4, 0, -1, rng.pick(CLOTHES), { held: 'none', day: true });
  p.put('bike', 9.2, mid - 3.2, 1, 0.3, rng.pick(CLOTHES));
  const clear = (a: number, b: number): boolean => Math.abs(a) > 3 && Math.abs(b - mid) > 2.6 && b > 9 && spots.every(([x, y]) => (Math.abs(a - x) > 2 || (b - y) * (b - mid) > 0) && hypot(a - x, b - y) > 4);
  for (let k = 0; k < 7; k++) {
    const [a, b] = [rng.range(-0.1, 0.36) * wide, rng.range(0.56, 0.95) * deep];
    if (clear(a, b)) p.put('sheep', a, b, rng.range(-1, 1), rng.range(-1, 1), rng.pick(FLEECE), rng.range(0.85, 1.05), 0.6);
  }
  for (let k = 0; k < 46; k++) {
    const [a, b] = [rng.range(-0.47, 0.47) * wide, rng.range(0.05, 0.97) * deep];
    if (clear(a, b)) p.put(k % 9 === 0 ? 'rock' : 'bloom', a, b, 0, 1, k % 9 === 0 ? rng.pick(STONES) : rng.pick(PETALS), rng.range(0.7, 1));
  }
}

/** Row behind row, all of them looking at the sun, and sheep instead of a lawn mower. */
function solar(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  base(p, SURFACE.grass, 0xa3b86a);
  const [half, , far] = wall(p, 'fence', 0.8, 8);
  const [, broad] = ways[0]!;
  drive(p, ways[0]!, far - 2, GRAVEL);
  for (const s of [-1, 1]) p.pad(Math.min(s * 15, (s * broad) / 2), Math.max(s * 15, (s * broad) / 2), 2.4, 8.6, SURFACE.loose, GRAVEL);
  for (const a of [6.6, 11]) p.put('inverter', a, 5.4, 0, -1, WHITE);
  p.put('transformer', 14.6, 5.4, 0, -1, WHITE);
  p.put('powerpylon', 21, 5.4, 1, 0);
  p.put('van', -7, 5.4, 1, 0, paint(rng, 'van'));
  const { w } = ARCH.solarrow;
  let n = 0;
  for (let b = 12.4; b < far - 1.4; b += 5.4) {
    for (const s of [-1, 1]) {
      let a = 3.4;
      for (; a + w < half - 1.2; a += w + 0.3) p.put('solarrow', s * (a + w / 2), b, 0, -1);
      for (; a + 4 < half - 1.2; a += 4.3) p.put('solarpanel', s * (a + 2), b, 0, -1);
    }
    if (++n !== 2) continue;
    // One lane is twice as wide. The grass in it is somebody's lunch.
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) p.put('sheep', s * rng.range(5, half - 4), b + rng.range(3.6, 6.6), rng.range(-1, 1), rng.range(-1, 1), rng.pick(FLEECE), rng.range(0.85, 1.05), 0.5);
    b += 4.4;
  }
  worker(p, -5.6, 10.2, 0, 1, Act.Sweep, 'broom');
  worker(p, 5, 8, 0, -1, Act.Use, 'hammer');
  worker(p, 3.2, 9.4, 1, 0.2, Act.Rest, 'coffee');
  for (let k = 0; k < 30; k++) p.put('bloom', (k % 2 ? 1 : -1) * rng.range(3.6, half - 1), rng.range(8.9, far - 1), 0, 1, rng.pick(PETALS), rng.range(0.6, 0.9));
}

/** The largest kettle for a long way around, with everything that belongs to it, and a very tidy lawn. */
function power(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  base(p, SURFACE.concrete, CONCRETE);
  const [half, , far] = wall(p, 'fence', 0.8, 8);
  const [, broad] = ways[0]!;
  const [row0, row1, aisle] = [5.6, 16.8, 11.2];
  drive(p, ways[0]!, 24, ASPHALT, [0, aisle, 5 - half, aisle]);
  // A bar across the lane, somebody who looks at badges, and a window for visitors.
  p.put('campbar', 0, 2.8, 0, -1);
  guard(p, 3.7, 3, 0, -1);
  p.put('visitors', 8, 5, 0, -1, WHITE);
  // Those who come by car stand in two rows with the lane between them.
  p.pad(1.6 - half, -broad / 2, 2.8, 19.6, SURFACE.asphalt, ASPHALT);
  for (let a = 3.4 - half; a < -5.4; a += 2.9) {
    for (const b of [row0, row1]) {
      p.pad(a - 1.5, a - 1.4, b - 2.5, b + 2.5, SURFACE.asphalt, LINE, 2);
      if (!rng.chance(0.66)) continue;
      const key = rng.pick(['car', 'sedan', 'estate', 'mini', 'electric'] as const);
      p.put(key, a, b, 0, rng.chance(0.5) ? 1 : -1, paint(rng, key), 1, 0.05);
    }
  }
  // Behind them, from left to right: two towers that make clouds, the round one, and the hall that hums.
  const towers = [8 - half, 22.6 - half] as const;
  for (const a of towers) p.put('coolingtower', a, far - 7.6, 0, -1, WHITE);
  p.put('reactor', (towers[1] + 6.5 + half - 21.8) / 2, far - 8.2, 0, -1, WHITE);
  p.put('turbinehall', half - 11.4, far - 7.6, 0, -1, rng.pick(BRICK));
  // What the hall makes leaves from here.
  const [y0, y1] = [8.4, Math.min(30, far - 15.4)];
  p.pad(12, half - 1.4, y0, y1, SURFACE.loose, GRAVEL);
  for (let b = y0 + 3; b < y1 - 1.6; b += 5) for (let a = 14.4; a < half - 11; a += 4.6) p.put('transformer', a, b, 0, -1, WHITE);
  for (const b of [y0 + 3.4, y1 - 3.4]) p.put('powerpylon', half - 5.6, b, 1, 0);
  worker(p, 13, y0 + 5.4, 1, 0, Act.Point);
  // A class that came to see it, and a guide who says that it is only hot water.
  p.someone(6.4, 10.6, 0, 1, 0x2f8f9d, { role: 'office', act: Act.Point, day: true });
  for (let k = 0; k < 6; k++) p.someone(5 + (k % 3) * 1.3, 12.4 + (k > 2 ? 1.2 : 0), 0, -1, rng.pick(CLOTHES), { role: 'pupil', act: k % 4 ? Act.Free : Act.Wave, held: 'none', day: true });
  // The lawn where they have lunch.
  const [g0, g1] = [21, far - 15.2];
  if (g1 - g0 > 3) {
    p.pad(1.6 - half, -broad / 2 - 0.4, g0, g1, SURFACE.grass, TURF);
    const m = (g0 + g1) / 2;
    for (let a = 4.6 - half; a < -6; a += 7.4) p.put('tree', a, m + 0.8, 0, 1, rng.pick(LEAVES), 0.8);
    for (let a = 8 - half; a < -6; a += 7.4) seated(p, a, m - 0.4, 0, -1, rng.pick(HIVIS), { role: 'builder', held: rng.chance(0.5) ? 'coffee' : 'book', day: true });
    for (let a = 3 - half; a < -5; a += 2.6) p.put('flowers', a, g0 + 0.7, 0, 1, rng.pick(PETALS), 0.8);
  }
  for (let k = 0; k < 4; k++) p.put('barrel', 4.4 + k * 0.9, 22.6, 0, 1, 0xf0c04a);
  worker(p, 5.4, 21.4, 0, 1, Act.Rest, 'coffee');
  worker(p, 2, 25.6, -1, 0.3, Act.Free);
  for (const [a, b] of [[4.6, 17.6], [2.2 - half, 20.4]] as const) p.put('floodlight', a, b, 0, 1);
}

/** Hills of what nobody wants any more, and a machine that never gets to the end of it. */
function landfill(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide } = p;
  base(p, SURFACE.loose, DIRT);
  drive(p, ways[0]!, 14, GRAVEL, [0, 14, 7, 14]);
  p.pad(-4.2, wide / 2 - 3, 11, 17, SURFACE.loose, GRAVEL);
  const [half, , far] = wall(p, 'fence', 0.8, 8);
  p.put('sitehut', 7, 4, 0, -1, 0xe8e2d2);
  p.put('refuse', -8, 5, 1, 0, paint(rng, 'refuse'));
  p.put('refuse', 13, 14, -1, 0, paint(rng, 'refuse'));
  compact(p, -half + 0.6, -4.2);
  for (let b = 22; b < far - 3.6; b += 8.4) {
    for (let a = -half + 5; a < half - 4; a += 8.8) {
      if (rng.chance(0.14)) continue;
      const turn = rng.range(0, 6.28);
      // The hills begin further back where the machine goes round.
      const back = b + (a < 1 ? 3.6 : 0);
      if (back >= far - 3.6) continue;
      p.put('trashheap', a + rng.range(-0.6, 0.6), back + rng.range(-0.6, 0.6),sin(turn), cos(turn), rng.pick([WHITE, 0xe6dcc8, 0xd8d2c4]), rng.range(0.8, 1.05), 0);
    }
  }
  for (let k = 0; k < 26; k++) p.put(rng.pick(['bag', 'bag', 'boxes', 'can', 'pallet', 'barrel', 'crate'] as const), rng.range(-half + 2, half - 2), rng.range(18, far - 1), 1, 0, rng.pick([0x3b4252, 0x5b6f8a, WHITE, 0x4b8a55]), 1, 0);
  for (const [a, b] of [[4, 9], [-1.5, 18.4]] as const) p.someone(a, b, 0, 1, rng.pick(HIVIS), { role: 'cleaner', act: Act.Sweep, held: 'broom', day: true });
}

/** Metres between the two rows of the compactor. */
const BOW = 7;
/** Metres that it needs beyond a row at the end where it starts to turn to the far row, at the other end, and to both sides of the middle: its nose swings out. */
const [NOSE, TAIL, SIDE] = [5.2, 8.8, 7];

/** The machine on the landfill goes round between `a0` and `a1`, always forwards. The lorries come in beside it. Without room to turn it stands still. */
function compact(p: Plot, a0: number, a1: number): void {
  const long = (a1 - a0 - NOSE - TAIL) / 2;
  const b = 6.7 + SIDE;
  const a = a1 - NOSE - long;
  const it = p.put('compactor', a, b - BOW / 2, 1, 0, 0xf0b23a);
  if (!it || long < 3) return;
  it.round = { half: long, over: -BOW };
  it.roam = long + TAIL;
  p.pad(a0, a1, b - SIDE, b + SIDE, SURFACE.loose, GRAVEL);
  p.keep((a0 + a1) / 2, b, (a1 - a0) / 2, SIDE);
}

/** Half a house, a crane above it, and more people who watch than who work. */
function site(p: Plot, ways: readonly Way[]): void {
  base(p, SURFACE.loose, DIRT);
  drive(p, ways[0]!, 8, GRAVEL);
  // Everything keeps to the fence, which only comes in whole pieces.
  const [half, , far] = wall(p, 'fence', 0.6, 8);
  p.put('shellhouse', -half + 6.4, far - 5.4, 0, -1);
  p.aloft(p.put('scaffold', -half + 6.4, far - 11.1, 0, -1), 3.92, 0, 1, HIVIS[1], { role: 'builder', act: Act.Use, held: 'hammer' });
  p.put('towercrane', 2.4, far - 5, -1, 0, 0xf0b23a);
  p.put('excavator', 8, 13, -1, 0.4, 0xf0a63a);
  p.put('sandpile', half - 4, far - 3, 0, 1, 0xe6cf96);
  p.put('sandpile', half - 4.4, far - 8, 0, 1, 0xc9a873);
  p.put('sitehut', half - 3.6, 3, 0, -1, 0x3a7ca5);
  for (const [a, b] of [[-3.6, 9], [-1.9, 9], [-2.6, 11]] as const) p.put('bricks', a, b, 0, 1, 0xc77b5a);
  for (const [a, b] of [[-7, 8.4], [-9, 8.6], [half - 3, 8]] as const) p.put('pallet', a, b, 0, 1);
  for (let k = 0; k < 4; k++) p.put('cone', -6.8 + k * 1.1,3 + (k % 2) * 0.8, 0, 1);
  p.someone(4.4, 12, 1, 0.3, HIVIS[0], { role: 'builder', act: Act.Point, day: true });
  p.someone(-5.4, 13.4, 0, 1, HIVIS[1], { role: 'builder', act: Act.Use, held: 'hammer', day: true });
  p.someone(1.6, 9.8, -1, 0, HIVIS[0], { role: 'builder', act: Act.Rest, held: 'coffee', day: true });
  p.someone(0.6, 10.6, 1, -0.3, HIVIS[1], { role: 'builder', act: Act.Rest, held: 'none', day: true });
  // Sand comes in, earth goes out, and lunch lies on a pile of planks.
  p.put('tipper', -10.6, 5, 1, 0, 0xf0b23a);
  p.put('woodpile', half - 3, 11, 1, 0);
  p.put('woodpile', half - 5.4, 14.2, 1, 0.1);
  for (const [a, b] of [[9.4, 20], [11, 20.2]] as const) p.put('bricks', a, b, 0.2, 1, 0xc77b5a);
  for (let k = 0; k < 3; k++) p.put('barrel', half - 1, 16.4 + k * 0.95, 0, 1, 0x5b6f8a);
  p.put('crate', 6.6, 18, 0, 1);
  p.put('boxes', -half + 1.4, 8.4, 1, 0);
  p.put('boxes', -half + 1.6, 9.4, 0.4, 1);
  if (p.put('table', half - 4.4, 7, 0, 1, 0xf0b23a)) for (const s of [-1, 1]) p.someone(half - 4.4 + s * 1.3, 7.2, -s, 0, HIVIS[0], { role: 'builder', act: s < 0 ? Act.Talk : Act.Chat, held: 'coffee', day: true });
  p.someone(-half + 3, 11.4, 1, 0.4, WHITE, { role: 'office', act: Act.Rest, held: 'book', day: true });
}

function hospital(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.paving, PAVING);
  // In on one side and out on the other. The ambulances wait at the door, and there is room to pass them.
  loop(p, ways, 3, 4.9);
  p.pad(-wide / 2 + 1.5, wide / 2 - 1.5, 3, 9.8, SURFACE.asphalt, ASPHALT);
  p.put('hospital', 0, 17.4, 0, -1, WHITE);
  for (const a of [-8, 1]) p.put('ambulance', a, 8.6, 1, 0, 0xf4d35e);
  for (const a of [-7, 7]) p.put('planter', a, 1.4, 0, -1, rng.pick(LEAVES));
  for (const a of [-3.4, 3.4]) p.put('bench', a, 1.4, 0, -1);
  p.someone(-3.7, 1.4, 0, -1, rng.pick(CLOTHES), { act: Act.Sit, day: true });
  p.someone(5.4, 10.3, 0, -1, WHITE, { role: 'nurse', act: Act.Rest, held: 'coffee' });
  p.someone(-5.2, 10.3,1, 0, WHITE, { role: 'nurse', act: Act.Free });
  // A garden to get well in.
  p.pad(-wide / 2 + 1, wide / 2 - 1, 26, deep - 0.5, SURFACE.grass, TURF);
  for (const a of [-13, -4.5, 5, 13]) p.put('tree', a, deep - 4.4, 0, 1, rng.pick(LEAVES), 0.9);
  for (const a of [-9, 0.4, 9.4]) p.put('bench', a, deep - 6, 0, -1);
  p.someone(9.2, deep - 6, 0, -1, rng.pick(CLOTHES), { act: Act.Sit, day: true });
  for (const a of [-11, 2.6, 11]) p.put('flowers', a, deep - 2, 0, 1, rng.pick(PETALS));
  // Beside the two wings: shade, a bench for whoever needs a moment, and the bicycles of the night shift.
  const side = (wide / 2 + 12) / 2;
  for (const s of [-1, 1]) {
    for (const b of [12.6, 21.4]) p.put('tree', s * side, b, 0, 1, rng.pick(LEAVES), 0.85);
    p.put('flowers', s * side, 14.6, s, 0, rng.pick(PETALS));
    seated(p, s * side, 17.4, s, 0, rng.pick(CLOTHES), { held: s < 0 ? 'flowers' : 'newspaper', day: true });
  }
  for (let k = 0; k < 3; k++) p.put('bike', -side, 19 + k * 0.75, 1, 0, rng.pick(CLOTHES));
  // Between the two ways, also where the plot is a little narrower.
  for (const a of [-9.6, 9.6]) p.put('planter', a, 1.4, 0, -1, rng.pick(LEAVES));
  // Those who come with flowers, and those who may go home with a balloon.
  for (const [a, h] of [[7.4, 'flowers'], [8.4, 'parcel'], [-7, 'balloon']] as const) p.someone(a, 10.5, a < 0 ? 1 : -1, 0, rng.pick(CLOTHES), { act: h === 'balloon' ? Act.Dance : Act.Free, held: h, day: true });
  p.someone(-9.6, deep - 7.2, 1, 0.2, WHITE, { role: 'nurse', act: Act.Talk, day: true });
  p.someone(-8.4, deep - 7.2, -1, 0.2, rng.pick(CLOTHES), { act: Act.Chat, held: 'none', day: true });
  p.someone(2.4, deep - 7.6, 0.5, 1, rng.pick(CLOTHES), { act: Act.Dance, held: 'none', day: true });
}

function precinct(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.paving, PAVING);
  // Past the station to the yard behind it, where they stand with the nose to the lane.
  const way = ways[0]!;
  const lane = (16.6 + deep - 5.5) / 2;
  drive(p, way, 16.8, ASPHALT, [way[0], lane, 4 - wide / 2, lane]);
  p.pad(-wide / 2 + 0.8, wide / 2 - 0.8, 16.8, deep - 0.6, SURFACE.asphalt, ASPHALT);
  p.put('policestation', -3.4, 11, 0, -1, 0xe6ecf2);
  for (let k = 0; k < 5; k++) p.put('police', -wide / 2 + 2.8 + k * 3, deep - 3.2, 0, -1, 0x2f6fb5);
  p.put('bench', -9.5, 2.8, 0, -1);
  p.put('planter', 3, 2.8, 0, -1, rng.pick(LEAVES));
  p.someone(-1.2, 3.4, 0, -1, 0x2f4a78, { role: 'police', act: Act.Rest, held: 'coffee' });
  p.someone(-9.2, 2.8, 0, -1, rng.pick(CLOTHES), { act: Act.Sit, day: true });
  p.someone(wide / 2 - 9, deep - 2.6, 1, 0, 0x2f4a78, { role: 'police', act: Act.Talk });
  p.someone(wide / 2 - 8, deep - 2.4, -1, -0.2,0x2f4a78, { role: 'police', act: Act.Chat });
  // In front of the door: flowers that nobody dares to pick, and people who have lost something.
  p.put('planter', -5.6, 2.8, 0, -1, rng.pick(LEAVES));
  for (const a of [-11.4, -8.4, 3.6]) p.put('flowers', a, 4.7, 0, 1, rng.pick(PETALS), 0.8);
  seated(p, 6.4, 2.8, 0, -1, rng.pick(CLOTHES), { held: 'newspaper', day: true });
  const queue = ['none', 'phone', 'bag', 'none'] as const;
  for (const [k, h] of queue.entries()) p.someone(-3.4 - k * 1.05, 4.5 + rng.range(-0.15, 0.1), 1, 0, rng.pick(CLOTHES), { act: k % 2 ? Act.Rest : Act.Free, held: h, day: true });
  p.someone(1.4, 1.8, -1, 0, 0x2f4a78, { role: 'police', act: Act.Point, held: 'none', day: true });
  p.someone(0.2, 1.8, 1, 0, rng.pick(CLOTHES), { role: 'tourist', act: Act.Free, day: true });
  for (const b of [7, 14.6]) p.put('tree', -wide / 2 + 1.5, b, 0, 1, rng.pick(LEAVES), 0.75);
  for (let k = 0; k < 3; k++) p.put('bike', 7.4, 7.4 + k * 0.8, 1, 0, rng.pick(CLOTHES));
  p.put('hydrant', 7.6, 5, 0, -1, 0xd9382e);
  // Evidence.
  for (const [a, b] of [[7, 13.4], [7.9, 13.7], [7.2, 14.5]] as const) p.put('boxes', a, b, 1, 0.3);
  p.put('trolley', 7.6, 15.6, 1, 0);
}

function firestation(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.paving, PAVING);
  // As wide as all doors. The last one is for whoever comes back.
  const [, w] = ways[0]!;
  p.pad(-w / 2, w / 2, 0, 8.8, SURFACE.asphalt, ASPHALT);
  p.drive(0, w, [5.4, 0, 5.4, 7.5], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  p.put('firehouse', 0, 14.4, 0, -1, 0xd98f6c);
  // Ready to go, with the nose to the road.
  p.put('engine', -5.4, 4.6, 0, -1, 0xd63a2f);
  p.put('engine', 0.4, 4.6, 0, -1, 0xd63a2f);
  for (const a of [-wide / 2 + 2.6, wide / 2 - 2.6]) p.put('hydrant', a, 2, 0, -1, 0xd9382e);
  // Behind it they practise, when they are not cooking.
  p.pad(-wide / 2 + 1, wide / 2 - 1, 21, deep - 0.6, SURFACE.concrete, CONCRETE);
  p.put('table', -7, deep - 3.6, 0, 1, 0xd9574a);
  p.put('grill', -3.4, deep - 3.6, 0, -1);
  p.someone(-3.4, deep - 2.7, 0, -1, 0xf0c04a, { role: 'builder', act: Act.Use, held: 'none' });
  for (let k = 0; k < 3; k++) p.put('barrel', 4 + k * 0.9, deep - 2.4, 0, 1, 0xd9574a);
  p.put('bike', 8, deep - 3, 0, 1, rng.pick(CLOTHES));
  p.someone(2.6, 5, -1, 0, 0xf0c04a, { role: 'builder', act: Act.Rest, held: 'coffee' });
  // Nobody can cook all day. The rest of it goes into staying in shape, and into dry socks.
  const fireman = (a: number, b: number, fa: number, fb: number, act: Act, held: Held = 'none'): void => p.someone(a, b, fa, fb, 0xf0c04a, { role: 'builder', act, held, day: true });
  if (p.put('weights', 10.6, deep - 5.4, -1, 0, WHITE)) fireman(9, deep - 5.4, 1, 0, Act.Dance);
  p.put('washline', 4.6, 22, 0, 1, 0xf0c04a);
  p.put('hoop', -wide / 2 + 2, 22.6, 1, 0);
  p.put('basketball', -wide / 2 + 5.4, 23.4, 0, 1);
  fireman(-wide / 2 + 4.8, 22.4, -1, 0, Act.Wave);
  for (let k = 0; k < 5; k++) p.put('cone', -3 + k * 1.5, 24.6 - (k % 2) * 0.5, 0, 1);
  fireman(-4.4, 24, 1, 0, Act.Free);
  p.put('bench', -1, deep - 1.6, 0, -1);
  // The corners in front belong to those who come to look at the engines.
  for (const s of [-1, 1]) {
    const a = s * (wide / 2 - 2.4);
    p.put('planter', a, 4.4, 0, -1, rng.pick(LEAVES));
    p.put('tree', a, 14, 0, 1, rng.pick(LEAVES), 0.85);
    p.put('flowers', a, 17, 1, 0, rng.pick(PETALS));
    seated(p, a, 7, 0, -1, rng.pick(CLOTHES), { held: s < 0 ? 'icecream' : 'none', day: true });
    for (let k = 0; k < 2; k++) p.someone(s * (wide / 2 - 4.2), 5.6 + k * 1.2, -s, 0.2, rng.pick(CLOTHES), { role: 'pupil', act: k ? Act.Wave : Act.Free, held: 'none', day: true });
  }
}

const STRIPES = 0xf08a2c;
const GUARD = 0x2f4a78;
const PLASTER = 0xd6cfbf;

/** Somebody who is locked up, and what they do about it. At night they are in their cells. */
const inmate = (p: Plot, a: number, b: number, fa: number, fb: number, act: Act, held: Held = 'none'): void => p.someone(a, b, fa, fb, STRIPES, { role: 'prisoner', act, held, day: true });
const guard = (p: Plot, a: number, b: number, fa: number, fb: number, held: Held = 'none'): void => p.someone(a, b, fa, fb, GUARD, { role: 'police', act: Act.Rest, held });

/** The wall, everything that goes on behind it to pass the time, and those who wait in front of it. */
function prison(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide } = p;
  base(p, SURFACE.loose, 0xc6b58e);
  drive(p, ways[0]!, 14);
  const [half, near, far] = wall(p, 'prisonwall', 3.4, 8, PLASTER);
  p.aloft(p.put('prisongate', 0, near, 0, -1, PLASTER, 1, -0.04), 6.1, 0, -1, GUARD, { role: 'police', act: Act.Rest, held: 'none' });
  // Each of them looks across the yard, and so does its light.
  for (const s of [-1, 1]) for (const b of [near + 3.4, far - 3.4]) p.aloft(p.put('watchpost', s * (half - 3.4), b, -s, b < far / 2 ? 1 : -1, PLASTER), 6.24, -s, b < far / 2 ? 0.6 : -0.6, GUARD, { role: 'police', act: Act.Rest, held: 'none' });
  // The blocks at the back look at the yard.
  const n = wide >= 78 ? 2 : 1;
  for (let k = 0; k < n; k++) p.put('cellblock', (k - (n - 1) / 2) * 24, far - 8.6, 0, -1, rng.pick(BRICK));
  const side = (near + far) / 2 - 4;
  p.put('cellblock', -half + 9.4, side, 1, 0, rng.pick(BRICK));

  // In front of the gate: a bar across the lane, and a window for the visitors, with a queue along the wall.
  p.put('campbar', 0, 1.5, 0, -1);
  guard(p, -3.6, 1.6, 0, -1);
  if (p.put('visitors', 8.4, 1.6, 0, -1, PLASTER)) {
    const held = ['parcel', 'flowers', 'none', 'phone', 'bag'] as const;
    for (const [k, h] of held.entries()) p.someone(11.7 + k * 1.05, 0.9 + rng.range(-0.15, 0.15), -1, 0, rng.pick(CLOTHES), { act: k % 2 ? Act.Rest : Act.Free, held: h, day: true });
  }
  seated(p, -7.4, 1.9, 0, -1, rng.pick(CLOTHES), { held: 'book', day: true });

  // The van has come through the gate, and stands clear of the lane.
  p.put('van', 5, near + 8.4, 0, -1, 0x385880);
  guard(p, 4.6, near + 4, -1, 0);

  // A court with lines, and hoops without nets. Two of them run around each other all day.
  const long = Math.min(11, (half - 5) / 2);
  const [a, b] = [Math.max(half * 0.42, long + 2), near + 17.4];
  p.pad(a - long, a + long, b - 6, b + 6, SURFACE.concrete, 0xc4806a);
  const line = (a0: number, a1: number, b0: number, b1: number): void => p.pad(a0, a1, b0, b1, SURFACE.concrete, LINE, 2);
  const [out, up] = [long - 0.7, 5.3];
  for (const s of [-1, 1]) {
    line(a - out, a + out, b + s * up - 0.07, b + s * up + 0.07);
    line(a + s * out - 0.07, a + s * out + 0.07, b - up + 0.07, b + up - 0.07);
    line(a + s * (out - 4) - 0.07, a + s * (out - 4) + 0.07, b - 1.8, b + 1.8);
    for (const u of [-1.8, 1.8]) line(Math.min(a + s * (out - 0.07), a + s * (out - 4.07)), Math.max(a + s * (out - 0.07), a + s * (out - 4.07)), b + u - 0.07, b + u + 0.07);
    p.put('hoop', a + s * (long - 0.8), b, -s, 0);
    p.rounds(a + s * (out - 6.2), b - 2.2 * s, 1.7, 1, 2.1, STRIPES, { role: 'prisoner', act: Act.Free, held: 'none', day: true });
    inmate(p, a + s * (out - 2.6), b + 1.1 * s, s, -0.4, Act.Wave);
  }
  line(a - 0.07, a + 0.07, b - up + 0.07, b + up - 0.07);
  p.put('basketball', a + 0.8, b + 0.7, 0, 1);
  inmate(p, a + 1.7, b + 1, -1, -0.3, Act.Free);
  seated(p, a - 2.4, b - 7.4, 0, 1, STRIPES, { role: 'prisoner', held: 'none', day: true });
  p.put('floodlight', a + long - 2, b - 7.6, 0, 1);

  // Cabbages, sunflowers and somebody in the same stripes who keeps the birds away.
  const [bed0, bed1] = [near + 3, side - 12];
  if (bed1 - bed0 > 3.4) {
    const [g0, g1] = [-half + 6.4, -6.6];
    p.pad(g0, g1, bed0 - 0.6, bed1 + 0.4, SURFACE.loose, 0x8f6b48);
    for (let y = bed0; y < bed1; y += 1.7) {
      const row = Math.round((y - bed0) / 1.7);
      for (let x = g0 + 1.4; x < g1 - 1; x += 2.3) {
        if (row === 2 && Math.abs(x - (g0 + g1) / 2) < 1.2) continue;
        p.put(row === 0 ? 'sunflower' : 'cabbage', x, y + (row === 0 ? 0.1 : 0), 0, 1, row === 0 ? WHITE : rng.pick([0x9ccb6a, 0x7fb35a, 0xa98bb8]), row === 0 ? 0.8 : 1, 0.02);
      }
    }
    if (bed1 - bed0 > 5) p.put('scarecrow', (g0 + g1) / 2, bed0 + 3.4, 0, 1, STRIPES, 1, 0.02);
    inmate(p, g0 + 3.7, bed0 + 2.5, 0, 1, Act.Hoe, 'hoe');
    inmate(p, g1 - 3.2, Math.min(bed0 + 6, bed1 - 0.8), 0, -1, Act.Hoe, 'hoe');
    guard(p, -5.4, bed1 - 1, -1, 0.2, 'coffee');
  }

  // Between the court and the blocks at the back.
  const [y0, y1] = [near + 24.6, far - 14.4];
  const deep = y1 - y0;
  const left = -half + 15.4;
  const mid = (y0 + y1) / 2;
  if (deep > 8.4) {
    // Round and round, always the same way. The grass in the middle is doing well.
    const r = Math.min(6, deep / 2 - 1.6);
    const c = left + r + 6.6;
    p.round(c, mid, r + 1, SURFACE.loose, 0xa98a5e);
    p.round(c, mid, r - 1, SURFACE.grass, TURF, 2);
    p.rounds(c, mid, r, r > 5 ? 10 : r > 3.8 ? 7 : 5, 0.9, STRIPES, { role: 'prisoner', act: Act.Free, held: 'none', day: true });
    guard(p, c, mid, 0, -1);
    // Whoever has had enough of that lifts something.
    const w0 = c + r + 3.4;
    const w1 = Math.min(half - 3, w0 + 14.4);
    if (w1 - w0 > 6 && deep > 9) {
      p.pad(w0, w1, mid - 4.4, mid + 4.4, SURFACE.concrete, CONCRETE);
      let k = 0;
      for (let x = w0 + 1.8; x < w1 - 1; x += 3.4) for (const s of [-1, 1]) {
        if (!p.put('weights', x, mid + s * 2.4, 0, -s, WHITE)) continue;
        inmate(p, x + (k % 2 ? 0.3 : -0.2), mid + s * 0.8, 0, s, k++ % 2 ? Act.Rest : Act.Dance);
      }
      guard(p, w0 - 1.2, mid + 3.6, 1, -0.3);
    }
    // And whoever has had enough of that plays cards, always with the same four aces.
    for (let x = w1 + 4, k = 0; x < half - 4; x += 5.6, k++) {
      const y = mid + (k % 2 ? 2.6 : -2.2);
      if (!p.put('table', x, y, 0, 1, rng.pick([0x7d8a6a, 0x8a7a66]))) continue;
      for (const s of [-1, 1]) inmate(p, x + s * 1.3, y + 0.2, -s, 0, s < 0 ? Act.Talk : Act.Chat);
    }
    p.put('floodlight', c + r + 2.2, y1 - 0.8, 0, -1);
  }
  // Sheets on the line, for as long as nobody ties them together.
  for (const [k, y] of [y1 - 1.6, y1 - 4.4, y1 - 7.2].entries()) if (y > Math.max(y0, side + 1)) {
    if (!p.put('washline', left + 2.4, y, 0, 1, rng.pick([WHITE, 0xbcd3e6, STRIPES]))) continue;
    if (k === 1) inmate(p, left + 1.6, y - 1.1, 0, 1, Act.Use);
  }
  for (const k of [0, 1, 2]) if (rng.chance(0.8)) seated(p, a - 6 + k * 5, y0 + 0.4, 0, -1, STRIPES, { role: 'prisoner', held: k === 1 ? 'book' : 'none', day: true });

  // Behind the side block is the kitchen, with its bins. It smells of cabbage.
  const [k0, k1] = [-half + 5.6, (n === 2 ? -23.4 : -11.4) - 0.6];
  const door = side + 11.6;
  if (k1 - k0 > 3 && far - 6 - door > 5) {
    p.pad(k0 - 0.6, k1, door, far - 6, SURFACE.concrete, CONCRETE);
    for (let x = k0; x < k1 - 0.5; x += 0.95) p.put('bin', x, door + 0.8, 0, 1, rng.pick([0x4b8a55, 0x5b6f8a, 0x4b8a55]), 1, 0.02);
    for (const [x, y] of [[0.6, 4], [2, 4.2], [0.8, 5.5]] as const) p.put('crate', k0 + x, door + y, 0, 1, WHITE, 0.8);
    p.put('boxes', k0 + 2.2, door + 5.5, 1, 0.4);
    p.someone(k0 + 3, door + 2.4, -0.4, -1, WHITE, { role: 'cook', act: Act.Rest, held: 'coffee', day: true });
    inmate(p, k0 + 1.4, door + 2.6, 0, 1, Act.Sweep, 'broom');
  }
  // In the other corner they build sheds. One of them has a tunnel under it, but nobody has found out yet.
  const s0 = (n === 2 ? 23.4 : 11.4) + 1;
  if (half - 5.4 - s0 > 3.4) {
    p.put('shed', s0 + 2, far - 8.6, 0, -1, 0x7d6a58);
    p.put('pallet', s0 + 1, far - 12, 0, 1);
    p.put('pallet', s0 + 4.6, far - 11.4, 0, 1);
    inmate(p, s0 + 2.5, far - 12, 1, 0, Act.Use, 'hammer');
    inmate(p, s0 + 3.4, far - 10.8, -1, -0.4, Act.Talk);
  }
}

/** A bench and somebody on it. */
function seated(p: Plot, a: number, b: number, fa: number, fb: number, tint: number, folk: NonNullable<Item['folk']>): void {
  if (p.put('bench', a, b, fa, fb)) p.someone(a, b, fa, fb, tint, { ...folk, act: Act.Sit });
}

function school(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.paving, PAVING);
  // The bus stops at the door, and whoever is late passes it.
  loop(p, ways, 0.6, 2.7);
  p.pad(-wide / 2 + 1, wide / 2 - 1, 0.6, 7.2, SURFACE.asphalt, ASPHALT);
  p.put('schoolbus', -4, 5.8, 1, 0, paint(rng, 'schoolbus'));
  p.put('school', 0, 13, 0, -1, rng.pick(BRICK));
  for (const a of [-14.5, 14.5]) p.put('tree', a, 9, 0, 1, rng.pick(LEAVES), 0.85);
  for (const a of [13.2, 15.2, 17.2]) p.put('bike', a, 13, 0, 1, rng.pick(CLOTHES));
  // The yard, with something for every age.
  p.pad(-wide / 2 + 1, 1, 21, deep - 0.8, SURFACE.concrete, 0xc98f7a);
  p.pad(1, wide / 2 - 1, 21, deep - 0.8, SURFACE.loose, 0xe6d3a0);
  p.put('goal', -wide / 2 + 3, deep - 9.5, 1, 0);
  p.put('football', -8, deep - 9, 0, 1);
  p.put('playtower', 6, deep - 5, 0, -1, 0xe4574c);
  p.put('swing', 12.4, deep - 4, 0, -1, 0x2f7fa8);
  p.put('trampoline', 8, deep - 11.6, 0, 1, 0xf4b942);
  for (const a of [-13, -6]) p.put('bench', a, 22, 0, 1);
  p.put('hoop', -3, deep - 2.2, 0, -1);
  p.put('basketball', -3.4, deep - 5, 0, 1);
  p.put('picnic', wide / 2 - 4, 23.4, 0, 1, 0xd9574a);
  for (const a of [4, 7]) p.put('planter', a, 21.6, 0, 1, rng.pick(LEAVES));
  // In front the last ones are counted before the bus leaves without them.
  const side = (wide / 2 + 11) / 2;
  for (const s of [-1, 1]) {
    p.put('flowers', s * side, 11.4, 0, 1, rng.pick(PETALS));
    p.put('hedge', s * (wide / 2 - 1), 14, 1, 0, 0x4b8a55);
    p.put('hedge', s * (wide / 2 - 1), 18.2, 1, 0, 0x4b8a55);
  }
  for (const a of [-13.2, -15.2]) p.put('bike', a, 13, 0, 1, rng.pick(CLOTHES));
  for (let k = 0; k < 5; k++) p.someone(-9 + k * 1.05, 7.75, 1, 0, rng.pick(CLOTHES), { role: 'pupil', act: k % 2 ? Act.Free : Act.Rest, held: k % 2 ? 'bag' : 'none', day: true });
  p.someone(-3, 7.8, -1, 0, rng.pick(CLOTHES), { role: 'office', act: Act.Point, day: true });
  seated(p, side, 16.4, -1, 0, rng.pick(CLOTHES), { held: 'phone', day: true });
  // Everybody has a spot of their own: clear of the ball, the trampoline, the teacher and each other.
  const spots: [a: number, b: number, r: number][] = [[8, deep - 11.6, 2.6], [-8, deep - 9, 1.2], [-9.4, 23.4, 1.2], [-3.2, deep - 4, 2.2]];
  for (let k = 0; k < 9; k++) {
    for (let t = 0; t < 6; t++) {
      const [a, b] = [rng.range(-wide / 2 + 5, wide / 2 - 4), rng.range(24, deep - 7)];
      if (spots.some(([x, y, r]) => hypot(a - x, b - y) < r)) continue;
      spots.push([a, b, 1.2]);
      p.someone(a, b, rng.range(-1, 1), 1, rng.pick(CLOTHES), { role: 'pupil', act: k % 3 ? Act.Dance : Act.Free, held: 'none', day: true });
      break;
    }
  }
  p.someone(-9.4, 23.4, 0, 1, rng.pick(CLOTHES), { role: 'office', act: Act.Rest, held: 'coffee', day: true });
}

function sports(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide, deep } = p;
  base(p, SURFACE.grass, 0x83bb62);
  // The field, with white lines on it.
  const [half, b0, b1] = [Math.min(30, wide / 2 - 7), 12, deep - 5];
  // Beside the first stand everybody parks on the gravel, in one row behind the lane.
  const [way, stand] = [ways[0]!, -19.8];
  drive(p, way, 0.4, GRAVEL, [way[0], 3.2, stand - 1.4, 3.2]);
  p.pad(-wide / 2 + 0.6, stand, 0.4, 11, SURFACE.loose, GRAVEL);
  for (let a = -wide / 2 + 2; a < Math.min(stand - 1, 5 - half); a += 2.8) if (rng.chance(0.7)) {
    const key = rng.pick(['car', 'sedan', 'estate'] as const);
    p.put(key, a, 8.6, 0, rng.chance(0.5) ? 1 : -1, paint(rng, key), 1, 0.05);
  }
  const mid = (b0 + b1) / 2;
  const mark = (x0: number, x1: number, y0: number, y1: number): void => p.pad(x0, x1, y0, y1, SURFACE.grass, LINE);
  for (const b of [b0, b1]) mark(-half, half, b - 0.12, b + 0.12);
  for (const a of [-half, 0, half]) mark(a - 0.12, a + 0.12, b0, b1);
  for (const s of [-1, 1]) {
    const box = s * (half - 7);
    mark(box - 0.12, box + 0.12, mid - 8, mid + 8);
    for (const b of [mid - 8, mid + 8]) mark(Math.min(box, s * half), Math.max(box, s * half), b - 0.12, b + 0.12);
    p.put('goal', s * (half + 0.8), mid, -s, 0);
    for (const b of [b0 - 2.4, b1 + 2]) p.put('floodlight', s * (half - (b < mid ? 9 : 6)), b, 0, b < mid ? 1 : -1);
    p.put('grandstand', s * 10.4, 5.4, 0, 1, s < 0 ? 0x2f7fa8 : 0xd9574a);
  }
  p.put('scoreboard', half + 4.4, b0 + 3, -1, 0.3);
  p.put('football', 2.2, mid + 1, 0, 1);
  p.put('kiosk', wide / 2 - 8, 5, 0, -1, 0xd9574a);
  for (const shirt of [0xd9574a, 0x2f7fa8]) {
    const s = shirt === 0xd9574a ? -1 : 1;
    p.someone(s * (half - 1.4), mid, -s, 0, 0xf4d35e, { role: 'sport', act: Act.Rest, held: 'none', day: true });
    for (let k = 0; k < 6; k++) p.someone(s * rng.range(1.5, half - 8), rng.range(b0 + 2, b1 - 2), -s, rng.range(-0.6, 0.6), shirt, { role: 'sport', act: Act.Free, held: 'none', day: true });
  }
  p.someone(0.8, mid - 2, 1, 0.6, 0x2c2f3a, { role: 'sport', act: Act.Point, held: 'none', day: true });
}

/** Rows of stones under old trees. Whoever lies here does not lie still for ever. */
function cemetery(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { deep } = p;
  base(p, SURFACE.grass, 0x7fa860);
  const [half, , far] = wall(p, 'hedge', 0.8, 5, 0x4b8a55);
  drive(p, ways[0]!, far - 6.6, GRAVEL);
  p.pad(-half + 2, half - 2, deep / 2 - 1.2, deep / 2 + 1.2, SURFACE.loose, GRAVEL);
  p.put('crypt', 0, far - 3.4, 0, -1, 0xd6d0c2);
  for (const s of [-1, 1]) {
    p.put('bigtree', s * (half - 3), far - 3, 0, 1, rng.pick(LEAVES), 0.85);
    p.put('poplar', s * 3.2, 3.6, 0, 1, 0x4b8a55, 0.8);
    p.put('bench', s * 2.8, deep / 2 - 2.4, -s, 0);
  }
  for (let b = 6; b < far - 1.6; b += 3.2) {
    if (Math.abs(b - deep / 2) < 2.4) continue;
    for (let a = 5.4; a < half - 1; a += 2) {
      for (const s of [-1, 1]) {
        if (rng.chance(0.1)) continue;
        if (p.put('grave', s * a, b, 0, -1, rng.pick(STONES), 1, 0) && rng.chance(0.12)) p.put('bloom', s * a + 0.95, b - 0.9, 0, 1, rng.pick(PETALS), 0.6, 0);
      }
    }
  }
  p.someone(-4.4, deep / 2 + 1.6, 0, -1, 0x3b4252, { role: 'smart', act: Act.Rest, held: 'flowers', day: true });
  p.someone(4.2, 9, 1, 0, 0x5b8e55, { role: 'cleaner', act: Act.Sweep, held: 'broom', day: true });
}

/** A strip that small aeroplanes manage to leave, most of the time. */
function airfield(p: Plot, ways: readonly Way[]): void {
  const { rng } = p.lot;
  const { wide } = p;
  base(p, SURFACE.grass, 0x9cc068);
  // Up to the aeroplanes, and along them to the pumps.
  drive(p, ways[0]!, 21, ASPHALT, [0, 18.6, wide * 0.3, 18.6]);
  p.pad(2.8, wide * 0.3 - 8, 16.4, 21, SURFACE.asphalt, ASPHALT);
  const [, , far] = wall(p, 'fence', 0.6, 8);
  const strip = far - 9;
  // On a short field the aeroplanes stand right beside it.
  const apron = Math.min(30, strip - 7.5);
  p.pad(-wide / 2 + 2, wide / 2 - 2, strip - 7, strip + 7, SURFACE.asphalt, 0x63676f);
  p.pad(-wide / 2 + 12, wide / 2 - 12, 21, apron, SURFACE.concrete, CONCRETE);
  for (const s of [-1, 1]) p.pad(s * (wide / 2 - 17) - 3, s * (wide / 2 - 17) + 3, apron, strip - 7, SURFACE.asphalt, ASPHALT);
  // On a short one there is only room for the first, beside the way in.
  const paints = [0x8fb0c4, 0xd9b36c, 0xa9b8a0] as const;
  p.put('hangar', -wide * 0.3, 12, 0, 1, rng.pick(paints));
  const second = p.put('hangar', Math.min(-wide * 0.3 + 21, -14), 12, 0, 1, rng.pick(paints)) !== null;
  p.put('controltower', 10, 11, 0, 1, WHITE);
  p.pad(wide * 0.3 - 8, wide * 0.3 + 8, 2.5, 21, SURFACE.asphalt, ASPHALT);
  p.put('fuelroof', wide * 0.3, 13.6, 0, 1, 0x3f8f86);
  for (const a of [-3.3, 0, 3.3]) p.under('pump', wide * 0.3 + a, 13.6, 0, 1, 0x3f8f86);
  p.put('fuelshop', wide * 0.3, 6.4, 0, 1, 0x3f8f86);
  for (const a of [-wide * 0.3, -wide * 0.12, wide * 0.06, wide * 0.24]) if (rng.chance(0.85)) p.put('lightplane', a, 26, rng.range(-0.4, 0.4), 1, rng.pick([0xe4574c, 0x2f7fa8, 0xf4b942, 0xf2efe6]));
  p.put('lightplane', -wide * 0.36, strip, 1, 0, 0xe4574c);
  for (const s of [-1, 1]) p.put('windsock', s * (wide / 2 - 5), strip - 10, 1, 0, 0xf08a2c);
  for (let a = -wide / 2 + 10; a < wide / 2 - 8; a += 12) for (const b of [strip - 8.2, strip + 8.2]) p.put('can', a, b, 0, 1, 0xf4d35e);
  for (let k = 0; k < 4; k++) p.put('gasbottle', 17 + k * 0.6, 7.6, 0, 1, 0xd9574a);
  p.someone(-wide * 0.12 + 5.6, 24, -1, 0.4, 0x3d5a80, { role: 'smart', act: Act.Point, day: true });
  p.someone(8, 15.4, 0.2, 1, 0xf08a2c, { role: 'builder', act: Act.Wave, held: 'none', day: true });
  p.put('car', 5, 5, 0, 1, paint(rng, 'car'));
  // Where there is no second hangar, whoever flies has parked. The lane goes in between the road and the row.
  if (!second) {
    p.pad(-14.6, -2.8, 2.6, 12.8, SURFACE.asphalt, ASPHALT);
    for (let a = -13; a < -4; a += 2.9) {
      p.pad(a - 1.5, a - 1.4, 8, 12.6, SURFACE.asphalt, LINE, 2);
      const key = rng.pick(['car', 'estate', 'cabrio', 'classic'] as const);
      if (rng.chance(0.8)) p.put(key, a, 10.2, 0, rng.chance(0.5) ? 1 : -1, paint(rng, key), 1, 0.05);
    }
    for (const a of [-12, -8, -5]) p.put('planter', a, 14.2, 0, 1, rng.pick(LEAVES));
  }
  // A terrace with cake and a view. Most of those who sit there have never flown.
  const [t0, t1] = [14.4, wide * 0.3 - 9.4];
  if (t1 - t0 > 3) {
    p.pad(t0, t1, 8.8, 15.4, SURFACE.paving, PAVING);
    for (let a = t0 + 1.6; a < t1 - 0.8; a += 3.4) for (const b of [10.6, 13.6]) {
      if (!p.put('table', a, b, 0, 1, rng.pick([0xe4574c, 0xf4b942, 0x2f8f9d]))) continue;
      p.someone(a + 1.32, b + 0.3, -1, 0.4, rng.pick(CLOTHES), { act: Act.Rest, held: b < 12 ? 'coffee' : 'icecream', day: true });
    }
    for (let a = t0 + 0.8; a < t1; a += 1.5) p.someone(a, 15.9, rng.range(-0.4, 0.4), 1, rng.pick(CLOTHES), { act: rng.chance(0.4) ? Act.Film : Act.Wave, held: 'none', day: true });
  }
  // On the grass beside the pumps stands one that has been nearly finished for years.
  const corner = (wide * 0.3 + 8 + wide / 2) / 2;
  if (p.put('lightplane', corner, 14, 0.2, 1, 0xb9c4c8)) {
    p.someone(corner + 2.4, 11.6, -0.8, 1, 0xf08a2c, { role: 'builder', act: Act.Use, held: 'hammer', day: true });
    for (let k = 0; k < 3; k++) p.put('crate', corner - 3.4 + k * 1.4, 8.6, 0, 1, WHITE, 0.8);
    p.put('barrel', corner + 2, 8.6, 0, 1, 0x3f8f86);
  }
  // Around the doors of the hangar lies what did not fit in.
  const door = 9.6 - wide * 0.3 + 1.2;
  p.put('pallet', door, 17.4, 0, 1);
  p.put('barrel', door + 0.2, 15.8, 0, 1, 0xd9574a);
  p.put('boxes', door + 0.1, 14.8, 0.3, 1);
  p.someone(-wide * 0.3 + 3, 21, 0.2, 1, 0xf08a2c, { role: 'builder', act: Act.Rest, held: 'coffee', day: true });
  for (const s of [-1, 1]) p.someone(-wide * 0.3 - 3.4 + s * 0.6, 21.4, -s, 0, 0x3d5a80, { role: 'smart', act: s < 0 ? Act.Talk : Act.Chat, held: 'none', day: true });
  // Everything between the runway and the rest is a meadow, cut twice a year.
  for (let k = 0; k < 40; k++) {
    const [a, b] = [rng.range(6 - wide / 2, wide / 2 - 6), k % 3 ? rng.range(apron + 1, strip - 9.4) : rng.range(1.6, 14)];
    if (k % 3 ? Math.abs(Math.abs(a) - wide / 2 + 17) > 4 && strip - 9.4 > apron + 1 : a > 9 || a < -15) p.put('bloom', a, b, 0, 1, rng.pick(PETALS), rng.range(0.7, 1));
  }
}
