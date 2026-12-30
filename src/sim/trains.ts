/**
 * Trains on the double track railways of the plan. Each track has one direction, trains keep right.
 *
 * A train follows a path: the lines it is on, has left and will take. Every vehicle is a distance
 * along that path, so the whole train bends with the track. At a switch every train goes its own
 * way, always the same one. Where railways cross or part, a train has to hold all crossings and
 * switches of the place before it enters, forwards or backwards, and keeps them until all of it is
 * over. It only enters if it can also leave, so that no train ever stands across the others. Before
 * a buffer stop both tracks become one, which is held in the same way.
 *
 * Large stations have more tracks. The switches at each end are held like a junction, and a train
 * takes them only together with a free track behind them. Whoever calls goes to a platform beside
 * the main track if there is one free, so that the others can pass. In a real city some end there,
 * and go back over a switch of their own.
 *
 * Passenger trains call at every station, the fast ones only at large ones. Freight trains are longer, slower and never stop,
 * and everything they carry is an object of its own that can be knocked off.
 */
import { clamp } from '../core/math';
import { hash01, type Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { Halt } from './halts';
import { ROOM, type People } from './people';
import { ROADS, type Line, type Node } from './plan/net';
import { TRACK, apart, buffer, crossing, onward, radius, ways, zone } from './plan/rails';
import { along } from './plan/shape';
import { PIECE, RAMP, aside, gate, type Lane, type Semaphore } from './plan/yards';
import { ride } from './plan/streets';
import type { Traffic } from './traffic';
import type { Trams } from './trams';
import { AHEAD, State, type Obj, type World } from './world';

const PITCH = 12.7;
const LIVERY = [0x2f8f9d, 0xe4574c, 0x4a5f8f, 0x4aa38a] as const;
const PAINT = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0xf2efe6, 0x8c6bb1] as const;
const WOOD = [0xc9964f, 0xb98546, 0xd8aa66] as const;
/** Loading height of a freight wagon. */
export const BED = 1.1;
/** Middle of the locomotive of a waiting train, in metres past the middle of the station. */
const BERTH = 14 - PITCH / 2;
/** Doors of a carriage, in metres from its middle, and the edge of a platform from the middle of the line. */
const DOORS = [2.9, -2.9] as const;
const EDGE = 5.15;
const LONGEST_STOP = 13;
/** Seconds between closing the doors and moving off, for the barriers to come down. */
const DEPART = 2.6;
/** The same where it goes back: the driver has to walk to the other end. */
const TURN = 9;
/** Seconds a train stands in front of an obstacle before something is done about it. */
const PATIENCE = 7;
/** And one that waits backwards for a crossing. By then somebody else is waiting for this train. */
const LAST_RESORT = 40;
/** Metres of path that are always known ahead, and how far a train looks for obstacles. */
const KNOWN = 210;
/** The same behind a train that moves backwards: single track is this long, and it has to stop before it. */
const BACK = 180;
const SIGHT = 68;
const STEP = 4;
/** Distance to keep from a crossing that somebody else holds, and from a buffer stop. */
const STOP = 11;
/** Nobody waits for a signal with the first vehicle on a level crossing that is this close to it. */
const ROAD = 34;
/** How hard a train may lean into a curve, in m/s2, and how gently it brakes for one. */
const SIDEWAYS = 1.3;
const EASE = 3;
/** The same in front of the switches of a large station. */
const GATE = 4;
/** Metres between two trains on one track of a real city, when one of them begins. */
const APART = 150;
/** The most vehicles that fit on the single track before a buffer stop. */
const SHORT = 6;

export type TrainKind = 'passenger' | 'freight' | 'gravy' | 'golden';

/** A sort of train: what it is made of, how fast it goes and where it calls. */
export interface Make {
  readonly kind: TrainKind;
  readonly engine: ArchKey;
  /** The carriages or wagons. One of them all the way, or groups of the same. */
  readonly cars: readonly ArchKey[];
  readonly cruise: number;
  /** m/s2 when it pulls away. */
  readonly pull: number;
  /** Vehicles behind the first one, at least and at most. */
  readonly n: readonly [number, number];
  readonly tints: readonly number[];
  readonly calls: 'all' | 'large' | 'none';
  /** Ends at a large station that has a switch for it, and goes back the way it came. */
  readonly turns?: boolean;
}
export const MAKES = {
  regional: { kind: 'passenger', engine: 'loco', cars: ['carriage'], cruise: 17, pull: 3.5, n: [3, 5], tints: LIVERY, calls: 'all' },
  commuter: { kind: 'passenger', engine: 'railcar', cars: ['railcoach'], cruise: 15, pull: 4.5, n: [2, 4], tints: [0x4aa38a, 0x3a7ca5, 0xf0b23a], calls: 'all' },
  express: { kind: 'passenger', engine: 'express', cars: ['expresscar'], cruise: 26, pull: 3, n: [4, 5], tints: [0x2f8f9d], calls: 'large' },
  crimson: { kind: 'passenger', engine: 'crimson', cars: ['crimsoncar'], cruise: 26, pull: 3, n: [4, 5], tints: [0xb3202c], calls: 'large' },
  local: { kind: 'passenger', engine: 'railcar', cars: ['railcoach'], cruise: 15, pull: 4.5, n: [2, 4], tints: [0x5f9294], calls: 'all', turns: true },
  distance: { kind: 'passenger', engine: 'loco', cars: ['carriage'], cruise: 17, pull: 3, n: [4, 5], tints: [0x4f5f7a], calls: 'large' },
  steam: { kind: 'passenger', engine: 'steamer', cars: ['oldcoach'], cruise: 11, pull: 1.6, n: [2, 4], tints: [0x3f6b4f, 0x7a3d34, 0x33456b], calls: 'all' },
  containers: { kind: 'freight', engine: 'loco', cars: ['flatcar'], cruise: 10.5, pull: 2, n: [7, 9], tints: [0x4d5563], calls: 'none' },
  goods: { kind: 'freight', engine: 'loco', cars: ['boxcar', 'tankcar', 'hopper', 'flatcar'], cruise: 10.5, pull: 2, n: [7, 9], tints: [0x4d5563, 0x7a3d34], calls: 'none' },
  shuttle: { kind: 'freight', engine: 'loco', cars: ['flatcar'], cruise: 10.5, pull: 2.4, n: [3, 5], tints: [0xe07f3a, 0x2f7fa8], calls: 'none' },
  works: { kind: 'freight', engine: 'shunter', cars: ['railcrane', 'flatcar', 'hopper'], cruise: 8, pull: 1.6, n: [2, 4], tints: [0xf0b23a], calls: 'none' },
  gravy: { kind: 'gravy', engine: 'loco', cars: ['gravy'], cruise: 14, pull: 3.5, n: [5, 5], tints: [0x8a4a2c], calls: 'none' },
  golden: { kind: 'golden', engine: 'loco', cars: ['goldwagon'], cruise: 12, pull: 3, n: [5, 5], tints: [0xf2c230], calls: 'none' },
} as const satisfies Record<string, Make>;
export type MakeKey = keyof typeof MAKES;

