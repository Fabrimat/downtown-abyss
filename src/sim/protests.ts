/**
 * Protests: now and then some people stand somewhere with placards, for a cause that only this world knows. Whoever takes
 * part walks there from out of sight, and walks away again. The tent and the table go up when the first ones are there,
 * and are folded away at the end. See docs/tuning.md for the numbers.
 *
 * Luck of its own, so that nothing else in a run is different because of them.
 */
import { TAU } from '../core/math';
import { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Act, HOLD } from './folk';
import type { People, Walker } from './people';
import { corner } from './plan/streets';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/** What they are for or against. Each of them has a sign of the same name, see folk.ts. The second are the hole's fans. */
export const CAUSES = ['noholes', 'holelove', 'nocork', 'sadcone', 'coffeeclock', 'benchbird', 'lampmiss', 'moredonuts'] as const;
export type Cause = (typeof CAUSES)[number];
const FANS = CAUSES.indexOf('holelove');

/** `sign`: they have gathered near by. `wary`: they have seen the hole. `cheer`: so have its fans. */
export type ProtestEvent = 'sign' | 'wary' | 'cheer';

export interface ProtestHooks {
  protest(e: ProtestEvent, x: number, z: number, cause: Cause): void;
}

/** Seconds of play before the first one could come, then until it does, and between two, at least and at most. */
export const SOONEST = 180;
export const FIRST = [240, 540] as const;
export const CALM = [600, 900] as const;
/** So much sooner near an office of the Department and in the middle of a town. */
export const EAGER = 1.4;
const NEAR_OFFICE = 200;
/** So long they stay when nothing happens. */
export const STAY = [120, 180] as const;
/** So many go to a sit-in, and with fewer it is none. */
export const SITIN = 14;
export const FEWEST = 7;
const AGAIN = 12;
const GATHER = 40;
/** From how far beyond its rim they notice the hole, and how long fans follow it. */
const NOTICE = 16;
const FOLLOW = 30;
/** Seconds to put up the tent and the table, or to fold them. */
const RAISE = 2;

type Phase = 'gather' | 'stand' | 'wary' | 'follow' | 'leave';

interface Member {
  w: Walker;
  n: number;
  x: number;
  z: number;
}

interface Thing {
  o: Obj;
  serial: number;
  /** Seconds since it began to go up. */
  up: number;
  tall: number;
}

interface Spot {
  x: number;
  z: number;
  /** Which way they face. */
  yaw: number;
}

export interface Protest extends Spot {
  cause: number;
  phase: Phase;
  /** Seconds in this phase, and seconds it may still last. */
  t: number;
  left: number;
  readonly members: Member[];
  readonly things: Thing[];
  /** Has anybody said that they are here? */
  told: boolean;
  /** Have they been here since the hole last went far away, or since the run was taken up? */
  came: boolean;
}

const UNSUITED = /church|hospital/;

export class Protests {
  on: Protest | null = null;
  /** Seconds of play until the next one. */
  next: number;
  private readonly rng: Rng;

  constructor(
    private readonly world: World,
    private readonly people: People,
    seed: number,
    private readonly hooks: ProtestHooks,
  ) {
    this.rng = new Rng(seed);
    this.next = SOONEST + this.rng.range(...FIRST);
  }

  /** `busy`: something large is going on, so nothing new begins. `range`: how far one sees. */
  update(dt: number, h: { x: number; z: number; r: number }, range: number, busy: boolean): void {
    if (this.on) return this.go(this.on, dt, h, range);
    if (busy) return;
    this.next -= dt * (this.next > 0 && this.eager(h) ? EAGER : 1);
    if (this.next <= 0 && !this.start(h, range)) this.next = AGAIN;
  }

  private eager(h: { x: number; z: number }): boolean {
    const area = this.world.cutter.areaAt(h.x, h.z);
    if (area === 'downtown' || area === 'oldtown') return true;
    for (const q of this.world.offices.values()) if (Math.hypot(q.x - h.x, q.z - h.z) < NEAR_OFFICE) return true;
    return false;
  }

