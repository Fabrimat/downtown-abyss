/** What the tools can do to a run. Everything in here marks it, see `session.ts`. */
import { seedOfCity } from '../core/rng';
import { MENU } from '../sim/archetypes';
import { monthAndDay } from '../sim/calendar';
import { DAY_LENGTH, type Game } from '../sim/game';
import { MUTATIONS } from '../sim/mutations';
import { CLOSING_TIME, massForLevel, radiusForMass } from '../sim/rules';
import { yearOf, type Season } from '../sim/seasons';
import type { Car } from '../sim/traffic';
import type { Handle } from '../tools';
import { mark } from './session';

/** Parts of a run that are nobody else's business. `tests/dev.test.ts` checks that they are still there. */
export interface Inside {
  game: { menuIndex: number; party(): boolean; gravy(): boolean };
  crews: { spawnTimer: number };
  services: { shift: number };
  field: { outside: number; rest: number };
  tender: { afloat: number; rest: number };
  inspection: { rest: number };
  zone: { rest: number };
  lookout: { rest: number };
  traffic: { knock(c: Car, by: number): void };
}
export function inside(g: Game): Inside {
  return { game: g, crews: g.crews, services: g.services, field: g.field, tender: g.tender, inspection: g.inspection, zone: g.quiet, lookout: g.lookout, traffic: g.traffic } as unknown as Inside;
}

/** Mass of a hole of this radius. The formula only goes the other way, and it can be changed. */
export function massFor(r: number): number {
  let low = 0;
  let high = 1;
  while (radiusForMass(high) < r && high < 1e9) high *= 2;
  for (let k = 0; k < 60; k++) {
    const mid = (low + high) / 2;
    if (radiusForMass(mid) < r) low = mid;
    else high = mid;
  }
  return high;
}

/** Times of day, as parts of the way from one dawn to the next. */
export const HOURS = { dawn: 0.02, noon: 0.25, dusk: 0.58, midnight: 0.8 } as const;
export type Hour = keyof typeof HOURS;

export const THREATS = {
  mixer: 'Cement mixer',
  helicopter: 'Helicopter',
  cork: 'Operation Cork',
  police: 'Police patrol',
  crawler: 'Survey crawler',
  tender: 'Harbour tender',
  inspector: 'Inspector',
  zone: 'Closed crossing',
  lookout: 'Crawler with a balloon',
  accident: 'Accident',
  fire: 'Fire',
  quiet: 'Send them all home',
} as const;
export type Threat = keyof typeof THREATS;

/** Days worth trying, for what goes by the real date. */
export const DAYS = { '': 'Today', '04-15': 'Visits from space', '07-15': 'Month of launches', '10-31': 'Long Night', '12-24': 'Christmas', '06-15': 'Nothing special' } as const;

export const EVENTS = { rush: 'Rush hour', party: 'Street party', gravy: 'Gravy train', dam: 'Dam gives way', wheel: 'Big wheel comes loose', launch: 'Countdown', mall: 'Shopping centre gives way', meteor: 'Something falls from the sky', gold: 'The golden train', storm: 'Thunderstorm', office: 'The Department loses a building', ufo: 'Visitors from far away', match: 'Stands in panic', zoo: 'A gap in a fence of the zoo', wool: 'Ball of wool rolls away', domino: 'Dominoes fall', pan: 'Pancake flies', topsy: 'House turns over', tiny: 'Smallest museum closes' } as const;
export type Event = keyof typeof EVENTS;

export class Actions {
  /** Fullness stays at the top. */
  full = false;
  /** An empty hole stays open. */
  open = false;
  /** The day it is for every run from now on, like 10-31. Empty for that of the device. */
  date = '';
  /** What the next run begins with. */
  next: { seed?: number; x?: number; z?: number; mass?: number } = {};

  constructor(private readonly h: Handle) {}

  private get game(): Game {
    return this.h.game;
  }

  /** Before every step. */
  hold(): void {
    const g = this.game;
    if (this.full) g.hunger = 100;
    if (this.open) g.closing = CLOSING_TIME;
  }

