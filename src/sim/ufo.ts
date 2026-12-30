/**
 * Visitors from far away. Now and then, in the middle of a run, a craft comes down out of the sky, lifts something with
 * its beam, puts it back a little crooked, and lands on a free piece of ground. Its crew gets out, walks from lamp to
 * bench, takes notes and waves. They measure the city for an office of their own. Then they leave.
 *
 * It is a surprise and nothing else: at most once in a run, in most runs never, and whoever misses it misses nothing.
 * The crew can be eaten by any hole that is large enough for a person, and the craft while it stands or is low.
 *
 * In April they drop in again and again, see calendar.ts. Those visits are only something to see: they lift nothing, are
 * worth nothing, begin only where one sees them, and make way as soon as anything else begins. The visit above comes as
 * often as in any other month.
 *
 * It keeps its own time and its own dice, so a run in which nobody comes is the same as before. `begin`, `on`, `update`
 * and `show` are what a large event has.
 */
import { clamp, lerp } from '../core/math';
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { People } from './people';
import { away } from './plan/shape';
import { CH } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/** `sign`: it is coming. `beam`: it lifts something. `land`: it stands. `leave`: it goes up again. `eaten`: it is down the hole, which the game itself notices. */
export type UfoEvent = 'sign' | 'beam' | 'land' | 'leave' | 'eaten';

export interface UfoHooks {
  ufo(e: UfoEvent, x: number, z: number): void;
  /** One of the crew was in the air below the craft when that went away. */
  dropped(o: Obj): void;
}

/** In so many runs somebody is on the way, and between which seconds of the run they arrive. A shorter run ends before that. */
export const CHANCE = 0.3;
export const ARRIVAL = [240, 720] as const;
/** So long they wait for a quiet moment and a free place. Then they go somewhere else. */
const WAITS = 90;
/** Seconds until the first visit in April, and from the end of one to the next. */
export const FIRST = 40;
const AGAIN = [75, 130] as const;
/** So long before the usual visit nobody drops in any more. */
const AHEAD = 60;
/** Seconds between two looks for a place. */
const LOOK = 4;
/** Seconds of each part of the visit. A relaxed run has `PATIENT` more to look at it. */
export const COME = 9;
export const LIFT = 8;
const SHIFT = 3;
const DOWN = 3;
export const STAY = 18;
const PATIENT = 12;
/** So long the crew has to get back on board, and how long when the hole is close. */
const BOARD = 12;
const HURRY = 3.5;
/** Height of the craft while it hovers, in its own size, and how high it begins at least. */
const HOVER = 9;
const SKY = 170;
/** How far to the side it is up there. */
const ASIDE = 60;
/** Metres per second squared on the way up. */
const THRUST = 9;
/** How large it is for the hole that sees it: so much of what the hole can swallow. */
const SHARE = 0.75;
const LARGEST = 3.5;
/** Metres between the hole and the craft when it lands, more beside a large hole. */
const NEAR = 4.5;
/** Places looked at around the hole, from the closest outwards. */
const PLACES = 100;
/** When there is no room for one of that size they come in a smaller one. */
const SMALLER = [1, 0.7, 0.5] as const;
/** Half its width at scale 1, and the height of its floor. */
const HALF = ARCH.ufo.w / 2;
export const FLOOR = 1.2;
/** Radius of the beam at scale 1. */
export const BEAM = 1.9;
/** How high it lifts things, and how fast they go down. */
const LIFTED = 4.5;
const SINK = 2;
/** How far it turns them on the way, in radians. */
const TURNED = 6.55;
/** Below this height, in its own size, the hole can reach it. */
const LOW = 0.6;
/** What it finds interesting enough to lift. All of them stand alone, and nobody sits on them. */
const LIFTS: ReadonlySet<ArchKey> = new Set<ArchKey>(['cow', 'sheep', 'pig', 'horse', 'postbox', 'bin', 'planter', 'bench', 'scarecrow', 'hydrant', 'barrel', 'crate']);
/** What the crew likes to measure. */
const MEASURED: ReadonlySet<ArchKey> = new Set<ArchKey>(['lamp', 'postbox', 'bench', 'hydrant', 'bin', 'planter', 'tree', 'pine', 'bigtree', 'poplar', 'sign', 'statue', 'scarecrow', 'haystack', 'bale', 'cow', 'sheep']);
/** Paces of the crew, in their own size. */
const PACE = 1.6;
const RUN = 3.4;
/** How quickly the beam gets brighter and darker: all of it in half a second. */
const GLOW = 2;
/** Animals graze so far from their place. Machines on the fields use all of their ground. */
const GRAZING = 9;
const GOLD = 2.399963;

