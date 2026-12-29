/**
 * What becomes of the odd things that a town is proud of, once the hole is there:
 *
 * - the largest ball of wool rolls away down the road, unwinds, and leaves its thread behind,
 * - the bird of the cuckoo clock calls the hours much too fast, and goes on with it on its way down,
 * - the row of dominoes falls, one after the other, up to the one that is as tall as a house.
 *
 * Nothing has to be kept but which stones have fallen: all else follows from what is missing in the city.
 */
import { TAU, clamp } from '../core/math';
import { ARCH, type ArchKey } from './archetypes';
import type { People } from './people';
import { BALL, CLOCK, NEST, ROUND, SECOND, STONE, STONE_ROW, type Odd, type OddKey } from './plan/oddities';
import { ROADS, type Line, type Node } from './plan/net';
import { along, lengthOf, type Pts } from './plan/shape';
import { siteOf, yawAt } from './plan/site';
import { CH } from './terrain';
import type { Guest } from './traffic';
import { State, type Obj, type World } from './world';

/**
 * `wool`, `cuckoo`, `domino`: here is the largest one in the world, and with a 2 the second largest.
 * `roll`: the ball is on its way. `rest`: nothing is left on it. `caught`: the hole has got it. `thread`: and all of the thread.
 * `chime`: the clock has lost count. `call`: the bird says so. `swansong`: the clock is in the hole.
 * `push`: the first stone falls. `stone`: one more. `slam`: the last one. `row`: and nobody has left out any.
 */
export type OddEvent = OddKey | `${OddKey}2` | 'roll' | 'rest' | 'caught' | 'thread' | 'chime' | 'call' | 'swansong' | 'push' | 'stone' | 'slam' | 'row';

export interface OddHooks {
  odd(e: OddEvent, x: number, z: number, n: number): void;
  /** Something is crushed. */
  crushed(o: Obj): void;
  /** Something is pushed out of the way. */
  thrown(o: Obj, vx: number, vz: number): void;
}

type Target = { x: number; z: number; r: number };

/** So close to a place things are looked at, and so close its sign can be read. */
const NEAR = 260;
const READ = 34;
const LOOK = 0.25;

/** One of the three places: which one is nearby, and what is left of it. */
abstract class Place {
  protected q: Odd | null = null;
  protected look = 0;
  private read = false;

  constructor(
    private readonly kind: OddKey,
    protected readonly world: World,
    protected readonly people: People,
    protected readonly hooks: OddHooks,
  ) {}

  /** Another one of its kind is closer now. */
  protected abstract reset(q: Odd): void;
  /** What everybody comes to see, as the plan has put it there. */
  protected abstract sight(): Obj | null | undefined;

  /** The place, if the hole is anywhere near it. */
  protected here(dt: number, h: Target): Odd | null {
    const q = this.world.odds[this.kind];
    if (!q) return null;
    if (q.id !== this.q?.id) {
      this.reset(q);
      this.q = q;
      this.read = false;
      this.look = 0;
    }
    // A large hole sees further.
    if (Math.hypot(q.x - h.x, q.z - h.z) > NEAR + h.r * 6) return null;
    this.look -= dt;
    return q;
  }

  /** Every quarter of a second is enough. */
  protected due(): boolean {
    if (this.look > 0) return false;
    this.look = LOOK;
    return true;
  }

