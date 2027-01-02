/**
 * Makes a map for the game out of a piece of a real city.
 *
 *   node tools/cities/convert.ts <recipe.json> <osm.json> <terrain.tif> <out.json> [<surface.tif> <terrain.tif> ...]
 *
 * A large city becomes several files: `out.json` with what is always needed, and next to it one for each of its sheets.
 *
 * `osm.json` is an answer of the Overpass API with `out geom`, `terrain.tif` a height model in metres, in
 * UTM or in degrees, one value of 32 bits per place and not packed. Pairs of a model of the surface and one of the
 * terrain say how high the houses are; without them that is guessed. Where to get both: docs/cities.md. Nothing is
 * downloaded here, and nothing depends on chance: the same files always give the same map.
 */
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Graph, area2, away, dist, inside, lengthOf, outline, simplify, type Edge, type Knot, type Ring, type XZ } from './graph.ts';
import { lay, profiles, type Profile, type Way, limit } from './bed.ts';
import { Split, type Meet, type Net } from '../../src/cities/split.ts';
import { pack } from '../../src/cities/heights.ts';
import { FLOORS } from '../../src/sim/plan/floors.ts';
import { BANK } from '../../src/sim/plan/bank.ts';
import { PAINTED } from '../../src/cities/paints.ts';
import { frame, type Thing } from './place.ts';
import { narrow, strip, type Median } from './median.ts';
import { behind as inFront, fronts } from './fronts.ts';
import { KINDS, kindOf, tagOf } from './shops.ts';

interface Recipe {
  name: string;
  /** Latitude and longitude. The run begins close to here. */
  origin: [number, number];
  /** Blocks whose middle lies in this outline can be played in. */
  around: [number, number][];
  /** Outlines in which the streets stay exactly as they are: dead ends, both carriageways, the blocks between them. */
  exact?: [number, number][][];
  /**
   * In all of the part that is played in, the streets stay as they are in the map, the houses follow them where they bend,
   * and a hill is green only where something grows. Unlike in `exact` the game still adds things of its own there. In the
   * boxes of `except`, in metres of the game from west and north to east and south, the streets are made simpler as elsewhere.
   */
  faithful?: { except: { why: string; box: [west: number, north: number, east: number, south: number] }[] };
  /**
   * Gardens that the map has only as an outline, see `instead`: their beds, and the trees with their kind and height. A `paved` one is no grass where the map says so.
   * With `hedge` a low clipped hedge runs round every bed, that many metres inside its edge, open near the `gaps`.
   */
  gardens?: {
    why: string; paved?: boolean; /** Its beds lie on pavements and show there, see `isle` in `FLOORS`. */ onPaving?: boolean; /** Each of its trees has a round bed of its own, so many metres from the trunk. */ ring?: number; instead: number[]; beds: [number, number][][]; hedge?: number; gaps?: [number, number][]; trees: [lat: number, lon: number, kind: string, high: number, wide?: number, leaves?: string][];
    /** Outlines in metres of the game: beds of bare earth, and ponds. */
    earth?: number[][]; water?: number[][];
    /** Railings on a low wall along this way of the map, with a gate at each of these places, `wide` metres of it left open. */
    fence?: { way: number; gates: [x: number, z: number, wide: number][] };
    /** What stands there, in metres of the game: kind, x, z, direction in degrees, and how much wider and higher than usual and in what colour. */
    stands?: [what: string, x: number, z: number, turn: number, wide?: number, high?: number, tint?: string][];
    /** The recipe has all that stands in this block: nothing is strewn about but people. */
    alone?: boolean;
    /**
     * Trees, shrubs and flowers between what stands there, inside the fence. The `paths` of the map stay free, and so do the
     * circles of `open` and the `boxes` from west and north to east and south.
     */
    planting?: { paths: number[]; open: [x: number, z: number, r: number][]; boxes: [w: number, n: number, e: number, s: number][] };
  }[];
  /**
   * Ground with levels of its own, all in metres of the game, because its ground has a height every 7 metres: each level
   * is a box with its height above the sea in the west and in the east, `stone` is light paving, and `stairs` lie on the
   * ramp between two levels, so many steps going down to the east.
   */
  levels?: { why: string; boxes: number[][]; stone?: number[]; stairs?: { box: number[]; steps: number }[]; flights?: { top: number[]; foot: number[]; steps: number }[]; red?: number[] }[];
  /**
   * Yards that lie below the streets around them, with upright walls, all in metres of the game: the height of the floor
   * above the sea, and the corners clockwise, each with the height of the street there. No corner points inwards. There is
   * a rail along every side but those in `open`, which are counted from 0; `fence` names another kind than the iron rail,
   * of the same length. `slabs` is an outline with light and dark
   * paving, `stone` one with light paving, `steps` flights against the wall: x, z, direction and how high. Nothing that
   * the map has as a house stands in there.
   */
  yards?: { why: string; floor: number; rim: [x: number, z: number, high: number][]; open?: number[]; slabs?: number[]; stone?: number[]; steps?: [x: number, z: number, turn: number][]; fence?: string }[];
  /**
   * Terraces above the streets around them, with upright walls: the height of the ground on top above the sea, and the
   * corners clockwise in metres of the game. No corner points inwards. On the sides in `open`, counted from 0, one walks
   * in on the level. The ground at the foot of the others is as high as it was measured from the air. `stone` as above.
   */
  /**
   * Places where two streets, or two bends of one, are so close to each other and so far apart in height that `bankRule`
   * finds no room for a wall in the net: there the street itself is cut out and gets walls on both sides.
   */
  walls?: { why: string; at: [x: number, z: number] }[];
  /**
   * High walls between two streets that run side by side, one above the other, where the measured ground is a steep bank.
   * `below` and `above` are places on the streets, one for each piece of them that the wall runs along, in order. The wall
   * goes from the place next to `from` to the one next to `to`. A `stair` stands in a hollow of it at that place, and
   * trees stand at its foot. A `plain` one looks like those of `bankRule`.
   */
  banks?: { why: string; below: XZ[]; above: XZ[]; from: XZ; to: XZ; stair?: XZ; trees?: boolean; plain?: boolean }[];
  /**
   * Plain walls wherever two streets run side by side, more than `drop` metres above one another with less than `apart`
   * metres between their carriageways, and the map or the height model shows a wall there. Nothing may cross between them.
   */
  bankRule?: { drop: number; steep: number; long: number };
  raised?: { why: string; floor: number; rim: [x: number, z: number][]; open?: number[]; stone?: number[] }[];
  /** Squares with a paving of their own, all in metres of the game: `stone` is light, `slabs` light and dark in turn. */
  paving?: { why: string; stone?: number[]; slabs?: number[]; grey?: number[]; /** Strips of the road hatched in white, from one end to the other: x and z of both. */ hatched?: [number, number, number, number][]; rubber?: number[]; bare?: boolean;
    /** Dark stone, the streets for people across it too. */
    dark?: number[]; /** A thin pale line set into a paving. */ inlay?: number[]; /** A promenade by the sea, and the paler bands across it. */ pink?: number[]; stripe?: number[];
    /** Asphalt over the pavement, where a bay meets the road. */ tar?: number[];
    /** Every block whose middle lies in `rim` is paved so as a whole: no lawn, no parked cars, and nothing is strewn about. */
    square?: 'stone' | 'slabs' | 'grey'; rim?: number[] }[];
  /**
   * Houses as somebody has seen them: the pieces whose middle lies in one of the boxes. They have a colour of their own, see
   * src/cities/paints.ts, or that one of the usual plasters, and so many floors.
   */
  painted?: { why: string; boxes: [west: number, north: number, east: number, south: number][]; colour?: string; tint?: number; floors?: number }[];
  /** Outlines on which nothing stands and nothing grows: no benches, lamps or trees, of the map or of our own. */
  bare?: { why: string; rim: number[] }[];
  /** Stones at the foot of a shore: a line along the coast from south to north, with the sea on its right. */
  stones?: { why: string; what: 'boulders' | 'tetrapods'; along: [number, number][] }[];
  /**
   * Between two corners in metres of the game, the ground floors have the businesses of the map and no others. `without`
   * are those that cannot be there, by their numbers in the map, and why.
   */
  shops?: { why: string; from: [number, number]; to: [number, number]; without?: { why: string; nodes: number[] }[];
    /** Invented names on the signs, each for the business that stands at this place, and its kind where the map's is too coarse. */
    names?: [name: string, x: number, z: number, kind?: string][] };
  /** Streets for people alone that the map does not have, like the way of a tram across a square. */
  own?: { why: string; along: [number, number][] }[];
  /** Ways that carry the trams of the game where the real ones have a way of their own. */
  trams?: number[];
  /**
   * The railway, in metres of the game, one line after the other: each begins where the one before ends, and the first
   * one at the frame. `free` is how many metres beside its middle nothing is built. Corners become bends of that radius.
   * A station is straight. `house` says on which side of it the building stands, 1 is the right, `yard` how many metres
   * from the middle of the line that is, all of them free, and `street` is the place on a street from where one walks in.
   */
  railway?: { why: string; radius: number; lines: { along: [number, number][]; free: number; station?: { name: string; house: 1 | -1; yard: number; street: [number, number] } }[] };
  /** Paths and service roads of the map that are streets there. */
  also?: number[];
  /** Ways that are not in the game, and why. */
  absent?: { why: string; ways: number[] }[];
  /** What is not like this any more, or not yet like this in the map: said by somebody who knows the place, and when. It wins over the map, also over a newer one. `foot` are ways that are for people alone. */
  corrections?: { why: string; date: string; foot?: number[] }[];
  /**
   * Streets with two carriageways that are one street in the game, for people alone, with the tram in the middle: `ways` are both carriageways,
   * `along` is the middle between the fronts in metres of the game, and `half` reaches from there to the pavement. Side streets end in the middle.
   */
  joined?: { why: string; date: string; ways: number[]; along: XZ[]; half: number; lava?: boolean; road?: boolean }[];
  /** Ways for people alone that are paved in dark stone, like the lava of Etna. */
  lava?: { why: string; ways: number[] };
  /** Streets by their name where no ground floor is a bare one: what the map does not know there has a shop front too. */
  trading?: { why: string; streets: string[] };
  /** Where nothing is put in the way of the eye: from one place to another, and how many metres wide. */
  views?: { from: [number, number]; to: [number, number]; wide: number }[];
  /** Junctions from where a line without a street goes to the water, so that the quay is not one long block. */
  across?: [number, number][];
  /** The city is so large that its blocks come in sheets, see src/sim/plan/parts.ts. */
  sheets?: boolean;
  /**
   * The border out on the water, from north to south, in metres of the game. It takes the place of the whole way along
   * the shore: the first and the last point are where the border on land begins and ends, the line between is smoothed.
   */
  offing?: [number, number][];
  /** So many metres more of real city in the west and in the north, where the hills let the camera see further. */
  wider?: { west?: number; north?: number; south?: number };
  /** Rivers of the map: outlines of water that is inside the city. Without them there has to be a coast. */
  rivers?: number[];
  /** Whose heights these are, and under which licence. */
  heights: string;
  /** The same for the heights of the houses, if they were measured. */
  measured?: string;
  /** Its streets are asphalt, also in the old town. */
  tarred?: boolean;
  /** Metres of real city around them, which is only looked at. */
  scenery: number;
  /** Metres of open land and water beyond that. */
  far: number;
  /** Height of the quay above the sea. The game has its quays at 0. */
  quay: number;
  /** Trees that the map does not have: a line, and one tree every so many metres. */
  rows?: { every: number; along: [number, number][]; apart?: number }[];
  median?: Median;
  /** Streets that a building of our own stands closer to than their width allows: the one through `at` is drawn this narrow. */
  tight?: { why: string; at: [number, number]; half: number }[];
  /** Ways of the map that are only paving: a square is one block, and nobody drives across it. */
  paved: number[];
  /**
   * Parking bays painted at an angle, with cars in two of three: `along` is their edge at the road in metres of the
   * game, they reach `deep` metres away from `from`. Where no street is tarred beside them, `lane` is so many metres
   * of asphalt towards `from`.
   */
  angled?: { why: string; from: [number, number]; deep: number; lane?: number; /** No cars: beside a street for people alone. */ empty?: boolean; along: [number, number][] }[];
  /** Zebra stripes on a street: their middle, the way the street runs in degrees, and half of its width. */
  zebras?: { at: [number, number]; turn: number; half: number }[];
  /** Buildings that the map does not have: their kind as in the map, and x and z of their corners in turn, in metres of the game. */
  houses?: { why: string; building: string; outlines: number[][] }[];
  /** Buildings that stand no more, or within a ruin that has its own models. Unlike `without` no other house changes its colour for them. */
  razed?: number[];
  /** Buildings of the map that landmarks stand for. */
  without: number[];
  /**
   * Those of `without` whose models stand just where the walls of the map are: they narrow a street as a house would.
   * A street with lanes for cycles keeps them beside such a wall as long as the narrowest of them have room.
   */
  narrows?: number[];
  /** Buildings with a style of their own, and how many floors they have. A long front has windows on its long sides only. */
  /** Do houses stand wall to wall? See terraces.ts in src/sim/plan. */
  terraces?: boolean;
  /** Are the houses narrow, with their gables to the street? */
  gables?: boolean;
  styles?: { what: (typeof STYLES)[number]; floors: number; ways: number[] }[];
  /** Buildings that could not be measured from the air, and how many floors they have. */
  floors?: { why: string; floors: number; ways: number[] }[];
  /**
   * What is put there by hand. `room` is kept free of other buildings: width and depth. `parts` stand for one thing
   * that is made of several: what, metres to the right of the middle of its front as seen from there, metres behind
   * it, degrees more, and how much higher and wider it is.
   */
  landmarks: { what?: string; at: [number, number]; turn: number; tint?: string; room?: [number, number]; parts?: [what: string, right: number, behind: number, turn: number, wide?: number, high?: number][] }[];
  /** Where ships land: the middle of the edge where the ramp comes down, and the direction out to sea in degrees, as for landmarks. */
  berths?: { id: number; at: [number, number]; turn: number; kind: 'ferry' | 'ship' }[];
  /** Ways over the water from one berth to another, or out to sea and back. */
  lanes?: { from: number; to: number | null; over: [number, number][] }[];
}

/** Pavement of the game, and what buildings keep from it. */
const WALK = 2.8;
/** Metres along the side of a sheet: whole tiles of the game, and whole steps of the heights. */
const SHEET = 1792;
/** Metres of shore from which on a block is divided. */
const QUAY = 450;
/** How steep the ground should be at most along each axis, and how steep it may be where there is no other way. */
const SLOPE = 0.7;
const STEEPER = 0.715;
/** Pieces of a building are about this wide, so that a hole of the middle of a run can take them. */
const PIECE = 11;
const FLOOR = 3.4;
/** Metres of a measured house that are not floors: its attic or the wall around its roof. */
const CAP = 1;
/** Lower than this nothing stood there when it was measured. */
const LOWEST = 2.4;
/** Metres above the quay from where on the city is a hill. */
const HILL = 14;
/** Of plaster, in `real` of src/sim/plan/fill.ts. */
const COLOURS = 6;
/** Styles of their own, in the order of `STYLED` in fill.ts, each in three colours. */
const STYLES = ['palazzata', 'zanca', 'stepgable', 'bellgable', 'longhouse', 'longbell', 'cityhall', 'postwing', 'tilehouse', 'fortwall', 'travertine', 'condominio', 'galleryhouse'] as const;
/** Houses up to this width have a gable towards the street, if the recipe wants them. */
const GABLE = 12.5;
/** Pieces that are only looked at may be larger. */
const COARSE = 18;
/** How far the border lies out on the water. */
const OUT = 45;

const [recipeFile, osmFile, terrainFile, outFile, ...models] = process.argv.slice(2);
if (!recipeFile || !osmFile || !terrainFile || !outFile) throw new Error('convert.ts <recipe.json> <osm.json> <terrain.tif> <out.json>');
const recipe = JSON.parse(readFileSync(recipeFile, 'utf8')) as Recipe;
/** Metres from one height to the next. In a city of several files that is what the game has too. */
const GRID = recipe.sheets ? 7 : 14;
const osm = (JSON.parse(readFileSync(osmFile, 'utf8')) as { elements: Thing[]; osm3s: { timestamp_osm_base: string } });

(recipe.own ?? []).forEach(({ why, along }, k) => {
  const geometry = along.map(([lat, lon]) => ({ lat, lon }));
  // A place of the map is the same place here.
  const nodes = geometry.map((p, n) => {
    for (const q of osm.elements) {
      if (q.type !== 'way' || !q.nodes || !q.tags?.highway) continue;
      const i = q.geometry.findIndex((o) => Math.abs(o.lat - p.lat) < 1e-5 && Math.abs(o.lon - p.lon) < 1e-5);
      if (i < 0) continue;
      geometry[n] = q.geometry[i]!;
      return q.nodes[i]!;
    }
    return -1000 * (k + 1) - n;
  });
  osm.elements.push({ type: 'way', id: -1 - k, nodes, geometry, tags: { highway: 'pedestrian', name: why } });
});

const { local, line, terrain, measured, above } = frame(recipe.origin);
const height = terrain(terrainFile);
if (models.length % 2) throw new Error('a model of the surface needs one of the terrain');
const pairs = Array.from({ length: models.length / 2 }, (_, k) => above(models[k * 2]!, models[k * 2 + 1]!));
/** Metres from the ground to the roof at a place. NaN where nobody measured. */
const roof = (x: number, z: number): number => {
  for (const f of pairs) {
    const v = f(x, z);
    if (!Number.isNaN(v)) return v;
  }
  return NaN;
};
/** The roof over some places: higher than three quarters of what was measured there, so that edges and terraces do not count. */
const roofOf = (at: readonly XZ[]): number => {
  const some = at.map((p) => roof(...p)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  return some.length < 4 ? NaN : some[Math.floor(some.length * 0.75)]!;
};
const round = (v: number, by = 10): number => Math.round(v * by) / by;

// The window: what can be played in, and the scenery around it.
const around = recipe.around.map((p) => local(...p));
const grid = (v: number): number => (recipe.sheets ? Math.floor(v / GRID) * GRID : v);
const x0 = grid(Math.min(...around.map((p) => p[0])) - recipe.scenery - (recipe.wider?.west ?? 0));
const x1 = Math.max(...around.map((p) => p[0])) + recipe.scenery;
const z0 = grid(Math.min(...around.map((p) => p[1])) - recipe.scenery - (recipe.wider?.north ?? 0));
const z1 = Math.max(...around.map((p) => p[1])) + recipe.scenery + (recipe.wider?.south ?? 0);

/** The parts of a line in the window. */
function clip(p: XZ[]): XZ[][] {
  const out: XZ[][] = [];
  let now: XZ[] = [];
  const end = (): void => {
    if (now.length > 1) out.push(now);
    now = [];
  };
  for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1]!;
    const [bx, bz] = p[k]!;
    let t0 = 0;
    let t1 = 1;
    for (const [q, d, lo, hi] of [[ax, bx - ax, x0, x1], [az, bz - az, z0, z1]] as const) {
      if (d === 0) {
        if (q < lo || q > hi) t1 = -1;
        continue;
      }
      const [u, v] = [(lo - q) / d, (hi - q) / d];
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t1 <= t0) {
      end();
      continue;
    }
    if (now.length === 0 || t0 > 0) {
      end();
      now.push([ax + (bx - ax) * t0, az + (bz - az) * t0]);
    }
    now.push([ax + (bx - ax) * t1, az + (bz - az) * t1]);
    if (t1 < 1) end();
  }
  end();
  return out;
}

/** Joins lines that go on in each other. */
function chains(parts: XZ[][]): XZ[][] {
  const out = parts.map((p) => p.slice());
  for (let k = 0; k < out.length; k++) {
    for (let i = k + 1; i < out.length; i++) {
      const [p, q] = [out[k]!, out[i]!];
      const [a, b, c, d] = [p[0]!, p[p.length - 1]!, q[0]!, q[q.length - 1]!];
      if (dist(a, b) < 0.01 && p.length > 2) break;
      if (dist(b, c) < 0.01) p.push(...q.slice(1));
      else if (dist(b, d) < 0.01) p.push(...q.reverse().slice(1));
      else if (dist(a, d) < 0.01) p.unshift(...q.slice(0, -1));
      else if (dist(a, c) < 0.01) p.unshift(...q.reverse().slice(0, -1));
      else continue;
      out.splice(i, 1);
      i = k;
    }
  }
  return out;
}

// Rivers: all of their outlines in the window. What two of them have in common is not a bank.
const waters = osm.elements.filter((q) => recipe.rivers?.includes(q.id)).map((q) => (q.type === 'way' ? [line(q.geometry)] : (q.members ?? []).map((m) => line(m.geometry))));
const basins = waters.map((q) => loops(q));
/** Is this place in a river? */
const drowned = (x: number, z: number): boolean => basins.some((q) => q.reduce((n, p) => n + (inside(p, x, z) ? 1 : 0), 0) % 2 === 1);
const banks = ((): XZ[][] => {
  const once = new Map<string, XZ[]>();
  for (const p of waters.flat()) {
    for (let k = 1; k < p.length; k++) {
      const key = [p[k - 1]!, p[k]!].map((q) => q.map((v) => v.toFixed(2)).join()).sort().join(' ');
      if (!once.delete(key)) once.set(key, [p[k - 1]!, p[k]!]);
    }
  }
  return chains([...once.values()]).flatMap(clip).map((p) => simplify(p, 0.8)).filter((p) => lengthOf(p) > 1);
})();

// The coast: from the north side of the window to the south side, with the land in the west.
const coasts = osm.elements.filter((q) => q.type === 'way' && q.tags?.natural === 'coastline').map((q) => line(q.geometry));
for (let again = true; again; ) {
  again = false;
  for (const a of coasts) {
    const b = coasts.find((q) => q !== a && dist(a[a.length - 1]!, q[0]!) < 0.5);
    if (!b) continue;
    a.push(...b.slice(1));
    coasts.splice(coasts.indexOf(b), 1);
    again = true;
    break;
  }
}
const coast = coasts.flatMap(clip).map((p) => (p[0]![1] < p[p.length - 1]![1] ? p : p.reverse())).find((p) => Math.abs(p[0]![1] - z0) < 0.1 && Math.abs(p[p.length - 1]![1] - z1) < 0.1);
if (!coast && !recipe.rivers) throw new Error('neither rivers nor a coast from north to south in the window');
const shore = coast ? simplify(coast, 1.5) : [];

// Buildings: outlines without their yards.
interface House { outer: XZ[]; holes: XZ[][]; tags: Record<string, string>; id: number }
const houses: House[] = [];
/** Joins the parts of an outline that is made of several ways. */
function loops(parts: XZ[][]): XZ[][] {
  const out: XZ[][] = [];
  const left = parts.filter((p) => p.length > 1).map((p) => p.slice());
  while (left.length > 0) {
    const p = left.pop()!;
    for (let k = 0; k < left.length && dist(p[0]!, p[p.length - 1]!) > 0.01; k++) {
      const q = left[k]!;
      const end = p[p.length - 1]!;
      if (dist(q[0]!, end) > 0.01 && dist(q[q.length - 1]!, end) > 0.01) continue;
      p.push(...(dist(q[0]!, end) > 0.01 ? q.reverse() : q).slice(1));
      left.splice(k, 1);
      k = -1;
    }
    if (p.length > 3 && dist(p[0]!, p[p.length - 1]!) < 0.01) out.push(p.slice(0, -1));
  }
  return out;
}
const NONE = new Set(['no', 'roof', 'carport', 'ruins', 'construction']);
/** What the map draws as a building and is none that one lives or works in. */
const noHouse = (t: Record<string, string>): boolean =>
  t.ruins === 'yes' || t.artwork_type === 'statue' || t.artwork_type === 'sculpture' || /^(monument|memorial|ruins)$/.test(t.historic ?? '') || /^(storage_tank|silo|gasometer|water_tower|chimney|mast)$/.test(t.man_made ?? '');
