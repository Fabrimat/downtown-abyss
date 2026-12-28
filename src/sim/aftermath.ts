/**
 * What the city feels when something that it needs is gone: the lights go out, nobody answers the phone at the
 * police station, prisoners run through a gap in the wall. Every one of these ends by itself.
 */
import type { ArchKey } from './archetypes';
import type { People } from './people';
import type { Service, Services } from './services';
import type { Obj, World } from './world';

export type Aftermath = 'blackout' | 'police' | 'engine' | 'ambulance' | 'jailbreak';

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
};

/** How far the lights go out, in metres, and for how many seconds. */
const POWER: Readonly<Partial<Record<ArchKey, readonly [reach: number, time: number]>>> = {
  turbinehall: [330, 70],
  coolingtower: [220, 45],
  powerpylon: [170, 35],
  transformer: [110, 30],
  windturbine: [90, 25],
};

/** Who does not come any more, until somebody has found them another desk. */
const HOME: Readonly<Partial<Record<ArchKey, Service>>> = { policestation: 'police', firehouse: 'engine', hospital: 'ambulance' };
const MOVING = 100;

/** How many prisoners get out, and seconds until the next ones have noticed. */
const CELLS: Readonly<Partial<Record<ArchKey, number>>> = { cellblock: 6, prisongate: 4, prisonwall: 3 };
const NOTICE = 30;

export class Consequences {
  private wait = 0;

  constructor(
    private readonly world: World,
    private readonly services: Services,
    private readonly people: People,
  ) {}

  update(dt: number): void {
    this.wait = Math.max(0, this.wait - dt);
    const { dark } = this.world;
    dark.t = Math.max(0, dark.t - dt);
  }

  /** Something went down a hole of this radius at (x, z). Returns what that led to, if anything. */
  after(o: Obj, x: number, z: number, r: number): Aftermath | null {
    const { key } = o.arch;
    const power = POWER[key];
    if (power) return this.cut(o.x, o.z, ...power) ? 'blackout' : null;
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
  private cut(x: number, z: number, r: number, t: number): boolean {
    const { dark } = this.world;
    const already = dark.t > 0;
    const inside = already && Math.hypot(x - dark.x, z - dark.z) < dark.r;
    if (already && (r < dark.r || (inside && r === dark.r))) {
      if (inside) dark.t = Math.max(dark.t, t);
      return false;
    }
    Object.assign(dark, { x, z, r, t });
    return true;
  }
}
