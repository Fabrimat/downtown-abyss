/**
 * What the abyss can turn into: the list, and which cards are dealt. What a mutation does
 * while it is worn is in organs.ts, how it looks in render/charms.ts, and its words in src/lang.
 */
import type { Rng } from '../core/rng';
import type { Category } from './archetypes';

/** Three cards on the table are always of three different kinds. */
export const KINDS = ['move', 'body', 'gulp', 'taste', 'guard', 'chain', 'dare', 'place', 'odd'] as const;
export type Kind = (typeof KINDS)[number];

/** 1 to 3 from everyday to rare. 4 is what two others evolve into. */
export type Tier = 1 | 2 | 3 | 4;

/** What the city around the hole has to offer right now. No card is dealt that would do nothing here. */
export interface Situation {
  r: number;
  /** Whether the mode has any. */
  hunger: boolean;
  /** Mixers are about, or will be soon. */
  hunted: boolean;
  /** The Department is flying, or about to. */
  airborne: boolean;
  /** Dark, or within a minute of it. */
  dusk: boolean;
  /** Things of each category in the streets around. */
  near: Record<Category, number>;
  /** Buildings around that are a little too large. */
  almost: number;
  /** Shares of the surroundings that are open water, and that are steep. */
  water: number;
  steep: number;
  /** Boats, buoys and whatever else swims or floats around. */
  adrift: number;
  /** Others play in the same city. */
  shared: boolean;
}

/** Numbers that never change while a mutation is worn. Everything else happens in organs.ts. */
export interface Traits {
  speed: number;
  /** Hunger. */
  drain: number;
  /** Mass gained by eating. */
  growth: number;
  score: number;
  /** How fast the Department takes notice. */
  notice: number;
  /** Seconds between two tremors, or 0. */
  tremor: number;
}

export const baseTraits = (): Traits => ({ speed: 1, drain: 1, growth: 1, score: 1, notice: 1, tremor: 0 });

interface Extra {
  /** Pointless without hunger, so it is not dealt in a mode that has none. */
  hungry?: true;
  /** Evolves once both of these are worn. */
  from?: readonly [string, string];
  /** Not in a shared city: the friends would have to see it, or whoever drives the streets would have to know of it. */
  alone?: true;
  /** Would it do something here and now? */
  fits?: (s: Situation) => boolean;
  /** `d` is the dose. */
  traits?: (t: Traits, d: number) => void;
}

/** `dose` holds the one number of each level, as it is named in the text. */
type Row = [kind: Kind, tier: Tier, dose: readonly number[], extra?: Extra];

const hunted = (s: Situation): boolean => s.hunted;
const airborne = (s: Situation): boolean => s.airborne;
const ashore = (s: Situation): boolean => s.water > 0.2;

