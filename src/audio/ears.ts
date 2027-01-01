import { clamp, damp } from '../core/math';
import type { ArchKey } from '../sim/archetypes';
import type { Boat } from '../sim/boats';
import type { Body } from '../sim/bodies';
import { GROWLS } from '../sim/fleet';
import type { Game } from '../sim/game';
import { AID, Act, HOLD } from '../sim/folk';
import type { Walker } from '../sim/people';
import type { Area } from '../sim/plan/face';
import { CH } from '../sim/terrain';
import type { Car } from '../sim/traffic';
import type { Train } from '../sim/trains';
import type { Tram } from '../sim/trams';
import type { Obj } from '../sim/world';
import { VOICE, matterOf, type CueName, type NearName, type Scene } from './cues';
import type { Where } from './director';

/** The part of Sound that is needed here. */
export interface Speaker {
  play(name: CueName, where?: Where): void;
  mood(scene: Scene, near: Partial<Record<NearName, number>>): void;
}

/** What an area sounds like: trees and grass, water, height. A new area is one line. */
const AIR: Readonly<Record<Area, readonly [green: number, water: number, height: number]>> = {
  water: [0, 1, 0.1],
  shore: [0.3, 0.9, 0.1],
  beach: [0.05, 1, 0.1],
  fishing: [0.2, 0.7, 0.1],
  fields: [0.7, 0, 0.15],
  meadow: [0.9, 0, 0.15],
  forest: [1, 0, 0.1],
  village: [0.7, 0, 0],
  suburbs: [0.55, 0, 0],
  oldtown: [0.2, 0, 0],
  park: [1, 0.1, 0],
  downtown: [0.1, 0, 0],
  harbour: [0, 0.8, 0.1],
  industrial: [0, 0, 0],
  mountain: [0.5, 0, 0.6],
  food: [0.1, 0, 0],
  camping: [0.9, 0.1, 0.1],
  power: [0.2, 0, 0.1],
  wind: [0.6, 0, 0.6],
  solar: [0.8, 0, 0.1],
  landfill: [0.2, 0, 0.15],
  site: [0, 0, 0],
  hospital: [0.4, 0, 0],
  precinct: [0.3, 0, 0],
  firestation: [0.3, 0, 0],
  prison: [0.3, 0, 0.15],
  school: [0.4, 0, 0],
  sports: [0.7, 0, 0.05],
  cemetery: [0.9, 0, 0],
  airfield: [0.6, 0, 0.3],
  walled: [0.5, 0, 0],
  alpine: [0.8, 0, 0.3],
  yule: [0.5, 0, 0.1],
  dam: [0.3, 0.8, 0.25],
  funfair: [0.4, 0, 0],
  launch: [0.1, 0.7, 0.5],
  mall: [0.2, 0, 0],
  bureau: [0.2, 0, 0.05],
  branch: [0.3, 0, 0.1],
  stadium: [0.3, 0, 0],
  zoo: [0.3, 0, 0],
};

/** How far off the sea is listened for, in metres, and the share of those places that is all the water there can be. */
const SHORES = [60, 120] as const;
const FULL = 1 / 4;

/** Seconds between two looks at the city. */
const LOOK = 0.1;
/** The sound of a passing car is loudest this long after it starts. */
const PASSING = 1.4;
/** Seconds behind somebody after which a tram rings its bell, and seconds without another one, at least and at most. */
const RINGS = 1.5;
const QUIET = [25, 60] as const;
/** Boats with an engine that is worth hearing. */
const ENGINES: ReadonlySet<ArchKey> = new Set<ArchKey>(['tender', 'tug', 'trawler', 'barge', 'ferry', 'freighter']);

/** Things that do not clatter when somebody drops them. */
const SOFT: ReadonlySet<number> = new Set([HOLD.bag, HOLD.groceries, HOLD.parcel, HOLD.newspaper, HOLD.book, HOLD.flowers]);
/** What the owner of a dog does when the dog has something to say. */
const SCARED: ReadonlySet<number> = new Set([Act.Shock, Act.Back, Act.Point, Act.Flee]);

