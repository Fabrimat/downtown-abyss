/**
 * Everything between four links: water first, then the railway, then the roads along water,
 * then streets, by splitting blocks until they have the size their district likes.
 */
import { Rng, hash, hash01 } from '../../core/rng';
import { found } from './civic';
import { dams } from './dam';
import { cycleStreets } from './cyclestreets';
import { BROAD, crosser } from './earth';
import { DOWNTOWN, M, OLDTOWN, QUAINT, RAIL_OFF, RURAL, TERMINAL as WHARF, type Link, type Macro, type Site } from './macro';
import { LANDING, STRAIGHT, type Jetty } from './ferries';
import { fairs } from './funfair';
import { pads } from './launch';
import { malls } from './mall';
import { grounds } from './stadium';
import { zoos } from './zoo';
import { odds } from './oddities';
import { Net, ROADS, ringLength, wheeled, type Block, type Line, type LineKind, type Node, type Side } from './net';
import { offices } from './offices';
import { assign } from './places';
import { GOODS, GOODS_HALF } from './goods';
import { HALF } from './profile';
import { CURVE, onward } from './rails';
import { LONG } from './rest';
import { along, area2, away, centroid, cross, curve, dist, flank, inside, join, lengthOf, offset, quarter, reversed, slice, type Pts } from './shape';
import { TURN, turning, WALK } from './streets';
import { dressUp } from './villages';
import { LOOP, TERMINAL, YARD_HALF, entrance, layout, straight, type Gate, type Kind } from './yards';

export const AREAS = ['water', 'suburbs', 'oldtown', 'park', 'downtown', 'harbour', 'industrial', 'village', 'fields', 'forest', 'meadow', 'shore', 'mountain', 'fishing', 'beach', 'food', 'camping', 'power', 'landfill', 'site', 'hospital', 'precinct', 'firestation', 'prison', 'school', 'sports', 'cemetery', 'airfield', 'walled', 'alpine', 'yule', 'dam', 'funfair', 'launch', 'mall', 'bureau', 'branch', 'wind', 'solar', 'stadium', 'zoo'] as const;
export type Area = (typeof AREAS)[number];

export const RAIL_WIDTH = 5.4;
const STREET = 3.6;
const LANE_HALF = 2.5;
export const AVENUE = 7;
/** Half of the ground that a motorway takes, with the slopes of its dam. */
export const DAM = 25;
/** Square metres of a block beside a motorway from which on it may be too deep for a town, and how many there are then for every metre of road. */
const EMPTY = 20000;
const DEEP = 50;
/** How far a ramp swings out, and how much it turns towards the motorway where it arrives. The first one that fits is taken. */
const SHAPES = [[1.1, 0], [0.8, 0], [0.8, 0.15], [0.8, 0.3], [0.6, 0.15], [0.6, 0.3], [0.45, 0.3], [0.45, 0.5]] as const;
/** Metres along a motorway from the road to where its ramps begin, and half of the width that one takes. */
const RAMP = 210;
const RAMP_HALF = 7;
/** So high has a mountain to rise above its foot for a tunnel to begin, and so long is the shortest one. */
const COVERED = 4;
const SHORTEST = 110;
/** Metres between the mouth of a tunnel and the next ramps, and to the next bridge. */
const MERGES = 90;
const APART = 70;
/** So far behind its mouth a road above lies on the mountain itself. */
const UNDER = 45;
/** How many of the fields with a motorway may have a service area, and metres from there to the next ramps, bridges and tunnels. */
const SERVICES = 0.7;
/** And how many of those are the large kind. */
const GRAND = 0.42;
const BEFORE = 125;
/** A ramp ends at a place where the motorway is divided already if it is as close as this. */
const MOUTH = 40;
/** Where a motorway ends, metres that it goes on after its last ramps. They only leave its asphalt there. */
const TAIL = 135;
/** Metres between the buffers at the end of a railway and the streets beyond. */
const BUFFERS = 36;
/** A train that waits for a station must not stand in a junction: so far apart they are. */
const QUEUE = 150;
/** The next road may be this far from the door of a station. If there is none a new one is made, up to so long. */
export const GATE = 40;
const APPROACH = 330;
/** From the door to the middle of the turning circle where such a road ends. */
const SQUARE = TURN + WALK + 6;

export interface Face {
  i: number;
  j: number;
  net: Net;
  /** What every block is, by its number. */
  area: Map<number, Area>;
  /** A round open place without streets or houses, kept free for something special. Not every face has one. */
  room: Room | null;
  bounds: [number, number, number, number];
  /** Attempts that found no way. For the checks. */
  failed: string[];
}

export interface Room {
  block: Block;
  x: number;
  z: number;
  /** Radius of the free circle. */
  r: number;
}

/** The lines of a link, shared by the faces on both sides. */
export interface Border {
  link: Link;
  nodes: Node[];
  lines: Line[];
}

interface Pattern {
  /** Blocks larger than this are split, in square metres. */
  size: number;
  /** No block is narrower than this. */
  narrow: number;
  /** How far a street may turn away from a right angle, as a slope. */
  skew: number;
  /** How much a street bends, as a share of its length. */
  bow: number;
  kind: LineKind;
  half: number;
}

const PATTERN: Record<Area, Pattern | null> = {
  water: null,
  shore: null,
  beach: null,
  mountain: null,
  // Blocks of these are picked when all streets are there, see places.ts.
  food: null,
  camping: null,
  // And of these, see civic.ts and villages.ts.
  power: null,
  wind: null,
  solar: null,
  landfill: null,
  site: null,
  hospital: null,
  precinct: null,
  firestation: null,
  prison: null,
  school: null,
  sports: null,
  cemetery: null,
  airfield: null,
  walled: null,
  alpine: null,
  yule: null,
  // And of these, see dam.ts, funfair.ts, launch.ts, mall.ts, stadium.ts and zoo.ts.
  dam: null,
  funfair: null,
  launch: null,
  mall: null,
  // And of these, see offices.ts.
  bureau: null,
  branch: null,
  stadium: null,
  zoo: null,
  downtown: { size: 6800, narrow: 44, skew: 0.02, bow: 0, kind: 'street', half: STREET },
  oldtown: { size: 3600, narrow: 30, skew: 0.35, bow: 0.09, kind: 'street', half: 3.4 },
  suburbs: { size: 7200, narrow: 42, skew: 0.16, bow: 0.12, kind: 'street', half: STREET },
  village: { size: 6400, narrow: 40, skew: 0.4, bow: 0.12, kind: 'lane', half: 3.2 },
  fishing: { size: 5200, narrow: 36, skew: 0.3, bow: 0.1, kind: 'lane', half: 3.2 },
  harbour: { size: 15000, narrow: 60, skew: 0.02, bow: 0, kind: 'street', half: STREET },
  industrial: { size: 14000, narrow: 60, skew: 0.03, bow: 0, kind: 'street', half: STREET },
  park: { size: 60000, narrow: 90, skew: 0.3, bow: 0.12, kind: 'lane', half: LANE_HALF },
  fields: { size: 26000, narrow: 80, skew: 0.12, bow: 0.04, kind: 'edge', half: 0 },
  meadow: { size: 42000, narrow: 100, skew: 0.3, bow: 0.1, kind: 'edge', half: 0 },
  forest: { size: 70000, narrow: 140, skew: 0.35, bow: 0.12, kind: 'edge', half: 0 },
};

/** Main streets, which divide a face into quarters. */
const QUARTER: Pattern = { size: 62000, narrow: 110, skew: 0.12, bow: 0.05, kind: 'street', half: STREET };
/** This part of the faces keeps a place free, of at least this radius. */
const ROOMS = 0.4;
const ROOMY = 24;
const COUNTRY: Pattern = { size: 190000, narrow: 170, skew: 0.2, bow: 0.08, kind: 'lane', half: LANE_HALF };

/** Sites up to this size are villages, and those this close to where their coast road begins fish. */
const VILLAGE = 0.42;
const FISHING = 420;

/** After so many attempts there are no quays and no roads along the water. */
const PLAIN = 4;
export const ATTEMPTS = 7;
/** How many ways to the door of a station are tried in one step. */
export const LOOKS = 4;

export class FaceBuilder {
  readonly net: Net;
  readonly area = new Map<number, Area>();
  readonly failed: string[] = [];
  private room: Room | null = null;
  private readonly rng: Rng;
  private readonly corner: Site;
  /** north, east, south, west */
  private readonly borders: readonly Border[];
  private readonly centre: [number, number];
  private urban = 0;
  /** Nodes on the links, and what they are for. */
  private readonly shared = new Map<Node, string>();
  /** Where railways meet or part. No street may end here. */
  private readonly points = new Set<Node>();
  /** Where the road up a mountain ends. */
  private summit: Node | null = null;
  /** The border at which a container terminal begins, and the line where a harbour ends. */
  private wharf = -1;
  private readonly docks = new Set<number>();
  private end: Line | null = null;
  /** Where the siding of the terminal ends, and on which side of it the containers stand. */
  private goods: { buffers: Node; side: -1 | 1 } | null = null;
  /** Roads that end where a ferry lands. */
  private readonly quays = new Set<Line>();
  /** Lines made here. */
  private readonly own = new Set<Line>();

  constructor(
    private readonly macro: Macro,
    readonly i: number,
    readonly j: number,
    ids: number,
    border: (i: number, j: number, south: boolean) => Border,
    /** How often this has gone wrong before. Every attempt is drawn anew, and with calmer lines. */
    private readonly attempt = 0,
    private readonly christmas = false,
  ) {
    this.net = new Net(ids);
    this.rng = new Rng(hash(macro.seed, i, j, 600 + attempt * 5000));
    this.corner = macro.site(i, j);
    this.borders = [border(i, j, false), border(i + 1, j, true), border(i, j + 1, false), border(i, j, true)];
    this.centre = macro.centre(i, j);
    for (const b of this.borders) b.nodes.forEach((n, k) => this.shared.set(n, b.link.slots[k - 1]?.what ?? 'site'));
    this.net.made = this.own;
  }

