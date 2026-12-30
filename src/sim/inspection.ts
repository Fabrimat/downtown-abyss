import { defaults, type Source } from './difficulty';
/**
 * The inspection by the ministry: what the Department does at level 4 where there are streets. An inspector comes
 * in a black car, keeps a distance, and has the street in front of the hole closed. A line on the asphalt says
 * where, two seconds later barriers rise out of the ground, with one old trestle in the gap that was left.
 *
 * Only the street itself is closed, so a yard, a park or another street is always a way round. The trestle fits
 * into any hole, and with one piece gone the others sink again. Whoever just keeps pulling gets through as well,
 * and a large hole takes the barriers along. Without the car there are no more orders, and all barriers sink.
 *
 * Every step of this has an end: a block sinks by itself, and the inspector has orders for a few of them only.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Target } from './airlift';
import { ARCH } from './archetypes';
import { Box, cover, depth } from './boxes';
import { ROADS, type Line } from './plan/net';
import { ride } from './plan/streets';
import { railed } from './plan/tracks';
import { CH, WATER } from './terrain';
import type { CallUp, Car, Duty, Traffic, TrafficEnv } from './traffic';
import { State, chunkKey, type Obj, type World } from './world';

export type InspectionEvent = 'come' | 'mark' | 'shut' | 'open' | 'forced' | 'leave' | 'caught';

export interface InspectionHooks {
  inspection(e: InspectionEvent, x: number, z: number): void;
}

export interface Block {
  /** Drawn on the ground, coming up, closed, or on the way down again. */
  phase: 'none' | 'mark' | 'rise' | 'shut' | 'sink';
  line: Line | null;
  x: number;
  z: number;
  /** Along the street. */
  ux: number;
  uz: number;
  /** Half the width that is closed. */
  half: number;
  /** Seconds left in this phase, and seconds of warning that there were. */
  t: number;
  notice: number;
  /** Seconds that somebody has been pulling at it. */
  tear: number;
  readonly pieces: Piece[];
}

interface Piece {
  obj: Obj | null;
  /** Where it was put. */
  x: number;
  z: number;
  /** Its height once it stands. */
  high: number;
}

/** Blocks at the same time. */
export const BLOCKS = 2;
/** Seconds of warning, of coming up or going down, and of standing there. */
export const NOTICE_TIME = 2;
export const RISE = 0.5;
export const SHUT = 14;
/** Seconds of pulling until it gives way. */
export const TEAR = 2.4;
/** Attention from which the inspector comes, and below which the inspector leaves. */
const FROM = 4;
const UNTIL = 2.5;
/** Blocks that there are orders for, seconds between two of them, and seconds that the inspector stays. */
const ORDERS = 4;
const PAUSE = 8;
const STAY = 55;
/** Seconds until the next visit, the same if the file got too thin for this one, and after the car went down. */
const REST = 50;
const THIN = 15;
const SHOCK = 110;
/** Seconds between two looks for a street that the car can come from. */
const AGAIN = 0.1;
/** Places looked at in one go when a street is wanted. */
const LOOKS = 4;
/** Seconds that a line waits for those who are still driving over it. */
const PATIENCE = 3;
/** Seconds that the car tries to get there. */
const TRYING = 45;
/** Metres from the edge of the hole at which the car stops. */
const WATCH = 17;
/** A hole that is smaller than this is nothing for a ministry. */
const SMALL = 1.3;
/** Metres in front of the edge of the hole where a street may be closed, and metres to a junction and to a stop. */
const NEAREST = 6;
const FARTHEST = 26;
const CORNER = 5;
const STOP = 9;
/** Metres between the last barrier and the kerb. */
const KERB = 0.3;
/** What is lower than this lies on the street and is in nobody's way. */
const FLAT = 0.3;
/** How hard a car brakes in front of a line, with something to spare. */
const BRAKES = 7;
/** Part of a barrier that shows while it is still in the ground. */
const FLOOR = 0.03;

