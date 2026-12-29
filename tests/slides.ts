/**
 * Watches a run and measures how vehicles move against the direction of their nose. A wheel rolls forward and
 * not sideways, so the rear axle of whatever drives only ever moves along the body. It only looks at where things
 * are from one step to the next, never at what the simulation says about it.
 */
import { Autoplayer } from '../src/sim/autoplayer';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { ROADS } from '../src/sim/plan/net';
import { away } from '../src/sim/plan/shape';
import { laneAt, ride } from '../src/sim/plan/streets';
import { axleOf } from '../src/sim/rounds';
import type { Car } from '../src/sim/traffic';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';

/** The rear axle is this share of the length behind the middle, and the front axle as far in front of it. */
const AXLE = 0.3;
/** Metres per second sideways that nobody sees. */
export const SLIP = 0.1;
/** Metres in one step that nothing can drive. */
const LEAP = 0.9;
/** Below this speed it stands. */
const STANDS = 0.03;

export interface Row {
  /** Seconds, seconds above the tolerance, metres sideways, and the fastest slide in metres per second. */
  time: number;
  above: number;
  metres: number;
  worst: number;
  /** Metres that an axle moved sideways while the vehicle stood, at most in one go. */
  standing: number;
  /** Seconds with the front wheels beyond 50 degrees. */
  wrung: number;
  /** Seconds in which it moved against its nose without being in reverse. */
  back: number;
  note: string;
}

export interface Slides {
  hours: number;
  causes: Map<string, Row>;
  kinds: Map<string, Row>;
  /** Whoever was somewhere else from one step to the next. */
  jumps: string[];
  /** How often each kind has begun to turn round, and the seconds that the slowest one needed. */
  turns: Map<string, number>;
  slowest: number;
}

export const slides = (): Slides => ({ hours: 0, causes: new Map(), kinds: new Map(), jumps: [], turns: new Map(), slowest: 0 });

interface Last {
  obj: Obj;
  arch: Obj['arch'];
  chunk: Obj['chunk'];
  /** When that was, and since when it has been turning round. */
  at: number;
  turning: number;
  x: number;
  z: number;
  fx: number;
  fz: number;
  /** Sideways movement since it stopped. */
  still: number;
}

/** What it is busy with. An accident is no driving: whoever is hit may slide. */
function cause(c: Car): string {
  if (c.crash > 0) return 'accident';
  if (c.inside) return 'yard';
  if (c.swing > 0) return 'turning round';
  if (c.spared > 0) return 'after a crash';
  if (c.duty) return c.rushing ? 'siren' : 'siren at work';
  if (c.hunter) return c.turn >= 0 ? 'mixer, junction' : 'mixer';
  if (c.aside) return 'making way';
  if (c.turn >= 0) return 'junction';
  if (c.halt) return 'bus stop';
  return Math.abs(c.side - c.pull) > 0.02 ? 'back into the lane' : 'lane';
}

/** Is it in reverse, with its white lights on? */
const reversing = (c: Car): boolean => (c as { gear?: number }).gear === -1;

export class Slips {
  private readonly last = new Map<object, Last>();
  private t = 0;

  constructor(
    private readonly game: Game,
    private readonly out: Slides,
  ) {
    // Cars and their objects are used again: whoever has just come is somebody else.
    const { traffic } = game;
    const spawn = traffic.spawn.bind(traffic);
    traffic.spawn = (...how) => {
      const c = spawn(...how);
      if (c) this.last.delete(c);
      return c;
    };
  }

