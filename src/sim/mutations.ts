/**
 * What the abyss can turn into: the list, and which cards are dealt. What a mutation does
 * while it is worn is in organs.ts, how it looks in render/charms.ts.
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
  relaxed: boolean;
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
  /** Pointless without hunger, so it is not dealt in a relaxed run. */
  hungry?: true;
  /** Evolves once both of these are worn. */
  from?: readonly [string, string];
  /** Would it do something here and now? */
  fits?: (s: Situation) => boolean;
  /** `d` is the dose. */
  traits?: (t: Traits, d: number) => void;
}

/** `dose` holds the one number of each level; it takes the place of the # in the text. */
type Row = [name: string, kind: Kind, tier: Tier, dose: readonly number[], effect: string | readonly string[], remark: string, extra?: Extra];

const hunted = (s: Situation): boolean => s.hunted;
const airborne = (s: Situation): boolean => s.airborne;
const ashore = (s: Situation): boolean => s.water > 0.2;

const rows = {
  // Movement.
  legs: ['Restless ground', 'move', 1, [80, 140], 'Gulp also throws you forward by #% of your width', 'Holes are meant to stay put.'],
  ice: ['Black ice', 'move', 1, [20, 35], 'You slide: #% faster, but slow to turn and slow to stop', 'Gritting has been requested.', { traits: (t, d) => void (t.speed += d / 100) }],
  runup: ['Long run-up', 'move', 1, [35, 55], 'Going straight makes you up to #% faster. A sharp turn ends it', 'Now also a traffic offence.'],
  glide: ['Sea legs', 'move', 1, [40, 70], 'On water you are #% faster, and no boat gets out of your way', 'Swimming lessons were not budgeted.', { fits: ashore }],
  // The shape of the hole.
  jaw: ['Loose jaw', 'body', 1, [15, 25, 35], 'Stand still and your jaw drops: things #% too big fit in', 'Dentally impossible.'],
  grin: ['Wide grin', 'body', 2, [2, 2.6], 'A slot # times your width, across your path, takes small things', 'It looks pleased about something.', { fits: (s) => s.r > 1.1 }],
  pup: ['Pothole pup', 'body', 3, [1, 2], ['A small hole follows you around and eats for you', 'A second small hole follows you around and eats for you'], 'Please do not feed it.', { fits: (s) => s.r > 1.05 }],
  seam: ['Loose seam', 'body', 2, [3, 5], 'The street stays open behind you for # seconds', 'Knitting is not our department.', { fits: (s) => s.r > 1.1 }],
  rim: ['Slippery rim', 'body', 1, [3, 6], 'Every second, up to # small things nearby slide in by themselves', 'Wet floor sign ignored.'],
  digestion: ['Second stomach', 'body', 1, [20, 35, 50], 'Food eaten while full is kept, up to #, for when you run empty', 'Chews twice. We think.', { hungry: true }],
  // Kinds of gulps.
  lungs: ['Deep breath', 'gulp', 1, [1, 2], ['You can hold one more gulp in reserve', 'You can hold two more gulps in reserve'], 'It inhales now. Wonderful.'],
  cone: ['Long throat', 'gulp', 2, [1.8, 2.3], 'Gulp reaches # times as far ahead, but half as far to the sides', 'Stand behind the yellow line.'],
  echo: ['Echo', 'gulp', 2, [1, 2], ['Every gulp comes back once, a second later, for free', 'Every gulp comes back twice, a second apart, for free'], 'Complaints will be repeated.'],
  trap: ['Trapdoor', 'gulp', 2, [70, 100], 'Gulp leaves a trapdoor, #% of your size, that opens two seconds later', 'Mind the gap. And the next one.'],
  helping: ['Second helping', 'gulp', 3, [1, 2], ['A gulp that lands something over half your size recharges at once', 'A gulp that lands something over half your size recharges at once, twice in a row'], 'The buffet has filed a complaint.'],
  // Prey.
  crowd: ['People person', 'taste', 2, [1, 2], ['People walk up to you instead of running away', 'People walk up to you, and count double'], 'HR has been informed.', { fits: (s) => s.near.people > 4 }],
  fare: ['Season ticket', 'taste', 2, [2, 3], 'Trains crawl past you, and everything on rails counts # times', 'Valid in all zones.', { fits: (s) => s.near.rail > 0 && s.r > 1.6 }],
  green: ['Carbon offset', 'taste', 1, [60, 40], 'Plants calm the Department: every # of them take a stamp off your file', 'Certified by nobody.', { fits: (s) => s.hunted && s.near.nature > 8 }],
  octane: ['High octane', 'taste', 1, [2.5, 4.5], 'Every vehicle you swallow makes you a third faster for # seconds', 'Emissions test pending.', { fits: (s) => s.near.vehicles > 3 && s.r > 1.45 }],
  rot: ['Undermining', 'taste', 2, [3, 1.8], 'Wait # seconds under a building up to 40% too big and it falls in', 'The survey said solid ground.', { fits: (s) => s.almost > 0 }],
  crumbs: ['Crumb lover', 'taste', 1, [10, 13], 'Street clutter feeds you, and keeps chains going, as if it were #% of your size', 'Cleaner streets, on paper.', { fits: (s) => s.near.street > 8 }],
  seafood: ['Seafood platter', 'taste', 2, [2, 3], 'Boats, buoys, fish and all that floats or swims counts # times', 'Fresh from the harbour. All of it.', { fits: (s) => s.adrift > 5 }],
  // Against the Department.
  acid: ['Acid lining', 'guard', 1, [1.5, 3], 'Wet cement fizzes away under you and makes you a third faster for # seconds', 'There goes the budget.', { fits: hunted }],
  rubber: ['Rubber lip', 'guard', 2, [45, 25], 'A lid or cork that hits you bounces off, once every # seconds', 'Not on our side of the lid.', { fits: airborne }],
  breath: ['Bad breath', 'guard', 1, [1, 3], ['Gulp sends the nearest cement mixer home', 'Gulp sends the three nearest cement mixers home'], 'Masks have been ordered.', { fits: hunted }],
  tongue: ['Sticky tongue', 'guard', 3, [1], 'Gulp while the helicopter takes aim and you catch its cable', 'The pilot would like a transfer.', { fits: airborne }],
  paperwork: ['Lost paperwork', 'guard', 1, [60, 35], 'A square meal takes a stamp off your file, once every # seconds', 'Filed under H.', { fits: hunted }],
  haven: ['Offshore account', 'guard', 2, [18, 10], 'Out on the water your file loses a stamp every # seconds', 'Outside our jurisdiction.', { fits: (s) => hunted(s) && ashore(s) }],
  // Chains and points.
  memory: ['Long lunch', 'chain', 1, [1.5, 2.5], 'A chain that runs out loses one kind every # seconds, not all at once', 'Expenses rejected.'],
  dish: ['Dish of the day', 'chain', 2, [2, 2.5], 'The dish of the day counts # times. It changes every 25 seconds', 'Chef recommends hydrants.'],
  finale: ['Grand finale', 'chain', 2, [4, 3], 'When a chain of # kinds or more ends, what stands around you falls in', 'Fireworks need a permit.'],
  // Something for something.
  metabolism: ['Hot metabolism', 'dare', 2, [25, 45], 'You grow #% more from everything, but get hungry a tenth faster', 'Runs a temperature.', { hungry: true, traits: (t, d) => void ((t.growth = 1 + d / 100), (t.drain = 1.1)) }],
  gluttony: ['Gluttony', 'dare', 2, [60, 110], 'Gulp reaches #% further, but costs 6 fullness instead of 3', 'Eyes bigger than its stomach.', { hungry: true }],
  poster: ['Wanted', 'dare', 1, [60, 120], '#% more points for everything, but the Department notices you twice as fast', 'Have you seen this hole?', { traits: (t, d) => void ((t.score = 1 + d / 100), (t.notice = 2)) }],
  lean: ['Lean and mean', 'dare', 2, [30, 45], 'Below # fullness you are a quarter faster and everything counts double', 'Do not make eye contact.', { hungry: true }],
  // Time and place. Whatever needs a place asks for it in `fits`, with a field in Situation.
  owl: ['Night shift', 'place', 1, [30, 60], 'After dark no person or animal runs from you, and everything counts #% more', 'Not entitled to overtime.', { fits: (s) => s.dusk }],
  sight: ['Sightseer', 'place', 1, [4, 7], 'Arriving in another district makes you #% bigger, once every 40 seconds', 'Takes nothing but pictures. And houses.'],
  slide: ['Landslide', 'place', 1, [6, 12], 'On a slope, gulp also brings down up to # things from above you', 'Mind the falling cows.', { fits: (s) => s.steep > 0.25 }],
  // The rest.
  tremor: ['Rumbling tummy', 'odd', 1, [9, 5], 'Every # seconds a tremor shakes nearby food loose', 'Not covered by insurance.', { traits: (t, d) => void (t.tremor = d) }],
  decoy: ['Painted hole', 'odd', 2, [5, 8], 'Gulp paints a hole for # seconds. What the Department wastes on it feeds you', 'Our best people are on it. Literally.', { fits: hunted }],
  hiccups: ['Hiccups', 'odd', 1, [8, 5], 'Every # seconds you hiccup: a small free gulp, and a jump to the side', 'Have you tried startling it?'],
  eye: ['Third eye', 'odd', 3, [2.5, 4], 'It stares at one thing nearby. Swallow that and it counts # times', 'We do not like how it looks at us.'],
  // Evolved: dealt as soon as both halves are worn.
  litter: ['The litter', 'body', 4, [3], 'Three small holes now, and they run after food by themselves', 'Nobody signed for these.', { from: ['pup', 'rim'] }],
  croc: ['Crocodile', 'body', 4, [50], 'Your slot takes things up to #% of your size', 'Swimming is not advised.', { from: ['grin', 'jaw'] }],
  joyride: ['Joyride', 'move', 4, [25], 'While a vehicle makes you faster, things #% too big fit in', 'Licence and registration, please.', { from: ['legs', 'octane'] }],
  horizon: ['Event horizon', 'gulp', 4, [1.4], 'Gulp lasts # seconds and reaches as far to all sides as ahead', 'Physics has been notified.', { from: ['cone', 'echo'] }],
  minefield: ['Minefield', 'gulp', 4, [3], 'Gulp leaves # trapdoors around you', 'The street is mostly holes.', { from: ['trap', 'seam'] }],
  headliner: ['Headliner', 'taste', 4, [40], 'Every person makes a chain last a second longer, and # of them in one chain are a square meal', 'Sold out. Then sold under.', { from: ['crowd', 'memory'] }],
  fault: ['Fault line', 'taste', 4, [25], 'Every tremor makes the buildings around you #% easier to swallow', 'The map is a suggestion now.', { from: ['rot', 'tremor'] }],
  owngoal: ['Own goal', 'guard', 4, [1], 'Cement that fizzes away under you lands on a mixer and sends it home', 'The union is furious.', { from: ['acid', 'breath'] }],
  licence: ['Fishing licence', 'guard', 4, [1], 'A lid that bounces off you leaves its helicopter on your hook', 'Catch and release, please.', { from: ['rubber', 'tongue'] }],
  critic: ['Restaurant critic', 'chain', 4, [1], 'The third eye finds the dish of the day, and swallowing that takes a stamp off your file', 'One star. Would eat again.', { from: ['eye', 'dish'] }],
  kraken: ['Kraken', 'gulp', 4, [2], 'On water your gulp reaches # times as far on every side', 'Previously filed under folklore.', { from: ['glide', 'seafood'], fits: ashore }],
} satisfies Record<string, Row>;

