/**
 * A real city: a plan that is read from files instead of being made up. The parts are the same as anywhere else, so
 * whoever builds, drives or walks does not notice the difference. Its blocks are sorted into tiles, and each tile is a
 * face. Those of the map itself are always there. Those of its sheets are made when somebody comes close, and dropped
 * when nobody is around any more. The files come from `tools/cities/convert.ts`, see docs/cities.md.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { clamp } from '../../core/math';
import { AFLOAT, ARCH, type ArchKey } from '../archetypes';
import { OFFICES } from '../../cities/offices';
import { BANK, CH, stripOf } from '../terrain';
import type { Lines, Route } from './buses';
import type { Area, Border, Face } from './face';
import type { Berth, Route as Fairway } from './ferries';
import type { Item } from './fill';
import { Land } from './land';
import { Macro, type Climb, type Flow, type Hub, type Link, type Massif, type Quay, type Site } from './macro';
import { landing, sailings } from './moorings';
import { Net, type Block, type Line, type Node } from './net';
import { Parts, tilesOf, type Bounds, type Index, type Sheet, type Tile, type Way } from './parts';
import { Plan } from './plan';
import { HALF, laneFor, type Profile } from './profile';
import { along, away, inside, locate, type Pts } from './shape';
import type { Posted } from './offices';
import { Levels, postedAt, settle, without } from './realoffices';
import { forget } from './streets';
import { YARD_HALF, entrance, layout } from './yards';

/** The bus lines of a real city. The streets of the map are only named by their numbers. */
export interface Timetable {
  /** Each direction for itself: the number on the bus and its trips on a weekday. */
  lines: { number: string; often: number }[];
  /** Which line, and its streets one after the other, as numbers from 1 on in the whole city, below zero if they are driven from their end. */
  ways: [line: number, ...legs: number[]][];
  /** Where they stop, in metres, the street, and 1 on its right or -1 on its left. */
  stops: [x: number, z: number, line: number, side: number][];
}

/** What stands in a block of a real city. All sizes in metres. */
export interface Given {
  /** Pieces of buildings, seven numbers each: x, z, direction of the front in degrees, width, depth, floors and which colour. */
  houses: readonly number[];
  /** Which of these pieces have no shops on their ground floor: schools and the like. */
  shut?: readonly number[];
  /** Businesses that the map knows, three numbers each: which of `TRADES`, and x and z of their front. Without it they are guessed. */
  shops?: readonly number[];
  /** Which of those have a name of their own, two numbers each. */
  named?: readonly number[];
  /** x and z in turn. */
  trees: readonly number[];
  /** What was put there by hand. */
  marks: readonly Mark[];
  /** Where ferries land. */
  berths: readonly Berth[];
  /** How many car parks there are. Without it they are guessed. */
  cars?: number;
  /** Its houses stand wall to wall, see terraces.ts. */
  terraces?: boolean;
  /** What stands there: which of `THINGS`, x, z and direction in degrees. Without it, it is strewn about. */
  things?: readonly number[];
  /** What is painted on the ground: which of `FLOORS`, then x and z of the corners in turn. */
  floors?: readonly (readonly number[])[];
}

/** What a map may put on a square, in the order of the converter. */
export const THINGS = ['bench', 'bin', 'lamp', 'kiosk', 'postbox'] as const satisfies readonly ArchKey[];

/** What it is, x, z, direction in degrees, and how much wider and higher than usual. Then the colour. */
export type Mark = [what: ArchKey, x: number, z: number, turn: number, wide: number, high: number, tint: number];

/** Where a ship lands: the middle of the edge where its ramp comes down, and the direction out to sea in degrees. */
export interface Mooring {
  id: number;
  x: number;
  z: number;
  turn: number;
  kind: 'ferry' | 'ship';
}

/** A way over the water, x and z in turn. Without a berth at its other end it leads out to sea. */
export interface Lane {
  from: number;
  to: number | null;
  pts: number[];
}

