/**
 * What the pages of a shared city and their session tell each other. Movement and bites go ten times
 * a second and are packed by hand, whoever comes or goes is told in JSON. Nothing in here trusts the
 * other side: what cannot be read is null.
 */
import type { Season } from '../sim/seasons';

/** Goes up when an older page and a newer session would not understand each other. */
export const PROTOCOL = 1;
/** Seconds between two reports. */
export const BEAT = 0.1;
export const MOST_PLAYERS = 4;
/** Bites in one report. The rest goes with the next one. */
export const MOST_BITES = 200;

/** A hole, as the others see it. */
export interface Spot {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
}

/** Something that is gone from a chunk for good, by its number in it. */
export interface Bite {
  cx: number;
  cz: number;
  index: number;
  /** How many things that chunk has. */
  of: number;
  /** What it is, see `kindOf`: another city would have something else there. */
  kind: number;
  /** It went into the hole. Otherwise it was only knocked over. */
  fell: boolean;
}

export interface Report {
  spot: Spot;
  bites: Bite[];
}

export type News =
  | { t: 'welcome'; protocol: number; world: number; id: number; seed: number; x: number; z: number; time: number; season: Season; christmas: boolean; taken: string; others: number[] }
  | { t: 'full' }
  | { t: 'joined' | 'left'; id: number };

/** First byte of a packed message. */
const REPORT = 1;
/** A report passed on to everybody else, with the number of the player. */
const PASSED = 2;
/** Bites that do not count: somebody else was first, or they cannot be. */
const REFUSED = 3;

/** Bytes. */
const SPOT = 14;
const BITE = 15;
const CM = 100;

/** Two bytes that stand for the name of a thing. */
export function kindOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return (h ^ (h >>> 16)) & 0xffff;
}

const small = (v: number): number => Math.max(-32768, Math.min(32767, Math.round(v * CM)));

function writeBites(v: DataView, from: number, bites: readonly Bite[]): void {
  let at = from;
  for (const b of bites) {
    v.setInt32(at, b.cx);
    v.setInt32(at + 4, b.cz);
    v.setUint16(at + 8, b.index);
    v.setUint16(at + 10, b.of);
    v.setUint16(at + 12, b.kind);
    v.setUint8(at + 14, b.fell ? 1 : 0);
    at += BITE;
  }
}

function readBites(v: DataView, from: number): Bite[] | null {
  const n = (v.byteLength - from) / BITE;
  if (!Number.isInteger(n) || n < 0 || n > MOST_BITES) return null;
  const out: Bite[] = [];
  for (let at = from; at < v.byteLength; at += BITE) {
    const b = { cx: v.getInt32(at), cz: v.getInt32(at + 4), index: v.getUint16(at + 8), of: v.getUint16(at + 10), kind: v.getUint16(at + 12), fell: v.getUint8(at + 14) === 1 };
    if (b.index >= b.of) return null;
    out.push(b);
  }
  return out;
}

export function packReport({ spot, bites }: Report): Uint8Array<ArrayBuffer> {
  const v = new DataView(new ArrayBuffer(1 + SPOT + bites.length * BITE));
  v.setUint8(0, REPORT);
  v.setInt32(1, Math.round(spot.x * CM));
  v.setInt32(5, Math.round(spot.z * CM));
  v.setUint16(9, Math.max(0, Math.min(65535, Math.round(spot.r * CM))));
  v.setInt16(11, small(spot.vx));
  v.setInt16(13, small(spot.vz));
  writeBites(v, 1 + SPOT, bites);
  return new Uint8Array(v.buffer);
}

const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

function readReport(v: DataView, at: number): Report | null {
  if (v.byteLength < at + SPOT) return null;
  const bites = readBites(v, at + SPOT);
  if (!bites) return null;
  return { spot: { x: v.getInt32(at) / CM, z: v.getInt32(at + 4) / CM, r: v.getUint16(at + 8) / CM, vx: v.getInt16(at + 10) / CM, vz: v.getInt16(at + 12) / CM }, bites };
}

export function unpackReport(b: Uint8Array): Report | null {
  return b[0] === REPORT ? readReport(view(b), 1) : null;
}

/** The report of one player for all the others. */
export function packPassed(id: number, report: Report): Uint8Array<ArrayBuffer> {
  const inner = packReport(report);
  const out = new Uint8Array(inner.length + 1);
  out[0] = PASSED;
  out[1] = id;
  out.set(inner.subarray(1), 2);
  return out;
}

export function unpackPassed(b: Uint8Array): (Report & { id: number }) | null {
  if (b[0] !== PASSED || b.length < 2) return null;
  const r = readReport(view(b), 2);
  return r && { id: b[1]!, ...r };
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
