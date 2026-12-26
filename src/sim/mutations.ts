/** Upgrades picked on level up. */
import type { Rng } from '../core/rng';

export interface Traits {
  /** How much larger than the hole an object may be. */
  bite: number;
  drain: number;
  speed: number;
  /** Reach of the pull at the rim, in radii. */
  pull: number;
  chain: number;
  gulp: number;
  /** 1 means cement works fully, 0 not at all. */
  cement: number;
  night: number;
  people: number;
  rail: number;
  tremor: number;
  stealth: number;
}

export const baseTraits = (): Traits => ({
  bite: 1,
  drain: 1,
  speed: 1,
  pull: 1,
  chain: 1,
  gulp: 1,
  cement: 1,
  night: 0,
  people: 1,
  rail: 1,
  tremor: 0,
  stealth: 1,
});

export interface Mutation {
  id: string;
  name: string;
  /** What it does, in plain words. */
  effect: string;
  /** The Department's comment. */
  remark: string;
  max: number;
  /** Pointless in a run without hunger, so it is not offered there. */
  hungry?: true;
  apply(t: Traits): void;
}

export const MUTATIONS: readonly Mutation[] = [
  { id: 'jaw', name: 'Loose jaw', effect: 'Swallow things 7% bigger than you should', remark: 'Dentally impossible.', max: 3, apply: (t) => void (t.bite += 0.07) },
  { id: 'digestion', name: 'Slow digestion', effect: 'Hunger drains 14% slower', remark: 'Chews. We think.', max: 4, hungry: true, apply: (t) => void (t.drain *= 0.86) },
  { id: 'legs', name: 'Restless ground', effect: 'Move 10% faster', remark: 'Holes are meant to stay put.', max: 3, apply: (t) => void (t.speed += 0.1) },
  { id: 'rim', name: 'Slippery rim', effect: 'Pull things in from further away', remark: 'Wet floor sign ignored.', max: 3, apply: (t) => void (t.pull += 0.3) },
  { id: 'memory', name: 'Long lunch', effect: 'Chains last 30% longer', remark: 'Expenses rejected.', max: 3, apply: (t) => void (t.chain += 0.3) },
  { id: 'lungs', name: 'Deep breath', effect: 'Gulp recharges 22% faster', remark: 'It inhales now. Wonderful.', max: 3, apply: (t) => void (t.gulp *= 0.78) },
  { id: 'acid', name: 'Acid lining', effect: 'Cement slows you 40% less', remark: 'There goes the budget.', max: 2, apply: (t) => void (t.cement *= 0.6) },
  { id: 'owl', name: 'Night shift', effect: 'Food is worth 35% more after dark', remark: 'Not entitled to overtime.', max: 2, apply: (t) => void (t.night += 0.35) },
  { id: 'crowd', name: 'People person', effect: 'People count triple', remark: 'HR has been informed.', max: 1, apply: (t) => void (t.people = 3) },
  { id: 'fare', name: 'Season ticket', effect: 'Anything on rails counts double', remark: 'Valid in all zones.', max: 1, apply: (t) => void (t.rail = 2) },
  { id: 'tremor', name: 'Rumbling tummy', effect: 'A tremor shakes nearby food loose every few seconds', remark: 'Not covered by insurance.', max: 2, apply: (t) => void (t.tremor += 1) },
  { id: 'paperwork', name: 'Lost paperwork', effect: 'The Department notices you 25% less', remark: 'Filed under H.', max: 2, apply: (t) => void (t.stealth *= 0.75) },
];

/** Offers up to n different mutations that still have room to stack. */
export function offer(owned: ReadonlyMap<string, number>, rng: Rng, n = 3, relaxed = false): Mutation[] {
  const open = MUTATIONS.filter((m) => !(relaxed && m.hungry) && (owned.get(m.id) ?? 0) < m.max);
  const out: Mutation[] = [];
  while (out.length < n && open.length > 0) out.push(open.splice(rng.int(open.length), 1)[0]!);
  return out;
}

export function traitsOf(owned: ReadonlyMap<string, number>): Traits {
  const t = baseTraits();
  for (const m of MUTATIONS) for (let k = owned.get(m.id) ?? 0; k > 0; k--) m.apply(t);
  return t;
}
