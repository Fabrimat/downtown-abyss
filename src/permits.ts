/**
 * Permits and certificates: what the Department files under every hole. This is the list, and how
 * far along a player is. What happens during a run is watched in ledger.ts.
 */
import type { Save } from './save';
import { CATEGORIES, type Category } from './sim/archetypes';
import { AREAS, type Area } from './sim/plan/face';
import { MUTATIONS } from './sim/mutations';

export const GROUPS = ['growth', 'food', 'places', 'skill', 'department', 'changes', 'sealed'] as const;
export type Group = (typeof GROUPS)[number];

/**
 * Things that the totals of a save do not know. Most add up, some keep the best of all runs.
 * The names end up on the device: they never change.
 */
export const FEATS = [
  // The best so far
  'radius', 'level', 'day', 'score', 'chain', 'file', 'mutant', 'maxed', 'crops', 'lamps', 'night', 'skated',
  // Added up
  'boats', 'dodged', 'saved', 'returned', 'cut', 'plugs', 'campers', 'inspectors', 'fires', 'snowmen', 'cranes', 'towels', 'catch', 'dams', 'wheels', 'launches', 'malls', 'meteors', 'bolts', 'offices', 'closings', 'matches', 'pens',
  // Which ones, one bit for each
  'seasons', 'kitchens',
  // Done once is done
  'train', 'bus', 'ship', 'ferry', 'summit', 'sea', 'camp', 'far', 'twice', 'nogulp', 'hungry', 'lid', 'clean', 'meatless', 'fast', 'convoy', 'buffers', 'trio', 'witness', 'lighthouse', 'pure', 'caught', 'toppled', 'thrust', 'bargain', 'bullseye', 'goldtrain', 'sector', 'aviary',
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
  id: PermitId;
  group: Group;
  steps: readonly number[];
  have(t: Tally): number;
  /** How a number is written. */
  unit?: 'metres' | 'time';
  /** The length in metres that the text names, of a permit that only counts whether it was reached. */
  asks?: number;
}

/** The words for each are in src/lang: a name, what to do, and a line for the paper once it is issued. */
type Entry = [steps: readonly number[], have: Feat | ((t: Tally) => number), unit?: Permit['unit']];

/** Metres that a permit with a single goal asks for. The ledger watches them. */
export const ASKED = { nogulp: 5, hungry: 8, vegetarian: 3, far: 3000 } as const;

const ONE = [1] as const;
const HOUR = 3600;
const bitsOf = (n: number): number => {
  let k = 0;
  for (let m = n; m > 0; m = Math.floor(m / 2)) k += m % 2;
  return k;
};
const eaten = (c: Category) => (t: Tally): number => t.swallowed[c];

