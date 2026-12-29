/**
 * What a vehicle in the traffic pulls: a thing of its own behind it, that turns around the hook, see `Hitch` in
 * steering.ts. The one in front drives, and this only follows, so it is not one of the cars. To everybody else on
 * the road it is a `Guest` like a tram: they see it, keep their distance and do not walk into it.
 *
 * Each of the two is eaten, pushed and drawn for itself. As soon as one of them falls or slides the hook lets go, so
 * nothing is ever dragged through the air.
 */
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover } from './boxes';
import type { Kind } from './fleet';
import { banked, couple, pull, tilt, type Hitch, type Pose } from './steering';
import type { Car, Guest } from './traffic';
import type { Obj } from './world';

/** Points on its way through a junction, those behind it included, and metres between the ones behind it. */
export const POSES = 18;
export const BEYOND = 1;

/** What drives when the traffic draws a pair, what it pulls, and how. */
export interface Pair {
  /** What the two are together, also in the museum. */
  readonly whole: ArchKey;
  readonly front: ArchKey;
  readonly behind: Kind;
  readonly hitch: Hitch;
}

/** From the drawbars and the axles of the models. */
export const PULLED: Readonly<Partial<Record<ArchKey, Pair>>> = {
  tourer: { whole: 'tourer', front: 'car', behind: 'caravan', hitch: { hook: 2.1, bar: 3.1, axle: 0.57 } },
};

/** Kit of a caravan that stands on its own legs. On the road they are up. */
export const LEGS = 1;

export class Tow implements Guest {
  vx = 0;
  vz = 0;
  readonly box = new Box();
  readonly wide: number;
  readonly len: number;
  /** Metres from the middle of the one in front to the end of this one. */
  readonly tail: number;
  /** Where it is while the one in front drives through the junction ahead: x, z and nose of each pose. */
  private readonly way = new Float64Array(POSES * 4);
  private yaw = 0;
  private bank = 0;

  constructor(
    readonly obj: Obj,
    readonly car: Car,
    readonly hitch: Hitch,
  ) {
    this.wide = obj.arch.w * obj.sx;
    this.len = obj.arch.d * obj.sz;
    this.tail = hitch.hook + hitch.bar - hitch.axle + this.len / 2;
    couple(this.box, car.box, hitch);
    this.pose(0);
  }

  /** Its speed in metres per second. */
  get v(): number {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz);
  }

  /** The one in front has moved. Did this one move as well? */
  follow(dt: number): boolean {
    const { box, obj } = this;
    const { fx, fz } = box;
    pull(box, this.car.box, this.hitch);
    const dx = box.x - obj.x;
    const dz = box.z - obj.z;
    this.vx = dx / dt;
    this.vz = dz / dt;
    const right = fx * box.fz - fz * box.fx;
    const lean = banked(this.v, right / dt);
    this.bank += (lean - this.bank) * Math.min(1, dt * 5);
    if (dx === 0 && dz === 0 && right === 0 && Math.abs(this.bank) < 1e-4) return false;
    this.pose(this.bank);
    return true;
  }

  private pose(bank: number): void {
    const { box, obj } = this;
    this.yaw = Math.atan2(box.fx, box.fz);
    obj.x = box.x;
    obj.z = box.z;
    tilt(obj, this.yaw, bank);
    cover(obj, box);
  }

  /** Begins to work out its way: `front` is where the other one is at the first point, straight ahead of it or at the angle of now. */
  start(p: Pose, front: Pose, now: boolean): void {
    if (now) {
      p.x = this.box.x;
      p.z = this.box.z;
      p.fx = this.box.fx;
      p.fz = this.box.fz;
      pull(p, front, this.hitch);
    } else couple(p, front, this.hitch);
    this.keep(0, p);
  }

  /** The one in front is at the next point. */
  next(k: number, p: Pose, front: Pose): void {
    pull(p, front, this.hitch);
    this.keep(k, p);
  }

  private keep(k: number, p: Pose): void {
    const { way } = this;
    way[k * 4] = p.x;
    way[k * 4 + 1] = p.z;
    way[k * 4 + 2] = p.fx;
    way[k * 4 + 3] = p.fz;
  }

  /** The ground that it covers at one of those points, and a little around it. */
  at(k: number, apart: number, b: Box): Box {
    const { way } = this;
    b.x = way[k * 4]!;
    b.z = way[k * 4 + 1]!;
    b.fx = way[k * 4 + 2]!;
    b.fz = way[k * 4 + 3]!;
    b.hw = this.wide / 2 + apart;
    b.hd = this.len / 2 + apart;
    return b;
  }
}

/** For what a pair as a whole needs on the road. */
export const spanOf = (key: ArchKey): number => {
  const pair = PULLED[key];
  if (!pair) return ARCH[key].d;
  const { hook, bar, axle } = pair.hitch;
  return ARCH[pair.front].d / 2 + hook + bar - axle + ARCH[pair.behind].d / 2;
};
