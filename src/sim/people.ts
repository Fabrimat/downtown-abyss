/**
 * People who walk the pavements, wait at crossings, catch buses and trains and run when the
 * ground opens. Most of them look before they cross. Some do not, and get knocked over.
 */
import { TAU, clamp, damp, turnTo } from '../core/math';
import { Rng, hash, hash01 } from '../core/rng';
import { Box, cover, sunk } from './boxes';
import { ARCH, type ArchKey, type Archetype } from './archetypes';
import { AID, Act, FALL, FREE, HOLD, JOB, RISE, TRIP, ageOf, cast, dropOf, helps, slow, AIDS, ROLES } from './folk';
import { isFood, serve } from './food';
import { passed, type Outing } from './outings';
import { DECK, type Halt } from './halts';
import { RAMP } from './plan/platforms';
import { ISLE, LANESIDE, SLIM as PATH, SWING, ZEBRA, besideAt, crossAt, front, longOf, pathAt, reachOf, type Bay } from './plan/bays';
import type { Area } from './plan/face';
import { CLOTHES } from './plan/fill';
import type { Drive } from './plan/drives';
import { ROADS, type Line, type Node } from './plan/net';
import { away, locate } from './plan/shape';
import type { Door, Need } from './plan/stands';
import { TRACKBED, railed } from './plan/tracks';
import { WALK, corner, ride, walkAt, type Junction } from './plan/streets';
import { walkLeft } from './signals';
import { Swimming } from './swimming';
import type { Gate } from './ways';
import { QUEUE, State, type Obj, type World } from './world';

/**
 * walk, wait (at a kerb or a barrier), flee, idle (dancing), queue (at a halt),
 * board (on the way to an open door), fly (just been hit), down (lying on the pavement),
 * stare (at an accident), busy (stopped to do something), gawk (at the hole, from where it feels safe),
 * trip (while running), fallen (sitting there, then getting up), help (on the way to somebody who has fallen),
 * leap (into the water), swim (or wade) and climb (out of it), see swimming.ts.
 */
type Mode = 'walk' | 'wait' | 'flee' | 'idle' | 'queue' | 'board' | 'fly' | 'down' | 'stare' | 'busy' | 'gawk' | 'trip' | 'fallen' | 'help' | 'leap' | 'swim' | 'climb';

/** How far guards come from after a breakout, in metres, how many of them, and for how many seconds they run. */
const CHASE = 40;
const GUARDS = 4;
const HUNT = 14;
/** Close enough to call it a day, in metres. People keep an elbow's distance even now. */
const REACHED = 2.2;
/** Where people stop in front of a house and look at it. */
const LINGER: ReadonlySet<Area> = new Set<Area>(['oldtown', 'downtown', 'village', 'fishing', 'walled', 'alpine', 'yule']);

/** Most people that fit into a vehicle. */
export const ROOM = { bus: 20, tram: 26, rail: 30 } as const;

export class Walker {
  /** Serial of the last walker removed solely because the player went away. */
  culled = -1;
  obj!: Obj;
  active = false;
  mode: Mode = 'walk';
  /** On the pavement of this line, on its right (1) or left (-1) side, going along (1) or against it (-1). */
  line: Line | null = null;
  side = 1;
  dir = 1;
  /** Heading for the corner after this arm of the junction at the end of the line. */
  arm = 0;
  /** Where it is heading. */
  tx = 0;
  tz = 0;
  /** The junction whose road is being crossed, and the arm that is that road. */
  over: Node | null = null;
  road = 0;
  /** The corner on the other side. */
  next = 0;
  /** Has not set foot on the road yet. */
  waiting = false;
  speed = 1.4;
  phase = 0;
  yaw = 0;
  calm = 0;
  /** Points to pass before the target, last one first: x and z in turn. */
  readonly via: number[] = [];
  /** Door of a vehicle it is boarding. */
  door = 0;
  /** Where a fall started. */
  fx = 0;
  fz = 0;
  /** Seconds left in which others brake for them, whatever it takes: they have just got off a saddle. */
  alit = 0;
  /** Seconds left in which somebody who runs round a wall keeps to one side, and which: 1 or -1. */
  hug = 0;
  lead = 1;
  /** Crosses without looking. */
  heedless = false;
  /** Seconds spent looking for a gap in the traffic. */
  looking = 0;
  /** On the way straight across a road, away from the crossings. */
  dash = false;
  halt: Halt | null = null;
  /** The stop whose cycle path is still to be crossed, on the way there or back. */
  cross: Bay | null = null;
  place = 0;
  /** Seconds left of whatever this mode waits for. */
  timer = 0;
  /** Platform underfoot, and the height it gives. */
  deck: Halt | null = null;
  /** Goes down these stairs of a station, or into this hall, and is gone. */
  under: Obj | null = null;
  /** Goes round something on its right (1) or its left (-1), for this many more seconds, and how long it has been at that. */
  bend = 0;
  bent = 0;
  lost = 0;
  /** The table or the bench that somebody is getting up from. */
  seat: Box | null = null;
  /** There was no room behind it when they got up, so they get away over it or past it. */
  pinned = false;
  /** On the way out of a stadium, with others behind them: no stops before the road. */
  led = false;
  /** The place it walks to now, how close it has come, seconds since it came any closer, and seconds of squeezing through. */
  goalX = 0;
  goalZ = 0;
  best = 0;
  vain = 0;
  thin = 0;
  /** How often it has given up around here, and where that began. */
  tries = 0;
  hereX = 0;
  hereZ = 0;
  /** How many more times it waits when nothing lets it on, before it gives up the way it was led. */
  patience = 0;
  base = 0;
  /** The stop on whose platform somebody may be standing, also after they have stopped waiting for a ride. */
  perch: Halt | null = null;
  /** Is somebody on asphalt or rails? Refreshed in every step. */
  exposed = false;
  /** Present pace. Nobody stops or starts from one moment to the next. */
  v = 0;
  /** Seconds until the next idea what to do besides walking. */
  mind = 0;
  /** The hole is no news before this time. */
  shy = 0;
  /** Where to look while standing. */
  face = 0;
  /** Seconds left of waving to somebody while walking. */
  greet = 0;
  /** How far from upright after lying flat, from 1 to 0, and seconds of sitting there afterwards. */
  tilt = 0;
  dazed = 0;
  /** In the water: metres per second upwards. On the way out of it: the height where that began. */
  dip = 0;
  /** Who is being helped up, or run after, and who that was when it began. */
  friend: Walker | null = null;
  /** On an errand they only go where they are sent, and stand there until they hear more. See deliveries.ts. */
  sent = false;
  /** A fan of the hole: comes much closer to it than others dare. */
  keen = false;
  /** The car that they stand beside until they get in again. */
  car: Obj | null = null;
  /** Has parked, and comes back to the car after a while. */
  outing: Outing | null = null;
  /** Has gone into a shop: not on the map, but comes out again. Nobody else gets this place in the list meanwhile. */
  indoors = false;
  met = 0;
  /** What stands close by, where they were when they looked, and how long until they look again. */
  readonly walls: Box[] = [];
  wallX = 0;
  wallZ = 0;
  glance = 0;
  /** The way there is free: for how many more seconds that holds, and where it leads. */
  sure = 0;
  sureAt = 0;
  /** Its place in the row of all people from west to east, and where it was when the row was made. */
  rank = 0;
  rowX = 0;
  /** Goes up with everybody who gets this place in the list. */
  n = 0;
}

/** Something on its way from a hand to the ground. */
class Toss {
  obj: Obj | null = null;
  arch: Archetype | null = null;
  look = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  turn = 0;
}

/** Most things that people have dropped and that lie around at once. */
export const DROPPED = 16;
/** Seconds that somebody who got off a saddle has to leave the road, how many of them the step off it takes, and how wide it is in metres. */
export const ALIT = 5;
const OFF = 0.35;
/** So many people at most jump off a large ship. */
const JUMPERS = 14;
const STEP_OFF = 0.65;
/** Things smaller than this part of the hole cannot be seen, so they are not dropped either. */
const SPECK = 0.0205;

export interface PeopleEnv {
  x: number;
  z: number;
  r: number;
  time: number;
  range: number;
  /** Number of this step. */
  tick: number;
  railClosed(node: Node): boolean;
}

/** Pace of people on a pedestrian crossing. */
const CROSS = 3.1;
/** How far ahead people look for water, in metres. */
const SHORE = [0.35, 0.9, 1.6] as const;
/** The same for whoever goes straight to somebody on the ground: a corner of a quay or a bridge may be between two looks. */
const BRINK = [0.06, 0.16, 0.3] as const;
/** How far ahead they look for walls and benches, and how much room they need around their middle. */
const AHEAD = [0.3, 0.75] as const;
const BODY = 0.27;
/** Metres from a vehicle that crosses the pavement at which they wait for it, ahead of its way, right beside it, and beside the way of one that they let in, how far ahead they look in seconds, and how fast it has to be. */
const SHY = 1.2;
const FLANK = 0.6;
const LET = 1.2;
const SOON = 1.2;
const ROLLS = 0.3;
/** Whoever runs for their life, or finds no other way, squeezes through between two chairs. */
const SLIM = 0.18;
const REACH = AHEAD[1] + BODY + 0.05;
/** They look at the walls around them again after so many metres or seconds. */
const STRIDE = 0.5;
const GLANCE = 0.3;
/** Further than this from the middle of a vehicle nobody can touch it, however long it is. */
const LORRY = 9;
/** Seconds that a chat goes on after the street has been closed. */
const GOODBYE = 1.5;
/** Half a side of what somebody in a fright can climb over. A shopping trolley just about. */
const LOW = 0.56;
/** Seconds in which whoever strolls along trusts that the way is still free. */
const SURE = 0.07;
/** Metres around the hole where nobody is when a run starts: a jogger comes that far in two seconds. */
const CALM = 8;
/** People closer than this step apart, and how quickly. */
const ELBOW = 0.56;
/** Where a friend begins, in metres to the left or the right of the other one. */
const BESIDE = [0.6, -0.6] as const;
const NUDGE = 1.6;
const ASIDE = [0, 1.1, -1.1] as const;
/** Metres that somebody may have moved since the row of all people was made. */
const SINCE = 0.4;
/** How many times somebody who is led out of a fence waits for the others, a second or two each. */
const WAITS = 8;
/** Seconds of going round something before somebody tries the other way. */
const PATIENCE = 7;
/** Seconds without coming closer after which somebody squeezes through a gap, for how long, and after which they want to go somewhere else. */
const SQUEEZE = 4;
const THIN = 3;
const VAIN = 12;
/** Metres that somebody who has parked walks along the pavement, from and to, at least so far from the way in and from the corner, and the seconds that they stay there at least. */
const STROLL = [9, 24] as const;
const FROM_GATE = 6;
const CORNER = 10;
const REST = 4;
/** The same inside a shop, how many come out with something in a bag, and how many metres further than running distance the hole has to be from its door for them to come out. */
const SHOPPING = 6;
const HURRIED = 2;
const LADEN = 0.8;
const CLEAR_OF = 4;
/** Whoever has given up so many times within so many metres is walled in. */
const TRIES = 3;
/** The same for whoever wants to get back to their car. */
const KEEN = 12;
const AROUND = 9;
/** Metres ahead after which whoever goes round something is past it. */
const PASSED = 2.6;

const NOBODY: readonly Box[] = [];
/** Those who do this are on their way. Others go round everybody else. */
const GOING: ReadonlySet<Mode> = new Set<Mode>(['walk', 'flee', 'trip', 'fly', 'board', 'help', 'leap', 'swim', 'climb']);
/** In the water, on the way there, or on the way out. */
const SWIMS: ReadonlySet<Mode> = new Set<Mode>(['leap', 'swim', 'climb']);
/** Those who have the water behind them jump when the hole is this close to them, some a little earlier. */
const LAST = 2.5;
/** Those who could still run along the shore wait until it is this close. */
const HEELS = 1.6;

/** Which way leads out of something over its closest side. */
function backwards(t: Box, o: Obj): number {
  const [dx, dz] = [o.x - t.x, o.z - t.z];
  const f = dx * t.fx + dz * t.fz;
  const s = dx * t.fz - dz * t.fx;
  if (t.hd - Math.abs(f) < t.hw - Math.abs(s)) return f < 0 ? Math.atan2(-t.fx, -t.fz) : Math.atan2(t.fx, t.fz);
  return s < 0 ? Math.atan2(-t.fz, t.fx) : Math.atan2(t.fz, -t.fx);
}