/** The file. */
export interface CityMap extends Sheet {
  /** Whose work it is, and under which licence. */
  notice: string;
  name: string;
  /** Its water is that of rivers between quays, not the sea. */
  calm?: boolean;
  /** Houses without a style of their own stand wall to wall, see terraces.ts. */
  terraces?: boolean;
  /** West, north, east, south. */
  bounds: [number, number, number, number];
  landmarks: Mark[];
  berths?: Mooring[];
  /** Its streets are asphalt, also in the old town. */
  tarred?: boolean;
  lanes?: Lane[];
  /** The border, with the city on its right. Its pieces from `wet[0]` to before `wet[1]` lie on the water. */
  fence: number[];
  wet: [number, number];
  /** Tenths of a metre above the quays, row after row. With sheets each of them has its own, and `x` and `z` are multiples of `step`. */
  land: { x: number; z: number; step: number; wide: number; high?: number; heights: number[] };
  /** Ground on a level of its own: the west, north, east and south end, and how high it is in the west and in the east, in metres above the quays. */
  levels?: number[][];
  /** Yards below the streets and terraces above them, see terrain.ts: the floor in metres above the quays, then the corners, x and z in turn. */
  yards?: number[][];
  /** Streets with walls beside them, in triangles, see `stripOf` in terrain.ts. */
  strips?: number[][];
  /** The rest of a large city. */
  sheets?: Index;
  /** The number of the tram line. */
  tram?: string;
  /** The bus lines. They come from a file of their own. */
  timetable?: Timetable;
  /** Where a run can begin, besides the middle. */
  places?: Record<string, [x: number, z: number]>;
}

/** Number of the only face, and the first one of what is in it. */
const HOME = 32768 * 65536 + 32768;
export const FIRST = HOME * 16384;
/** Metres between two barriers, and between two buoys. */
const BARRIER = 7;
const BUOY = 16;
/** Metres from the hole within which tiles are made ahead, and from where on they are dropped. */
const REACH = 800;
const DROP = 1300;
/** Metres from the edge of a berth to a place that is on land for sure. */
const QUAY = 12;
/** Metres from the middle of a ferry's way that stay free of buoys. */
const PASSAGE = 12;
/** The barriers stand so far outside of the line. */
const BEHIND = 0.7;
const RED = 0xd9483b;
/** Of the shelters at its bus stops. */
const TEAL = 0x2f8f9d;
/** Metres in one step out of a place that has become too narrow. */
const DRIFT = 0.06;

/** What the width of a street says about it. Both of the ones for cycles have a lane for them on each side. */
const PROFILES = ['avenue', 'cycle', 'road'] as const;

/** What a street with rails is, by how wide it is and whether people have it for themselves. Where there is no room for a strip of its own the tram shares the lane. */
const laid = (way: Way, half: number): Profile => (half >= HALF.promenade && way !== 'shared' ? (way === 'foot' ? 'promenade' : 'boulevard') : way !== 'own' || half < HALF.strip ? 'setts' : half < HALF.tram ? 'strip' : 'tram');

const NOWHERE: Site = { i: 0, j: 0, x: 0, z: 0, ux: 1, uz: 0, sea: false, pop: 0, kind: 'core' };
const NO_HUB: Hub = { x: 0, z: 0, ux: 1, uz: 0, arms: [false, false, false, false], count: 0, yard: -1, curves: [] };
const STILL: Flow = { down: -1, lake: false };

/** There is no region around a real city: no other towns, no railways from elsewhere and no mountains. */
class Alone extends Macro {
  constructor(seed: number, private readonly bounds: CityMap['bounds'], private readonly inland: boolean, private readonly ways: Fairway[]) {
    super(seed);
  }

  override nearest(): [number, number] {
    return [0, 0];
  }

  override site(): Site {
    return NOWHERE;
  }

  override box(): readonly [number, number, number, number] {
    return this.bounds;
  }

  override density(): number {
    return 0.6;
  }

  /** Is the water in it the sea? */
  override wet(): number {
    return this.inland ? 0 : 1;
  }

  override flow(): Flow {
    return STILL;
  }

