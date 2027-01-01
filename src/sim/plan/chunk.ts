/**
 * Cuts one chunk out of the plan: the ground, and everything whose middle lies in it.
 * Blocks and streets are worked out as a whole and remembered, because they reach over
 * several chunks. Pure: the same plan and coordinates always give the same chunk.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { hash, hash01 } from '../../core/rng';
import { AFLOAT, ARCH } from '../archetypes';
import { CH, inYard } from '../terrain';
import { Fairways, fillWater } from './afloat';
import { Ports } from './port';
import { ISLE, SWING, bay, raised, reachOf, within, type Bay } from './bays';
import { routesOn, stopsOn } from './buses';
import { CIVIC } from './civic';
import { blocks } from './dam';
import { asunder, movable } from './asunder';
import { GATE, type Area, type Face } from './face';
import { signOf, type Kitchen } from '../eateries';
import { BERTH, FLARE, spot, type Berth, type Drive } from './drives';
import { parks } from './carparks';
import { carve } from './carve';
import { crumbs } from './crumbs';
import { clearOf, type Yard } from './stands';
import { Lot, fillBlock, fillClimb, inBusWay, fillGiven, fillLine, fillNode, finish, wild, type Doorstep, type Filled, type Item, type LineItems } from './fill';
import { GATE_WIDE, Painter, paintBlock, paintClimb, paintFence, paintFootway, paintGate, paintLine, paintNode, paintPads, paintPits, paintRails, paintStop, paintTracks, paintWalls, paved } from './ground';
import { WAY as PARK_WAY } from './funfair';
import { WAY as PAD_WAY } from './launch';
import { WAY as MALL_WAY } from './mall';
import { OFFICE, sizeOf } from './offices';
import { WAY as ARENA_WAY } from './stadium';
import { WAY as ZOO_WAY } from './zoo';
import { SIZES } from './oddities';
import type { Land } from './land';
import { blocksWay, outside } from './site';
import { guide } from './finds';
import { forecourt } from './forecourt';
import { ROADS, wheeled, type Block, type Line, type Node } from './net';
import type { Given } from './real';
import { letOut } from './penned';
import type { Plan } from './plan';
import { PLATFORM, PLATFORM_AT, apart, buffer, crossing, footway, stations } from './rails';
import { YARD_HALF, furnish, semaphores, type Semaphore } from './yards';
import { along, away, centroid, inside, locate, offset, slice, type Pts } from './shape';
import { FAR, forget, group, INSIDE, type Junction, junction, round, turning, WALK } from './streets';
import { mixed } from './profile';
import { railed, tramArms, tramStops, type TramStop } from './tracks';
import { hang, hangOver, poles, type Kept, type Poles } from './tramway';
import { HIGH, PLATFORM as TOP, RAMPED } from './earth';
import { DECK, extras, spans, type Stand } from './spans';
import { VILLAGES, fair, hearts, type Heart } from './villages';

export type { Item } from './fill';

/** Cells in which wild things grow, along the side of a chunk. */
const CELLS = 11;
const CELL = CH / CELLS;
/** Blocks and streets to remember. */
const KEEP = 700;
/** Houses whose block ends this close to a chunk may reach into it, or their roofs do. */
const FRINGE = 3;
/** Half of what a stop at the pavement keeps free of masts. */
const HOP = 7.5;
/** Nothing that belongs to a line or a node reaches further than this from it. */
const REACH = 16;
/** The trees around the mouth of a tunnel stand further away from it. */
const WILDS = 36;

export interface SignalSpot {
  item: number;
  node: Node;
  arm: number;
}

export interface StopSpot {
  item: number;
  line: Line;
  /** 1 on the right hand side of the line, -1 on the left. */
  side: number;
  s: number;
  /** Here stops the tram, not the bus. */
  tram?: boolean;
}

export interface Tile {
  cx: number;
  cz: number;
  /** What most of the chunk is. */
  area: Area;
  /** See Painter. */
  polys: number[];
  /** See Painter. */
  frames: number[];
  /** x0, z0, x1, z1, bottom, colour: seen from the right hand side of the way from 0 to 1. */
  walls: number[];
  /** See Painter. */
  drifts: number[];
  /** World coordinates. */
  items: Item[];
  signals: SignalSpot[];
  gates: SignalSpot[];
  stops: StopSpot[];
  /**
   * Platforms of a station: the side is also the direction of the trains that stop there.
   * `way`: how far along the line the stairs or the hall are, 0 if people come over the street.
   */
  platforms: (StopSpot & { way: number })[];
  /** Signals of the railway. */
  semaphores: (Semaphore & { item: number })[];
  /** Lamps of its switches. */
  points: { item: number; node: Node }[];
  /** Numbers of the items that are on the water. */
  floats: number[];
  /** Is there a bathing beach in it? */
  beach: boolean;
}

/** Remembers the latest results for things of the plan, by their number. */
class Shelf<T> {
  private readonly map = new Map<number, T>();

  clear(): void {
    this.map.clear();
  }

  has(id: number): boolean {
    return this.map.has(id);
  }

  get(id: number, make: () => T): T {
    let v = this.map.get(id);
    if (v === undefined) {
      v = make();
      if (this.map.size >= KEEP) this.map.delete(this.map.keys().next().value!);
      this.map.set(id, v);
    }
    return v;
  }
}

/** A block that is filled in small pieces, and which version of the plan it was begun with. */
interface Begun {
  block: Block;
  version: number;
  work: Generator<undefined, Filled>;
}

/** Areas with lanes and yards of their own. */
const LAID: ReadonlySet<Area> = new Set<Area>(['camping', 'dam', 'funfair', 'launch', 'mall', 'bureau', 'branch', 'stadium', 'zoo', ...CIVIC, ...VILLAGES]);

const NONE: ReturnType<typeof stopsOn> = [];
const NOWHERE: readonly TramStop[] = [];
const PLAIN: readonly Bay[] = [];
/** Shelters of the trams. */
const TRAMS = 0x3f6b62;
const NO_DRIVES: readonly Drive[] = [];
const NO_YARDS: readonly Yard[] = [];
/** Metres of grass between the end of a hedge and the bed of a track or the edge of a street. */
const HEDGE_GAP = 0.5;
/** So close to ground below the street nothing of a pavement stands, in metres. */
const BRINK = 1;
/** Can there be a yard in this block? */
const laid = (b: Block, area: Area): boolean => b.use !== undefined || LAID.has(area) || parks(area);

interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * Where something of a street really stands. Its better place counts only in the same chunk, and not where it would
 * be on the asphalt of a street that crosses.
 */
function settled(it: Item, near: readonly Line[]): Item {
  const { to } = it;
  if (!to || Math.floor(to.x / CH) !== Math.floor(it.x / CH) || Math.floor(to.z / CH) !== Math.floor(it.z / CH)) return it;
  return near.some((l) => (wheeled(l) || l.kind === 'rail') && away(l.pts, to.x, to.z) < l.half + 0.1) ? it : { ...it, x: to.x, z: to.z };
}

