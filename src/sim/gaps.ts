/**
 * Openings in the street besides the hole itself: slots, pups, seams and trapdoors. Each one
 * is a circle that may be stretched along a line. There is a small fixed number of them,
 * because the shaders cut every one out of the ground.
 */
import { clamp, damp } from '../core/math';
import type { Bodies, HoleShape } from './bodies';

export const MAX_GAPS = 12;

/** `friend` is the hole of somebody else in the same city. What goes down there is not ours. */
export type GapKind = 'slot' | 'pup' | 'seam' | 'trap' | 'friend';

export interface Gap extends HoleShape {
  active: boolean;
  kind: GapKind;
  /** The number of the cover that a friend wears. */
  look: number;
  /** Half of the line it is stretched along, in metres. */
  ax: number;
  az: number;
  /** The radius it is growing to. */
  full: number;
  /** Seconds until it closes. */
  life: number;
  /** Closing: it takes nothing new, and waits for what is on its way down. */
  shut: boolean;
}

export class Gaps {
  readonly list: Gap[] = [];
  private readonly spot: HoleShape = { x: 0, z: 0, r: 0, vx: 0, vz: 0 };

  constructor() {
    for (let k = 0; k < MAX_GAPS; k++) this.list.push({ active: false, kind: 'trap', look: 0, x: 0, z: 0, r: 0, vx: 0, vz: 0, ax: 0, az: 0, full: 0, life: 0, shut: false });
  }

  /** Opens one, or returns null when there are too many already. */
  open(kind: GapKind, x: number, z: number, full: number, life = Infinity): Gap | null {
    for (const g of this.list) {
      if (g.active) continue;
      g.active = true;
      g.kind = kind;
      g.x = x;
      g.z = z;
      g.r = 0;
      g.vx = g.vz = g.ax = g.az = 0;
      g.full = full;
      g.life = life;
      g.shut = false;
      return g;
    }
    return null;
  }

  /** The opening as something at (x, z) meets it: a circle around the closest point of its line. */
  at(g: Gap, x: number, z: number): HoleShape {
    const s = this.spot;
    const l = g.ax * g.ax + g.az * g.az;
    const t = l > 0 ? clamp(((x - g.x) * g.ax + (z - g.z) * g.az) / l, -1, 1) : 0;
    s.x = g.x + g.ax * t;
    s.z = g.z + g.az * t;
    s.r = g.r;
    s.vx = g.vx;
    s.vz = g.vz;
    return s;
  }

  update(dt: number, bodies: Bodies): void {
    for (const g of this.list) {
      if (!g.active) continue;
      g.life -= dt;
      g.shut = g.life <= 0;
      if (g.shut && !bodies.busy(g)) {
        // Nothing is on its way down any more.
        g.r -= dt * (1 + g.full * 3.5);
        if (g.r > 0) continue;
        g.active = false;
        g.r = 0;
        bodies.leave(g);
      } else if (!g.shut) g.r += (g.full - g.r) * damp(9, dt);
    }
  }
}
