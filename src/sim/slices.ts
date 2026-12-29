/**
 * Long things that lie or stand on the ground go down piece by piece: what is over the hole falls, and the rest stays.
 * Until then such a thing is one object. A piece is one as well, of a kind of its own that is only as long as the piece,
 * with the key of the whole thing. So whatever asks what it is gets the same answer.
 *
 * What the hole takes counts as one thing, with the first piece, and all pieces together are worth what the whole one
 * would have been worth by then. What nobody has eaten stands there until the hole has gone away.
 */
import { ARCH, ARCHETYPES, type ArchKey, type Archetype } from './archetypes';

export interface Slice extends Archetype {
  readonly of: Archetype;
  readonly axis: 'x' | 'z';
  /** Where it begins and ends, in metres of the model. */
  readonly from: number;
  readonly to: number;
}

/** In how many pieces, along the longer side. */
const PIECES: Readonly<Partial<Record<ArchKey, number>>> = {
  platform: 6,
  fence: 2,
  railing: 2,
  townwall: 4,
  prisonwall: 4,
  jetty: 4,
  pontoon: 4,
  washline: 2,
  netrack: 2,
  volleynet: 3,
};

/** Smaller than this share of the hole, a thing goes down whole: nobody would see its pieces. */
export const COARSE = 0.25;

/** All pieces, numbered on from the kinds. */
export const SLICES: readonly Slice[] = (Object.entries(PIECES) as [ArchKey, number][])
  .flatMap(([key, n]) => {
    const of = ARCH[key];
    const axis = of.w > of.d ? 'x' : 'z';
    const all = axis === 'x' ? of.w : of.d;
    const long = all / n;
    return Array.from({ length: n }, (_, k) => ({ ...of, of, axis, from: k * long - all / 2, to: (k + 1) * long - all / 2, ...(axis === 'x' ? { w: long } : { d: long }) }) as const);
  })
  .map((s, k) => ({ ...s, id: ARCHETYPES.length + k }));

const OF = new Map<Archetype, readonly Slice[]>((Object.keys(PIECES) as ArchKey[]).map((key) => [ARCH[key], SLICES.filter((s) => s.of === ARCH[key])]));

/** The pieces of a kind, or nothing if it always goes down whole. */
export const slicesOf = (arch: Archetype): readonly Slice[] | undefined => OF.get(arch);

/** What the pieces of one thing know of each other. */
export class Whole {
  /** What all of it is worth in points. That is settled with the first bite. */
  points = NaN;
  private eaten = 0;
  private paid = 0;

  get bitten(): boolean {
    return this.eaten > 0;
  }

  /** The points for another piece of it, `times` as many as usual. Rounded in the sum, so all pieces together are never worth more than the whole. */
  pay(share: number, times: number): number {
    const before = Math.round(this.paid);
    const more = Math.min(share, 1 - this.eaten);
    this.eaten += more;
    this.paid += this.points * more * times;
    return Math.round(this.paid) - before;
  }
}
