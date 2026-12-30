import { defaults, type Source } from './difficulty';
/**
 * Ambulances, police and fire engines. None of them drives about for the look of it: an ambulance comes to an
 * accident, a fire engine to a fire, and the police when the Department starts to worry. They come out of
 * sight, do what they came for, and drive home like everybody else. How they get through the traffic is in
 * traffic.ts.
 *
 * Every step of this has an end: a call that nobody can answer is dropped, a vehicle that does not get there
 * goes home, a fire burns out by itself.
 */
import { Rng, hash } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Car, Duty, Traffic, TrafficEnv } from './traffic';
import { State, type Obj, type World } from './world';

export type Service = 'ambulance' | 'police' | 'engine';

export interface Fire {
  active: boolean;
  x: number;
  z: number;
  /** Metres across, about. */
  size: number;
  /** 0 to 1: how much of it is burning. */
  heat: number;
  /** Smoulders until the hole has left the place. */
  lit: boolean;
  /** Seconds until it goes out by itself. */
  t: number;
  /** Who is putting it out. */
  hose: Car | null;
}

interface Call {
  what: Service;
  x: number;
  z: number;
  near: number;
  fire: Fire | null;
  /** Seconds since somebody phoned. */
  t: number;
}

interface Job {
  car: Car;
  /** The vehicle itself. The car may drive another one as soon as this one is gone. */
  obj: Obj;
  duty: Duty;
  what: Service;
  fire: Fire | null;
  /** Seconds on the road, and at the scene. */
  t: number;
  at: number;
  /** Shortest distance so far, seconds that it stands, and seconds that it does not get away from a place. */
  best: number;
  held: number;
  around: number;
  x: number;
  z: number;
}

export interface ServiceHooks {
  called(what: Service, x: number, z: number): void;
  burning(f: Fire): void;
  /** `by` tells who put it out: the fire brigade, the hole, or nobody. */
  doused(f: Fire, by: Service | 'hole' | 'none'): void;
}

export const LOOKS: Readonly<Record<Service, { readonly key: ArchKey; readonly tint: number; readonly riders: number }>> = {
  ambulance: { key: 'ambulance', tint: 0xf4d35e, riders: 2 },
  police: { key: 'police', tint: 0x2f6fb5, riders: 2 },
  engine: { key: 'engine', tint: 0xd63a2f, riders: 4 },
};

const ALL: readonly Service[] = ['ambulance', 'police', 'engine'];

/** Seconds that somebody looks for a free vehicle, and that a vehicle tries to get through. */
const RINGING = 8;
/** Seconds that they look for one on the right side of the hole. After that any will do. */
const CHOOSY = 2.5;
const TRYING = 45;
/** Seconds of work at an accident and at a fire, and seconds that a patrol stays on the case. */
const CARE = 6;
const HOSING = 7;
const PATROL = 40;
/** The same for one that got stuck in a junction. */
const PASS = 8;
/** Metres that the water reaches if need be, and that a crew walks. */
const FAR = 48;
/** Metres that somebody has to get away from a place to be on the way again. */
const STRIDE = 6;
/** Seconds around the same place until anybody sees that there is no way on, and how much longer a hose gets then. */
const STUCK = 8;
const HOSE = 12;
/** Seconds until the next patrol, and between two fires. */
const SHIFT = 24;
const SPARKS = 22;
/** Seconds that a fire lasts when nobody comes. */
const BURNING = 60;
/** Sirens at the same time. */
const MOST = 4;
/** What always catches fire, and how likely other buildings of some size do. */
const TINDER: ReadonlySet<ArchKey> = new Set<ArchKey>(['tank', 'factory', 'chimney', 'warehouse', 'barn', 'windmill', 'turbinehall', 'fuelroof']);
const LUCK = 0.4;
/** Smaller buildings only leave dust. */
const LARGE = 3;
/** Attention from which the police come, and from which there are two of them. */
const WORRIED = 2;
const ALARMED = 3.5;
/** Metres from its edge at which the police keep an eye on the hole. */
const WATCH = 13;

export class Services {
  settings: Source = defaults;
  readonly fires: Fire[] = [];
  readonly jobs: Job[] = [];
  private readonly calls: Call[] = [];
  /** Cars that somebody is already on the way to. */
  private readonly helped = new Set<Car>();
  /** A patrol on its way down the hole. */
  private fallen: Obj | null = null;
  private readonly rng: Rng;
  private shift = 6;
  /** Seconds without them. */
  private readonly away: Record<Service, number> = { ambulance: 0, police: 0, engine: 0 };
  private sparks = 0;
  /** The motor pool of the Department is gone: never more than one patrol. */
  few = false;

