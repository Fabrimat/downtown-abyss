import { difficulty, type Difficulty } from './sim/difficulty';
/** Local save data. Anything unreadable falls back to sensible defaults, field by field. */
import { USUAL_KEYS, parseKeys, type Keys } from './keys';
import { parseLearned, veteran, type Learned } from './guide';
import { LANGS, type Lang } from './lang/early';
import { SYSTEMS, type System } from './measures';
import { EXTRAS, LIMITS } from './render/extras';
import { CATEGORIES, type Category } from './sim/archetypes';
import { ZOOM } from './sim/lens';
import { LOOKS } from './looks';
import { catchUp, noFeats, parseFeats, parseIssued, type Feats, type Issued } from './permits';
import { dayAt } from './sim/game';
import { MODE_IDS, RULES, formerMode, isMode, type ModeId } from './sim/modes';
import { SEASONS, type Season } from './sim/seasons';
import type { Shelf } from './shelf';

export const SAVE_KEY = 'downtown-abyss';
export const SAVE_VERSION = 1;
export const MAX_RECORDS = 5;
/** How many names of cities are remembered. */
export const CITIES = 4;
/** How many finished runs are remembered by their name. */
export const FILED = 40;
/**
 * Goes up when the same city name starts to build a different city, or to a number that none had
 * before. 16: small car parks. 17: restaurants, camp sites, public buildings and villages of their
 * own kind take blocks that held something else before, and their yards have ways in from the road.
 * 18: places that a city has only one of, or a few far apart: a dam with a gorge between a road and a
 * lake, an amusement park, and a launch site. 22: container terminals and car ferries in the harbours.
 * 23: a large shopping centre. 27: stops beside cycle paths, and boxes for cyclists at lights.
 * 41: every yard that vehicles stand in has a way in from the road. 43: goods trains, with a yard of
 * their own at a terminal. The car parks came out after all of these.
 * 19: a stadium. 26: other sports in it. 56: all of these in one city, and the real cities.
 * 57: three kinds of power stations, full prisons, and one castle in a walled village. Brown signs on
 * the roads that lead to rare places. The Department has three branch offices and its headquarters in
 * every city. 58: ways into the harbour from the road, with gates and barriers, places for lorries on
 * the piers, in the terminals and in the yards, and a container ship that is one thing, not five.
 * 59: cycle routes of their own between the districts, boxes for cyclists only where a path or a lane
 * leads into them, and platforms beside the track where trams stop.
 * 60: a zoo, the odd things that a town is proud of, and three more sports. The scooters in front of a pizzeria
 * are longer, and take other room, and all browsers build the same city.
 * 63: four more of those odd things: a pan, a garden gnome, a house on its roof and the smallest museum.
 * 74: motorways and expressways with junctions, state roads from town to town, and narrower provincial ones.
 * 74: streets in old towns where the tram shares its lane with the cars and the bicycles, and
 * streets that belong to the bicycles.
 * 63: the hedges and trees between fields stop before whatever crosses them, and before water.
 * 64: marks on the street no longer lie over each other, and the red of a cycle street goes on over a bent crossing.
 * 75: the preview of the evening of 31 December: Messina with its trams, trains, buses and shops,
 * crossings and snow, the cycle street, hedges and the lid.
 * 76: the Department also has offices in distant towns.
 * 77: the preview of the evening of 1 January.
 */
export const WORLD = 77;

