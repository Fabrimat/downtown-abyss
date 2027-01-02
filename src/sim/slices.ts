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
  /** How much of the whole thing it is. */
  readonly part: number;
}

/** Along the longer side: in how many pieces of the same length, or where it is cut, in metres of the model. */
const PIECES: Readonly<Partial<Record<ArchKey, number | readonly number[]>>> = {
  // Between the benches, in front of the roof, and once through the roof between two posts.
  platform: [-10, -4.2, -0.2, 3.9, 11],
  // Between the hatches, and in front of the bridge. What is left of a ship sinks, see founder.ts.
  containership: [-35.9, -12, 12, 35.9],
  // Between the lifeboats, on both sides of the funnels.
  carferry: [-16, -7.4, 7.4, 16],
  // Behind the forecastle of the wreck, and between its decks. What is left sinks like any large ship.
  rigoletto: [4],
  rigopoppa: [-8, 8],
  // Beside a picket, a post or a pilaster, and between the clothes and the planks. Every piece keeps something that it stands on.
  fence: [0.3],
  railing: 2,
  washline: 2,
  netrack: [0.3],
  volleynet: [0.4],
  townwall: [-2.2, -0.5, 2.17],
  prisonwall: [-2.2, 0.45, 2.2],
  jetty: [-2, 2],
  pontoon: [-2, 2],
  breakwater: [-3.4, 3.4],
};

/** Smaller than this share of the hole, a thing goes down whole: nobody would see its pieces. */
export const COARSE = 0.25;

/** All pieces, numbered on from the kinds. */
export const SLICES: readonly Slice[] = (Object.entries(PIECES) as [ArchKey, number | readonly number[]][])
  .flatMap(([key, how]) => {
    const of = ARCH[key];
    const axis = of.w > of.d ? 'x' : 'z';
    const all = axis === 'x' ? of.w : of.d;
    const cuts = typeof how === 'number' ? Array.from({ length: how - 1 }, (_, k) => ((k + 1) / how - 0.5) * all) : how;
    const ends = [-all / 2, ...cuts, all / 2];
    return ends.slice(1).map((to, k) => {
      const from = ends[k]!;
      const long = to - from;
      return { ...of, of, axis, from, to, part: long / all, ...(axis === 'x' ? { w: long } : { d: long }) } as const;
    });
  })
  .map((s, k) => ({ ...s, id: ARCHETYPES.length + k }));

const OF = new Map<Archetype, readonly Slice[]>((Object.keys(PIECES) as ArchKey[]).map((key) => [ARCH[key], SLICES.filter((s) => s.of === ARCH[key])]));

/** The pieces of a kind, or nothing if it always goes down whole. */
export const slicesOf = (arch: Archetype): readonly Slice[] | undefined => OF.get(arch);

/** What the pieces of one thing know of each other. */
export class Whole {
  /** Game time when the hole can bite each of the wreck's remaining sections. */
  heldUntil?: Map<Archetype, number>;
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