  override hub(): Hub {
    return NO_HUB;
  }

  override massif(): Massif | null {
    return null;
  }

  override climb(): Climb | null {
    return null;
  }

  override quay(): Quay | null {
    return null;
  }

  override jetty(): Quay | null {
    return null;
  }

  override routes(): Fairway[] {
    return this.ways;
  }

  override berths(): Berth[] {
    return [];
  }

  override trams(): boolean {
    return false;
  }
}

/** A tile, and what has been made of it. */
interface Place {
  sheet: number;
  k: number;
  tile: Tile;
  face: Face | null;
}

export class RealPlan extends Plan {
  override readonly real = true;
  /** What is always there. Of a small city that is all of it. */
  private readonly home: Face;
  private readonly fixed: Place[];
  private places: Place[];
  /** Nodes and lines that are there now, by their number in the city. A line between two tiles is one and the same. */
  private readonly nodes = new Map<number, Node>();
  private readonly streets = new Map<number, Line>();
  private readonly area = new Map<number, Area>();
  private readonly count: readonly [nodes: number, lines: number, blocks: number];
  private taken = 0;
  /** Where the Department has its offices here. */
  readonly offices: readonly Posted[];
  override readonly fence: Fence;
  override readonly canals: boolean;
  override readonly tram: string;
  override readonly buses: Lines | null;
  /** On a quay the rails go on to the edge, for the ferries. */
  override readonly stub = 12;

  constructor(readonly map: CityMap, seed: number, christmas = false, readonly parts = new Parts(map.sheets)) {
    const ways = sailings(map);
    super(seed, christmas, new Alone(seed, map.bounds, map.calm ?? false, ways));
    this.canals = map.calm ?? false;
    this.tram = map.tram ?? '';
    this.offices = postedAt(OFFICES[map.name] ?? []);
    this.count = map.sheets?.count ?? [map.nodes.length / 2, map.lines.length, map.blocks.length];
    this.buses = map.timetable ? this.services(map.timetable) : null;
    this.home = { i: 0, j: 0, net: new Net(FIRST), area: new Map(), room: null, bounds: map.bounds, failed: [] };
    this.fixed = tilesOf(map).map((tile, k) => ({ sheet: -1, k, tile, face: this.make(tile) }));
    for (const { face } of this.fixed) {
      this.home.net.blocks.push(...face!.net.blocks);
      for (const [id, area] of face!.area) this.home.area.set(id, area);
    }
    this.home.net.blocks.sort((a, b) => a.id - b.id);
    this.home.net.lines.push(...[...this.streets.values()].sort((a, b) => a.id - b.id));
    this.home.net.nodes.push(...[...this.nodes.values()].sort((a, b) => a.id - b.id));
    this.places = [...this.fixed];
    this.fence = new Fence(map.fence, map.wet, map.landmarks.filter((m) => AFLOAT.has(m[0])), ways);
  }

  /** The bus lines of the map, by the streets that they use. */
  private services({ lines, ways, stops: places }: Timetable): Lines {
    const { streets } = this;
    const first = FIRST + this.count[0];
    const on = new Map<number, { route: Route; leg: number }[]>();
    for (const [which, ...legs] of ways) {
      const route: Route = {
        ...lines[which]!,
        open: true,
        tint: TEAL,
        // A street is only there while somebody is close to it.
        legs: legs.map((n) => ({ dir: Math.sign(n), get line(): Line | null { return streets.get(Math.abs(n) - 1) ?? null; } })),
        calls: new Set(),
      };
      legs.forEach((n, leg) => {
        const k = Math.abs(n) - 1;
        const list = on.get(k);
        if (list) list.push({ route, leg });
        else on.set(k, [{ route, leg }]);
      });
    }
    const stops = new Map<number, { side: number; at: [x: number, z: number] }[]>();
    for (const [x, z, k, side] of places) stops.set(k, [...(stops.get(k) ?? []), { side, at: [x, z] }]);
    return {
      on: (l) => on.get(l.id - first) ?? [],
      // The place of a stop is beside the street, or not far before or behind it.
      stops: (l) => (stops.get(l.id - first) ?? []).map(({ side, at: [x, z] }) => ({ side, s: locate(l.pts, x, z)[1] })),
      tint: TEAL,
    };
  }

