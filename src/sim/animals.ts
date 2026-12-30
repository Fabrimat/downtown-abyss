/**
 * What moves about on the fields: animals that graze, wander and run from the hole, and machines
 * that drive up one row and down another one. Each of them belongs to its chunk and never strays
 * further from its place than the plan has found room for, so it needs to know nothing about
 * roads, water and houses.
 */
import { Rng } from '../core/rng';
import { wing } from '../core/wings';
import type { ArchKey } from './archetypes';
import { nearest, type Around } from './around';
import { sunk } from './boxes';
import { lengthOf, onRound, type Round, type Spot } from './rounds';
import { CH } from './terrain';
import { State, World, type Obj } from './world';

/** A hole, and all of them when there are several. */
interface Hole {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly all?: readonly Herder[] | undefined;
}
type Herder = Around<Herder>;

/** Walking and running speed in metres per second. */
const PACE: Partial<Record<ArchKey, readonly [walk: number, run: number]>> = {
  cow: [0.7, 4.6],
  sheep: [0.8, 5.4],
  pig: [0.8, 4.8],
  hen: [0.9, 4.2],
  horse: [1.3, 9],
  elephant: [0.7, 3.4],
  giraffe: [0.9, 5],
  lion: [0.8, 6],
  zebra: [1, 7],
  kangaroo: [1.2, 6],
  penguin: [0.35, 1.4],
  flamingo: [0.4, 2.4],
  parrot: [0.5, 2],
  tractor: [2.6, 6],
  harvester: [1.6, 3.6],
};

/** How fast a machine is in reverse and in a bend, as a share of its speed forward. */
const REVERSE = 0.6;
const BEND = 0.6;
/** Metres per second that it gains or loses in a second. */
const EASE = 1.6;
/** Longest way from its place, in metres. A chunk out of the picture goes away with whatever belongs to it. */
export const TETHER = 34;

interface Mind {
  yaw: number;
  tx: number;
  tz: number;
  /** Seconds until something else comes to mind. */
  wait: number;
  going: boolean;
  /** Seconds it goes on running. */
  fear: number;
  phase: number;
  /** For machines: where on their way, how fast, and which way if there is only one row. */
  s: number;
  v: number;
  way: 1 | -1;
}

export class Animals {
  /** Those the hole could reach in this step. */
  readonly near: Obj[] = [];
  /** Machines that are in reverse now, with their white lights on. */
  readonly backing: Obj[] = [];
  /** How many have been frightened in this step, and where the last of them stands. */
  scared = 0;
  scaredX = 0;
  scaredZ = 0;
  scaredKey: ArchKey = 'cow';
  /** Hens hold their wings out without beating them, for people who asked for little motion. */
  still = false;
  /** The animals of the chunk that is being looked after. */
  private readonly friends: (Obj | null)[] = [];
  private readonly rng: Rng;
  private readonly minds = new WeakMap<object, Mind[]>();
  private readonly spot: Spot = { x: 0, z: 0, yaw: 0, bend: false };

  constructor(private readonly world: World) {
    this.rng = new Rng(world.seed ^ 0x51ab);
  }

  /** Seconds since the city was opened. All who walk around the same point go by it, whichever chunk they belong to. */
  private clock = 0;

