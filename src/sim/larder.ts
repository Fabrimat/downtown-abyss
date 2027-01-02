/**
 * How much there is to eat around the hole. Hunger follows it: the more a hole smells, the hungrier
 * it gets. So the way from an empty town to the next one can be paid for. See docs/tuning.md.
 */
import { clamp } from '../core/math';
import { feedOf, speedFor } from './rules';
import { M } from './plan/macro';
import { CH, ROADS, WATER } from './terrain';
import type { World } from './world';

/** Fullness per second for somebody passing through a dense quarter, for a hole that can eat houses. */
const THICK = 3;
/** From this size on. Smaller holes find less in the same street, and call that plenty. */
const HOUSES = 8;
/** Below this part of it, there is next to nothing. */
const THIN = 0.1;
/** Trees and stones fill a hole as well, but do not smell as good as a town. With less than this, a forest would be the best place to stay. Small holes have little else on their way, and it counts for less. */
const GREEN = 0.5;
/** Seconds until a hole has got used to a place with less, and to one with more. */
const CALM = 1.5;
const ROUSE = 6;

/** With less than this around it and less than this in it, a hole wants to know where the next town is. */
const BARE = 0.3;
const PECKISH = 55;
/** Sites this far away are looked at, and how built up they have to be to count. */
const FAR = 5;
const TOWN = 0.3;
/** Part of a town that was visited before, from which on there is not much left of it. */
const EATEN = 0.25;

export class Larder {
  /** The nearest town that is worth the way, while the hole is hungry and there is nothing here. */
  town: { x: number; z: number } | null = null;
  private search = 0;
  /** Hungry, and nothing here. */
  private lost = false;
  /** 0 where there is next to nothing, 1 in the middle of a town. */
  plenty = 1;
  /** What it is on the way to. */
  private now = 1;
  private wait = 0;

  constructor(
    private readonly world: World,
    /** Whether the hole has been in a chunk before. */
    private readonly been: (cx: number, cz: number) => boolean,
  ) {}

  update(dt: number, x: number, z: number, r: number, hunger: number): void {
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.5;
      // Out on the sea of a real city the shoals smell of nothing, or the way to the border and back would starve a small hole.
      const { land, plan } = this.world;
      const roads = plan.fence !== null && land.ground(x, z) < WATER && land.offshore(x, z) > ROADS;
      this.now = roads ? 0 : clamp((this.smell(x, z, r) / (THICK * Math.min(1, (r / HOUSES) ** 2)) - THIN) / (1 - THIN), 0, 1);
    }
    this.plenty += (this.now - this.plenty) * Math.min(1, dt / (this.now < this.plenty ? CALM : ROUSE));
    // Once shown it stays until the hole has eaten or arrived.
    const lost = this.plenty < (this.lost ? BARE * 1.5 : BARE) && hunger < (this.lost ? PECKISH + 25 : PECKISH);
    // Also when there is none: looking around that far takes time.
    if ((this.search -= dt) > 0 && lost === this.lost) return;
    this.lost = lost;
    this.search = 4;
    this.town = lost ? this.next(x, z) : null;
  }

  /** The town with the easiest way. Open water counts as a detour, and what has been eaten does not count. */
  next(x: number, z: number): { x: number; z: number } | null {
    const { macro } = this.world.plan;
    const { land } = this.world;
    const [gi, gj] = macro.nearest(x, z);
    let best: { x: number; z: number } | null = null;
    let least = Infinity;
    for (let i = gi - FAR; i <= gi + FAR; i++) {
      for (let j = gj - FAR; j <= gj + FAR; j++) {
        const s = macro.site(i, j);
        if (s.sea || s.pop < TOWN) continue;
        const edge = (0.3 + 0.72 * s.pop) * M * 0.6;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d < edge * 0.5 || d >= least) continue;
        let wet = 0;
        for (let q = 0.05; q < 1; q += 0.1) {
          const px = x + (s.x - x) * q;
          const pz = z + (s.z - z) * q;
          if (land.ground(px, pz) < land.tide(px, pz)) wet++;
        }
        const cost = d * (1 + 0.3 * wet);
        if (cost >= least || this.eaten(s.x, s.z, edge * 0.7)) continue;
        least = cost;
        best = { x: s.x, z: s.z };
      }
    }
    return best;
  }

  private eaten(x: number, z: number, r: number): boolean {
    let all = 0;
    let been = 0;
    for (let i = Math.floor((x - r) / CH); i <= (x + r) / CH; i++) {
      for (let j = Math.floor((z - r) / CH); j <= (z + r) / CH; j++) {
        all++;
        if (this.been(i, j)) been++;
      }
    }
    return been > all * EATEN;
  }

  /** Fullness per second that a hole of this size would find on a straight way through this place. */
  smell(x: number, z: number, r: number): number {
    const n = Math.ceil((20 + 4 * r) / CH);
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    const green = GREEN * Math.min(1, r / HOUSES);
    let food = 0;
    let area = 0;
    for (let i = cx - n; i <= cx + n; i++) {
      for (let j = cz - n; j <= cz + n; j++) {
        const c = this.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (!c) continue;
        area += CH * CH;
        for (const o of c.objs) {
          if (o && !o.base && !o.keepsake && o.need <= r && o.need > r * 0.05) food += feedOf(o.need, r, o.arch.worth) * (o.arch.cat === 'nature' ? green : 1);
        }
      }
    }
    return area > 0 ? (food / area) * 2 * r * speedFor(r) : 0;
  }
}
