/**
 * The golden train. It passes once in a run, on rails near the hole, with five wagons. Each of them is worth something,
 * and all five are worth a lot more. It does not wait for anybody: after a while the event is over, and whatever is left
 * of the train goes on like any other.
 */
import { ARCH } from './archetypes';
import type { Occasion, Target } from './occasions';
import { State, type Obj } from './world';
import type { Train } from './trains';

/** `sign`: it is coming. `wagon`: one of them is in the hole. `all`: the last one as well. `missed`: it is gone. */
export type GoldEvent = 'sign' | 'wagon' | 'all' | 'missed';

export interface GoldHooks {
  /** `n` is how many there are in the hole by now. */
  gold(e: GoldEvent, x: number, z: number, n: number): void;
  /** Puts such a train on rails nearby, or null if there are none. */
  send(): Train | null;
  /** Shows the way to it for so many seconds. */
  point(o: Obj, time: number): void;
}

export const WAGONS = 5;
/** Seconds that one has for it, and how many more in a relaxed run. */
export const TIME = 60;
const PATIENT = 25;
/** A hole that is smaller could not take a single wagon. */
export const SMALLEST = ARCH.goldwagon.need;
/** Whoever is about to take one more when the time is up may still do so, for this many seconds. */
const GRACE = 6;

/** Objects are used again, so what was a wagon may be something else by now. */
const there = (o: Obj): boolean => o.state !== State.Gone && o.arch === ARCH.goldwagon;

export class GoldRun implements Occasion {
  on = false;
  /** Has it been here in this run? */
  been = false;
  /** Seconds left, and wagons in the hole. */
  t = 0;
  taken = 0;
  /** All that came, also what is already gone. */
  private readonly wagons: Obj[] = [];

  constructor(
    private readonly hooks: GoldHooks,
    private readonly relaxed: boolean,
  ) {}

  begin(h: Target): boolean {
    if (h.r < SMALLEST) return false;
    const t = this.hooks.send();
    if (!t) return false;
    this.wagons.length = 0;
    for (const o of t.cars) if (o.arch === ARCH.goldwagon) this.wagons.push(o);
    this.on = this.been = true;
    this.taken = 0;
    this.t = TIME + (this.relaxed ? PATIENT : 0);
    const first = this.wagons[0]!;
    this.hooks.point(first, this.t);
    this.hooks.gold('sign', first.x, first.z, 0);
    return true;
  }

  /** The hole has one of the wagons, on the rails or beside them. */
  wagon(o: Obj): void {
    if (!this.on) return;
    this.taken++;
    this.hooks.gold(this.taken < WAGONS ? 'wagon' : 'all', o.x, o.z, this.taken);
    if (this.taken >= WAGONS) this.end();
  }

  update(dt: number, h: Target): void {
    if (!this.on) return;
    this.t -= dt;
    let left = 0;
    for (const o of this.wagons) if (there(o)) left++;
    if (this.t > 0 && left > 0) return;
    if (left && this.t > -GRACE) for (const o of this.wagons) if (there(o) && Math.hypot(o.x - h.x, o.z - h.z) < h.r * 2 + 8) return;
    const n = this.taken;
    this.end();
    this.hooks.gold('missed', h.x, h.z, n);
  }

  show(): number {
    return 0;
  }

  private end(): void {
    this.on = false;
    this.wagons.length = 0;
  }
}
