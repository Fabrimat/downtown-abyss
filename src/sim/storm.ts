import { defaults, type Source } from './difficulty';
/**
 * A thunderstorm. First it gets dark, then lightning strikes around the hole for a while, then the sky clears.
 *
 * It looks for whatever is tall, and a mark on the ground shows where, long enough ahead to get there or to get away.
 * What it hits falls over towards the hole, as nobody else is standing there. When it hits something that carries
 * current, the lights go out in the streets around. And a hole that is right below it is full of energy.
 */
import { TAU } from '../core/math';
import type { Rng } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Occasion, Target } from './occasions';
import type { People } from './people';
import { State, type Obj, type World } from './world';

/** `sign`: it is coming. `bolt`: it has struck. `charged`: it has struck the hole. `over`: the sky clears. */
export type StormEvent = 'sign' | 'bolt' | 'charged' | 'over';

export interface StormHooks {
  storm(e: StormEvent, x: number, z: number): void;
  thrown(o: Obj, vx: number, vy: number, vz: number): void;
  /** It carried current. */
  shorted(o: Obj): void;
}

/** Seconds until the first bolt, and how many more a relaxed run gets. */
export const GATHER = 14;
const PATIENT = 6;
/** Seconds of lightning, and until the sky is clear again. */
export const RAGE = 50;
export const CLEAR = 9;
/** Seconds between two bolts, and how long the mark is there before one, in a usual and in a relaxed run. */
const EVERY = [4, 6.5] as const;
export const MARKED = [2, 3.4] as const;
/** Seconds that the streets take to dry. */
const DRY = 60;
/** With coats and hats comes snow, and no thunder. */
const COLD = 0.4;
/** Metres from which something is tall, and how much more often it is something that carries current. */
const TALL = 3;
const WIRED = 4;
/** Things of more than this many holes stay where they are. */
const HEAVY = 1.15;
const ELECTRIC: ReadonlySet<ArchKey> = new Set<ArchKey>(['powerpylon', 'transformer', 'windturbine']);
/** Metres around a bolt in which people fall over. The others stand and look. */
const FELLS = 2.5;
/** Chances to find something tall. After that it is the open ground. */
const TRIES = 24;
/** So many holes away from the middle of the hole it strikes at least and at most, and some metres on top. */
const NEAR = 1.6;
const FAR = 5;

