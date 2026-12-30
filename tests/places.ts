/**
 * Finds places of the plan for the tests that need a particular one. Everything is searched from
 * fixed points outwards, so every run finds the same place.
 */
import { stopsOn } from '../src/sim/plan/buses';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS, type GameHooks } from '../src/sim/game';
import type { Halt } from '../src/sim/halts';
import type { ModeId } from '../src/sim/modes';
import type { Walker } from '../src/sim/people';
import type { Line, Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, away } from '../src/sim/plan/shape';
import { siteOf } from '../src/sim/plan/site';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import { CH, WATER } from '../src/sim/terrain';
import type { Car } from '../src/sim/traffic';
import type { Train } from '../src/sim/trains';
import { State, World } from '../src/sim/world';

export const DT = 1 / 60;
export const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

export interface Opts {
  seed?: number;
  r?: number;
  x?: number;
  z?: number;
  hooks?: Partial<GameHooks>;
  mode?: ModeId;
}

/** A game without anybody in it. Without a place it starts where a run would. */
export function empty(opts: Opts = {}): Game {
  const game = new Game({ seed: opts.seed ?? 3, x: opts.x, z: opts.z, mass: massFor(opts.r ?? 0.85), mode: opts.mode ?? 'hungry', hooks: { ...NO_HOOKS, ...opts.hooks } });
  game.range = 120;
  game.prepare();
  clear(game);
  return game;
}

export function clear(game: Game): void {
  for (const w of game.people.list) {
    if (!w.active) continue;
    game.people.release(w);
    game.world.destroy(w.obj);
  }
  for (const c of game.traffic.cars) {
    if (!c.active) continue;
    // Nobody is thrown off: they are gone with it.
    game.traffic.saddles.vanish(c.obj);
    if (c.tow) game.world.destroy(c.tow.obj);
    c.tow = null;
    game.traffic.release(c);
    game.world.destroy(c.obj);
  }
  for (const c of game.cycles.list) {
    if (!c.active) continue;
    game.traffic.saddles.vanish(c.obj);
    c.active = false;
    game.world.destroy(c.obj);
  }
}

export type Moving = 'people' | 'traffic' | 'trains' | 'trams';

/** Steps only the moving city, without the hole. Nothing new arrives. */
export function live(game: Game, seconds: number, each: (t: number) => unknown = () => undefined, move: readonly Moving[] = ['trains', 'traffic', 'people']): void {
  game.people.target = 0;
  game.traffic.target = 0;
  const env = { x: game.hole.x, z: game.hole.z, r: 0.1, time: game.time, range: 200, tick: 1000, railClosed: (node: Node) => game.trains.closed(node) };
  const trains = game.trains as unknown as { run(q: Train, dt: number, e: typeof env): void };
  for (let t = 0; t < seconds; t += DT) {
    env.tick++;
    env.time += DT;
    if (move.includes('trains')) for (const q of game.trains.list) if (q.active) trains.run(q, DT, env);
    if (move.includes('trams')) {
      game.trams.update(DT, env);
      (game as unknown as { meet(): void }).meet();
    }
    if (move.includes('traffic')) game.traffic.update(DT, env);
    if (move.includes('people')) game.people.update(DT, env);
    game.bodies.step(DT, { x: 1e6, z: 1e6, r: 0.1, vx: 0, vz: 0 }, 1);
    if (each(t) === true) return;
  }
}

export function walker(game: Game, x: number, z: number): Walker {
  const o = game.world.spawn(ARCH.person, x, z, 0, 1, 1, 1, 0, State.Driven);
  o.state = State.Still;
  const w = game.people.startle(o)!;
  w.mode = 'walk';
  w.speed = 1.4;
  return w;
}

export function driver(game: Game, key: 'car' | 'bus' | 'truck', line: Line, dir: number, s: number, lane = 0): Car {
  const c = game.traffic.cars.find((k) => !k.active)!;
  Object.assign(c, { active: true, line, dir, lane, s, v: 7, len: ARCH[key].d, wide: ARCH[key].w, top: 9, next: null, turn: -1, pass: false, over: false, stuck: 0, foe: null, waited: 0, queued: 0, hunter: false, halt: null, looked: false, dwell: -1, pull: 0, side: 0, swing: 0, mull: 0, gear: 1, bank: 0, held: 0, blocked: 0, shock: 0, honk: 0, route: null, leg: -1, doors: 0, blind: false, quick: false, crash: 0, spared: 0, visit: null, scouted: null });
  c.obj = game.world.spawn(ARCH[key], 0, 0, 0, 1, 1, 1, 0, State.Driven);
  c.obj.riders = key === 'bus' ? 9 : 1;
  game.traffic.settleIn(c);
  // A step of no time tells it where it is.
  game.traffic.target = 0;
  game.traffic.update(0, { x: game.hole.x, z: game.hole.z, r: 0.1, time: game.time, range: 200, tick: 1, railClosed: () => false });
  return c;
}

