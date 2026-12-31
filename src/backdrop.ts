/**
 * The city behind the title is the one that the next run would begin in. When another name is entered, that city is
 * built beside the one that can be seen, a little in every picture, and takes its place when it is ready. What is no
 * longer asked for is dropped at once.
 */
import type { RealName } from './cities/names';
import type { Chunk, Obj, Stage } from './sim/world';
import type { Land } from './sim/plan/land';

export interface Outlook {
  /** The same for the same city. */
  key: string;
  seed: number;
  real: RealName | null;
}

/** Milliseconds without another letter after which a name counts as written. */
export const PAUSE = 600;

/** Builds a city step by step. A step that gives true has to wait for something. Null in the end if the city cannot be had. */
export type Raise<T> = (outlook: Outlook) => Generator<boolean, T | null>;

export class Backdrop<T> {
  /** The city that can be seen. */
  shown = '';
  private wanted: Outlook | null = null;
  private from = 0;
  private job: Generator<boolean, T | null> | null = null;
  /** It was asked for again while it was being built. */
  private again = false;

  constructor(
    private readonly raise: Raise<T>,
    private readonly now: () => number,
  ) {}

  /** Is there a city to work on? */
  get busy(): boolean {
    return this.wanted !== null && this.now() >= this.from;
  }

  /** This city is asked for now. While somebody is `typing` it only counts after a pause. */
  ask(outlook: Outlook, typing = false): void {
    if (outlook.key === this.shown) return this.drop();
    const from = this.now() + (typing ? PAUSE : 0);
    if (outlook.key === this.wanted?.key) {
      // A blank at the end is no other name.
      this.from = Math.min(this.from, from);
      // What is on its way may have failed already, and only the next step finds out.
      if (!typing && this.job) this.again = true;
      return;
    }
    this.drop();
    this.wanted = outlook;
    this.from = from;
  }

  /** Nothing else is wanted than what can be seen. */
  drop(): void {
    this.wanted = this.job = null;
    this.again = false;
  }

  /** Works for some milliseconds. Gives the city once, when it is ready. */
  work(budget: number): T | null {
    if (!this.wanted || !this.busy) return null;
    const end = this.now() + budget;
    this.job ??= this.raise(this.wanted);
    for (;;) {
      const step = this.job.next();
      if (step.done) {
        if (step.value) this.shown = this.wanted.key;
        else if (this.again) {
          this.again = false;
          this.job = null;
          return null;
        }
        // One that cannot be had is not asked for again by itself.
        this.drop();
        return step.value;
      }
      if (step.value || this.now() >= end) return null;
    }
  }
}

/** Stands in for the picture while nobody can see a city yet, and hands everything over in the end. */
export class Held implements Stage {
  private land: Land | null = null;
  private readonly chunks = new Set<Chunk>();
  private readonly objs = new Set<Obj>();

  begin(land: Land): void {
    this.land = land;
  }
  chunkAdded(chunk: Chunk): void {
    this.chunks.add(chunk);
  }
  chunkRemoved(chunk: Chunk): void {
    this.chunks.delete(chunk);
  }
  added(o: Obj): void {
    this.objs.add(o);
  }
  moved(): void {
    // Where it is then is where it is drawn.
  }
  removed(o: Obj): void {
    this.objs.delete(o);
  }

  /** `between` is done when the land is there, and nothing on it yet. */
  handTo(stage: Stage, between: () => void): void {
    stage.begin(this.land!);
    between();
    for (const c of this.chunks) stage.chunkAdded(c);
    for (const o of this.objs) stage.added(o);
  }
}
