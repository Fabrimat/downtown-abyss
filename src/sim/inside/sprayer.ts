/**
 * The machine before the anteroom. It rests, warns, and then sprays in the direction it has taken, without
 * turning. It aims where the nearest hole will be when the warning is over, if that one goes on as it does: who
 * looks turns aside, who does not runs into it. Whoever is in the cone narrows.
 */
import { clamp, turnTo } from '../../core/math';
import type { Source } from '../difficulty';
import { INSIDE, SPRAYER } from './numbers';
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
    if (this.phase === 'rest') this.watch(dt, room, visitors, tuning);
    else if (this.phase === 'warn') {
      // It has arrived at its aim when the warning is over.
      const off = turnTo(this.yaw, this.aim);
      this.turn(off, Math.max(SPRAYER.turn * dt, (Math.abs(off) * dt) / Math.max(dt, this.warning - this.t + dt)));
      if (this.t < this.warning - 1e-6) return;
      this.yaw = this.aim;
      this.phase = 'spray';
      this.t = 0;
      this.told.clear();
    } else {
      for (const who of visitors) {
        if (who.out || !this.covers(who)) continue;
        who.r = Math.max(INSIDE.least, who.r * (1 - SPRAYER.narrow * tuning.force * dt));
        who.hurt += dt;
        if (this.told.has(who)) continue;
        this.told.add(who);
        on('hit', post, who);
      }
      if (this.t < SPRAYER.spray - 1e-6) return;
      this.phase = 'rest';
      this.t = 0;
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
