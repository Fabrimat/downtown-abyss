/**
 * How a session tells a page what moves in the streets. Most things go straight on for most of the
 * time, so both sides work out where that takes them, and only what has gone another way is told.
 */
import { MOVES } from './protocol';

/** What something is there for, so that the page knows what to do with it. */
export const enum Role {
  /** Lies around, or is part of something larger. */
  Thing,
  Car,
  Tow,
  Walker,
  Cycle,
  /** Sits on something, or lies on a wagon. It goes where that goes. */
  Rider,
  Boat,
  Rail,
  Tram,
  /** Belongs to a chunk, see `home`. */
  Animal,
}

/** What can be seen of a vehicle, in bits. The upper three say how far its doors are open. */
export const enum Sign {
  Crash = 1,
  Siren = 2,
  /** The siren has arrived. */
  There = 4,
  Reverse = 8,
  /** Stands at a stop. */
  Stop = 16,
}

/** `pair` of whoever came alone. */
export const ALONE = 0xffff;
/** Time goes by milliseconds, on both sides. */
export const ticked = (time: number): number => Math.round(time * 1000) / 1000;

/** Where and how something is. */
export interface Pose {
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Only for what does not stand upright: the whole turn, and how far it follows the slope of the land. */
  turn: readonly [qx: number, qy: number, qz: number, qw: number, lean: number] | null;
  act: number;
  held: number;
  aid: number;
  sign: number;
}

/** What never changes about something. */
export interface Look {
  arch: number;
  tint: number;
  look: number;
  sx: number;
  sy: number;
  sz: number;
  job: number;
  riders: number;
  /** The other one of the pair that it came in, by its number, see `pair` in world.ts. */
  pair: number;
  role: Role;
  /** The number of its train or tram. For a car that of the player it hunts, or 0. */
  of: number;
  /** What it goes along with, or 0, and how far in front of the middle of that. For the vehicles of a train: which one it is. */
  carrier: number;
  offset: number;
  home: { cx: number; cz: number; index: number } | null;
}

/** A pose, and where it goes from there. */
export interface Known extends Pose {
  id: number;
  time: number;
  vx: number;
  vz: number;
}

export interface Moves {
  /** Time of the city, in seconds. */
  time: number;
  /** Level crossings that are shut, or null when nothing has changed about that. */
  shut: number[] | null;
  /** Who is gone, and whose hole has them: 0 when it was nobody's. */
  gone: { id: number; by: number }[];
  added: (Look & { id: number })[];
  moved: Told[];
}

/** Metres are told in steps of 2 cm, from a place in the middle. */
const FINE = 50;
const CM = 100;
const TURN = 65536 / (Math.PI * 2);
const UNIT = 32767;

const enum Has {
  Height = 1,
  Turn = 2,
  Act = 4,
  Sign = 8,
}

/** Which parts of `Known` come with an update. */
export type Parts = { y: boolean; turn: boolean; act: boolean; sign: boolean };

const word = (v: number): number => Math.max(-32768, Math.min(32767, Math.round(v)));

/** Writes one message after the other into the same memory. */
class Ink {
  private v = new DataView(new ArrayBuffer(4096));
  at = 0;

  private room(n: number): number {
    if (this.at + n > this.v.byteLength) {
      const more = new Uint8Array(this.v.byteLength * 2);
      more.set(new Uint8Array(this.v.buffer));
      this.v = new DataView(more.buffer);
    }
    this.at += n;
    return this.at - n;
  }
  u8(x: number): void {
    const at = this.room(1);
    this.v.setUint8(at, x);
  }
  u16(x: number): void {
    const at = this.room(2);
    this.v.setUint16(at, x);
  }
  i16(x: number): void {
    const at = this.room(2);
    this.v.setInt16(at, word(x));
  }
  i32(x: number): void {
    const at = this.room(4);
    this.v.setInt32(at, x);
  }
  u32(x: number): void {
    const at = this.room(4);
    this.v.setUint32(at, x);
  }
  f64(x: number): void {
    const at = this.room(8);
    this.v.setFloat64(at, x);
  }
  set16(at: number, x: number): void {
    this.v.setUint16(at, x);
  }
  done(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.v.buffer.slice(0, this.at));
  }
}

const ink = new Ink();

/** Rounds a place and a speed to what arrives, so that both sides go on from the same. */
export function rounded(k: Known, ox: number, oz: number): Known {
  k.x = ox + word((k.x - ox) * FINE) / FINE;
  k.z = oz + word((k.z - oz) * FINE) / FINE;
  k.vx = word(k.vx * CM) / CM;
  k.vz = word(k.vz * CM) / CM;
  return k;
}