/** Lines around a point, the closest rings of chunks first. */
export function* linesAround(world: Pick<World, 'cutter'>, x = 0, z = 0, rings = 30): Generator<Line> {
  const seen = new Set<number>();
  for (let r = 0; r <= rings; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const l of world.cutter.lines(x + i * CH, z + j * CH)) {
          if (seen.has(l.id)) continue;
          seen.add(l.id);
          yield l;
        }
      }
    }
  }
}

export function junctions(world: World, x = 0, z = 0, rings = 30): Generator<Node> {
  const seen = new Set<number>();
  return (function* () {
    for (const l of linesAround(world, x, z, rings)) {
      for (const n of [l.a, l.b]) {
        if (seen.has(n.id)) continue;
        seen.add(n.id);
        yield n;
      }
    }
  })();
}

/** How far a line leaves the straight way between its ends. */
function bend(l: Line): number {
  const p = l.pts;
  const chord = [p[0]!, p[1]!, p[p.length - 2]!, p[p.length - 1]!];
  let worst = 0;
  for (let s = 0; s < l.length; s += 3) {
    const [x, z] = along(l.pts, s);
    worst = Math.max(worst, away(chord, x, z));
  }
  return worst;
}

function level(world: World, l: Line): boolean {
  for (let s = 0; s <= l.length; s += 6) {
    const [x, z] = along(l.pts, s);
    if (Math.abs(world.land.ground(x, z)) > 0.05) return false;
  }
  return true;
}

export interface Street {
  /** Where the hole waits: well off to the side. */
  x: number;
  z: number;
  id: number;
}

/** A long, straight, level street without rails at either end. */
export function straightStreet(seed: number, length = 68): Street {
  const world = new World(seed);
  for (const l of linesAround(world)) {
    if ((l.kind !== 'street' && l.kind !== 'link') || l.length < length || bend(l) > 0.2 || !level(world, l)) continue;
    if ([l.a, l.b].some((n) => world.cutter.junction(n).rail || world.cutter.junction(n).arms.length < 2)) continue;
    const [x, z, dx, dz] = along(l.pts, l.length / 2);
    return { x: x - dz * 34, z: z + dx * 34, id: l.id };
  }
  throw new Error(`no straight street in city ${seed}`);
}

/** The same line in another copy of the city. */
export function lineById(game: Game, id: number, x = game.hole.x, z = game.hole.z): Line {
  for (const l of linesAround(game.world, x, z, 4)) if (l.id === id) return l;
  throw new Error(`no line ${id}`);
}

export function onStreet(seed: number, length?: number): { game: Game; line: Line } {
  const at = straightStreet(seed, length);
  const game = empty({ seed, x: at.x, z: at.z });
  return { game, line: lineById(game, at.id) };
}

/** A game next to a halt of the wanted kind: the platform or the bus stop of a fixed city. */
export function findHalt(kind: 'bus' | 'rail', fits: (h: Halt) => boolean = () => true): { game: Game; halt: Halt } {
  for (let seed = 1; seed < 20; seed++) {
    const world = new World(seed);
    for (const l of linesAround(world, 0, 0, 14)) {
      // The plan knows where stops are, long before a city stands there.
      if (kind === 'rail' ? l.kind !== 'rail' || !world.cutter.station(l) : l.kind === 'rail' || stopsOn(world.plan, l).length === 0) continue;
      const [x, z, dx, dz] = along(l.pts, (kind === 'rail' ? world.cutter.stop(l) : null) ?? l.length / 2);
      // Beside the line, so that the hole is in nobody's way.
      const game = empty({ seed, x: x - dz * 28, z: z + dx * 28 });
      // Stops lie anywhere along their street.
      game.world.stream(x, z, 90, Infinity);
      for (const c of game.world.chunks.values()) {
        const halt = c.halts.find((h) => h.kind === kind && h.line.id === l.id && fits(h));
        if (halt) return { game, halt };
      }
    }
  }
  throw new Error(`no ${kind} halt`);
}

/** Level crossings: a railway and one road that goes over it. */
export function crossings(world: World, most: number): Node[] {
  const out: Node[] = [];
  for (const n of junctions(world, 0, 0, 40)) {
    if (!n.lines.some((l) => l.kind === 'rail')) continue;
    const j = world.cutter.junction(n);
    if (!j.rail || j.arms.length !== 2 || n.lines.filter((l) => l.kind === 'rail').length !== 2 || j.arms.some((a) => a.line.length < 30)) continue;
    out.push(n);
    if (out.length >= most) break;
  }
  return out;
}

export function signalJunctions(world: World, most: number): Node[] {
  const out: Node[] = [];
  for (const n of junctions(world)) {
    if (!world.cutter.junction(n).signal) continue;
    out.push(n);
    if (out.length >= most) break;
  }
  return out;
}

/** Every second chunk around the origin, ring by ring from `from` on. */
function* rings(from: number, to: number): Generator<[number, number]> {
  for (let r = from; r <= to; r += 2) {
    for (let i = -r; i <= r; i += 2) {
      for (let j = -r; j <= r; j += 2) {
        if (Math.max(Math.abs(i), Math.abs(j)) === r) yield [i, j];
      }
    }
  }
}

