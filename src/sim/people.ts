/**
 * People who walk the pavements, wait at crossings, catch buses and trains and run when the
 * ground opens. Most of them look before they cross. Some do not, and get knocked over.
 */
import { TAU, clamp, damp, turnTo } from '../core/math';
import { Rng, hash, hash01 } from '../core/rng';
import { ARCH, type ArchKey, type Archetype } from './archetypes';
import { AID, Act, FALL, HOLD, JOB, RISE, TRIP, ageOf, cast, dropOf, slow, AIDS, ROLES } from './folk';
import { DECK, type Halt } from './halts';
import { CLOTHES } from './plan/fill';
import { ROADS, type Line, type Node } from './plan/net';
import { away } from './plan/shape';
import { WALK, corner, ride, walkAt, type Junction } from './plan/streets';
import { walkLeft } from './signals';
import { WATER } from './terrain';
import { QUEUE, State, type Chunk, type Obj, type World } from './world';

/**
 * walk, wait (at a kerb or a barrier), flee, idle (dancing), queue (at a halt),
 * board (on the way to an open door), fly (just been hit), down (lying on the pavement),
 * stare (at an accident), busy (stopped to do something), gawk (at the hole, from where it feels safe),
 * trip (while running), fallen (sitting there, then getting up), help (on the way to somebody who has fallen).
 */
type Mode = 'walk' | 'wait' | 'flee' | 'idle' | 'queue' | 'board' | 'fly' | 'down' | 'stare' | 'busy' | 'gawk' | 'trip' | 'fallen' | 'help';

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
  /** Goes down the stairs of a station, or into its hall, and is gone. */
  under = false;
  base = 0;
  /** Is somebody on asphalt or rails? Refreshed in every step. */
  exposed = false;
  /** Present pace. Nobody stops or starts from one moment to the next. */
  v = 0;
  /** Seconds until the next idea what to do besides walking. */
  mind = 0;
  /** The hole is no news before this time. */
  shy = 0;
  /** Where to look while standing. */
  face = 0;
  /** Seconds left of waving to somebody while walking. */
  greet = 0;
  /** How far from upright after lying flat, from 1 to 0, and seconds of sitting there afterwards. */
  tilt = 0;
  dazed = 0;
  /** Who is being helped up, and who that was when it began. */
  friend: Walker | null = null;
  met = 0;
  /** Goes up with everybody who gets this place in the list. */
  n = 0;
}

/** Something on its way from a hand to the ground. */
class Toss {
  obj: Obj | null = null;
  arch: Archetype | null = null;
  look = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  turn = 0;
}

