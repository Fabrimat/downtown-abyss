/** Local save data. Anything unreadable falls back to sensible defaults, field by field. */
import { LANGS, type Lang } from './lang/early';
import { CATEGORIES, type Category } from './sim/archetypes';
import { ZOOM } from './sim/lens';
import { LOOKS } from './looks';
import { catchUp, noFeats, parseFeats, parseIssued, type Feats, type Issued } from './permits';
import { dayAt } from './sim/game';
import { SEASONS, type Season } from './sim/seasons';
import type { Shelf } from './shelf';

export const SAVE_KEY = 'downtown-abyss';
export const SAVE_VERSION = 1;
export const MAX_RECORDS = 5;
/** How many finished runs are remembered by their name. */
export const FILED = 40;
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
  /** Empty for the language of the device. Nothing else in here depends on it. */
  lang: Lang | '';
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
  /** A random name for this device. It says nothing about who or where, see docs/saving.md. */
  device: string;
  /** When the settings were last changed. */
  settingsMark: Mark;
  /** The last runs that have been counted. Each counts once. */
  filed: string[];
}

/** Which device wrote something, when, and how often it had done so before. */
export interface Mark {
  device: string;
  at: number;
  n: number;
}

/** A name for a device or a run that nobody else has. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A name for a run. It begins with the time, so that names in order are runs in order. */
export function runId(now = Date.now()): string {
  return `${now.toString(36)}-${newId()}`;
}

export function defaultSave(): Save {
  return {
    version: SAVE_VERSION,
    settings: { sound: 0.8, music: 0.5, ambience: 0.6, haptics: true, shake: true, motion: 'auto', marks: true, charms: false, quality: 'auto', bigText: false, distance: ZOOM.usual, hunger: true, cards: true, season: 'next', city: '', lang: '' },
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
    device: '',
    settingsMark: { device: '', at: 0, n: 0 },
    filed: [],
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
  // Older versions gave no name. One made of what it is stays the same wherever it is read.
  const id = text(r['id'], 40) || `0-${record.score}-${Math.round(record.time * 1000)}`.slice(0, 40);
  return { ...record, id, day: num(r['day'], 1), meals: num(r['meals'], 0), counts, relaxed: bool(r['relaxed'], false), downs: num(r['downs'], 0), corks: num(r['corks'], 0) };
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
    lang: oneOf(s['lang'], ['', ...LANGS], ''),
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
  d.device = text(data['device'], 40);
  const m = obj(data['settingsMark']);
  d.settingsMark = { device: text(m['device'], 40), at: num(m['at'], 0), n: num(m['n'], 0) };
  const { filed } = data;
  d.filed = Array.isArray(filed) ? filed.filter((f): f is string => typeof f === 'string').slice(-FILED) : [];
  return d;
}

export interface RunSummary extends RunRecord {
  /** Missing in runs that were kept by an older version. */
  id?: string;
  day: number;
  meals: number;
  counts: Record<Category, number>;
  /** Played without hunger. */
  relaxed?: boolean;
  /** Missing in runs that were kept by an older version. */
  downs?: number;
  corks?: number;
}

/** Adds a finished run, once. Returns its rank among the records (1 is best) or 0, and the looks it unlocked. */
export function recordRun(save: Save, run: RunSummary): { rank: number; unlocked: string[] } {
  if (run.id) {
    if (save.filed.includes(run.id)) return { rank: 0, unlocked: [] };
    save.filed = [...save.filed, run.id].slice(-FILED);
  }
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

/** The settings as they were last written, to notice a change. */
const written = new WeakMap<Save, string>();
const choices = (save: Save): string => JSON.stringify([save.settings, save.look]);

/** What stood on the shelf when this window last read or wrote it. */
const known = new WeakMap<Save, string | null>();

/** Has another window written since? Then this one knows too little and must not write any more. */
export function overtaken(shelf: Shelf, save: Save): boolean {
  const now = shelf.read(SAVE_KEY);
  return now !== null && now !== known.get(save);
}

export function loadSave(shelf: Shelf): Save {
  const raw = shelf.read(SAVE_KEY);
  const save = parseSave(raw);
  known.set(save, raw);
  save.device ||= newId();
  written.set(save, choices(save));
  return save;
}

export function storeSave(shelf: Shelf, save: Save, now = Date.now()): boolean {
  const as = choices(save);
  if (written.get(save) !== as) {
    written.set(save, as);
    save.settingsMark = { device: save.device, at: now, n: save.settingsMark.n + 1 };
  }
  // The way it is read again. Otherwise a window that only opens writes the same in another order, and looks newer.
  const raw = JSON.stringify(parseSave(JSON.stringify(save)));
  if (!shelf.write(SAVE_KEY, raw)) return false;
  known.set(save, raw);
  return true;
}

/**
 * Does this number stand for another city than the one that a name builds now? Not only smaller ones do: parts of the
 * game can come out in another order than their numbers.
 */
export const elsewhere = (world: number): boolean => world !== WORLD;

/** The number of the city when two saves become one. Whoever has already played in this city is told nothing about another one, and a save that was never played has seen none. */
export function cityOf(x: Save, y: Save): number {
  const seen = [x, y].filter((s) => s.taught || s.totals.runs > 0).map((s) => s.world);
  return seen.length > 0 && seen.every(elsewhere) ? Math.max(...seen) : WORLD;
}