  /** Tells once what the board says. */
  protected boast(q: Odd, h: Target): void {
    if (this.read || Math.hypot(q.x - h.x, q.z - h.z) > READ + h.r * 3 || !this.sight()) return;
    this.read = true;
    this.hooks.odd(q.first ? q.kind : `${q.kind}2`, q.x, q.z, 0);
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  protected piece(key: ArchKey, a: number, b: number): Obj | null | undefined {
    const [x, z] = siteOf(this.q!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** What stands still within `r` metres of a place, in the city or without a place of its own. */
  protected around(x: number, z: number, r: number): Obj[] {
    const out: Obj[] = [];
    const look = (o: Obj | null): void => {
      if (o && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < r) out.push(o);
    };
    for (let i = Math.floor((x - r) / CH); i <= (x + r) / CH; i++) for (let j = Math.floor((z - r) / CH); j <= (z + r) / CH; j++) this.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH)?.objs.forEach(look);
    this.world.strays.forEach(look);
    return out;
  }
}

/** Metres of thread on a ball, and the least that a road has to be good for. */
export const THREAD = 160;
export const SHORT = 50;
/** So far from the edge of the hole the ball begins to roll. */
const SHY = 5;
/** Metres per second at most, how quickly it gets there, and how it slows down at the end. In a relaxed run it takes its time. */
const FASTEST = 10;
export const LEISURE = 7.5;
const PUSH = 5;
const DRAG = 0.6;
/** However much is in its way, it goes on at this pace until its thread runs out. */
const CRAWL = 2;
/** It stops so many metres before a level crossing. */
const TRACKS = 14;
/** What is left of its size when all of the thread is off. */
const CORE = 0.15;
/** Corners are cut by so many metres. */
const BEND = 3;
/** The ball flattens what is smaller than this, and pushes away what is no larger than the other. */
const SOFT = 1.2;
const LARGE = 2.6;
/** This much of the thread counts as all of it, because some of it always gets lost, and at least so many pieces. */
const ENOUGH = 0.9;
const LONG = 12;

class Wool extends Place {
  /** `held`: something pulls it into the hole from further away. */
  phase: 'none' | 'ready' | 'roll' | 'held' | 'rest' | 'done' = 'none';
  /** Turn of the ball. */
  roll = 0;
  ball: Obj | null = null;
  /** For the traffic: the ball, and how fast it is. */
  readonly guest: Guest = { obj: null as unknown as Obj, vx: 0, vz: 0 };
  /** The piece of thread under the ball, null if the hole has had it already. */
  private last: Obj | null | undefined;
  /** How many pieces lie on the road, or did, and how many of them the hole has had. */
  private laid = 0;
  private eaten = 0;
  private way: Pts = [];
  private long = 0;
  private at = 0;
  private v = 0;
  /** What the traffic has been told about its speed. */
  private told = 0;
  private full = 1;

  constructor(
    world: World,
    people: People,
    hooks: OddHooks,
    private readonly relaxed: boolean,
  ) {
    super('wool', world, people, hooks);
  }

  protected reset(): void {
    // The one of the last town goes on rolling only as long as somebody sees it.
    if (this.phase === 'roll' && this.ball) this.world.destroy(this.ball);
    this.phase = 'ready';
    this.ball = null;
    this.last = undefined;
    this.laid = this.eaten = this.roll = 0;
  }

  protected sight(): Obj | null | undefined {
    return this.piece('woolball', ...BALL);
  }

  update(dt: number, h: Target): void {
    // It may be far from its town by now, with another one closer.
    if (this.phase === 'roll') this.rolling(dt, h);
    if (this.phase === 'roll') return;
    if (this.phase === 'held') {
      if (this.ball?.state === State.Loose && this.ball.arch === ARCH.woolball) return;
      // It got away, and lies wherever it was dropped.
      this.ball = null;
      this.phase = 'done';
      // The hole may have had all of the thread by then.
      this.settle(h.x, h.z);
    }
    const q = this.here(dt, h);
    if (!q) return;
    this.boast(q, h);
    if (this.phase !== 'ready' || !this.due()) return;
    const o = this.sight();
    if (o === null) this.phase = 'done';
    else if (o && o.state === State.Still && Math.hypot(o.x - h.x, o.z - h.z) < h.r + ROUND * o.sx + SHY) this.start(q, o, h);
  }

  /** Lets it roll. For the developer tools. False when there is none nearby. */
  push(h: Target): boolean {
    const o = this.q && this.phase === 'ready' ? this.sight() : null;
    return o ? this.start(this.q!, o, h) : false;
  }

  private start(q: Odd, o: Obj, h: Target): boolean {
    // Down the road to the side where the hole is not.
    let best: Pts = [];
    let most = 0;
    for (const side of [1, -1]) {
      const way = this.route(q, side);
      const long = lengthOf(way);
      if (long < SHORT) continue;
      let free = Infinity;
      for (let s = 0; s < Math.min(long, 45); s += 3) {
        const [x, z] = along(way, s);
        free = Math.min(free, Math.hypot(x - h.x, z - h.z) - h.r);
      }
      const score = 100 + free * 4 + Math.min(long, THREAD) * 0.2;
      if (score <= most) continue;
      most = score;
      best = way;
    }
    if (best.length === 0) {
      this.phase = 'done';
      return false;
    }
    const { x, z, tint } = o;
    this.full = q.first ? 1 : SECOND;
    // The ball leaves the plan and becomes one that can move.
    this.world.destroy(o);
    const ball = this.world.spawn(ARCH.woolball, x, z, yawAt(q, 0, -1), this.full, this.full, this.full, tint, State.Still);
    this.world.abandon(ball);
    this.ball = this.guest.obj = ball;
    this.guest.vx = this.guest.vz = 0;
    this.way = best;
    this.long = Math.min(THREAD, lengthOf(best));
    this.at = this.v = this.told = this.roll = 0;
    this.last = undefined;
    this.laid = this.eaten = 0;
    this.phase = 'roll';
    this.hooks.odd('roll', x, z, 0);
    return true;
  }

  /** From the roof to the road, and along it, to the right (1) or to the left (-1) as one sees it from the place. */
  private route(q: Odd, side: number): Pts {
    const [a, b] = BALL;
    const out: Pts = [...siteOf(q, a, b), ...siteOf(q, a, b - 7), ...siteOf(q, a + side * 3, 1)];
    let line = q.line;
    let dir = q.side * side;
    // Not from the very end of a road: the crossing is as good.
    let s = clamp(q.s + q.side * (a + side * 9), 2, line.length - 2);
    let left = THREAD + 10 - lengthOf(out);
    const seen = new Set<number>();
    for (let n = 0; n < 12 && left > 0; n++) {
      seen.add(line.id);
      const end = dir > 0 ? line.length : 0;
      const node = dir > 0 ? line.b : line.a;
      this.world.plan.around(node.x - 1, node.z - 1, node.x + 1, node.z + 1);
      const tracks = node.lines.some((l) => l.kind === 'rail');
      const run = Math.min(left, Math.max(0, Math.abs(end - s) - (tracks ? TRACKS : 0)));
      for (let t = 0; t < run; t += 3) out.push(...this.on(line, s + dir * t));
      out.push(...this.on(line, s + dir * run));
      left -= run;
      // The last road may be shorter than that.
      while (tracks && out.length > 6 && Math.hypot(out[out.length - 2]! - node.x, out[out.length - 1]! - node.z) < TRACKS) out.length -= 2;
      if (left <= 0 || tracks) break;
      const next = this.onward(line, dir, node, seen);
      if (!next) break;
      line = next;
      dir = line.a === node ? 1 : -1;
      s = dir > 0 ? 0 : line.length;
    }
    return out;
  }

  private on(line: Line, s: number): [number, number] {
    const [x, z] = along(line.pts, clamp(s, 0, line.length));
    return [x, z];
  }

  /** Straight on, as far as there is a way. Never up a mountain or back. */
  private onward(line: Line, dir: number, node: Node, seen: ReadonlySet<number>): Line | null {
    const [, , dx, dz] = along(line.pts, dir > 0 ? line.length : 0);
    let best: Line | null = null;
    let most = -0.4;
    for (const l of node.lines) {
      if (seen.has(l.id) || !ROADS[l.kind] || l.climb) continue;
      const ahead = l.a === node;
      const [, , ex, ez] = along(l.pts, ahead ? 0 : l.length);
      const straight = (dx * ex + dz * ez) * dir * (ahead ? 1 : -1);
      if (straight <= most) continue;
      most = straight;
      best = l;
    }
    return best;
  }

  /** Where the ball is after so many metres, with its corners cut. */
  private spot(s: number): [number, number] {
    const { way, long } = this;
    let [x, z] = [0, 0];
    // Not at its two ends, or it would jump there.
    const bend = Math.max(0, Math.min(BEND, s, long - s));
    for (const by of [-bend, 0, bend]) {
      const [px, pz] = along(way, clamp(s + by, 0, long));
      x += px / 3;
      z += pz / 3;
    }
    return [x, z];
  }

  /** The hole has got it. */
  private caught(o: Obj): void {
    this.ball = null;
    this.phase = 'done';
    this.hooks.odd('caught', o.x, o.z, 0);
    this.settle(o.x, o.z);
  }

  swallowed(o: Obj): void {
    if (o === this.ball && (this.phase === 'roll' || this.phase === 'held')) this.caught(o);
    if (o.arch !== ARCH.yarn) return;
    if (o === this.last) this.last = null;
    // What is left of the ball of another town does not count.
    if (this.phase === 'ready') return;
    this.eaten++;
    this.settle(o.x, o.z, o);
  }

  /** Tells it once when the hole has had all of the thread, or all that nobody has cleared away. */
  private settle(x: number, z: number, now?: Obj): void {
    // Of a ball that was caught early there is not much to be proud of.
    if (this.phase === 'roll' || this.laid === 0 || this.eaten < LONG) return;
    if (this.eaten < this.laid * ENOUGH && this.world.strays.some((s) => s !== now && s.arch === ARCH.yarn && s.state === State.Still)) return;
    this.eaten = -Infinity;
    this.hooks.odd('thread', x, z, 0);
  }

  private rolling(dt: number, h: Target): void {
    const o = this.ball;
    // The hole has it, or it was tidied away out of sight.
    if (!o || o.state !== State.Still || o.arch !== ARCH.woolball) {
      if (o?.state === State.Loose && o.arch === ARCH.woolball) {
        // A gulp reaches further than the edge. Then it counts once it is down.
        if (Math.hypot(o.x - h.x, o.z - h.z) < h.r + 4) this.caught(o);
        else this.phase = 'held';
        return;
      }
      this.ball = null;
      this.phase = 'done';
      return;
    }
    const { guest, world } = this;
    if (Math.hypot(o.x - h.x, o.z - h.z) > NEAR) {
      // Nobody sees how it ends.
      world.destroy(o);
      this.ball = null;
      this.phase = 'done';
      return;
    }
    // A car that it has run into has taken some of its speed.
    const kept = this.told > 0.01 ? Math.min(1, Math.hypot(guest.vx, guest.vz) / this.told) : 1;
    const left = this.long - this.at;
    const stop = Math.max(0.5, Math.sqrt(2 * DRAG * left));
    this.v = Math.min(stop, this.relaxed ? LEISURE : FASTEST, Math.max(CRAWL, this.v * kept + PUSH * dt));
    const by = Math.min(left, this.v * dt);
    this.at += by;
    const [x, z] = this.spot(this.at);
    const [ax, az] = this.spot(this.at + 1);
    const ahead = Math.hypot(ax - x, az - z);
    if (ahead > 0.05) o.setYaw(Math.atan2(ax - x, az - z));
    // What is on it goes by the volume of the ball.
    const size = this.full * Math.max(CORE, Math.cbrt(1 - this.at / this.long));
    o.sx = o.sy = o.sz = size;
    o.need = o.arch.need * size;
    o.reach = Math.hypot(o.arch.w, o.arch.d) * size * 0.5;
    this.roll = (this.roll + by / (ROUND * size)) % TAU;
    guest.vx = (x - o.x) / dt;
    guest.vz = (z - o.z) / dt;
    this.told = Math.hypot(guest.vx, guest.vz);
    o.x = x;
    o.z = z;
    world.solids.add(o);
    world.stage.moved(o);
    this.unwind(o.tint);
    this.sweep(o, ROUND * size);
    if (left - by > 0.02) return;
    this.phase = 'rest';
    this.hooks.odd('rest', x, z, 0);
    this.settle(x, z);
  }

  /** A piece of thread for every few metres. The last one grows out from under the ball. */
  private unwind(tint: number): void {
    const { d } = ARCH.yarn;
    while (this.laid * d < this.at) {
      const s = this.laid * d;
      const [x0, z0] = this.spot(s);
      const [x1, z1] = this.spot(Math.min(this.at, s + d));
      const far = Math.hypot(x1 - x0, z1 - z0);
      if (this.last === undefined && far > 0.2) {
        this.last = this.world.spawn(ARCH.yarn, x0, z0, 0, 1, 1, 1, tint, State.Still);
        this.world.abandon(this.last);
      }
      const o = this.last;
      if (o && o.state === State.Still && o.arch === ARCH.yarn) {
        o.x = (x0 + x1) / 2;
        o.z = (z0 + z1) / 2;
        // A little longer, so that no gap shows where the thread bends.
        o.sz = (far + 0.06) / d;
        o.setYaw(Math.atan2(x1 - x0, z1 - z0));
        this.world.stage.moved(o);
      }
      if (this.at < s + d) return;
      this.last = undefined;
      this.laid++;
    }
  }

  /** Whoever is in the way jumps aside, and the rest is flattened or pushed away. */
  private sweep(o: Obj, r: number): void {
    if (r < 0.6) return;
    const [fx, fz] = [Math.sin(2 * Math.atan2(o.qy, o.qw)), Math.cos(2 * Math.atan2(o.qy, o.qw))];
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const [dx, dz] = [w.obj.x - o.x, w.obj.z - o.z];
      const [far, off] = [dx * fx + dz * fz, dz * fx - dx * fz];
      if (Math.abs(off) > r + 0.7 || far < -r || far > r + 0.5 + this.v * 0.4) continue;
      const side = off < 0 ? -1 : 1;
      this.people.knock(w, -fz * side, fx * side, 7);
    }
    for (const s of this.around(o.x, o.z, r + 1.4)) {
      if (s === o || s.arch === ARCH.yarn || s.y > r) continue;
      const d = Math.hypot(s.x - o.x, s.z - o.z);
      if (s.arch.cat === 'people') this.people.startle(s, d < r + 0.6);
      else if (s.need < SOFT && d < r + 0.2) this.hooks.crushed(s);
      else if (s.arch.cat === 'vehicles' && s.need < LARGE && d < r + 0.9) this.hooks.thrown(s, ((s.x - o.x) / d) * this.v * 0.5, ((s.z - o.z) / d) * this.v * 0.5);
    }
  }
}

/** So close to its edge the clock gets nervous, and seconds between two calls: with time to spare, in a hurry, and on the way down. */
const NERVOUS = 7;
const CALLS = { idle: 26, hurry: 0.42, down: 0.3 } as const;
/** So late it can get before the bird needs a rest. */
const LATEST = 25;
/** Metres that the bird comes out, and how quickly. */
const OUT = 2;
const DART = 9;

class Cuckoo extends Place {
  phase: 'none' | 'ready' | 'hurry' | 'spent' | 'down' | 'done' = 'none';
  /** Only while it is outside. */
  bird: Obj | null = null;
  private house: Obj | null = null;
  private wait = 6;
  private hour = 0;
  private out = 0;
  private to = 0;