  constructor(
    private readonly world: World,
    private readonly traffic: Traffic,
    private readonly hooks: ServiceHooks,
  ) {
    this.rng = new Rng(hash(world.seed, 97));
    for (let k = 0; k < 3; k++) this.fires.push({ active: false, x: 0, z: 0, size: 0, heat: 0, lit: false, t: 0, hose: null });
  }

  /** Is a patrol looking at the hole right now? */
  get watched(): boolean {
    return this.lookingOn().length > 0;
  }

  /** The patrols that look at the hole right now. */
  lookingOn(): Obj[] {
    return this.jobs.filter((j) => j.what === 'police' && j.duty.there).map((j) => j.obj);
  }

  /** Is this the patrol that was looking? */
  witness(o: Obj): boolean {
    return this.fallen === o || this.jobs.some((j) => j.what === 'police' && j.duty.there && j.obj === o);
  }

  /** Their building is gone. Those who are out already finish what they are doing. */
  dismiss(what: Service, seconds: number): void {
    this.away[what] = seconds;
  }

  /** Something happened that cannot wait for the next shift. */
  alert(): void {
    this.shift = 0;
  }

  /** A building went down. Some of them do not take it well. */
  collapse(o: Obj): void {
    if (o.need < LARGE || this.sparks > 0 || !(TINDER.has(o.arch.key) || this.rng.chance(LUCK))) return;
    const f = this.fires.find((k) => !k.active);
    if (!f) return;
    this.sparks = SPARKS;
    f.active = true;
    f.x = o.x;
    f.z = o.z;
    f.size = Math.min(6, 1.6 + o.need * 0.35);
    f.heat = 0;
    f.lit = false;
    f.t = BURNING;
    f.hose = null;
  }

  update(dt: number, env: TrafficEnv, attention: number, quiet: boolean): void {
    this.sparks = Math.max(0, this.sparks - dt);
    for (const k of ALL) this.away[k] = Math.max(0, this.away[k] - dt);
    this.accidents();
    this.police(dt, env, attention, quiet);
    for (const f of this.fires) if (f.active) this.burn(f, dt, env);
    this.answer(dt * this.settings.tuning.pace, env);
    for (let k = this.jobs.length - 1; k >= 0; k--) {
      const j = this.jobs[k]!;
      if (this.work(j, dt, env, attention, quiet)) continue;
      if (j.fire) j.fire.hose = null;
      // It took a wrong turn, or went down the hole: somebody phones again.
      if (j.fire?.active && !j.duty.there && j.fire.t > 20) this.calls.push({ what: 'engine', x: j.fire.x, z: j.fire.z, near: 17, fire: j.fire, t: 0 });
      if (j.what === 'police' && j.duty.there && j.obj.state === State.Loose) this.fallen = j.obj;
      // Somebody else may have this car by now.
      if (j.car.duty === j.duty) j.car.duty = null;
      this.jobs.splice(k, 1);
    }
  }

  private accidents(): void {
    for (const c of this.traffic.cars) {
      if (!c.active || c.crash <= 0) {
        this.helped.delete(c);
        continue;
      }
      if (this.helped.has(c)) continue;
      // The other one stands right beside it.
      for (const o of this.traffic.cars) if (o.active && o.crash > 0 && Math.hypot(o.obj.x - c.obj.x, o.obj.z - c.obj.z) < 14) this.helped.add(o);
      this.calls.push({ what: 'ambulance', x: c.obj.x, z: c.obj.z, near: 11, fire: null, t: 0 });
    }
  }

  private police(dt: number, env: TrafficEnv, attention: number, quiet: boolean): void {
    this.shift -= dt * this.settings.tuning.pace;
    if (this.shift > 0 || this.away.police > 0 || quiet || env.r < 1.4 || attention < WORRIED) return;
    const out = this.jobs.filter((j) => j.what === 'police').length + this.calls.filter((c) => c.what === 'police').length;
    // Not every step.
    this.shift = 1;
    if (out >= (attention < ALARMED || this.few ? 1 : 2)) return;
    this.shift = SHIFT;
    this.calls.push({ what: 'police', x: env.x, z: env.z, near: env.r + WATCH, fire: null, t: 0 });
  }

  private burn(f: Fire, dt: number, env: TrafficEnv): void {
    const d = Math.hypot(f.x - env.x, f.z - env.z);
    if (!f.lit) {
      f.t -= dt;
      if (f.t <= 0 || d > env.range) f.active = false;
      else if (d > env.r + f.size * 0.6 + 1) {
        f.lit = true;
        f.t = BURNING;
        this.hooks.burning(f);
        this.calls.push({ what: 'engine', x: f.x, z: f.z, near: 17, fire: f, t: 0 });
      }
      return;
    }
    f.t -= dt;
    if (d < env.r * 0.85) return this.out(f, 'hole');
    if (f.t <= 0 || d > env.range * 1.4 + 40) return this.out(f, 'none');
    // Even when they were around the corner: first it burns.
    f.heat = f.hose && f.t < BURNING - 5 ? f.heat - dt / HOSING : Math.min(1, f.heat + dt / 4);
    if (f.heat <= 0) this.out(f, 'engine');
  }