const LIST = {
  growth: {
    size: [[2, 6, 13, 16], 'radius', 'metres'],
    level: [[5, 12, 20, 30], 'level'],
    days: [[2, 6, 20, 50], 'day'],
    hours: [[HOUR / 2, 3 * HOUR, 12 * HOUR, 50 * HOUR], (t) => t.time, 'time'],
    score: [[10_000, 250_000, 3_000_000, 20_000_000], 'score'],
    // For those who go on when there is nobody left to stop them.
    giant: [[18], 'radius', 'metres'],
    century: [[100], 'day'],
    fortune: [[60_000_000], 'score'],
  },
  food: {
    first: [ONE, (t) => CATEGORIES.reduce((n, c) => n + t.swallowed[c], 0)],
    people: [[50, 1000, 10_000, 50_000], eaten('people')],
    vehicles: [[20, 500, 5000, 25_000], eaten('vehicles')],
    buildings: [[5, 250, 2500, 12_000], eaten('buildings')],
    animals: [[10, 100, 1000], eaten('animals')],
    trees: [[50, 1000, 10_000], eaten('nature')],
    train: [ONE, 'train'],
    bus: [ONE, 'bus'],
    boats: [[5, 50, 300], 'boats'],
    ship: [ONE, 'ship'],
    ferry: [ONE, 'ferry'],
    cranes: [[1, 10, 50], 'cranes'],
    catch: [[10, 100, 500], 'catch'],
    menu: [[3, 8, 15], (t) => bitsOf(t.feats.n.kitchens)],
    trio: [ONE, 'trio'],
    civic: [[1, 25, 250], eaten('civic')],
  },
  places: {
    areas: [[5, 8, 11], (t) => t.feats.areas.length],
    summit: [ONE, 'summit'],
    sea: [ONE, 'sea'],
    dam: [[1, 5], 'dams'],
    wheels: [[1, 5], 'wheels'],
    caught: [ONE, 'caught'],
    launches: [[1, 5], 'launches'],
    toppled: [ONE, 'toppled'],
    thrust: [ONE, 'thrust'],
    malls: [[1, 5], 'malls'],
    bargain: [ONE, 'bargain'],
    meteors: [[1, 10], 'meteors'],
    bullseye: [ONE, 'bullseye'],
    goldtrain: [ONE, 'goldtrain'],
    bolts: [[1, 10], 'bolts'],
    matches: [[1, 5], 'matches'],
    sector: [ONE, 'sector'],
    pens: [[1, 7, 30], 'pens'],
    aviary: [ONE, 'aviary'],
    lighthouse: [ONE, 'lighthouse'],
    towels: [[5, 50, 300], 'towels'],
    farm: [[100], 'crops'],
    camp: [ONE, 'camp'],
    campers: [[3, 40, 250], 'campers'],
    far: [ONE, 'far'],
    seasons: [[2, 4], (t) => [0, 1, 2, 3].filter((k) => t.feats.n.seasons & (1 << k)).length],
    skate: [[100, 500], 'skated', 'metres'],
    snowmen: [[1, 10, 50], 'snowmen'],
  },
  skill: {
    meal: [[1, 25, 250], (t) => t.meals],
    chain: [[15, 40, 100], 'chain'],
    variety: [ONE, 'twice'],
    nogulp: [ONE, 'nogulp'],
    starving: [[1, 10], 'saved'],
    hungry: [ONE, 'hungry'],
    return: [[1, 10, 50], 'returned'],
    fires: [[1, 10, 50], 'fires'],
    dodge: [[1, 10, 50], 'dodged'],
  },
  department: {
    file: [[1, 3, 5], 'file'],
    lid: [ONE, 'lid'],
    helicopter: [[1, 10, 50], (t) => t.downs],
    cork: [[1, 5, 20], (t) => t.corks],
    stakes: [[1, 10, 50], 'cut'],
    plug: [[1, 10, 40], 'plugs'],
    inspector: [[1, 10, 40], 'inspectors'],
    clean: [ONE, 'clean'],
    offices: [[1, 10], 'offices'],
    closed: [[1, 5], 'closings'],
  },
  changes: {
    mutant: [[4, 10, 18], 'mutant'],
    maxed: [[3], 'maxed'],
    pure: [ONE, 'pure'],
    // Not all of them: a few only fit certain places, and some are never offered without hunger.
    collector: [[10, 25, 40], (t) => t.feats.mutations.length],
  },
  sealed: {
    nightonly: [[250], 'night'],
    vegetarian: [ONE, 'meatless'],
    lights: [[30], 'lamps'],
    peckish: [ONE, 'fast'],
    convoy: [ONE, 'convoy'],
    witness: [ONE, 'witness'],
    buffers: [ONE, 'buffers'],
  },
} satisfies Record<Group, Record<string, Entry>>;

export type PermitId = { [G in Group]: keyof (typeof LIST)[G] }[Group];

export const PERMITS: readonly Permit[] = (Object.entries(LIST) as [Group, Record<string, Entry>][]).flatMap(([group, entries]) =>
  (Object.entries(entries) as [PermitId, Entry][]).map(([id, [steps, have, unit]]) => ({
    id, group, steps,
    have: typeof have === 'function' ? have : (t: Tally) => t.feats.n[have],
    ...(unit ? { unit } : {}),
    ...(id in ASKED ? { asks: ASKED[id as keyof typeof ASKED] } : {}),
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

/** Counts what older versions have left behind: best runs, in every mode. */
export function catchUp(save: Save, dayOf: (time: number) => number): void {
  const { n } = save.feats;
  n.radius = Math.max(n.radius, save.totals.bestRadius);
  n.day = Math.max(n.day, save.totals.bestDay);
  for (const r of Object.values(save.modes).flatMap((m) => m.records)) {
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