  private grow(mass: number): void {
    const g = this.game;
    g.mass = mass;
    g.hole.r = radiusForMass(mass);
    // Quietly: nobody wants forty cards.
    g.level = 1;
    while (mass >= massForLevel(g.level + 1) && g.level < 999) g.level++;
    const next = MENU.findIndex((m) => m.need > g.hole.r);
    inside(g).game.menuIndex = next < 0 ? MENU.length : next;
  }

  size(r: number): void {
    mark('size');
    this.grow(massFor(r));
  }

  level(n: number): void {
    mark('level');
    this.grow(massForLevel(Math.max(1, Math.round(n))));
  }

  score(n: number): void {
    mark('score');
    this.game.score = Math.max(0, Math.round(n));
  }

  fullness(n: number): void {
    mark('fullness');
    this.game.hunger = Math.min(100, Math.max(0, n));
  }

  stamps(n: number): void {
    mark('stamps');
    this.game.attention = Math.min(5, Math.max(0, n));
  }

  keepFull(on: boolean): void {
    if (on) mark('no hunger');
    this.full = on;
  }

  keepOpen(on: boolean): void {
    if (on) mark('cannot be closed');
    this.open = on;
  }

  /** Gives a mutation one level more or less. */
  mutate(id: string, by: 1 | -1): void {
    const g = this.game;
    const m = MUTATIONS.find((k) => k.id === id);
    if (!m) return;
    mark('mutations');
    const owned = new Map(g.owned);
    const n = Math.min(m.max, Math.max(0, (owned.get(id) ?? 0) + by));
    if (n > 0) owned.set(id, n);
    else owned.delete(id);
    g.wear(owned);
  }

  /** Lays three cards on the table, as a gift does. */
  cards(): void {
    mark('cards');
    const g = this.game;
    g.mass = Math.max(g.mass, massForLevel(g.level + 1));
  }

  /** False when there is no place for it here. */
  event(e: Event): boolean {
    mark(EVENTS[e]);
    const g = this.game;
    if (e === 'rush') {
      g.rush = 24;
      g.hooks.cityEvent('rush');
      return true;
    }
    if (e === 'dam') return g.reservoir.breach();
    if (e === 'wheel') return g.funfair.release();
    if (e === 'launch') return g.launch.press();
    if (e === 'mall') return g.shopping.collapse();
    if (e === 'office') {
      for (const o of g.department.targets()) {
        g.world.destroy(o);
        return true;
      }
      return false;
    }
    if (e === 'meteor' || e === 'gold' || e === 'storm') return g.occasions.start(e, g.hole);
    if (e === 'ufo') return g.ufo.begin(g.hole);
    if (e === 'match') return g.match.alarm();
    if (e === 'zoo') return g.zoo.release(g.hole);
    if (e === 'wool') return g.oddities.wool.push(g.hole);
    if (e === 'domino') return g.oddities.dominoes.push();
    if (e === 'pan') return g.oddities.pan.toss(g.hole);
    if (e === 'topsy') return g.oddities.topsy.push(g.hole);
    if (e === 'tiny') return g.oddities.museum.ring();
    return e === 'party' ? inside(g).game.party() : inside(g).game.gravy();
  }