  /** Makes a tile. */
  private make({ i, j, sheet, bounds, blocks }: Tile): Face {
    const net = new Net(FIRST);
    // Only of its own blocks: whoever looks at a face must not see whether its neighbours are there.
    const face: Face = { i, j, net, area: new Map(), room: null, bounds, failed: [] };
    const { numbers } = sheet;
    const node = (k: number): Node => {
      const n = numbers?.nodes[k] ?? k;
      let q = this.nodes.get(n);
      if (!q) this.nodes.set(n, (q = { id: FIRST + n, x: sheet.nodes[k * 2]!, z: sheet.nodes[k * 2 + 1]!, lines: [] }));
      return q;
    };
    const street = (k: number): Line => {
      const n = numbers?.lines[k] ?? k;
      const old = this.streets.get(n);
      if (old) return old;
      const [kind, p, q, half, ...between] = sheet.lines[k]!;
      const [a, b] = [node(p), node(q)];
      const l = net.line(a, b, [a.x, a.z, ...between, b.x, b.z], kind, half, half >= HALF.avenue ? 2 : 1, false);
      l.id = FIRST + this.count[0] + n;
      const way = sheet.rails?.find(([q]) => q === k)?.[1];
      const profile = way ? laid(way, half) : PROFILES.find((w) => HALF[w] === half);
      if (profile) l.profile = profile;
      if (way) {
        l.lanes = 1;
        l.halts = (sheet.halts ?? []).filter(([q]) => q === k).map(([, side, s, name, open]) => ({ side, s, name, open: open === 1 }));
      }
      if (kind === 'rail') this.station(l, sheet.stations?.find(([q]) => q === k), street);
      if (!laneFor(l, 'cycle')) l.bare = true;
      if (sheet.foot?.includes(k)) l.foot = true;
      if (sheet.lava?.includes(k)) l.lava = true;
      if (sheet.trading?.includes(k)) l.trading = true;
      if (sheet.grey?.includes(k)) l.grey = true;
      // As for the rails. Only Messina asks for it yet.
      if (this.map.tarred && !l.foot && this.buses?.on(l).length) l.bused = true;
      l.free = true;
      if (this.map.tarred) l.tarred = true;
      this.streets.set(n, l);
      // The same order, whichever tile came first.
      for (const e of [a, b]) {
        e.lines.sort((c, d) => c.id - d.id);
        forget(e);
      }
      return l;
    };
    const marks = this.map.landmarks.filter((m) => m[1] >= bounds[0] && m[1] <= bounds[2] && m[2] >= bounds[1] && m[2] <= bounds[3]);
    const berths = (this.map.berths ?? []).filter((m) => m.kind === 'ferry').map(landing);
    for (const k of blocks) {
      const q = sheet.blocks[k]!;
      const b = net.block(q.ring.map((n) => ({ line: street(Math.abs(n) - 1), ahead: n > 0 })));
      b.id = FIRST + this.count[0] + this.count[1] + (numbers?.blocks[k] ?? k);
      this.area.set(b.id, q.area);
      face.area.set(b.id, q.area);
      b.given = { houses: q.houses ?? [], trees: q.trees ?? [], marks: marks.filter((m) => inside(b.pts, m[1], m[2])), berths: berths.filter((m) => inside(b.pts, m.x - m.dx * QUAY, m.z - m.dz * QUAY)), terraces: this.map.terraces ?? false, ...(q.cars === undefined ? {} : { cars: q.cars }), ...(q.things ? { things: q.things } : {}), ...(q.floors ? { floors: q.floors } : {}), ...(q.shut ? { shut: q.shut } : {}), ...(q.shops ? { shops: q.shops } : {}), ...(q.named ? { named: q.named } : {}) };
      const office = settle(b, this.offices);
      if (office) {
        b.office = office;
        b.given = without(b.given, office);
      }
    }
    // Also those that a neighbour has made.
    const own = new Set(net.blocks.flatMap((b) => b.ring.map((s) => s.line)));
    net.lines.length = 0;
    net.lines.push(...[...own].sort((a, b) => a.id - b.id));
    return face;
  }

