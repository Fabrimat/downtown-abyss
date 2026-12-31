/**
 * Where the Department has its four offices, also where no street of the city has been built yet: the map shows them
 * from the first second of a run. Their places come with the plan of the region they are in. Most of these regions are
 * planned at the start anyway, and the others follow a little at a time.
 */
import type { Macro } from './macro';
import type { Zone } from './zones';
import type { Face } from './face';
import type { Posted } from './offices';

/** The part of a plan that this needs. */
export interface Postable {
  /** The offices of a real city, which are always known. */
  settled(): readonly Posted[];
  readonly macro: Macro;
  readonly fence: object | null;
  /** The regions that have an office. */
  posts(a?: number, b?: number): [i: number, j: number][];
  /** The plan of a region if there is one already. */
  planned(i: number, j: number): Face | undefined;
  /** Works on the plan of a region until `end`. Null if it takes longer. */
  bring(i: number, j: number, end: number, now: () => number): Face | null;
}

export class Postings {
  private held = false;
  private zone: Zone = [0, 0];
  private known: Posted[] = [];
  private previous: Posted[] | null = null;
  private left: [number, number][] | null = null;

  constructor(private readonly plan: Postable) {}

  /** Keep a course or a battle fixed. At a border the challenger must gain 250 metres.
   * Keep showing the complete old group until the replacement is ready. */
  follow(x: number, z: number, held = false): void {
    this.held = held;
    if (this.plan.fence || held) return;
    const { macro } = this.plan;
    const next = macro.zone(x, z);
    if (next[0] === this.zone[0] && next[1] === this.zone[1]) return;
    const distance = (zone: Zone): number => {
      const [a, b] = macro.anchor(...zone);
      return Math.sqrt((x - a) * (x - a) + (z - b) * (z - b));
    };
    if (distance(next) + 250 >= distance(this.zone)) return;
    this.zone = next;
    if (this.known.length === 4) this.previous = this.known;
    this.known = [];
    this.left = null;
  }

  /** Only one group is ever on display. */
  get offices(): readonly Posted[] {
    this.look();
    return this.previous ?? this.known;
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
      this.left = this.plan.posts(...this.zone);
      this.known.push(...this.plan.settled());
    }
    const { left } = this;
    for (let k = left.length - 1; k >= 0; k--) {
      const f = this.plan.planned(...left[k]!);
      if (!f) continue;
      left.splice(k, 1);
      for (const b of f.net.blocks) if (b.office) this.known.push(b.office);
    }
    if (!left.length && !this.held) this.previous = null;
    return left;
  }
}