  /** `shy` is off when the hole frightens nobody. */
  update(dt: number, main: Hole, range: number, shy = true): void {
    this.clock += dt;
    this.near.length = 0;
    this.backing.length = 0;
    this.scared = 0;
    for (const chunk of this.world.chunks.values()) {
      const { herd } = chunk;
      if (herd.length === 0) continue;
      const by = main.all ? nearest(main.all[0]!, (chunk.cx + 0.5) * CH, (chunk.cz + 0.5) * CH, main.all) : null;
      const hole = by ?? main;
      if (World.distance(chunk.cx, chunk.cz, hole.x, hole.z) > (by?.range ?? range) + TETHER) continue;
      const reach = hole.r * 2.4 + 6;
      let minds = this.minds.get(chunk);
      if (!minds) {
        minds = herd.map((i) => ({ yaw: chunk.data.items[i]!.yaw, tx: 0, tz: 0, wait: this.rng.range(0, 9), going: false, fear: 0, phase: this.rng.range(0, 6), s: 0, v: 0, way: this.rng.chance(0.5) ? 1 : -1 }));
        this.minds.set(chunk, minds);
      }
      const { friends } = this;
      friends.length = 0;
      for (const i of herd) friends.push(chunk.objs[i] ?? null);
      for (let k = 0; k < herd.length; k++) {
        const o = chunk.objs[herd[k]!];
        if (!o || o.state !== State.Still) continue;
        const home = chunk.data.items[herd[k]!]!;
        if (home.ring) {
          // People. Whoever is startled leaves the chunk, and with it the ring.
          this.walk(o, home.ring,home.x, home.z, home.roam!);
          continue;
        }
        const m = minds[k]!;
        const d = Math.hypot(o.x - hole.x, o.z - hole.z);
        if (home.round) this.round(o, m, home.x, home.z, home.yaw, home.round, d < hole.r + 16, dt);
        else if (o.arch.cat === 'vehicles') this.drive(o, m, home.x, home.z, home.yaw, home.roam!, d < hole.r + 16, dt);
        else this.graze(o, m, home.x, home.z, home.roam!, hole, shy ? d : Infinity, dt, friends);
        if (d - o.reach < reach) this.near.push(o);
      }
    }
  }

  /** Round and round, all at the same pace, so nobody catches up with anybody. */
  private walk(o: Obj, [x, z, pace]: readonly [number, number, number], hx: number, hz: number, roam: number): void {
    const a = Math.atan2(hz - z, hx - x) + (this.clock * pace) / roam;
    o.x = x + Math.cos(a) * roam;
    o.z = z + Math.sin(a) * roam;
    o.setYaw(-a);
    this.world.stage.moved(o);
  }

  private graze(o: Obj, m: Mind, hx: number, hz: number, roam: number, hole: { x: number; z: number; r: number }, d: number, dt: number, herd: readonly (Obj | null)[]): void {
    const { rng } = this;
    const [walk, run] = PACE[o.arch.key] ?? [1, 4];
    if (d < hole.r * 1.6 + 7) {
      if (m.fear <= 0) {
        this.scared++;
        this.scaredX = o.x;
        this.scaredZ = o.z;
        this.scaredKey = o.arch.key;
      }
      // As far from the hole as its own ground goes. The herd fans out a little.
      if (m.fear < 1.2) {
        const a = Math.atan2(hz - hole.z, hx - hole.x) + rng.range(-0.7, 0.7);
        m.tx = hx + Math.cos(a) * roam;
        m.tz = hz + Math.sin(a) * roam;
        m.fear = rng.range(1.8, 3.2);
        if (Math.hypot(m.tx - o.x, m.tz - o.z) < 1.5) {
          // At the end of its ground already: to and fro in a panic.
          const b = a + rng.range(1.2, 2.4) * (rng.chance(0.5) ? 1 : -1);
          m.tx = hx + Math.cos(b) * roam;
          m.tz = hz + Math.sin(b) * roam;
          m.fear = rng.range(1.3, 1.7);
        }
        m.going = true;
      }
    } else if (m.fear <= 0 && !m.going) {
      m.wait -= dt;
      if (m.wait > 0) return;
      const a = rng.range(0, 6.283);
      const r = Math.sqrt(rng.next()) * Math.min(roam, 9);
      m.tx = hx + Math.cos(a) * r;
      m.tz = hz + Math.sin(a) * r;
      m.going = true;
    }
    const running = m.fear > 0;
    m.fear -= dt;
    if (roam < 1.2 && running) {
      // In a narrow pen there is no way to run. They turn away and jump.
      m.yaw = towards(m.yaw, Math.atan2(o.x - hole.x, o.z - hole.z), 9 * dt);
      o.setYaw(m.yaw);
      m.phase += dt * 13;
      this.flap(o, m);
      m.going = false;
      o.y = m.fear > 0 ? Math.abs(Math.sin(m.phase)) * o.arch.h * o.sz * 0.2 : 0;
      this.world.stage.moved(o);
      return;
    }
    if (!m.going) return;
    const dx = m.tx - o.x;
    const dz = m.tz - o.z;
    const left = Math.hypot(dx, dz);
    const step = (running ? run : walk) * dt;
    if (left <= step + 0.05) {
      m.going = false;
      m.wait = rng.range(3, 14);
      if (o.arch.key === 'hen') wing(o, 0, 0);
      else if (o.y === 0) return;
      o.y = 0;
    } else {
      m.yaw = towards(m.yaw, Math.atan2(dx, dz), (running ? 9 : 2.5) * dt);
      o.setYaw(m.yaw);
      // Straight to the place, not along the nose: nobody may end up outside of their ground.
      const [ux, uz] = [dx / left, dz / left];
      if (this.taken(o, ux, uz, herd)) {
        // Somebody else or a rock is in the way. They look for another place.
        m.going = false;
        m.wait = running ? 0 : rng.range(0.5, 2);
        m.fear = Math.min(m.fear, 0.2);
        o.y = 0;
        this.world.stage.moved(o);
        return;
      }
      o.x += ux * step;
      o.z += uz * step;
      m.phase += dt * (running ? 13 : 6);
      this.flap(o, m);
      o.y = Math.abs(Math.sin(m.phase)) * o.arch.h * o.sz * (running ? 0.16 : 0.025);
    }
    this.world.stage.moved(o);
  }