  /** Begins one somewhere around. `close`: the developer tools want it in view. */
  start(h: { x: number; z: number; r: number }, range: number, close = false): boolean {
    if (this.on) return false;
    const from = close ? 0.3 : 0.7;
    for (const spot of this.spots(h, range * from, range * 1.05)) {
      const p = this.make(spot, this.rng.int(CAUSES.length), this.rng.range(...STAY));
      if (!this.gather(p, h, range)) continue;
      this.on = p;
      return true;
    }
    return false;
  }

  private make(spot: Spot, cause: number, left: number): Protest {
    return { x: spot.x, z: spot.z, yaw: spot.yaw, cause, left, phase: 'gather', t: 0, members: [], things: [], told: false, came: false };
  }

  /** Before the offices first, then on squares. The nearest to the middle of the wanted ring are not sorted: luck picks. */
  private *spots(h: { x: number; z: number }, least: number, most: number): Generator<Spot> {
    const d = (x: number, z: number): number => Math.hypot(x - h.x, z - h.z);
    const { cutter } = this.world;
    for (const q of this.world.offices.values()) {
      if (d(q.x, q.z) < least || d(q.x, q.z) > most) continue;
      // Towards the road: on whichever side of the front it is.
      for (const side of [1, -1]) {
        const [nx, nz] = [-q.dz * side, q.dx * side];
        let k = 1;
        while (k < 14 && !cutter.onRoad(q.x + nx * k, q.z + nz * k)) k++;
        if (k < 3 || k >= 14) continue;
        const spot = { x: q.x + nx * Math.min(k - 2, 3), z: q.z + nz * Math.min(k - 2, 3), yaw: Math.atan2(-nx, -nz) };
        if (this.suits(spot)) yield spot;
      }
    }
    for (let tries = 0; tries < 12; tries++) {
      const a = this.rng.range(0, TAU);
      const r = this.rng.range(least, most);
      for (const l of cutter.lines(h.x + Math.cos(a) * r, h.z + Math.sin(a) * r)) {
        if (l.kind !== 'link' && l.kind !== 'street') continue;
        const j = cutter.junction(l.a);
        if (j.rail || j.arms.length < 3) continue;
        const [cx, cz] = corner(j, this.rng.int(j.arms.length));
        const dx = cx - l.a.x;
        const dz = cz - l.a.z;
        const len = Math.hypot(dx, dz) || 1;
        const spot = { x: cx + (dx / len) * 6, z: cz + (dz / len) * 6, yaw: Math.atan2(-dx, -dz) };
        if (d(spot.x, spot.z) >= least && d(spot.x, spot.z) <= most && this.suits(spot)) yield spot;
        break;
      }
    }
  }