  constructor(world: World, people: People, hooks: OddHooks) {
    super('cuckoo', world, people, hooks);
  }

  protected reset(): void {
    this.fold();
    this.house = null;
    this.phase = 'ready';
    this.hour = 0;
    this.wait = 6;
  }

  protected sight(): Obj | null | undefined {
    return this.piece('cuckoohouse', ...CLOCK);
  }

  /** Back into its nest. */
  private fold(): void {
    if (this.bird) this.world.destroy(this.bird);
    this.bird = null;
    this.out = this.to = 0;
  }

  update(dt: number, h: Target): void {
    if (this.phase === 'down') return this.falling(dt);
    const q = this.here(dt, h);
    if (!q) {
      this.fold();
      this.house = null;
      return;
    }
    this.boast(q, h);
    if (this.phase === 'done') return;
    // It is on its way down before anybody has looked again.
    if (this.house && (this.house.state !== State.Still || this.house.arch !== ARCH.cuckoohouse)) {
      if (this.house.state === State.Loose && this.house.arch === ARCH.cuckoohouse) {
        this.phase = 'down';
        this.wait = 0;
        this.hour = Math.max(this.hour, 12);
        this.hooks.odd('swansong', this.house.x, this.house.z, 0);
        return;
      }
      // Its part of the city has been away, and by now this may be something else altogether. Is it still there?
      this.house = null;
      this.look = 0;
    }
    if (this.due()) {
      const o = this.sight();
      if (o === null) return this.end();
      this.house = o ?? null;
    }
    const o = this.house;
    if (!o) return this.fold();
    const near = Math.hypot(o.x - h.x, o.z - h.z) - h.r - 5 < NERVOUS;
    if (this.phase === 'ready' && near) {
      this.phase = 'hurry';
      this.hour = this.wait = 0;
      this.hooks.odd('chime', o.x, o.z, 0);
    } else if (this.phase === 'spent' && !near) this.phase = 'ready';
    if ((this.wait -= dt) <= 0) {
      const hurry = this.phase === 'hurry';
      this.wait = hurry ? CALLS.hurry : CALLS.idle;
      if (this.phase !== 'spent') this.call(o, hurry ? ++this.hour : 0);
      if (hurry && this.hour >= LATEST) {
        this.phase = 'spent';
        this.hour = 0;
      }
    }
    this.show(o, dt);
  }

