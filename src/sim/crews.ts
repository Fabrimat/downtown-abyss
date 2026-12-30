/**
 * The Department of Subsidence. Cement mixers chase the hole and pour quick-setting
 * patches. A well timed gulp sends the cement back. What comes by air is in airlift.ts.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { Airlift, type AirHooks, type Lid, type Target } from './airlift';
import type { Car, Traffic, TrafficEnv } from './traffic';
import type { World } from './world';

export interface Patch {
  active: boolean;
  x: number;
  z: number;
  r: number;
  /** Radius when poured. */
  full: number;
  /** Seconds until it lands; negative values count its age. */
  t: number;
  /** Who poured it. */
  from: Car | null;
}

export interface CrewHooks extends AirHooks {
  pour(x: number, z: number, tx: number, tz: number, time: number, r: number): void;
  splat(p: Patch): void;
  /** Cement on its way back to the mixer it came from. */
  returned(p: Patch, to: Car): void;
}

export const POUR_TIME = 1.1;
/** Seconds before the cement lands in which a gulp can send it back. */
export const RETURN_TIME = 0.6;
const PATCH_LIFE = 15;
/** A stamp is taken back only this far below the attention that has brought it, so nothing comes and goes around a threshold. */
export const MARGIN = 0.35;
/** Most mixers at the same time as the cork, or as the inspection. */
const ESCORT = 3;

/** A mixer has to fit the hole it comes for. */
export const mixerScale = (r: number): number => clamp(1 + (r - 4) * 0.03, 1, 1.35);
/** Seconds until the next one is sent. */
export const sending = (attention: number): number => 9 - attention;

export class Crews {
  /** In a shared city the session sends the mixers, see chase.ts. */
  remote = false;
  /** There is a file with a stamp. In a shared city it is only closed well below that, or the session would send and call back the same mixer again and again. */
  private open = false;
  readonly patches: Patch[] = [];
  readonly air: Airlift;
  private readonly reload = new Map<Car, number>();
  private spawnTimer = 4;
  /** Something that everybody takes for the hole. */
  bait: Target | null = null;
  /** The motor pool is gone: half as many mixers, and the next one takes twice as long. */
  few = false;

  constructor(
    world: World,
    private readonly traffic: Traffic,
    private readonly rng: Rng,
    private readonly hooks: CrewHooks,
  ) {
    for (let k = 0; k < 14; k++) this.patches.push({ active: false, x: 0, z: 0, r: 0, full: 0, t: 0, from: null });
    this.air = new Airlift(world, rng, hooks);
  }

  get heli(): Airlift['heli'] {
    return this.air.heli;
  }

  get lid(): Lid {
    return this.air.lid;
  }

  /** How many mixers are after the hole. */
  get mixers(): number {
    let n = 0;
    for (const c of this.traffic.cars) if (c.active && c.hunter) n++;
    return n;
  }

  /** Can this mixer pour on the hole from where it is? */
  private reaches(c: Car, h: Pick<Target, 'x' | 'z' | 'r'>): boolean {
    const d = Math.hypot(c.obj.x - h.x, c.obj.z - h.z);
    return d < h.r + 24 && d > h.r + 2;
  }

  /** The mixers that can pour on the hole from where they are. */
  inReach(h: Pick<Target, 'x' | 'z' | 'r'>): Car[] {
    return this.traffic.cars.filter((c) => c.active && c.hunter && this.reaches(c, h));
  }

  /** 0 when clear of cement, up to 1 when the centre of the hole is in it. */
  grip(h: Target): number {
    let g = 0;
    for (const p of this.patches) {
      if (!p.active || p.t > 0) continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      g = Math.max(g, clamp((h.r + p.r - d) / Math.max(0.5, Math.min(h.r, p.r) * 1.4), 0, 1));
    }
    return g;
  }