type Target = { x: number; z: number; r: number };

/** One of the crew. `out` and `in` are up in the beam below the craft. */
interface Visitor {
  o: Obj;
  mode: 'out' | 'walk' | 'work' | 'wave' | 'home' | 'in';
  /** The corners of the way back to the craft, x and z in turn. */
  way: number[];
  tx: number;
  tz: number;
  t: number;
  phase: number;
  yaw: number;
}

/** What hangs in the beam. It still belongs to its chunk. */
interface Load {
  o: Obj;
  chunk: Chunk;
  index: number;
  up: number;
  yaw: number;
  turn: number;
}

export class Ufo {
  phase: 'none' | 'come' | 'lift' | 'shift' | 'down' | 'stay' | 'board' | 'up' = 'none';
  /** Second of the run in which they arrive. Below zero nobody comes, or they have been here. */
  due: number;
  craft: Obj | null = null;
  readonly crew: Visitor[] = [];
  /** Size of the craft and its crew, and half the width of the craft in metres. */
  size = 1;
  r = HALF;
  /** Where it lands. */
  x = 0;
  z = 0;
  /** How bright the beam is, 0 to 1, and how bright it is going to be. It never flashes. */
  beam = 0;
  private light = 0;
  /** Less movement: it does not turn or sway. */
  still = false;
  /** Height of the craft above `base`, the land below the place it is over. */
  private up = 0;
  private base = 0;
  private sky = SKY;
  private v = 0;
  private t = 0;
  private wait = 0;
  private yaw = 0;
  private clock = 0;
  private dx = 0;
  private dz = 1;
  /** Where it lifts something: above the thing, or above the place where it lands. */
  private hx = 0;
  private hz = 0;
  private aim: { o: Obj; chunk: Chunk } | null = null;
  private load: Load | null = null;
  /** Numbers of its own, so that everything else stays as it is. */
  private rng: Rng;
  private readonly usual: Rng;
  private readonly spare: Rng;
  /** This one only drops in, see above. */
  guest = false;
  /** Second of the run in which the next one drops in. Below zero nobody does. */
  again = -1;
  private now = 0;

  constructor(
    private readonly world: World,
    private readonly people: People,
    seed: number,
    private readonly hooks: UfoHooks,
    private readonly relaxed: boolean,
  ) {
    this.rng = this.usual = new Rng(seed);
    this.spare = new Rng(hash(seed, 7));
    this.due = arrival(seed);
  }

  get on(): boolean {
    return this.phase !== 'none';
  }

  /** Does a visit go on that others wait for? */
  get engaged(): boolean {
    return this.on && !this.guest;
  }

  /** From how far away one sees all of it. 0 when there is nothing. */
  show(h: Target): number {
    if (!this.engaged || this.phase === 'up') return 0;
    const d = Math.hypot(this.x - h.x, this.z - h.z);
    return d < h.r * 6 + 60 ? d + this.r * 3 + 12 : 0;
  }

  /** They come now. False when there is no place for them here, or with `shown` none in the picture. */
  begin(h: Target, shown = false, guest = false): boolean {
    if (this.on) return false;
    this.rng = guest ? this.spare : this.usual;
    const full = clamp((h.r * SHARE) / ARCH.ufo.need, 1, LARGEST);
    let at: [number, number] | null = null;
    let last = 0;
    for (const share of SMALLER) {
      const size = Math.max(1, full * share);
      if (at || size === last) break;
      this.size = last = size;
      this.r = HALF * size;
      at = this.spot(h, shown);
    }
    if (!at) return false;
    this.guest = guest;
    if (!guest) this.due = -1;
    [this.x, this.z] = [this.hx, this.hz] = at;
    this.aim = guest ? null : this.curious();
    if (this.aim) [this.hx, this.hz] = [this.aim.o.x, this.aim.o.z];
    const a = this.rng.range(0, 6.283);
    [this.dx, this.dz] = [Math.sin(a), Math.cos(a)];
    this.yaw = a;
    // From so high up that nobody sees where it comes from.
    this.sky = SKY * Math.max(1, this.size * 0.8);
    for (let k = 0; k < 24 && this.seen(this.hx + this.dx * ASIDE, this.hz + this.dz * ASIDE, this.sky); k++) this.sky += 40;
    this.up = this.sky;
    this.base = this.world.land.ground(this.hx, this.hz);
    this.beam = this.light = this.v = 0;
    const s = this.size;
    this.craft = this.world.spawn(ARCH.ufo, this.hx, this.hz, a, s, s, s, 0xffffff, State.Driven);
    this.craft.keepsake = guest;
    this.enter('come', COME);
    this.place(this.hx + this.dx * ASIDE, this.hz + this.dz * ASIDE);
    this.hooks.ufo('sign', this.x, this.z);
    return true;
  }