/** Do the ground plans of two things overlap? */
function across(a: Item, b: Item): boolean {
  if (b.y || hypot(a.x - b.x, a.z - b.z) > 12) return false;
  const reach = (it: Item, x: number, z: number): number => {
    const [c, s] = [cos(it.yaw), sin(it.yaw)];
    return (Math.abs(c * x - s * z) * it.arch.w * it.sx + Math.abs(s * x + c * z) * it.arch.d * it.sz) / 2;
  };
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((t) => {
    const [x, z] = [cos(t), -sin(t)];
    return Math.abs((a.x - b.x) * x + (a.z - b.z) * z) < reach(a, x, z) + reach(b, x, z);
  });
}

export class Cutter {
  private readonly blocks = new Shelf<Filled>();
  /** A block of a real city that is not finished yet. */
  private begun: Begun | null = null;
  private readonly villages = new Shelf<ReturnType<typeof hearts>>();
  private readonly dressed = new Shelf<LineItems>();
  private readonly boxes = new Shelf<Box>();
  private readonly stationsOf = new Shelf<[id: number, s: number][]>();
  private readonly ways = new Shelf<Way>();
  private readonly busesOf = new Shelf<ReturnType<typeof routesOn>>();
  private readonly stopsOf = new Shelf<ReturnType<typeof stopsOn>>();
  private readonly baysOf = new Shelf<readonly Bay[]>();
  private readonly polesOf = new Shelf<Poles>();
  private readonly courts = new Shelf<readonly Item[]>();
  private readonly around = new Shelf<Line[]>();
  private readonly knots = new Map<Node, Junction>();
  private version = 0;
  private parcels = 0;
  readonly fairways: Fairways;
  readonly ports: Ports;

  constructor(
    readonly plan: Plan,
    readonly land: Land,
  ) {
    this.fairways = new Fairways(plan.seed);
    this.ports = new Ports(plan);
  }

  private box(id: number, p: readonly number[]): Box {
    return this.boxes.get(id, () => {
      const b: Box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (let k = 0; k < p.length; k += 2) {
        b.x0 = Math.min(b.x0, p[k]!);
        b.x1 = Math.max(b.x1, p[k]!);
        b.z0 = Math.min(b.z0, p[k + 1]!);
        b.z1 = Math.max(b.z1, p[k + 1]!);
      }
      return b;
    });
  }

  /** The junction at a node, with all faces around it in place. */
  junction(n: Node): Junction {
    this.refresh();
    let j = this.knots.get(n);
    if (!j) {
      const real = n.lines.some((l) => l.free);
      const by = real ? INSIDE * 2 : 1;
      this.plan.around(n.x - by, n.z - by, n.x + by, n.z + by);
      // Whoever looked for a place while the city was being built may have asked before all of its roads were there.
      forget(n);
      // Those of a real city may be one junction with others close by, and these with others again. All of them have to see the same one.
      if (real) {
        const seen = new Set([n]);
        for (let more = true; more; ) {
          more = false;
          for (const q of group(n)) {
            if (seen.has(q)) continue;
            seen.add(q);
            this.plan.around(q.x - by, q.z - by, q.x + by, q.z + by);
            forget(q);
            more = true;
          }
        }
      }
      this.knots.set(n, (j = junction(n)));
    }
    return j;
  }

  /** Has another part of the map arrived? Then the ground may be known where it was not before. */
  renew(): boolean {
    if (this.parcels === this.plan.parcels) return false;
    this.parcels = this.plan.parcels;
    this.land.forget();
    this.tops.clear();
    return true;
  }

  /** Lines and nodes of a face that was forgotten are not the ones that come back. */
  private refresh(): void {
    if (this.version === this.plan.version) return;
    this.version = this.plan.version;
    this.knots.clear();
    this.around.clear();
    this.busesOf.clear();
    // Tiles of a real city may be back before the shelf has forgotten what stood at their lines.
    if (this.plan.fence) for (const s of [this.dressed, this.ways, this.stationsOf, this.stopsOf, this.baysOf]) s.clear();
  }

  fill(b: Block, area: Area): Filled {
    return this.blocks.get(b.id, () => {
      // Whatever was done of it already need not be done again.
      if (b.given) {
        const { work } = this.begin(b, b.given, area);
        if (this.begun?.block === b) this.begun = null;
        return finish(work);
      }
      const c = this.box(b.id, b.pts);
      const heart = area === 'walled' || b.festive ? this.heart(b) : null;
      return fillBlock(b, area, this.plan.seed, this.plan.macro.density((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2), this.bars(b), area === 'harbour' ? this.ports.around(c.x0, c.z0, c.x1, c.z1) : null, (l) => this.berths(l), { heart, town: (x, z) => this.plan.macro.towards(x, z) });
    });
  }

  /** The work on a block of a real city, from where it was left. */
  private begin(block: Block, given: Given, area: Area): Begun {
    if (this.begun?.block === block && this.begun.version === this.plan.version) return this.begun;
    // This may add tiles, so it comes before the version is read.
    const bars = this.bars(block);
    return { block, version: this.plan.version, work: fillGiven(block, given, area, this.plan.seed, bars, (l) => this.berths(l)) };
  }

  /** Blocks of a real city that have to be filled before a chunk can be cut, and are not. */
  private missing(cx: number, cz: number): Block | null {
    const [x0, z0] = [cx * CH, cz * CH];
    const near = (id: number, p: readonly number[], by: number): boolean => {
      const b = this.box(id, p);
      return b.x1 + by > x0 && b.x0 - by < x0 + CH && b.z1 + by > z0 && b.z0 - by < z0 + CH;
    };
    const open = (b: Block | null): b is Block => b?.given !== undefined && !this.blocks.has(b.id);
    for (const f of this.plan.around(x0 - REACH, z0 - REACH, x0 + CH + REACH, z0 + CH + REACH)) {
      for (const b of f.net.blocks) if (open(b) && near(b.id, b.pts, FRINGE)) return b;
      // Whether cars turn into a yard from a street is only known on both sides of it.
      for (const l of f.net.lines) if (near(l.id, l.pts, REACH)) for (const b of [l.left, l.right]) if (open(b)) return b;
    }
    return null;
  }

  /** Does a small piece of the work for a chunk of a real city. False if there is nothing left to do. */
  advance(cx: number, cz: number): boolean {
    const more = this.plan.work(() => this.piece(cx, cz));
    if (!this.begun) this.plan.release();
    return more;
  }

  private piece(cx: number, cz: number): boolean {
    // Another part of the map may have come or gone since it was begun.
    if (this.begun?.version !== this.plan.version) this.begun = null;
    if (!this.begun) {
      const b = this.missing(cx, cz);
      if (!b?.given) return false;
      this.begun = this.begin(b, b.given, this.plan.areaOf(b));
    }
    const { block, work } = this.begun;
    const { done, value } = work.next();
    if (!done) return true;
    this.begun = null;
    this.blocks.get(block.id, () => value);
    return true;
  }

  /** What nothing may be built on in a block: platforms, and the ways to stations. */
  private bars(b: Block): Pts[] {
    // Whether a street ends at a corner is only certain once all faces around it are there.
    for (const { line, ahead } of b.ring) this.junction(ahead ? line.a : line.b);
    // The way to a station may lead over a border into the next plot, but never into another face.
    const [x, z] = [b.pts[0]!, b.pts[1]!];
    const home = this.plan.around(x - 1, z - 1, x + 1, z + 1).find((f) => f.net.blocks.includes(b));
    const gates = (home?.net.lines ?? []).flatMap((l) => l.layout?.gate?.pts ? [l.layout.gate.pts] : []);
    return [...this.decksOf(b.ring.map((s) => s.line)), ...gates];
  }

  /**
   * Whether this block has what its village has only once: the castle or the church behind old walls, or the square of
   * the one that keeps Christmas. A village lies across all faces that meet at its site, so all four are looked at,
   * once, whichever block asks first.
   */
  heart(b: Block): Heart | null {
    const { plan, land } = this;
    const [i, j] = plan.macro.nearest(...centroid(b.pts));
    return this.villages.get((i + 32768) * 65536 + (j + 32768), () => {
      const blocks = [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]].flatMap(([u, v]) => {
        const f = plan.face(u!, v!);
        return f.net.blocks.filter((q) => {
          if (!q.festive && f.area.get(q.id) !== 'walled') return false;
          const [a, c] = plan.macro.nearest(...centroid(q.pts));
          return a === i && c === j;
        });
      });
      const site = plan.macro.site(i, j);
      const lot = (area: Area) => (q: Block): Lot => new Lot(q, area, plan.seed, this.bars(q), (l) => this.berths(l));
      return b.festive ? fair(site.x, site.z, blocks, lot('village')) : hearts(site.x, site.z, blocks, lot('walled'), (x, z) => land.crest(x, z));
    }).get(b.id) ?? null;
  }