  /** How many mixers there should be. */
  wanted(attention: number): number {
    // At 4 the ministry comes itself, see inspection.ts. The fourth and the fifth only drive out for the large operation.
    // In a shared city it does not, so they come at once.
    const most = this.air.siege.phase === 'none' && (this.remote || attention >= 4.8) ? 5 : ESCORT;
    const all = !this.after(attention) || this.air.truce > 0 ? 0 : Math.min(most, Math.max(1, Math.floor(attention + 0.2)));
    return this.few ? Math.ceil(all / 2) : all;
  }

  /** Do they come for this much attention? */
  private after(attention: number): boolean {
    return attention >= (this.remote && this.open ? 1 - MARGIN : 1);
  }

  /** The hole has closed: nothing more to do here. */
  quit(): void {
    for (const p of this.patches) p.active = false;
    this.air.quit();
  }

  update(dt: number, h: Target, attention: number, gulping: boolean, env: TrafficEnv): void {
    this.open = this.after(attention);
    const wanted = this.wanted(attention);
    this.spawnTimer -= dt;
    if (!this.remote && this.spawnTimer <= 0 && this.mixers < wanted) {
      if (this.traffic.spawn(env, 0.8, true, mixerScale(h.r))) this.spawnTimer = sending(attention) * (this.few ? 2 : 1);
      else this.spawnTimer = 0.1;
    }
    for (const c of this.traffic.cars) {
      if (!c.active || !c.hunter) continue;
      if (!this.open || this.air.truce > 0) {
        // Case closed: the mixer drives home like everybody else.
        c.hunter = false;
        this.reload.delete(c);
        continue;
      }
      const left = (this.reload.get(c) ?? 0) - dt;
      this.reload.set(c, left);
      if (left <= 0 && this.reaches(c, h)) {
        this.pour(c, this.bait ?? h);
        this.reload.set(c, 4.6 - attention * 0.35);
      }
    }
    if (this.reload.size > 0) for (const c of this.reload.keys()) if (!c.active) this.reload.delete(c);

    for (const p of this.patches) {
      if (!p.active) continue;
      const before = p.t;
      p.t -= dt;
      if (gulping && p.t > 0 && p.t < RETURN_TIME && p.from?.active && p.from.hunter && Math.hypot(p.x - h.x, p.z - h.z) < h.r * 1.2 + p.r * 0.6) {
        // Breathed in and spat out. The driver has had enough for today.
        p.active = false;
        p.from.hunter = false;
        this.reload.delete(p.from);
        this.hooks.returned(p, p.from);
        continue;
      }
      if (before > 0 && p.t <= 0) this.hooks.splat(p);
      if (p.t > 0) continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      // Rolling over a patch scrapes it away.
      if (d < h.r + p.r) p.r -= dt * (0.5 + h.r * 0.22);
      if (-p.t > PATCH_LIFE) p.r -= dt * p.full * 0.8;
      if (p.r < 0.25) p.active = false;
    }
    this.air.bait = this.bait;
    this.air.update(dt, h, attention, gulping);
  }

  /** The closest mixer that is after the hole. */
  closest(x: number, z: number, reach: number): Car | null {
    let best: Car | null = null;
    for (const c of this.traffic.cars) {
      if (!c.active || !c.hunter) continue;
      const d = Math.hypot(c.obj.x - x, c.obj.z - z);
      if (d > reach) continue;
      reach = d;
      best = c;
    }
    return best;
  }

  /** This one has had enough and drives home like everybody else. */
  dismiss(c: Car): void {
    c.hunter = false;
    this.reload.delete(c);
  }

  private pour(c: Car, h: Target): void {
    const p = this.patches.find((q) => !q.active);
    if (!p) return;
    p.active = true;
    p.t = POUR_TIME;
    p.from = c;
    const lead = 0.85;
    p.x = h.x + h.vx * lead + this.rng.range(-1, 1) * h.r * 0.6;
    p.z = h.z + h.vz * lead + this.rng.range(-1, 1) * h.r * 0.6;
    p.full = p.r = 1.2 + h.r * 0.55;
    this.hooks.pour(c.obj.x, c.obj.z, p.x, p.z, POUR_TIME, p.r);
  }
}