  /** `busy` is true while something else goes on that needs all eyes. */
  update(dt: number, h: Target, time: number, busy: boolean): void {
    this.now = time;
    if (this.on && this.guest) {
      const soon = this.due >= 0 && time >= this.due;
      if (busy || soon) this.excuse();
    } else if (!this.on && this.again >= 0 && time >= this.again && !(this.due >= 0 && time > this.due - AHEAD)) {
      this.again = time + LOOK;
      if (!busy) this.begin(h, true, true);
    }
    if (!this.on) {
      if (this.due < 0 || time < this.due || (this.wait -= dt) > 0) return;
      this.wait = LOOK;
      if (time > this.due + WAITS) this.due = -1;
      // For half of the time only where one sees them land.
      else if (!busy) this.begin(h, time < this.due + WAITS / 2);
      return;
    }
    this.t -= dt;
    this.clock += dt;
    this.carry(dt);
    this.walk(dt);
    this.fly(dt, h);
    this.beam += clamp(this.light - this.beam, -dt * GLOW, dt * GLOW);
  }

  /** Something else begins. A guest does not wait to be asked. */
  private excuse(): void {
    if (this.phase === 'stay') this.recall(HURRY);
    else if (this.phase !== 'board' && this.phase !== 'up') this.leave();
  }

  /** The hole has got hold of something of theirs. */
  taken(o: Obj): void {
    if (o !== this.craft) {
      const k = this.crew.findIndex((c) => c.o === o);
      if (k >= 0) this.crew.splice(k, 1);
      return;
    }
    this.craft = null;
    this.finish();
  }

  /** What the hole can reach of the craft. */
  get low(): Obj | null {
    return this.craft && this.craft.y < LOW * this.size ? this.craft : null;
  }

  private enter(phase: Ufo['phase'], t: number): void {
    this.phase = phase;
    this.t = t;
  }

