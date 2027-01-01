/**
 * A run in progress, small enough to be kept: the city is only its seed and what is missing from it.
 * People, vehicles and everything in the air are set again. The format is described in docs/saving.md.
 */
import { CATEGORIES, type Category } from './archetypes';
import { FEASTS, type Feast } from './calendar';
import { parseClosed, type Closed } from './department';
import { difficulty, type Difficulty } from './difficulty';
import { formerMode, isMode, type ModeId } from './modes';
import type { FerryLog } from './ferries';
import { parseRooms } from './inside/insides';
import type { KeptRoom } from './inside/room';
import type { Fallen } from './oddities';

/** Goes up when a kept run of the last version cannot be read any more. */
export const RUN_FORMAT = 1;

export interface Frozen {
  v: number;
  /** The world the city stands in, see WORLD in save.ts. */
  world: number;
  seed: number;
  mode: ModeId;
  difficulty?: Difficulty;
  lowest?: Difficulty;
  dent?: number;
  cards: boolean;
  /** Position in the year at the start, see seasons.ts. */
  year: number;
  /** Was it Christmas when the run began? Its city stays as it was: what was eaten is counted by its place in it. */
  christmas: boolean;
  /** The event of the year that it began in, which stays as well. Older runs do not know any. */
  feast?: Feast;
  /** State of the dice, so that nobody gets better cards by coming back. */
  dice: [cards: number, organs: number];
  /** Seconds until these work again, so that coming back is not a way around the wait. */
  waits: [gulp: number, lip: number, sight: number, file: number];
  time: number;
  /** Seconds that the Department has known about the hole. */
  known: number;
  x: number;
  z: number;
  startX: number;
  startZ: number;
  farthest: number;
  mass: number;
  level: number;
  hunger: number;
  /** Seconds left to a starving hole. */
  closing: number;
  score: number;
  attention: number;
  truce: number;
  /** Operations so far, and whether one was on. */
  wave: number;
  siege: boolean;
  /** Corks it had got in. */
  hits: number;
  /** How much of the hole is shovelled full, 0 to 1, in the mode without hunger. */
  filled: number;
  meals: number;
  downs: number;
  corks: number;
  plugs: number;
  aboard: number;
  counts: Record<Category, number>;
  biggest: string;
  biggestNeed: number;
  menu: number;
  owned: [id: string, level: number][];
  pure: boolean;
  without: number;
  rerolls: number;
  gifts: number;
  /** Cards on the table. */
  choice: string[] | null;
  gifted: boolean;
  /** Has the golden train been there? It comes once in a run. */
  golden: boolean;
  /** What is gone of the Department. */
  department: Closed;
  /** What has gone inside the buildings that one can enter. Older runs have none. */
  insides?: KeptRoom[];
  pantry: number;
  spare: number;
  /** Chunks the hole has been in, and what was taken from the city. Both packed. */
  trail: string;
  taken: string;
  /** As what the chunks have been dressed, packed too. Older runs dress them for the season they are taken up in. */
  dressed?: string;
  /** Berths and ferries that are gone. Runs from before there were any do not have it. */
  ferries?: FerryLog;
  /** Chunks of the stadiums in which the match is over, packed as well. Older runs have none. */
  matches?: string;
  /** The second at which somebody from far away comes, see ufo.ts. Below zero nobody does any more. Older runs do not know it. */
  ufo?: number;
  /** Rows of dominoes of which something has fallen. The same holds for them. */
  stones?: Fallen[];
}

const toText = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
};

const toBytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Chunks as pairs of numbers with two bytes each. Beyond 1800 km nobody remembers anything. */
export function packPairs(pairs: Iterable<readonly [number, number]>): string {
  const out: number[] = [];
  for (const [a, b] of pairs) {
    if (Math.abs(a) > 32767 || Math.abs(b) > 32767) continue;
    out.push((a >> 8) & 255, a & 255, (b >> 8) & 255, b & 255);
  }
  return toText(Uint8Array.from(out));
}

const signed = (hi: number, lo: number): number => (((hi << 8) | lo) << 16) >> 16;