  private call(o: Obj, n: number): void {
    this.to = 1;
    this.hooks.odd('call', o.x, o.z, n);
  }

  private falling(dt: number): void {
    const o = this.house;
    if (!o || o.state !== State.Loose || o.arch !== ARCH.cuckoohouse) return this.end();
    if ((this.wait -= dt) <= 0) {
      this.wait = CALLS.down;
      this.call(o, ++this.hour);
    }
    this.show(o, dt);
  }

  private end(): void {
    this.fold();
    this.house = null;
    this.phase = 'done';
  }

  /** Out it comes, and in again. It is part of the house, wherever that is and however it lies. */
  private show(o: Obj, dt: number): void {
    this.out = clamp(this.out + Math.sign(this.to - this.out) * DART * dt, 0, 1);
    if (this.out >= 1) this.to = 0;
    if (this.out <= 0 && this.to === 0) {
      if (this.bird) this.fold();
      return;
    }
    this.bird ??= this.world.spawn(ARCH.cuckoobird, o.x, o.z, 0, 1, 1, 1, 0xffffff, State.Driven);
    const b = this.bird;
    const [vx, vy, vz] = [NEST[0], NEST[1], NEST[2] + this.out * OUT];
    const { qx, qy, qz, qw } = o;
    // v + 2 q × (q × v + w v)
    const [cx, cy, cz] = [qy * vz - qz * vy + qw * vx, qz * vx - qx * vz + qw * vy, qx * vy - qy * vx + qw * vz];
    b.x = o.x + vx + 2 * (qy * cz - qz * cy);
    b.y = o.y + vy + 2 * (qz * cx - qx * cz);
    b.z = o.z + vz + 2 * (qx * cy - qy * cx);
    b.qx = qx;
    b.qy = qy;
    b.qz = qz;
    b.qw = qw;
    this.world.stage.moved(b);
  }
}

/** So close to a stone the edge of the hole may be before it tips over. */
const TOUCH = 0.7;
/** How far each one leans in the end, on the next. The last one lies flat. */
const LEAN = 1.3;
/** How far it has to lean until it touches the next one. */
const MEET = 0.42;
/** Radians per second squared for one metre of height. */
const WEIGHT = 13;
/** What the last one falls onto breaks if it is no larger than this. */
const FRAIL = 2.4;

/** Where a row is, and a bit for each stone of it that has fallen. */
export type Fallen = [x: number, z: number, bits: number];

const spotOf = (q: Odd): string => `${Math.round(q.x)},${Math.round(q.z)}`;
/** How far a stone leans in the end. */
const endOf = (k: number): number => (k === STONE_ROW.length - 1 ? Math.PI / 2 : LEAN);

class Dominoes extends Place {
  phase: 'none' | 'ready' | 'falling' | 'done' = 'none';
  private readonly stones: (Obj | null | undefined)[] = STONE_ROW.map(() => undefined);
  private readonly tilt = new Float64Array(STONE_ROW.length);
  private readonly spin = new Float64Array(STONE_ROW.length);
  /** The first one that fell. */
  private from = -1;
  private seen = false;
  /** Every row of which something has fallen: where it is, and a bit for each stone that did. */
  private readonly fallen = new Map<string, number>();