const rows = {
  // Movement.
  legs: ['move', 1, [80, 140]],
  ice: ['move', 1, [20, 35], { traits: (t, d) => void (t.speed += d / 100) }],
  runup: ['move', 1, [35, 55]],
  glide: ['move', 1, [40, 70], { alone: true, fits: ashore }],
  // The shape of the hole.
  jaw: ['body', 1, [15, 25, 35], { alone: true }],
  grin: ['body', 2, [2, 2.6], { alone: true, fits: (s) => s.r > 1.1 }],
  pup: ['body', 3, [1, 2], { alone: true, fits: (s) => s.r > 1.05 }],
  seam: ['body', 2, [3, 5], { alone: true, fits: (s) => s.r > 1.1 }],
  rim: ['body', 1, [3, 6]],
  digestion: ['body', 1, [20, 35, 50], { hungry: true }],
  // Kinds of gulps.
  lungs: ['gulp', 1, [1, 2]],
  cone: ['gulp', 2, [1.8, 2.3], { alone: true }],
  echo: ['gulp', 2, [1, 2]],
  trap: ['gulp', 2, [70, 100], { alone: true }],
  helping: ['gulp', 3, [1, 2]],
  // Prey.
  crowd: ['taste', 2, [1, 2], { alone: true, fits: (s) => s.near.people > 4 }],
  fare: ['taste', 2, [2, 3], { alone: true, fits: (s) => s.near.rail > 0 && s.r > 1.6 }],
  green: ['taste', 1, [60, 40], { fits: (s) => s.hunted && s.near.nature > 8 }],
  octane: ['taste', 1, [2.5, 4.5], { fits: (s) => s.near.vehicles > 3 && s.r > 1.45 }],
  rot: ['taste', 2, [3, 1.8], { alone: true, fits: (s) => s.almost > 0 }],
  crumbs: ['taste', 1, [10, 13], { fits: (s) => s.near.street > 8 }],
  seafood: ['taste', 2, [2, 3], { fits: (s) => s.adrift > 5 }],
  // Against the Department.
  acid: ['guard', 1, [1.5, 3], { fits: hunted }],
  rubber: ['guard', 2, [45, 25], { fits: airborne }],
  breath: ['guard', 1, [1, 3], { fits: hunted }],
  tongue: ['guard', 3, [1], { fits: airborne }],
  paperwork: ['guard', 1, [60, 35], { fits: hunted }],
  haven: ['guard', 2, [18, 10], { fits: (s) => hunted(s) && ashore(s) }],
  // Chains and points.
  memory: ['chain', 1, [1.5, 2.5]],
  dish: ['chain', 2, [2, 2.5]],
  finale: ['chain', 2, [4, 3]],
  // Something for something.
  metabolism: ['dare', 2, [25, 45], { hungry: true, traits: (t, d) => void ((t.growth = 1 + d / 100), (t.drain = 1.1)) }],
  gluttony: ['dare', 2, [60, 110], { alone: true, hungry: true }],
  poster: ['dare', 1, [60, 120], { traits: (t, d) => void ((t.score = 1 + d / 100), (t.notice = 2)) }],
  lean: ['dare', 2, [30, 45], { hungry: true }],
  // Time and place. Whatever needs a place asks for it in `fits`, with a field in Situation.
  owl: ['place', 1, [30, 60], { alone: true, fits: (s) => s.dusk }],
  sight: ['place', 1, [2, 3]],
  slide: ['place', 1, [6, 12], { alone: true, fits: (s) => s.steep > 0.25 }],
  // The rest.
  tremor: ['odd', 1, [9, 5], { traits: (t, d) => void (t.tremor = d) }],
  decoy: ['odd', 2, [5, 8], { fits: hunted }],
  hiccups: ['odd', 1, [8, 5]],
  eye: ['odd', 3, [2.5, 4]],
  // Evolved: dealt as soon as both halves are worn.
  litter: ['body', 4, [3], { alone: true, from: ['pup', 'rim'] }],
  croc: ['body', 4, [50], { alone: true, from: ['grin', 'jaw'] }],
  joyride: ['move', 4, [25], { alone: true, from: ['legs', 'octane'] }],
  horizon: ['gulp', 4, [1.4], { alone: true, from: ['cone', 'echo'] }],
  minefield: ['gulp', 4, [3], { alone: true, from: ['trap', 'seam'] }],
  headliner: ['taste', 4, [40], { alone: true, from: ['crowd', 'memory'] }],
  fault: ['taste', 4, [25], { alone: true, from: ['rot', 'tremor'] }],
  owngoal: ['guard', 4, [1], { from: ['acid', 'breath'] }],
  licence: ['guard', 4, [1], { from: ['rubber', 'tongue'] }],
  critic: ['chain', 4, [1], { from: ['eye', 'dish'] }],
  kraken: ['gulp', 4, [2], { alone: true, from: ['glide', 'seafood'], fits: ashore }],
} satisfies Record<string, Row>;

export type MutationId = keyof typeof rows;
export type TreatId = 'dessert' | 'bonus' | 'opinion';