  private fly(dt: number, h: Target): void {
    const { size: s, r } = this;
    const hover = HOVER * s;
    const gap = Math.hypot(this.x - h.x, this.z - h.z) - h.r - r;
    const close = gap < 2;
    // The hole is where they want to be, or far away. Whoever only comes to have a look does not turn them away.
    if (this.phase === 'come' || this.phase === 'lift' || this.phase === 'shift' || this.phase === 'down') {
      if (gap < 0.5 || Math.hypot(this.x - h.x, this.z - h.z) > h.r * 8 + 160) return this.leave();
    }
    const bob = this.still || this.phase === 'stay' || this.phase === 'board' ? 0 : Math.sin(this.clock * 1.7) * 0.25 * s;
    if (!this.still && this.phase !== 'stay' && this.phase !== 'board') this.yaw += dt * 0.35;
    if (this.phase === 'come') {
      const q = clamp(this.t / COME, 0, 1);
      this.up = hover + (this.sky - hover) * q * q;
      const off = ASIDE * q * q * q * q;
      this.place(this.hx + this.dx * off, this.hz + this.dz * off, bob * (1 - q));
      if (this.t > 0) return;
      this.enter('lift', LIFT);
      this.grab();
      if (!this.guest) this.people.gape(this.hx, this.hz);
      this.hooks.ufo('beam', this.hx, this.hz);
    } else if (this.phase === 'lift') {
      this.light = this.t > 1 / GLOW ? 1 : 0;
      this.place(this.hx, this.hz, bob);
      if (this.t > 0) return;
      this.enter('shift', SHIFT);
    } else if (this.phase === 'shift') {
      const q = clamp(1 - this.t / SHIFT, 0, 1);
      const e = q * q * (3 - 2 * q);
      const { land } = this.world;
      this.base = lerp(land.ground(this.hx, this.hz), land.ground(this.x, this.z), e);
      this.place(this.hx + (this.x - this.hx) * e, this.hz + (this.z - this.hz) * e, bob);
      if (this.t > 0) return;
      this.enter('down', DOWN);
    } else if (this.phase === 'down') {
      const q = clamp(this.t / DOWN, 0, 1);
      this.up = hover * q * q;
      this.place(this.x, this.z, bob * q);
      // Also whoever walks in below it now.
      if (!this.guest) this.people.shoo(this.x, this.z, r + 1);
      if (this.t > 0) return;
      this.up = 0;
      this.people.pad.r = 0;
      this.place(this.x, this.z);
      if (!this.guest) this.world.solids.add(this.craft!);
      this.enter('stay', STAY + (this.relaxed ? PATIENT : 0));
      this.board();
      if (!this.guest) this.people.gape(this.x, this.z);
      this.hooks.ufo('land', this.x, this.z);
    } else if (this.phase === 'stay') {
      if (close) this.recall(HURRY);
      else if (this.t <= 0) this.recall(BOARD);
    } else if (this.phase === 'board') {
      this.light = 1;
      if (close) this.t = Math.min(this.t, HURRY);
      const riding = this.crew.some((c) => c.mode === 'in' || c.mode === 'out');
      if (this.crew.length === 0 || (this.t <= 0 && !riding)) this.leave();
    } else if (this.phase === 'up') {
      this.v += THRUST * s * dt;
      this.up += this.v * dt;
      const c = this.craft!;
      const off = this.up > hover * 2 ? this.v * 0.25 * dt : 0;
      this.place(c.x + this.dx * off, c.z + this.dz * off);
      if (this.up > 60 && !this.seen(c.x, c.z, c.y) && !this.load) this.finish();
      else if (this.up > 3000) this.finish();
    }
  }

  private recall(t: number): void {
    this.enter('board', t);
    for (const c of this.crew) if (c.mode !== 'in') this.home(c);
  }

  /** Up and away. Whoever is not on board stays, and is fetched when nobody looks. */
  private leave(): void {
    for (const c of this.crew.splice(0)) this.stranded(c.o);
    this.world.solids.remove(this.craft!);
    // Not from a standstill to the clouds at once.
    this.v = this.light = this.people.pad.r = 0;
    this.enter('up', 0);
    this.hooks.ufo('leave', this.craft!.x, this.craft!.z);
  }

  private finish(): void {
    if (this.craft) this.world.destroy(this.craft);
    this.craft = null;
    for (const { o } of this.crew.splice(0)) {
      // Who was still inside went with it, and who was on the way in or out falls.
      if (o.y >= FLOOR * this.size) this.world.destroy(o);
      else if (o.y > 0.3 * this.size) this.hooks.dropped(o);
      else this.stranded(o);
    }
    // Also when it was eaten on its last metre: nobody runs away from there any more.
    this.beam = this.light = this.people.pad.r = 0;
    this.phase = 'none';
    if (this.guest) this.again = this.now + this.rng.range(...AGAIN);
    // Whatever still hangs there comes down on the spot.
    if (this.load) {
      this.load.up = 0;
      this.carry(0);
    }
  }

  private stranded(o: Obj): void {
    o.y = 0;
    this.world.stage.moved(o);
    this.world.abandon(o);
  }

  /** Puts the craft somewhere. It keeps its height above one level, so that it does not follow every bump. */
  private place(x: number, z: number, bob = 0): void {
    const o = this.craft!;
    const { land, stage } = this.world;
    o.x = x;
    o.z = z;
    o.y = this.up === 0 ? 0 : Math.max(0, this.base + this.up + bob - land.ground(x, z));
    o.setYaw(this.yaw);
    stage.moved(o);
  }

  private seen(x: number, z: number, up: number): boolean {
    const { lens, land } = this.world;
    const y = land.ground(x, z) + up;
    return lens.seesBox(x, z, x, z, y, y + ARCH.ufo.h * this.size, this.r + lens.margin);
  }

  // The beam