  /** Call after every step. */
  look(dt: number): void {
    const { game, out } = this;
    this.t += dt;
    out.hours += dt / 3600;
    for (const c of game.traffic.cars) {
      if (!c.active) {
        this.last.delete(c);
        continue;
      }
      const since = this.last.get(c)?.turning ?? 0;
      this.one(c, c.obj, cause(c), dt, AXLE, reversing(c));
      if (c.swing <= 0) continue;
      const { key } = c.obj.arch;
      if (since === 0) out.turns.set(key, (out.turns.get(key) ?? 0) + 1);
      this.last.get(c)!.turning = since + dt;
      out.slowest = Math.max(out.slowest, since + dt);
    }
    const { rover } = game.field;
    // It has tracks and turns around its middle.
    if (rover.active) this.one(rover, rover.obj!, 'crawler', dt, 0);
    for (const chunk of game.world.chunks.values()) {
      for (const k of chunk.herd) {
        const o = chunk.objs[k];
        if (o?.arch.cat === 'vehicles' && o.state === State.Still) this.one(o, o, 'field', dt, axleOf(o.arch.key) / o.arch.d, game.animals.backing.includes(o));
      }
    }
  }

  private one(who: object, o: Obj, why: string, dt: number, axle: number, reverse = false): void {
    const fx = 2 * (o.qx * o.qz + o.qw * o.qy);
    const fz = 1 - 2 * (o.qx * o.qx + o.qy * o.qy);
    const was = this.last.get(who);
    const now: Last = { obj: o, arch: o.arch, chunk: o.chunk, at: this.t, turning: 0, x: o.x, z: o.z, fx, fz, still: 0 };
    this.last.set(who, now);
    if (was?.obj !== o || was.arch !== o.arch || was.chunk !== o.chunk || this.t - was.at > dt * 1.5) return;
    const leap = Math.hypot(o.x - was.x, o.z - was.z);
    if (leap > LEAP) {
      if (why !== 'accident') this.out.jumps.push(`${o.arch.key} ${why} second ${this.t.toFixed(1)}: ${leap.toFixed(1)} m to ${o.x.toFixed(0)},${o.z.toFixed(0)}`);
      return;
    }
    const a = o.arch.d * o.sz * axle;
    const sum = Math.hypot(fx + was.fx, fz + was.fz) || 1;
    // Wheels go halfway between the old and the new direction. What turns around its middle turns first and then drives.
    const mx = axle !== 0 ? (fx + was.fx) / sum : fx;
    const mz = axle !== 0 ? (fz + was.fz) / sum : fz;
    const side = (by: number): number => (o.x + fx * by - was.x - was.fx * by) * mz - (o.z + fz * by - was.z - was.fz * by) * mx;
    const rear = Math.abs(side(-a));
    const front = side(a);
    const ahead = (o.x - fx * a - was.x + was.fx * a) * mx + (o.z - fz * a - was.z + was.fz * a) * mz;
    const speed = Math.hypot(o.x - was.x, o.z - was.z) / dt;
    if (why !== 'accident' && Math.abs(ahead) / dt < STANDS) now.still = was.still + Math.max(rear, Math.abs(front));
    const slip = rear / dt;
    for (const [list, key] of [[this.out.causes, why], [this.out.kinds, o.arch.key]] as const) {
      if (key === why && why === 'accident') {
        // Only listed, so that nobody forgets that it is there.
      } else if (why === 'accident') continue;
      let r = list.get(key);
      if (!r) list.set(key, (r = { time: 0, above: 0, metres: 0, worst: 0, standing: 0, wrung: 0, back: 0, note: '' }));
      r.time += dt;
      r.metres += rear;
      if (slip > SLIP) r.above += dt;
      if (slip > r.worst) {
        r.worst = slip;
        r.note = `${o.arch.key} ${why} second ${this.t.toFixed(1)} at ${o.x.toFixed(0)},${o.z.toFixed(0)} ${speed.toFixed(1)} m/s`;
      }
      if (ahead / dt < -SLIP && !reverse) r.back += dt;
      r.standing = Math.max(r.standing, now.still);
      if (axle !== 0 && speed > 0.3 && Math.abs(front) > Math.abs(ahead) * 1.19) r.wrung += dt;
    }
  }
}

