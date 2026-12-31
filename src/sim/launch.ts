import { defaults, type Source } from './difficulty';
/**
 * What happens at a launch site. The rocket waits there, held by two arms, with two hoses that keep it full. Without its
 * arms, or once somebody has pressed the button, the countdown runs, and what comes of it depends on where the hole is
 * when it ends:
 *
 * - right below the rocket: the engines blow the hole across the country,
 * - close by, or without fuel in the tanks: the rocket falls over and slides away on its belly,
 * - somewhere else: it flies, and a little later what it does not need any more comes down on parachutes.
 *
 * As at the other places nothing has to be kept: everything follows from what is missing in the city. A countdown that
 * was under way when a run was put away starts anew.
 */
import { clamp } from '../core/math';
import { hash01 } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { People } from './people';
import { ARMS, HOSES, PARTS, ROCKET, SLIDE, TALL, THICK, TRACKWAY, type Launchpad } from './plan/launch';
import { away } from './plan/shape';
import { localOf, siteOf, yawAt } from './plan/site';
import { State, type Obj, type World } from './world';

/**
 * `hose`: fuel runs out. `empty`: now there is none. `arm`: one of the two is gone. `count`: the countdown has begun.
 * `tick`: one of its last seconds. `scrub`: there is no rocket any more. `up`: it flies. `stage`: something comes back.
 * `topple`: it will not fly. `slam`: it lies there. `thrust`: the hole flies instead.
 */
export type LaunchEvent = 'hose' | 'empty' | 'arm' | 'count' | 'tick' | 'scrub' | 'up' | 'stage' | 'topple' | 'slam' | 'thrust';

export interface LaunchHooks {
  launch(e: LaunchEvent, x: number, z: number): void;
  /** Something is crushed. */
  crushed(o: Obj): void;
}

/** Seconds of the countdown, and how much more a relaxed run gets. */
export const COUNT = 15;
const PATIENT = 6;
/** The last seconds are counted out loud. */
const LOUD = 10;
/** So close to the hole, from its edge, the rocket does not stand straight. */
export const CLOSE = 16;
/** So far from the middle of the rocket the edge of the hole may be to be right below it. */
const BELOW = 1.2;
/** The rocket sinks into the hole for so many seconds, and so many metres, before the engines run. */
const SINK = 0.9;
const DEPTH = 3.4;
/** How the hole flies: metres per second at first, for how long, and how quickly that gets less. */
const KICK = 40;
const FLIGHT = 1.7;
const DRAG = 0.8;
/** Metres per second squared of the rocket, and the height at which nobody sees it any more. */
const THRUST = 7;
const SKY = 260;
/** Seconds until something comes back, how many pieces, from how high, and how fast. */
const RETURN = 7;
const PIECES = 3;
const FALL = 8.5;
/** How quickly the rocket falls over, how fast it slides, and how well the grass slows it down. */
const FALLING = 0.9;
const FRICTION = 7;
/** What it runs over breaks if it is no larger than this. */
const LIGHT = 3;
const LOOK = 0.25;
/** So close one can see how the rocket starts. */
const STANDS = 80;
/** From so many metres away the rocket is in the picture as a whole, and for the first moments of its flight. */
const WHOLE = 145;
/** So close to the site things are looked at. */
const NEAR = 420;

type Target = { x: number; z: number; r: number };
type Mover = Target & { vx: number; vz: number };

interface Piece {
  o: Obj;
  x: number;
  z: number;
  t: number;
}