export const TEXT_SIZES = [1, 1.25, 1.5, 2] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export interface Settings {
  difficulty: Difficulty;
  sound: number;
  music: number;
  /** The city around: traffic, wind, water, birds. */
  ambience: number;
  haptics: boolean;
  shake: boolean;
  /** Follow the system preference, or force it. */
  motion: 'auto' | 'reduced' | 'full';
  /** The colours of the interface. The city has its own light. */
  theme: 'auto' | 'light' | 'dark';
  /** Stronger colours and outlines. */
  contrast: 'auto' | 'usual' | 'more';
  /** Which key does what, see keys.ts. */
  keys: Keys;
  /** A direction stays until it is changed, so that nothing has to be held. */
  stays: boolean;
  /** Way of the thumb for full speed. With less, a small movement is enough. */
  reach: number;
  /** The gulp button stands on the left. */
  leftHand: boolean;
  /** Of the whole run. 1 is the usual one. */
  speed: number;
  /** The same sound for both ears. */
  mono: boolean;
  /** What is heard is also shown, see ui/heard.ts. */
  signs: boolean;
  marks: boolean;
  /** The camera steps back for a landmark, see lens.ts. */
  sights: boolean;
  /** Ornaments on the rim for the mutations that are worn. */
  charms: boolean;
  /** Fill the screen by itself when a run starts, where the browser can do that. */
  fullscreen: boolean;
  /** The better light and materials, see lustre.ts. Only for High and Ultra chosen by hand. */
  rich: boolean;
  /** Single effects of it, and the most pictures per second in any light, see extras.ts. */
  corners: boolean;
  glow: boolean;
  mirror: boolean;
  rain: boolean;
  pictures: (typeof LIMITS)[number];
  /** Shows how long pictures take. */
  meter: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  /** Size of all texts, 1 is the usual one. */
  text: TextSize;
  /** Distance of the camera, see ZOOM. */
  distance: number;
  /** Of the next run. The one in progress keeps its own. */
  mode: ModeId;
  /** Off means a run without mutations: no cards at a new level. */
  cards: boolean;
  /** Season of the next run: the one after the last, or always the same. */
  season: 'next' | Season;
  city: string;
  /** Names used last, the latest first. */
  cities: string[];
  /** Empty for the language of the device. Nothing else in here depends on it. */
  lang: Lang | '';
  /** What lengths are shown in. Everything that is kept is in metres. */
  units: System;
}

