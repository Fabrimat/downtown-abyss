/**
 * Who sits on two wheels. A rider is a person of their own: they go where their saddle goes, but the hole
 * can take one without the other. Whoever loses the vehicle is thrown off, gets up and runs.
 */
import type { Rng } from '../core/rng';
import { hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Act, AID, HOLD, JOB, ageOf, type Role } from './folk';
import { ALIT, type People } from './people';
import { State, type Obj, type World } from './world';

interface Seat {
  /** Metres in front of the middle of the vehicle. */
  readonly at: number;
  readonly act: Act;
}

/** The first one drives. */
const SEATS: Readonly<Partial<Record<ArchKey, readonly Seat[]>>> = {
  scooter: [{ at: -0.28, act: Act.Scoot }, { at: -0.64, act: Act.Pillion }],
  delivery: [{ at: -0.28, act: Act.Scoot }],
  motorbike: [{ at: -0.28, act: Act.Motor }, { at: -0.68, act: Act.Pillion }],
  cruiser: [{ at: -0.3, act: Act.Cruise }, { at: -0.68, act: Act.Pillion }],
  cycle: [{ at: -0.23, act: Act.Pedal }],
  familybike: [{ at: -0.23, act: Act.Pedal }],
  cargobike: [{ at: -0.51, act: Act.Pedal }],
  racer: [{ at: -0.24, act: Act.Race }],
};

const CLOTHES = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0xf2efe6, 0x5a4a78, 0x2f3c4f, 0x8c8f99] as const;

/** Who takes a bicycle through the city. */
const TOWN: readonly Role[] = ['casual', 'smart', 'office', 'shopper', 'casual', 'nurse', 'tourist'];
/** Metres per second from which nobody lands on their feet. */
const THROWN = 2.5;

/** Does somebody sit on it, in the open? */
export function saddled(key: ArchKey): boolean {
  return SEATS[key] !== undefined;
}

export function seatsOf(key: ArchKey): number {
  return SEATS[key]?.length ?? 0;
}

export class Saddles {
  /** Everybody who sits on something now. `carrier` is what they sit on, `offset` how far in front of its middle. */
  readonly riders: Obj[] = [];
  people: People | null = null;
  private born = 0;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
  ) {}

  /** Puts `n` people on a vehicle. */
  mount(o: Obj, n: number): void {
    const seats = SEATS[o.arch.key];
    if (!seats) return;
    for (const seat of seats.slice(0, n)) {
      const p = this.world.spawn(ARCH.person, o.x, o.z, 0, 1, 1, 1, this.rng.pick(CLOTHES), State.Driven);
      const role = seat.act === Act.Race ? 'racer' : seat.act === Act.Pedal ? this.rng.pick(TOWN) : 'biker';
      // Children are too small for these.
      do p.look = hash(this.world.seed, ++this.born, 47);
      while (ageOf(p.look, role, 'none') === 'child');
      p.job = JOB[role];
      p.aid = AID.none;
      p.held = HOLD.none;
      p.act = seat.act;
      p.carrier = o;
      p.offset = seat.at;
      p.lean = 0;
      this.riders.push(p);
      this.put(p);
    }
  }

  /** The same person gets on again, to drive it. */
  seat(p: Obj, o: Obj): void {
    const seat = SEATS[o.arch.key]?.[0];
    if (!seat) return;
    p.act = seat.act;
    p.carrier = o;
    p.offset = seat.at;
    p.lean = 0;
    this.riders.push(p);
    this.put(p);
  }

  /** The vehicle has moved. */
  carry(o: Obj): void {
    for (const p of this.riders) if (p.carrier === o) this.put(p);
  }

  /** Is anybody left who drives it? */
  driven(o: Obj): boolean {
    const first = SEATS[o.arch.key]?.[0]?.act;
    return this.riders.some((p) => p.carrier === o && p.act === first);
  }

  /** The vehicle goes away out of sight, and they with it. */
  vanish(o: Obj): void {
    for (let k = this.riders.length - 1; k >= 0; k--) {
      const p = this.riders[k]!;
      if (p.carrier !== o) continue;
      this.riders.splice(k, 1);
      this.world.destroy(p);
    }
  }

  /** One of them is somewhere else now, for example on the way down. */
  leave(p: Obj): void {
    const k = this.riders.indexOf(p);
    if (k >= 0) this.riders.splice(k, 1);
    p.carrier = null;
    p.act = Act.Free;
  }

  /** The vehicle falls over or is gone. Fast, they fly on for a bit. Slow, they get off and run, or walk away when they are `calm`. */
  spill(o: Obj, vx: number, vz: number, calm = false): void {
    const v = Math.hypot(vx, vz);
    for (let k = this.riders.length - 1; k >= 0; k--) {
      const p = this.riders[k]!;
      if (p.carrier !== o) continue;
      this.leave(p);
      const w = this.people?.startle(p, true, calm);
      if (!w) this.world.destroy(p);
      else if (v > THROWN) this.people!.knock(w, vx / v, vz / v, v);
      // Whoever drives behind them has seen it.
      else w.alit = ALIT;
    }
  }

  private put(p: Obj): void {
    const o = p.carrier!;
    const yaw = yawOf(o);
    p.x = o.x + Math.sin(yaw) * p.offset;
    p.z = o.z + Math.cos(yaw) * p.offset;
    p.y = 0;
    p.setYaw(yaw);
    this.world.stage.moved(p);
  }
}

export function yawOf(o: Obj): number {
  return Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy));
}