  constructor(world: World, people: People, hooks: OddHooks) {
    super('domino', world, people, hooks);
  }

  protected reset(q: Odd): void {
    this.phase = 'ready';
    this.stones.fill(undefined);
    this.spin.fill(0);
    this.from = -1;
    this.seen = false;
    // Nobody has put them up again.
    const bits = this.fallen.get(spotOf(q)) ?? 0;
    for (let k = 0; k < STONE_ROW.length; k++) this.tilt[k] = bits & (1 << k) ? endOf(k) : 0;
  }

  save(): Fallen[] {
    // What is still on its way stands again afterwards, or the row could never be finished.
    let moving = 0;
    if (this.phase === 'falling') STONE_ROW.forEach((_s, k) => (moving |= this.tilt[k]! > 0 && this.tilt[k]! < endOf(k) ? 1 << k : 0));
    const here = this.q ? spotOf(this.q) : '';
    return [...this.fallen].map(([at, bits]) => {
      const [x, z] = at.split(',').map(Number);
      return [x!, z!, at === here ? bits & ~moving : bits];
    });
  }

  load(list: readonly Fallen[]): void {
    for (const [x, z, bits] of list) this.fallen.set(`${x},${z}`, bits);
  }

  /** This one begins to fall. */
  private tip(q: Odd, k: number, spin: number): void {
    this.tilt[k] = 0.02;
    this.spin[k] = spin;
    this.fallen.set(spotOf(q), (this.fallen.get(spotOf(q)) ?? 0) | (1 << k));
  }