/** Halfway up the closest mountain. */
export function mountain(seed: number): { x: number; z: number } {
  const { macro } = new World(seed).plan;
  for (let r = 2; r < 20; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const m = macro.massif(i, j);
        if (m) return { x: Math.round(m.x + m.r * 0.5), z: Math.round(m.z) };
      }
    }
  }
  throw new Error(`no mountain in city ${seed}`);
}

/** Houses on a slope that is not a mountain. */
export function hillTown(seed: number): { x: number; z: number } {
  const { land, cutter } = new World(seed);
  for (const [cx, cz] of rings(20, 120)) {
    const x = (cx + 0.5) * CH;
    const z = (cz + 0.5) * CH;
    if (land.high(cx, cz) - land.low(cx, cz) < 4 || land.low(cx, cz) < 0 || land.rise(x, z) > 0) continue;
    // Farms are not towns.
    if (['fields', 'meadow'].includes(cutter.areaAt(x, z) ?? '')) continue;
    if (cutter.cut(cx, cz).items.filter((it) => it.arch.cat === 'buildings').length >= 3) return { x: Math.round(x), z: Math.round(z) };
  }
  throw new Error(`no town on a hill in city ${seed}`);
}

/** In front of the nearest stadium. */
export function kickOff(seed: number): { x: number; z: number } {
  const plan = new Plan(seed);
  const all = [];
  for (let i = -4; i <= 3; i++) for (let j = -4; j <= 3; j++) for (const b of plan.face(i, j).net.blocks) if (b.arena) all.push(b.arena);
  const q = all.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  if (!q) throw new Error(`no stadium in city ${seed}`);
  const [x, z] = siteOf(q, 0, 8);
  return { x: Math.round(x), z: Math.round(z) };
}

/** Farmland with animals and a machine at work. */
export function herds(seed: number): { x: number; z: number } {
  const { cutter } = new World(seed);
  for (const [cx, cz] of rings(2, 60)) {
    const items = [0, 1].flatMap((i) => [0, 1].flatMap((j) => cutter.cut(cx + i, cz + j).items));
    if (items.filter((it) => it.arch.cat === 'animals').length < 10 || !items.some((it) => it.arch.cat === 'vehicles' && it.roam)) continue;
    return { x: (cx + 1) * CH, z: (cz + 1) * CH };
  }
  throw new Error(`no farmland in city ${seed}`);
}

export type Waters = 'port' | 'coast' | 'offing' | 'lake' | 'river';

/** Water of every kind close to the origin of a city. */
export function waters(seed: number): Partial<Record<Waters, [x: number, z: number]>> {
  const { macro } = new World(seed).plan;
  const { land } = new World(seed);
  const out: Partial<Record<Waters, [number, number]>> = {};
  let widest = 0;
  for (let r = 0; r <= 7; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const [x, z] = macro.centre(i, j);
        if (macro.flow(i, j).lake) out.lake ??= [x, z];
        for (const s of [false, true]) {
          const l = macro.link(i, j, s);
          if (l.port && !out.port) {
            // From the middle of the quay out to the water.
            const [px, pz] = macro.at(l, l.coast);
            for (let k = 0; k < 16 && !out.port; k++) {
              const a = (k * Math.PI) / 8;
              const p: [number, number] = [px + Math.cos(a) * 60, pz + Math.sin(a) * 60];
              if (land.ground(...p) < WATER - 5 && land.ground(px + Math.cos(a) * 120, pz + Math.sin(a) * 120) < WATER - 5) out.port = p;
            }
          }
          if (l.river >= 0 && l.width > widest && r <= 5) {
            const [px, pz] = macro.at(l, l.river);
            if (land.ground(px, pz) > WATER - 2) continue;
            widest = l.width;
            out.river = [px, pz];
          }
        }
        if (macro.wet(i, j) <= 0 || land.ground(x, z) > WATER - 7.7) continue;
        const d = land.offshore(x, z);
        if (d > 175) out.offing ??= [x, z];
        else if (d > 30 && d < 110) out.coast ??= [x, z];
      }
    }
  }
  return out;
}

/** The edge of a lake or of the sea: land and water in one chunk, and open water close by. */
export function shore(seed: number): { x: number; z: number; wet: [number, number] } {
  const { land, cutter } = new World(seed);
  for (const [cx, cz] of rings(2, 120)) {
    if (land.low(cx, cz) >= WATER || land.high(cx, cz) < -0.5) continue;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = (cx + i * 2 + 0.5) * CH;
      const z = (cz + j * 2 + 0.5) * CH;
      // Not just a river.
      if (cutter.areaAt(x, z) === null && land.high(cx + i * 2, cz + j * 2) < WATER) return { x: Math.round((cx + 0.5) * CH), z: Math.round((cz + 0.5) * CH), wet: [x, z] };
    }
  }
  throw new Error(`no shore in city ${seed}`);
}