  /** Works in small steps, so that it can be spread over many frames. */
  *build(): Generator<undefined, Face> {
    const [north, east, south, west] = this.borders as [Border, Border, Border, Border];
    const ring: Side[] = [];
    for (const l of north.lines) ring.push({ line: l, ahead: true });
    for (const l of east.lines) ring.push({ line: l, ahead: true });
    for (let k = south.lines.length - 1; k >= 0; k--) ring.push({ line: south.lines[k]!, ahead: false });
    for (let k = west.lines.length - 1; k >= 0; k--) ring.push({ line: west.lines[k]!, ahead: false });
    const all = this.net.block(ring);
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let k = 0; k < all.pts.length; k += 2) {
      x0 = Math.min(x0, all.pts[k]!);
      x1 = Math.max(x1, all.pts[k]!);
      z0 = Math.min(z0, all.pts[k + 1]!);
      z1 = Math.max(z1, all.pts[k + 1]!);
    }
    this.urban = this.macro.density(this.centre[0], this.centre[1]);
    const wet = this.macro.wet(this.i, this.j);
    if (wet === 4) this.area.set(all.id, 'water');
    else {
      if (wet > 0) {
        yield;
        yield* this.coasts();
      }
      yield;
      const flow = this.macro.flow(this.i, this.j);
      if (flow.lake) this.lake();
      yield;
      this.rivers(flow.down);
      yield;
      if (!this.corner.sea) this.railways();
      yield;
      this.highways();
      yield;
      yield* this.streets();
      this.finish();
      this.services();
      yield;
      yield* this.gates();
      const dam = yield* dams(this.macro, this.i, this.j, this.net.blocks, this.area, new Set(this.net.blocks.filter((b) => this.docks.has(b.id))));
      yield* this.reserve();
      this.yard();
      // What is kept free, the dam, the ground of terminals and ferries, and where cars wait for one, stays what it is.
      const taken = new Set(this.net.blocks.filter((b) => b === this.room?.block || b === dam || this.docks.has(b.id) || b.ring.some((s) => this.quays.has(s.line))));
      // Every city has to have these, so they choose first.
      const office = yield* offices(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (office) taken.add(office);
      const fair = yield* fairs(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (fair) taken.add(fair);
      const pad = yield* pads(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (pad) taken.add(pad);
      yield;
      const mall = yield* malls(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (mall) taken.add(mall);
      const arena = yield* grounds(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (arena) taken.add(arena);
      const zoo = yield* zoos(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      if (zoo) taken.add(zoo);
      for (const b of yield* odds(this.macro, this.i, this.j, this.net.blocks, this.area, taken)) taken.add(b);
      yield;
      yield* assign(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      yield* found(this.macro, this.i, this.j, this.net.blocks, this.area, taken);
      dressUp(this.macro, this.net.blocks, this.area, taken, this.christmas);
      yield;
      cycleStreets([...new Set([...this.net.lines, ...this.borders.flatMap((b) => b.lines)])], this.area);
    }
    // The border of a plot has cut a ramp so close to the motorway that nobody could take it.
    if (this.net.lines.some((l) => l.kind === 'ramp' && [l.a, l.b].every((n) => n.lines.some((q) => q.kind === 'fast')))) this.failed.push('cut ramp');
    return { i: this.i, j: this.j, net: this.net, area: this.area, bounds: [x0, z0, x1, z1], room: this.room, failed: this.failed };
  }

  private slot(b: Border, what: string, n = 0): Node | null {
    for (let k = 0; k < b.link.slots.length; k++) if (b.link.slots[k]!.what === what && n-- === 0) return b.nodes[k + 1]!;
    return null;
  }

  /** Direction into this face, square to border k at a distance along it. */
  private inward(k: number, s: number): [number, number, number, number] {
    const [x, z, dx, dz] = along(this.borders[k]!.link.pts, s);
    return k < 2 ? [x, z, -dz, dx] : [x, z, dz, -dx];
  }

  /** Bends a line at random, but not at its ends, and never by much. */
  private wander(p: Pts, by: number, layer: number, wave = 130): Pts {
    const total = lengthOf(p);
    by *= Math.max(0, 1 - 0.22 * this.attempt);
    layer += this.attempt * 5000;
    const n = Math.max(3, Math.round(total / wave));
    const push: number[] = [0];
    for (let k = 1; k < n; k++) push.push((hash01(this.macro.seed, this.i * 64 + k, this.j, layer) * 2 - 1) * by);
    push.push(0);
    const out: Pts = [p[0]!, p[1]!];
    const steps = Math.ceil(total / 9);
    for (let k = 1; k < steps; k++) {
      const s = (total * k) / steps;
      const [x, z, dx, dz] = along(p, s);
      const u = (n * k) / steps;
      const a = Math.floor(u);
      const f = u - a;
      const g = f * f * (3 - 2 * f);
      // Still and straight near the ends, so that both faces agree on the direction.
      const calm = Math.min(1, s / 70, (total - s) / 70);
      const o = (push[a]! * (1 - g) + push[a + 1]! * g) * calm;
      out.push(x - dz * o, z + dx * o);
    }
    out.push(p[p.length - 2]!, p[p.length - 1]!);
    return out;
  }

  private *coasts(): Generator<undefined> {
    const at: number[] = [];
    for (let k = 0; k < 4; k++) if (this.borders[k]!.link.coast >= 0) at.push(k);
    const pairs: [number, number][] = at.length === 2 ? [[at[0]!, at[1]!]] : hash(this.macro.seed, this.i, this.j, 610) % 2 ? [[0, 1], [2, 3]] : [[1, 2], [3, 0]];
    for (const k of at) {
      yield* this.macro.foresee(this.borders[k]!.link);
      this.ferry(k);
      yield;
    }
    const wet: (() => void)[] = [];
    const shores: (() => void)[] = [];
    for (const [n, [p, q]] of pairs.entries()) {
      const from = this.slot(this.borders[p]!, 'coast')!;
      const to = this.slot(this.borders[q]!, 'coast')!;
      const a = this.inward(p, this.borders[p]!.link.coast);
      const b = this.inward(q, this.borders[q]!.link.coast);
      const seaRight = this.seaOnRight(p);
      // As it should be, or simpler if there is no room for that.
      const wide = this.net.blocks.find((c) => Net.has(c, from) && Net.has(c, to))!;
      const fits = (l: Pts): boolean => !this.net.meet(wide, slice(l, 1, lengthOf(l) - 1), 0);
      let quay = this.attempt < PLAIN ? 300 : 0;
      let [base, path] = yield* this.coastline(p, q, a, b, seaRight ? 1 : -1, 620 + n, quay);
      yield;
      if (!fits(path)) {
        yield;
        [base, path] = yield* this.coastline(p, q, a, b, seaRight ? 1 : -1, 620 + n, (quay = 0));
      }
      if (!fits(path)) base = path = curve(a[0], a[1], a[2], a[3], b[0], b[1], -b[2], -b[3], 0.8);
      yield;
      const made = this.net.draw(path, from, to, 'shore', 0);
      if (!made) {
        this.failed.push(`coast: ${this.net.why}`);
        continue;
      }
      for (const l of made) l.open = false;
      shores.push(() => {
        // The road along the coast.
        const s0 = this.slot(this.borders[p]!, 'bank');
        const s1 = this.slot(this.borders[q]!, 'bank');
        const large = quay > 0 ? [p, q].find((k) => this.large(k)) : undefined;
        if (large !== undefined) this.landside(large, large === p ? base : reversed(base), seaRight === (large === p) ? -40 : 40, large === p ? q : p);
        else if (s0 && s1 && this.attempt < PLAIN) this.along(base, seaRight ? -40 : 40, s0, s1, 'street');
        // The harbour ends where its quay does.
        if (quay > 0) for (const [k, e] of [[p, a], [q, b]] as const) if (this.borders[k]!.link.port) {
          const end = this.close(e, (k === large ? WHARF.quay : quay) - 3, k === large ? WHARF.deep + 20 : 70);
          if (k === large) this.end = end;
        }
        if (large !== undefined) this.wharf = large;
        if (quay > 0) for (const [k, e] of [[p, a], [q, b]] as const) this.landing(k, e);
      });
      for (const l of made) wet.push(() => this.area.set((seaRight ? l.right! : l.left!).id, 'water'));
      yield;
    }
    for (const f of wet) f();
    for (const f of shores) {
      f();
      yield;
    }
  }

  /** Does a container terminal begin at border k and lie in this face? */
  private large(k: number): boolean {
    return (k === 0 || k === 3) && this.borders[k]!.link.large;
  }

  /** The ferry pier at border k, if it lies in this face. */
  private ferry(k: number): Jetty | null {
    const { link } = this.borders[k]!;
    const p = this.macro.pier(link);
    // The face of site a lies on side 1 of a link to the east, and on side -1 of one to the south.
    const own = k === 0 || k === 3;
    return p?.side === (own !== link.south ? 1 : -1) ? p.jetty : null;
  }

  /**
   * The road to a ferry, from the one along the coast. It ends in a turning circle on the pier, and from there to the
   * edge the cars wait. `e` is the coast at border k. A landing outside of a harbour also gets a quay of its own here.
   */
  private landing(k: number, e: readonly number[]): void {
    const jetty = this.ferry(k);
    if (!jetty) return;
    const { net } = this;
    const { mid, wide, stop } = jetty;
    const at = this.ground(k);
    if (jetty === LANDING && !this.close(e, STRAIGHT - 6, 70)) return void this.failed.push(`landing: ${net.why}`);
    const [sx, sz] = at(mid, 40);
    const [ex, ez] = at(mid + wide / 2, -stop);
    const node = (kind: LineKind, x: number, z: number, keep: number): Node | null => {
      const l = net.lines.find((c) => c.kind === kind && away(c.pts, x, z) < 1);
      if (!l) return null;
      let s = 0;
      let best = Infinity;
      for (let t = 0; t <= l.length; t += 0.5) {
        const [px, pz] = along(l.pts, t);
        const d = dist(px, pz, x, z);
        if (d >= best) continue;
        best = d;
        s = t;
      }
      return s < keep || s > l.length - keep ? null : net.insert(l, s);
    };
    const start = node('street', sx, sz, 20);
    const end = start && node('shore', ex, ez, 2);
    const [tx, tz] = at(mid, -stop);
    const made = end && net.draw([start.x, start.z, tx, tz, end.x, end.z], start, end, 'street', STREET, 1, undefined, 1);
    if (!made || made.length !== 1 || !this.shorten(made[0]!, end, wide / 2)) return void this.failed.push(`ferry: ${net.why}`);
    const [road] = made as [Line];
    road.open = false;
    this.quays.add(road);
    // In a town the harbour is one already. A terminal may also lie at a small place, see classify.
    if (jetty !== LANDING && this.macro.density(sx, sz) > 0.4) return;
    for (const [o, v] of [[mid - 12, 20], [mid + 12, 20], [mid, -stop - 30]] as const) {
      const [x, z] = at(o, v);
      const b = net.blocks.find((c) => inside(c.pts, x, z));
      if (!b) continue;
      this.area.set(b.id, 'harbour');
      this.docks.add(b.id);
    }
  }

  /** A place on the shore at border k: metres along the quay, and from there inland. The last two are the directions of both. */
  private ground(k: number): (o: number, v: number) => [number, number, number, number, number, number] {
    const { link } = this.borders[k]!;
    const [x, z, dx, dz] = this.inward(k, link.coast);
    const [, , fx, fz] = along(link.pts, link.coast);
    const [ex, ez] = link.a.sea ? [-fx, -fz] : [fx, fz];
    return (o, v) => [x + dx * o - ex * v, z + dz * o - ez * v, dx, dz, -ex, -ez];
  }

  /** The road along the land side of a terminal, and from its end along the coast to the next border. `base` is the coast from border k on. */
  private landside(k: number, base: Pts, by: number, other: number): void {
    const from = this.slot(this.borders[k]!, 'gate')!;
    const to = this.slot(this.borders[other]!, 'bank')!;
    const at = this.ground(k);
    const { quay, deep } = WHARF;
    const { link } = this.borders[k]!;
    const [gx, gz, hx, hz] = this.inward(k, link.coast - deep);
    const [bx, bz] = at(110, deep);
    const [cx, cz, dx, dz] = at(quay + 14, deep);
    // The link may bend on its way to the coast.
    let path = join(curve(gx, gz, hx, hz, bx, bz, dx, dz, 0.9), [bx, bz, cx, cz]);
    const total = lengthOf(base);
    const s = quay + 14 + deep * 1.3;
    if (s < total - 90) {
      // Back to the coast in a long bend, and on beside it.
      const rest = offset(slice(base, s, total), by);
      const [ex, ez, fx, fz] = along(rest, 0);
      path = join(join(path, curve(cx, cz, dx, dz, ex, ez, fx, fz, 1)), rest.slice(0, -4));
      path.push(to.x, to.z);
    } else {
      const far = this.borders[other]!.link;
      const [ex, ez, fx, fz] = this.inward(other, far.coast + (far.a.sea ? 40 : -40));
      path = join(path, curve(cx, cz, dx, dz, ex, ez, -fx, -fz, 1));
    }
    const made = this.net.draw(path, from, to, 'street', STREET);
    if (!made) this.failed.push(`land side: ${this.net.why}`);
  }

  /** The siding of the terminal, from the junction of the railways to its buffers beside the containers. */
  private siding(k: number, hub: Node): void {
    const at = this.ground(k);
    const { quay, deep, siding, rail } = WHARF;
    const { ux, uz } = this.corner;
    const [dx, dz] = k === 0 ? [ux, uz] : [-uz, ux];
    const [ax, az, ox, oz, ix, iz] = at(rail, siding + CURVE);
    const [bx, bz] = at(rail + CURVE, siding);
    const [cx, cz] = at(rail, siding);
    const [ex, ez] = at(quay + 10, siding);
    // Straight on as far as the curves from the other railways reach, or their rails would not meet its own.
    const [sx, sz] = [hub.x + dx * (CURVE + 6), hub.z + dz * (CURVE + 6)];
    const bend = join([hub.x, hub.z, sx, sz], curve(sx, sz, dx, dz, ax, az, -ix, -iz, 1, 6));
    const path = join(join(bend, quarter(ax, az, bx, bz, cx, cz, 16)), [bx, bz, bx + ox * 100, bz + oz * 100, ex, ez]);
    const made = this.net.draw(path, hub, null, 'rail', RAIL_WIDTH, 1, (l) => l === this.end);
    const last = made?.[made.length - 1];
    if (!last || deep < siding || !this.end || !(last.b.lines.includes(this.end) || last.b === this.end.a || last.b === this.end.b)) return void this.failed.push(`siding: ${this.net.why}`);
    if (!this.shorten(last, last.b, BUFFERS)) this.failed.push('siding buffers');
    for (const l of made) l.open = false;
    this.goods = { buffers: last.b, side: oz * ix - ox * iz > 0 ? 1 : -1 };
    // All of it belongs to the terminal, and no street divides it.
    for (const v of [siding - 60, siding + 40]) {
      const [x, z] = at(quay * 0.6, v);
      const b = this.net.blocks.find((c) => inside(c.pts, x, z));
      if (!b) continue;
      this.area.set(b.id, 'harbour');
      this.docks.add(b.id);
    }
  }

  /** The last part of the siding is a goods yard. It is laid after everything else, so that nothing else gets another number because of it. */
  private yard(): void {
    if (!this.goods) return;
    const { buffers, side } = this.goods;
    const l = buffers.lines.find((q) => q.kind === 'rail')!;
    if (!this.lay(l, l.length - GOODS, GOODS, 'goods', 1, side)) this.failed.push('goods yard');
  }

  /** Divides the land behind the shore, `s` metres along the quay that begins at `e`, up to the road behind it. */
  private close(e: readonly number[], s: number, deep: number): Line | null {
    const x = e[0]! + e[2]! * s;
    const z = e[1]! + e[3]! * s;
    const l = this.net.lines.find((c) => c.kind === 'shore' && away(c.pts, x, z) < 0.5);
    if (!l) return null;
    let at = 0;
    let best = Infinity;
    for (let k = 0; k < l.length; k++) {
      const [px, pz] = along(l.pts, k);
      const d = dist(px, pz, x, z);
      if (d >= best) continue;
      best = d;
      at = k;
    }
    if (at < 12 || at > l.length - 12) return null;
    const land = this.area.get(l.right?.id ?? -1) === 'water' ? l.left : l.right;
    if (!land) return null;
    for (const f of [1, -1]) {
      const [nx, nz] = [-e[3]! * f, e[2]! * f];
      if (!inside(land.pts, x + nx * 6, z + nz * 6)) continue;
      const hit = this.net.meet(land, [x + nx * 2, z + nz * 2, x + nx * deep, z + nz * deep], 0);
      if (!hit || !ROADS[hit.side.line.kind] || !hit.side.line.open || Math.min(hit.s, hit.side.line.length - hit.s) < 20) return null;
      const from = this.net.insert(l, at);
      const to = this.net.insert(hit.side.line, hit.s);
      return this.net.split(land, from, to, [from.x, from.z, to.x, to.z], 'edge', 0)[0];
    }
    return null;
  }

  /** Looking into the face along the coast from border k: is the sea on the right? */
  private seaOnRight(k: number): boolean {
    // Borders 0 and 1 run with the face on their right, 2 and 3 with the face on their left.
    const l = this.borders[k]!.link;
    return k < 2 ? l.a.sea : l.b.sea;
  }

  /** The coast from border to border: without and with its quays. `sea` is 1 with the sea on the right. */
  private *coastline(p: number, q: number, a: number[], b: number[], sea: number, layer: number, quay: number): Generator<undefined, [Pts, Pts]> {
    const first = this.borders[p]!.link.port && quay > 0;
    const last = this.borders[q]!.link.port && quay > 0;
    const alone = (k: number): boolean => quay > 0 && this.ferry(k) === LANDING;
    const long = (k: number): number => (this.large(k) ? WHARF.quay : alone(k) ? STRAIGHT : quay);
    const s: Pts = first || alone(p) ? [a[0]!, a[1]!, a[0]! + a[2]! * long(p), a[1]! + a[3]! * long(p)] : [a[0]!, a[1]!];
    const e: Pts = last || alone(q) ? [b[0]! + b[2]! * long(q), b[1]! + b[3]! * long(q), b[0]!, b[1]!] : [b[0]!, b[1]!];
    const n = s.length;
    // Bays and headlands first. The road follows those, the water also has smaller ones.
    const bays = this.wander(curve(s[n - 2]!, s[n - 1]!, a[2]!, a[3]!, e[0]!, e[1]!, -b[2]!, -b[3]!, 1), 52, layer, 210);
    yield;
    const mid = this.wander(bays, 9, layer + 5, 34);
    const base = join(join(s, bays), e);
    // Two piers on every stretch of quay, and one at a landing.
    const piers = (l: Pts, all: readonly number[], wide: number, far: number): Pts => {
      const [x, z] = l as [number, number];
      const d = dist(x, z, l[2]!, l[3]!);
      const ux = (l[2]! - x) / d;
      const uz = (l[3]! - z) / d;
      const out: Pts = [x, z];
      for (const t of all) {
        for (const [u, v] of [[t, 0], [t, far], [t + wide, far], [t + wide, 0]] as const) out.push(x + ux * u - uz * v * sea, z + uz * u + ux * v * sea);
      }
      out.push(l[2]!, l[3]!);
      return out;
    };
    // Large ships lie at the quay itself.
    const { mid: m, wide, out: far } = LANDING;
    const one = alone(p) ? piers(s, [m - wide / 2], wide, far) : first && !this.large(p) ? piers(s, [46, 176], 54, 96) : s;
    const two = alone(q) ? piers(e, [STRAIGHT - m - wide / 2], wide, far) : last && !this.large(q) ? piers(e, [70, 200], 54, 96) : e;
    return [base, join(join(one, mid), two)];
  }

  /** A road beside something, from node to node. */
  private along(path: Pts, by: number, from: Node, to: Node, kind: LineKind): boolean {
    const o = offset(path, by);
    const n = o.length;
    // The ends belong to the links.
    const p = [from.x, from.z, ...o.slice(4, n - 4), to.x, to.z];
    const made = this.net.draw(p, from, to, kind, kind === 'route' ? HALF.route : STREET);
    if (!made) this.failed.push(`along: ${this.net.why}`);
    else if (kind === 'route') for (const l of made) l.profile = 'route';
    return !!made;
  }

  private lake(): void {
    const [x, z] = this.centre;
    const r01 = (k: number): number => hash01(this.macro.seed, this.i, this.j, 630 + k);
    // A road from west to east through the middle. Where the lake lies it is taken out again.
    const free = (b: Border): Node | null => {
      let best: Node | null = null;
      let gap = Infinity;
      b.link.slots.forEach((s, k) => {
        const d = Math.abs(s.s / b.link.length - 0.5);
        if (s.what === 'street' && d < gap) {
          gap = d;
          best = b.nodes[k + 1]!;
        }
      });
      return best;
    };
    const w = free(this.borders[3]!);
    const e = free(this.borders[1]!);
    if (!w || !e) return void this.failed.push('lake ends');
    const size = M * (1 - 0.1 * this.attempt);
    const rx = size * (0.17 + 0.07 * r01(0));
    const rz = size * (0.13 + 0.07 * r01(1));
    const { ux, uz } = this.corner;
    const put = (a: number, b: number): [number, number] => [x + ux * a - uz * b, z + uz * a + ux * b];
    const p = put(-rx, 0);
    const q = put(rx, 0);
    const west = this.inward(3, this.sAt(this.borders[3]!, w));
    const east = this.inward(1, this.sAt(this.borders[1]!, e));
    const road = join(join(curve(w.x, w.z, west[2], west[3], p[0], p[1], ux, uz, 0.9), [p[0], p[1], q[0], q[1]]), curve(q[0], q[1], ux, uz, e.x, e.z, -east[2], -east[3], 0.9));
    const made = this.net.draw(road, w, e, 'lane', LANE_HALF);
    if (!made || made.length !== 1) return void this.failed.push('lake road');
    const a = this.net.insert(made[0]!, lengthOf(curve(w.x, w.z, west[2], west[3], p[0], p[1], ux, uz, 0.9)));
    const mid = a.lines.find((l) => l.a === a)!;
    const b = this.net.insert(mid, dist(p[0], p[1], q[0], q[1]));
    mid.kind = 'open';
    mid.half = 0;
    for (const side of [-1, 1]) {
      const c0 = put(-rx * (0.35 + 0.3 * r01(2)), rz * side);
      const c1 = put(rx * (0.35 + 0.3 * r01(3)), rz * side * (0.7 + 0.5 * r01(4)));
      // Out at a right angle, along, and back.
      const arc = join(
        join(curve(a.x, a.z, -uz * side, ux * side, c0[0], c0[1], ux, uz, 1.1), curve(c0[0], c0[1], ux, uz, c1[0], c1[1], ux, uz, 1)),
        curve(c1[0], c1[1], ux, uz, b.x, b.z, uz * side, -ux * side, 1.1),
      );
      const shore = this.net.draw(this.wander(arc, 16, 640 + side), a, b, 'shore', 0);
      if (!shore) {
        this.failed.push('lake shore');
        continue;
      }
      for (const l of shore) l.open = false;
      const wet = side < 0 ? mid.left : mid.right;
      this.area.set(wet!.id, 'water');
    }
  }

  private sAt(b: Border, n: Node): number {
    const k = b.nodes.indexOf(n);
    return b.link.slots[k - 1]!.s;
  }

  private rivers(down: number): void {
    // Which borders does water cross, and which way?
    const into: number[] = [];
    let out = -1;
    // Directions 0 east, 1 south, 2 west, 3 north are borders 1, 2, 3, 0.
    const border = [1, 2, 3, 0] as const;
    for (let d = 0; d < 4; d++) {
      const l = this.borders[border[d]!]!.link;
      if (l.river < 0) continue;
      // Forward is east or south, which leaves this face over its east and south borders.
      const leaves = border[d] === 1 || border[d] === 2 ? l.forward : !l.forward;
      if (leaves) out = border[d]!;
      else into.push(border[d]!);
    }
    if (down < 0 && out >= 0) out = -1;
    if (into.length === 0 && out < 0) return;
    const [cx, cz] = this.centre;
    const drawRiver = (path: Pts, from: Node, to: Node | null, width: number): Line[] | null => {
      const made = this.net.draw(path, from, to, 'river', width / 2, 1, (l) => l.kind === 'shore' || l.kind === 'river');
      if (!made) this.failed.push(`river: ${this.net.why}`);
      return made;
    };
    const roads = (path: Pts, p: number, q: number, width: number): void => {
      // The neighbours count on a way for cycles, so it is there however often this has gone wrong.
      const route = this.macro.route(this.i, this.j);
      if (!route && (this.urban < RURAL || this.attempt >= PLAIN)) return;
      const by = width / 2 + 17;
      for (const side of route ? [this.macro.bank] : [-1, 1]) {
        // The bank slots of a link lie before and after its river.
        const pick = (k: number, entering: boolean): Node => {
          const right = entering === k < 2;
          return this.slot(this.borders[k]!, 'bank', (side > 0) === right ? 0 : 1)!;
        };
        this.along(path, by * side, pick(p, true), pick(q, false), route ? 'route' : 'street');
      }
    };
    // Main course: from the widest inflow to the outflow. A spring starts at the middle.
    into.sort((a, b) => this.borders[b]!.link.width - this.borders[a]!.link.width || a - b);
    const main = into[0];
    let course: Pts = [];
    if (out >= 0) {
      const o = this.borders[out]!;
      const t = this.inward(out, o.link.river);
      const to = this.slot(o, 'river')!;
      if (main !== undefined) {
        const f = this.borders[main]!;
        const s = this.inward(main, f.link.river);
        const path = this.wander(curve(s[0], s[1], s[2], s[3], t[0], t[1], -t[2], -t[3], 1.1), 26, 650);
        course = path;
        if (drawRiver(path, this.slot(f, 'river')!, to, o.link.width)) roads(path, main, out, o.link.width);
      } else {
        // The spring: a pond at the end of a brook that comes from the border opposite.
        const from = this.borders[(out + 2) % 4]!;
        const k = from.link.slots.findIndex((q) => q.what === 'street' && q.s > from.link.length * 0.4);
        if (k < 0) return void this.failed.push('spring');
        const s = this.inward((out + 2) % 4, from.link.slots[k]!.s);
        const path = this.wander(curve(s[0], s[1], s[2], s[3], t[0], t[1], -t[2], -t[3], 1.1), 26, 650);
        const made = this.net.draw(path, from.nodes[k + 1]!, to, 'river', o.link.width / 2, 1, () => false);
        if (!made) return void this.failed.push('spring');
        // Upstream of the middle it is only a hedge.
        const l = made[0]!;
        const n = this.net.insert(l, l.length * 0.4);
        const dry = n.lines.find((q) => q.b === n)!;
        dry.kind = 'edge';
        dry.half = 0;
      }
    }
    for (const k of into) {
      if (out >= 0 && k === main) continue;
      const b = this.borders[k]!;
      const s = this.inward(k, b.link.river);
      // Towards the sea, the lake or the main course, and on until it is met.
      let tx = cx;
      let tz = cz;
      if (this.macro.wet(this.i, this.j) > 0) {
        let n = 0;
        tx = 0;
        tz = 0;
        for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
          const q = this.macro.site(this.i + a, this.j + c);
          if (!q.sea) continue;
          tx += q.x;
          tz += q.z;
          n++;
        }
        tx /= n;
        tz /= n;
      } else if (out >= 0) {
        // Meet the main course a little downstream of its middle, and go on until it is met.
        const t = along(course, lengthOf(course) * 0.56);
        const e = dist(s[0], s[1], t[0], t[1]);
        tx = t[0] + ((t[0] - s[0]) / e) * 60;
        tz = t[1] + ((t[1] - s[1]) / e) * 60;
      }
      const d = dist(s[0], s[1], tx, tz);
      const path = this.wander(curve(s[0], s[1], s[2], s[3], tx, tz, (tx - s[0]) / d, (tz - s[1]) / d, 1), 20, 655 + k);
      drawRiver(path, this.slot(b, 'river')!, null, b.link.width);
    }
  }

  /**
   * Motorways and expressways, from one border to another. They lie on a dam of earth and pass over whatever crosses
   * them, so roads, tracks and water go on below. Only ramps join them, and only beside a road between two places.
   */
  private highways(): void {
    for (const { rank, from, to } of this.macro.highways.passes(this.i, this.j)) {
      const [p, q] = [this.borders[from]!, this.borders[to]!];
      if (!p.link.fast || !q.link.fast) continue;
      const path = this.macro.course(this.i, this.j, from, to)!;
      const made = this.net.draw(path, this.slot(p, 'fast')!, this.slot(q, 'fast')!, 'fast', DAM);
      if (!made) {
        this.failed.push(`${rank}: ${this.net.why}`);
        continue;
      }
      for (const l of made) l.fast = rank;
      const [here, there] = [this.ramps(path, p, true), this.ramps(path, q, false)];
      // Its ramps are on the same side of the last road, or in its tail on the other side of the field.
      const total = lengthOf(path);
      const at = Math.min(RAMP, total * 0.42);
      // Where a motorway ends nobody can do without them.
      for (const [e, own, other] of [[p, here, there], [q, there, here]] as const) if (e.link.fast!.ends && (e.link.fast!.joined ? own : other) < 2) this.failed.push('no ramp');
      if (p.link.fast.ends) this.stop(rank, this.slot(p, 'fast')!, along(path, p.link.fast.joined ? at - TAIL : total - at - TAIL));
      if (q.link.fast.ends) this.stop(rank, this.slot(q, 'fast')!, along(path, q.link.fast.joined ? total - at + TAIL : at + TAIL));
    }
    this.tunnels();
    // Nothing else ever joins them on their way.
    for (const l of this.own) if (l.kind === 'fast' || l.kind === 'ramp') l.open = false;
  }

  /** Where a motorway comes to a mountain it goes through below. Not close to its ramps or to anything that it passes over. */
  private tunnels(): void {
    const m = this.macro.massif(this.i, this.j);
    if (!m) return;
    const start = this.net.lines.find((l) => l.kind === 'fast' && [l.a, l.b].some((n) => this.shared.has(n)));
    if (!start) return;
    // All of it, from one border or its end to the other.
    const way: Line[] = [start];
    for (let n = this.shared.has(start.a) ? start.b : start.a, l: Line | undefined = start; l; ) {
      const last: Line = l;
      l = n.lines.find((q) => q !== last && q.kind === 'fast' && q.fast === last.fast);
      if (!l || way.includes(l)) break;
      way.push(l);
      n = l.a === n ? l.b : l.a;
    }
    // Metres from the start to where it comes under the mountain and out again.
    let [from, to, s] = [Infinity, -Infinity, 0];
    const lay: { l: Line; s: number; ahead: boolean }[] = [];
    let n = this.shared.has(start.a) ? start.a : start.b;
    for (const l of way) {
      const ahead = l.a === n;
      lay.push({ l, s, ahead });
      for (let d = 0; d < l.length; d += 4) {
        const [x, z] = along(l.pts, ahead ? d : l.length - d);
        if (m.h * flank(dist(x, z, m.x, m.z) / m.r) < COVERED) continue;
        from = Math.min(from, s + d);
        to = Math.max(to, s + d);
      }
      s += l.length;
      n = ahead ? l.b : l.a;
    }
    // It begins further in where a ramp or a bridge is in the way, and a road above needs enough earth below it.
    const mid = (from + to) / 2;
    const taken: [number, number][] = [];
    for (const { l, s, ahead } of lay) {
      if (l.last) return;
      const [p, q] = ahead ? [l.a, l.b] : [l.b, l.a];
      for (const [k, at] of [[p, s], [q, s + l.length]] as const) {
        const solid = k.lines.some((r) => r.kind === 'ramp') ? MERGES : k.lines.some((r) => r.kind === 'fast' && r.fast !== l.fast) ? APART : 0;
        if (solid > 0) taken.push(at < mid ? [-Infinity, at + solid] : [at - solid, Infinity]);
        else if (crosser(k, l.fast)) taken.push(at < mid ? [at - UNDER, at + APART] : [at - APART, at + UNDER]);
      }
    }
    for (let again = true; again; ) {
      again = false;
      for (const [u, v] of taken) {
        if (v < Infinity && from > u && from < v) [from, again] = [v, true];
        if (u > -Infinity && to > u && to < v) [to, again] = [u, true];
      }
    }
    if (to - from < SHORTEST) return;
    const places = [from, to].map((at) => {
      const { l, s, ahead } = lay.filter((q) => q.s <= at).pop()!;
      return along(l.pts, ahead ? at - s : l.length - at + s);
    });
    const [first, last] = places.map(([x, z]) => {
      const all = this.net.lines.filter((q) => q.kind === 'fast' && q.fast === start.fast);
      const l = all.reduce((u, q) => (away(q.pts, x!, z!) < away(u.pts, x!, z!) ? q : u));
      return this.net.insert(l, Math.min(Math.max(nearest(l, x!, z!), 2), l.length - 2));
    }) as [Node, Node];
    // Which way in? The one that leads to the other mouth without the border.
    for (const l of first.lines.filter((q) => q.kind === 'fast')) {
      const part: Line[] = [];
      let on: Line | undefined = l;
      for (let k = first; on; ) {
        part.push(on);
        k = on.a === k ? on.b : on.a;
        if (k === last) {
          for (const q of part) {
            q.tunnel = true;
            q.half = 0;
          }
          return;
        }
        const before: Line = on;
        on = k.lines.find((q) => q !== before && q.kind === 'fast' && q.fast === before.fast && !part.includes(q));
      }
    }
  }

  /** Every now and then a motorway has a service area, where there is room on both sides of it. */
  private services(): void {
    if (hash01(this.macro.seed, this.i, this.j, 852) > SERVICES) return;
    const m = this.macro.massif(this.i, this.j);
    const others = this.net.lines.filter((l) => l.kind !== 'fast');
    for (const l of this.net.lines.filter((q) => q.fast === 'motorway' && !q.last && !q.tunnel)) {
      for (let mid = LONG / 2 + BEFORE; mid <= l.length - LONG / 2 - BEFORE; mid += 24) {
        let free = true;
        for (let s = mid - LONG / 2; s <= mid + LONG / 2 && free; s += 10) {
          const [x, z] = along(l.pts, s);
          free = !(m && dist(x, z, m.x, m.z) < m.r + BROAD) && others.every((q) => away(q.pts, x, z) > BROAD + 6 + q.half);
        }
        if (!free) continue;
        this.net.insert(l, mid + LONG / 2);
        const n = this.net.insert(l, mid - LONG / 2);
        const piece = n.lines.find((q) => q.a === n)!;
        piece.service = true;
        if (hash01(this.macro.seed, this.i, this.j, 853) < GRAND) piece.grand = true;
        piece.half = BROAD + 4;
        return;
      }
    }
  }

  /** Ends a motorway at a place, and gives up what lies between there and the border. */
  private stop(rank: Line['fast'], from: Node, [x, z]: readonly number[]): void {
    const all = this.net.lines.filter((l) => l.kind === 'fast' && l.fast === rank);
    const l = all.reduce((u, q) => (away(q.pts, x!, z!) < away(u.pts, x!, z!) ? q : u));
    const s = nearest(l, x!, z!);
    const end = s < 12 ? l.a : s > l.length - 12 ? l.b : this.net.insert(l, s);
    for (let n = from; n !== end; ) {
      const q = n.lines.find((k) => k.kind === 'fast' && k.fast === rank);
      if (!q) return void this.failed.push('stop');
      q.kind = 'edge';
      q.half = 0;
      delete q.fast;
      n = q.a === n ? q.b : q.a;
    }
    // From here back to its ramps.
    for (let n = end; !n.lines.some((k) => k.kind === 'ramp'); ) {
      const q = n.lines.find((k) => k.kind === 'fast' && k.fast === rank && !k.last);
      if (!q || !this.own.has(q)) return void this.failed.push('stop');
      q.last = true;
      n = q.a === n ? q.b : q.a;
    }
  }

  /** Can a ramp lie here? It is too low to go over a track, water or another road, and meets the motorway only where it ends. */
  private passable(ramp: Pts): boolean {
    const most = slice(ramp, 0, lengthOf(ramp) - 14);
    return !this.net.lines.some((l) => {
      if (l.kind === 'link' || l.kind === 'edge' || l.kind === 'open') return false;
      const p = l.kind === 'fast' || l.kind === 'ramp' ? most : ramp;
      for (let m = 2; m < p.length; m += 2) if (crossed(l.pts, p[m - 2]!, p[m - 1]!, p[m]!, p[m + 1]!)) return true;
      return false;
    });
  }

  /** The two ramps between a road at the border and the motorway, one on either side of it. */
  private ramps(path: Pts, b: Border, first: boolean): number {
    if (!b.link.fast!.joined) return 0;
    let made = 0;
    const total = lengthOf(path);
    // Not at the border of the field, where the motorway only comes in.
    const inner = (n: Node): boolean => !this.shared.has(n);
    for (const n of [0, 1]) {
      const slot = this.slot(b, 'ramp', n)!;
      const k = this.borders.indexOf(b);
      const [x, z, ix, iz] = this.inward(k, b.link.slots.find((s, m) => s.what === 'ramp' && b.nodes[m + 1] === slot)!.s);
      // Away from the road first, then along the motorway until it gets there. Where a border crosses that close by, right there.
      const at = Math.min(RAMP, total * 0.42);
      const [mx, mz, dx, dz] = along(path, first ? at : total - at);
      const near = this.net.lines.filter((l) => l.kind === 'fast').reduce((u, l) => (away(l.pts, mx, mz) < away(u.pts, mx, mz) ? l : u));
      const s = nearest(near, mx, mz);
      const there = s < MOUTH && inner(near.a) ? near.a : s > near.length - MOUTH && inner(near.b) ? near.b : null;
      const [px, pz] = there ? [there.x, there.z] : [mx, mz];
      const f = first ? 1 : -1;
      // Which side it comes from. If the motorway bends that way, the ramp has to turn towards it to arrive only once.
      const side = Math.sign((x - px) * -dz + (z - pz) * dx) || 1;
      const ramp = SHAPES.map(([pull, turn]) => {
        const [ex, ez] = [dx * f + dz * side * turn, dz * f - dx * side * turn];
        const e = Math.sqrt(ex * ex + ez * ez);
        return curve(x, z, ix, iz, px, pz, ex / e, ez / e, pull);
      }).find((c) => this.passable(c));
      if (!ramp) continue;
      const end = there ?? this.net.insert(near, s);
      if (this.net.draw(ramp, slot, end, 'ramp', RAMP_HALF)) made++;
      else this.failed.push(`ramp: ${this.net.why}`);
    }
    return made;
  }

  private railways(): void {
    const { macro, i, j } = this;
    const [north, east, south, west] = this.borders as [Border, Border, Border, Border];
    const w = macro.link(i - 1, j, false);
    const n = macro.link(i, j - 1, true);
    // A railway that comes over the road only to end here ends before the road.
    const single = (a: number, b: number): boolean => macro.hub(a, b).count === 1;
    const early = (l: Link): boolean => l.rail && single(l.i + (l.south ? 0 : 1), l.j + (l.south ? 1 : 0));
    const style = (l: Link): [LineKind, number] => {
      if (l.rail && (l === w || l === n) && early(l)) return ['edge', 0];
      if (l.rail) return ['rail', RAIL_WIDTH];
      const pop = Math.max(l.a.pop, l.b.pop);
      return pop > 0.4 ? ['street', STREET] : pop > 0.2 ? ['lane', LANE_HALF] : ['edge', 0];
    };
    const from = this.slot(west, 'rail')!;
    const to = this.slot(north, 'rail')!;
    const jn = macro.junction(this.corner);
    const made = this.net.draw([from.x, from.z, jn[0], jn[1], to.x, to.z], from, to, 'street', STREET);
    if (!made || made.length !== 1) return void this.failed.push('junction');
    const hub = this.net.insert(made[0]!, dist(from.x, from.z, jn[0], jn[1]));
    for (const l of hub.lines) [l.kind, l.half] = style(l.b === hub ? w : n);
    const arm = (l: Link, end: Border): void => {
      if (!l.beside) return;
      const path = macro.railPath(l);
      const [kind, half] = style(l);
      const last = this.slot(end, 'rail')!;
      const made = this.net.draw(slice(path, 0, lengthOf(path) - RAIL_OFF), hub, last, kind, half, 1, undefined);
      if (!made && l.rail) this.failed.push(`rail: ${this.net.why}`);
      if (made && early(l) && !this.shorten(made[made.length - 1]!, last, BUFFERS)) this.failed.push('buffers');
    };
    arm(north.link, east);
    arm(west.link, south);
    if (this.wharf >= 0) this.siding(this.wharf, hub);
    for (const [p, q] of macro.hub(i, j).curves) this.bend(hub, p, q);
    // Where the curves have taken over, the way to the middle is given up.
    for (const n of this.points) {
      if (n === hub) continue;
      const inner = n.lines.find((l) => l.kind === 'rail' && (l.a === hub || l.b === hub));
      if (!inner) continue;
      inner.open = false;
      if (onward(inner, hub)) continue;
      inner.kind = 'edge';
      inner.half = 0;
    }
    // A railway that does not go straight on here stops well before the streets, or the railway
    // that passes, at its buffers.
    const rails = hub.lines.filter((l) => l.kind === 'rail');
    for (const l of rails.filter((r) => !onward(r, hub))) if (!this.shorten(l, hub, BUFFERS)) this.failed.push('buffers');
    this.climb();
    this.yards();
  }

  /** Large stations: at the end of a railway in a town, and here and there on the way through one. */
  private yards(): void {
    const { macro, net } = this;
    const house = hash01(macro.seed, this.i, this.j, 554) < 0.5 ? -1 : 1;
    for (const l of net.lines.filter((c) => c.kind === 'rail' && c.open)) {
      const last = [l.a, l.b].find((n) => !this.shared.has(n) && n.lines.filter((q) => q.kind === 'rail').length === 1);
      if (last) {
        if (l.length < TERMINAL + QUEUE) continue;
        const end = last === l.b ? 1 : -1;
        const from = end > 0 ? l.length - TERMINAL : 0;
        const y = this.lay(l, from, TERMINAL, 'terminal', end, house);
        if (y) continue;
      }
      let best = -1;
      let score = 0.5;
      for (let s = QUEUE; s < l.length - QUEUE - LOOP; s += 14) {
        const [x, z] = along(l.pts, s + LOOP / 2);
        const d = macro.density(x, z);
        if (d > score && this.fits(l, s, LOOP, 0)) {
          score = d;
          best = s;
        }
      }
      if (best >= 0 && hash01(macro.seed, this.i, this.j, 555 + (l.id % 7)) < 0.6) this.lay(l, best, LOOP, 'loop', 0, house);
    }
  }

  /** Is there room for a station on this stretch, and is it straight where the platforms are? */
  private fits(l: Line, from: number, by: number, end: -1 | 0 | 1, kind: Kind = end ? 'terminal' : 'loop'): boolean {
    const part = { pts: slice(l.pts, from, from + by), length: by };
    for (const d of layout(kind, end, 1, part).decks) if (d.waits && !straight(part, d.s)) return false;
    for (const o of this.net.lines) {
      if (o === l || o.kind === 'edge' || o.kind === 'open') continue;
      const keep = YARD_HALF + o.half + (o.kind === 'river' || o.kind === 'shore' ? 14 : WALK + 1);
      for (let s = 0; s <= by; s += 13) {
        const [x, z] = along(part.pts, s);
        if (away(o.pts, x, z) < keep) return false;
      }
    }
    return true;
  }

  private lay(l: Line, from: number, by: number, kind: Kind, end: -1 | 0 | 1, house: -1 | 1): boolean {
    if (!this.fits(l, from, by, end, kind)) return false;
    let mid = l;
    if (from > 0) {
      const n = this.net.insert(l, from);
      this.points.add(n);
      mid = n.lines.find((q) => q.a === n)!;
    }
    if (mid.length > by + 1) this.points.add(this.net.insert(mid, by));
    this.points.add(mid.a).add(mid.b);
    mid.open = false;
    mid.half = kind === 'goods' ? GOODS_HALF : YARD_HALF;
    mid.layout = layout(kind, end, house, mid);
    return true;
  }

  /** The road up the mountain, if there is one here, as a lane like any other: it has a junction at its foot and a turning circle at the top. */
  private climb(): void {
    const c = this.macro.climb(this.i, this.j);
    if (!c) return;
    const { net } = this;
    const from = this.borders[c.border]!.nodes[c.slot + 1]!;
    const [x, z] = [c.path[c.path.length - 2]!, c.path[c.path.length - 1]!];
    // Blocks have to be closed, so a border between two plots goes on from the top to the edge of the face.
    const walls = [...new Set(net.blocks.flatMap((b) => b.ring.map((s) => s.line)))].map((l) => l.pts);
    walls.push(c.path.slice(0, -2));
    const free = (n: Node): boolean => {
      const l = dist(x, z, n.x, n.z);
      const [ex, ez] = [n.x - ((n.x - x) / l) * 4, n.z - ((n.z - z) / l) * 4];
      return walls.every((p) => {
        for (let k = 2; k < p.length; k += 2) if (cross(x, z, ex, ez, p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!)) return false;
        return true;
      });
    };
    const ends = [...this.shared.keys()].filter((n) => n !== from && !this.points.has(n)).sort((a, b) => dist(x, z, a.x, a.z) - dist(x, z, b.x, b.z));
    const end = ends.find((n) => dist(from.x, from.z, n.x, n.z) > dist(from.x, from.z, x, z) * 0.6 && free(n)) ?? ends.find(free);
    const made = end && net.draw([...c.path, end.x, end.z], from, end, 'lane', LANE_HALF);
    if (!made) return void this.failed.push('climb');
    const last = made[made.length - 1]!;
    let s = 0;
    for (let k = 2; k < last.pts.length - 2; k += 2) s += dist(last.pts[k - 2]!, last.pts[k - 1]!, last.pts[k]!, last.pts[k + 1]!);
    this.summit = net.insert(last, s);
    for (const l of [...made, ...this.summit.lines]) {
      l.open = false;
      l.climb = true;
    }
    const rest = this.summit.lines.find((l) => l.a === this.summit)!;
    rest.kind = 'edge';
    rest.half = 0;
    rest.climb = false;
  }

  /** The place on an arm of the railway where its curves begin. */
  private tangent(hub: Node, dx: number, dz: number, make: boolean): { node: Node | null; line: Line } | null {
    for (const l of hub.lines) {
      const [, , x, z] = along(l.pts, l.a === hub ? 0 : l.length);
      if ((x * dx + z * dz) * (l.a === hub ? 1 : -1) < 0.99) continue;
      const far = l.a === hub ? l.b : l.a;
      if (this.points.has(far)) return { node: far, line: l };
      if (l.kind !== 'rail' || l.length < CURVE + 12) return null;
      return { node: make ? this.net.insert(l, l.a === hub ? CURVE : l.length - CURVE) : null, line: l };
    }
    return null;
  }

  /** A curve from one arm of the railway to the next. Where something is in the way there is none. */
  private bend(hub: Node, p: number, q: number): void {
    const { ux, uz } = this.corner;
    const way = (k: number): [number, number] => [[ux, uz], [-uz, ux], [-ux, -uz], [uz, -ux]][k] as [number, number];
    const [ax, az] = way(p);
    const [bx, bz] = way(q);
    const a = this.tangent(hub, ax, az, false);
    const b = this.tangent(hub, bx, bz, false);
    if (!a || !b) return;
    const path = quarter(hub.x + ax * CURVE, hub.z + az * CURVE, hub.x + bx * CURVE, hub.z + bz * CURVE, hub.x, hub.z, 16);
    const total = lengthOf(path);
    const [mx, mz] = along(path, total / 2);
    const block = this.net.blocks.find((c) => inside(c.pts, mx, mz));
    if (!block || !Net.has(block, hub) || this.net.meet(block, slice(path, 1, total - 1), 0)) return;
    for (const { line } of block.ring) {
      if (line === a.line || line === b.line || line.a === a.node || line.b === a.node || line.a === b.node || line.b === b.node) continue;
      for (let k = 0; k < path.length; k += 2) if (away(line.pts, path[k]!, path[k + 1]!) < RAIL_WIDTH + line.half + 1) return;
    }
    const from = this.tangent(hub, ax, az, true)!.node!;
    this.points.add(from);
    const to = this.tangent(hub, bx, bz, true)!.node!;
    this.points.add(to).add(hub);
    path[0] = from.x;
    path[1] = from.z;
    path[path.length - 2] = to.x;
    path[path.length - 1] = to.z;
    const [line, one, two] = this.net.split(block, from, to, path, 'rail', RAIL_WIDTH);
    line.open = false;
    // The corner inside the curve is nobody's.
    this.area.set((one.area < two.area ? one : two).id, 'meadow');
  }

  /** Takes the last metres of a line away. A border between two plots stays in its place. */
  private shorten(l: Line, end: Node, by: number): boolean {
    if (l.length < by + 24) return false;
    const n = this.net.insert(l, l.a === end ? by : l.length - by);
    const rest = n.lines.find((q) => q.a === end || q.b === end)!;
    rest.kind = 'edge';
    rest.half = 0;
    return true;
  }

  /**
   * Streets that lead nowhere. Where the land on both sides can be reached from somewhere else the
   * street is given up, so that the others close around it. If not it becomes a cul-de-sac: it
   * stops short of the railway, the water or the field, with room to turn round.
   */
  private finish(): void {
    const loose = (n: Node): boolean => !this.shared.has(n) && n.lines.filter((l) => ROADS[l.kind]).length === 1;
    const needed = (b: Block | null, l: Line): boolean => {
      const area = b && this.area.get(b.id);
      if (!area || !ROADS[PATTERN[area]?.kind ?? 'edge']) return false;
      return !b.ring.some((s) => s.line !== l && ROADS[s.line.kind] && s.line.length > 18);
    };
    const todo = [...this.own].filter((l) => l.kind === 'street' || l.kind === 'lane');
    while (todo.length > 0) {
      const l = todo.pop()!;
      if (!ROADS[l.kind]) continue;
      const end = loose(l.b) ? l.b : loose(l.a) ? l.a : null;
      if (!end || end === this.summit || this.quays.has(l)) continue;
      if (needed(l.left, l) || needed(l.right, l)) {
        let by = 0;
        for (const q of end.lines) if (q !== l) by = Math.max(by, q.half + (q.kind === 'river' ? 30 : q.kind === 'shore' || q.kind === 'open' ? 24 : 13));
        // It has its turning circle already, or gets one now if it is long enough.
        if (turning(end) && end.lines.length === 2 || this.shorten(l, end, by)) continue;
      }
      l.kind = 'edge';
      l.half = 0;
      // Now one of the streets it came from may lead nowhere.
      for (const n of [l.a, l.b]) for (const q of n.lines) if (this.own.has(q) && ROADS[q.kind]) todo.push(q);
    }
  }

  /** Every large station gets a way to a road. Where no road can reach it there is no station, only the railway. */
  private *gates(): Generator<undefined> {
    const large = this.net.lines.filter((q) => q.layout && !q.layout.goods);
    for (const l of large) {
      if (!this.gate(l)) yield* this.approach(l);
      yield;
    }
    // Only now, because a new road may divide the one that another station looks at.
    for (const l of large) {
      const gate = this.gate(l);
      if (gate) l.layout!.gate = gate;
      else {
        delete l.layout;
        l.half = RAIL_WIDTH;
      }
      yield;
    }
  }

  /** All lines in here and around it. */
  private all(): Line[] {
    return [...new Set([...this.net.lines, ...this.borders.flatMap((b) => b.lines)])];
  }

  /** The nearest road in front of the door of a station, if one can walk there. */
  private gate(l: Line): Gate | null {
    const [x, z, dx, dz] = entrance(l);
    const all = this.all();
    let best: Gate | null = null;
    let most = GATE;
    for (const r of all) {
      if (!ROADS[r.kind] || r.climb) continue;
      for (let s = 0; ; s = Math.min(s + 2, r.length)) {
        const [px, pz] = along(r.pts, s);
        const d = dist(x, z, px, pz);
        const way = d - r.half;
        if (way < most && way > 1 && (px - x) * dx + (pz - z) * dz > d * 0.5 && !blocked(all, x, z, px, pz)) {
          most = way;
          best = { pts: [x, z, px, pz], line: r, s };
        }
        if (s >= r.length) break;
      }
    }
    return best;
  }

  /** A new road to a station: it ends in a turning circle in front of the door. */
  private *approach(l: Line): Generator<undefined, boolean> {
    const { net } = this;
    const y = l.layout!;
    const [dx0, dz0, dx, dz] = entrance(l);
    const [x, z] = [dx0 + dx * SQUARE, dz0 + dz * SQUARE];
    const all = this.all();
    const roads = all.filter((r) => ROADS[r.kind]);
    if (all.some((q) => q !== l && q.kind !== 'edge' && away(q.pts, x, z) < q.half + TURN + WALK + 1)) return false;
    interface From {
      n: Node | null;
      line: Line | null;
      s: number;
      x: number;
      z: number;
      d: number;
    }
    const from: From[] = [];
    // Looks that went as far as the whole way to the door, since the last rest.
    let looked = 0;
    const look = (n: Node | null, line: Line | null, s: number, ax: number, az: number): void => {
      const d = dist(ax, az, x, z);
      if (d < 14 || d > APPROACH) return;
      const [ux, uz] = [(x - ax) / d, (z - az) / d];
      if (n && !this.joins(n, ux, uz)) return;
      if (line) {
        const [, , vx, vz] = along(line.pts, s);
        if (Math.abs(ux * vz - uz * vx) < 0.75) return;
      }
      looked++;
      if (this.clear(all, roads, n, line, ax, az, ux, uz, x, z, d)) from.push({ n, line, s, x: ax, z: az, d });
    };
    for (const r of roads) {
      if (!r.open || r.climb || !this.own.has(r) || r.length < 44) continue;
      for (let s = 20; s <= r.length - 20; s += 7) {
        const [ax, az] = along(r.pts, s);
        look(null, r, s, ax, az);
        if (looked < LOOKS) continue;
        looked = 0;
        yield;
      }
    }
    for (const n of this.shared.keys()) {
      look(n, null, 0, n.x, n.z);
      if (looked < LOOKS) continue;
      looked = 0;
      yield;
    }
    from.sort((a, b) => a.d - b.d);
    if (from.length === 0) return false;
    yield;

    // Where the blocks lie, for the area of those that become two.
    const old = net.blocks.map((b) => ({ id: b.id, pts: b.pts.slice() }));
    const known = new Set(old.map((b) => b.id));
    const made = new Set(this.own);
    const [c] = from as [From];
    const end = this.square(l, x, z);
    const start = end && (c.n ?? net.insert(c.line!, c.s));
    const road = start && net.draw([start.x, start.z, end.x, end.z], start, end, 'street', STREET);
    for (const b of net.blocks) {
      if (known.has(b.id)) continue;
      const { line, ahead } = b.ring.reduce((p, q) => (q.line.length > p.line.length ? q : p));
      const [px, pz, ux, uz] = along(line.pts, line.length / 2);
      const f = ahead ? 0.5 : -0.5;
      const was = old.find((o) => inside(o.pts, px - uz * f, pz + ux * f));
      const area = was && this.area.get(was.id);
      if (area) this.area.set(b.id, area);
    }
    if (road) return true;
    // What was begun leads nowhere.
    for (const q of this.own) {
      if (made.has(q) || !ROADS[q.kind] || (c.line && q.kind === c.line.kind && away(c.line.pts, q.a.x, q.a.z) < 0.1)) continue;
      q.kind = 'edge';
      q.half = 0;
    }
    if (y.end === 0) this.failed.push(`station: ${net.why}`);
    return false;
  }

  /** Is there room for a straight road of length `d` from a node or a line to a place in front of a door? */
  private clear(all: readonly Line[], roads: readonly Line[], n: Node | null, line: Line | null, ax: number, az: number, ux: number, uz: number, x: number, z: number, d: number): boolean {
    if (blocked(all, ax, az, x, z) || roads.some((r) => crossed(r.pts, ax + ux, az + uz, x, z))) return false;
    for (let t = 6; t < d; t += 6) {
      const [px, pz] = [ax + ux * t, az + uz * t];
      for (const q of all) {
        if (q === line || q.kind === 'edge' || (n && n.lines.includes(q)) || (t < 24 && ROADS[q.kind])) continue;
        if (away(q.pts, px, pz) < q.half + STREET + WALK * 2) return false;
      }
    }
    return true;
  }

  /** A node in front of a station where a road can end. Blocks have to be closed, so it lies on a border between two plots. */
  private square(l: Line, x: number, z: number): Node | null {
    const { net } = this;
    const y = l.layout!;
    if (y.end !== 0) {
      const last = y.end > 0 ? l.b : l.a;
      const e = last.lines.find((q) => q.kind === 'edge' && this.own.has(q));
      const by = dist(last.x, last.z, x, z);
      if (!e || e.length < by + 2) return null;
      const n = net.insert(e, e.a === last ? by : e.length - by);
      return dist(n.x, n.z, x, z) < 2 ? n : null;
    }
    const path = [l.a.x, l.a.z, x, z, l.b.x, l.b.z];
    for (const q of this.all()) if (q !== l && q.kind !== 'edge' && (crossed(q.pts, ...inset(path[0]!, path[1]!, x, z)) || crossed(q.pts, ...inset(path[4]!, path[5]!, x, z)))) return null;
    const made = net.draw(path, l.a, l.b, 'edge', 0);
    if (!made) return null;
    for (const e of made) {
      let s = 0;
      for (let k = 0; k < e.pts.length; k += 2) {
        if (k > 0) s += dist(e.pts[k - 2]!, e.pts[k - 1]!, e.pts[k]!, e.pts[k + 1]!);
        if (dist(e.pts[k]!, e.pts[k + 1]!, x, z) > 0.01) continue;
        return s < 1 ? e.a : s > e.length - 1 ? e.b : net.insert(e, s);
      }
    }
    return null;
  }

  private *streets(): Generator<undefined, void> {
    const massif = this.macro.massif(this.i, this.j) !== null;
    // Water has crossed the ways for cycles by now. Nothing else joins them on their way.
    for (const l of this.own) if (l.kind === 'route') l.open = false;
    // First the quarters, then what is inside them.
    const done = new Set<number>();
    for (let k = 0; k < this.net.blocks.length; k++) {
      const b = this.net.blocks[k]!;
      if (this.area.has(b.id) || massif) continue;
      for (let guard = 0; guard < 24; guard++) {
        yield;
        const [x, z] = centroid(b.pts);
        if (!this.divide(b, this.macro.density(x, z) > 0.14 ? QUARTER : COUNTRY)) break;
      }
    }
    const quarters = this.net.blocks.length;
    for (let k = 0; k < quarters; k++) {
      const b = this.net.blocks[k]!;
      if (this.area.has(b.id)) continue;
      let area = massif ? 'mountain' : this.classify(b);
      // No street leads in there, so nobody lives there.
      if (b.area > QUARTER.size * 2 && ROADS[PATTERN[area]?.kind ?? 'edge']) area = 'forest';
      const pattern = PATTERN[area];
      const todo = [b];
      while (todo.length > 0) {
        const c = todo.pop()!;
        if (done.has(c.id)) continue;
        yield;
        this.area.set(c.id, area);
        const next = pattern && this.divide(c, pattern);
        if (next) todo.push(c, next);
        else {
          done.add(c.id);
          // A motorway lets no street through. What it leaves without roads belongs to nobody.
          if (pattern && ROADS[pattern.kind] && c.area > EMPTY && c.ring.some((s) => s.line.kind === 'fast' || s.line.kind === 'ramp') && c.area > DEEP * c.ring.reduce((sum, s) => sum + (ROADS[s.line.kind] ? s.line.length : 0), 0)) this.area.set(c.id, 'forest');
        }
      }
    }
  }

  /**
   * Keeps one block of every few faces free. In a town it becomes a park, which later can hold
   * something unique without a change to the streets around it.
   */
  private *reserve(): Generator<undefined> {
    if (hash01(this.macro.seed, this.i, this.j, 640) > ROOMS) return;
    let best = 0;
    for (const b of this.net.blocks) {
      const area = this.area.get(b.id);
      if (!area || area === 'water' || area === 'shore' || area === 'mountain' || area === 'dam' || b.area < 3000 || this.docks.has(b.id)) continue;
      yield;
      const spot = widest(b);
      if (spot.r < ROOMY) continue;
      const v = Math.min(spot.r, 45) + (area === 'forest' || area === 'fields' || area === 'meadow' ? 0 : 12) + 14 * hash01(this.macro.seed, b.id % 65536, this.i, 641);
      if (v <= best) continue;
      best = v;
      this.room = spot;
    }
    if (this.room && ROADS[PATTERN[this.area.get(this.room.block.id)!]?.kind ?? 'edge']) this.area.set(this.room.block.id, 'park');
  }

  private classify(b: Block): Area {
    const [x, z] = centroid(b.pts);
    const { macro } = this;
    const d = macro.density(x, z);
    const width = (4 * b.area) / ringLength(b);
    const shore = b.ring.some((s) => s.line.kind === 'shore');
    const bank = b.ring.some((s) => s.line.kind === 'river');
    const quay = d > 0.14 ? macro.harbour(x, z) : Infinity;
    const [a, c] = macro.nearest(x, z);
    // A small place by the sea lives from fishing.
    if (d > 0.14 && quay > 700 && macro.site(a, c).pop <= VILLAGE && macro.landing(x, z) < FISHING && this.net.lines.some((l) => l.kind === 'shore' && away(l.pts, x, z) < 210)) return 'fishing';
    if (shore && !bank && quay >= 330 && width < 84 && d > 0.1 && hash01(macro.seed, b.id % 65536, this.i, 645) < 0.7) return 'beach';
    if ((shore || bank) && width < 60) return 'shore';
    const rail = b.ring.some((s) => s.line.kind === 'rail');
    const m = macro.mood(x, z, 0);
    const g = macro.mood(x, z, 1);
    if (d > 0.14) {
      if (quay < 330) return 'harbour';
      if (rail && d < 0.8 && d > 0.2 && (quay < 1300 || m > 0.25)) return 'industrial';
      if (d > 0.36 && hash01(macro.seed, this.i, this.j, b.id % 16384) < 0.09) return 'park';
      if (d > DOWNTOWN) return 'downtown';
      if (d > OLDTOWN) return m > QUAINT ? 'oldtown' : d > 0.6 ? 'downtown' : 'suburbs';
      return macro.site(a, c).pop > VILLAGE ? 'suburbs' : 'village';
    }
    if (g > 0.25) return 'forest';
    return m > 0.2 ? 'meadow' : 'fields';
  }

  /** Splits a block once if it is too large. Returns the new half, or null. */
  private divide(b: Block, p: Pattern): Block | null {
    if (b.area < p.size) return null;
    const { rng } = this;
    interface Try {
      n: Node | null;
      line: Line | null;
      s: number;
      x: number;
      z: number;
      /** Into the block. */
      dx: number;
      dz: number;
    }
    const starts: Try[] = [];
    const good = (l: Line): boolean => p.kind === 'edge' || ROADS[l.kind];
    for (let k = 0; k < b.ring.length; k++) {
      const s = b.ring[k]!;
      const q = b.ring[(k + b.ring.length - 1) % b.ring.length]!;
      const { line } = s;
      if (!good(line)) continue;
      if (good(q.line)) {
        // A corner of the block, if it is not really one: a street of the other side ends here.
        const n = Net.start(s);
        const u = along(line.pts, s.ahead ? 0 : line.length);
        const v = along(q.line.pts, q.ahead ? q.line.length : 0);
        const f = s.ahead ? 1 : -1;
        const g = q.ahead ? 1 : -1;
        const ex = u[2] * f + v[2] * g;
        const ez = u[3] * f + v[3] * g;
        const e = Math.sqrt(ex * ex + ez * ez);
        if (e > 1.75 && this.joins(n, -ez / e, ex / e)) starts.push({ n, line: null, s: 0, x: n.x, z: n.z, dx: -ez / e, dz: ex / e });
      }
      if (line.open && line.length > 44) {
        for (const t of line.length > 130 ? [0.3, 0.5, 0.7] : [0.5]) {
          const at = line.length * (t + rng.range(-0.08, 0.08));
          const [x, z, dx, dz] = along(line.pts, at);
          const f = s.ahead ? 1 : -1;
          starts.push({ n: null, line, s: at, x, z, dx: -dz * f, dz: dx * f });
        }
      }
    }
    let best: { from: Try; to: Node | null; line: Line | null; s: number; x: number; z: number; mid: number } | null = null;
    let score = p.kind === 'edge' ? 3 : 2.2;
    const perimeter = ringLength(b);
    for (const c of starts) {
      for (const turn of p.skew > 0.1 ? [0, rng.range(-p.skew, p.skew)] : [0]) {
        const dx = c.dx - c.dz * turn;
        const dz = c.dz + c.dx * turn;
        const far = perimeter / 2;
        const hit = this.net.meet(b, [c.x + dx * 1.5, c.z + dz * 1.5, c.x + dx * far, c.z + dz * far], 0);
        if (!hit) continue;
        const { line } = hit.side;
        if (line === c.line) continue;
        let { s } = hit;
        let to: Node | null = null;
        const near = s < line.length / 2 ? line.a : line.b;
        const gap = Math.min(s, line.length - s);
        // Straight on into the street across, if there is one.
        if ((gap < 24 || !line.open || line.length < 44) && this.joins(near, -dx, -dz)) to = near;
        else if (!line.open || line.length < 44) continue;
        else s = Math.min(Math.max(s, 20), line.length - 20);
        const dead = !good(line);
        if (dead && (line.kind === 'shore' || line.kind === 'open' || (line.kind === 'river' && p === COUNTRY))) continue;
        const e = to ? [to.x, to.z] : along(line.pts, s);
        const x = e[0]!;
        const z = e[1]!;
        if (to === c.n && to) continue;
        const l = dist(c.x, c.z, x, z);
        if (l < p.narrow * 0.7) continue;
        const ux = (x - c.x) / l;
        const uz = (z - c.z) / l;
        // Nearly square at both ends.
        const a0 = ux * c.dx + uz * c.dz;
        if (a0 < 0.86) continue;
        const t = along(line.pts, to ? (near === line.a ? 0 : line.length) : s);
        const a1 = Math.abs(ux * t[3] - uz * t[2]);
        if (a1 < 0.8 || (to && !this.joins(to, -ux, -uz)) || (c.n && !this.joins(c.n, ux, uz))) continue;
        // Not through a station.
        if (b.ring.some((r) => r.line.layout && [0, 0.25, 0.5, 0.75, 1].some((t) => away(r.line.pts, c.x + (x - c.x) * t, c.z + (z - c.z) * t) < YARD_HALF + 8))) continue;
        if (this.net.meet(b, [c.x + ux * 2, c.z + uz * 2, x - ux * 2, z - uz * 2], 0)) continue;
        // Halves of the same size, neither of them a sliver.
        const part = this.half(b, c.n, c.line, c.s, to, line, s, c.x, c.z, x, z);
        const ratio = part / b.area;
        if (ratio < 0.2 || ratio > 0.8) continue;
        const w = Math.min(part, b.area - part) / l;
        if (w < p.narrow * 0.8) continue;
        const v = Math.abs(ratio - 0.5) * 2 + (l * l) / b.area + (1 - a0) * 3 + (1 - a1) * 3 + (dead ? 0.8 : 0) - (to ? 0.25 : 0) - (c.n ? 0.2 : 0) + rng.range(0, 0.15);
        if (v < score) {
          score = v;
          best = { from: c, to, line, s, x, z, mid: rng.range(-p.bow, p.bow) };
        }
      }
    }
    if (!best) return null;
    const { from } = best;
    // The target first: making a node may shorten the line the other one lies on.
    const same = from.line && from.line === best.line;
    if (same) return null;
    const a = from.n ?? this.net.insert(from.line!, from.s);
    const z = best.to ?? this.net.insert(best.line!, best.s);
    const l = dist(a.x, a.z, z.x, z.z);
    let path: Pts = [a.x, a.z, z.x, z.z];
    if (Math.abs(best.mid) > 0.015) {
      const nx = -(z.z - a.z) * best.mid * 4;
      const nz = (z.x - a.x) * best.mid * 4;
      const n = Math.max(4, Math.ceil(l / 12));
      const bent: Pts = [a.x, a.z];
      for (let k = 1; k < n; k++) {
        const t = k / n;
        bent.push(a.x + (z.x - a.x) * t + nx * t * (1 - t), a.z + (z.z - a.z) * t + nz * t * (1 - t));
      }
      bent.push(z.x, z.z);
      const u = along(bent, 0);
      const v = along(bent, lengthOf(bent));
      if (!this.net.meet(b, slice(bent, 1, lengthOf(bent) - 1), 0) && this.joins(a, u[2], u[3]) && this.joins(z, -v[2], -v[3])) path = bent;
    }
    return this.net.split(b, a, z, path, p.kind, p.half)[2];
  }

  /** May one more line leave this node in this direction? */
  private joins(n: Node, dx: number, dz: number): boolean {
    if (this.points.has(n)) return false;
    const slot = this.shared.get(n);
    // Nodes on a link take one line from each side. What the other side does must not matter here.
    if (slot !== undefined && (slot !== 'street' || n.lines.some((l) => this.own.has(l)))) return false;
    let roads = 0;
    // Over a railway the road goes straight on.
    const rail = n.lines.some((l) => l.kind === 'rail');
    for (const l of n.lines) {
      if (l.kind === 'shore' || l.kind === 'open') return false;
      if (slot !== undefined && l.kind !== 'link') continue;
      const [, , ux, uz] = along(l.pts, l.a === n ? 0 : l.length);
      const same = (ux * dx + uz * dz) * (l.a === n ? 1 : -1);
      if (same > (rail && ROADS[l.kind] ? -0.86 : 0.74)) return false;
      if (l.kind !== 'edge') roads++;
    }
    return roads < 4;
  }

  /** Area on one side of a straight cut. */
  private half(b: Block, n0: Node | null, l0: Line | null, s0: number, n1: Node | null, l1: Line, s1: number, x0: number, z0: number, x1: number, z1: number): number {
    // Walk along the ring from the first end to the second.
    const p: Pts = [];
    let on = false;
    const { ring } = b;
    for (let k = 0; k < ring.length * 2; k++) {
      const s = ring[k % ring.length]!;
      const start = Net.start(s);
      if (!on && n0 && start === n0) {
        on = true;
        p.push(x0, z0);
      }
      if (on && n1 && start === n1) break;
      const pts = s.ahead ? s.line.pts : reversed(s.line.pts);
      const own = s.line === l0 && !n0;
      const end = s.line === l1 && !n1;
      if (!on && own) {
        on = true;
        const at = s.ahead ? s0 : s.line.length - s0;
        p.push(...slice(pts, at, s.line.length));
      } else if (on && end) {
        p.push(...slice(pts, 0, s.ahead ? s1 : s.line.length - s1));
        break;
      } else if (on) p.push(...pts.slice(2));
    }
    p.push(x1, z1);
    return area2(p) / 2;
  }
}

/** The middle and size of the largest circle in a block, more or less, that keeps off its borders. */
function widest(b: Block): Room {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let k = 0; k < b.pts.length; k += 2) {
    x0 = Math.min(x0, b.pts[k]!);
    x1 = Math.max(x1, b.pts[k]!);
    z0 = Math.min(z0, b.pts[k + 1]!);
    z1 = Math.max(z1, b.pts[k + 1]!);
  }
  const best: Room = { block: b, x: x0, z: z0, r: 0 };
  for (let i = 1; i < 12; i++) {
    for (let j = 1; j < 12; j++) {
      const x = x0 + ((x1 - x0) * i) / 12;
      const z = z0 + ((z1 - z0) * j) / 12;
      if (!inside(b.pts, x, z)) continue;
      let r = Infinity;
      for (const { line } of b.ring) {
        r = Math.min(r, away(line.pts, x, z) - line.half - (line.kind === 'river' || line.kind === 'shore' ? 14 : 4));
        if (r <= best.r) break;
      }
      if (r > best.r) {
        best.x = x;
        best.z = z;
        best.r = r;
      }
    }
  }
  return best;
}

/** Does a straight way cross this line? */
function crossed(p: Pts, ax: number, az: number, bx: number, bz: number): boolean {
  for (let k = 2; k < p.length; k += 2) if (cross(ax, az, bx, bz, p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!)) return true;
  return false;
}

/** The same way without its first two metres. */
function inset(ax: number, az: number, bx: number, bz: number): [number, number, number, number] {
  const d = dist(ax, az, bx, bz);
  return [ax + ((bx - ax) * 2) / d, az + ((bz - az) * 2) / d, bx, bz];
}

/** Is there a railway or water between two places? */
function blocked(lines: readonly Line[], ax: number, az: number, bx: number, bz: number): boolean {
  return lines.some((l) => l.kind !== 'edge' && !wheeled(l) && crossed(l.pts, ax, az, bx, bz));
}

/** Metres along a line to the place on it that is closest. */
function nearest(l: Line, x: number, z: number): number {
  let best = 0;
  let least = Infinity;
  for (let s = 0; s <= l.length; s += 2) {
    const [px, pz] = along(l.pts, s);
    const d = dist(px, pz, x, z);
    if (d < least) [least, best] = [d, s];
  }
  return best;
}