interface Seen {
  v: number;
  /** Seconds before its brakes are heard again. */
  rest: number;
  dwell: number;
}

/**
 * Walks along with the hole and notices what can be heard: engines, doors, brakes, trains, bells, birds.
 *
 * It only reads the game. The simulation knows nothing about sound and does not have to announce these things.
 */
export class Ears {
  private wait = 0;
  private cars = new WeakMap<Car, Seen>();
  private trains = new WeakMap<Train, { near: boolean; dwell: number }>();
  private trams = new WeakMap<Tram, { dwell: number; barred: boolean }>();
  private bell = 0;
  private bodies = new WeakMap<Body,{ age: number; done: boolean }>();
  private ships = new WeakMap<Boat, Obj>();
  private folk = new WeakMap<Walker, { n: number; act: number; held: number }>();
  private beat = 0;
  private growl = 0;
  private bird = 3;
  private insect = 2;
  private ship = 12;
  private sailings = 0;
  private blasts = 0;
  private beast = 2;
  private fires = new WeakMap<object, number[]>();
  private green = 0;
  private water = 0;
  private height = 0;

  constructor(
    private readonly to: Speaker,
    private readonly random: () => number = Math.random,
  ) {}

  /** A new run: nothing has been noticed yet. */
  reset(): void {
    this.cars = new WeakMap();
    this.trains = new WeakMap();
    this.trams = new WeakMap();
    this.bodies = new WeakMap();
    this.ships = new WeakMap();
    this.folk = new WeakMap();
    this.wait = this.beat = this.growl = this.bell = 0;
    this.sailings = this.blasts = 0;
    this.green = this.water = this.height = 0;
  }

  /** Where a place is, as heard from the hole. The edge of the picture is about 1. */
  static where(game: Game, x: number, z: number): { side: number; far: number } {
    const dx = x - game.hole.x;
    const dz = z - game.hole.z;
    return { side: clamp(dx / (game.range * 0.4), -1, 1), far: Math.max(0, Math.hypot(dx, dz) - game.hole.r) / (game.range * 0.55) };
  }

  /** A driver leans on the horn. */
  honk(game: Game, x: number, z: number): void {
    const who = game.traffic.cars.find((c) => c.active && c.obj.x === x && c.obj.z === z);
    const key = who?.obj.arch.key;
    this.to.play(key === 'foodtruck' || key === 'icevan' || key === 'classic' ? 'toot' : 'horn', Ears.where(game, x, z));
  }

  update(dt: number, game: Game): void {
    this.body(dt, game);
    this.wait -= dt;
    if (this.wait > 0) return;
    const step = LOOK - this.wait;
    this.wait = LOOK;
    const near: Partial<Record<NearName, number>> = {};
    const cars = this.traffic(step, game, near);
    this.rails(game, near);
    this.harbour(game, near);
    this.street(game);
    const { match } = game;
    // Heard streets away, and all around from the pitch.
    if (match.middle) near.stands = match.noise * strength(Ears.where(game, ...match.middle).far * 0.6);
    const { heli, lid } = game.crews;
    if (heli.active) near.helicopter = strength(Ears.where(game, heli.x, heli.z).far * 0.8);
    // It hums rather than roars, and hardly at all once it stands.
    const { craft, phase } = game.ufo;
    if (craft) near.engine = Math.max(near.engine ?? 0, strength(Ears.where(game, craft.x, craft.z).far) * (phase === 'stay' || phase === 'board' ? 0.2 : 0.7));
    if (lid.phase === 'tug') this.to.play('strain', { rate: 1 + 0.25 * game.crews.air.strain });
    this.rim(game);
    this.country(step, game, near);
    this.to.mood(this.scene(step, game, cars), near);
    this.around(step, game);
  }

