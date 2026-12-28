/**
 * What level 4 adds away from the streets: the survey crawler lets up a balloon on a cable, with somebody in the
 * basket who marks the hole from above. A circle on the ground shows what they can see. While the hole is in it,
 * the file does not get any thinner, and the crawler is quicker and aims better.
 *
 * The balloon is slower than the hole, and trees hide whoever stands between them. A gulp right under it brings it
 * down, and without its crawler it drifts away. The balloon itself never harms anybody.
 */
import { clamp } from '../core/math';
import type { Target } from './airlift';
import { ARCH } from './archetypes';
import type { Field } from './field';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

export type LookoutEvent = 'up' | 'seen' | 'lost' | 'down' | 'free';

export interface LookoutHooks {
  lookout(e: LookoutEvent, x: number, z: number): void;
  /** Swallows something, whatever its size. */
  sink(o: Obj): void;
}

/** Seconds that the balloon takes to rise, and to come down after a gulp. */
export const RISE = 3;
export const FALL = 0.7;
/** Seconds that the crawler takes to wind it in. */
export const HOME = 5;
/** Its size in the crawler: too small to be seen, so that it neither pops out of it nor vanishes into it. */
const PACKED = 0.02;
/** Seconds in the circle until the hole is marked, and out of it until it is forgotten. */
export const NOTICE = 1.8;
const FORGET = 1.4;
/** Attention from which the crawler brings a balloon, and below which it is taken in again. */
const FROM = 4;
const UNTIL = 3;
/** Seconds until there is another one. */
const REST = 60;
/** Trees near the hole that hide it, how tall they have to be, and how close to its edge they stand. */
const TREES = 2;
const TALL = 4;
const SHADE = 2.5;
/** In a relaxed run it comes later and less often, and takes longer to notice. */
const CALM = { from: 4.4, rest: 1.6, notice: 1.6 } as const;
const PLAIN = { from: FROM, rest: 1, notice: 1 } as const;

export class Lookout {
  readonly balloon = { phase: 'none' as 'none' | 'rise' | 'watch' | 'home' | 'fall' | 'free', obj: null as Obj | null, x: 0, z: 0, t: 0, eye: 0 };
  /** Does it have the hole marked right now? */
  sees = false;
  /** The crawler at the other end of the cable. */
  anchor: Obj | null = null;
  private readonly way: typeof CALM | typeof PLAIN;
  private rest = 0;
  private look = 0;
  private shaded = false;

  constructor(
    private readonly world: World,
    private readonly field: Field,
    private readonly hooks: LookoutHooks,
    calm = false,
  ) {
    this.way = calm ? CALM : PLAIN;
  }

  /** Height of the basket over the ground, and radius of the circle that is seen from there. */
  static high(r: number): number {
    return 8 + r * 1.2;
  }
  static wide(r: number): number {
    return 4 + r * 1.6;
  }

  /** `snap` in the first moment of a gulp, `quiet` while nobody works on the case. */
  update(dt: number, h: Target, attention: number, quiet: boolean, snap: boolean): void {
    const { balloon, field } = this;
    this.rest = Math.max(0, this.rest - dt);
    const { rover } = field;
    if (balloon.phase === 'none') {
      if (!quiet && attention >= this.way.from && this.rest <= 0 && rover.active && !rover.leaving) this.launch(h);
      return;
    }
    const o = balloon.obj!;
    if (balloon.phase === 'free') {
      // Up and away, and off with the wind.
      o.y += dt * (3 + o.y * 0.1);
      o.x += dt * 2.5;
      this.world.stage.moved(o);
      // The camera of a large hole stands higher than any fixed limit.
      if (this.world.aloft(o)) this.end(true);
      return;
    }
    if (balloon.phase === 'fall') {
      balloon.t -= dt;
      const k = clamp(dt / Math.max(balloon.t + dt, dt), 0, 1);
      o.x += (h.x - o.x) * k;
      o.z += (h.z - o.z) * k;
      o.y -= o.y * k;
      this.world.stage.moved(o);
      if (balloon.t > 0) return;
      o.y = 0.3;
      this.end(false);
      this.hooks.sink(o);
      return;
    }
    // Eaten, or gone home: nobody holds the cable any more. Out of the picture nobody has to hear of it.
    if (!rover.active || rover.obj !== this.anchor) return this.world.aloft(o) ? this.end(true) : this.loose('free');
    if (snap && balloon.phase === 'watch' && Math.hypot(balloon.x - h.x, balloon.z - h.z) < h.r + 2.5) {
      balloon.phase = 'fall';
      balloon.t = FALL;
      this.blind();
      this.hooks.lookout('down', o.x, o.z);
      return;
    }
    const down = quiet || attention < UNTIL || rover.leaving;
    if (down && balloon.phase === 'watch') {
      balloon.phase = 'home';
      balloon.t = HOME;
      this.blind();
    }
    if (balloon.phase !== 'watch') balloon.t = Math.max(0, balloon.t - dt);
    this.fly(dt, h, down);
    if (balloon.phase === 'watch') this.watch(dt, h);
    else if (balloon.t <= 0) {
      // As small and as low as it came out of the crawler.
      if (balloon.phase === 'home') this.end(true);
      else balloon.phase = 'watch';
    }
  }

