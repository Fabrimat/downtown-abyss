/**
 * People who walk the pavements, wait at crossings, catch buses and trains and run when the
 * ground opens. Most of them look before they cross. Some do not, and get knocked over.
 */
import { TAU, clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { DECK, type Halt } from './halts';
import { CLOTHES } from './plan/fill';
import { ROADS, type Line, type Node } from './plan/net';
import { away } from './plan/shape';
import { corner, ride, walkAt, type Junction } from './plan/streets';
import { walkLeft } from './signals';
import { State, type Chunk, type Obj, type World } from './world';

/**
 * walk, wait (at a kerb or a barrier), flee, idle (dancing), queue (at a halt),
 * board (on the way to an open door), fly (just been hit), down (lying on the pavement),
 * stare (at an accident).
 */
type Mode = 'walk' | 'wait' | 'flee' | 'idle' | 'queue' | 'board' | 'fly' | 'down' | 'stare';

/** Most people that fit into a vehicle. */
export const ROOM = { bus: 20, rail: 30 } as const;

export class Walker {
  obj!: Obj;
  active = false;
  mode: Mode = 'walk';
  /** On the pavement of this line, on its right (1) or left (-1) side, going along (1) or against it (-1). */
  line: Line | null = null;
  side = 1;
  dir = 1;
  /** Heading for the corner after this arm of the junction at the end of the line. */
  arm = 0;
  /** Where it is heading. */
  tx = 0;
  tz = 0;
  /** The junction whose road is being crossed, and the arm that is that road. */
  over: Node | null = null;
  road = 0;
  /** The corner on the other side. */
  next = 0;
  /** Has not set foot on the road yet. */
  waiting = false;
  speed = 1.4;
  phase = 0;
  yaw = 0;
  calm = 0;
  /** Points to pass before the target, last one first: x and z in turn. */
  readonly via: number[] = [];
  /** Door of a vehicle it is boarding. */
  door = 0;
  /** Where a fall started. */
  fx = 0;
  fz = 0;
  /** Crosses without looking. */
  heedless = false;
  /** Seconds spent looking for a gap in the traffic. */
  looking = 0;
  /** On the way straight across a road, away from the crossings. */
  dash = false;
  halt: Halt | null = null;
  place = 0;
  /** Seconds left of whatever this mode waits for. */
  timer = 0;
  /** Platform underfoot, and the height it gives. */
  deck: Halt | null = null;
  base = 0;
  /** Is somebody on asphalt or rails? Refreshed in every step. */
  exposed = false;
}

export interface PeopleEnv {
  x: number;
  z: number;
  r: number;
  time: number;
  range: number;
  /** Number of this step. */
  tick: number;
  railClosed(node: Node): boolean;
}

/** Pace of people on a pedestrian crossing. */
const CROSS = 3.1;

export class People {
  readonly list: Walker[] = [];
  target = 40;
  /** Set when somebody starts running, for the sound of it. */
  screams = 0;
  /** Everybody who is on a road or on the rails right now. */
  readonly exposed: Walker[] = [];
  /** Called when a vehicle hits somebody. */
  onKnock: (x: number, z: number) => void = () => undefined;
  alive = 0;
  /** Is something fast coming towards this place? */
  rushing: (x: number, z: number) => boolean = () => false;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 150,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Walker());
  }

  get count(): number {
    let n = 0;
    for (const w of this.list) if (w.active) n++;
    return n;
  }

  private slot(): Walker | null {
    for (const w of this.list) if (!w.active) return w;
    return null;
  }

  /** Streets around a place that have somewhere to walk. */
  private paths(x: number, z: number): Line[] {
    return this.world.cutter.lines(x, z).filter((l) => ROADS[l.kind]);
  }

  /** The end of a line that somebody walks to, and the corner there on the same side. */
  private end(line: Line, side: number, dir: number): { j: Junction; arm: number } {
    const j = this.world.cutter.junction(dir > 0 ? line.b : line.a);
    const n = j.arms.length;
    const k = j.arms.findIndex((a) => a.line === line && a.start === dir < 0);
    // The corner after an arm lies to the right of who looks out along it. Who arrives looks the other way.
    return { j, arm: side === dir ? (k + n - 1) % n : k };
  }

  /** Walks along a pavement to the corner at its end, starting `s` metres from the start of the line. */
  private stroll(w: Walker, line: Line, side: number, dir: number, s: number): void {
    const { j, arm } = this.end(line, side, dir);
    w.line = line;
    w.side = side;
    w.dir = dir;
    w.arm = arm;
    w.over = null;
    w.dash = false;
    const off = side * dir * walkAt(line);
    const jitter = this.rng.range(-0.45, 0.45);
    // Around a bend, step by step. Points close to the corner are left out.
    const from = dir > 0 ? s : line.length - s;
    const clear = j.arms.find((a) => a.line === line && a.start === dir < 0)?.clear ?? 0;
    const to = line.length - Math.max(clear, 1);
    const n = Math.max(1, Math.ceil((to - from) / 7));
    w.via.length = 0;
    if (j.rail) {
      // Stop before the rails: the way over them starts there.
      const [x, z] = ride(line, dir, to, off);
      w.tx = x;
      w.tz = z;
    } else {
      const [x, z] = corner(j, arm);
      w.tx = x + jitter * 0.6;
      w.tz = z + jitter * 0.6;
    }
    for (let k = j.rail ? n - 1 : n; k > 0; k--) {
      const at = from + ((to - from) * k) / n;
      if (at <= from + 1) break;
      const [x, z] = ride(line, dir, at, off + jitter);
      w.via.push(x, z);
    }
  }

  spawn(env: PeopleEnv, from: number): boolean {
    const { rng } = this;
    const w = this.slot();
    if (!w) return false;
    const a = rng.range(0, TAU);
    const d = env.range * rng.range(from, 1);
    const px = env.x + Math.cos(a) * d;
    const pz = env.z + Math.sin(a) * d;
    if (rng.chance(0.3) && this.spawnWaiting(w, env, px, pz, from)) return true;
    const paths = this.paths(px, pz);
    if (paths.length === 0) return false;
    const line = rng.pick(paths);
    // Few people walk through the fields.
    if (line.kind === 'lane' && rng.chance(0.5)) return false;
    const side = rng.chance(0.5) ? 1 : -1;
    const s = rng.range(0.15, 0.85) * line.length;
    const [x, z] = ride(line, 1, s, side * walkAt(line));
    if (Math.hypot(x - env.x, z - env.z) > env.range * 1.1 || (from > 0.5 && !this.world.hidden(x, z, 0.5, 2))) return false;
    const key: ArchKey = rng.chance(0.13) ? 'jogger' : rng.chance(0.16) ? 'gazer' : rng.chance(0.3) ? 'worker' : 'person';
    this.create(w, key, x, z);
    this.stroll(w, line, side, rng.chance(0.5) ? 1 : -1, s);
    return true;
  }

  private create(w: Walker, key: ArchKey, x: number, z: number): void {
    const { rng } = this;
    this.start(w, this.world.spawn(ARCH[key], x, z, 0, 1, rng.range(0.88, 1.08), 1, rng.pick(CLOTHES), State.Driven));
    w.speed = key === 'jogger' ? 3 : rng.range(1.2, 1.8);
  }

  /** A small group that is already waiting for a ride when the place comes into view. */
  private spawnWaiting(first: Walker, env: PeopleEnv, x: number, z: number, from: number): boolean {
    const halts = this.world.chunkAt(x, z)?.halts;
    if (!halts || halts.length === 0) return false;
    const h = this.rng.pick(halts);
    const d = Math.hypot(h.x - env.x, h.z - env.z);
    if (!h.standing || d > env.range * 1.1 || (from > 0.5 && !this.world.hidden(h.x, h.z, h.places, 3))) return false;
    let w: Walker | null = first;
    for (let n = h.kind === 'rail' ? 2 + this.rng.int(4) : 1 + this.rng.int(3); n > 0 && w; n--, w = this.slot()) if (!this.stand(w, h)) return w !== first;
    return true;
  }

  /** Puts somebody into the queue of a halt. */
  private stand(w: Walker, h: Halt): boolean {
    const place = h.claim(this.rng.int(h.places));
    if (place < 0) return false;
    this.create(w, this.rng.chance(0.35) ? 'worker' : 'person', 0, 0);
    w.line = h.line;
    w.side = h.side;
    w.dir = h.side;
    w.halt = h;
    w.place = place;
    w.obj.x = this.placeX(h, place);
    w.obj.z = this.placeZ(h, place);
    if (h.kind === 'rail') {
      w.deck = h;
      w.base = DECK;
    }
    this.settle(w);
    return true;
  }

  private placeX(h: Halt, place: number): number {
    return h.x + h.ux * (place - (h.places - 1) / 2) * (h.kind === 'rail' ? 1.45 : 0.8);
  }

  private placeZ(h: Halt, place: number): number {
    return h.z + h.uz * (place - (h.places - 1) / 2) * (h.kind === 'rail' ? 1.45 : 0.8);
  }

  /** Stands still in the queue, looking at the road or the rails. */
  private settle(w: Walker): void {
    const h = w.halt!;
    w.mode = 'queue';
    w.timer = this.rng.range(45, 80);
    // The queue runs with the line, and a halt lies on the side of its number.
    w.yaw = Math.atan2(h.uz * h.side, -h.ux * h.side);
    w.obj.y = w.base;
    w.obj.setYaw(w.yaw);
    this.world.stage.moved(w.obj);
  }

  /** Everything that ties a walker to a place in a queue. Safe to call at any time. */
  private unqueue(w: Walker): void {
    w.halt?.leave(w.place);
    w.halt = null;
    if (w.mode === 'queue' || w.mode === 'board') w.mode = 'walk';
  }

  /** The hole, or a vehicle, has taken this one out of the street. */
  release(w: Walker): void {
    this.unqueue(w);
    w.active = false;
    w.exposed = false;
  }

  /** Lets one passenger out at a door. Returns false when the streets are full. */
  alight(h: Halt, door: number, carrier: Obj): boolean {
    if (this.alive > this.target * 1.5 + 30 || carrier.riders <= 1) return false;
    const w = this.slot();
    if (!w) return false;
    const { rng } = this;
    carrier.riders--;
    this.alive++;
    this.create(w, rng.chance(0.12) ? 'gazer' : rng.chance(0.35) ? 'worker' : 'person', h.doorX[door]!, h.doorZ[door]!);
    const [, s] = this.closest(h.line, h.x, h.z);
    if (h.kind === 'bus') {
      this.stroll(w, h.line, h.side, rng.chance(0.5) ? 1 : -1, s);
      return true;
    }
    w.deck = h;
    w.base = DECK;
    this.leave(w, h);
    return true;
  }

  /** Off the end of a platform and to the street that crosses the rails there, on the same side of them. */
  private leave(w: Walker, h: Halt): void {
    const { rng, world } = this;
    // Both ends of the line are level crossings, or at least one of them is.
    let best: { line: Line; side: number; dir: number; s: number; x: number; z: number } | null = null;
    let score = Infinity;
    for (const n of [h.line.a, h.line.b]) {
      for (const a of world.cutter.junction(n).arms) {
        // Streets on this side of the rails, reached on the pavement that faces the platform.
        const [rx, rz] = [-h.uz * h.side, h.ux * h.side];
        if (a.dx * rx + a.dz * rz < 0.3) continue;
        const toX = h.x - n.x;
        const toZ = h.z - n.z;
        const right = -a.dz * toX + a.dx * toZ > 0 ? 1 : -1;
        const side = a.start ? right : -right;
        const s = a.start ? a.clear : a.line.length - a.clear;
        const [x, z] = ride(a.line, 1, s, side * walkAt(a.line));
        const d = Math.hypot(x - w.obj.x, z - w.obj.z) * rng.range(0.6, 1.4);
        if (d < score) {
          score = d;
          best = { line: a.line, side, dir: a.start ? 1 : -1, s, x, z };
        }
      }
    }
    if (!best) return this.goHome(w);
    this.stroll(w, best.line, best.side, best.dir, best.s);
    // First along the platform, then across to the pavement.
    const t = (best.x - h.x) * h.ux + (best.z - h.z) * h.uz;
    w.via.push(best.x, best.z, h.x + h.ux * t, h.z + h.uz * t);
  }

  /** How far a place is from a line, and how far along: distance, metres from the start, side. */
  private closest(line: Line, x: number, z: number): [number, number, number] {
    const p = line.pts;
    let best = Infinity;
    let at = 0;
    let side = 1;
    let s = 0;
    for (let k = 2; k < p.length; k += 2) {
      const dx = p[k]! - p[k - 2]!;
      const dz = p[k + 1]! - p[k - 1]!;
      const l = Math.hypot(dx, dz) || 1e-9;
      const t = clamp(((x - p[k - 2]!) * dx + (z - p[k - 1]!) * dz) / (l * l), 0, 1);
      const ex = x - p[k - 2]! - dx * t;
      const ez = z - p[k - 1]! - dz * t;
      const d = Math.hypot(ex, ez);
      if (d < best) {
        best = d;
        at = s + l * t;
        side = -dz * ex + dx * ez >= 0 ? 1 : -1;
      }
      s += l;
    }
    return [best, at, side];
  }

  /** The road closest to a place. */
  private road(x: number, z: number): Line | null {
    let best: Line | null = null;
    let d = Infinity;
    for (const l of this.paths(x, z)) {
      const e = away(l.pts, x, z) - l.half;
      if (e < d) {
        d = e;
        best = l;
      }
    }
    return best;
  }

  /** People climb out of a wreck and run. */
  evacuate(o: Obj, most: number): void {
    for (let k = 0; k < most && o.riders > 1; k++) {
      const w = this.slot();
      if (!w) return;
      o.riders--;
      const a = this.rng.range(0, TAU);
      this.create(w, 'person', o.x + Math.cos(a) * 2, o.z + (Math.sin(a) < 0 ? -1 : 1) * 2.6);
      w.mode = 'flee';
      w.timer = 3;
      this.screams++;
    }
  }

  /** Somebody was in front of a vehicle moving along (dx, dz). Off to the side they go. */
  knock(w: Walker, dx: number, dz: number, v: number): void {
    const o = w.obj;
    this.unqueue(w);
    w.mode = 'fly';
    w.exposed = false;
    w.timer = 0;
    w.fx = o.x;
    w.fz = o.z;
    let x = o.x + dx * v * 0.35;
    let z = o.z + dz * v * 0.35;
    // Always land clear of roads and rails, on the closer side, so nobody lies in the way.
    for (let tries = 0; tries < 6; tries++) {
      let worst: Line | null = null;
      let need = 0;
      for (const l of this.world.cutter.lines(x, z)) {
        const out = l.half + 1.2 - away(l.pts, x, z);
        if (out > need) {
          need = out;
          worst = l;
        }
      }
      if (!worst) break;
      const [d, s, side] = this.closest(worst, x, z);
      const [, , ux, uz] = ride(worst, 1, s, 0);
      // Later tries go along as well, out of the corner between two roads.
      const on = tries > 1 ? (dx * ux + dz * uz < 0 ? -1 : 1) * tries : 0;
      const by = side * (worst.half + 1.25 - d);
      x += -uz * by + ux * on;
      z += ux * by + uz * on;
    }
    w.tx = x;
    w.tz = z;
    w.via.length = 0;
    w.speed = clamp(v, 4, 12);
    this.onKnock(o.x, o.z);
  }

  private start(w: Walker, o: Obj): void {
    w.active = true;
    w.obj = o;
    w.mode = 'walk';
    w.phase = this.rng.range(0, 6);
    w.calm = 0;
    w.via.length = 0;
    w.line = w.over = null;
    w.halt = null;
    w.deck = null;
    w.base = 0;
    w.dash = false;
    w.timer = 0;
    w.exposed = false;
    w.heedless = o.arch === ARCH.gazer;
    w.yaw = 2 * Math.atan2(o.qy, o.qw);
    o.y = o.lean = 0;
    o.setYaw(w.yaw);
  }

  /** Someone who was standing around becomes a runner. */
  startle(o: Obj): Walker | null {
    const w = this.slot();
    if (!w) return null;
    this.world.detach(o);
    o.state = State.Driven;
    this.start(w, o);
    w.speed = 1.5;
    w.mode = 'flee';
    this.screams++;
    return w;
  }

  /** Something happened there. Those who are close stop and look. */
  gape(x: number, z: number): void {
    for (const w of this.list) {
      if (!w.active || w.exposed || w.mode !== 'walk' || w.base > 0) continue;
      const d = Math.hypot(w.obj.x - x, w.obj.z - z);
      if (d > 20 || d < 2 || !this.rng.chance(0.7)) continue;
      w.mode = 'stare';
      w.timer = this.rng.range(4, 10);
      w.yaw = Math.atan2(x - w.obj.x, z - w.obj.z);
      w.obj.y = 0;
      w.obj.setYaw(w.yaw);
      this.world.stage.moved(w.obj);
    }
  }

  /** Drops a dancing crowd around a point. */
  party(x: number, z: number, n: number): void {
    for (let k = 0; k < n; k++) {
      const w = this.slot();
      if (!w) return;
      const a = this.rng.range(0, TAU);
      const d = Math.sqrt(this.rng.next()) * 7;
      this.start(w, this.world.spawn(ARCH.reveller, x + Math.cos(a) * d, z + Math.sin(a) * d, a, 1, 1, 1, this.rng.pick(CLOTHES), State.Driven));
      w.mode = 'idle';
      w.timer = this.rng.range(24, 38);
      w.speed = 1.5;
    }
  }

  prefill(env: PeopleEnv): void {
    for (let k = 0; k < this.target * 5 && this.count < this.target; k++) this.spawn(env, 0.08);
  }

  update(dt: number, env: PeopleEnv): void {
    let alive = 0;
    this.exposed.length = 0;
    for (const w of this.list) {
      if (!w.active) continue;
      const o = w.obj;
      const dx = o.x - env.x;
      const dz = o.z - env.z;
      const d = Math.hypot(dx, dz);
      if (d > env.range * 1.15 + 8 && this.world.hidden(o.x, o.z, 0.5, 2)) {
        this.release(w);
        this.world.destroy(o);
        continue;
      }
      this.step(w, dt, env, dx, dz, d);
      if (!w.active) continue;
      alive++;
      w.exposed = w.mode !== 'fly' && w.mode !== 'down' && w.mode !== 'queue' && this.world.cutter.onRoad(o.x, o.z);
      if (w.exposed) this.exposed.push(w);
    }
    for (let tries = 0; tries < 5 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
    this.alive = alive;
  }

  /** Hands the pavement walk along a street a purpose: a ride, or a short cut across the road. */
  private errand(w: Walker): void {
    const { rng } = this;
    const { line, side, dir } = w;
    if (!line) return;
    const halt = this.at(line, side);
    if (halt?.standing && rng.chance(0.4)) return this.join(w, halt);
    if (this.toTrain(w)) return;
    if (!w.heedless || line.length < 34 || !rng.chance(0.6)) return;
    // Straight across, somewhere in the middle of the block, without looking up.
    const [, s] = this.closest(line, w.obj.x, w.obj.z);
    const t = line.length * rng.range(0.35, 0.65);
    if ((t - s) * dir < 3) return;
    this.stroll(w, line, -side, dir, t);
    const [x, z] = ride(line, 1, t, -side * walkAt(line));
    const [ax, az] = ride(line, 1, t, side * walkAt(line));
    const n = Math.max(1, Math.ceil(Math.abs(t - s) / 7));
    w.via.push(x, z, ax, az);
    for (let k = n - 1; k > 0; k--) {
      const [bx, bz] = ride(line, 1, s + ((t - s) * k) / n, side * walkAt(line));
      w.via.push(bx, bz);
    }
    w.dash = true;
  }

  /** The bus stop on this side of a street. */
  private at(line: Line, side: number): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind === 'bus' && h.line === line && h.side === side) return h;
    return null;
  }

  /** Platforms are reached from the street that crosses the rails, on their own side. */
  private toTrain(w: Walker): boolean {
    const { rng } = this;
    const o = w.obj;
    for (const c of this.world.chunks.values()) {
      for (const h of c.halts) {
        if (h.kind !== 'rail' || !h.standing) continue;
        const rx = -h.uz * h.side;
        const rz = h.ux * h.side;
        const dx = o.x - h.x;
        const dz = o.z - h.z;
        const beside = dx * rx + dz * rz;
        const along = dx * h.ux + dz * h.uz;
        if (beside < -1.5 || beside > 14 || Math.abs(along) > 46 || !rng.chance(0.6)) continue;
        this.join(w, h);
        if (w.halt !== h) return false;
        w.deck = h;
        // To the line of the platform first, then up its end.
        const end = Math.sign(along) * Math.max(17, Math.abs(along));
        w.via.push(h.x + h.ux * end, h.z + h.uz * end);
        return true;
      }
    }
    return false;
  }

  private join(w: Walker, h: Halt): void {
    const place = h.claim(this.rng.int(h.places));
    if (place < 0) return;
    w.halt = h;
    w.place = place;
    w.tx = this.placeX(h, place);
    w.tz = this.placeZ(h, place);
    w.via.length = 0;
    if (h.kind !== 'bus' || !w.line) return;
    // Along the pavement to the stop.
    const [, s] = this.closest(w.line, w.obj.x, w.obj.z);
    const [, t] = this.closest(w.line, w.tx, w.tz);
    const n = Math.max(1, Math.ceil(Math.abs(t - s) / 7));
    for (let k = n - 1; k > 0; k--) {
      const [x, z] = ride(w.line, 1, s + ((t - s) * k) / n, w.side * walkAt(w.line));
      w.via.push(x, z);
    }
  }

  /** Gives up on the ride and walks on. */
  private walkOn(w: Walker): void {
    const h = w.halt;
    this.unqueue(w);
    w.mode = 'walk';
    if (!h || h.gone) return this.goHome(w);
    if (h.kind === 'rail') return this.leave(w, h);
    const [, s] = this.closest(h.line, w.obj.x, w.obj.z);
    this.stroll(w, h.line, h.side, w.dir, s);
  }

  private step(w: Walker, dt: number, env: PeopleEnv, dx: number, dz: number, d: number): void {
    const o = w.obj;
    if (w.mode === 'fly') return this.fly(w, dt);
    if (w.mode === 'down') {
      w.timer -= dt;
      if (w.timer > 0) return;
      // Up again, and more careful from now on.
      w.heedless = false;
      w.mode = 'walk';
      w.speed = 1.3;
      return this.goHome(w);
    }
    if (w.mode === 'stare') {
      w.timer -= dt;
      if (w.timer <= 0) w.mode = 'walk';
      else if (d >= env.r * 1.5 + 4.5) return;
    }
    const fear = env.r * 1.5 + 4.5;
    if (d < fear && w.mode !== 'flee') {
      this.unqueue(w);
      w.mode = 'flee';
      w.timer = 0;
      this.screams++;
    }
    // Up onto a platform and down again.
    const deck = w.deck;
    if (deck || w.base > 0) {
      const ex = deck ? o.x - deck.x : 0;
      const ez = deck ? o.z - deck.z : 0;
      const ax = deck ? Math.abs(ex * deck.ux + ez * deck.uz) : 0;
      const az = deck ? Math.abs(-ex * deck.uz + ez * deck.ux) : 0;
      // Whoever is up already may step over to a door. Nobody climbs up from the tracks.
      const up = deck !== null && deck.standing && w.mode !== 'flee' && ax < 15.2 && az < (w.base > 0 ? 2.8 : 1.9);
      w.base = clamp(up ? DECK : 0, w.base - 4 * dt, w.base + 4 * dt);
      if (!up && w.base === 0 && !w.halt && (ax > 16 || az > 3)) w.deck = null;
    }
    if (w.mode === 'queue') {
      const h = w.halt!;
      w.timer -= dt;
      if (!h.standing && !h.gone && h.kind === 'bus') {
        // The stop is gone from one moment to the next. Nobody waits to see what goes next.
        this.unqueue(w);
        w.mode = 'flee';
        w.timer = 1.5;
        this.screams++;
        return;
      }
      if (!h.standing || w.timer <= 0) return this.walkOn(w);
      if (h.isOpen(env.tick) && env.time >= h.nextAt) this.head(w, h, env.time);
      else if (o.y !== w.base) {
        o.y = w.base;
        this.world.stage.moved(o);
      }
      return;
    }
    let vx: number;
    let vz: number;
    let pace = w.speed;
    if (w.mode === 'flee') {
      pace = 3.4 + env.r * 0.28;
      // Not everyone runs in a perfectly sensible direction.
      const wobble = Math.sin(w.phase * 0.35) * 0.7;
      const k = 1 / Math.max(d, 0.01);
      vx = (dx * k - dz * k * wobble) * pace;
      vz = (dz * k + dx * k * wobble) * pace;
      w.timer -= dt;
      if (d > fear * 1.7 && w.timer <= 0) {
        w.calm += dt;
        if (w.calm > 1.2) {
          w.calm = 0;
          w.mode = 'walk';
          this.goHome(w);
        }
      }
    } else if (w.mode === 'idle') {
      // Dancing on the spot.
      w.phase += dt * 7;
      w.yaw += dt * Math.sin(w.phase * 0.3) * 2;
      o.y = Math.abs(Math.sin(w.phase)) * 0.35;
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      w.timer -= dt;
      if (w.timer <= 0) {
        // The party is over.
        w.mode = 'walk';
        this.goHome(w);
      }
      return;
    } else {
      if (w.mode === 'board' && !w.halt!.isOpen(env.tick)) return this.missed(w);
      const n = w.via.length;
      const last = n === 0;
      const gx = (last ? w.tx : w.via[n - 2]!) - o.x;
      const gz = (last ? w.tz : w.via[n - 1]!) - o.z;
      const g = Math.hypot(gx, gz);
      if (g < 0.4) {
        if (!last) {
          w.via.length = n - 2;
          return;
        }
        if (w.mode === 'board') return this.enter(w);
        if (w.halt) {
          if (w.halt.standing) this.settle(w);
          else this.walkOn(w);
          return;
        }
        this.pick(w);
        return;
      }
      if (w.mode !== 'board' && this.held(w, dt, env)) {
        w.mode = 'wait';
        if (o.y !== w.base) {
          o.y = w.base;
          this.world.stage.moved(o);
        }
        return;
      }
      if (w.mode === 'wait') w.mode = 'walk';
      w.waiting = false;
      if (w.mode === 'board') pace = 2.8;
      else if (w.over && !w.heedless) pace = Math.max(pace, CROSS);
      else if (w.exposed && !w.heedless) pace = Math.max(pace, 3.2);
      vx = (gx / g) * pace;
      vz = (gz / g) * pace;
    }
    const nx = o.x + vx * dt;
    const nz = o.z + vz * dt;
    const chunk = this.world.chunkAt(o.x, o.z);
    if (w.mode !== 'flee' || !chunk || !blocked(chunk, nx, nz)) {
      o.x = nx;
      o.z = nz;
    } else if (!blocked(chunk, nx, o.z)) o.x = nx;
    else if (!blocked(chunk, o.x, nz)) o.z = nz;
    w.phase += dt * pace * 3.4;
    w.yaw = Math.atan2(vx, vz);
    o.y = w.base + Math.abs(Math.sin(w.phase)) * (w.mode === 'flee' ? 0.22 : 0.07);
    // A small sideways waddle.
    const roll = Math.sin(w.phase) * (w.mode === 'flee' ? 0.13 : 0.05);
    const sy = Math.sin(w.yaw / 2);
    const cy = Math.cos(w.yaw / 2);
    const sr = Math.sin(roll);
    const cr = Math.cos(roll);
    o.qx = sy * sr;
    o.qy = sy * cr;
    o.qz = cy * sr;
    o.qw = cy * cr;
    this.world.stage.moved(o);
  }

  /** Picks the closest door that still has room. */
  private head(w: Walker, h: Halt, time: number): void {
    let best = -1;
    let dist = Infinity;
    const room = ROOM[h.kind];
    for (let k = 0; k < h.doors; k++) {
      if (h.carriers[k]!.riders >= room) continue;
      const d = Math.hypot(h.doorX[k]! - w.obj.x, h.doorZ[k]! - w.obj.z);
      if (d < dist) {
        dist = d;
        best = k;
      }
    }
    if (best < 0) return;
    if (h.kind === 'bus') h.nextAt = time + 0.6;
    w.mode = 'board';
    w.via.length = 0;
    w.tx = h.doorX[best]!;
    w.tz = h.doorZ[best]!;
    w.door = best;
  }

  /** The doors closed, or the ride went down a hole. Back to the queue. */
  private missed(w: Walker): void {
    const h = w.halt!;
    w.mode = 'walk';
    w.via.length = 0;
    w.tx = this.placeX(h, w.place);
    w.tz = this.placeZ(h, w.place);
  }

  private enter(w: Walker): void {
    const h = w.halt!;
    const carrier = h.carriers[w.door];
    if (!carrier || carrier.state === State.Gone || carrier.riders >= ROOM[h.kind]) return this.missed(w);
    carrier.riders++;
    this.release(w);
    this.world.destroy(w.obj);
  }

  private fly(w: Walker, dt: number): void {
    const o = w.obj;
    w.timer += dt / 0.75;
    const t = Math.min(1, w.timer);
    o.x = w.fx + (w.tx - w.fx) * t;
    o.z = w.fz + (w.tz - w.fz) * t;
    o.y = 4 * t * (1 - t) * (1 + w.speed * 0.12) + w.base * (1 - t) + 0.2 * t;
    // One and a quarter somersaults, ending flat on the back, also on a slope.
    o.lean = t;
    const half = (-Math.PI / 4) * 5 * t;
    const sy = Math.sin(w.yaw / 2);
    const cy = Math.cos(w.yaw / 2);
    o.qx = cy * Math.sin(half);
    o.qy = sy * Math.cos(half);
    o.qz = -sy * Math.sin(half);
    o.qw = cy * Math.cos(half);
    this.world.stage.moved(o);
    if (t < 1) return;
    w.base = 0;
    w.deck = null;
    w.mode = 'down';
    // Two in three get up again soon. The others need a good lie down first.
    w.timer = this.rng.chance(0.67) ? this.rng.range(2.5, 6) : this.rng.range(30, 50);
  }

  /** Should this walker stand still before stepping onto a road or a level crossing? */
  private held(w: Walker, dt: number, env: PeopleEnv): boolean {
    const n = w.over;
    if (!n || !w.waiting) return false;
    const j = this.world.cutter.junction(n);
    if (j.rail) return env.railClosed(n);
    if (w.heedless || !j.signal) return false;
    const a = j.arms[w.road];
    if (!this.world.lit(n, w.road)) {
      // No light any more. Look for a gap, but not forever.
      w.looking += dt;
      return w.looking < 7 && this.rushing(w.obj.x, w.obj.z);
    }
    // Only start with enough time left to reach the other side.
    return !!a && walkLeft(this.world.seed, n.id, env.time) < (a.half * 2 + 1.2) / CROSS;
  }

  /** At the end of a pavement: around the corner, or over one of the two roads next to it. */
  private pick(w: Walker): void {
    const { line, rng, world } = { line: w.line, rng: this.rng, world: this.world };
    if (!line) return this.goHome(w);
    const node = w.over ?? (w.dir > 0 ? line.b : line.a);
    const j = world.cutter.junction(node);
    const { arms } = j;
    const n = arms.length;
    if (j.rail) {
      if (w.over) {
        // Safely over the rails. On along the same street.
        w.over = null;
        return this.stroll(w, line, w.side, w.dir, w.dir > 0 ? 0 : line.length);
      }
      const k = arms.findIndex((a) => a.line === line && a.start === w.dir < 0);
      const out = arms[(k + 1) % n]!;
      if (n !== 2 || k < 0) return this.stroll(w, line, w.side, -w.dir, w.dir > 0 ? line.length : 0);
      // To the other side of the rails, still on the same side of the street.
      const dir = out.start ? 1 : -1;
      const side = w.side * w.dir * dir;
      const [x, z] = ride(out.line, dir, out.clear, side * dir * walkAt(out.line));
      w.line = out.line;
      w.dir = dir;
      w.side = side;
      w.over = node;
      w.waiting = true;
      w.via.length = 0;
      w.tx = x;
      w.tz = z;
      return;
    }
    if (w.over) {
      // Across. The corner on this side is the new one.
      w.arm = w.next;
      w.over = null;
    }
    // Right of arm `k`, left of the one after it.
    const k = w.arm % n;
    const roll = n < 3 ? rng.next() * 0.55 : rng.next();
    if (roll < 0.28 || n === 1) return this.take(w, arms[k]!, 1);
    if (roll < 0.55) return this.take(w, arms[(k + 1) % n]!, -1);
    const back = roll < 0.78;
    const road = back ? k : (k + 1) % n;
    const to = back ? (k + n - 1) % n : (k + 1) % n;
    const [x, z] = corner(j, to);
    w.over = node;
    w.looking = 0;
    w.road = road;
    w.next = to;
    w.waiting = true;
    w.via.length = 0;
    w.tx = x + rng.range(-0.4, 0.4);
    w.tz = z + rng.range(-0.4, 0.4);
  }

  /** Sets out along an arm of a junction, on the right (1) or the left (-1) for who looks out along it. */
  private take(w: Walker, a: { line: Line; start: boolean }, right: number): void {
    const dir = a.start ? 1 : -1;
    const [, s] = this.closest(a.line, w.obj.x, w.obj.z);
    this.stroll(w, a.line, right * dir, dir, s);
    this.errand(w);
  }

  /** After running away, walk back to the closest street. */
  private goHome(w: Walker): void {
    const o = w.obj;
    this.unqueue(w);
    const line = this.road(o.x, o.z);
    if (!line) {
      // Out in the wild: anywhere will do.
      const a = this.rng.range(0, TAU);
      w.line = w.over = null;
      w.via.length = 0;
      w.tx = o.x + Math.cos(a) * 14;
      w.tz = o.z + Math.sin(a) * 14;
      return;
    }
    const [, s, side] = this.closest(line, o.x, o.z);
    this.stroll(w, line, side, this.rng.chance(0.5) ? 1 : -1, s);
  }
}

/** Is a point inside a solid object of this chunk? */
function blocked(chunk: Chunk, x: number, z: number): boolean {
  for (const o of chunk.objs) {
    if (!o || !o.arch.solid) continue;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz > (o.reach + 0.4) * (o.reach + 0.4)) continue;
    // Rotate into the box: yaw only, solids stand upright.
    const c = 1 - 2 * o.qy * o.qy;
    const s = 2 * o.qy * o.qw;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) < (o.arch.w * o.sx) / 2 + 0.3 && Math.abs(lz) < (o.arch.d * o.sz) / 2 + 0.3) return true;
  }
  return false;
}
