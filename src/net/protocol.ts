/**
 * What the pages of a shared city and their session tell each other. Movement and bites go ten times
 * a second and are packed by hand, whoever comes or goes is told in JSON. Nothing in here trusts the
 * other side: what cannot be read is null. Everything that moves by itself is in `moves.ts`.
 */
import { SEASONS, type Season } from '../sim/seasons';
import { readCode } from './code';
import { isListed, type Called } from './names';

/**
 * Of how many chunks everybody in a shared city knows what was taken: hours of play. A page that forgets
 * earlier than the others has houses again that are gone for them.
 */
export const REMEMBERED = 4000;
/** Goes up when an older page and a newer session would not understand each other. */
export const PROTOCOL = 5;
/** Seconds between two reports. */
export const BEAT = 0.1;
export const MOST_PLAYERS = 4;
/** Bites in one report, and things that moved among them. The rest goes with the next one. */
export const MOST_BITES = 200;
export const MOST_CATCHES = 200;
/** Most mixers after one hole. */
export const MOST_WANTED = 5;
/** The number of the streets themselves: what happens there without any player. */
export const STREETS = 0;

/** A hole, as the others see it. */
export interface Spot {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
}

/** What has become of something that belongs to a chunk. */
export const enum Fate {
  /** Gone, but not into a hole: knocked over, or somebody who has got up and left. */
  Gone,
  /** It went into the hole. */
  Fell,
  /** Away for a while: somebody who is on the way to a ferry. */
  Lent,
  /** And there again. */
  Back,
}

/** Something of a chunk, by its number in it. */
export interface Bite {
  cx: number;
  cz: number;
  index: number;
  /** How many things that chunk has. */
  of: number;
  /** What it is, see `kindOf`: another city would have something else there. */
  kind: number;
  fate: Fate;
}

/** The same for the same thing. */
export const nameOf = (b: Pick<Bite, 'cx' | 'cz' | 'index'>): string => `${b.cx},${b.cz},${b.index}`;

export interface Report {
  spot: Spot;
  bites: Bite[];
}

/** What a page tells the session. */
export interface Own extends Report {
  /** Width of the picture, for a height of 1, and how far out the player wants the camera. */
  aspect: number;
  zoom: number;
  /** The numbers of those that moved by themselves until they fell in, see `moves.ts`. */
  caught: number[];
  /** How many mixers the Department wants to have after this hole. */
  wanted: number;
  /** Is the big operation on there? */
  siege: boolean;
  /** Highly wanted, and not left alone just now. */
  high: boolean;
}

/** What the players can say to each other. Nothing else, so there is nothing to watch over. */
export const SIGNS = ['here', 'help', 'thanks', 'look'] as const;
export type Sign = (typeof SIGNS)[number];

export { CODE, LETTERS, readCode } from './code';

/** The first words of a page. Without a code it wants a city of its own, with a token it was there before. */
export interface Hello {
  t: 'hello';
  protocol: number;
  world: number;
  code: string;
  token: string;
  seed: number;
  season: Season;
  christmas: boolean;
  /** A number from the list in names.ts. */
  name: number;
  /** The number of the cover that the hole wears. */
  look: number;
  /** What an account server has signed about the player, for a session server that knows it. Or nothing. */
  ticket: string;
}

/** Who somebody is for the others. */
export interface Guest {
  name: Called;
  look: number;
}

/** What else a page says in JSON. */
export type Ask = { t: 'begin' | 'closed' | 'bye' } | { t: 'score'; n: number } | { t: 'sign'; sign: number } | { t: 'home'; n: number };

/** Another player, for somebody who comes in. `wait`: seconds until the hole opens again, or 0. */
export interface Mate extends Guest {
  id: number;
  score: number;
  away: boolean;
  wait: number;
  /** The Department has begun its big operation there. */
  siege: boolean;
}

/** Why somebody does not get in. `gone`: the place was not kept any longer. */
export type Why = 'full' | 'unknown' | 'version' | 'busy' | 'gone' | 'over';