  /** Whatever in a block has a name over its door. */
  *signs(b: Block, area: Area): Generator<{ x: number; z: number; kitchen: Kitchen; name: number }> {
    for (const it of this.fill(b, area).items) {
      const sign = signOf(it.arch.key, it.x, it.z);
      if (sign) yield { x: it.x, z: it.z, ...sign };
    }
  }

  /** What stands along a line. Nothing of it stands on a motorway or a ramp that crosses the line, and nothing that is too high below a bridge. */
  private dress(l: Line): LineItems {
    return this.dressed.get(l.id, () => {
      const all = this.beside(l);
      // The road that crosses a mountain above a tunnel stays free.
      if (l.tunnel) return { ...all, items: all.items.filter((it) => it.arch.cat !== 'nature' || !this.plan.around(it.x, it.z, it.x, it.z).some((f) => this.plan.lines(f).some((q) => (ROADS[q.kind] || q.kind === 'rail') && away(q.pts, it.x, it.z) < q.half + 2))) };
      if (l.kind === 'fast' || l.kind === 'ramp') return all;
      const over = [...l.a.lines, ...l.b.lines].filter((q) => (q.kind === 'fast' && !q.tunnel) || q.kind === 'ramp');
      if (over.length === 0) return all;
      const clear = (it: Item): boolean => over.every((q) => away(q.pts, it.x, it.z) > (q.kind === 'fast' ? TOP : RAMPED) + Math.max(it.arch.w * it.sx, it.arch.d * it.sz) / 2 || (q.kind === 'fast' && ROADS[l.kind] && it.arch.h * it.sy < HIGH - DECK - 0.5));
      const stays = all.items.map(clear);
      // Whatever tells where a stop is counts the things before it.
      const at = (k: number): number => stays.slice(0, k).filter(Boolean).length;
      return { items: all.items.filter((_, k) => stays[k]), stops: all.stops.filter((s) => stays[s.item]).map((s) => ({ ...s, item: at(s.item) })) };
    });
  }

  private beside(l: Line): LineItems {
    if (l.kind === 'ramp') return { items: extras(l).map((s) => this.span(s)), stops: [] };
    if (l.kind === 'fast') return { items: [...spans(l), ...extras(l)].map((s) => this.span(s)), stops: [] };
    // What stands along a line depends on its ends, which have to be known first.
    this.junction(l.a);
    this.junction(l.b);
    const trams =this.tramStops(l).map(({ side, s, open }) => ({ side, s, tint: TRAMS, tram: true, open: open ?? false }));
    // No hedge grows across the way to a station, and nothing stands on the pavement where it arrives.
    const [mx, mz] = along(l.pts, l.length / 2);
    const gates = this.plan.around(mx - 2, mz - 2, mx + 2, mz + 2).flatMap((f) => f.net.lines).flatMap((q) => q.layout?.gate?.pts ?? []);
    const way = (x: number, z: number): boolean => {
      for (let k = 0; k < gates.length; k += 4) if (away(gates.slice(k, k + 4), x, z) < GATE_WIDE * 0.6 + 0.5) return true;
      return false;
    };
    /** A hedge between two fields also keeps off what crosses it, and out of the water. */
    const barred = (x: number, z: number): boolean => way(x, z) || this.land.ground(x, z) < -0.35 || this.lines(x, z).some((q) => away(q.pts, x, z) < q.half + HEDGE_GAP);
    const all = fillLine(l, this.plan.seed, this.plan.areaOf, trams.length > 0 ? trams : this.halts(l), l.kind === 'shore' ? (x, z) => this.ports.at(x, z) !== null : l.kind === 'edge' ? barred : gates.length > 0 ? way : undefined, paved(l) ? this.doorsteps(l) : undefined, this.drives(l), this.bays(l), this.poles(l), ROADS[l.kind] ? guide(l, this.plan.seed, this.plan.sights(l)) : null);
    // At a dam the shore is the wall itself: no boats and nobody with a rod there.
    // Nor is a boat made fast where one of the large ships of a real city lies.
    if (l.kind === 'shore') return { ...all, items: all.items.filter((it) => !this.land.dam(it.x, it.z) && (!AFLOAT.has(it.arch.key) || (this.plan.fence?.clear(it.x, it.z) ?? true))) };
    // A lane has no pavement between its trees and a car park.
    const yards = l.kind === 'lane' ? this.drives(l).map((d) => this.yard(d)) : [];
    if (yards.length === 0) return all;
    // Beside the lane of a yard 1.2 m stay free, also of the corners of a large tree.
    const room = ({ arch, sx, sz }: Item): number => (arch.cat === 'nature' ? Math.max(0.6, Math.sqrt(arch.w * sx * arch.w * sx + arch.d * sz * arch.d * sz) / 2 - 0.29) : 0.6);
    return { ...all, items: all.items.filter((it) => yards.every((y) => !y || clearOf(y, it.x, it.z, room(it)))) };
  }