export class Inspection {
  settings: Source = defaults;
  readonly blocks: Block[] = Array.from({ length: BLOCKS }, () => ({ phase: 'none' as const, line: null, x: 0, z: 0, ux: 0, uz: 1, half: 1, t: 0, notice: NOTICE_TIME, tear: 0, pieces: [] }));
  readonly visit = { car: null as Car | null, obj: null as Obj | null, orders: 0, t: 0, fall: 0, there: false };
  private readonly duty: Duty = { x: 0, z: 0, near: 0, there: false };
  private readonly order: CallUp = { key: 'official', tint: 0x23262e, riders: 0, duty: this.duty };
  private rest = THIN;
  private pause = 0;
  /** From the first car until the end of the visit, also while the car has been left behind. */
  private visiting = false;
  private readonly spot = new Box();
  private readonly other = new Box();

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    private readonly hooks: InspectionHooks,
    private readonly traffic: Traffic,
  ) {}

  /** Is a block being announced? One warning at a time is enough. */
  get warning(): boolean {
    for (const b of this.blocks) if (b.phase === 'mark' || b.phase === 'rise') return true;
    return false;
  }

  /** Is a street closed right now? */
  get closed(): boolean {
    for (const b of this.blocks) if (b.phase === 'shut') return true;
    return false;
  }

  /** `quiet` while nobody works on the case, `busy` while somebody else gives a warning. */
  update(dt: number, h: Target, attention: number, quiet: boolean, busy: boolean, env: TrafficEnv): void {
    this.rest = Math.max(0, this.rest - dt * this.settings.tuning.pace);
    // A truce or the big operation: every street is open again.
    if (quiet) for (const b of this.blocks) this.lower(b);
    if (this.visit.car) this.watch(dt, h, attention, quiet, busy);
    else if (this.visiting && (quiet || attention < UNTIL)) this.gone(THIN);
    else if (this.visiting && (this.visit.t += dt) > STAY) this.gone(REST);
    else if (this.rest <= 0 && (this.visiting || (!quiet && attention >= FROM && h.r >= SMALL))) this.arrive(env);
    for (const b of this.blocks) if (b.phase !== 'none') this.stand(b, dt, h);
  }

  /** The car went down, on its wheels, as a wreck or on its way home. Nobody is left to give orders. */
  caught(o: Obj): boolean {
    if (o.arch !== ARCH.official) return false;
    this.gone(SHOCK);
    for (const b of this.blocks) this.lower(b);
    this.hooks.inspection('caught', o.x, o.z);
    return true;
  }

  /** What is left of a step (vx, vz) of the hole in front of a block. */
  hold(h: Target, dt: number, vx: number, vz: number): [number, number] {
    for (const b of this.blocks) {
      if (b.phase !== 'shut') continue;
      const dx = b.x - h.x;
      const dz = b.z - h.z;
      const ahead = dx * b.ux + dz * b.uz;
      const beside = Math.abs(dx * b.uz - dz * b.ux);
      const to = vx * b.ux + vz * b.uz;
      // With its middle beside the street it goes round. Over the line already, it is through.
      const pulls = beside < b.half && ahead * to > 0 && Math.abs(ahead) - h.r * 0.72 < 0.3 && Math.abs(ahead) > h.r * 0.3;
      if (pulls) {
        vx -= b.ux * to * 0.94;
        vz -= b.uz * to * 0.94;
      }
      b.tear = pulls && Math.abs(to) > 0.2 ? b.tear + dt : Math.max(0, b.tear - dt * 0.5);
    }
    return [vx, vz];
  }

  // The inspector

  private arrive(env: TrafficEnv): void {
    const { duty, visit } = this;
    duty.x = env.x;
    duty.z = env.z;
    duty.near = env.r + WATCH;
    duty.there = false;
    const car = this.traffic.spawn(env, 0.7, false, 1, this.order);
    // No street there, or no room on it: again in a moment.
    if (!car) {
      this.rest = AGAIN;
      return;
    }
    car.top = 12;
    visit.car = car;
    visit.obj = car.obj;
    visit.fall = 0;
    this.pause = Math.max(this.pause, 1);
    // Has only been left behind, and has caught up: the same visit goes on.
    if (this.visiting) return;
    this.visiting = true;
    visit.there = false;
    visit.orders = ORDERS;
    visit.t = 0;
    this.hooks.inspection('come', car.obj.x, car.obj.z);
  }

  private watch(dt: number, h: Target, attention: number, quiet: boolean, busy: boolean): void {
    const { visit, duty } = this;
    const car = visit.car!;
    const o = visit.obj!;
    if (!car.active || car.obj !== o || car.duty !== duty) {
      // On its way down: whoever swallows it says so in a moment. Else somebody drives this car by now, or it lies on its side.
      if (visit.fall === 0 && (o.state === State.Gone || o.state === State.Driven || o.arch !== ARCH.official)) {
        // The hole was faster, and the car is out of the picture. Another road leads there as well.
        visit.car = visit.obj = null;
        this.rest = 1;
        return;
      }
      visit.fall += dt;
      if (o.state !== State.Loose || o.arch !== ARCH.official || visit.fall > 5) this.gone(REST);
      return;
    }
    duty.x = h.x;
    duty.z = h.z;
    const d = Math.hypot(o.x - h.x, o.z - h.z);
    visit.t += dt;
    duty.near = h.r + WATCH;
    if (!duty.there) duty.there = car.turn < 0 && d < duty.near + 1.5;
    else if (d > duty.near + 14) duty.there = false;
    if (duty.there && !visit.there) {
      visit.there = true;
      visit.t = 0;
    }
    if (quiet || attention < UNTIL) return this.home(THIN);
    if (visit.t > (visit.there ? STAY : TRYING)) return this.home();
    this.pause -= dt * this.settings.tuning.pace;
    if (busy || this.pause > 0 || this.warning || d > duty.near + 40) return;
    // Orders are out, and nothing is left to look at.
    if (visit.orders <= 0) return this.blocks.every((b) => b.phase === 'none') ? this.home() : undefined;
    // Not every step, but some looks at once: most streets are no good, and a fast hole is past them soon.
    this.pause = 0.2;
    for (let k = 0; k < LOOKS; k++) {
      if (!this.close(h)) continue;
      visit.orders--;
      this.pause = PAUSE;
      return;
    }
  }

  /** Drives away like everybody else. */
  private home(rest = REST): void {
    const { visit } = this;
    const o = visit.obj!;
    this.gone(rest);
    this.hooks.inspection('leave', o.x, o.z);
  }

  private gone(rest: number): void {
    // Whoever still drives it goes on like everybody else.
    const { car } = this.visit;
    if (car?.duty === this.duty) car.duty = null;
    this.visit.car = this.visit.obj = null;
    this.visiting = false;
    this.rest = rest;
    // What stands may stay for its time, but nothing new closes once the inspection is over.
    for (const b of this.blocks) if (b.phase !== 'shut') this.lower(b);
  }

  // The blocks

  /** Finds a street in front of the hole and marks it. */
  private close(h: Target): boolean {
    const { rng, world } = this;
    const b = this.blocks.find((k) => k.phase === 'none');
    if (!b) return false;
    const v = Math.hypot(h.vx, h.vz);
    // Where it is going, more or less, or anywhere if it stands.
    const a = v > 0.5 ? Math.atan2(h.vz, h.vx) + rng.range(-0.7, 0.7) : rng.range(0, Math.PI * 2);
    const d = h.r + rng.range(NEAREST, FARTHEST);
    const px = h.x + Math.cos(a) * d;
    const pz = h.z + Math.sin(a) * d;
    let line: Line | null = null;
    let at = 0;
    let best = Infinity;
    for (const l of world.cutter.lines(px, pz)) {
      // Trams have no other way.
      if (!ROADS[l.kind] || l.climb || railed(l) || this.blocks.some((k) => k.phase !== 'none' && k.line === l)) continue;
      const lo = this.traffic.clear(l, 1, false) + CORNER;
      const hi = l.length - this.traffic.clear(l, 1, true) - CORNER;
      for (let s = lo; s < hi; s += 3) {
        const [x, z] = ride(l, 1, s, 0);
        const off = Math.hypot(x - px, z - pz);
        if (off >= best || Math.hypot(x - h.x, z - h.z) < h.r + NEAREST) continue;
        best = off;
        line = l;
        at = s;
      }
    }
    if (!line || best > 8) return false;
    const [x, z, ux, uz] = ride(line, 1, at, 0);
    // Not on a bridge, not at a stop, not over the rails, only where it can be seen, and not where the city has ended.
    if (world.plan.fence?.within(x, z, h.r) === false) return false;
    if (world.land.ground(x, z) < WATER + 0.3 || !world.shown(x, z)) return false;
    for (const c of world.chunks.values()) for (const k of c.halts) if (Math.hypot(k.x - x, k.z - z) < STOP + line.half) return false;
    for (const n of [line.a, line.b]) if (world.cutter.junction(n).rail && Math.hypot(n.x - x, n.z - z) < 24) return false;
    b.x = x;
    b.z = z;
    b.ux = ux;
    b.uz = uz;
    b.half = line.half - KERB;
    // Where somebody stands now, somebody will stand in two seconds.
    if (this.taken(b)) return false;
    b.phase = 'mark';
    b.line = line;
    b.t = b.notice = NOTICE_TIME * this.settings.tuning.warning;
    b.tear = 0;
    b.pieces.length = 0;
    this.hooks.inspection('mark', x, z);
    return true;
  }

  private stand(b: Block, dt: number, h: Target): void {
    b.t -= b.phase === 'shut' ? dt / this.settings.tuning.force : dt;
    if (b.phase === 'mark') {
      if (b.t > 0) return;
      // The hole has passed, or somebody stands on the line. Then not here.
      const near = Math.abs((h.x - b.x) * b.ux + (h.z - b.z) * b.uz) < h.r + 0.6 && Math.abs((h.x - b.x) * b.uz - (h.z - b.z) * b.ux) < b.half + h.r;
      if (near) b.phase = 'none';
      else if (!this.taken(b) && !this.rolling(b)) this.raise(b, h);
      else if (b.t < -PATIENCE) {
        // Then somewhere else, and soon.
        b.phase = 'none';
        this.visit.orders++;
        this.pause = Math.min(this.pause, 1);
      }
      return;
    }
    // All of them, so that none of those that are gone can be mistaken for a new one later.
    let whole = true;
    for (const p of b.pieces) if (!this.stands(p)) whole = false;
    if (b.phase !== 'sink' && !whole) {
      // Out of its place is enough, it need not be down yet. Far away it was only cleared up with everything else.
      if (Math.hypot(b.x - h.x, b.z - h.z) < h.r * 3 + b.half + 12) this.hooks.inspection('open', b.x, b.z);
      return this.lower(b);
    }
    if (b.phase === 'shut') {
      if (b.t > 0 && b.tear < TEAR) return;
      if (b.tear >= TEAR) this.hooks.inspection('forced', b.x, b.z);
      return this.lower(b);
    }
    const up = b.phase === 'rise';
    const k = clamp(up ? 1 - b.t / RISE : b.t / RISE, 0, 1);
    for (const p of b.pieces) {
      if (!this.stands(p)) continue;
      p.obj!.sy = p.high * (FLOOR + (1 - FLOOR) * k);
      this.world.stage.moved(p.obj!);
    }
    if (b.t > 0) return;
    if (up) {
      b.phase = 'shut';
      b.t = SHUT;
      this.hooks.inspection('shut', b.x, b.z);
      return;
    }
    for (const p of b.pieces) if (this.stands(p)) this.world.destroy(p.obj!);
    b.pieces.length = 0;
    b.phase = 'none';
    b.line = null;
  }

  /** Is this piece still where it was put? The hole, an echo or a machine may have it. */
  private stands(p: Piece): boolean {
    const o = p.obj;
    if (o && o.state === State.Still && o.x === p.x && o.z === p.z && (o.arch === ARCH.riser || o.arch === ARCH.trestle)) return true;
    p.obj = null;
    return false;
  }

  /** Is anybody on the line right now? */
  private taken(b: Block): boolean {
    const { spot, other } = this;
    spot.x = b.x;
    spot.z = b.z;
    spot.fx = b.ux;
    spot.fz = b.uz;
    spot.hw = b.half;
    spot.hd = 1.2;
    if (this.traffic.touching(spot) > 0) return true;
    for (const w of this.traffic.people?.exposed ?? []) if (w.active && Math.abs((w.obj.x - b.x) * b.ux + (w.obj.z - b.z) * b.uz) < 1.2 && Math.abs((w.obj.x - b.x) * b.uz - (w.obj.z - b.z) * b.ux) < b.half) return true;
    for (const o of this.world.strays) if (Math.abs(o.x - b.x) < 12 && Math.abs(o.z - b.z) < 12 && depth(spot, cover(o, other)) > 0) return true;
    // What belongs to the street: a parked car, or anything else that was pushed there.
    for (let cx = Math.floor((b.x - 12) / CH); cx <= Math.floor((b.x + 12) / CH); cx++) {
      for (let cz = Math.floor((b.z - 12) / CH); cz <= Math.floor((b.z + 12) / CH); cz++) {
        const c = this.world.chunks.get(chunkKey(cx, cz));
        if (!c) continue;
        for (const o of c.objs) if (o && Math.abs(o.x - b.x) < 12 && Math.abs(o.z - b.z) < 12 && o.arch.h * o.sy > FLAT && depth(spot, cover(o, other)) > 0) return true;
      }
    }
    return false;
  }

  /** Is a car coming that cannot stop in front of the line any more? */
  private rolling(b: Block): boolean {
    for (const c of this.traffic.cars) {
      if (!c.active || c.v < 0.5) continue;
      const { box } = c;
      const dx = b.x - box.x;
      const dz = b.z - box.z;
      const ahead = dx * box.fx + dz * box.fz;
      if (ahead < 0 || Math.abs(dx * box.fz - dz * box.fx) > b.half + box.hw) continue;
      if (ahead - box.hd - 1.2 < c.v * 0.5 + (c.v * c.v) / (2 * BRAKES)) return true;
    }
    return false;
  }

  private raise(b: Block, h: Target): void {
    const { world } = this;
    // As large as it takes to be in the way of a hole like this.
    const k = clamp(0.8 + h.r * 0.2, 1, 2.4);
    const gap = ARCH.trestle.w + 0.3;
    const side = b.half - gap / 2;
    const n = Math.max(1, Math.round(side / (ARCH.riser.w * k + 0.2)));
    const wide = side / n;
    const yaw = Math.atan2(b.ux, b.uz);
    const put = (arch: typeof ARCH.riser, off: number, sx: number, high: number, s: number, tint: number): void => {
      const o = world.spawn(arch, b.x + b.uz * off, b.z - b.ux * off, yaw, sx, high * FLOOR, s, tint, State.Still);
      world.abandon(o);
      b.pieces.push({ obj: o, x: o.x, z: o.z, high });
    };
    put(ARCH.trestle, 0, 1, 1, 1, 0xf2a03a);
    for (let q = 0; q < n; q++) {
      const off = gap / 2 + (q + 0.5) * wide;
      for (const f of [-1, 1]) put(ARCH.riser, off * f, (wide - 0.12) / ARCH.riser.w, k, Math.min(k, 1.5), 0xf4efe2);
    }
    b.phase = 'rise';
    b.t = RISE;
  }

  private lower(b: Block): void {
    if (b.phase === 'mark') b.phase = 'none';
    if (b.phase !== 'rise' && b.phase !== 'shut') return;
    // Down from where they are, also when they were still on their way up.
    b.t = b.phase === 'rise' ? RISE - Math.max(0, b.t) : RISE;
    b.phase = 'sink';
  }
}
