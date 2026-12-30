/**
 * One order for all roads, and what happens where two of them meet. The width of a road and what it is used for is its
 * profile, see profile.ts. Its rank says who goes first, how fast one drives there and what a crossing looks like.
 */
import { ROADS, type Line } from './net';

/** From the largest to the smallest. */
export const RANKS = ['motorway', 'expressway', 'main', 'state', 'provincial', 'street', 'lane', 'route'] as const;
export type Rank = (typeof RANKS)[number];

/** Ranks of the roads that run apart from everything else. Nobody walks, rides or parks there. */
export type Fast = 'motorway' | 'expressway';

/**
 * lights: they take turns. yield: whoever comes from the smaller one waits. equal: neither goes first.
 * over: they pass at different heights, and only ramps lead from one to the other.
 */
export type Meeting = 'lights' | 'yield' | 'equal' | 'over';

const place = (r: Rank): number => RANKS.indexOf(r);

/** Is the first one the larger road? */
export const above = (a: Rank, b: Rank): boolean => place(a) < place(b);

export const fast = (r: Rank): r is Fast => r === 'motorway' || r === 'expressway';

/** What happens where two roads meet. The order of the two does not matter. */
export function meeting(a: Rank, b: Rank): Meeting {
  if (fast(a) || fast(b)) return 'over';
  if (a === b) return a === 'main' || a === 'state' ? 'lights' : 'equal';
  // In a town the narrow roads between two places are streets like any other.
  if ((a === 'provincial' && b === 'street') || (a === 'street' && b === 'provincial')) return 'equal';
  return 'yield';
}

/** How much faster or slower than in a street one drives where nobody lives. In a town everybody drives like in a town. */
export const PACE: Readonly<Record<Rank, number>> = { motorway: 2.6, expressway: 2.1, main: 1, state: 1.4, provincial: 1.15, street: 1, lane: 0.8, route: 1 };

/** The rank of a line, or null where nobody drives or rides. */
export function rankOf(line: Line): Rank | null {
  if (line.kind === 'route') return 'route';
  if (!ROADS[line.kind]) return null;
  if (line.kind === 'lane') return 'lane';
  switch (line.profile) {
    case 'avenue':
    case 'bus':
    case 'cycle':
    case 'tram':
    case 'setts':
      return 'main';
    case 'state':
      return 'state';
    default:
      return line.kind === 'link' ? 'provincial' : 'street';
  }
}
