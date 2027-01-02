/**
 * What becomes of a large ship once the hole has bitten a piece out of it. The ship was one thing until then, see
 * slices.ts. Whatever still hangs together takes in water and goes down as one body: the broken end first, until it
 * is aground, then the other one. All of it stays food on the way down and on the bed.
 *
 * Nothing here is a body of the solver. A wreck knows how deep each of its two ends lies, and every piece has its
 * place between them. Bites split it again, and each part goes on from where it is.
 *
 * At a quay the upper decks stay above the surface. That is in nobody's way, for the ship lay there before. A ferry
 * at its berth goes on into the mud after a while, for the next one.
 *
 * Out on the water nobody expects a floor a few metres down. There the broken end dives, the other one follows, and
 * the ship goes on without a stop until there is nothing left to be seen.
 */
import { clamp } from '../core/math';
import { hash01 } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Slice, Whole } from './slices';
import { State, type Obj, type World } from './world';

/** Kinds that founder. Every other ship is small enough to go down whole. */
export const LARGE: ReadonlySet<ArchKey> = new Set<ArchKey>(['containership', 'carferry', 'rigoletto', 'rigopoppa']);

/** Metres from the water line down to the keel. */
const KEEL = 1.4;
/** Seconds that it takes to go down: for any wreck, and for each metre of its length on top. */
const LEAST = 7;
const EACH = 0.16;
/** An end goes down this many times as fast as the whole on average: the broken one, and the other one before and after that is aground. */
const BROKEN = 1.7;
const SOUND = 0.55;
const AFTER = 1.6;
/** Seconds until the water comes in as fast as it will. */
const FILLS = 2.5;
/** Metres above the bed from where on an end settles gently, and the slowest it gets, in metres per second. */
const SOFT = 1.2;
const CREEP = 0.05;
/** Radians to one side when it lies on the bed. */
const LIST = 0.09;
/** Seconds that a wreck lies in the way of ships before it goes on into the mud, and metres per second from then on. */
const PAUSE = 25;
const MUD = 0.16;
/** On open water: seconds until nothing of it is to be seen, for any wreck and for each metre of its length on top. */
const DOWN = 30;
const LONGER = 0.12;
/** In this part of that time the broken end goes down as far as the ship is high. */
const DIVES = 0.22;
/** How steep it gets, as metres of depth for each metre of length, and at most so many times the height of the ship. */
const STEEP = 0.42;
const STANDS = 1.15;
/**
 * Its last end is out of sight when it has gone down by this part of the height of the ship: it stands steeply, and
 * the highest places are not at the very end. From there it hurries, and a little deeper it is gone.
 */
const HIDDEN = 0.58;
const HURRIES = 3;
const NOTHING = 0.8;
/** So far around a ship there must be nothing but water, in metres. */
const OFFING = 8;
/** Metres of water above a wreck that nobody notices any more. */
const CLEAR = 2;
/** Seconds between two places where air comes up. */
const BUBBLE = 0.04;

interface End {
  /** Metres that it has gone down, and that it can go down before it is aground. */
  sunk: number;
  bed: number;
  broken: boolean;
}

/** Pieces that hang together, from the stern to the bow. */
export interface Wreck {
  readonly whole: Whole;
  parts: Obj[];
  /** The middle of the ship on the water, before it broke, and which way it looked. */
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Metres from there to its two ends. */
  from: number;
  to: number;
  readonly ends: [aft: End, fore: End];
  /** To which side it leans, 1 or -1. */
  readonly side: number;
  /** It was under way, and may lie where others sail. */
  readonly adrift: boolean;
  /** Nothing but water around it. It goes down without a floor. */
  readonly open: boolean;
  /** Metres from its keel to its highest place. */
  readonly tall: number;
  age: number;
  /** Seconds that it has been aground, and metres that it has gone into the mud. */
  still: number;
  mud: number;
  fizz: number;
  bubbles: number;
}

export interface FounderHooks {
  splash(x: number, z: number, r: number): void;
  bubbles(x: number, z: number, r: number): void;
}

const sliceOf = (o: Obj): Slice => o.arch as Slice;

export class Founder {
  readonly wrecks: Wreck[] = [];

  constructor(
    private readonly world: World,
    private readonly hooks: FounderHooks,
  ) {}

  /** A ship has just broken. `pieces` are all of it from the stern to the bow, also those that fall into the hole. */
  begin(whole: Whole, pieces: readonly Obj[], x: number, z: number, yaw: number, adrift: boolean): void {
    const side = hash01(Math.round(x * 4), Math.round(z * 4)) < 0.5 ? -1 : 1;
    const [first, last] = [sliceOf(pieces[0]!), sliceOf(pieces[pieces.length - 1]!)];
    const { arch, sx, sy } = pieces[0]!;
    const w: Wreck = {
      whole,
      parts: [...pieces],
      x,
      z,
      yaw,
      from: first.from,
      to: last.to,
      ends: [
        { sunk: 0, bed: 0, broken: false },
        { sunk: 0, bed: 0, broken: false },
      ],
      side,
      adrift,
      open: adrift && this.offing(x, z, yaw, first.from - OFFING, last.to + OFFING, (arch.w * sx) / 2 + OFFING),
      tall: pieces.reduce((h, o) => Math.max(h, o.arch.h * o.sy), arch.h * sy),
      age: 0,
      still: 0,
      mud: 0,
      fizz: 0,
      bubbles: 0,
    };
    this.part(w);
  }

