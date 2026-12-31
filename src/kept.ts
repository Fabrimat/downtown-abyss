/**
 * The run that was left, kept on the device until somebody comes back to it. It stands beside the
 * save, which only holds its summary. The rules are in docs/saving.md.
 */
import { joinLearned } from './guide';
import { FILED, bestRecords, WORLD, atLeast, cityOf, recordRun, type Mark, type RunSummary, type Save, type Totals } from './save';
import type { Shelf } from './shelf';
import { RUN_FORMAT, packTaken, unpackTaken, parseFrozen, type Frozen } from './sim/frozen';
import { CH } from './sim/terrain';
import { MODE_IDS } from './sim/modes';

export const RUN_KEY = 'downtown-abyss run';

/** What the ledger knows about a run and nobody else. */
export interface Books {
  gulps: number;
  crops: number;
  night: number;
  lamps: number;
  bites: number;
  skated: number;
  low: boolean;
  hot: boolean;
  /** When the last bite was, null before the first one. */
  bite: number | null;
  services: string[];
}

export interface Kept extends Mark {
  /** Of the run. It never changes, and no other run has it. */
  id: string;
  city: string;
  run: Frozen;
  books: Books;
  /** What was stamped during the run: permit, step and number of stamps. */
  stamped: [permit: string, step: number, stamps: number][];
}

type Loose = Record<string, unknown>;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const positive = (v: unknown): number => (finite(v) ? Math.max(0, v) : 0);

function parseBooks(v: unknown): Books {
  const b = (typeof v === 'object' && v !== null ? v : {}) as Loose;
  const { gulps, night, bite, services } = b;
  return {
    // If nobody knows any more whether there were gulps, there were some.
    gulps: finite(gulps) ? positive(gulps) : 1,
    crops: positive(b['crops']),
    night: finite(night) ? night : -1,
    lamps: positive(b['lamps']),
    bites: positive(b['bites']),
    skated: positive(b['skated']),
    low: b['low'] === true,
    hot: b['hot'] === true,
    bite: finite(bite) ? bite : null,
    services: Array.isArray(services) ? services.filter((s) => typeof s === 'string') : [],
  };
}

/** World 76 left the town of world 61 as it was closer than 4 km to the start, see tests/same-city.test.ts.
 * Farther out it did not. A run whose hole is there would go on in another city, inside a house perhaps,
 * so it ends like one of an older world; 100 m less, so that the whole chunk around the hole is the same.
 * Chunk bits count objects by their position in a list, so those of distant chunks are discarded. */
function compatible(run: unknown): boolean {
  const { world, x, z } = (run ?? {}) as Partial<Frozen>;
  return world === WORLD || ((WORLD as number) === 76 && world === 61 && finite(x) && finite(z) && Math.hypot(x, z) < 3900);
}

function resume(run: unknown): Frozen | null {
  if (!compatible(run)) return null;
  const version = (run as Frozen).world;
  const f = parseFrozen(run, version);
  if (!f || version === WORLD) return f;
  const taken = packTaken(unpackTaken(f.taken).filter(([x, z]) => Math.hypot(x, z) * CH < 4000));
  return { ...f, world: WORLD, taken };
}

/** Reads a kept run. Null if there is something wrong with it, or if this version builds another city. */
export function parseKept(v: unknown): Kept | null {
  if (typeof v !== 'object' || v === null) return null;
  const { id, device, at, n, city, run, books, stamped } = v as Loose;
  const frozen = resume(run);
  if (!frozen || typeof id !== 'string' || id === '') return null;
  return {
    id: id.slice(0, 40),
    device: typeof device === 'string' ? device.slice(0, 40) : '',
    at: positive(at),
    n: positive(n),
    city: typeof city === 'string' ? city.slice(0, 24) : '',
    run: frozen,
    books: parseBooks(books),
    stamped: Array.isArray(stamped) ? stamped.filter((s): s is [string, number, number] => Array.isArray(s) && typeof s[0] === 'string' && finite(s[1]) && finite(s[2])) : [],
  };
}