/** Outlines of the buildings that models stand for: no house is made of them, but their walls narrow a street as before. */
const stoodFor: XZ[][] = [];
for (const q of osm.elements) {
  const kind = q.tags?.building;
  if (!kind || NONE.has(kind)) continue;
  const parts = q.type === 'way' ? [{ role: 'outer', geometry: q.geometry }] : (q.members ?? []);
  const holes = loops(parts.filter((m) => m.role === 'inner').map((m) => line(m.geometry)));
  for (const outer of loops(parts.filter((m) => m.role !== 'inner').map((m) => line(m.geometry)))) {
    if (recipe.without.includes(q.id)) {
      if (recipe.narrows?.includes(q.id)) stoodFor.push(outer);
      continue;
    }
    if (Math.abs(area2(outer)) / 2 < 25 || !outer.some(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)) continue;
    if (noHouse(q.tags!) && !recipe.styles?.some((s) => s.ways.includes(q.id))) {
      console.log(`no house, left out: ${q.id} ${q.tags!.name ?? q.tags!.man_made ?? q.tags!.historic ?? kind} at ${outer[0]!.map(Math.round).join()}`);
      continue;
    }
    houses.push({ outer, holes, tags: q.tags!, id: q.id });
  }
}
houses.sort((a, b) => a.id - b.id);
(recipe.houses ?? []).flatMap(({ building, outlines }) => outlines.map((p) => ({ building, p }))).forEach(({ building, p }, k) => {
  houses.push({ outer: Array.from({ length: p.length / 2 }, (_, i): XZ => [p[i * 2]!, p[i * 2 + 1]!]), holes: [], tags: { building }, id: k + 1 });
});
/** Schools, offices of the city, churches: nobody sells anything on their ground floor. */
const publicHouse = (t: Record<string, string>): boolean =>
  /^(school|kindergarten|college|university|hospital|public|government|civic|church|cathedral|chapel|monastery|convent|barracks|courthouse|fire_station|museum)$/.test(t.building ?? '') ||
  /^(school|kindergarten|college|university|hospital|townhall|courthouse|police|fire_station|place_of_worship|library|theatre)$/.test(t.amenity ?? '');

/** Corners of all houses that are more than a shed. */
/** Is there a house at a place? The houses are kept by squares of so many metres. */
const PLOT = 40;
const plots = new Map<string, XZ[][]>();
for (const { outer } of houses) {
  const [xs, zs] = [outer.map((p) => p[0]), outer.map((p) => p[1])];
  for (let i = Math.floor(Math.min(...xs) / PLOT); i <= Math.floor(Math.max(...xs) / PLOT); i++) {
    for (let j = Math.floor(Math.min(...zs) / PLOT); j <= Math.floor(Math.max(...zs) / PLOT); j++) plots.set(`${i},${j}`, [...(plots.get(`${i},${j}`) ?? []), outer]);
  }
}
const housed = (x: number, z: number): boolean => plots.get(`${Math.floor(x / PLOT)},${Math.floor(z / PLOT)}`)?.some((p) => inside(p, x, z)) ?? false;
const corners = houses.filter(({ outer }) => Math.abs(area2(outer)) > 240).flatMap(({ outer }) => outer);
const outlines = recipe.exact?.map((o) => o.map((p) => local(...p)));
/** Do the streets stay as they are at this place? */
const exactly = (x: number, z: number): boolean => outlines?.some((o) => inside(o, x, z)) ?? false;
/** The same, and wherever the whole city is `faithful`. */
const asMapped = (x: number, z: number): boolean => exactly(x, z) || (recipe.faithful !== undefined && inside(around, x, z) && !recipe.faithful.except.some(({ box: [w, n, e, s] }) => x > w && x < e && z > n && z < s));
const g = new Graph((p) => {
  const [xs, zs] = [p.map((q) => q[0]), p.map((q) => q[1])];
  const [w, n, e, s] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  return corners.some(([x, z]) => x >= w && x <= e && z >= n && z <= s && inside(p, x, z));
}, !coast, exactly, outlines !== undefined, asMapped);
/** Where the frame meets the coast, or its corners in the east. */
const top: Knot = { x: coast ? shore[0]![0] : x1, z: z0, fixed: 3 };
const low: Knot = { x: coast ? shore[shore.length - 1]![0] : x1, z: z1, fixed: 3 };
const [nw, sw]: Knot[] = [{ x: x0, z: z0, fixed: 2 }, { x: x0, z: z1, fixed: 2 }] as [Knot, Knot];
if (coast) g.add(top, low, shore, 'shore', 9);
else g.add(top, low, [[0, 0], [0, 0]], 'edge', 9);
g.add(top, nw, [[0, 0], [0, 0]], 'edge', 9);
g.add(nw, sw, [[0, 0], [0, 0]], 'edge', 9);
g.add(sw, low, [[0, 0], [0, 0]], 'edge', 9);

/** Puts a place that lies on the frame a hair beyond it, so that its line crosses. */
function beyond(n: Knot): void {
  if (n.x < x0 + 0.02) n.x -= 0.2;
  if (n.z < z0 + 0.02) n.z -= 0.2;
  if (n.z > z1 - 0.02) n.z += 0.2;
  if (!coast && n.x > x1 - 0.02) n.x += 0.2;
}
for (const p of banks) {
  const ends = [p[0]!, p[p.length - 1]!].map(([x, z]): Knot => ({ x, z, fixed: 2 })) as [Knot, Knot];
  // One that is closed is made of two.
  if (dist(p[0]!, p[p.length - 1]!) < 0.01) {
    const half = Math.floor(p.length / 2);
    const far: Knot = { x: p[half]![0], z: p[half]![1], fixed: 2 };
    g.add(ends[0], far, p.slice(0, half + 1), 'shore', 9);
    g.add(far, ends[0], p.slice(half), 'shore', 9);
    continue;
  }
  ends.forEach(beyond);
  g.add(ends[0], ends[1], p.slice(), 'shore', 9);
}

// The streets.
const RANK: Record<string, number> = { trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2, living_street: 1, pedestrian: 1 };
/** Does more than half of a way lie where the streets stay as they are? */
const within = (q: Thing, at = exactly): boolean => {
  const p = line(q.geometry);
  return p.reduce((n, [x, z]) => n + (at(x, z) ? 1 : 0), 0) > p.length / 2;
};
/** Ways that have become part of a street of `joined`. */
const folded: { why: string; ways: number[] }[] = [];
/** Why a way is not a street of the game in that area. Null if it has to be one. */
function reason(q: Thing): string | null {
  const t = q.tags!;
  if (recipe.also?.includes(q.id)) return null;
  if (recipe.paved.includes(q.id) || t.area === 'yes') return 'paving of a square';
  const by = [...(recipe.absent ?? []), ...folded].find((r) => r.ways.includes(q.id));
  if (by) return by.why;
  if (t.footway === 'crossing' || t.footway === 'traffic_island') return 'a crossing for people, painted on the street';
  if (t.covered === 'yes' || t.tunnel !== undefined || t.indoor === 'yes') return 'inside of a building';
  if (t.access === 'private') return 'private ground';
  return null;
}
/** Junctions of both carriageways that are one junction in the middle, if they lie so close together along the street, in metres. */
const SAME = 12;
/** So close to the middle there is nothing left of the streets that cross. */
const BETWEEN = 9.5;
/** The streets of `joined`, by the number of the way that takes the place of both carriageways. */
const joined = new Map((recipe.joined ?? []).map((j, k) => {
  const id = -100 - k;
  const twins = osm.elements.filter((q) => q.type === 'way' && j.ways.includes(q.id));
  for (const w of j.ways) if (!twins.some((q) => q.id === w)) throw new Error(`way ${w} is not in the map any more: look at the street that is ${j.why}`);
  /** Metres along the middle to the place closest to another one, and back from there to the place. */
  const [ends, total] = [j.along.map((_, n) => lengthOf(j.along.slice(0, n + 1))), lengthOf(j.along)];
  const place = (s: number): XZ => {
    const n = Math.max(1, ends.findIndex((e) => e >= s - 1e-6));
    const [a, b, t] = [j.along[n - 1]!, j.along[n]!, (s - ends[n - 1]!) / (ends[n]! - ends[n - 1]!)];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const along = (p: XZ): number => {
    let [best, found] = [Infinity, 0];
    for (let n = 1; n < j.along.length; n++) {
      const [a, b] = [j.along[n - 1]!, j.along[n]!];
      const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / dist(a, b) ** 2));
      const d = Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
      if (d < best) [best, found] = [d, ends[n - 1]! + dist(a, b) * t];
    }
    return found;
  };
  /** A place of the game as the map writes it. */
  const [lat0, lon0] = recipe.origin;
  const [[ex, ez], [sx, sz]] = [local(lat0, lon0 + 0.001), local(lat0 - 0.001, lon0)];
  const written = ([x, z]: XZ): { lat: number; lon: number } => {
    let [lat, lon] = [lat0, lon0];
    for (let n = 0; n < 4; n++) {
      const [px, pz] = local(lat, lon);
      const [dx, dz, den] = [x - px, z - pz, ex * sz - ez * sx];
      lon += ((dx * sz - dz * sx) / den) * 0.001;
      lat -= ((ex * dz - ez * dx) / den) * 0.001;
    }
    return { lat, lon };
  };
  // Where other streets come in, on either side.
  const other = osm.elements.filter((q) => q.type === 'way' && q.nodes && q.nodes.length === q.geometry.length && q.tags?.highway && RANK[q.tags.highway] !== undefined && !j.ways.includes(q.id) && reason(q) === null);
  const met = new Map<number, number>();
  for (const q of twins) q.nodes!.forEach((n, i) => {
    if (other.some((o) => o.nodes!.includes(n))) met.set(n, along(local(q.geometry[i]!.lat, q.geometry[i]!.lon)));
  });
  const groups: { id: number; s: number[] }[] = [];
  const now = new Map<number, number>();
  for (const [n, s] of [...met].sort((a, b) => a[1] - b[1])) {
    const last = groups[groups.length - 1];
    if (last && s - last.s[0]! < SAME) last.s.push(s);
    else groups.push({ id: n, s: [s] });
    now.set(n, groups[groups.length - 1]!.id);
  }
  // What ends at an end of the carriageways ends at that of the middle.
  const knotsOf = groups.map((q) => {
    const s = q.s.reduce((a, b) => a + b, 0) / q.s.length;
    return { id: q.id, s: s < SAME ? 0 : s > total - SAME ? total : s };
  });
  const spots = new Map(knotsOf.map((q) => [q.id, written(place(q.s))]));
  folded.push({ why: 'one of two carriageways that are one street in the game', ways: j.ways });
  for (const q of other) {
    if (!q.nodes!.some((n) => now.has(n))) continue;
    const nodes: number[] = [];
    const geometry: typeof q.geometry = [];
    q.nodes!.forEach((n, i) => {
      const to = now.get(n);
      if (to === undefined && away(j.along, ...local(q.geometry[i]!.lat, q.geometry[i]!.lon)) < BETWEEN) return;
      if (to !== undefined && to === nodes[nodes.length - 1]) return;
      nodes.push(to ?? n);
      geometry.push(to === undefined ? q.geometry[i]! : spots.get(to)!);
    });
    if (nodes.length < 2) folded.push({ why: 'crosses from one carriageway to the other, and both are one street in the game', ways: [q.id] });
    else [q.nodes, q.geometry] = [nodes, geometry];
  }
  const all = [...knotsOf, ...ends.flatMap((s, n) => (knotsOf.some((q) => Math.abs(q.s - s) < 4) ? [] : [{ id: -1000 * (100 + k) - n, s }]))].sort((a, b) => a.s - b.s);
  osm.elements.push({ type: 'way', id, nodes: all.map((q) => q.id), geometry: all.map((q) => written(place(q.s))), tags: { highway: j.road ? 'residential' : 'pedestrian', name: twins[0]!.tags!.name ?? '' } });
  console.log(`${twins[0]!.tags!.name}: ${j.ways.length} ways are one street of ${Math.round(total)} m with ${knotsOf.length} junctions, at ${knotsOf.map((q) => Math.round(q.s)).join()}`);
  return [id, j] as const;
}));
const streets = osm.elements.filter((q) => q.type === 'way' && q.nodes && q.tags?.highway && (within(q, asMapped) ? (RANK[q.tags.highway] !== undefined || recipe.also?.includes(q.id)) && reason(q) === null : RANK[q.tags.highway] !== undefined && q.tags.area !== 'yes' && q.tags.tunnel === undefined && !recipe.paved.includes(q.id) && ![...(recipe.absent ?? []), ...folded].some((r) => r.ways.includes(q.id))));
const uses = new Map<number, number>();
for (const s of streets) s.nodes!.forEach((n, k) => uses.set(n, (uses.get(n) ?? 0) + (k === 0 || k === s.nodes!.length - 1 ? 2 : 1)));
const knots = new Map<number, Knot>();
for (const s of streets) {
  const p = line(s.geometry);
  if (p.length !== s.nodes!.length) continue;
  let from = 0;
  for (let k = 1; k < p.length; k++) {
    if (uses.get(s.nodes![k]!)! < 2) continue;
    for (const part of clip(p.slice(from, k + 1))) {
      const knot = (at: XZ, id: number, whole: XZ): Knot => {
        const own = dist(at, whole) < 0.01;
        const old = own ? knots.get(id) : undefined;
        if (old) return old;
        const n: Knot = { x: at[0], z: at[1], fixed: 0 };
        if (own) knots.set(id, n);
        return n;
      };
      const a = knot(part[0]!, s.nodes![from]!, p[from]!);
      const b = knot(part[part.length - 1]!, s.nodes![k]!, p[k]!);
      // The middle of a joined street stays where it is up to its ends: a junction there comes to it.
      if (joined.has(s.id)) for (const [n, i] of [[a, from], [b, k]] as const) if (i === 0 || i === p.length - 1) n.fixed = 1;
      // Nothing out on the piers.
      const mid = part[Math.floor(part.length / 2)]!;
      if (a !== b && (!coast || away(shore, ...mid) > 8)) {
        const e = g.add(a, b, part, 'street', RANK[s.tags!.highway!] ?? 1);
        if (s.id < 0) e.own = true;
      }
    }
    from = k;
  }
}
// What ends at the window ends a hair beyond it, so that it crosses the frame.
for (const e of g.edges) {
  if (e.kind !== 'street') continue;
  for (const [n, k] of [[e.a, 0], [e.b, e.pts.length - 1]] as const) {
    beyond(n);
    e.pts[k] = [n.x, n.z];
  }
}
g.tidy();

