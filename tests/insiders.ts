/**
 * Watches a run and notes everything that gets into something else: people and cars in houses, stalls and
 * benches, animals in fences, and what the hole has let go of. It only looks at what stands where. Vehicles
 * among themselves have a watch of their own, see overlaps.ts.
 */
import type { Archetype } from '../src/sim/archetypes';
import type { Act } from '../src/sim/folk';
import type { Game } from '../src/sim/game';
import type { Walker } from '../src/sim/people';
import { saddled } from '../src/sim/saddles';
import { SEATS } from '../src/sim/plan/folk';
import { Wall } from '../src/sim/solids';
import { CH } from '../src/sim/terrain';
import type { Car } from '../src/sim/traffic';
import { State, type Obj } from '../src/sim/world';
import { SLACK, apart, hull, inside, kindOf, label, layers, meant, reach, stand, trifle, type Outline, type Solid } from './inside';

/** How two things got into each other. */
export type Cause = 'appearing' | 'moving' | 'let go';

export interface Meeting {
  cause: Cause;
  kinds: string;
  keys: string;
  /** What the one that moved was doing. */
  doing: string;
  from: number;
  last: number;
  /** Seconds inside each other, and how deep at most. */
  time: number;
  deep: number;
  x: number;
  z: number;
  /** Was any of it in the picture? */
  seen: boolean;
}

export interface Log {
  meetings: Meeting[];
  hours: number;
}

interface Mover {
  obj: Obj;
  doing: string;
  walker: Walker | null;
  car: Car | null;
}

/** Seconds between two looks, and seconds apart before the same two count again. */
const EVERY = 0.2;
const PAUSE = 1;
/** Seconds after which nobody can say any more that something has just appeared. */
const NEW = 0.45;
/** Metres along the side of a cell of the grid. */
const CELL = 14;

function solid(o: Obj): Solid & { act: Act } {
  return { act: o.act, arch: o.arch, x: o.x, z: o.z, y: o.y, yaw: Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy)), sx: o.sx, sy: o.sy, sz: o.sz };
}

/** Whoever sits on a bench is this far inside the outline of table and benches, and still is when they get up. */
const BENCH = 0.5;
/** Is this where they have been sitting until now? */
const rises = (w: Walker | null | undefined, o: Obj): boolean => w?.seat instanceof Wall && w.seat.o === o && (SEATS.has(o.arch.key) || o.arch.key === 'beertable');

const upright = (o: Obj): boolean => 1 - 2 * (o.qx * o.qx + o.qz * o.qz) > 0.9;
const reachOf = (o: Obj): number => (upright(o) ? reach(solid(o)) : Math.hypot(o.arch.w * o.sx, o.arch.h * o.sy, o.arch.d * o.sz));