  protected sight(): Obj | null | undefined {
    const last = STONE_ROW[STONE_ROW.length - 1]!;
    return this.piece('domino', last.a, last.b);
  }

  update(dt: number, h: Target): void {
    const q = this.here(dt, h);
    if (!q) return;
    if (this.phase === 'ready') this.boast(q, h);
    if (this.due()) this.inspect(q);
    if (this.phase === 'ready' && this.seen) this.touch(q, h);
    if (this.phase === 'falling') this.fall(q, dt);
  }

  /** Pushes the first one. For the developer tools. False when there is none nearby. */
  push(): boolean {
    if (!this.q || this.phase !== 'ready' || !this.seen) return false;
    this.start(this.q, 0);
    return true;
  }

  /** Looks what is left. */
  private inspect(q: Odd): void {
    let all = true;
    let gone = -1;
    STONE_ROW.forEach((s, k) => {
      const o = this.piece('domino', s.a, s.b);
      if (o === undefined) all = false;
      if (o === null && this.seen && this.stones[k] && this.tilt[k] === 0 && gone < 0) gone = k;
      // Its part of the city has been away, and it stands there again as if nothing had happened. It may even be the same object.
      if (o && (o !== this.stones[k] || o.y === 0) && this.tilt[k]! > 0) {
        this.pose(q, k, o);
        this.world.solids.add(o);
      }
      this.stones[k] = o;
    });
    if (this.phase === 'ready') {
      if (gone >= 0 && this.upright(gone + 1)) this.start(q, gone + 1);
      else if (all && !this.stones.some((_o, k) => this.upright(k))) this.phase = 'done';
    }
    this.seen = all;
  }