  /** A pier is as high as it has to be, and what lies on it is at the height of the deck, whatever the ground does below. */
  private span(s: Stand): Item {
    const it: Item = { arch: ARCH[s.key], x: s.x, z: s.z, yaw: atan2(s.dx, s.dz), sx: 1, sy: 1, sz: s.long, tint: s.tint ?? 0xffffff };
    const ground = this.land.ground(s.x, s.z);
    if (s.size) it.sx = it.sy = s.size;
    if (s.key === 'roadpier') it.sy = (HIGH - DECK - ground) / ARCH.roadpier.h;
    if (s.folk) it.folk = s.folk;
    if (s.foot) it.y = this.land.ground(...s.foot) - ground;
    if (s.y !== undefined) {
      it.y = s.y - Math.max(ground, this.land.surface(s.x, s.z));
      it.on = s.on;
    }
    return it;
  }

  /**
   * Where buses and trams stop, and where the way to a station arrives: nobody turns into a yard there.
   * A tram is longer, and people wait on the road itself.
   */
  private berths(l: Line): Berth[] {
    // An island is longer than the bus, and the path swings around it.
    const half = (b: Bay | null, usual: number): number => (b?.island ? Math.max(usual, reachOf(b) + 1) : usual);
    const out: Berth[] = [...this.halts(l).map(({ side, s }) => ({ side, s, half: half(this.shape(l, { side, s }), BERTH) })), ...this.tramStops(l).map(({ side, s }) => ({ side, s, half: half(this.shape(l, { side, s }, true), BERTH * 2) }))];
    const [x, z] = along(l.pts, l.length / 2);
    for (const f of this.plan.around(x - 2, z - 2, x + 2, z + 2)) for (const { layout } of f.net.lines) if (layout?.gate?.line === l) for (const side of [1, -1]) out.push({ side, s: layout.gate.s, half: GATE_WIDE });
    return out;
  }

  /** Ways into the yards on both sides of a road. */
  drives(l: Line): readonly Drive[] {
    const of = (b: Block | null): readonly Drive[] => (b && (ROADS[l.kind] || laid(b, this.plan.areaOf(b))) ? this.fill(b, this.plan.areaOf(b)).drives : NO_DRIVES);
    const [p, q] = [of(l.right), of(l.left)];
    // By number: a face that was forgotten and built again has the same lines, but not the same objects.
    return p.length + q.length > 0 ? [...p, ...q].filter((d) => d.line.id === l.id).map((d) => (d.line === l ? d : { ...d, line: l })) : NO_DRIVES;
  }

  /** The yard behind a way in from this road. */
  yard(d: Drive): Yard | null {
    for (const b of [d.line.right, d.line.left]) if (b?.id === d.block) return this.fill(b, this.plan.areaOf(b)).yards.find((y) => y.drives.some((q) => q.line.id === d.line.id && q.s === d.s)) ?? null;
    return null;
  }

  /** Businesses that open onto a street, on both sides. */
  private doorsteps(l: Line): readonly Doorstep[] {
    return [l.right, l.left].flatMap((b) => (b ? this.fill(b, this.plan.areaOf(b)).doorsteps.filter((d) => d.line === l.id) : []));
  }

  /** The road up the mountain of a face, and what stands along it. */
  private climb(f: Face): Way | null {
    const c = this.plan.macro.climb(f.i, f.j);
    if (!c) return null;
    const id = -1 - ((f.i + 32768) * 65536 + (f.j + 32768));
    return this.ways.get(id, () => ({ id, path: c.path, items: fillClimb(c, this.plan.seed, f.i, f.j) }));
  }

  /** Has this railway line a station? */
  station(l: Line): boolean {
    return this.stop(l) !== null;
  }

  /** Where along a railway line its station is, in metres. Null if it has none. */
  stop(l: Line): number | null {
    if (l.kind !== 'rail') return null;
    // The number of a line belongs to the face it was made for.
    const k = Math.floor(l.id / 16384);
    return this.stationsOf.get(k, () => {
      const [x, z] = along(l.pts, l.length / 2);
      const f = this.plan.around(x, z, x, z).find((q) => q.net.lines.includes(l));
      if (!f) return [];
      for (const q of f.net.lines) {
        if (q.kind !== 'rail') continue;
        this.junction(q.a);
        this.junction(q.b);
      }
      return stations(this.plan, f).map(([q, s]): [number, number] => [q.id, s]);
    }).find(([id]) => id === l.id)?.[1] ?? null;
  }

  /** Bus lines along a road. */
  buses(l: Line): ReturnType<typeof routesOn> {
    this.refresh();
    return this.busesOf.get(l.id, () => routesOn(this.plan, l));
  }

  /** Bus stops along a road. */
  halts(l: Line): ReturnType<typeof stopsOn> {
    if (l.kind !== 'link' && l.kind !== 'street') return NONE;
    this.refresh();
    return this.stopsOf.get(l.id, () => {
      this.junction(l.a);
      this.junction(l.b);
      // Whoever wanted a stop in front of such an entrance walks to the next one.
      return stopsOn(this.plan, l).filter((q) => !this.fronts(l, q, BERTH));
    });
  }

  /** The stops of a road whose cycle paths have to go behind them or over them. */
  bays(l: Line): readonly Bay[] {
    if (l.profile === undefined || l.profile === 'path' || !paved(l)) return PLAIN;
    this.refresh();
    return this.baysOf.get(l.id, () => [...this.halts(l).map((h) => this.shape(l, h)), ...this.tramStops(l).map((h) => this.shape(l, h, true))].filter((b) => b !== null));
  }

  /** Where the masts on the pavements of a street stand that trams share with cars. Null on all others. */
  poles(l: Line): Poles | null {
    if (!mixed(l) && l.profile !== 'boulevard') return null;
    this.refresh();
    return this.polesOf.get(l.id, () => {
      const stops = [...this.halts(l), ...this.tramStops(l)].map(({ side, s }) => ({ side, s, half: HOP }));
      const kept: Kept[] = [...stops, ...this.drives(l).map((d) => ({ side: d.side, s: d.s, half: d.wide / 2 + FLARE + 0.3 }))];
      return [poles(l, 1, kept), poles(l, -1, kept)];
    });
  }

  /** Is a stop here in the way of the entrance to a dam, a park, a launch site, a large shopping centre, a zoo, an office of the Department or one of the odd places? Those have their place before there are stops. */
  private fronts(l: Line, { side, s }: { side: number; s: number }, half: number): boolean {
    return [l.right, l.left].some((b) => blocks(b?.dam, l, side, s, half) || blocksWay(b?.fair, PARK_WAY, l, side, s, half) || blocksWay(b?.pad, PAD_WAY, l, side, s, half) || blocksWay(b?.mall, MALL_WAY, l, side, s, half) || blocksWay(b?.arena, ARENA_WAY, l, side, s, half) || blocksWay(b?.zoo, ZOO_WAY, l, side, s, half) || (b?.odd && blocksWay(b.odd, SIZES[b.odd.kind].way, l, side, s, half)) || blocksWay(b?.office, OFFICE.way, l, side, s, half));
  }

  /** What a stop looks like. An island that would reach into such an entrance is none: the path rises instead, which takes less room. */
  private shape(l: Line, h: { side: number; s: number }, tram = false): Bay | null {
    const b = bay(l, h, tram);
    // Where the buses have stops of their own, the path goes straight on over a platform.
    if (b && !tram && this.plan.buses) return { side: b.side, s: b.s, island: false, platform: true };
    return b?.island && this.fronts(l, h, reachOf(b) + 1) ? { ...b, island: false, deck: false } : b;
  }