  /** Hens do not get far with their wings, but they try. */
  private flap(o: Obj, m: Mind): void {
    if (o.arch.key === 'hen') wing(o, m.fear > 0 ? 1 : 0, this.still ? 0.4 : Math.sin(m.phase * 2));
  }

  /** Would an animal walk into something, or into one of its own? */
  private taken(o: Obj, ux: number, uz: number, herd: readonly (Obj | null)[]): boolean {
    const own = (o.arch.d * o.sz) / 2;
    const [x, z] = [o.x + ux * own, o.z + uz * own];
    // None of them can swim.
    if (this.world.open(x, z) && !this.world.open(o.x, o.z)) return true;
    const wall = this.world.solids.hit(x, z, 0.35);
    if (wall && sunk(wall, x, z, 0.35) > sunk(wall, o.x, o.z, 0.35)) return true;
    for (const q of herd) {
      if (!q || q === o) continue;
      const [dx, dz] = [q.x - o.x, q.z - o.z];
      const r = own + (q.arch.d * q.sz) / 2;
      // Away from each other is always fine.
      if (dx * dx + dz * dz < r * r && dx * ux + dz * uz > 0) return true;
    }
    return false;
  }

  /** Up one row and down another one, slower in the bends. */
  private round(o: Obj, m: Mind, hx: number, hz: number, yaw: number, r: Round, hurry: boolean, dt: number): void {
    const { spot } = this;
    const [slow, fast] = PACE[o.arch.key] ?? [2, 4];
    // A moment ahead, so that it brakes before the bend.
    const wish = (hurry ? fast : slow) * (onRound(spot, o.arch.key, r, hx, hz, yaw, m.s + m.v).bend ? BEND : 1);
    m.v += Math.max(-EASE * 2 * dt, Math.min(EASE * dt, wish - m.v));
    m.s = (m.s + m.v * dt) % lengthOf(r);
    onRound(spot, o.arch.key, r, hx, hz, yaw, m.s);
    o.setYaw(spot.yaw);
    o.x = spot.x;
    o.z = spot.z;
    this.world.stage.moved(o);
  }

  /** To and fro on one short piece of ground, for what works in both directions. */
  private drive(o: Obj, m: Mind, hx: number, hz: number, yaw: number, roam: number, hurry: boolean, dt: number): void {
    const [slow, fast] = PACE[o.arch.key] ?? [2, 4];
    const back = m.way < 0;
    if (back) this.backing.push(o);
    m.s += m.way * (hurry ? fast : slow) * (back ? REVERSE : 1) * dt;
    if (Math.abs(m.s) >= roam) {
      m.s = Math.sign(m.s) * roam;
      m.way = m.s > 0 ? -1 : 1;
    }
    o.setYaw(yaw);
    o.x = hx + Math.sin(yaw) * m.s;
    o.z = hz + Math.cos(yaw) * m.s;
    this.world.stage.moved(o);
  }
}

function wrap(a: number): number {
  return a - Math.round(a / 6.283185307) * 6.283185307;
}

function towards(a: number, b: number, most: number): number {
  const d = wrap(b - a);
  return a + Math.max(-most, Math.min(most, d));
}
