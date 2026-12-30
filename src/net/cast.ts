/**
 * Everybody who moves through a shared city, as one page shows them. The session drives them, see
 * street.ts. They are shown a moment late, so that it is mostly known already where each of them goes
 * next, and they go straight on when nothing is heard of them.
 */
import { ARCH, ARCHETYPES } from '../sim/archetypes';
import { sortOf, type Boat } from '../sim/boats';
import type { Cast, Game } from '../sim/game';
import type { Gap } from '../sim/gaps';
import type { Car } from '../sim/traffic';
import { Coach } from '../sim/trams';
import { State, chunkKey, type Obj } from '../sim/world';
import { ALONE, Role, Sign, type Known, type Look, type Moves } from './moves';
import { MOST_CATCHES } from './protocol';

/** Seconds that everything here is shown late: the time between two messages, and a little for the network. */
export const LATE = 0.15;
/** Seconds in which somebody changes over to what was heard last. */
const TURNING = 0.1;
/** Seconds without any message after which everybody stops. */
const SILENT = 1;
/** Seconds in which something slides into the hole of somebody else. */
export const TOW = 1.2;
/** The clock of the session may seem slower by this part of a second in each second: when messages take longer than before. */
const DRIFT = 0.02;
/** Metres per second from which an animal runs. */
const RUNS = 2.5;

type Sample = Known;

/** Somebody or something that moves. */
class Actor {
  active = true;
  obj: Obj | null = null;
  /** Places it will be at or has just left. The first one is where it is now, or comes from. */
  readonly path: Sample[] = [];
  /** When it is no longer there, or somebody else takes over, and into whose hole it went. */
  until = Infinity;
  by = 0;
  heir: Actor | null = null;
  /** Our own hole has it. When the session was told so, by its clock. */
  eaten = false;
  /** It is after our hole, or was until it had enough. */
  hunts = false;
  done = false;
  told = Infinity;
  car: Car | null = null;
  boat: Boat | null = null;
  coach: Coach | null = null;
  vx = 0;
  vz = 0;
  yaw = 0;

  constructor(
    readonly id: number,
    readonly n: number,
    readonly look: Look,
    readonly from: number,
  ) {}
}

export class Streets implements Cast {
  private readonly actors = new Set<Actor>();
  private readonly ids = new Map<number, Actor>();
  private readonly shut: { time: number; at: Set<number> }[] = [];
  private catches: number[] = [];
  private sent: number[] = [];
  /** What our clock shows when that of the session is at 0. */
  private ahead = NaN;
  private heard = -Infinity;
  private shown = -Infinity;
  private born = 0;

  constructor(
    private readonly game: Game,
    /** Seconds. */
    private readonly now: () => number,
    /** The hole of another player. */
    private readonly hole: (id: number) => Gap | null,
    /** Our own number. */
    private readonly me: number,
  ) {
    game.trains.told = new Set();
  }

  /** How many there are now. */
  get count(): number {
    return this.ids.size;
  }

  /** All of them, for tests and for measuring. */
  *all(): Generator<{ id: number; role: Role; obj: Obj }> {
    for (const a of this.actors) if (a.obj && !a.eaten) yield { id: a.id, role: a.look.role, obj: a.obj };
  }

  hear(m: Moves): void {
    const ahead = this.now() - m.time;
    // The quickest message counts: the others were on their way for longer.
    const waited = Number.isFinite(this.heard) ? Math.max(0, m.time - this.heard) : 0;
    this.ahead = Number.isNaN(this.ahead) ? ahead : Math.min(ahead, this.ahead + waited * DRIFT);
    this.heard = m.time;
    if (m.shut) this.shut.push({ time: m.time, at: new Set(m.shut) });
    for (const { id, by } of m.gone) {
      const a = this.ids.get(id);
      if (!a) continue;
      a.until = m.time;
      a.by = by;
      this.ids.delete(id);
    }
    for (const { id, ...look } of m.added) {
      const a = new Actor(id, ++this.born, look, m.time);
      const old = this.ids.get(id);
      if (old) {
        old.until = m.time;
        old.heir = a;
        // Sent before the session knew that we have it. Later it means that we may not.
        if (old.eaten && m.time <= old.told) [a.eaten, a.told] = [true, old.told];
      }
      this.ids.set(id, a);
      this.actors.add(a);
    }
    for (const k of m.moved) {
      const a = this.ids.get(k.id);
      if (!a) continue;
      const last = a.path[a.path.length - 1] ?? { y: 0, turn: null, act: 0, held: 0, aid: 0, sign: 0 };
      a.path.push({ ...last, ...k });
    }
  }