  /** Tram stops along a road. */
  tramStops(l: Line): readonly TramStop[] {
    if (!railed(l)) return NOWHERE;
    this.junction(l.a);
    this.junction(l.b);
    return tramStops(this.plan, l);
  }

  /** What stands on and around a large station. */
  private court(l: Line): readonly Item[] {
    return this.courts.get(l.id, () => [...furnish(l, this.plan.seed), ...forecourt(l, this.plan.seed, (x, z, r) => this.open(x, z, r))]);
  }

  /** Middle lines of the platforms along these lines, and of the ways to stations. */
  private decksOf(lines: readonly Line[]): Pts[] {
    const out: Pts[] = [];
    for (const l of lines) {
      if (l.layout?.gate) out.push(l.layout.gate.pts);
      const s = l.layout ? null : this.stop(l);
      if (s === null) continue;
      const [x, z, dx, dz] = along(l.pts, s);
      const way = footway(l, s);
      for (const o of [-PLATFORM_AT, PLATFORM_AT]) if (way) out.push(offset(slice(l.pts, ...way), o));
      for (const o of [-PLATFORM_AT, PLATFORM_AT]) out.push([x - dz * o - dx * PLATFORM, z + dx * o - dz * PLATFORM, x - dz * o + dx * PLATFORM, z + dx * o + dz * PLATFORM]);
    }
    return out;
  }

