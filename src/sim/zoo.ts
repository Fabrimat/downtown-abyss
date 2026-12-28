/**
 * What happens at a zoo. Its animals graze in their enclosures like any others, see animals.ts. When a piece of a fence is
 * gone, those behind it run: along the paths, through the gate or a gap in the wall, and then up and down the roads of the
 * city. Cars brake for them, people run or stare, and the keepers come after them. When the glass house goes down its birds fly away.
 *
 * The city knows which pieces are missing, and everything follows from that, so nothing has to be kept. Whoever has
 * set out belongs to nobody any more: it is gone when the run is put away.
 */
import { clamp, damp, turnTo } from '../core/math';
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { JOB } from './folk';
import type { People } from './people';
import { ROADS, type Line } from './plan/net';
import { localOf, siteOf, type Site } from './plan/site';
import { ride } from './plan/streets';
import { ACROSS, AVENUE, DEEP, FRONT, HOUSE, PENS, WALL, fenceOf, wayOut, type Beast, type Pen, type Spot } from './plan/zoo';
import type { Guest, Traffic } from './traffic';
import { State, type Obj, type World } from './world';
import type { Wall } from './solids';

/** `out`: an enclosure is open, and somebody comes out. `empty`: it is open, but the hole has had them all before. `birds`: so is the glass house. `all`: nobody is left behind any fence. */
export type ZooEvent = 'out' | 'empty' | 'birds' | 'all';

export interface ZooHooks {
  zoo(e: ZooEvent, x: number, z: number, beast: Beast): void;
}

/** How fast each of them runs, in metres per second, and how high it jumps, as a share of its size. */
const GAIT: Record<Beast, readonly [run: number, hop: number]> = {
  elephant: [4.2, 0.03],
  giraffe: [6, 0.05],
  lion: [6.6, 0.14],
  zebra: [7.2, 0.12],
  kangaroo: [6.2, 0.6],
  penguin: [1.8, 0.1],
  flamingo: [3.2, 0.1],
};
/** From these everybody runs. The others are only stared at. */
const FEARED: ReadonlySet<ArchKey> = new Set<ArchKey>(['lion', 'elephant']);
/** Seconds that they are in a hurry. After that they walk, at this share of their speed. */
const HURRY = 28;
const STROLL = 0.42;
/** After so many seconds in front of a car that waits for them, they turn round. */
const PATIENCE = 2;
/** Seconds between two of them at the gap in the fence. */
const FILE = 0.55;
/**
 * A keeper runs this fast, stays so far behind, and gives up when there is nobody so close. So many come for each
 * enclosure, as long as there is one left for each of those that are still closed.
 */
const KEEPER = 4.7;
const RESPECT = 3;
const LOST = 60;
const KEEPERS = 2;
/** What stands in the way of everybody who is out, how broad they are, and where the towers of the gate begin and end. */
const FIRM: ReadonlySet<ArchKey> = new Set<ArchKey>([...WALL.map((w) => w.key), 'zoofence', 'birdhouse']);
const BODY = 0.45;
const TOWERS = [4.2, 6.4, 0.85] as const;
/** How often the pieces are counted, and so close to the zoo. */
const LOOK = 0.25;
const NEAR = 420;
/** Birds in the glass house. */
const FLOCK = 14;
const PLUMES = [0xe4483c, 0x2f9fd0, 0xf0c43c, 0x3fae6a] as const;
/** So close one sees them leave, from so many metres away, and for so many seconds. */
const WHOLE = 74;
const SHOWN = 4.5;

export interface Runner extends Guest {
  keeper: boolean;
  /** Places to pass before the road, the next one first. */
  way: [number, number][];
  line: Line | null;
  dir: 1 | -1;
  s: number;
  off: number;
  yaw: number;
  phase: number;
  /** Seconds until it starts, since then, until it may turn back again, and since it has last got anywhere. */
  wait: number;
  age: number;
  turned: number;
  still: number;
  /** Whom a keeper is after. */
  prey: Runner | null;
}