export function table(name: string, s: Slides): string {
  const line = ([what, r]: [string, Row]): string =>
    `| ${what} | ${(r.time / 60).toFixed(1)} | ${((100 * r.above) / r.time).toFixed(2)} | ${(r.metres / (r.time / 60)).toFixed(3)} | ${r.worst.toFixed(2)} | ${r.standing.toFixed(2)} | ${((100 * r.wrung) / r.time).toFixed(2)} | ${r.back.toFixed(1)} |`;
  const head = (what: string): string[] => [`| ${what} | Minutes | Above ${SLIP} m/s, % | Sideways, m per minute | Worst, m/s | Standing, m | Wheels beyond 50 degrees, % | Backwards out of reverse, s |`, '| --- | --- | --- | --- | --- | --- | --- | --- |'];
  const sort = (m: Map<string, Row>): [string, Row][] => [...m].sort((a, b) => b[1].metres - a[1].metres);
  return [`${name}: ${s.hours.toFixed(2)} h`, ...head('Cause'), ...sort(s.causes).map(line), '', ...head('Kind'), ...sort(s.kinds).map(line), ...sort(s.causes).slice(0, 5).map(([, r]) => `worst: ${r.note}`), `turned round: ${[...s.turns].map(([k, n]) => `${k} ${n}`).join(', ')}, the slowest in ${s.slowest.toFixed(1)} s`, ...s.jumps.map((j) => `jump: ${j}`)].join('\n');
}

export type Run = 'calm' | 'driving' | 'sirens' | 'chase' | 'blocks';

/** A place well away from any road, not far from where a run would start. */
function aside(seed: number): [number, number] {
  const game = new Game({ seed, mode: 'sated' });
  let best = 0;
  let at: [number, number] = [game.hole.x, game.hole.z];
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const x = game.startX + i * 6;
      const z = game.startZ + j * 6;
      let d = 40;
      for (const l of game.world.cutter.lines(x, z)) if (ROADS[l.kind]) d = Math.min(d, away(l.pts, x, z) - l.half);
      d -= Math.hypot(i, j) * 0.2;
      if (d > best) {
        best = d;
        at = [x, z];
      }
    }
  }
  return at;
}