  cut(cx: number, cz: number): Tile {
    const { plan, land } = this;
    const x0 = cx * CH;
    const z0 = cz * CH;
    const touches = (id: number, p: readonly number[], by: number): boolean => {
      const b = this.box(id, p);
      return b.x1 + by > x0 && b.x0 - by < x0 + CH && b.z1 + by > z0 && b.z0 - by < z0 + CH;
    };
    const faces: Face[] = plan.around(x0 - REACH, z0 - REACH, x0 + CH + REACH, z0 + CH + REACH);
    const lines = new Map<number, Line>();
    const blocks: { block: Block; area: Area }[] = [];
    /** Not in this chunk, but their houses may stand right beside it. */
    const fringe: { block: Block; area: Area }[] = [];
    for (const f of faces) {
      for (const b of f.net.blocks) {
        if (!touches(b.id, b.pts, FRINGE)) continue;
        (touches(b.id, b.pts, 0) ? blocks : fringe).push({ block: b, area: f.area.get(b.id) ?? 'fields' });
      }
      for (const l of plan.lines(f)) if (touches(l.id, l.pts, l.layout ? Math.max(YARD_HALF + GATE + 14, l.layout.wall ?? 0) : l.tunnel ? WILDS : l.service ? l.half + 8 : REACH)) lines.set(l.id, l);
    }
    // The order decides which number everything gets, and the city remembers what was eaten by its number.
    blocks.sort((a, b) => a.block.id - b.block.id);
    const near = [...lines.values()].sort((a, b) => a.id - b.id);
    const nodes = new Map<number, Node>();
    for (const l of near) {
      // In a real city a junction may reach far along its streets.
      const r = l.free ? FAR + 6 : REACH + 6;
      for (const n of [l.a, l.b]) if (n.x > x0 - r && n.x < x0 + CH + r && n.z > z0 - r && n.z < z0 + CH + r) nodes.set(n.id, n);
    }
    const knots = [...nodes.values()].sort((a, b) => a.id - b.id);

    const g = new Painter(x0, z0, CH);
    if (plan.fence) g.green = GREEN;
    for (const { block, area } of blocks) if (area !== 'water') paintBlock(g, block, area);
    for (const { block, area } of blocks) {
      const { pads, heaps } = this.fill(block, area);
      paintPads(g, pads, heaps, area === 'harbour');
    }
    for (const l of near) {
      if (ROADS[l.kind]) {
        this.junction(l.a);
        this.junction(l.b);
      }
      if (l.kind === 'rail') {
        this.junction(l.a);
        this.junction(l.b);
        const a = buffer(this.plan, l, l.a);
        const b = buffer(this.plan, l, l.b);
        paintRails(g, l, (s) => apart(l, s, a, b));
      } else paintLine(g, l, plan.areaOf, this.bays(l), this.drives(l), this.halts(l), this.tramStops(l));
      for (const s of this.halts(l)) paintStop(g, l, s.side, s.s);
      const { gate } = l.layout ?? {};
      if (gate) paintGate(g, gate, [...this.halts(gate.line), ...this.tramStops(gate.line)], this.bays(gate.line).reduce((most, b) => Math.max(most, reachOf(b)), this.bays(gate.line).length > 0 ? ISLE + SWING : 0));
      const stop = l.kind === 'rail' && !l.layout ? this.stop(l) : null;
      const way = stop === null ? null : footway(l, stop);
      if (way) paintFootway(g, l, way);
      paintTracks(g, l, this.tramStops(l), this.bays(l));
    }
    for (const n of knots) paintNode(g, n, plan.areaOf);
    const climbs = faces.map((f) => this.climb(f)).filter((c): c is Way => c !== null && touches(c.id, c.path, REACH));
    for (const c of climbs) paintClimb(g, c.path);
    if (plan.fence) paintFence(g, plan.fence.land);
    paintWalls(g, near, land.decks(cx, cz), plan.areaOf);

    const out: Tile = { cx, cz, area: 'fields', polys: g.polys, frames: g.frames, walls: g.walls, drifts: g.drifts, items: [], signals: [], gates: [], stops: [], platforms: [], semaphores: [], points: [], floats: [], beach: false };
    const here = (it: { x: number; z: number }): boolean => Math.floor(it.x / CH) === cx && Math.floor(it.z / CH) === cz;
    const { items } = out;
    // What stands just over the edge is in the way as well.
    const beside: Item[] = [];
    const close = (it: Item): boolean => {
      const r = 5 + hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2;
      return it.x > x0 - r && it.x < x0 + CH + r && it.z > z0 - r && it.z < z0 + CH + r;
    };
    const bused = near.filter((l) => l.bused);
    for (const { block, area } of blocks) {
      let last = false;
      for (const it of this.fill(block, area).items) {
        if (inBusWay(bused, it)) continue;
        // What stands on a roof belongs to the same square as the house, even if it is already over the next one.
        if (!it.on) last = here(it);
        if (last) items.push(it);
        else if (close(it)) beside.push(it);
      }
    }
    for (const l of near) {
      const made = this.dress(l);
      const first = new Map<number, number>();
      let last = false;
      made.items.forEach((it, k) => {
        if (inBusWay(bused, it)) return;
        // A span goes with its pier, even if its middle lies in the next square.
        if (!it.on) last = here(it);
        if (!last) {
          if (close(it)) beside.push(it);
          return;
        }
        // A lane knows neither its bridge nor what stands behind the hedge: there it goes without its brown sign.
        if (it.arch === ARCH.sightsign && ((land.ground(it.x, it.z) < -0.3 && !land.deck(it.x, it.z)) || [...items, ...beside].some((q) => across(it, q)))) return;
        // Where the pavement of a real city runs over the edge of ground below the street, nothing of it goes down there or stands on the brink.
        const put = settled(it, near);
        if (land.yards.some((y) => y.floor < land.streets(put.x, put.z) && inYard(y, put.x, put.z, BRINK))) return;
        first.set(k, items.length);
        items.push(put);
      });
      for (const s of made.stops) {
        const item = first.get(s.item);
        if (item !== undefined) out.stops.push(s.tram ? { item, line: l, side: s.side, s: s.s, tram: true } : { item, line: l, side: s.side, s: s.s });
      }
      const over = [...l.a.lines, ...l.b.lines].filter((q) => q.kind === 'fast' && !q.tunnel);
      for (const it of hang(l, this.poles(l))) {
        if (!here(it)) continue;
        // A mast below the bridge of a motorway ends under the deck.
        if ((it.arch === ARCH.trammast || it.arch === ARCH.wirepole) && over.some((q) => away(q.pts, it.x, it.z) < TOP + it.arch.w / 2)) it.sy = Math.min(it.sy, (HIGH - DECK - 0.1) / it.arch.h);
        items.push(it);
      }
    }
    for (const n of knots) if (tramArms(this.junction(n)).length > 1) for (const it of hangOver(n)) if (here(it)) items.push(it);
    for (const n of knots) {
      const j = this.junction(n);
      const rails = n.lines.filter((l) => l.kind === 'rail');
      if (rails.length === 1 && !rails[0]!.layout) {
        // The end of the line. The buffers look at the train.
        const [l] = rails as [Line];
        const { stub } = this.plan;
        const [x, z, dx, dz] = along(l.pts, l.a === n ? stub : l.length - stub);
        const f = l.a === n ? 1 : -1;
        const it: Item = { arch: ARCH.buffers, x: x - dx * f * 0.8, z: z - dz * f * 0.8, yaw: atan2(dx * f, dz * f), sx: 1, sy: 1, sz: 1, tint: 0xd9483b };
        if (here(it)) items.push(it);
      }
      if (!j.signal && !j.rail) continue;
      for (const p of fillNode(j)) {
        if (!here(p.item)) continue;
        (j.signal ? out.signals : out.gates).push({ item: items.length, node: n, arm: p.arm });
        items.push(p.item);
      }
    }
    for (const l of near) {
      if (l.layout?.goods) for (const it of this.court(l)) if (here(it)) items.push(it);
      const at = this.stop(l);
      if (at === null) continue;
      for (const { s, off, waits, way } of l.layout?.decks ?? [1, -1].map((side) => ({ s: at, off: side * PLATFORM_AT, waits: true, way: 0 }))) {
        const [x, z, dx, dz] = along(l.pts, s);
        const side = off > 0 ? 1 : -1;
        const it: Item = { arch: ARCH.platform, x: x - dz * off, z: z + dx * off, yaw: atan2(-dz * side, dx * side), sx: 1, sy: 1, sz: 1, tint: 0x3f8f86 };
        if (!here(it)) continue;
        if (waits) out.platforms.push({ item: items.length, line: l, side, s, way });
        items.push(it);
      }
      if (l.layout) for (const it of this.court(l)) if (here(it)) items.push(it);
    }
    for (const l of near) {
      if (l.kind !== 'rail') continue;
      for (const m of semaphores(l)) {
        const [x, z, dx, dz] = along(l.pts, m.s);
        // It looks at the train that comes.
        const it: Item = { arch: ARCH.railsignal, x: x - dz * m.off, z: z + dx * m.off, yaw: atan2(-dx * m.dir, -dz * m.dir), sx: 1, sy: 1, sz: 1, tint: 0xffffff };
        if (!here(it)) continue;
        out.semaphores.push({ ...m, item: items.length });
        items.push(it);
      }
    }
    for (const n of knots) {
      if (!crossing(n)) continue;
      // Where a curve leaves the main line, on the other side of it.
      const bend = n.lines.find((l) => l.kind === 'rail' && !l.open && l.length < 140);
      const main = n.lines.find((l) => l.kind === 'rail' && l !== bend && l.open);
      if (!bend || !main) continue;
      const [, , dx, dz] = along(main.pts, main.a === n ? 0 : main.length);
      const [bx, bz] = along(bend.pts, bend.length / 2);
      const f = (bz - n.z) * dx - (bx - n.x) * dz > 0 ? -5 : 5;
      const it: Item = { arch: ARCH.points, x: n.x - dz * f, z: n.z + dx * f, yaw: atan2(dx, dz), sx: 1, sy: 1, sz: 1, tint: 0xffffff };
      if (!here(it)) continue;
      out.points.push({ item: items.length, node: n });
      items.push(it);
    }
    for (const c of climbs) for (const it of c.items) if (here(it)) items.push(it);
    if (land.decks(cx, cz).length > 0) for (const l of near) if (wheeled(l) || l.kind === 'rail') this.railings(l, here, items);
    this.grow(out, blocks, near, this.decksOf(near), climbs);
    if (items.some(movable)) this.part(items, cx, cz, [...blocks, ...fringe], near, climbs);
    const barred = this.waysIn(near);
    const grounds = blocks.flatMap(({ block, area }) => (block.use || block.given || block.odd || parks(area) || area === 'harbour' ? this.fill(block, area).yards : NO_YARDS));
    letOut(items, beside, (x, z) => here({ x, z }) && !barred(x, z) && grounds.every((y) => clearOf(y, x, z, 0.4)) && this.areaAt(x, z) !== null && near.every((l) => !(wheeled(l) || l.kind === 'rail') || away(l.pts, x, z) > l.half + 0.3));
    // Out on the water a buoy marks the border.
    for (const it of plan.fence?.postsIn(cx, cz) ?? []) if (near.every((l) => !(wheeled(l) || l.kind === 'rail') || away(l.pts, it.x, it.z) > l.half + 2.2)) items.push(land.ground(it.x, it.z) < -0.2 && !land.deck(it.x, it.z) ? { ...it, arch: ARCH.buoy } : it);
    // Now the trees are where they stay.
    paintPits(g, near.filter(paved), items);
    fillWater(items, cx, cz, plan, land, this.fairways, faces, near, plan.areaOf, (l) => this.dress(l).items, this.ports);
    // Last of all, and in real cities only: what a newborn hole lives on, see crumbs.ts.
    if (plan.fence) items.push(...crumbs({ seed: plan.seed, lines: near, blocks, items, beside, free: (x, z) => !barred(x, z) && grounds.every((y) => clearOf(y, x, z, 0.6)) && this.areaAt(x, z) !== null && !land.deck(x, z) && land.ground(x, z) > -0.2 && plan.fence!.within(x, z, 1) }, cx, cz));
    items.forEach((it, k) => void (AFLOAT.has(it.arch.key) && out.floats.push(k)));
    out.area = this.main(blocks, x0, z0);
    out.beach = blocks.some((b) => b.area === 'beach');
    // Invented streets never meet like that.
    if (plan.fence) carve(out.polys, out.frames);
    return out;
  }

