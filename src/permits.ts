/**
 * Permits and certificates: what the Department files under every hole. This is the list, and how
 * far along a player is. What happens during a run is watched in ledger.ts.
 */
import type { Save } from './save';
import { CATEGORIES, type Category } from './sim/archetypes';
import { AREAS, type Area } from './sim/plan/face';
import { MUTATIONS } from './sim/mutations';

export const GROUPS = { growth: 'Growth', food: 'Food', places: 'Places', skill: 'Skill', department: 'The Department', changes: 'Mutations', sealed: 'Sealed files' } as const;
export type Group = keyof typeof GROUPS;

/**
 * Things that the totals of a save do not know. Most add up, some keep the best of all runs.
 * The names end up on the device: they never change.
 */
export const FEATS = [
  // The best so far
  'radius', 'level', 'day', 'score', 'chain', 'file', 'mutant', 'maxed', 'crops', 'lamps', 'night', 'skated',
  // Added up
  'boats', 'dodged', 'saved', 'returned', 'cut', 'plugs', 'campers', 'fires', 'snowmen', 'cranes', 'towels', 'catch',
  // Which ones, one bit for each
  'seasons', 'kitchens',
  // Done once is done
  'train', 'bus', 'ship', 'ferry', 'summit', 'sea', 'camp', 'far', 'twice', 'nogulp', 'hungry', 'lid', 'clean', 'meatless', 'fast', 'convoy', 'buffers', 'trio', 'witness', 'lighthouse',
] as const;
export type Feat = (typeof FEATS)[number];

export interface Feats {
  n: Record<Feat, number>;
  areas: string[];
  mutations: string[];
}

/** Areas that have a name when you are there. The water and its edge do not. */
export const VISITS: readonly Area[] = AREAS.filter((a) => a !== 'water' && a !== 'shore');

export const noFeats = (): Feats => ({ n: Object.fromEntries(FEATS.map((k) => [k, 0])) as Record<Feat, number>, areas: [], mutations: [] });

/** Everything that counts towards a permit: all runs so far and the one going on. */
export interface Tally {
  swallowed: Record<Category, number>;
  time: number;
  meals: number;
  downs: number;
  corks: number;
  feats: Feats;
}

/** What a run in progress adds to the totals. */
export interface Live {
  counts: Record<Category, number>;
  time: number;
  meals: number;
  downs: number;
  corks: number;
}

export interface Permit {
  /** Kept on the device: never changes, and is never used for something else. */
  id: string;
  group: Group;
  name: string;
  /** What to do. The number of the step stands in the place of #. */
  goal: string;
  steps: readonly number[];
  /** The line on the paper, once it is issued. */
  remark: string;
  have(t: Tally): number;
  /** How a number is written. */
  unit?: 'metres' | 'time';
}

type Entry = [id: string, name: string, goal: string, steps: readonly number[], remark: string, have: Feat | ((t: Tally) => number), unit?: Permit['unit']];

const ONE = [1] as const;
const HOUR = 3600;
const bitsOf = (n: number): number => {
  let k = 0;
  for (let m = n; m > 0; m = Math.floor(m / 2)) k += m % 2;
  return k;
};
const eaten = (c: Category) => (t: Tally): number => t.swallowed[c];