/** A fire, or somebody who needs an ambulance. */
function trouble(game: Game, fire: boolean): void {
  if (fire) {
    const o = game.world.spawn(ARCH.factory, game.hole.x + 26, game.hole.z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
    game.services.collapse(o);
    game.world.destroy(o);
    return;
  }
  const c = game.traffic.cars.find((k) => k.active && k.turn < 0 && !k.duty && !k.hunter && k.crash <= 0 && game.world.shown(k.obj.x, k.obj.z));
  if (!c) return;
  c.crash = 14;
  c.v = 0;
}

/** Seconds between two road blocks, and seconds that each of them stays. */
const EVERY = 3;
const STAYS = 25;

/** Kinds of about the same length, some of which have to turn round in front of a road block. */
export const TURNERS: readonly (readonly ArchKey[])[] = [['car', 'mini', 'sports', 'cabrio'], ['sedan', 'estate', 'suv'], ['taxi'], ['van', 'postvan', 'icevan']];
const group = (key: ArchKey): string => TURNERS.find((alike) => alike.includes(key))?.[0] ?? key;

/**
 * Puts a broken down truck into the lane in front of somebody who may turn round there. Those of the same length count
 * together and get as many as the others: there are so many kinds that vans, one by one, would hardly get any.
 */
class Blocks {
  private readonly list: { obj: Obj; car: Car; who: Obj; until: number }[] = [];
  private readonly count = new Map<string, number>();
  private next = 2;

  constructor(private readonly game: Game) {}

  step(t: number): void {
    const { world, traffic } = this.game;
    for (const b of [...this.list]) {
      if (t < b.until) continue;
      this.list.splice(this.list.indexOf(b), 1);
      if (b.obj.state === State.Still) world.destroy(b.obj);
      if (b.car.obj === b.who) b.car.duty = null;
    }
    if (t < this.next) return;
    this.next = t + EVERY;
    const times = (c: Car): number => this.count.get(group(c.obj.arch.key)) ?? 0;
    let best: Car | null = null;
    for (const c of traffic.cars) {
      if (!c.active || c.turn >= 0 || c.swing > 0 || c.over || c.duty || c.hunter || c.crash > 0 || c.len > 8 || c.s < 18 || c.s > c.line.length - 36) continue;
      // Long ones have room for it on wide roads only.
      if (c.line.half < (c.len > 5 ? 6 : 3)) continue;
      if (traffic.cars.some((o) => o !== c && o.active && Math.hypot(o.obj.x - c.obj.x - c.box.fx * 16, o.obj.z - c.obj.z - c.box.fz * 16) < 9)) continue;
      if (!best || times(c) < times(best)) best = c;
    }
    if (!best) return;
    const n = times(best);
    this.count.set(group(best.obj.arch.key), n + 1);
    const [x, z, fx, fz] = ride(best.line, best.dir, best.s + 16, laneAt(best.line, best.lane));
    const obj = world.spawn(ARCH.truck, x, z, Math.atan2(fx, fz), 1, 1, 1, 0xffffff, State.Still);
    world.abandon(obj);
    // Some of them have their siren on.
    if (n % 3 === 2) best.duty = { x: x + fx * 200, z: z + fz * 200, near: 5, there: false };
    this.list.push({ obj, car: best, who: best.obj, until: t + STAYS });
  }
}

/**
 * Plays a while in one city. Calm: the hole waits off the road. Driving: it goes about and eats. Sirens: fires and
 * accidents all the time, with a thick file. Chase: the Department is after a hole that drives. Blocks: the hole
 * waits, and trucks break down in front of others.
 */
export function play(run: Run, seed: number, seconds: number, dt: number, watch: (game: Game) => { look(dt: number): void }[]): void {
  const [x, z] = run === 'calm' ? aside(seed) : [undefined, undefined];
  const r = run === 'calm' ? 0.85 : run === 'sirens' ? 2.4 : 3;
  const game = new Game({ seed, x, z, mass: massFor(r), mode: run === 'calm' || run === 'driving' || run === 'blocks' ? 'sated' : 'hungry' });
  const look = (): void => {
    game.lens.follow(game.hole, dt, seed % 2 ? 390 / 844 : 844 / 390);
    game.range = game.lens.range;
  };
  look();
  game.prepare();
  // The last operation must not end the run before the time is up.
  game.crews.air.plugging = false;
  // Nor does anybody shovel: the size of the hole is set below, as hunger is.
  Object.assign(game, { rules: { ...game.rules, fill: false } });
  const auto = new Autoplayer(game);
  const list = watch(game);
  const blocks = new Blocks(game);
  const plays = run === 'driving' || run === 'chase';
  let next = 6;
  for (let t = 0; t < seconds; t += dt) {
    let ix = 0;
    let iz = 0;
    if (plays) {
      auto.update(dt);
      ({ ix, iz } = auto);
    } else if (run === 'sirens') {
      ix = 0.3 * Math.sin(t / 7 + seed);
      iz = 0.3 * Math.cos(t / 9 + seed * 2);
      if (t > next && t < seconds - 30) {
        next += 24;
        trouble(game, Math.round(next / 24) % 2 === 0);
      }
    }
    game.hunger = 90;
    if (run === 'calm' || run === 'blocks') game.attention = 0;
    if (run === 'blocks') blocks.step(t);
    if (run === 'sirens' || run === 'chase') game.attention = 3.6;
    game.mass = massFor(plays ? r * (1 + 0.5 * ((t / 100) % 1)) : r);
    game.update(dt, ix, iz);
    look();
    if (game.choice) game.decline();
    for (const w of list) w.look(dt);
  }
}