export type News =
  | { t: 'waiting'; code: string; token: string }
  | {
      t: 'welcome';
      protocol: number;
      world: number;
      id: number;
      code: string;
      token: string;
      /** What we are called here: somebody else may have had that name already. */
      name: Called;
      seed: number;
      season: Season;
      christmas: boolean;
      /** Where the hole is, and how large. */
      x: number;
      z: number;
      r: number;
      time: number;
      taken: string;
      lent: Bite[];
      score: number;
      wait: number;
      mates: Mate[];
      /** The points of those who have left. */
      past: number;
    }
  | { t: 'no'; why: Why }
  | ({ t: 'joined'; id: number } & Guest)
  | { t: 'away' | 'back'; id: number }
  | { t: 'left'; id: number; past: number }
  | { t: 'score'; id: number; n: number }
  | { t: 'sign'; id: number; sign: number }
  | { t: 'closed'; id: number; wait: number }
  | { t: 'siege'; id: number; on: boolean }
  /** These have one common file, and are to be closed together. Nobody: that is over. `close`: they are near each other. */
  | { t: 'joint'; ids: number[]; close: boolean }
  /** `by` has eaten a truck of the site, which helps all of these. */
  | { t: 'helped'; ids: number[]; by: number; left: number }
  | { t: 'open'; id: number; x: number; z: number; r: number }
  | { t: 'over'; scores: [id: number, n: number][]; past: number };

function readJson(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text) as unknown;
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const whole = (v: unknown, most: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;

const MOST_LOOKS = 255;
/** Two parts in letters that are safe in an address. */
const TICKET = /^([\w-]{1,1500}\.[\w-]{1,300})?$/;

/** Null when somebody else is calling. Whether the versions fit is for the one who asks: an older page has to be told. */
export function readHello(text: string): Hello | null {
  const v = readJson(text);
  if (v?.['t'] !== 'hello' || !whole(v['protocol'], 1e6) || !whole(v['world'], 1e6)) return null;
  const { protocol, world, code = '', token = '', seed = 0, season = 'summer', christmas = false, name = 0, look = 0, ticket = '' } = v;
  if (typeof code !== 'string' || (code !== '' && readCode(code) !== code)) return null;
  if (typeof token !== 'string' || !/^([0-9a-f]{32})?$/.test(token)) return null;
  if (!whole(seed, 0xffffffff) || !SEASONS.includes(season as Season) || typeof christmas !== 'boolean') return null;
  if (!isListed(name) || !whole(look, MOST_LOOKS) || typeof ticket !== 'string' || !TICKET.test(ticket)) return null;
  return { t: 'hello', protocol, world, code, token, seed, season: season as Season, christmas, name, look, ticket };
}

export function readAsk(text: string): Ask | null {
  const v = readJson(text);
  if (!v) return null;
  const { t, n, sign } = v;
  if (t === 'begin' || t === 'closed' || t === 'bye') return { t };
  if (t === 'score' && whole(n, Number.MAX_SAFE_INTEGER)) return { t, n };
  if (t === 'sign' && whole(sign, 255)) return { t, sign };
  if (t === 'home' && whole(n, 65535)) return { t, n };
  return null;
}

/** First byte of a packed message. */
const REPORT = 1;
/** A report passed on to everybody else, with the number of the player. */
const PASSED = 2;
/** Bites that do not count: somebody else was first, or they cannot be. */
const REFUSED = 3;
/** What moves in the streets, see `moves.ts`. */
export const MOVES = 4;

/** Bytes. */
const SPOT = 14;
const VIEW = 4;
const BITE = 15;
const CM = 100;
const NARROWEST = 0.2;
const WIDEST = 5;

/** Two bytes that stand for the name of a thing. */
export function kindOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return (h ^ (h >>> 16)) & 0xffff;
}

const small = (v: number): number => Math.max(-32768, Math.min(32767, Math.round(v * CM)));
const share = (v: number): number => Math.max(1, Math.min(65535, Math.round(v * 1000)));

function writeSpot(v: DataView, at: number, spot: Spot): void {
  v.setInt32(at, Math.round(spot.x * CM));
  v.setInt32(at + 4, Math.round(spot.z * CM));
  v.setUint16(at + 8, Math.max(0, Math.min(65535, Math.round(spot.r * CM))));
  v.setInt16(at + 10, small(spot.vx));
  v.setInt16(at + 12, small(spot.vz));
}

function readSpot(v: DataView, at: number): Spot {
  return { x: v.getInt32(at) / CM, z: v.getInt32(at + 4) / CM, r: v.getUint16(at + 8) / CM, vx: v.getInt16(at + 10) / CM, vz: v.getInt16(at + 12) / CM };
}