  /** Has somebody come. Returns why nobody can. */
  threat(t: Threat): string {
    mark(THREATS[t]);
    const g = this.game;
    const { crews, services, field, tender, inspection } = inside(g);
    const { air } = g.crews;
    const alarm = (n: number): void => {
      air.truce = 0;
      g.attention = Math.max(g.attention, n);
    };
    if (t === 'mixer') {
      alarm(1.2);
      crews.spawnTimer = 0;
    } else if (t === 'helicopter') {
      alarm(3.2);
      air.grounded = 0;
      if (g.crews.lid.phase === 'idle') g.crews.heli.cooldown = Math.min(g.crews.heli.cooldown, 1);
    } else if (t === 'cork') alarm(5);
    else if (t === 'police') {
      if (g.hole.r < 1.4) return 'They only come for a hole of 1.4 m or more';
      alarm(2.2);
      services.shift = 0;
    } else if (t === 'inspector') {
      if (g.hole.r < 1.3) return 'Nobody inspects a hole of less than 1.3 m';
      alarm(4.5);
      inspection.rest = 0;
      return g.inspection.visit.car ? 'The inspector is here already' : 'The inspector needs a street, and closes only streets';
    } else if (t === 'zone') {
      alarm(4.5);
      inside(g).zone.rest = 0;
      return g.quiet.zone.phase === 'none' ? 'It needs a crossing nearby without rails, stops or bus lines' : 'One is closed already';
    } else if (t === 'lookout') {
      if (g.hole.r < 1.3) return 'It only comes for a hole of 1.3 m or more';
      alarm(4.5);
      field.rest = inside(g).lookout.rest = 0;
      field.outside = 99;
      return 'It comes with the crawler, and only in the country';
    } else if (t === 'crawler' || t === 'tender') {
      if (g.hole.r < 1.3) return 'It only comes for a hole of 1.3 m or more';
      alarm(3.1);
      const who = t === 'crawler' ? field : tender;
      who.rest = 0;
      if (t === 'crawler') field.outside = 99;
      else tender.afloat = 99;
      return t === 'crawler' ? 'It stays only in the country' : 'It stays only where there is open water';
    } else if (t === 'accident') return this.accident();
    else if (t === 'fire') {
      const f = g.services.fires.find((k) => !k.active);
      if (!f) return 'Three fires are enough';
      // To the north, where it can be seen.
      Object.assign(f, { active: true, x: g.hole.x, z: g.hole.z - g.hole.r - 10, size: 3.5, heat: 0, lit: false, t: 60, hose: null });
    } else {
      g.attention = 0;
      air.truce = 60;
    }
    return '';
  }

  /** The nearest vehicle stops askew, and so does another one beside it. */
  private accident(): string {
    const g = this.game;
    const far = (c: Car, x: number, z: number): number => Math.hypot(c.obj.x - x, c.obj.z - z);
    const { x, z } = g.hole;
    const free = g.traffic.cars.filter((c) => c.active && !c.hunter && !c.duty && c.crash <= 0).sort((a, b) => far(a, x, z) - far(b, x, z));
    const [c] = free;
    if (!c) return 'No vehicle is near';
    const other = free.slice(1).sort((a, b) => far(a, c.obj.x, c.obj.z) - far(b, c.obj.x, c.obj.z))[0];
    for (const [k, q] of [c, other].entries()) {
      if (!q || far(q, c.obj.x, c.obj.z) > 12) continue;
      q.crash = 10 + k * 3;
      q.v = 0;
      inside(g).traffic.knock(q, k === 0 ? 0.3 : -0.25);
    }
    g.traffic.onCrash(c.obj.x, c.obj.z, 8);
    g.people.gape(c.obj.x, c.obj.z);
    return '';
  }

  jump(x: number, z: number): void {
    mark('jump');
    const g = this.game;
    Object.assign(g.hole, { x, z, vx: 0, vz: 0 });
    this.h.view.reset(g);
    g.prepare();
  }

  /** Moves the clock on to the next such time of day. */
  hour(h: Hour): void {
    mark('hour');
    const g = this.game;
    const on = (((HOURS[h] - g.dayPhase) % 1) + 1) % 1 * DAY_LENGTH;
    g.time += on;
    g.known += on;
  }

  season(s: Season): void {
    mark('season');
    const g = this.game;
    g.setYear(yearOf(s));
    this.h.view.stage.jump(g.weather);
  }

  /** A new run: in the same city at the same place, or in another one. */
  again(city: string | null = null): void {
    mark('new run');
    const g = this.game;
    this.next = city === null ? { seed: g.seed, x: g.hole.x, z: g.hole.z, mass: g.mass } : { seed: seedOfCity(city.trim()) };
    const { full, open, date } = this;
    this.h.start();
    this.next = {};
    Object.assign(this, { full, open, date });
  }

  /** The same city and the same place on another day. Returns what is wrong with it. */
  day(date: string): string {
    if (date && !monthAndDay(date)) return 'A month and a day, for example 10-31';
    mark('date');
    this.date = date;
    this.again();
    return '';
  }
}
