/** Local save data. Anything unreadable falls back to sensible defaults, field by field. */
import { CATEGORIES, type Category } from './sim/archetypes';
import { ZOOM } from './sim/lens';
import { LOOKS } from './looks';
import { catchUp, noFeats, parseFeats, parseIssued, type Feats, type Issued } from './permits';
import { dayAt } from './sim/game';
import { SEASONS, type Season } from './sim/seasons';

export const SAVE_KEY = 'downtown-abyss';
export const SAVE_VERSION = 1;
export const MAX_RECORDS = 5;
/** Goes up when the same city name starts to build a different city. */
export const WORLD = 5;

export interface Settings {
  sound: number;
  music: number;
  /** The city around: traffic, wind, water, birds. */
  ambience: number;
  haptics: boolean;
  shake: boolean;
  /** Follow the system preference, or force it. */
  motion: 'auto' | 'reduced' | 'full';
  marks: boolean;
  /** Ornaments on the rim for the mutations that are worn. */
  charms: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  bigText: boolean;
  /** Distance of the camera, see ZOOM. */
  distance: number;
  /** Off means a relaxed run: no hunger and no end. */
  hunger: boolean;
  /** Off means a run without mutations: no cards at a new level. */
  cards: boolean;
  /** Season of the next run: the one after the last, or always the same. */
  season: 'next' | Season;
  city: string;
}

export interface RunRecord {
  score: number;
  time: number;
  radius: number;
  city: string;
  /** The world the city stood in, see WORLD. */
  world: number;
}

export interface Totals {
  runs: number;
  time: number;
  meals: number;
  bestRadius: number;
  bestDay: number;
  /** Helicopters dragged down, and times Operation Cork was beaten. */
  downs: number;
  corks: number;
  swallowed: Record<Category, number>;
}

export interface Save {
  version: number;
  settings: Settings;
  records: RunRecord[];
  /** Runs without hunger have a list of their own. */
  relaxed: RunRecord[];
  totals: Totals;
  /** The run in progress when the page was last hidden. It counts if nobody comes back to it. */
  open: RunSummary | null;
  look: string;
  /** Steps of the permits that are stamped, and what counts towards the others. */
  permits: Issued;
  feats: Feats;
  /** Season in which the last run ended. Empty before the first one. */
  season: Season | '';
  /** Has the player seen the controls hint? */
  taught: boolean;
  /** The last world the player has started a run in. */
  world: number;
}

export function defaultSave(): Save {
  return {
    version: SAVE_VERSION,
    settings: { sound: 0.8, music: 0.5, ambience: 0.6, haptics: true, shake: true, motion: 'auto', marks: true, charms: false, quality: 'auto', bigText: false, distance: ZOOM.usual, hunger: true, cards: true, season: 'next', city: '' },
    records: [],
    relaxed: [],
    totals: { runs: 0, time: 0, meals: 0, bestRadius: 0, bestDay: 0, downs: 0, corks: 0, swallowed: { street: 0, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 } },
    open: null,
    look: LOOKS[0]!.id,
    permits: {},
    feats: noFeats(),
    season: '',
    taught: false,
    world: WORLD,
  };
}

type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Loose) : {});
const num = (v: unknown, fallback: number, lo = 0, hi = Number.MAX_SAFE_INTEGER): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