  private grab(): void {
    const { aim } = this;
    this.aim = null;
    if (!aim) return;
    const { o, chunk } = aim;
    // It may have been eaten since, or walked on.
    if (o.state !== State.Still || o.chunk !== chunk || Math.hypot(o.x - this.hx, o.z - this.hz) > BEAM * this.size) return;
    o.state = State.Driven;
    this.load = { o, chunk, index: o.index, up: o.y, yaw: 2 * Math.atan2(o.qy, o.qw), turn: 0 };
  }

  /** Lifts what is in the beam, turns it, and lets it down again. */
  private carry(dt: number): void {
    const l = this.load;
    if (!l) return;
    const { o } = l;
    // Its part of the city is gone, and with it the thing.
    if (o.chunk !== l.chunk || o.index !== l.index || o.state !== State.Driven) {
      this.load = null;
      return;
    }
    const lifting = this.phase === 'lift' && this.t > LIFT * 0.35;
    if (dt > 0) l.up = lifting ? Math.min(LIFTED * this.size, l.up + dt * 1.8 * this.size) : Math.max(0, l.up - dt * SINK * this.size);
    // Once around, and a little too far.
    if (lifting && !this.still) l.turn = Math.min(TURNED, l.turn + dt * 1.4);
    o.y = l.up;
    o.setYaw(l.yaw + l.turn);
    if (l.up <= 0 && !lifting) {
      const { solids } = this.world;
      o.state = State.Still;
      this.load = null;
      if (solids.of(o)) solids.add(o);
    }
    this.world.stage.moved(o);
  }

  // The crew

  private board(): void {
    const n = 3 + this.rng.int(3);
    const s = this.size;
    for (let k = 0; k < n; k++) {
      const o = this.world.spawn(ARCH.alien, this.x, this.z, 0, s, s, s, k & 1 ? 0xf2b07c : 0x9fd8b8, State.Driven);
      o.keepsake = this.guest;
      o.y = FLOOR * s;
      this.world.stage.moved(o);
      // One after the other. Until it is their turn they are inside.
      this.crew.push({ o, mode: 'out', way: [], tx: this.x, tz: this.z, t: 0.6 + k * 1.1, phase: k, yaw: (k * 6.283) / n });
    }
  }

  private walk(dt: number): void {
    const s = this.size;
    if (this.phase === 'stay') this.light = this.crew.some((c) => c.mode === 'out') ? 1 : 0;
    for (let k = this.crew.length - 1; k >= 0; k--) {
      const c = this.crew[k]!;
      const { o } = c;
      c.t -= dt;
      if (c.mode === 'out') {
        if (c.t > 0) continue;
        o.y = Math.max(0, o.y - dt * 1.2 * s);
        if (o.y === 0) this.next(c, 0);
      } else if (c.mode === 'in') {
        o.y += dt * 1.6 * s;
        if (o.y >= FLOOR * s) {
          this.crew.splice(k, 1);
          this.world.destroy(o);
          continue;
        }
      } else if (c.mode === 'walk' || c.mode === 'home') this.step(c, dt);
      else {
        // Taking notes, or waving with the whole body.
        o.y = c.mode === 'wave' && !this.still ? Math.abs(Math.sin((this.clock + c.phase) * 5)) * 0.16 * s : 0;
        if (!this.still) o.setYaw(c.yaw + Math.sin((this.clock + c.phase) * (c.mode === 'wave' ? 5 : 1.6)) * 0.22);
        if (c.t <= 0) this.next(c, 0);
      }
      this.world.stage.moved(o);
    }
  }

  private step(c: Visitor, dt: number): void {
    const { o } = c;
    const s = this.size;
    const [dx, dz] = [c.tx - o.x, c.tz - o.z];
    const left = Math.hypot(dx, dz);
    const pace = (c.mode === 'home' ? RUN : PACE) * s * dt;
    if (left > pace) {
      const [ux, uz] = [dx / left, dz / left];
      // Politely behind whoever stands in the way.
      if (c.mode === 'walk' && this.people.list.some((w) => w.active && Math.hypot(w.obj.x - o.x - ux * 0.7 * s, w.obj.z - o.z - uz * 0.7 * s) < 0.55 * s)) {
        o.y = 0;
        return;
      }
      o.x += ux * pace;
      o.z += uz * pace;
      c.yaw = Math.atan2(ux, uz);
      o.setYaw(c.yaw);
      o.y = this.still ? 0 : Math.abs(Math.sin((this.clock + c.phase) * (c.mode === 'home' ? 12 : 7))) * 0.1 * s;
      return;
    }
    [o.x, o.z] = [c.tx, c.tz];
    o.y = 0;
    if (c.mode === 'home') {
      if (c.way.length > 0) this.home(c);
      else c.mode = 'in';
      return;
    }
    c.mode = this.rng.chance(0.3) ? 'wave' : 'work';
    c.t = this.rng.range(1.8, 3.6);
    o.setYaw((c.yaw = c.mode === 'wave' ? 0 : c.yaw));
  }