export interface RunRecord {
  /** Absent in older saves and for normal runs. */
  lowest?: Difficulty;
  score: number;
  time: number;
  radius: number;
  city: string;
  /** The world the city stood in, see WORLD. */
  world: number;
  /** The Department was closed, and that was all. */
  completed?: true;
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

/** What belongs to one mode. */
export interface Results {
  records: RunRecord[];
  totals: Totals;
}

export interface Save {
  version: number;
  settings: Settings;
  modes: Record<ModeId, Results>;
  /** The totals from before there were modes have been divided among them, see `divide`. */
  divided: true;
  /** Of all modes together, for permits and looks. Size and days only count with hunger: `together` in modes.ts is what can be shown. */
  totals: Totals;
  /** The run in progress when the page was last hidden. It counts if nobody comes back to it. */
  open: RunSummary | null;
  look: string;
  /** Steps of the permits that are stamped, and what counts towards the others. */
  permits: Issued;
  feats: Feats;
  /** Season in which the last run ended. Empty before the first one. */
  season: Season | '';
  /** The last event of the year that a slip has told about, like 2027-04. Empty before the first one. */
  feast: string;
  /** Has the player seen the controls hint? */
  taught: boolean;
  /** What the tutorial has explained so far, see guide.ts. */
  learned: Learned;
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

const noTotals = (): Totals => ({ runs: 0, time: 0, meals: 0, bestRadius: 0, bestDay: 0, downs: 0, corks: 0, swallowed: { street: 0, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 } });

const perMode = (results: (id: ModeId) => Results): Record<ModeId, Results> => Object.fromEntries(MODE_IDS.map((id) => [id, results(id)])) as Record<ModeId, Results>;

export function defaultSave(): Save {
  return {
    version: SAVE_VERSION,
    settings: { difficulty: 'normal', sound: 0.8, music: 0.5, ambience: 0.6, haptics: true, shake: true, motion: 'auto', theme: 'auto', contrast: 'auto', keys: { ...USUAL_KEYS }, stays: false, reach: 1, leftHand: false, speed: 1, mono: false, signs: false, marks: true, sights: true, charms: false, rich: false, ...EXTRAS, meter: false, fullscreen: false, quality: 'auto', text: 1, distance: ZOOM.usual, mode: MODE_IDS[0], cards: true, season: 'next', city: '', cities: [], lang: '', units: SYSTEMS[0] },
    modes: perMode(() => ({ records: [], totals: noTotals() })),
    divided: true,
    totals: noTotals(),
    open: null,
    look: LOOKS[0]!.id,
    permits: {},
    feats: noFeats(),
    season: '',
    feast: '',
    taught: false,
    learned: {},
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

export function bestRecords(records: RunRecord[]): RunRecord[] {
  const count = new Map<Difficulty, number>();
  return records.sort((a, b) => b.score - a.score).filter(r => {
    const level = r.lowest ?? 'normal';
    const n = (count.get(level) ?? 0) + 1;
    count.set(level, n);
    return n <= MAX_RECORDS;
  });
}

function parseRecords(v: unknown): RunRecord[] {
  if (!Array.isArray(v)) return [];
  return bestRecords(v
    .map(obj)
    .map((r) => ({ ...(difficulty(r['lowest']) !== 'normal' && { lowest: difficulty(r['lowest']) }), score: Math.round(num(r['score'], 0)), time: num(r['time'], 0), radius: num(r['radius'], 0), city: text(r['city'], 24), world: num(r['world'], 1), ...(r['completed'] === true && { completed: true as const }) }))
    .filter((r) => r.score > 0));
}

function parseTotals(v: unknown): Totals {
  const t = obj(v);
  const w = obj(t['swallowed']);
  const out = noTotals();
  for (const k of ['runs', 'time', 'meals', 'bestRadius', 'bestDay', 'downs', 'corks'] as const) out[k] = num(t[k], 0);
  for (const c of CATEGORIES) out.swallowed[c] = num(w[c], 0);
  return out;
}

/** Raises the sums of a mode to what its own list proves. */
export function atLeast({ records, totals }: Results): Results {
  totals.runs = Math.max(totals.runs, records.length);
  totals.time = Math.max(totals.time, timeOf(records));
  totals.bestRadius = Math.max(totals.bestRadius, ...records.map((r) => r.radius));
  return { records, totals };
}

/** Seconds that a run with hunger lasts at most when it has eaten nothing, also where there is no food. Such runs are in no list. */
export const BITELESS = 100;

const timeOf = (records: readonly RunRecord[]): number => records.reduce((sum, r) => sum + r.time, 0);

/**
 * Before there were modes, runs without hunger only had their own list of records, and the totals
 * were one sum. The first version with modes gave all of that sum to the normal mode, and can have
 * been played since. This puts it right, once: `divided` says that it has been done.
 *
 * - If only one mode has runs, everything is its own.
 * - A list that is not full has never been cut: it holds every run with points. So all other runs
 *   and their time belong to the other mode.
 * - What was eaten in which mode nobody knows then. It is only in the sum, see `split` in modes.ts.
 *
 * The sum itself stays as it is: permits and looks are counted from it.
 */
function divide({ hungry, sated }: Record<ModeId, Results>, sum: Totals): void {
  if (sated.records.length === 0) return;
  const [was, own] = [hungry.totals, sated.totals];
  const whole = (of: Results): boolean => of.records.length < MAX_RECORDS;
  // Without hunger the list proves more than was counted. Sums of the same numbers in another order can differ a little.
  const short = own.runs < sated.records.length || own.time < timeOf(sated.records) - 1 || own.bestRadius < Math.max(...sated.records.map((r) => r.radius)) - 0.001;
  // With hunger more was counted than its runs can have been.
  const others = was.runs - hungry.records.length;
  const over = whole(hungry) && was.time - timeOf(hungry.records) > Math.max(0, others) * BITELESS + 1;
  if (hungry.records.length === 0) {
    if (!short && !over && was.meals === 0 && CATEGORIES.every((c) => was.swallowed[c] === 0)) return;
    for (const k of ['runs', 'time', 'meals', 'downs', 'corks'] as const) own[k] += was[k];
    for (const c of CATEGORIES) own.swallowed[c] += was.swallowed[c];
    hungry.totals = noTotals();
    return;
  }
  if (!short && !over) return;
  // Its size and days were always counted with hunger only.
  hungry.totals = { ...noTotals(), bestRadius: was.bestRadius, bestDay: was.bestDay };
  atLeast(hungry);
  atLeast(sated);
  const rest = (to: Totals, from: Totals): void => {
    to.runs = Math.max(to.runs, sum.runs - from.runs);
    to.time = Math.max(to.time, sum.time - from.time);
  };
  if (whole(hungry)) rest(sated.totals, hungry.totals);
  else if (whole(sated)) rest(hungry.totals, sated.totals);
}

function parseModes(data: Loose, sum: Totals): Record<ModeId, Results> {
  const from = data['modes'] === undefined ? { hungry: { records: data['records'], totals: data['totals'] }, sated: { records: data['relaxed'] } } : obj(data['modes']);
  const modes = perMode((id) => {
    const m = obj((from as Loose)[id]);
    return { records: parseRecords(m['records']), totals: parseTotals(m['totals']) };
  });
  if (data['divided'] !== true) divide(modes, sum);
  for (const id of MODE_IDS) atLeast(modes[id]);
  return modes;
}

function parseOpen(v: unknown): RunSummary | null {
  const r = obj(v);
  const [record] = parseRecords([r]);
  // A run in a mode of a later version belongs into no list of this one.
  if (!record || (r['mode'] !== undefined && !isMode(r['mode']))) return null;
  const c = obj(r['counts']);
  const counts = Object.fromEntries(CATEGORIES.map((k) => [k, num(c[k], 0)])) as Record<Category, number>;
  // Older versions gave no name. One made of what it is stays the same wherever it is read.
  const id = text(r['id'], 40) || `0-${record.score}-${Math.round(record.time * 1000)}`.slice(0, 40);
  return { ...record, id, day: num(r['day'], 1), meals: num(r['meals'], 0), counts, mode: isMode(r['mode']) ? r['mode'] : formerMode(r['relaxed']), downs: num(r['downs'], 0), corks: num(r['corks'], 0) };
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
  d.settings = {
    difficulty: difficulty(s['difficulty']),
    sound: num(s['sound'], d.settings.sound, 0, 1),
    music: num(s['music'], d.settings.music, 0, 1),
    // Used to be part of the effects: whoever had silenced those does not want to hear the city now.
    ambience: num(s['ambience'], s['sound'] === 0 ? 0 : d.settings.ambience, 0, 1),
    haptics: bool(s['haptics'], d.settings.haptics),
    shake: bool(s['shake'], d.settings.shake),
    motion: oneOf(s['motion'], ['auto', 'reduced', 'full'], 'auto'),
    theme: oneOf(s['theme'], ['auto', 'light', 'dark'], 'auto'),
    contrast: oneOf(s['contrast'], ['auto', 'usual', 'more'], 'auto'),
    keys: parseKeys(obj(s['keys'])),
    stays: bool(s['stays'], d.settings.stays),
    reach: num(s['reach'], d.settings.reach, 0.4, 1.6),
    leftHand: bool(s['leftHand'], d.settings.leftHand),
    speed: num(s['speed'], d.settings.speed, 0.5, 1),
    mono: bool(s['mono'], d.settings.mono),
    signs: bool(s['signs'], d.settings.signs),
    marks: bool(s['marks'], d.settings.marks),
    sights: bool(s['sights'], d.settings.sights),
    charms: bool(s['charms'], d.settings.charms),
    fullscreen: bool(s['fullscreen'], d.settings.fullscreen),
    rich: bool(s['rich'], d.settings.rich),
    corners: bool(s['corners'], d.settings.corners),
    glow: bool(s['glow'], d.settings.glow),
    mirror: bool(s['mirror'], d.settings.mirror),
    rain: bool(s['rain'], d.settings.rain),
    pictures: LIMITS.find((n) => n === s['pictures']) ?? d.settings.pictures,
    meter: bool(s['meter'], d.settings.meter),
    quality: oneOf(s['quality'], ['auto', 'low', 'medium', 'high', 'ultra'], 'auto'),
    // Larger text used to be a switch.
    text: TEXT_SIZES.find((n) => n === s['text']) ?? (s['bigText'] === true ? 1.25 : d.settings.text),
    distance: num(s['distance'], d.settings.distance, ZOOM.min, ZOOM.max),
    // Hunger used to be a switch.
    mode: isMode(s['mode']) ? s['mode'] : formerMode(s['hunger'] === false),
    cards: bool(s['cards'], d.settings.cards),
    season: oneOf(s['season'], ['next', ...SEASONS], 'next'),
    city: text(s['city'], 24),
    cities: Array.isArray(s['cities']) ? [...new Set(s['cities'].map((c) => text(c, 24)))].filter((c) => c !== '').slice(0, CITIES) : [],
    lang: oneOf(s['lang'], ['', ...LANGS], ''),
    units: oneOf(s['units'], SYSTEMS, SYSTEMS[0]),
  };
  d.totals = parseTotals(data['totals']);
  d.modes = parseModes(data, d.totals);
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
  d.feast = text(data['feast'], 10);
  d.taught = bool(data['taught'], false);
  // Whoever has played before there was a tutorial does not need one.
  d.learned = data['learned'] === undefined && (d.taught || d.totals.runs > 0) ? veteran() : parseLearned(data['learned']);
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
  mode: ModeId;
  /** Missing in runs that were kept by an older version. */
  downs?: number;
  corks?: number;
}

function addRun(t: Totals, run: RunSummary): void {
  t.runs++;
  t.time += run.time;
  t.meals += run.meals;
  t.downs += run.downs ?? 0;
  t.corks += run.corks ?? 0;
  for (const c of CATEGORIES) t.swallowed[c] += run.counts[c];
}

function widen(t: Totals, run: RunSummary): void {
  t.bestRadius = Math.max(t.bestRadius, run.radius);
  t.bestDay = Math.max(t.bestDay, run.day);
}

/** Adds a finished run, once. Returns its rank among the records of its mode (1 is best) or 0, and the looks it unlocked. */
export function recordRun(save: Save, run: RunSummary): { rank: number; unlocked: string[] } {
  if (run.id) {
    if (save.filed.includes(run.id)) return { rank: 0, unlocked: [] };
    save.filed = [...save.filed, run.id].slice(-FILED);
  }
  const before = new Set(LOOKS.filter((l) => l.unlocked(save)).map((l) => l.id));
  const own = save.modes[run.mode];
  addRun(own.totals, run);
  widen(own.totals, run);
  addRun(save.totals, run);
  // Without hunger, size and days are only a matter of patience.
  if (RULES[run.mode].hunger) widen(save.totals, run);
  let rank = 0;
  if (run.score > 0) {
    const entry: RunRecord = { ...(run.lowest && run.lowest !== 'normal' && { lowest: run.lowest }), score: run.score, time: run.time, radius: run.radius, city: run.city, world: run.world, ...(run.completed && { completed: true }) };
    own.records = bestRecords([...own.records, entry]);
    rank = own.records.filter(r => (r.lowest ?? 'normal') === (entry.lowest ?? 'normal')).indexOf(entry) + 1;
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
