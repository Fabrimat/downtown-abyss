/**
 * Who has the hole in sight. Three kinds of them: whoever keeps the file open, whoever is about to
 * strike, and whoever would report the next bite. The first two are read from the places where the
 * game decides them, and the third is decided here, so that nothing can be shown that is not true.
 */
import { lerp } from '../core/math';
import { CH } from './terrain';
import { State, chunkKey, type Obj, type World } from './world';
import type { ArchKey, Archetype } from './archetypes';
import type { Crews } from './crews';
import type { Field } from './field';
import { Act } from './folk';
import type { Lookout } from './lookout';
import type { People } from './people';
import type { Services } from './services';
import type { Solids, Wall } from './solids';
import type { Tender } from './tender';
import type { Traffic } from './traffic';
import type { Zoo } from './zoo';

/** The most dangerous first. */
export const WATCHERS = ['helicopter', 'tender', 'crawler', 'mixer', 'balloon', 'patrol', 'driver', 'passer'] as const;
export type Who = (typeof WATCHERS)[number];

export interface Watcher {
  who: Who;
  x: number;
  z: number;
  /** Keeps the file open. */
  holds: boolean;
  /** Is about to strike, or can from where it is. */
  aims: boolean;
}

export interface Watched {
  readonly hole: { x: number; z: number; r: number };
  readonly crews: Crews;
  readonly services: Services;
  readonly field: Field;
  readonly tender: Tender;
  readonly lookout: Lookout;
  readonly witnesses: Witnesses;
}

/** The most dangerous first, and of the same kind the closest. */
export function watchers({ hole, crews, services, field, tender, lookout, witnesses }: Watched): Watcher[] {
  const out: Watcher[] = [];
  const add = (who: Who, at: { x: number; z: number }, holds: boolean, aims: boolean): void => void out.push({ who, x: at.x, z: at.z, holds, aims });
  // Something else may be taken for the hole. A lid goes where it was aimed, a mixer decides when it pours.
  const { heli, lid, air } = crews;
  if (heli.active && !air.fooled && !air.away) add('helicopter', heli, false, lid.phase === 'aim' || lid.phase === 'fall');
  if (!crews.bait) for (const c of crews.inReach(hole)) add('mixer', c.obj, false, true);
  const { boat, plug } = tender;
  if (boat && (plug.phase === 'aim' || plug.phase === 'swing')) add('tender', boat.obj, false, true);
  const { rover, ring } = field;
  if (rover.obj && (ring.phase === 'mark' || ring.phase === 'shoot')) add('crawler', rover.obj, false, true);
  if (lookout.sees && lookout.balloon.obj) add('balloon', lookout.balloon.obj, true, false);
  for (const o of services.lookingOn()) add('patrol', o, true, false);
  // A patrol or a mixer that is in the list already does not look twice.
  const known = out.length;
  for (const w of witnesses.list) if (w.sure && standing(w.o) && !out.slice(0, known).some((k) => k.x === w.o.x && k.z === w.o.z)) add(w.who, w.o, false, false);
  const far = (w: Watcher): number => Math.hypot(w.x - hole.x, w.z - hole.z);
  return out.sort((a, b) => WATCHERS.indexOf(a.who) - WATCHERS.indexOf(b.who) || far(a) - far(b));
}

/** Seconds between two looks around. Whoever sees it in two of them is sure. */
export const GLANCE = 0.25;
/** So much of the usual attention a bite gets that nobody saw. */
export const UNSEEN = 0.5;
/** Whatever is as large as this is heard falling, wherever it stands. So are buildings and trains. */
export const LOUD = 3;
/** How far people see the hole: at least so far, more for each metre of its radius, and never further than the last. */
export const SIGHT = { least: 7, more: 2, most: 45 } as const;
/** What is left of that in the middle of the night, and beside a street lamp. */
export const DARK = 0.5;
export const LAMPLIT = 0.8;
/** Metres around the rim that a lamp lights up. */
const LAMP = 5;
/** Height of the eyes, on foot and behind a wheel. */
const EYES = 1.6;
/** Metres between two places on the way that are looked at. */
const STEP = 1.2;
/** So wide is the crown of a tree, for those who look through it. */
const CROWN = 1.2;
const TREES: ReadonlySet<ArchKey> = new Set<ArchKey>(['tree', 'pine', 'poplar', 'bigtree', 'appletree']);
/** Half the width of what is too thin to hide anything. */
const POST = 0.3;
/** A roof on legs: people stand under it and look out. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['parasol', 'stall', 'marketstall', 'xmasstall']);
/** So many are kept in mind that one gulp does not take them all, while others stand behind them. */
const ENOUGH = 12;

export const loud = (a: Archetype, need: number): boolean => a.cat === 'buildings' || a.cat === 'rail' || need >= LOUD;

/** Somebody who has begun to fall does not tell anybody any more. */
const standing = (o: Obj): boolean => o.state !== State.Loose && o.state !== State.Gone && o.y > -0.2;

interface Witness {
  o: Obj;
  who: Who;
  /** Has seen it for long enough. */
  sure: boolean;
}

export interface Scene {
  readonly hole: { x: number; z: number; r: number };
  readonly night: number;
  readonly people: People;
  readonly traffic: Traffic;
  readonly world: World;
  readonly zoo: Zoo;
  /** A mutation can see to it that nobody in the street notices the hole. */
  readonly organs: { readonly hushed: boolean };
}

/** People in the street and behind a wheel, who would report a bite. Looks around a few times per second. */
export class Witnesses {
  list: Witness[] = [];
  /** How far they see the hole at the moment. */
  range = 0;
  private wait = 0;
  /** Whoever stands there when a run begins or goes on has seen it already. */
  private first = true;

