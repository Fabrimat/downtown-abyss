import { defaults, type Source } from './difficulty';
/**
 * Something falls from the sky. A mark on the ground says where, long before it is there, and it never aims at the hole.
 * Whoever waits right below it gets it whole. Otherwise it digs itself in, throws about what is light, breaks what is
 * small, and lies there as a rare meal.
 *
 * It is as large as the hole can take, as long as there is room for that, so it is worth the way at every size.
 */
import { TAU } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH } from './archetypes';
import type { Occasion, Target } from './occasions';
import type { People } from './people';
import { away } from './plan/shape';
import { State, type Obj, type World } from './world';

/** `sign`: it is on its way. `caught`: the hole was there. `down`: it has hit the ground. */
export type MeteorEvent = 'sign' | 'caught' | 'down';

export interface MeteorHooks {
  meteor(e: MeteorEvent, x: number, z: number): void;
  crushed(o: Obj): void;
  thrown(o: Obj, vx: number, vy: number, vz: number): void;
}

/** Seconds from the notice until it is there, and how much more a relaxed run gets. */
export const WARNING = 12;
const PATIENT = 6;
/** Metres that it falls in a second, and how far it goes sideways on the way. */
const SPEED = 34;
const SLANT = 0.55;
/** How large it is for the hole, and at most, in metres across. */
const SHARE = 0.82;
const LARGEST = 26;
/** How far it breaks things, and how far it throws them, in its own radius. */
const BREAKS = 1.5;
const THROWS = 5;
const MOST = 14;
/** Seconds that it is still an event after it has come down. */
const AFTER = 4;

export class Meteor implements Occasion {
  settings: Source = defaults;
  phase: 'none' | 'fall' | 'after' = 'none';
  /** Where it will hit, and its radius. */
  x = 0;
  z = 0;
  r = 0;
  /** Seconds left of the phase, and how long the fall takes altogether. */
  t = 0;
  long = 1;
  /** Which way it comes from. */
  dx = 1;
  dz = 0;
  /** The stone while it is in the air. */
  stone: Obj | null = null;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly rng: Rng,
    private readonly hooks: MeteorHooks,
    private readonly relaxed: boolean,
  ) {}

  get on(): boolean {
    return this.phase !== 'none';
  }

  /** From 0 to 1, how close it is. */
  get near(): number {
    return this.phase === 'fall' ? 1 - this.t / this.long : 0;
  }

  begin(h: Target): boolean {
    // In the middle of a town there is seldom room for a giant.
    let r = Math.min(LARGEST / 2, h.r * SHARE * 0.8);
    let at: [number, number] | null = null;
    for (const share of [1, 0.65, 0.4, 0.25]) {
      at = this.spot(h, r * share);
      if (!at) continue;
      r *= share;
      break;
    }
    if (!at) return false;
    [this.x, this.z] = at;
    this.r = r;
    this.phase = 'fall';
    this.t = this.long = (WARNING + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    const a = this.rng.range(0, TAU);
    this.dx = Math.sin(a);
    this.dz = Math.cos(a);
    const size = (r * 2) / ARCH.meteor.w;
    this.stone = this.world.spawn(ARCH.meteor, this.x, this.z, a, size, size, size, 0xffffff, State.Driven);
    this.place(this.stone);
    this.hooks.meteor('sign', this.x, this.z);
    return true;
  }

  show(h: Target): number {
    if (this.phase === 'none') return 0;
    const d = Math.hypot(this.x - h.x, this.z - h.z);
    return d < h.r * 6 + 40 ? d + this.r * 3 : 0;
  }

  update(dt: number, h: Target): void {
    if (this.phase === 'none') return;
    this.t -= dt;
    if (this.phase === 'after') {
      if (this.t <= 0) this.phase = 'none';
      return;
    }
    if (this.t > 0) {
      this.place(this.stone!);
      return;
    }
    this.land(h);
  }

  /** Puts the stone where it is on its way. Its height is told above the land, like all heights. */
  private place(o: Obj): void {
    const up = this.t * SPEED;
    o.x = this.x - this.dx * up * SLANT;
    o.z = this.z - this.dz * up * SLANT;
    o.y = up;
    this.world.stage.moved(o);
  }

  private land(h: Target): void {
    const { x, z, r, world } = this;
    const { sx, look } = this.stone!;
    world.destroy(this.stone!);
    this.stone = null;
    this.phase = 'after';
    this.t = AFTER;
    const o = world.spawn(ARCH.meteorite, x, z, look, sx, sx, sx, 0xffffff, State.Still);
    // Whatever the hole is by now: the stone was made for the one that saw it coming.
    o.need = Math.min(o.need, h.r * SHARE);
    const caught = Math.hypot(h.x - x, h.z - z) + r * 0.5 < h.r;
    world.abandon(o);
    if (!caught) this.strike(o);
    this.hooks.meteor(caught ? 'caught' : 'down', x, z);
  }

  /** What is below it breaks, what is light flies, and everybody runs. */
  private strike(stone: Obj): void {
    const { x, z, r } = this;
    const near: Obj[] = [];
    const far = r * THROWS + 4;
    const look = (o: Obj | null): void => {
      if (o && o !== stone && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < far) near.push(o);
    };
    for (const c of this.world.chunks.values()) c.objs.forEach(look);
    this.world.strays.forEach(look);
    near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    let thrown = 0;
    for (const o of near) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (o.arch.cat === 'people') this.people.startle(o, d < r * BREAKS + 1);
      else if (o.arch.solid || o.need > r) continue;
      else if (d < r * BREAKS) this.hooks.crushed(o);
      else if (o.need < r * 0.6 && thrown < MOST) {
        if (!o.keepsake) thrown++;
        const v = 4 + 7 * (1 - d / far);
        this.hooks.thrown(o, ((o.x - x) / d) * v, v * 0.8 * this.settings.tuning.force, ((o.z - z) / d) * v);
      }
    }
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const d = Math.hypot(w.obj.x - x, w.obj.z - z) || 1;
      if (d < r * BREAKS + 1.5) this.people.knock(w, (w.obj.x - x) / d, (w.obj.z - z) / d, 9);
    }
  }

  /** Somewhere in the picture where nothing stands and nobody drives, neither below the hole nor far from it. */
  private spot(h: Target, r: number): [number, number] | null {
    const { land, solids, cutter } = this.world;
    const first = this.rng.range(0, TAU);
    for (let n = 0; n < 30; n++) {
      const a = first + n * 2.4;
      const d = h.r * 1.8 + r * 2 + 6 + (n % 6) * (2 + h.r * 0.6);
      const [x, z] = [h.x + Math.sin(a) * d, h.z + Math.cos(a) * d];
      if (!this.world.chunkAt(x, z) || land.ground(x, z) < land.tide(x, z) + 0.1 || solids.hit(x, z, r * 1.75)) continue;
      // The hole has to get there.
      if (this.world.plan.fence?.within(x, z, r) === false) continue;
      if (cutter.lines(x, z).some((l) => away(l.pts, x, z) < l.half + r * 1.75)) continue;
      return [x, z];
    }
    return null;
  }
}