interface Bird {
  obj: Obj;
  a: number;
  r: number;
  t: number;
  x: number;
  z: number;
  way: number;
}

type Target = { x: number; z: number; r: number };

export class Zoo {
  /** Everybody who is out: animals and their keepers. */
  readonly out: Runner[] = [];
  readonly birds: Bird[] = [];
  private q: Site | null = null;
  private id = NaN;
  private look = 0;
  private shown = 0;
  private gasp = 0;
  private readonly rng: Rng;
  /** Enclosures that are open, and those that have been seen as a whole. The glass house comes after the last of them. */
  private readonly open = new Set<number>();
  private readonly seen = new Set<number>();
  private readonly fences: readonly Spot[][] = PENS.map(fenceOf);
  private readonly body = { x: 0, z: 0, fx: 0, fz: 1, hw: BODY, hd: BODY };

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly traffic: Traffic,
    private readonly hooks: ZooHooks,
  ) {
    this.rng = new Rng(hash(world.seed, 741, 3));
  }

  /** How far away the camera has to be for a hole here to see them leave. 0 when nothing happens. */
  show(h: Target): number {
    if (!this.q || this.shown <= 0) return 0;
    const [a, b] = localOf(this.q, h.x, h.z);
    return Math.abs(a) < 60 && b > -6 && b < DEEP + 6 ? WHOLE : 0;
  }

  update(dt: number, h: Target, range: number): void {
    this.shown = Math.max(0, this.shown - dt);
    const q = this.world.zoo;
    if (q && this.id !== q.id) {
      this.q = q;
      this.id = q.id;
      this.open.clear();
      this.seen.clear();
      this.look = 0;
    }
    if (q && Math.hypot(q.x - h.x, q.z - h.z) < NEAR && (this.look -= dt) <= 0) {
      this.look = LOOK;
      this.inspect(q);
    }
    this.gasp -= dt;
    const gasps = this.gasp <= 0;
    if (gasps) this.gasp = 0.8;
    for (let k = this.out.length - 1; k >= 0; k--) {
      const w = this.out[k]!;
      const o = w.obj;
      // Out of the picture and far away: they have found a better place. Those on their way out of the zoo still come.
      if (Math.hypot(o.x - h.x, o.z - h.z) > Math.max(range * 1.15 + 12, w.way.length > 0 ? NEAR / 2 : 0) && this.world.hidden(o.x, o.z, o.reach, o.arch.h)) {
        this.out.splice(k, 1);
        this.world.destroy(o);
        continue;
      }
      if (w.wait > 0) {
        w.wait -= dt;
        continue;
      }
      if (w.keeper ? !this.chase(w) : !this.roam(w, dt, h)) {
        // Nobody to run after any more. They go on like anybody else.
        this.out.splice(k, 1);
        this.people.startle(o, true, true);
        continue;
      }
      this.go(w, dt, h);
      if (!gasps || w.keeper) continue;
      if (FEARED.has(o.arch.key)) this.people.alarm(o.x, o.z, 8);
      else this.people.gape(o.x, o.z);
    }
    for (let k = this.birds.length - 1; k >= 0; k--) if (!this.fly(this.birds[k]!, dt)) this.birds.splice(k, 1);
  }

  /** The hole has got one of `out`. */
  eaten(o: Obj): void {
    const k = this.out.findIndex((w) => w.obj === o);
    if (k >= 0) this.out.splice(k, 1);
  }

  /** Opens the enclosure next to the hole, as if a piece of its fence had gone. For the developer tools. False when there is none. */
  release(h: Target): boolean {
    const { q } = this;
    if (!q) return false;
    let best: Obj | null = null;
    let least = Infinity;
    for (const list of this.fences) {
      for (const s of list) {
        const o = this.piece(q, 'zoofence', s);
        const d = o ? Math.hypot(o.x - h.x, o.z - h.z) : Infinity;
        if (d < least) [best, least] = [o!, d];
      }
    }
    if (!best) return false;
    this.world.destroy(best);
    this.look = 0;
    return true;
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  private piece(q: Site, key: ArchKey, { a, b }: Pick<Spot, 'a' | 'b'>): Obj | null | undefined {
    const [x, z] = siteOf(q, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** Looks which fences have a gap. */
  private inspect(q: Site): void {
    let news = false;
    for (const [k, pen] of PENS.entries()) {
      let gap: Spot | null = null;
      let whole = true;
      for (const s of this.fences[k]!) {
        const o = this.piece(q, 'zoofence', s);
        if (o === undefined) whole = false;
        else if (o === null) gap ??= s;
      }
      if (gap && !this.open.has(k)) {
        this.open.add(k);
        // What was open already when it came into the picture is no news.
        if (this.seen.has(k)) {
          news = true;
          const [x, z] = siteOf(q, gap.a, gap.b);
          if (this.free(q, pen, gap)) {
            this.shown = SHOWN;
            this.hooks.zoo('out', x, z, pen.beast);
            this.fright(x, z);
          } else this.hooks.zoo('empty', x, z, pen.beast);
        }
      }
      if (gap) this.free(q, pen, gap);
      if (whole) this.seen.add(k);
    }
    const house = this.piece(q, 'birdhouse', { a: HOUSE[0], b: HOUSE[1] });
    const n = PENS.length;
    if (house) this.seen.add(n);
    else if (house === null && this.seen.delete(n)) this.flock(q);
    if (news && this.open.size === n) this.hooks.zoo('all', ...siteOf(q, 0, ACROSS), PENS[0]!.beast);
  }

  /** Everybody who is still in this enclosure sets out for the gap, one after the other. False when there is nobody. */
  private free(q: Site, pen: Pen, gap: Spot): boolean {
    const herd: Obj[] = [];
    for (const c of this.world.chunks.values()) {
      for (const i of c.herd) {
        const o = c.objs[i];
        if (!o || o.arch.key !== pen.beast || o.state !== State.Still) continue;
        const it = c.data.items[i]!;
        const [a, b] = localOf(q, it.x, it.z);
        if (a > pen.a0 && a < pen.a1 && b > pen.b0 && b < pen.b1) herd.push(o);
      }
    }
    if (herd.length === 0) return false;
    const [gx, gz] = siteOf(q, gap.a, gap.b);
    herd.sort((o, p) => Math.hypot(o.x - gx, o.z - gz) - Math.hypot(p.x - gx, p.z - gz));
    // Where the wall is broken they need no gate.
    const way = wayOut(gap, WALL.filter((w) => this.piece(q, w.key, w) === null));
    const inner: [number, number] = [gap.a - gap.fa * 2, gap.b - gap.fb * 2];
    const { rng } = this;
    for (const [k, o] of herd.entries()) {
      // Not all of them in the same line, but the broad ones stay in the middle.
      const by = rng.range(-0.5, 0.5) * (o.arch.w < 1 ? 1 : 0.2);
      this.join(q, o, [inner, ...way].map(([a, b]) => siteOf(q, a + by, b + by)), k * FILE, false);
    }
    this.call(q, gx, gz);
    return true;
  }

  /** The keepers who stand closest come running. */
  private call(q: Site, x: number, z: number): void {
    const prey = this.out.filter((w) => !w.keeper);
    const free: Obj[] = [];
    for (const c of this.world.chunks.values()) for (const o of c.objs) if (o && o.job === JOB.zookeeper && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < NEAR / 4) free.push(o);
    free.sort((o, p) => Math.hypot(o.x - x, o.z - z) - Math.hypot(p.x - x, p.z - z));
    const come = clamp(free.length - (PENS.length - this.open.size), 1, KEEPERS);
    for (const [k, o] of free.slice(0, come).entries()) {
      const [a, b] = localOf(q, o.x, o.z);
      const way: [number, number][] = [];
      // They know the way to the gate: along the path to the avenue, and down that one.
      if (Math.abs(a) > AVENUE) way.push([a, b], [0, b]);
      way.push([k - 0.5, FRONT - 3], [k - 0.5, 0]);
      const w = this.join(q, o, way.map(([u, v]) => siteOf(q, u, v)), 1.6 + k * 0.8, true);
      w.prey = prey[prey.length - 1 - k] ?? prey[0] ?? null;
    }
  }

  private join(q: Site, obj: Obj, way: [number, number][], wait: number, keeper: boolean): Runner {
    this.world.detach(obj);
    obj.state = State.Driven;
    obj.y = 0;
    const { rng } = this;
    const w: Runner = { obj, gentle: true, vx: 0, vz: 0, keeper, way, line: null, dir: rng.chance(0.5) ? 1 : -1, s: q.s, off: rng.range(-0.6, 0.6), yaw: 2 * Math.atan2(obj.qy, obj.qw), phase: rng.range(0, 6), wait, age: 0, turned: 0, still: 0, prey: null };
    this.out.push(w);
    return w;
  }

  /** Everybody who stands close to the gap makes room. */
  private fright(x: number, z: number): void {
    const near: Obj[] = [];
    for (const c of this.world.chunks.values()) for (const o of c.objs) if (o && o.arch.cat === 'people' && o.job !== JOB.zookeeper && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < 16) near.push(o);
    for (const o of near) this.people.startle(o);
    this.people.gape(x, z);
  }

  /** Where an animal goes that has left the zoo: along the road, and at the next crossing along any other. */
  private roam(w: Runner, dt: number, h: Target): boolean {
    w.age += dt;
    w.turned -= dt;
    if (w.way.length > 0) return true;
    if (!w.line) {
      const { q } = this;
      if (!q) return true;
      w.line = q.line;
      w.s = w.dir > 0 ? q.s : q.line.length - q.s;
    }
    const o = w.obj;
    const [, , fx, fz] = ride(w.line, w.dir, clamp(w.s, 0, w.line.length), 0);
    const [dx, dz] = [h.x - o.x, h.z - o.z];
    // Not into the hole, if they can help it.
    const scared = Math.hypot(dx, dz) < h.r * 1.4 + 9 && dx * fx + dz * fz > 0;
    if (w.turned <= 0 && (scared || w.still > PATIENCE)) {
      w.dir = w.dir > 0 ? -1 : 1;
      w.s = w.line.length - w.s;
      w.turned = 4;
      w.still = 0;
      if (scared) w.age = Math.min(w.age, HURRY / 2);
    }
    // Its place on the road is where it is itself, however much it had to step aside.
    const [x, z, ux, uz] = ride(w.line, w.dir, clamp(w.s, 0, w.line.length), w.off);
    // Right after a crossing it is still before the beginning of its new road.
    w.s = Math.max(0, w.s + clamp((o.x - x) * ux + (o.z - z) * uz, -1, 1));
    const node = w.dir > 0 ? w.line.b : w.line.a;
    const { arms } = this.world.cutter.junction(node);
    const here = arms.find((a) => a.line === w.line && a.start === w.dir < 0);
    if (w.s < w.line.length - (here?.clear ?? 4)) return true;
    const on = arms.filter((a) => a !== here && ROADS[a.line.kind]);
    if (on.length === 0) {
      w.dir = w.dir > 0 ? -1 : 1;
      w.s = here?.clear ?? 4;
      return true;
    }
    const next = this.rng.pick(on);
    w.line = next.line;
    w.dir = next.start ? 1 : -1;
    w.s = next.clear;
    return true;
  }

  /** Whom a keeper is after now. False when there is nobody left. */
  private chase(w: Runner): boolean {
    if (w.way.length > 0) return true;
    const { obj: o } = w;
    if (!w.prey || !this.out.includes(w.prey)) {
      w.prey = null;
      let least = LOST;
      for (const p of this.out) {
        const d = p.keeper || p.way.length > 0 ? Infinity : Math.hypot(p.obj.x - o.x, p.obj.z - o.z);
        if (d < least) [w.prey, least] = [p, d];
      }
    }
    return w.prey !== null && Math.hypot(w.prey.obj.x - o.x, w.prey.obj.z - o.z) < LOST;
  }

  /** One step of somebody who is out. */
  private go(w: Runner, dt: number, h: Target): void {
    const o = w.obj;
    const { prey } = w;
    let [tx, tz] = [o.x, o.z];
    let pace = w.keeper ? KEEPER : GAIT[o.arch.key as Beast][0] * (w.age > HURRY ? STROLL : 1);
    if (w.way.length > 0) [tx, tz] = w.way[0]!;
    else if (w.keeper && prey) {
      // On the paths of the zoo they wait for each other.
      if (prey.way.length === 0) [tx, tz] = [prey.obj.x, prey.obj.z];
      if (Math.hypot(tx - o.x, tz - o.z) < RESPECT) pace = 0;
    } else if (w.line) [tx, tz] = ride(w.line, w.dir, clamp(w.s + 3.5, 0, w.line.length), w.off);
    const [dx, dz] = [tx - o.x, tz - o.z];
    const d = Math.hypot(dx, dz);
    // The hole may be right where they want to go. Then the place after that one will do, as soon as they can see it.
    const next = w.way[1];
    if (w.way.length > 0 && (d < 1.1 || (next && d < h.r + 5 && Math.hypot(tx - h.x, tz - h.z) < h.r + 1.5 && this.sees(o, next)))) w.way.shift();
    const k = d > 0.05 ? pace / d : 0;
    let [vx, vz] = [dx * k, dz * k];
    // Around the hole, and not through each other or through a car.
    const [ex, ez] = [o.x - h.x, o.z - h.z];
    const far = Math.max(0.1, Math.hypot(ex, ez));
    const fear = clamp((h.r + 2 + o.arch.d / 2 - far) / 2, 0, 1.1) * pace;
    vx += (ex / far) * fear;
    vz += (ez / far) * fear;
    // Right in front of it they would stand still: they go past it, on the side where they are already.
    if (fear > 0 && ex * dx + ez * dz < 0) {
      const side = (ez * dx - ex * dz < 0 ? -1 : 1) * fear;
      vx += (ez / far) * side;
      vz -= (ex / far) * side;
    }
    for (const p of this.out) if (p !== w && p.wait <= 0) this.apart(o, p.obj, (o.arch.w + p.obj.arch.w) / 2 + 0.5, (x, z) => ((vx += x), (vz += z)));
    for (const { active, box } of this.traffic.cars) {
      if (!active) continue;
      const [ax, az] = [o.x - box.x, o.z - box.z];
      const room = (o.arch.w + o.arch.d) / 4 + 0.7;
      if (Math.abs(ax) + Math.abs(az) > (box.hd + room) * 1.5) continue;
      // Along the car and across it. Whoever comes from the front goes around it on the side where it is already.
      const [u, v] = [(ax * box.fx + az * box.fz) / (box.hd + room), (ax * box.fz - az * box.fx) / (box.hw + room)];
      const deep = 1 - Math.hypot(u, v);
      if (deep <= 0) continue;
      const side = (v < 0 ? -1 : 1) * pace * Math.min(1.5, deep * 4);
      const back = Math.sign(u) * pace * Math.min(1, deep * 2) * Math.abs(u);
      vx += box.fz * side + box.fx * back;
      vz += -box.fx * side + box.fz * back;
    }
    const soft = damp(4, dt);
    w.vx += (vx - w.vx) * soft;
    w.vz += (vz - w.vz) * soft;
    const v = Math.hypot(w.vx, w.vz);
    w.still = v < 0.4 ? w.still + dt : 0;
    o.x += w.vx * dt;
    o.z += w.vz * dt;
    this.stay(o);
    if (v > 0.4) w.yaw += turnTo(w.yaw, Math.atan2(w.vx, w.vz)) * damp(6, dt);
    o.setYaw(w.yaw);
    if (!w.keeper) {
      const [run, hop] = GAIT[o.arch.key as Beast];
      w.phase += (dt * (3 + 9 * (v / run))) / Math.sqrt(o.arch.h * o.sy);
      o.y = Math.abs(Math.sin(w.phase)) * o.arch.h * o.sy * hop * Math.min(1, v / 1.5);
    }
    this.world.stage.moved(o);
  }

  /** Whether something of the zoo that still stands is in the way at this place. */
  private firm(w: Wall): boolean {
    return w.o.state === State.Still && FIRM.has(w.o.arch.key);
  }

  /** Nobody gets through a wall, a fence or a tower of the gate, whatever pushes them. */
  private stay(o: Obj): void {
    const { body, q } = this;
    const { solids } = this.world;
    [body.x, body.z] = [o.x, o.z];
    // Twice, because of the corners.
    for (let n = 0; n < 2; n++) {
      for (const w of solids.at(body.x, body.z)) {
        if (!this.firm(w)) continue;
        const out = solids.out(body, w);
        body.x += out.x * out.d;
        body.z += out.z * out.d;
      }
    }
    [o.x, o.z] = [body.x, body.z];
    if (!q) return;
    const [a, b] = localOf(q, o.x, o.z);
    const [from, to, deep] = TOWERS;
    // People walk through a gate, so its towers are not among what stands in the way.
    if (Math.abs(b - FRONT) > deep || Math.abs(a) < from - BODY || Math.abs(a) > to || !this.piece(q, 'zoogate', { a: 0, b: FRONT })) return;
    [o.x, o.z] = siteOf(q, Math.sign(a) * (from - BODY), b);
  }

  /** Whether the straight way to a place is free. */
  private sees(o: Obj, [x, z]: readonly [number, number]): boolean {
    const { body } = this;
    const { solids } = this.world;
    const n = Math.ceil(Math.hypot(x - o.x, z - o.z) / 0.4);
    for (let k = 1; k <= n; k++) {
      [body.x, body.z] = [o.x + ((x - o.x) * k) / n, o.z + ((z - o.z) * k) / n];
      for (const w of solids.at(body.x, body.z)) if (this.firm(w) && solids.out(body, w).d > 0) return false;
    }
    return true;
  }

  private apart(o: Obj, p: Obj, r: number, push: (x: number, z: number) => void): void {
    const [dx, dz] = [o.x - p.x, o.z - p.z];
    if (Math.abs(dx) > r || Math.abs(dz) > r) return;
    const d = Math.hypot(dx, dz);
    if (d > 0.01 && d < r) push((dx / d) * (r - d) * 4, (dz / d) * (r - d) * 4);
  }

  /** The glass house is gone, and everybody who can fly does. */
  private flock(q: Site): void {
    const [x, z] = siteOf(q, ...HOUSE);
    const { rng } = this;
    this.shown = SHOWN;
    this.hooks.zoo('birds', x, z, 'flamingo');
    for (let k = 0; k < FLOCK; k++) {
      const obj = this.world.spawn(ARCH.parrot, x, z, 0, 1, 1, 1, rng.pick(PLUMES), State.Driven);
      this.birds.push({ obj, a: (k / FLOCK) * 6.283, r: rng.range(1, 5), t: -k * 0.06, x, z, way: rng.chance(0.75) ? 1 : -1 });
      obj.y = 2;
      this.world.stage.moved(obj);
    }
  }

  /** Up in a widening circle, and away. False once it is out of the picture. */
  private fly(b: Bird, dt: number): boolean {
    const o = b.obj;
    b.t += dt;
    if (b.t > 5 && this.world.hidden(o.x, o.z, 1, o.y + 2)) {
      this.world.destroy(o);
      return false;
    }
    const pace = 7.5;
    b.r += dt * (b.t < 4 ? 1.6 : 6);
    b.a += (b.way * pace * dt) / Math.max(3, b.r);
    o.x = b.x + Math.cos(b.a) * b.r;
    o.z = b.z + Math.sin(b.a) * b.r;
    o.y = 2 + Math.max(0, b.t) * 2.1 + Math.sin(b.t * 9 + b.a) * 0.25;
    o.setYaw(Math.atan2(-Math.sin(b.a) * b.way, Math.cos(b.a) * b.way));
    this.world.stage.moved(o);
    return true;
  }
}