const LIST: Record<Group, readonly Entry[]> = {
  growth: [
    ['size', 'Change of dimensions', 'Grow to a radius of #', [2, 6, 13, 16], 'Please resubmit the drawings.', 'radius', 'metres'],
    ['level', 'Career ladder', 'Reach level # in one run', [5, 12, 20, 30], 'Promoted for lack of alternatives.', 'level'],
    ['days', 'Extended stay', 'Still be open on day #', [2, 6, 20, 50], 'Temporary structures must be removed after 24 hours.', 'day'],
    ['hours', 'Permanent position', 'Stay open for # in total', [HOUR / 2, 3 * HOUR, 12 * HOUR, 50 * HOUR], 'Pension rights are under review.', (t) => t.time, 'time'],
    ['score', 'Rateable value', 'Score # in one run', [10_000, 250_000, 3_000_000, 20_000_000], 'Property tax will be adjusted.', 'score'],
  ],
  food: [
    ['first', 'Notice of opening', 'Swallow anything at all', ONE, 'Opening hours: apparently always.', (t) => CATEGORIES.reduce((n, c) => n + t.swallowed[c], 0)],
    ['people', 'Guest list', 'Swallow # people', [50, 1000, 10_000, 50_000], 'All of them asked for the manager.', eaten('people')],
    ['vehicles', 'Free parking', 'Swallow # vehicles', [20, 500, 5000, 25_000], 'No ticket was issued.', eaten('vehicles')],
    ['buildings', 'Demolition without notice', 'Swallow # buildings', [5, 250, 2500, 12_000], 'The neighbours enjoy the view.', eaten('buildings')],
    ['animals', 'Livestock register', 'Swallow # animals', [10, 100, 1000], 'The hens were not consulted.', eaten('animals')],
    ['trees', 'Landscaping', 'Swallow # trees and other green', [50, 1000, 10_000], 'Leaves collected. And the rest.', eaten('nature')],
    ['train', 'End of the line', 'Swallow a locomotive and three wagons within 30 seconds', ONE, 'All change, please.', 'train'],
    ['bus', 'Standing room only', 'Swallow a bus with 12 or more people on board', ONE, 'Mind the gap.', 'bus'],
    ['boats', 'Harbour dues', 'Swallow # boats', [5, 50, 300], 'Mooring fees remain payable.', 'boats'],
    ['ship', 'Lost cargo', 'Swallow a cargo ship', ONE, 'Declared value: yes.', 'ship'],
    ['ferry', 'Commuter service', 'Swallow a ferry with people on board', ONE, 'Replacement buses have been ordered.', 'ferry'],
    ['cranes', 'Heavy lifting', 'Swallow # container cranes', [1, 10, 50], 'Nothing was dropped.', 'cranes'],
    ['catch', 'Catch of the day', 'Swallow # nets, lobster pots and boxes of fish', [10, 100, 500], 'The quota was not mentioned.', 'catch'],
    ['menu', 'Tasting menu', 'Swallow # different kinds of restaurant', [3, 8, 15], 'The compliments never reached the chef.', (t) => bitsOf(t.feats.n.kitchens)],
    ['trio', 'Emergency contact', 'Swallow an ambulance, a police car and a fire engine in one run', ONE, 'Please hold the line.', 'trio'],
    ['civic', 'Company property', 'Swallow # vehicles and tools of the Department', [1, 25, 250], 'Please return the keys.', eaten('civic')],
  ],
  places: [
    ['areas', 'Site inspection', 'Visit # different kinds of area', [5, 8, 11], 'Shoes were not wiped.', (t) => t.feats.areas.length],
    ['summit', 'High point of the year', 'Climb a mountain to the top', ONE, 'A hole at altitude is still a hole.', 'summit'],
    ['sea', 'Below sea level', 'Go out on open water, far from any shore', ONE, 'The water has filed a complaint.', 'sea'],
    ['lighthouse', 'Lights out', 'Swallow a lighthouse', ONE, 'Ships are asked to use their imagination.', 'lighthouse'],
    ['towels', 'Reserved seating', 'Swallow # beach towels, parasols and deck chairs', [5, 50, 300], 'The towel was there first.', 'towels'],
    ['farm', 'Harvest festival', 'Swallow 100 crops, bales and stacks in one run', [100], 'Yield: total.', 'crops'],
    ['camp', 'Quiet hours', 'Swallow a tent at night', ONE, 'Checkout was at ten.', 'camp'],
    ['campers', 'Pitch closed', 'Swallow # motorhomes, camper vans and caravans', [3, 40, 250], 'Deposit withheld.', 'campers'],
    ['far', 'Business trip', 'Get 3 km away from where the run began', ONE, 'Mileage claimed.', 'far'],
    ['seasons', 'All year round', 'Be open in # different seasons', [2, 4], 'The opening hours now fill a calendar.', (t) => [0, 1, 2, 3].filter((k) => t.feats.n.seasons & (1 << k)).length],
    ['skate', 'Figure skating', 'Slide # across frozen lakes in one run', [100, 500], 'Artistic impression: a hole.', 'skated', 'metres'],
    ['snowmen', 'Meltdown', 'Swallow # snowmen', [1, 10, 50], 'The carrots were returned.', 'snowmen'],
  ],
  skill: [
    ['meal', 'Balanced diet', 'Finish # square meals', [1, 25, 250], 'Approved by the canteen.', (t) => t.meals],
    ['chain', 'Paper trail', 'Take # bites in one chain', [15, 40, 100], 'Every page in triplicate.', 'chain'],
    ['variety', 'Second helping', 'Finish two square meals within 30 seconds', ONE, 'The canteen has questions.', 'twice'],
    ['nogulp', 'No sharp intake', 'Grow to 5 metres in one run without a single gulp', ONE, 'The quiet type.', 'nogulp'],
    ['starving', 'Final reminder', 'Eat your way back from almost empty to a quarter full, # times', [1, 10], 'The third letter is always red.', 'saved'],
    ['hungry', 'On an empty stomach', 'Grow to 8 metres in a run with hunger', ONE, 'Lunch break waived.', 'hungry'],
    ['return', 'Return to sender', 'Send wet cement back to its mixer, # times', [1, 10, 50], 'Wrong address.', 'returned'],
    ['fires', 'Volunteer fire brigade', 'Put out # fires by rolling over them', [1, 10, 50], 'The helmet is in the post.', 'fires'],
    ['dodge', 'Within tolerance', 'Let a lid land right next to you, # times', [1, 10, 50], 'Measured twice, dropped once.', 'dodged'],
  ],
  department: [
    ['file', 'Known to the authorities', 'Have # stamps on your file', [1, 3, 5], 'Your file has its own shelf.', 'file'],
    ['lid', 'Lid off', 'Swallow a lid while it still hangs on its cable', ONE, 'Not dishwasher safe.', 'lid'],
    ['helicopter', 'Grounded', 'Drag down # helicopters', [1, 10, 50], 'The pilot is fine and has asked for a desk.', (t) => t.downs],
    ['cork', 'Uncorked', 'Beat Operation Cork # times', [1, 5, 20], 'The budget was approved again.', (t) => t.corks],
    ['stakes', 'Site clearance', 'Swallow a stake to get out from behind the tape, # times', [1, 10, 50], 'The site was never here.', 'cut'],
    ['plug', 'Pull the plug', 'Sink # harbour tenders on their own chain', [1, 10, 40], 'Not a drain after all.', 'plugs'],
    ['clean', 'No further questions', 'Bring your file from four stamps down to two', ONE, 'Misplaced during the move.', 'clean'],
  ],
  changes: [
    ['mutant', 'Change of use', 'Collect # mutations in one run', [4, 10, 18], 'Not what the zoning plan had in mind.', 'mutant'],
    ['maxed', 'Fully developed', 'Bring # mutations to their highest level in one run', [3], 'No further extensions possible.', 'maxed'],
    // Not all of them: a few only fit certain places, and some are never offered without hunger.
    ['collector', 'Complete set of forms', 'Try # different mutations over all runs', [10, 25, 40], 'Several forms refer to each other.', (t) => t.feats.mutations.length],
  ],
  sealed: [
    ['nightonly', 'Night shift', 'Swallow 250 things between dusk and dawn', [250], 'The bonus rate does not apply.', 'night'],
    ['vegetarian', 'Meat-free Monday', 'Grow to 3 metres without swallowing a person or an animal', ONE, 'The canteen is delighted.', 'meatless'],
    ['lights', 'Power saving', 'Swallow 30 street lamps in one night', [30], 'The city thanks you for your contribution.', 'lamps'],
    ['peckish', 'Just a small one', 'Go 40 seconds from one bite to the next, with hunger', ONE, 'Self-control was noted.', 'fast'],
    ['convoy', 'Convoy', 'Swallow two cement mixers within ten seconds', ONE, 'Two forms, one stamp.', 'convoy'],
    ['witness', 'No witnesses', 'Swallow a police car that is keeping an eye on you', ONE, 'Nobody saw a thing.', 'witness'],
    ['buffers', 'Terminus', 'Swallow the buffers at the end of a railway', ONE, 'There was a sign.', 'buffers'],
  ],
};

