/**
 * What the city feels when something that it needs is gone: the lights go out, nobody answers the phone at the
 * police station, prisoners run through a gap in the wall. Every one of these ends by itself.
 */
import { clamp } from '../core/math';
import type { ArchKey } from './archetypes';
import type { People } from './people';
import type { Service, Services } from './services';
import type { Obj, World } from './world';

/** `windless`, `sunless` and `reactor` are power cuts too, and say which station it was. */
export type Aftermath = 'blackout' | 'windless' | 'sunless' | 'reactor' | 'police' | 'engine' | 'ambulance' | 'jailbreak';
type Cut = Extract<Aftermath, 'blackout' | 'windless' | 'sunless' | 'reactor'>;

/** What flies out when one of these goes down, like the dishes of a kitchen. */
export const SPILL: Readonly<Partial<Record<ArchKey, ArchKey>>> = {
  yuletree: 'gift',
  giftpile: 'gift',
  sleigh: 'gift',
  cheesestand: 'cheesewheel',
  pretzelcart: 'pretzel',
  trashheap: 'bag',
  refuse: 'bag',
  crypt: 'ghost',
  grandstand: 'football',
  reactor: 'barrel',
};

/**
 * How far the lights go out, in metres, and for how many seconds. Every further piece of the same station takes
 * `more` metres with it, up to `most`: a wind farm feeds the houses around it turbine by turbine.
 */
interface Feeds {
  what: Cut;
  reach: number;
  time: number;
  more?: number;
  most?: number;
  /** It only feeds what stands around it, not the town. */
  here?: boolean;
}
const POWER: Readonly<Partial<Record<ArchKey, Feeds>>> = {
  reactor: { what: 'reactor', reach: 480, time: 90 },
  turbinehall: { what: 'blackout', reach: 330, time: 70 },
  coolingtower: { what: 'blackout', reach: 220, time: 45 },
  powerpylon: { what: 'blackout', reach: 170, time: 35 },
  transformer: { what: 'blackout', reach: 110, time: 30 },
  inverter: { what: 'blackout', reach: 130, time: 30 },
  windturbine: { what: 'windless', reach: 140, time: 30, more: 35, most: 300 },
  solarrow: { what: 'sunless', reach: 110, time: 25, more: 8, most: 240 },
  // That of an amusement park.
  fusebox: { what: 'blackout', reach: 75, time: 60, here: true },
};
/** Seconds until the last lamp has gone out, one street after the other, and until they are all back. */
const SPREAD = 3.5;
const BACK = 3;
/** The dark moves this part of its reach from the station towards the town that hangs on the wire. */
const TOWARDS = 0.7;
/** Pieces of one station are not further apart than this. */
const SITE = 170;

/** Everybody within so many metres of the reactor leaves, for so many seconds, and the siren goes until the next time. */
const EVACUATE = 90;
const LEAVING = 9;

/** Who does not come any more, until somebody has found them another desk. */
const HOME: Readonly<Partial<Record<ArchKey, Service>>> = { policestation: 'police', firehouse: 'engine', hospital: 'ambulance' };
const MOVING = 100;

/** How many prisoners get out, and seconds until the next ones have noticed. */
const CELLS: Readonly<Partial<Record<ArchKey, number>>> = { cellblock: 6, prisongate: 4, prisonwall: 3 };
const NOTICE = 30;

export class Consequences {
  private wait = 0;
  /** The power cut that is on: whose, where from, which way, how far in the end, and how far it is from 0 to 1. */
  private readonly now = { what: 'blackout' as Cut, x: 0, z: 0, dx: 0, dz: 0, reach: 0, grown: 1 };

  constructor(
    private readonly world: World,
    private readonly services: Services,
    private readonly people: People,
  ) {}

  update(dt: number): void {
    this.wait = Math.max(0, this.wait - dt);
    const { dark } = this.world;
    const { now } = this;
    if (dark.t > 0 && now.grown < 1) {
      now.grown = Math.min(1, now.grown + dt / SPREAD);
      this.spread();
    } else if (dark.t > 0 && dark.t < BACK) dark.r = Math.max(1, dark.r - (now.reach / BACK) * dt);
    dark.t = Math.max(0, dark.t - dt);
  }

  /** Something went down a hole of this radius at (x, z). Returns what that led to, if anything. */
  after(o: Obj, x: number, z: number, r: number): Aftermath | null {
    const { key } = o.arch;
    const power = POWER[key];
    if (power) {
      const news = this.cut(o.x, o.z, power);
      if (key !== 'reactor') return news ? power.what : null;
      // They have practised this every first Monday of the month.
      this.people.clear(x, z, EVACUATE, LEAVING);
      this.services.alert();
      return 'reactor';
    }
    const who = HOME[key];
    if (who) {
      this.services.dismiss(who, MOVING);
      return who;
    }
    const cells = CELLS[key];
    if (!cells || this.wait > 0 || this.people.escape(x, z, r, cells) === 0) return null;
    this.wait = NOTICE;
    this.people.chase(x, z);
    this.services.alert();
    return 'jailbreak';
  }

  /** Only one part of the city is dark at a time: the larger one. Returns false if nobody notices a difference. */
  private cut(x: number, z: number, { what, reach, time, more = 0, most = reach, here = false }: Feeds): boolean {
    const { dark } = this.world;
    const { now } = this;
    if (dark.t > 0) {
      // A small part of the same station may have gone before, a transformer or a mast. From now on it has a name.
      const named = now.what === what;
      if (more > 0 && (named || (now.what === 'blackout' && now.reach < most)) && Math.hypot(x - now.x, z - now.z) < SITE) {
        // The next few streets.
        const wide = Math.max(now.reach, Math.min(most, now.reach + more));
        now.grown = clamp(dark.r / wide, 0, 0.99);
        now.reach = wide;
        now.what = what;
        dark.t = Math.max(dark.t, time);
        return !named;
      }
      const inside = Math.hypot(x - dark.x, z - dark.z) < Math.max(dark.r, now.reach);
      const full = Math.max(dark.r, now.reach);
      if (reach < full || (inside && reach === full)) {
        if (inside) dark.t = Math.max(dark.t, time);
        return false;
      }
    }
    const [dx, dz] = here ? [0, 0] : this.world.plan.macro.towards(x, z);
    Object.assign(now, { what, x, z, dx, dz, reach, grown: 0 });
    dark.t = time;
    this.spread();
    return true;
  }

  private spread(): void {
    const { x, z, dx, dz, reach, grown } = this.now;
    const { dark } = this.world;
    dark.r = Math.max(1, reach * grown);
    dark.x = x + dx * TOWARDS * dark.r;
    dark.z = z + dz * TOWARDS * dark.r;
  }
}
