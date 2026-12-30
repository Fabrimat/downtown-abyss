/**
 * The Department keeps a friend away. While the big operation is on somewhere else, vans come to this hole,
 * and whoever is in them puts fences across its way there. A fence holds the hole back until it is eaten,
 * or the hole goes round. The vans themselves drive in the streets of the session, see chase.ts.
 */
import type { Target } from './airlift';
import { ARCH } from './archetypes';
import { DEPARTMENT } from './department';
import type { Car } from './traffic';
import { State, type Obj, type World } from './world';

export type CordonEvent = 'mark' | 'up';

/** Seconds of warning, for which the fences are watched over, and until the next ones. */
export const CORDON_TIME = 1.6;
const UP = 14;
const NEXT = 7;
/** Fences in a row. */
const ROW = 5;
/** Metres from the rim to a van that can do it, from the rim to the fences, and from the site within which it is too late. */
const REACH = 26;
const AHEAD = 6;
const LATE = 22;

export class Cordon {
  phase: 'none' | 'mark' | 'up' = 'none';
  t = 0;
  /** The middle of the row, the way across it, and half the width of one fence. */
  x = 0;
  z = 0;
  fx = 0;
  fz = 1;
  half = 2;
  private wait = 0;
  private readonly fences: Obj[] = [];

  constructor(
    private readonly world: World,
    private readonly cars: readonly Car[],
    private readonly tell: (e: CordonEvent, x: number, z: number) => void,
  ) {}

  /** Where each fence comes to stand. */
  *places(): Generator<[x: number, z: number]> {
    for (let k = 0; k < ROW; k++) {
      const s = (k - (ROW - 1) / 2) * this.half * 2;
      yield [this.x + this.fz * s, this.z - this.fx * s];
    }
  }

  /** `site`: the hole of a friend that is to be closed, or null. */
  update(dt: number, h: Target, site: Pick<Target, 'x' | 'z' | 'r'> | null): void {
    this.wait = Math.max(0, this.wait - dt);
    if (this.phase === 'none') {
      if (!site || this.wait > 0 || h.r <= 0) return;
      const dx = site.x - h.x;
      const dz = site.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d < h.r + site.r + LATE || !this.cars.some((c) => c.active && c.guard && Math.hypot(c.obj.x - h.x, c.obj.z - h.z) < h.r + REACH)) return;
      this.fx = dx / d;
      this.fz = dz / d;
      const far = h.r + AHEAD + Math.max(0, h.vx * this.fx + h.vz * this.fz) * CORDON_TIME;
      this.x = h.x + this.fx * far;
      this.z = h.z + this.fz * far;
      this.half = (ARCH.fence.w * this.size(h)) / 2;
      this.phase = 'mark';
      this.t = CORDON_TIME;
      this.tell('mark', this.x, this.z);
      return;
    }
    this.t -= dt;
    if (this.phase === 'mark') {
      if (this.t > 0) return;
      this.build(h);
      return;
    }
    if (this.t <= 0 || !site || !this.fences.some(stands)) this.quit();
  }

  /** Never too large for the hole that it is there for. */
  private size(h: Target): number {
    return Math.min(2.6, Math.max(0.5, h.r * 0.55));
  }

  private build(h: Target): void {
    const { world, fences } = this;
    const k = this.half / (ARCH.fence.w / 2);
    fences.length = 0;
    for (const [x, z] of this.places()) {
      if (!world.chunkAt(x, z) || world.land.ground(x, z) < world.land.tide(x, z) || Math.hypot(x - h.x, z - h.z) < h.r) continue;
      const o = world.spawn(ARCH.fence, x, z, Math.atan2(this.fx, this.fz), k, k, k, DEPARTMENT.guard, State.Still);
      world.abandon(o);
      fences.push(o);
    }
    this.phase = 'up';
    this.t = UP;
    if (fences.length > 0) this.tell('up', this.x, this.z);
  }

  /** Whatever still stands is left behind. */
  quit(): void {
    this.phase = 'none';
    this.fences.length = 0;
    this.wait = NEXT;
  }

  /** What is left of a step (vx, vz) of the hole in front of a fence. It always gets far enough to swallow it. */
  hold(h: Target, vx: number, vz: number): [number, number] {
    if (this.phase !== 'up') return [vx, vz];
    const into = vx * this.fx + vz * this.fz;
    if (into <= 0) return [vx, vz];
    for (const o of this.fences) {
      if (!stands(o)) continue;
      const ahead = (o.x - h.x) * this.fx + (o.z - h.z) * this.fz;
      const beside = Math.abs((o.x - h.x) * this.fz - (o.z - h.z) * this.fx);
      if (ahead < 0 || ahead > h.r * 0.72 + 0.3 || beside > this.half + h.r * 0.5) continue;
      return [vx - this.fx * into * 0.9, vz - this.fz * into * 0.9];
    }
    return [vx, vz];
  }
}

const stands = (o: Obj): boolean => o.state === State.Still && o.arch === ARCH.fence;