export const PERMITS: readonly Permit[] = (Object.entries(LIST) as [Group, readonly Entry[]][]).flatMap(([group, entries]) =>
  entries.map(([id, name, goal, steps, remark, have, unit]) => ({
    id, group, name, goal, steps, remark,
    have: typeof have === 'function' ? have : (t: Tally) => t.feats.n[have],
    ...(unit ? { unit } : {}),
  })),
);

/** Names of the steps. A permit with a single goal has a plain stamp. */
export const STAMPS = ['bronze', 'silver', 'gold', 'great'] as const;
export type Stamp = 'plain' | (typeof STAMPS)[number];
export const stampOf = (p: Permit, step: number): Stamp => (p.steps.length === 1 ? 'plain' : STAMPS[step - 1]!);

export const ALL_STAMPS = PERMITS.reduce((n, p) => n + p.steps.length, 0);

/** How many steps of each permit are stamped, by id. */
export type Issued = Record<string, number>;

export const countStamps = (issued: Issued): number => PERMITS.reduce((n, p) => n + (issued[p.id] ?? 0), 0);

const GOLDS = PERMITS.filter((p) => p.steps.length >= 3);
export const golds = (issued: Issued): [have: number, all: number] => [GOLDS.filter((p) => (issued[p.id] ?? 0) >= 3).length, GOLDS.length];
export const seals = (issued: Issued): number => GOLDS.filter((p) => (issued[p.id] ?? 0) >= 4).length;

