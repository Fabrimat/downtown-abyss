/**
 * The machine before the anteroom. It rests, warns, and then sprays in the direction it has taken, without
 * turning. It aims where the nearest hole will be when the warning is over, if that one goes on as it does: who
 * looks turns aside, who does not runs into it. Whoever is in the cone narrows.
 *
 * A hole that sits on the machine is fought off without a warning: the blow goes straight into it, narrows it and
 * drives it away. Who holds against it takes the machine, who lets go is pushed off and starts again.
 */
import { clamp, turnTo } from '../../core/math';
import type { Source } from '../difficulty';
import { INSIDE, REACH, SPRAYER, THINGS } from './numbers';
import type { Room, RoomEvent, Visitor } from './room';

export class Sprayer {
  phase: 'rest' | 'warn' | 'spray' = 'rest';
  /** Seconds in this phase, and how long the warning under way lasts. */
  t = 0;
  warning: number = SPRAYER.warn;
  /** Which way it looks, 0 at +z, and which way the cone of this blow goes. */
  yaw = 0;
  aim = 0;
  x = 0;
  z = 0;
  /** Its thing in the hall: below zero when there is none. Unset until the first step. */
  private post: number | undefined;
  private level = 0;
  private readonly told = new Set<Visitor>();

  /** Is this hole in the cone of the blow under way, or of the one that is announced? */
  covers(who: Visitor): boolean {
    const dx = who.x - this.x;
    const dz = who.z - this.z;
    const along = dx * Math.sin(this.aim) + dz * Math.cos(this.aim);
    const side = Math.abs(dx * Math.cos(this.aim) - dz * Math.sin(this.aim));
    const skin = who.r * SPRAYER.skin;
    return who.floor === this.level && along > 0 && Math.hypot(dx, dz) <= SPRAYER.range + skin && side <= along * Math.tan(SPRAYER.half) + skin;
  }

  update(
    dt: number,
    room: Room,
    visitors: readonly Visitor[],
    tuning: Source['tuning'],
    on: (e: RoomEvent, thing: number, who: Visitor) => void,
  ): void {
    if (this.post === undefined) this.stand(room);
    const post = this.post!;
    if (post < 0 || room.gone[post]) {
      this.phase = 'rest';
      this.t = 0;
      return;
    }
    this.t += dt;
    const sitting = visitors.filter((who) => this.under(who));
    if (sitting.length) this.fight(dt, post, sitting, tuning, on);
    else if (this.phase === 'rest') this.watch(dt, room, visitors, tuning);
    else if (this.phase === 'warn') {
      // It has arrived at its aim when the warning is over.
      const off = turnTo(this.yaw, this.aim);
      this.turn(off, Math.max(SPRAYER.turn * dt, (Math.abs(off) * dt) / Math.max(dt, this.warning - this.t + dt)));
      if (this.t < this.warning - 1e-6) return;
      this.yaw = this.aim;
      this.blow(post, visitors[0]!, on);
    } else {
      for (const who of visitors) {
        if (who.out || !this.covers(who)) continue;
        this.wet(dt, post, who, tuning, on);
      }
      if (this.t < SPRAYER.spray - 1e-6) return;
      this.phase = 'rest';
      this.t = 0;
    }
  }

  /** Is the machine under this hole? */
  private under(who: Visitor): boolean {
    const { a, b } = THINGS.sprayer;
    const dx = Math.max(0, Math.abs(who.x - this.x) - a);
    const dz = Math.max(0, Math.abs(who.z - this.z) - b);
    return !who.out && who.floor === this.level && Math.hypot(dx, dz) < who.r * REACH;
  }

  private blow(post: number, who: Visitor, on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    this.phase = 'spray';
    this.t = 0;
    this.told.clear();
    on('spray', post, who);
  }

  private wet(dt: number, post: number, who: Visitor, tuning: Source['tuning'], on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    who.r = Math.max(INSIDE.least, who.r * (1 - SPRAYER.narrow * tuning.force * dt));
    who.hurt += dt;
    if (this.told.has(who)) return;
    this.told.add(who);
    on('hit', post, who);
  }

  /** At the holes that sit on it: into them, and away with them. */
  private fight(dt: number, post: number, holes: readonly Visitor[], tuning: Source['tuning'], on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    if (this.phase !== 'spray') this.blow(post, holes[0]!, on);
    for (const who of holes) {
      const dx = who.x - this.x;
      const dz = who.z - this.z;
      const d = Math.hypot(dx, dz);
      // Dead in the middle there is no way out to tell: then the way it looks.
      const nx = d > 0.05 ? dx / d : Math.sin(this.yaw);
      const nz = d > 0.05 ? dz / d : Math.cos(this.yaw);
      this.aim = this.yaw = Math.atan2(nx, nz);
      const push = SPRAYER.push * who.r * tuning.force * dt;
      who.x += nx * push;
      who.z += nz * push;
      this.wet(dt, post, who, tuning, on);
    }
  }

  private stand(room: Room): void {
    this.post = -1;
    let i = 0;
    room.interior.floors.forEach((floor, level) => {
      for (const thing of floor.things) {
        if (thing.kind === 'sprayer' && this.post! < 0) {
          this.post = i;
          this.level = level;
          this.x = thing.x;
          this.z = thing.z;
        }
        i++;
      }
    });
  }

  private turn(off: number, most: number): void {
    this.yaw += clamp(off, -most, most);
  }

  /** Follows the nearest hole within reach with its nozzle, and once it has rested takes aim at it. */
  private watch(dt: number, room: Room, visitors: readonly Visitor[], tuning: Source['tuning']): void {
    let who: Visitor | null = null;
    let near: number = SPRAYER.range;
    for (const v of visitors) {
      const d = Math.hypot(v.x - this.x, v.z - this.z);
      if (v.out || v.floor !== this.level || d > near) continue;
      who = v;
      near = d;
    }
    if (!who) return;
    if (this.t < SPRAYER.rest - 1e-6 && room.time > SPRAYER.rest) {
      this.turn(turnTo(this.yaw, Math.atan2(who.x - this.x, who.z - this.z)), SPRAYER.turn * dt);
      return;
    }
    this.warning = SPRAYER.warn * tuning.warning;
    const floor = room.interior.floors[this.level]!;
    const x = clamp(who.x + who.vx * this.warning, -floor.w / 2, floor.w / 2);
    const z = clamp(who.z + who.vz * this.warning, -floor.d / 2, floor.d / 2);
    // One that will be out of reach by then is let go.
    if (Math.hypot(x - this.x, z - this.z) > SPRAYER.range) return;
    this.aim = Math.atan2(x - this.x, z - this.z);
    this.phase = 'warn';
    this.t = 0;
  }
}