/** Most things that people have dropped and that lie around at once. */
export const DROPPED = 16;
/** Things smaller than this part of the hole cannot be seen, so they are not dropped either. */
const SPECK = 0.0205;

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
/** How far ahead people look for water, in metres. */
const SHORE = [0.35, 0.9, 1.6] as const;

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
  /** Is this street closed off? Nobody sets out there, and nobody turns into it. */
  closed: (line: Line) => boolean = () => false;
  /** Whims have their own luck, so that they do not change what the rest of the city does. */
  private readonly whim: Rng;
  private readonly tosses: Toss[] = [];
  private born = 0;
  /** Radius of the hole in this step. */
  private r = 1;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 150,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Walker());
    for (let k = 0; k < DROPPED; k++) this.tosses.push(new Toss());
    this.whim = new Rng(hash(world.seed, 77));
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

  /**
   * Walks along a pavement to the corner at its end, starting `s` metres from the start of the line.
   * Everybody keeps a little to the right of its middle, so those who meet pass each other.
   */
  private stroll(w: Walker, line: Line, side: number, dir: number, s: number, jitter = this.rng.range(0.02, line.kind === 'lane' ? 0.18 : 0.45)): void {
    const { j, arm } = this.end(line, side, dir);
    w.line = line;
    w.side = side;
    w.dir = dir;
    w.arm = arm;
    w.over = null;
    w.dash = false;
    const off = side * dir * walkAt(line);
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
    if (this.closed(line) || (line.kind === 'lane' && rng.chance(0.5))) return false;
    const side = rng.chance(0.5) ? 1 : -1;
    const s = rng.range(0.15, 0.85) * line.length;
    const [x, z] = ride(line, 1, s, side * walkAt(line));
    if (Math.hypot(x - env.x, z - env.z) > env.range * 1.1 || (from > 0.5 && !this.world.hidden(x, z, 0.5, 2))) return false;
    const key: ArchKey = rng.chance(0.13) ? 'jogger' : rng.chance(0.16) ? 'gazer' : rng.chance(0.3) ? 'worker' : 'person';
    this.create(w, key, x, z);
    const dir = rng.chance(0.5) ? 1 : -1;
    this.stroll(w, line, side, dir, s);
    // On a lane and its narrow bridges there is no room for two.
    if (key === 'person' && line.kind !== 'lane' && !slow(w.obj) && this.whim.chance(0.24)) this.pal(w, line, side, dir, s, from > 0.5);
    return true;
  }

  private create(w: Walker, key: ArchKey, x: number, z: number): void {
    const { rng } = this;
    const o = this.world.spawn(ARCH[key], x, z, 0, 1, rng.range(0.88, 1.08), 1, rng.pick(CLOTHES), State.Driven);
    o.look = hash(this.world.seed, ++this.born, 42);
    cast(o, this.world.cutter.areaAt(x, z) ?? 'suburbs', this.world.night, undefined, false, this.world.weather.cold);
    this.start(w, o);
    w.speed = key === 'jogger' ? 3 : rng.range(1.2, 1.8);
    if (o.aid === AID.stick) w.speed *= 0.55;
    else if (slow(o)) w.speed *= 0.85;
    else if (ageOf(o.look, ROLES[o.job]!, AIDS[o.aid]!) === 'old') w.speed *= 0.72;
    w.v = w.speed;
  }

  /** Two who walk side by side and talk, as far as the next corner. */
  private pal(first: Walker, line: Line, side: number, dir: number, s: number, unseen: boolean): void {
    const w = this.slot();
    if (!w) return;
    const [x, z] = ride(line, dir, dir > 0 ? s : line.length - s, side * dir * walkAt(line) + 0.42);
    if (unseen && !this.world.hidden(x, z, 0.5, 2)) return;
    this.create(w, 'person', x, z);
    w.speed = first.speed;
    this.stroll(first, line, side, dir, s, -0.36);
    this.stroll(w, line, side, dir, s, 0.42);
    first.obj.act = Act.Talk;
    w.obj.act = Act.Chat;
    if (slow(w.obj)) w.obj.aid = AID.none;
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
    w.yaw = w.face;
    w.obj.setYaw(w.yaw);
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
    w.face = Math.atan2(h.uz * h.side, -h.ux * h.side);
    w.v = 0;
    w.obj.act = Act.Free;
    w.obj.y = w.base;
    this.world.stage.moved(w.obj);
  }

  /** Turns on the spot towards where somebody wants to look. */
  private look(w: Walker, dt: number): void {
    const by = turnTo(w.yaw, w.face);
    if (by < 0.01 && by > -0.01) return;
    w.yaw += by * damp(6, dt);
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
    if (h.way !== 0) {
      const at = this.way(h);
      if (!at) return this.goHome(w);
      w.mode = 'walk';
      w.obj.act = Act.Free;
      w.under = true;
      w.via.length = 0;
      [w.tx, w.tz] = at;
      return;
    }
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

  /** The way out of a large station, if it is still there. */
  private way(h: Halt): [number, number] | null {
    const f = Math.sign(h.way);
    const x = h.x + h.ux * h.way;
    const z = h.z + h.uz * h.way;
    // Stairs stand on the platform, the hall behind its end.
    for (const d of [0, 7 * f]) {
      const [px, pz] = [x + h.ux * d, z + h.uz * d];
      // The middle of the hall is often in the next chunk.
      const found = [-9, 9].some((a) => [-9, 9].some((b) => this.world.chunkAt(px + a, pz + b)?.objs.some((o) => o && (o.arch === ARCH.stairs || o.arch === ARCH.terminus) && Math.hypot(o.x - px, o.z - pz) < 9)));
      if (found) return [x - h.ux * f * 1.2, z - h.uz * f * 1.2];
    }
    return null;
  }

  /** Somebody comes up from the street to wait for the next train. */
  arrive(h: Halt): void {
    if (this.alive > this.target * 1.3 + 10 || !h.standing) return;
    const at = this.way(h);
    const w = at && this.slot();
    if (!w) return;
    this.alive++;
    this.create(w, this.rng.chance(0.35) ? 'worker' : 'person', at[0], at[1]);
    w.line = h.line;
    w.side = h.side;
    w.dir = h.side;
    w.deck = h;
    w.base = Math.abs(h.way - h.side * QUEUE) < 15 ? DECK : 0;
    this.join(w, h);
    if (w.halt !== h) this.leave(w, h);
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

  /** Is there no water on the straight way to a line? */
  private dry(l: Line, x: number, z: number): boolean {
    const [d, s] = this.closest(l, x, z);
    const [tx, tz] = ride(l, 1, s, 0);
    const n = Math.min(24, Math.ceil(d / 1.5));
    for (let k = 1; k < n; k++) if (this.wet(x + ((tx - x) * k) / n, z + ((tz - z) * k) / n)) return false;
    return true;
  }

  /** The road closest to a place, on this side of the water if there is one. */
  private road(x: number, z: number): Line | null {
    let best: Line | null = null;
    let d = Infinity;
    let across: Line | null = null;
    let least = Infinity;
    for (const l of this.paths(x, z)) {
      const e = away(l.pts, x, z) - l.half;
      if (e < least) {
        least = e;
        across = l;
      }
      if (e < d && this.dry(l, x, z)) {
        d = e;
        best = l;
      }
    }
    return best ?? across;
  }

  /** The streets around a crossing have been closed: whoever walks there turns to the way out, without any hurry. */
  disperse(node: Node): void {
    for (const w of this.list) {
      const { line } = w;
      if (!w.active || w.mode !== 'walk' || !line || w.halt || w.over || w.dash || w.base > 0 || !this.closed(line)) continue;
      const dir = line.a === node ? 1 : -1;
      if (w.dir === dir) continue;
      const { act } = w.obj;
      // Two who walk side by side go on doing so.
      this.stroll(w, line, w.side, dir, this.closest(line, w.obj.x, w.obj.z)[1], act === Act.Talk ? -0.36 : act === Act.Chat ? 0.42 : undefined);
    }
  }

  /** People climb out of a wreck and run. */
  evacuate(o: Obj, most: number): void {
    for (let k = 0; k < most && o.riders > 1; k++) {
      const w = this.slot();
      if (!w) return;
      const a = this.rng.range(0, TAU);
      const [x, z] = [o.x + Math.cos(a) * 2, o.z + (Math.sin(a) < 0 ? -1 : 1) * 2.6];
      // On a narrow bridge they stay between the rails. Out of the water they climb where it ends, or not at all.
      const at = !this.wet(x, z) ? [x, z] : !this.wet(o.x, o.z) ? [o.x, o.z] : this.landing(o.x, o.z);
      if (!at) return;
      o.riders--;
      this.create(w, 'person', at[0]!, at[1]!);
      // Whatever they had with them stays inside.
      w.obj.held = 0;
      this.scare(w, 3);
    }
  }

  /** Runs from now on, for at least some seconds. One in four lets go of what they hold: more would feed the hole. */
  private scare(w: Walker, time = 0): void {
    // Nobody is afraid of this hole. Their bus is gone, so they walk.
    if (this.r < 0) return this.walkOn(w);
    w.mode = 'flee';
    w.under = false;
    w.timer = time;
    w.friend = null;
    w.obj.act = Act.Flee;
    this.screams++;
    if (hash01(w.obj.look, 31) < 0.25) this.fling(w, 1.5);
  }

  /** What somebody holds falls to the ground, a little further on. It stays there and can be eaten. */
  private fling(w: Walker, speed: number): void {
    const o = w.obj;
    const key = dropOf(o.held);
    if (!key || ARCH[key].need < this.r * SPECK) return;
    // Only so many of them. The rest hold on to their things.
    const t = this.tosses.find((q) => !q.obj);
    let lying = 0;
    for (const s of this.world.strays) if (s.held > 0 && s.arch.cat === 'street') lying++;
    if (!t || lying >= DROPPED) return;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    const thing = this.world.spawn(ARCH[key], o.x - c * 0.28, o.z + s * 0.28, w.yaw, 1, 1, 1, o.tint, State.Still);
    thing.look = o.look;
    thing.job = o.job;
    thing.aid = o.aid;
    thing.held = o.held;
    thing.y = o.y + 0.75;
    o.held = 0;
    t.obj = thing;
    t.arch = thing.arch;
    t.look = thing.look;
    t.vx = s * speed;
    t.vz = c * speed;
    t.vy = 1.2;
    t.yaw = w.yaw;
    t.turn = -1.4;
    this.tumble(t, 0);
    this.world.abandon(thing);
  }

  /** Things in the air, until they lie flat. */
  private tumble(t: Toss, dt: number): void {
    const o = t.obj!;
    // The hole was faster, and somebody else has this object now.
    if (o.state !== State.Still || o.arch !== t.arch || o.look !== t.look) {
      t.obj = null;
      return;
    }
    t.vy -= 9.8 * dt;
    o.x += t.vx * dt;
    o.z += t.vz * dt;
    o.y = Math.max(0, o.y + t.vy * dt);
    t.turn = o.y === 0 ? 0 : Math.min(0, t.turn + dt * 3.2);
    pitched(o, t.yaw, t.turn);
    this.world.stage.moved(o);
    if (o.y === 0) t.obj = null;
  }

  /** Somebody was in front of a vehicle moving along (dx, dz). Off to the side they go. */
  knock(w: Walker, dx: number, dz: number, v: number): void {
    const o = w.obj;
    this.unqueue(w);
    this.fling(w, 2.5);
    w.mode = 'fly';
    o.act = Act.Fly;
    w.friend = null;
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
    if (this.wet(x, z)) [x, z] = this.landing(x, z) ?? [o.x, o.z];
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
    w.under = false;
    w.base = 0;
    w.dash = false;
    w.timer = 0;
    w.exposed = false;
    w.heedless = o.arch === ARCH.gazer;
    w.yaw = w.face = 2 * Math.atan2(o.qy, o.qw);
    w.v = 0;
    w.mind = this.whim.range(2, 20);
    w.shy = w.greet = w.tilt = w.dazed = 0;
    w.friend = null;
    w.n++;
    o.act = Act.Free;
    o.y = o.lean = 0;
    o.setYaw(w.yaw);
  }

  /** Someone who was standing around becomes a runner. */
  startle(o: Obj): Walker | null {
    // Whoever fell into the water does not run on it: out they go, to where it ends.
    const shore = this.wet(o.x, o.z) ? this.landing(o.x, o.z) : undefined;
    if (shore === null) return null;
    const w = this.slot();
    if (!w) return null;
    this.world.detach(o);
    o.state = State.Driven;
    this.start(w, o);
    w.speed = 1.5;
    if (!shore) this.scare(w);
    else {
      w.mode = 'fly';
      o.act = Act.Fly;
      [w.fx, w.fz] = [o.x, o.z];
      [w.tx, w.tz] = shore;
    }
    return w;
  }

  /** Somebody important jumps out of a car just in time and runs, briefcase first. */
  bolt(x: number, z: number): void {
    const w = this.slot();
    if (!w || this.wet(x, z)) return;
    this.create(w, 'person', x, z);
    cast(w.obj, 'downtown', 0, 'smart', true);
    w.obj.held = HOLD.briefcase;
    w.speed = 1.7;
    this.scare(w);
  }

  /** Something happened there. Those who are close stop and look. */
  gape(x: number, z: number): void {
    for (const w of this.list) {
      if (!w.active || w.exposed || w.mode !== 'walk' || w.base > 0) continue;
      const d = Math.hypot(w.obj.x - x, w.obj.z - z);
      if (d > 20 || d < 2 || !this.rng.chance(0.7)) continue;
      w.mode = 'stare';
      w.timer = this.rng.range(4, 10);
      w.face = Math.atan2(x - w.obj.x, z - w.obj.z);
      w.obj.act = this.whim.chance(0.35) ? Act.Point : this.whim.chance(0.4) ? Act.Shock : Act.Free;
    }
  }

  /** Drops a dancing crowd around a point. */
  party(x: number, z: number, n: number): void {
    for (let k = 0; k < n; k++) {
      const w = this.slot();
      if (!w) return;
      const a = this.rng.range(0, TAU);
      const d = Math.sqrt(this.rng.next()) * 7;
      if (this.wet(x + Math.cos(a) * d, z + Math.sin(a) * d)) continue;
      const o = this.world.spawn(ARCH.reveller, x + Math.cos(a) * d, z + Math.sin(a) * d, a, 1, 1, 1, this.rng.pick(CLOTHES), State.Driven);
      o.look = hash(this.world.seed, ++this.born, 42);
      cast(o, 'oldtown', this.world.night);
      this.start(w, o);
      o.act = Act.Dance;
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
    this.r = env.r;
    for (const t of this.tosses) if (t.obj) this.tumble(t, dt);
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
      else if (w.mode === 'walk' && w.base === 0 && !w.over && !w.dash) this.part(w, dt);
    }
    for (let tries = 0; tries < 5 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
    this.alive = alive;
  }

  /** Steps aside for somebody close ahead. Only ever sideways and on the pavement, so nobody gets stuck. */
  private part(w: Walker, dt: number): void {
    const o = w.obj;
    const { line } = w;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    for (const q of this.list) {
      if (q === w || !q.active || q.mode === 'fly') continue;
      const dx = q.obj.x - o.x;
      const dz = q.obj.z - o.z;
      if (dx > 2.2 || dx < -2.2 || dz > 2.2 || dz < -2.2) continue;
      const ahead = dx * s + dz * c;
      const right = dz * s - dx * c;
      if (w.greet <= 0 && o.act === Act.Free && ahead > 0.8 && q.mode === 'walk' && this.whim.chance(dt * 0.12)) w.greet = 1.3;
      if (ahead < -0.3 || ahead > 1.6 || right > 0.62 || right < -0.62) continue;
      // Away from the other, to the right when in doubt.
      const by = (right > 0.05 ? -0.75 : 0.75) * dt;
      const x = o.x - c * by;
      const z = o.z + s * by;
      if (line) {
        const out = away(line.pts, x, z) - line.half;
        if (out < 0.3 || out > (line.kind === 'lane' ? 1.4 : WALK - 0.2)) continue;
      }
      if (this.world.cutter.onRoad(x, z) || this.wet(x, z)) continue;
      o.x = x;
      o.z = z;
    }
  }

  /** Something to do for a moment, for somebody on a pavement. */
  private idea(w: Walker, d: number, fear: number): void {
    const { whim } = this;
    const o = w.obj;
    w.mind = whim.range(7, 24);
    if (w.exposed || w.halt || w.over || w.dash || w.base > 0 || !w.line || o.act !== Act.Free || d < fear + 6 || o.job === JOB.sport || w.line.kind === 'lane') return;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    // From the road to the houses.
    const out = w.side * w.dir;
    const wall = Math.atan2(-c * out, s * out);
    const stop = (act: Act, time: number, face: number): void => {
      w.mode = 'busy';
      w.timer = time;
      w.face = face;
      w.v = 0;
      o.act = act;
    };
    if (o.job === JOB.cleaner && o.held > 0) return stop(Act.Sweep, whim.range(9, 18), wall + whim.range(-0.6, 0.6));
    if (o.held === HOLD.parcel) return stop(Act.Use, 3, wall);
    for (const q of this.list) {
      if (q === w || !q.active || q.mode !== 'walk' || q.exposed || q.halt || q.over || q.dash || q.base > 0 || q.obj.act !== Act.Free || q.obj.job === JOB.sport) continue;
      const dx = q.obj.x - o.x;
      const dz = q.obj.z - o.z;
      const near = Math.hypot(dx, dz);
      if (near > 3 || near < 0.6 || !whim.chance(0.75)) continue;
      const time = whim.range(6, 15);
      stop(Act.Talk, time, Math.atan2(dx, dz));
      q.mode = 'busy';
      q.timer = time + 0.5;
      q.face = Math.atan2(-dx, -dz);
      q.v = 0;
      q.obj.act = Act.Chat;
      return;
    }
    if (o.held > 0 && whim.chance(0.55)) return stop(Act.Use, whim.range(4, 10), w.yaw + whim.range(-0.5, 0.5));
    const area = this.world.cutter.areaAt(o.x + Math.sin(wall) * 4, o.z + Math.cos(wall) * 4);
    if ((area === 'oldtown' || area === 'downtown' || area === 'village' || area === 'fishing') && whim.chance(0.6)) stop(Act.Use, whim.range(3, 8), wall);
  }

  /** Something is wrong over there. What people do about it depends on who they are. */
  private gawk(w: Walker, time: number, dx: number, dz: number): void {
    const { whim } = this;
    const o = w.obj;
    w.shy = time + whim.range(9, 20);
    const roll = whim.next();
    // Some just turn their heads.
    if (roll < 0.3) return;
    w.mode = 'gawk';
    w.timer = whim.range(1.3, 3.4);
    w.face = Math.atan2(-dx, -dz);
    w.v = 0;
    w.greet = 0;
    const phone = o.held === HOLD.phone || o.held === HOLD.film || o.held === HOLD.camera || o.held === HOLD.call;
    o.act = slow(o) ? Act.Free : phone && roll < 0.75 ? Act.Film : roll < 0.55 ? Act.Point : roll < 0.75 ? Act.Shock : Act.Back;
  }

  /** Is there nothing but pavement and grass between two places? */
  private safe(x: number, z: number, tx: number, tz: number): boolean {
    for (let k = 1; k <= 5; k++) if (this.world.cutter.onRoad(x + ((tx - x) * k) / 5, z + ((tz - z) * k) / 5, 0.2)) return false;
    return true;
  }

  /** Can somebody walk straight from one place to another? The last metre is where the other one lies. */
  private open(x: number, z: number, tx: number, tz: number, d: number): boolean {
    for (let s = 0.4; s < d - 0.9; s += 0.4) {
      const [px, pz] = [x + ((tx - x) * s) / d, z + ((tz - z) * s) / d];
      const chunk = this.world.chunkAt(px, pz);
      if (!chunk || blocked(chunk, px, pz) || this.wet(px, pz)) return false;
    }
    return true;
  }

  /** Would somebody here stand on open water? */
  private wet(x: number, z: number): boolean {
    const { land } = this.world;
    return land.ground(x, z) < WATER && !land.deck(x, z) && !this.world.frozen(x, z);
  }

  /** Water all around, and perhaps the hole behind. They stand and stare. */
  private cornered(w: Walker, dx: number, dz: number): void {
    const o = w.obj;
    w.v = 0;
    if (w.mode === 'flee' || w.mode === 'trip') {
      w.mode = 'flee';
      o.act = Act.Shock;
      w.yaw = Math.atan2(-dx, -dz);
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      return;
    }
    // A way that ends in the water is no way. After a moment they look for another one.
    this.goHome(w);
    w.mode = 'stare';
    // Without a dry way to any road there is no hurry: they look at the view.
    const line = this.road(o.x, o.z);
    w.timer = line && !this.dry(line, o.x, o.z) ? this.whim.range(20, 45) : this.whim.range(2, 5);
    w.face = w.yaw;
  }

  /** The closest dry place that is on no road, or null. */
  private landing(x: number, z: number): [number, number] | null {
    for (let d = 1; d < 14; d += 1) {
      for (let k = 0; k < 16; k++) {
        const [px, pz] = [x + Math.sin(k * 0.3927) * d, z + Math.cos(k * 0.3927) * d];
        if (!this.wet(px, pz) && !this.world.cutter.onRoad(px, pz, 0.6)) return [px, pz];
      }
    }
    return null;
  }

  /**
   * Turns `vx` and `vz` along the shore when they lead into the water, and around houses for
   * somebody who runs without a way. Nowhere to go: no speed at all.
   */
  private ashore(o: Obj, vx: number, vz: number, runs: boolean): [number, number] {
    const v = Math.hypot(vx, vz);
    if (v < 1e-6) return [vx, vz];
    const a = Math.atan2(vx, vz);
    if (this.wet(o.x, o.z)) {
      // The bridge is gone, or the ice. Out by the shortest way.
      for (let d = 1.5; d < 60; d *= 1.5) {
        for (let k = 0; k < 16; k++) {
          const b = a + (k % 2 === 0 ? k : -k - 1) * (Math.PI / 16);
          if (!this.wet(o.x + Math.sin(b) * d, o.z + Math.cos(b) * d)) return [Math.sin(b) * v, Math.cos(b) * v];
        }
      }
      return [vx, vz];
    }
    const home = this.world.chunkAt(o.x, o.z);
    const walls = runs && home !== undefined && !blocked(home, o.x, o.z);
    const dry = (b: number): boolean => {
      for (const d of SHORE) {
        const [x, z] = [o.x + Math.sin(b) * d, o.z + Math.cos(b) * d];
        if (this.wet(x, z)) return false;
        const chunk = walls && d < 1 && this.world.chunkAt(x, z);
        if (chunk && blocked(chunk, x, z)) return false;
      }
      return true;
    };
    if (dry(a)) return [vx, vz];
    // Everybody has a side they try first, so that nobody runs to and fro.
    const first = hash01(o.look, 57) < 0.5 ? -1 : 1;
    for (let k = 1; k <= 7; k++) for (const side of [first, -first]) if (dry(a + side * k * 0.3)) return [Math.sin(a + side * k * 0.3) * v, Math.cos(a + side * k * 0.3) * v];
    return [0, 0];
  }

  /** Somebody close by may come and help. */
  private beg(w: Walker): void {
    if (!this.whim.chance(0.55)) return;
    for (const q of this.list) {
      if (q === w || !q.active || q.mode !== 'walk' || q.exposed || q.halt || q.over || q.dash || q.base > 0 || slow(q.obj) || q.obj.act !== Act.Free) continue;
      const d = Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z);
      if (d > 11 || !this.safe(q.obj.x, q.obj.z, w.obj.x, w.obj.z) || !this.open(q.obj.x, q.obj.z, w.obj.x, w.obj.z, d)) continue;
      q.mode = 'help';
      q.timer = 9;
      q.friend = w;
      q.met = w.n;
      return;
    }
  }

  /** On the way to somebody on the ground, then a hand to pull. */
  private assist(w: Walker, dt: number): void {
    const o = w.obj;
    const q = w.friend;
    w.timer -= dt;
    if (!q || !q.active || q.n !== w.met || (q.mode !== 'fallen' && q.mode !== 'down') || w.timer < 0 || w.exposed) {
      w.friend = null;
      w.mode = 'walk';
      o.act = Act.Free;
      // The old way may lead through a house from here.
      this.goHome(w);
      return;
    }
    const dx = q.obj.x - o.x;
    const dz = q.obj.z - o.z;
    const d = Math.hypot(dx, dz);
    w.face = Math.atan2(dx, dz);
    if (d > 0.95) {
      w.v += (2 - w.v) * damp(6, dt);
      o.x += (dx / d) * w.v * dt;
      o.z += (dz / d) * w.v * dt;
      w.yaw += turnTo(w.yaw, w.face) * damp(9, dt);
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      return;
    }
    o.act = Act.Help;
    w.v = 0;
    this.look(w, dt);
    if (q.mode === 'down') q.timer = Math.min(q.timer, 0.5);
    else q.dazed = Math.min(q.dazed, Math.max(0, q.timer - FALL) + 0.4);
  }

  /** Falls on the behind, sits there for a moment and gets up again. True as long as that lasts. */
  private sprawl(w: Walker, dt: number, close: boolean): boolean {
    const o = w.obj;
    const from = w.timer;
    w.timer += dt;
    if (w.tilt > 0) {
      // From flat on the back to sitting.
      w.tilt = Math.max(0, w.tilt - dt / 0.45);
      o.y = 0.2 * w.tilt;
      o.lean = w.tilt;
      pitched(o, w.yaw, (-Math.PI / 2) * w.tilt);
      this.world.stage.moved(o);
    } else if (close) return false;
    if (from < FALL && w.timer >= FALL) this.beg(w);
    o.act = w.timer < FALL ? Act.Fall : w.timer < FALL + w.dazed ? Act.Floor : Act.Rise;
    if (w.timer < FALL + w.dazed + RISE) return true;
    w.mode = 'walk';
    o.act = Act.Free;
    w.v = 0;
    this.goHome(w);
    return true;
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
        if (h.kind !== 'rail' || !h.standing || h.way !== 0) continue;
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
      w.mode = 'fallen';
      w.timer = FALL;
      w.dazed = 0.9;
      w.tilt = 1;
      w.speed = 1.3;
      return;
    }
    const fear = env.r * 1.5 + 4.5;
    // Up in no time when it comes close.
    if (w.mode === 'fallen' && this.sprawl(w, dt, d < fear)) return;
    if (d < fear && w.mode !== 'flee') {
      this.unqueue(w);
      this.scare(w);
    }
    if (w.mode === 'stare' || w.mode === 'busy' || w.mode === 'gawk') {
      w.timer -= dt;
      this.look(w, dt);
      if (w.mode === 'gawk' && o.act === Act.Back) this.retreat(w, dt, dx / d, dz / d);
      if (w.timer > 0 && (w.mode !== 'busy' || d > fear + 5)) return;
      // The parcel stays at the door.
      if (w.mode === 'busy' && o.held === HOLD.parcel) this.fling(w, 0.4);
      w.mode = 'walk';
      o.act = Act.Free;
    }
    if (w.mode === 'help') return this.assist(w, dt);
    if (w.mode === 'walk' && !w.exposed && !w.halt && !w.over && !w.dash && w.base === 0) {
      if (d < fear + 6 + env.r * 0.5 && env.time > w.shy) this.gawk(w, env.time, dx, dz);
      else if ((w.mind -= dt) < 0) this.idea(w, d, fear);
      if ((w.mode as Mode) !== 'walk') return;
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
        this.scare(w, 1.5);
        return;
      }
      if (!h.standing || w.timer <= 0) return this.walkOn(w);
      this.look(w, dt);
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
    const runs = w.mode === 'flee' || w.mode === 'trip';
    if (runs) {
      pace = 3.4 + env.r * 0.28;
      if (w.mode === 'trip') {
        // Loses speed until the feet are under the body again, or not.
        const far = (w.timer += w.v * dt) / TRIP;
        pace *= 1 - 0.45 * far;
        if (far >= 1) {
          w.timer = 0;
          w.mode = 'flee';
          o.act = Act.Flee;
          if (!w.exposed && this.whim.chance(0.65)) {
            w.mode = 'fallen';
            w.dazed = this.whim.range(0.8, 2.6);
            w.v = 0;
            this.fling(w, 1);
            return;
          }
        }
      } else if (d > fear * 1.15 && w.timer <= 0 && !w.exposed && w.base === 0 && o.aid === AID.none && this.whim.chance(dt * 0.09)) {
        w.mode = 'trip';
        w.timer = 0;
        o.act = Act.Trip;
      }
      // Not everyone runs in a perfectly sensible direction.
      const wobble = Math.sin(w.phase * 0.35) * 0.7;
      const k = 1 / Math.max(d, 0.01);
      vx = (dx * k - dz * k * wobble) * pace;
      vz = (dz * k + dx * k * wobble) * pace;
      if (w.mode === 'flee') w.timer -= dt;
      if (w.mode === 'flee' && d > fear * 1.7 && w.timer <= 0) {
        w.calm += dt;
        if (w.calm > 1.2) {
          w.calm = 0;
          w.mode = 'walk';
          o.act = Act.Free;
          w.shy = env.time + 6;
          this.goHome(w);
        }
      }
    } else if (w.mode === 'idle') {
      // Dancing on the spot.
      w.phase += dt * 7;
      w.yaw += dt * Math.sin(w.phase * 0.3) * 2;
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      w.timer -= dt;
      if (w.timer <= 0) {
        // The party is over.
        w.mode = 'walk';
        o.act = Act.Free;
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
        if (w.under) {
          this.release(w);
          this.world.destroy(o);
          return;
        }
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
        w.v = 0;
        w.greet = 0;
        if (o.act === Act.Wave) o.act = Act.Free;
        w.face = Math.atan2(gx, gz);
        this.look(w, dt);
        if (o.y !== w.base) {
          o.y = w.base;
          this.world.stage.moved(o);
        }
        return;
      }
      if (w.mode === 'wait') w.mode = 'walk';
      w.waiting = false;
      if (w.mode === 'board') pace = 2.8;
      else if (slow(o)) pace = w.over || w.exposed ? 2.2 : pace;
      else if (w.over && !w.heedless) pace = Math.max(pace, CROSS);
      else if (w.exposed && !w.heedless) pace = Math.max(pace, 3.2);
      // Into the new pace within a step or two.
      pace = w.v += (pace - w.v) * damp(9, dt);
      vx = (gx / g) * pace;
      vz = (gz / g) * pace;
      if (w.greet > 0) {
        w.greet -= dt;
        if (o.act === Act.Free && w.greet > 0) o.act = Act.Wave;
      } else if (o.act === Act.Wave) o.act = Act.Free;
    }
    const bound = vx !== 0 || vz !== 0;
    [vx, vz] = this.ashore(o, vx, vz, runs);
    if (bound && vx === 0 && vz === 0) return this.cornered(w, dx, dz);
    if (w.mode === 'flee' && o.act === Act.Shock) o.act = Act.Flee;
    const nx = o.x + vx * dt;
    const nz = o.z + vz * dt;
    const [sx, sz] = [o.x, o.z];
    const chunk = this.world.chunkAt(sx, sz);
    if (!runs || !chunk || !blocked(chunk, nx, nz)) {
      o.x = nx;
      o.z = nz;
    } else if (!blocked(chunk, nx, o.z)) o.x = nx;
    else if (!blocked(chunk, o.x, nz)) o.z = nz;
    else if (blocked(chunk, o.x, o.z)) {
      // Jumped up from a bench at a wall: the way they looked is free.
      o.x += Math.sin(w.face) * pace * dt;
      o.z += Math.cos(w.face) * pace * dt;
    }
    if (this.wet(o.x, o.z) && !this.wet(sx, sz)) {
      // Along a wall and into the water? Rather not.
      o.x = sx;
      o.z = sz;
    }
    w.phase += dt * pace * 3.4;
    w.v = pace;
    // The body follows the feet around a corner.
    w.yaw += turnTo(w.yaw, Math.atan2(vx, vz)) * damp(runs ? 14 : 9, dt);
    o.y = w.base;
    o.setYaw(w.yaw);
    this.world.stage.moved(o);
  }

  /** Slowly backwards, with the eyes on it, as long as there is pavement behind. */
  private retreat(w: Walker, dt: number, ux: number, uz: number): void {
    const o = w.obj;
    w.v += (0.85 - w.v) * damp(5, dt);
    const x = o.x + ux * w.v * dt;
    const z = o.z + uz * w.v * dt;
    const chunk = this.world.chunkAt(x, z);
    if (this.world.cutter.onRoad(x, z, 0.3) || (chunk && blocked(chunk, x, z)) || this.wet(x + ux * 0.4, z + uz * 0.4)) {
      o.act = Act.Shock;
      return;
    }
    o.x = x;
    o.z = z;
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
    pitched(o, w.yaw, (-Math.PI / 2) * 5 * t);
    this.world.stage.moved(o);
    if (t < 1) return;
    w.base = 0;
    w.deck = null;
    w.mode = 'down';
    o.act = Act.Flat;
    this.beg(w);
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
    // Friends part at the corner.
    if (w.obj.act === Act.Talk || w.obj.act === Act.Chat) w.obj.act = Act.Free;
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
    // The lights are too quick for some. They stay on their side.
    let roll = n < 3 || slow(w.obj) ? rng.next() * 0.55 : rng.next();
    // Not into a street that is closed off, if the other one is open.
    if (n > 1 && roll < 0.55) {
      const [right, left] = [this.closed(arms[k]!.line), this.closed(arms[(k + 1) % n]!.line)];
      if (right !== left) roll = right ? 0.4 : 0.1;
    }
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
    w.under = false;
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

/** Turns something by its heading, and then forwards around its own left. */
function pitched(o: Obj, yaw: number, pitch: number): void {
  const s = Math.sin(pitch / 2);
  const c = Math.cos(pitch / 2);
  const sy = Math.sin(yaw / 2);
  const cy = Math.cos(yaw / 2);
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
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
