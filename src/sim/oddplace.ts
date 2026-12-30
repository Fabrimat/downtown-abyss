/** What all of the odd things that a town is proud of have in common, see oddities.ts and curios.ts. */
import { ARCH, type ArchKey } from './archetypes';
import type { People } from './people';
import type { Odd, OddKey } from './plan/oddities';
import { siteOf } from './plan/site';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/**
 * `wool`, `cuckoo` and all other kinds: here is the largest one in the world, and with a 2 the second largest.
 * `roll`: the ball is on its way. `rest`: nothing is left on it. `caught`: the hole has got it. `thread`: and all of the thread.
 * `chime`: the clock has lost count. `call`: the bird says so. `swansong`: the clock is in the hole.
 * `push`: the first stone falls. `stone`: one more. `slam`: the last one. `row`: and nobody has left out any.
 * `flip`: the pancake is in the air. `flop`: it has come down. `treat`: into the hole.
 * `stare`: all of the gnomes look at the hole. `hop`: one of them turns round. `mourn`: the tall one is in the hole.
 * `tilt`: the house turns over. `upright`: it stands on its feet.
 * `alarm`: the museum closes. `guest`: one more has come out of it. `crowd`: that was the last one.
 */
export type OddEvent =
  | OddKey
  | `${OddKey}2`
  | 'roll'
  | 'rest'
  | 'caught'
  | 'thread'
  | 'chime'
  | 'call'
  | 'swansong'
  | 'push'
  | 'stone'
  | 'slam'
  | 'row'
  | 'flip'
  | 'flop'
  | 'treat'
  | 'stare'
  | 'hop'
  | 'mourn'
  | 'tilt'
  | 'upright'
  | 'alarm'
  | 'guest'
  | 'crowd';

export interface OddHooks {
  odd(e: OddEvent, x: number, z: number, n: number): void;
  /** Something is crushed. */
  crushed(o: Obj): void;
  /** Something is pushed out of the way, and up. */
  thrown(o: Obj, vx: number, vz: number, vy?: number): void;
}

export type Target = { x: number; z: number; r: number };

/** What a kept run has to know of a place: where it is, and a bit for each thing that has happened there. */
export type Fallen = [x: number, z: number, bits: number];

/** All of these, by the place. */
export type Ledger = Map<string, number>;

export const spotOf = (q: Odd): string => `${Math.round(q.x)},${Math.round(q.z)}`;

/** So close to a place things are looked at, and so close its sign can be read. */
export const NEAR = 260;
const READ = 34;
const LOOK = 0.25;
/** What something heavy falls onto breaks if it is no larger than this. */
export const FRAIL = 2.4;

/** One of the places: which one is nearby, and what is left of it. */
export abstract class Place {
  protected q: Odd | null = null;
  protected look = 0;
  private read = false;

  constructor(
    private readonly kind: OddKey,
    protected readonly world: World,
    protected readonly people: People,
    protected readonly hooks: OddHooks,
  ) {}

  /** Another one of its kind is closer now. */
  protected abstract reset(q: Odd): void;
  /** What everybody comes to see, as the plan has put it there. */
  protected abstract sight(): Obj | null | undefined;

  /** The place, if the hole is anywhere near it. */
  protected here(dt: number, h: Target): Odd | null {
    const q = this.world.odds[this.kind];
    if (!q) return null;
    if (q.id !== this.q?.id) {
      this.reset(q);
      this.q = q;
      this.read = false;
      this.look = 0;
    }
    // A large hole sees further.
    if (Math.hypot(q.x - h.x, q.z - h.z) > NEAR + h.r * 6) return null;
    this.look -= dt;
    return q;
  }

  /** Every quarter of a second is enough. */
  protected due(): boolean {
    if (this.look > 0) return false;
    this.look = LOOK;
    return true;
  }

  /** Tells once what the board says. */
  protected boast(q: Odd, h: Target): void {
    if (this.read || Math.hypot(q.x - h.x, q.z - h.z) > READ + h.r * 3 || !this.sight()) return;
    this.read = true;
    this.hooks.odd(q.first ? q.kind : `${q.kind}2`, q.x, q.z, 0);
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  protected piece(key: ArchKey, a: number, b: number): Obj | null | undefined {
    const [x, z] = siteOf(this.q!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** What stands still within `r` metres of a place, in the city or without a place of its own. */
  protected around(x: number, z: number, r: number): Obj[] {
    const out: Obj[] = [];
    const look = (o: Obj | null): void => {
      if (o && o.state === State.Still && Math.hypot(o.x - x, o.z - z) < r) out.push(o);
    };
    for (let i = Math.floor((x - r) / CH); i <= (x + r) / CH; i++) for (let j = Math.floor((z - r) / CH); j <= (z + r) / CH; j++) this.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH)?.objs.forEach(look);
    this.world.strays.forEach(look);
    return out;
  }

  /** Something heavy has come down within `r` metres of a place: what is small is flat, and everybody else jumps aside. `spare` stays as it is. */
  protected squash(x: number, z: number, r: number, spare: (o: Obj) => boolean): void {
    for (const o of this.around(x, z, r + 0.4)) {
      if (spare(o)) continue;
      if (o.arch.cat === 'people') this.people.startle(o, true);
      else if (o.need < FRAIL) this.hooks.crushed(o);
    }
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const [dx, dz] = [w.obj.x - x, w.obj.z - z];
      const d = Math.hypot(dx, dz);
      if (d < r + 0.6) this.people.knock(w, d > 0.1 ? dx / d : 1, d > 0.1 ? dz / d : 0, 11);
    }
  }

  /** Is this still the thing that the plan has put here, and does it stand? */
  protected stands(o: Obj | null | undefined, key: ArchKey): o is Obj {
    return !!o && o.state === State.Still && o.arch === ARCH[key];
  }
}