  private out(f: Fire, by: Service | 'hole' | 'none'): void {
    f.active = false;
    f.hose = null;
    this.hooks.doused(f, by);
  }

  /** Sends whoever is free. */
  private answer(dt: number, env: TrafficEnv): void {
    for (let k = this.calls.length - 1; k >= 0; k--) {
      const c = this.calls[k]!;
      c.t += dt;
      if (c.t > RINGING || this.away[c.what] > 0 || (c.fire && !c.fire.active)) {
        this.calls.splice(k, 1);
        continue;
      }
      if (this.jobs.length >= MOST + this.settings.tuning.crews) continue;
      const duty: Duty = { x: c.x, z: c.z, near: c.near, there: false };
      const car = this.traffic.spawn(env, 0.7, false, 1, { ...LOOKS[c.what], duty, choosy: c.t < CHOOSY });
      if (!car) continue;
      car.top = 13;
      this.jobs.push({ car, obj: car.obj, duty, what: c.what, fire: c.fire, t: 0, at: 0, best: Infinity, held: 0, around: 0, x: car.obj.x, z: car.obj.z });
      this.calls.splice(k, 1);
      if (c.what === 'ambulance') {
        // Nobody drives away from an accident while help is on its way.
        for (const o of this.traffic.cars) if (o.active && o.crash > 0 && Math.hypot(o.obj.x - c.x, o.obj.z - c.z) < 14) o.crash = Math.min(24, o.crash + 10);
      }
      this.hooks.called(c.what, c.x, c.z);
    }
  }

  /** One step of a job. Returns false when it is done, or hopeless. */
  private work(j: Job, dt: number, env: TrafficEnv, attention: number, quiet: boolean): boolean {
    const { car, duty } = j;
    if (!car.active || car.duty !== duty) return false;
    const { obj } = car;
    const patrol = j.what === 'police';
    if (patrol) {
      duty.x = env.x;
      duty.z = env.z;
      // A patrol is there to be seen.
      duty.near = env.r + (duty.there || this.world.shown(obj.x, obj.z) ? WATCH : 5);
      if (quiet || attention < WORRIED - 0.7) return false;
    }
    const d = Math.hypot(obj.x - duty.x, obj.z - duty.z);
    if (!duty.there) {
      j.t += dt;
      if (j.t > TRYING || (j.fire && !j.fire.active)) return false;
      j.best = Math.min(j.best, d);
      // Close enough, or as close as the roads go. Never in the middle of a junction.
      const passed = !patrol && j.best < 38 && d > j.best + 3;
      j.held = car.v < 0.3 ? j.held + dt : 0;
      // Backing up in front of somebody and coming again is no way forward either.
      if (Math.hypot(obj.x - j.x, obj.z - j.z) > STRIDE) {
        j.x = obj.x;
        j.z = obj.z;
        j.around = 0;
      } else j.around += dt;
      // From the other side of a junction that is blocked by what they came for, they walk.
      const walk = !patrol && j.held > 1.5 && d < duty.near + 15;
      // With the hole on the only road there, a fire engine aims high from where it stands, even in a junction, and a
      // stretcher is carried the rest of the way.
      // A patrol that gets no nearer looks on from there. The longer it has stood in a queue, the further away.
      const far = (j.held > 4 || j.around > (j.fire ? 4 : STUCK)) && d < (patrol ? env.r + WATCH + 4 + Math.min(Math.max(j.held, j.around), 24) : j.fire && j.around > STUCK ? FAR + HOSE : FAR);
      if (far || (car.turn < 0 && (d < duty.near + 1.5 || passed || walk))) {
        duty.there = true;
        j.at = 0;
      }
      return true;
    }
    j.at += dt;
    if (patrol) {
      // The hole has gone on, and so does the patrol.
      if (d > duty.near + 12) duty.there = false;
      j.t += dt;
      // In a junction it is in everybody's way.
      return j.t < PATROL && !(car.turn >= 0 && j.at > PASS);
    }
    if (j.what === 'ambulance') {
      if (j.at < CARE) return true;
      let n = 0;
      for (const o of this.traffic.cars) if (o.active && o.crash > 0 && Math.hypot(o.obj.x - duty.x, o.obj.z - duty.z) < 14) o.crash = Math.min(o.crash, 0.5 + 2.5 * n++);
      return false;
    }
    if (!j.fire?.active) return false;
    j.fire.hose = car;
    return j.at < HOSING * 3;
  }
}