/** How often each sort of train comes, out of the ones of its kind. */
const TRAFFIC: Record<TrainKind, readonly (readonly [MakeKey, number])[]> = {
  passenger: [['commuter', 0.36], ['regional', 0.3], ['express', 0.11], ['crimson', 0.11], ['steam', 0.12]],
  freight: [['goods', 0.42], ['containers', 0.24], ['shuttle', 0.2], ['works', 0.14]],
  gravy: [['gravy', 1]],
  golden: [['golden', 1]],
};
/** The same in a real city. */
const REAL: typeof TRAFFIC = { ...TRAFFIC, passenger: [['local', 0.62], ['distance', 0.38]], freight: [['shuttle', 0.7], ['works', 0.3]] };
/** What a train is if nobody says more than its kind. */
const PLAIN: Record<TrainKind, Make> = { passenger: MAKES.regional, freight: MAKES.containers, gravy: MAKES.gravy, golden: MAKES.golden };
/** Vehicles that people ride in. */
export const COACHES: ReadonlySet<ArchKey> = new Set<ArchKey>(['carriage', 'expresscar', 'crimsoncar', 'railcar', 'railcoach', 'oldcoach']);
/** Those that pull. */
export const ENGINES: ReadonlySet<ArchKey> = new Set<ArchKey>(['loco', 'express', 'crimson', 'railcar', 'steamer', 'shunter']);
/** Goods wagons and their colours. */
export const GOODS: readonly number[] = [0xb0553f, 0x5b7a5e, 0x8a6f52, 0x6b7f99, 0xc9a44c];

interface Leg {
  line: Line;
  dir: number;
  /** Where it begins on the path. */
  from: number;
  /** Metres to a buffer stop behind the start and behind the end of the line. */
  a: number;
  b: number;
  /** The track in a large station, null for the main one. */
  lane: Lane | null;
  /** What has to be held on the way through a large station, in the order of travel. */
  gates: Gate[];
}

/** Part of a path that belongs to one train at a time. */
interface Gate {
  /** Never a whole number, so that it cannot be mistaken for the zone of a node. */
  z: number;
  lo: number;
  hi: number;
  /** The switches at the entry, those at the exit, or the track in between. */
  part: 'in' | 'out' | 'lane';
}

export class Train {
  active = false;
  kind: TrainKind = 'passenger';
  make: Make = MAKES.regional;
  /** Where the middle of the first vehicle is on the path. */
  at = 0;
  /** Speed along the path. Negative while backing away from an obstacle. */
  v = 0;
  path: Leg[] = [];
  /** The path ends at a buffer stop. */
  ends = false;
  /** Crossings, switches and buffer stops this train has for itself, by the number of their zone. */
  readonly holds = new Set<number>();
  /** Decides where it goes at every switch. */
  serial = 0;
  /** The vehicles face against the direction of travel, after turning back. */
  pushed = false;
  readonly cars: Obj[] = [];
  /** Freight that is still on its wagon. */
  readonly loads: Obj[] = [];
  /** Seconds since the doors opened, or -1. */
  dwell = -1;
  /** Seconds until departure once the doors have closed. */
  leaving = 0;
  halt: Halt | null = null;
  /** Where on the path it is going to stop for the next one. */
  calls = Infinity;
  /** Station already served, so it is not served twice. */
  served: Line | null = null;
  /** Lost its locomotive: rolls to a stop. */
  runaway = false;
  /** Seconds of emergency braking left, after losing a part of itself. */
  shock = 0;
  /** Seconds spent in front of an obstacle, and at a buffer stop. */
  blocked = 0;
  resting = 0;
  retreat = false;
  /** Passengers who still want to get off, and the time until the next one does. */
  off = 0;
  exit = 0;

  get special(): boolean {
    return this.kind === 'gravy' || this.kind === 'golden';
  }

  /** Middle of the last vehicle on the path. */
  get tail(): number {
    return this.at - PITCH * (this.cars.length - 1);
  }
}

export interface RailEnv {
  x: number;
  z: number;
  range: number;
  /** Number of this step. */
  tick: number;
}

/** Metres from the hole within which a train is followed, although it cannot be seen. */
const follow = (env: RailEnv): number => env.range * 1.4 + 150;