export function packMoves(time: number, ox: number, oz: number, shut: readonly number[] | null, gone: Moves['gone'], added: Moves['added'], moved: readonly { of: Known; parts: Parts }[]): Uint8Array<ArrayBuffer> {
  ink.at = 0;
  ink.u8(MOVES);
  ink.u32(Math.round(time * 1000));
  ink.i32(ox);
  ink.i32(oz);
  ink.u8(shut ? shut.length + 1 : 0);
  if (shut) for (const id of shut) ink.f64(id);
  ink.u16(gone.length);
  for (const g of gone) {
    ink.u16(g.id);
    ink.u8(g.by);
  }
  ink.u16(added.length);
  for (const a of added) {
    ink.u16(a.id);
    ink.u16(a.arch);
    ink.u32(a.tint);
    ink.u32(a.look);
    for (const s of [a.sx, a.sy, a.sz]) ink.u16(Math.round(s * 1000));
    ink.u8(a.job);
    ink.u8(Math.min(255, a.riders));
    ink.u16(a.pair);
    ink.u8(a.role);
    ink.u8(a.of);
    ink.u16(a.carrier);
    ink.i16(a.offset * CM);
    if (!a.home) continue;
    ink.i32(a.home.cx);
    ink.i32(a.home.cz);
    ink.u16(a.home.index);
  }
  for (const { of: k, parts } of moved) {
    ink.u16(k.id);
    ink.u8((parts.y ? Has.Height : 0) | (parts.turn ? Has.Turn : 0) | (parts.act ? Has.Act : 0) | (parts.sign ? Has.Sign : 0));
    ink.i16((k.x - ox) * FINE);
    ink.i16((k.z - oz) * FINE);
    ink.u16(Math.round(k.yaw * TURN) & 0xffff);
    ink.i16(k.vx * CM);
    ink.i16(k.vz * CM);
    if (parts.y) ink.i16(k.y * CM);
    if (parts.turn) {
      // Nothing is told as a turn that is none.
      const t = k.turn;
      for (let i = 0; i < 4; i++) ink.i16(t ? t[i]! * UNIT : 0);
      ink.u8(t ? Math.round(t[4] * 255) : 0);
    }
    if (parts.act) {
      ink.u8(k.act);
      ink.u8(k.held);
      ink.u8(k.aid);
    }
    if (parts.sign) ink.u8(k.sign);
  }
  return ink.done();
}

/** Null when it is something else. Throws when it ends too early: it comes from a session that this page has chosen itself. */
export function unpackMoves(b: Uint8Array): Moves | null {
  if (b[0] !== MOVES) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 1;
  const u8 = (): number => v.getUint8(at++);
  const u16 = (): number => v.getUint16((at += 2) - 2);
  const i16 = (): number => v.getInt16((at += 2) - 2);
  const i32 = (): number => v.getInt32((at += 4) - 4);
  const u32 = (): number => v.getUint32((at += 4) - 4);
  const time = u32() / 1000;
  const ox = i32();
  const oz = i32();
  const n = u8();
  const shut = n > 0 ? Array.from({ length: n - 1 }, () => v.getFloat64((at += 8) - 8)) : null;
  const gone = Array.from({ length: u16() }, () => ({ id: u16(), by: u8() }));
  const added = Array.from({ length: u16() }, () => {
    const a = {
      id: u16(),
      arch: u16(),
      tint: u32(),
      look: u32(),
      sx: u16() / 1000,
      sy: u16() / 1000,
      sz: u16() / 1000,
      job: u8(),
      riders: u8(),
      pair: u16(),
      role: u8() as Role,
      of: u8(),
      carrier: u16(),
      offset: i16() / CM,
      home: null as Look['home'],
    };
    if (a.role === Role.Animal) a.home = { cx: i32(), cz: i32(), index: u16() };
    return a;
  });
  const moved: Told[] = [];
  while (at < b.length) {
    const id = u16();
    const has = u8();
    const m: Told = { id, time, x: ox + i16() / FINE, z: oz + i16() / FINE, yaw: u16() / TURN, vx: i16() / CM, vz: i16() / CM };
    if (has & Has.Height) m.y = i16() / CM;
    if (has & Has.Turn) {
      const t = [i16() / UNIT, i16() / UNIT, i16() / UNIT, i16() / UNIT, u8() / 255] as const;
      m.turn = t[0] === 0 && t[1] === 0 && t[2] === 0 && t[3] === 0 ? null : t;
    }
    if (has & Has.Act) [m.act, m.held, m.aid] = [u8(), u8(), u8()];
    if (has & Has.Sign) m.sign = u8();
    moved.push(m);
  }
  return { time, shut, gone, added, moved };
}

/** An update as it arrives: what is not in there has stayed the same. */
export interface Told extends Partial<Pick<Pose, 'y' | 'turn' | 'act' | 'held' | 'aid' | 'sign'>> {
  id: number;
  time: number;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}