  /** Tells whether a place lies in the way of cars that turn into a yard. */
  private waysIn(near: readonly Line[]): (x: number, z: number) => boolean {
    const ways = near.flatMap((l) => (ROADS[l.kind] ? this.drives(l) : [])).map((d) => ({ path: [...spot(d, 0, 0), ...d.aisle], keep: d.wide / 2 + 0.6 }));
    return (x, z) => ways.some((w) => away(w.path, x, z) < w.keep);
  }

  /** Finds another place for trees and furniture that would stand in a wall, or in each other. */
  private part(items: Item[], cx: number, cz: number, blocks: readonly { block: Block; area: Area }[], near: readonly Line[], climbs: readonly Way[]): void {
    const { land } = this;
    const [x0, z0] = [cx * CH, cz * CH];
    const others: Item[] = [];
    const beside = (it: Item): void => {
      const r = 2.5 + Math.max(it.arch.w, it.arch.d) * 0.7;
      const inside = it.x >= x0 && it.x < x0 + CH && it.z >= z0 && it.z < z0 + CH;
      if (!inside && it.x > x0 - r && it.x < x0 + CH + r && it.z > z0 - r && it.z < z0 + CH + r) others.push(it);
    };
    for (const { block, area } of blocks) for (const it of this.fill(block, area).items) if (it.arch.solid || movable(it)) beside(it);
    for (const l of near) for (const it of this.dress(l).items) beside(settled(it, near));
    const decks = this.decksOf(near);
    const barred = this.waysIn(near);
    const grounds = blocks.flatMap(({ block, area }) => (block.use || block.given || block.odd || parks(area) || area === 'harbour' ? this.fill(block, area).yards : NO_YARDS));
    asunder(items, cx, cz, others, (it, x, z) => {
      if (barred(x, z)) return false;
      if ((land.ground(x, z) < -0.3 && !land.deck(x, z)) || climbs.some((c) => away(c.path, x, z) < 3.4) || decks.some((p) => away(p, x, z) < 3.4)) return false;
      // Where vehicles drive and stand nothing grows.
      if (grounds.some((y) => !clearOf(y, x, z, Math.min(1.2, (Math.max(it.arch.w, it.arch.d) * it.sx) / 2)))) return false;
      const small = it.arch.cat === 'street';
      return near.every((l) => {
        if (!wheeled(l) && l.kind !== 'rail' && l.kind !== 'river') return true;
        const now = away(l.pts, x, z) - l.half;
        // A cycle path behind a stop stays free.
        if (now < WALK && within(l, x, z, this.bays(l)) > -0.4) return false;
        if (now > WALK + 0.35) return true;
        // Trees of the pavement stay in their row or leave it for the garden. Nothing gets closer to the asphalt than it was.
        const was = away(l.pts, it.x, it.z) - l.half;
        // A bridge is over its river, and whatever stands on it may move there.
        if (small) return now > Math.max(l.kind === 'river' ? -Infinity : 0.1, Math.min(was, 0.5) - 0.01) && (l.kind !== 'rail' || now > 1.2);
        return paved(l) ? Math.abs(now - was) < 0.3 : now > 1.1 && l.kind !== 'river';
      });
    });
  }

  private readonly tops = new Map<number, number>();

  /** Height of the tallest thing that may stand in a chunk. */
  tallest(cx: number, cz: number, height: Record<Area, number>): number {
    const key = cx * 67108864 + cz;
    let top = this.tops.get(key);
    if (top !== undefined) return top;
    top = 0;
    const x = cx * CH;
    const z = cz * CH;
    for (const f of this.plan.around(x, z, x + CH, z + CH)) {
      for (const b of f.net.blocks) {
        const q = this.box(b.id, b.pts);
        if (q.x1 > x && q.x0 < x + CH && q.z1 > z && q.z0 < z + CH) top = Math.max(top, height[f.area.get(b.id) ?? 'fields']);
      }
    }
    if (this.tops.size > 6000) this.tops.clear();
    this.tops.set(key, top);
    return top;
  }

  /** Fills one block that a waiting chunk will need. The queue holds pairs, the most urgent last. False when all are done. */
  warm(queue: readonly number[]): boolean {
    for (let k = queue.length - 2; k >= Math.max(0, queue.length - 24); k -= 2) {
      const x = queue[k]! * CH;
      const z = queue[k + 1]! * CH;
      if (!this.plan.here(x - CH, z - CH, x + CH * 2, z + CH * 2)) continue;
      if (this.plan.fence) {
        if (this.advance(queue[k]!, queue[k + 1]!)) return true;
        continue;
      }
      for (const f of this.plan.around(x, z, x + CH, z + CH)) {
        for (const b of f.net.blocks) {
          const q = this.box(b.id, b.pts);
          if (this.blocks.has(b.id) || q.x1 <= x || q.x0 >= x + CH || q.z1 <= z || q.z0 >= z + CH) continue;
          this.fill(b, f.area.get(b.id) ?? 'fields');
          return true;
        }
      }
    }
    return false;
  }

  /** Roads and railways in and around the chunk of a place. */
  lines(x: number, z: number): readonly Line[] {
    this.refresh();
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    return this.around.get(cx * 67108864 + cz, () => {
      const x0 = cx * CH - REACH;
      const z0 = cz * CH - REACH;
      const size = CH + REACH * 2;
      const out = new Map<number, Line>();
      for (const f of this.plan.around(x0, z0, x0 + size, z0 + size)) {
        for (const l of this.plan.lines(f)) {
          if (!wheeled(l) && l.kind !== 'rail') continue;
          const b = this.box(l.id, l.pts);
          const by = l.service ? l.half : 0;
          if (b.x1 + by > x0 && b.x0 - by < x0 + size && b.z1 + by > z0 && b.z0 - by < z0 + size) out.set(l.id, l);
        }
      }
      return [...out.values()].sort((a, b) => a.id - b.id);
    });
  }

  /** Is this place on asphalt or on rails, or within `by` metres of them? The island of a stop is not, nor is a cycle path that is raised there. */
  onRoad(x: number, z: number, by = 0): boolean {
    for (const l of this.lines(x, z)) {
      // All of a service area belongs to the motorway, but only the carriageways are the road.
      if (away(l.pts, x, z) >= (l.service ? TOP : l.half) + by) continue;
      const bays = this.bays(l);
      if (bays.length === 0) return true;
      const [d, s, side] = locate(l.pts, x, z);
      if (!raised(l, side, s, d - by, bays)) return true;
    }
    return false;
  }

  /** Is this place where somebody drives or rides, or within `by` metres of it? */
  ridden(x: number, z: number, by = 0): boolean {
    for (const l of this.lines(x, z)) {
      const d = away(l.pts, x, z);
      if (d < l.half + by) return true;
      if (d < l.half + WALK + by && within(l, x, z, this.bays(l)) > -by) return true;
    }
    return false;
  }