/** Something that lies on its side counts as the box around it, seen from above. */
function lying(o: Obj): { hull: Outline; high: number; low: number } {
  const points: [number, number][] = [];
  let [low, high] = [Infinity, -Infinity];
  const { qx, qy, qz, qw } = o;
  for (let k = 0; k < 8; k++) {
    const x = ((k & 1 ? 1 : -1) * o.arch.w * o.sx) / 2;
    const y = k & 2 ? o.arch.h * o.sy : 0;
    const z = ((k & 4 ? 1 : -1) * o.arch.d * o.sz) / 2;
    points.push([
      o.x + (1 - 2 * (qy * qy + qz * qz)) * x + 2 * (qx * qy - qw * qz) * y + 2 * (qx * qz + qw * qy) * z,
      o.z + 2 * (qx * qz - qw * qy) * x + 2 * (qy * qz + qw * qx) * y + (1 - 2 * (qx * qx + qy * qy)) * z,
    ]);
    const h = o.y + 2 * (qx * qy + qw * qz) * x + (1 - 2 * (qx * qx + qz * qz)) * y + 2 * (qy * qz - qw * qx) * z;
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  return { hull: hull(points), low, high };
}

/** How deep two objects of a running game are inside each other. */
export function within(a: Obj, b: Obj): number {
  const [p, q] = [upright(a), upright(b)];
  if (p && q) return inside(solid(a), solid(b));
  if (!p && !q) {
    const [s, t] = [lying(a), lying(b)];
    return s.low < t.high - SLACK && t.low < s.high - SLACK ? apart(s.hull, t.hull) : 0;
  }
  const [s, t] = p ? [solid(a), lying(b)] : [solid(b), lying(a)];
  const y = s.y ?? 0;
  let worst = 0;
  for (const l of layers(s.arch.key)) if (y + l.low * s.sy < t.high - SLACK && t.low < y + l.high * s.sy - SLACK) worst = Math.max(worst, apart(stand(l.hull, s), t.hull));
  return worst;
}

/** What somebody on foot or a car is busy with. */
function errand(w: Walker): string {
  return w.mode === 'walk' && w.halt ? 'to a stop' : w.dash ? 'dash' : w.mode;
}

function duty(c: Car): string {
  if (c.crash > 0) return 'crash';
  if (c.duty) return 'siren';
  if (c.aside) return 'aside';
  if (c.halt) return 'bus stop';
  if (c.swing > 0) return 'turning round';
  if (c.turn >= 0) return 'junction';
  return 'driving';
}

export class Inside {
  private readonly open = new Map<string, Meeting>();
  private readonly ids = new WeakMap<object, number>();
  /** Since when each object is moved by the same walker or car. */
  private readonly born = new Map<Obj, { arch: Archetype; t: number; by: object }>();
  /** Everything that the solver has moved. */
  private readonly thrown = new Set<Obj>();
  private next = 1;
  private t = 0;
  private wait = 0;

  constructor(
    private readonly game: Game,
    readonly log: Log = { meetings: [], hours: 0 },
  ) {}

  private id(o: object): number {
    let n = this.ids.get(o);
    if (!n) this.ids.set(o, (n = this.next++));
    return n;
  }

  /** Call after every step. */
  look(dt: number): void {
    this.t += dt;
    this.log.hours += dt / 3600;
    this.wait -= dt;
    const { game } = this;
    for (const b of game.bodies.list) if (b.active) this.thrown.add(b.obj);
    const movers: Mover[] = [];
    const add = (obj: Obj, by: object, doing: string, walker: Walker | null = null, car: Car | null = null): void => {
      const old = this.born.get(obj);
      if (old?.by !== by || old.arch !== obj.arch) this.born.set(obj, { arch: obj.arch, t: this.t, by });
      movers.push({ obj, doing, walker, car });
    };
    for (const w of game.people.list) if (w.active && w.mode !== 'fly') add(w.obj, w, errand(w), w);
    for (const c of game.traffic.cars) if (c.active) add(c.obj, c, duty(c), null, c);
    const { rover } = game.field;
    if (rover.obj) add(rover.obj, rover, 'crawler');
    if (this.wait > 0) return;
    this.wait = EVERY;

    const herd = new Set<Obj>();
    for (const c of game.world.chunks.values()) {
      for (const k of c.herd) {
        const o = c.objs[k];
        if (o?.state !== State.Still) continue;
        herd.add(o);
        movers.push({ obj: o, doing: 'grazing', walker: null, car: null });
      }
    }
    const grid = new Map<string, Mover[]>();
    for (const m of movers) {
      const key = `${Math.floor(m.obj.x / CELL)} ${Math.floor(m.obj.z / CELL)}`;
      const cell = grid.get(key);
      if (cell) cell.push(m);
      else grid.set(key, [m]);
    }
    const rubble = game.world.strays.filter((o) => o.state === State.Still);
    for (const m of movers) {
      const [cx, cz] = [Math.floor(m.obj.x / CELL), Math.floor(m.obj.z / CELL)];
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const n of grid.get(`${i} ${j}`) ?? []) if (this.id(n.obj) > this.id(m.obj)) this.pair(m, n.obj, n);
      this.statics(m.obj, (o) => void (!herd.has(o) && this.pair(m, o, null)));
      for (const o of rubble) this.pair(m, o, null);
    }
    for (const o of rubble) {
      const m: Mover = { obj: o, doing: 'lies there', walker: null, car: null };
      this.statics(o, (q) => void (!herd.has(q) && this.pair(m, q, null)));
      for (const q of rubble) if (this.id(q) > this.id(o)) this.pair(m, q, null);
    }
    for (const [key, e] of this.open) if (this.t - e.last > PAUSE) this.open.delete(key);
  }

  /** Everything of the plan that is close enough to touch. */
  private statics(o: Obj, visit: (q: Obj) => void): void {
    const { world } = this.game;
    const by = reachOf(o) + 13;
    for (let cx = Math.floor((o.x - by) / CH); cx <= Math.floor((o.x + by) / CH); cx++) {
      for (let cz = Math.floor((o.z - by) / CH); cz <= Math.floor((o.z + by) / CH); cz++) {
        for (const q of world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH)?.objs ?? []) if (q && q !== o && q.state === State.Still) visit(q);
      }
    }
  }

  private pair(m: Mover, o: Obj, other: Mover | null): void {
    const a = m.obj;
    const r = reachOf(a) + reachOf(o);
    if (Math.abs(a.x - o.x) > r || Math.abs(a.z - o.z) > r || this.fine(m, o, other)) return;
    const deep = within(a, o);
    if (deep <= SLACK || (deep < BENCH && (rises(m.walker, o) || rises(other?.walker, a)))) return;
    const [p, q] = [this.id(a), this.id(o)];
    const key = p < q ? `${p} ${q}` : `${q} ${p}`;
    let e = this.open.get(key);
    if (!e) {
      const young = [a, o].some((k) => this.t - (this.born.get(k)?.t ?? -99) < NEW);
      const rests = m.doing === 'lies there';
      const cause: Cause = rests ? 'let go' : young ? 'appearing' : 'moving';
      e = { cause, kinds: label(a.arch, o.arch), keys: label(a.arch, o.arch, (k) => k.key), doing: other ? [m.doing, other.doing].sort().join(', ') : `${m.doing}${this.thrown.has(o) ? ', thrown there' : ''}`, from: this.t, last: this.t, time: 0, deep: 0, x: a.x, z: a.z, seen: false };
      this.open.set(key, e);
      this.log.meetings.push(e);
    }
    e.last = this.t;
    e.time += EVERY;
    e.deep = Math.max(e.deep, deep);
    e.seen ||= this.game.world.shown(a.x, a.z);
  }

  /** Meant to be like that. */
  private fine(m: Mover, o: Obj, other: Mover | null): boolean {
    const a = m.obj;
    if (meant(solid(a), solid(o)) || trifle(a.arch) || trifle(o.arch)) return true;
    // Vehicles in the traffic among themselves have a test of their own.
    if (m.car && other?.car) return true;
    const w = m.walker ?? other?.walker;
    if (w) {
      const { arch } = m.walker ? o : a;
      // Up the platform and down the stairs, or through the hall.
      if ((w.under || w.base > 0 || w.deck) && (kindOf(arch) === 'rail' || arch.key === 'terminus' || arch.key === 'station')) return true;
      // Out of their own front door, or off the saddle to bring something there.
      if (w.sent && (w.under === (m.walker ? o : a) || saddled(arch.key))) return true;
      // Through the door of a bus.
      if (arch.key === 'bus' && (w.mode === 'board' || this.t - (this.born.get(w.obj)?.t ?? -99) < 2)) return true;
    }
    return false;
  }
}
