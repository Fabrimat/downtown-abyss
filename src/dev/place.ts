/** Puts things into the city: something that only stands there, or somebody who goes on by themselves. */
import { ARCH, AFLOAT, type ArchKey } from '../sim/archetypes';
import type { Boat } from '../sim/boats';
import { KINDS } from '../sim/fleet';
import { cast } from '../sim/folk';
import type { Game } from '../sim/game';
import type { People, Walker } from '../sim/people';
import type { Line } from '../sim/plan/net';
import { ride, walkAt } from '../sim/plan/streets';
import type { TrafficEnv } from '../sim/traffic';
import type { TrainKind } from '../sim/trains';
import { State, type Obj } from '../sim/world';
import { mark } from './session';

/** Who can be sent on their way, by what they need. */
export const GOING = {
  // A caravan has no engine.
  road: KINDS.filter((k) => k !== 'caravan'),
  walk: ['person', 'worker', 'gazer', 'jogger'],
  rail: ['passenger', 'freight', 'gravy', 'golden'],
  water: ['rowboat', 'pedalo', 'sailboat', 'boat', 'tug', 'trawler', 'barge', 'ferry', 'freighter', 'dolphin', 'whale'],
} as const satisfies { road: readonly ArchKey[]; walk: readonly ArchKey[]; rail: readonly TrainKind[]; water: readonly ArchKey[] };
export type Way = keyof typeof GOING;

export const NOWHERE: Readonly<Record<Way, string>> = {
  road: 'No free road is near, or there are too many vehicles. A bus needs a bus line',
  walk: 'No pavement is near, or there are too many people',
  rail: 'No railway is near, or it is not free',
  water: 'No water is near that is wide and deep enough',
};

/** What is reached for inside the game. `tests/views.test.ts` checks that it is still there. */
export interface Inside {
  game: { env(): TrafficEnv };
  people: { slot(): Walker | null; paths(x: number, z: number): Line[]; create(w: Walker, key: ArchKey, x: number, z: number): void; stroll(w: Walker, line: Line, side: number, dir: number, s: number): void };
  boats: { spawn(env: TrafficEnv, from: number, name?: string): Boat | null };
}
export function inside(g: Game): Inside {
  return { game: g, people: g.people, boats: g.boats } as unknown as Inside;
}

const PAINT = 0xd9574a;
/** Places that are tried before giving up. */
const TRIES = 80;

/** Stands something in front of the hole, to the north, where it can be seen. */
export function put(g: Game, key: ArchKey, scale = 1): Obj {
  mark('placing');
  const { hole, world } = g;
  const arch = ARCH[key];
  const x = hole.x;
  const z = hole.z - hole.r - (Math.max(arch.d, arch.w) * scale) / 2 - 1.5;
  const o = world.spawn(arch, x, z, 0, scale, scale, scale, arch.cat === 'vehicles' ? PAINT : 0xffffff, State.Still);
  if (arch.cat === 'people') {
    o.look = (Math.random() * 0x7fffffff) | 0;
    cast(o, world.cutter.areaAt(x, z) ?? 'suburbs', world.night, undefined, false, world.weather.cold);
  }
  world.abandon(o);
  return o;
}

/** Sends somebody on their way as close as possible. Null if there is no place for them. */
export function send(g: Game, way: Way, key: string): Obj | null {
  mark('placing');
  const { hole } = g;
  const env = { ...inside(g).game.env() };
  for (let k = 0; k < TRIES; k++) {
    // First here, then further away.
    env.range = 20 + hole.r * 2 + (k / TRIES) * (way === 'water' || way === 'rail' ? 220 : 60);
    const o = way === 'road' ? drive(g, env, key as ArchKey) : way === 'walk' ? walk(g, env, key as ArchKey) : way === 'rail' ? (g.trains.spawn(env, key as TrainKind)?.cars[0] ?? null) : (inside(g).boats.spawn(env, 0.3, key)?.obj ?? null);
    if (o) return o;
  }
  return null;
}

function drive(g: Game, env: TrafficEnv, key: ArchKey): Obj | null {
  const { x, z } = g.hole;
  const c = g.traffic.spawn(env, 0.2, false, 1, { key, tint: PAINT, riders: 1, duty: { x, z, near: 0, there: true } });
  if (!c) return null;
  if (c.obj.arch.key !== key) {
    // Where no bus line runs the game sends a van instead.
    g.world.destroy(c.obj);
    g.traffic.release(c);
    return null;
  }
  // Called up like a siren, but it has nothing to do here.
  c.duty = null;
  return c.obj;
}

function walk(g: Game, env: TrafficEnv, key: ArchKey): Obj | null {
  const people = inside(g).people;
  const a = Math.random() * Math.PI * 2;
  const paths = people.paths(env.x + Math.cos(a) * env.range * 0.6, env.z + Math.sin(a) * env.range * 0.6);
  const line = paths[Math.floor(Math.random() * paths.length)];
  if (!line) return null;
  const side = Math.random() < 0.5 ? 1 : -1;
  const s = line.length * (0.15 + Math.random() * 0.7);
  const [x, z] = ride(line, 1, s, side * walkAt(line));
  if (Math.hypot(x - env.x, z - env.z) > env.range || Math.hypot(x - env.x, z - env.z) < env.r + 3) return null;
  const w = people.slot();
  if (!w) return null;
  people.create(w, key, x, z);
  people.stroll(w, line, side, Math.random() < 0.5 ? 1 : -1, s);
  return w.obj;
}

/** Has this kind a place on land? For a hint only: everything can be put everywhere. */
export const floats = (key: ArchKey): boolean => AFLOAT.has(key);

export type { People };
