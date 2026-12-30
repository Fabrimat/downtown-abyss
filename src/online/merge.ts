/**
 * Makes one progress of two. `join` in kept.ts takes the larger number of each side, because nobody
 * can tell there how much both have in common. Here that is known: `was` is what this device had
 * when the account last heard from it. So only what has been earned since is added.
 */
import type { RunSummary, RunRecord, Save, Settings, Totals } from '../save';
import { FILED, MAX_RECORDS, atLeast, cityOf, parseSave } from '../save';
import { dump, openMuseum, parseMuseum, type Memory, type Museum } from '../museum';
import type { Feat } from '../permits';
import { CATEGORIES } from '../sim/archetypes';
import { MODE_IDS } from '../sim/modes';

/**
 * Goes up when there is something new in `told` that an older version would lose. The service then
 * keeps older games from writing over it. A test notices when it was forgotten.
 */
export const FORMAT = 1;

export interface Progress {
  save: Save;
  museum: Museum;
}

/** Feats that add up. Of the others the best one counts, or which ones there were. */
export const ADDED: ReadonlySet<Feat> = new Set<Feat>(['boats', 'dodged', 'saved', 'returned', 'cut', 'plugs', 'campers', 'inspectors', 'fires', 'snowmen', 'cranes', 'towels', 'catch', 'dams', 'wheels', 'launches', 'malls', 'meteors', 'bolts', 'offices', 'closings', 'matches', 'pens']);
const BITS: ReadonlySet<Feat> = new Set<Feat>(['seasons', 'kitchens']);

/** Settings that belong to the screen, the speaker or the hand on this device, and not to the player. They go nowhere. */
export const OF_DEVICE = ['sound', 'music', 'ambience', 'quality', 'rich', 'corners', 'glow', 'mirror', 'rain', 'pictures', 'meter', 'fullscreen', 'text', 'distance', 'reach'] as const satisfies readonly (keyof Settings)[];

export type Told = Record<string, unknown>;

/** What the account is told. The run in progress goes beside it. */
export function tell({ save, museum }: Progress): Told {
  const except = (o: object, keys: readonly string[]): Told => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  return { ...except(save, ['device', 'settingsMark', 'open']), filed: [...save.filed].sort(), settings: except(save.settings, OF_DEVICE), museum: dump(museum) };
}

/** Reads it as carefully as the storage of the browser. */
export function read(told: Told): Progress {
  const save = parseSave(JSON.stringify(told));
  return { save, museum: parseMuseum(told['museum'], save) ?? openMuseum(save) };
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, inner]) => [k, sorted(inner)])) : v;

/** Do both hold the same, in whatever order? */
export const equal = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
export const alike = (a: Progress, b: Progress): boolean => equal(tell(read(tell(a))), tell(read(tell(b))));

/** Is there anything in it that somebody could miss? */
export const played = ({ save, museum }: Progress): boolean => save.totals.runs > 0 || save.open !== null || Object.keys(museum.kinds).length > 0;

const name = (r: RunRecord): string => `${r.score} ${r.time} ${r.radius} ${r.city}`;
const records = (s: Save): string[] => MODE_IDS.flatMap((id) => s.modes[id].records.map(name));

/** Do both come from the same runs, for example because one was taken along as a file? */
export function related(a: Save, b: Save): boolean {
  const known = new Set([...a.filed, ...records(a)]);
  return [...b.filed, ...records(b)].some((n) => known.has(n));
}

/** How numbers of this device, of the account, and of this device back then become one. */
type Rule = (mine: number, theirs: number, was: number) => number;
/** With nothing new on the other side it is exactly what is here: parts of numbers do not always add up. */
const grown: Rule = (mine, theirs, was) => (theirs === was ? Math.max(mine, was) : theirs + Math.max(0, mine - was));
/** What has not become better here since then has been counted, or somebody has deleted it on another device. */
const better: Rule = (mine, theirs, was) => (mine > was ? Math.max(mine, theirs) : theirs);
/** The same for what can be taken back here, to be explained again. */
const known: Rule = (mine, theirs, was) => (mine < was ? mine : better(mine, theirs, was));
const bits: Rule = (mine, theirs, was) => theirs | (mine & ~was);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function totals(mine: Totals, theirs: Totals, was: Totals | undefined, sum: Rule): Totals {
  const out = structuredClone(theirs);
  for (const k of ['runs', 'time', 'meals', 'downs', 'corks'] as const) out[k] = sum(mine[k], theirs[k], was?.[k] ?? 0);
  for (const k of ['bestRadius', 'bestDay'] as const) out[k] = better(mine[k], theirs[k], was?.[k] ?? 0);
  for (const c of CATEGORIES) out.swallowed[c] = sum(mine.swallowed[c], theirs.swallowed[c], was?.swallowed[c] ?? 0);
  return out;
}

/** Takes a run away that has been counted on both sides. */
function without(t: Totals, run: RunSummary): void {
  t.runs = Math.max(0, t.runs - 1);
  for (const k of ['time', 'meals', 'downs', 'corks'] as const) t[k] = Math.max(0, t[k] - (run[k] ?? 0));
  for (const c of CATEGORIES) t.swallowed[c] = Math.max(0, t.swallowed[c] - run.counts[c]);
}