  /** Lays the tracks and platforms of a large station along a line, and the way from its door to the street. */
  private station(l: Line, given: NonNullable<Sheet['stations']>[number] | undefined, street: (k: number) => Line): void {
    if (!given) return;
    const [, house, at, s, , own] = given;
    l.half = YARD_HALF;
    l.layout = { ...layout('loop', 0, house, l), turns: true, ...(own ? { wall: own.wall } : {}) };
    const [x, z] = own?.door ?? entrance(l);
    const line = street(at);
    const [px, pz] = along(line.pts, s);
    const { streets } = this;
    const n = line.id - FIRST - this.count[0];
    // The street may belong to another tile, which is dropped and made again on its own.
    l.layout.gate = { pts: [x, z, px, pz], get line(): Line { return streets.get(n) ?? line; }, s };
  }

  /** Forgets a tile. It comes back the same. */
  private unmake(f: Face): void {
    for (const b of f.net.blocks) {
      this.area.delete(b.id);
      for (const { line } of b.ring) {
        if (line.right === b) line.right = null;
        if (line.left === b) line.left = null;
      }
    }
    for (const l of f.net.lines) {
      if (l.right || l.left) continue;
      this.streets.delete(l.id - FIRST - this.count[0]);
      for (const n of [l.a, l.b]) {
        n.lines = n.lines.filter((q) => q !== l);
        forget(n);
        if (n.lines.length === 0) this.nodes.delete(n.id - FIRST);
      }
    }
  }

  /** Sheets may have come since the last time. */
  private look(): void {
    const { held } = this.parts;
    if (held.size === this.taken) return;
    const known = new Set(this.places.map((p) => p.tile));
    for (const [sheet, { tiles }] of held) tiles.forEach((tile, k) => known.has(tile) || this.places.push({ sheet, k, tile, face: null }));
    this.taken = held.size;
    // Whoever has asked about a place at their edge begins again.
    this.version++;
  }

  /** What has been asked for since the block that is being filled was begun. None of it is dropped before that block is done. */
  private readonly needed = new Set<Place>();
  private filling = false;

  override work<T>(step: () => T): T {
    this.filling = true;
    try {
      return step();
    } finally {
      this.filling = false;
    }
  }

  override release(): void {
    this.needed.clear();
  }

  private near(x0: number, z0: number, x1: number, z1: number): Place[] {
    this.look();
    return this.places.filter(({ tile: { bounds: [w, n, e, s] } }) => w <= x1 && e >= x0 && n <= z1 && s >= z0);
  }

  override land(): Land {
    return new RealLand(this);
  }

  override again(): Plan {
    return new RealPlan(this.map, this.seed, this.christmas, this.parts);
  }

  override face(): Face {
    return this.home;
  }

  override at(x: number, z: number): Face {
    return this.around(x, z, x, z).find((f) => f.net.blocks.some((b) => inside(b.pts, x, z))) ?? this.home;
  }

  /** Here the numbers of a face say which sheet its tile is in, -1 for the map itself, and which tile of the sheet. */
  override cells(x0: number, z0: number, x1: number, z1: number): [i: number, j: number][] {
    return this.near(x0, z0, x1, z1).map((p) => [p.sheet, p.k]);
  }

  private place(i: number, j: number): Place | undefined {
    this.look();
    return this.places.find((p) => p.sheet === i && p.k === j);
  }

  override box(i: number, j: number): Bounds {
    return this.place(i, j)!.tile.bounds;
  }

  override planned(i: number, j: number): Face | undefined {
    return this.place(i, j)?.face ?? undefined;
  }

  /** A tile takes no time to speak of: it is made in one go. */
  override bring(i: number, j: number): Face {
    const p = this.place(i, j)!;
    return (p.face ??= this.make(p.tile));
  }