export class People {
  readonly list: Walker[] = [];
  target = 40;
  /** Set when somebody starts running, for the sound of it. */
  screams = 0;
  /** Everybody who is on a road or on the rails right now. */
  readonly exposed: Walker[] = [];
  /** Called when a vehicle hits somebody. */
  onKnock: (x: number, z: number) => void = () => undefined;
  alive = 0;
  /** Vehicles that people have to go round when they stand still. */
  cars: readonly { readonly active: boolean; readonly v: number; readonly dwell?: number; readonly box: Box; readonly tow?: { readonly box: Box } | null }[] = [];
  /** Cars and lorries at the yards beside the road, and where they cross the pavement. */
  visits: readonly { readonly over: Gate | null; readonly bound: boolean; readonly asks: boolean; readonly car: { readonly active: boolean; readonly v: number; readonly gear: number; readonly box: Box } }[] = [];
  /** Cyclists, who take their place on the path and at a light as well. */
  cycles: People['cars'] = [];
  /** Is there a bicycle on the crossing of this stop, or too close to stop in front of it? */
  cycling: (line: Line, b: Bay) => boolean = () => false;
  /** And of a car, where people walk to the platform of a tram? */
  driving: (line: Line, b: Bay) => boolean = () => false;
  /** The crawler of the Department: it drives over pavements too, so everybody goes round it. */
  rover: { readonly active: boolean; readonly obj: Obj | null } | null = null;
  private readonly crawler = new Box();
  /** Is something fast coming towards this place? */
  rushing: (x: number, z: number) => boolean = () => false;
  /** Is this street closed off? Nobody sets out there, and nobody turns into it. */
  closed: (line: Line) => boolean = () => false;
  /** Whims have their own luck, so that they do not change what the rest of the city does. */
  private readonly whim: Rng;
  private readonly partyDice: Rng;
  private readonly protestDice: Rng;
  private guests = 0;
  private readonly tosses: Toss[] = [];
  /** The numbers of all things that somebody has put down with care, see Obj.serial. */
  private readonly placed = new Set<number>();
  readonly swimming: Swimming;
  private born = 0;
  /** Radius of the hole in this step. */
  private r = 1;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 150,
  ) {
    for (let k = 0; k < max; k++) this.list.push(new Walker());
    for (let k = 0; k < DROPPED; k++) this.tosses.push(new Toss());
    this.whim = new Rng(hash(world.seed, 77));
    this.partyDice = new Rng(hash(world.seed, 102));
    this.protestDice = new Rng(hash(world.seed, 103));
    this.swimming = new Swimming(world, (x, z) => this.wet(x, z));
  }

  get count(): number {
    let n = 0;
    for (const w of this.list) if (w.active) n++;
    return n;
  }

  private slot(): Walker | null {
    for (const w of this.list) if (!w.active && !w.indoors) return w;
    return null;
  }

  /** Streets around a place that have somewhere to walk. */
  private paths(x: number, z: number): Line[] {
    return this.world.cutter.lines(x, z).filter((l) => ROADS[l.kind]);
  }

  /** The end of a line that somebody walks to, and the corner there on the same side. */
  private end(line: Line, side: number, dir: number): { j: Junction; arm: number } {
    const j = this.world.cutter.junction(dir > 0 ? line.b : line.a);
    const n = j.arms.length;
    const k = j.arms.findIndex((a) => a.line === line && a.start === dir < 0);
    // The corner after an arm lies to the right of who looks out along it. Who arrives looks the other way.
    return { j, arm: side === dir ? (k + n - 1) % n : k };
  }

  /**
   * Walks along a pavement to the corner at its end, starting `s` metres from the start of the line.
   * Everybody keeps a little to the right of its middle, so those who meet pass each other.
   */
  private stroll(w: Walker, line: Line, side: number, dir: number, s: number, jitter = this.rng.range(0.02, line.kind === 'lane' ? 0.18 : 0.45)): void {
    const { j, arm } = this.end(line, side, dir);
    w.line = line;
    w.side = side;
    w.dir = dir;
    w.arm = arm;
    w.over = null;
    w.dash = false;
    const bays = this.world.cutter.bays(line);
    // Around a bend, step by step. Points close to the corner are left out.
    const from = dir > 0 ? s : line.length - s;
    const clear = j.arms.find((a) => a.line === line && a.start === dir < 0)?.clear ?? 0;
    const to = line.length - Math.max(clear, 1);
    const n = Math.max(1, Math.ceil((to - from) / pace(bays)));
    w.via.length = w.patience = 0;
    if (j.rail) {
      // Stop before the rails: the way over them starts there.
      const [x, z] = this.beside(line, side, dir > 0 ? to : line.length - to);
      w.tx = x;
      w.tz = z;
    } else {
      const [x, z] = corner(j, arm);
      w.tx = x + jitter * 0.6;
      w.tz = z + jitter * 0.6;
    }
    for (let k = j.rail ? n - 1 : n; k > 0; k--) {
      const at = from + ((to - from) * k) / n;
      if (at <= from + 1) break;
      const [x, z] = this.beside(line, side, dir > 0 ? at : line.length - at, side * dir * jitter);
      w.via.push(x, z);
    }
  }

  spawn(env: PeopleEnv, from: number): boolean {
    const { rng } = this;
    const w = this.slot();
    if (!w) return false;
    const a = rng.range(0, TAU);
    const d = env.range * rng.range(from, 1);
    const px = env.x + Math.cos(a) * d;
    const pz = env.z + Math.sin(a) * d;
    if (rng.chance(0.3) && this.spawnWaiting(w, env, px, pz, from)) return true;
    const paths = this.paths(px, pz);
    if (paths.length === 0) return false;
    const line = rng.pick(paths);
    // Few people walk through the fields.
    if (this.closed(line) || (line.kind === 'lane' && rng.chance(0.5))) return false;
    const side = rng.chance(0.5) ? 1 : -1;
    const s = rng.range(0.15, 0.85) * line.length;
    const [x, z] = this.beside(line, side, s);
    if (Math.hypot(x - env.x, z - env.z) > env.range * 1.1 || this.early(env, x, z, from) || (from > 0.5 && !this.world.hidden(x, z, 0.5, 2))) return false;
    const at = this.place(x, z);
    if (!at) return false;
    const key: ArchKey = rng.chance(0.13) ? 'jogger' : rng.chance(0.16) ? 'gazer' : rng.chance(0.3) ? 'worker' : 'person';
    this.create(w, key, at[0], at[1]);
    const dir = rng.chance(0.5) ? 1 : -1;
    this.stroll(w, line, side, dir, s);
    // On a lane and its narrow bridges there is no room for two, and beside somebody who had to move over they would not walk side by side.
    if (key === 'person' && at[0] === x && at[1] === z && line.kind !== 'lane' && !slow(w.obj) && this.whim.chance(0.24)) this.pal(w, line, side, dir, s, from > 0.5);
    return true;
  }

  /** At the start of a run: so close to the hole that they would be in it before anybody has moved? */
  private early(env: PeopleEnv, x: number, z: number, from: number): boolean {
    return from < 0.5 && Math.hypot(x - env.x, z - env.z) < env.r + CALM;
  }

  /** Somebody who comes from elsewhere walks on along this pavement, starting `s` metres from the beginning of the line. False when there are too many already. */
  onward(o: Obj, line: Line, side: number, dir: number, s: number): boolean {
    const w = this.slot();
    if (!w) return false;
    this.start(w, o);
    w.speed = w.v = 1.5;
    this.stroll(w, line, side, dir, s);
    return true;
  }

  /** Is there room for somebody to stand here? Friends stand closer to each other than strangers. */
  private vacant(x: number, z: number, but: Walker | null = null): boolean {
    if (this.world.solids.hit(x, z, BODY)) return false;
    for (const c of this.cars) if (c.active && (sunk(c.box, x, z, BODY) > 0 || (c.tow && sunk(c.tow.box, x, z, BODY) > 0))) return false;
    for (const q of this.list) if (q.active && q !== but && Math.abs(q.obj.x - x) < ELBOW && Math.abs(q.obj.z - z) < ELBOW) return false;
    return true;
  }

  /** Where people walk along a road, around the cycle path where that swings behind a stop. `by` is metres further out. */
  private beside(line: Line, side: number, s: number, by = 0): [number, number] {
    const bays = this.world.cutter.bays(line);
    const usual = walkAt(line);
    const at = besideAt(line, usual, side, s, bays);
    let off = at + by;
    // There is little room between the path and the houses.
    if (at !== usual) off = Math.min(line.half + WALK - 0.3, Math.max(off, pathAt(line, side, s, bays) + PATH / 2 + BODY + 0.25));
    const [x, z] = ride(line, 1, s, side * off);
    if (at === usual) return [x, z];
    // On the inside of a bend that is closer to the road than it should be, and there the path would be.
    const [d, near] = this.closest(line, x, z);
    if (d > off - 0.05 || d < 1) return [x, z];
    const [nx, nz] = ride(line, 1, near, 0);
    return [x + ((x - nx) / d) * (off - d), z + ((z - nz) / d) * (off - d)];
  }

  /** Is this a place where somebody on foot does not go without a reason: a road, or the path of the cyclists behind a stop? */
  private kept(w: Walker, x: number, z: number, by = 0): boolean {
    const { cutter } = this.world;
    if (cutter.onRoad(x, z, by)) return true;
    if (w.cross || w.halt) return false;
    // Whoever has got off where the path is only raised does not go back onto it.
    if (cutter.ridden(x, z, by) && !cutter.ridden(w.obj.x, w.obj.z)) return true;
    // Whoever is on the path already may leave it, but not go on along it.
    // An arm's length from it is close enough: handlebars are wide.
    const into = cutter.onPath(x, z);
    return into + Math.max(by, SLIM) > 0 && into >= cutter.onPath(w.obj.x, w.obj.z);
  }

  /** Behind a stop with an island there is no room to stand about, and nobody does on a path. */
  private narrow(w: Walker): boolean {
    if (w.cross || this.world.cutter.ridden(w.obj.x, w.obj.z, 0.2)) return true;
    if (!w.line) return false;
    const bays = this.world.cutter.bays(w.line);
    if (!bays.some((b) => b.island)) return false;
    const [, s, side] = this.closest(w.line, w.obj.x, w.obj.z);
    return bays.some((b) => b.island && b.side === side && Math.abs(s - b.s) < reachOf(b));
  }

  /** The closest place where somebody can appear, off the road unless they are on it already. Null if there is none close by. */
  private place(x: number, z: number, most = 2.1): [number, number] | null {
    if (this.vacant(x, z)) return [x, z];
    const { cutter, solids } = this.world;
    const road = cutter.onRoad(x, z);
    return solids.free(x, z, BODY, most, (px, pz) => this.vacant(px, pz) && !this.wet(px, pz) && (road || !cutter.ridden(px, pz, 0.2)));
  }

  /** `steep`: they come over stairs, so nobody of them is on wheels. */
  private create(w: Walker, key: ArchKey, x: number, z: number, steep = false): void {
    const { rng } = this;
    const o = this.world.spawn(ARCH[key], x, z, 0, 1, rng.range(0.88, 1.08), 1, rng.pick(CLOTHES), State.Driven);
    o.look = hash(this.world.seed, ++this.born, 42);
    cast(o, this.world.cutter.areaAt(x, z) ?? 'suburbs', this.world.night, undefined, false, this.world.weather.cold, Act.Free, steep);
    this.feed(o);
    this.start(w, o);
    w.speed = key === 'jogger' ? 3 : rng.range(1.2, 1.8);
    const role = ROLES[o.job]!;
    if (o.aid === AID.stick) w.speed *= 0.55;
    else if (slow(o)) w.speed *= 0.85;
    // At work and in sport the years make less of a difference.
    else if (ageOf(o.look, role, AIDS[o.aid]!) === 'old') w.speed *= FREE.has(role) ? 0.72 : 0.88;
    w.v = w.speed;
  }

  /** Some have something to eat, mostly beside a place that sells it. */
  private feed(o: Obj): void {
    const { cold, heat } = this.world.weather;
    serve(o, this.world.sellerAt(o.x, o.z), this.world.hour, cold, heat);
  }

  /** Two who walk side by side and talk, as far as the next corner. */
  private pal(first: Walker, line: Line, side: number, dir: number, s: number, unseen: boolean): void {
    const w = this.slot();
    if (!w) return;
    // Beside the first one, on whichever side there is room.
    const place = BESIDE.map((by) => this.beside(line, side, s, side * dir * by)).find(([px, pz]) => this.vacant(px, pz, first) && !this.world.cutter.onRoad(px, pz));
    if (!place) return;
    const [x, z] = place;
    if (unseen && !this.world.hidden(x, z, 0.5, 2)) return;
    this.create(w, 'person', x, z);
    // At the pace of whoever is slower: with a stick, on wheels or behind a pram, nobody walks alone.
    w.speed = first.speed = Math.min(first.speed, w.speed);
    this.stroll(first, line, side, dir, s, -0.36);
    this.stroll(w, line, side, dir, s, 0.42);
    first.obj.act = Act.Talk;
    w.obj.act = Act.Chat;
  }

  /** Is the way from the street to this platform a flight of stairs? The hall of a terminal is level. */
  private steep(h: Halt): boolean {
    return h.way !== 0 && Math.abs(h.way - h.side * QUEUE) < 15;
  }

  /** A small group that is already waiting for a ride when the place comes into view. */
  private spawnWaiting(first: Walker, env: PeopleEnv, x: number, z: number, from: number): boolean {
    const halts = this.world.chunkAt(x, z)?.halts;
    if (!halts || halts.length === 0) return false;
    const h = this.rng.pick(halts);
    const d = Math.hypot(h.x - env.x, h.z - env.z);
    if (!h.standing || d > env.range * 1.1 || this.early(env, h.x, h.z, from) || (from > 0.5 && !this.world.hidden(h.x, h.z, h.places, 3))) return false;
    let w: Walker | null = first;
    for (let n = h.kind === 'rail' ? 2 + this.rng.int(4) : 1 + this.rng.int(3); n > 0 && w; n--, w = this.slot()) if (!this.stand(w, h)) return w !== first;
    return true;
  }

  /** Puts somebody into the queue of a halt. */
  private stand(w: Walker, h: Halt): boolean {
    const place = h.claim(this.rng.int(h.places));
    if (place < 0) return false;
    this.create(w, this.rng.chance(0.35) ? 'worker' : 'person', 0, 0, this.steep(h));
    w.line = h.line;
    w.side = h.side;
    w.dir = h.side;
    w.halt = w.perch = h;
    w.place = place;
    w.obj.x = this.placeX(h, place);
    w.obj.z = this.placeZ(h, place);
    this.feed(w.obj);
    if (h.kind === 'rail') {
      w.deck = h;
      w.base = DECK;
    }
    this.settle(w);
    w.yaw = w.face;
    w.obj.setYaw(w.yaw);
    return true;
  }

  private placeX(h: Halt, place: number): number {
    return h.x + h.ux * (place - (h.places - 1) / 2) * (h.kind === 'rail' ? 1.45 : 0.8);
  }

  private placeZ(h: Halt, place: number): number {
    return h.z + h.uz * (place - (h.places - 1) / 2) * (h.kind === 'rail' ? 1.45 : 0.8);
  }

  /** On a station platform, on that of a tram stop, or on the ground. */
  private height(w: Walker): number {
    return w.base + (w.perch?.rise(w.obj.x, w.obj.z) ?? 0);
  }

  /** Stands still in the queue, looking at the road or the rails. */
  private settle(w: Walker): void {
    const h = w.halt!;
    w.mode = 'queue';
    w.timer = this.rng.range(45, 80);
    // The queue runs with the line, and a halt lies on the side of its number.
    w.face = Math.atan2(h.uz * h.side, -h.ux * h.side);
    w.v = 0;
    w.obj.act = Act.Free;
    w.obj.y = this.height(w);
    this.world.stage.moved(w.obj);
  }

  /** Turns on the spot towards where somebody wants to look. */
  private look(w: Walker, dt: number): void {
    const by = turnTo(w.yaw, w.face);
    if (by < 0.01 && by > -0.01) return;
    w.yaw += by * damp(6, dt);
    w.obj.setYaw(w.yaw);
    this.world.stage.moved(w.obj);
  }

  /** Everything that ties a walker to a place in a queue. Safe to call at any time. */
  private unqueue(w: Walker): void {
    w.halt?.leave(w.place);
    w.halt = null;
    w.cross = null;
    if (w.mode === 'queue' || w.mode === 'board') w.mode = 'walk';
  }

  /** The hole, or a vehicle, has taken this one out of the street. */
  release(w: Walker): void {
    this.unqueue(w);
    w.active = false;
    w.indoors = false;
    w.exposed = false;
  }

  /** Lets one passenger out at a door. Returns false when the streets are full. */
  alight(h: Halt, door: number, carrier: Obj): boolean {
    const x = h.doorX[door]!;
    const z = h.doorZ[door]!;
    if (h.kind === 'tram') return this.descend(carrier, x, z, h.line, h.side, h);
    const w = this.emerge(carrier, x, z, this.steep(h));
    if (!w) return false;
    const [, s] = this.closest(h.line, h.x, h.z);
    if (h.kind === 'bus') {
      this.off(w, h.line, h.side, this.rng.chance(0.5) ? 1 : -1, s, h.bay);
      return true;
    }
    w.deck = h;
    w.base = DECK;
    this.leave(w, h);
    return true;
  }

  /** The same in the middle of a road: straight to the pavement on this side of it, or over the crossing of an island, and then on. */
  descend(carrier: Obj, x: number, z: number, line: Line, side: number, stop: Halt | null = null): boolean {
    const w = this.emerge(carrier, x, z);
    if (!w) return false;
    // Onto the platform where there is one, and down from it, not through its slab.
    if (stop?.flat) w.perch = stop;
    const [, s] = this.closest(line, x, z);
    const island = this.world.cutter.bays(line).find((b) => b.side === side && b.island && Math.abs(s - b.s) < reachOf(b)) ?? null;
    this.off(w, line, side, this.rng.chance(0.5) ? 1 : -1, s, island);
    if (!island) w.via.push(...this.beside(line, side, s));
    return true;
  }

  /** Somebody comes out of a vehicle, if there is room for them in the streets. */
  private emerge(carrier: Obj, x: number, z: number, steep = false): Walker | null {
    if (this.alive > this.target * 1.5 + 30 || carrier.riders <= 1) return null;
    const w = this.slot();
    if (!w) return null;
    const { rng } = this;
    carrier.riders--;
    this.alive++;
    this.create(w, rng.chance(0.12) ? 'gazer' : rng.chance(0.35) ? 'worker' : 'person', x, z, steep);
    return w;
  }

  /** Somebody gets out of a car and is busy right beside it, until they get in again. Null when there is no room for them. */
  attend(x: number, z: number, face: number, car: Obj): Walker | null {
    const w = car.riders > 0 && this.vacant(x, z) ? this.slot() : null;
    if (!w) return null;
    car.riders--;
    this.create(w, 'person', x, z);
    // Where they go if the car is gone one day.
    this.goHome(w);
    if (slow(w.obj)) w.obj.aid = AID.none;
    w.mode = 'busy';
    w.timer = Infinity;
    w.v = 0;
    w.yaw = w.face = face;
    w.obj.setYaw(face);
    w.obj.act = Act.Use;
    w.car = car;
    return w;
  }

  /**
   * Somebody gets out of a car in a car park, walks to the pavement and a little way along it, and is back after about
   * so many seconds. `points` lead from the door to the pavement. Null when there is no room for them beside the car.
   */
  stretch(car: Obj, points: readonly number[], gate: Drive, time: number): Walker | null {
    const w = this.alightAt(car, points[0]!, points[1]!);
    if (!w) return null;
    const { line, side, s } = gate;
    // To the side with more road, and not as far as the corner.
    const dir = line.length - s > s ? 1 : -1;
    const far = Math.max(FROM_GATE, Math.min(this.whim.range(...STROLL), (dir > 0 ? line.length - s : s) - CORNER));
    const n = Math.ceil(far / pace(this.world.cutter.bays(line)));
    const way = [...points];
    for (let k = 1; k <= n; k++) way.push(...this.beside(line, side, s + (dir * far * k) / n));
    this.setForth(w, car, way, time, REST, null);
    return w;
  }

  /**
   * The same at a shop: to its door, inside for a while, and back with what they have bought. `points` lead from the
   * door of the car to the pavement in front of the door of the shop.
   */
  shop(car: Obj, points: readonly number[], door: Door, needs: readonly Need[], time: number): Walker | null {
    const w = this.alightAt(car, points[0]!, points[1]!);
    if (!w) return null;
    const way = [...points, door.x + door.dx * door.deep, door.z + door.dz * door.deep];
    this.setForth(w, car, way, time, SHOPPING, { door, needs });
    return w;
  }

  /** An alarm rings: whoever is in the shop, or on the way there, does not stay. */
  hasten(w: Walker): void {
    const t = w.outing;
    if (!t?.shop) return;
    t.rest = Math.min(t.rest, HURRIED);
    if (w.indoors) w.timer = Math.min(w.timer, HURRIED);
  }

  /** Somebody gets out beside a car in order to walk somewhere. */
  private alightAt(car: Obj, x: number, z: number): Walker | null {
    const w = car.riders > 0 && this.vacant(x, z) ? this.slot() : null;
    if (!w) return null;
    car.riders--;
    this.create(w, 'person', x, z);
    if (slow(w.obj)) w.obj.aid = AID.none;
    return w;
  }

  /** Sets out on an outing that takes `time` seconds in all, with at least `least` of them at the far end. */
  private setForth(w: Walker, car: Obj, way: number[], time: number, least: number, shop: Outing['shop']): void {
    let long = 0;
    for (let k = 2; k < way.length; k += 2) long += Math.hypot(way[k]! - way[k - 2]!, way[k + 1]! - way[k - 1]!);
    w.outing = { car, points: way, rest: Math.max(least, time - (2 * long) / w.speed), leg: 'out', shop };
    w.car = car;
    w.yaw = w.face = Math.atan2(way[2]! - way[0]!, way[3]! - way[1]!);
    w.obj.setYaw(w.yaw);
    this.follow(w);
  }

  /** Is somebody on the way through the door of a shop, where its walls do not hold them? */
  private doorway(w: Walker): boolean {
    const shop = w.outing?.shop;
    if (!shop) return false;
    const { x, z, dx, dz } = shop.door;
    const [ex, ez] = [w.obj.x - x, w.obj.z - z];
    return ex * dx + ez * dz > -0.5 && Math.abs(ex * dz - ez * dx) < 1.5;
  }

  /** Off the street and into the shop, if it is still there. */
  private stepIn(w: Walker, t: Outing): void {
    // They walk on, and the car stays where it is.
    if (!t.shop!.needs.every((n) => this.world.stands(n))) return this.goHome(w);
    t.leg = 'inside';
    w.timer = t.rest;
    w.v = 0;
    this.release(w);
    w.indoors = true;
    this.world.hide(w.obj);
  }

  /** Somebody in a shop. False when the building has gone, and they with it. */
  private within(w: Walker, dt: number, env: PeopleEnv): boolean {
    const t = w.outing!;
    const { door, needs } = t.shop!;
    const was = w.timer;
    w.timer -= dt;
    const ready = w.timer <= 0 && Math.hypot(env.x - door.x, env.z - door.z) > env.r * 1.5 + 4.5 + CLEAR_OF;
    // Once a second is enough, but nobody comes out of a wall that is not there any more.
    if (!ready && Math.floor(was) === Math.floor(w.timer)) return true;
    for (const n of needs) {
      if (this.world.stands(n)) continue;
      w.indoors = false;
      w.outing = null;
      this.world.scrap(w.obj);
      return false;
    }
    // While the hole is close to the door they stay where they are.
    if (ready) this.comeOutAgain(w, t);
    return true;
  }

  /** The same person comes out of the same door, most of them with something in a bag. */
  private comeOutAgain(w: Walker, t: Outing): void {
    const o = w.obj;
    w.indoors = false;
    w.active = true;
    w.mode = 'walk';
    w.rank = -1;
    w.rowX = o.x;
    w.walls.length = 0;
    w.glance = w.sure = w.bend = w.bent = w.lost = w.vain = w.thin = w.tries = w.greet = 0;
    w.goalX = w.goalZ = NaN;
    w.seat = null;
    w.v = w.speed;
    w.yaw = w.face = Math.atan2(-t.shop!.door.dx, -t.shop!.door.dz);
    o.setYaw(w.yaw);
    o.act = Act.Free;
    if (hash01(o.look, 61) < LADEN) o.held = hash01(o.look, 62) < 0.5 ? HOLD.groceries : HOLD.bag;
    t.leg = 'back';
    this.follow(w);
    this.world.show(o);
  }

  /** The way of an outing, there or back. */
  private follow(w: Walker): void {
    const { points, leg } = w.outing!;
    const n = points.length;
    w.via.length = 0;
    // The next point is the last one in the list.
    if (leg === 'out') for (let k = n - 4; k >= 2; k -= 2) w.via.push(points[k]!, points[k + 1]!);
    else w.via.push(...points.slice(2, n - 2));
    [w.tx, w.tz] = leg === 'out' ? [points[n - 2]!, points[n - 1]!] : [points[0]!, points[1]!];
  }

  /** At the far end of an outing, or beside the car again. */
  private arrived(w: Walker, t: Outing): void {
    const there = t.leg === 'out';
    if (there && t.shop) return this.stepIn(w, t);
    if (!t.car) return this.goHome(w);
    t.leg = there ? 'there' : 'home';
    w.mode = 'busy';
    w.timer = there ? t.rest : Infinity;
    w.v = 0;
    w.face = there ? w.yaw + this.whim.range(-1, 1) : Math.atan2(t.car.x - w.obj.x, t.car.z - w.obj.z);
    w.obj.act = Act.Use;
  }

  /** There is no car any more to come back to. */
  forget(w: Walker): void {
    const t = w.outing;
    // Whoever is in a shop or in its door comes out first, and walks on from there.
    if (t?.shop && (w.indoors || this.doorway(w))) {
      t.car = w.car = null;
      return;
    }
    // Whoever is in the air, in the water or on the ground right now finds a way home afterwards.
    if (w.outing && (w.mode === 'walk' || w.mode === 'wait' || w.mode === 'busy')) this.goHome(w);
    w.outing = null;
    if (w.mode === 'busy') w.timer = 0;
  }

  /** And back into the car. */
  mount(w: Walker, car: Obj): void {
    const o = w.obj;
    car.riders++;
    this.release(w);
    this.world.destroy(o);
  }

  /** Sends somebody who is in the picture already on an errand. They stand where they are until `send` says where to go. */
  detail(o: Obj): Walker {
    let w = this.slot();
    if (!w) this.list.push((w = new Walker()));
    o.state = State.Driven;
    this.start(w, o);
    w.speed = 1.7;
    w.sent = true;
    w.mode = 'busy';
    w.timer = Infinity;
    return w;
  }

  /** On to the next place of an errand. */
  send(w: Walker, x: number, z: number): void {
    w.mode = 'walk';
    w.timer = 0;
    w.obj.act = Act.Free;
    w.via.length = 0;
    w.tx = x;
    w.tz = z;
    w.vain = w.bend = w.lost = 0;
  }

  /** The errand is over, and they walk on like anybody else. */
  dismiss(w: Walker): void {
    w.sent = false;
    w.obj.act = Act.Free;
    w.mode = 'walk';
    w.timer = 0;
    this.goHome(w);
  }

  /** Puts what they hold down in front of them. */
  put(w: Walker): void {
    this.fling(w, 0.4, true);
    w.obj.held = 0;
  }

  /** Off the end of a platform and to the street that crosses the rails there, on the same side of them. */
  private leave(w: Walker, h: Halt): void {
    const { rng, world } = this;
    if (h.way !== 0) {
      const at = this.way(h);
      if (!at) return this.goHome(w);
      w.mode = 'walk';
      w.obj.act = Act.Free;
      [w.tx, w.tz, w.under] = at;
      w.via.length = 0;
      return;
    }
    // Both ends of the line are level crossings, or at least one of them is.
    let best: { line: Line; side: number; dir: number; s: number; x: number; z: number } | null = null;
    let score = Infinity;
    for (const n of [h.line.a, h.line.b]) {
      for (const a of world.cutter.junction(n).arms) {
        // Streets on this side of the rails, reached on the pavement that faces the platform.
        const [rx, rz] = [-h.uz * h.side, h.ux * h.side];
        if (a.dx * rx + a.dz * rz < 0.3) continue;
        const toX = h.x - n.x;
        const toZ = h.z - n.z;
        const right = -a.dz * toX + a.dx * toZ > 0 ? 1 : -1;
        const side = a.start ? right : -right;
        const s = a.start ? a.clear : a.line.length - a.clear;
        const [x, z] = ride(a.line, 1, s, side * walkAt(a.line));
        const d = Math.hypot(x - w.obj.x, z - w.obj.z) * rng.range(0.6, 1.4);
        if (d < score) {
          score = d;
          best = { line: a.line, side, dir: a.start ? 1 : -1, s, x, z };
        }
      }
    }
    if (!best) return this.goHome(w);
    this.stroll(w, best.line, best.side, best.dir, best.s);
    // First along the platform, then across to the pavement.
    const t = (best.x - h.x) * h.ux + (best.z - h.z) * h.uz;
    w.via.push(best.x, best.z, h.x + h.ux * t, h.z + h.uz * t);
  }

  /** The way out of a large station, if it is still there: the place where people disappear, and the stairs or the hall. */
  private way(h: Halt): [number, number, Obj] | null {
    const f = Math.sign(h.way);
    const x = h.x + h.ux * h.way;
    const z = h.z + h.uz * h.way;
    // Stairs stand on the platform, the hall behind its end.
    for (const d of [0, 7 * f]) {
      const [px, pz] = [x + h.ux * d, z + h.uz * d];
      // The middle of the hall is often in the next chunk.
      let found: Obj | null = null;
      for (const a of [-9, 9]) for (const b of [-9, 9]) found ??= this.world.chunkAt(px + a, pz + b)?.objs.find((o) => o && (o.arch === ARCH.stairs || o.arch === ARCH.terminus) && Math.hypot(o.x - px, o.z - pz) < 9) ?? null;
      if (!found) continue;
      if (found.arch === ARCH.stairs) return [x - h.ux * f * 1.2, z - h.uz * f * 1.2, found];
      // Straight ahead and through the door, half a metre behind the wall.
      const wall = (found.arch.d * found.sz) / 2;
      const to = Math.abs((found.x - h.x) * h.ux + (found.z - h.z) * h.uz) - wall + 0.5;
      return [h.x + h.ux * f * to, h.z + h.uz * f * to, found];
    }
    return null;
  }

  /** Somebody comes up from the street to wait for the next train. */
  arrive(h: Halt): void {
    if (this.alive > this.target * 1.3 + 10 || !h.standing) return;
    const at = this.way(h);
    const w = at && this.slot();
    if (!w) return;
    this.alive++;
    this.create(w, this.rng.chance(0.35) ? 'worker' : 'person', at[0], at[1], this.steep(h));
    w.line = h.line;
    w.side = h.side;
    w.dir = h.side;
    w.deck = h;
    w.base = this.steep(h) ? DECK : 0;
    this.join(w, h);
    if (w.halt !== h) this.leave(w, h);
  }

  /** How far a place is from a line, and how far along: distance, metres from the start, side. */
  private closest(line: Line, x: number, z: number): [number, number, number] {
    return locate(line.pts, x, z);
  }

  /** Is there no water on the straight way to a line? */
  private dry(l: Line, x: number, z: number): boolean {
    const [d, s] = this.closest(l, x, z);
    const [tx, tz] = ride(l, 1, s, 0);
    const n = Math.min(24, Math.ceil(d / 1.5));
    for (let k = 1; k < n; k++) if (this.wet(x + ((tx - x) * k) / n, z + ((tz - z) * k) / n)) return false;
    return true;
  }

  /** The road closest to a place, on this side of the water if there is one. */
  private road(x: number, z: number): Line | null {
    let best: Line | null = null;
    let d = Infinity;
    let across: Line | null = null;
    let least = Infinity;
    for (const l of this.paths(x, z)) {
      const e = away(l.pts, x, z) - l.half;
      if (e < least) {
        least = e;
        across = l;
      }
      if (e < d && this.dry(l, x, z)) {
        d = e;
        best = l;
      }
    }
    return best ?? across;
  }

  /** The streets around a crossing have been closed: whoever walks there turns to the way out, without any hurry. */
  disperse(node: Node): void {
    for (const w of this.list) {
      const { line } = w;
      // Those who stopped for something come to an end with it. Whoever stands beside their own car stays.
      const paused = w.mode === 'busy' && w.timer < Infinity;
      if (!w.active || (w.mode !== 'walk' && !paused) || !line || w.halt || w.over || w.dash || w.base > 0 || !this.closed(line)) continue;
      if (paused) w.timer = Math.min(w.timer, GOODBYE);
      const dir = line.a === node ? 1 : -1;
      if (w.dir === dir) continue;
      const { act } = w.obj;
      // Two who walk side by side go on doing so.
      this.stroll(w, line, w.side, dir, this.closest(line, w.obj.x, w.obj.z)[1], act === Act.Talk ? -0.36 : act === Act.Chat ? 0.42 : undefined);
    }
  }

  /** People climb out of a wreck and run. */
  evacuate(o: Obj, most: number): void {
    // In a convertible both can be seen in their seats, so both stay there.
    if (o.arch === ARCH.cabrio) return;
    for (let k = 0; k < most && o.riders > 1; k++) {
      const w = this.slot();
      if (!w) return;
      const a = this.rng.range(0, TAU);
      const [x, z] = [o.x + Math.cos(a) * 2, o.z + (Math.sin(a) < 0 ? -1 : 1) * 2.6];
      // On a narrow bridge they stay between the rails. From a wreck in the water they swim.
      const at = !this.wet(x, z) ? (this.place(x, z) ?? [x, z]) : !this.wet(o.x, o.z) ? [o.x, o.z] : [x, z];
      o.riders--;
      this.create(w, 'person', at[0]!, at[1]!);
      // Whatever they had with them stays inside.
      w.obj.held = 0;
      this.scare(w, 3);
    }
  }

  /** A large ship breaks. Those aboard jump into the water along the side that is further from the hole, and swim. */
  overboard(o: Obj, hole: { x: number; z: number }): void {
    const [sin, cos] = [2 * o.qw * o.qy, 1 - 2 * o.qy * o.qy];
    const beside = (hole.x - o.x) * cos - (hole.z - o.z) * sin;
    const out = (beside > 0 ? -1 : 1) * ((o.arch.w * o.sx) / 2 + 1.4);
    const most = Math.min(o.riders, JUMPERS);
    for (let k = 0; k < most; k++) {
      const by = ((k + 0.5) / most - 0.5) * o.arch.d * o.sz * 0.8;
      // At a quay one of the two sides is land, and they go ashore there.
      for (const side of [out, -out]) {
        const [x, z] = [o.x + sin * by + cos * side, o.z + cos * by - sin * side];
        const at = this.wet(x, z) ? [x, z] : this.place(x, z);
        if (!at) continue;
        const w = this.slot();
        if (!w) return;
        this.create(w, 'person', at[0]!, at[1]!);
        w.obj.held = 0;
        this.scare(w, 4);
        break;
      }
    }
    o.riders = 0;
  }

  /** Prisoners climb out around a hole of this radius and make the most of it. Returns how many. */
  escape(x: number, z: number, r: number, most: number): number {
    const from = this.rng.range(0, TAU);
    let out = 0;
    for (let k = 0; k < most; k++) {
      const w = this.slot();
      if (!w) return out;
      const a = from + (k * TAU) / most;
      const [px, pz] = [x + Math.cos(a) * (r + 1), z + Math.sin(a) * (r + 1)];
      // Not into the next wall, and not into a river beside the prison.
      const at = this.wet(px, pz) ? null : this.place(px, pz, 3);
      if (!at) continue;
      out++;
      this.create(w, 'person', at[0], at[1]);
      cast(w.obj, 'suburbs', 0, 'prisoner');
      w.speed = this.rng.range(1.6, 2);
      this.scare(w, 5);
    }
    return out;
  }

  /** Everybody within `r` metres leaves for at least `time` seconds, whoever works there too. Returns how many were asked to. */
  clear(x: number, z: number, r: number, time: number): number {
    const near = (o: Obj): boolean => Math.hypot(o.x - x, o.z - z) < r;
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) if (o && o.arch.cat === 'people' && !o.base && near(o)) this.startle(o);
    }
    let n = 0;
    for (const w of this.list) {
      if (!w.active || (w.mode !== 'walk' && w.mode !== 'flee' && w.mode !== 'stare' && w.mode !== 'gawk') || w.base > 0 || !near(w.obj)) continue;
      n++;
      this.scare(w, time * this.rng.range(0.7, 1.2));
    }
    return n;
  }

  /** The guards around there run after whoever is in stripes and in a hurry. Returns how many do. */
  chase(x: number, z: number): number {
    const gone = this.list.filter((w) => w.active && w.obj.job === JOB.prisoner && w.mode === 'flee' && Math.hypot(w.obj.x - x, w.obj.z - z) < CHASE);
    if (gone.length === 0) return 0;
    const guards = this.list.filter((w) => w.active && w.obj.job === JOB.police && w.base === 0 && (w.mode === 'flee' || w.mode === 'walk') && Math.hypot(w.obj.x - x, w.obj.z - z) < CHASE);
    for (const c of this.world.chunks.values()) {
      for (const o of c.objs) {
        if (guards.length >= GUARDS) break;
        // Up on a tower they can only watch.
        if (!o || o.arch.cat !== 'people' || o.job !== JOB.police || o.base || Math.hypot(o.x - x, o.z - z) > CHASE) continue;
        const w = this.startle(o);
        if (w) guards.push(w);
      }
    }
    if (guards.length > GUARDS) guards.length = GUARDS;
    for (const w of guards) {
      if (w.mode === 'fly') continue;
      this.scare(w, HUNT);
      const far = (q: Walker): number => Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z);
      // The closest one that nobody else is after.
      const free = gone.filter((q) => !guards.some((g) => g !== w && g.friend === q));
      w.friend = (free.length > 0 ? free : gone).reduce((a, b) => (far(b) < far(a) ? b : a));
      w.met = w.friend.n;
    }
    return guards.length;
  }

  /** After somebody, if they are still in a hurry. Once they are caught both of them stand there and get their breath back. */
  private hunt(w: Walker): Walker | null {
    const q = w.friend;
    if (!q) return null;
    if (!q.active || q.n !== w.met || (q.mode !== 'flee' && q.mode !== 'walk')) {
      w.friend = null;
      w.timer = 0;
      return null;
    }
    if (Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z) > REACHED || w.exposed || q.exposed || q.base > 0) return q;
    for (const [p, other, act] of [[w, q, Act.Point], [q, w, Act.Shock]] as const) {
      this.goHome(p);
      p.friend = null;
      p.mode = 'stare';
      p.v = 0;
      p.timer = 5;
      p.face = Math.atan2(other.obj.x - p.obj.x, other.obj.z - p.obj.z);
      p.obj.act = act;
    }
    return null;
  }

  /** Sends somebody along these places first, and then to the closest road and on. */
  lead(w: Walker, way: readonly (readonly [number, number])[]): void {
    const o = w.obj;
    const [x, z] = way[way.length - 1]!;
    const line = this.road(x, z);
    if (!line) return this.goHome(w);
    const [, s, side] = this.closest(line, x, z);
    this.stroll(w, line, side, this.rng.chance(0.5) ? 1 : -1, s);
    for (let k = way.length - 1; k >= 0; k--) w.via.push(...way[k]!);
    w.led = true;
    w.patience = WAITS;
    w.mode = 'walk';
    o.act = Act.Free;
  }

  /** Somebody comes out of a door in a wall and goes along `way`, in a hurry or not. False when the streets are full. */
  comeOut(x: number, z: number, way: readonly (readonly [number, number])[], hurry: boolean): boolean {
    if (this.alive > this.target * 1.5 + 30) return false;
    const w = this.slot();
    if (!w) return false;
    this.alive++;
    this.create(w, 'person', x, z);
    // The wall they come out of does not hold them.
    w.seat = this.world.solids.hit(x, z, BODY);
    w.pinned = true;
    if (hurry) {
      if (slow(w.obj)) w.obj.aid = AID.none;
      w.speed = this.rng.range(3.4, 4.6);
      this.screams++;
    }
    this.lead(w, way);
    return true;
  }

  /** Runs from now on, for at least some seconds. Food falls, and one in four lets go of anything else: more would feed the hole. */
  private scare(w: Walker, time = 0): void {
    const { sent } = w;
    w.sent = false;
    // Nobody is afraid of this hole. Their bus is gone, so they walk.
    if (this.r < 0) return this.walkOn(w);
    w.hug = 0;
    w.mode = 'flee';
    w.under = null;
    w.timer = time;
    w.friend = null;
    w.obj.act = Act.Flee;
    this.screams++;
    if (sent || isFood(w.obj.held) || hash01(w.obj.look, 31) < 0.25) this.fling(w, 1.5);
  }

  /** What somebody holds falls to the ground, a little further on. It stays there and can be eaten. */
  private fling(w: Walker, speed: number, careful = false): void {
    const o = w.obj;
    const key = dropOf(o.held);
    if (!key || ARCH[key].need < this.r * SPECK) return;
    // Only so many of them. The rest hold on to their things.
    const t = this.tosses.find((q) => !q.obj);
    let lying = 0;
    // What somebody has put at a door is no litter, and it never just disappears.
    for (const s of this.world.strays) if (s.held > 0 && s.arch.cat === 'street' && !this.placed.has(s.serial)) lying++;
    if (!careful && (!t || lying >= DROPPED)) return;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    const thing = this.world.spawn(ARCH[key], o.x - c * 0.28, o.z + s * 0.28, w.yaw, 1, 1, 1, o.tint, State.Still);
    thing.look = o.look;
    thing.job = o.job;
    thing.aid = o.aid;
    thing.held = o.held;
    thing.y = o.y + 0.75;
    o.held = 0;
    if (careful) this.placed.add(thing.serial);
    if (!t) {
      // Everything is in the air already: this one lies there at once.
      thing.y = o.y;
      pitched(thing, w.yaw, 0);
      this.world.abandon(thing);
      return;
    }
    t.obj = thing;
    t.arch = thing.arch;
    t.look = thing.look;
    t.vx = s * speed;
    t.vz = c * speed;
    t.vy = 1.2;
    t.yaw = w.yaw;
    t.turn = -1.4;
    this.tumble(t, 0);
    this.world.abandon(thing);
  }

  /** Things in the air, until they lie flat. */
  private tumble(t: Toss, dt: number): void {
    const o = t.obj!;
    // The hole was faster, and somebody else has this object now.
    if (o.state !== State.Still || o.arch !== t.arch || o.look !== t.look) {
      t.obj = null;
      return;
    }
    t.vy -= 9.8 * dt;
    o.x += t.vx * dt;
    o.z += t.vz * dt;
    o.y = Math.max(0, o.y + t.vy * dt);
    t.turn = o.y === 0 ? 0 : Math.min(0, t.turn + dt * 3.2);
    pitched(o, t.yaw, t.turn);
    this.world.stage.moved(o);
    if (o.y === 0) t.obj = null;
  }

  /** Somebody was in front of a vehicle moving along (dx, dz). Off to the side they go. */
  knock(w: Walker, dx: number, dz: number, v: number): void {
    const o = w.obj;
    this.unqueue(w);
    w.sent = false;
    this.fling(w, 2.5);
    w.mode = 'fly';
    o.act = Act.Fly;
    w.friend = null;
    w.exposed = false;
    w.timer = 0;
    w.fx = o.x;
    w.fz = o.z;
    let x = o.x + dx * v * 0.35;
    let z = o.z + dz * v * 0.35;
    // Always land clear of roads and rails, on the closer side, so nobody lies in the way.
    for (let tries = 0; tries < 6; tries++) {
      let worst: Line | null = null;
      let need = 0;
      for (const l of this.world.cutter.lines(x, z)) {
        const out = l.half + 1.2 - away(l.pts, x, z);
        if (out > need) {
          need = out;
          worst = l;
        }
      }
      if (!worst) break;
      const [d, s, side] = this.closest(worst, x, z);
      const [, , ux, uz] = ride(worst, 1, s, 0);
      // Later tries go along as well, out of the corner between two roads.
      const on = tries > 1 ? (dx * ux + dz * uz < 0 ? -1 : 1) * tries : 0;
      const by = side * (worst.half + 1.25 - d);
      x += -uz * by + ux * on;
      z += ux * by + uz * on;
    }
    // Nor in a wall or on a bench.
    if (this.world.solids.hit(x, z, BODY)) [x, z] = this.world.solids.free(x, z, BODY + 0.1, 7, (px, pz) => !this.world.cutter.onRoad(px, pz, 0.6)) ?? [x, z];
    // Into the water is fine for those who can swim.
    if (this.wet(x, z) && wheeled(o)) [x, z] = this.landing(x, z) ?? [o.x, o.z];
    w.tx = x;
    w.tz = z;
    w.yaw = this.layout(x, z, w.yaw);
    w.via.length = 0;
    w.speed = clamp(v, 4, 12);
    this.onKnock(o.x, o.z);
  }

  /** Which way to look so that whoever falls on the back here lies on free ground, and not across a kerb or in a wall. */
  private layout(x: number, z: number, yaw: number): number {
    const { cutter, solids } = this.world;
    for (let k = 0; k < 12; k++) {
      const a = yaw + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.55;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      if ([0.8, 1.6].every((d) => !solids.hit(x - s * d, z - c * d, BODY) && !cutter.onRoad(x - s * d, z - c * d, 0.3) && !this.wet(x - s * d, z - c * d))) return a;
    }
    return yaw;
  }

  private start(w: Walker, o: Obj, dice?: Rng): void {
    w.active = true;
    w.obj = o;
    w.rank = -1;
    w.glance = w.sure = 0;
    w.walls.length = 0;
    w.rowX = o.x;
    w.mode = 'walk';
    w.phase = (dice ?? this.rng).range(0, 6);
    w.calm = 0;
    w.via.length = 0;
    w.line = w.over = null;
    w.car = null;
    w.outing = null;
    w.indoors = false;
    w.halt = null;
    w.cross = null;
    w.deck = null;
    w.under = null;
    w.sent = false;
    w.keen = false;
    w.pinned = false;
    w.led = false;
    w.bend = w.bent = w.lost = w.vain = w.thin = w.tries = w.patience = w.alit = 0;
    w.goalX = w.goalZ = NaN;
    w.seat = null;
    w.base = 0;
    w.perch = null;
    w.dash = false;
    w.timer = 0;
    w.exposed = false;
    w.heedless = o.arch === ARCH.gazer;
    w.yaw = w.face = 2 * Math.atan2(o.qy, o.qw);
    w.v = 0;
    w.mind = (dice ?? this.whim).range(2, 20);
    w.shy = w.greet = w.tilt = w.dazed = 0;
    w.friend = null;
    w.n++;
    o.act = Act.Free;
    o.y = o.lean = 0;
    o.setYaw(w.yaw);
  }

  /** Someone who was standing around becomes a runner. */
  startle(o: Obj, must = false, calm = false): Walker | null {
    // Whoever came for an event looks at the sky, and takes nobody else's place among those who walk.
    if (o.keepsake) return null;
    // Whoever fell into the water does not run on it: they swim. On wheels nobody can, so out they go if it ends close by.
    const wet = this.wet(o.x, o.z);
    const shore = wet && wheeled(o) ? this.landing(o.x, o.z) : null;
    let w = this.slot();
    // Whoever has nowhere else to go is in the picture already, so there is room for one more.
    if (!w && must) this.list.push((w = new Walker()));
    if (!w) return null;
    this.world.detach(o);
    o.state = State.Driven;
    this.start(w, o);
    w.seat = this.world.solids.hit(o.x, o.z, BODY);
    w.speed = 1.5;
    if (!wet && calm) this.walkOn(w);
    else if (!wet) this.scare(w);
    else if (!shore) {
      this.fling(w, 1);
      this.swimming.enter(w);
    } else {
      w.mode = 'fly';
      o.act = Act.Fly;
      [w.fx, w.fz] = [o.x, o.z];
      [w.tx, w.tz] = shore;
    }
    return w;
  }

  /** Somebody important jumps out of a car just in time and runs, briefcase first. */
  bolt(x: number, z: number): void {
    const w = this.slot();
    if (!w || this.wet(x, z)) return;
    this.create(w, 'person', x, z);
    cast(w.obj, 'downtown', 0, 'smart', true);
    w.obj.held = HOLD.briefcase;
    w.speed = 1.7;
    this.scare(w);
  }

  /** Something happened there. Those who are close stop and look. */
  gape(x: number, z: number): void {
    for (const w of this.list) {
      if (!w.active || w.exposed || w.sent || w.mode !== 'walk' || w.base > 0 || this.narrow(w)) continue;
      const d = Math.hypot(w.obj.x - x, w.obj.z - z);
      if (d > 20 || d < 2 || !this.rng.chance(0.7)) continue;
      w.mode = 'stare';
      w.timer = this.rng.range(4, 10);
      w.face = Math.atan2(x - w.obj.x, z - w.obj.z);
      w.obj.act = this.whim.chance(0.35) ? Act.Point : this.whim.chance(0.4) ? Act.Shock : Act.Free;
    }
  }

  /** Something with teeth, or as large as a bus, is on the loose there. Those who are close run. */
  alarm(x: number, z: number, r: number): void {
    for (const w of this.list) if (w.active && w.mode === 'walk' && w.base === 0 && !w.exposed && Math.hypot(w.obj.x - x, w.obj.z - z) < r) this.scare(w, 3);
  }

  /** Where something large comes down. Whoever runs from there runs away from its middle. Nothing does while `r` is 0. */
  readonly pad = { x: 0, z: 0, r: 0 };

  /** Something large comes down there. Whoever is in the way gets out of it. */
  shoo(x: number, z: number, r: number): void {
    this.pad.x = x;
    this.pad.z = z;
    this.pad.r = r;
    for (const w of this.list) {
      if (!w.active || w.base > 0 || w.mode === 'flee' || (w.mode !== 'walk' && w.mode !== 'idle' && w.mode !== 'stare' && w.mode !== 'gawk' && w.mode !== 'busy')) continue;
      if (Math.hypot(w.obj.x - x, w.obj.z - z) >= r) continue;
      // Whoever was on an errand forgets it.
      w.sent = false;
      w.hug = 0;
      w.mode = 'flee';
      w.under = null;
      w.friend = null;
      w.timer = 1.5;
      w.obj.act = Act.Flee;
      this.screams++;
    }
  }

  /**
   * Calls a crowd to a point, where it dances. Each of them sets out from somewhere nobody sees and walks there, the
   * nearest ones first. `from`: may somebody set out here?
   */
  party(x: number, z: number, n: number, from: (x: number, z: number) => boolean): void {
    const dice = this.partyDice;
    for (let k = 0; k < n; k++) {
      const w = this.slot();
      if (!w) return;
      const a = dice.range(0, TAU);
      const d = Math.sqrt(dice.next()) * 7;
      if (this.wet(x + Math.cos(a) * d, z + Math.sin(a) * d)) continue;
      const to = this.place(x + Math.cos(a) * d, z + Math.sin(a) * d, 5);
      if (!to) continue;
      const at = this.setOut(to, from, dice);
      if (!at) continue;
      const o = this.world.spawn(ARCH.reveller, at[0], at[1], a, 1, 1, 1, dice.pick(CLOTHES), State.Driven);
      o.look = hash(this.world.seed, ++this.guests, 43);
      cast(o, 'oldtown', this.world.night);
      this.start(w, o, dice);
      w.speed = w.v = 1.5;
      this.send(w, to[0], to[1]);
      w.sent = true;
    }
  }

  /**
   * Somebody who sets out from a place nobody sees and walks to a spot, with something in their hand, and stands there
   * until they hear more. See protests.ts.
   */
  member(x: number, z: number, held: number, from: (x: number, z: number) => boolean, unseen = false): Walker | null {
    const dice = this.protestDice;
    const w = this.slot();
    if (!w || this.wet(x, z)) return null;
    // `unseen`: where there is no way there from out of sight, but the spot itself is out of it, they are just there.
    const at = this.setOut([x, z], from, dice) ?? (unseen && this.vacant(x, z) && this.world.hidden(x, z, 0.5, 2) && from(x, z) ? ([x, z] as [number, number]) : null);
    if (!at) return null;
    const o = this.world.spawn(ARCH.person, at[0], at[1], 0, 1, dice.range(0.92, 1.06), 1, dice.pick(CLOTHES), State.Driven);
    o.look = hash(this.world.seed, ++this.guests, 43);
    cast(o, this.world.cutter.areaAt(x, z) ?? 'suburbs', this.world.night);
    o.held = held;
    this.start(w, o, dice);
    w.speed = w.v = 1.5;
    this.send(w, x, z);
    w.sent = true;
    return w;
  }

  /** Runs, out of fright. */
  rout(w: Walker): void {
    this.scare(w, 3);
  }

  /** A place nobody sees from which one gets straight to where one wants to go. */
  private setOut(to: readonly [number, number], from: (x: number, z: number) => boolean, dice: Rng): [number, number] | null {
    for (let tries = 0; tries < 12; tries++) {
      const a = dice.range(0, TAU);
      const d = dice.range(8, 26);
      const [x, z] = [to[0] + Math.cos(a) * d, to[1] + Math.sin(a) * d];
      if (!this.vacant(x, z) || this.wet(x, z) || !this.world.hidden(x, z, 0.5, 2) || !from(x, z)) continue;
      let clear = true;
      for (let s = 1; clear && s < d; s++) {
        const [px, pz] = [x + ((to[0] - x) * s) / d, z + ((to[1] - z) * s) / d];
        clear = !this.world.solids.hit(px, pz, BODY) && !this.wet(px, pz);
      }
      if (clear) return [x, z];
    }
    return null;
  }

  prefill(env: PeopleEnv): void {
    for (let k = 0; k < this.target * 5 && this.count < this.target; k++) this.spawn(env, 0.08);
  }

  update(dt: number, env: PeopleEnv): void {
    let alive = 0;
    this.r = env.r;
    for (const t of this.tosses) if (t.obj) this.tumble(t, dt);
    this.exposed.length = 0;
    this.lineUp();
    if (this.rover?.obj) cover(this.rover.obj, this.crawler);
    for (const w of this.list) {
      // Whoever is in a shop is still one of the city.
      if (w.indoors) {
        if (this.within(w, dt, env)) alive++;
        continue;
      }
      if (!w.active) continue;
      const o = w.obj;
      const dx = o.x - env.x;
      const dz = o.z - env.z;
      const d = Math.hypot(dx, dz);
      if (d > env.range * 1.15 + 8 && !(w.car && (w.mode === 'busy' || w.outing)) && this.world.hidden(o.x, o.z, 0.5, 2)) {
        w.culled = w.n;
        this.release(w);
        this.world.destroy(o);
        continue;
      }
      this.step(w, dt, env, dx, dz, d);
      // Also whoever has just gone into one.
      if (w.indoors) alive++;
      if (!w.active) continue;
      if (w.base === 0 && !w.deck && !w.under && !GOING.has(w.mode) && w.mode !== 'queue') this.flinch(w, dt);
      alive++;
      w.exposed = w.mode !== 'fly' && w.mode !== 'down' && w.mode !== 'queue' && this.world.cutter.onRoad(o.x, o.z);
      if (w.exposed) this.exposed.push(w);
      else if (w.mode === 'walk' && w.base === 0 && !w.over && !w.dash) this.part(w, dt);
    }
    this.jostle(dt);
    for (let tries = 0; tries < 5 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
    this.alive = alive;
  }

  /** Steps aside for somebody close ahead. Only ever sideways and on the pavement, so nobody gets stuck. */
  private part(w: Walker, dt: number): void {
    const o = w.obj;
    const { line } = w;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    const { row } = this;
    for (let k = this.west(w, 2.7); k < row.length; k++) {
      const q = row[k]!;
      if (q.rowX > w.rowX + 2.7 + SINCE) break;
      if (q === w || !q.active || q.mode === 'fly') continue;
      const dx = q.obj.x - o.x;
      const dz = q.obj.z - o.z;
      if (dx > 2.7 || dx < -2.7 || dz > 2.7 || dz < -2.7) continue;
      const ahead = dx * s + dz * c;
      const right = dz * s - dx * c;
      if (w.greet <= 0 && o.act === Act.Free && ahead > 0.8 && q.mode === 'walk' && this.whim.chance(dt * 0.12)) w.greet = 1.3;
      if (ahead < -0.3 || ahead > 1.1 + w.v * 0.5 || right > 0.62 || right < -0.62) continue;
      // Away from the other, to the right when in doubt.
      const by = (right > 0.05 ? -0.75 : 0.75) * dt;
      const x = o.x - c * by;
      const z = o.z + s * by;
      if (line) {
        const out = away(line.pts, x, z) - line.half;
        if (out < 0.3 || out > (line.kind === 'lane' ? 1.4 : WALK - 0.2)) continue;
      }
      if (this.kept(w, x, z) || this.wet(x, z) || this.world.solids.hit(x, z, BODY)) continue;
      o.x = x;
      o.z = z;
    }
  }

  /** Something to do for a moment, for somebody on a pavement. */
  private idea(w: Walker, d: number, fear: number): void {
    const { whim } = this;
    const o = w.obj;
    w.mind = whim.range(7, 24);
    if ((w.led && w.via.length > 0) || w.exposed || w.halt || w.over || w.dash || w.base > 0 || !w.line || o.act !== Act.Free || d < fear + 6 || o.job === JOB.sport || w.line.kind === 'lane' || this.narrow(w)) return;
    // Nobody hangs about where the street is closed.
    if (this.closed(w.line)) return;
    const s = Math.sin(w.yaw);
    const c = Math.cos(w.yaw);
    // From the road to the houses.
    const out = w.side * w.dir;
    const wall = Math.atan2(-c * out, s * out);
    const stop = (act: Act, time: number, face: number): void => {
      w.mode = 'busy';
      w.timer = time;
      w.face = face;
      w.v = 0;
      o.act = act;
    };
    if (o.job === JOB.cleaner && o.held > 0) return stop(Act.Sweep, whim.range(9, 18), wall + whim.range(-0.6, 0.6));
    if (o.held === HOLD.parcel) return stop(Act.Use, 3, wall);
    for (const q of this.list) {
      if (q === w || !q.active || q.mode !== 'walk' || q.sent || (q.led && q.via.length > 0) || q.exposed || q.halt || q.over || q.dash || q.outing || q.base > 0 || q.obj.act !== Act.Free || q.obj.job === JOB.sport || this.world.cutter.ridden(q.obj.x, q.obj.z, 0.2) || (q.line && this.closed(q.line))) continue;
      const dx = q.obj.x - o.x;
      const dz = q.obj.z - o.z;
      const near = Math.hypot(dx, dz);
      if (near > 3 || near < 0.6 || !whim.chance(0.75)) continue;
      const time = whim.range(6, 15);
      stop(Act.Talk, time, Math.atan2(dx, dz));
      q.mode = 'busy';
      q.timer = time + 0.5;
      q.face = Math.atan2(-dx, -dz);
      q.v = 0;
      q.obj.act = Act.Chat;
      return;
    }
    if (o.held > 0 && whim.chance(0.55)) return stop(Act.Use, whim.range(4, 10), w.yaw + whim.range(-0.5, 0.5));
    const area = this.world.cutter.areaAt(o.x + Math.sin(wall) * 4, o.z + Math.cos(wall) * 4);
    if (area && LINGER.has(area) && whim.chance(0.6)) stop(Act.Use, whim.range(3, 8), wall);
  }

  /** Something is wrong over there. What people do about it depends on who they are. */
  private gawk(w: Walker, time: number, dx: number, dz: number): void {
    const { whim } = this;
    const o = w.obj;
    w.shy = time + whim.range(9, 20);
    const roll = whim.next();
    // Some just turn their heads.
    if (roll < 0.3) return;
    w.mode = 'gawk';
    w.timer = whim.range(1.3, 3.4);
    w.face = Math.atan2(-dx, -dz);
    w.v = 0;
    w.greet = 0;
    const phone = o.held === HOLD.phone || o.held === HOLD.film || o.held === HOLD.camera || o.held === HOLD.call;
    o.act = slow(o) && o.aid !== AID.wheelchair ? Act.Free : phone && roll < 0.75 ? Act.Film : roll < 0.55 ? Act.Point : roll < 0.75 ? Act.Shock : Act.Back;
  }

  /** Is there nothing but pavement and grass between two places? */
  private safe(x: number, z: number, tx: number, tz: number): boolean {
    for (let k = 1; k <= 5; k++) if (this.world.cutter.onRoad(x + ((tx - x) * k) / 5, z + ((tz - z) * k) / 5, 0.2)) return false;
    return true;
  }

  /** Can somebody walk straight from one place to another? The last metre is where the other one lies. */
  private open(x: number, z: number, tx: number, tz: number, d: number): boolean {
    for (let s = 0.4; s < d - 0.9; s += 0.4) {
      const [px, pz] = [x + ((tx - x) * s) / d, z + ((tz - z) * s) / d];
      if (this.world.solids.hit(px, pz, BODY) || this.wet(px, pz)) return false;
    }
    return true;
  }

  /** Would somebody here stand on open water? */
  private wet(x: number, z: number): boolean {
    const { land } = this.world;
    return land.ground(x, z) < land.tide(x, z) && !land.deck(x, z) && !this.world.frozen(x, z);
  }

  /** Water all around, and perhaps the hole behind. They stand and stare, and jump when there is no other way. */
  private cornered(w: Walker, dx: number, dz: number): void {
    const o = w.obj;
    w.v = 0;
    if (w.mode === 'flee' || w.mode === 'trip') {
      if (w.base === 0 && !slow(o) && Math.hypot(dx, dz) < this.r + LAST * (1 + hash01(o.look, 58)) && this.swimming.leap(w, dx, dz)) return this.fling(w, 1.5);
      w.mode = 'flee';
      o.act = Act.Shock;
      w.yaw = Math.atan2(-dx, -dz);
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      return;
    }
    if (w.outing) {
      // Their car waits for them: as far as this will do, and on the way back they wait until there is room.
      // Nobody goes into a shop from halfway there, so there they wait as well.
      if (w.outing.leg === 'out' && !w.outing.shop) {
        w.outing.points = [...passed(w.outing.points, w.via), o.x, o.z];
        this.arrived(w, w.outing);
      }
      return;
    }
    if (w.patience > 0 && w.via.length > 0) {
      // Only the others who leave the field stand all around. There is no other way out of its fence, so they wait and go on.
      w.patience--;
      w.mode = 'stare';
      w.timer = this.whim.range(1, 2);
      w.face = w.yaw;
      return;
    }
    // A way that ends in the water is no way. After a moment they look for another one.
    this.goHome(w);
    w.mode = 'stare';
    // Without a dry way to any road there is no hurry: they look at the view.
    const line = this.road(o.x, o.z);
    w.timer = line && !this.dry(line, o.x, o.z) ? this.whim.range(20, 45) : this.whim.range(2, 5);
    w.face = w.yaw;
  }

  /** The closest dry place that is on no road, or null. */
  private landing(x: number, z: number): [number, number] | null {
    for (let d = 1; d < 14; d += 1) {
      for (let k = 0; k < 16; k++) {
        const [px, pz] = [x + Math.sin(k * 0.3927) * d, z + Math.cos(k * 0.3927) * d];
        if (!this.wet(px, pz) && !this.world.cutter.onRoad(px, pz, 0.6)) return [px, pz];
      }
    }
    return null;
  }

  private readonly close: Box[] = [];
  /** Was it a wall that turned the last one who was sent through `ashore`, and not the water or somebody else? */
  private walled = false;

  /** What is in the way of somebody on foot. On a platform and at the door of a ride there is nothing. */
  private around(w: Walker, runs: boolean, dt: number): readonly Box[] {
    if (w.base > 0 || w.deck || w.under || w.mode === 'board' || (w.mode === 'walk' && this.doorway(w))) return NOBODY;
    const { x, z } = w.obj;
    const { walls } = w;
    if ((w.glance -= dt) < 0 || Math.abs(x - w.wallX) + Math.abs(z - w.wallZ) > STRIDE) {
      walls.length = 0;
      for (const t of this.world.solids.at(x, z)) if (sunk(t, x, z, REACH + STRIDE) > 0) walls.push(t);
      w.wallX = x;
      w.wallZ = z;
      w.glance = GLANCE;
    }
    const { close, crawler } = this;
    const rover = this.rover?.active && sunk(crawler, x, z, REACH) > 0;
    close.length = 0;
    // Cyclists who wait, in front of a crossing or at a light. Those who ride look out for people themselves.
    for (const c of this.cycles) {
      if (!c.active || c.v > 0.5) continue;
      const { box } = c;
      if (box.x - x < 2 && x - box.x < 2 && box.z - z < 2 && z - box.z < 2 && sunk(box, x, z, REACH) > 0) close.push(box);
    }
    // Cars stand on the pavement as well: a lorry at a yard, or whoever had an accident. The moving ones look out for
    // people themselves, and those who get on and off a bus walk right up to it. In a car park they are all around.
    const pace = runs || w.exposed || w.outing !== null ? 1.5 : 0.3;
    for (const c of this.cars) {
      if (!c.active || c.v >= pace || ((c.dwell ?? -1) >= 0 && pace < 1)) continue;
      const { box, tow } = c;
      if (box.x - x < LORRY && x - box.x < LORRY && box.z - z < LORRY && z - box.z < LORRY && sunk(box, x, z, REACH) > 0) close.push(box);
      if (tow && sunk(tow.box, x, z, REACH) > 0) close.push(tow.box);
    }
    if (!rover && close.length === 0) return walls;
    for (const t of walls) close.push(t);
    if (rover) close.push(crawler);
    return close;
  }

  /** Everybody from west to east, so that whoever looks for others close by need not look at all of them. */
  private readonly row: Walker[] = [];

  /** Puts the row in order. It hardly changes from one step to the next. */
  private lineUp(): void {
    const { row } = this;
    let n = 0;
    for (const w of row) if (w.active) row[n++] = w;
    row.length = n;
    for (const w of row) w.rank = -2;
    for (const w of this.list) if (w.active && w.rank !== -2) row.push(w);
    for (let i = 0; i < row.length; i++) {
      const w = row[i]!;
      w.rowX = w.obj.x;
      let k = i;
      for (; k > 0 && row[k - 1]!.rowX > w.rowX; k--) {
        row[k] = row[k - 1]!;
        row[k]!.rank = k;
      }
      row[k] = w;
      w.rank = k;
    }
  }

  /** The first place in the row that can be within `d` metres of somebody. */
  private west(w: Walker, d: number): number {
    const { row } = this;
    // Somebody who has only just appeared has no place in it yet.
    let k = row[w.rank] === w ? w.rank : row.length;
    while (k > 0 && row[k - 1]!.rowX > w.rowX - d - SINCE) k--;
    return k;
  }

  /** Places close to a walker where somebody stands or lies who is not going anywhere, as x and z in turn. */
  private readonly near: number[] = [];

  private bystanders(w: Walker): readonly number[] {
    const { near, row } = this;
    near.length = 0;
    if (w.mode === 'board' || w.base !== 0) return near;
    const { x, z } = w.obj;
    const add = (qx: number, qz: number): void => {
      const [dx, dz] = [qx - x, qz - z];
      // Whoever is this close already is pushed apart instead.
      if (dx < 1.4 && dx > -1.4 && dz < 1.4 && dz > -1.4 && dx * dx + dz * dz > ELBOW * ELBOW) near.push(qx, qz);
    };
    for (let k = this.west(w, 2.7); k < row.length; k++) {
      const q = row[k]!;
      if (q.rowX > w.rowX + 2.7 + SINCE) break;
      if (q === w || !q.active || q.base > 0 || GOING.has(q.mode)) continue;
      if (q.mode !== 'down') {
        add(q.obj.x, q.obj.z);
        continue;
      }
      const [s, c] = [Math.sin(q.yaw), Math.cos(q.yaw)];
      add(q.obj.x - s * 0.4, q.obj.z - c * 0.4);
      add(q.obj.x - s * 1.3, q.obj.z - c * 1.3);
    }
    return near;
  }

  /**
   * Turns `vx` and `vz` along the shore when they lead into the water, and around whatever stands in the
   * way. Nowhere to go: no speed at all.
   */
  private ashore(w: Walker, vx: number, vz: number, runs: boolean, dt: number): [number, number] {
    const o = w.obj;
    const v = Math.hypot(vx, vz);
    if (v < 1e-6) return [vx, vz];
    const a = Math.atan2(vx, vz);
    if ((w.sure -= dt) > 0 && !runs && Math.abs(a - w.sureAt) < 0.06) return [vx, vz];
    w.sure = 0;
    const walls = this.around(w, runs, dt);
    const near = this.bystanders(w);
    // Off the bench already, or has the table gone?
    if (w.seat && (sunk(w.seat, o.x, o.z, BODY) <= 0 || !walls.includes(w.seat))) w.seat = null;
    // Whoever is inside something already gets out of it first, and is not held by it.
    const room = w.thin > 0 ? SLIM : BODY;
    for (const t of walls) if (t !== w.seat && sunk(t, o.x, o.z, room - 0.03) > 0) this.shake(o, t, dt);
    let what: Box | null = null;
    const clear = (b: number): boolean => {
      const s = Math.sin(b);
      const c = Math.cos(b);
      for (const t of walls) {
        if (w.pinned && t === w.seat) continue;
        // Out of it is always fine, further into it never.
        const now = Math.max(0, sunk(t, o.x, o.z, room));
        for (const d of AHEAD) if (sunk(t, o.x + s * d, o.z + c * d, room) > now) return ((what = t), false);
      }
      for (let k = 0; k < near.length; k += 2) {
        const [dx, dz] = [near[k]! - o.x, near[k + 1]! - o.z];
        const on = dx * s + dz * c;
        const by = dx * c - dz * s;
        if (on > 0 && by < ELBOW && by > -ELBOW) return false;
      }
      return true;
    };
    const dry = (b: number): boolean => {
      for (const d of SHORE) if (this.wet(o.x + Math.sin(b) * d, o.z + Math.cos(b) * d)) return false;
      return true;
    };
    if (dry(a) && ((walls.length === 0 && near.length === 0) || clear(a))) {
      if ((w.bent -= dt) < 0) w.bend = w.lost = 0;
      if (w.bend === 0) {
        w.sure = SURE;
        w.sureAt = a;
      }
      return [vx, vz];
    }
    this.walled = what !== null;
    if (w.seat && !w.pinned) {
      // Up from the bench with a step back, and then round the table. Between two of them by any way.
      const b = backwards(w.seat, o);
      if (dry(b) && clear(b)) return [Math.sin(b) * v, Math.cos(b) * v];
      w.pinned = true;
      if (dry(a) && clear(a)) return [vx, vz];
    }
    // Nobody steps onto the road to get round a bin, as long as there is another way.
    const pavement = !runs && !w.exposed && !w.over && !w.dash;
    const fine = (b: number, kerb: boolean): boolean => clear(b) && dry(b) && !(kerb && this.kept(w, o.x + Math.sin(b) * 0.75, o.z + Math.cos(b) * 0.75));
    if (w.bend === 0) {
      // Everybody has a side they try first. Along a wall it is the one where the wall ends sooner.
      w.bend = hash01(o.look, 57) < 0.5 ? -1 : 1;
      const t = what as Box | null;
      if (t) {
        const by = (t.x - o.x) * Math.cos(a) - (t.z - o.z) * Math.sin(a);
        if (Math.abs(by) > 0.1) w.bend = by > 0 ? -1 : 1;
      } else if (runs) {
        // Whoever runs along the water already goes on that way, also where the other way is a little shorter.
        const on = Math.sin(2 * Math.atan2(o.qy, o.qw) - a);
        if (Math.abs(on) > 0.1) w.bend = Math.sign(on);
      }
    }
    w.bent = 0.5;
    if ((w.lost += dt) > PATIENCE) {
      w.lost = 0;
      w.bend = -w.bend;
    }
    // In a fright one climbs over what is small: a bin bag, or a trolley.
    const climb = (most: number): [number, number] | null => {
      const large = walls.filter((t) => t.hw > LOW || t.hd > LOW);
      for (let k = 0; large.length < walls.length && k <= most; k++) {
        const b = a + (k % 2 === 0 ? k : -k - 1) * 0.15;
        const [x, z] = [o.x + Math.sin(b) * AHEAD[1], o.z + Math.cos(b) * AHEAD[1]];
        if (dry(b) && large.every((t) => sunk(t, x, z, BODY) <= Math.max(0, sunk(t, o.x, o.z, BODY)))) return [Math.sin(b) * v, Math.cos(b) * v];
      }
      return null;
    };
    for (const kerb of pavement ? [true, false] : [false]) {
      for (const side of [w.bend, -w.bend]) {
        for (let k = 1; k <= 7; k++) {
          const b = a + side * k * 0.3;
          if (!fine(b, kerb)) continue;
          // Rather over something small than back to the hole, and then here again.
          const over = runs && k >= 5 ? climb(8) : null;
          if (over) return over;
          w.bend = side;
          return [Math.sin(b) * v, Math.cos(b) * v];
        }
      }
    }
    if (runs) {
      const over = climb(14);
      if (over) return over;
      const fits = (b: number): boolean => {
        const [x, z] = [o.x + Math.sin(b) * AHEAD[0], o.z + Math.cos(b) * AHEAD[0]];
        for (const t of walls) if (t !== w.seat && sunk(t, x, z, SLIM) > Math.max(0, sunk(t, o.x, o.z, SLIM))) return false;
        return dry(b);
      };
      for (let k = 0; k < 15; k++) {
        const b = a + w.bend * (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3;
        if (fits(b)) return [Math.sin(b) * v, Math.cos(b) * v];
      }
    }
    return [0, 0];
  }

  /** Is it dry all the way? A step past the corner of a bridge is enough to say no. */
  private ashoreTo(x: number, z: number, tx: number, tz: number, d: number): boolean {
    const n = Math.ceil(d / 0.1);
    for (let k = 0; k <= n; k++) if (this.wet(x + ((tx - x) * k) / n, z + ((tz - z) * k) / n)) return false;
    return true;
  }

  /**
   * Whoever does not get any closer to where they want to go squeezes through first, and then goes somewhere else.
   * Returns true when they stop.
   */
  private resigned(w: Walker, gx: number, gz: number, g: number, dt: number): boolean {
    if (w.mode !== 'walk' || w.base > 0) return false;
    const o = w.obj;
    const x = o.x + gx;
    const z = o.z + gz;
    if (Math.abs(x - w.goalX) + Math.abs(z - w.goalZ) < 0.1 && g > w.best - 0.4) {
      w.vain += dt;
      w.thin -= dt;
      if (w.vain > SQUEEZE && w.bend !== 0) w.thin = THIN;
      // Whoever has found out that there is no way does not try for long any more.
      // Whoever is on an errand is told when it has been enough. A guest on the way to a party is on none: they go elsewhere.
      if (w.sent && (o.arch !== ARCH.reveller || w.vain <= SQUEEZE)) return false;
      if (w.vain <= (w.tries < TRIES && !w.outing ? VAIN : SQUEEZE)) return false;
      w.sent = false;
      return this.resign(w);
    }
    // Another aim, or closer to this one. A new aim does not count as long as they are still around here.
    w.goalX = x;
    w.goalZ = z;
    w.best = g;
    w.vain = 0;
    return false;
  }

  /** A step back and round whatever stands between somebody and their next point, on the side where there is room. */
  private sidestep(w: Walker): void {
    const { x, z } = w.obj;
    const { via } = w;
    const n = via.length;
    const [gx, gz] = [(n ? via[n - 2]! : w.tx) - x, (n ? via[n - 1]! : w.tz) - z];
    const g = Math.hypot(gx, gz);
    if (g < 0.5) return;
    const [ux, uz] = [gx / g, gz / g];
    const free = (ax: number, az: number, bx: number, bz: number): boolean => {
      const k = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
      for (let i = 1; i <= k; i++) {
        const [px, pz] = [ax + ((bx - ax) * i) / k, az + ((bz - az) * i) / k];
        if (this.world.solids.hit(px, pz, SLIM) || this.wet(px, pz) || (!w.exposed && this.world.cutter.onRoad(px, pz))) return false;
      }
      return true;
    };
    const far = Math.min(PASSED, g);
    for (const off of [0.6, 1, 1.4, 1.9]) {
      for (const side of [1, -1]) {
        const [sx, sz] = [uz * side * off, -ux * side * off];
        const [ax, az] = [x - ux * 0.5 + sx, z - uz * 0.5 + sz];
        const [bx, bz] = [x + ux * far + sx, z + uz * far + sz];
        if (!free(x, z, ax, az) || !free(ax, az, bx, bz)) continue;
        via.push(bx, bz, ax, az);
        return;
      }
    }
  }

  /** Another aim. Whoever is walled in stands and looks around, and is taken away once nobody sees it. */
  private resign(w: Walker): boolean {
    const o = w.obj;
    w.vain = 0;
    w.goalX = NaN;
    if (Math.hypot(o.x - w.hereX, o.z - w.hereZ) > AROUND) w.tries = 0;
    if (w.tries++ === 0) {
      w.hereX = o.x;
      w.hereZ = o.z;
    }
    if (w.halt) {
      this.walkOn(w);
      return false;
    }
    // Somebody else drives in or out right there. The way back to the car is still the only one.
    if (w.outing && w.tries < KEEN) {
      w.thin = THIN;
      this.sidestep(w);
      return false;
    }
    const { line } = w;
    if (w.tries < TRIES) {
      // Back where they came from. Whoever has left the pavement looks for it again.
      const beside = line && !w.over && !w.dash && !w.exposed && !w.under;
      if (beside && w.tries === 1) this.stroll(w, line, w.side, this.outward(line, -w.dir), this.closest(line, o.x, o.z)[1]);
      else this.goHome(w);
      return false;
    }
    if (this.world.hidden(o.x, o.z, 0.5, 2)) {
      this.release(w);
      this.world.destroy(o);
      return true;
    }
    this.goHome(w);
    // Nobody looks around in the middle of the road.
    if (w.exposed) return false;
    w.mode = 'stare';
    w.v = 0;
    w.face = w.yaw + this.whim.range(-1.5, 1.5);
    w.timer = this.whim.range(6, 14);
    return true;
  }

  /** For those who do not go anywhere: what has been thrown at them makes them run, or slides off them. */
  private flinch(w: Walker, dt: number): void {
    if ((w.glance -= dt) > 0) return;
    const { obj } = w;
    const wall = this.world.solids.hit(obj.x, obj.z, BODY - 0.05);
    if (!wall) {
      w.glance = GLANCE;
      return;
    }
    if (w.mode !== 'down' && w.mode !== 'fallen') return this.scare(w, 2);
    this.shake(obj, wall, dt);
    this.world.stage.moved(obj);
  }

  /** Pushes somebody out of a wall by the shortest way, a little in every step. */
  private shake(o: Obj, t: Box, dt: number): void {
    const f = (o.x - t.x) * t.fx + (o.z - t.z) * t.fz;
    const s = (o.x - t.x) * t.fz - (o.z - t.z) * t.fx;
    const front = t.hd + BODY - Math.abs(f);
    const side = t.hw + BODY - Math.abs(s);
    const by = Math.min(Math.min(front, side), 2.4 * dt);
    const [ux, uz] = front < side ? [t.fx * Math.sign(f || 1), t.fz * Math.sign(f || 1)] : [t.fz * Math.sign(s || 1), -t.fx * Math.sign(s || 1)];
    if (this.wet(o.x + ux * by, o.z + uz * by)) return;
    o.x += ux * by;
    o.z += uz * by;
  }

  /** Points on the ground that somebody takes up: one for whoever stands, three for whoever lies there. */
  private readonly spots: { x: number; z: number; w: Walker; stays: boolean }[] = [];

  /** Steps apart: whoever has come too close to somebody else is pushed aside, gently and never onto a road. */
  private jostle(dt: number): void {
    const { spots } = this;
    let n = 0;
    const add = (w: Walker, x: number, z: number, stays: boolean): void => {
      const s = (spots[n++] ??= { x, z, w, stays });
      s.x = x;
      s.z = z;
      s.w = w;
      s.stays = stays;
    };
    for (const w of this.row) {
      if (!w.active || w.mode === 'fly' || w.under) continue;
      const { x, z } = w.obj;
      if (w.mode === 'down') for (const d of [0.1, 0.8, 1.5]) add(w, x - Math.sin(w.yaw) * d, z - Math.cos(w.yaw) * d, true);
      else add(w, x, z, w.mode === 'queue' || w.mode === 'fallen' || w.mode === 'busy');
    }
    // From west to east, so that everybody only looks at the next few.
    for (let i = 1; i < n; i++) {
      const p = spots[i]!;
      let k = i;
      for (; k > 0 && spots[k - 1]!.x > p.x; k--) spots[k] = spots[k - 1]!;
      spots[k] = p;
    }
    const by = NUDGE * dt;
    for (let i = 0; i < n; i++) {
      const p = spots[i]!;
      for (let k = i + 1; k < n; k++) {
        const q = spots[k]!;
        const dx = q.x - p.x;
        // They have been pushed a little since they were put in order.
        if (dx > ELBOW + 0.2) break;
        if (dx > ELBOW || dx < -ELBOW) continue;
        const dz = q.z - p.z;
        const dd = dx * dx + dz * dz;
        if (dd > ELBOW * ELBOW || p.w === q.w || (p.stays && q.stays) || Math.abs(p.w.base - q.w.base) > 0.4) continue;
        const d = Math.sqrt(dd);
        // Right on top of each other: any direction will do.
        const [ux, uz] = d > 0.02 ? [dx / d, dz / d] : [Math.sin(p.w.obj.look), Math.cos(p.w.obj.look)];
        const far = Math.min(by, ELBOW - d);
        if (!p.stays) this.yield(p, -ux * far, -uz * far);
        if (!q.stays) this.yield(q, ux * far, uz * far);
      }
    }
  }

  private yield(s: { x: number; z: number; w: Walker }, dx: number, dz: number): void {
    const { w } = s;
    // Straight away from the other one, or else a little to the side.
    for (const turn of ASIDE) {
      const [c, n] = [Math.cos(turn), Math.sin(turn)];
      const x = s.x + dx * c - dz * n;
      const z = s.z + dx * n + dz * c;
      if (this.wet(x, z) || (!w.exposed && this.kept(w, x, z)) || (w.base === 0 && !w.deck && this.world.solids.hit(x, z, BODY - 0.04))) continue;
      s.x = w.obj.x = x;
      s.z = w.obj.z = z;
      this.world.stage.moved(w.obj);
      return;
    }
  }

  /** Somebody close by may come and help. */
  private beg(w: Walker): void {
    if (!this.whim.chance(0.55)) return;
    for (const q of this.list) {
      if (q === w || !q.active || q.mode !== 'walk' || q.sent || (q.led && q.via.length > 0) || q.exposed || q.halt || q.over || q.dash || q.outing || q.base > 0 || !helps(q.obj) || q.obj.act !== Act.Free) continue;
      const d = Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z);
      if (d > 11 || !this.safe(q.obj.x, q.obj.z, w.obj.x, w.obj.z) || !this.open(q.obj.x, q.obj.z, w.obj.x, w.obj.z, d) || !this.ashoreTo(q.obj.x, q.obj.z, w.obj.x, w.obj.z, d)) continue;
      q.mode = 'help';
      q.timer = 9;
      q.friend = w;
      q.met = w.n;
      return;
    }
  }

  /** On the way to somebody on the ground, then a hand to pull. */
  private assist(w: Walker, dt: number): void {
    const o = w.obj;
    const q = w.friend;
    w.timer -= dt;
    const dx = q ? q.obj.x - o.x : 0;
    const dz = q ? q.obj.z - o.z : 0;
    const d = Math.hypot(dx, dz) || 1;
    // The way looked dry, but they may cut a corner of it, or the other one has slid on since.
    if (!q || !q.active || q.n !== w.met || (q.mode !== 'fallen' && q.mode !== 'down') || w.timer < 0 || w.exposed || BRINK.some((by) => this.wet(o.x + (dx / d) * by, o.z + (dz / d) * by))) {
      w.friend = null;
      w.mode = 'walk';
      o.act = Act.Free;
      // The old way may lead through a house from here.
      this.goHome(w);
      return;
    }
    w.face = Math.atan2(dx, dz);
    // The feet of whoever comes on wheels are ahead of them.
    if (d > (o.aid === AID.wheelchair ? 1.25 : 0.95)) {
      w.v += (2 - w.v) * damp(6, dt);
      o.x += (dx / d) * w.v * dt;
      o.z += (dz / d) * w.v * dt;
      w.yaw += turnTo(w.yaw, w.face) * damp(9, dt);
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      return;
    }
    o.act = Act.Help;
    w.v = 0;
    this.look(w, dt);
    if (q.mode === 'down') q.timer = Math.min(q.timer, 0.5);
    else q.dazed = Math.min(q.dazed, Math.max(0, q.timer - FALL) + 0.4);
  }

  /** Falls on the behind, sits there for a moment and gets up again. True as long as that lasts. */
  private sprawl(w: Walker, dt: number, close: boolean): boolean {
    const o = w.obj;
    const from = w.timer;
    w.timer += dt;
    if (w.tilt > 0) {
      // From flat on the back to sitting.
      w.tilt = Math.max(0, w.tilt - dt / 0.45);
      o.y = 0.2 * w.tilt;
      o.lean = w.tilt;
      pitched(o, w.yaw, (-Math.PI / 2) * w.tilt);
      this.world.stage.moved(o);
    } else if (close) return false;
    if (from < FALL && w.timer >= FALL) this.beg(w);
    o.act = w.timer < FALL ? Act.Fall : w.timer < FALL + w.dazed ? Act.Floor : Act.Rise;
    if (w.timer < FALL + w.dazed + RISE) return true;
    w.mode = 'walk';
    o.act = Act.Free;
    w.v = 0;
    this.goHome(w);
    return true;
  }

  /** Hands the pavement walk along a street a purpose: a ride, or a short cut across the road. */
  private errand(w: Walker): void {
    const { rng } = this;
    const { line, side, dir } = w;
    if (!line) return;
    const halt = this.at(line, side);
    if (halt?.standing && rng.chance(0.4)) return this.join(w, halt);
    if (this.toTrain(w)) return;
    if (!w.heedless || line.length < 34 || !rng.chance(0.6)) return;
    // Straight across, somewhere in the middle of the block, without looking up.
    const [, s] = this.closest(line, w.obj.x, w.obj.z);
    const t = line.length * rng.range(0.35, 0.65);
    if ((t - s) * dir < 3 || this.world.cutter.bays(line).some((b) => Math.abs(t - b.s) < Math.max(ISLE + SWING, reachOf(b)))) return;
    this.stroll(w, line, -side, dir, t);
    const [x, z] = this.beside(line, -side, t);
    const [ax, az] = this.beside(line, side, t);
    const n = Math.max(1, Math.ceil(Math.abs(t - s) / pace(this.world.cutter.bays(line))));
    w.via.push(x, z, ax, az);
    for (let k = n - 1; k > 0; k--) {
      const [bx, bz] = this.beside(line, side, s + ((t - s) * k) / n);
      w.via.push(bx, bz);
    }
    w.dash = true;
  }

  /** The bus or tram stop on this side of a street. */
  private at(line: Line, side: number): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind !== 'rail' &&h.line === line && h.side === side) return h;
    return null;
  }

  /** Platforms are reached from the street that crosses the rails, on their own side. */
  private toTrain(w: Walker): boolean {
    const { rng } = this;
    const o = w.obj;
    for (const c of this.world.chunks.values()) {
      for (const h of c.halts) {
        if (h.kind !== 'rail' || !h.standing || h.way !== 0) continue;
        const rx = -h.uz * h.side;
        const rz = h.ux * h.side;
        const dx = o.x - h.x;
        const dz = o.z - h.z;
        const beside = dx * rx + dz * rz;
        const along = dx * h.ux + dz * h.uz;
        if (beside < -1.5 || beside > 14 || Math.abs(along) > 46 || !rng.chance(0.6)) continue;
        this.join(w, h);
        if (w.halt !== h) return false;
        w.deck = h;
        // To the line of the platform first, then up its end.
        const end = Math.sign(along) * Math.max(17, Math.abs(along));
        w.via.push(h.x + h.ux * end, h.z + h.uz * end);
        return true;
      }
    }
    return false;
  }

  private join(w: Walker, h: Halt): void {
    const place = h.claim(this.rng.int(h.places));
    if (place < 0) return;
    w.halt = w.perch = h;
    w.place = place;
    w.tx = this.placeX(h, place);
    w.tz = this.placeZ(h, place);
    w.via.length = 0;
    if (h.kind === 'rail' || !w.line) return;
    // Along the pavement to the stop.
    const [, s] = this.closest(w.line, w.obj.x, w.obj.z);
    let [, t] = this.closest(w.line, w.tx, w.tz);
    if (h.bay?.island) {
      // Over the cycle path at the crossing, and from there along the island.
      w.cross = h.bay;
      t = crossAt(h.bay);
      w.via.push(...this.over(w.line, h.bay, false), ...this.over(w.line, h.bay, true));
    }
    if (h.flat) {
      // Onto a platform by its nearer ramp, and along it to the place: behind it stand its benches.
      const [, middle] = this.closest(w.line, h.x, h.z);
      const end = s < middle ? -1 : 1;
      const far = h.flat + RAMP + 0.4;
      w.via.push(h.x + h.ux * far * end, h.z + h.uz * far * end);
      t = middle + far * end;
      w.via.push(...this.beside(w.line, w.side, t));
    }
    const n = Math.max(1, Math.ceil(Math.abs(t - s) / pace(this.world.cutter.bays(w.line))));
    for (let k = n - 1; k > 0; k--) {
      const [x, z] = this.beside(w.line, w.side, s + ((t - s) * k) / n);
      w.via.push(x, z);
    }
  }

  /** Gives up on the ride and walks on. */
  private walkOn(w: Walker): void {
    const h = w.halt;
    this.unqueue(w);
    w.mode = 'walk';
    if (!h || h.gone) return this.goHome(w);
    if (h.kind === 'rail') return this.leave(w, h);
    const [gap, s] = this.closest(h.line, w.obj.x, w.obj.z);
    // Whoever has not been on the island yet stays on this side of the path.
    this.off(w, h.line, h.side, w.dir, s, h.bay && gap < pathAt(h.line, h.side, s, [h.bay]) ? h.bay : null);
  }

  /** From a bus stop along the pavement. Over the cycle path first, if that is behind the stop. */
  private off(w: Walker, line: Line, side: number, dir: number, s: number, bay: Bay | null): void {
    const b = bay?.island ? bay : null;
    this.stroll(w, line, side, dir, b ? crossAt(b) : s);
    if (!b) return;
    w.cross = b;
    w.via.push(...this.over(line, b, true), ...this.over(line, b, false));
  }

  /** The two ends of the crossing that leads to the island of a stop: on the pavement, or on the island. */
  private over(line: Line, b: Bay, outside: boolean): [number, number] {
    const s = crossAt(b);
    if (outside) return this.beside(line, b.side, s, 0.2);
    const [x, z] = ride(line, 1, s, b.side * (front(line, b) + 1));
    return [x, z];
  }

  /** Is somebody about to step in front of a bicycle that cannot stop any more? */
  private lets(w: Walker): boolean {
    const b = w.cross!;
    const line = w.line!;
    const [d, s] = this.closest(line, w.obj.x, w.obj.z);
    const by = d - pathAt(line, b.side, s, [b]);
    if (w.halt ? (b.deck ? d < LANESIDE - 0.2 : by < -PATH / 2 - 0.3) : by > PATH / 2 + 0.3) {
      // On the other side.
      w.cross = null;
      return false;
    }
    // To a platform beside the track the lane of the cars has to be crossed as well, in one go.
    if (b.deck) return (w.halt ? by > PATH / 2 + 0.2 && by < PATH / 2 + 0.9 : d > LANESIDE - 0.9 && d < LANESIDE - 0.1) && Math.abs(s - crossAt(b)) < ZEBRA + 1 && (this.cycling(line, b) || this.driving(line, b));
    const out = Math.abs(by) - PATH / 2;
    return out > 0.2 && out < 0.9 && Math.abs(s - crossAt(b)) < ZEBRA + 1 && this.cycling(line, b);
  }

  private step(w: Walker, dt: number, env: PeopleEnv, dx: number, dz: number, d: number): void {
    const o = w.obj;
    if (w.mode === 'fly') return this.fly(w, dt);
    if (w.alit > 0 && w.mode !== 'down' && w.mode !== 'fallen') {
      w.alit -= dt;
      // Off the saddle first, on the side away from the kerb, where the vehicle does not fall. Then away from there.
      if (w.alit > ALIT - OFF) {
        o.x += (Math.cos(w.yaw) * STEP_OFF * dt) / OFF;
        o.z -= (Math.sin(w.yaw) * STEP_OFF * dt) / OFF;
        this.world.stage.moved(o);
        return;
      }
    }
    if (w.mode === 'down') {
      w.timer -= dt;
      // On a lake the ice may melt below them.
      const wet = this.wet(o.x, o.z);
      if (w.timer > 0 && !wet) return;
      if (wet) {
        o.lean = 0;
        return this.swimming.enter(w);
      }
      // Up again, and more careful from now on.
      w.heedless = false;
      w.mode = 'fallen';
      w.timer = FALL;
      w.dazed = 0.9;
      w.tilt = 1;
      w.speed = 1.3;
      return;
    }
    const fear = w.keen ? env.r + 2 : env.r * 1.5 + 4.5;
    if (SWIMS.has(w.mode)) {
      const danger = env.r > 0 && d < fear * 1.2;
      if (!this.swimming.step(w, dt, env, danger)) return;
      w.mode = 'walk';
      o.act = Act.Free;
      w.shy = env.time + 6;
      if (danger) this.scare(w);
      else this.goHome(w);
      return;
    }
    if (w.base === 0 && this.wet(o.x, o.z)) {
      // The ice is gone, or somebody has come out of a wreck in the water.
      this.unqueue(w);
      this.fling(w, 1);
      return this.swimming.enter(w);
    }
    // Up in no time when it comes close.
    if (w.mode === 'fallen' && this.sprawl(w, dt, d < fear)) return;
    if (d < fear && w.mode !== 'flee') {
      this.unqueue(w);
      this.scare(w);
    }
    if (w.mode === 'stare' || w.mode === 'busy' || w.mode === 'gawk') {
      w.timer -= dt;
      this.look(w, dt);
      if (w.mode === 'gawk' && o.act === Act.Back) this.retreat(w, dt, dx / d, dz / d);
      if (w.timer > 0 && (w.mode !== 'busy' || w.sent || d > fear + 5)) return;
      // The parcel stays at the door.
      if (w.mode === 'busy' && o.held === HOLD.parcel) this.fling(w, 0.4);
      w.mode = 'walk';
      o.act = Act.Free;
      if (w.outing?.leg === 'there') {
        w.outing.leg = 'back';
        this.follow(w);
      } else if (w.outing?.leg === 'home') this.goHome(w);
    }
    if (w.mode === 'help') return this.assist(w, dt);
    // The hall is gone, and with it the way out. They walk on.
    if (w.under && !w.sent && (w.under.chunk === null || (w.under.arch !== ARCH.stairs && w.under.arch !== ARCH.terminus))) this.goHome(w);
    // Nobody goes back to a car that is gone: out of the door of the shop, and on.
    if (w.outing?.shop && !w.outing.car && w.outing.leg === 'back' && w.mode === 'walk' && !this.doorway(w)) this.goHome(w);
    if (w.mode === 'walk' && !w.sent && !w.exposed && !w.halt && !w.over && !w.dash && w.base === 0 && !this.doorway(w)) {
      if (d < fear + 6 + env.r * 0.5 && env.time > w.shy) this.gawk(w, env.time, dx, dz);
      else if ((w.mind -= dt) < 0) this.idea(w, d, fear);
      if ((w.mode as Mode) !== 'walk') return;
    }
    // Up onto a platform and down again.
    const deck = w.deck;
    if (deck || w.base > 0) {
      const ex = deck ? o.x - deck.x : 0;
      const ez = deck ? o.z - deck.z : 0;
      const ax = deck ? Math.abs(ex * deck.ux + ez * deck.uz) : 0;
      const az = deck ? Math.abs(-ex * deck.uz + ez * deck.ux) : 0;
      // Whoever is up already may step over to a door. Nobody climbs up from the tracks. What is left of a platform still carries them.
      const up = deck !== null && (deck.standing || (w.base > 0 && this.world.ledge(o.x, o.z))) && w.mode !== 'flee' && ax < 15.2 && az < (w.base > 0 ? 2.8 : 1.9);
      w.base = clamp(up ? DECK : 0, w.base - 4 * dt, w.base + 4 * dt);
      if (!up && w.base === 0 && !w.halt && (ax > 16 || az > 3)) w.deck = null;
    }
    if (w.mode === 'queue') {
      const h = w.halt!;
      w.timer -= dt;
      if (!h.standing && !h.gone && h.kind !== 'rail') {
        // The stop is gone from one moment to the next. Nobody waits to see what goes next.
        this.unqueue(w);
        this.scare(w, 1.5);
        return;
      }
      if (!h.standing || w.timer <= 0) return this.walkOn(w);
      this.look(w, dt);
      if (h.isOpen(env.tick) && env.time >= h.nextAt) this.head(w, h, env.time);
      else if (o.y !== this.height(w)) {
        o.y = this.height(w);
        this.world.stage.moved(o);
      }
      return;
    }
    let vx: number;
    let vz: number;
    let pace = w.speed;
    const runs = w.mode === 'flee' || w.mode === 'trip';
    if (runs) {
      // The rim is at their heels and the water in front of them.
      if (d < env.r + HEELS && w.base === 0 && !slow(o) && this.swimming.leap(w, dx, dz, true)) return this.fling(w, 1.5);
      pace = 3.4 + env.r * 0.28;
      if (w.mode === 'trip') {
        // Loses speed until the feet are under the body again, or not.
        const far = (w.timer += w.v * dt) / TRIP;
        pace *= 1 - 0.45 * far;
        if (far >= 1) {
          w.timer = 0;
          w.mode = 'flee';
          o.act = Act.Flee;
          if (!w.exposed && this.whim.chance(0.65)) {
            w.mode = 'fallen';
            w.dazed = this.whim.range(0.8, 2.6);
            w.v = 0;
            this.fling(w, 1);
            return;
          }
        }
      } else if (d > fear * 1.15 && w.timer <= 0 && w.alit <= 0 && !w.exposed && w.base === 0 && o.aid === AID.none && this.whim.chance(dt * 0.09)) {
        w.mode = 'trip';
        w.timer = 0;
        o.act = Act.Trip;
      }
      // Not everyone runs in a perfectly sensible direction.
      const wobble = w.hug > 0 ? w.lead * 0.7 : Math.sin(w.phase * 0.35) * 0.7;
      w.hug -= dt;
      let ax = dx;
      let az = dz;
      let k = 1 / Math.max(d, 0.01);
      const { pad } = this;
      if (pad.r > 0) {
        const far = Math.hypot(o.x - pad.x, o.z - pad.z);
        if (far < pad.r + 1) {
          ax = o.x - pad.x;
          az = o.z - pad.z;
          k = 1 / Math.max(far, 0.01);
        }
      }
      vx = (ax * k - az * k * wobble) * pace;
      vz = (az * k + ax * k * wobble) * pace;
      if (w.friend && w.mode === 'flee' && d > fear) {
        const q = this.hunt(w);
        // Caught.
        if ((w.mode as Mode) === 'stare') return;
        if (q) {
          const ax = q.obj.x - o.x;
          const az = q.obj.z - o.z;
          const f = (pace * 1.25) / Math.max(Math.hypot(ax, az), 0.01);
          vx = ax * f;
          vz = az * f;
        }
      }
      if (w.mode === 'flee') w.timer -= dt;
      if (w.mode === 'flee' && d > fear * 1.7 && w.timer <= 0) {
        w.calm += dt;
        if (w.calm > 1.2) {
          w.calm = 0;
          w.mode = 'walk';
          w.friend = null;
          o.act = Act.Free;
          w.shy = env.time + 6;
          this.goHome(w);
        }
      }
    } else if (w.mode === 'idle') {
      // Dancing on the spot.
      w.phase += dt * 7;
      w.yaw += dt * Math.sin(w.phase * 0.3) * 2;
      o.setYaw(w.yaw);
      this.world.stage.moved(o);
      w.timer -= dt;
      if (w.timer <= 0) {
        // The party is over.
        w.mode = 'walk';
        o.act = Act.Free;
        this.goHome(w);
      }
      return;
    } else {
      if (w.mode === 'board' && !w.halt!.isOpen(env.tick)) return this.missed(w);
      const n = w.via.length;
      const last = n === 0;
      const gx = (last ? w.tx : w.via[n - 2]!) - o.x;
      const gz = (last ? w.tz : w.via[n - 1]!) - o.z;
      const g = Math.hypot(gx, gz);
      // Something stands right where they wanted to go: beside it is close enough.
      if (g < 0.4 || (w.bend !== 0 && w.mode !== 'board' && !w.under && g < 1.5 && !this.doorway(w) && this.world.solids.hit(o.x + gx, o.z + gz, BODY + 0.1))) {
        if (!last) {
          w.via.length = n - 2;
          return;
        }
        if (w.mode === 'board') return this.enter(w);
        // Who has come to a party begins to dance.
        if (w.sent && o.arch === ARCH.reveller) {
          w.sent = false;
          w.mode = 'idle';
          w.timer = this.rng.range(24, 38);
          w.v = 0;
          o.act = Act.Dance;
          return;
        }
        if (w.sent) {
          w.mode = 'busy';
          w.timer = Infinity;
          w.v = 0;
          w.face = w.yaw;
          return;
        }
        if (w.under) {
          this.release(w);
          this.world.destroy(o);
          return;
        }
        if (w.halt) {
          if (w.halt.standing) this.settle(w);
          else this.walkOn(w);
          return;
        }
        this.pick(w);
        return;
      }
      if (w.mode !== 'board' && (this.held(w, dt, env) || this.passing(w, gx / g, gz / g, dt))) {
        w.mode = 'wait';
        w.v = 0;
        w.greet = 0;
        if (o.act === Act.Wave) o.act = Act.Free;
        w.face = Math.atan2(gx, gz);
        this.look(w, dt);
        if (o.y !== this.height(w)) {
          o.y = this.height(w);
          this.world.stage.moved(o);
        }
        return;
      }
      if (w.mode === 'wait') w.mode = 'walk';
      if (last) w.waiting = false;
      if (this.resigned(w, gx, gz, g, dt)) return;
      if (w.mode === 'board') pace = 2.8;
      else if (slow(o)) pace = w.over || w.exposed ? 2.2 : pace;
      else if (w.over && !w.heedless) pace = Math.max(pace, CROSS);
      else if (w.exposed && !w.heedless) pace = Math.max(pace, 3.2);
      // Into the new pace within a step or two.
      pace = w.v += (pace - w.v) * damp(9, dt);
      vx = (gx / g) * pace;
      vz = (gz / g) * pace;
      if (w.greet > 0) {
        w.greet -= dt;
        if (o.act === Act.Free && w.greet > 0) o.act = Act.Wave;
      } else if (o.act === Act.Wave) o.act = Act.Free;
    }
    const bound = vx !== 0 || vz !== 0;
    const wish = Math.atan2(vx, vz);
    this.walled = false;
    [vx, vz] = this.ashore(w, vx, vz, runs, dt);
    if (runs && this.walled && (vx !== 0 || vz !== 0)) {
      // Round a wall they keep to that side, and do not turn back again and again. Not along the water: there they may jump.
      const turned = turnTo(wish, Math.atan2(vx, vz));
      if (Math.abs(turned) > 0.2) {
        w.lead = turned > 0 ? -1 : 1;
        w.hug = 0.8;
      }
    }
    if (bound && vx === 0 && vz === 0) return this.cornered(w, dx, dz);
    if (w.mode === 'flee' && o.act === Act.Shock) o.act = Act.Flee;
    const nx = o.x + vx * dt;
    const nz = o.z + vz * dt;
    const [sx, sz] = [o.x, o.z];
    o.x = nx;
    o.z = nz;
    if (this.wet(o.x, o.z) && !this.wet(sx, sz)) {
      // Along a wall and into the water? Rather not.
      o.x = sx;
      o.z = sz;
    }
    w.phase += dt * pace * 3.4;
    w.v = pace;
    // The body follows the feet around a corner.
    w.yaw += turnTo(w.yaw, Math.atan2(vx, vz)) * damp(runs ? 14 : 9, dt);
    o.y = this.height(w);
    o.setYaw(w.yaw);
    this.world.stage.moved(o);
  }

  /** Slowly backwards, with the eyes on it, as long as there is pavement behind. */
  private retreat(w: Walker, dt: number, ux: number, uz: number): void {
    const o = w.obj;
    w.v += (0.85 - w.v) * damp(5, dt);
    const x = o.x + ux * w.v * dt;
    const z = o.z + uz * w.v * dt;
    if (this.kept(w, x, z, 0.3) || this.world.solids.hit(x + ux * 0.2, z + uz * 0.2, BODY) || this.wet(x + ux * 0.4, z + uz * 0.4)) {
      o.act = Act.Shock;
      return;
    }
    o.x = x;
    o.z = z;
    this.world.stage.moved(o);
  }

  /** Picks the closest door that still has room. */
  private head(w: Walker, h: Halt, time: number): void {
    let best = -1;
    let dist = Infinity;
    const room = ROOM[h.kind];
    for (let k = 0; k < h.doors; k++) {
      if (h.carriers[k]!.riders >= room) continue;
      const d = Math.hypot(h.doorX[k]! - w.obj.x, h.doorZ[k]! - w.obj.z);
      if (d < dist) {
        dist = d;
        best = k;
      }
    }
    if (best < 0) return;
    if (h.kind === 'bus') h.nextAt = time + 0.6;
    w.mode = 'board';
    w.via.length = 0;
    w.tx = h.doorX[best]!;
    w.tz = h.doorZ[best]!;
    w.door = best;
  }

  /** The doors closed, or the ride went down a hole. Back to the queue. */
  private missed(w: Walker): void {
    const h = w.halt!;
    w.mode = 'walk';
    w.via.length = 0;
    w.tx = this.placeX(h, w.place);
    w.tz = this.placeZ(h, w.place);
  }

  private enter(w: Walker): void {
    const h = w.halt!;
    const carrier = h.carriers[w.door];
    if (!carrier || carrier.state === State.Gone || carrier.riders >= ROOM[h.kind]) return this.missed(w);
    carrier.riders++;
    this.release(w);
    this.world.destroy(w.obj);
  }

  private fly(w: Walker, dt: number): void {
    const o = w.obj;
    w.timer += dt / 0.75;
    const t = Math.min(1, w.timer);
    o.x = w.fx + (w.tx - w.fx) * t;
    o.z = w.fz + (w.tz - w.fz) * t;
    const { land } = this.world;
    const wet = this.wet(w.tx, w.tz);
    const arc = 4 * t * (1 - t) * (1 + w.speed * 0.12) + w.base * (1 - t);
    // Over the edge the ground is suddenly further below, and they are not.
    if (wet) o.y = Math.max(0, arc + land.surface(w.fx, w.fz) * (1 - t) + land.tide(w.tx, w.tz) * t - land.surface(o.x, o.z));
    else o.y = arc + 0.2 * t;
    // One and a quarter somersaults, ending flat on the back, also on a slope.
    o.lean = t;
    pitched(o, w.yaw, (-Math.PI / 2) * 5 * t);
    this.world.stage.moved(o);
    if (t < 1) return;
    w.base = 0;
    w.deck = null;
    o.lean = 0;
    if (wet) return this.swimming.enter(w, 3);
    o.lean = 1;
    w.mode = 'down';
    o.act = Act.Flat;
    this.beg(w);
    // Two in three get up again soon. The others need a good lie down first.
    w.timer = this.rng.chance(0.67) ? this.rng.range(2.5, 6) : this.rng.range(30, 50);
  }

  /** Should this walker stand still before stepping onto a road or a level crossing? */
  private held(w: Walker, dt: number, env: PeopleEnv): boolean {
    if (w.cross && w.line && w.mode !== 'flee' && this.lets(w)) return true;
    const n = w.over;
    // Those on the way to a crossing have not come to the road yet.
    if (!n || !w.waiting || w.via.length > 0) return false;
    const j = this.world.cutter.junction(n);
    if (j.rail) return env.railClosed(n);
    if (w.heedless || !j.signal) return false;
    const a = j.arms[w.road];
    if (!this.world.lit(n, w.road)) {
      // No light any more. Look for a gap, but not forever.
      w.looking += dt;
      return w.looking < 7 && this.rushing(w.obj.x, w.obj.z);
    }
    if (!a) return false;
    // Only start with enough time left to reach the other side. Across the tracks in the middle of the avenue of a real
    // city only they are dangerous: it is enough to be past them, or nobody could ever start, so wide is the avenue.
    const way = a.line.free && a.line.foot && railed(a.line) ? walkAt(a.line) + TRACKBED + 0.4 : a.half * 2 + 1.2;
    return walkLeft(this.world.seed, j.clock, env.time) < way / CROSS;
  }

  /**
   * Does a vehicle cross the pavement just ahead, on its way into a yard or out of it? Then they wait until it is past.
   * Whoever is in front of it already walks on, and the driver waits. (dx, dz) is where they want to go.
   */
  private passing(w: Walker, dx: number, dz: number, dt: number): boolean {
    if (w.exposed || w.base > 0) return false;
    const { x, z } = w.obj;
    for (const { over: g, bound, asks, car: c } of this.visits) {
      if (!g || !c.active) continue;
      const [px, pz] = [x - g.x, z - g.z];
      const out = px * g.nx + pz * g.nz;
      const u = px * g.ux + pz * g.uz;
      if (out < -1 || out > g.walk + 1 || Math.abs(u) > 12) continue;
      const b = c.box;
      const pace = dx * g.ux + dz * g.uz;
      if (asks) {
        const by = Math.abs(u) - b.hw - LET;
        if (by > 0 && by < SHY && pace * Math.sign(u) < -0.2) return true;
        continue;
      }
      const along = (x - b.x) * b.fx + (z - b.z) * b.fz;
      const beside = (x - b.x) * b.fz - (z - b.z) * b.fx;
      // Right beside it, and they would walk into its side. Round it after a while, should it stay there.
      const near = Math.abs(beside) - b.hw;
      if (Math.abs(along) < b.hd + 0.3 && along * c.gear < b.hd - 0.4 && near > -0.3 && near < FLANK && (dx * b.fz - dz * b.fx) * beside < -0.2 * Math.abs(beside)) {
        if (c.v >= ROLLS) return true;
        if ((w.looking += dt) < PATIENCE) return true;
      }
      if (c.v < ROLLS) continue;
      // The part of the pavement that it takes up, now and in a moment.
      const more = bound ? c.v * SOON : 0;
      const [back, front] = c.gear > 0 ? [-b.hd, b.hd + more] : [-b.hd - more, b.hd];
      const n = Math.ceil(front - back);
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k <= n; k++) {
        const at = back + ((front - back) * k) / n;
        for (const side of [-b.hw, b.hw]) {
          const [qx, qz] = [b.x + b.fx * at + b.fz * side - g.x, b.z + b.fz * at - b.fx * side - g.z];
          const q = qx * g.nx + qz * g.nz;
          if (q < -0.5 || q > g.walk + 0.5) continue;
          const p = qx * g.ux + qz * g.uz;
          lo = Math.min(lo, p);
          hi = Math.max(hi, p);
        }
      }
      if ((u < lo && lo - u < SHY && pace > 0.2) || (u > hi && u - hi < SHY && pace < -0.2)) return true;
    }
    return false;
  }

  /** At the end of a pavement: around the corner, or over one of the two roads next to it. */
  private pick(w: Walker): void {
    const { line, rng, world } = { line: w.line, rng: this.rng, world: this.world };
    // Friends part at the corner.
    if (w.obj.act === Act.Talk || w.obj.act === Act.Chat) w.obj.act = Act.Free;
    if (w.outing) return this.arrived(w, w.outing);
    if (!line) return this.goHome(w);
    const node = w.over ?? (w.dir > 0 ? line.b : line.a);
    const j = world.cutter.junction(node);
    const { arms } = j;
    const n = arms.length;
    if (j.rail) {
      if (w.over) {
        // Safely over the rails. On along the same street.
        w.over = null;
        return this.stroll(w, line, w.side, w.dir, w.dir > 0 ? 0 : line.length);
      }
      const k = arms.findIndex((a) => a.line === line && a.start === w.dir < 0);
      const out = arms[(k + 1) % n]!;
      if (n !== 2 || k < 0) return this.stroll(w, line, w.side, -w.dir, w.dir > 0 ? line.length : 0);
      // To the other side of the rails, still on the same side of the street.
      const dir = out.start ? 1 : -1;
      const side = w.side * w.dir * dir;
      const [x, z] = ride(out.line, dir, out.clear, side * dir * walkAt(out.line));
      w.line = out.line;
      w.dir = dir;
      w.side = side;
      w.over = node;
      w.waiting = true;
      w.via.length = 0;
      w.tx = x;
      w.tz = z;
      return;
    }
    if (w.over) {
      // Across. The corner on this side is the new one.
      w.arm = w.next;
      w.over = null;
    }
    // Right of arm `k`, left of the one after it.
    const k = w.arm % n;
    // The lights are too quick for some. They stay on their side.
    let roll = n < 3 || slow(w.obj) ? rng.next() * 0.55 : rng.next();
    // Not into a street that is closed off, if the other one is open.
    if (n > 1 && roll < 0.55) {
      const [right, left] = [this.closed(arms[k]!.line), this.closed(arms[(k + 1) % n]!.line)];
      if (right !== left) roll = right ? 0.4 : 0.1;
    }
    if (roll < 0.28 || n === 1) return this.take(w, arms[k]!, 1, corner(j, k));
    if (roll < 0.55) return this.take(w, arms[(k + 1) % n]!, -1, corner(j, k));
    const back = roll < 0.78;
    const road = back ? k : (k + 1) % n;
    const to = back ? (k + n - 1) % n : (k + 1) % n;
    w.over = node;
    w.looking = 0;
    w.road = road;
    w.next = to;
    w.waiting = true;
    w.via.length = 0;
    const a = arms[road]!;
    if (a.line.free && a.line.kind !== 'lane') {
      // The corners of a real city may be 60 m apart. There they go to the crossing first, and straight over it.
      const dir = a.start ? 1 : -1;
      const off = (back ? 1 : -1) * walkAt(a.line);
      const [hx, hz] = ride(a.line, dir, Math.max(0.5, a.clear - 1.3), off);
      const [fx, fz] = ride(a.line, dir, Math.max(0.5, a.clear - 1.3), -off);
      w.via.push(hx, hz);
      // Around the corner, if they stand on the other side of it.
      if (away(a.line.pts, w.obj.x, w.obj.z) > a.half + WALK) w.via.push(...corner(j, k));
      w.tx = fx;
      w.tz = fz;
      return;
    }
    const [x, z] = corner(j, to);
    w.tx = x + rng.range(-0.4, 0.4);
    w.tz = z + rng.range(-0.4, 0.4);
  }

  /** Sets out along an arm of a junction, on the right (1) or the left (-1) for who looks out along it. */
  private take(w: Walker, a: { line: Line; start: boolean }, right: number, by: readonly [number, number]): void {
    const dir = a.start ? 1 : -1;
    // From a crossing far out on another street of a real city they come back to the corner first.
    const around = !!a.line.free && away(a.line.pts, w.obj.x, w.obj.z) > a.line.half + WALK + 1;
    const [, s] = around ? this.closest(a.line, ...by) : this.closest(a.line, w.obj.x, w.obj.z);
    this.stroll(w, a.line, right * dir, dir, s);
    if (around) w.via.push(...by);
    this.errand(w);
  }

  /** After running away, walk back to the closest street. */
  private goHome(w: Walker): void {
    w.under = null;
    // Whoever has run away does not come back for the car.
    w.outing = null;
    w.bend = w.lost = 0;
    const o = w.obj;
    this.unqueue(w);
    const line = this.road(o.x, o.z);
    if (!line) {
      // Out in the wild: anywhere will do.
      const a = this.rng.range(0, TAU);
      w.line = w.over = null;
      w.via.length = 0;
      w.tx = o.x + Math.cos(a) * 14;
      w.tz = o.z + Math.sin(a) * 14;
      return;
    }
    const [gap, s, side] = this.closest(line, o.x, o.z);
    // From the island of a stop there is only one way back.
    const b = this.world.cutter.bays(line).find((q) => q.island && q.side === side && Math.abs(s - q.s) < longOf(q) + SWING / 2 && gap < pathAt(line, side, s, [q])) ?? null;
    this.off(w, line, side, this.outward(line, this.rng.chance(0.5) ? 1 : -1), s, b);
  }

  /** The way out of a street that is closed, away from the crossing where the others are closed as well. Anywhere else the way they want to go. */
  private outward(line: Line, dir: number): number {
    if (!this.closed(line)) return dir;
    let shut = 0;
    for (const l of line.a.lines) if (this.closed(l)) shut++;
    return shut > 1 ? 1 : -1;
  }
}

/** Metres from one point of the way along a road to the next. Close ones where a cycle path swings out: a straight step across a bend would end on it. */
const pace = (bays: readonly Bay[]): number => (bays.some((b) => b.island) ? 1.75 : bays.length > 0 ? 3.5 : 7);
/** With wheels or a pram there is no swimming. */
const wheeled = (o: Obj): boolean => o.aid === AID.wheelchair || o.aid === AID.pram;

/** Turns something by its heading, and then forwards around its own left. */
function pitched(o: Obj, yaw: number, pitch: number): void {
  const s = Math.sin(pitch / 2);
  const c = Math.cos(pitch / 2);
  const sy = Math.sin(yaw / 2);
  const cy = Math.cos(yaw / 2);
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