function kinds(mine: Museum['kinds'], theirs: Museum['kinds'], was: Museum['kinds'] | undefined, sum: Rule): Museum['kinds'] {
  const out: Record<string, Memory> = structuredClone(theirs);
  for (const [key, m] of Object.entries(mine)) {
    const [t, w] = [theirs[key], was?.[key]];
    const n = sum(m.n, t?.n ?? 0, w?.n ?? 0);
    // Deleted on another device, and nothing came since.
    if (n === 0) continue;
    // The first one is the earlier one. Those from before there was a museum have no day.
    const first = t && (!m.day || (t.day && t.day <= m.day)) ? t : m;
    out[key] = { n, day: first.day, city: first.city, fresh: m.fresh && (t?.fresh ?? true) };
  }
  return out;
}

export interface Way {
  /** What this device had when the account last heard from it. Null when it never has. */
  was: Progress | null;
  /** Runs that have ended here lately. */
  ended?: readonly RunSummary[];
}

/** The progress of this device together with that of the account. The run in progress is not in it. */
export function together(mine: Progress, theirs: Progress, { was, ended = [] }: Way): Progress {
  const [x, y, w] = [mine.save, theirs.save, was?.save];
  // Without a common past the sum is right, unless one is a copy of the other.
  const sum = was || !related(x, y) ? grown : better;
  const save = structuredClone(y);

  /** Counted here, and over there as well: it went on in two places. */
  const twice = w ? ended.filter((r) => r.id && y.filed.includes(r.id) && x.filed.includes(r.id) && !w.filed.includes(r.id)) : [];
  const spare = new Set(twice.map((r) => name({ ...r, score: Math.round(r.score) })));
  for (const id of MODE_IDS) {
    const [m, t, before] = [x.modes[id], y.modes[id], w?.modes[id]];
    const old = new Set([...(before?.records ?? []).map(name), ...spare]);
    const all = new Map([...t.records, ...m.records.filter((r) => !old.has(name(r)))].map((r) => [name(r), r]));
    save.modes[id] = { records: [...all.values()].sort((a, b) => b.score - a.score).slice(0, MAX_RECORDS), totals: totals(m.totals, t.totals, before?.totals, sum) };
    for (const r of twice) if (r.mode === id) without(save.modes[id].totals, r);
    atLeast(save.modes[id]);
  }
  save.totals = totals(x.totals, y.totals, w?.totals, sum);
  for (const r of twice) without(save.totals, r);

  for (const k of Object.keys(save.feats.n) as Feat[]) save.feats.n[k] = (BITS.has(k) ? bits : ADDED.has(k) ? sum : better)(x.feats.n[k], y.feats.n[k], w?.feats.n[k] ?? 0);
  for (const k of ['areas', 'mutations'] as const) save.feats[k] = [...new Set([...y.feats[k], ...x.feats[k].filter((a) => !w?.feats[k].includes(a))])];
  for (const [id, step] of Object.entries(x.permits)) {
    const best = better(step, y.permits[id] ?? 0, w?.permits[id] ?? 0);
    if (best > 0) save.permits[id] = best;
  }

  // What was changed here since then is meant. The first time the account knows better.
  const settled = !!w || !played(theirs);
  const changed = <T>(m: T, t: T, before: T | undefined): T => (settled && !same(m, before) ? m : t);
  const settings = { ...y.settings } as Record<string, unknown>;
  for (const [k, v] of Object.entries(x.settings)) settings[k] = (OF_DEVICE as readonly string[]).includes(k) ? v : changed<unknown>(v, settings[k], w?.settings[k as keyof Settings]);
  save.settings = settings as unknown as Settings;
  save.look = changed(x.look, y.look, w?.look);
  save.season = changed(x.season, y.season, w?.season);
  // Learned here since then, or to be explained again.
  save.taught = w ? changed(x.taught, y.taught, w.taught) : x.taught || y.taught;
  save.learned = Object.fromEntries(
    [...new Set([...Object.keys(x.learned), ...Object.keys(y.learned)])]
      .map((id): [string, number] => [id, known(x.learned[id] ?? 0, y.learned[id] ?? 0, w?.learned[id] ?? 0)])
      .filter(([, n]) => n > 0),
  );
  save.world = cityOf(x, y);
  // Its name begins with the year and the month, so the last one is the latest. Nobody is told twice.
  save.feast = x.feast > y.feast ? x.feast : y.feast;
  // The names begin with the time, so the last ones are the latest.
  save.filed = [...new Set([...x.filed, ...y.filed])].sort().slice(-FILED);
  save.open = null;
  save.device = x.device;
  save.settingsMark = x.settingsMark;

  const [m, t] = [mine.museum, theirs.museum];
  const museum: Museum = { opened: played(theirs) && t.opened < m.opened ? t.opened : m.opened, late: t.late || (!was && m.late), kinds: kinds(m.kinds, t.kinds, was?.museum.kinds, sum) };
  return { save, museum };
}