function parseRecords(v: unknown): RunRecord[] {
  if (!Array.isArray(v)) return [];
  return v
    .map(obj)
    .map((r) => ({ score: Math.round(num(r['score'], 0)), time: num(r['time'], 0), radius: num(r['radius'], 0), city: text(r['city'], 24), world: num(r['world'], 1) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
}

function parseOpen(v: unknown): RunSummary | null {
  const r = obj(v);
  const [record] = parseRecords([r]);
  if (!record) return null;
  const c = obj(r['counts']);
  const counts = Object.fromEntries(CATEGORIES.map((k) => [k, num(c[k], 0)])) as Record<Category, number>;
  return { ...record, day: num(r['day'], 1), meals: num(r['meals'], 0), counts, relaxed: bool(r['relaxed'], false), downs: num(r['downs'], 0), corks: num(r['corks'], 0) };
}

export function parseSave(raw: string | null): Save {
  const d = defaultSave();
  if (!raw) return d;
  let data: Loose;
  try {
    data = obj(JSON.parse(raw));
  } catch {
    return d;
  }
  const s = obj(data['settings']);
  const t = obj(data['totals']);
  const w = obj(t['swallowed']);
  d.settings = {
    sound: num(s['sound'], d.settings.sound, 0, 1),
    music: num(s['music'], d.settings.music, 0, 1),
    // Used to be part of the effects: whoever had silenced those does not want to hear the city now.
    ambience: num(s['ambience'], s['sound'] === 0 ? 0 : d.settings.ambience, 0, 1),
    haptics: bool(s['haptics'], d.settings.haptics),
    shake: bool(s['shake'], d.settings.shake),
    motion: oneOf(s['motion'], ['auto', 'reduced', 'full'], 'auto'),
    marks: bool(s['marks'], d.settings.marks),
    charms: bool(s['charms'], d.settings.charms),
    quality: oneOf(s['quality'], ['auto', 'low', 'medium', 'high', 'ultra'], 'auto'),
    bigText: bool(s['bigText'], d.settings.bigText),
    distance: num(s['distance'], d.settings.distance, ZOOM.min, ZOOM.max),
    hunger: bool(s['hunger'], d.settings.hunger),
    cards: bool(s['cards'], d.settings.cards),
    season: oneOf(s['season'], ['next', ...SEASONS], 'next'),
    city: text(s['city'], 24),
  };
  d.records = parseRecords(data['records']);
  d.relaxed = parseRecords(data['relaxed']);
  d.totals.runs = num(t['runs'], 0);
  d.totals.time = num(t['time'], 0);
  d.totals.meals = num(t['meals'], 0);
  d.totals.bestRadius = num(t['bestRadius'], 0);
  d.totals.bestDay = num(t['bestDay'], 0);
  d.totals.downs = num(t['downs'], 0);
  d.totals.corks = num(t['corks'], 0);
  for (const c of CATEGORIES) d.totals.swallowed[c] = num(w[c], 0);
  d.open = parseOpen(data['open']);
  d.permits = parseIssued(data['permits']);
  d.feats = parseFeats(data['feats']);
  catchUp(d, dayAt);
  d.look = oneOf(
    data['look'],
    LOOKS.filter((l) => l.unlocked(d)).map((l) => l.id),
    LOOKS[0]!.id,
  );
  d.season = oneOf(data['season'], ['', ...SEASONS], '');
  d.taught = bool(data['taught'], false);
  // Somebody who never played has nothing to be told.
  d.world = d.taught || d.totals.runs > 0 ? num(data['world'], 1) : WORLD;
  return d;
}

export interface RunSummary extends RunRecord {
  day: number;
  meals: number;
  counts: Record<Category, number>;
  /** Played without hunger. */
  relaxed?: boolean;
  /** Missing in runs that were kept by an older version. */
  downs?: number;
  corks?: number;
}

/** Adds a finished run. Returns its rank among the records (1 is best) or 0, and the looks it unlocked. */
export function recordRun(save: Save, run: RunSummary): { rank: number; unlocked: string[] } {
  const before = new Set(LOOKS.filter((l) => l.unlocked(save)).map((l) => l.id));
  const t = save.totals;
  t.runs++;
  t.time += run.time;
  t.meals += run.meals;
  t.downs += run.downs ?? 0;
  t.corks += run.corks ?? 0;
  // Without hunger, size and days are only a matter of patience.
  if (!run.relaxed) {
    t.bestRadius = Math.max(t.bestRadius, run.radius);
    t.bestDay = Math.max(t.bestDay, run.day);
  }
  for (const c of CATEGORIES) t.swallowed[c] += run.counts[c];
  let rank = 0;
  if (run.score > 0) {
    const entry: RunRecord = { score: run.score, time: run.time, radius: run.radius, city: run.city, world: run.world };
    const list = run.relaxed ? save.relaxed : save.records;
    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    list.length = Math.min(list.length, MAX_RECORDS);
    rank = list.indexOf(entry) + 1;
  }
  catchUp(save, dayAt);
  return { rank, unlocked: LOOKS.filter((l) => l.unlocked(save) && !before.has(l.id)).map((l) => l.id) };
}

/** Storage can be missing or full, for example in private windows. The game goes on. */
export function loadSave(): Save {
  try {
    return parseSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return defaultSave();
  }
}

export function storeSave(save: Save): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