export function unpackPairs(text: string): [number, number][] {
  const b = toBytes(text);
  const out: [number, number][] = [];
  for (let i = 0; i + 3 < b.length; i += 4) out.push([signed(b[i]!, b[i + 1]!), signed(b[i + 2]!, b[i + 3]!)]);
  return out;
}

/** A chunk and as what it has been dressed, see `extras` in world.ts. */
export type Dressed = readonly [cx: number, cz: number, as: number];
/** How many chunks remember that. */
export const DRESSED = 2000;

export function packDressed(list: Iterable<Dressed>): string {
  const out: number[] = [];
  for (const [a, b, as] of list) {
    if (Math.abs(a) > 32767 || Math.abs(b) > 32767) continue;
    out.push((a >> 8) & 255, a & 255, (b >> 8) & 255, b & 255, as);
  }
  return toText(Uint8Array.from(out));
}

export function unpackDressed(text: string): Dressed[] {
  const b = toBytes(text);
  if (b.length % 5 || b.length > DRESSED * 5) throw new Error('cut off');
  const out: Dressed[] = [];
  // Four seasons of the ground and four of the calendar.
  for (let i = 0; i < b.length; i += 5) out.push([signed(b[i]!, b[i + 1]!), signed(b[i + 2]!, b[i + 3]!), b[i + 4]! & 15]);
  return out;
}

export type Taken = readonly [cx: number, cz: number, bits: Uint8Array];

/** How many chunks remember what was taken from them. */
export const MEMORY = 600;
/** Bytes for one chunk: several times what the fullest one needs. */
const FULLEST = 512;

export function packTaken(list: Iterable<Taken>): string {
  const out: number[] = [];
  for (const [a, b, bits] of list) {
    if (Math.abs(a) > 32767 || Math.abs(b) > 32767) continue;
    // Most chunks lose what stands at the front, or nothing. What is zero at the end need not be written.
    let n = bits.length;
    while (n > 0 && bits[n - 1] === 0) n--;
    out.push((a >> 8) & 255, a & 255, (b >> 8) & 255, b & 255, bits.length >> 8, bits.length & 255, n >> 8, n & 255, ...bits.subarray(0, n));
  }
  return toText(Uint8Array.from(out));
}