  /** The numbers of those that our hole has got since the last report. */
  caught(): number[] {
    const list = this.catches.splice(0, MOST_CATCHES);
    for (const id of list) {
      const a = this.ids.get(id);
      if (a?.eaten) a.told = this.now() - this.ahead;
    }
    return list;
  }

  /** The numbers of the mixers that were sent home here. */
  dismissed(): number[] {
    return this.sent.splice(0);
  }

  update(): void {
    const { game } = this;
    if (Number.isNaN(this.ahead)) return;
    const t = (this.shown = Math.max(this.shown, Math.min(this.now() - this.ahead - LATE, this.heard + SILENT)));
    while (this.shut[0] && this.shut[0].time <= t) game.trains.told = this.shut.shift()!.at;
    for (const a of this.actors) if (a.until <= t) this.finish(a);
    game.animals.near.length = game.people.visitors.length = 0;
    for (const s of game.trains.list) {
      s.active = false;
      s.cars.length = s.loads.length = 0;
    }
    for (const s of game.trams.list) {
      s.active = false;
      s.coaches.length = 0;
    }
    const riders: Actor[] = [];
    for (const a of this.actors) {
      if (a.from > t || a.eaten || a.path.length === 0) continue;
      while (a.path[1] && a.path[1].time <= t) a.path.shift();
      if (a.look.role === Role.Rider) riders.push(a);
      else this.place(a, t);
    }
    for (const a of riders) this.ride(a);
    // Of a long train a page may only know a part.
    for (const s of game.trains.list) if (s.active) s.cars.splice(0, Infinity, ...s.cars.filter(Boolean));
    for (const s of game.trams.list) if (s.active) s.coaches = s.coaches.filter(Boolean);
  }

  offer(takes: (o: Obj, vx: number, vz: number, rail: boolean) => boolean): void {
    for (const a of this.actors) {
      const { obj: o, look, vx, vz } = a;
      // Animals belong to their chunk, and those of the sea can only be had when they come up.
      if (!o || a.eaten || look.role === Role.Animal || (look.role === Role.Boat && o.y < -0.7)) continue;
      if (!takes(o, vx, vz, look.role === Role.Rail || look.role === Role.Tram)) continue;
      a.eaten = true;
      a.obj = null;
      this.clear(a);
      this.catches.push(a.id);
    }
  }

  /** Gives back what it takes up in the lists of the game. */
  private clear(a: Actor): void {
    if (a.car) {
      a.car.active = false;
      a.car.duty = null;
      a.car.hunter = a.car.guard = false;
    }
    if (a.boat) a.boat.active = false;
    a.car = a.boat = null;
    // Whoever has just fallen in is not in the street any more, not even until the next step.
    const { visitors } = this.game.people;
    const at = a.look.role === Role.Walker ? visitors.indexOf(a as Actor & { obj: Obj }) : -1;
    if (at >= 0) visitors.splice(at, 1);
  }