  /** The hole itself: a growling stomach first, then a heart. */
  private body(dt: number, game: Game): void {
    if (game.hunger >= 35 || game.over) {
      this.growl = 0;
      return;
    }
    this.growl -= dt;
    if (this.growl <= 0) {
      this.growl = 7 + game.hunger * 0.12;
      this.to.play('hunger');
    }
    if (game.hunger >= 18) return;
    this.beat -= dt;
    if (this.beat <= 0) {
      this.beat = 0.62 + game.hunger * 0.03;
      this.to.play('heart');
    }
  }

  private traffic(dt: number, game: Game, near: Partial<Record<NearName, number>>): number {
    let n = 0;
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      const o = c.obj;
      const at = Ears.where(game, o.x, o.z);
      const before = this.cars.get(c);
      if (at.far > 1.4) {
        if (before) this.cars.delete(c);
        continue;
      }
      n += clamp(1.4 - at.far, 0, 1);
      const { key } = o.arch;
      if (c.hunter) near.mixer = Math.max(near.mixer ?? 0, strength(at.far));
      else if (c.rushing) {
        // Heard from further away than an engine, but it does not drown everything else.
        const loop = key === 'engine' ? 'siren-low' : 'siren-high';
        near[loop] = Math.max(near[loop] ?? 0, strength(at.far * 0.9));
      } else if (GROWLS.has(key)) near.engine = Math.max(near.engine ?? 0, strength(at.far));
      if (before) {
        // Drivers in this city brake hard all the time. Only the worst of it squeals.
        before.rest -= dt;
        if ((before.v - c.v) / dt > 8 && before.v > 7 && before.rest <= 0 && at.far < 0.8) {
          before.rest = 12;
          if (this.random() < 0.3) this.to.play('brake', at);
        }
        if (before.dwell < 0 && c.dwell >= 0) {
          this.to.play('air', at);
          this.to.play('doors', at);
        } else if (before.dwell >= 0 && c.dwell < 0) this.to.play('doors', at);
        before.v = c.v;
        before.dwell = c.dwell;
      } else this.cars.set(c, { v: c.v, dwell: c.dwell, rest: 0 });
      if (c.v >= 6) this.passing(dt, game, o, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v);
    }
    for (const c of game.highway.list) {
      if (!c.active) continue;
      const { far } = Ears.where(game, c.obj.x, c.obj.z);
      if (far > 1.4) continue;
      n += clamp(1.4 - far, 0, 1);
      if (GROWLS.has(c.obj.arch.key)) near.engine = Math.max(near.engine ?? 0, strength(far));
      if (c.v >= 6) this.passing(dt, game, c.obj, c.vx, c.vz);
    }
    return n;
  }

  /** Soon at its closest? Then this is the moment to start. */
  private passing(dt: number, game: Game, o: Obj, ox: number, oz: number): void {
    const vx = ox - game.hole.vx;
    const vz = oz - game.hole.vz;
    const t = -((o.x - game.hole.x) * vx + (o.z - game.hole.z) * vz) / Math.max(1, vx * vx + vz * vz);
    if (Math.abs(t - PASSING) > dt) return;
    const there = Ears.where(game, o.x + vx * t, o.z + vz * t);
    if (there.far < 0.5) this.to.play('car', there);
  }

  /** What people do that can be heard: gasp, fall, drop things, take pictures. Their dogs have an opinion too. */
  private street(game: Game): void {
    for (const w of game.people.list) {
      if (!w.active) continue;
      const { act, held, aid } = w.obj;
      const before = this.folk.get(w);
      if (!before || before.n !== w.n) {
        this.folk.set(w, { n: w.n, act, held });
        continue;
      }
      const did = act !== before.act ? act : -1;
      const lost = held !== before.held && held === HOLD.none ? before.held : HOLD.none;
      before.act = act;
      before.held = held;
      if (did < 0 && lost === HOLD.none) continue;
      const at = Ears.where(game, w.obj.x, w.obj.z);
      if (at.far > 0.9) continue;
      if (lost !== HOLD.none) this.to.play(SOFT.has(lost) ? 'soft-s' : 'clatter', at);
      if (did === Act.Floor) this.to.play('tumble', at);
      else if (did === Act.Film && held === HOLD.camera) this.to.play('photo', at);
      else if (aid === AID.dog && SCARED.has(did)) this.to.play('woof', at);
      else if (did === Act.Shock || did === Act.Trip) this.to.play('gasp', at);
    }
  }

  /** Engines of the larger boats. A ship sounds its horn once when it comes into the picture. */
  private harbour(game: Game, near: Partial<Record<NearName, number>>): void {
    const { ships, sailed, sailings, blew, blasts } = game.ferries;
    // It says goodbye when it leaves its berth.
    if (sailings !== this.sailings && sailed?.obj) {
      const at = Ears.where(game, sailed.obj.x, sailed.obj.z);
      if (at.far < 1.2) this.to.play('ship', at);
    }
    this.sailings = sailings;
    // Somebody is in its way.
    if (blasts !== this.blasts && blew?.obj) {
      const at = Ears.where(game, blew.obj.x, blew.obj.z);
      if (at.far < 1.2) this.to.play('ship', at);
    }
    this.blasts = blasts;
    for (const s of ships) if (s.obj) near.engine = Math.max(near.engine ?? 0, strength(Ears.where(game, s.obj.x, s.obj.z).far) * (s.v === 0 ? 0.4 : 0.8));
    for (const b of game.boats.list) {
      if (!b.active || !ENGINES.has(b.kind.key)) continue;
      const at = Ears.where(game, b.obj.x, b.obj.z);
      near.engine = Math.max(near.engine ?? 0, strength(at.far) * 0.7);
      if (!b.kind.lane) continue;
      const before = this.ships.get(b);
      if (at.far < 0.9 && before !== b.obj) {
        this.ships.set(b, b.obj);
        this.to.play('ship', at);
        // That was the ship from somewhere.
        this.ship = 25 + this.random() * 35;
      }
    }
  }

  private rails(game: Game, near: Partial<Record<NearName, number>>): void {
    for (const t of game.trains.list) {
      const seen = this.trains.get(t);
      if (!t.active || t.cars.length === 0) {
        if (seen) this.trains.delete(t);
        continue;
      }
      let best = { side: 0, far: Infinity };
      for (const o of t.cars) {
        const at = Ears.where(game, o.x, o.z);
        if (at.far < best.far) best = at;
      }
      const s = strength(best.far * 0.8) * clamp(Math.abs(t.v) / 7, 0, 1);
      near.train = Math.max(near.train ?? 0, s);
      if (!seen) this.trains.set(t, { near: false, dwell: t.dwell });
      else {
        // Announces itself once on its way in.
        if (!seen.near && best.far < 1.3 && Math.abs(t.v) > 4) {
          seen.near = true;
          this.to.play(t.special || t.make.engine === 'steamer' ? 'steam' : 'train-horn', best);
        } else if (best.far > 2.2) seen.near = false;
        if (seen.dwell < 0 !== t.dwell < 0) this.to.play('doors', best);
        seen.dwell = t.dwell;
      }
    }
    // Trams roll more quietly than trains, and open their doors. Now and then one rings: twice as it leaves, once at whoever is in its way.
    this.bell -= LOOK;
    for (const t of game.trams.list) {
      if (!t.active || t.coaches.length === 0) {
        this.trams.delete(t);
        continue;
      }
      let best = { side: 0, far: Infinity };
      for (const { obj } of t.coaches) {
        const at = Ears.where(game, obj.x, obj.z);
        if (at.far < best.far) best = at;
      }
      near.train = Math.max(near.train ?? 0, 0.45 * strength(best.far) * clamp(t.v / 7, 0, 1));
      const barred = t.held > RINGS || t.blocked > RINGS;
      const seen = this.trams.get(t);
      if (!seen) this.trams.set(t, { dwell: t.dwell, barred });
      else {
        const leaves = seen.dwell >= 0 && t.dwell < 0;
        if (seen.dwell < 0 !== t.dwell < 0) this.to.play('doors', best);
        if (this.bell <= 0 && best.far < 1 && (leaves || (barred && !seen.barred))) {
          this.to.play('tram-bell', { ...best, take: leaves ? 0 : 1 });
          this.bell = QUIET[0] + this.random() * (QUIET[1] - QUIET[0]);
        }
        seen.dwell = t.dwell;
        seen.barred = barred;
      }
    }
    const reach = game.range * 0.8 + CH;
    for (const c of game.world.chunks.values()) {
      if (c.data.gates.length === 0 || Math.hypot((c.cx + 0.5) * CH - game.hole.x, (c.cz + 0.5) * CH - game.hole.z) > reach) continue;
      for (const g of c.data.gates) if (game.trains.closed(g.node)) near.crossing = Math.max(near.crossing ?? 0, strength(Ears.where(game, g.node.x, g.node.z).far));
    }
  }

  /** Things at the edge: large ones creak as they go over, and scrape when they only just fit. */
  private rim(game: Game): void {
    const { hole } = game;
    for (const b of game.bodies.list) {
      if (!b.active) continue;
      let seen = this.bodies.get(b);
      if (!seen || b.age < seen.age) this.bodies.set(b, (seen = { age: b.age, done: false }));
      seen.age = b.age;
      const { need, arch } = b.obj;
      if (seen.done || b.eaten || need < hole.r * 0.5 || arch.cat === 'people') continue;
      if (b.caught >= 0) {
        seen.done = true;
        const m = matterOf(arch.key, arch.cat);
        this.to.play(m === 'wood' || m === 'leaf' ? 'tip-wood' : m === 'stone' ? 'scrape' : 'tip-metal', { rate: clamp(1.15 - need / 25, 0.7, 1.15) });
      } else if (Math.hypot(b.px - hole.x, b.pz - hole.z) < hole.r * 1.4 && Math.hypot(b.vx, b.vz) > 1) this.to.play('scrape');
    }
  }

  /** Somebody in a herd is startled. */
  startled(game: Game, key: ArchKey, x: number, z: number): void {
    const voice = VOICE[key];
    if (voice) this.to.play(voice, Ears.where(game, x, z));
    // They have said what they had to say.
    this.beast = Math.max(this.beast, 3);
  }

  /** Herds, machines on the fields and fires. */
  private country(dt: number, game: Game, near: Partial<Record<NearName, number>>): void {
    this.beast -= dt;
    let pick: Obj | null = null;
    let n = 0;
    const reach = game.range * 0.8 + CH;
    for (const c of game.world.chunks.values()) {
      if (Math.hypot((c.cx + 0.5) * CH - game.hole.x, (c.cz + 0.5) * CH - game.hole.z) > reach) continue;
      for (const i of c.herd) {
        const o = c.objs[i];
        if (!o || o.arch.cat === 'people') continue;
        const { far } = Ears.where(game, o.x, o.z);
        if (far > 1.2) continue;
        if (o.arch.cat === 'vehicles') near.mixer = Math.max(near.mixer ?? 0, 0.6 * strength(far));
        // Any of them, all equally likely.
        else if (this.beast <= 0 && this.random() * ++n < 1) pick = o;
      }
      let fires = this.fires.get(c.data);
      if (!fires) this.fires.set(c.data, (fires = c.data.items.flatMap((it, i) => (it.arch.key === 'campfire' ? [i] : []))));
      for (const i of fires) {
        const o = c.objs[i];
        if (o) near.fire = Math.max(near.fire ?? 0, strength(Ears.where(game, o.x, o.z).far));
      }
    }
    for (const f of game.services.fires) if (f.active && f.lit) near.fire = Math.max(near.fire ?? 0, strength(Ears.where(game, f.x, f.z).far) * (0.4 + 0.6 * f.heat));
    const { rover } = game.field;
    if (rover.obj) near.mixer = Math.max(near.mixer ?? 0, strength(Ears.where(game, rover.obj.x, rover.obj.z).far));
    if (this.beast > 0) return;
    this.beast = 3 + this.random() * 7;
    if (!pick) return;
    const voice = VOICE[pick.arch.key];
    const at = Ears.where(game, pick.x, pick.z);
    if (voice) this.to.play(voice, { ...at, far: at.far + 0.25 });
  }

  private scene(dt: number, game: Game, cars: number): Scene {
    const { hole, district } = game;
    const area = game.world.cutter.areaAt(hole.x, hole.z) ?? district;
    const [green, air, height] = AIR[area];
    const water = Math.max(air, this.sea(game));
    // Areas have hard edges, what is heard has none.
    const k = damp(0.7, dt);
    this.green += (green - this.green) * k;
    this.water += (water - this.water) * k;
    this.height += (height - this.height) * k;
    let people = 0;
    for (const w of game.people.list) if (w.active && Ears.where(game, w.obj.x, w.obj.z).far < 0.8) people++;
    const size = clamp(Math.log2(hole.r / 1.2) / 4, 0, 1);
    const siege = game.crews.air.siege.phase !== 'none';
    return {
      size,
      danger: siege ? 1 : Math.max(clamp(game.attention / 5, 0, 1), game.hunger < 18 ? 0.65 : 0),
      night: clamp(game.skyNight, 0, 1),
      people: clamp(people / 28, 0, 1),
      green: this.green,
      water: this.water,
      traffic: clamp(cars / 9, 0, 1),
      height: clamp(this.height + size * 0.6, 0, 1),
      gusts: Math.max(game.weather.air[1], game.weather.air[2] * 0.7),
      snow: game.weather.snow,
    };
  }

  /**
   * How much of the surroundings is water, 0 to 1, in a real city. Its map has hardly a block that says so, and the
   * sea is no block at all. A city that is made up knows its shores by the names of its areas.
   */
  private sea(game: Game): number {
    if (!game.world.plan.fence) return 0;
    const { x, z } = game.hole;
    let wet = 0;
    for (const far of SHORES)
      for (let k = 0; k < 8; k++) if (game.organs.wet(x + far * Math.cos((k * Math.PI) / 4), z + far * Math.sin((k * Math.PI) / 4))) wet++;
    return Math.min(1, wet / (SHORES.length * 8) / FULL);
  }

  /** Birds, crickets and ships that are somewhere, but not in the picture. */
  private around(dt: number, game: Game): void {
    const somewhere = (): Where => ({ side: this.random() * 2 - 1, far: 0.3 + this.random() * 0.6 });
    this.bird -= dt;
    if (this.bird <= 0) {
      const { fresh, fall, cold } = game.weather;
      // Most of them sing in spring, and hardly any in winter.
      this.bird = (2.5 + this.random() * 6) * (1 - 0.4 * fresh);
      const r = this.random();
      if (game.skyNight > 0.5) {
        if (r < this.green * 0.45) this.to.play('owl', somewhere());
      } else if (r < this.water * 0.7) this.to.play('gull', somewhere());
      else if (r < this.water * 0.7 + this.green) {
        if (this.random() < Math.max(fall, cold) * 0.75) {
          if (this.random() < 0.4) this.to.play('crow', somewhere());
        } else this.to.play('bird', somewhere());
      }
    }
    this.insect -= dt;
    if (this.insect <= 0) {
      this.insect = 1.2 + this.random() * 2.5;
      if (game.night > 0.5 && this.random() < game.weather.heat * this.green) this.to.play('cricket', somewhere());
    }
    this.ship -= dt;
    if (this.ship <= 0) {
      this.ship = 25 + this.random() * 35;
      if (this.water > 0.6) this.to.play('ship', somewhere());
    }
  }
}

/** How strongly something is heard at a distance, 0 to 1. */
const strength = (far: number): number => clamp(1 - far / 1.4, 0, 1) ** 1.5;
