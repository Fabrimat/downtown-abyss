/**
 * Closed for inspection: at level 4 and 5 a crossing near the hole and the streets that meet there are closed off
 * for a while. Two masts with tape between them rise at every way in. Nobody sets out in there any more, whoever
 * is on foot walks out, and cars take another street. Parked cars, furniture and houses stay, and nobody from the
 * Department looks too closely: less that moves, but a quieter meal.
 *
 * Nothing in here holds the hole or the traffic. The tape hangs over the roofs of the vehicles, and those who
 * are inside or have no other way just drive through. There is one zone at a time, and it ends by itself.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Target } from './airlift';
import { ARCH } from './archetypes';
import { Box, cover, depth } from './boxes';
import type { People } from './people';
import { ROADS, type Line } from './plan/net';
import { away } from './plan/shape';
import { ride, type Junction } from './plan/streets';
import { railed } from './plan/tracks';
import { WATER } from './terrain';
import type { Traffic } from './traffic';
import { State, type Obj, type World } from './world';

export type QuietEvent = 'shut' | 'call' | 'open';

export interface QuietHooks {
  quiet(e: QuietEvent, x: number, z: number): void;
}

/** One way in, with a mast on both sides of the street. */
export interface Gate {
  x: number;
  z: number;
  /** Null once it is gone. */
  readonly masts: [Obj | null, Obj | null];
}

/** Most streets that one zone may close. */
export const GATES = 5;
/** Seconds that it stays, that the masts take to come up and go down, and between two calls from the loudspeaker. */
export const LAST = 40;
export const RISE = 0.6;
const CALL = 13;
/** Seconds until the next one, and until somebody looks for a place again. */
const REST = 60;
const AGAIN = 0.5;
/** Attention from which there are zones, and below which the masts are taken away. */
const FROM = 4;
const UNTIL = 3;
/** Shortest and longest street that is closed, in metres. */
const SHORT = 22;
const LONG = 130;
/** Metres between the edge of the hole and the crossing. */
const NEAREST = 14;
/** Farthest crossing, as a part of the radius of the living area. A little outside, so that a small hole finds one too. */
const REACH = 1.5;
/** Metres from the end of a street to its masts, and from the kerb. */
const SET_BACK = 2;
const KERB = 0.5;
/** Metres beside the asphalt that belong to a zone: the pavement and the houses along it. */
const BESIDE = 16;
/** Part of a mast that shows while it is still in the ground. */
const FLOOR = 0.03;
/** What the Department notices of a meal in there. */
export const HUSH = 0.5;

