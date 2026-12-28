/**
 * The large events of a run. They are rare, there is never more than one at a time, and none comes while something else
 * needs the attention of the player. Each of them has a beginning that warns, a peak and an outcome, and every part of
 * it ends by the clock, so that nothing can stay behind.
 *
 * Nothing of this is kept with a run that is put away: the event is over by then, and the calm before the next one
 * begins anew.
 */
import type { Rng } from '../core/rng';
import type { Meteor } from './meteor';

export type OccasionKey = 'meteor';

/** Seconds until the first one, and between two of them, at least and at most. */
export const FIRST = [240, 330] as const;
export const CALM = [300, 420] as const;
/** So soon it is tried again when there was no room for it. */
const AGAIN = 12;

export interface Target {
  x: number;
  z: number;
  r: number;
}

export interface Occasion {
  /** False when there is no place for it here. */
  begin(h: Target): boolean;
  readonly on: boolean;
  update(dt: number, h: Target): void;
  /** From how many metres away one sees all of it, or 0. */
  show(h: Target): number;
}

export class Occasions {
  /** What goes on right now. */
  now: OccasionKey | null = null;
  /** Seconds of calm left. */
  calm: number;

  constructor(
    private readonly rng: Rng,
    readonly meteor: Meteor,
  ) {
    this.calm = rng.range(...FIRST);
  }

  private of(key: OccasionKey): Occasion {
    return { meteor: this.meteor }[key];
  }

  /** `busy`: something else is going on. What has begun goes on nevertheless, but nothing new does. */
  update(dt: number, h: Target, busy: boolean): void {
    // What it has left behind may still be on its way.
    this.meteor.update(dt, h);
    if (this.now) {
      if (this.of(this.now).on) return;
      this.now = null;
      this.calm = this.rng.range(...CALM);
      return;
    }
    this.calm -= dt;
    if (this.calm > 0) return;
    if (busy || !this.start('meteor', h)) this.calm = AGAIN;
  }

  /** Begins one now. The developer tools do this as well. */
  start(key: OccasionKey, h: Target): boolean {
    if (this.now || !this.of(key).begin(h)) return false;
    this.now = key;
    return true;
  }

  show(h: Target): number {
    return this.now ? this.of(this.now).show(h) : 0;
  }
}