export function readKept(shelf: Shelf): Kept | null {
  try {
    return parseKept(JSON.parse(shelf.read(RUN_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** Is there a run, but one from a version that builds or writes it in another way? */
export function foreignRun(shelf: Shelf): boolean {
  try {
    const { run } = JSON.parse(shelf.read(RUN_KEY) ?? '{}') as { run?: { v?: unknown; world?: unknown } };
    return typeof run === 'object' && run !== null && (!compatible(run) || run.v !== RUN_FORMAT);
  } catch {
    return false;
  }
}

/** A run that cannot be written is better not there than old. */
export function writeKept(shelf: Shelf, kept: Kept): boolean {
  if (shelf.write(RUN_KEY, JSON.stringify(kept))) return true;
  shelf.remove(RUN_KEY);
  return false;
}

/** Everything that is kept: the save, and the run in progress if there is one. */
export interface State {
  save: Save;
  kept: Kept | null;
}

/** The run to go on with. The save has to know it as open, or else it has been counted already. */
function current({ save, kept }: State): Kept | null {
  return kept && save.open?.id === kept.id && !save.filed.includes(kept.id) ? kept : null;
}

/** Counts the open run with what it had reached. Nobody can go on with it after that. */
export function fileOpen(save: Save): void {
  if (save.open) recordRun(save, save.open);
  save.open = null;
}

/** What is left of a run after the page was closed: the run itself, or its score in the records. `lost` says that it was the score. */
export function takeUp(state: State): { left: Kept | null; lost: boolean } {
  const left = current(state);
  if (left) return { left, lost: false };
  const lost = state.save.open !== null;
  fileOpen(state.save);
  return { left: null, lost };
}

/** Is the second one newer? The clocks of two devices may differ, but each one can count. */
const newer = (a: Mark, b: Mark): boolean => (a.device === b.device ? b.n > a.n : b.at > a.at);

const best = <K extends string>(a: Record<K, number>, b: Record<K, number>): Record<K, number> => {
  const out = { ...a };
  for (const k in out) out[k] = Math.max(a[k], b[k]);
  return out;
};

const bestTotals = ({ swallowed: ate, ...sums }: Totals, { swallowed: eaten, ...others }: Totals): Totals => ({ ...best(sums, others), swallowed: best(ate, eaten) });

const both = (a: readonly string[], b: readonly string[]): string[] => [...new Set([...a, ...b])];

export interface Joined {
  save: Save;
  /** The runs that can go on, at most two. With one, the save has it open already. */
  runs: { kept: Kept; open: RunSummary }[];
}

/**
 * Makes one state of two, for example from two devices. Records are put together, of every total
 * and permit the better value stays, the newest settings win, and a run that is over on one side
 * is over. Two different runs in progress are for the player to choose from: the one that is
 * picked becomes `save.open`, the other one goes to `recordRun`.
 */
export function join(a: State, b: State): Joined {
  const [x, y] = [a.save, b.save];
  const save = structuredClone(newer(x.settingsMark, y.settingsMark) ? y : x);
  save.device = x.device;
  for (const id of MODE_IDS) {
    const [mine, theirs] = [x.modes[id], y.modes[id]];
    const all = new Map([...mine.records, ...theirs.records].map((r) => [`${r.lowest ?? 'normal'} ${r.score} ${r.time} ${r.radius} ${r.city}`, r]));
    save.modes[id] = atLeast({ records: bestRecords([...all.values()]), totals: bestTotals(mine.totals, theirs.totals) });
  }
  save.totals = bestTotals(x.totals, y.totals);
  save.feats = { n: best(x.feats.n, y.feats.n), areas: both(x.feats.areas, y.feats.areas), mutations: both(x.feats.mutations, y.feats.mutations) };
  // One bit for each season, and for each kind of kitchen.
  save.feats.n.seasons = x.feats.n.seasons | y.feats.n.seasons;
  save.feats.n.kitchens = x.feats.n.kitchens | y.feats.n.kitchens;
  save.permits = { ...x.permits };
  for (const [id, step] of Object.entries(y.permits)) save.permits[id] = Math.max(step, save.permits[id] ?? 0);
  save.taught = x.taught || y.taught;
  save.learned = joinLearned(x.learned, y.learned);
  save.world = cityOf(x, y);
  const over = new Set([...x.filed, ...y.filed]);
  save.open = null;
  const runs: Joined['runs'] = [];
  for (const state of [a, b]) {
    const kept = current(state);
    const { open } = state.save;
    if (!kept || !open || over.has(kept.id)) continue;
    const twin = runs.findIndex((r) => r.kept.id === kept.id);
    if (twin < 0) runs.push({ kept, open });
    else if (newer(runs[twin]!.kept, kept)) runs[twin] = { kept, open };
  }
  // Of other runs only the score is left. Both sides together can know more names than are remembered.
  save.filed = [];
  for (const { open } of [x, y]) {
    if (!open || runs.some((r) => r.kept.id === open.id) || over.has(open.id ?? '')) continue;
    recordRun(save, open);
    if (open.id) over.add(open.id);
  }
  save.filed = [...over].sort().slice(-FILED);
  if (runs.length === 1) save.open = runs[0]!.open;
  return { save, runs };
}