export class Quiet {
  readonly zone = { phase: 'none' as 'none' | 'rise' | 'shut' | 'sink', x: 0, z: 0, t: 0 };
  readonly gates: Gate[] = [];
  private readonly lines: Line[] = [];
  private readonly ids = new Set<number>();
  private rest = 20;
  private call = 0;
  private readonly spot = new Box();
  private readonly other = new Box();

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    private readonly hooks: QuietHooks,
    private readonly traffic: Traffic,
    private readonly people: People,
  ) {
    traffic.closed = people.closed = (l) => this.ids.has(l.id);
  }

  /** Is this place in the zone, on a closed street or beside it? */
  holds(x: number, z: number): boolean {
    for (const l of this.lines) if (away(l.pts, x, z) < l.half + BESIDE) return true;
    return false;
  }

  /** `off` while nobody works on the case. */
  update(dt: number, h: Target, attention: number, off: boolean, range: number): void {
    const { zone } = this;
    this.rest = Math.max(0, this.rest - dt);
    if (zone.phase === 'none') {
      if (off || this.rest > 0 || attention < FROM) return;
      this.rest = AGAIN;
      this.begin(h, range);
      return;
    }
    zone.t -= dt;
    if (zone.phase === 'shut') {
      this.call -= dt;
      if (this.call <= 0) {
        this.call = CALL;
        this.hooks.quiet('call', zone.x, zone.z);
      }
      if (zone.t > 0 && !off && attention >= UNTIL && Math.hypot(zone.x - h.x, zone.z - h.z) < range * 1.6 + LONG) return;
      zone.phase = 'sink';
      zone.t = RISE;
      this.lines.length = 0;
      this.ids.clear();
      this.hooks.quiet('open', zone.x, zone.z);
      return;
    }
    const up = zone.phase === 'rise';
    const k = clamp(up ? 1 - zone.t / RISE : zone.t / RISE, 0, 1);
    for (const g of this.gates) {
      for (const o of g.masts) {
        if (!o || !this.stands(o)) continue;
        o.sy = FLOOR + (1 - FLOOR) * k;
        this.world.stage.moved(o);
      }
    }
    if (zone.t > 0) return;
    if (up) {
      zone.phase = 'shut';
      zone.t = LAST;
      return;
    }
    for (const g of this.gates) for (const o of g.masts) if (o && this.stands(o)) this.world.destroy(o);
    this.gates.length = 0;
    zone.phase = 'none';
    this.rest = REST;
  }

  /** Is it one of the masts of a street that is closed now? The far ones are easily out of sight. */
  needs(o: Obj): boolean {
    return this.gates.some((g) => g.masts.includes(o));
  }

  /** Is this mast still where it was put, and upright? One that was tipped over lies around like everything else. */
  stands(o: Obj): boolean {
    return o.state === State.Still && o.arch === ARCH.zonepost && o.qx === 0 && o.qz === 0;
  }

  /** Looks at one crossing somewhere around the hole, and closes it if it will do. */
  private begin(h: Target, range: number): void {
    const { rng, world, zone } = this;
    const a = rng.range(0, Math.PI * 2);
    const d = h.r + rng.range(NEAREST, range * REACH);
    const roads = world.cutter.lines(h.x + Math.cos(a) * d, h.z + Math.sin(a) * d).filter((l) => ROADS[l.kind]);
    if (roads.length === 0) return;
    const line = rng.pick(roads);
    const node = rng.chance(0.5) ? line.a : line.b;
    const far = Math.hypot(node.x - h.x, node.z - h.z);
    if (far < h.r + NEAREST || far > range * REACH) return;
    const j = world.cutter.junction(node);
    if (!this.fits(j, h)) return;
    const found: Gate[] = [];
    const places: [number, number, number][] = [];
    for (const arm of j.arms) {
      const p = this.entrance(arm.line, arm.start);
      if (!p) return;
      places.push(p);
    }
    for (const arm of j.arms) {
      this.lines.push(arm.line);
      this.ids.add(arm.line.id);
    }
    j.arms.forEach((arm, k) => {
      const [x, z, yaw] = places[k]!;
      const off = arm.line.half + KERB;
      const put = (side: number): Obj => {
        const o = world.spawn(ARCH.zonepost, x + Math.cos(yaw) * off * side, z - Math.sin(yaw) * off * side, yaw, 1, FLOOR, 1, 0xfdf6e3, State.Still);
        world.abandon(o);
        return o;
      };
      found.push({ x, z, masts: [put(-1), put(1)] });
    });
    this.gates.push(...found);
    zone.x = node.x;
    zone.z = node.z;
    zone.phase = 'rise';
    zone.t = RISE;
    this.call = CALL;
    this.people.disperse(node);
    this.hooks.quiet('shut', node.x, node.z);
  }

  /** A crossing of ordinary streets, without trams, stops or bus lines, and with open streets left around the hole. */
  private fits(j: Junction, h: Target): boolean {
    const { world } = this;
    const n = j.arms.length;
    if (j.rail || n < 3 || n > GATES) return false;
    for (const { line } of j.arms) {
      if (!ROADS[line.kind] || line.kind === 'lane' || line.climb || railed(line) || line.a === line.b || line.length < SHORT || line.length > LONG) return false;
      // The hole starts outside of it, also of the houses along these streets: a quieter meal is something to go for.
      if (away(line.pts, h.x, h.z) < line.half + Math.max(BESIDE, h.r + 2) || world.cutter.buses(line).length > 0) return false;
      const end = world.cutter.junction(line.a === j.node ? line.b : line.a);
      // Somewhere to go for those who leave: at least two other streets begin where this one ends.
      if (end.rail || end.arms.length < 3) return false;
    }
    for (const c of world.chunks.values()) for (const k of c.halts) if (j.arms.some((a) => a.line === k.line)) return false;
    // Never the only food around.
    let open = 0;
    for (const l of world.cutter.lines(h.x, h.z)) if (ROADS[l.kind] && !j.arms.some((a) => a.line === l)) open++;
    return open >= n;
  }

  /** Where the masts of a street stand: at its far end, free of everything. Middle of the street and heading. */
  private entrance(line: Line, start: boolean): [number, number, number] | null {
    const { world, spot, other } = this;
    // Seen from outside, on the way in.
    const dir = start ? -1 : 1;
    const from = this.traffic.clear(line, dir, false) + SET_BACK;
    const off = line.half + KERB;
    spot.hw = ARCH.zonepost.w / 2 + 0.1;
    spot.hd = ARCH.zonepost.d / 2 + 0.1;
    for (let s = from; s < Math.min(from + 9, line.length / 2); s += 1.5) {
      const [x, z, ux, uz] = ride(line, dir, s, 0);
      spot.fx = ux;
      spot.fz = uz;
      let free = true;
      for (const side of [-1, 1]) {
        spot.x = x + uz * off * side;
        spot.z = z - ux * off * side;
        const chunk = world.chunkAt(spot.x, spot.z);
        if (!chunk || world.land.ground(spot.x, spot.z) < WATER + 0.3) return null;
        // Another road may come close, or a way for cycles behind a stop.
        if (world.cutter.ridden(spot.x, spot.z, spot.hw)) free = false;
        for (const o of chunk.objs) if (o && o.arch.cat !== 'people' && Math.abs(o.x - spot.x) < o.reach + 1 && Math.abs(o.z - spot.z) < o.reach + 1 && depth(spot, cover(o, other)) > 0) free = false;
        for (const o of world.strays) if (Math.abs(o.x - spot.x) < o.reach + 1 && Math.abs(o.z - spot.z) < o.reach + 1 && depth(spot, cover(o, other)) > 0) free = false;
      }
      if (free) return [x, z, Math.atan2(ux, uz)];
    }
    return null;
  }
}
