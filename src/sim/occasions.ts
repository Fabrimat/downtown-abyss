/**
 * The large events of a run. They are rare, there is never more than one at a time, and none comes while something else
 * needs the attention of the player. Each of them has a beginning that warns, a peak and an outcome, and every part of
 * it ends by the clock, so that nothing can stay behind.
 *
 * Nothing of this is kept with a run that is put away: the event is over by then, and the calm before the next one
 * begins anew.
 */
import type { Rng } from '../core/rng';
import type { GoldRun } from './goldrun';
import type { Meteor } from './meteor';
import type { Storm } from './storm';

/** Seconds until the first one, and between two of them, at least and at most. */
export const FIRST = [240, 330] as const;
export const CALM = [300, 420] as const;
/** So soon it is tried again when there was no room for it. */
const AGAIN = 12;
/** How often the golden train is the next one, as long as it has not been there. */
const GOLDEN = 0.4;
/** How often it is a thunderstorm that comes from the sky, and not something else. */
const THUNDER = 0.5;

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

export type OccasionKey = 'meteor' | 'gold' | 'storm';

export class Occasions {
  /** What goes on right now. */
  now: OccasionKey | null = null;
  /** Seconds of calm left. */
  calm: number;

  constructor(
    private readonly rng: Rng,
    readonly meteor: Meteor,
    readonly gold: GoldRun,
    readonly storm: Storm,
  ) {
    this.calm = rng.range(...FIRST);
  }

  /** `busy`: something else is going on. What has begun goes on nevertheless, but nothing new does. */
  update(dt: number, h: Target, busy: boolean): void {
    this.storm.sky(dt);
    if (this.now) {
      const it = this[this.now];
      it.update(dt, h);
      if (it.on) return;
      this.now = null;
      this.calm = this.rng.range(...CALM);
      return;
    }
    this.calm -= dt;
    if (this.calm > 0) return;
    if (busy || !this.any(h)) this.calm = AGAIN;
  }

  private any(h: Target): boolean {
    if (!this.gold.been && this.rng.chance(GOLDEN) && this.start('gold', h)) return true;
    const [first, second] = this.rng.chance(THUNDER) ? (['storm', 'meteor'] as const) : (['meteor', 'storm'] as const);
    return this.start(first, h) || this.start(second, h);
  }

  /** Begins one now. The developer tools do this as well. */
  start(key: OccasionKey, h: Target): boolean {
    if (this.now || !this[key].begin(h)) return false;
    this.now = key;
    return true;
  }

  show(h: Target): number {
    return this.now ? this[this.now].show(h) : 0;
  }
}