  /** Metres from the edge of the cycle path behind a stop to a place on it. Below 0 anywhere else. */
  onPath(x: number, z: number): number {
    let best = -Infinity;
    for (const l of this.lines(x, z)) {
      const bays = this.bays(l);
      if (bays.length > 0) best = Math.max(best, within(l, x, z, bays));
    }
    return best;
  }

  /** What there is at a place, streets included. Null on the water and at its edge. */
  areaAt(x: number, z: number): Area | null {
    for (const f of this.plan.around(x, z, x, z)) {
      for (const b of f.net.blocks) {
        const q = this.box(b.id, b.pts);
        if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1 || !inside(b.pts, x, z)) continue;
        // In a real city an office stands on a part of its block.
        if (b.given && b.office && outside(b.office, sizeOf(b.office).half, sizeOf(b.office).deep, x, z) === 0) return b.office.branch ? 'branch' : 'bureau';
        const a = f.area.get(b.id) ?? 'fields';
        return a === 'water' || a === 'shore' ? null : a;
      }
    }
    return null;
  }

  /** What a place belongs to if a circle around it is open ground, clear of buildings, roads, tracks and water. `low` is the lowest ground that will do. */
  open(x: number, z: number, r: number, low = -0.2): Area | null {
    const { land } = this;
    if (land.ground(x, z) < low || land.steepness(x, z) > 0.25) return null;
    const near = this.lines(x, z);
    if (near.some((l) => away(l.pts, x, z) < room(l) + r) || this.decksOf(near).some((p) => away(p, x, z) < 3.4 + r)) return null;
    for (const f of this.plan.around(x, z, x, z)) {
      const home = f.net.blocks.find((b) => inside(b.pts, x, z));
      if (!home) continue;
      const area = f.area.get(home.id) ?? 'fields';
      const c = this.climb(f);
      if (c && away(c.path, x, z) < 3.4 + r) return null;
      return this.fill(home, area).boxes.some((q) => {
        const dx = x - q.x;
        const dz = z - q.z;
        return Math.abs(dx * q.ux + dz * q.uz) < q.hw + r && Math.abs(-dx * q.uz + dz * q.ux) < q.hd + r;
      }) ? null : area;
    }
    return null;
  }

  /** The area at the middle of the chunk, or whatever there is if that is a street. */
  private main(blocks: readonly { block: Block; area: Area }[], x0: number, z0: number): Area {
    for (const [u, v] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75]] as const) for (const b of blocks) if (inside(b.block.pts, x0 + u * CH, z0 + v * CH)) return b.area;
    return 'fields';
  }

  /** Railings along a line, wherever it has water beside it. */
  private railings(l: Line, here: (it: Item) => boolean, items: Item[]): void {
    const { land } = this;
    const edge = l.half + (paved(l) ? WALK : 0.7) - 0.12;
    const n = Math.floor(l.length / ARCH.railing.w);
    for (let k = 0; k < n; k++) {
      const [x, z, dx, dz] = along(l.pts, ((k + 0.5) * l.length) / n);
      for (const o of [-edge, edge]) {
        const it: Item = { arch: ARCH.railing, x: x - dz * o, z: z + dx * o, yaw: atan2(-dz, dx), sx: l.length / n / ARCH.railing.w, sy: 1, sz: 1, tint: l.kind === 'rail' ? 0x7f8c93 : 0xe9e2d2 };
        if (!here(it) || !land.deck(it.x, it.z)) continue;
        // Open where another road joins, and where the bank is right beside it.
        const out = o < 0 ? -1.6 : 1.6;
        if (land.surface(it.x - dz * out, it.z + dx * out) < -0.3) items.push(it);
      }
    }
  }

  /** Trees, rocks and flowers, one cell of the ground after the other. */
  private grow(out: Tile, blocks: readonly { block: Block; area: Area }[], near: readonly Line[], decks: readonly Pts[], climbs: readonly Way[]): void {
    const { land, plan } = this;
    const { seed } = plan;
    const ends = near.flatMap((l) => [l.a, l.b]).filter((n) => turning(n));
    /** Only what stands in this chunk or right beside it. A hill of a real city has houses for many chunks. */
    const [mx, mz, reach] = [(out.cx + 0.5) * CH, (out.cz + 0.5) * CH, CH / 2 + THICK];
    const walls = new Map(blocks.map(({ block, area }) => [block, this.fill(block, area).boxes.filter((q) => Math.abs(q.x - mx) < reach + q.hw + q.hd && Math.abs(q.z - mz) < reach + q.hw + q.hd)]));
    const drive = this.waysIn(near);
    for (let a = 0; a < CELLS; a++) {
      for (let b = 0; b < CELLS; b++) {
        const i = out.cx * CELLS + a;
        const j = out.cz * CELLS + b;
        const x = (i + 0.15 + 0.7 * hash01(seed, i, j, 713)) * CELL;
        const z = (j + 0.15 + 0.7 * hash01(seed, i, j, 714)) * CELL;
        const home = blocks.find((c) => inside(c.block.pts, x, z));
        if (!home) continue;
        const high = home.area === 'mountain' ? land.ground(x, z) : 0;
        const kind = wild(home.area, seed, i, j, high, high > 0 ? land.steepness(x, z) : 0);
        if (!kind) continue;
        const [key, scale, tint] = kind;
        const arch = ARCH[key];
        const r = (Math.min(arch.w, arch.d) * scale) / 2;
        if (land.ground(x, z) < -0.35 || drive(x, z)) continue;
        if (climbs.some((c) => away(c.path, x, z) < 3.4 + r || c.items.some((q) => hypot(q.x - x, q.z - z) < r + q.arch.w * 0.6 + 0.6))) continue;
        if (decks.some((p) => away(p, x, z) < 3.4 + r)) continue;
        if (near.some((l) => away(l.pts, x, z) < room(l) + r * 0.6)) continue;
        if (ends.some((n) => hypot(n.x - x, n.z - z) < round(n) + 1 + r)) continue;
        if (walls.get(home.block)!.some((q) => {
          const dx = x - q.x;
          const dz = z - q.z;
          return Math.abs(dx * q.ux + dz * q.uz) < q.hw + r && Math.abs(-dx * q.uz + dz * q.ux) < q.hd + r;
        })) continue;
        out.items.push({ arch, x, z, yaw: (hash(seed, i, j, 715) % 628) / 100, sx: scale, sy: scale, sz: scale, tint });
      }
    }
  }
}

/** Wider than half of any tree that grows wild. */
const THICK = 16;
/** A strip of green between two lanes of a real street has at least this many metres. */
const GREEN = 15;

/** The road up a mountain. */
interface Way {
  id: number;
  path: Pts;
  items: Item[];
}

/** How far trees keep from the middle of a line. */
function room(l: Line): number {
  switch (l.kind) {
    case 'link':
    case 'street':
      return l.half + WALK + 0.4;
    case 'lane':
    case 'route':
    case 'river':
      return l.half + 1.2;
    case 'rail':
      return l.half + 1.5;
    case 'shore':
      return 4;
    case 'fast':
    case 'ramp':
      return l.half;
    default:
      return 0.4;
  }
}