  update(dt: number): void {
    for (let k = this.wrecks.length - 1; k >= 0; k--) {
      const w = this.wrecks[k]!;
      if (!w.parts.every((o) => this.holds(w, o))) {
        this.wrecks.splice(k, 1);
        this.part(w);
        continue;
      }
      if (this.sink(w, dt)) this.place(w);
      if ((w.open || w.mud > 0) && this.gone(w)) {
        for (const o of w.parts) this.world.destroy(o);
        this.wrecks.splice(k, 1);
      }
    }
  }

  /** Is there only water in this rectangle, `wide` metres to both sides? */
  private offing(x: number, z: number, yaw: number, from: number, to: number, wide: number): boolean {
    const { land } = this.world;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    for (let k = 0; k <= 8; k++) {
      const by = from + ((to - from) * k) / 8;
      for (const out of [-wide, 0, wide]) {
        const [px, pz] = [x + sin * by + cos * out, z + cos * by - sin * out];
        if (land.deck(px, pz) || land.ground(px, pz) > land.tide(px, pz) - KEEL) return false;
      }
    }
    return true;
  }

  /** Is this piece of a ship still a part of a wreck? */
  lies(o: Obj): boolean {
    return this.wrecks.some((w) => w.parts.includes(o));
  }

  private readonly holds = (w: Wreck, o: Obj): boolean => o.state === State.Still && o.stands && o.whole === w.whole;

  /** Makes one wreck of each run of pieces that are left next to each other. */
  private part(w: Wreck): void {
    let run: Obj[] = [];
    const close = (): void => {
      if (run.length > 0) this.settle(w, run);
      run = [];
    };
    for (const o of w.parts) {
      if (this.holds(w, o)) run.push(o);
      else close();
    }
    close();
  }

  private settle(w: Wreck, parts: Obj[]): void {
    const [from, to] = [sliceOf(parts[0]!).from, sliceOf(parts[parts.length - 1]!).to];
    const at = (by: number): number => w.ends[0].sunk + ((w.ends[1].sunk - w.ends[0].sunk) * (by - w.from)) / (w.to - w.from);
    const end = (by: number, old: End, moved: boolean): End => {
      const [x, z] = this.along(w, by);
      const { land } = this.world;
      // Never less than nothing: at a quay the land may begin right behind it.
      const bed = w.open ? Infinity : Math.max(0, land.tide(x, z) - land.ground(x, z) - KEEL);
      const sunk = at(by);
      return { sunk, bed: Math.max(sunk, bed), broken: moved || old.broken };
    };
    const ends: [End, End] = [end(from, w.ends[0], from !== w.from), end(to, w.ends[1], to !== w.to)];
    const next: Wreck = { ...w, parts, from, to, ends, age: Math.min(w.age, FILLS), still: 0 };
    this.wrecks.push(next);
    for (const o of parts) o.lean = 0;
    ends.forEach((e, k) => {
      if (!e.broken || w.ends[k as 0 | 1].broken) return;
      const [x, z] = this.along(w, k ? to : from);
      this.hooks.splash(x, z, (parts[0]!.arch.w * parts[0]!.sx) / 2);
    });
  }

  private along(w: Wreck, by: number): [number, number] {
    return [w.x + Math.sin(w.yaw) * by, w.z + Math.cos(w.yaw) * by];
  }

  /** Lets it go down for a moment. False when it lies still. */
  private sink(w: Wreck, dt: number): boolean {
    const [aft, fore] = w.ends;
    const aground = (e: End): boolean => e.sunk >= e.bed - 1e-3;
    w.age += dt;
    if (w.open) {
      this.dive(w, dt);
      this.breathe(w, dt);
      return true;
    }
    if (aground(aft) && aground(fore)) {
      w.still += dt;
      if (!w.adrift || w.still < PAUSE) return false;
      w.mud += MUD * dt;
      return true;
    }
    const time = LEAST + EACH * (w.to - w.from);
    const filled = clamp(w.age / FILLS, 0.1, 1);
    // When both ends are broken, or none is, it goes down level.
    const level = aft.broken === fore.broken;
    for (const [e, other] of [[aft, fore], [fore, aft]] as const) {
      if (aground(e)) continue;
      const times = level ? 1 : e.broken ? BROKEN : aground(other) ? AFTER : SOUND;
      const left = e.bed - e.sunk;
      const v = Math.max(CREEP, (e.bed / time) * times * filled * Math.min(1, left / SOFT));
      e.sunk = Math.min(e.bed, e.sunk + v * dt);
    }
    this.breathe(w, dt);
    return true;
  }