const missing: string[] = [];
/** The same outside of the outlines, where a street that finds no room is left out. */
const elsewhere: string[] = [];
/** What the source has in the exact area: number, name, kind, why it is not in the game, and where it is. */
const listed: [id: number, name: string, kind: string, why: string | null, pts: number[]][] = [];
for (const q of osm.elements) {
  if (q.type !== 'way' || !q.tags?.highway || !within(q, asMapped)) continue;
  const strict = within(q);
  if (!strict && !streets.includes(q)) continue;
  const why = reason(q);
  const p = line(q.geometry);
  if (strict) listed.push([q.id, q.tags.name ?? '', q.tags.highway, why, p.flatMap((c) => c.map(Math.round))]);
  if (why !== null) continue;
  // Junctions that were joined may move a street a little.
  let [far, all] = [0, 0];
  for (let k = 1; k < p.length; k++) {
    const n = Math.ceil(dist(p[k - 1]!, p[k]!) / 4);
    for (let i = 0; i < n; i++) {
      const [x, z] = [0, 1].map((c) => p[k - 1]![c]! + ((p[k]![c]! - p[k - 1]![c]!) * (i + 0.5)) / n) as XZ;
      all++;
      if (!g.edges.some((e) => e.kind === 'street' && away(e.pts, x, z) < 8)) far++;
    }
  }
  if (far > all * 0.25) (strict ? missing : elsewhere).push(`${q.id} ${q.tags.highway} ${q.tags.name ?? ''} at ${p[0]!.map(Math.round).join()}: ${Math.round((far / all) * lengthOf(p))} of ${Math.round(lengthOf(p))} m`);
}
for (const l of elsewhere) console.log(`street of the source that is not in the game: ${l}`);
if (missing.length > 0) {
  for (const l of g.log) console.log(l);
  throw new Error(`streets of the source are missing without a reason:\n${missing.join('\n')}`);
}
if (outlines) writeFileSync(recipeFile.replace(/\.json$/, '_streets.json'), `{"notice":${JSON.stringify(`Contains information from OpenStreetMap (${osm.osm3s.timestamp_osm_base.slice(0, 10)}), © OpenStreetMap contributors, ODbL 1.0, openstreetmap.org/copyright`)},"ways":[\n${listed.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);

/** Draws a line without a street from the junction closest to a place to the water. False if there is none within reach. */
function across(px: number, pz: number, reach = Infinity): boolean {
  const ends = g.edges.filter((e) => e.kind === 'street').flatMap((e) => [e.a, e.b]).sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
  if (reach === Infinity) return divide(ends[0]!, false);
  return [...new Set(ends)].filter((from) => Math.hypot(from.x - px, from.z - pz) < reach).slice(0, 8).some((from) => divide(from, true));
}

/** The same from a certain junction. If `choosy`, only where it is a good place for a line. */
function divide(from: Knot, choosy: boolean): boolean {
  // Straight across, to the closest place of the shore.
  let best = { d: Infinity, x: 0, z: 0, k: 0, e: g.edges[0]!, corner: false };
  for (const e of g.edges) {
    if (e.kind !== 'shore') continue;
    for (let k = 1; k < e.pts.length; k++) {
      const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
      const q = Math.min(1, Math.max(0, ((from.x - a[0]) * (b[0] - a[0]) + (from.z - a[1]) * (b[1] - a[1])) / dist(a, b) ** 2));
      const [x, z] = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
      const d = Math.hypot(x - from.x, z - from.z);
      if (d < best.d) best = { d, x, z, k, e, corner: q < 0.01 || q > 0.99 };
    }
  }
  // Not at the tip of a dock, where both quays are almost the same line, and not beside another one.
  if (choosy && (best.corner || g.edges.some((e) => e.kind === 'edge' && (e.a === from || e.b === from || Math.min(Math.hypot(e.a.x - best.x, e.a.z - best.z), Math.hypot(e.b.x - best.x, e.b.z - best.z)) < 60)))) return false;
  // Nor over a street or along one: that leaves thin pieces.
  if (choosy) {
    for (let s = 20; s < best.d; s += 5) {
      const [x, z] = [from.x + ((best.x - from.x) * s) / best.d, from.z + ((best.z - from.z) * s) / best.d];
      if (g.edges.some((e) => e.kind === 'street' && away(e.pts, x, z) < 14)) return false;
    }
  }
  const to: Knot = { x: best.x, z: best.z, fixed: 3 };
  g.split(best.e, best.k, to);
  g.add(from, to, [[0, 0], [0, 0]], 'edge', 9);
  // Over the streets on its way.
  g.cross();
  return true;
}
for (const p of recipe.across ?? []) across(...local(...p));
// A block of a large city must not follow the shore for ever: it is divided where a street comes close, near its middle if possible.
const tried = new Set<string>();
for (let again = recipe.sheets; again; ) {
  again = g.edges.filter((e) => e.kind === 'shore' && lengthOf(e.pts) > QUAY).some((e) => [0.5, 0.35, 0.65, 0.2, 0.8].some((share) => {
    let left = lengthOf(e.pts) * share;
    let k = 1;
    while (left > dist(e.pts[k - 1]!, e.pts[k]!)) left -= dist(e.pts[k - 1]!, e.pts[k++]!);
    const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
    const t = left / dist(a, b);
    const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const place = `${x.toFixed()} ${z.toFixed()}`;
    if (tried.has(place)) return false;
    tried.add(place);
    return across(x, z, 260);
  }));
}

// Everything beyond the window.
const F = { w: x0 - recipe.far, n: z0 - recipe.far, s: z1 + recipe.far, e: (coast ? Math.max(...shore.map((p) => p[0]), ...(recipe.offing ?? []).map((p) => p[0])) : x1) + recipe.far };
const corner = (x: number, z: number): Knot => ({ x, z, fixed: 3 });
const [fn, fs, ne, se, fnw, fsw] = [corner(top.x, F.n), corner(low.x, F.s), corner(F.e, F.n), corner(F.e, F.s), corner(F.w, F.n), corner(F.w, F.s)];
const straight = (a: Knot, b: Knot, kind: Edge['kind']): Edge => g.add(a, b, [[0, 0], [0, 0]], kind, 9);
straight(fn!, top, coast ? 'shore' : 'edge');
straight(low, fs!, coast ? 'shore' : 'edge');
for (const [a, b] of [[fn, ne], [ne, se], [se, fs]]) straight(a!, b!, coast ? 'open' : 'edge');
for (const [a, b] of [[fn, fnw], [fnw, fsw], [fsw, fs]]) straight(a!, b!, 'edge');

/** The lines of the railway, and how much room each of them needs to either side. */
const railway = new Map<Edge, NonNullable<Recipe['railway']>['lines'][number]>();
/** Half of what two tracks need. */
const TRACKS = 5.4;
/** Bends instead of corners, a corner every few metres. */
function bent(p: XZ[], radius: number): XZ[] {
  const out: XZ[] = [p[0]!];
  for (let k = 1; k < p.length - 1; k++) {
    const [a, b, c] = [p[k - 1]!, p[k]!, p[k + 1]!];
    const [m, n] = [dist(a, b), dist(b, c)];
    const [ux, uz, vx, vz] = [(b[0] - a[0]) / m, (b[1] - a[1]) / m, (c[0] - b[0]) / n, (c[1] - b[1]) / n];
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    const reach = radius * Math.tan(Math.abs(turn) / 2);
    if (reach > Math.min(m, n) + 0.01) throw new Error(`no room for a bend of the railway at ${b.map(Math.round).join()}`);
    const steps = Math.max(1, Math.ceil((radius * Math.abs(turn)) / 6));
    const side = Math.sign(turn);
    for (let i = 0; i <= steps; i++) {
      const w = Math.abs(turn) * (i / steps);
      // Along the way in, and to the side of the bend.
      const [f, o] = [radius * Math.sin(w) - reach, side * radius * (1 - Math.cos(w))];
      out.push([b[0] + ux * f - uz * o, b[1] + uz * f + ux * o]);
    }
  }
  return [...out, p[p.length - 1]!].filter((q, k, all) => k === 0 || dist(q, all[k - 1]!) > 0.5);
}
if (recipe.railway) {
  const { lines: all, radius } = recipe.railway;
  const [x, z] = all[0]!.along[0]!;
  const frameLine = g.edges.find((e) => e.kind === 'edge' && away(e.pts, x, z) < 1);
  if (!frameLine) throw new Error('the railway does not begin at the frame');
  let at: Knot = { x, z: Math.abs(z - z1) < 1 ? z1 : z, fixed: 3 };
  g.split(frameLine, 1, at);
  const railwayStart = at;
  all.forEach((l, k) => {
    const end = l.along[l.along.length - 1]!;
    const to: Knot = { x: end[0], z: end[1], fixed: 3 };
    const p = l.along.slice();
    // A line that leaves a station goes straight on for a little, so that its bend begins behind the station.
    const before = all[k - 1];
    if (before?.station) {
      const [a, b] = before.along.slice(-2) as [XZ, XZ];
      const [ux, uz] = [(b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)];
      const c = p[1]!;
      let more = 0;
      for (let i = 0; i < 20; i++) {
        const q: XZ = [b[0] + ux * more, b[1] + uz * more];
        const turn = Math.atan2(ux * (c[1] - q[1]) - uz * (c[0] - q[0]), ux * (c[0] - q[0]) + uz * (c[1] - q[1]));
        more = radius * Math.tan(Math.abs(turn) / 2);
      }
      p.splice(1, 0, [b[0] + ux * (more + 0.1), b[1] + uz * (more + 0.1)]);
    }
    if (l.station && p.length !== 2) throw new Error(`the station ${l.station.name} is not straight`);
    railway.set(g.add(at, to, bent(p, radius), 'rail', 9), l);
    at = to;
  });
  // A line without a street crosses the railway where one of its lines ends, so that none is cut.
  const joints = [...railway.keys()].slice(1).map((e) => e.a);
  const hits = (p: XZ, q: XZ): boolean => [...railway.keys()].some((e) => e.pts.slice(1).some((b, k) => {
    const c = e.pts[k]!;
    const by = (u: XZ, v: XZ, w: XZ): number => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]));
    return by(p, q, b) !== by(p, q, c) && by(b, c, p) !== by(b, c, q);
  }));
  for (const e of g.edges.filter((q) => q.kind === 'edge' && q.pts.length === 2 && q.a !== railwayStart && q.b !== railwayStart && hits(q.pts[0]!, q.pts[1]!))) {
    const [x, z] = [(e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2];
    const by = joints.sort((p, q) => away(e.pts, p.x, p.z) - away(e.pts, q.x, q.z))[0];
    if (!by) throw new Error(`no node of the railway for the line at ${[x, z].map(Math.round).join()}`);
    const end = e.b;
    e.b = by;
    e.pts = [e.pts[0]!, [by.x, by.z]];
    g.add(by, end, [[0, 0], [0, 0]], 'edge', 9);
  }
  const many = g.edges.length;
  if (g.cross() || g.edges.length !== many) throw new Error(`something crosses the railway: ${g.edges.slice(many).map((e) => `${e.kind} at ${e.pts[0]!.map(Math.round).join()}`).join('; ')}`);
}

const rings = g.blocks();
// Every line has a block on both sides, but for those around the whole world.
const sides = new Set(rings.flatMap((ring) => ring.map(({ e, ahead }) => `${g.edges.indexOf(e)} ${ahead}`)));
if (sides.size !== g.edges.length * 2 - 6) console.log(`${g.edges.length * 2 - 6 - sides.size} sides of lines without a block`);
/** Blocks that are river: just inside of their banks there is water. */
const rivers = new Set(rings.filter((ring) => {
  let [wet, all] = [0, 0];
  for (const { e, ahead } of ring) {
    if (coast || e.kind !== 'shore') continue;
    const p = ahead ? e.pts : e.pts.slice().reverse();
    for (let k = 1; k < p.length; k++) {
      const [[ax, az], [bx, bz]] = [p[k - 1]!, p[k]!];
      const d = Math.hypot(bx - ax, bz - az) || 1;
      if (drowned((ax + bx) / 2 - ((bz - az) / d) * 1.2, (az + bz) / 2 + ((bx - ax) / d) * 1.2)) wet += d;
      all += d;
    }
  }
  return wet > all / 2;
}));
// Where a river leaves the window it ends at a bank.
for (const ring of rivers) for (const { e } of ring) if (e.kind === 'edge' && rings.some((r) => !rivers.has(r) && r.some((q) => q.e === e) && outline(r).some(([x, z]) => x < x0 - 1 || x > x1 + 1 || z < z0 - 1 || z > z1 + 1))) e.kind = 'shore';
const sorted = rings.map((ring) => ({ ring, pts: outline(ring) })).sort((a, b) => a.pts[0]![1] - b.pts[0]![1] || a.pts[0]![0] - b.pts[0]![0]);
const middle = (p: XZ[]): XZ => {
  let [x, z] = [0, 0];
  for (let k = 0; k < p.length; k++) {
    const [a, b] = [p[k]!, p[(k + 1) % p.length]!];
    const c = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * c;
    z += (a[1] + b[1]) * c;
  }
  return [x / (3 * area2(p)), z / (3 * area2(p))];
};

/** The ways of the map behind each line: one, or both carriageways. A way counts if it goes along with a good part of the line. */
const behind = streets.map((q) => ({ q, pts: line(q.geometry) }));
const byHand = new Set((recipe.corrections ?? []).flatMap((c) => c.foot ?? []));
for (const id of byHand) if (!streets.some((q) => q.id === id)) throw new Error(`way ${id} of the corrections is not among the streets of the map: look at it again`);
const waysOf = g.edges.map((e) => {
  if (e.kind !== 'street') return [];
  const count = new Map<Thing, number>();
  const n = Math.max(3, Math.ceil(lengthOf(e.pts) / 5));
  for (let i = 0; i < n; i++) {
    let left = (lengthOf(e.pts) * (i + 0.5)) / n;
    let k = 1;
    while (k < e.pts.length - 1 && left > dist(e.pts[k - 1]!, e.pts[k]!)) left -= dist(e.pts[k - 1]!, e.pts[k++]!);
    const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
    const t = left / (dist(a, b) || 1);
    const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const near = behind.map(({ q, pts }) => ({ q, d: away(pts, x, z) })).filter(({ d }) => d < (e.double ? 14 : 8)).sort((p, q) => p.d - q.d);
    for (const { q } of near.slice(0, e.double ? 2 : 1)) count.set(q, (count.get(q) ?? 0) + 1);
  }
  return [...count].filter(([, k]) => k > n * 0.3).sort((p, q) => q[1] - p[1]).map(([q]) => q);
});
/** Lines for people alone. */
const foot = new Set(waysOf.flatMap((ways, k) => (ways.length > 0 && ways.every((q) => byHand.has(q.id) || q.tags!.highway === 'pedestrian' || q.tags!.highway === 'footway') ? [k] : [])));
/** Those of them that are dark. */
const dark = new Set([...foot].filter((k) => waysOf[k]!.length > 0 && waysOf[k]!.every((q) => recipe.lava?.ways.includes(q.id) || joined.get(q.id)?.lava)));
/** Is this inside a square of grey stone? */
const onGrey = (at: XZ): boolean => (recipe.paving ?? []).some(({ grey }) => grey && inside(Array.from({ length: grey.length / 2 }, (_, k): XZ => [grey[k * 2]!, grey[k * 2 + 1]!]), ...at));
/** On a square that is `bare` nothing is strewn about: there are only the things set by hand, and people. */
const isBare = (at: XZ): boolean => (recipe.paving ?? []).some(({ bare, grey }) => bare && grey && inside(Array.from({ length: grey.length / 2 }, (_, k): XZ => [grey[k * 2]!, grey[k * 2 + 1]!]), ...at));
/** Corners in turn, as pairs. */
const ringOf = (p: readonly number[]): XZ[] => Array.from({ length: p.length / 2 }, (_, k): XZ => [p[k * 2]!, p[k * 2 + 1]!]);
/** Ways across dark paving are dark as well. */
for (const k of foot) if ((recipe.paving ?? []).some(({ dark: p }) => p && inside(ringOf(p), ...middle(g.edges[k]!.pts)))) dark.add(k);
/** How the block with this middle is paved, if it is part of a square. */
const squareAt = (at: XZ): 'stone' | 'slabs' | 'grey' | undefined => (recipe.paving ?? []).find(({ square, rim }) => square && inside(ringOf(rim!), ...at))?.square;
/** Does nothing stand here? */
const bare = (x: number, z: number): boolean => (recipe.bare ?? []).some(({ rim }) => inside(ringOf(rim), x, z));
/** The ways across such a square are grey as well. A way of our own, like that of a tram, keeps its light strip. */
const greyed = new Set([...foot].filter((k) => {
  const at = middle(g.edges[k]!.pts);
  return onGrey(at) && ![...(recipe.own ?? []).map(({ along }) => along.map((p) => local(...p))), ...(recipe.joined ?? []).map(({ along }) => along)].some((way) => away(way, ...at) < 6);
}));
const trading = new Set([...waysOf.keys()].filter((k) => waysOf[k]!.some((q) => recipe.trading?.streets.includes(q.tags?.name ?? ''))));
for (const id of recipe.lava?.ways ?? []) if (![...dark].some((k) => waysOf[k]!.some((q) => q.id === id))) throw new Error(`way ${id} is no street for people alone, so it cannot be of lava`);

// How wide a street can be between its houses.
const MAJOR = 3;
const halfOf = new Map<Edge, number>();
const rails = osm.elements.filter((q) => q.type === 'way' && q.tags?.railway === 'tram').map((q) => line(q.geometry));
/** Does the tram run along a street? */
const tracks = (e: Edge): boolean => waysOf[g.edges.indexOf(e)]!.some((q) => recipe.trams?.includes(q.id)) || e.pts.slice(1).every((b, k) => {
  const [x, z] = [(b[0] + e.pts[k]![0]) / 2, (b[1] + e.pts[k]![1]) / 2];
  return rails.some((p) => away(p, x, z) < 11);
});
/** Streets with a lane for cycles on the asphalt. */
const lane = (s: Thing): boolean => ['cycleway', 'cycleway:both', 'cycleway:left', 'cycleway:right'].some((k) => /^(lane|opposite_lane|track|opposite_track)$/.test(s.tags![k] ?? ''));
const cycled = streets.filter(lane).map((s) => line(s.geometry));
const forCycles = (e: Edge): boolean => {
  // Of two carriageways only the one that has the lane.
  if (exactly(...e.pts[Math.floor(e.pts.length / 2)]!)) {
    const of = waysOf[g.edges.indexOf(e)]![0];
    return of !== undefined && lane(of);
  }
  const at = [0.25, 0.5, 0.75].map((t) => {
    let left = lengthOf(e.pts) * t;
    for (let k = 1; k < e.pts.length; k++) {
      const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
      const d = dist(a, b);
      if (left <= d) return [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d] as XZ;
      left -= d;
    }
    return e.pts[e.pts.length - 1]!;
  });
  return cycled.some((p) => at.every(([x, z]) => away(p, x, z) < 9));
};
const walls = houses.map((h) => {
  const [xs, zs] = [h.outer.map((p) => p[0]), h.outer.map((p) => p[1])];
  return { h, line: [...h.outer, h.outer[0]!], box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const };
});
const narrowing = [...walls, ...stoodFor.map((outer) => {
  const [xs, zs] = [outer.map((p) => p[0]), outer.map((p) => p[1])];
  return { h: { outer }, line: [...outer, outer[0]!], box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const };
})];
for (const e of g.edges) {
  if (e.kind !== 'street') continue;
  const one = waysOf[g.edges.indexOf(e)]!.flatMap((q) => joined.get(q.id) ?? [])[0];
  if (one) {
    halfOf.set(e, one.half);
    continue;
  }
  const rooms: number[] = [];
  /** The same without the walls of stand-ins. */
  const open: number[] = [];
  for (let k = 1; k < e.pts.length; k++) {
    const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
    const n = Math.ceil(dist(a, b) / 6);
    for (let i = 0; i < n; i++) {
      const [x, z] = [a[0] + ((b[0] - a[0]) * (i + 0.5)) / n, a[1] + ((b[1] - a[1]) * (i + 0.5)) / n];
      let [d, free] = [30, 30];
      for (const { h, line, box } of narrowing) {
        if (Math.abs(h.outer[0]![0] - x) >= 200 || Math.abs(h.outer[0]![1] - z) >= 200 || box[0] - x > free || x - box[2] > free || box[1] - z > free || z - box[3] > free) continue;
        const to = away(line, x, z);
        d = Math.min(d, to);
        if (!stoodFor.includes(h.outer)) free = Math.min(free, to);
      }
      rooms.push(d);
      open.push(free);
    }
  }
  const room = rooms.sort((a, b) => a - b)[Math.floor(rooms.length * 0.25)]!;
  const wide = e.double || e.rank >= MAJOR;
  const fits = (half: number): boolean => room > half + WALK - 0.8;
  // The widths say what a street has, see `PROFILES` in real.ts: 8.9 and 5.5 have lanes for cycles.
  const broad = !wide ? 0 : forCycles(e) ? (fits(8.9) ? 8.9 : fits(5.5) ? 5.5 : 0) : fits(7) ? 7 : fits(5) ? 5 : 0;
  // There the pavement may be a little narrower, but the lanes do not stop for one block.
  const before = open.sort((a, b) => a - b)[Math.floor(open.length * 0.25)]!;
  const kept = !broad && wide && forCycles(e) && room >= 5.5 && before > 5.5 + WALK - 0.8 ? 5.5 : 0;
  const half = broad || kept || (room > 3.6 + WALK - 0.5 ? 3.6 : 3);
  // Two tracks need more than the narrowest street has.
  if (half < 3.6 && tracks(e)) console.log(`street with trams made wider: ${g.edges.indexOf(e)} at ${e.pts[0]!.map(Math.round).join(',')}, walls ${room.toFixed(1)} m from its middle`);
  halfOf.set(e, tracks(e) ? Math.max(half, 3.6) : half);
}

for (const e of railway.keys()) halfOf.set(e, TRACKS);
const twins = new Set(g.edges.filter((e, k) => e.kind === 'street' && waysOf[k]!.some((q) => recipe.median?.streets.includes(q.tags?.name ?? ''))));
// A main road that is drawn narrower stays one, with its lights and crossings.
const asWide = new Map(halfOf);
narrow(g.edges, twins, halfOf);
for (const { at, half } of recipe.tight ?? []) {
  const [x, z] = local(...at);
  const e = g.edges.filter((q) => q.kind === 'street').sort((a, b) => away(a.pts, x, z) - away(b.pts, x, z))[0]!;
  halfOf.set(e, Math.min(halfOf.get(e)!, half));
}
const squeezed = new Set([...halfOf].flatMap(([e, half]) => (half < asWide.get(e)! && asWide.get(e)! >= 7 ? [e] : [])));
/** Is this place too close to the railway? */
const atRailway = (x: number, z: number): boolean => [...railway].some(([e, l]) => {
  if (away(e.pts, x, z) < l.free) return true;
  if (!l.station) return false;
  const [a, b] = [e.pts[0]!, e.pts[e.pts.length - 1]!];
  const n = dist(a, b);
  const [ux, uz] = [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  const s = (x - a[0]) * ux + (z - a[1]) * uz;
  const o = ((z - a[1]) * ux - (x - a[0]) * uz) * l.station.house;
  return s > 0 && s < n && o > 0 && o < l.station.yard;
});

/** The middle of each car park at the surface. */
const lots = osm.elements.filter((q) => q.type === 'way' && q.tags?.amenity === 'parking' && (q.tags.parking ?? 'surface') === 'surface').map((q) => middle(line(q.geometry)));
const greens = osm.elements.filter((q) => q.type === 'way' && !recipe.gardens?.some((h) => h.paved && h.instead.includes(q.id)) && (q.tags?.leisure === 'park' || q.tags?.leisure === 'garden' || q.tags?.landuse === 'grass')).map((q) => line(q.geometry)).filter((p) => p.length > 3);
/** Lawns and flower beds, for the blocks that have just what the source has. */
const lawns = [...osm.elements.filter((q) => q.type === 'way' && !recipe.gardens?.some((h) => h.instead.includes(q.id)) && (q.tags?.leisure === 'park' || q.tags?.leisure === 'garden' || q.tags?.landuse === 'grass' || q.tags?.natural === 'grassland')).map((q) => line(q.geometry).slice(0, -1)), ...(recipe.gardens ?? []).filter((h) => !h.onPaving).flatMap((h) => h.beds.map((b) => b.map((p) => local(...p))))].filter((p) => p.length > 2).map((p) => (area2(p) < 0 ? p.reverse() : p));
/** An eight sided bed around a tree. */
const round8 = ([x, z]: XZ, r: number): XZ[] => Array.from({ length: 8 }, (_, k): XZ => [x + r * Math.cos((k * Math.PI) / 4), z + r * Math.sin((k * Math.PI) / 4)]);
/** Beds that show on the pavement they lie on. */
const isles = (recipe.gardens ?? []).filter((h) => h.onPaving).flatMap((h) => [...h.beds.map((b) => b.map((p) => local(...p))), ...(h.ring ? h.trees.map(([lat, lon]) => round8(local(lat, lon), h.ring!)) : [])]).map((p) => (area2(p) < 0 ? p.reverse() : p));
const trees: XZ[] = [];
for (const q of osm.elements) {
  if (recipe.gardens?.some((h) => h.instead.includes(q.id))) continue;
  if (q.tags?.natural === 'tree' && q.type === 'node') trees.push(local(q.lat!, q.lon!));
  if (q.tags?.natural !== 'tree_row') continue;
  const p = line(q.geometry);
  for (let k = 1; k < p.length; k++) {
    const n = Math.max(1, Math.round(dist(p[k - 1]!, p[k]!) / 8));
    for (let i = 0; i < n; i++) trees.push([p[k - 1]![0] + ((p[k]![0] - p[k - 1]![0]) * i) / n, p[k - 1]![1] + ((p[k]![1] - p[k - 1]![1]) * i) / n]);
  }
}

for (const { every, along, apart } of recipe.rows ?? []) {
  const p = along.map((q) => local(...q));
  for (let k = 1; k < p.length; k++) {
    const [a, b] = [p[k - 1]!, p[k]!];
    for (let s = 0; s < dist(a, b); s += every) {
      const at: XZ = [a[0] + ((b[0] - a[0]) * s) / dist(a, b), a[1] + ((b[1] - a[1]) * s) / dist(a, b)];
      // Where trees stand already, none is added.
      if (apart === undefined || !trees.some((q) => dist(q, at) < apart)) trees.push(at);
    }
  }
}

/** Metres from a line that nothing may be built on. */
const keep = (e: Edge): number => (e.kind === 'street' ? halfOf.get(e)! + WALK : e.kind === 'shore' ? (coast ? 6 : 0.4) : (railway.get(e)?.free ?? 1));

/** x, z, direction in degrees, width, depth, floors, colour. */
type Piece = [number, number, number, number, number, number, number];

const round2 = (v: number): number => Math.round(v * 100) / 100;
/** Trees with a model of their own, and how high it is. */
const TREES: Record<string, number> = { magnolia: 6.2, ficus: 8.7, clipfig: 5, datepalm: 9.4, fanpalm: 2.7, jacaranda: 6.4, evergreen: 12.2, bigtree: 8.6, umbrellapine: 13.8, yucca: 5.2, youngtree: 3.8 };
/** How wide the crown is of those that can be given a width of their own. */
const CROWNS: Record<string, number> = { bigtree: 4.8 };
/** The leaves of those whose model is white without a colour. */
const LEAVES: Record<string, string> = { bigtree: '5f9e4a' };
const yards = recipe.yards ?? [];
const raised = recipe.raised ?? [];
const rims = yards.map(({ rim }) => rim.map(([x, z]): XZ => [x, z]));
const tops = raised.map(({ rim }) => rim.map(([x, z]): XZ => [x, z]));
/** Along the edge of a yard: metres outwards from it to the middle of the rail, and how long a piece of it is. */
const RAIL = { out: 0.25, long: 4 };
/** The head of a flight of steps: so far from its middle it reaches the street, and so wide is the opening in the rail there. */
const HEAD = { along: 3, wide: 1.1 };

type Railing = [what: string, x: number, z: number, turn: number, wide: number, high: number, tint: number];

/** The fences of gardens, piece by piece, and their gates. A gate is `wide` metres of fence that are left out; it faces out of the garden. */
function enclosures(): Railing[] {
  const out: Railing[] = [];
  for (const { fence } of recipe.gardens ?? []) {
    if (!fence) continue;
    const way = osm.elements.find((q) => q.type === 'way' && q.id === fence.way);
    if (!way) throw new Error(`the fence ${fence.way} is not in the map`);
    let rim = line(way.geometry).slice(0, -1);
    // Walked round so that outside is at the right hand of the direction of the front.
    if (area2(rim) < 0) rim = rim.reverse();
    const open = new Set<number>();
    rim.forEach(([ax, az], k) => {
      const [bx, bz] = rim[(k + 1) % rim.length]!;
      const d = Math.hypot(bx - ax, bz - az);
      if (d < 0.1) return;
      const [ux, uz] = [(bx - ax) / d, (bz - az) / d];
      const turn = Math.round((Math.atan2(uz, -ux) * 1800) / Math.PI) / 10;
      const gaps: [number, number][] = [];
      fence.gates.forEach(([x, z, wide], n) => {
        const s = (x - ax) * ux + (z - az) * uz;
        if (s < 0 || s > d || away([[ax, az], [bx, bz]], x, z) > 1.5) return;
        gaps.push([s - wide / 2, s + wide / 2]);
        if (!open.has(n)) out.push(['parkgate', round2(ax + ux * s), round2(az + uz * s), turn, round2(wide / 7), 1, 0xffffff]);
        open.add(n);
      });
      let from = 0;
      for (const [to, next] of [...gaps.sort((a, b) => a[0] - b[0]), [d, d] as [number, number]]) {
        const long = to - from;
        const n = Math.max(1, Math.round(long / 3));
        for (let q = 0; q < n && long > 0.4; q++) {
          const s = from + (long / n) * (q + 0.5);
          out.push(['parkrail', round2(ax + ux * s), round2(az + uz * s), turn, round2(long / n / 3), 1, 0xffffff]);
        }
        from = next;
      }
    });
    if (open.size !== fence.gates.length) throw new Error(`a gate of the fence ${fence.way} is not on it`);
  }
  return out;
}

/** A dense old garden: trees on a loose grid wherever there is room, and then what a small hole begins with beside the paths. */
function plantings(): Railing[] {
  const out: Railing[] = [];
  const TALL = [['ficus', 1.15, 1.15, 0x4d7f43], ['ficus', 1.05, 1.2, 0x3f7040], ['bigtree', 2.1, 1.4, 0x6c9668], ['pine', 3, 1.6, 0x34603c], ['ficus', 1.2, 1.1, 0x335f36], ['bigtree', 1.9, 1.3, 0x5d8f4c], ['datepalm', 0.95, 1.1, 0xffffff], ['pine', 2.6, 1.4, 0x3a6a39]] as const;
  const SMALL = [['bush', 0x4d7f43], ['bush', 0x3f7040], ['flowers', 0xf2b8c6], ['bush', 0x5d8f4c], ['bloom', 0xf4d35e], ['bush', 0x6c9668], ['bloom', 0xffffff]] as const;
  /** A number from 0 to 1 that looks like chance and is the same every time. */
  const odd = (k: number, m = 0.618034): number => (k * m + 0.137) % 1;
  const way = (id: number): XZ[] => {
    const q = osm.elements.find((e) => e.type === 'way' && e.id === id);
    if (!q) throw new Error(`the way ${id} of a planting is not in the map`);
    return line(q.geometry);
  };
  for (const { planting, fence, stands = [] } of recipe.gardens ?? []) {
    if (!planting || !fence) continue;
    const rim = way(fence.way);
    const paths = planting.paths.map(way);
    const [w, n, e, s] = [Math.min(...rim.map((p) => p[0])), Math.min(...rim.map((p) => p[1])), Math.max(...rim.map((p) => p[0])), Math.max(...rim.map((p) => p[1]))];
    const all: XZ[] = stands.map(([, x, z]) => [x, z]);
    const tall: XZ[] = stands.filter(([what]) => what in TREES).map(([, x, z]) => [x, z]);
    const free = (x: number, z: number, edge: number): boolean => inside(rim, x, z) && away(rim, x, z) > edge
      && !planting.boxes.some(([a, b, c, d]) => x > a && x < c && z > b && z < d) && !planting.open.some(([a, b, r]) => Math.hypot(x - a, z - b) < r);
    let k = 0;
    for (let j = 0; n + j * 5 < s; j++) {
      for (let i = 0; w + i * 5.5 < e; i++) {
        k++;
        const x = w + i * 5.5 + (j % 2) * 2.7 + (odd(k) - 0.5) * 2.5;
        const z = n + j * 5 + (odd(k, 0.754877) - 0.5) * 2.5;
        if (!free(x, z, 2.5) || paths.some((p) => away(p, x, z) < 3) || tall.some((q) => dist(q, [x, z]) < 5.5)) continue;
        const [kind, wide, high, tint] = TALL[k % TALL.length]!;
        tall.push([x, z]);
        out.push([kind, round2(x), round2(z), (k * 137) % 360, wide, high, tint]);
      }
    }
    for (let got = 0, tried = 0; got < 150 && tried < 3000; tried++) {
      k++;
      const [x, z] = [w + odd(k) * (e - w), n + odd(k, 0.754877) * (s - n)];
      const d = Math.min(...paths.map((p) => away(p, x, z)));
      if (!free(x, z, 1.2) || d < 2 || d > 7 || [...all, ...tall].some((q) => dist(q, [x, z]) < 2.2)) continue;
      const [kind, tint] = SMALL[k % SMALL.length]!;
      all.push([x, z]);
      out.push([kind, round2(x), round2(z), (k * 71) % 360, 1, 1, tint]);
      got++;
    }
  }
  return out;
}

/** The low clipped hedges round the beds of the gardens that have them, in pieces of at most 2.8 m. */
function hedges(): Railing[] {
  const out: Railing[] = [];
  for (const { beds, hedge, gaps = [] } of recipe.gardens ?? []) {
    if (hedge === undefined) continue;
    const open = gaps.map((p) => local(...p));
    for (const bed of beds) {
      let p = bed.map((q) => local(...q));
      if (area2(p) < 0) p = p.reverse();
      for (let k = 0; k < p.length; k++) {
        const [a, b] = [p[k]!, p[(k + 1) % p.length]!];
        const d = dist(a, b);
        if (d < 0.6) continue;
        const [ux, uz] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
        const n = Math.ceil(d / 2.8);
        for (let i = 0; i < n; i++) {
          const s = (d * (i + 0.5)) / n;
          // The streets of the game are wider than those of the aerial photo: where one reaches over the bed, the hedge moves in.
          let deep = hedge;
          const place = (on = 0): XZ => [a[0] + ux * (s + on) - uz * deep, a[1] + uz * (s + on) + ux * deep];
          const onRoad = (): boolean => [-d / n / 2, 0, d / n / 2].some((on) => g.edges.some((e, j) => e.kind === 'street' && !foot.has(j) && away(e.pts, ...place(on)) < halfOf.get(e)! + 0.5));
          while (deep < hedge + 2.5 && onRoad()) deep += 0.25;
          if (onRoad()) continue;
          const [x, z] = place();
          if (open.some((q) => dist(q, [x, z]) < 1.8)) continue;
          // A little short of its place, so that two never share a face at a corner.
          const wide = Math.round((d / n / 4) * 92) / 100;
          out.push(['hedge', round(x), round(z), Math.round((Math.atan2(-uz, ux) * 180) / Math.PI + 360) % 360, wide, 0.45, 0x3f6b45]);
        }
      }
    }
  }
  return out;
}

/** Rails along the yards and the terraces, and the steps down into them. Only once the heights of the land are known. */
function railings(): Railing[] {
  const out: Railing[] = [];
  for (const { rim, open = [], floor, steps = [], off, fence = 'yardrail' } of [...yards.map((y) => ({ ...y, off: RAIL.out })), ...raised.map((y) => ({ ...y, off: -RAIL.out, steps: [], fence: undefined }))]) {
    const heads = steps.map(([x, z, turn]): XZ => {
      const t = (turn * Math.PI) / 180;
      return [x + Math.cos(t) * HEAD.along, z - Math.sin(t) * HEAD.along];
    });
    rim.forEach(([ax, az], k) => {
      if (open.includes(k)) return;
      const [bx, bz] = rim[(k + 1) % rim.length]!;
      const d = Math.hypot(bx - ax, bz - az);
      const [ux, uz] = [(bx - ax) / d, (bz - az) / d];
      // Where one goes down.
      const gaps = heads.filter(([x, z]) => away([[ax, az], [bx, bz]], x, z) < 1.2).map(([x, z]) => (x - ax) * ux + (z - az) * uz).sort((a, b) => a - b);
      let from = 0;
      for (const to of [...gaps.map((g) => g - HEAD.wide / 2), d]) {
        const n = Math.max(1, Math.round((to - from) / RAIL.long));
        const long = (to - from) / n;
        for (let q = 0; q < n && long > 0.3; q++) {
          const s = from + long * (q + 0.5);
          out.push([fence, round2(ax + ux * s + uz * off), round2(az + uz * s - ux * off), Math.round((Math.atan2(-uz, ux) * 1800) / Math.PI) / 10, Math.round((long / RAIL.long) * 1000) / 1000, 1, 0xffffff]);
        }
        from = to + HEAD.wide;
      }
    });
    steps.forEach(([x, z, turn], k) => out.push(['yardsteps', x, z, turn, 1, Math.round(((level(...heads[k]!) - floor) / 3) * 100) / 100, 0xffffff]));
  }
  return out;
}
/** Streets of steps. They are none of the streets of the game, so nothing drives there: they lie in a block, and go up from the pavement of one street to that of another. */
interface Flight { pts: XZ[]; half: number; /** So many steps, if somebody has counted them. */ count: number | null; name: string; box: [number, number, number, number] }
const flights: Flight[] = [];
for (const q of osm.elements) {
  if (!recipe.sheets || q.type !== 'way' || q.tags?.highway !== 'steps') continue;
  const t = q.tags;
  if (t.covered === 'yes' || t.tunnel !== undefined || t.indoor === 'yes' || t.access === 'private' || recipe.absent?.some((r) => r.ways.includes(q.id))) continue;
  const p = line(q.geometry);
  const long = lengthOf(p);
  // The names are of long and broad ones. Hardly any has its width in the map.
  const half = t.width ? Math.min(6, Math.max(1.5, Number.parseFloat(t.width))) / 2 : t.name || long > 60 ? 2.2 : 1.5;
  const free = ([x, z]: XZ): boolean =>
    x > x0 && x < x1 && z > z0 && z < z1 && !g.edges.some((e) => away(e.pts, x, z) < (e.kind === 'street' ? halfOf.get(e)! + WALK - 0.2 : e.kind === 'shore' ? 6 : (railway.get(e)?.free ?? 1))) && !housed(x, z) && ![...rims, ...tops].some((r) => inside(r, x, z) || away([...r, r[0]!], x, z) < half);
  const at = (s: number): XZ => {
    let left = s;
    for (let k = 1; k < p.length; k++) {
      const d = dist(p[k - 1]!, p[k]!);
      if (left <= d || k === p.length - 1) return [p[k - 1]![0] + ((p[k]![0] - p[k - 1]![0]) * Math.min(1, left / d)), p[k - 1]![1] + ((p[k]![1] - p[k - 1]![1]) * Math.min(1, left / d))];
      left -= d;
    }
    return p[0]!;
  };
  const corners: number[] = [];
  p.reduce((s, c, k) => {
    const sum = k ? s + dist(p[k - 1]!, c) : 0;
    corners.push(sum);
    return sum;
  }, 0);
  const n = Math.max(1, Math.round(long / 0.5));
  for (let k = 0, from = -1; k <= n + 1; k++) {
    const open = k <= n && free(at((long * k) / n));
    if (open && from < 0) from = k;
    if (open || from < 0) continue;
    const [s0, s1] = [(long * from) / n, (long * (k - 1)) / n];
    from = -1;
    // What is shorter is part of a pavement or a garden.
    if (s1 - s0 < 4) continue;
    const pts = [at(s0), ...p.filter((_, c) => corners[c]! > s0 + 0.3 && corners[c]! < s1 - 0.3), at(s1)];
    const [xs, zs] = [pts.map((c) => c[0]), pts.map((c) => c[1])];
    flights.push({ pts, half, count: t.step_count && s1 - s0 > long * 0.8 ? Number.parseInt(t.step_count, 10) || null : null, name: t.name ?? '', box: [Math.min(...xs) - 6, Math.min(...zs) - 6, Math.max(...xs) + 6, Math.max(...zs) + 6] });
  }
}
const onSteps = (x: number, z: number): boolean => flights.some(({ box: [w, n, e, s], pts, half }) => x > w && x < e && z > n && z < s && away(pts, x, z) < half + 0.4);
console.log(`${flights.length} streets of steps, ${Math.round(flights.reduce((n, f) => n + lengthOf(f.pts), 0))} m`);
const landmarks = recipe.landmarks.map((l) => ({ ...l, xz: local(...l.at) }));
/** The streets of the game are wider than the real ones: a tree set by hand that would stand in one moves to the pavement, up to 3 m, or is left out. */
function offRoad(x: number, z: number): XZ | null {
  const roads = g.edges.filter((e, k) => e.kind === 'street' && !foot.has(k));
  const clear = (px: number, pz: number): boolean => roads.every((e) => away(e.pts, px, pz) > halfOf.get(e)! + 0.6);
  if (clear(x, z)) return [x, z];
  for (let r = 0.25; r <= 3; r += 0.25) {
    for (let k = 0; k < 16; k++) {
      const [px, pz] = [x + Math.cos((k * Math.PI) / 8) * r, z + Math.sin((k * Math.PI) / 8) * r];
      if (clear(px, pz)) return [px, pz];
    }
  }
  console.log(`tree in the middle of a street, left out: ${Math.round(x)},${Math.round(z)}`);
  return null;
}

/** The stones at the foot of the shore, one piece behind the other. Their middle stays 2 m inside of the land, so that a block has them. */
function shoreBanks(): (string | number)[][] {
  const out: (string | number)[][] = [];
  for (const { what, along } of recipe.stones ?? []) {
    const pts = along.map((p) => local(...p));
    const shores = g.edges.filter((e) => e.kind === 'shore').map((e) => e.pts);
    let [next, moved] = [3.8, 0];
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1]!, pts[k]!];
      const d = dist(a, b);
      const [dx, dz] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
      for (; next < d; next += 7.6) {
        // The line of the recipe says which stretch and which side is the sea. The stones lie on the shore that the game draws.
        const [px, pz] = [a[0] + dx * next, a[1] + dz * next];
        let [x, z, ux, uz, far] = [px, pz, dx, dz, 15];
        for (const line of shores) {
          for (let j = 1; j < line.length; j++) {
            const [[ax, az], [bx, bz]] = [line[j - 1]!, line[j]!];
            const long = dist(line[j - 1]!, line[j]!);
            const t = Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / (long * long || 1)));
            const [qx, qz] = [ax + (bx - ax) * t, az + (bz - az) * t];
            const by = Math.hypot(px - qx, pz - qz);
            if (by >= far || long === 0) continue;
            const way = (bx - ax) * dx + (bz - az) * dz < 0 ? -1 : 1;
            [x, z, ux, uz, far] = [qx, qz, (way * (bx - ax)) / long, (way * (bz - az)) / long, by];
          }
        }
        if (far === 15) continue;
        moved = Math.max(moved, far);
        out.push([what, round(x + uz * 2), round(z - ux * 2), Math.round((Math.atan2(-uz, ux) * 180) / Math.PI + 360) % 360, 1, 1, 0xffffff]);
      }
      next -= d;
    }
    console.log(`${what}: laid on the shore of the game, at most ${moved.toFixed(1)} m from the line of the recipe`);
  }
  return out;
}
/** Does a landmark need this place? */
const taken = (x: number, z: number): boolean => rims.some((p) => inside(p, x, z) || away([...p, p[0]!], x, z) < 0.6) || tops.some((p) => away([...p, p[0]!], x, z) < 0.6) || onSteps(x, z) || landmarks.some(({ xz, turn, room }) => {
  if (!room) return false;
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const [dx, dz] = [x - xz[0], z - xz[1]];
  return Math.abs(dx * c - dz * s) < room[0] / 2 && Math.abs(dx * s + dz * c) < room[1] / 2;
});

/** Houses with a height that was measured, and those without. */
const tally = { measured: 0, guessed: 0 };

/** The largest rectangles in what is free, in squares of a metre, until only crumbs are left. */
function rectangles(from: readonly (readonly boolean[])[]): { a: number; i: number; j: number; w: number; d: number }[] {
  const free = from.map((row) => row.slice());
  const [d, w] = [free.length, free[0]?.length ?? 0];
  const out: { a: number; i: number; j: number; w: number; d: number }[] = [];
  for (;;) {
    let best = { a: 0, i: 0, j: 0, w: 0, d: 0 };
    const high = new Array<number>(w).fill(0);
    for (let j = 0; j < d; j++) {
      for (let i = 0; i < w; i++) high[i] = free[j]![i] ? high[i]! + 1 : 0;
      for (let i = 0; i < w; i++) {
        let least = high[i]!;
        for (let k = i; k < w && least >= 4; k++) {
          least = Math.min(least, high[k]!);
          const wide = k - i + 1;
          if (wide >= 4 && least >= 4 && wide * least > best.a) best = { a: wide * least, i, j: j - least + 1, w: wide, d: least };
        }
      }
    }
    if (best.a < 24) return out;
    out.push(best);
    for (let j = 0; j < best.d; j++) for (let i = 0; i < best.w; i++) free[best.j + j]![best.i + i] = false;
  }
}

/** Cuts what a building covers in a block into rectangles. */
function cut(h: House, ring: Ring, pts: XZ[], tint: number, played: boolean): Piece[] {
  // Along its longest walls.
  let [c, s, most] = [1, 0, 0];
  for (let k = 0; k < h.outer.length; k++) {
    const [a, b] = [h.outer[k]!, h.outer[(k + 1) % h.outer.length]!];
    const d = dist(a, b);
    if (d > most) [c, s, most] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d, d];
  }
  const us = h.outer.map(([x, z]) => x * c + z * s);
  const vs = h.outer.map(([x, z]) => z * c - x * s);
  const [u0, v0] = [Math.min(...us), Math.min(...vs)];
  const [w, d] = [Math.ceil(Math.max(...us) - u0), Math.ceil(Math.max(...vs) - v0)];
  const world = (u: number, v: number): XZ => [(u0 + u) * c - (v0 + v) * s, (u0 + u) * s + (v0 + v) * c];
  const free = Array.from({ length: d }, (_, j) => Array.from({ length: w }, (_, i) => {
    const [x, z] = world(i + 0.5, j + 0.5);
    return inside(h.outer, x, z) && !h.holes.some((q) => inside(q, x, z)) && inside(pts, x, z) && ring.every(({ e }) => away(e.pts, x, z) > keep(e)) && !taken(x, z) && !atRailway(x, z);
  }));
  const size = Math.abs(area2(h.outer)) / 2;
  const kind = h.tags.building!;
  const style = recipe.styles?.find((s) => s.ways.includes(h.id));
  // Colours from COLOURS on are those of the styles.
  if (style) tint = COLOURS + STYLES.indexOf(style.what) * 3 + (style.ways.indexOf(h.id) % 3);
  const long = style?.what === 'palazzata';
  const told = style ?? recipe.floors?.find((s) => s.ways.includes(h.id));
  const floors = told ? told.floors : Math.min(12, Math.max(1, Math.round(Number(h.tags['building:levels']) || Number(h.tags.height) / FLOOR || (/^(garage|garages|shed|kiosk|service|hut)$/.test(kind) || size < 60 ? 1 : /^(church|cathedral|chapel)$/.test(kind) ? 5 : size < 140 ? 2 + (h.id % 2) : 3 + (h.id % 3)))));
  /** Floors that fit into measured metres. */
  const counted = (m: number): number => Math.min(14, Math.max(1, Math.round((m - CAP) / FLOOR)));
  const whole = told ? NaN : roofOf(free.flatMap((row, j) => row.flatMap((is, i): XZ[] => (is && i % 2 === 0 && j % 2 === 0 ? [world(i + 0.5, j + 0.5)] : []))));
  const known = !Number.isNaN(whole) && whole >= LOWEST;
  if (played && !style) tally[known ? 'measured' : 'guessed']++;
  const out: Piece[] = [];
  const old = recipe.gables && !style && floors > 1 && !/^(church|cathedral|chapel|school|public|office|retail|hotel|university)$/.test(kind);
  const gabled = old && size < 420;
  // Where gables are the custom the large houses have tiles on their roofs too, but not a flat one.
  if (old && floors > 3) tint = COLOURS + STYLES.indexOf('tilehouse') * 3 + (h.id % 3);
  /** Where the whole house looks, from its first piece on, and which one stands at the street. */
  let looks = -1;
  let front = { by: Infinity, k: -1 };
  const piece = recipe.gables && !played ? COARSE : PIECE;
  /** How high a piece is by itself, seen from so many places on it. */
  const highAt = (places: XZ[]): number => {
    const here = known ? roofOf(places) : NaN;
    const most = counted(whole);
    return !known ? floors : Number.isNaN(here) || Math.abs(counted(here) - most) < 2 ? most : counted(here);
  };
  // Walls at a slant to the others, where that leaves no more of the house out than one direction for all of it does. Not in
  // `exact`, where the houses were fitted to what was made by hand.
  const ahead = recipe.faithful && played && !long && !exactly(...middle(pts))
    ? fronts(h.outer, [c, s], (x, z) => free[Math.floor(z * c - x * s - v0)]?.[Math.floor(x * c + z * s - u0)] ?? false, (x, z) => ring.reduce((n, { e }) => (e.kind === 'street' ? Math.min(n, away(e.pts, x, z) - keep(e)) : n), Infinity))
    : [];
  let boxes = rectangles(free);
  if (ahead.length > 0) {
    const rest = free.map((row, j) => row.map((is, i) => is && !ahead.some((f) => inFront(f, ...world(i + 0.5, j + 0.5), 0.3))));
    const others = rectangles(rest);
    const sum = (q: { a: number }[]): number => q.reduce((n, { a }) => n + a, 0);
    if (sum(others) + ahead.reduce((n, f) => n + f.wide * f.deep, 0) >= sum(boxes) * 0.97) {
      boxes = others;
      for (const { x, z, out: [ox, oz], wide, deep } of ahead) {
        const n = Math.max(1, Math.round(wide / piece));
        for (let i = 0; i < n; i++) {
          const at = ((i + 0.5) / n - 0.5) * wide;
          const [px, pz] = [x - oz * at, z + ox * at];
          const paint = paintOf(px, pz);
          const places = Array.from({ length: 25 }, (_, k): XZ => {
            const [o, t] = [(((k % 5) - 2) * 0.2 * wide) / n, (Math.floor(k / 5) - 2) * 0.2 * deep];
            return [px - oz * o + ox * t, pz + ox * o + oz * t];
          });
          out.push([round(px), round(pz), Math.round(((Math.atan2(ox, oz) * 180) / Math.PI + 360) % 360) % 360, round(wide / n), round(deep), paint?.floors ?? highAt(places), paint?.tint ?? tint]);
        }
      }
    }
  }
  for (const best of boxes) {
    const [nu, nv] = [Math.max(1, Math.round(best.w / piece)), Math.max(1, Math.round(best.d / piece))];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const [pw, pd] = [best.w / nu, best.d / nv];
        const [x, z] = world(best.i + (i + 0.5) * pw, best.j + (j + 0.5) * pd);
        // It looks at the closest street, but a long front has its windows on the long sides only.
        let turn = 0;
        let near = Infinity;
        [[-s, c, pd], [c, s, pw], [s, -c, pd], [-c, -s, pw]].forEach(([fx, fz, deep], k) => {
          if ((long && k % 2) || (looks >= 0 && k !== looks)) return;
          for (const { e } of ring) {
            if (e.kind !== 'street') continue;
            const n = away(e.pts, x + (fx! * deep!) / 2, z + (fz! * deep!) / 2);
            if (n < near - 0.01) [near, turn] = [n, k];
          }
        });
        const [fx, fz] = [[-s, c], [c, s], [s, -c], [-c, -s]][turn]!;
        // Narrow ones all along, and wide ones as several side by side.
        const slim = gabled && (turn % 2 ? pd : pw) <= GABLE;
        if (slim && looks < 0) looks = turn;
        if (slim && near < front.by - 0.5) front = { by: near, k: out.length };
        // Each piece by itself: a low wing is low. One floor more or less than most of the house is only the edge of a roof.
        const high = highAt(Array.from({ length: 25 }, (_, k): XZ => world(best.i + (i + 0.1 + (k % 5) * 0.2) * pw, best.j + (j + 0.1 + Math.floor(k / 5) * 0.2) * pd)));
        const own = slim ? COLOURS + (h.id % 5 < 3 ? 4 : 5) * 3 + (h.id % 3) : tint;
        const paint = paintOf(x, z);
        out.push([round(x), round(z), Math.round(((Math.atan2(fx!, fz!) * 180) / Math.PI + 360) % 360), round(turn % 2 ? pd : pw), round(turn % 2 ? pw : pd), paint?.floors ?? high, paint?.tint ?? own]);
      }
    }
  }
  // Only the one at the street shows what it has.
  if (looks >= 0 && front.k >= 0) out[front.k]![6] = COLOURS + (2 + (h.id % 5 < 3 ? 0 : 1)) * 3 + (h.id % 3);
  return out;
}

const nodes: Knot[] = [];
const number = (n: Knot): number => (nodes.includes(n) ? nodes.indexOf(n) : nodes.push(n) - 1);
const lines = g.edges.map((e) => ({ kind: e.kind, a: number(e.a), b: number(e.b), half: halfOf.get(e) ?? 0, pts: e.pts.flatMap((p) => [round(p[0]), round(p[1])]) }));
// The ends of a line are where its knots are, to the last digit.
for (const l of lines) {
  l.pts.splice(0, 2, round(nodes[l.a]!.x), round(nodes[l.a]!.z));
  l.pts.splice(-2, 2, round(nodes[l.b]!.x), round(nodes[l.b]!.z));
}

/** What the source has on squares, in the order of `THINGS` in src/sim/plan/real.ts. */
const FITTINGS: ((t: Record<string, string>) => boolean)[] = [
  (t) => t.amenity === 'bench',
  (t) => t.amenity === 'waste_basket',
  (t) => t.highway === 'street_lamp',
  (t) => t.shop === 'newsagent' || t.shop === 'kiosk',
  (t) => t.amenity === 'post_box',
];
const fittings = osm.elements.flatMap((q) => {
  const what = q.type === 'node' && q.tags ? FITTINGS.findIndex((f) => f(q.tags!)) : -1;
  return what < 0 ? [] : [{ what, at: local(q.lat!, q.lon!) }];
});
/** Fountains and statues of the source, where no landmark by hand stands for them and no street runs over them. */
const monuments = osm.elements.flatMap((q) => {
  const t = q.tags;
  if (!t || q.type === 'relation' || recipe.without.includes(q.id)) return [];
  const wet = t.amenity === 'fountain';
  if (!wet && t.artwork_type !== 'statue') return [];
  const p = q.type === 'node' ? [local(q.lat!, q.lon!)] : line(q.geometry);
  const [xs, zs] = [p.map((v) => v[0]), p.map((v) => v[1])];
  const [x, z] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  // Those that are only a place are of the usual size: 6 metres for a fountain, 2 for a statue.
  const wide = q.type === 'node' ? 1 : Math.min(3, Math.max(0.4, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / (wet ? 6 : 2.2)));
  if (landmarks.some((l) => dist(l.xz, [x, z]) < 14)) return [];
  if (g.edges.some((e, k) => e.kind === 'street' && away(e.pts, x, z) < (foot.has(k) ? 0 : halfOf.get(e)!) + (wet ? 3 * wide : 1.1) + 0.3)) {
    console.log(`monument in the way of a street, left out: ${q.id} ${t.name ?? ''} at ${Math.round(x)},${Math.round(z)}`);
    return [];
  }
  return [[wet ? 'fountain' : 'statue', round(x), round(z), 0, Math.round(wide * 100) / 100, wet ? 1 : Math.max(1, Math.round(wide * 80) / 100), 0xffffff]];
});
/** Trees on a pavement stand at its edge: the streets of the game are not as wide as the real ones everywhere. */
const planted: XZ[] = [];
let felled = 0;
for (let [x, z] of trees) {
  const near = g.edges.filter((e, k) => e.kind === 'street' && !foot.has(k)).map((e) => ({ e, d: away(e.pts, x, z) })).sort((p, q) => p.d - halfOf.get(p.e)! - (q.d - halfOf.get(q.e)!))[0];
  const edge = near ? halfOf.get(near.e)! + WALK - 0.45 : 0;
  if (near && near.d < edge) {
    let best = { d: Infinity, x, z, nx: 1, nz: 0 };
    for (let k = 1; k < near.e.pts.length; k++) {
      const [a, b] = [near.e.pts[k - 1]!, near.e.pts[k]!];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1)));
      const [px, pz] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { d, x: px, z: pz, nx: d > 0.05 ? (x - px) / d : -(b[1] - a[1]) / dist(a, b), nz: d > 0.05 ? (z - pz) / d : (b[0] - a[0]) / dist(a, b) };
    }
    [x, z] = [best.x + best.nx * edge, best.z + best.nz * edge];
    // Moved into another street, a junction or a neighbour.
    if (g.edges.some((e, k) => e !== near.e && e.kind === 'street' && !foot.has(k) && away(e.pts, x, z) < halfOf.get(e)! + 1)) {
      felled++;
      continue;
    }
  }
  if (bare(x, z) || planted.some((q) => dist(q, [x, z]) < 2.5) || atRailway(x, z) || g.edges.some((e, k) => foot.has(k) && waysOf[k]!.some((q) => q.id < 0) && away(e.pts, x, z) < 4) || houses.some((h) => Math.abs(h.outer[0]![0] - x) < 200 && Math.abs(h.outer[0]![1] - z) < 200 && inside(h.outer, x, z))) {
    felled++;
    continue;
  }
  planted.push([x, z]);
}
console.log(`trees: ${trees.length} in the source and the recipe, ${planted.length} planted, ${felled} without a place`);
const crossings = osm.elements.flatMap((q) => (q.type === 'node' && q.tags?.highway === 'crossing' ? [local(q.lat!, q.lon!)] : []));
const standing: XZ[] = [...planted, ...(recipe.gardens ?? []).flatMap((h) => h.trees).map(([lat, lon]) => local(lat, lon))];
const median = recipe.median ? strip(recipe.median, (lat) => local(lat, recipe.origin[1])[1], g.edges, twins, halfOf, crossings, standing) : null;
/** The outer side of the carriageways that the map gives a lane for cycles: low kerbs keep the cars out of it. */
const kerbsOf = new Map([...(median?.sides ?? [])].flatMap(([e, side]) => (waysOf[g.edges.indexOf(e)]!.some(lane) ? [[e, -side] as const] : [])));
console.log(`median: ${median?.items.length ?? 0} things beside ${median?.sides.size ?? 0} carriageways, kerbs along ${kerbsOf.size} of them`);
const views = (recipe.views ?? []).map((v) => ({ line: [local(...v.from), local(...v.to)], half: v.wide / 2 }));
/** Metres between two benches along the edge of a square, how far they stand from the pavement, and how much room makes it a square. */
const ROW = 13;
const ASIDE = 1.4;
const OPEN = 11;
/** The things in a block whose streets are exact: those of the source, and benches along its open edges that look into it. */
function thingsIn(ring: Ring, pts: XZ[]): number[] {
  const out: number[] = [];
  const near = walls.filter(({ box }) => pts.some(([x, z]) => x > box[0] - 60 && x < box[2] + 60 && z > box[1] - 60 && z < box[3] + 60));
  const wall = (x: number, z: number): number => near.reduce((d, { line }) => Math.min(d, away(line, x, z)), Infinity);
  const seen: XZ[] = [];
  const put = (what: number, x: number, z: number, turn: number): void => {
    if (bare(x, z)) return;
    seen.push([x, z]);
    out.push(what, round(x), round(z), Math.round((turn + 360) % 360));
  };
  for (const { what, at: [x, z] } of fittings) {
    if (!inside(pts, x, z) || atRailway(x, z) || ring.some(({ e }) => away(e.pts, x, z) < (foot.has(g.edges.indexOf(e)) ? 1.5 : keep(e)))) continue;
    // A bench turns its back to the closest wall or street.
    const by = ring.reduce((p, { e }) => (away(e.pts, x, z) < away(p.e.pts, x, z) ? { e } : p), { e: ring[0]!.e }).e;
    let best = { d: Infinity, nx: 0, nz: 1 };
    for (let k = 1; k < by.pts.length; k++) {
      const [a, b] = [by.pts[k - 1]!, by.pts[k]!];
      const d = away([a, b], x, z);
      if (d >= best.d) continue;
      const [ux, uz] = [(b[0] - a[0]) / (dist(a, b) || 1), (b[1] - a[1]) / (dist(a, b) || 1)];
      const s = Math.sign((x - a[0]) * -uz + (z - a[1]) * ux) || 1;
      best = { d, nx: -uz * s, nz: ux * s };
    }
    put(what, x, z, (Math.atan2(best.nx, best.nz) * 180) / Math.PI);
  }
  for (const { e, ahead } of ring) {
    if (e.kind !== 'street') continue;
    const p = ahead ? e.pts : e.pts.slice().reverse();
    let s = -ROW / 2;
    for (let k = 1; k < p.length; k++) {
      const [a, b] = [p[k - 1]!, p[k]!];
      const d = dist(a, b);
      const [ux, uz] = [(b[0] - a[0]) / (d || 1), (b[1] - a[1]) / (d || 1)];
      for (s += ROW; s < d; s += ROW) {
        // The block is on the right.
        const o = keep(e) + ASIDE;
        const [x, z] = [a[0] + ux * s - uz * o, a[1] + uz * s + ux * o];
        const [ix, iz] = [x - uz * OPEN, z + ux * OPEN];
        if (!inside(pts, x, z) || !inside(pts, ix, iz) || wall(x, z) < OPEN || wall(ix, iz) < 4) continue;
        if (ring.some((q) => q.e !== e && q.e.kind === 'street' && away(q.e.pts, x, z) < keep(q.e) + 4)) continue;
        if (views.some((v) => away(v.line, x, z) < v.half) || seen.some((q) => dist(q, [x, z]) < 6) || planted.some((q) => dist(q, [x, z]) < 1.6) || taken(x, z) || rails.some((p) => away(p, x, z) < 5) || [...lawns, ...isles].some((p) => inside(p, x, z))) continue;
        put(0, x, z, (Math.atan2(-uz, ux) * 180) / Math.PI);
      }
      s -= d + ROW;
    }
  }
  return out;
}

const box = ([w, n, e, s]: readonly number[]): XZ[] => [[w!, n!], [e!, n!], [e!, s!], [w!, s!]];
/** Streets of steps as they are in the map. How many steps they have is known once the heights are. */
const rows: [row: number[], f: Flight][] = [];
const halfway = (p: XZ[]): XZ => {
  let left = lengthOf(p) / 2;
  for (let k = 1; k < p.length; k++) {
    const d = dist(p[k - 1]!, p[k]!);
    if (left <= d) return [p[k - 1]![0] + ((p[k]![0] - p[k - 1]![0]) * left) / d, p[k - 1]![1] + ((p[k]![1] - p[k - 1]![1]) * left) / d];
    left -= d;
  }
  return p[0]!;
};
/** What is painted for the bays and stripes of the recipe, with its name in `FLOORS`, and the cars in the bays. */
const marked: { what: 'tar' | 'paint'; p: XZ[] }[] = [];
const bayed: [string, number, number, number, number, number, number][] = [];
/** How the bays lie to the road, and metres between their lines along it. */
const SLANT = (55 * Math.PI) / 180;
const PITCH = 2.8;
const BAYED = ['e9e6de', '2f3c4f', 'c8443c', '3a7ca5', 'f0b23a', '6fae9a', '8c8f99'];
(recipe.angled ?? []).forEach(({ from, deep, lane = 0.15, empty, along }, q) => {
  const long = lengthOf(along);
  /** The place `s` metres along and `o` metres in from the road, and the way along there. */
  const at = (s: number, o: number): [XZ, XZ] => {
    let [k, rest] = [1, s];
    while (k < along.length - 1 && rest > dist(along[k - 1]!, along[k]!)) rest -= dist(along[k - 1]!, along[k++]!);
    const [a, b] = [along[k - 1]!, along[k]!];
    const [dx, dz] = [(b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)];
    const side = -dz * (a[0] - from[0]) + dx * (a[1] - from[1]) > 0 ? 1 : -1;
    return [[a[0] + dx * rest - dz * side * o, a[1] + dz * rest + dx * side * o], [dx, dz]];
  };
  for (let s = 0; s < long - 0.1; s += 2) {
    const to = Math.min(long, s + 2);
    marked.push({ what: 'tar', p: [at(s, -lane)[0], at(to, -lane)[0], at(to, deep)[0], at(s, deep)[0]] });
  }
  const lean = deep / Math.tan(SLANT);
  const n = Math.floor((long - lean) / PITCH);
  const start = (long - lean - n * PITCH) / 2;
  for (let k = 0; k <= n; k++) {
    const [a] = at(start + k * PITCH, 0);
    const [b] = at(start + k * PITCH + lean, deep);
    const [u, v] = [((b[1] - a[1]) * 0.07) / dist(a, b), ((a[0] - b[0]) * 0.07) / dist(a, b)];
    marked.push({ what: 'paint', p: [[a[0] - u, a[1] - v], [b[0] - u, b[1] - v], [b[0] + u, b[1] + v], [a[0] + u, a[1] + v]] });
    // One of three is empty, not the same ones in every row.
    if (empty || k === n || (k + q) % 3 === 2) continue;
    const s = start + (k + 0.5) * PITCH + lean / 2;
    const [[x, z]] = at(s, deep / 2);
    const [head] = at(s + lean / 2, deep);
    const tint = BAYED[(k * 3 + q * 2) % BAYED.length]!;
    bayed.push(['car', Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round((Math.atan2(head[0] - x, head[1] - z) * 180) / Math.PI), 1, 1, parseInt(tint, 16)]);
  }
});
for (const { at: [x, z], turn, half } of recipe.zebras ?? []) {
  const [dx, dz] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  const at = (u: number, o: number): XZ => [x + dx * u - dz * o, z + dz * u + dx * o];
  for (let o = -half + 0.35; o < half - 0.6; o += 1.15) marked.push({ what: 'paint', p: [at(-1.5, o), at(1.5, o), at(1.5, o + 0.6), at(-1.5, o + 0.6)] });
}
/** The leaning stripes of a hatched strip, 1.6 m wide. */
function stripes([x0, z0, x1, z1]: [number, number, number, number]): XZ[][] {
  const long = dist([x0, z0], [x1, z1]);
  const [ux, uz] = [(x1 - x0) / long, (z1 - z0) / long];
  return Array.from({ length: Math.floor((long - 1.4) / 1.7) }, (_, k) =>
    [[0, -0.8], [0.4, -0.8], [1.3, 0.8], [0.9, 0.8]].map(([on, side]): XZ => {
      const s = 0.8 + k * 1.7 + on!;
      return [x0 + ux * s - uz * side!, z0 + uz * s + ux * side!];
    }),
  );
}

const floor = (name: (typeof FLOORS)[number]): number => FLOORS.indexOf(name);

/** The edges of the steps of a long flight that may bend: lines between its top and its foot, point for point, as thin strips. */
function treads({ top, foot, steps }: { top: number[]; foot: number[]; steps: number }): { what: number; p: XZ[] }[] {
  return Array.from({ length: steps }, (_, k) => {
    const f = k / (steps - 1);
    const at = (n: number): XZ => [top[n * 2]! + (foot[n * 2]! - top[n * 2]!) * f, top[n * 2 + 1]! + (foot[n * 2 + 1]! - top[n * 2 + 1]!) * f];
    // Cut into pieces, each of which is painted in the block that holds its middle.
    return Array.from({ length: top.length / 2 - 1 }, (_, n) => {
      const [[ax, az], [bx, bz]] = [at(n), at(n + 1)];
      const long = Math.hypot(bx - ax, bz - az);
      const [ox, oz] = [(-(bz - az) / long) * 0.22, ((bx - ax) / long) * 0.22];
      const parts = Math.ceil(long / 8);
      return Array.from({ length: parts }, (_, i) => {
        const [x0, z0, x1, z1] = [ax + ((bx - ax) * i) / parts, az + ((bz - az) * i) / parts, ax + ((bx - ax) * (i + 1)) / parts, az + ((bz - az) * (i + 1)) / parts];
        return { what: floor('step'), p: [[x0 - ox, z0 - oz], [x1 - ox, z1 - oz], [x1 + ox, z1 + oz], [x0 + ox, z0 + oz]] as XZ[] };
      });
    }).flat();
  }).flat();
}
/** What is painted on the ground of a block, see `FLOORS` in floors.ts: what has its middle there. */
function floorsIn(pts: XZ[]): number[][] {
  const own = [
    ...(recipe.levels ?? []).flatMap((l) => [
      ...(l.red ? [{ what: floor('red'), p: ringOf(l.red) }] : []),
      ...(l.flights ?? []).flatMap(treads),
      ...(l.stone ? [{ what: floor('stone'), p: ringOf(l.stone) }] : []),
      ...(l.stairs ?? []).flatMap(({ box: [w, n, e, s], steps }) => Array.from({ length: steps }, (_, k) => {
        const x = w! + ((e! - w!) * (k + 1)) / steps;
        return { what: floor('step'), p: box([x - 0.17, n!, x, s!]) };
      })),
    ]),
    ...[...yards.map(({ slabs, stone }) => ({ slabs, stone })), ...raised.map(({ stone }) => ({ stone })), ...(recipe.paving ?? [])].flatMap((q: Partial<Record<'stone' | 'slabs' | 'rubber' | 'dark' | 'inlay' | 'tar', number[]>>) => ([['tar', q.tar], ['stone', q.stone], ['slabs', q.slabs], ['rubber', q.rubber], ['dark', q.dark], ['step', q.inlay]] as const).flatMap(([what, p]) => (p ? [{ what: floor(what), p: ringOf(p) }] : []))),
    ...(recipe.paving ?? []).flatMap(({ pink, stripe }) => [['pink', pink], ['stripe', stripe]] as const).flatMap(([what, p]) => (p ? [{ what: floor(what), p: ringOf(p) }] : [])),
    // Grey is the whole of every block whose middle lies in it, up to the streets, which are painted over it.
    ...(onGrey(middle(pts)) ? [{ what: floor('grey'), p: pts }] : []),
    ...(squareAt(middle(pts)) ? [{ what: floor(squareAt(middle(pts))!), p: pts }] : []),
    ...lawns.map((p) => ({ what: floor('lawn'), p })),
    ...(recipe.gardens ?? []).flatMap((h) => [[floor('earth'), h.earth ?? []], [floor('pond'), h.water ?? []]] as const).flatMap(([what, list]) => list.map((q) => {
      const p = Array.from({ length: q.length / 2 }, (_, k): XZ => [q[k * 2]!, q[k * 2 + 1]!]);
      // Round the same way as the lawns, or the kerb would go outwards.
      return { what, p: area2(p) < 0 ? p.reverse() : p };
    })),
    ...(recipe.paving ?? []).flatMap(({ hatched = [] }) => hatched.flatMap(stripes).map((p) => ({ what: floor('paint'), p }))),
    ...isles.map((p) => ({ what: floor('isle'), p })),
    ...marked.map(({ what, p }) => ({ what: floor(what), p: area2(p) < 0 ? [...p].reverse() : p })),
  ];
  const up = flights.filter(({ pts: p }) => inside(pts, ...halfway(p))).map((f) => {
    const row = [4, f.half, 0, ...f.pts.flat().map(round2)];
    rows.push([row, f]);
    return row;
  });
  return [...own.filter(({ p }) => inside(pts, ...middle(p))).map(({ what, p }) => [what, ...p.flat().map(round2)]), ...up];
}

/** The businesses of a block, and which of them have a name of their own: the number in the block and that of the name. */
function shopsIn(pts: XZ[]): { shops: number[]; named?: number[] } {
  const own = shops.filter((q) => !q.why && inside(pts, ...q.at));
  const named = own.flatMap((q, k) => (q.name === undefined ? [] : [k, q.name]));
  return { shops: own.flatMap((q) => [(KINDS as readonly string[]).indexOf(q.kind!), ...q.at]), ...(named.length > 0 ? { named } : {}) };
}

/** A business of the map: its number, what the map calls it, its kind in the game, the place of its front, and why it is not there. */
interface Shop { id: number; tag: string; kind: string | null; at: XZ; why: string | null; /** Where the map has it, and which of the invented names is on its sign. */ node: XZ; name?: number }
const shops: Shop[] = [];
/** Metres from a street within which a business can have its front there. */
const FRONT = 45;
const inCentre = ([x, z]: XZ): boolean => recipe.shops !== undefined && x > recipe.shops.from[0] && x < recipe.shops.to[0] && z > recipe.shops.from[1] && z < recipe.shops.to[1];
if (recipe.shops) {
  const without = new Map(recipe.shops.without?.flatMap((w) => w.nodes.map((id) => [id, w.why] as const)) ?? []);
  for (const q of osm.elements) {
    const tag = q.tags && tagOf(q.tags);
    if (!tag) continue;
    const at = q.type === 'node' ? local(q.lat!, q.lon!) : q.geometry ? middle(line(q.geometry).slice(0, -1)) : null;
    if (!at || !inCentre(at)) continue;
    const kind = kindOf(q.tags!);
    const node = at;
    const put = (at: XZ, why: string | null): void => void shops.push({ id: q.id, tag, kind: typeof kind === 'string' ? kind : null, at: [round(at[0]), round(at[1])], why: typeof kind === 'string' ? (without.get(q.id) ?? why) : kind.why, node });
    // The street of its address, if it has one, and else the closest one.
    const near = g.edges.flatMap((e, k) => (e.kind === 'street' && away(e.pts, ...at) < FRONT ? [{ e, far: away(e.pts, ...at) - halfOf.get(e)!, named: waysOf[k]!.some((w) => w.tags?.name === q.tags!['addr:street']) }] : [])).sort((a, b) => Number(b.named) - Number(a.named) || a.far - b.far)[0];
    if (!near) {
      put(at, 'far from every street of the game');
      continue;
    }
    let to: XZ = near.e.pts[0]!;
    for (let k = 1; k < near.e.pts.length; k++) {
      const [a, b] = [near.e.pts[k - 1]!, near.e.pts[k]!];
      const t = Math.min(1, Math.max(0, ((at[0] - a[0]) * (b[0] - a[0]) + (at[1] - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1)));
      const c: XZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (dist(c, at) < dist(to, at)) to = c;
    }
    // From the street towards it, up to the first wall.
    const n = Math.ceil(dist(to, at) / 0.25) + 8;
    const wall = Array.from({ length: n }, (_, k): XZ => [to[0] + ((at[0] - to[0]) * k) / (n - 8), to[1] + ((at[1] - to[1]) * k) / (n - 8)]).find((c) => housed(...c));
    put(wall ?? at, wall ? null : 'stands in the open, not in a house');
  }
  shops.sort((a, b) => a.id - b.id);
  for (const id of without.keys()) if (!shops.some((q) => q.id === id)) throw new Error(`shop ${id} of the recipe is not in the map any more`);
  (recipe.shops.names ?? []).forEach(([name, x, z, kind], k) => {
    const [own, ...more] = shops.filter((q) => !q.why && dist(q.node, [x, z]) < 1);
    if (!own || more.length > 0) throw new Error(`the sign ${name} has no business of its own at ${x}, ${z}`);
    own.name = k;
    if (kind) own.kind = kind;
  });
  writeFileSync('src/sim/shopnames.json', `${JSON.stringify((recipe.shops.names ?? []).map(([name]) => name))}\n`);
  const reasons = new Map<string, number>();
  for (const q of shops) if (q.why) reasons.set(q.why, (reasons.get(q.why) ?? 0) + 1);
  console.log(`shops: ${shops.length} in the map, ${shops.filter((q) => !q.why).length} in the game; ${[...reasons].map(([why, n]) => `${n} ${why}`).join('; ')}`);
  writeFileSync(recipeFile.replace(/\.json$/, '_shops.json'), `{"notice":${JSON.stringify(`Contains information from OpenStreetMap (${osm.osm3s.timestamp_osm_base.slice(0, 10)}), © OpenStreetMap contributors, ODbL 1.0, openstreetmap.org/copyright`)},"shops":[\n${shops.map((q) => JSON.stringify([q.id, q.tag, q.kind, ...q.at, q.why])).join(',\n')}\n]}\n`);
}

/** What the recipe says of the house at this place. */
function paintOf(x: number, z: number): NonNullable<Recipe['painted']>[number] | undefined {
  return recipe.painted?.find((q) => q.boxes.some(([w, n, e, s]) => x >= w && x <= e && z >= n && z <= s));
}

/** The same pieces, those that have a colour of their own with its number. */
function painted(pieces: Piece[]): Piece[] {
  for (const p of pieces) {
    const own = paintOf(p[0], p[1]);
    if (!own?.colour) continue;
    const k = PAINTED.findIndex((q) => q.name === own.colour);
    if (k < 0) throw new Error(`no house is painted ${own.colour}`);
    p[6] = COLOURS + STYLES.length * 3 + k;
  }
  return pieces;
}

/** What grows wild in the map. */
const wild = recipe.faithful ? osm.elements.filter((q) => q.type === 'way' && (/^(wood|scrub|grassland|heath)$/.test(q.tags?.natural ?? '') || /^(forest|meadow|orchard|grass|cemetery|farmland|vineyard)$/.test(q.tags?.landuse ?? '') || /^(park|garden)$/.test(q.tags?.leisure ?? ''))).map((q) => line(q.geometry)).filter((p) => p.length > 3) : [];
/** Is there a tree? It is higher than a car and, unlike the roof of a house that the map does not have, as rough as leaves are. */
const leafy = (x: number, z: number): boolean => roof(x, z) > 2.5 && [roof(x + 2, z), roof(x, z + 2)].some((v) => Math.abs(v - roof(x, z)) > 0.7);
/** Which share of the open ground of a block is green: the map says so, or trees were measured there. NaN where nobody measured. */
function grown(pts: XZ[]): number {
  const [xs, zs] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [w, n, e, s] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  const near = wild.filter((p) => p.some(([x, z]) => x > w - 300 && x < e + 300 && z > n - 300 && z < s + 300));
  const border = [...pts, pts[0]!];
  let [green, all, known] = [0, 0, 0];
  for (let x = w + 3; x < e; x += 6) {
    for (let z = n + 3; z < s; z += 6) {
      if (!inside(pts, x, z) || away(border, x, z) < 7 || housed(x, z)) continue;
      all++;
      const told = near.some((p) => inside(p, x, z));
      if (told || !Number.isNaN(roof(x, z))) known++;
      if (told || leafy(x, z)) green++;
    }
  }
  return all === 0 ? 0 : known < all / 2 ? NaN : green / all;
}
/** From this share on a hill is green. On open hillsides of so many square metres less is enough: what is between the trees there is grass. */
const GREEN = 0.35;
const WIDEHILL = { from: 20_000, share: 0.15 };

const chosen = new Set<Ring>();
const blocks = sorted.map(({ ring, pts }) => {
  const water = rivers.has(ring) || ring.some(({ e }) => e.kind === 'open');
  const outside = !water && pts.some(([x, z]) => x < x0 - 1 || (!coast && (x > x1 + 1 || z < z0 - 1 || z > z1 + 1)));
  const at = middle(pts);
  // The world ends at the frame, and nobody should get to see that.
  const last = recipe.sheets && pts.some(([x, z]) => x < x0 + 1 || z < z0 + 1 || z > z1 - 1);
  // What a wider frame adds is only looked at: the border stays where it is.
  const added = pts.some(([x, z]) => (recipe.wider?.west !== undefined && x < x0 + recipe.wider.west + 1) || (recipe.wider?.north !== undefined && z < z0 + recipe.wider.north + 1) || (recipe.wider?.south !== undefined && z > z1 - recipe.wider.south - 1));
  if ((!water || !coast) && !outside && !last && !added && inside(around, ...at)) chosen.add(ring);
  const real = !water && !outside;
  const near = chosen.has(ring);
  const shut: number[] = [];
  let count = 0;
  // A garden whose recipe has all that stands there: the outlines of the map in it give way to models of their own.
  const alone = recipe.gardens?.some((h) => h.alone && h.stands!.some(([, x, z]) => inside(pts, x, z))) ?? false;
  const houseIn = real && !alone ? houses.flatMap((h, k) => {
    const out = !recipe.razed?.includes(h.id) && (h.outer.some((p) => inside(pts, ...p)) || inside(h.outer, ...at)) ? painted(cut(h, ring, pts, k % COLOURS, near)) : [];
    if (near && publicHouse(h.tags)) shut.push(...out.map((_, i) => count + i));
    count += out.length;
    return out;
  }) : [];
  // A hill with few houses is green, not one large paved square.
  const built = houseIn.reduce((sum, p) => sum + p[3] * p[4], 0);
  let hill = recipe.sheets && built < Math.abs(area2(pts) / 2) * 0.28 && height(...at) > recipe.quay + HILL;
  const strict = real && exactly(...at);
  if (hill && near && !strict && recipe.faithful) {
    const share = grown(pts);
    console.log(`hill at ${at.map(Math.round).join()}: ${Math.round(share * 100)} % green, ${Math.round(Math.abs(area2(pts)) / 2)} square metres`);
    if (share < (Math.abs(area2(pts)) / 2 > WIDEHILL.from ? WIDEHILL.share : GREEN)) hill = false;
  }
  const park = real && !strict && !squareAt(at) && (hill || (houseIn.length === 0 && greens.some((q) => inside(q, ...at))));
  const floors = strict || recipe.sheets ? floorsIn(pts) : [];
  return {
    area: water ? 'water' : outside ? 'meadow' : ring.some(({ e }) => e.kind === 'shore') ? 'downtown' : park ? 'park' : 'oldtown',
    ring: ring.map(({ e, ahead }) => (ahead ? 1 : -1) * (g.edges.indexOf(e) + 1)),
    // Where the streets are exact there is only what the source has. The quay keeps its own.
    ...(strict && !ring.some(({ e }) => e.kind === 'shore') ? { cars: Math.min(4, lots.filter((p) => inside(pts, ...p)).length), things: thingsIn(ring, pts) } : ring.some(({ e }) => railway.get(e)?.station) ? { cars: 0 } : {}),
    ...(floors.length > 0 ? { floors } : {}),
    ...(alone || squareAt(at) || (!strict && real && isBare(at)) ? { cars: 0, things: [] } : {}),
    ...(houseIn.length > 0 ? { houses: houseIn.flat() } : {}),
    ...(shut.length > 0 ? { shut } : {}),
    ...(houseIn.length > 0 && inCentre(at) ? shopsIn(pts) : {}),
    ...(real ? { trees: planted.filter(([x, z]) => inside(pts, x, z) && !taken(x, z)).flatMap((p) => p.map((v) => round(v))) } : {}),
  };
});

/** A curve through all of these points, a corner every 40 metres or less. */
function smooth(p: XZ[]): XZ[] {
  const out: XZ[] = [p[0]!];
  for (let k = 0; k + 1 < p.length; k++) {
    const [a, b, c, d] = [p[Math.max(0, k - 1)]!, p[k]!, p[k + 1]!, p[Math.min(p.length - 1, k + 2)]!];
    const steps = Math.ceil(dist(b, c) / 40);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const at = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  return out;
}

// The border: around all chosen blocks, and out on the water where they lie at the shore.
const own = new Set([...chosen].flatMap((r) => r.map(({ e, ahead }) => `${g.edges.indexOf(e)} ${ahead}`)));
const rim = [...chosen].flatMap((r) => r).filter(({ e, ahead }) => !own.has(`${g.edges.indexOf(e)} ${!ahead}`));
/** Pieces of the border, each moved out by so many metres: over a street with its pavement, and out on the water. */
const parts: { a: XZ; b: XZ; by: number; sea: boolean }[] = [];
const before = (s: Ring[number]): Ring[number] | undefined => rim.find((q) => (q.ahead ? q.e.b : q.e.a) === (s.ahead ? s.e.a : s.e.b) && q !== s);
let side = rim.find((s) => s.e.kind === 'shore' && before(s)?.e.kind !== 'shore') ?? rim[0]!;
const first = side;
do {
  const { e, ahead } = side;
  const sea = coast !== undefined && e.kind === 'shore';
  const p = ahead ? e.pts : e.pts.slice().reverse();
  const way = sea ? simplify(p, 12) : p;
  for (let k = 1; k < way.length; k++) parts.push({ a: way[k - 1]!, b: way[k]!, by: sea ? OUT : e.kind === 'street' ? halfOf.get(e)! + 1.9 : 0, sea });
  const end = ahead ? e.b : e.a;
  const [last, corner] = [p[p.length - 2]!, p[p.length - 1]!];
  // Where two parts of the city only touch at a corner, the way back to the start is the one furthest to the right.
  const bend = (q: Ring[number]): number => {
    const to = q.ahead ? q.e.pts[1]! : q.e.pts[q.e.pts.length - 2]!;
    const [ux, uz, vx, vz] = [corner[0] - last[0], corner[1] - last[1], to[0] - corner[0], to[1] - corner[1]];
    return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  };
  const next = rim.filter((q) => (q.ahead ? q.e.a : q.e.b) === end && q !== side).sort((q, r) => bend(r) - bend(q))[0];
  if (parts.length > 100_000) throw new Error('the border does not close');
  if (!next) throw new Error('the border has a gap');
  side = next;
} while (side !== first);
if (recipe.offing) {
  const sea = parts.filter((q) => q.sea).length;
  const from = parts.findIndex((q) => q.sea);
  if (from < 0 || parts.slice(from, from + sea).some((q) => !q.sea)) throw new Error('the way along the shore is not in one piece');
  const way = smooth(recipe.offing);
  parts.splice(from, sea, ...way.slice(1).map((b, k) => ({ a: way[k]!, b, by: 0, sea: true })));
}
const fence: XZ[] = [];
const shoreParts = parts.filter((p) => p.sea).length;
// The city is on the right hand side, so out is to the left.
const moved = parts.map(({ a, b, by }) => {
  const d = dist(a, b);
  const [ox, oz] = [((b[1] - a[1]) / d) * by, (-(b[0] - a[0]) / d) * by];
  return { a: [a[0] + ox, a[1] + oz] as XZ, b: [b[0] + ox, b[1] + oz] as XZ };
});
moved.forEach((q, k) => {
  const p = moved[(k + moved.length - 1) % moved.length]!;
  const [ux, uz, vx, vz] = [p.b[0] - p.a[0], p.b[1] - p.a[1], q.b[0] - q.a[0], q.b[1] - q.a[1]];
  const den = ux * vz - uz * vx;
  // Where two pieces meet, or in the middle between them if they go the same way.
  const f = ((q.a[0] - p.a[0]) * vz - (q.a[1] - p.a[1]) * vx) / den;
  const at: XZ = [p.a[0] + ux * f, p.a[1] + uz * f];
  fence.push(Math.abs(den) < 0.05 * Math.hypot(ux, uz) * Math.hypot(vx, vz) || dist(at, q.a) > OUT + 15 ? [(p.b[0] + q.a[0]) / 2, (p.b[1] + q.a[1]) / 2] : at);
});
if (area2(fence) < 0) throw new Error('the border is inside out');

// Heights above the quay, in tenths of a metre.
const [nx, nz] = [Math.ceil((x1 - x0) / GRID) + 1, Math.ceil((z1 - z0) / GRID) + 1];
/** The streets around a yard are as high as said up to so many metres from its edge, and have the measured height from here on. */
const AROUND = [9, 34] as const;
/** The land at a place, in metres above the quay: as it was measured, or as the recipe says. */
function landAt(x: number, z: number, measured: number): number {
  for (const { boxes } of recipe.levels ?? []) for (const [w, n, e, s, west, east] of boxes) if (x >= w! && x <= e! && z >= n! && z <= s!) return west! + ((east! - west!) * (x - w!)) / (e! - w!) - recipe.quay;
  let y = measured - recipe.quay;
  yards.forEach(({ rim }, n) => {
    const edge = rims[n]!;
    const out = inside(edge, x, z) ? 0 : away([...edge, edge[0]!], x, z);
    if (out >= AROUND[1]) return;
    // The closer to a side, the more it counts.
    let [sum, all] = [0, 0];
    rim.forEach(([ax, az, a], k) => {
      const [bx, bz, b] = rim[(k + 1) % rim.length]!;
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      const w = 1 / (1 + Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) ** 2);
      sum += w * (a + (b - a) * t);
      all += w;
    });
    const f = Math.min(1, Math.max(0, (out - AROUND[0]) / (AROUND[1] - AROUND[0])));
    y = y * f + (sum / all - recipe.quay) * (1 - f);
  });
  return Math.max(0, y);
}
/** Close to the water the land comes down to the quays: not at all from here on, and wholly up to there. */
const SHORE = [24, 64] as const;
/** Beyond the frame it goes on. */
const FAR = 1000;
const mainland: XZ[] = coast ? [[shore[0]![0], z0 - FAR], ...shore, [shore[shore.length - 1]![0], z1 + FAR], [x0 - FAR, z1 + FAR], [x0 - FAR, z0 - FAR]] : [];
const inland = (x: number, z: number): number => (coast ? (inside(mainland, x, z) ? 1 : 0) * Math.min(1, Math.max(0, (away(shore, x, z) - SHORE[0]) / (SHORE[1] - SHORE[0]))) : 1);

/** The same without peaks: where the shore bends away for less than this many nodes, the street along it stays as low as before and after. */
const BEND = 5;
const calm = Float32Array.from({ length: coast ? nx * nz : 0 }, (_, k) => inland(x0 + (k % nx) * GRID, z0 + Math.floor(k / nx) * GRID));
for (const pick of [Math.min, Math.max]) {
  for (const [step, wide] of [[1, nx], [nx, nz]] as const) {
    const was = calm.slice();
    for (let k = 0; k < calm.length; k++) {
      const at = step === 1 ? k % nx : Math.floor(k / nx);
      for (let q = Math.max(-BEND, -at); q <= Math.min(BEND, wide - 1 - at); q++) calm[k] = pick(calm[k]!, was[k + q * step]!);
    }
  }
}
const ashore = (x: number, z: number): number => {
  if (!coast) return 1;
  const [u, v] = [Math.min(nx - 1.001, Math.max(0, (x - x0) / GRID)), Math.min(nz - 1.001, Math.max(0, (z - z0) / GRID))];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = j * nx + i;
  const [north, south] = [calm[at]! + (calm[at + 1]! - calm[at]!) * (u - i), calm[at + nx]! + (calm[at + nx + 1]! - calm[at + nx]!) * (u - i)];
  return north + (south - north) * (v - j);
};

const heights: number[] = [];
/** Streets with walls. */
const cuts: Cut[] = [];
/** A high wall between two streets, as far as it was laid out. What stands on it follows once the land is finished. */
interface Face { pts: XZ[]; stair?: { at: XZ; turn: number; s: number }; trees: boolean; plain: boolean }
const faces: Face[] = [];
/** The upright walls that the rule found, and the heights on both of their sides. */
let split: (Split & { heights: Float64Array }) | undefined;
/** Ochre plaster, pale plaster and grey stone, for the plain walls. */
const PLAIN = [0xdcc59a, 0xe4ddcc, 0xb4ada2];
/** A wall of the rule: where it stands, seen with the street on its left, and whether the ground falls from the street or rises. */
interface Upright { lines: Meet[][]; falls: boolean; of: Profile }
/** Metres behind the pavement where a wall stands, that stay free beside another street, and that a wall goes on at its ends. */
const BEHIND = 0.35;
const FREE = 1.2;
const ON = 9;
/** Metres from a wall where the ground beside it is made level, and how steep it may be there. */
const LEVEL = 5;
const EASY = 0.15;
/** Up to the next street it is level all the way, if that is not further than this. No wall is higher than `HIGHEST`. */
const NEXT = 26;
const HIGHEST = 12;
/** Beside a hillside a wall is not higher than this, and the slope goes on above it. */
const HILLSIDE = 6;
/** Metres up per metre from the middle of a street to its kerb that are too much. */
const LEANING = 0.2;
/** Houses or another street are at most so far from a place in the town. On open hillsides the slopes stay. */
const TOWN = 28;

/**
 * Upright walls instead of steep banks. Lays the land, looks along both sides of every street for ground that falls or
 * rises too steeply right behind the pavement, puts a wall there and begins again, until nothing more is found. The street
 * above comes first: the wall that holds it is what the street below needs too.
 */
function upright({ drop, steep, long }: NonNullable<Recipe['bankRule']>, net: Net, beds: readonly Profile[], ways: readonly Way[], now: Float64Array, fixed: Uint8Array, loose: Uint8Array): Split & { heights: Float64Array } {
  const split = Object.assign(new Split(net), { heights: Float64Array.from(now) });
  const streets = beds.filter((p) => !p.way.strict && p.way.a >= 0);
  const boxed = (pts: readonly XZ[], by: number): [number, number, number, number] => [Math.min(...pts.map((c) => c[0])) - by, Math.min(...pts.map((c) => c[1])) - by, Math.max(...pts.map((c) => c[0])) + by, Math.max(...pts.map((c) => c[1])) + by];
  const near = ([w, n, e, s]: readonly number[], x: number, z: number): boolean => x > w! && x < e! && z > n! && z < s!;
  const boxes = ways.map((w) => ({ w, box: boxed(w.pts, 40) }));
  const meet = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[2]! && a[2]! > b[0]! && a[1]! < b[3]! && a[3]! > b[1]!;
  const built = houses.map(({ outer }) => ({ outer, box: boxed(outer, 0), wide: boxed(outer, TOWN) }));
  const meadows = greens.map((p) => ({ p, box: boxed(p, 0) }));
  const hand = cuts.flatMap(({ left, right }) => left.slice(1).map((l, k) => [left[k]!, right[k]!, right[k + 1]!, l]));
  const barred = (node: number): boolean => {
    if (fixed[node]) return true;
    const [x, z] = split.place(node);
    return hand.some((p) => inside(p, x, z) || away([...p, p[0]!], x, z) < 8) || [...rims, ...tops].some((p) => inside(p, x, z) || away([...p, p[0]!], x, z) < 8);
  };
  /** No wall on a carriageway, not even of a street that comes back beside itself. */
  const clear = (x: number, z: number): boolean => !boxes.some(({ w, box }) => near(box, x, z) && away(w.pts, x, z) < w.road + 0.4);
  const walls: Upright[] = [];

  /** Lays the land with the walls so far. */
  const settle = (rounds: number): void => {
    split.finish();
    const [wish, free, held] = [new Float64Array(split.size), new Uint8Array(split.size), new Uint8Array(split.size)];
    wish.set(now);
    free.set(loose);
    held.set(fixed);
    split.of.forEach((n, k) => {
      wish[now.length + k] = now[n]!;
      free[now.length + k] = 1;
    });
    // Places on the streets, by squares of so many metres.
    const around = new Map<string, { at: XZ; high: number; half: number }[]>();
    for (const p of beds) {
      for (let q = 0; q < p.high.length; q++) {
        const [x, z] = p.at(q * p.step);
        const key = `${Math.floor(x / NEXT)},${Math.floor(z / NEXT)}`;
        around.set(key, [...(around.get(key) ?? []), { at: [x, z], high: p.high[q]!, half: p.way.half }]);
      }
    }
    /** The closest street, on the same side of all walls. */
    const nextTo = (x: number, z: number): { far: number; high: number } | null => {
      const all: { far: number; at: XZ; high: number }[] = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const { at, high, half } of around.get(`${Math.floor(x / NEXT) + i},${Math.floor(z / NEXT) + j}`) ?? []) all.push({ far: dist(at, [x, z]) - half, at, high });
      return all.filter((q) => q.far < NEXT - 5).sort((a, b) => a.far - b.far).slice(0, 12).find((q) => !split.between(q.at, [x, z])) ?? null;
    };
    // Beside a wall the ground is as high as it is a little further away, and not half way up.
    const closest = new Map<number, number>();
    for (const { lines, falls, of } of walls) {
      for (const meets of lines) {
        for (let k = 1; k < meets.length; k++) {
          const [a, b] = [meets[k - 1]!, meets[k]!];
          const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const [ux, uz] = [(b.x - a.x) / d, (b.z - a.z) / d];
          let along0 = 0;
          for (let s = 0; s <= of.length; s += 2) if (dist([of.at(s)[0], of.at(s)[1]], [a.x, a.z]) < dist([of.at(along0)[0], of.at(along0)[1]], [a.x, a.z])) along0 = s;
          const own = of.height(along0);
          for (let j = Math.ceil((Math.min(a.z, b.z) - NEXT - z0) / GRID); j <= (Math.max(a.z, b.z) + NEXT - z0) / GRID; j++) {
            for (let i = Math.ceil((Math.min(a.x, b.x) - NEXT - x0) / GRID); i <= (Math.max(a.x, b.x) + NEXT - x0) / GRID; i++) {
              if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
              const [x, z, n] = [x0 + i * GRID, z0 + j * GRID, j * nx + i];
              // To the right of the wall it is the ground beyond it.
              const [out, along] = [(x - a.x) * -uz + (z - a.z) * ux, (x - a.x) * ux + (z - a.z) * uz];
              if (out <= 0 || out > NEXT || along < -2 || along > d + 2 || out >= (closest.get(n) ?? Infinity)) continue;
              closest.set(n, out);
              const street = nextTo(x, z);
              const highest = street ? HIGHEST : HILLSIDE;
              const most = falls ? own - highest : own + highest;
              const [least, limit2] = falls ? [most, Infinity] : [-Infinity, most];
              if (street) {
                // As high as that street, unless the wall would be too high: then it goes up to its foot evenly.
                const foot = Math.min(limit2, Math.max(least, street.high));
                const f = Math.max(0, street.far) / (Math.max(0, street.far) + out);
                wish[n] = street.high + (foot - street.high) * f;
                free[n] = 0;
              } else if (out <= LEVEL) {
                const v = split.at(x - uz * (LEVEL - out), z + ux * (LEVEL - out))?.reduce((sum, [q, f]) => sum + now[q < now.length ? q : split.of[q - now.length]!]! * f, 0) ?? now[n]!;
                wish[n] = Math.min(limit2, Math.max(least, falls ? Math.min(now[n]!, v + EASY * (LEVEL - out)) : Math.max(now[n]!, v - EASY * (LEVEL - out))));
              }
            }
          }
        }
      }
    }
    split.heights = wish;
    lay(net, wish, held, beds, SLOPE, free, rounds, split);
  };

  const why = new Map<string, XZ[]>();
  const no = (reason: string, at: XZ): void => {
    const list = why.get(reason) ?? [];
    if (!list.some((c) => dist(c, at) < 25)) list.push(at);
    why.set(reason, list);
  };
  for (let round = 0; round < 4; round++) {
    // Good enough to see what is steep.
    settle(4);
    why.clear();
    const runs: { pts: XZ[]; falls: boolean; of: Profile; metres: number }[] = [];
    for (const p of streets) {
      const { half, road } = p.way;
      const reach = boxed(p.way.pts, 24);
      const [streetsBy, builtBy] = [boxes.filter(({ box }) => meet(box, reach)), built.filter((h) => meet(h.wide, reach))];
      for (const side of [1, -1]) {
        const marks: { s: number; at: XZ | null; falls: number }[] = [];
        for (let s = 0; s <= p.length; s += 1) {
          const [x, z] = p.at(s);
          // Around a corner of the line the edge goes in a curve.
          const [a, b] = [p.at(s - 3), p.at(s + 3)];
          const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const [mx, mz] = [(-(b[1] - a[1]) / d) * side, ((b[0] - a[0]) / d) * side];
          const place = (o: number): XZ => [x + mx * o, z + mz * o];
          const others = streetsBy.filter(({ w, box }) => w !== p.way && near(box, x, z)).map(({ w }) => w);
          // As far as the carriageway of the next street.
          let end = half + 11;
          let next: Way | undefined;
          for (let o = road + 1; o < half + 22 && !next; o += 0.5) {
            next = others.find((w) => away(w.pts, ...place(o)) < w.road);
            if (next) end = o;
          }
          let o = next ? Math.min(half + BEHIND, end - FREE) : half + BEHIND;
          // Below a house nobody sees it, and the front of the house stays at the street.
          let [front, deep] = [half, 0];
          while (front < half + 4.5 && !housed(...place(front))) front += 0.5;
          while (deep < 14 && housed(...place(front + deep))) deep += 1;
          if (deep > 3) o = Math.min(front + deep * 0.6, next ? end - FREE : Infinity);
          // Beside another street that is very close it stands between the two.
          while (deep <= 3 && o > road + 0.7 && others.some((w) => away(w.pts, ...place(o)) < w.road + FREE)) o -= 0.25;
          const at = place(o);
          let falls = 0;
          let from = split.height(split.heights, x, z);
          // A street that leans needs one as well.
          const lean = split.height(split.heights, ...place(road)) - p.height(s);
          let worst = 0;
          const line: number[] = [];
          for (let q = 0; q <= end; q += 0.5) {
            const h = split.height(split.heights, ...place(q));
            if (Math.abs(h - from) > 0.8) line.length = 0;
            from = h;
            line.push(h);
            const back = line[Math.max(0, line.length - 1 - Math.ceil(drop / steep / 0.5))]!;
            if (Math.abs(h - back) > Math.abs(worst)) worst = h - back;
          }
          let bar: string | null = null;
          if (p.walled.some(([from, to]) => s > from - 2 && s < to + 2)) bar = 'a street that is cut out';
          else if (o < road + 0.5) bar = 'two streets too close to each other';
          else if (others.some((w) => away(w.pts, ...at) < w.road + 0.6)) bar = 'a street, junction, stair or tram line';
          else if (split.between([x, z], place(o + 2.5))) bar = 'a wall is there';
          const leans = Math.abs(lean) > road * LEANING;
          if (Math.abs(worst) > drop || leans) {
            falls = Math.sign(leans ? -lean : -worst);
            const open = !next && (!builtBy.some((h) => near(h.wide, ...at)) || meadows.some((m) => near(m.box, ...place(o + 4)) && inside(m.p, ...place(o + 4))) || drowned(...place(o + 6)));
            // The street above has the wall, unless nothing came of it.
            if (falls < 0 && next && round < 2) falls = 0;
            else if (open && !leans) {
              no('open hillside, park or water', at);
              falls = 0;
            } else if (bar) no(bar, at);
          }
          marks.push({ s, at: bar ? null : at, falls });
        }
        for (let k = 0; k < marks.length; ) {
          // From one obstacle to the next.
          let end = k;
          while (end < marks.length && marks[end]!.at) end++;
          const part = marks.slice(k, end);
          k = end + 1;
          for (const falls of [1, -1]) {
            const hits = part.flatMap((m, q) => (m.falls === falls ? [q] : []));
            for (let q = 0; q < hits.length; ) {
              let last = q;
              while (last + 1 < hits.length && hits[last + 1]! - hits[last]! < 16) last++;
              const [from, to] = [Math.max(0, hits[q]! - ON), Math.min(part.length - 1, hits[last]! + ON)];
              const pts: XZ[] = [];
              for (const m of part.slice(from, to + 1)) {
                const was = pts[pts.length - 1];
                const [, , dx, dz] = p.at(m.s);
                if (!was || (m.at![0] - was[0]) * dx + (m.at![1] - was[1]) * dz > 0.3) pts.push(m.at!);
              }
              if (pts.length > 2) runs.push({ pts: side > 0 ? pts : pts.reverse(), falls: falls > 0, of: p, metres: last - q + 1 });
              q = last + 1;
            }
          }
        }
      }
    }
    // Where one piece of a street ends the wall goes on beside the next one.
    for (let k = 0; k < runs.length; k++) {
      const a = runs[k]!;
      for (let q = 0; q < runs.length; q++) {
        const b = runs[q]!;
        if (b === a || b.falls !== a.falls || dist(a.pts[a.pts.length - 1]!, b.pts[0]!) > 5) continue;
        a.pts.push(...b.pts);
        a.metres += b.metres;
        runs.splice(q, 1);
        if (q < k) k--;
        q = -1;
      }
    }
    let more = 0;
    for (const { pts, falls, of, metres } of runs.sort((a, b) => Number(b.falls) - Number(a.falls) || b.metres - a.metres)) {
      if (metres < 4 || lengthOf(pts) < long) {
        no('too short', pts[pts.length >> 1]!);
        continue;
      }
      const lines = split.add(pts, barred, clear);
      if (lines.length === 0) no('no room for it', pts[pts.length >> 1]!);
      else walls.push({ lines, falls, of });
      more += lines.reduce((sum, l) => sum + lengthOf(l.map((m): XZ => [m.x, m.z])), 0);
    }
    console.log(`upright walls, round ${round + 1}: ${Math.round(more)} m more`);
    if (more < 20) break;
  }
  settle(12);
  for (const { lines } of walls) {
    for (const meets of lines) {
      const pts: XZ[] = [];
      meets.forEach(({ x, z }, k) => {
        const was = meets[k - 1];
        const parts = was ? Math.max(1, Math.round(Math.hypot(x - was.x, z - was.z) / HOLLOW.every)) : 1;
        for (let q = 1; was && q < parts; q++) pts.push([was.x + ((x - was.x) * q) / parts, was.z + ((z - was.z) * q) / parts]);
        pts.push([x, z]);
      });
      faces.push({ pts, trees: false, plain: true });
    }
  }
  const metres = walls.reduce((sum, { lines }) => sum + lines.reduce((n, l) => n + lengthOf(l.map((m): XZ => [m.x, m.z])), 0), 0);
  console.log(`upright walls: ${faces.length} of ${Math.round(metres)} m`);
  if (process.env['BANKLOG']) writeFileSync(process.env['BANKLOG'], JSON.stringify([...why]));
  for (const [reason, at] of why) console.log(`steep, but no wall: ${at.length} x ${reason}`);
  return split;
}
/** Metres between the corners of a high wall, how far its hollow goes back and how long it is. */
const HOLLOW = { every: 2, deep: 2.4, wide: 17 };
/** Over so many metres at both of its ends the ground behind a high wall comes down to the ground beside it. */
const TAPER = 10;

if (!recipe.sheets) {
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let sum = 0;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) sum += height(x0 + i * GRID + a * 2, z0 + j * GRID + b * 2);
      heights.push(Math.max(0, Math.round((sum / 49 - recipe.quay) * 10)));
    }
  }
} else {
  // What was measured from the air shows the streets themselves. It may lie a little higher or lower than the other model as a whole.
  const grounds = models.filter((_, k) => k % 2 === 1).map((f) => measured(f));
  const fine = (x: number, z: number): number => {
    for (const f of grounds) {
      const v = f(x, z);
      if (!Number.isNaN(v)) return v;
    }
    return NaN;
  };
  const apart: number[] = [];
  for (let z = z0; z < z1; z += 50) for (let x = x0; x < x1; x += 50) if (height(x, z) > recipe.quay + 1) apart.push(fine(x, z) - height(x, z));
  const known = apart.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  const higher = known[known.length >> 1] ?? 0;
  console.log(`the fine model of the ground lies ${higher.toFixed(2)} m higher than the other one, at ${known.length} places`);
  /** The measured ground around a place, without what is small. */
  const around = (x: number, z: number): number => {
    let sum = 0;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const v = fine(x + a * 1.5, z + b * 1.5) - higher;
        sum += Number.isNaN(v) ? height(x + a * 1.5, z + b * 1.5) : v;
      }
    }
    return sum / 25;
  };
  /** Height above the sea at the foot of a terrace and below its edge, or null when there is none close by. */
  const foot = (x: number, z: number): number | null => {
    for (const [n, { floor, open = [] }] of raised.entries()) {
      const edge = tops[n]!;
      const within = inside(edge, x, z);
      let best = { d: Infinity, k: 0, x: 0, z: 0 };
      edge.forEach(([ax, az], k) => {
        const [bx, bz] = edge[(k + 1) % edge.length]!;
        const long = Math.hypot(bx - ax, bz - az);
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long ** 2));
        const [px, pz] = [ax + (bx - ax) * t, az + (bz - az) * t];
        const d = Math.hypot(px - x, pz - z);
        // Outside, a little away from the wall.
        if (d < best.d) best = { d, k, x: px + ((bz - az) / long) * 5, z: pz - ((bx - ax) / long) * 5 };
      });
      if (!within && best.d > AROUND[1]) continue;
      if (open.includes(best.k)) {
        const f = within ? 0 : Math.min(1, Math.max(0, (best.d - AROUND[0]) / (AROUND[1] - AROUND[0])));
        return floor * (1 - f) + around(x, z) * f;
      }
      return within ? around(best.x, best.z) : around(x, z);
    }
    return null;
  };
  const street = (x: number, z: number): number => {
    const v = fine(x, z) - higher;
    return landAt(x, z, Number.isNaN(v) ? height(x, z) : v) * ashore(x, z);
  };
  const ways: Way[] = lines.flatMap((l, k) => {
    if (l.kind !== 'street' && l.kind !== 'rail') return [];
    const e = g.edges[k]!;
    const rail = l.kind === 'rail';
    return [{ a: l.a, b: l.b, pts: e.pts, road: l.half, half: l.half + (rail ? 1 : WALK), most: rail ? 0.018 : e.rank >= 4 ? 0.1 : 0.2, ...(rail ? { strict: true } : {}) }];
  });
  // Nobody drives up steps, so they may be as steep as they are.
  flights.forEach(({ pts, half }, k) => ways.push({ a: -1 - 2 * k, b: -2 - 2 * k, pts, road: half, half: half + 0.6, most: 0.6 }));
  const beds = profiles(ways, street);
  const net = { x: x0, z: z0, step: GRID, wide: nx, high: nz };
  const now = new Float64Array(nx * nz);
  const fixed = new Uint8Array(nx * nz);
  const loose = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, z, k] = [x0 + i * GRID, z0 + j * GRID, j * nx + i];
      let sum = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) sum += height(x + a * 3, z + b * 3);
      const f = ashore(x, z);
      now[k] = landAt(x, z, foot(x, z) ?? sum / 9) * f;
      const held = (recipe.levels ?? []).flatMap((l) => l.boxes).some(([w, n, e, s]) => x >= w! && x <= e! && z >= n! && z <= s!);
      // Where one walks onto a terrace the ground beside it is as high as the terrace.
      const level = raised.findIndex(({ open = [] }, n) => open.some((c) => {
        const [[ax, az], [bx, bz]] = [tops[n]![c]!, tops[n]![(c + 1) % tops[n]!.length]!];
        const long = Math.hypot(bx - ax, bz - az);
        const t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long;
        return t >= 0 && t <= long && Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / long < AROUND[0];
      }));
      if (level >= 0) now[k] = raised[level]!.floor - recipe.quay;
      if (f === 0 || held || level >= 0) fixed[k] = 1;
      // Below a terrace, but not where one walks in.
      if (tops.some((p, n) => inside(p, x, z) && !(raised[n]!.open ?? []).some((c) => away([p[c]!, p[(c + 1) % p.length]!], x, z) < AROUND[1] / 2))) loose[k] = 1;
    }
  }
  if (recipe.walls) {
    // Once without walls, to see how far each of them has to go.
    const trial = Float64Array.from(now);
    lay(net, trial, fixed, beds, SLOPE, loose);
    for (const { at: [x, z], why } of recipe.walls) wall(x, z, why, beds, ways, (px, pz) => levelIn(trial, px, pz));
  }
  for (const b of recipe.banks ?? []) bank(b, beds, ways);
  for (const { left, right } of cuts) {
    for (let k = 1; k < left.length; k++) {
      const p = [left[k - 1]!, right[k - 1]!, right[k]!, left[k]!];
      const [is, js] = [p.map((c) => (c[0] - x0) / GRID), p.map((c) => (c[1] - z0) / GRID)];
      for (let j = Math.ceil(Math.min(...js)); j <= Math.max(...js); j++) for (let i = Math.ceil(Math.min(...is)); i <= Math.max(...is); i++) if (inside(p, x0 + i * GRID, z0 + j * GRID)) loose[j * nx + i] = 1;
    }
  }
  split = recipe.bankRule ? upright(recipe.bankRule, net, beds, ways, now, fixed, loose) : undefined;
  if (!split) lay(net, now, fixed, beds, SLOPE, loose);
  for (const v of split?.heights ?? now) heights.push(Math.max(0, Math.round(v * 10)));
  // Whatever is still too steep becomes a slope that one can walk down.
  const steep = Float64Array.from(heights);
  limit(steep, nx, Math.floor(STEEPER * GRID * 10), 1, split);
  const lowered = Math.max(...Array.from({ length: Math.ceil(steep.length / 5000) }, (_, k) => Math.max(...Array.from(steep.subarray(k * 5000, k * 5000 + 5000), (v, q) => heights[k * 5000 + q]! - v))));
  if (split) split.heights = steep.map((v) => v / 10);
  heights.splice(0, heights.length, ...[] as number[]);
  for (let k = 0; k < nx * nz; k++) heights.push(steep[k]!);
  if (lowered > 0) console.log(`ground that was still too steep: lowered by at most ${(lowered / 10).toFixed(1)} m`);
  tellBeds(beds);
}

/** Height of a net at a place, on the same triangles as in the game. */
function levelIn(net: ArrayLike<number>, x: number, z: number): number {
  const [u, v] = [(x - x0) / GRID, (z - z0) / GRID];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, d] = [net[j * nx + i]!, net[(j + 1) * nx + i + 1]!];
  const [fx, fz] = [u - i, v - j];
  const c = fx > fz ? net[j * nx + i + 1]! : net[(j + 1) * nx + i]!;
  return fx > fz ? a + (c - a) * fx + (d - c) * fz : a + (d - c) * fx + (c - a) * fz;
}
/** The same for the finished land. */
function level(x: number, z: number): number {
  return levelIn(heights, x, z) / 10;
}

/** A stretch of a street with walls: places on its left and on its right side, and how high its middle is there. */
interface Cut { left: XZ[]; right: XZ[]; high: number[]; /** It has walls of its own, and no rail. */ bare?: boolean; /** At its ends it meets the ground exactly, or a low wall would end in a ledge. */ even?: boolean }

/** Gives the street at a place walls, as far as it leans there. */
function wall(x: number, z: number, why: string, beds: readonly Profile[], ways: readonly Way[], high: (x: number, z: number) => number): void {
  const streets = beds.filter((p) => !p.way.strict && p.way.a >= 0);
  const p = streets.reduce((a, b) => (away(b.way.pts, x, z) < away(a.way.pts, x, z) ? b : a));
  const { way, length } = p;
  const lean = (s: number): number => {
    const [px, pz, dx, dz] = p.at(s);
    return Math.abs(high(px - dz * way.road, pz + dx * way.road) - high(px + dz * way.road, pz - dx * way.road)) / way.road / 2;
  };
  // A wall ends where another street begins. One that comes in at a sharp angle runs beside it for a while, on the same ground.
  const [first, last] = [way.a, way.b].map((n, end) => {
    const others = ways.filter((w) => w !== way && (w.a === n || w.b === n));
    if (others.length === 0) return 0;
    let s = Math.max(...others.map((w) => w.half)) + 0.5;
    for (; s < length; s++) {
      const [px, pz] = p.at(end ? length - s : s);
      if (others.every((w) => away(w.pts, px, pz) > way.road + w.road + 1)) break;
    }
    return s;
  }) as [number, number];
  let here = 0;
  for (let s = 0; s <= length; s++) {
    const [a, b] = [p.at(s), p.at(here)];
    if (Math.hypot(a[0] - x, a[1] - z) < Math.hypot(b[0] - x, b[1] - z)) here = s;
  }
  let [from, to] = [here, here];
  for (let s = here; s >= first && from - s < 9; s--) if (lean(s) > 0.05) from = s;
  for (let s = here; s <= length - last && s - to < 9; s++) if (lean(s) > 0.05) to = s;
  [from, to] = [Math.max(first, from - 7), Math.min(length - last, to + 7)];
  if (to - from < 8) throw new Error(`no room for walls at ${x}, ${z}: ${why}, from ${from} to ${to} of ${length}`);
  const cut: Cut = { left: [], right: [], high: [] };
  const ahead: XZ[] = [];
  const n = Math.max(2, Math.round((to - from) / 4));
  for (let k = 0; k <= n; k++) {
    const s = from + ((to - from) * k) / n;
    const [px, pz] = p.at(s);
    const [a, b] = [p.at(s - 2), p.at(s + 2)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dz] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    // The other arm of a hairpin bend, which may be very close.
    const arm: XZ[] = [];
    for (let q = 0; q <= length; q += 2) if (Math.abs(q - s) > 25) arm.push([p.at(q)[0], p.at(q)[1]]);
    // As wide as the street with its pavements, but not on the pavement of the next one, and only halfway to the other arm.
    const side = (to: 1 | -1): XZ => {
      const place = (w: number): XZ => [round2(px - dz * w * to), round2(pz + dx * w * to)];
      let w = way.half;
      while (w > way.road && (streets.some((q) => q !== p && away(q.way.pts, ...place(w)) < q.way.half) || arm.some((c) => dist(c, place(w)) < w + 0.5))) w -= 0.25;
      return place(w);
    };
    cut.right.push(side(1));
    cut.left.push(side(-1));
    ahead.push([dx, dz]);
    cut.high.push(p.height(s));
  }
  // Inside of a tight bend the edge would go back, or hardly forward, so there it stays where it is, as long as nothing folds over.
  const joined = (edge: readonly XZ[], least: number): XZ[] => {
    const out: XZ[] = [];
    edge.forEach((next, k) => {
      const last = out[k - 1];
      out.push(last && (next[0] - last[0]) * ahead[k]![0] + (next[1] - last[1]) * ahead[k]![1] < least ? last : next);
    });
    return out;
  };
  const folds = (l: readonly XZ[], r: readonly XZ[]): boolean => l.some((_, k) => k > 0 && [[l[k - 1]!, l[k]!, r[k]!], [r[k]!, r[k - 1]!, l[k - 1]!]].some(([a, b, c]) => (b![0] - a![0]) * (c![1] - b![1]) - (b![1] - a![1]) * (c![0] - b![0]) < 0));
  const least = [1.8, 1.4, 1, 0.5].find((v) => !folds(joined(cut.left, v), joined(cut.right, v)));
  if (least === undefined) throw new Error(`walls that turn too much at ${x}, ${z}`);
  Object.assign(cut, { left: joined(cut.left, least), right: joined(cut.right, least) });
  p.walled.push([from, to]);
  cuts.push(cut);
  const most = Math.max(...cut.high.map((_, k) => lean(from + ((to - from) * k) / n)));
  console.log(`walls at ${x}, ${z}: ${Math.round(to - from)} m of ${Math.round(length)}, leaned by up to ${Math.round(most * 100)} %`);
}

/** Pieces of streets, one after the other, as one line. */
function chain(beds: readonly Profile[], places: readonly XZ[]): { length: number; road: number; half: number; at: (s: number) => [number, number, number, number]; near: (x: number, z: number) => number; high: (s: number) => number; of: readonly Way[]; walled: (from: number, to: number) => void } {
  const streets = beds.filter((p) => !p.way.strict && p.way.a >= 0);
  const parts = places.map(([x, z]) => ({ p: streets.reduce((a, b) => (away(b.way.pts, x, z) < away(a.way.pts, x, z) ? b : a)), back: false }));
  parts.forEach((q, k) => {
    const next = parts[k + 1];
    if (next) q.back = q.p.way.a === next.p.way.a || q.p.way.a === next.p.way.b;
    else if (k > 0) q.back = q.p.way.b === parts[k - 1]!.p.way.a || q.p.way.b === parts[k - 1]!.p.way.b;
  });
  const starts = parts.map((_, k) => parts.slice(0, k).reduce((sum, q) => sum + q.p.length, 0));
  const length = parts.reduce((sum, q) => sum + q.p.length, 0);
  const find = (s: number): [(typeof parts)[number], number] => {
    let k = 0;
    while (k < parts.length - 1 && s > starts[k + 1]!) k++;
    const q = parts[k]!;
    const local = Math.min(q.p.length, Math.max(0, s - starts[k]!));
    return [q, q.back ? q.p.length - local : local];
  };
  const at = (s: number): [number, number, number, number] => {
    const [q, t] = find(s);
    const [x, z, dx, dz] = q.p.at(t);
    return q.back ? [x, z, -dx, -dz] : [x, z, dx, dz];
  };
  return {
    length,
    at,
    of: parts.map((q) => q.p.way),
    road: Math.max(...parts.map((q) => q.p.way.road)),
    half: Math.max(...parts.map((q) => q.p.way.half)),
    near: (x, z) => {
      let best = 0;
      for (let s = 0; s <= length; s += 0.5) if (dist(at(s) as unknown as XZ, [x, z]) < dist(at(best) as unknown as XZ, [x, z])) best = s;
      return best;
    },
    high: (s) => {
      const [q, t] = find(s);
      return q.p.height(t);
    },
    walled: (from, to) => parts.forEach((q, k) => {
      const [a, b] = [Math.max(0, from - starts[k]!), Math.min(q.p.length, to - starts[k]!)];
      if (b > a) q.p.walled.push(q.back ? [q.p.length - b, q.p.length - a] : [a, b]);
    }),
  };
}

/** Lays out a high wall: the street below is level up to it, and the street above from it on. */
function bank({ why, below, above, from, to, stair, trees = false, plain = false }: NonNullable<Recipe['banks']>[number], beds: readonly Profile[], ways: readonly Way[]): void {
  const [lower, upper] = [chain(beds, below), chain(beds, above)];
  const [first, last] = [lower.near(...from), lower.near(...to)];
  if (last - first < 22) throw new Error(`no room for a high wall: ${why}`);
  const middle = stair ? lower.near(...stair) : NaN;
  /** How far the hollow goes back at a place: in a soft curve from a pillar at either end. */
  const hollow = (s: number): number => {
    const f = (s - middle) / HOLLOW.wide + 0.5;
    return f > 0 && f < 1 ? HOLLOW.deep * Math.min(1, Math.sin(Math.PI * f) * 2) : 0;
  };
  const n = Math.round((last - first - 2 * TAPER) / HOLLOW.every);
  const places = [first, ...Array.from({ length: n + 1 }, (_, k) => first + TAPER + ((last - first - 2 * TAPER) * k) / n), last];
  const face: Face = { pts: [], trees, plain };
  const low: Cut = { left: [], right: [], high: [], bare: true, even: plain };
  const high: Cut = { left: [], right: [], high: [], bare: true, even: plain };
  const reach: number[] = [];
  let left: boolean | null = null;
  for (const s of places) {
    const [x, z, dx, dz] = lower.at(s);
    const t = upper.near(x, z);
    const [ux, uz] = upper.at(t);
    // Across the street below, towards the one above.
    const side = -dz * (ux - x) + dx * (uz - z) > 0 ? 1 : -1;
    const [nx, nz] = [-dz * side, dx * side];
    const apart = (ux - x) * nx + (uz - z) * nz;
    const room = apart - upper.road - 0.6;
    if (room < lower.road + 0.6) throw new Error(`the two streets are too close for a wall at ${Math.round(x)}, ${Math.round(z)}: ${why}`);
    left ??= side < 0;
    const straight = Math.min(lower.half, room);
    const back = Math.min(straight + hollow(s), room);
    const place = (o: number): XZ => [round2(x + nx * o), round2(z + nz * o)];
    // The far side of the street below, but not on the carriageway of another one.
    let w = lower.half;
    while (w > lower.road && ways.some((q) => !lower.of.includes(q) && away(q.pts, ...place(-w)) < q.road)) w -= 0.25;
    const f = place(back);
    const [hx, hz] = [ux - f[0], uz - f[1]];
    const d = Math.hypot(hx, hz);
    const h: XZ = [round2(ux + (hx / d) * upper.half), round2(uz + (hz / d) * upper.half)];
    const edge = place(-w);
    const [lo, hi] = [lower.high(s), upper.high(t)];
    (left ? low.left : low.right).push(f);
    (left ? low.right : low.left).push(edge);
    // Around a bend of the street above its far side would go back, so there it stays where it is.
    const outer = left ? high.left : high.right;
    const before = outer[outer.length - 1];
    outer.push(before && (h[0] - before[0]) * dx + (h[1] - before[1]) * dz < 0.5 ? before : h);
    (left ? high.right : high.left).push(f);
    low.high.push(lo);
    high.high.push(hi);
    // The panels need a corner every few metres, also where the strips have none.
    const behind = face.pts[face.pts.length - 1];
    if (behind) {
      const parts = Math.max(1, Math.round(dist(behind, f) / HOLLOW.every));
      for (let q = 1; q < parts; q++) face.pts.push([behind[0] + ((f[0] - behind[0]) * q) / parts, behind[1] + ((f[1] - behind[1]) * q) / parts]);
    }
    face.pts.push(f);
    reach.push(t);
    if (stair && !face.stair && Math.abs(s - middle) <= HOLLOW.every / 2 + 0.1) {
      const mid = place(straight + 1);
      face.stair = { at: mid, turn: (Math.atan2(-nx, -nz) * 180) / Math.PI, s: face.pts.length - 1 };
    }
  }
  lower.walled(first, last);
  upper.walled(Math.min(...reach), Math.max(...reach));
  cuts.push(low, high);
  faces.push(face);
  console.log(`a high wall of ${Math.round(last - first)} m, ${Math.min(...high.high.map((v, k) => v - low.high[k]!)).toFixed(1)} to ${Math.max(...high.high.map((v, k) => v - low.high[k]!)).toFixed(1)} m high: ${why}`);
}

/** The panels of the high walls, their stairs and the trees at their feet. */
function highWalls(): Railing[] {
  const out: Railing[] = [];
  for (const [n, { pts, stair, trees, plain }] of faces.entries()) {
    /** A place so far in front of the wall at one of its corners, or behind it, once `falls` is known. */
    const off = (k: number, o: number, falls = 1): XZ => {
      const [a, b] = [pts[Math.max(0, k - 1)]!, pts[Math.min(pts.length - 1, k + 1)]!];
      const d = dist(a, b);
      return [pts[k]![0] - ((b[1] - a[1]) / d) * o * falls, pts[k]![1] + ((b[0] - a[0]) / d) * o * falls];
    };
    const half = pts.length >> 1;
    /** To which side of the line it falls. */
    const falls = on(...off(half, 1)) < on(...off(half, -1)) ? 1 : -1;
    const deep = pts.map((_, k) => on(...off(k, -0.3, falls)) - on(...off(k, 0.3, falls)));
    // Panels of about 4 m from corner to corner.
    for (let k = 0; k < pts.length - 1; ) {
      let end = k + 1;
      const [ax, az] = pts[k]!;
      while (end < pts.length - 1 && dist([ax, az], pts[end + 1]!) <= BANK.long + 0.2 && away([[ax, az], pts[end + 1]!], ...pts[end]!) < 0.25) end++;
      const [bx, bz] = pts[end]!;
      const d = Math.hypot(bx - ax, bz - az);
      const h = Math.max(...deep.slice(k, end + 1));
      k = end;
      if (h < (plain ? 0.35 : 0.9) || d < 0.3) continue;
      // Its front looks to the street below.
      const [fx, fz] = [(-(bz - az) / d) * falls, ((bx - ax) / d) * falls];
      const [x, z] = [(ax + bx) / 2 + fx * (BANK.deep / 2 + 0.05), (az + bz) / 2 + fz * (BANK.deep / 2 + 0.05)];
      if (plain && housed(x, z)) continue;
      const turn = (Math.atan2(fx, fz) * 180) / Math.PI;
      const [wide, high] = [(d + 0.1) / BANK.long, (h + BANK.parapet) / BANK.high];
      // There are thousands of plain ones, so they have shorter numbers.
      if (plain) out.push(['plainwall', round(x), round(z), Math.round(turn), round2(wide), round2(high), PLAIN[n % PLAIN.length]!]);
      else out.push(['bankwall', round2(x), round2(z), Math.round(turn * 10) / 10, Math.round(wide * 1000) / 1000, Math.round(high * 1000) / 1000, 0xffffff]);
    }
    if (stair) {
      const h = Math.max(...deep.slice(Math.max(0, stair.s - 2), stair.s + 3));
      out.push(['bankstair', round2(stair.at[0]), round2(stair.at[1]), Math.round(stair.turn * 10) / 10, 1, Math.round((h / BANK.stair.rise) * 1000) / 1000, 0xffffff]);
    }
    if (trees) {
      for (let k = 2; k < pts.length - 2; k += 4) {
        if (deep[k]! < 2 || (stair && Math.abs(k - stair.s) * HOLLOW.every < BANK.stair.wide / 2 + 1)) continue;
        const p = off(k, 1.9, falls);
        out.push(['bigtree', round2(p[0]), round2(p[1]), (k * 137) % 360, 0.78, 0.95, k % 3 ? 0x98ac4c : 0xbcb24e]);
      }
    }
  }
  return out;
}

/** Height of the finished land with its strips. */
function on(x: number, z: number): number {
  for (const [, ax, az, a, bx, bz, b, cx, cz, c] of laid) {
    const all = (bx! - ax!) * (cz! - az!) - (cx! - ax!) * (bz! - az!);
    const u = ((x - ax!) * (cz! - az!) - (cx! - ax!) * (z - az!)) / all;
    const v = ((bx! - ax!) * (z - az!) - (x - ax!) * (bz! - az!)) / all;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return a! + (b! - a!) * u + (c! - a!) * v;
  }
  return level(x, z);
}

/** At its ends a street with walls leans as the ground does, but not more than so many metres per metre. */
const LEANS = 0.12;
/** Corners across the street at both of its ends. */
const PARTS = 6;

/** All strips, once they are made. */
let laid: number[][] = [];
/** The streets with walls as the game wants them. At both ends they meet the ground beside them. */
function strips(): number[][] {
  const made = cuts.map(({ left, right, high, even }) => {
    const n = left.length - 1;
    const out: number[][] = [];
    const add = (walls: number, a: number[], b: number[], c: number[]): void => {
      const area = (b[0]! - a[0]!) * (c[1]! - b[1]!) - (b[1]! - a[1]!) * (c[0]! - b[0]!);
      // All corners are rounded, so one without any area may seem to have a little.
      if (area < -0.3) throw new Error(`walls that turn too much at ${a[0]}, ${a[1]}`);
      if (area > 0.15) out.push([walls, ...a, ...b, ...c]);
    };
    /** The corners at one end, from left to right. */
    const end = (k: number): number[][] => {
      const [l, r] = [left[k]!, right[k]!];
      const place = (f: number): XZ => [l[0] + (r[0] - l[0]) * f, l[1] + (r[1] - l[1]) * f];
      const [wide, middle] = [dist(l, r), level(...place(0.5))];
      return Array.from({ length: PARTS + 1 }, (_, q) => {
        const [x, z] = place(q / PARTS);
        const most = even ? Infinity : Math.abs(q / PARTS - 0.5) * wide * LEANS;
        return [round2(x), round2(z), round2(Math.min(middle + most, Math.max(middle - most, level(x, z))))];
      });
    };
    const [first, last] = [end(0), end(n)];
    // Where several places share a corner it is as high as they are on average.
    const at = (edge: readonly XZ[], k: number): number[] => {
      const same = edge.flatMap((p, q) => (p === edge[k] ? [q] : []));
      const side = edge === left ? 0 : PARTS;
      if (same.includes(0)) return first[side]!;
      if (same.includes(n)) return last[side]!;
      return [...edge[k]!, round2(same.reduce((sum, q) => sum + high[q]!, 0) / same.length)];
    };
    // Walls along the sides of the street, and where it begins and ends, but not between its parts.
    for (let k = 0; k < n; k++) {
      const [l, r, m, q] = [at(left, k), at(right, k), at(left, k + 1), at(right, k + 1)];
      if (k === 0) {
        add(1, l, m, q);
        for (let c = 0; c < PARTS; c++) add(c === PARTS - 1 ? 3 : 2, q, first[c + 1]!, first[c]!);
      } else if (k === n - 1) {
        add(1, q, r, l);
        for (let c = 0; c < PARTS; c++) add(c === 0 ? 3 : 2, l, last[c]!, last[c + 1]!);
      } else {
        add(1, l, m, q);
        add(1, q, r, l);
      }
    }
    return out;
  });
  return made.flat();
}

/** Rails above the walls beside a street, but not in front of a house. */
function parapets(): Railing[] {
  const out: Railing[] = [];
  for (const { left, right, high, bare } of cuts) {
    if (bare) continue;
    for (const [side, way] of [[left, -1], [right, 1]] as const) {
      for (let k = 1; k < side.length; k++) {
        const [[ax, az], [bx, bz]] = [side[k - 1]!, side[k]!];
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 0.5) continue;
        const [ux, uz] = [(bx - ax) / d, (bz - az) / d];
        const n = Math.max(1, Math.round(d / RAIL.long));
        for (let q = 0; q < n; q++) {
          const f = (q + 0.5) / n;
          const place = (o: number): XZ => [ax + ux * d * f - uz * o * way, az + uz * d * f + ux * o * way];
          const deep = high[k - 1]! + (high[k]! - high[k - 1]!) * f - level(...place(0.3));
          if (Math.abs(deep) < 0.6) continue;
          const [x, z] = place(deep > 0 ? -RAIL.out : RAIL.out);
          if (houses.some((h) => inside(h.outer, x, z) || away([...h.outer, h.outer[0]!], x, z) < 1.5)) continue;
          out.push(['yardrail', round2(x), round2(z), Math.round((Math.atan2(-uz, ux) * 1800) / Math.PI) / 10, Math.round((d / n / RAIL.long) * 1000) / 1000, 1, 0xffffff]);
        }
      }
    }
  }
  return out;
}

/** Says how level the streets have become. */
function tellBeds(beds: readonly Profile[]): void {
  /** With the walls. */
  const real = (x: number, z: number): number => (split ? split.height(split.heights, x, z) : level(x, z));
  let [all, over, much, off] = [0, 0, 0, 0];
  const worst: [number, string][] = [];
  const steps: string[] = [];
  for (const p of beds) {
    for (let s = 6; s < p.length - 6; s += 6) {
      if (p.walled.some(([from, to]) => s >= from && s <= to)) continue;
      const [px, pz, dx, dz] = p.at(s);
      const h = p.way.half - WALK;
      const g = Math.abs(real(px - dz * h, pz + dx * h) - real(px + dz * h, pz - dx * h)) / h / 2;
      all++;
      if (g > 0.03) over++;
      if (g > 0.1) {
        much++;
        worst.push([g, `${Math.round(px)},${Math.round(pz)}`]);
      }
      if (Math.abs(real(px, pz) - p.height(s)) > 0.3) off++;
      // A wall across a carriageway would be a mistake.
      for (let o = -h; split && o < h; o += 0.5) if (split.between([px - dz * o, pz + dx * o], [px - dz * (o + 0.5), pz + dx * (o + 0.5)])) steps.push(`${Math.round(px)},${Math.round(pz)}`);
    }
  }
  worst.sort((a, b) => b[0] - a[0]);
  const part = (n: number): string => `${((100 * n) / all).toFixed(1)} %`;
  console.log(`beds: ${part(over)} of all streets lean sideways by more than 3 %, ${part(much)} by more than 10 %, ${part(off)} are more than 0.3 m off; worst ${worst.slice(0, 8).map(([g, p]) => `${Math.round(g * 100)} % at ${p}`).join('; ')}`);
  if (process.env['BANKLOG']) writeFileSync(process.env['BANKLOG'].replace('banklog', 'leans'), JSON.stringify(worst));
  if (split) console.log(`walls on a carriageway: ${steps.length} ${steps.slice(0, 12).join(' ')}`);
}

if (outlines) writeFileSync(recipeFile.replace(/\.json$/, '_ways.json'), `{"notice":${JSON.stringify(`Contains information from OpenStreetMap (${osm.osm3s.timestamp_osm_base.slice(0, 10)}), © OpenStreetMap contributors, ODbL 1.0, openstreetmap.org/copyright`)},"lines":[\n${waysOf.map((w) => JSON.stringify(w.map((q) => q.id))).join(',\n')}\n]}\n`);

/** For each of these lines that has one, its number and a side of it. */
function sided(name: string, of: ReadonlyMap<Edge, number> | undefined, own: readonly number[]): object {
  const found = own.flatMap((l, k) => (of?.has(g.edges[l]!) ? [[k, of.get(g.edges[l]!)]] : []));
  return found.length > 0 ? { [name]: found } : {};
}

/** Some of the blocks, with their own lines and nodes and the numbers that these have in the city. */
function part(which: number[]): object {
  const ownLines = [...new Set(which.flatMap((b) => blocks[b]!.ring.map((q) => Math.abs(q) - 1)))].sort((a, b) => a - b);
  const ownNodes = [...new Set(ownLines.flatMap((l) => [lines[l]!.a, lines[l]!.b]))].sort((a, b) => a - b);
  const [lineAt, nodeAt] = [ownLines, ownNodes].map((q) => new Map(q.map((n, k) => [n, k]))) as [Map<number, number>, Map<number, number>];
  const own = ownLines.flatMap((l, k) => (foot.has(l) ? [k] : []));
  const lava = ownLines.flatMap((l, k) => (dark.has(l) ? [k] : []));
  const grey = ownLines.flatMap((l, k) => (greyed.has(l) ? [k] : []));
  const shopping = ownLines.flatMap((l, k) => (trading.has(l) ? [k] : []));
  // A station, and the place on a street from where one walks in.
  const stations = ownLines.flatMap((l, k) => {
    const s = railway.get(g.edges[l]!)?.station;
    if (!s) return [];
    const [street, d] = ownLines.reduce<[number, number]>((best, q, i) => {
      const d = g.edges[q]!.kind === 'street' ? away(g.edges[q]!.pts, ...s.street) : Infinity;
      return d < best[1] ? [i, d] : best;
    }, [-1, 12]);
    if (street < 0) throw new Error(`no street in front of ${s.name}`);
    const p = g.edges[ownLines[street]!]!.pts;
    let [along, before, near] = [0, 0, Infinity];
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1]!, p[i]!];
      const t = Math.min(1, Math.max(0, ((s.street[0] - a[0]) * (b[0] - a[0]) + (s.street[1] - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1)));
      const e = Math.hypot(a[0] + (b[0] - a[0]) * t - s.street[0], a[1] + (b[1] - a[1]) * t - s.street[1]);
      if (e < near) [near, along] = [e, before + dist(a, b) * t];
      before += dist(a, b);
    }
    console.log(`station ${s.name}: line ${k}, street ${street}, ${d.toFixed(1)} m from the place asked for, ${along.toFixed(1)} m along it`);
    return [[k, s.house, street, round(along), s.name]];
  });
  return {
    nodes: ownNodes.flatMap((n) => [round(nodes[n]!.x), round(nodes[n]!.z)]),
    lines: ownLines.map((n) => lines[n]!).map((l) => [l.kind, nodeAt.get(l.a), nodeAt.get(l.b), l.half, ...l.pts.slice(2, -2)]),
    ...(own.length > 0 ? { foot: own } : {}),
    ...(ownLines.some((l) => squeezed.has(g.edges[l]!)) ? { broad: ownLines.flatMap((l, k) => (squeezed.has(g.edges[l]!) ? [k] : [])) } : {}),
    ...sided('twin', median?.sides, ownLines),
    ...sided('kerbs', kerbsOf, ownLines),
    ...(lava.length > 0 ? { lava } : {}),
    ...(shopping.length > 0 ? { trading: shopping } : {}),
    ...(grey.length > 0 ? { grey } : {}),
    ...(stations.length > 0 ? { stations } : {}),
    blocks: which.map((b) => ({ ...blocks[b]!, ring: blocks[b]!.ring.map((q) => Math.sign(q) * (lineAt.get(Math.abs(q) - 1)! + 1)) })),
    numbers: { nodes: ownNodes, lines: ownLines, blocks: which },
  };
}

/** The sheets by their square. What lies around the city stays in the map itself. */
const squares = new Map<string, { at: [number, number]; blocks: number[]; bounds: [number, number, number, number] }>();
const always: number[] = [];
if (recipe.sheets) {
  sorted.forEach(({ pts }, k) => {
    if (blocks[k]!.area === 'water' || blocks[k]!.area === 'meadow') return void always.push(k);
    const [xs, zs] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as [number, number, number, number];
    const at: [number, number] = [Math.floor((box[0] + box[2]) / 2 / SHEET), Math.floor((box[1] + box[3]) / 2 / SHEET)];
    const s = squares.get(at.join()) ?? { at, blocks: [], bounds: [at[0] * SHEET, at[1] * SHEET, (at[0] + 1) * SHEET, (at[1] + 1) * SHEET] };
    squares.set(at.join(), s);
    s.blocks.push(k);
    s.bounds = [Math.min(s.bounds[0], box[0]), Math.min(s.bounds[1], box[1]), Math.max(s.bounds[2], box[2]), Math.max(s.bounds[3], box[3])];
  });
  // Whoever builds one end of a street has to know the junction at the other end, so a sheet reaches as far as all lines
  // that begin at one of its nodes.
  for (const s of squares.values()) {
    const own = new Set(s.blocks.flatMap((k) => blocks[k]!.ring.flatMap((q) => [lines[Math.abs(q) - 1]!.a, lines[Math.abs(q) - 1]!.b])));
    for (const l of lines) {
      if (!own.has(l.a) && !own.has(l.b)) continue;
      for (let k = 0; k < l.pts.length; k += 2) s.bounds = [Math.min(s.bounds[0], l.pts[k]!), Math.min(s.bounds[1], l.pts[k + 1]!), Math.max(s.bounds[2], l.pts[k]!), Math.max(s.bounds[3], l.pts[k + 1]!)];
    }
  }
}
const sheets = [...squares.values()].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
for (const [row, { pts, count }] of rows) {
  const long = lengthOf(pts);
  const up = Math.abs(level(...pts[pts.length - 1]!) - level(...pts[0]!));
  // As high as steps are here, but not too narrow for a foot and not broader than a pace or two.
  row[2] = count ?? Math.round(Math.max(long / 1.6, Math.min(long / 0.34, up / 0.16)));
}
{
  const named = [...new Set(flights.filter((f) => f.name).map((f) => f.name))];
  console.log(`steps with a name: ${named.join(', ')}`);
}

/** The heights in a square, and those of the closest place where there are none. */
const ACROSS = SHEET / GRID;
const inSquare = ([u, v]: [number, number]): number[] => Array.from({ length: ACROSS * ACROSS }, (_, k) => {
  const i = Math.min(nx - 1, Math.max(0, u * ACROSS + (k % ACROSS) - Math.round(x0 / GRID)));
  const j = Math.min(nz - 1, Math.max(0, v * ACROSS + Math.floor(k / ACROSS) - Math.round(z0 / GRID)));
  return heights[j * nx + i]!;
});

/** Is this place on the water? */
const afloat = (x: number, z: number): boolean => sorted.some(({ pts }, k) => blocks[k]!.area === 'water' && inside(pts, x, z));
/** Metres from its edge within which a berth may still count as land, or as water. */
const LANDING = 8;
/** Metres from a berth within which its lane has to begin or end. */
const MOORED = 60;
const berths = (recipe.berths ?? []).map(({ id, at, turn, kind }) => {
  const [x, z] = local(...at);
  const [s, c] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
  if (!afloat(x + s * LANDING, z + c * LANDING) || afloat(x - s * LANDING, z - c * LANDING)) throw new Error(`berth ${id} is not at the edge of the water, or does not look out to sea`);
  return { id, x: round(x), z: round(z), turn, kind };
});
if (new Set(berths.map((b) => b.id)).size < berths.length) throw new Error('two berths with the same id');
const lanes = (recipe.lanes ?? []).map(({ from, to, over }) => {
  const name = `the lane from ${from} to ${to ?? 'the open sea'}`;
  const ends = [from, to].filter((id) => id !== null).map((id) => berths.find((b) => b.id === id));
  if (ends.includes(undefined)) throw new Error(`${name} has no berth there`);
  const way = over.map((p) => local(...p));
  if (way.length < 2) throw new Error(`${name} needs two places at least`);
  if (from === to) throw new Error(`${name} leads nowhere`);
  [way[0]!, way[way.length - 1]!].forEach(([x, z], k) => {
    const berth = berths.find((b) => b.id === [from, to][k]);
    if (berth && Math.hypot(berth.x - x, berth.z - z) > MOORED) throw new Error(`${name} does not ${k === 0 ? 'begin' : 'end'} at its berth`);
  });
  for (let k = 1; k < way.length; k++) {
    const [a, b] = [way[k - 1]!, way[k]!];
    const n = Math.ceil(dist(a, b) / 4) || 1;
    for (let q = 0; q <= n; q++) {
      const [x, z] = [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n];
      if (!afloat(x, z) && !ends.some((e) => Math.hypot(e!.x - x, e!.z - z) < LANDING)) throw new Error(`${name} crosses land at ${round(x)}, ${round(z)}`);
    }
  }
  return { from, to, pts: way.flatMap((p) => p.map((v) => round(v))) };
});

const notice = `Contains information from OpenStreetMap (${osm.osm3s.timestamp_osm_base.slice(0, 10)}), © OpenStreetMap contributors, made available under the Open Database License (ODbL) 1.0, openstreetmap.org/copyright. Heights: ${recipe.heights}, modified.${recipe.measured ? ` Heights of buildings: ${recipe.measured}, modified.` : ''} This file is made available under the ODbL 1.0.`;
const ofCuts = strips();
laid = [...ofCuts, ...(split ? split.strips(split.heights) : [])];
const map = {
  notice,
  name: recipe.name,
  ...(recipe.tarred ? { tarred: true } : {}),
  ...(coast ? {} : { calm: true }),
  ...(recipe.terraces ? { terraces: true } : {}),
  bounds: [F.w, F.n, F.e, F.s].map((v) => round(v)),
  ...(recipe.sheets ? part(always) : { nodes: nodes.flatMap((n) => [round(n.x), round(n.z)]), lines: lines.map((l) => [l.kind, l.a, l.b, l.half, ...l.pts.slice(2, -2)]), ...(foot.size > 0 ? { foot: [...foot] } : {}), blocks }),
  landmarks: [...monuments, ...(recipe.gardens ?? []).flatMap((h) => h.trees).flatMap(([lat, lon, kind, high, wide, leaves], k) => {
    const at = local(lat, lon);
    // The streets of the whole city came after the gardens.
    const on = recipe.faithful && !exactly(...at) ? offRoad(...at) : at;
    if (!on) return [];
    const [x, z] = on;
    if (!(kind in TREES)) throw new Error(`no tree is called ${kind}`);
    if (wide !== undefined && !(kind in CROWNS)) throw new Error(`the width of a ${kind} goes with its height`);
    const sized = (v: number, most: number): number => Math.round(Math.min(most, Math.max(0.7, v)) * 100) / 100;
    const size = sized(high / TREES[kind]!, wide === undefined ? 1.4 : 1.6);
    // A broad old tree is a good deal wider than it is high.
    return [[kind, round(x), round(z), (k * 137) % 360, wide === undefined ? size : sized(wide / CROWNS[kind]!, 2.6), size, parseInt(leaves ?? LEAVES[kind] ?? 'ffffff', 16)]];
  }), ...landmarks.flatMap(({ what, xz: [x, z], turn, tint = 'ffffff', parts = [] }) => {
    const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    const whole = what ? [[what, 0, 0, 0] as (typeof parts)[number]] : [];
    return [...whole, ...parts].flatMap(([key, right, behind, more, wide = 1, high = 1]) => {
      const at: XZ = [x + c * right - s * behind, z - s * right - c * behind];
      const on = key === 'tree' || key in TREES ? offRoad(...at) : at;
      return on ? [[key, round(on[0]), round(on[1]), (turn + more) % 360, wide, high, parseInt(tint, 16)]] : [];
    });
  }), ...enclosures(), ...plantings(), ...(recipe.gardens ?? []).flatMap((h) => h.stands ?? []).map(([key, x, z, turn, wide = 1, high = 1, tint = 'ffffff']): Railing => [key, x, z, turn, wide, high, parseInt(tint, 16)]), ...hedges(), ...bayed, ...railings(), ...parapets(), ...highWalls(), ...shoreBanks(), ...(median?.items ?? [])],
  ...(berths.length > 0 ? { berths } : {}),
  ...(lanes.length > 0 ? { lanes } : {}),
  fence: fence.flatMap((p) => p.map((v) => round(v))),
  wet: [0, shoreParts],
  ...(recipe.levels ? { levels: recipe.levels.flatMap((l) => l.boxes.map(([w, n, e, s, a, b]) => [w!, n!, e!, s!, round(a! - recipe.quay), round(b! - recipe.quay)])) } : {}),
  ...(yards.length + raised.length > 0 ? { yards: [...yards, ...raised].map(({ floor, rim }) => [Math.round((floor - recipe.quay) * 100) / 100, ...rim.flatMap(([x, z]) => [x, z])]) } : {}),
  ...(cuts.length > 0 ? { strips: ofCuts } : {}),
  ...(split ? { walls: split.pack(split.heights) } : {}),
  land: recipe.sheets ? { x: x0, z: z0, step: GRID, wide: nx, high: nz, heights: [] } : { x: round(x0), z: round(z0), step: GRID, wide: nx, heights },
  ...(recipe.sheets ? { sheets: { size: SHEET, step: GRID, count: [nodes.length, lines.length, blocks.length], list: sheets.map(({ at, bounds }) => ({ at, bounds: bounds.map((v) => round(v)) })) } } : {}),
};
writeFileSync(outFile, JSON.stringify(map) + '\n');
// Those of the last time go first: there may be fewer now.
const stem = basename(outFile, '.json');
for (const f of readdirSync(dirname(outFile))) if (f.startsWith(`${stem}_`) && /^\d+\.json$/.test(f.slice(stem.length + 1))) rmSync(join(dirname(outFile), f));
sheets.forEach((s, k) => writeFileSync(join(dirname(outFile), `${stem}_${k}.json`), JSON.stringify({ notice, ...part(s.blocks), heights: pack(inSquare(s.at)) }) + '\n'));
if (sheets.length > 0) console.log(`${sheets.length} sheets: ${sheets.map((s) => `${s.at.join()} with ${s.blocks.length} blocks`).join('; ')}`);
for (const l of g.log) console.log(l);
if (pairs.length > 0) console.log(`heights of buildings: ${tally.measured} measured, ${tally.guessed} guessed`);
const pieces = blocks.reduce((n, b) => n + (b.houses?.length ?? 0) / 7, 0);
console.log(`${blocks.length} blocks, ${chosen.size} of them to play in, ${lines.length} lines, ${houses.length} buildings in ${pieces} pieces, ${blocks.reduce((n, b) => n + (b.trees?.length ?? 0) / 2, 0)} trees, ${(lines.filter((l) => l.kind === 'street').reduce((n, _, k) => n + lengthOf(g.edges.filter((e) => e.kind === 'street')[k]!.pts), 0) / 1000).toFixed(1)} km of streets, border of ${(Math.abs(area2(fence)) / 20000).toFixed(1)} ha`);