  override wish(x: number, z: number): void {
    this.parts.wish(x, z);
  }

  override waiting(x0: number, z0: number, x1: number, z1: number): boolean {
    return this.parts.waiting && !this.here(x0, z0, x1, z1);
  }

  override settled(): readonly Posted[] {
    return this.offices;
  }

  /** Nobody has to look for them. */
  override posts(): [i: number, j: number][] {
    return [];
  }

  override around(x0: number, z0: number, x1: number, z1: number): Face[] {
    return this.near(x0, z0, x1, z1).map((p) => {
      if (this.filling) this.needed.add(p);
      return (p.face ??= this.make(p.tile));
    });
  }

  override here(x0: number, z0: number, x1: number, z1: number): boolean {
    return this.parts.here(x0, z0, x1, z1);
  }

  override ready(x0: number, z0: number, x1: number, z1: number): Face[] | null {
    return this.here(x0, z0, x1, z1) ? this.arrived(x0, z0, x1, z1) : null;
  }

  override arrived(x0: number, z0: number, x1: number, z1: number): Face[] | null {
    const out = this.near(x0, z0, x1, z1).map((p) => p.face);
    return out.every((f) => f !== null) ? out : null;
  }

  override get refused(): boolean {
    return this.parts.refused;
  }

  override get parcels(): number {
    return this.parts.held.size;
  }

  override prepare(x: number, z: number, reach: number, budget: number, now: () => number, deep = reach): boolean {
    this.wish(x, z);
    const end = now() + budget;
    const far = ({ tile: { bounds: [w, n, e, s] } }: Place): number => Math.max(w - x, 0, x - e, n - z, z - s);
    const missing = this.near(x - reach, z - deep, x + reach, z + deep).filter((p) => !p.face).sort((a, b) => far(b) - far(a));
    while (missing.length > 0) {
      const p = missing.pop()!;
      p.face = this.make(p.tile);
      if (now() >= end) break;
    }
    if (missing.length > 0) return false;
    this.sweep(x, z, Math.max(DROP, reach * 1.6, deep * 1.6));
    return !this.waiting(x - reach, z - deep, x + reach, z + deep);
  }

  /** Drops the tiles that are farther away than that. */
  override sweep(x: number, z: number, far = DROP): void {
    for (const p of this.places) {
      const { bounds: [w, n, e, s] } = p.tile;
      // A block far away may look farther than tiles are kept. Dropped again at once, it would be begun anew for ever.
      if (!p.face || this.fixed.includes(p) || Math.max(w - x, 0, x - e, n - z, z - s) < far || this.needed.has(p)) continue;
      this.unmake(p.face);
      p.face = null;
      this.version++;
    }
  }

  /** There is no need to look as far ahead as where a face takes long to make. */
  override readonly ahead = REACH;

  override lines(f: Face): Line[] {
    return f.net.lines;
  }

  /** No road is shared with another face. */
  override linesAlong(l: Line): readonly Line[] {
    return [l];
  }

  override readonly border = (): Border => ({ link: null as unknown as Link, nodes: [], lines: [] });

  override readonly areaOf = (b: Block | null): Area => (b && this.area.get(b.id)) ?? 'fields';

  /** Tiles that are there now. */
  override get size(): number {
    return this.places.reduce((n, p) => n + (p.face ? 1 : 0), 0);
  }
}

/** The end of the city: a line that the rim of the hole does not cross. */
export class Fence {
  /** The parts on land, to be painted on the ground. */
  readonly land: Pts[] = [];
  /** Barriers along those, and buoys on the water. */
  readonly posts: readonly Item[];
  /** Somewhere in the middle of the city. */
  readonly middle: readonly [number, number];
  /** The line with its first corner at the end once more. */
  private readonly closed: Pts;
  private byChunk: Map<string, Item[]> | null = null;
  /** Where it held something the last time. */
  private lastX = Infinity;
  private lastZ = Infinity;

