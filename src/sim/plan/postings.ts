/**
 * Where the Department has its four offices, also where no street of the city has been built yet: the map shows them
 * from the first second of a run. Their places come with the plan of the region they are in. Most of these regions are
 * planned at the start anyway, and the others follow a little at a time.
 */
import type { Face } from './face';
import type { Posted } from './offices';

/** The part of a plan that this needs. */
export interface Postable {
  /** The offices of a real city, which are always known. */
  settled(): readonly Posted[];
  /** The regions that have an office. */
  posts(): [i: number, j: number][];
  /** The plan of a region if there is one already. */
  planned(i: number, j: number): Face | undefined;
  /** Works on the plan of a region until `end`. Null if it takes longer. */
  bring(i: number, j: number, end: number, now: () => number): Face | null;
}

export class Postings {
  private readonly known: Posted[] = [];
  private left: [number, number][] | null = null;

  constructor(private readonly plan: Postable) {}

  /** The offices that are known by now. What is found once stays known, however far away its region is. */
  get offices(): readonly Posted[] {
    this.look();
    return this.known;
  }

  /** Does this city have a Department at all? */
  get any(): boolean {
    return this.look().length + this.known.length > 0;
  }

  /** Works for some milliseconds. True when there is nothing left to find. */
  work(budget: number, now: () => number): boolean {
    const end = now() + budget;
    for (;;) {
      const next = this.look()[0];
      if (!next) return true;
      if (!this.plan.bring(...next, end, now)) return false;
    }
  }

  /** Takes note of all regions that are planned by now, and returns the others. */
  private look(): readonly [number, number][] {
    if (!this.left) {
      this.left = this.plan.posts();
      this.known.push(...this.plan.settled());
    }
    const { left } = this;
    for (let k = left.length - 1; k >= 0; k--) {
      const f = this.plan.planned(...left[k]!);
      if (!f) continue;
      left.splice(k, 1);
      for (const b of f.net.blocks) if (b.office) this.known.push(b.office);
    }
    return left;
  }
}