export interface Mutation {
  /** A key of the table above, or one of the treats. */
  id: MutationId | TreatId;
  kind: Kind;
  tier: Tier;
  max: number;
  dose: readonly number[];
  hungry: boolean;
  from: readonly [MutationId, MutationId] | null;
  alone: boolean;
  /** Works at once and is gone: only dealt when there is nothing left to grow. */
  treat: boolean;
  fits(s: Situation): boolean;
  traits(t: Traits, level: number): void;
}

function build(id: Mutation['id'], row: Row, treat = false): Mutation {
  const [kind, tier, dose, extra = {}] = row;
  return {
    id,
    kind,
    tier,
    max: dose.length,
    dose,
    hungry: extra.hungry ?? false,
    from: (extra.from as [MutationId, MutationId] | undefined) ?? null,
    alone: extra.alone ?? false,
    treat,
    fits: extra.fits ?? (() => true),
    traits: (t, level) => {
      if (level > 0) extra.traits?.(t, dose[level - 1]!);
    },
  };
}

export const MUTATIONS: readonly Mutation[] = (Object.entries(rows) as [MutationId, Row][]).map(([id, row]) => build(id, row));

/** What is dealt when a hole has run out of things to become. */
export const TREATS: readonly Mutation[] = [build('dessert', ['body', 1, [40]], true), build('bonus', ['chain', 1, [400]], true), build('opinion', ['odd', 1, [1]], true)];

export type Owned = ReadonlyMap<string, number>;

/** Which cards could be dealt now? */
export function open(owned: Owned, s: Situation): Mutation[] {
  return MUTATIONS.filter((m) => {
    if ((owned.get(m.id) ?? 0) >= m.max || (!s.hunger && m.hungry) || (s.shared && m.alone)) return false;
    if (m.from) return m.from.every((k) => owned.has(k)) && m.fits(s);
    // The litter takes the place of the pups.
    return m.fits(s) && !(m.id === 'pup' && owned.has('litter'));
  });
}

const WEIGHT: Record<Tier, number> = { 1: 6, 2: 4, 3: 2, 4: 0 };

/**
 * Deals three cards of three different kinds that are all of use here and now. Two halves that
 * belong together always bring up what they evolve into. `not` holds cards that were just refused.
 */
export function offer(owned: Owned, rng: Rng, s: Situation, not: readonly Mutation[] = []): Mutation[] {
  const pool = open(owned, s);
  const out: Mutation[] = [];
  const free = (m: Mutation): boolean => !out.some((k) => k.kind === m.kind);
  // Half of a pair, and what is worn already, come up more often, so that runs find a direction.
  const weigh = (m: Mutation): number => {
    const worn = owned.has(m.id);
    const pair = !worn && MUTATIONS.some((e) => e.from?.some((k) => k === m.id) && e.from.some((k) => owned.has(k)));
    return WEIGHT[m.tier] * (worn ? 1.6 : 1) * (pair ? 1.8 : 1);
  };
  const draw = (from: Mutation[]): void => {
    while (out.length < 3) {
      const left = from.filter(free);
      let at = rng.next() * left.reduce((n, m) => n + weigh(m), 0);
      const pick = left.find((m) => (at -= weigh(m)) < 0) ?? left.at(-1);
      if (!pick) return;
      out.push(pick);
    }
  };
  const evolved = pool.filter((m) => m.tier === 4);
  const fresh = evolved.filter((m) => !not.includes(m));
  if (evolved.length > 0) out.push(rng.pick(fresh.length > 0 ? fresh : evolved));
  const rest = pool.filter((m) => m.tier < 4);
  draw(rest.filter((m) => !not.includes(m)));
  draw(rest);
  for (const t of TREATS) if (out.length < 3 && free(t)) out.push(t);
  return out;
}

export function traitsOf(owned: Owned): Traits {
  const t = baseTraits();
  for (const m of MUTATIONS) m.traits(t, owned.get(m.id) ?? 0);
  return t;
}