  private upright(k: number): boolean {
    const o = this.stones[k];
    return !!o && o.state === State.Still && o.arch === ARCH.domino && this.tilt[k] === 0;
  }

  private touch(q: Odd, h: Target): void {
    for (let k = 0; k < STONE_ROW.length; k++) {
      const o = this.stones[k];
      if (!o || !this.upright(k) || Math.hypot(o.x - h.x, o.z - h.z) > h.r + TOUCH + o.sx) continue;
      this.start(q, k);
      return;
    }
  }

  private start(q: Odd, k: number): void {
    this.phase = 'falling';
    // All those right before it have fallen already, in a run that was put away: then it goes on from there.
    const down = this.fallen.get(spotOf(q)) ?? 0;
    this.from = k;
    while (this.from > 0 && down & (1 << (this.from - 1))) this.from--;
    // Also when it was put away before a single one lay there.
    const again = this.fallen.has(spotOf(q));
    this.tip(q, k, 0);
    const s = STONE_ROW[k]!;
    if (!again) this.hooks.odd('push', ...siteOf(q, s.a, s.b), 0);
    // Everybody inside the row, and wherever the last ones come down.
    for (const o of this.around(...siteOf(q, -1.5, 14.5), 20)) if (o.arch.cat === 'people') this.people.startle(o);
  }

