/**
 * How full car parks are. The plan puts down as many cars as there are at the busiest time of the day, each with a rank
 * of its own. When a piece of the city comes into being, always out of sight, only those are there whose rank is below
 * the share for that hour, see `World.stand`. So a car park is never empty, and never quite full either: somebody
 * who comes along the road can still turn in.
 */
import type { Rng } from '../../core/rng';
import { hourOf, type Hour } from '../food';

/** What brings people here. */
export type Crowd = 'home' | 'work' | 'shop' | 'dine' | 'leisure' | 'fun';

const SHARE: Readonly<Record<Crowd, Readonly<Record<Hour, number>>>> = {
  home: { morning: 0.6, noon: 0.5, afternoon: 0.55, evening: 0.75, night: 0.75 },
  work: { morning: 0.7, noon: 0.8, afternoon: 0.75, evening: 0.5, night: 0.3 },
  shop: { morning: 0.6, noon: 0.7, afternoon: 0.75, evening: 0.6, night: 0.2 },
  dine: { morning: 0.45, noon: 0.7, afternoon: 0.6, evening: 0.8, night: 0.4 },
  leisure: { morning: 0.5, noon: 0.7, afternoon: 0.75, evening: 0.5, night: 0.2 },
  fun: { morning: 0.45, noon: 0.6, afternoon: 0.7, evening: 0.8, night: 0.3 },
};

/** Part of the spaces that is taken when something is loaded at this time of the day, from 0 to 1. */
export const crowdAt = (when: Crowd, day: number): number => SHARE[when][hourOf(day)];

/** The same at the busiest time. */
export const crowdMost = (when: Crowd): number => Math.max(...Object.values(SHARE[when]));

/** Ranks for so many spaces next to each other, evenly spread between 0 and 1, in an order of their own. */
export function ranks(rng: Rng, n: number): number[] {
  const out = Array.from({ length: n }, (_, k) => (k + 0.5) / n);
  for (let k = n - 1; k > 0; k--) {
    const j = rng.int(k + 1);
    [out[k], out[j]] = [out[j]!, out[k]!];
  }
  return out;
}