export class Storm implements Occasion {
  settings: Source = defaults;
  phase: 'none' | 'gather' | 'rage' | 'clear' = 'none';
  /** Seconds left of the phase, and until the next bolt. */
  t = 0;
  next = 0;
  /** From 0 to 1: how dark the sky is, and how wet the streets are. */
  gloom = 0;
  damp = 0;
  /** Where the next bolt strikes, and its size. `soon` goes from 0 to 1 while the mark is there. */
  x = 0;
  z = 0;
  r = 0;
  soon = 0;
  private markTime = 2;
  /** Seconds since the last bolt, and where it was. */
  since = Infinity;
  hitX = 0;
  hitZ = 0;
  private mark: Obj | null = null;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly rng: Rng,
    private readonly hooks: StormHooks,
    private readonly relaxed: boolean,
  ) {}

  get on(): boolean {
    return this.phase !== 'none';
  }

  begin(h: Target): boolean {
    if (this.world.weather.cold > COLD) return false;
    this.phase = 'gather';
    this.t = (GATHER + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    this.soon = 0;
    this.mark = null;
    this.hooks.storm('sign', h.x, h.z);
    return true;
  }

  show(): number {
    return 0;
  }

  /** The sky, also when the storm is long over. */
  sky(dt: number): void {
    const dark = this.phase === 'gather' || this.phase === 'rage';
    this.gloom = dark ? Math.min(1, this.gloom + dt / (GATHER * 0.8)) : Math.max(0, this.gloom - dt / CLEAR);
    this.damp = Math.max(this.gloom, this.damp - dt / DRY);
    this.since += dt;
  }

  update(dt: number, h: Target): void {
    if (this.phase === 'none') return;
    this.t -= dt;
    if (this.phase === 'rage') this.lightning(dt, h);
    // Whoever is on the way to a mark still gets there.
    if (this.t > 0 || this.soon > 0) return;
    if (this.phase === 'gather') {
      this.phase = 'rage';
      this.t = RAGE;
      this.next = 0;
    } else if (this.phase === 'rage') {
      this.phase = 'clear';
      this.t = CLEAR;
      this.hooks.storm('over', h.x, h.z);
    } else this.phase = 'none';
  }

  private lightning(dt: number, h: Target): void {
    if (this.soon > 0) {
      this.soon += dt / this.markTime;
      if (this.soon >= 1) this.strike(h);
      return;
    }
    this.next -= dt;
    if (this.next > 0 || this.t <= 0) return;
    this.aim(h);
    this.markTime = MARKED[this.relaxed ? 1 : 0] * this.settings.tuning.warning;
    this.soon = 1e-6;
  }

  /** Something tall in the picture, or else the open ground there. Only if there is neither it strikes where nobody sees it. */
  private aim(h: Target): void {
    this.r = Math.max(1.6, h.r * 0.45);
    if (!this.tall(h, true) && !this.open(h, true) && !this.tall(h, false)) this.open(h, false);
  }

  /** Something tall, neither below the hole nor far from it. */
  private tall(h: Target, seen: boolean): boolean {
    const { rng } = this;
    const near = h.r * NEAR + 3;
    const far = h.r * FAR + 22;
    this.mark = null;
    let best = 0;
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.keepsake || o.state !== State.Still || o.arch.cat === 'people' || o.arch.h * o.sy < TALL) continue;
        const d = Math.hypot(o.x - h.x, o.z - h.z);
        if (d < near || d > far) continue;
        const wired = ELECTRIC.has(o.arch.key);
        if (!wired && (o.arch.cat === 'buildings' || o.need > h.r * HEAVY)) continue;
        if (seen && !this.world.shown(o.x, o.z)) continue;
        const luck = rng.next() * (wired ? WIRED : 1);
        if (luck <= best) continue;
        best = luck;
        this.mark = o;
      }
    }
    if (!this.mark) return false;
    this.x = this.mark.x;
    this.z = this.mark.z;
    return true;
  }

  private open(h: Target, seen: boolean): boolean {
    const { rng, world } = this;
    const near = h.r * NEAR + 3;
    const far = h.r * FAR + 22;
    for (let n = 0; n < TRIES; n++) {
      const a = rng.range(0, TAU);
      const d = rng.range(near, near + (far - near) * (seen ? 0.3 : 0.5));
      this.x = h.x + Math.sin(a) * d;
      this.z = h.z + Math.cos(a) * d;
      if (seen && !world.shown(this.x, this.z)) continue;
      if (world.chunkAt(this.x, this.z) && !world.solids.hit(this.x, this.z, 0.5)) return true;
    }
    return false;
  }

  private strike(h: Target): void {
    const { x, z, rng } = this;
    const o = this.mark;
    this.soon = 0;
    this.mark = null;
    this.since = 0;
    this.hitX = x;
    this.hitZ = z;
    this.next = rng.range(...EVERY);
    const off = Math.hypot(x - h.x, z - h.z);
    const d = off || 1;
    // The hole has been quicker. It strikes all the same.
    if (o && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < 1) {
      if (ELECTRIC.has(o.arch.key)) this.hooks.shorted(o);
      else this.hooks.thrown(o, ((h.x - x) / d) * 4, 4.5 * this.settings.tuning.force, ((h.z - z) / d) * 4);
    }
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const [dx, dz] = [w.obj.x - x, w.obj.z - z];
      const far = Math.hypot(dx, dz) || 1;
      if (far < FELLS) this.people.knock(w, dx / far, dz / far, 6);
    }
    this.people.gape(x, z);
    this.hooks.storm(off < h.r ? 'charged' : 'bolt', x, z);
  }
}