  /** `pts` is closed: after the last corner comes the first one. The city is on the right hand side. */
  constructor(readonly pts: Pts, wet: readonly [number, number] = [0, 0], private readonly ships: readonly Mark[] = [], ways: readonly Fairway[] = []) {
    const posts: Item[] = [];
    const n = pts.length / 2;
    const corner = (k: number): [number, number] => [pts[(k % n) * 2]!, pts[(k % n) * 2 + 1]!];
    const post = (part: Pts, key: ArchKey, gap: number, by: number, tint: number): void => {
      const length = part.reduce((s, _, k) => (k >= 2 && k % 2 === 0 ? s + hypot(part[k]! - part[k - 2]!, part[k + 1]! - part[k - 1]!) : s), 0);
      for (let s = gap / 2; s < length; s += gap) {
        const [x, z, dx, dz] = along(part, s);
        if (key === 'buoy' && ways.some((w) => away(w.pts, x, z) < PASSAGE)) continue;
        posts.push({ arch: ARCH[key], x: x + dz * by, z: z - dx * by, yaw: atan2(-dz, dx), sx: 1, sy: 1, sz: 1, tint, mark: true });
      }
    };
    const part = (from: number, to: number): Pts => Array.from({ length: to - from + 1 }, (_, k) => corner(from + k)).flat();
    if (wet[1] > wet[0]) post(part(wet[0], wet[1]), 'buoy', BUOY, 0, RED);
    const land = part(wet[1], wet[0] + n);
    post(land, 'fence', BARRIER, BEHIND, RED);
    this.land.push(land);
    this.posts = posts;
    const mean = (k: number): number => pts.reduce((s, v, i) => (i % 2 === k ? s + v : s), 0) / n;
    this.middle = [mean(0), mean(1)];
    this.closed = [...pts, pts[0]!, pts[1]!];
  }

  /** The posts that stand in a chunk. */
  postsIn(cx: number, cz: number): readonly Item[] {
    if (!this.byChunk) {
      this.byChunk = new Map();
      for (const it of this.posts) {
        const key = `${Math.floor(it.x / CH)},${Math.floor(it.z / CH)}`;
        const list = this.byChunk.get(key);
        if (list) list.push(it);
        else this.byChunk.set(key, [it]);
      }
    }
    return this.byChunk.get(`${cx},${cz}`) ?? [];
  }

  /** Is this place inside, and at least `by` metres from the line? */
  within(x: number, z: number, by: number): boolean {
    return inside(this.pts, x, z) && away(this.closed, x, z) >= by;
  }

  /** Is there open water here, without a ship that has its berth there? */
  clear(x: number, z: number): boolean {
    return this.ships.every(([what, sx, sz, turn]) => {
      const [c, s] = [cos((turn * Math.PI) / 180), sin((turn * Math.PI) / 180)];
      const [dx, dz] = [x - sx, z - sz];
      return Math.abs(dx * c - dz * s) > ARCH[what].w / 2 + 4 || Math.abs(dx * s + dz * c) > ARCH[what].d / 2 + 4;
    });
  }