  /** One corner closer to the craft, the way they came. */
  private home(c: Visitor): void {
    if (c.mode === 'out') {
      c.mode = 'in';
      return;
    }
    c.mode = 'home';
    c.tz = c.way.pop() ?? this.z;
    c.tx = c.way.pop() ?? this.x;
  }

  /** Somewhere else to go: something to measure, or just a few steps. */
  private next(c: Visitor, tries: number): void {
    const { rng, size: s, r } = this;
    const { o } = c;
    const reach = r + 8 * s;
    let x: number, z: number;
    const found = tries < 4 ? this.thing(reach) : null;
    if (found) {
      const d = Math.hypot(found.x - o.x, found.z - o.z) || 1;
      const by = Math.max(0, d - found.reach - 0.8 * s) / d;
      [x, z] = [o.x + (found.x - o.x) * by, o.z + (found.z - o.z) * by];
    } else {
      const a = rng.range(0, 6.283);
      const d = rng.range(r + 1.5 * s, reach);
      [x, z] = [this.x + Math.sin(a) * d, this.z + Math.cos(a) * d];
    }
    if (this.free(o.x, o.z, x, z)) {
      c.way.push(o.x, o.z);
      [c.tx, c.tz] = [x, z];
      c.mode = 'walk';
    } else if (tries < 9) this.next(c, tries + 1);
    else {
      c.mode = 'wave';
      c.t = 2.5;
      c.yaw = 0;
    }
  }

  private thing(reach: number): Obj | null {
    const list: Obj[] = [];
    this.some(this.x, this.z, reach, (o) => {
      if (MEASURED.has(o.arch.key) && o.state === State.Still && Math.hypot(o.x - this.x, o.z - this.z) < reach) list.push(o);
      return false;
    });
    return list.length > 0 ? this.rng.pick(list) : null;
  }

  /** Can they walk there in a straight line? Not across a road, not through a wall and not into the water. */
  private free(x0: number, z0: number, x1: number, z1: number): boolean {
    const { solids, land, cutter } = this.world;
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(d / (0.6 * this.size));
    for (let k = 1; k <= n; k++) {
      const [x, z] = [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n];
      if (Math.hypot(x - this.x, z - this.z) < this.r) continue;
      if (solids.hit(x, z, 0.35 * this.size) || land.ground(x, z) < land.tide(x, z) + 0.1) return false;
      if (cutter.onRoad(x, z, 0.5 * this.size)) return false;
    }
    return true;
  }

  // Places

  /** Is there anything around a place that `test` says yes to? It gets everything that may reach into a circle of `r` metres. */
  private some(x: number, z: number, r: number, test: (o: Obj, chunk: Chunk | null) => boolean): boolean {
    const far = r + CH;
    for (const c of this.world.chunks.values()) {
      if (Math.abs((c.cx + 0.5) * CH - x) > far || Math.abs((c.cz + 0.5) * CH - z) > far) continue;
      for (const o of c.objs) if (o && test(o, c)) return true;
    }
    return this.world.strays.some((o) => test(o, null));
  }

  /** Is there nothing higher than `h` metres within `r` metres, apart from one thing? */
  private clear(x: number, z: number, r: number, h: number, but: Obj | null = null): boolean {
    return !this.some(x, z, r, (o) => o !== but && o.y + o.arch.h * o.sy > h && Math.hypot(o.x - x, o.z - z) < r + o.reach);
  }