export function numberText(p: Permit, n: number): string {
  if (p.unit === 'metres') return `${Math.floor(n * 10) / 10} m`;
  if (p.unit === 'time') return n < HOUR ? `${Math.floor(n / 60)} minutes` : `${Math.floor((n / HOUR) * 10) / 10} hours`;
  return Math.floor(n).toLocaleString('en');
}

/** What the given step asks for, in words. Steps count from 1. */
export const goalText = (p: Permit, step: number): string => p.goal.replace('#', numberText(p, p.steps[Math.min(step, p.steps.length) - 1]!)).replace(/, 1 times$/, '');

export function tally(save: Save, live: Live | null): Tally {
  const t = save.totals;
  return {
    swallowed: live ? (Object.fromEntries(CATEGORIES.map((c) => [c, t.swallowed[c] + live.counts[c]])) as Record<Category, number>) : t.swallowed,
    time: t.time + (live?.time ?? 0),
    meals: t.meals + (live?.meals ?? 0),
    downs: t.downs + (live?.downs ?? 0),
    corks: t.corks + (live?.corks ?? 0),
    feats: save.feats,
  };
}

export interface Grant {
  permit: Permit;
  /** The highest step that was reached now, from 1. */
  step: number;
  /** How many stamps at once. */
  stamps: number;
}

/** Stamps whatever has been earned, and says what is new. A stamp is never taken back. */
export function settle(save: Save, live: Live | null = null): Grant[] {
  const t = tally(save, live);
  const out: Grant[] = [];
  for (const p of PERMITS) {
    const had = save.permits[p.id] ?? 0;
    if (had >= p.steps.length) continue;
    const have = p.have(t);
    let step = had;
    while (step < p.steps.length && have >= p.steps[step]!) step++;
    if (step === had) continue;
    save.permits[p.id] = step;
    out.push({ permit: p, step, stamps: step - had });
  }
  return out;
}

/** Counts what older versions have left behind: best runs, with and without hunger. */
export function catchUp(save: Save, dayOf: (time: number) => number): void {
  const { n } = save.feats;
  n.radius = Math.max(n.radius, save.totals.bestRadius);
  n.day = Math.max(n.day, save.totals.bestDay);
  for (const r of [...save.records, ...save.relaxed]) {
    n.radius = Math.max(n.radius, r.radius);
    n.score = Math.max(n.score, r.score);
    n.day = Math.max(n.day, dayOf(r.time));
  }
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, Number.MAX_SAFE_INTEGER) : 0);
const loose = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const among = (v: unknown, known: readonly string[]): string[] => (Array.isArray(v) ? known.filter((k) => v.includes(k)) : []);

export function parseFeats(v: unknown): Feats {
  const f = loose(v);
  const n = loose(f['n']);
  const out = noFeats();
  for (const k of FEATS) out.n[k] = count(n[k]);
  out.areas = among(f['areas'], VISITS);
  out.mutations = among(f['mutations'], MUTATIONS.map((m) => m.id));
  return out;
}

export function parseIssued(v: unknown): Issued {
  const f = loose(v);
  const out: Issued = {};
  for (const p of PERMITS) {
    const step = Math.min(p.steps.length, Math.floor(count(f[p.id])));
    if (step > 0) out[p.id] = step;
  }
  return out;
}