export type MutationId = keyof typeof rows;

export interface Mutation {
  /** A key of the table above, or one of the treats. */
  id: string;
  name: string;
  kind: Kind;
  tier: Tier;
  max: number;
  dose: readonly number[];
  /** The Department's comment. */
  remark: string;
  hungry: boolean;
  from: readonly [MutationId, MutationId] | null;
  /** Works at once and is gone: only dealt when there is nothing left to grow. */
  treat: boolean;
  /** What it does at a level, in plain words and with the exact number. */
  effect(level: number): string;
  fits(s: Situation): boolean;
  traits(t: Traits, level: number): void;
}

function build(id: string, row: Row, treat = false): Mutation {
  const [name, kind, tier, dose, text, remark, extra = {}] = row;
  return {
    id,
    name,
    kind,
    tier,
    max: dose.length,
    dose,
    remark,
    hungry: extra.hungry ?? false,
    from: (extra.from as [MutationId, MutationId] | undefined) ?? null,
    treat,
    effect: (level) => {
      const k = Math.min(dose.length, Math.max(1, level)) - 1;
      return (typeof text === 'string' ? text : text[k]!).replace('#', String(dose[k]));
    },
    fits: extra.fits ?? (() => true),
    traits: (t, level) => {
      if (level > 0) extra.traits?.(t, dose[level - 1]!);
    },
  };
}

export const MUTATIONS: readonly Mutation[] = Object.entries(rows).map(([id, row]) => build(id, row));

export const mutationName = (id: string): string => MUTATIONS.find((m) => m.id === id)?.name ?? '';

/** What is dealt when a hole has run out of things to become. */
export const TREATS: readonly Mutation[] = [
  build('dessert', ['Second dessert', 'body', 1, [40], 'You grow #% of the way to your next level, right now', 'There is always room.'], true),
  build('bonus', ['Expense claim', 'chain', 1, [400], '# points for every level you have reached, right now', 'Approved by mistake.'], true),
  build('opinion', ['Second opinion', 'odd', 1, [1], 'You can deal the cards again once more', 'The first one was rude.'], true),
];

export type Owned = ReadonlyMap<string, number>;

/** Which cards could be dealt now? */
export function open(owned: Owned, s: Situation): Mutation[] {
  return MUTATIONS.filter((m) => {
    if ((owned.get(m.id) ?? 0) >= m.max || (s.relaxed && m.hungry)) return false;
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