  /** Does an animal graze here, or a machine drive? */
  private worked(x: number, z: number): boolean {
    for (const c of this.world.chunks.values()) {
      for (const i of c.herd) {
        const [o, it] = [c.objs[i], c.data.items[i]];
        if (!o || !it) continue;
        const roam = it.roam ?? 0;
        if (Math.hypot(it.x - x, it.z - z) < this.r + o.reach + (o.arch.cat === 'animals' ? Math.min(roam, GRAZING) : roam)) return true;
      }
    }
    return false;
  }

  /** Something nearby that is worth a closer look, with nothing in the way of the craft on its way from there to here. */
  private curious(): { o: Obj; chunk: Chunk } | null {
    const s = this.size;
    const list: { o: Obj; chunk: Chunk; d: number }[] = [];
    this.some(this.x, this.z, 26 * s, (o, chunk) => {
      const d = Math.hypot(o.x - this.x, o.z - this.z);
      if (chunk && d < 26 * s && o.state === State.Still && LIFTS.has(o.arch.key) && !o.top && !o.base) list.push({ o, chunk, d });
      return false;
    });
    list.sort((a, b) => a.d - b.d);
    for (const { o, chunk } of list.slice(0, 12)) {
      // Nobody sits on it, nothing hangs over it, and there is room for the craft all the way.
      if (this.some(o.x, o.z, 2, (q) => q.arch.cat === 'people' && Math.hypot(q.x - o.x, q.z - o.z) < 1.8)) continue;
      if (!this.clear(o.x, o.z, 1.2, o.arch.h * o.sy + 0.1, o)) continue;
      const n = Math.ceil(Math.hypot(o.x - this.x, o.z - this.z) / this.r);
      let free = true;
      for (let k = 0; k <= n && free; k++) free = this.clear(this.x + ((o.x - this.x) * k) / n, this.z + ((o.z - this.z) * k) / n, this.r, (HOVER - 1.5) * s);
      if (free && this.clear(o.x, o.z, this.r + 7, 38)) return { o, chunk };
    }
    return null;
  }

  /** Level ground where nothing stands, nobody drives and no tower is close. Best of all where one sees the whole craft, then in the picture at least. */
  private spot(h: Target, only: boolean): [number, number] | null {
    const { land, solids, cutter, lens } = this.world;
    const { r, size: s } = this;
    const first = this.rng.range(0, 6.283);
    let best: [number, number] | null = null;
    // Three with room around it, two for just all of it, one for a part, none for a place beside the picture.
    let rank = only ? 0 : -1;
    for (let n = 0; n < PLACES; n++) {
      const a = first + n * GOLD;
      // As close as it can be without being on the way: a small hole does not see far.
      const d = h.r * 1.5 + r + NEAR + (n / PLACES) * (h.r * 2 + 27);
      const [x, z] = [h.x + Math.sin(a) * d, h.z + Math.cos(a) * d];
      if (!this.world.chunkAt(x, z) || solids.hit(x, z, r * 0.9)) continue;
      // The hole has to get there.
      if (this.world.plan.fence?.within(x, z, r) === false) continue;
      const y = land.ground(x, z);
      let level = true;
      for (let k = 0; k < 5 && level; k++) {
        const [px, pz] = k === 4 ? [x, z] : [x + (k & 1 ? r : -r) * 0.7, z + (k & 2 ? r : -r) * 0.7];
        const g = land.ground(px, pz);
        level = Math.abs(g - y) < 0.25 * s && g > land.tide(px, pz) + 0.1 && !cutter.onRoad(px, pz, 2.5) && cutter.onPath(px, pz) <= 0;
      }
      const sees = (margin: number): boolean => !lens.open || lens.seesBox(x, z, x, z, y, y + ARCH.ufo.h * s, margin);
      const good = sees(-r * 1.5 - 1) ? 3 : sees(-r) ? 2 : sees(0) ? 1 : 0;
      if (!level || good <= rank || cutter.lines(x, z).some((l) => away(l.pts, x, z) < l.half + r + 2.5)) continue;
      if (!this.clear(x, z, r, 0.6) || !this.clear(x, z, r + 7, 38) || this.worked(x, z)) continue;
      best = [x, z];
      rank = good;
      if (good === 3) break;
    }
    return best;
  }
}

/** When somebody comes in a run with these dice, in seconds. Below zero in most of them: nobody does. */
export function arrival(seed: number): number {
  const rng = new Rng(hash(seed, 1));
  return rng.chance(CHANCE) ? rng.range(...ARRIVAL) : -1;
}