  /** Tells whether it has looked around in this step. */
  update(dt: number, scene: Scene): boolean {
    this.wait -= dt;
    if (this.wait > 0) return false;
    this.wait = GLANCE;
    const { hole, night, people, traffic, world, zoo } = scene;
    if (scene.organs.hushed) {
      this.list = [];
      return true;
    }
    this.range = Math.min(SIGHT.most, SIGHT.least + SIGHT.more * hole.r) * lerp(1, this.lamp(scene) ? LAMPLIT : DARK, night);
    const near: { o: Obj; who: Who; d: number }[] = [];
    const add = (o: Obj, who: Who): void => {
      const d = Math.hypot(o.x - hole.x, o.z - hole.z) - hole.r;
      if (d < this.range && d > -0.3 && standing(o)) near.push({ o, who, d });
    };
    for (const w of people.list) if (w.active && !DAZED.has(w.obj.act) && !w.obj.keepsake) add(w.obj, 'passer');
    // Those on benches, at stalls and in the fields.
    const far = this.range + hole.r;
    for (let i = Math.floor((hole.x - far) / CH); i <= Math.floor((hole.x + far) / CH); i++)
      for (let j = Math.floor((hole.z - far) / CH); j <= Math.floor((hole.z + far) / CH); j++)
        for (const o of world.chunks.get(chunkKey(i, j))?.objs ?? []) if (o?.arch.cat === 'people' && !o.keepsake) add(o, 'passer');
    // Everybody has got out of some that are parked.
    for (const c of traffic.cars) if (c.active && c.obj.riders > 0) add(c.obj, 'driver');
    // Whoever sits on two wheels, in the open.
    for (const o of traffic.saddles.riders) add(o, 'passer');
    // A keeper on the run has eyes for the hole as well. Animals tell nobody.
    for (const w of zoo.out) if (w.keeper) add(w.obj, 'passer');
    near.sort((a, b) => a.d - b.d);
    const before = this.list;
    this.list = [];
    for (const { o, who, d } of near) {
      if (this.list.length === ENOUGH) break;
      if (clear(world.solids, o, hole, d)) this.list.push({ o, who, sure: this.first || before.some((w) => w.o === o) });
    }
    this.first = false;
    return true;
  }

  /** Is there anybody who would report it if this went down now? */
  sees(o: Obj): boolean {
    return this.list.some((w) => w.sure && w.o !== o && standing(w.o));
  }

  /** Is there light at the rim? */
  private lamp({ hole, night, world }: Scene): boolean {
    if (night < 0.05) return false;
    const far = hole.r + LAMP;
    for (let x = hole.x - far; x <= hole.x + far; x += 3.5)
      for (let z = hole.z - far; z <= hole.z + far; z += 3.5)
        for (const w of world.solids.at(x, z)) if (w.o.arch.key === 'lamp' && standing(w.o) && Math.hypot(w.x - hole.x, w.z - hole.z) < far) return true;
    return false;
  }
}

/** On the ground, or in the air. */
const DAZED: ReadonlySet<number> = new Set<number>([Act.Fall, Act.Floor, Act.Fly, Act.Flat]);

/** What has fallen over is only as high as it is thick. */
const height = (o: Obj): number => (Math.abs(1 - 2 * (o.qx * o.qx + o.qz * o.qz)) < 0.5 ? Math.min(o.arch.w * o.sx, o.arch.d * o.sz) : o.arch.h * o.sy);

/** Is there nothing in the way between somebody and the closest place at the rim? The line falls from the eyes to the ground. */
export function clear(solids: Solids, o: Obj, hole: { x: number; z: number; r: number }, d: number): boolean {
  const l = d + hole.r || 1;
  const ux = (hole.x - o.x) / l;
  const uz = (hole.z - o.z) / l;
  const end = d - 0.4;
  // No step is longer than what a cell knows of its surroundings, so nothing thin is missed between two of them.
  for (let s = 0; s < end + STEP; s += STEP) {
    const at = Math.min(s, end);
    for (const w of solids.at(o.x + ux * at, o.z + uz * at)) {
      if (w.o === o || w.o === o.carrier || OPEN.has(w.o.arch.key)) continue;
      const out = leaves(w, o.x, o.z, ux, uz, end);
      // The line is at its lowest where it comes out behind.
      if (out > 0 && w.o.y + height(w.o) > EYES * (1 - out / d) + 0.1) return false;
    }
  }
  return true;
}

/** Metres along a line until it comes out of something that is in the way, `end` at most. Zero when it goes past. */
function leaves(w: Wall, x: number, z: number, ux: number, uz: number, end: number): number {
  const dx = w.x - x;
  const dz = w.z - z;
  if (TREES.has(w.o.arch.key)) {
    const along = dx * ux + dz * uz;
    return along > 0 && along < end && Math.abs(dx * uz - dz * ux) < CROWN ? along : 0;
  }
  // Nobody hides behind a post.
  if (w.hw < POST && w.hd < POST) return 0;
  let from = 0;
  let to = end;
  for (const [ax, az, half] of [[w.fx, w.fz, w.hd], [w.fz, -w.fx, w.hw]] as const) {
    const go = ux * ax + uz * az;
    const mid = dx * ax + dz * az;
    if (Math.abs(go) < 1e-6) {
      if (Math.abs(mid) > half) return 0;
      continue;
    }
    const a = (mid - half) / go;
    const b = (mid + half) / go;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to ? to : 0;
}