function writeBites(v: DataView, from: number, bites: readonly Bite[]): void {
  let at = from;
  for (const b of bites) {
    v.setInt32(at, b.cx);
    v.setInt32(at + 4, b.cz);
    v.setUint16(at + 8, b.index);
    v.setUint16(at + 10, b.of);
    v.setUint16(at + 12, b.kind);
    v.setUint8(at + 14, b.fate);
    at += BITE;
  }
}

/** All bites from there to the end of the message, or `n` of them. */
function readBites(v: DataView, from: number, n = (v.byteLength - from) / BITE): Bite[] | null {
  if (!Number.isInteger(n) || n < 0 || n > MOST_BITES || from + n * BITE > v.byteLength) return null;
  const out: Bite[] = [];
  for (let at = from; out.length < n; at += BITE) {
    const fate = v.getUint8(at + 14);
    const b = { cx: v.getInt32(at), cz: v.getInt32(at + 4), index: v.getUint16(at + 8), of: v.getUint16(at + 10), kind: v.getUint16(at + 12), fate: fate as Fate };
    if (b.index >= b.of || fate > 3) return null;
    out.push(b);
  }
  return out;
}

const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Beside the number of mixers. */
const SIEGE = 16;
const HIGH = 32;
/** Where the bites of a report begin. */
const HEAD = 1 + SPOT + VIEW + 2;

export function packReport({ spot, bites, aspect, zoom, caught, wanted, siege, high }: Own): Uint8Array<ArrayBuffer> {
  const v = new DataView(new ArrayBuffer(HEAD + bites.length * BITE + caught.length * 2));
  v.setUint8(0, REPORT);
  writeSpot(v, 1, spot);
  // A window can have any shape.
  v.setUint16(1 + SPOT, share(Math.max(NARROWEST, Math.min(WIDEST, aspect))));
  v.setUint16(3 + SPOT, share(zoom));
  v.setUint8(HEAD - 2, wanted | (siege ? SIEGE : 0) | (high ? HIGH : 0));
  v.setUint8(HEAD - 1, bites.length);
  writeBites(v, HEAD, bites);
  caught.forEach((id, k) => v.setUint16(HEAD + bites.length * BITE + k * 2, id));
  return new Uint8Array(v.buffer);
}

export function unpackReport(b: Uint8Array): Own | null {
  if (b[0] !== REPORT || b.length < HEAD) return null;
  const v = view(b);
  const n = v.getUint8(HEAD - 1);
  const bites = readBites(v, HEAD, n);
  const from = HEAD + n * BITE;
  const left = (b.length - from) / 2;
  if (!bites || !Number.isInteger(left) || left < 0 || left > MOST_CATCHES) return null;
  const aspect = v.getUint16(1 + SPOT) / 1000;
  const zoom = v.getUint16(3 + SPOT) / 1000;
  const file = v.getUint8(HEAD - 2);
  const siege = (file & SIEGE) !== 0;
  const high = (file & HIGH) !== 0;
  const wanted = file & ~(SIEGE | HIGH);
  if (aspect < NARROWEST || aspect > WIDEST || zoom < 0.5 || zoom > 2 || wanted > MOST_WANTED) return null;
  return { spot: readSpot(v, 1), aspect, zoom, wanted, siege, high, bites, caught: Array.from({ length: left }, (_, k) => v.getUint16(from + k * 2)) };
}

/** The report of one player for all the others. */
export function packPassed(id: number, { spot, bites }: Report): Uint8Array<ArrayBuffer> {
  const v = new DataView(new ArrayBuffer(2 + SPOT + bites.length * BITE));
  v.setUint8(0, PASSED);
  v.setUint8(1, id);
  writeSpot(v, 2, spot);
  writeBites(v, 2 + SPOT, bites);
  return new Uint8Array(v.buffer);
}

export function unpackPassed(b: Uint8Array): (Report & { id: number }) | null {
  if (b[0] !== PASSED || b.length < 2 + SPOT) return null;
  const v = view(b);
  const bites = readBites(v, 2 + SPOT);
  return bites && { id: b[1]!, spot: readSpot(v, 2), bites };
}

export function packRefused(bites: readonly Bite[]): Uint8Array<ArrayBuffer> {
  const v = new DataView(new ArrayBuffer(1 + bites.length * BITE));
  v.setUint8(0, REFUSED);
  writeBites(v, 1, bites);
  return new Uint8Array(v.buffer);
}

export function unpackRefused(b: Uint8Array): Bite[] | null {
  return b[0] === REFUSED ? readBites(view(b), 1) : null;
}