export class Trains {
  readonly makes: Readonly<Record<string, Make>> = MAKES;
  readonly list: Train[] = [];
  people: People | null = null;
  traffic: Traffic | null = null;
  trams: Trams | null = null;
  /** Hands an object over to gravity. */
  shove: (o: Obj, vx: number, vz: number) => void = (o) => this.world.abandon(o);
  private timer = 1;
  /** Trains sent so far. */
  private sent = 0;
  /** Free track in front of the train, as found by the last call of `ahead`. */
  private gap = Infinity;
  /** x and z of the track in front of or behind a train, every STEP metres. */
  private readonly points: number[] = [];

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
  ) {
    for (let k = 0; k < 14; k++) this.list.push(new Train());
  }

  /** Are the barriers down at this level crossing, or are they going to be in less than `by` seconds? */
  closed(node: Node, by = 3): boolean {
    for (const t of this.list) {
      if (!t.active || (t.runaway && t.v < 0.1)) continue;
      const back = t.retreat;
      const standing = t.dwell >= 0 || t.blocked > 1 || t.resting > 0;
      const nose = t.at + PITCH / 2 + (standing || back ? 2 : 14 + t.v * by);
      const end = t.tail - PITCH / 2 - (back ? 14 - t.v * by : 2);
      for (const l of t.path) {
        if (l.from > nose) break;
        if (l.from >= end && (l.dir > 0 ? l.line.a : l.line.b) === node) return true;
        const far = l.from + l.line.length;
        if (far >= end && far <= nose && (l.dir > 0 ? l.line.b : l.line.a) === node) return true;
      }
    }
    return false;
  }

  /** Is a signal green? Only for a train that is on its way to it and has what comes after it for itself. */
  clear(m: Semaphore): boolean {
    for (const t of this.list) {
      if (!t.active || t.retreat || !t.holds.has(m.z) || (m.also !== undefined && !t.holds.has(m.also))) continue;
      const nose = t.at + PITCH / 2;
      const s = m.dir > 0 ? m.s : m.line.length - m.s;
      if (t.path.some((l) => l.line === m.line && l.dir === m.dir && l.lane === m.lane && l.from + s > nose)) return true;
      // The track is only known once the train may go in: its signal stands before the switches.
      if (t.path.some((l) => l.line === m.line && l.dir === m.dir && l.lane && !m.lane && s < RAMP && l.from + s > nose)) return true;
    }
    return false;
  }

  /** Has the lamp of a switch been eaten? Then nobody can set it any more, and all go straight on. */
  private stuck(node: Node): boolean {
    for (const c of this.world.chunks.values()) for (const p of c.data.points) if (p.node === node) return !c.objs[p.item];
    return false;
  }

  private leg(line: Line, dir: number, from: number): Leg {
    const { plan } = this.world;
    const l: Leg = { line, dir, from, a: buffer(plan, line, line.a), b: buffer(plan, line, line.b), lane: null, gates: [] };
    this.steer(l, null);
    return l;
  }

  /** Puts a leg on a track of its station. */
  private steer(l: Leg, lane: Lane | null): void {
    const y = l.line.layout;
    if (!y) return;
    const { from, dir } = l;
    const to = from + l.line.length;
    const z = (part: Gate['part']): number => gate(l.line, part, dir, lane);
    l.lane = lane;
    l.gates = [];
    const track = (lo: number, hi: number): void => {
      if (lane) l.gates.push({ z: z('lane'), lo, hi, part: 'lane' });
    };
    if (y.end !== dir) {
      if (y.end === 0) l.gates.push({ z: z('in'), lo: from, hi: from + RAMP, part: 'in' });
      track(y.end === 0 ? from + RAMP : from, to - RAMP);
      l.gates.push({ z: z('out'), lo: to - RAMP, hi: to, part: 'out' });
      // Back from the platform of those who come in here, over their switches.
      if (y.end === 0 && lane && Math.sign(lane.off) !== dir) l.gates.push({ z: gate(l.line, 'in', -dir), lo: to - RAMP, hi: to, part: 'out' });
    } else {
      l.gates.push({ z: z('in'), lo: from, hi: from + RAMP, part: 'in' });
      track(from + RAMP, to);
    }
  }

  /** Makes the path long enough at both ends and forgets what lies far behind. */
  private extend(t: Train, behind: number): void {
    for (let last = t.path.at(-1)!; !t.ends && last.from + last.line.length < t.at + KNOWN; last = t.path.at(-1)!) {
      const node = last.dir > 0 ? last.line.b : last.line.a;
      const next = this.route(t, last.line, node);
      if (next) t.path.push(this.leg(next, next.a === node ? 1 : -1, last.from + last.line.length));
      else t.ends = true;
    }
    for (let first = t.path[0]!; first.from > t.tail - behind; first = t.path[0]!) {
      const node = first.dir > 0 ? first.line.a : first.line.b;
      const prev = onward(first.line, node);
      if (!prev) break;
      t.path.unshift(this.leg(prev, prev.b === node ? 1 : -1, first.from - prev.length));
    }
    while (t.path.length > 1 && t.path[1]!.from < t.tail - behind - 60) t.path.shift();
  }

  /** Which way a train goes on. At a switch some go one way and some the other. */
  private route(t: Train, line: Line, node: Node): Line | null {
    const all = ways(line, node);
    if (all.length < 2 || this.stuck(node)) return all[0] ?? null;
    let best: Line | null = null;
    let score = -Infinity;
    for (const l of all) {
      // Long trains cannot turn back at buffers, and nobody gets on or off in a goods yard.
      const to = this.leads(node, l);
      const short = t.cars.length <= SHORT;
      const likes = to === 'yard' ? (short && t.kind === 'freight' ? 2 : -1) : to === 'on' || short ? 1 : 0;
      const v = hash01(t.serial, node.id % 16384, l.id % 16384, 731) + likes;
      if (v > score) {
        score = v;
        best = l;
      }
    }
    return best;
  }

  /** What this way out of a junction leads to: buffers at the next site, a goods yard, or more railway. */
  private leads(node: Node, l: Line): 'on' | 'end' | 'yard' {
    const { macro } = this.world.plan;
    const k = Math.floor(node.id / 16384);
    const i = Math.floor(k / 65536) - 32768;
    const j = (k % 65536) - 32768;
    const h = macro.hub(i, j);
    const f = l.a === node ? 1 : -1;
    const [, , x, z] = along(l.pts, f > 0 ? l.length : 0);
    const u = (x * h.ux + z * h.uz) * f;
    const v = (z * h.ux - x * h.uz) * f;
    const wide = Math.abs(u) > Math.abs(v);
    if (h.yard === (wide ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3)) return 'yard';
    let d = wide ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3;
    let [a, b] = [i, j];
    // The yard may be all that comes after the next site, or after some that leave no choice either.
    for (let n = 0; n < 5; n++) {
      a += [1, 0, -1, 0][d]!;
      b += [0, 1, 0, -1][d]!;
      const next = macro.hub(a, b);
      if (next.count < 2) return n === 0 ? 'end' : 'on';
      const from = (d + 2) % 4;
      if (next.count > 2) {
        // Where four railways meet only two of them are joined by a curve. From the others it goes straight on, and never into a yard of this site.
        if (next.count === 3 || next.curves.some((c) => c.includes(from))) return 'on';
        continue;
      }
      if (next.yard >= 0) return 'yard';
      d = next.arms.findIndex((arm, k) => arm && k !== from);
    }
    return 'on';
  }

  /** Where the path is at a distance: x, z and direction, on the right hand track. */
  private point(t: Train, d: number): [number, number, number, number] {
    let l = t.path[0]!;
    for (const k of t.path) {
      if (k.from > d) break;
      l = k;
    }
    const s = clamp(d - l.from, 0, l.line.length);
    const at = l.dir > 0 ? s : l.line.length - s;
    let p: [number, number, number, number];
    if (l.lane) {
      p = ride(l.line, l.dir, s, aside(l.line, l.lane, at, l.dir) * l.dir);
      const k = (aside(l.line, l.lane, at + 1, l.dir) - aside(l.line, l.lane, at - 1, l.dir)) / 2;
      const n = Math.hypot(1, k);
      p = [p[0], p[1], (p[2] - p[3] * k) / n, (p[3] + p[2] * k) / n];
    } else p = ride(l.line, l.dir, s, TRACK * apart(l.line, at, l.a, l.b));
    // Beyond a buffer stop, in a straight line.
    const over = d - l.from - s;
    if (over !== 0) {
      p[0] += p[2] * over;
      p[1] += p[3] * over;
    }
    return p;
  }

  update(dt: number, env: RailEnv): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.spawn(env, this.rng.chance(0.36) ? 'freight' : 'passenger')) this.timer = this.rng.range(6, 14);
      else this.timer = 0.4;
    }
    for (const t of this.list) if (t.active) this.run(t, dt, env);
  }

  /** Sends a train towards the hole from out of sight. */
  spawn(env: RailEnv, kind: TrainKind): Train | null {
    const t = this.list.find((k) => !k.active);
    if (!t) return null;
    const { rng, world } = this;
    const a = rng.range(0, 6.283);
    const d = env.range + rng.range(6, 40);
    const rails = world.cutter.lines(env.x + Math.cos(a) * d, env.z + Math.sin(a) * d).filter((l) => l.kind === 'rail');
    if (rails.length === 0) return null;
    const line = rng.pick(rails);
    const s = world.plan.fence ? this.outside(line, env) : rng.range(0.1, 0.9) * line.length;
    if (s === null) return null;
    const [x, z, dx, dz] = ride(line, 1, s, 0);
    const dir = (env.x - x) * dx + (env.z - z) * dz > 0 ? 1 : -1;
    let roll = rng.next();
    const mix = (world.plan.fence ? REAL : TRAFFIC)[kind];
    let make: Make = MAKES[(mix.find(([, share]) => (roll -= share) < 0) ?? mix[0]!)[0]];
    if (make.turns && this.beyond(line)) make = MAKES.distance;
    const n = make.n[0] + rng.int(make.n[1] - make.n[0] + 1);
    return this.put(t, make, line, dir, dir > 0 ? s : line.length - s, n) && this.fits(t, env, n) ? this.build(t, n) : null;
  }

  /** A place on a line, which may be a long one, that is out of sight but not too far away. */
  private outside(line: Line, env: RailEnv): number | null {
    const all: number[] = [];
    for (let s = 5; s < line.length; s += 10) {
      const [x, z] = along(line.pts, s);
      const d = Math.hypot(x - env.x, z - env.z);
      if (d > env.range && d < follow(env) - 10) all.push(s);
    }
    return all.length > 0 ? this.rng.pick(all) : null;
  }

  /** Is this line behind the station where some trains turn back, for those who come in? */
  private beyond(line: Line): boolean {
    for (const start of [line.a, line.b]) {
      let [l, node] = [line, start];
      for (let k = 0; k < 40; k++) {
        const next = onward(l, node);
        if (!next) break;
        if (next.layout?.turns) return next.b === node;
        node = next.a === node ? next.b : next.a;
        l = next;
      }
    }
    return false;
  }

  /** Has the city around this node been laid out already? Further away than that no train is ever followed. */
  private known(node: Node, env: RailEnv): boolean {
    return Math.max(Math.abs(node.x - env.x), Math.abs(node.z - env.z)) < AHEAD - 20;
  }

  /** Is there nothing but buffers ahead, without a junction where a long train could turn off? */
  private closes(t: Train, env: RailEnv): boolean {
    const last = t.path.at(-1)!;
    // Where others only cross or join nobody can turn off, nor at a switch without its lamp.
    const turns = (l: Line, n: Node): boolean => ways(l, n).length > 1 && !this.stuck(n);
    // The nearest junction may already be on the path.
    if (t.path.some((l) => l.from + l.line.length > t.at && turns(l.line, this.end(l)))) return false;
    let { line } = last;
    let node = this.end(last);
    // Two sites are less than this apart.
    for (let d = 0; d < 1600 && this.known(node, env); d += line.length) {
      this.world.plan.around(node.x - 1, node.z - 1, node.x + 1, node.z + 1);
      if (turns(line, node)) return false;
      const next = onward(line, node);
      if (!next) return true;
      node = next.a === node ? next.b : next.a;
      line = next;
    }
    return false;
  }

  /** Does the railway ahead lead to a goods yard, and nowhere else? */
  private bound(t: Train, env: RailEnv): boolean {
    let { line } = t.path.at(-1)!;
    let node = this.end(t.path.at(-1)!);
    // Two sites are less than this apart, and the yard may lie behind the next one.
    for (let d = 0; d < 2200; d += line.length) {
      if (line.layout?.end) return line.layout.goods;
      if (!this.known(node, env)) return false;
      this.world.plan.around(node.x - 1, node.z - 1, node.x + 1, node.z + 1);
      if (ways(line, node).length !== 1) return false;
      const next = onward(line, node)!;
      node = next.a === node ? next.b : next.a;
      line = next;
    }
    return false;
  }

  /** Puts an empty train on a line. */
  private put(t: Train, make: Make, line: Line, dir: number, s: number, n: number): boolean {
    this.reset(t, make, make.cruise);
    t.active = false;
    t.path = [this.leg(line, dir, 0)];
    t.at = s;
    // The path has to reach back under the whole train, which has no vehicles yet.
    this.extend(t, PITCH * (n + 0.5));
    const first = t.path[0]!;
    const { stub } = this.world.plan;
    // Nobody starts on the buffers either.
    const kept = stub > 0 && !onward(first.line, first.dir > 0 ? first.line.a : first.line.b) ? stub + 3 + PITCH / 2 : 0;
    return first.from + kept <= t.at - PITCH * n;
  }

  /** Is all of the track free and out of sight where a new train wants to be? */
  private fits(t: Train, env: RailEnv, n: number): boolean {
    const tail = t.at - PITCH * (n + 0.5);
    for (let k = 0; k <= n; k++) {
      const [x, z] = this.point(t, t.at - PITCH * k);
      if (!this.world.hidden(x, z, PITCH / 2 + 1, 5) || Math.hypot(x - env.x, z - env.z) < env.range * 0.8) return false;
    }
    // Barriers need time to come down: no train starts on or right in front of a road with cars on it.
    for (const l of t.path) {
      for (const [node, at] of [[l.dir > 0 ? l.line.a : l.line.b, l.from], [l.dir > 0 ? l.line.b : l.line.a, l.from + l.line.length]] as const) {
        if (at < tail - 12 || at > t.at + PITCH / 2 + 20 + t.v * 4 || !node.lines.some((r) => ROADS[r.kind])) continue;
        if (Math.hypot(node.x - env.x, node.z - env.z) < env.range * 1.15 + 16) return false;
      }
    }
    for (const l of t.path) {
      const end = l.from + l.line.length;
      if (l.line.layout && end > tail - 10 && l.from < t.at + 40) return false;
      // Not on or right in front of single track, and one train at a time on every stretch.
      if (end > tail - 60 && l.from < t.at + 110) {
        for (const o of this.list) {
          if (!o.active) continue;
          for (const k of o.path) {
            if (k.line !== l.line || k.dir !== l.dir || k.from >= o.at + 60 || k.from + k.line.length <= o.tail - 40) continue;
            // The lines of a real city are long enough for more than one.
            const by = l.from - k.from;
            if (!this.world.plan.fence || (o.tail + by < t.at + APART && o.at + by > tail - APART)) return false;
          }
        }
      }
      // Nobody starts in the middle of a junction.
      if (end > tail - 30 && end < t.at + 60 && crossing(l.dir > 0 ? l.line.b : l.line.a)) return false;
    }
    if (n + 1 > SHORT && this.closes(t, env)) return false;
    if (t.kind === 'passenger' && this.bound(t, env)) return false;
    if (t.ends) {
      const last = t.path.at(-1)!;
      // Long trains do not go where they would have to turn back.
      if (last.from + last.line.length < t.at + 170 || n + 1 > SHORT) return false;
    }
    // Nor to where the line is closed by a wreck.
    for (const o of this.world.strays) {
      if (o.stands || o.arch.cat !== 'rail' || o.need <= 2) continue;
      for (let at = tail; at < t.at + KNOWN; at += STEP) {
        const [x, z] = this.point(t, at);
        if (Math.hypot(o.x - x, o.z - z) < 3.4) return false;
      }
    }
    return true;
  }

  private build(t: Train, n: number): Train {
    const { rng, world } = this;
    const { make } = t;
    const tint = rng.pick(make.tints);
    t.active = true;
    let key: ArchKey = make.engine;
    let paint: number = tint;
    for (let k = 0; k <= n; k++) {
      // Goods wagons come in groups of the same.
      if (k === 1 || (k > 1 && make.cars.length > 1 && rng.chance(0.45))) {
        key = rng.pick(make.cars);
        if (key === 'boxcar' || key === 'tankcar' || key === 'hopper') paint = rng.pick(GOODS);
        else paint = tint;
      }
      const arch = ARCH[key];
      const o = world.spawn(arch, 0, 0, 0, 1, 1, 1, paint, State.Driven);
      o.riders = COACHES.has(key) ? 4 + rng.int(11) : k === 0 ? 1 : 0;
      t.cars.push(o);
      if (arch === ARCH.flatcar) this.load(t, o);
    }
    this.place(t);
    return t;
  }

  /** Puts a train on a line without asking whether anybody looks. For tests and pictures. */
  launch(kind: TrainKind, line: Line, dir: number, s: number, n: number, make: Make = PLAIN[kind]): Train | null {
    const t = this.list.find((k) => !k.active);
    if (!t) return null;
    this.put(t, make, line, dir, s, n);
    return this.build(t, n);
  }

  private reset(t: Train, make: Make, v: number): void {
    t.active = true;
    t.serial = this.sent++;
    t.kind = make.kind;
    t.make = make;
    t.v = v;
    t.ends = false;
    t.holds.clear();
    t.pushed = false;
    t.dwell = -1;
    t.leaving = 0;
    t.halt = null;
    t.calls = Infinity;
    t.served = null;
    t.runaway = false;
    t.shock = 0;
    t.blocked = 0;
    t.resting = 0;
    t.retreat = false;
    t.cars.length = 0;
    t.loads.length = 0;
  }

  /** Puts freight on a wagon: one big container, a row of crates or a row of barrels. */
  private load(t: Train, wagon: Obj): void {
    const { rng } = this;
    const put = (key: ArchKey, at: number, scale: number, tint: number): void => {
      const o = this.world.spawn(ARCH[key], 0, 0, 0, scale, scale, scale, tint, State.Driven);
      o.carrier = wagon;
      o.offset = at;
      t.loads.push(o);
    };
    const roll = rng.next();
    if (roll < 0.4) {
      put('container', 0, 0.9, rng.pick(PAINT));
      if (rng.chance(0.6)) put('crate', rng.chance(0.5) ? 4.4 : -4.4, 1.3, WOOD[0]);
    } else if (roll < 0.85) {
      for (let k = 0; k < 4; k++) put('crate', -4 + k * 2.7, rng.range(1.35, 1.7), rng.pick(WOOD));
    } else {
      for (let k = 0; k < 5; k++) put('barrel', -4 + k * 2, 1.4, rng.pick(PAINT));
    }
  }

  /** The hole took this piece of freight. */
  unload(t: Train, o: Obj): void {
    const k = t.loads.indexOf(o);
    if (k >= 0) t.loads.splice(k, 1);
    o.carrier = null;
  }

  /** Whatever was on this wagon falls off. */
  private spill(t: Train, wagon: Obj, d: number, v: number): void {
    const [, , dx, dz] = this.point(t, d);
    for (let k = t.loads.length - 1; k >= 0; k--) {
      const o = t.loads[k]!;
      if (o.carrier !== wagon) continue;
      t.loads.splice(k, 1);
      o.carrier = null;
      const on = v * 0.7 + this.rng.range(-1, 1);
      const out = this.rng.range(2.2, 4.5) * (this.rng.chance(0.75) ? 1 : -1);
      this.shove(o, dx * on - dz * out, dz * on + dx * out);
    }
  }

  /** The hole took vehicle k. Everything behind it is on its own now. */
  uncouple(t: Train, k: number): void {
    const rest = t.cars.splice(k);
    const lost = rest.shift();
    if (lost) this.spill(t, lost, t.at - PITCH * k, t.v);
    this.shutDoors(t);
    if (rest.length > 0) {
      const r = this.list.find((q) => !q.active);
      if (r) {
        const { v, at, pushed } = t;
        this.reset(r, t.make, Math.max(0, v));
        r.serial = t.serial;
        r.path = t.path.map((l) => ({ ...l }));
        r.ends = t.ends;
        r.at = at - PITCH * (k + 1);
        r.pushed = pushed;
        r.runaway = true;
        for (const n of t.holds) r.holds.add(n);
        for (const o of rest) r.cars.push(o);
        for (let n = t.loads.length - 1; n >= 0; n--) if (rest.includes(t.loads[n]!.carrier!)) r.loads.push(...t.loads.splice(n, 1));
      } else rest.forEach((o, n) => this.leaveBehind(t, o, t.at - PITCH * (k + 1 + n)));
    }
    t.shock = 2.5;
    if (t.cars.length === 0) this.retire(t);
  }

  private retire(t: Train): void {
    t.active = false;
    t.holds.clear();
  }

  private leaveBehind(t: Train, o: Obj, d: number): void {
    this.spill(t, o, d, Math.abs(t.v));
    this.world.abandon(o);
    this.people?.evacuate(o, 4);
  }

  private wreck(t: Train): void {
    t.cars.forEach((o, k) => this.leaveBehind(t, o, t.at - PITCH * k));
    t.cars.length = 0;
    this.retire(t);
  }

  private shutDoors(t: Train): void {
    t.dwell = -1;
    t.leaving = 0;
    t.halt = null;
  }

  private run(t: Train, dt: number, env: RailEnv): void {
    this.extend(t, t.retreat ? BACK : 30);
    if (t.runaway) {
      this.ahead(t);
      t.v = Math.min(t.v, this.entry(t));
      t.v = Math.max(0, t.v - 3.2 * dt);
      t.v = this.gap <= 0.2 ? 0 : Math.min(t.v, Math.sqrt(2 * 6 * this.gap));
      if (t.v < 0.01) {
        this.wreck(t);
        return;
      }
    } else if (t.retreat) {
      const clear = this.behind(t);
      const limit = this.rear(t);
      if (clear <= 0.2 || limit === 0) {
        t.v = 0;
        t.blocked += dt;
        // Stuck between two wrecks, or before a crossing that never gets free. Everybody out.
        if (t.blocked > (clear <= 0.2 ? PATIENCE + 3 : LAST_RESORT)) {
          this.wreck(t);
          return;
        }
      } else {
        t.blocked = 0;
        t.v = Math.max(-8, -Math.sqrt(2 * 3 * clear), -limit, t.v - 2.5 * dt);
      }
    } else {
      const obstacle = this.ahead(t);
      const { gap } = this;
      t.shock = Math.max(0, t.shock - dt);
      let limit = Math.min(t.make.cruise, this.callAt(t, dt, env), this.signals(t, dt), this.curves(t));
      limit = t.shock > 0 || gap <= 0 ? 0 : Math.min(limit, Math.sqrt(2 * 6 * gap));
      if (t.v > limit) t.v = Math.max(limit, t.v - (t.shock > 0 ? 6 : 14) * dt);
      else t.v = Math.min(limit, t.v + t.make.pull * dt);
      if (gap < 1.5 && t.v < 0.3) t.blocked += dt;
      else t.blocked = 0;
      if (t.blocked > PATIENCE) this.clearWay(t, obstacle);
    }
    t.at += t.v * dt;
    this.place(t);
    this.let(t);
    if (Math.abs(t.v) > 2.5) this.hit(t);
    if (this.gone(t, env)) {
      this.retire(t);
      for (const o of t.cars) this.world.destroy(o);
      for (const o of t.loads) this.world.destroy(o);
      t.cars.length = 0;
      t.loads.length = 0;
    }
  }

  /** Out of sight and on its way out, or far away. */
  private gone(t: Train, env: RailEnv): boolean {
    let near = Infinity;
    for (const o of t.cars) near = Math.min(near, Math.hypot(o.x - env.x, o.z - env.z));
    if (near < env.range + 24) return false;
    const [x, z, dx, dz] = this.point(t, t.retreat ? t.tail : t.at);
    const away = ((x - env.x) * dx + (z - env.z) * dz) * (t.retreat ? -1 : 1) > 0;
    if (!away && near < follow(env)) return false;
    for (const o of t.cars) if (!this.world.hidden(o.x, o.z, o.reach, 5)) return false;
    return true;
  }

  /** Gives back what the train has left behind, whichever way it moves. */
  private let(t: Train): void {
    const tail = t.tail - PITCH / 2;
    const nose = t.at + PITCH / 2;
    for (const z of t.holds) {
      if (!Number.isInteger(z)) {
        if (!t.path.some((l) => l.gates.some((g) => g.z === z && (t.retreat ? g.lo < nose : g.hi > tail)))) t.holds.delete(z);
        continue;
      }
      // Single track is given back once the train has left all of it.
      const room = z < 0 ? STOP : 141;
      const near = (n: Node, d: number): boolean => zone(n) === z && (t.retreat ? d < nose + room : d > tail - room);
      if (!t.path.some((l) => near(l.dir > 0 ? l.line.a : l.line.b, l.from) || near(l.dir > 0 ? l.line.b : l.line.a, l.from + l.line.length))) t.holds.delete(z);
    }
  }

  /** If nobody else is there, takes a junction or a stretch of single track. */
  private take(t: Train, z: number): boolean {
    if (!this.free(t, z)) return false;
    t.holds.add(z);
    return true;
  }

  private free(t: Train, z: number): boolean {
    if (t.holds.has(z)) return true;
    for (const o of this.list) if (o !== t && o.active && o.holds.has(z)) return false;
    return true;
  }

  /** Takes the switches of a large station, on the way in together with a track. */
  private admit(t: Train, l: Leg, g: Gate): boolean {
    if (g.part !== 'in') return this.take(t, g.z);
    if (!this.free(t, g.z)) return false;
    const y = l.line.layout!;
    let lane: Lane | null = null;
    if (y.end !== 0) {
      // Every train ends on a track of its own, not always on the same one.
      if (t.cars.length > SHORT) return false;
      const all = y.lanes.filter((k) => k.calls);
      for (let k = 0; k < all.length && !lane; k++) {
        const c = all[(k + t.serial) % all.length]!;
        if (this.free(t, gate(l.line, 'lane', l.dir, c))) lane = c;
      }
      if (!lane) return false;
    } else if (t.kind === 'passenger' && t.cars.length <= SHORT) {
      const c = y.lanes.find((k) => k.calls && Math.sign(k.off) === l.dir);
      if (c && this.free(t, gate(l.line, 'lane', l.dir, c))) lane = c;
      // From the main track there is no way back.
      else if (this.ending(t, l)) return false;
    }
    this.steer(l, lane);
    t.holds.add(g.z);
    if (lane) t.holds.add(gate(l.line, 'lane', l.dir, lane));
    return true;
  }

  /** Does it go no further than this station? */
  private ending(t: Train, l: Leg): boolean {
    return !!t.make.turns && !!l.line.layout?.turns && l.dir > 0;
  }

  /** Is there room for all of the train behind the junction that begins with leg k? Whoever stands there is in the way. */
  private exit(t: Train, k: number): boolean {
    const z = zone(this.end(t.path[k]!));
    let last = k;
    // In the middle there may be a place where nothing crosses.
    for (let n = k + 1; n < t.path.length; n++) if (zone(this.end(t.path[n]!)) === z) last = n;
    const from = t.path[last]!.from + t.path[last]!.line.length;
    const to = from + t.at - t.tail + PITCH + STOP + 4;
    for (const o of this.list) {
      if (o === t || !o.active || Math.abs(o.v) > 4) continue;
      for (const at of [o.at, o.tail]) {
        const on = o.path.filter((l) => l.from <= at).at(-1);
        const mine = on && t.path.find((l, n) => n > k && l.line === on.line && l.dir === on.dir);
        if (!mine) continue;
        const d = mine.from + at - on.from;
        if (d > from - PITCH && d - PITCH / 2 < to) return false;
      }
    }
    return true;
  }

  private end(l: Leg): Node {
    return l.dir > 0 ? l.line.b : l.line.a;
  }

  /** The speed that the curves under the train and ahead of it allow. */
  private curves(t: Train): number {
    let v = Infinity;
    const nose = t.at + PITCH / 2;
    for (const l of t.path) {
      if (l.from + l.line.length < t.tail) continue;
      const d = l.from - nose;
      if (d > 60) break;
      if (l.lane) {
        // From one track to another it is two short curves.
        const r = (RAMP * RAMP) / (6 * Math.abs(l.lane.off - TRACK * l.dir) + 0.01);
        for (const g of l.gates) if (g.part !== 'lane' && g.hi > t.tail) v = Math.min(v, Math.sqrt(SIDEWAYS * r + 2 * EASE * Math.max(0, g.lo - nose)));
      }
      const r = radius(l.line);
      if (r > 400) continue;
      v = Math.min(v, Math.sqrt(SIDEWAYS * r + 2 * EASE * Math.max(0, d)));
    }
    return v;
  }

  /** The place to wait for something that begins at `d` on leg k: in front of it, but not on a road right before it. */
  private wait(t: Train, k: number, d: number, room: number): number {
    let stop = d - room;
    for (let n = k - 1; n >= 0; n--) {
      const at = t.path[n]!.from + t.path[n]!.line.length;
      if (at < d - ROAD) break;
      if (this.end(t.path[n]!).lines.some((r) => ROADS[r.kind])) stop = Math.min(stop, at - STOP);
    }
    return stop;
  }

  /** Takes the crossings ahead. Returns the speed that allows to stop before one that is not free. */
  private entry(t: Train): number {
    const nose = t.at + PITCH / 2;
    const need = (t.v * t.v) / 10 + 24;
    // Whoever is going to stop at a platform does not need yet what comes after it.
    const until = Math.min(nose + need, t.calls + PITCH / 2);
    for (let k = 0; k < t.path.length; k++) {
      const l = t.path[k]!;
      const d = l.from + l.line.length;
      if (d < nose) continue;
      for (const g of l.gates) {
        if (g.part === 'lane' || g.hi < nose || t.holds.has(g.z)) continue;
        // Already in it, which only happens to a train that was put there.
        if (g.lo < nose) {
          this.take(t, g.z);
          continue;
        }
        const stop = this.wait(t, k, g.lo, GATE);
        if (stop > until) return Infinity;
        if (!this.admit(t, l, g)) return this.brake(stop - nose);
      }
      const node = this.end(l);
      if (!crossing(node)) continue;
      const stop = this.wait(t, k, d, STOP);
      if (stop > until) return Infinity;
      if (t.holds.has(zone(node))) continue;
      // A runaway cannot choose. Everybody else waits until there is room on the other side.
      if ((t.runaway || this.exit(t, k)) && this.take(t, zone(node))) continue;
      return this.brake(stop - nose);
    }
    return Infinity;
  }

  /** The same for a train that moves backwards, also for single track before a buffer stop. */
  private rear(t: Train): number {
    const end = t.tail - PITCH / 2;
    const need = (t.v * t.v) / 6 + 24;
    for (let k = t.path.length - 1; k >= 0; k--) {
      const l = t.path[k]!;
      for (let n = l.gates.length - 1; n >= 0; n--) {
        const g = l.gates[n]!;
        const d = end - g.hi - GATE;
        if (g.lo > end || d > need || this.take(t, g.z) || d < -GATE) continue;
        return d <= 0.1 ? 0 : Math.max(0.4, Math.sqrt(2 * 3 * d));
      }
      const d = end - l.from;
      if (d < 0) continue;
      const node = l.dir > 0 ? l.line.a : l.line.b;
      const room = crossing(node) ? STOP : k === 0 && !l.line.layout && !onward(l.line, node) ? 126 : -1;
      if (room >= 0 && d < need + room && !this.take(t, zone(node))) return d - room <= 0.1 ? 0 : Math.max(0.4, Math.sqrt(2 * 3 * (d - room)));
    }
    return Infinity;
  }

  /** Crossings and buffer stops ahead. Returns the speed they allow. */
  private signals(t: Train, dt: number): number {
    const free = this.entry(t);
    if (!t.ends) return free;
    const nose = t.at + PITCH / 2;
    const need = (t.v * t.v) / 10 + 24;
    const last = t.path.at(-1)!;
    const d = last.from + last.line.length;
    if (last.line.layout) {
      if (t.cars.length > SHORT && nose < last.from && nose > last.from - ROAD - 2 * STOP && t.v < 0.1) {
        // Too long for any of the tracks.
        t.resting += dt;
        if (t.resting > 5) t.retreat = true;
        return 0;
      }
      if (free < Infinity || nose < last.from) return free;
      const left = t.served === last.line ? 0 : d - last.line.layout.head - nose - 3;
      if (left > 0.4) return this.brake(left);
      t.resting += dt;
      if (t.resting > (last.line.layout.goods ? 14 : 3) && t.leaving <= 0 && t.dwell < 0) this.turnBack(t, last);
      return 0;
    }
    if (free < Infinity) return free;
    const node = last.dir > 0 ? last.line.b : last.line.a;
    // Single track begins this far from the buffers.
    if (d - nose < 126 + need && !this.take(t, zone(node))) return this.brake(d - nose - 126);
    const left = d - this.world.plan.stub - nose - 3;
    if (left > 0.4) return this.brake(left);
    t.resting += dt;
    if (t.resting > 5) {
      if (t.cars.length <= SHORT) this.turnBack(t, last);
      else t.retreat = true;
    }
    return 0;
  }

  private brake(d: number): number {
    return d <= 0.05 ? 0 : Math.max(0.5, Math.sqrt(2 * 5 * d));
  }

  /** The last vehicle becomes the first one. All of the train stands on leg `end`, on a track that leads both ways, so nothing moves sideways. */
  private turnBack(t: Train, end: Leg): void {
    const total = end.from + end.line.length;
    const { tail } = t;
    t.path = t.path
      .slice(0, t.path.indexOf(end) + 1)
      .map((l) => {
        const back: Leg = { ...l, dir: -l.dir, from: total - l.from - l.line.length };
        // It stays on its track here. Which one it takes elsewhere is not known yet.
        this.steer(back, l === end ? l.lane : null);
        return back;
      })
      .reverse();
    t.at = total - tail;
    t.cars.reverse();
    t.pushed = !t.pushed;
    t.ends = false;
    t.resting = 0;
    t.served = end.line.layout ? end.line : null;
  }

  /** The track from `d` on, into `points`. */
  private look(t: Train, d: number, way: number): void {
    this.points.length = 0;
    for (let k = 0; k * STEP <= SIGHT; k++) {
      const [x, z] = this.point(t, d + k * STEP * way);
      this.points.push(x, z);
    }
  }

  /** How far along the points of `look` something lies on the track, or Infinity. */
  private meet(x: number, z: number, wide: number): number {
    const p = this.points;
    if (Math.abs(x - p[0]!) + Math.abs(z - p[1]!) > SIGHT * 1.5) return Infinity;
    for (let k = 2; k < p.length; k += 2) {
      const dx = p[k]! - p[k - 2]!;
      const dz = p[k + 1]! - p[k - 1]!;
      const u = ((x - p[k - 2]!) * dx + (z - p[k - 1]!) * dz) / (STEP * STEP);
      if (u < 0 || u > 1.05) continue;
      if (Math.abs(((x - p[k - 2]!) * dz - (z - p[k - 1]!) * dx) / STEP) <= wide) return ((k - 2) / 2 + u) * STEP;
    }
    return Infinity;
  }

  /** Looks for whatever is on the track, sets `gap` and returns it when it can be moved. */
  private ahead(t: Train): Obj | null {
    let gap = Infinity;
    let what: Obj | null = null;
    this.look(t, t.at, 1);
    for (const o of this.world.strays) {
      if (o.stands || o.need <= 0.8) continue;
      const d = this.meet(o.x, o.z, o.arch.cat === 'rail' ? 2.6 : Math.min(3.4, 1.4 + o.reach * 0.7)) - PITCH / 2 - o.reach - 1;
      if (d < gap) {
        gap = d;
        what = o;
      }
    }
    if (this.traffic) {
      for (const c of this.traffic.cars) {
        if (!c.active) continue;
        const d = this.meet(c.obj.x, c.obj.z, c.len / 2 + 1.7) - PITCH / 2 - 3;
        if (d < gap) {
          gap = d;
          what = c.obj;
        }
        if (!c.tow) continue;
        const e = this.meet(c.tow.obj.x, c.tow.obj.z, c.tow.len / 2 + 1.7) - PITCH / 2 - 3;
        if (e < gap) {
          gap = e;
          what = c.tow.obj;
        }
      }
    }
    for (const o of this.trams?.list ?? []) {
      for (const c of o.coaches) {
        const d = this.meet(c.obj.x, c.obj.z, c.box.hd + 1.7) - PITCH / 2 - 3;
        if (d >= gap) continue;
        gap = d;
        what = null;
      }
    }
    for (const o of this.list) {
      if (o === t || !o.active) continue;
      for (const c of o.cars) {
        const d = this.meet(c.x, c.z, 1.6) - PITCH - 0.7;
        if (d >= gap) continue;
        gap = d;
        what = null;
      }
    }
    this.gap = gap;
    return what;
  }

  /** Free track behind the last vehicle. */
  private behind(t: Train): number {
    let gap = Infinity;
    const first = t.path[0]!;
    const { tail } = t;
    if (!onward(first.line, first.dir > 0 ? first.line.a : first.line.b)) gap = tail - PITCH / 2 - first.from - 3 - (first.line.layout?.head ?? this.world.plan.stub);
    this.look(t, tail, -1);
    for (const o of this.world.strays) if (o.need > 0.8 && !o.stands) gap = Math.min(gap, this.meet(o.x, o.z, 2.6) - PITCH / 2 - o.reach - 1);
    if (this.traffic) for (const c of this.traffic.cars) if (c.active) gap = Math.min(gap, this.meet(c.obj.x, c.obj.z, c.len / 2 + 1.7) - PITCH / 2 - 3, c.tow ? this.meet(c.tow.obj.x, c.tow.obj.z, c.tow.len / 2 + 1.7) - PITCH / 2 - 3 : Infinity);
    for (const o of this.list) if (o !== t && o.active) for (const c of o.cars) gap = Math.min(gap, this.meet(c.x, c.z, 1.6) - PITCH - 2);
    for (const o of this.trams?.list ?? []) for (const c of o.coaches) gap = Math.min(gap, this.meet(c.obj.x, c.obj.z, c.box.hd + 1.7) - PITCH / 2 - 3);
    return gap;
  }

  /** Patience has run out: push small things aside, back away from big ones. */
  private clearWay(t: Train, block: Obj | null): void {
    t.blocked = 0;
    let what = block;
    if (!what) return;
    if (what.arch.cat === 'rail' && what.need > 2) {
      this.shutDoors(t);
      t.retreat = true;
      return;
    }
    const car = this.traffic?.cars.find((c) => c.active && (c.obj === what || c.tow?.obj === what));
    if (car) what = this.traffic!.leave(car, car.obj === what ? car.box : car.tow!.box);
    if (!what) return;
    // Off to the outer side, never onto the other track, and hard enough to clear this one.
    const [x, z, dx, dz] = this.point(t, t.at + PITCH);
    const right = -(what.x - x) * dz + (what.z - z) * dx;
    const way = Math.max(1, 4 + what.reach * 0.5 - right);
    const out = Math.min(14, 2 + Math.sqrt(18 * way));
    this.shove(what, dx * 2 - dz * out, dz * 2 + dx * out);
  }

  /** The platform on one side of a line, if that part of the city is loaded. */
  private platform(line: Line, side: number): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind === 'rail' && h.line === line && h.side === side) return h;
    return null;
  }

  /** Where on the path the first vehicle stops for a platform. */
  private berth(l: Leg, h: Halt): number {
    const s = h.side === l.dir ? h.s : l.line.length - h.s;
    // People wait on the first of two platforms in a row, and the train stops along both.
    return l.from + s + BERTH + (l.line.layout?.end === 0 && s < l.line.length / 2 ? PIECE : 0);
  }

  /** Everything to do with stations. Returns the speed it allows. */
  private callAt(t: Train, dt: number, env: RailEnv): number {
    if (t.leaving > 0) {
      t.leaving -= dt;
      return 0;
    }
    if (t.dwell >= 0) return this.serve(t, dt, env);
    t.calls = Infinity;
    if (t.kind !== 'passenger') return Infinity;
    for (const l of t.path) {
      if (t.make.calls === 'large' && !l.line.layout) continue;
      if (l.line === t.served || l.from + l.line.length < t.at || l.from > t.at + 130) continue;
      // Which track it will be at the end of the railway is only known at the switches.
      if (l.line.layout?.end && !l.lane) continue;
      const halt = this.platform(l.line, l.lane ? Math.sign(l.lane.off) : l.dir);
      // No platform, no stop.
      if (!halt?.standing) continue;
      const d = this.berth(l, halt) - t.at;
      if (d < -2) continue;
      t.calls = t.at + d;
      if (d >= 0.3) return Math.max(0.6, Math.sqrt(2 * 5 * d));
      t.halt = halt;
      t.dwell = 0;
      t.served = l.line;
      t.off = 2 + this.rng.int(6);
      t.exit = 0.9;
      return 0;
    }
    return Infinity;
  }

  private serve(t: Train, dt: number, env: RailEnv): number {
    const h = t.halt!;
    t.dwell += dt;
    const deck = h.standing ? h.chunk.objs[h.item] : null;
    if (!deck) {
      this.shutDoors(t);
      return Infinity;
    }
    h.open(env.tick);
    let room = false;
    for (const o of t.cars) {
      if (!COACHES.has(o.arch.key)) continue;
      // Towards the platform, over the gap.
      const f = Math.sign((deck.z - o.z) * h.ux - (deck.x - o.x) * h.uz) * (EDGE - TRACK);
      const rx = -h.uz * f;
      const rz = h.ux * f;
      for (const at of DOORS) {
        const x = o.x + h.ux * at;
        const z = o.z + h.uz * at;
        // Along the platform, and not where its stairs are.
        if (Math.abs((x - deck.x) * h.ux + (z - deck.z) * h.uz) > 14.2) continue;
        if (h.way !== 0 && Math.abs((x - h.x) * h.ux + (z - h.z) * h.uz - h.way) < 2.6) continue;
        h.door(x + rx, z + rz, o);
        if (o.riders < ROOM.rail) room = true;
      }
    }
    t.exit -= dt;
    if (t.off > 0 && t.exit <= 0) {
      // Out of this train, not out of the one on the other side of the platform.
      const own: number[] = [];
      for (let k = 0; k < h.doors; k++) if (t.cars.includes(h.carriers[k]!)) own.push(k);
      const door = own.length > 0 ? this.rng.pick(own) : -1;
      t.off = door >= 0 && this.people?.alight(h, door, h.carriers[door]!) ? t.off - 1 : 0;
      t.exit = 0.55;
    }
    const done = t.off <= 0 && (!h.waiting || !room);
    if ((done && t.dwell > 5) || t.dwell > LONGEST_STOP) {
      this.shutDoors(t);
      t.leaving = DEPART;
      const on = t.path.find((l) => l.line === h.line && l.lane);
      if (on && this.ending(t, on)) {
        this.turnBack(t, on);
        t.calls = Infinity;
        t.leaving = TURN;
      }
      if (h.way !== 0) for (let k = this.rng.int(4); k >= 0; k--) this.people?.arrive(h);
    }
    return 0;
  }

  /** Whoever is on the track gets a lesson. */
  private hit(t: Train): void {
    const { people } = this;
    if (!people) return;
    const f = Math.sign(t.v);
    for (const w of people.exposed) {
      if (!w.exposed || !w.active) continue;
      const p = w.obj;
      for (let k = 0; k < t.cars.length; k++) {
        const o = t.cars[k]!;
        const dx = p.x - o.x;
        const dz = p.z - o.z;
        if (dx * dx + dz * dz > 64) continue;
        const [, , ux, uz] = this.point(t, t.at - PITCH * k);
        if (Math.abs(dx * ux + dz * uz) > PITCH / 2 + 0.3 || Math.abs(dx * uz - dz * ux) > 1.7) continue;
        people.knock(w, ux * f, uz * f, clamp(Math.abs(t.v), 4, 12));
        break;
      }
    }
  }

  private place(t: Train): void {
    for (let k = 0; k < t.cars.length; k++) {
      const o = t.cars[k]!;
      const [x, z, dx, dz] = this.point(t, t.at - PITCH * k);
      if (o.x === x && o.z === z) continue;
      const f = t.pushed ? -1 : 1;
      seat(this.world, o, x, z, dx * f, dz * f);
    }
    for (const o of t.loads) {
      const c = o.carrier!;
      const dx = 2 * (c.qx * c.qz + c.qw * c.qy);
      const dz = 1 - 2 * (c.qx * c.qx + c.qy * c.qy);
      const n = Math.hypot(dx, dz) || 1;
      const x = c.x + (dx / n) * o.offset;
      const z = c.z + (dz / n) * o.offset;
      if (o.x === x && o.z === z) continue;
      seat(this.world, o, x, z, dx / n, dz / n, BED, true);
    }
  }
}