  private launch(h: Target): void {
    const { balloon, world } = this;
    const { rover } = this.field;
    this.anchor = rover.obj!;
    const k = clamp(0.9 + (h.r - 1.5) * 0.12, 0.9, 2.4);
    balloon.obj = world.spawn(ARCH.balloon, this.anchor.x, this.anchor.z, 0, k * PACKED, k * PACKED, k * PACKED, 0xf2703a, State.Driven);
    balloon.obj.y = 2;
    balloon.x = this.anchor.x;
    balloon.z = this.anchor.z;
    balloon.phase = 'rise';
    balloon.t = RISE;
    balloon.eye = 0;
    this.size = k;
    this.hooks.lookout('up', balloon.x, balloon.z);
  }

  private size = 1;

  /** Over the hole as far as the cable allows, or back to the crawler. */
  private fly(dt: number, h: Target, down: boolean): void {
    const { balloon } = this;
    const o = balloon.obj!;
    const from = this.anchor!;
    const home = balloon.phase === 'home';
    let tx = down ? from.x : h.x;
    let tz = down ? from.z : h.z;
    const long = 12 + h.r * 3;
    const far = Math.hypot(tx - from.x, tz - from.z);
    if (far > long) {
      tx = from.x + ((tx - from.x) / far) * long;
      tz = from.z + ((tz - from.z) / far) * long;
    }
    const dx = tx - balloon.x;
    const dz = tz - balloon.z;
    const d = Math.hypot(dx, dz);
    // Wound in it is there when it is down, however fast the crawler drives.
    const step = home ? d * clamp(dt / (balloon.t + dt), 0, 1) : Math.min(d, dt * (2.6 + h.r * 0.35));
    if (d > 0) {
      balloon.x += (dx / d) * step;
      balloon.z += (dz / d) * step;
    }
    // The crawler tows it along once the cable is tight.
    const out = Math.hypot(balloon.x - from.x, balloon.z - from.z);
    if (out > long) {
      balloon.x = from.x + ((balloon.x - from.x) / out) * long;
      balloon.z = from.z + ((balloon.z - from.z) / out) * long;
    }
    const up = home ? balloon.t / HOME : balloon.phase === 'rise' ? 1 - balloon.t / RISE : 1;
    const k = this.size * (PACKED + (1 - PACKED) * clamp(up * 1.4, 0, 1));
    o.sx = o.sy = o.sz = k;
    o.x = balloon.x;
    o.z = balloon.z;
    o.y = 2 + (Lookout.high(h.r) - 2) * up * up * (3 - 2 * up);
    this.world.stage.moved(o);
  }

  private watch(dt: number, h: Target): void {
    const { balloon } = this;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.2;
      this.shaded = this.hides(h);
    }
    const inside = !this.shaded && Math.hypot(balloon.x - h.x, balloon.z - h.z) < Lookout.wide(h.r);
    balloon.eye = clamp(balloon.eye + (inside ? dt / (NOTICE * this.way.notice) : -dt / FORGET), 0, 1);
    if (!this.sees && balloon.eye >= 1) {
      this.sees = this.field.told = true;
      this.hooks.lookout('seen', h.x, h.z);
    } else if (this.sees && balloon.eye <= 0) {
      this.blind();
      this.hooks.lookout('lost', h.x, h.z);
    }
  }

  /** Do trees stand between the hole and the sky? */
  private hides(h: Target): boolean {
    let n = 0;
    const reach = h.r + SHADE;
    for (let cx = Math.floor((h.x - reach) / CH); cx <= Math.floor((h.x + reach) / CH); cx++) {
      for (let cz = Math.floor((h.z - reach) / CH); cz <= Math.floor((h.z + reach) / CH); cz++) {
        const c = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!c) continue;
        for (const o of c.objs) if (o && o.arch.cat === 'nature' && o.state === State.Still && o.arch.h * o.sy > TALL && Math.hypot(o.x - h.x, o.z - h.z) < reach + o.reach * 0.5 && ++n >= TREES) return true;
      }
    }
    return false;
  }

  private blind(): void {
    this.sees = this.field.told = false;
    this.balloon.eye = 0;
  }

  private loose(e: LookoutEvent): void {
    const { balloon } = this;
    balloon.phase = 'free';
    this.anchor = null;
    this.blind();
    this.hooks.lookout(e, balloon.x, balloon.z);
  }

  private end(destroy: boolean): void {
    const { balloon } = this;
    if (destroy) this.world.destroy(balloon.obj!);
    balloon.obj = null;
    balloon.phase = 'none';
    this.anchor = null;
    this.blind();
    this.rest = REST * this.way.rest;
  }
}