  /** On open water: the heavy end goes down until the ship stands steeply, and from then on takes the other one along. */
  private dive(w: Wreck, dt: number): void {
    const [aft, fore] = w.ends;
    const long = w.to - w.from;
    const time = DOWN + LONGER * long;
    // When both ends are broken, or none is, one of them is heavier all the same.
    const nose = aft.broken === fore.broken ? w.side > 0 : fore.broken;
    const [heavy, light] = nose ? [fore, aft] : [aft, fore];
    const steep = Math.min(STEEP * long, STANDS * w.tall);
    const stands = clamp((heavy.sunk - light.sunk) / steep, 0, 1);
    const filled = clamp(w.age / FILLS, 0.1, 1);
    const hurry = 1 + (HURRIES - 1) * clamp(light.sunk - HIDDEN * w.tall, 0, 1);
    const slow = ((w.tall * HIDDEN) / (time * (1 - DIVES))) * clamp(stands * 1.1, 0.12, 1) * hurry;
    const fast = w.tall / (time * DIVES);
    light.sunk += slow * filled * dt;
    heavy.sunk += (slow + (fast - slow) * clamp((1 - stands) * 5, 0, 1)) * filled * dt;
  }

  /** The water foams where it is broken, and air comes up along its sides. */
  private breathe(w: Wreck, dt: number): void {
    const wide = (w.parts[0]!.arch.w * w.parts[0]!.sx) / 2;
    const torn = w.ends[0].broken ? (w.ends[1].broken ? 2 : 1) : w.ends[1].broken ? 1 : 0;
    for (w.fizz -= dt; w.fizz <= 0; w.fizz += BUBBLE) {
      const n = w.bubbles++;
      const some = hash01(n, Math.round(w.x), Math.round(w.z));
      const other = hash01(n, 7);
      if (torn > 0 && n % 4 > 0) {
        // In front of the wall that is open to the sea.
        const aft = torn === 2 ? n % 2 === 0 : w.ends[0].broken;
        const [x, z] = this.along(w, aft ? w.from - 1.5 : w.to + 1.5);
        const out = (some * 2 - 1) * wide;
        this.hooks.bubbles(x + Math.cos(w.yaw) * out, z - Math.sin(w.yaw) * out, 2 + 3 * other);
        continue;
      }
      const [x, z] = this.along(w, w.from + (w.to - w.from) * some);
      const out = (other < 0.5 ? -1 : 1) * (wide + 0.6);
      this.hooks.bubbles(x + Math.cos(w.yaw) * out, z - Math.sin(w.yaw) * out, 1.3);
    }
  }

  /** Every piece on the line between the two ends, all turned the same way. */
  private place(w: Wreck): void {
    const [aft, fore] = w.ends;
    const long = w.to - w.from;
    const slope = Math.asin(clamp((fore.sunk - aft.sunk) / long, -0.5, 0.5));
    const deep = w.open ? w.tall : (aft.bed + fore.bed) / 2;
    const roll = deep > 0 ? w.side * LIST * clamp((aft.sunk + fore.sunk) / 2 / deep, 0, 1) : 0;
    const middle = (w.from + w.to) / 2;
    // Around the way it looks, then the nose down, then over to its side.
    const [cy, sy] = [Math.cos(w.yaw / 2), Math.sin(w.yaw / 2)];
    const [cp, sp] = [Math.cos(slope / 2), Math.sin(slope / 2)];
    const [cr, sr] = [Math.cos(roll / 2), Math.sin(roll / 2)];
    const [ax, ay, az, aw] = [cy * sp, sy * cp, -sy * sp, cy * cp];
    for (const o of w.parts) {
      const { from, to } = sliceOf(o);
      const by = (from + to) / 2 - middle;
      const [x, z] = this.along(w, middle + by * Math.cos(slope));
      o.x = x;
      o.z = z;
      o.y = -(aft.sunk + fore.sunk) / 2 - by * Math.sin(slope) - w.mud;
      o.qx = ax * cr + ay * sr;
      o.qy = ay * cr - ax * sr;
      o.qz = az * cr + aw * sr;
      o.qw = aw * cr - az * sr;
      this.world.stage.moved(o);
    }
  }

  /** Has it gone so deep that nothing of it is left to be seen? */
  private gone(w: Wreck): boolean {
    if (w.open) return Math.min(w.ends[0].sunk, w.ends[1].sunk) > w.tall * NOTHING;
    return w.parts.every((o) => o.y + o.arch.h * o.sy < -CLEAR - 1);
  }
}

/** Does something reach up to where a boat would run into it? */
export const shoals = (o: Obj): boolean => o.y + (o.stands ? o.arch.h * o.sy : 0) > -CLEAR;