  private suits(s: Spot): boolean {
    if (!this.world.chunkAt(s.x, s.z) || !this.free(s.x, s.z, 1)) return false;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const o of this.world.chunkAt(s.x + i * CH, s.z + j * CH)?.objs ?? []) if (o && UNSUITED.test(o.arch.key) && Math.hypot(o.x - s.x, o.z - s.z) < 30) return false;
      }
    }
    return true;
  }

  private free(x: number, z: number, r: number): boolean {
    return !this.world.solids.hit(x, z, r) && !this.world.cutter.onRoad(x, z) && !this.world.open(x, z);
  }

  /** Where `a` metres to the right and `b` ahead of the middle are. */
  private at(p: Spot, a: number, b: number): [number, number] {
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    return [p.x + c * a + s * b, p.z - s * a + c * b];
  }

  /** Calls them there. Each sets out from somewhere nobody sees, and not so far away that they are taken off again. */
  private gather(p: Protest, h: { x: number; z: number }, range: number): boolean {
    const from = (x: number, z: number): boolean => Math.hypot(x - h.x, z - h.z) < range * 1.15 + 6;
    for (let k = 0; k < SITIN * 2 && p.members.length < SITIN; k++) {
      // Two loose rows along the front, filled from the middle.
      const a = ((k % 2 ? 1 : -1) * Math.ceil((k % 14) / 2) * 1.15) + this.rng.range(-0.25, 0.25);
      const b = (k < 14 ? 0 : -1.3) + this.rng.range(-0.25, 0.25);
      const [x, z] = this.at(p, a, b);
      if (!this.free(x, z, 0.4)) continue;
      const w = this.people.member(x, z, HOLD[CAUSES[p.cause]!], from);
      if (w) p.members.push({ w, n: w.n, x, z });
    }
    if (p.members.length >= FEWEST) return (p.came = true);
    // Too few could come unseen: those few go on as anybody.
    for (const m of p.members) this.people.dismiss(m.w);
    p.members.length = 0;
    return false;
  }

  private go(p: Protest, dt: number, h: { x: number; z: number; r: number }, range: number): void {
    p.t += dt;
    p.left -= dt;
    const far = Math.hypot(p.x - h.x, p.z - h.z);
    let broken = false;
    for (let k = p.members.length - 1; k >= 0; k--) {
      const { w, n } = p.members[k]!;
      // Eaten, taken off the streets, or running.
      if (!w.active || w.n !== n) p.members.splice(k, 1);
      else if (!w.sent && p.phase !== 'leave') {
        // Running from the hole takes all of them along. A car that runs into one does not.
        broken ||= Math.hypot(w.obj.x - h.x, w.obj.z - h.z) < h.r * 1.5 + 9;
        p.members.splice(k, 1);
      }
    }
    this.raise(p, dt);
    if (p.phase === 'leave') {
      if (p.things.length === 0) this.end();
      return;
    }
    // Fans who take fright go on their own, the others all at once.
    if (broken && p.cause !== FANS) return this.scatter(p);
    if (p.members.length === 0) {
      // Nobody is here, but it still goes on: they come back when one comes near, as after a run has been put away.
      if (far > range) p.came = false;
      // Gone right in front of the hole: it has had them.
      if (p.left <= 0 || (p.came && far < range * 0.5)) return this.turn(p, 'leave');
      if (p.t < AGAIN || far > range * 1.05) return;
      p.t = 0;
      if (this.gather(p, h, range)) p.phase = 'gather';
      return;
    }
    let there = 0;
    for (const m of p.members) {
      // Fans are not afraid of it, from the moment they set out.
      m.w.keen = p.cause === FANS;
      if (m.w.mode !== 'busy') continue;
      there++;
      m.w.face = p.phase === 'gather' || p.phase === 'stand' ? p.yaw : Math.atan2(h.x - m.w.obj.x, h.z - m.w.obj.z);
    }
    if (there > 0 && p.things.length === 0 && (p.phase === 'gather' || p.phase === 'stand')) this.pitch(p);
    if (!p.told && there >= FEWEST / 2) {
      p.told = true;
      this.hooks.protest('sign', p.x, p.z, CAUSES[p.cause]!);
    }
    const sees = far < h.r + NOTICE;
    if (p.phase === 'gather' || p.phase === 'stand') {
      if (p.phase === 'gather' && (there === p.members.length || p.t > GATHER)) this.turn(p, 'stand');
      if (sees) {
        const fans = p.cause === FANS;
        this.turn(p, fans ? 'follow' : 'wary');
        this.hooks.protest(fans ? 'cheer' : 'wary', p.x, p.z, CAUSES[p.cause]!);
      } else if (p.left <= 0) this.leave(p);
    } else if (p.phase === 'wary') {
      for (const m of p.members) if (m.w.mode === 'busy') m.w.obj.act = Act.Point;
      // First they point, then a few steps back, and then nothing holds them.
      if (p.t > 2.5 && p.t - dt <= 2.5) {
        for (const m of p.members) {
          const { x, z } = m.w.obj;
          const d = Math.hypot(x - h.x, z - h.z) || 1;
          const [bx, bz] = [x + ((x - h.x) / d) * 3, z + ((z - h.z) / d) * 3];
          if (this.free(bx, bz, 0.4)) this.people.send(m.w, bx, bz);
        }
      }
      if (p.t > 6 && sees) this.scatter(p);
      else if (p.t > 9) this.leave(p);
    } else {
      for (const [k, m] of p.members.entries()) {
        if (m.w.mode === 'busy') m.w.obj.act = k % 3 ? Act.Wave : Act.Dance;
        // Each to its own place around the rim, again and again while the hole moves.
        if (Math.floor(p.t / 1.5 + k / 7) === Math.floor((p.t - dt) / 1.5 + k / 7)) continue;
        // On its own side of the hole, so that nobody has to cross it.
        const a = Math.atan2(m.w.obj.z - h.z, m.w.obj.x - h.x) + ((k % 3) - 1) * 0.15;
        const d = h.r + 4.5 + (k % 3);
        const [x, z] = [h.x + Math.cos(a) * d, h.z + Math.sin(a) * d];
        const { x: mx, z: mz } = m.w.obj;
        // As near as there is pavement: often it is out in the road, and they do not step into that.
        for (let f = 1; f > 0.1; f -= 0.2) {
          const [tx, tz] = [mx + (x - mx) * f, mz + (z - mz) * f];
          if (!this.free(tx, tz, 0.4)) continue;
          if (Math.hypot(tx - mx, tz - mz) > 1) this.people.send(m.w, tx, tz);
          break;
        }
      }
      if (p.t > FOLLOW) this.leave(p);
    }
  }

  private turn(p: Protest, phase: Phase): void {
    p.phase = phase;
    p.t = 0;
  }

  /** All run. What they have put up stays where it is, and so does whatever falls from their hands. */
  private scatter(p: Protest): void {
    for (const m of p.members) this.people.rout(m.w);
    this.end();
  }

  /** They have had their say, and walk off with their signs. */
  private leave(p: Protest): void {
    for (const m of p.members) {
      m.w.keen = false;
      this.people.dismiss(m.w);
    }
    this.turn(p, 'leave');
  }

  private end(): void {
    this.on = null;
    this.next = this.rng.range(...CALM);
  }

  private pitch(p: Protest): void {
    // Wherever there is room for them, at the ends of the rows or behind them.
    const put = (key: ArchKey, places: readonly (readonly [number, number])[]): void => {
      for (const [a, b] of places) {
        const [x, z] = this.at(p, a, b);
        if (!this.free(x, z, ARCH[key].d / 2)) continue;
        const o = this.world.spawn(ARCH[key], x, z, p.yaw, 1, 0.05, 1, key === 'tent' ? 0xd2473f : 0xa9764a, State.Still);
        this.world.abandon(o);
        p.things.push({ o, serial: o.serial, up: 0, tall: 1 });
        return;
      }
    };
    put('tent', [[-9.5, -0.5], [9.5, -0.5], [-5, -3], [5, -3], [0, -3.5], [-6, 2.5], [6, 2.5]]);
    put('beertable', [[9, 0], [-9, 0], [3, -2.8], [-3, -2.8], [2.5, 1.8], [-2.5, 1.8]]);
  }

  /** They go up one after the other, and come down again in the same way. */
  private raise(p: Protest, dt: number): void {
    for (let k = p.things.length - 1; k >= 0; k--) {
      const t = p.things[k]!;
      // Eaten, or somebody else's by now.
      if (t.o.serial !== t.serial || t.o.state !== State.Still) {
        p.things.splice(k, 1);
        continue;
      }
      const down = p.phase === 'leave';
      if (!down) t.up = Math.min(RAISE * p.things.length, t.up + dt);
      else t.up = Math.min(t.up, RAISE + k * RAISE) - dt;
      if (down && t.up <= 0) {
        this.world.destroy(t.o);
        p.things.splice(k, 1);
        continue;
      }
      const tall = Math.max(0.05, Math.min(1, t.up / RAISE - (down ? 0 : k)));
      if (tall === t.tall && t.o.sy === tall) continue;
      t.o.sy = t.tall = tall;
      this.world.stage.moved(t.o);
    }
  }

  /** What is kept with a run: when the next one comes, the dice, and the one that is going on. */
  save(): number[] {
    const p = this.on;
    const out = [this.next, this.rng.state];
    return p && p.phase !== 'leave' && p.left > 0 ? [...out, p.cause, p.x, p.z, p.yaw, p.left] : out;
  }

  load(kept: readonly number[]): void {
    const [next, dice, cause, x, z, yaw, left] = kept as [number, number, number?, number?, number?, number?, number?];
    this.next = next;
    this.rng.state = dice;
    if (cause === undefined || !CAUSES[cause]) return;
    this.on = this.make({ x: x!, z: z!, yaw: yaw! }, cause, left!);
    this.on.told = true;
  }
}