  private pose(q: Odd, k: number, o: Obj): void {
    const s = STONE_ROW[k]!;
    const lean = this.tilt[k]!;
    const half = (STONE.d * s.size) / 2;
    // Over the edge of its foot, and not around its middle.
    const by = half * (1 - Math.cos(lean));
    [o.x, o.z] = siteOf(q, s.a + s.fa * by, s.b + s.fb * by);
    o.y = half * Math.sin(lean);
    const yaw = yawAt(q, s.fa, s.fb);
    const [ps, pc, ys, yc] = [Math.sin(lean / 2), Math.cos(lean / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
    o.qx = yc * ps;
    o.qy = ys * pc;
    o.qz = -ys * ps;
    o.qw = yc * pc;
    this.world.stage.moved(o);
  }

  private fall(q: Odd, dt: number): void {
    const last = STONE_ROW.length - 1;
    let busy = false;
    for (let k = this.from; k <= last; k++) {
      const was = this.tilt[k]!;
      if (was === 0) break;
      const end = endOf(k);
      const s = STONE_ROW[k]!;
      const o = this.stones[k];
      const there = o?.state === State.Still && o.arch === ARCH.domino;
      // Whatever the hole has taken does not push the next one any more.
      const lost = o !== undefined && !there;
      if (lost && was < MEET) {
        this.tilt[k] = end;
        break;
      }
      if (was < end) {
        busy = true;
        this.spin[k]! += (WEIGHT / (s.size * STONE.h)) * Math.sin(was + 0.08) * dt;
        const now = (this.tilt[k] = Math.min(end, was + this.spin[k]! * dt));
        if (there) {
          this.pose(q, k, o);
          if (now >= end) this.world.solids.add(o);
        }
        if (k === last && now >= end && there) this.slam(q, o);
        if (now < MEET) break;
      }
      if (k < last && !lost && this.stones[k + 1] !== null && this.tilt[k + 1] === 0) {
        this.tip(q, k + 1, this.spin[k]! * 0.4);
        busy = true;
        const t = STONE_ROW[k + 1]!;
        this.hooks.odd('stone', ...siteOf(q, t.a, t.b), k + 1);
      }
    }
    // Behind a gap some may still be standing.
    if (!busy) this.phase = STONE_ROW.some((_s, k) => this.upright(k)) ? 'ready' : 'done';
  }

  /** The last one lies there, and whatever was below it is flat. */
  private slam(q: Odd, o: Obj): void {
    const s = STONE_ROW[STONE_ROW.length - 1]!;
    const [long, half] = [STONE.h * s.size, ARCH.domino.w * s.size * 0.5];
    const [mx, mz] = siteOf(q, s.a + (s.fa * long) / 2, s.b + (s.fb * long) / 2);
    const [fx, fz] = [q.dx * s.fa - q.dz * s.fb, q.dz * s.fa + q.dx * s.fb];
    const below = (x: number, z: number, more: number): boolean => Math.abs((x - mx) * fx + (z - mz) * fz) < long / 2 + more && Math.abs((z - mz) * fx - (x - mx) * fz) < half + more;
    for (const t of this.around(mx, mz, long)) {
      if (t === o || t.arch === ARCH.domino || !below(t.x, t.z, 0.4)) continue;
      if (t.arch.cat === 'people') this.people.startle(t, true);
      else if (t.need < FRAIL) this.hooks.crushed(t);
    }
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly' || !below(w.obj.x, w.obj.z, 0.6)) continue;
      const side = (w.obj.z - mz) * fx - (w.obj.x - mx) * fz < 0 ? -1 : 1;
      this.people.knock(w, -fz * side, fx * side, 11);
    }
    this.hooks.odd(this.from === 0 ? 'row' : 'slam', mx, mz, 0);
  }
}

export class Oddities {
  readonly wool: Wool;
  readonly cuckoo: Cuckoo;
  readonly dominoes: Dominoes;

  constructor(world: World, people: People, hooks: OddHooks, relaxed: boolean) {
    this.wool = new Wool(world, people, hooks, relaxed);
    this.cuckoo = new Cuckoo(world, people, hooks);
    this.dominoes = new Dominoes(world, people, hooks);
  }

  update(dt: number, h: Target): void {
    this.wool.update(dt, h);
    this.cuckoo.update(dt, h);
    this.dominoes.update(dt, h);
  }

  /** The ball while it rolls, for everybody who drives. */
  get guest(): Guest | null {
    return this.wool.phase === 'roll' ? this.wool.guest : null;
  }

  /** What a run that is put away has to know. All else follows from what is missing. */
  save(): Fallen[] {
    return this.dominoes.save();
  }

  load(list: readonly Fallen[]): void {
    this.dominoes.load(list);
  }

  /** So far from the hole this may lie, at least: whoever follows the thread wants to find its end. */
  reach(o: Obj): number {
    return o.arch === ARCH.yarn || o === this.wool.ball ? NEAR : 0;
  }

  /** The hole has swallowed something. */
  swallowed(o: Obj): void {
    this.wool.swallowed(o);
  }
}