  /** Keeps a circle inside. What it does towards the line comes to nothing, and it slides along. True if it was held. */
  hold(h: { x: number; z: number; r: number; vx: number; vz: number }): boolean {
    const { pts } = this;
    const n = pts.length;
    let held = false;
    // In a corner two pieces push one after the other.
    for (let turn = 0; turn < 8; turn++) {
      let best = Infinity;
      let qx = 0;
      let qz = 0;
      for (let k = 0; k < n; k += 2) {
        const ax = pts[k]!;
        const az = pts[k + 1]!;
        const dx = pts[(k + 2) % n]! - ax;
        const dz = pts[(k + 3) % n]! - az;
        const t = clamp(((h.x - ax) * dx + (h.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = hypot(ax + dx * t - h.x, az + dz * t - h.z);
        if (d >= best) continue;
        best = d;
        qx = ax + dx * t;
        qz = az + dz * t;
      }
      const within = inside(pts, h.x, h.z);
      if (within && best >= h.r) {
        [this.lastX, this.lastZ] = [h.x, h.z];
        return held;
      }
      held = true;
      // Away from the line when inside, back over it when not.
      const f = (within ? 1 : -1) / (best || 1);
      const nx = (h.x - qx) * f;
      const nz = (h.z - qz) * f;
      // A little more than needed, or rounding would let it touch again.
      h.x = qx + nx * (h.r + 0.001);
      h.z = qz + nz * (h.r + 0.001);
      const out = h.vx * nx + h.vz * nz;
      if (out < 0) {
        h.vx -= nx * out;
        h.vz -= nz * out;
      }
    }
    // Between two pieces that come together there is no room for it any more: back to where there was, but never deeper in.
    if (hypot(h.x - this.lastX, h.z - this.lastZ) < 12 && this.room(h.x, h.z) < this.room(this.lastX, this.lastZ)) {
      // A hole that has grown in a narrow place drifts to where there is more room.
      let [x, z, room] = [this.lastX, this.lastZ, this.room(this.lastX, this.lastZ)];
      if (room < h.r) {
        for (let k = 0; k < 16; k++) {
          const [u, v] = [this.lastX + sin(k * 0.3927) * DRIFT, this.lastZ + cos(k * 0.3927) * DRIFT];
          const by = this.room(u, v);
          if (by > room) [x, z, room] = [u, v, by];
        }
      }
      [h.x, h.z] = [this.lastX, this.lastZ] = [x, z];
      h.vx = h.vz = 0;
    } else [this.lastX, this.lastZ] = [h.x, h.z];
    return true;
  }

  /** Metres to the line, below zero outside. */
  private room(x: number, z: number): number {
    return away(this.closed, x, z) * (inside(this.pts, x, z) ? 1 : -1);
  }
}

/** Land with measured heights. At the water it is like anywhere else. */
class RealLand extends Land {
  private readonly levels: Levels;

  constructor(private readonly city: RealPlan) {
    super(city);
    if (city.map.sheets) this.steepest = BANK;
    this.yards = (city.map.yards ?? []).map(([floor, ...pts]) => ({ floor: floor!, pts }));
    this.pave((city.map.strips ?? []).map(stripOf));
    this.levels = new Levels(city.offices, (x, z) => city.parts.here(x, z, x, z));
  }

  /** The ground as it was before anybody built an office. Quays and the roads along them are level. */
  private readonly bare = (x: number, z: number): number => {
    // The heights of a large city come down to the quays by themselves.
    const [from, over] = this.city.map.sheets ? [12, 12] : [24, 40];
    return this.measured(x, z) * clamp((this.offshore(x, z) - from) / over, 0, 1);
  };

  override rise(): number {
    return 0;
  }

  /** Between four measured places. Beyond the last ones it goes on as high as they are. */
  private measured(x: number, z: number): number {
    for (const [west, north, east, south, a, b] of this.city.map.levels ?? []) if (x >= west! && x <= east! && z >= north! && z <= south!) return a! + ((b! - a!) * (x - west!)) / (east! - west!);
    const { x: x0, z: z0, step, wide, heights, high = heights.length / wide } = this.city.map.land;
    const u = clamp((x - x0) / step, 0, wide - 1.001);
    const v = clamp((z - z0) / step, 0, high - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = this.city.map.sheets
      ? (a: number, b: number): number => this.city.parts.height(i + a + x0 / step, j + b + z0 / step, step) / 10
      : (a: number, b: number): number => heights[(j + b) * wide + i + a]! / 10;
    const n = at(0, 0) + (at(1, 0) - at(0, 0)) * (u - i);
    return n + (at(0, 1) + (at(1, 1) - at(0, 1)) * (u - i) - n) * (v - j);
  }

  override height(x: number, z: number): number {
    const y = super.height(x, z);
    return y < 0 ? y : this.levels.at(x, z, this.bare);
  }

  /** The run begins on a square, wherever that is. */
  override firm(x: number, z: number): boolean {
    return this.ground(x, z) >= 0 && this.steepness(x, z) < 0.06;
  }
}