export class Launch {
  settings: Source = defaults;
  phase: 'none' | 'ready' | 'count' | 'sink' | 'rise' | 'topple' | 'slide' | 'done' = 'none';
  /** Seconds left of the countdown. */
  t = 0;
  /** How much is in the tanks: 2 with both hoses, 0 without any. */
  fuel = 2;
  /** Which of the two is gone, so that its tank leaks. */
  readonly leaks = [false, false];
  /** The rocket once it has left its place, or what is left of it, and its speed. */
  ship: Obj | null = null;
  v = 0;
  /** What comes down on parachutes. */
  readonly pieces: Piece[] = [];
  private id = NaN;
  private look = 0;
  private seen = false;
  private hoses = 2;
  private arms = 2;
  private lean = 0;
  private spin = 0;
  private slid = 0;
  /** Seconds until the pieces come, and how many are still up there. */
  private due = 0;
  private left = 0;
  /** The hole flies for so many seconds more, in this direction. */
  private kick = 0;
  private kx = 0;
  private kz = 0;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly hooks: LaunchHooks,
    private readonly relaxed: boolean,
  ) {}

  /** How far away the camera has to be for a hole here to see the rocket as a whole. 0 when it only stands there or is gone. */
  show(h: Target): number {
    const q = this.world.pad;
    const { phase } = this;
    if (!q || phase === 'none' || phase === 'ready' || phase === 'done' || (phase === 'count' && this.t > LOUD)) return 0;
    const [x, z] = siteOf(q, ...ROCKET);
    return Math.hypot(x - h.x, z - h.z) < STANDS + h.r * 4 ? WHOLE : 0;
  }

  update(dt: number, h: Target): void {
    this.descend(dt, h);
    const q = this.world.pad;
    if (!q) return;
    if (this.id !== q.id) this.reset(q);
    const [x, z] = siteOf(q, ...ROCKET);
    const d = Math.hypot(x - h.x, z - h.z);
    if (d > NEAR) {
      // Nobody sees how it ends.
      if (this.ship && this.phase !== 'done') this.leave();
      return;
    }
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      this.inspect(q);
    }
    if (this.phase === 'count') this.count(q, dt, h);
    else if (this.phase === 'sink') this.sinking(dt, h);
    else if (this.phase === 'rise') this.rising(q, dt);
    else if (this.phase === 'topple') this.toppling(q, dt);
    else if (this.phase === 'slide') this.sliding(q, dt);
  }

  /** Presses the button. For the developer tools. False when there is no rocket nearby. */
  press(): boolean {
    const q = this.world.pad;
    if (!q || this.phase !== 'ready' || !this.piece('rocket', ...ROCKET)) return false;
    this.start(q);
    return true;
  }

  /** Moves the hole while the engines have hold of it. Called right after it has moved on its own. */
  hold(h: Mover, dt: number): void {
    if (this.phase === 'sink' && this.ship) {
      const k = Math.min(1, dt * 9);
      h.x += (this.ship.x - h.x) * k;
      h.z += (this.ship.z - h.z) * k;
      h.vx = h.vz = 0;
      return;
    }
    if (this.kick <= 0) return;
    const v = KICK * this.settings.tuning.force * Math.exp(-DRAG * (FLIGHT - this.kick)) * (1 + Math.min(1, h.r * 0.05));
    this.kick -= dt;
    h.x += (this.kx * v - h.vx) * dt;
    h.z += (this.kz * v - h.vz) * dt;
    h.vx = this.kx * v;
    h.vz = this.kz * v;
  }

  private reset(q: Launchpad): void {
    if (this.ship && this.phase !== 'done') this.world.destroy(this.ship);
    this.id = q.id;
    this.phase = 'ready';
    this.ship = null;
    this.seen = false;
    this.look = this.v = this.t = 0;
    this.fuel = this.hoses = this.arms = 2;
  }

  /** The rocket is gone, whatever it was doing. */
  private leave(): void {
    if (this.ship) this.world.destroy(this.ship);
    this.ship = null;
    this.phase = 'done';
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  private piece(key: ArchKey, a: number, b: number, y = 0): Obj | null | undefined {
    const [x, z] = siteOf(this.world.pad!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1 && Math.abs((it.y ?? 0) - y) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** Looks what is left. */
  private inspect(q: Launchpad): void {
    const tower = this.piece(...PARTS.tower);
    const arms = ARMS.map(([a, b, y]) => this.piece('launcharm', a, b, y));
    // Nothing holds the arms without the tower, whatever has become of the rocket.
    if (tower === null) for (const o of arms) if (o) this.hooks.crushed(o);
    if (this.phase !== 'ready' && this.phase !== 'count') return;
    const rocket = this.piece(...PARTS.rocket);
    const button = this.piece(...PARTS.button);
    const hoses = HOSES.map(([a, b]) => this.piece('fuelhose', a, b));
    if (rocket === undefined || tower === undefined || button === undefined || arms.includes(undefined) || hoses.includes(undefined)) {
      this.seen = false;
      return;
    }
    // What was gone already when it came into the picture is no news.
    const news = this.seen;
    this.seen = true;
    if (rocket === null) {
      if (this.phase === 'count' && news) this.hooks.launch('scrub', ...siteOf(q, ...ROCKET));
      this.phase = 'done';
      return;
    }
    const held = tower === null ? 0 : arms.filter((o) => o !== null).length;
    const starts = held === 0 || button === null;
    // A run that goes on in the middle of a countdown: nobody knows any more which hoses were there when it began.
    const full = starts && !news ? 2 : hoses.filter((o) => o !== null).length;
    // Once the countdown runs the rocket is full. Whoever waits below it has swallowed the hoses by then.
    if (this.phase === 'ready') {
      if (full < this.hoses && news) this.hooks.launch(full > 0 ? 'hose' : 'empty', ...siteOf(q, ...HOSES[0]));
      this.hoses = this.fuel = full;
    }
    for (let k = 0; k < hoses.length; k++) this.leaks[k] = hoses[k] === null;
    if (held === 1 && this.arms > 1 && news && button !== null) this.hooks.launch('arm', ...siteOf(q, ...ROCKET));
    this.arms = held;
    if (this.phase === 'ready' && starts) this.start(q);
  }

  private start(q: Launchpad): void {
    this.phase = 'count';
    this.t = (COUNT + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    this.hooks.launch('count', ...siteOf(q, ...ROCKET));
    this.clear(q, ROCKET[0] - 13, ROCKET[0] + 16, ROCKET[1] - 14, ROCKET[1] + 14);
  }

  /** Everybody between these lines runs. */
  private clear(q: Launchpad, a0: number, a1: number, b0: number, b1: number): void {
    for (const o of this.within(q, a0, a1, b0, b1)) if (o.arch.cat === 'people') this.people.startle(o);
  }

  /** What stands between these lines, in the city or without a place of its own. */
  private within(q: Launchpad, a0: number, a1: number, b0: number, b1: number): Obj[] {
    const out: Obj[] = [];
    const look = (o: Obj | null): void => {
      if (!o || o.state !== State.Still || o === this.ship) return;
      const [a, b] = localOf(q, o.x, o.z);
      if (a > a0 && a < a1 && b > b0 && b < b1) out.push(o);
    };
    for (const c of this.world.chunks.values()) if (this.world.land.padsAt(c.cx, c.cz).some((k) => k.id === q.id)) c.objs.forEach(look);
    this.world.strays.forEach(look);
    return out;
  }

  private count(q: Launchpad, dt: number, h: Target): void {
    const before = Math.ceil(this.t);
    this.t -= dt;
    if (this.t > 0) {
      if (Math.ceil(this.t) < before && before <= LOUD + 1) this.hooks.launch('tick', ...siteOf(q, ...ROCKET));
      return;
    }
    const o = this.piece(...PARTS.rocket);
    // Out of sight it waits: the city would not remember that it is gone.
    if (o === undefined) return;
    if (o === null) {
      this.phase = 'done';
      return;
    }
    const { x, z } = o;
    // The rocket leaves the plan and becomes one that can move.
    this.world.destroy(o);
    const ship = this.world.spawn(ARCH.rocket, x, z, yawAt(q, -1, 0), 1, 1, 1, 0xffffff, State.Driven);
    this.ship = ship;
    this.v = this.lean = this.spin = this.slid = 0;
    const d = Math.hypot(h.x - x, h.z - z);
    // Without fuel there is nothing that could blow anybody away.
    if (this.fuel > 0 && d < h.r + BELOW) {
      this.phase = 'sink';
      this.t = SINK;
      // Away from the tower, unless the hole is on its way already.
      const [ax, az] = d > 1 ? [(h.x - x) / d, (h.z - z) / d] : [-q.dx, -q.dz];
      [this.kx, this.kz] = [ax, az];
      return;
    }
    this.clear(q, ROCKET[0] - TALL - SLIDE, ROCKET[0] + 6, TRACKWAY - 7, TRACKWAY + 7);
    if (this.fuel === 0 || d < h.r + CLOSE) {
      this.phase = 'topple';
      this.lean = 0.02;
      this.hooks.launch('topple', x, z);
      return;
    }
    this.fly(x, z, 'up');
  }

  private fly(x: number, z: number, e: 'up' | 'thrust'): void {
    this.phase = 'rise';
    this.due = SKY / 40 + RETURN;
    this.left = PIECES;
    this.hooks.launch(e, x, z);
  }

  /** It goes down with its engines first, as far as the hole lets it. */
  private sinking(dt: number, h: Target): void {
    const o = this.ship!;
    this.t -= dt;
    const deep = h.r > THICK + 1.2 ? DEPTH : 0.15;
    o.y = -deep * clamp(1 - this.t / SINK, 0, 1) ** 2;
    this.world.stage.moved(o);
    if (this.t > 0) return;
    this.kick = FLIGHT;
    this.fly(o.x, o.z, 'thrust');
  }

  private rising(q: Launchpad, dt: number): void {
    const o = this.ship!;
    this.v += THRUST * dt * (0.35 + Math.min(1, Math.max(0, o.y) / 20));
    o.y += this.v * dt;
    // Once it is over the tower it leans towards the open country.
    this.lean = Math.min(0.32, this.lean + dt * 0.05 * Math.max(0, Math.min(1, (o.y - TALL) / 20)));
    const by = this.v * dt * Math.sin(this.lean);
    o.x -= q.dx * by;
    o.z -= q.dz * by;
    pitch(o, yawAt(q, -1, 0), this.lean);
    this.world.stage.moved(o);
    if (o.y > SKY) this.leave();
  }

  private toppling(q: Launchpad, dt: number): void {
    const o = this.ship!;
    this.spin += FALLING * Math.sin(this.lean + 0.03) * dt;
    this.lean = Math.min(Math.PI / 2, this.lean + this.spin * dt);
    pitch(o, yawAt(q, -1, 0), this.lean);
    o.y = LYING * Math.sin(this.lean);
    this.world.stage.moved(o);
    if (this.lean < Math.PI / 2) return;
    this.world.destroy(o);
    const [x, z] = siteOf(q, ROCKET[0] - TALL / 2, ROCKET[1]);
    const flat = this.world.spawn(ARCH.fallenrocket, x, z, yawAt(q, -1, 0), 1, 1, 1, 0xffffff, State.Still);
    this.world.abandon(flat);
    this.ship = flat;
    this.phase = 'slide';
    this.v = Math.sqrt(2 * FRICTION * SLIDE);
    this.run(q, ROCKET[0] - TALL, ROCKET[0]);
    this.hooks.launch('slam', x, z);
  }

  private sliding(q: Launchpad, dt: number): void {
    const o = this.ship!;
    // The hole has got it.
    if (o.state !== State.Still || o.arch !== ARCH.fallenrocket) {
      this.ship = null;
      this.phase = 'done';
      return;
    }
    this.v = Math.max(0, this.v - FRICTION * dt);
    this.slid += this.v * dt;
    const a = ROCKET[0] - TALL / 2 - this.slid;
    [o.x, o.z] = siteOf(q, a, ROCKET[1]);
    this.world.solids.add(o);
    this.world.stage.moved(o);
    this.run(q, a - TALL / 2 - 1, a + TALL / 2);
    if (this.v > 0) return;
    this.ship = null;
    this.phase = 'done';
  }

  /** Nobody gets under it, and nothing small is left of what was there. */
  private run(q: Launchpad, a0: number, a1: number): void {
    const [b0, b1] = [ROCKET[1] - THICK - 0.8, ROCKET[1] + THICK + 0.8];
    for (const s of this.within(q, a0, a1, b0, b1)) {
      if (s.arch.cat === 'people') this.people.startle(s, true);
      else if (s.need < LIGHT) this.hooks.crushed(s);
    }
    for (const w of this.people.list) {
      if (!w.active || w.mode === 'fly') continue;
      const [a, b] = localOf(q, w.obj.x, w.obj.z);
      const side = b < ROCKET[1] ? -1 : 1;
      if (a > a0 - 2 && a < a1 && b > b0 - 0.5 && b < b1 + 0.5) this.people.knock(w, -q.dz * side, q.dx * side, 11);
    }
  }

  /** What the rocket has dropped comes down near the hole. */
  private descend(dt: number, h: Target): void {
    if (this.left > 0 && (this.due -= dt) <= 0) {
      const k = PIECES - this.left--;
      this.due = 1.6;
      const at = this.spot(h, k);
      if (at) {
        const size = clamp(h.r * 0.42, 0.5, 2.4);
        const o = this.world.spawn(ARCH.stagedrop, at[0], at[1], hash01(this.id, k, 3) * 6.28, size, size, size, 0xffffff, State.Driven);
        o.y = 60 + h.r * 9;
        this.world.stage.moved(o);
        this.pieces.push({ o, x: at[0], z: at[1], t: k * 2 });
        if (this.pieces.length === 1) this.hooks.launch('stage', ...at);
      }
    }
    for (let k = this.pieces.length - 1; k >= 0; k--) {
      const p = this.pieces[k]!;
      const { o } = p;
      p.t += dt;
      // The higher it is, the faster: nobody wants to wait for it.
      // Heights are told above the land, however high that is.
      const up = o.y;
      o.y -= Math.min(FALL * (1 + up / 40), Math.max(3, up * 1.4)) * dt;
      const sway = Math.min(1.6, up * 0.1);
      o.x = p.x + Math.sin(p.t * 1.1) * sway;
      o.z = p.z + Math.cos(p.t * 0.9) * sway;
      if (o.y > 0.05) {
        this.world.stage.moved(o);
        if (up < 7) for (const w of this.people.list) if (w.active && w.mode !== 'fly' && Math.hypot(w.obj.x - p.x, w.obj.z - p.z) < o.reach + 0.6) this.people.knock(w, Math.sign(w.obj.x - p.x) || 1, 0, 8);
        continue;
      }
      const landed = this.world.spawn(ARCH.rocketstage, p.x, p.z, o.look + hash01(this.id, k, 4) * 6.28, o.sx, o.sy, o.sz, 0xffffff, State.Still);
      this.world.destroy(o);
      this.world.abandon(landed);
      this.pieces.splice(k, 1);
    }
  }

  /** Somewhere around the hole where nothing stands and nobody drives, or null. */
  private spot(h: Target, k: number): [number, number] | null {
    const { land, solids, cutter } = this.world;
    const first = hash01(this.id, k, 5) * 6.28;
    for (let n = 0; n < 24; n++) {
      const a = first + n * 2.4;
      const d = h.r * 1.6 + 9 + (n % 6) * 4;
      const [x, z] = [h.x + Math.sin(a) * d, h.z + Math.cos(a) * d];
      const r = Math.max(1.4, h.r * 0.6);
      if (land.ground(x, z) < land.tide(x, z) + 0.1 || solids.hit(x, z, r)) continue;
      if (cutter.lines(x, z).some((l) => away(l.pts, x, z) < l.half + r)) continue;
      return [x, z];
    }
    return null;
  }
}

/** Metres from the ground to the middle of the rocket when it lies there. */
export const LYING = 2;

/** Turned by `yaw`, with the top to the front by `lean`. */
function pitch(o: Obj, yaw: number, lean: number): void {
  const [s, c, sy, cy] = [Math.sin(lean / 2), Math.cos(lean / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