/** Puts a vehicle, or something that lies across one, on the rails. (dx, dz) is where its front points. */
export function seat(world: World, o: Obj, x: number, z: number, dx: number, dz: number, above = 0, across = false): void {
  const { land } = world;
  const mx = o.carrier ? o.carrier.x : x;
  const mz = o.carrier ? o.carrier.z : z;
  const back = land.surface(mx - dx * 4, mz - dz * 4);
  const grade = (land.surface(mx + dx * 4, mz + dz * 4) - back) / 8;
  o.x = x;
  o.z = z;
  o.y = back + grade * ((x - mx) * dx + (z - mz) * dz + 4) - land.surface(x, z) + above;
  // Follows the rails, not the land beside them: turned about the axis across the track.
  o.lean = 0;
  o.setYaw(Math.atan2(dx, dz) - (across ? Math.PI / 2 : 0));
  if (grade !== 0) {
    const half = Math.atan(grade) / 2;
    const c = Math.cos(half);
    const ax = -dz * Math.sin(half);
    const az = dx * Math.sin(half);
    const { qy, qw } = o;
    o.qx = ax * qw - az * qy;
    o.qy = c * qy;
    o.qz = az * qw + ax * qy;
    o.qw = c * qw;
  }
  world.stage.moved(o);
}
