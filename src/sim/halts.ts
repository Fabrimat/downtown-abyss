/**
 * Places where people wait for a ride: bus and tram stops, and station platforms.
 *
 * A halt never holds references to walkers. Each walker owns one bit of `mask`, and a
 * vehicle has to renew `openAt` in every step to keep its doors open. So whatever the hole
 * takes away in the middle of it, nobody is left waiting for somebody who is gone.
 */
import { clamp } from '../core/math';
import type { Bay } from './plan/bays';
import type { Line } from './plan/net';
import { DECK as DEPTH, ON, RAMP, WAIT_AT } from './plan/platforms';
import type { Chunk, Obj } from './world';

export const DECK = 0.8;
/** Enough for two trains at the same platform. */
const MAX_DOORS = 20;

export class Halt {
  /** Its chunk has been unloaded. */
  gone = false;
  /** One bit per place in the queue. */
  mask = 0;
  /** Step number in which a vehicle last held its doors open here. */
  openAt = -10;
  /** Step number in which a bus last stood here, with open doors or not. */
  busAt = -10;
  doors = 0;
  /** People get into a bus one after the other: nobody else sets out before this time. */
  nextAt = 0;
  readonly doorX = new Float64Array(MAX_DOORS);
  readonly doorZ = new Float64Array(MAX_DOORS);
  readonly carriers: (Obj | null)[] = new Array<Obj | null>(MAX_DOORS).fill(null);

  constructor(
    readonly chunk: Chunk,
    readonly kind: 'bus' | 'tram' | 'rail',
    /** Shelter or platform, as an index into the objects of the chunk. */
    readonly item: number,
    /** 1 on the right hand side of its line, -1 on the left. So this is also the direction of travel. */
    readonly side: number,
    /** Middle of the queue. */
    readonly x: number,
    readonly z: number,
    /** Direction of the queue. */
    readonly ux: number,
    readonly uz: number,
    readonly places: number,
    /** Metres from the start of the line to the middle of the stop, in driving direction. */
    readonly s: number,
    /** The street or the railway it belongs to. */
    readonly line: Line,
    /** Metres along (ux, uz) from the middle to the stairs or the hall. 0 where the street is the only way. */
    readonly way = 0,
    /** How it lies beside a cycle path, or null where there is none. */
    readonly bay: Bay | null = null,
    /** Half the length of the platform on which one waits here, without its ramps. 0 where one waits on the ground. */
    readonly flat = 0,
  ) {}

  /** How high somebody stands at a place: on the platform of the stop, going up its ramp, or beside it on the ground. */
  rise(x: number, z: number): number {
    if (!this.flat || !this.standing) return 0;
    const [dx, dz] = [x - this.x, z - this.z];
    // Metres from the queue away from the track.
    const back = (dz * this.ux - dx * this.uz) * this.side;
    if (back < -WAIT_AT || back > DEPTH - WAIT_AT) return 0;
    return ON * clamp((this.flat + RAMP - Math.abs(dx * this.ux + dz * this.uz)) / RAMP, 0, 1);
  }

  /** The shelter or the platform is still there. */
  get standing(): boolean {
    return !this.gone && this.chunk.objs[this.item] !== null;
  }

  get waiting(): boolean {
    return this.mask !== 0;
  }

  /** Takes a free place in the queue, or returns -1. */
  claim(pick: number): number {
    for (let k = 0; k < this.places; k++) {
      const n = (pick + k) % this.places;
      if (this.mask & (1 << n)) continue;
      this.mask |= 1 << n;
      return n;
    }
    return -1;
  }

  leave(place: number): void {
    this.mask &= ~(1 << place);
  }

  /** Called by a vehicle in every step in which its doors are open. */
  open(tick: number): void {
    // Two trains may stand at the same platform.
    if (this.openAt !== tick) this.doors = 0;
    this.openAt = tick;
  }

  door(x: number, z: number, carrier: Obj): void {
    if (this.doors >= MAX_DOORS) return;
    this.doorX[this.doors] = x;
    this.doorZ[this.doors] = z;
    this.carriers[this.doors] = carrier;
    this.doors++;
  }

  /** Does a bus stand here, or a tram with open doors? Cyclists may move before it does, so the step before counts too. */
  served(tick: number): boolean {
    return Math.max(this.busAt, this.kind === 'tram' ? this.openAt : -10) >= tick - 1;
  }

  /** Vehicles move before people do, so open doors always carry the number of this very step. */
  isOpen(tick: number): boolean {
    return this.openAt === tick;
  }
}