  private finish(a: Actor): void {
    const { game } = this;
    this.actors.delete(a);
    const { obj: o, heir, look } = a;
    if (heir && o && heir.look.arch === look.arch && heir.look.role !== Role.Animal && look.role !== Role.Animal) {
      heir.obj = o;
      o.riders = heir.look.riders;
      if (a.car) a.car.hunter = a.car.guard = false;
      if (heir.look.role === look.role) [heir.car, heir.boat, heir.coach, a.car, a.boat] = [a.car, a.boat, a.coach, null, null];
    } else if (o && look.role !== Role.Animal) {
      const gap = heir ? null : this.hole(a.by);
      if (gap && !game.world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy)) {
        // It has fitted there, whatever this page thinks.
        o.need = Math.min(o.need, gap.r * 0.95);
        if (!game.claim(o, a.vx, a.vz, gap, TOW)) game.world.destroy(o);
      } else game.world.destroy(o);
    }
    a.obj = null;
    a.active = false;
    this.clear(a);
  }

  /** The thing that stands for somebody here. */
  private body(a: Actor, s: Sample): Obj | null {
    const { look } = a;
    const { world } = this.game;
    if (look.home) {
      const { cx, cz, index } = look.home;
      const o = world.chunks.get(chunkKey(cx, cz))?.objs[index] ?? null;
      return (a.obj = o && o.state === State.Still && o.arch.id === look.arch ? o : null);
    }
    if (a.obj) return a.obj;
    const arch = ARCHETYPES[look.arch];
    if (!arch) return null;
    const o = (a.obj = world.spawn(arch, s.x, s.z, s.yaw, look.sx, look.sy, look.sz, look.tint, State.Driven));
    o.look = look.look;
    o.job = look.job;
    o.riders = look.riders;
    o.pair = look.pair === ALONE ? null : (ARCHETYPES[look.pair]?.key ?? null);
    o.offset = look.offset;
    return o;
  }

  private place(a: Actor, t: number): void {
    const p = a.path[0]!;
    const q = a.path[1];
    const o = this.body(a, p);
    if (!o) return;
    const d = t - p.time;
    let x = p.x + p.vx * d;
    let z = p.z + p.vz * d;
    let { y, yaw } = p;
    let k = 0;
    if (q) {
      k = Math.max(0, Math.min(1, 1 - (q.time - t) / Math.min(TURNING, q.time - p.time)));
      const e = t - q.time;
      x += (q.x + q.vx * e - x) * k;
      z += (q.z + q.vz * e - z) * k;
      y += (q.y - y) * k;
      yaw += Math.atan2(Math.sin(q.yaw - yaw), Math.cos(q.yaw - yaw)) * k;
    }
    a.vx = p.vx + ((q?.vx ?? p.vx) - p.vx) * k;
    a.vz = p.vz + ((q?.vz ?? p.vz) - p.vz) * k;
    const v = Math.hypot(a.vx, a.vz);
    if (a.look.role === Role.Animal && v > 0.1) y = Math.abs(Math.sin(t * (v > RUNS ? 13 : 6) + a.n)) * o.arch.h * o.sz * (v > RUNS ? 0.16 : 0.025);
    a.yaw = yaw;
    o.x = x;
    o.y = y;
    o.z = z;
    if (p.turn || q?.turn) lean(o, p, q, k);
    else {
      o.setYaw(a.yaw);
      o.lean = o.arch.upright ? 0 : 1;
    }
    o.act = p.act;
    o.held = p.held;
    o.aid = p.aid;
    this.show(a, o, p, v);
    this.game.world.stage.moved(o);
  }

  /** Sits on something, or lies on a wagon. */
  private ride(a: Actor): void {
    const p = a.path[0]!;
    const on = this.ids.get(a.look.carrier);
    const under = on?.obj;
    // The one below may be gone already. Then it stays where it was until more is heard.
    if (!under) return;
    const o = this.body(a, { ...p, x: under.x, z: under.z });
    if (!o) return;
    const sin = 2 * (under.qx * under.qz + under.qw * under.qy);
    const cos = 1 - 2 * (under.qx * under.qx + under.qy * under.qy);
    o.x = under.x + sin * a.look.offset;
    o.z = under.z + cos * a.look.offset;
    o.y = under.y + p.y;
    if (o.arch.cat === 'people') o.setYaw(Math.atan2(sin, cos) + p.yaw);
    else {
      const [s, c] = [Math.sin(p.yaw / 2), Math.cos(p.yaw / 2)];
      [o.qx, o.qy, o.qz, o.qw] = [under.qx * c - under.qz * s, under.qw * s + under.qy * c, under.qz * c + under.qx * s, under.qw * c - under.qy * s];
      o.lean = under.lean;
    }
    o.act = p.act;
    o.held = p.held;
    o.aid = p.aid;
    [a.vx, a.vz] = [on.vx, on.vz];
    if (on.look.role === Role.Rail) this.game.trains.list[on.look.of]?.loads.push(o);
    this.game.world.stage.moved(o);
  }

  /** Whoever draws or listens looks for them in the lists of the game. */
  private show(a: Actor, o: Obj, p: Sample, v: number): void {
    const { game } = this;
    const { role, of, offset } = a.look;
    const stands = p.sign & Sign.Stop ? 0 : -1;
    if (role === Role.Car) {
      const c = (a.car ??= game.traffic.cars.find((k) => !k.active) ?? null);
      if (!c) return;
      // What the crews make of it here goes back to the session: they decide when one has had enough.
      if (a.hunts && !c.hunter) {
        a.done = true;
        this.sent.push(a.id);
      }
      const ours = of === this.me;
      a.hunts = c.hunter = ours && !a.done && o.arch === ARCH.mixer;
      c.guard = ours && o.arch === ARCH.van;
      const siren = (p.sign & Sign.Siren) !== 0;
      const there = (p.sign & Sign.There) !== 0;
      if (!siren) c.duty = null;
      else if (c.duty?.there !== there) c.duty = { x: o.x, z: o.z, near: 0, there };
      Object.assign(c, { active: true, obj: o, yaw: a.yaw, v, len: o.arch.d * o.sz, wide: o.arch.w * o.sx, doors: (p.sign >> 5) / 7, crash: p.sign & Sign.Crash ? 1 : 0, gear: p.sign & Sign.Reverse ? -1 : 1, dwell: stands });
    } else if (role === Role.Boat) {
      const b = (a.boat ??= game.boats.list.find((k) => !k.active) ?? null);
      if (b) Object.assign(b, { active: true, obj: o, kind: sortOf(o.arch.key), r: o.reach, yaw: a.yaw, v });
    } else if (role === Role.Rail) {
      const s = game.trains.list[of];
      if (!s) return;
      s.active = true;
      s.v = p.sign & Sign.Reverse ? -v : v;
      s.dwell = stands;
      s.cars[offset] = o;
    } else if (role === Role.Tram) {
      const s = game.trams.list[of];
      if (!s) return;
      s.active = true;
      s.v = v;
      s.dwell = stands;
      s.coaches[offset] = a.coach?.obj === o ? a.coach : (a.coach = new Coach(s, o, 1));
    } else if (role === Role.Walker) game.people.visitors.push(a as Actor & { obj: Obj });
    else if (role === Role.Animal && Math.hypot(o.x - game.hole.x, o.z - game.hole.z) - o.reach < game.hole.r * 2.4 + 6) game.animals.near.push(o);
  }
}

const half = (p: Sample): readonly [number, number, number, number] => (p.turn ? [p.turn[0], p.turn[1], p.turn[2], p.turn[3]] : [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);

/** Something that does not stand upright, on its way from one turn to the next. */
function lean(o: Obj, p: Sample, q: Sample | undefined, k: number): void {
  const a = half(p);
  const b = q ? half(q) : a;
  const same = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -k : k;
  const [x, y, z, w] = [0, 1, 2, 3].map((i) => a[i]! * (1 - k) + b[i]! * same) as [number, number, number, number];
  const n = Math.hypot(x, y, z, w) || 1;
  [o.qx, o.qy, o.qz, o.qw] = [x / n, y / n, z / n, w / n];
  const usual = o.arch.upright ? 0 : 1;
  const from = p.turn?.[4] ?? usual;
  o.lean = from + ((q ? (q.turn?.[4] ?? usual) : from) - from) * k;
}