export function unpackTaken(text: string): Taken[] {
  const b = toBytes(text);
  const out: Taken[] = [];
  let i = 0;
  while (i + 7 < b.length) {
    const all = (b[i + 4]! << 8) | b[i + 5]!;
    const n = (b[i + 6]! << 8) | b[i + 7]!;
    if (n > all || i + 8 + n > b.length) throw new Error('cut off');
    // A few bytes can ask for a lot of memory.
    if (all > FULLEST || out.length >= MEMORY) throw new Error('too much');
    const bits = new Uint8Array(all);
    bits.set(b.subarray(i + 8, i + 8 + n));
    out.push([signed(b[i]!, b[i + 1]!), signed(b[i + 2]!, b[i + 3]!), bits]);
    i += 8 + n;
  }
  if (i < b.length) throw new Error('cut off');
  return out;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const NUMBERS = ['world', 'seed', 'year', 'time', 'x', 'z', 'startX', 'startZ', 'farthest', 'mass', 'level', 'hunger', 'closing', 'score', 'attention', 'truce', 'wave', 'meals', 'downs', 'corks', 'plugs', 'aboard', 'biggestNeed', 'menu', 'without', 'rerolls', 'gifts', 'pantry', 'spare'] as const;
/** Far beyond any hole. The levels are counted one by one, so a mass without an end would hold up the page. */
const HEAVIEST = 1e15;
/** These may be large. Mass too: the radius flattens out, so 18 m are 2 million already. */
const LARGE: ReadonlySet<string> = new Set(['seed', 'score', 'time', 'mass']);
const SIGNED: ReadonlySet<string> = new Set(['seed', 'year', 'x', 'z', 'startX', 'startZ']);
const FLAGS = ['cards', 'siege', 'pure', 'gifted'] as const;

/** Two short lists of numbers, nobody eats a thousand ferries, and maybe one of those that are late. */
function sunk(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false;
  const { berths, ships, late } = v as Record<string, unknown>;
  if (late !== undefined && !(Array.isArray(late) && late.length <= 1000 && late.every((l) => Array.isArray(l) && l.length === 2 && Number.isSafeInteger(l[0]) && finite(l[1])))) return false;
  return [berths, ships].every((l) => Array.isArray(l) && l.length <= 1000 && l.every(Number.isSafeInteger));
}

/** Reads a kept run. Null when anything about it is not as it should be: a half right run is worse than none. */
export function parseFrozen(v: unknown, world: number): Frozen | null {
  if (typeof v !== 'object' || v === null) return null;
  const { relaxed, insides, ...f } = v as Record<string, unknown>;
  if (f['v'] !== RUN_FORMAT || f['world'] !== world) return null;
  // Kept before there were modes.
  const mode = f['mode'] === undefined && typeof relaxed === 'boolean' ? formerMode(relaxed) : f['mode'];
  if (!isMode(mode)) return null;
  // Far beyond any run. A place further out would only keep the page busy.
  if (!NUMBERS.every((k) => finite(f[k]) && (Math.abs(f[k]) <= 1e6 || LARGE.has(k)) && (f[k] >= 0 || SIGNED.has(k))) || !FLAGS.every((k) => typeof f[k] === 'boolean')) return null;
  // Not there in runs from before the operation could end one.
  const hits = f['hits'] ?? 0;
  if (!finite(hits) || hits < 0 || hits > 99) return null;
  // Nor how long the Department had known about it. Then it was all the time.
  const known = f['known'] ?? f['time'];
  if (!finite(known) || known < 0) return null;
  // Nor how much of the hole was shovelled full.
  const filled = f['filled'] ?? 0;
  if (!finite(filled) || filled < 0 || filled > 1) return null;
  // Nor this one, from when every day was Christmas.
  const christmas = f['christmas'] ?? true;
  if (typeof christmas !== 'boolean') return null;
  if (f['feast'] !== undefined && !FEASTS.includes(f['feast'] as Feast)) return null;
  // Nor this one, from before there was such a train.
  const golden = f['golden'] ?? false;
  if (typeof golden !== 'boolean') return null;
  // Nor this one, from when the Department could not be closed.
  const department = parseClosed(f['department']);
  if (!department) return null;
  const { dice, waits, counts, owned, choice, trail, taken, matches, biggest, dressed } = f;
  if (dressed !== undefined && typeof dressed !== 'string') return null;
  if (!Array.isArray(dice) || dice.length !== 2 || !dice.every(finite)) return null;
  if (!Array.isArray(waits) || waits.length !== 4 || !waits.every((w) => finite(w) && w >= 0 && w <= 600)) return null;
  if (typeof counts !== 'object' || counts === null || !CATEGORIES.every((c) => finite((counts as Record<string, unknown>)[c]))) return null;
  if (!Array.isArray(owned) || !owned.every((o) => Array.isArray(o) && typeof o[0] === 'string' && finite(o[1]))) return null;
  if (choice !== null && !(Array.isArray(choice) && choice.every((c) => typeof c === 'string'))) return null;
  if (matches !== undefined && typeof matches !== 'string') return null;
  if (typeof trail !== 'string' || typeof taken !== 'string' || typeof biggest !== 'string') return null;
  if (f['ferries'] !== undefined && !sunk(f['ferries'])) return null;
  if (f['ufo'] !== undefined && !(finite(f['ufo']) && Math.abs(f['ufo']) <= 1e6)) return null;
  const { stones } = f;
  if (stones !== undefined && !(Array.isArray(stones) && stones.length < 1000 && stones.every((s) => Array.isArray(s) && s.length === 3 && s.every(finite)))) return null;
  const rooms = parseRooms(insides);
  try {
    unpackPairs(trail);
    if (matches !== undefined) unpackPairs(matches as string);
    unpackTaken(taken);
    if (dressed !== undefined) unpackDressed(dressed);
  } catch {
    return null;
  }
  return { ...(f as unknown as Frozen), ...(rooms.length > 0 && { insides: rooms }), mode, difficulty: difficulty(f['difficulty']), lowest: difficulty(f['lowest']),
    dent: typeof f['dent'] === 'number' && f['dent'] >= 0 && f['dent'] <= 0.1 ? f['dent'] : 0, hits, known, filled, christmas, golden, department, mass: Math.min(f['mass'] as number, HEAVIEST) };
}
