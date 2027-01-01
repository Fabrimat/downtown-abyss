import { defaults, type Source } from './difficulty';
/**
 * Cars that keep to their lane, queue, obey the lights, wait for trains and brake for people.
 * Buses follow their line and pull in at its stops. Nothing here can wait forever: every reason to stand still
 * that is not a light or a queue runs out after some seconds.
 *
 * A car is on a line of the plan, or in the junction at the end of it. It enters a junction only
 * when nobody is on or near its path through it and there is room for all of it on the other
 * side. So nobody ever stands in a junction, and junctions cannot lock each other up.
 *
 * A traffic light works as long as it stands. Where it is gone the drivers have to look for
 * themselves, and some of them do not.
 *
 * A vehicle on duty goes down the middle of the road while everybody else keeps to the kerb. It may
 * pass a red light, but never the rule above: it waits until its way through the junction is free.
 *
 * On top of all these rules every driver looks at the road: whatever covers a piece of the way ahead, of
 * any kind and size, is something to brake for (`sight`). When two of them touch all the same, because
 * something was thrown at them or somebody did not look, that is an accident (`collide`).
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { Box, cover, depth, sunk } from './boxes';
import { DEPARTMENT } from './department';
import { aboard, cast, paint, topOf } from './fleet';
import type { Halt } from './halts';
import { ROOM, type People } from './people';
import { ISLE, LANESIDE, PLATFORM, RAISED, SLIM, SWING as BENT, TRACKSIDE, ZEBRA, bentAt, crossAt, edge, pathAt, reachOf, type Bay } from './plan/bays';
import { after, type Route } from './plan/buses';
import { ROADS, type Line, type Node } from './plan/net';
import { PACE as RANK_PACE, rankOf } from './plan/ranks';
import { verge } from './plan/ground';
import { mixed } from './plan/profile';
import { away, locate as closest } from './plan/shape';
import { INSIDE, TURN as TURNING_CIRCLE, glide, inner, laneAt, ride, round, turning, type Arm, type Junction } from './plan/streets';
import { boxAt } from './plan/waiting';
import { Saddles, saddled, seatsOf } from './saddles';
import { signalPhase } from './signals';
import { banked, chassis, settle, tilt, trail, Turnabout, veer, type Chassis, type Drift, type Pose } from './steering';
import { BEYOND, LEGS, POSES, PULLED, Tow, spanOf, type Pair } from './towing';
import type { Trams } from './trams';
import { Visits, type Visit } from './visits';
import { Traveller } from './ways';
import { State, type Obj, type World } from './world';

/** Seconds that the driver of a bus waits for cyclists beside it before the doors open. */
const PASSING = 12;
/** How fast a car goes at most on a street that belongs to the bicycles, in m/s. */
export const GUEST = 5;
/** How much less anybody likes to drive where the tram has the same lane, when going straight on counts 0.55, and how many of them do not set out there. */
const DETER = 1.2;
const FEWER = 0.5;
/** Seconds after which it is the turn of a car there that has let cyclists go first: the tram and everybody else wait behind it. */
const PRESSED = 0.6;
/** Emergency braking, in metres per second squared. */
const BRAKE = 9;
/** Seconds before a driver starts to inch through a crowd. */
const PATIENCE = 5;
/** And in front of the hole before a driver turns round. */
const FACED = 12;
/** Metres between a fire and a road that nobody takes who has another one. */
const SMOKE = 4;
/** Metres from the edge of the hole at which help would rather come from another side. */
const DETOUR = 12;
/** Doors of a bus, in metres from its middle. */
export const BUS_DOORS = [3.4, -0.6] as const;
/** Points on the path through a junction, and the room that has to be left between two vehicles on their paths. */
const POINTS = 10;
const APART = 0.35;
/** Somebody on a bicycle in front of a junction: where they are, where they come from and where they go. */
type Rider = { box: Box; line: Line; dir: number; next: Line | null; nextDir: number };
/** So many may be inside of a junction of several nodes. */
const INSIDERS = 5;
/** From so many metres on a way through a junction is long, and nobody drives it faster than this, in metres per second. */
const LONG = 25;
const BRISK = 10;
/** The same for past somebody who stands. */
const NARROW = 0.1;
/** How fast everybody brakes who sees it coming, in metres per second squared. */
export const SOFT = 7;
/** Metres between two looks along the way ahead, and metres that stay free in front of the bumper. */
const LOOK = 1;
/** The same for somebody who turns round, whose corners swing out. */
const CLOSER = 0.4;
const BUMPER = 0.8;
/** Metres that two boxes may share before anybody brakes for it: they are a little larger than what is drawn. */
const GRAZE = 0.06;
/** Metres inside each other that make an accident, and the speed that it takes. */
const DENT = 0.15;
const BUMP = 1.2;
/** Seconds after the blow in which those who are inside each other roll apart, and how fast. */
const LOOSEN = 1.2;
const ROLLS = 1;
/** Speed from which something that is thrown at a car takes it along. */
const HURLED = 3;
/** And the speed that the car leaves with, at most. */
const SHOVED = 6;
/** Seconds that somebody who leaves the lane thinks ahead for those who come past. */
const MOMENT = 1;
/** Metres between the side of a wide vehicle and the middle of the road. */
const MARGIN = 0.1;
/** Metres per second while turning round, and metres that stay free in front of the bumper there. */
const SWING = 2.2;
const CLOSE = 0.3;
/** Seconds to change gear, and seconds in front of something there before it tries the other direction. */
const SHIFT = 0.4;
const JAMMED = 2.5;
/** Seconds in front of something in the way until a driver pushes it aside: small, with a need below LIGHT, large, and large while standing across the road. */
const LIGHT = 2.4;
const NUDGE = 3.5;
const HEAVE = 12;
const ACROSS = 6;
/** And seconds until a siren turns round in front of something large. */
const HASTE = 2.5;
/** Seconds that somebody may stand while turning round, all in all, and moves. After that the car is given up. */
const LOST = 20;
const SHUNTS = 14;
/** Metres that it may back up first, to have room in front of it. */
const BACK = [0, 1, 2, 3.5, 5] as const;
/** Metres between the rim of the hole and the wheels of somebody who turns round there. */
const RIM = 0.4;
/** Most looks ahead, and how many of them have to be free before somebody steers to the side. */
const WAY = 40;
const BESIDE = 3;
/** Seconds after a crash until a car that still cannot move is given up and becomes a wreck. */
const WRITTEN_OFF = 7;
/** Metres in front of and behind a new car that nobody may be in. */
const ARRIVAL = 7;
/** Share of drivers who do not look where a traffic light is missing, and how many of them still brake in time. */
const BLIND = 0.1;
const QUICK = 0.55;
/** Accidents at the same time. */
const CRASHES = 2;
/** Metres at which a siren is heard, on the road and before a junction. */
const HEARD = 42;
export const NEARBY = 30;
/** Metres of a road behind a junction that a siren needs to come out of it. */
const MOUTH = 24;
/** Half the width that is kept free in the middle of the road for a siren. */
const MIDDLE = 1.45;
/** Metres between a siren and those it passes, and how far it goes to the wrong side of the road for that. */
const BY = 0.16;
const OVER = 0.9;
/** Room beside somebody, more than that, from which on a siren drives past at its own speed. */
const HAND = 0.15;
/** Closer than this to somebody it takes care, for it still swings a little when it straightens up beside them. */
const AIR = 0.08;
/** Metres that it stays behind somebody until it can see its way past: it needs them to steer. */
const ROUND = 5;
/** Where else a siren tries to get past, in metres from the middle of its lane, and metres that it keeps to that. */
const PAST = [null, 0.6, 0, -0.6, -1.2, -1.8, -2.4] as const;
const HOLD = 7;
/** Seconds that it stands nose to nose with somebody before it backs up, how far, and how fast. */
const LOCKED = 1.5;
const RETREAT = 4;
/** Whoever got less far than this, for instance only up to the next one in the queue, waits for room behind it and tries again after so many seconds. */
const BUDGED = 2.5;
const VAIN = 3;
/** Metres to somebody who has to back up, within which one makes room for them, and within which one stays behind them. */
const ASKED = 2.5;
const AWAY = 9;
const REVERSE = 1.8;
/** Metres to either side of the middle of the road where a siren looks for its way out of a junction. */
const WEAVE = [0, 0.35, -0.45, 0.7, -OVER] as const;
/** Seconds that anybody stands aside, and seconds until the next time after that. */
const POLITE = 9;
const DEAF = 12;
/** Metres behind a junction that stay free for the next car. */
const ROOMY = 7;
/** Below this speed the last one of a queue counts as standing: whoever is still in the junction needs a place behind it. */
const SLOW = 3;
/** Seconds that the first one at a red light looks around before it makes room for a siren behind it. */
const CARE = 1.2;
/** After so many seconds in front of a junction nobody else goes across before a siren, or somebody would be on the way there each time it has room. */
const ENOUGH = 2.5;
/** And so many seconds it is before those who have waited long themselves no longer care: something else must be wrong then. */
const AGES = 12;
/** Seconds that a siren waits in front of a junction before it tries another way. */
const STUBBORN = 5;
/** Seconds that a car lets cyclists go first, and seconds after that in which it is its turn. The lights are green for hardly longer. */
const TURN = 3;
const DUE = 4;
/** Where the light that said who goes is gone: seconds after which the others let somebody go first, and how long they do so. */
const OVERDUE = 14;
const KIND = 10;
/** Seconds after which those who have green as well let somebody turn left in front of them: two rounds of the light were not enough. */
const STARVED = 45;
/** Seconds that somebody on the larger road is away from a crossing when those on the smaller one still go. */
const AHEAD = 3;

/** Why a vehicle has its lights and its siren on. */
export interface Duty {
  /** Where it has to be, and how close is close enough. */
  x: number;
  z: number;
  near: number;
  /** Arrived, and busy there. */
  there: boolean;
}

/** An ordinary car that is called up instead of a random one. */
export interface CallUp {
  readonly key: ArchKey;
  readonly tint: number;
  readonly riders: number;
  readonly duty: Duty;
  /** Only from where the hole does not lie in between. */
  readonly choosy?: boolean;
}

export class Car {
  obj!: Obj;
  active = false;
  line!: Line;
  /** 1 along the line, -1 against it. */
  dir = 1;
  lane = 0;
  /** Metres from the node behind it. */
  s = 0;
  v = 0;
  /** Its own length and width, from its archetype and its scale. */
  len = 4;
  wide = 1.9;
  /** The ground it covers now. */
  readonly box = new Box();
  top = 9;
  /** The road after the next node, or null when not chosen yet. */
  next: Line | null = null;
  nextDir = 1;
  nextLane = 0;
  /** -1 left, 0 straight on, 1 right, 2 back. */
  way = 0;
  /** Progress through the junction in metres, or -1 when on the open road. */
  turn = -1;
  turnLen = 0;
  /** x and z of points on the way through the junction. */
  readonly path = new Float64Array(POINTS * 2);
  /** And where its nose points to there. */
  readonly nose = new Float64Array(POINTS * 2);
  /** The sideways shift that this way was worked out for. */
  traced = 0;
  /** Allowed into the junction ahead, and too close to it to stop: from now on everybody else counts on it. */
  pass = false;
  over = false;
  /** Seconds it has been standing because of something that covers its way, and the car that does, if it is one. */
  stuck = 0;
  foe: Car | null = null;
  waited = 0;
  /** Seconds it has been standing at the line of the junction ahead, whatever way it wanted to take. */
  queued = 0;
  /** Seconds of that in which it let cyclists go first, and whether it does so now. */
  ceded = 0;
  /** Seconds that are left of its turn: they hold back for it. */
  due = 0;
  gives = false;
  /** Would it drive now if nobody on a bicycle were in the way? Only then is there any use in holding back for it. */
  wants = false;
  yaw = 0;
  /** Sent by the Department: follows the hole. */
  hunter = false;
  honk = 0;
  /** Bus stop on this stretch of road, and whether the driver has looked for one. */
  halt: Halt | null = null;
  looked = false;
  /** Seconds since the doors opened, or -1. */
  dwell = -1;
  /** Passengers who still want to get off here. */
  off = 0;
  /** Until the next passenger gets off. */
  exit = 0;
  /** Sideways shift toward the kerb. Only driving changes it, along a curve that the wheels can follow. */
  readonly drift: Drift = { off: 0, slope: 0 };
  /** What the shift should be, and what the driver steers for: straight on while somebody is in the way. */
  side = 0;
  aim = 0;
  /** Axles and wheels. */
  body: Chassis = chassis(4);
  /** How far the body leans to the right, in radians. */
  bank = 0;
  /** 1 forward, -1 in reverse with the white lights on. */
  gear: 1 | -1 = 1;
  /** With lights and siren, or null. */
  duty: Duty | null = null;
  /** How far beside its lane it comes out of the junction, once that is settled. */
  out = 0;
  /** Where its way through the junction begins when it thought better of it in there. */
  readonly fork = new Box();
  forked = false;
  /** Metres that a siren still keeps to another way past somebody, and which one. */
  dodge = 0;
  past = 0;
  /** So long, and the road that it wants to turn into so short, that nobody may come towards it there. */
  tight = false;
  /** Metres that it still backs up. */
  retreat = 0;
  /** How long it had been stuck in front of somebody when it began to, and seconds in which it does not try again because there was no room. */
  since = 0;
  vain = 0;
  /** Whoever has kept it from going on in a junction for some time, and is no car. */
  bars: Guest | null = null;
  /** Makes room for a siren. How long it has stood there, and how long it has had enough of it. */
  aside = false;
  gave = 0;
  deaf = 0;
  /** Turning round in the road: 1 while it does, else 0. The way round, seconds that it could not go on, below 0 while it changes gear, and all of them so far. */
  swing = 0;
  readonly about = new Turnabout();
  jammed = 0;
  lost = 0;
  /** Seconds until the driver looks for room to turn round again, and a siren for another way past somebody. */
  mull = 0;
  peer = 0;
  /** Seconds spent behind people, and behind things that lie in the road. */
  held = 0;
  blocked = 0;
  /** Where something lay that it pushed aside last, and to which side: 1 to the right, -1 to the left. */
  readonly pushed = { x: 0, z: 0, side: 0 };
  /** Seconds spent in front of the hole. */
  faced = 0;
  /** The driver has just hit somebody and needs a moment. */
  shock = 0;
  /** Line of a bus, and the number of the leg it is on, or -1 on a detour. */
  route: Route | null = null;
  leg = -1;
  /** How far the doors are open, from 0 to 1. */
  doors = 0;
  /** Does not look at the next junction without a light, but might brake at the last moment. */
  blind = false;
  quick = false;
  /** Seconds until it goes on after a crash, and seconds in which it cannot crash again. */
  crash = 0;
  spared = 0;
  /** Seconds in which it still rolls out of whoever it ran into. */
  tangled = 0;
  /** Turns in at a yard, stands there, or comes out of it. And the road on which it has last looked for one. */
  visit: Visit | null = null;
  scouted: Line | null = null;
  /** Has only just come: whoever sends out deliveries has not looked at it yet. */
  fresh = false;
  /** Is on a round: whoever gets out has something to bring, and no time for anything else. */
  errand = false;
  /** Where on this road it stops at the kerb, and how far beside its lane that is. See deliveries.ts. */
  stop = Infinity;
  berth = 0;
  /** It stands there without its driver, who comes back. Nobody else can have its place in the list. */
  kept = false;
  /** How much faster than in a street one drives on this road. */
  brisk = 1;
  /** What hangs on its hook. */
  tow: Tow | null = null;

  /** In a yard and not on any road. */
  get inside(): boolean {
    return this.visit !== null && this.visit.inside;
  }

  /** Metres from its middle to the end of all of it, and from its nose to there. */
  get tail(): number {
    return this.tow ? this.tow.tail : this.len / 2;
  }

  get span(): number {
    return this.len / 2 + this.tail;
  }

  get pull(): number {
    return this.drift.off;
  }

  /** Puts it there at once. Only for a car that has just come, or whose line is another one from now on. */
  set pull(off: number) {
    this.drift.off = this.aim = off;
    this.drift.slope = 0;
  }

  /** The node it drives to. */
  get ahead(): Node {
    return this.dir > 0 ? this.line.b : this.line.a;
  }

  /** On its way with the siren on. */
  get rushing(): boolean {
    return this.duty !== null && !this.duty.there;
  }

  /** Has it left the middle of the road free? */
  get tucked(): boolean {
    return this.turn < 0 && this.pull > berthing(this) - 0.15;
  }
}

/** Does something stand right in front of the nose of a car, so that it cannot go on? */
function ahead(o: Box, b: Box): boolean {
  const dx = b.x - o.x;
  const dz = b.z - o.z;
  const on = dx * o.fx + dz * o.fz;
  return on > o.hd && on < o.hd + b.hd + BUMPER * 2 && Math.abs(dx * o.fz - dz * o.fx) < o.hw + b.hw + NARROW;
}

/** Something that moves and is no car: the crawler, or what slides over the road. */
export interface Guest {
  obj: Obj;
  /** It never throws a car about, however heavy it is. */
  gentle?: boolean;
  vx: number;
  vz: number;
}

/** The end of a road, for those who come from where there is none: `s` metres from it, along the line (1) or against it (-1). */
export interface Entry {
  line: Line;
  dir: number;
  s: number;
}
/** Metres from a place to the end of its road, at most. */
const ENTRY = 16;
/** Metres to a road that goes past, at most, and from where somebody turns into it to where they are one of many. */
const GOES_PAST = 85;
const TURN_IN = 9;

interface Thing extends Guest {
  box: Box;
  /** Who told us, or null for what just lies there. */
  from: Guest | null;
}

/** A fire, as far as a driver sees it. */
interface Blaze {
  active: boolean;
  x: number;
  z: number;
  size: number;
}

export interface TrafficEnv {
  x: number;
  z: number;
  r: number;
  time: number;
  /** Radius of the living area around the hole. */
  range: number;
  /** Number of this step. */
  tick: number;
  railClosed(node: Node): boolean;
}

/** Share of those on two wheels who have somebody behind them. */
const PAIRS = 0.28;
/** Metres around a bicycle that lies there within which others belong to the same heap. */
const HEAP = 1.8;
/** Metres that a bicycle slides when somebody pulls at it. */
const SLIDE = 1.5;
/** Seconds in front of the hole until somebody leaves their scooter and runs, and how close that is. */
const NERVE = 1.2;
const BRINK = 4;
/** Share of the others who are lorries on the roads of a harbour, and how much more lorries like a road that has one. */
const FREIGHT = 0.25;
const DELIVERY = 1.5;
const HEAVIES: ReadonlySet<ArchKey> = new Set<ArchKey>(['truck', 'transporter', 'tanker', 'tipper']);

/** Things smaller than this are driven over. A fallen lamp is not. */
export const HINDERS = 0.6;
/** Closes a street, and is no rubbish. */
const SHUTS: ReadonlySet<Obj['arch']> = new Set([ARCH.riser, ARCH.trestle]);
/** And what is larger than this a car cannot push away. */
const HEAVY = 2;
/** From this length on a vehicle swings out far when it turns. How far others stop back for it at the most, and the size that they usually have. */
const LENGTHY = 6;
const SWEEP = 8;
const USUAL = 5.2;
/** Metres after a turn until a long vehicle is straight again, and its speed on them. */
const UNFOLD = 12;
const TURNING = 4;
const WIDE = 2.1;
/** Seconds after which somebody at the line gets the room behind the junction before others. */
const OWED = 20;
/** Metres per second of those who start from further back than the line, on their way to it. */
const PACE = 5;
/** Metres per second by which a car gets faster in a second. */
const PULLING = 4.6;
/** Metres that cyclists make themselves narrower beside something that points the same way. */
export const ELBOWS = 0.1;
/** Vehicles whose middles are further apart than this cannot touch. */
const LONGEST = 24;

/** Does it stop at bus stops? */
const serves = (o: Obj): boolean => o.arch === ARCH.bus || o.arch === ARCH.straitbus;

/** One of the bus lines on a road, those with many buses more often than the others. */
function often(rng: Rng, ways: readonly { route: Route; leg: number }[]): { route: Route; leg: number } {
  let roll = rng.next() * ways.reduce((sum, w) => sum + (w.route.often ?? 1), 0);
  return ways.find((w) => (roll -= w.route.often ?? 1) < 0) ?? ways[0]!;
}

export class Traffic {
  settings: Source = defaults;
  readonly cars: Car[] = [];
  /** Wanted number of ordinary cars. */
  target = 30;
  people: People | null = null;
  /** Is this street closed off? Only those who are called drive into it, or who have no other way. */
  closed: (line: Line) => boolean = () => false;
  trams: Trams | null = null;
  /** Everybody who sits on two wheels, whoever drives them. */
  readonly saddles: Saddles;
  /** Throws something that lies in the way aside. */
  shove: (o: Obj, vx: number, vz: number) => void = () => undefined;
  /** Called when a driver leans on the horn. */
  onHonk: (x: number, z: number) => void = () => undefined;
  /** Called when two vehicles run into each other, with the speed. */
  onCrash: (x: number, z: number, v: number) => void = () => undefined;
  /** Does the way of a car through the junction ahead cross that of a cyclist, whose turn it is? */
  crossing: (c: Car) => boolean = () => false;
  /** Is there a bicycle where people cross the path at this stop, or too close to stop in front of it? */
  cycling: (line: Line, b: Bay) => boolean = () => false;
  /** Metres to the place where a car waits for those who ride over the road on a way of their own. */
  across: (c: Car) => number = () => Infinity;
  /** Metres from the beginning of a street to the back of the last bicycle that waits on it. */
  riders: (line: Line, dir: number) => number = () => Infinity;
  /** What burns: nobody turns into a road beside it who can take another one. */
  fires: readonly Blaze[] = [];
  /** Accidents so far. */
  crashes = 0;
  /** What else moves on the ground in this step. Whoever moves it writes it down here. */
  readonly guests: Guest[] = [];
  /** Those who stand at the kerb while their driver is at a door: where, and metres from the middle of the road to their side. */
  readonly parked: { line: Line; dir: number; s: number; len: number; edge: number }[] = [];
  /** Metres that the one who drives right now has left up to the place where it waits before it goes past one of them. */
  private holds = Infinity;
  /** Everything on the asphalt that is no car: wrecks and crates first, then the guests. */
  private readonly things: Thing[] = [];
  private littered = 0;
  private filled = 0;
  /** Those with a siren on. */
  private readonly sirens: Car[] = [];
  /** Where a car would be, and what is in its way there. */
  private readonly probe = new Box();
  private readonly other = new Box();
  private what: Thing | null = null;
  readonly visits: Visits;

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    max = 90,
  ) {
    this.saddles = new Saddles(world, rng);
    for (let k = 0; k < max; k++) this.cars.push(new Car());
    this.visits = new Visits(world, this.cars, sinks, (o, vx, vz) => this.shove(o, vx, vz));
  }

  get count(): number {
    let n = 0;
    for (const c of this.cars) if (c.active && !c.hunter) n++;
    return n;
  }

  update(dt: number, env: TrafficEnv): void {
    let alive = 0;
    this.filled = 0;
    for (const o of this.world.strays) {
      if (o.stands || (o.need < HINDERS && o.arch !== ARCH.trestle && !saddled(o.arch.key)) || o.arch.cat === 'people' || this.guests.some((g) => g.obj === o)) continue;
      // A fallen lamp has its foot on the pavement and its head on the road.
      const lies = this.world.solids.of(o);
      if (lies ? this.world.cutter.ridden(lies.x, lies.z, Math.max(lies.hw, lies.hd)) : this.world.cutter.ridden(o.x, o.z, o.reach)) this.note(o);
    }
    this.littered = this.filled;
    for (const g of this.guests) this.note(g.obj, g);
    for (const c of this.cars) if (c.active && c.tow) this.note(c.tow.obj, c.tow);
    this.sirens.length = 0;
    for (const c of this.cars) if (c.active && c.rushing) this.sirens.push(c);
    this.visits.people = this.people;
    this.visits.guests = this.guests;
    this.visits.trams = this.trams;
    this.visits.update(env, this.target);
    for (const c of this.cars) {
      if (!c.active) continue;
      this.drive(c, dt, env);
      if (c.tow && dt > 0) this.haul(c.tow, dt);
      const o = c.obj;
      const far = Math.hypot(o.x - env.x, o.z - env.z);
      // On its way out and out of sight: somebody else can have the place.
      const leaving = !c.hunter && !c.duty && !c.visit && c.turn < 0 && c.dwell < 0 && (o.x - env.x) * Math.sin(c.yaw) + (o.z - env.z) * Math.cos(c.yaw) > 0;
      if (far > (leaving ? env.range * 0.9 + 6 : env.range * 1.18 + 12) && this.world.hidden(o.x, o.z, o.reach, o.arch.h) && (!c.tow || this.world.hidden(c.tow.obj.x, c.tow.obj.z, c.tow.obj.reach, c.tow.obj.arch.h))) {
        this.saddles.vanish(o);
        this.world.destroy(o);
        if (c.tow) this.world.destroy(c.tow.obj);
        c.tow = null;
        c.active = false;
      } else if (!c.hunter) alive++;
    }
    this.collide();
    for (let tries = 0; tries < 8 && alive < this.target; tries++) if (this.spawn(env, 0.7)) alive++;
  }

  private note(o: Obj, from: Guest | null = null): void {
    const t = (this.things[this.filled++] ??= { obj: o, box: new Box(), vx: 0, vz: 0, from });
    t.obj = o;
    t.from = from;
    t.vx = from?.vx ?? 0;
    t.vz = from?.vz ?? 0;
    const lies = this.world.solids.of(o);
    const { box } = t;
    if (!lies) cover(o, box);
    else {
      box.x = lies.x;
      box.z = lies.z;
      box.fx = lies.fx;
      box.fz = lies.fz;
      box.hw = lies.hw;
      box.hd = lies.hd;
    }
  }

  /** Fills the streets at the start of a run. */
  prefill(env: TrafficEnv): void {
    for (let k = 0; k < this.target * 4 && this.count < this.target; k++) this.spawn(env, 0.12);
  }

  /** It is no longer driven. Whoever sat on it, in the open, comes off with the speed it had, or the one given. */
  release(c: Car, vx = Math.sin(c.yaw) * c.v, vz = Math.cos(c.yaw) * c.v): void {
    c.active = false;
    c.pass = c.over = false;
    this.unhook(c);
    if (saddled(c.obj.arch.key)) this.saddles.spill(c.obj, vx, vz);
  }

  /** Something new hangs on its hook, straight behind it. */
  hitch(c: Car, { whole, behind, hitch }: Pair): void {
    const { x, z, sx } = c.obj;
    c.tow = new Tow(this.world.spawn(ARCH[behind], x, z, c.yaw, sx, sx, sx, paint(this.rng, behind, 0), State.Driven), c, hitch);
    c.tow.obj.pair = whole;
    c.wide = Math.max(c.wide, c.tow.wide);
  }

  /** The hook lets go. What hung on it rolls on for a little, or stands there on its own legs, like any car that was left behind. */
  unhook(c: Car, vx = c.tow?.vx ?? 0, vz = c.tow?.vz ?? 0): Obj | null {
    const { tow } = c;
    c.tow = null;
    if (!tow) return null;
    c.wide = c.obj.arch.w * c.obj.sx;
    // It may be the one that falls.
    if (tow.obj.state !== State.Driven) return null;
    const { obj: o, box } = tow;
    const stands = this.world.spawn(o.arch, o.x, o.z, Math.atan2(box.fx, box.fz), o.sx, o.sy, o.sz, o.tint | LEGS, State.Still);
    stands.pair = o.pair;
    this.world.destroy(o);
    if (vx * vx + vz * vz > 1) this.shove(stands, vx * 0.6, vz * 0.6);
    else this.world.abandon(stands);
    return stands;
  }

  /** Whose car, or what it pulls, covers this ground? */
  holder(b: Box): Car | null {
    for (const c of this.cars) if (c.active && c.box === b) return c;
    for (let k = this.littered; k < this.filled; k++) {
      const { box, from } = this.things[k]!;
      if (box === b) return from instanceof Tow && from.car.tow === from ? from.car : null;
    }
    return null;
  }

  /** Nobody drives what covers this ground any more: the car, or only what it pulls. Returns what stands there now. */
  leave(c: Car, b: Box): Obj | null {
    if (c.box !== b) return this.unhook(c, 0, 0);
    this.release(c);
    return c.obj;
  }

  /**
   * Everybody on the road goes past something that may take them: `takes` gets the thing and its speed, and says whether it did.
   * What is pulled goes alone, and then the car in front drives on.
   */
  offer(takes: (o: Obj, vx: number, vz: number) => boolean): void {
    for (const c of this.cars) {
      if (!c.active) continue;
      if (c.tow && takes(c.tow.obj, c.tow.vx, c.tow.vz)) this.unhook(c);
      if (takes(c.obj, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v)) this.release(c);
    }
  }

  /** Falls over: nobody holds it any more. */
  topple(c: Car): void {
    const vx = Math.sin(c.yaw) * c.v;
    const vz = Math.cos(c.yaw) * c.v;
    this.release(c, vx, vz);
    // Never quite straight on, or it would stay on its wheels.
    const side = this.rng.chance(0.5) ? 1.2 : -1.2;
    this.shove(c.obj, vx * 0.6 + Math.cos(c.yaw) * side, vz * 0.6 - Math.sin(c.yaw) * side);
  }

  /** The one who drove this has gone down alone. */
  unmanned(o: Obj): void {
    for (const c of this.cars) if (c.active && c.obj === o) this.topple(c);
  }

  /** Is this car on that stretch of road, going that way? */
  private static on(c: Car, line: Line, dir: number, lane: number): boolean {
    return c.active && c.line === line && c.dir === dir && c.lane === lane;
  }

  /** Metres that the junction behind and the one ahead take away from a line. */
  clear(line: Line, dir: number, ahead: boolean): number {
    const start = dir > 0 !== ahead;
    const j = this.world.cutter.junction(start ? line.a : line.b);
    for (const a of j.arms) if (a.line === line && a.start === start) return a.clear;
    return 0;
  }

  spawn(env: TrafficEnv, from: number, hunter = false, scale = 1, call: CallUp | null = null): Car | null {
    const { rng, world } = this;
    const c = this.cars.find((k) => !k.active && !k.kept);
    if (!c) return null;
    const a = rng.range(0, 6.283);
    const d = env.range * rng.range(from, 1.02);
    const roads = world.cutter.lines(env.x + Math.cos(a) * d, env.z + Math.sin(a) * d).filter((l) => ROADS[l.kind] && !l.foot && !(l.free && l.length <= INSIDE && inner(l)));
    if (roads.length === 0) return null;
    let line = rng.pick(roads);
    if (!hunter && !call && this.closed(line)) return null;
    // Out in the country there is less going on.
    if (line.kind === 'lane' && !hunter && !call && rng.chance(0.6)) return null;
    // And where the tram has the same lane.
    if (mixed(line) && !hunter && !call && rng.chance(FEWER)) return null;
    let dir = rng.chance(0.5) ? 1 : -1;
    let route: Route | null = null;
    let leg = -1;
    let key: ArchKey = 'mixer';
    let tint: number = DEPARTMENT.mixer;
    if (call) ({ key, tint } = call);
    else if (!hunter) ({ key, tint } = cast(rng, world, line));
    if (!call && !hunter && key !== 'bus' && !HEAVIES.has(key) && line.kind !== 'lane' && this.delivers(line) && rng.chance(FREIGHT)) {
      key = 'truck';
      tint = paint(rng, 'truck');
    }
    if (key === 'bus') {
      // Only where a bus line runs, and not two of the same line behind each other.
      const ways = roads.flatMap((l) => world.cutter.buses(l));
      const w = ways.length === 0 ? null : world.plan.buses ? often(rng, ways) : rng.pick(ways);
      if (!w || this.cars.some((o) => o.active && o.route?.number === w.route.number && Math.hypot(o.obj.x - env.x - Math.cos(a) * d, o.obj.z - env.z - Math.sin(a) * d) < 130)) {
        ({ key, tint } = cast(rng, world, line, false));
      } else {
        ({ route, leg } = w);
        const on = route.legs[leg]!;
        line = on.line!;
        ({ dir } = on);
        ({ tint } = route);
      }
    }
    // From the inner lane it is never far to the middle of the road.
    const lane = call ? 0 : key === 'bus' ? line.lanes - 1 : rng.int(line.lanes);
    // What the traffic draws as a pair is two things on the road.
    const pair = PULLED[key];
    const arch = ARCH[key === 'bus' && world.plan.buses ? 'straitbus' : (pair?.front ?? key)];
    const len = arch.d * scale;
    const wide = Math.max(arch.w, pair ? ARCH[pair.behind].w : 0) * scale;
    const span = pair ? spanOf(key) : len;
    const tail = span - len / 2;
    const lo = this.clear(line, dir, false) + tail + 0.5;
    const hi = line.length - this.clear(line, dir, true) - Math.max(this.back(line, dir), boxAt(line, dir < 0)) - len / 2 - 1.5;
    if (hi <= lo || (span > 7 && line.kind === 'lane')) return null;
    const s = rng.range(lo, hi);
    for (const o of this.cars) if (Traffic.on(o, line, dir, lane) && Math.abs(o.s - s) < (o.s > s ? o.tail + len / 2 : o.len / 2 + tail) + 3) return null;
    const [px, pz, dx, dz] = ride(line, dir, s, laneAt(line, lane) + (line.profile === 'tram' ? bentAt(dir, dir > 0 ? s : line.length - s, world.cutter.bays(line)) : 0));
    if (Math.hypot(px - env.x, pz - env.z) > env.range * 1.15 + 8) return null;
    // Whoever is called sets out in the right direction.
    if (call && (call.duty.x - px) * dx + (call.duty.z - pz) * dz < 0) return null;
    if (call?.choosy && away([px, pz, call.duty.x, call.duty.z], env.x, env.z) < Math.min(env.r + DETOUR, Math.hypot(call.duty.x - env.x, call.duty.z - env.z) - 1)) return null;
    // Whoever starts out of sight should come into sight: most drive towards the hole.
    if (from > 0.5 && !call && (env.x - px) * dx + (env.z - pz) * dz < 0 && !rng.chance(0.12)) return null;
    if (from > 0.5 && !world.hidden(px, pz, tail + 1, arch.h * scale)) return null;
    const back = tail - len / 2;
    if (!this.vacant(px - (dx * back) / 2, pz - (dz * back) / 2, dx, dz, span, wide, line)) return null;
    this.begin(c, line, dir, lane, s, len, wide);
    c.top = topOf(key) * rng.range(0.9, 1.1);
    c.duty = call?.duty ?? null;
    c.fresh = true;
    c.hunter = hunter;
    c.route = route;
    c.leg = leg;
    c.yaw = Math.atan2(dx, dz);
    c.obj = world.spawn(arch, px, pz, c.yaw, scale, scale, scale, tint, State.Driven);
    c.obj.riders = call ? call.riders : aboard(rng, key);
    if (arch === ARCH.straitbus) c.obj.line = `${route!.number}`;
    this.settleIn(c);
    if (pair) this.hitch(c, pair);
    if (saddled(key)) {
      // They count as people of their own.
      c.obj.riders = 0;
      this.saddles.mount(c.obj, seatsOf(key) > 1 && rng.chance(PAIRS) ? 2 : 1);
    }
    return c;
  }

  /** Is one of the blocks beside this road a part of a harbour? Asks nothing that would have to be planned first. */
  private delivers(line: Line): boolean {
    const { plan } = this.world.cutter;
    return [line.right, line.left].some((b) => b !== null && plan.areaOf(b) === 'harbour');
  }

  /** Is there a yard with docks on this road, on the right of whoever drives in this direction? */
  private docks(line: Line, dir: number): boolean {
    const { cutter } = this.world;
    return this.delivers(line) && cutter.drives(line).some((d) => d.side === dir && cutter.yard(d)?.stands[0]?.kind === 'dock');
  }

  /** A place in the traffic for somebody new, who drives and has nothing special to do. */
  private begin(c: Car, line: Line, dir: number, lane: number, s: number, len: number, wide: number): void {
    c.active = true;
    c.line = line;
    c.dir = dir;
    c.lane = lane;
    c.s = s;
    c.v = 5;
    c.top = 9.4;
    c.len = len;
    c.wide = wide;
    c.pass = c.over = false;
    c.stuck = 0;
    c.foe = null;
    c.duty = null;
    c.visit = c.scouted = null;
    this.visits.fresh(c);
    c.tow = null;
    c.fresh = c.errand = false;
    c.stop = Infinity;
    c.aside = false;
    c.side = c.gave = c.deaf = c.dodge = c.retreat = c.since = c.vain = 0;
    c.bars = null;
    c.next = null;
    c.turn = -1;
    c.forked = false;
    c.gear = 1;
    c.waited = c.queued = c.ceded = c.due = 0;
    c.hunter = false;
    c.halt = null;
    c.looked = false;
    c.dwell = -1;
    c.route = null;
    c.leg = -1;
    c.blind = c.quick = false;
    c.doors = c.crash = c.spared = c.tangled = c.bank = 0;
    c.swing = c.jammed = c.lost = c.mull = c.peer = c.past = c.held = c.blocked = c.faced = c.shock = c.honk = 0;
    c.pull = c.traced = c.out = keep(c, line, lane) + this.bent(c, 0);
  }

  /** The road that ends close to a place, seen from its end, with room for a car of this length on it. */
  entry(x: number, z: number, len: number): Entry | null {
    let best: Entry | null = null;
    let near = ENTRY;
    for (const line of this.world.cutter.lines(x, z)) {
      if (!ROADS[line.kind] || line.foot || (line.free && line.length <= INSIDE && inner(line))) continue;
      for (const dir of [1, -1]) {
        const end = dir > 0 ? line.a : line.b;
        const d = Math.hypot(end.x - x, end.z - z);
        const s = this.clear(line, dir, false) + len / 2 + 1.5;
        if (d >= near || roads(end) > 1 || s + len > line.length - this.clear(line, dir, true)) continue;
        near = d;
        best = { line, dir, s };
      }
    }
    return best;
  }

  /** The road that crosses the way of somebody who comes from a place in this direction, where a way in opens onto it, and turns to the right there: with room for a car of this length on it, `TURN_IN` metres further on. */
  goingPast(x: number, z: number, dx: number, dz: number, len: number): Entry | null {
    let best: Entry | null = null;
    let near = GOES_PAST;
    for (const line of this.world.cutter.lines(x + dx * GOES_PAST * 0.8, z + dz * GOES_PAST * 0.8)) {
      if (!ROADS[line.kind]) continue;
      for (const dir of [1, -1]) {
        const off = laneAt(line, 0);
        for (let s = 0; s <= line.length; s += 0.5) {
          const [px, pz, fx, fz] = ride(line, dir, s, off);
          const on = (px - x) * dx + (pz - z) * dz;
          // It has to go to the right, seen from there.
          if (on <= 0 || on >= near || Math.abs((pz - z) * dx - (px - x) * dz) > 0.5 || fz * dx - fx * dz < 0.7) continue;
          const from = dir > 0 ? s : line.length - s;
          if (!this.world.cutter.drives(line).some((d) => d.side === dir && Math.abs(d.s - from) < d.wide)) continue;
          const to = s + TURN_IN;
          if (to - len < this.clear(line, dir, false) || to + len > line.length - this.clear(line, dir, true)) continue;
          near = on;
          best = { line, dir, s: to };
        }
      }
    }
    return best;
  }

  /** Where a car stands that comes in there, and which way it looks. */
  lane(e: Entry, wide: number): [number, number, number, number] {
    const at = laneAt(e.line, 0);
    return ride(e.line, e.dir, e.s, at + Math.max(0, wide / 2 + MARGIN - at));
  }

  /** Somebody from outside the streets, who has come to that place at this pace, drives on in the traffic. False while there is no room. */
  join(o: Obj, e: Entry, v: number): boolean {
    // Not the place of somebody who has parked and is at a door.
    const c = this.cars.find((k) => !k.active && !k.kept);
    if (!c) return false;
    cover(o, this.probe);
    // Those who stand behind it have left some room.
    this.probe.hd += 0.3;
    if (this.touching(this.probe) > 0) return false;
    this.begin(c, e.line, e.dir, 0, e.s, o.arch.d * o.sz, o.arch.w * o.sx);
    c.v = v;
    c.obj = o;
    this.settleIn(c);
    return true;
  }

  /** Is there room for a new car, with everybody around it far enough away to notice it? */
  private vacant(x: number, z: number, dx: number, dz: number, len: number, wide: number, line: Line): boolean {
    const b = this.probe;
    b.x = x;
    b.z = z;
    b.fx = dx;
    b.fz = dz;
    b.hw = wide / 2;
    b.hd = len / 2 + ARRIVAL;
    for (const o of this.cars) {
      if (!o.active) continue;
      if (depth(b, o.box) > 0) return false;
      // On its way out of a junction or of a yard, and into this road.
      if (((o.turn >= 0 && o.next === line) || (o.visit?.off && o.visit.out.line === line)) && Math.hypot(o.box.x - x, o.box.z - z) < (len + o.span) / 2 + ARRIVAL * 2) return false;
    }
    for (let k = 0; k < this.filled; k++) if (depth(b, this.things[k]!.box) > 0) return false;
    return true;
  }

  /** Metres by which cars stop further back at the start and at the end of a road, because long ones swing across its last piece when they turn in. */
  private readonly swept = new WeakMap<Line, [number, number]>();

  private back(line: Line, dir: number): number {
    return this.swept.get(line)?.[dir > 0 ? 1 : 0] ?? 0;
  }

  /** Looks how much room a long vehicle needs on the other side of the road that it is about to turn into. */
  private learn(c: Car): void {
    const next = c.next!;
    const dir = -c.nextDir;
    if (c.way === 0 || next === c.line) return;
    const b = this.other;
    const end = next.length - this.clear(next, dir, true) - 1 - USUAL / 2;
    this.unfold(c);
    let by = 0;
    for (; by < SWEEP; by += 0.5) {
      glide(next, dir, end - by, laneAt(next, 0), b);
      b.hw = WIDE / 2;
      b.hd = USUAL / 2;
      if (!this.crosses(c, b, NARROW) && !this.unfolds(c, b, NARROW)) break;
    }
    if (by <= this.back(next, dir)) return;
    // Not where the road is too short for it.
    if (end - by < next.length / 2) {
      c.tight = true;
      return;
    }
    const both = this.swept.get(next) ?? [0, 0];
    both[dir > 0 ? 1 : 0] = by;
    this.swept.set(next, both);
  }

  // The way of a long vehicle from the end of its turn until it is straight again.
  private readonly unfolding = Array.from({ length: UNFOLD }, () => new Box());
  private readonly swerve: Drift = { off: 0, slope: 0 };

  private unfold(c: Car): void {
    const { spot, swerve } = this;
    const next = c.next!;
    const out = this.clear(next, c.nextDir, false);
    const n = (POINTS - 1) * 2;
    swerve.off = this.lean(c);
    swerve.slope = 0;
    let [x, z, fx, fz] = [c.path[n]!, c.path[n + 1]!, c.nose[n]!, c.nose[n + 1]!];
    for (let k = 0; k < UNFOLD; k++) {
      veer(swerve, 0, 1, TURNING, c.body);
      glide(next, c.nextDir, out + k + 1, laneAt(next, c.nextLane) + swerve.off, spot);
      const b = this.unfolding[k]!;
      [b.fx, b.fz] = [fx, fz];
      trail(b, c.body.rear, spot.x - x, spot.z - z);
      [x, z, fx, fz] = [spot.x, spot.z, b.fx, b.fz];
      b.x = x;
      b.z = z;
    }
  }

  /** Would it touch this on those metres? */
  private unfolds(c: Car, o: Box, apart: number): boolean {
    for (const b of this.unfolding) {
      b.hw = c.wide / 2 + apart;
      b.hd = c.len / 2 + apart;
      if (depth(b, o) > 0) return true;
    }
    return false;
  }

  /** Is there a fire beside this road? What fell down lies on it, and the engine needs it. */
  burns(l: Line): boolean {
    return this.fires.some((f) => f.active && away(l.pts, f.x, f.z) < l.half + f.size + SMOKE);
  }

  /** Does the hole lie on all the other roads, too large to creep across? Then nobody drives in to stand there in everybody's way. */
  private walled(c: Car, j: Junction, env: TrafficEnv): boolean {
    if (c.duty || c.hunter || env.r < c.obj.arch.w * c.obj.sx * 0.8) return false;
    for (const a of j.arms) {
      if (a.line === c.line && a.start === c.dir < 0) continue;
      for (let k = 0; k < a.line.lanes; k++) if (!sunken(j, a, laneAt(a.line, k), c.wide, c.span, env)) return false;
    }
    return true;
  }

  /** Does the hole lie where this road begins, so that whoever wants to go there would have to stand in the junction? */
  private holed(j: Junction, a: Arm, c: Car, env: TrafficEnv): boolean {
    if (this.burns(a.line)) return true;
    for (let k = 0; k < a.line.lanes; k++) if (sunken(j, a, laneAt(a.line, k), c.wide, c.span, env)) return true;
    return false;
  }

  private choose(c: Car, j: Junction, env: TrafficEnv): void {
    const { rng } = this;
    c.blind = j.signal && !c.hunter && !c.duty && rng.chance(BLIND) && this.cars.filter((o) => o.active && o.crash > 0).length < CRASHES;
    c.quick = rng.chance(QUICK);
    // A bus knows its way. After waiting too long it looks for another one.
    const then = c.route && c.leg >= 0 && c.waited === 0 ? after(c.route, c.leg) : -1;
    const plan = then >= 0 ? c.route!.legs[then]! : null;
    const from = j.arms.find((a) => a.line === c.line && a.start === c.dir < 0)!;
    let best = from;
    let way = 2;
    let score = -Infinity;
    for (const a of j.arms) {
      if (a === from) continue;
      // Only those who are called drive in among the people.
      if (a.line.foot && !c.line.foot && !c.duty && !c.hunter) continue;
      const dot = -(from.dx * a.dx + from.dz * a.dz);
      const right = -(from.dx * a.dz - from.dz * a.dx);
      const w = dot > 0.8 ? 0 : right > 0 ? 1 : -1;
      let v = rng.next() + (w === 0 ? 0.55 : 0);
      const goal = c.duty ?? (c.hunter ? env : null);
      if (goal) {
        const end = a.start ? a.line.b : a.line.a;
        v = -Math.hypot(end.x - goal.x, end.z - goal.z) + rng.next() * 12;
        // That way did not open up. Rather a detour than no help at all.
        if (c.duty && c.waited > STUBBORN && a.line === c.next) v -= 45;
        // Nor does one that the hole has cut in two, unless the hole is what they come for.
        if (c.duty && away(a.line.pts, env.x, env.z) < env.r && Math.hypot(goal.x - env.x, goal.z - env.z) > env.r) v -= 60;
      } else {
        // On avenues the inner lane goes straight or left, the outer lane straight or right.
        if (c.line.lanes > 1 && j.arms.length > 2 && ((w === 1 && c.lane === 0) || (w === -1 && c.lane > 0))) v -= 3;
        if (a.line.kind === 'lane') v -= c.span > 7 ? 6 : 0.3;
        if (mixed(a.line)) v -= DETER;
        if (this.closed(a.line) || a.line.foot) v -= 40;
        if (plan) v += plan.line === a.line && plan.dir === (a.start ? 1 : -1) ? 20 : 0;
        else if (c.route && this.leg(c.route, a.line, a.start ? 1 : -1) >= 0) v += 6;
        else v += this.visits.lure(c, a.line, a.start ? 1 : -1);
        if (this.holed(j, a, c, env)) v -= 3.5;
        if (c.obj.arch === ARCH.truck && this.docks(a.line, a.start ? 1 : -1)) v += DELIVERY;
      }
      // Inside of a junction of several nodes one takes the next way out, and otherwise goes straight on. Nobody goes round and round. For a bus its line counts more.
      if (from.inner && !goal) v += a.inner ? (w === 0 ? 2 : 0) : c.route ? 3 : 12;
      // Nobody drives into a dead end without a reason, nor where the vehicle hardly fits.
      if (roads(a.start ? a.line.b : a.line.a) < 2) v -= 4;
      if (a.line.length - a.clear * 2 < c.span + 2) v -= 2;
      if (v > score) {
        score = v;
        best = a;
        way = w;
      }
    }
    c.next = best.line;
    c.nextDir = best.start ? 1 : -1;
    c.way = way;
    const { lanes } = best.line;
    if (lanes === 1 || c.duty) c.nextLane = 0;
    // Buses keep to the kerb, and so do lorries that may turn in.
    else if (serves(c.obj) || (c.obj.arch === ARCH.truck && this.docks(best.line, c.nextDir))) c.nextLane = lanes - 1;
    else if (j.arms.length < 3) c.nextLane = Math.min(c.lane, lanes - 1);
    else c.nextLane = way > 0 ? lanes - 1 : way < 0 ? 0 : Math.min(c.lane, lanes - 1);
    this.trace(c);
    c.tight = false;
    if (c.span > LENGTHY) this.learn(c);
  }

  /** Number of the leg of a bus line on this road in this direction, or -1. In a real city the way back has the same number, but it is another way. */
  private leg(route: Route, line: Line, dir: number): number {
    for (const w of this.world.cutter.buses(line)) if ((route.open ? w.route === route : w.route.number === route.number) && w.route.legs[w.leg]!.dir === dir) return w.leg;
    return -1;
  }

  // Ends of the way through a junction and the directions there.
  private ax = 0;
  private az = 0;
  private bx = 0;
  private bz = 0;
  private adx = 0;
  private adz = 0;
  private bdx = 0;
  private bdz = 0;
  private pull = 0;
  private readonly behind: Pose = { x: 0, z: 0, fx: 0, fz: 1 };

  private ends(c: Car, from: number, to: number): void {
    const next = c.next!;
    const { spot } = this;
    glide(c.line, c.dir, c.line.length - from, laneAt(c.line, c.lane) + c.pull, spot);
    ({ x: this.ax, z: this.az, fx: this.adx, fz: this.adz } = spot);
    glide(next, c.nextDir, to, laneAt(next, c.nextLane) + this.lean(c), spot);
    ({ x: this.bx, z: this.bz, fx: this.bdx, fz: this.bdz } = spot);
    if (c.forked) ({ x: this.ax, z: this.az, fx: this.adx, fz: this.adz } = c.fork);
    else if (c.drift.slope !== 0) {
      // Still on its way to the side: the curve goes on from there.
      const { slope } = c.drift;
      const [x, z] = [this.adx - this.adz * slope, this.adz + this.adx * slope];
      const l = Math.sqrt(x * x + z * z);
      this.adx = x / l;
      this.adz = z / l;
    }
    const d = Math.hypot(this.bx - this.ax, this.bz - this.az);
    this.pull = c.way === 2 ? Math.max(3.5, d) : d * 0.4;
    if (c.way === 2 && turning(c.ahead)) {
      // Once round the turning circle: out to the right, and back from the left.
      const [x, z] = [this.adx, this.adz];
      this.adx = x * 0.8 - z * 0.6;
      this.adz = z * 0.8 + x * 0.6;
      this.bdx = -x * 0.8 - z * 0.6;
      this.bdz = -z * 0.8 + x * 0.6;
      // In a real city there is only the end of the street.
      this.pull = 11 * (round(c.ahead) / TURNING_CIRCLE);
    }
  }

  /** How far to the side it comes out of a junction. Who is in the middle of one road ends up in the middle of the next. */
  private lean(c: Car): number {
    // Settled as soon as it is in there, whatever happens to it on the way. A siren settles it before.
    if (c.turn >= 0 || c.rushing) return c.out;
    return Math.max(c.pull, keep(c, c.next!, c.nextLane) + hug(c));
  }

  /** Works out the way through the junction and its length. */
  private trace(c: Car): void {
    this.ends(c, this.clear(c.line, c.dir, true), this.clear(c.next!, c.nextDir, false));
    const { path, nose } = c;
    const b = this.probe;
    b.fx = this.adx;
    b.fz = this.adz;
    const { tow } = c;
    let length = 0;
    for (let k = 0; k < POINTS; k++) {
      const [x, z] = this.bend(k / (POINTS - 1));
      b.x = x;
      b.z = z;
      path[k * 2] = x;
      path[k * 2 + 1] = z;
      if (k > 0) {
        const dx = x - path[k * 2 - 2]!;
        const dz = z - path[k * 2 - 1]!;
        length += Math.sqrt(dx * dx + dz * dz);
        trail(b, c.body.rear, dx, dz);
      }
      nose[k * 2] = b.fx;
      nose[k * 2 + 1] = b.fz;
      if (tow && k === 0) tow.start(this.behind, b, c.forked);
      else tow?.next(k, this.behind, b);
    }
    // What it pulls is still in there when the car is out.
    for (let k = POINTS; tow && k < POSES; k++) {
      b.x += this.bdx * BEYOND;
      b.z += this.bdz * BEYOND;
      trail(b, c.body.rear, this.bdx * BEYOND, this.bdz * BEYOND);
      tow.next(k, this.behind, b);
    }
    c.turnLen = length;
    c.traced = c.pull;
  }

  /** Where somebody is going to stand who drives straight on to the junction ahead. */
  private standing(c: Car, by: number, b: Box): void {
    b.hw = c.wide / 2;
    b.hd = c.len / 2;
    glide(c.line, c.dir, c.s + by, laneAt(c.line, c.lane) + c.pull, b);
  }

  /** The place and the direction of the nose at a point of the way through the junction. */
  private along(c: Car, at: number, b: Box): void {
    const p = c.path;
    const n = c.nose;
    const k = Math.min(POINTS - 2, Math.floor(at)) * 2;
    const u = at - k / 2;
    b.x = p[k]! + (p[k + 2]! - p[k]!) * u;
    b.z = p[k + 1]! + (p[k + 3]! - p[k + 1]!) * u;
    const fx = n[k]! + (n[k + 2]! - n[k]!) * u;
    const fz = n[k + 1]! + (n[k + 3]! - n[k + 1]!) * u;
    const l = Math.sqrt(fx * fx + fz * fz) || 1;
    b.fx = fx / l;
    b.fz = fz / l;
  }

  // What one car is going to do: a place for each `pace` metres of its way, worked out as far as somebody asks.
  private readonly way = new Float64Array(WAY * 4);
  private known = 0;
  private pace = LOOK;
  private who!: Car;
  private enter = 0;
  private readonly sim = new Box();
  private readonly spot = new Box();
  private readonly shift: Drift = { off: 0, slope: 0 };
  private readonly around = new Turnabout();
  private readonly onward = new Traveller();

  /** From now on `reach` is about this car, from where it is and with what it steers for. */
  private expect(c: Car): void {
    this.who = c;
    this.known = 0;
    const { sim, shift } = this;
    sim.x = c.box.x;
    sim.z = c.box.z;
    sim.fx = c.box.fx;
    sim.fz = c.box.fz;
    shift.off = c.drift.off;
    shift.slope = c.drift.slope;
    this.pace = c.swing > 0 || c.inside ? CLOSER : LOOK;
    if (c.swing > 0) this.around.copy(c.about);
    else if (c.inside) this.onward.copy(c.visit!.road);
  }

  /** Where the car is going to be, `k` looks further on, in the first free box. Beyond the end of a turn it stays there. */
  private reach(k: number, b: Box): void {
    const { way, who: c, sim, spot } = this;
    while (this.known < k) {
      const by = ++this.known * this.pace;
      if (c.swing > 0 || c.inside) {
        const around = c.swing > 0 ? this.around : this.onward;
        for (let left = this.pace; left > 0.01 && !around.done;) left -= around.step(left, c.body);
        sim.x = around.x;
        sim.z = around.z;
        sim.fx = around.fx;
        sim.fz = around.fz;
      } else {
        const t = c.turn >= 0 ? c.turn + by : c.s + by - this.enter;
        const next = c.next;
        if (t < 0 || !next) {
          veer(this.shift, c.aim, this.pace, c.v, c.body);
          glide(c.line, c.dir, c.s + by, laneAt(c.line, c.lane) + this.shift.off, spot);
        } else if (t < c.turnLen) this.along(c, (t / c.turnLen) * (POINTS - 1), spot);
        else glide(next, c.nextDir, this.clear(next, c.nextDir, false) + t - c.turnLen, laneAt(next, c.nextLane) + this.lean(c), spot);
        trail(sim, c.body.rear, spot.x - sim.x, spot.z - sim.z);
        sim.x = spot.x;
        sim.z = spot.z;
      }
      const i = this.known - 1;
      way[i * 4] = sim.x;
      way[i * 4 + 1] = sim.z;
      way[i * 4 + 2] = sim.fx;
      way[i * 4 + 3] = sim.fz;
    }
    const i = (k - 1) * 4;
    b.x = way[i]!;
    b.z = way[i + 1]!;
    b.fx = way[i + 2]!;
    b.fz = way[i + 3]!;
  }

  /**
   * Metres that a car can go on before it touches anything: other cars, wrecks, the crawler, what slides over
   * the road. Leaves what it is in `foe` or `what`. Whoever stands inside something may drive out of it, not further in.
   */
  private sight(c: Car, least = 0): number {
    const looks = Math.min(WAY / 2, Math.ceil((Math.max(least, (c.v * c.v) / (2 * SOFT)) + BUMPER) / this.pace) + 1);
    const far = c.box.hd + looks * this.pace;
    let gap = Infinity;
    c.foe = null;
    this.what = null;
    const { x, z } = c.box;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      // Whoever turns round swings out, and waits for those who come past.
      const past = (c.swing > 0 || c.inside) && o.swing <= 0 && !o.inside && o.v > 0.5;
      // Those who come towards each other share the distance between them.
      const facing = !past && o.v > 0.5 && o.gear * c.gear * (o.box.fx * c.box.fx + o.box.fz * c.box.fz) < -0.5;
      const r = (facing ? far * 2 : far) + o.box.hd + o.box.hw + (past ? o.v * MOMENT : 0);
      const dx = o.box.x - x;
      const dz = o.box.z - z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      // Not everybody looks where a light is missing.
      if (c.blind && c.turn >= 0 && o.line !== c.line && o.spared <= 0) continue;
      // Two who drive may brush past each other in a tight junction, or neither would ever get out of it. Not where one comes out of a yard.
      const exact = c.inside || o.inside || c.swing > 0 || o.swing > 0;
      const g = facing ? this.until(c, o.box, looks * 2, exact) / 2 : this.until(c, past ? this.passing(o) : o.box, looks, exact);
      if (g >= gap) continue;
      gap = g;
      c.foe = o;
    }
    for (let k = 0; k < this.filled; k++) {
      const t = this.things[k]!;
      if (t.from instanceof Tow && (t.from === c.tow || t.from.car.tow !== t.from || (c.blind && c.turn >= 0 && t.from.car.line !== c.line && t.from.car.spared <= 0))) continue;
      const r = far + t.box.hd + t.box.hw;
      const dx = t.box.x - x;
      const dz = t.box.z - z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      // The same for whoever moves on as well, and for bicycles and lamps, which give way. A car that stands there after an accident does not.
      const wreck = t.from === null && t.obj.arch.cat === 'vehicles' && !saddled(t.obj.arch.key);
      const g = this.until(c, t.box, looks, wreck || c.inside || c.swing > 0);
      if (g >= gap) continue;
      gap = g;
      // Who pulls it is the one to deal with.
      const tow = t.from instanceof Tow ? t.from : null;
      c.foe = tow ? tow.car : null;
      this.what = tow ? null : t;
    }
    return gap;
  }

  /** Metres along the way of a car until it gets into this box, or deeper into it. */
  private until(c: Car, o: Box, looks: number, exact: boolean): number {
    const b = this.probe;
    // What it pulls has to get past as well. In a bend that goes a way of its own.
    const wide = c.tow && c.turn < 0 && c.swing <= 0 && !c.inside ? Math.max(c.box.hw, c.tow.box.hw) : c.box.hw;
    let now = depth(c.box, o);
    if (wide > c.box.hw) {
      Object.assign(b, c.box);
      b.hw = wide;
      now = depth(b, o);
    }
    const limit = Math.max(GRAZE, now + 0.02);
    // They touch already. Past something in front of it there is no way, however shallow it is.
    const stop = now > GRAZE && ((o.x - c.box.x) * c.box.fx + (o.z - c.box.z) * c.box.fz) * c.gear > c.box.hd / 2;
    b.hw = wide;
    b.hd = c.box.hd;
    for (let k = 1; k <= looks; k++) {
      this.reach(k, b);
      const d = depth(b, o);
      // A corner that comes out of a yard can be in and out again between two looks.
      const brush = d <= limit && c.inside && this.between(c, o, k, 0.5) > limit;
      if (d > limit || brush) return Math.max(0, (exact ? this.contact(c, o, k, limit, brush ? 0.5 : 1) : k * this.pace - Math.min(this.pace, d)) - (c.swing > 0 || c.inside ? CLOSE : BUMPER));
      if (stop && k === 1 && d > now - 0.01) return 0;
    }
    return Infinity;
  }

  /** Between two looks: the metres at which it touches. A corner that it meets at a slant is hardly inside after a whole step. */
  private contact(c: Car, o: Box, k: number, limit: number, within: number): number {
    let lo = 0;
    for (let by = within / 2; by > 0.05; by /= 2) if (this.between(c, o, k, lo + by) <= limit) lo += by;
    return (k - 1 + lo) * this.pace;
  }

  /** How deep it is in a box when it has done this share of the way from the look before to this one. */
  private between(c: Car, o: Box, k: number, t: number): number {
    const { way, probe: b } = this;
    const i = (k - 1) * 4;
    const first = k === 1;
    const x = first ? c.box.x : way[i - 4]!;
    const z = first ? c.box.z : way[i - 3]!;
    const fx = first ? c.box.fx : way[i - 2]!;
    const fz = first ? c.box.fz : way[i - 1]!;
    b.x = x + (way[i]! - x) * t;
    b.z = z + (way[i + 1]! - z) * t;
    b.fx = fx + (way[i + 2]! - fx) * t;
    b.fz = fz + (way[i + 3]! - fz) * t;
    return depth(b, o);
  }

  /** The ground that a car covers now and in the next moment. */
  private passing(o: Car): Box {
    const b = this.other;
    const by = (o.v * MOMENT) / 2;
    b.fx = o.box.fx;
    b.fz = o.box.fz;
    b.x = o.box.x + b.fx * by * o.gear;
    b.z = o.box.z + b.fz * by * o.gear;
    b.hw = o.box.hw;
    b.hd = o.box.hd + by;
    return b;
  }

  /** How far a box is inside any of the cars, for those who move about without being one. */
  touching(b: Box): number {
    let most = 0;
    for (const o of this.cars) if (o.active) most = Math.max(most, depth(b, o.box), o.tow ? depth(b, o.tow.box) : 0);
    return most;
  }

  // For those on bicycles, who are no cars but share the road with them.

  /** The same for everything on the road. */
  covered(b: Box): number {
    let most = this.touching(b);
    for (let k = 0; k < this.filled; k++) most = Math.max(most, depth(b, this.things[k]!.box));
    return most;
  }

  /** Does something stand or lie on this ground: a wreck, a bicycle (unless `firm`), or a car that waits in front of or behind a junction? */
  stands(b: Box, firm = false): boolean {
    for (let k = 0; k < this.littered; k++) {
      const { box } = this.things[k]!;
      if (depth(b, box) > 0 && !(firm && this.lies(box))) return true;
    }
    for (const o of this.cars) if (o.active && o.v < 0.2 && o.turn < 0 && !o.over && (depth(b, o.box) > ELBOWS || (o.tow && depth(b, o.tow.box) > ELBOWS))) return true;
    return false;
  }

  /** The ground that others cover close to a place. `not` leaves some of them out. */
  nearby(x: number, z: number, r: number, not: (g: Guest | null) => boolean, out: Box[]): void {
    const add = (b: Box): void => {
      const by = r + b.hd;
      if (Math.abs(b.x - x) < by && Math.abs(b.z - z) < by) out.push(b);
    };
    for (const o of this.cars) if (o.active) add(o.box);
    for (let k = 0; k < this.filled; k++) if (!not(this.things[k]!.from)) add(this.things[k]!.box);
  }

  /**
   * Somebody who stands in front of a bicycle that lies there pulls it out of the way, to the right (1) or to the left (-1),
   * and those that lie around it with it: otherwise it only comes to rest against the next. To the other side if there is a
   * car on this one, and not at all between two. Returns true when it was one.
   */
  clearAway(b: Box, yaw: number, side: number): boolean {
    if (!this.lies(b)) return false;
    const heap = this.things.slice(0, this.littered).filter(({ obj, box }) => saddled(obj.arch.key) && obj.state === State.Still && !obj.awaited && Math.hypot(box.x - b.x, box.z - b.z) <= HEAP);
    const [x, z] = [-Math.cos(yaw), Math.sin(yaw)];
    const free = (to: number): boolean =>
      heap.every(({ box }) => {
        const q = this.other;
        Object.assign(q, { hw: box.hw, hd: box.hd, fx: box.fx, fz: box.fz });
        for (let by = SLIDE / 3; by < SLIDE + 0.1; by += SLIDE / 3) {
          q.x = box.x + x * by * to;
          q.z = box.z + z * by * to;
          // One that is in a car already may come out of it.
          if (this.cars.some((o) => o.active && depth(q, o.box) > Math.max(0, depth(box, o.box)))) return false;
        }
        return true;
      });
    const to = free(side) ? side : free(-side) ? -side : 0;
    if (to === 0) return false;
    for (const { obj } of heap) this.shove(obj, x * 3.4 * to, z * 3.4 * to);
    return true;
  }

  /** How fast what covers this ground moves in a direction, in m/s. */
  leading(b: Box, fx: number, fz: number): number {
    for (const c of this.cars) if (c.active && c.box === b) return (b.fx * fx + b.fz * fz) * c.v * c.gear;
    for (let k = 0; k < this.filled; k++) if (this.things[k]!.box === b) return this.things[k]!.vx * fx + this.things[k]!.vz * fz;
    return 0;
  }

  /** Is a car in the lane beside the middle of this road that has not driven into the junction yet, more than `s` metres from the beginning? */
  before(line: Line, dir: number, s: number): boolean {
    return this.cars.some((c) => Traffic.on(c, line, dir, 0) && c.turn < 0 && c.s > s && !c.visit?.off);
  }

  /** Metres from the beginning of a road to the back of the last car in the lane beside its middle, when everybody who is on the way there has got a place. */
  rear(line: Line, dir: number): number {
    const last = this.lastIn(line, dir, 0, null);
    if (!last) return Infinity;
    let rear = last.s - last.tail;
    if (last.v < SLOW) for (const o of this.cars) if (o.active && (o.turn >= 0 || o.over) && o.next === line && o.nextDir === dir && o.nextLane === 0) rear -= o.span + 1.5;
    return rear;
  }

  /** What is it that covers this ground, if it is no car? */
  owner(b: Box): Obj | null {
    for (let k = 0; k < this.filled; k++) if (this.things[k]!.box === b) return this.things[k]!.obj;
    return null;
  }

  /** Does a bicycle or something like it lie there, that somebody could pull out of the way? */
  lies(b: Box): boolean {
    for (let k = 0; k < this.littered; k++) {
      const t = this.things[k]!;
      if (t.box === b) return saddled(t.obj.arch.key) && t.obj.state === State.Still && !t.obj.awaited;
    }
    return false;
  }

  /** Is a car in this junction, or can it no longer stop in front of it, on this way? For a cyclist who asks, `soon` says how many seconds they need at least for so many metres. */
  inside(node: Node, path: Float64Array, hw: number, hd: number, rider?: Rider, soon?: (d: number) => number): boolean {
    const me = rider?.box;
    const reach = hd + hw;
    const b = this.other;
    const on = (): boolean => {
      for (let i = 0; i < path.length; i += 2) {
        const dx = path[i]! - b.x;
        const dz = path[i + 1]! - b.z;
        const along = Math.abs(dx * b.fx + dz * b.fz);
        const beside = Math.abs(dx * b.fz - dz * b.fx);
        if (along < b.hd + reach && beside < b.hw + reach) {
          at = i;
          return true;
        }
      }
      return false;
    };
    // The same as between two cars: on a long way it is enough that the car is gone when they get there.
    let at = 0;
    const span = (i: number): number => (me ? Math.sqrt((path[i]! - me.x) * (path[i]! - me.x) + (path[i + 1]! - me.z) * (path[i + 1]! - me.z)) - reach : 0);
    const distant = !!soon && span(path.length - 2) > LONG;
    for (const o of this.cars) {
      if (!o.active || o.ahead !== node || !o.next || (o.turn < 0 && !o.over)) continue;
      // It has hardly begun and cannot go on, maybe because of the very one who asks: its tail would swing into them.
      if (o.turn < 1.5 && o.stuck > 2) continue;
      // Or it stands right behind them and cannot go before they do. Each would follow the other by a hand, and never be stuck for long.
      if (me && o.turn < 1.5 && o.v < 0.5 && ahead(o.box, me)) continue;
      const far = distant && o.line.free;
      // Nor is it in the way when it drives ahead of them from the same road into the same road, as it would on the street.
      if (far && rider && o.v > 3 && !o.crash && o.line === rider.line && o.dir === rider.dir && o.next === rider.next && o.nextDir === rider.nextDir) continue;
      const done = o.turn < 0 || o.turnLen === 0 ? 0 : clamp(Math.floor((o.turn / o.turnLen) * (POINTS - 1)), 0, POINTS - 1);
      b.hw = o.wide / 2;
      b.hd = o.len / 2;
      for (let k = done; k < POINTS; k++) {
        this.along(o, k, b);
        if (!on()) continue;
        if (!far || !soon || o.turn < 0 || o.v < 3 || o.crash) return true;
        if ((((k + 1) / (POINTS - 1)) * o.turnLen - o.turn + o.tail) / (o.v * 0.8) + 1 > soon(Math.max(0, span(at)))) return true;
      }
      for (let k = done; o.tow && k < POSES; k++) {
        o.tow.at(k, 0, b);
        if (on()) return true;
      }
    }
    return false;
  }

  /** Does the way of a car through the junction lead through this box? */
  leads(c: Car, b: Box): boolean {
    return this.crosses(c, b, NARROW);
  }

  /** Whoever is inside this box and moves against it with some speed: how fast, and where to. A driver gets a fright. */
  bump(b: Box, not: (g: Guest | null) => boolean, least: number, vx: number, vz: number, jolt: number): [number, number] | null {
    for (const o of this.cars) {
      if (!o.active || depth(b, o.box) < least) continue;
      const by: [number, number] = [o.box.fx * o.v, o.box.fz * o.v];
      if (Math.hypot(by[0] - vx, by[1] - vz) < jolt) continue;
      o.shock = 1.6;
      this.beep(o);
      return by;
    }
    for (let k = 0; k < this.filled; k++) {
      const t = this.things[k]!;
      if (not(t.from) || depth(b, t.box) < least || Math.hypot(t.vx - vx, t.vz - vz) < jolt) continue;
      return [t.vx, t.vz];
    }
    return null;
  }

  /** Can it steer to the side now without touching anybody who is there, or is coming? */
  private room(c: Car): boolean {
    if (c.aim > c.pull && this.bayed(c, c.aim)) return false;
    const b = this.probe;
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    const far = b.hd + b.hw + BESIDE;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      const dx = o.box.x - c.box.x;
      const dz = o.box.z - c.box.z;
      const r = far + o.box.hd + o.box.hw + o.v * MOMENT;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      // Those in front of it are what `sight` is for.
      if (dx * c.box.fx + dz * c.box.fz > b.hd + o.box.hd) continue;
      const by = this.passing(o);
      const now = depth(c.box, by);
      for (let k = 1; k <= BESIDE; k++) {
        this.reach(k, b);
        const d = depth(b, by);
        if (d > GRAZE && d > now + 0.01) return false;
      }
    }
    for (let k = 0; k < this.filled; k++) {
      const { box, from } = this.things[k]!;
      if (c.tow && from === c.tow) continue;
      const now = depth(c.box, box);
      this.reach(1, b);
      const d = depth(b, box);
      if (d > GRAZE && d > now + 0.01) return false;
    }
    return true;
  }

  /** How far its lane moves over for the platform of a tram, `lead` metres further on. */
  private bent(c: Car, lead: number): number {
    if (c.line.profile !== 'tram') return 0;
    const s = c.s + lead;
    return bentAt(c.dir, c.dir > 0 ? s : c.line.length - s, this.world.cutter.bays(c.line));
  }

  /**
   * Metres in front of it to the edge of the hole in its lane, on a road with a platform. Along the lane and not along
   * its nose: something long is still askew behind the bend, and looks past it.
   */
  private toHole(c: Car, env: TrafficEnv): number {
    const { line } = c;
    if (c.turn >= 0 || line.profile !== 'tram' || Math.hypot(env.x - c.obj.x, env.z - c.obj.z) > env.r + 60) return Infinity;
    const bays = this.world.cutter.bays(line);
    if (!bays.some((b) => b.deck && b.side === c.dir)) return Infinity;
    const [d, s, side] = closest(line.pts, env.x, env.z);
    const far = (c.dir > 0 ? s : line.length - s) - c.s;
    // It has moved over for the platform itself already, as far as the lane has where it is.
    const lane = laneAt(line, c.lane) + c.pull - this.bent(c, 0) + bentAt(c.dir, s, bays);
    return far > 0 && Math.abs(d * (side === c.dir ? 1 : -1) - lane) < env.r + 1.4 ? far - env.r - c.len / 2 : Infinity;
  }

  /** Around the platform of a tram: behind it in the bend of the lane, or on the track like a siren that has somebody in front of it. */
  private skirting(c: Car): void {
    if (c.turn >= 0) return;
    // The wheels need a moment to follow.
    const by = this.bent(c, 1 + c.v * 0.35);
    if (by <= 0) return;
    const inner = TRACKSIDE - 0.1 - c.wide / 2 - laneAt(c.line, c.lane);
    const s = c.dir > 0 ? c.s : c.line.length - c.s;
    // Beside the platform, or right in front of it, nobody changes from one side of it to the other.
    const late = this.world.cutter.bays(c.line).some((b) => b.deck && b.side === c.dir && Math.abs(s - b.s) < PLATFORM + c.tail + 2);
    if (late ? c.pull > inner / 2 : c.side > -1.3) c.side = by;
    else c.side = Math.min(c.side, inner);
  }

  /** Metres from the front of a car to where it waits for people who cross to the platform of a tram, or null when there is none on its way. */
  private toZebra(c: Car, b: Bay, front: number): number | null {
    if (!b.deck || b.side !== c.dir) return null;
    const at = crossAt(b);
    return (c.dir > 0 ? at : c.line.length - at) - ZEBRA - 0.6 - front;
  }

  /** Metres in front of a crossing to a platform, when somebody is on it or wants to step onto it, or when only `queue` metres are left behind the one in front, once that one stands. */
  private zebra(c: Car, front: number, queue: number): number {
    const { people } = this;
    if (!people || c.turn >= 0 || c.line.profile !== 'tram') return Infinity;
    // On the track it is past them, and nobody crosses there.
    if (c.rushing && c.pull < -1.3) return Infinity;
    for (const b of this.world.cutter.bays(c.line)) {
      const left = this.toZebra(c, b, front);
      if (left === null || left > 30 || left < (c.v * c.v) / (2 * SOFT) - 0.3) continue;
      if (queue < left + 0.6 + 2 * ZEBRA + c.span) return Math.max(0, left);
      if (c.rushing) continue;
      const far = pathAt(c.line, b.side, crossAt(b), [b]) + SLIM / 2 + 1.1;
      for (const w of people.list) {
        if (!w.active || !w.cross?.deck || w.cross.side !== b.side || w.line !== c.line) continue;
        const [d, s, side] = closest(c.line.pts, w.obj.x, w.obj.z);
        if (side === b.side && Math.abs(s - crossAt(b)) < ZEBRA + 0.8 && d < far && d > LANESIDE - 1) return Math.max(0, left);
      }
    }
    return Infinity;
  }

  /** Is a car on the crossing to a platform, or too close to stop in front of it? */
  readonly rolling = (line: Line, b: Bay): boolean => {
    for (const c of this.cars) {
      if (!c.active || c.line !== line || c.turn >= 0) continue;
      const left = this.toZebra(c, b, c.s + c.len / 2);
      if (left === null || (c.v < 0.5 && left > -0.3)) continue;
      if (left <= (c.v * c.v) / (2 * SOFT) + 0.2 && left > -2 * ZEBRA - c.span - 1.4) return true;
    }
    return false;
  };

  /** Would it stand on the island of a stop, or on the raised path in front of one? */
  private bayed(c: Car, pull: number): boolean {
    const at = laneAt(c.line, c.lane) + pull;
    if (c.turn >= 0 || at + c.box.hw < TRACKSIDE) return false;
    const s = c.dir > 0 ? c.s : c.line.length - c.s;
    const out = at + c.box.hw >= edge(c.line);
    return this.world.cutter.bays(c.line).some((b) => b.side === c.dir && b.deck ? at - c.box.hw < LANESIDE && Math.abs(s - b.s) < PLATFORM + c.len / 2 : out && b.side === c.dir && Math.abs(s - b.s) < (b.island ? ISLE + BENT : RAISED) + c.len / 2 + 2);
  }

  /** x, z and direction on the curve between the two ends. */
  private bend(t: number): [number, number, number, number] {
    const u = 1 - t;
    const px = this.ax + this.adx * this.pull;
    const pz = this.az + this.adz * this.pull;
    const qx = this.bx - this.bdx * this.pull;
    const qz = this.bz - this.bdz * this.pull;
    return [
      u * u * u * this.ax + 3 * u * u * t * px + 3 * u * t * t * qx + t * t * t * this.bx,
      u * u * u * this.az + 3 * u * u * t * pz + 3 * u * t * t * qz + t * t * t * this.bz,
      u * u * (px - this.ax) + 2 * u * t * (qx - px) + t * t * (this.bx - qx),
      u * u * (pz - this.az) + 2 * u * t * (qz - pz) + t * t * (this.bz - qz),
    ];
  }

  private drive(c: Car, dt: number, env: TrafficEnv): void {
    c.spared = Math.max(0, c.spared - dt);
    c.vain = Math.max(0, c.vain - dt);
    c.bars = null;
    if (c.crash > 0) {
      c.crash -= dt;
      c.v = 0;
      c.aside = false;
      // It stands, whatever it was doing.
      c.gear = 1;
      if (c.crash > 0) {
        if (c.tangled > 0) this.untangle(c, dt);
        return;
      }
      c.crash = 0;
      c.spared = 9;
      c.stuck = 0;
    }
    c.mull -= dt;
    c.peer -= dt;
    if (c.inside) {
      this.roam(c, c.visit!, dt, env);
      return;
    }
    if (c.swing > 0) {
      this.revolve(c, dt, env);
      return;
    }
    if (c.retreat > 0) {
      this.retreat(c, dt, env);
      return;
    }
    const node = c.ahead;
    const j = this.world.cutter.junction(node);
    if (!c.next) this.choose(c, j, env);
    const next = c.next!;
    const enter = c.line.length - this.clear(c.line, c.dir, true);
    this.enter = enter;
    // In front of a light there may be a box for cyclists, which stays free.
    // Somebody who came to a halt in it behind something waits at the line itself, and the others need not count on them.
    const last = enter - 1 - this.back(c.line, c.dir);
    const box = boxAt(c.line, c.dir < 0);
    const stopAt = c.rushing || c.stuck > 2 ? last : Math.min(last, enter - 1 - box);
    // Nothing to look out for where a road simply goes on.
    const open = j.through && !j.rail;
    let gap = Infinity;
    const front = c.s + c.len / 2;
    const { duty } = c;
    const rush = c.rushing;
    this.holds = Infinity;
    if (duty) this.squeeze(c, next);
    else this.makeWay(c, dt);
    gap = Math.min(gap, this.holds);
    this.skirting(c);
    if (rush && open && c.turn < 0) c.out = c.pull < 0 ? Math.max(-laneAt(next, c.nextLane), c.pull) : keep(c, next, c.nextLane);
    // It has moved sideways since it chose its way.
    if (c.turn < 0 && Math.abs(c.pull - c.traced) > 0.02) this.trace(c);

    // Whoever cannot stop any more drives on, unless they stopped there for somebody on foot: the light may have changed.
    // Not so at a box for cyclists, where the next ones want to stand: whoever is in it leaves it, also after the light has
    // changed, as soon as the people in front are gone. The others see that and wait for them.
    const bound = !c.pass || front + (c.v * c.v) / (2 * SOFT) <= stopAt + 0.3 || (c.v < 0.5 && ((j.signal && box === 0) || front <= stopAt + 0.6));
    if (c.turn < 0 && !open && bound && front > stopAt - 34) {
      c.gives = false;
      c.due = Math.max(0, c.due - dt);
      const walled = this.walled(c, j, env);
      if (walled && c.queued > PATIENCE) {
        // Nobody owes it anything while it could not go anyway.
        c.queued = PATIENCE;
        if (this.turnRound(c, env)) return;
      }
      c.pass = !walled && this.mayEnter(c, j, env);
      c.wants = c.pass || c.gives;
      if (!c.pass) {
        gap = Math.min(gap, stopAt - front);
        if (c.v < 0.5) {
          c.waited += dt;
          if (c.gives) c.ceded += dt;
          if (c.ceded > (mixed(c.line) ? PRESSED : TURN) && c.queued > 0) {
            c.due = DUE;
            c.ceded = 0;
          }
          if (front > stopAt - 2) c.queued += dt;
        }
        if (c.waited > (rush ? STUBBORN : 14)) {
          this.choose(c, j, env);
          c.waited = 0;
        }
      }
    }
    // Before the lanes become fewer they become one queue.
    let queue = Infinity;
    /** The last one of that queue. */
    let before: Car | null = null;
    let brushes = false;
    let asked = false;
    const merging = c.line.lanes > next.lanes && c.s > c.line.length - 30;
    for (const o of this.cars) {
      // Whoever goes somewhere else from the other lane is not in that queue: it may be letting this one go first.
      if (o === c || !o.active || o.line !== c.line || o.dir !== c.dir || (o.lane !== c.lane && !(merging && (!o.next || o.next === next)))) continue;
      // Cars inside the junction keep the identity of the road they came from.
      const os = o.s + Math.max(0, o.turn);
      const cs = c.s + Math.max(0, c.turn);
      // Somebody in front has to back up, and cannot because of this one.
      const backs = o.since > 0 && o.v < 0.1 + REVERSE && o.turn < 0 && o.lane === c.lane && os > cs;
      const apart = os - cs - o.tail - c.len / 2;
      // A siren may want to go past them, but right behind them it cannot steer out.
      if (backs && o.vain > 0 && apart < ASKED && c.dwell < 0 && !c.aside && !duty?.there && !(rush && passes(c, o, c.pull))) asked = true;
      // Past those who have made room.
      if (rush && (c.dodge > 0 || passes(c, o, c.pull) || passes(c, o, c.side))) {
        // It would like to be further away from them, and is not yet.
        if (c.turn < 0 && c.side < c.pull - 0.1 && Math.abs(os - cs) < (os > cs ? o.tail + c.len / 2 : o.len / 2 + c.tail) + 1 && !passes(c, o, c.pull + HAND)) brushes = true;
        // Until there is air between them it creeps, also where the way in front of it looks free.
        if (this.scrapes(c, o)) brushes = true;
        continue;
      }
      // Nobody follows them until it is done.
      if (backs && (o.vain > 0 || o.retreat > 0) && apart < AWAY && queue > 0) [queue, before] = [0, o];
      if (os > cs || (os === cs && this.cars.indexOf(o) < this.cars.indexOf(c))) {
        const left = apart - (rush && c.turn < 0 && o.lane === 0 && !o.rushing ? ROUND : 1.3);
        if (left < queue) [queue, before] = [left, o];
      }
    }
    gap = Math.min(gap, queue);
    // Behind a tram with open doors.
    if (c.turn < 0 && !rush && this.trams) gap = Math.min(gap, this.trams.behind(c.line, c.dir, front, mixed(c.line)));
    if (c.turn >= 0 || open) {
      const last = this.lastIn(next, c.nextDir, c.nextLane, c);
      // A siren has looked for a way past them before it went in, and it sees them.
      const target = rush && last && (c.turn >= 0 || clears(c, c.out + laneAt(next, c.nextLane), last)) ? null : last;
      const left = c.turn >= 0 ? c.turnLen - c.turn : enter - c.s + c.turnLen;
      if (target) gap = Math.min(gap, left + (target.s - this.clear(next, c.nextDir, false)) - target.tail - c.len / 2 - 1.2);
    }
    // Brake for the abyss, unless it is already too late.
    const o = c.obj;
    let cap = c.top;
    if (c.scouted !== c.line && c.turn < 0) {
      c.scouted = c.line;
      c.brisk = this.brisk(c.line);
      this.visits.scout(c, env);
    }
    cap *= c.brisk;
    // On a street of the bicycles it is a guest.
    if (c.line.guests && !rush) cap = Math.min(cap, GUEST);
    if (c.visit) cap = Math.min(cap, this.visits.approach(c, c.visit, dt));
    gap = Math.min(gap, this.across(c), this.zebra(c, front, before ? queue + (before.v * before.v) / (2 * SOFT) : Infinity));
    if (c.turn < 0 && !duty && !c.hunter) gap = Math.min(gap, this.visits.lets(c, front));
    if (serves(o)) cap = Math.min(cap, this.serve(c, dt, env));
    if (c.stop < Infinity && c.turn < 0) {
      const left = c.stop - c.s;
      cap = left > 0.12 ? Math.min(cap, Math.max(0.5, Math.sqrt(2 * 2.6 * left))) : 0;
      if (left < 14 && !c.aside) c.side = c.berth;
    }
    if (duty) {
      // Whoever has to stand at the kerb rolls there first.
      const berth = c.turn < 0 && c.pull < berthing(c) - 0.15 && front < stopAt - 1;
      cap = duty.there ? (berth ? 2 : 0) : Math.min(cap, 2.5 + Math.sqrt(2 * 4 * Math.max(0, Math.hypot(duty.x - o.x, duty.z - o.z) - duty.near)));
      if (c.side < 0) gap = Math.min(gap, this.oncoming(c));
      // Not right behind a junction: others are still on their way out of it.
    } else if (c.aside) cap = c.tucked && c.s > this.clear(c.line, c.dir, false) + c.len / 2 + ROOMY ? 0 : Math.min(cap, 3.5);
    // Where hardly a hand fits between them it creeps past, and a touch is no accident.
    if (brushes) cap = Math.min(cap, BUMP * 0.9);
    // Not in a junction, nor right in front of it: there everybody else counts on the way that was chosen.
    // Nor to where somebody else is. Then it straightens up and stays beside its lane.
    // Only where the lane itself still bends back from a platform it follows that to the end.
    const free = c.turn < 0 && (!c.over || this.bent(c, 0) > 0);
    c.aim = free ? c.side : settle(c.drift, c.v, c.body);
    this.expect(c);
    if (free && Math.abs(c.side - c.pull) > 0.02 && !this.room(c)) {
      c.aim = settle(c.drift, c.v, c.body);
      this.expect(c);
    }
    if (c.way !== 0 && !open && (c.turn >= 0 || enter - c.s < 4)) cap = Math.min(cap, c.way === 2 ? 3 : 5.2);
    const hx = env.x - o.x;
    const hz = env.z - o.z;
    const { fx, fz } = c.box;
    const ahead = hx * fx + hz * fz;
    const beside = Math.abs(hx * fz - hz * fx);
    c.honk = Math.max(0, c.honk - dt);
    const way = c.hunter ? Infinity : this.toHole(c, env);
    let looks = false;
    if (c.hunter) {
      if (Math.hypot(hx, hz) < env.r + 9) gap = Math.min(gap, 0);
    } else if (ahead > 0 && beside < env.r + 1.4 && ahead < env.r + 9 * this.settings.tuning.flee + c.len / 2 && !(c.turn >= 0 && this.skirts(c, env))) {
      // Whoever has looked into it for long enough tries another road, or else creeps across if it is small.
      if (c.v < 0.1) c.faced += dt;
      looks = true;
      if (c.faced > NERVE&& ahead < env.r + c.len / 2 + BRINK && saddled(o.arch.key)) {
        // They get off beside it and run. It falls to the other side, where the kerb is.
        this.release(c, 0, 0);
        this.shove(o, -Math.cos(c.yaw) * 2, Math.sin(c.yaw) * 2);
        return;
      }
      const small = env.r < o.arch.w * o.sx * 0.8;
      if (c.faced > PATIENCE && c.turn >= 0 && !small && !rush && this.elsewhere(c, j, env)) {
        c.faced = 0;
        return;
      }
      if (c.faced > FACED && (c.turn < 0 || !small) && this.turnRound(c, env)) {
        c.faced = 0;
        return;
      }
      // In a junction it holds up all the others, so it dares sooner.
      if (c.faced > (c.turn < 0 ? FACED * 2 : FACED) && small) cap = Math.min(cap, 2);
      else gap = Math.min(gap, ahead - env.r - c.len / 2 - 1);
    } else if (c.v > 1 && way > 9 + c.span) c.faced = 0;

    // Nor does it wait for that on the crossing to a platform, and so it has to look further ahead there. Not when it dares to creep across.
    if (way < Infinity && (c.faced <= FACED * 2 || env.r >= o.arch.w * o.sx * 0.8)) {
      const line = this.zebra(c, front, way - 1);
      // Something long stops there before it comes near, and its patience ends as well.
      if (line < Infinity && way <= 9 + c.span && c.v < 0.1 && !looks) c.faced += dt;
      gap = Math.min(gap, line);
    }

    let seen = this.sight(c);
    if (rush && Math.min(seen, queue) < 1 && c.v < 0.3 && c.turn < 0 && !c.over && c.peer <= 0) seen = this.weave(c, seen);
    // It stays where it is until there is room behind it.
    if (c.vain > 0) gap = 0;
    c.stuck = (seen < 0.3 || c.since > 0) && c.v < 0.1 ? c.stuck + dt : 0;
    if (c.vain <= 0) c.since = 0;
    if (c.turn >= 0 && c.stuck > PATIENCE) c.bars = (this.what as Thing | null)?.from ?? null;
    const foe = c.foe as Car | null;
    // Nose to nose, or left on the wrong side of the road when its work was done: back, and round into its lane.
    const wrong = !duty && c.pull < -0.3;
    // Whoever waits at the line in front of somebody in the junction has more room to do it, and is not stuck itself. Not over and over:
    // with a queue behind it there is no way back, and in between it has to be able to drive on.
    const face = foe !== null && foe.foe === c && (c.stuck > PATIENCE || (c.waited > PATIENCE && foe.turn >= 0 && foe.v < 0.1 && foe.stuck > PATIENCE));
    // How deep it is stuck in the other one, or in what that one pulls.
    const jammed = (): number => (foe ? Math.max(depth(c.box, foe.box), foe.tow ? depth(c.box, foe.tow.box) : 0) : 0);
    // Also with its nose past the line, when the other one cannot give way: it is still on its own road. Not when they are stuck in each other.
    const stays = c.over && !(face && (foe.turn >= 0 || foe.over || foe.vain > 0) && jammed() <= GRAZE);
    if (c.turn < 0 && !stays && c.vain <= 0 && c.v < 0.1 && (((rush || wrong) && c.stuck > LOCKED) || face || asked || (wrong && c.waited > PATIENCE))) {
      c.retreat = RETREAT;
      c.since = face || asked ? Math.max(c.stuck, dt) : 0;
      c.stuck = c.waited = 0;
      c.pass = c.over = false;
    }
    if (c.stuck > WRITTEN_OFF + (c.vain > 0 ? VAIN * 2 : 0) && (c.spared > 0 || (foe !== null && foe.foe === c && foe.stuck > WRITTEN_OFF && jammed() > GRAZE))) {
      // Nothing doing. It stays there until somebody pushes it aside, or something eats it.
      this.release(c);
      this.world.abandon(o);
      return;
    }
    gap = Math.min(gap, this.avoid(c, dt, env, fx, fz, seen));
    // It turns round: all of the above was about the other direction.
    if (!c.next) return;
    if (c.blind && c.turn >= 0) gap = Math.min(gap, this.startled(c, fx, fz));
    const want = gap <= 0.05 ? 0 : Math.min(cap, Math.sqrt(2 * SOFT * gap));
    // People step out without warning. Real brakes are not always good enough.
    const clear = this.yieldTo(c, dt, fx, fz);
    c.shock = Math.max(0, c.shock - dt);
    let careful = clear <= 0.05 || c.shock > 0 ? 0 : Math.sqrt(2 * 6 * clear);
    if (c.held > PATIENCE) careful = Math.max(careful, 1.5);
    if (want < c.v || careful < c.v) c.v = Math.max(0, Math.min(Math.max(want, c.v - 16 * dt), Math.max(careful, c.v - BRAKE * dt)));
    else c.v = Math.min(want, careful, c.v + PULLING * dt);

    let move = c.v * dt;
    const { visit } = c;
    const turns = visit !== null && visit.ready && c.s + move >= visit.at;
    if (turns) move = Math.max(0, visit.at - c.s);
    if (c.turn >= 0) c.turn += move;
    else {
      veer(c.drift, c.aim, move, c.v, c.body);
      c.s += move;
      c.dodge -= move;
      if (c.s >= enter) {
        c.out = this.lean(c);
        c.turn = c.s - enter;
        c.s = enter;
      }
    }
    c.over = c.pass && c.turn < 0 && c.s + c.len / 2 + (c.v * c.v) / (2 * SOFT) > stopAt + 0.3;
    if (c.turn >= c.turnLen) {
      const over = c.turn - c.turnLen;
      c.pull = this.lean(c);
      c.lane = c.nextLane;
      c.line = next;
      c.dir = c.nextDir;
      if (c.route) {
        const n = c.leg >= 0 ? after(c.route, c.leg) : -1;
        const on = n >= 0 ? c.route.legs[n]! : null;
        c.leg = on?.line === next && on.dir === c.dir ? n : this.leg(c.route, next, c.dir);
      }
      c.s = this.clear(next, c.dir, false) + over;
      c.next = null;
      c.turn = -1;
      c.forked = false;
      c.pass = c.over = false;
      c.waited = c.queued = c.ceded = c.due = 0;
      c.looked = false;
      c.halt = null;
    }
    this.place(c, dt);
    if (turns && c.turn < 0) this.visits.turnIn(c, visit);
  }

  /**
   * The hole came to the road that it was turning into. In there it cannot turn round, and it would hold up everybody:
   * it takes another road from where it stands, if there is nobody and nothing on the way to it.
   */
  private elsewhere(c: Car, j: Junction, env: TrafficEnv): boolean {
    if (c.mull > 0 || c.v > 0.1) return false;
    // After a while it tries to turn round as well, and that sets the pause.
    if (c.faced <= FACED) c.mull = 0.5;
    const { next, nextDir, nextLane, way, out, turn, forked, fork, box } = c;
    const { x, z, fx, fz } = fork;
    fork.x = box.x;
    fork.z = box.z;
    fork.fx = box.fx;
    fork.fz = box.fz;
    c.forked = true;
    c.turn = 0;
    for (const a of j.arms) {
      if (a.line.foot || a.line === next || (a.line === c.line && a.start === c.dir < 0) || (a.line.kind === 'lane' && c.span > 7)) continue;
      if (turning(a.start ? a.line.b : a.line.a) || this.holed(j, a, c, env)) continue;
      c.way = a.dx * box.fx + a.dz * box.fz > 0.8 ? 0 : box.fx * a.dz - box.fz * a.dx > 0 ? 1 : -1;
      c.next = a.line;
      c.nextDir = a.start ? 1 : -1;
      c.nextLane = c.way > 0 ? a.line.lanes - 1 : 0;
      c.out = keep(c, a.line, c.nextLane) + hug(c);
      this.trace(c);
      if (!this.escapes(c, env)) continue;
      c.tight = false;
      if (c.span > LENGTHY) this.learn(c);
      return true;
    }
    c.next = next;
    c.nextDir = nextDir;
    c.nextLane = nextLane;
    c.way = way;
    c.out = out;
    c.turn = turn;
    c.forked = forked;
    fork.x = x;
    fork.z = z;
    fork.fx = fx;
    fork.fz = fz;
    this.trace(c);
    return false;
  }

  /** Does its way lead out of the junction, past the hole and everybody else, without a curve that nobody could drive? */
  private escapes(c: Car, env: TrafficEnv): boolean {
    const next = c.next!;
    if (this.full(c, next, this.clear(next, c.nextDir, false))) return false;
    const b = this.probe;
    this.along(c, POINTS - 1, b);
    if (b.fx * this.bdx + b.fz * this.bdz < 0.8) return false;
    for (const o of this.cars) if (o !== c && o.active && o.ahead === c.ahead && o.next && (o.turn >= 0 || o.over) && this.meets(c, o)) return false;
    b.hw = c.wide / 2 + NARROW;
    b.hd = c.len / 2 + NARROW;
    for (let k = 1; k < POINTS; k++) {
      this.along(c, k, b);
      if (sinks(b, env)) return false;
      for (const o of this.cars) if (o !== c && o.active && depth(b, o.box) > GRAZE) return false;
      for (let n = 0; n < this.filled; n++) if (!(c.tow && this.things[n]!.from === c.tow) && depth(b, this.things[n]!.box) > GRAZE) return false;
    }
    for (let k = 1; c.tow && k < POSES; k++) {
      c.tow.at(k, NARROW, b);
      if (sinks(b, env)) return false;
      for (const o of this.cars) if (o !== c && o.active && depth(b, o.box) > GRAZE) return false;
      for (let n = 0; n < this.filled; n++) if (this.things[n]!.from !== c.tow && depth(b, this.things[n]!.box) > GRAZE) return false;
    }
    return true;
  }

  /** Does the way of a car that turns lead past the hole? */
  private skirts(c: Car, env: TrafficEnv): boolean {
    const b = this.probe;
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    for (let k = 1; k < WAY / 2; k++) {
      this.reach(k, b);
      if (sinks(b, env)) return false;
    }
    return true;
  }

  /** Somebody who did not look sees another car at the last moment. Some brake, and that lasts a second or two. */
  private startled(c: Car, fx: number, fz: number): number {
    if (!c.quick) return Infinity;
    for (const o of this.cars) {
      if (o === c || !o.active || o.turn < 0 || o.ahead !== c.ahead || o.line === c.line) continue;
      const dx = o.obj.x - c.obj.x;
      const dz = o.obj.z - c.obj.z;
      const ahead = dx * fx + dz * fz;
      if (ahead < 0 || ahead > c.len / 2 + 7 || Math.abs(dx * fz - dz * fx) > o.len / 2 + 3) continue;
      this.beep(c);
      if (c.v < 0.3) c.quick = false;
      return Math.max(0, ahead - c.len / 2 - 2.2);
    }
    return Infinity;
  }

  /** How far east each car is, in the order of `cars`. */
  private easting = new Float64Array(0);

  /**
   * Vehicles that run into each other. Nobody who looks does: one of them was thrown at the other, was pulled
   * along, or did not look.
   */
  private collide(): void {
    const { cars } = this;
    if (this.easting.length < cars.length) this.easting = new Float64Array(cars.length);
    const { easting } = this;
    // Whoever is not there is nowhere near anybody.
    for (let a = 0; a < cars.length; a++) easting[a] = cars[a]!.active ? cars[a]!.box.x : NaN;
    for (let a = 0; a < cars.length; a++) {
      const c = cars[a]!;
      if (!c.active) continue;
      for (let k = this.littered; k < this.filled; k++) {
        const t = this.things[k]!;
        if (t.from instanceof Tow) {
          if (this.clash(c, t.from)) break;
          continue;
        }
        if (c.tow && this.struck(c, t)) continue;
        // A bicycle is the one that falls over.
        if (t.obj.state === State.Driven && saddled(t.obj.arch.key)) continue;
        if (t.vx * t.vx + t.vz * t.vz < BUMP * BUMP || depth(c.box, t.box) < DENT) continue;
        const v = Math.hypot(t.vx, t.vz);
        if (this.hit(c, t, v)) break;
      }
      // What has fallen onto it, or right in front of it, is pushed off to the side.
      for (let k = 0; k < this.littered; k++) {
        const { obj, box } = this.things[k]!;
        if (obj.state !== State.Still || obj.need > HEAVY || (obj.arch.cat === 'vehicles' && !saddled(obj.arch.key)) || obj.arch.key === 'stake' || obj.arch.key === 'lid' || depth(c.box, box) < DENT) continue;
        const s = this.sideFor(c, this.rightOf(c, obj) ? 1 : -1, box);
        if (s === 0) continue;
        this.shove(obj, c.box.fx - c.box.fz * s * 5, c.box.fz + c.box.fx * s * 5);
      }
      if (c.v > 0.5) this.plough(c);
      if (!c.active || c.spared > 0) continue;
      const { x } = c.box;
      for (let b = a + 1; b < cars.length; b++) {
        // Nearly all of them are far apart.
        const dx = easting[b]! - x;
        if (!(dx < LONGEST && dx > -LONGEST)) continue;
        const o = cars[b]!;
        if (!o.active || o.spared > 0 || (c.crash > 0 && o.crash > 0)) continue;
        if (depth(c.box, o.box) < DENT) continue;
        const v = Math.hypot(c.box.fx * c.v - o.box.fx * o.v, c.box.fz * c.v - o.box.fz * o.v);
        if (v < BUMP) continue;
        this.crashed((c.obj.x + o.obj.x) / 2, (c.obj.z + o.obj.z) / 2, v);
        // One after the other they get going again, so the junction clears by itself.
        const wait = this.rng.range(8, 12);
        this.dent(c, wait);
        this.dent(o, wait + 3);
        break;
      }
    }
  }

  /** It has run into what another one pulls. Returns true when it did. */
  private clash(c: Car, t: Tow): boolean {
    const o = t.car;
    if (o === c || o.tow !== t || c.spared > 0 || o.spared > 0 || (c.crash > 0 && o.crash > 0) || depth(c.box, t.box) < DENT) return false;
    const v = Math.hypot(c.box.fx * c.v - t.vx, c.box.fz * c.v - t.vz);
    if (v < BUMP) return false;
    this.crashed((c.obj.x + t.obj.x) / 2, (c.obj.z + t.obj.z) / 2, v);
    const wait = this.rng.range(8, 12);
    this.dent(c, wait);
    this.dent(o, wait + 3);
    return true;
  }

  /** Something heavy slides into what it pulls, and takes that along. Returns true when it did. */
  private struck(c: Car, t: Thing): boolean {
    const { obj } = c.tow!;
    const v = Math.hypot(t.vx, t.vz);
    if (t.obj.state === State.Driven || v < HURLED || t.obj.need < obj.need * 0.6 || depth(c.tow!.box, t.box) < DENT) return false;
    this.crashed((obj.x + t.obj.x) / 2, (obj.z + t.obj.z) / 2, v);
    const share = Math.min(0.5, SHOVED / v);
    if (t.from) {
      t.from.vx *= 0.5;
      t.from.vz *= 0.5;
    }
    this.unhook(c, (t.vx * share) / 0.6, (t.vz * share) / 0.6);
    return true;
  }

  /** What is pulled follows, and those on foot beside it make room. */
  private haul(t: Tow, dt: number): void {
    // One of them falls, or slides away.
    if (t.car.obj.state !== State.Driven || t.obj.state !== State.Driven) this.unhook(t.car);
    else if (t.follow(dt)) this.world.stage.moved(t.obj);
  }

  /** With a wheel on the kerb it knocks over cones and bags. */
  private plough(c: Car): void {
    const { box } = c;
    for (let k = -1; k <= 1; k += 2) {
      const s = box.hw * k;
      for (const w of this.world.solids.at(box.x + box.fx * box.hd + box.fz * s, box.z + box.fz * box.hd - box.fx * s)) {
        const t = w.o;
        if (t.need >= HINDERS || t.state !== State.Still || t.arch.cat === 'people' || t.arch.cat === 'vehicles' || t.arch.key === 'stake' || t.arch.key === 'lid' || depth(box, w) < DENT) continue;
        const by = this.rightOf(c, t) ? 1 : -1;
        this.shove(t, box.fx * c.v * 0.6 - box.fz * by * 3, box.fz * c.v * 0.6 + box.fx * by * 3);
        // The list of what stands here is another one now. The next step looks again.
        return;
      }
    }
  }

  private crashed(x: number, z: number, v: number): void {
    this.crashes++;
    this.onCrash(x, z, v);
    this.people?.gape(x, z);
  }

  /** It stands there for a while, a little askew. */
  private dent(c: Car, wait: number): void {
    if (saddled(c.obj.arch.key)) return this.topple(c);
    c.crash = Math.max(c.crash, wait);
    c.tangled = LOOSEN;
    c.v = 0;
    c.blind = false;
    const jolt = this.rng.range(0.16, 0.4) * (this.rng.chance(0.5) ? 1 : -1);
    // One crash after the other does not turn it across the road: from there no wheels would get it back.
    const was = this.askew(c);
    const to = Math.abs(was) > 0.1 ? Math.abs(jolt) * Math.sign(was) : jolt;
    this.knock(c, to - was);
    if (!this.wedged(c)) return;
    // Not into somebody else.
    this.knock(c, -to * 2);
    if (this.wedged(c)) this.knock(c, was + to);
  }

  /** How far its nose points away from where its way leads, in radians. */
  private askew(c: Car): number {
    if (c.swing > 0 || c.inside) return 0;
    const { spot } = this;
    if (c.turn < 0) glide(c.line, c.dir, c.s, 0, spot);
    else this.along(c, Math.min(1, c.turn / c.turnLen) * (POINTS - 1), spot);
    return Math.atan2(c.box.fx * spot.fz - c.box.fz * spot.fx, c.box.fx * spot.fx + c.box.fz * spot.fz);
  }

  /** Whoever is hit may slide: the blow turns it around its middle. It steers straight again as it drives on. */
  private knock(c: Car, by: number): void {
    const o = c.obj;
    c.yaw += by;
    c.bank = 0;
    o.setYaw(c.yaw);
    cover(o, c.box);
    if (c.visit) c.visit.astray = true;
    if (c.swing > 0) {
      c.about.fx = c.box.fx;
      c.about.fz = c.box.fz;
    }
    this.world.stage.moved(o);
  }

  /** The blow throws it back a little, or ahead when it was hit from behind, until nobody is inside it. */
  private untangle(c: Car, dt: number): void {
    c.tangled -= dt;
    // In a yard and while it turns round it is not on the way of any road.
    if (c.inside || c.swing > 0 || c.retreat > 0) return;
    const deep = this.tangle(c);
    if (deep <= 0) {
      c.tangled = 0;
      return;
    }
    const { s, turn, box, tow } = c;
    const { x, z } = box;
    for (const by of [-ROLLS * dt, ROLLS * dt]) {
      if (turn < 0) {
        if (s + by < this.clear(c.line, c.dir, false) || s + by > c.line.length - this.clear(c.line, c.dir, true)) continue;
        c.s = s + by;
      } else {
        if (turn + by < 0 || turn + by >= c.turnLen) continue;
        c.turn = turn + by;
      }
      // It keeps its nose where the blow has turned it, and so does what it pulls: rolling back it would only turn further.
      this.middle(c);
      const dx = this.spot.x - x;
      const dz = this.spot.z - z;
      this.budge(box, tow, dx, dz);
      if (this.tangle(c) < deep) {
        this.pose(c, box.x, box.z, box.fx, box.fz, 0);
        return;
      }
      this.budge(box, tow, -dx, -dz);
      c.s = s;
      c.turn = turn;
    }
  }

  private budge(box: Box, tow: Tow | null, dx: number, dz: number): void {
    box.x += dx;
    box.z += dz;
    if (!tow) return;
    tow.box.x += dx;
    tow.box.z += dz;
  }

  /** How far it and what it pulls are inside others, in metres, all of them together. */
  private tangle(c: Car): number {
    const { tow } = c;
    let sum = 0;
    for (const o of this.cars) if (o !== c && o.active) sum += depth(c.box, o.box) + (tow ? depth(tow.box, o.box) : 0);
    for (let k = this.littered; k < this.filled; k++) {
      const t = this.things[k]!;
      if (t.from !== tow || !tow) sum += depth(c.box, t.box) + (tow ? depth(tow.box, t.box) : 0);
    }
    return sum;
  }

  /** Is it well inside another car, or somebody on a bicycle beside it? */
  private wedged(c: Car): boolean {
    for (let k = this.littered; k < this.filled; k++) {
      const { obj, box } = this.things[k]!;
      if (obj.state === State.Driven && saddled(obj.arch.key) && depth(c.box, box) > DENT * 2) return true;
    }
    for (const o of this.cars) if (o !== c && o.active && (depth(c.box, o.box) > DENT * 3 || (o.tow && depth(c.box, o.tow.box) > DENT * 3))) return true;
    return false;
  }

  /** Something slides into a car. Slow or small it stops there and leaves a dent, else it takes the car along. Returns true when it did. */
  private hit(c: Car, t: Thing, v: number): boolean {
    const weight = t.obj.need / c.obj.need;
    if (weight < 0.3) return false;
    if (c.crash <= 0) this.crashed((c.obj.x + t.obj.x) / 2, (c.obj.z + t.obj.z) / 2, v);
    if (v < HURLED || weight < 0.6 || t.from?.gentle) {
      if (c.crash <= 0) this.dent(c, this.rng.range(6, 9));
      if (t.from) t.from.vx = t.from.vz = 0;
      return !c.active;
    }
    // The two share the speed, so one thing on the loose does not sweep a whole street.
    const share = Math.min(0.5, SHOVED / v);
    if (t.from) {
      t.from.vx *= 0.5;
      t.from.vz *= 0.5;
    }
    const vx = t.vx * share + c.box.fx * c.v * 0.3;
    const vz = t.vz * share + c.box.fz * c.v * 0.3;
    this.release(c, vx, vz);
    this.shove(c.obj, vx, vz);
    return true;
  }

  /** Is something fast on its way to this place? */
  readonly rushing = (x: number, z: number): boolean => {
    for (const c of this.cars) {
      if (!c.active || c.v < 3) continue;
      const dx = x - c.obj.x;
      const dz = z - c.obj.z;
      if (Math.abs(dx) + Math.abs(dz) < 26 && dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) > 0) return true;
      // Nor between the two, nor right in front of what is pulled.
      if (c.tow && sunk(c.tow.box, x, z, 1.5) > 0) return true;
    }
    return false;
  };

  /** Room in front of the car before it reaches somebody. Also deals with those it does reach. */
  private yieldTo(c: Car, dt: number, fx: number, fz: number): number {
    const { people } = this;
    let gap = Infinity;
    if (!people) return gap;
    const o = c.obj;
    // In reverse what it pulls comes first.
    const front = fx * c.box.fx + fz * c.box.fz < 0 ? c.tail : c.len / 2;
    const side = c.wide / 2;
    // On the pavement and in a yard nobody has to be on the road to be in the way.
    const { inside } = c;
    for (const w of inside ? people.list : people.exposed) {
      if (!w.active || (!w.exposed && !inside)) continue;
      const p = w.obj;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      if (dx > 24 || dx < -24 || dz > 24 || dz < -24) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead < -c.len / 2 || ahead > front + 16) continue;
      const beside = dx * fz - dz * fx;
      if (Math.abs(beside) < side + 0.3 && ahead < front + 0.35) {
        // Nobody is knocked over at the pace of a car park. Whoever walks into the side of a long vehicle on its way into a yard is not run over by it.
        if (c.v > (inside ? 3 : 2.5) && w.alit <= 0 && !(inside && ahead < front - 0.4)) {
          people.knock(w, fx, fz, c.v);
          c.shock = 1.6;
          this.beep(c);
        } else if (c.v > 0.05) {
          // A gentle bumper.
          const push = Math.min(side + 0.35 - Math.abs(beside), 2.4 * dt) * (beside < 0 ? -1 : 1);
          p.x += fz * push;
          p.z -= fx * push;
        }
        if (ahead < front - 0.4) continue;
      }
      // Across the pavement somebody is always walking beside a long vehicle. Only those in front of it count.
      if (inside && ahead < front - 0.4) continue;
      // Where will they be in a moment?
      const drift = w.mode === 'idle' || w.mode === 'wait' ? 0 : (Math.sin(w.yaw) * fz - Math.cos(w.yaw) * fx) * w.speed * 0.8;
      const soon = beside + drift;
      const lim = side + 0.55;
      if (Math.min(Math.abs(beside), Math.abs(soon)) > lim && beside * soon > 0) continue;
      gap = Math.min(gap, Math.max(0, ahead - front - 1));
    }
    if (c.tow) gap = Math.min(gap, this.minds(c, c.tow, dt, people));
    if (gap < 1.2 && c.v < 1.6) {
      if (c.held < 1 && c.held + dt >= 1) this.beep(c);
      c.held += dt;
    } else if (gap > 3) c.held = 0;
    return gap;
  }

  /** In a bend the wheels behind come closer to the kerb than those in front. The driver looks into the mirror and lets people go first. */
  private minds(c: Car, t: Tow, dt: number, people: People): number {
    const { box: b, v } = t;
    const now = c.turn < 0 || c.turnLen === 0 ? POSES : Math.floor((c.turn / c.turnLen) * (POINTS - 1));
    if (v < 0.05) return Infinity;
    let gap = Infinity;
    for (const w of people.exposed) {
      if (!w.active) continue;
      const p = w.obj;
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      if (dx > 8 || dx < -8 || dz > 8 || dz < -8) continue;
      for (let k = now + 1; k < Math.min(POSES, now + 4); k++) if (sunk(t.at(k, 0, this.other), p.x, p.z, 0.3) > 0) gap = Math.min(gap, k - now - 0.6);
      const ahead = dx * b.fx + dz * b.fz;
      const beside = dx * b.fz - dz * b.fx;
      const out = Math.abs(beside) - b.hw;
      if (Math.abs(ahead) > b.hd + 0.35 || out > 0.55) continue;
      if (out < 0.3) {
        // The car has gone past them already, so it only touches them with its side.
        const push = Math.min(0.35 - out, 2.4 * dt) * (beside < 0 ? -1 : 1);
        p.x += b.fz * push;
        p.z -= b.fx * push;
      }
      // Does it come closer to them, or away from them?
      if ((t.vx * b.fz - t.vz * b.fx) * beside > 0 || out < 0.3) gap = Math.min(gap, 0.5);
    }
    return gap;
  }

  private beep(c: Car): void {
    if (c.honk > 0) return;
    c.honk = 4;
    this.onHonk(c.obj.x, c.obj.z);
  }

  /** Room in front of the car before whatever it sees. Something that fell on the road does not move by itself, so the driver has to do something about it. */
  private avoid(c: Car, dt: number, env: TrafficEnv, fx: number, fz: number, gap: number): number {
    if (!this.nudge(c, dt, fx, fz, gap)) return gap;
    // A siren has looked for a way past it already. What is small it pushes aside sooner than it could turn.
    const what = this.what!.obj;
    const enough = SHUTS.has(what.arch) ? 2 : !c.rushing ? 5 : what.need < LIGHT ? Infinity : HASTE;
    return c.blocked > enough && this.turnRound(c, env) ? Infinity : gap;
  }

  /** Waits in front of something that lies in the way, and pushes it aside in the end. The car drives towards (fx, fz). Is there anything? */
  private nudge(c: Car, dt: number, fx: number, fz: number, gap: number): boolean {
    const what = this.what?.obj;
    // Somebody comes back for what is only parked there.
    if (!what || what.state !== State.Still || what.awaited || gap > 1.5) {
      // A siren backs up in front of it and comes again, and that is still the same thing.
      c.blocked = Math.max(0, c.blocked - (c.rushing ? dt / 4 : dt));
      return false;
    }
    if (c.v < 0.4) c.blocked += dt;
    if (c.blocked > 1.5 && c.blocked - dt <= 1.5) this.beep(c);
    // What the ministry has put there is not pushed aside: back the way they came, or wait until it is gone.
    if (SHUTS.has(what.arch)) return true;
    // The lid of the helicopter hangs on a cable, and does not lie there for long.
    if (what.arch.key === 'lid') return true;
    // Small things soon, sooner in the middle of a junction, at once when it is urgent, large ones only when there is no other way out.
    if (c.blocked <= (what.need < LIGHT ? (c.rushing ? 1 : c.turn >= 0 ? 1.5 : NUDGE) : c.swing > 0 ? ACROSS : HEAVE)) return true;
    const was = c.pushed;
    // It has hardly moved: there is a wall or a post on that side.
    const stays = was.side !== 0 && Math.abs(what.x - was.x) + Math.abs(what.z - was.z) < 0.6;
    // Whoever turns round to the left needs its left side, and in reverse the other one.
    const s = this.sideFor(c, stays ? -was.side : c.swing > 0 || this.rightOf(c, what) ? 1 : -1, this.what!.box);
    if (s !== 0) {
      Object.assign(was, { x: what.x, z: what.z, side: s });
      this.shove(what, fx * 3 - fz * s * 5, fz * 3 + fx * s * 5);
    }
    // Somebody stands on both sides of it: a little later, then.
    c.blocked = s !== 0 ? 0 : c.blocked - 1;
    return true;
  }

  /** To which side something can be pushed out of the lane: 1 to the right, -1 to the left, 0 when somebody on a bicycle is in the way on both. `s` is tried first. */
  private sideFor(c: Car, s: number, box: Box): number {
    const b = this.probe;
    let any = 0;
    for (const side of [s, -s]) {
      b.fx = box.fx;
      b.fz = box.fz;
      b.hw = box.hw;
      b.hd = box.hd;
      let free = true;
      for (let d = 0.8; d < 3.5 && free; d += 0.8) {
        b.x = box.x + (c.box.fx * 0.6 - c.box.fz * side) * d;
        b.z = box.z + (c.box.fz * 0.6 + c.box.fx * side) * d;
        for (let k = this.littered; k < this.filled && free; k++) {
          const t = this.things[k]!;
          free = !(t.obj.state === State.Driven && saddled(t.obj.arch.key) && depth(b, t.box) > 0);
        }
      }
      if (!free) continue;
      b.x = box.x + (c.box.fx * 0.6 - c.box.fz * side) * 1.6;
      b.z = box.z + (c.box.fz * 0.6 + c.box.fx * side) * 1.6;
      if (!this.bars(c, b)) return side;
      any ||= side;
    }
    return any;
  }

  /** Would something lie right in front of another car there? That one would only push it back. */
  private bars(c: Car, b: Box): boolean {
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      const { fx, fz } = o.box;
      const dx = b.x - o.box.x;
      const dz = b.z - o.box.z;
      const on = dx * fx + dz * fz;
      if (on < 0 || on > o.box.hd + 6) continue;
      const wide = Math.abs(b.fx * fz - b.fz * fx) * b.hd + Math.abs(b.fx * fx + b.fz * fz) * b.hw;
      if (Math.abs(dx * fz - dz * fx) < o.box.hw + wide) return true;
    }
    return false;
  }

  /** Is the kerb the closer way out for something in the lane? */
  private rightOf(c: Car, o: Obj): boolean {
    const dx = o.x - c.obj.x;
    const dz = o.z - c.obj.z;
    return -dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw) > -1.2;
  }

  /**
   * Turns round into the opposite lane when that is free: in one curve where the road is wide, else in three moves
   * with a real reverse. Where there is no room for that, or for somebody that long, it stays.
   */
  private turnRound(c: Car, env: TrafficEnv): boolean {
    const { line } = c;
    const inside = c.turn >= 0;
    // Out of a junction only when it has just driven in and still points along its road.
    if ((inside && (c.forked || c.rushing || c.turn > c.len)) || c.over || c.mull > 0 || c.len > 8 || c.tow || c.hunter) return false;
    // Nobody measures the road all the time.
    c.mull = 0.5;
    const dir = -c.dir;
    const on = c.s + Math.max(0, c.turn);
    const s = line.length - on;
    // Not over a platform in the middle of the road, nor where the lane bends around it.
    if (this.world.cutter.bays(line).some((b) => b.deck && Math.abs((c.dir > 0 ? on : s) - b.s) < reachOf(b) + c.len)) return false;
    const lo = inside ? c.len / 2 : this.clear(line, dir, false) + c.len / 2;
    const hi = line.length - this.clear(line, dir, true) - c.len / 2;
    if (s < lo || s > hi - 1) return false;
    // A gap for those who come from behind in that lane.
    for (const o of this.cars) if (o !== c && Traffic.on(o, line, dir, c.lane) && Math.abs(o.s - s) < (o.s < s ? o.len / 2 : o.tail) + c.len / 2 + (o.s < s ? 5 + o.v * 2 : 5)) return false;
    // Nor in front of those who are on their way through the junction into it.
    if (inside && this.cars.some((o) => o !== c && o.active && (o.turn >= 0 || o.over) && o.next === line && o.nextDir === dir)) return false;
    const [x, z, fx, fz] = ride(line, c.dir, on, 0);
    if (inside && fx * c.box.fx + fz * c.box.fz < 0.9) return false;
    const side = laneAt(line, c.lane) + keep(c, line, c.lane);
    // What it stands in front of may leave no room for the nose. Then it backs up first.
    for (const back of BACK) {
      if (s + back > hi) break;
      c.about.start({ x: c.obj.x, z: c.obj.z, fx: c.box.fx, fz: c.box.fz }, { x, z, fx, fz }, line.half, side, c.wide, c.len, c.body, back);
      if (!this.sweeps(c, env)) continue;
      // Where it ends up has to be on this road as well.
      const at = s - ((this.around.x - x) * fx + (this.around.z - z) * fz);
      if (at < lo || at > hi - 1) continue;
      c.dir = dir;
      c.s = s;
      c.next = null;
      c.turn = -1;
      c.swing = 1;
      c.v = c.jammed = c.lost = c.stuck = c.retreat = c.since = c.vain = c.dodge = 0;
      c.gear = c.about.gear;
      c.pass = c.over = false;
      c.pull = c.side = keep(c, line, c.lane);
      c.blocked = c.held = c.waited = c.queued = c.ceded = c.due = 0;
      c.halt = null;
      c.looked = true;
      return true;
    }
    return false;
  }

  /** Is there room for a car on every bit of its way round? */
  private sweeps(c: Car, env: TrafficEnv): boolean {
    const b = this.probe;
    const { around } = this;
    around.copy(c.about);
    b.hw = c.wide / 2 + NARROW;
    b.hd = c.len / 2 + NARROW;
    while (!around.done) {
      around.step(0.4);
      if (around.cramped) return false;
      b.x = around.x;
      b.z = around.z;
      b.fx = around.fx;
      b.fz = around.fz;
      if (sinks(b, env)) return false;
      for (const o of this.cars) if (o !== c && o.active && depth(b, this.passing(o)) > 0) return false;
      for (let k = 0; k < this.filled; k++) if (depth(b, this.things[k]!.box) > GRAZE) return false;
    }
    return true;
  }

  /** One step of the way round. */
  private revolve(c: Car, dt: number, env: TrafficEnv): void {
    const { about } = c;
    const { around, probe: b } = this;
    const { gear } = about;
    c.gear = gear;
    // Metres until it has to stop and change gear.
    around.copy(about);
    let left = 0;
    while (left < 4 && around.gear === about.gear && !around.done) left += around.step(0.25);
    let cap = around.gear === about.gear ? SWING : Math.min(SWING, 0.25 + Math.sqrt(2 * 2 * left));
    this.expect(c);
    let gap = this.sight(c);
    this.nudge(c, dt, c.box.fx * gear, c.box.fz * gear, gap);
    b.hw = c.box.hw;
    b.hd = c.box.hd;
    this.reach(1, b);
    const brink = sinks(b, env) && !sinks(c.box, env);
    if (brink) gap = 0;
    c.honk = Math.max(0, c.honk - dt);
    c.shock = Math.max(0, c.shock - dt);
    const clear = this.yieldTo(c, dt, c.box.fx * gear, c.box.fz * gear);
    // Its patience ends with people, never with a car or a hole in front of it.
    gap = Math.min(gap, c.held > PATIENCE ? Math.max(clear, 0.3) : clear);
    if (gap <= 0.05 || c.shock > 0 || c.jammed < 0) cap = 0;
    else cap = Math.min(cap, Math.sqrt(2 * 4 * gap));
    c.v = cap < c.v ? Math.max(cap, c.v - BRAKE * dt) : Math.min(cap, c.v + 2.5 * dt);
    if (c.v < 0.05) {
      c.jammed += dt;
      // The hole moves on, and then there is a way out again.
      if (!brink) c.lost += dt;
    } else c.jammed = 0;
    if (c.lost > LOST || about.moves > SHUNTS) {
      // No way out in either direction. It stays there until somebody pushes it aside, or something eats it.
      this.release(c);
      this.world.abandon(c.obj);
      return;
    }
    // Somebody has come too close since it looked. There is more room on the other side.
    if (c.jammed > JAMMED) about.shift();
    about.step(c.v * dt);
    if (about.gear !== gear) {
      c.v = 0;
      c.jammed = -SHIFT;
    }
    this.pose(c, about.x, about.z, about.fx, about.fz, dt);
    this.moor(c);
    if (!about.done) return;
    // From here on it follows its new lane, and the rest of the curve is only a change of lanes.
    c.swing = 0;
    c.gear = 1;
    c.drift.slope = about.slope;
  }

  /** One step in a yard, or on the way into it or out of it. */
  private roam(c: Car, v: Visit, dt: number, env: TrafficEnv): void {
    const { visits, probe: b } = this;
    const { road } = v;
    c.honk = Math.max(0, c.honk - dt);
    c.shock = Math.max(0, c.shock - dt);
    let cap = visits.pace(c, v, dt);
    if (!v.moving) {
      c.v = 0;
      c.gear = 1;
      if (visits.given(v)) this.leaveIt(c);
      return;
    }
    const { gear } = road;
    c.gear = gear;
    if (cap > 0) {
      this.expect(c);
      let gap = this.sight(c);
      const clear = this.yieldTo(c, dt, c.box.fx * gear, c.box.fz * gear);
      const folk = clear < gap;
      // Its patience ends with people, never with a car that stands in front of it.
      gap = Math.min(gap, c.held > PATIENCE ? Math.max(clear, 0.3) : clear);
      b.hw = c.box.hw;
      b.hd = c.box.hd;
      this.reach(1, b);
      // What has come to lie there since it looked, and the hole.
      const brink = sinks(b, env) && !sinks(c.box, env);
      if (brink || (visits.walled(b) && !visits.walled(c.box))) gap = 0;
      cap = gap <= 0.05 || c.shock > 0 || c.jammed < 0 ? 0 : Math.min(cap, Math.sqrt(2 * 4 * gap));
      if (c.v < 0.05) {
        c.jammed += dt;
        // The hole moves on, and then there is a way again. So do people.
        if (!brink && !folk) c.lost += dt;
      } else c.jammed = 0;
      // Behind a queue on the road it only waits, however long that takes.
      const foe = c.foe as Car | null;
      if (v.off && foe && !foe.inside && foe.foe !== c) c.lost = Math.min(c.lost, LOST / 2);
      if (c.lost > LOST) return this.leaveIt(c);
      // Another way, if there is one.
      if (c.jammed > JAMMED * 2) {
        c.jammed = 0;
        v.astray = v.phase === 'go' && !v.off;
      }
    }
    c.v = cap < c.v ? Math.max(cap, c.v - BRAKE * dt) : Math.min(cap, c.v + 2.5 * dt);
    road.step(c.v * dt, c.body);
    this.pose(c, road.x, road.z, road.fx, road.fz, dt);
    if (road.gear !== gear) {
      c.v = 0;
      c.jammed = -SHIFT;
    }
    if (!road.done) return;
    if (v.phase === 'in') {
      c.v = 0;
      visits.settle(v);
      return;
    }
    // Back in its lane, and an ordinary car again.
    const { spot } = this;
    c.line = c.scouted = v.out.line;
    c.dir = v.out.side;
    c.lane = c.line.lanes - 1;
    c.gear = 1;
    visits.drop(v);
    c.jammed = c.lost = c.held = c.waited = c.queued = c.stuck = 0;
    this.moor(c);
    glide(c.line, c.dir, c.s, 0, spot);
    c.drift.slope = clamp((spot.fx * c.box.fz - spot.fz * c.box.fx) / Math.max(0.5, spot.fx * c.box.fx + spot.fz * c.box.fz), -1, 1);
    c.side = c.aim = 0;
    c.looked = false;
    c.halt = null;
  }

  /** Nobody drives it any more. It stays there until somebody pushes it aside, or something eats it. */
  private leaveIt(c: Car): void {
    this.release(c);
    this.world.abandon(c.obj);
  }

  /** After it has driven freely: which place on its road, and how far beside its lane, is where it is now? */
  private moor(c: Car): void {
    const { line, box } = c;
    const { spot } = this;
    const lane = laneAt(line, c.lane);
    const [s, off] = locate(line, box.x, box.z);
    let at = c.dir > 0 ? s : line.length - s;
    let beside = off * c.dir - lane;
    // The way that cars follow is rounder than the road.
    for (let k = 0; k < 3; k++) {
      glide(line, c.dir, at, lane + beside, spot);
      const dx = box.x - spot.x;
      const dz = box.z - spot.z;
      at = clamp(at + dx * spot.fx + dz * spot.fz, 0, line.length);
      beside += dz * spot.fx - dx * spot.fz;
    }
    c.s = at;
    c.drift.off = beside;
  }

  /** Straight back, away from somebody it stands nose to nose with, as long as there is nothing behind it. */
  private retreat(c: Car, dt: number, env: TrafficEnv): void {
    const { box, line } = c;
    const { spot, probe: b } = this;
    if (c.retreat < 0.001) {
      // One step without moving, then forward again.
      c.retreat = c.v = c.dodge = 0;
      c.gear = 1;
      return;
    }
    c.gear = -1;
    c.v = Math.min(REVERSE, c.v + 2 * dt);
    const by = Math.min(c.retreat, c.v * dt);
    b.hw = box.hw;
    b.hd = box.hd;
    b.fx = box.fx;
    b.fz = box.fz;
    b.x = box.x - box.fx * (by + CLOSE);
    b.z = box.z - box.fz * (by + CLOSE);
    let free = c.s - by > this.clear(line, c.dir, false) + c.tail && this.yieldTo(c, dt, -box.fx, -box.fz) > 0.05 && (!sinks(b, env) || sinks(box, env));
    for (const o of this.cars) if (free && o !== c && o.active) free = depth(b, o.box) <= Math.max(GRAZE, depth(box, o.box));
    for (let k = 0; k < this.filled && free; k++) free = (c.tow !== null && this.things[k]!.from === c.tow) || depth(b, this.things[k]!.box) <= Math.max(GRAZE, depth(box, this.things[k]!.box));
    if (c.tow && free) {
      // The same for what it pushes.
      const { box: t } = c.tow;
      b.hw = t.hw;
      b.hd = t.hd;
      b.fx = t.fx;
      b.fz = t.fz;
      b.x = t.x - t.fx * (by + CLOSE);
      b.z = t.z - t.fz * (by + CLOSE);
      free = !sinks(b, env) || sinks(t, env);
      for (const o of this.cars) if (free && o !== c && o.active) free = depth(b, o.box) <= Math.max(GRAZE, depth(t, o.box));
      for (let k = 0; k < this.filled && free; k++) free = this.things[k]!.from === c.tow || depth(b, this.things[k]!.box) <= Math.max(GRAZE, depth(t, this.things[k]!.box));
    }
    if (free) {
      this.pose(c, box.x - box.fx * by, box.z - box.fz * by, box.fx, box.fz, dt);
      this.moor(c);
      glide(line, c.dir, c.s, 0, spot);
      c.drift.slope = clamp((spot.fx * box.fz - spot.fz * box.fx) / Math.max(0.5, spot.fx * box.fx + spot.fz * box.fz), -1, 1);
      c.retreat -= by;
    }
    if (!free) {
      if (c.since > 0 && c.retreat > RETREAT - BUDGED) {
        // It is as stuck as before.
        c.stuck = c.since;
        c.vain = VAIN;
      }
      c.retreat = 0.0001;
    }
    c.retreat = Math.max(c.retreat, 0.0001);
  }

  /**
   * A siren takes the middle of the road as long as somebody is in front of it there. Not because of those behind
   * the junction ahead: at the line it stands in its lane, else nobody gets out of the road that it wants to enter.
   */
  private squeeze(c: Car, next: Line): void {
    if (!c.rushing) {
      c.side = berthing(c);
      return;
    }
    let busy = false;
    // It stays on its own side, whoever is in front of it there.
    let yields = false;
    // Metres to the left of the middle of the road that it needs to get past those who could not move over, and
    // that those who come the other way leave.
    let more = 0;
    let free = OVER;
    // And how far away the closest of both kinds is.
    let slow = Infinity;
    let facing = Infinity;
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o === c.foe && c.stuck > 1 && c.turn < 0 && o.turn >= 0 && o.next === c.line && o.nextDir !== c.dir) {
        // Face to face with somebody who is turning into this road and cannot get out of the junction.
        yields = true;
        break;
      }
      if (o.duty) {
        // Two of them do not meet in the middle: each keeps to its own side until they have passed.
        const d = c.line.length - o.s - c.s;
        if (c.turn >= 0 || o.turn >= 0 || o.line !== c.line || o.dir === c.dir || d < -o.tail - c.tail || d > HEARD) continue;
        yields = true;
        break;
      }
      if (o.line === c.line && o.dir === c.dir && o.turn < 0 && c.turn < 0) {
        if (o.s < c.s - o.len / 2 - c.tail - 1 || o.s > c.s + 24) continue;
        busy = true;
        if (o.lane === 0) {
          // Those who follow the bend around a platform have not moved over because of it.
          more = Math.max(more, (o.wide + c.wide) / 2 + BY - laneAt(o.line, 0) - o.pull + this.bent(o, 0));
          slow = Math.min(slow, o.s - c.s);
        }
      } else if (o.line === c.line && o.dir !== c.dir && o.lane === 0 && o.turn < 0 && c.turn < 0) {
        const d = c.line.length - o.s - c.s;
        if (d > -o.tail - c.tail && d < (o.v > 0.3 ? HEARD : 24)) {
          free = Math.min(free, laneAt(o.line, 0) + o.pull - (o.wide + c.wide) / 2 - BY);
          facing = Math.min(facing, d);
        }
      }
    }
    // Those who stand at the kerb without a driver do not move over at all.
    for (const p of this.parked) {
      if (c.turn >= 0 || p.line !== c.line || p.dir !== c.dir || c.s > p.s + (p.len + c.len) / 2 + 1 || c.s < p.s - 24) continue;
      busy = true;
      more = Math.max(more, c.wide / 2 + BY - p.edge);
      slow = Math.min(slow, p.s - c.s);
    }
    if (yields) busy = false;
    // Where they leave too little room between them, it goes round one after the other.
    if (more > free && slow < facing) free = OVER;
    // Never beyond the kerb, however far somebody is on the wrong side.
    c.side = busy ? Math.min(berthing(c), -laneAt(c.turn >= 0 ? next : c.line, c.turn >= 0 ? c.nextLane : c.lane) - Math.min(more, free)) : keep(c, c.line, c.lane);
    // Where it is going to stand it wants to be out of the way.
    if (!busy && c.turn < 0 && c.duty && Math.hypot(c.duty.x - c.obj.x, c.duty.z - c.obj.z) < c.duty.near + 16) c.side = berthing(c);
    if (c.dodge > 0) c.side = c.past;
  }

  /** A siren that cannot get past somebody looks for another way there. Returns the metres that it has then. */
  private weave(c: Car, seen: number): number {
    const was = c.aim;
    let best = Number.isFinite(seen) ? Math.max(seen, 0.3) : 0.3;
    c.peer = 0.5;
    c.dodge = 0;
    for (const by of PAST) {
      // Rather where it wanted to go anyway.
      const off = by ?? c.side;
      c.aim = off;
      this.expect(c);
      if (!this.room(c)) continue;
      const gap = Math.min(HOLD, this.sight(c, HOLD));
      if (gap <= best + 0.2) continue;
      best = gap;
      c.dodge = HOLD;
      c.past = off;
    }
    c.aim = c.dodge > 0 ? c.past : was;
    this.expect(c);
    return this.sight(c);
  }

  /** Room in front of a siren in the middle of the road before somebody who comes the other way and has not moved over. */
  private oncoming(c: Car): number {
    let gap = Infinity;
    if (c.turn >= 0) return gap;
    for (const o of this.cars) {
      if (!o.active) continue;
      if ((o.turn >= 0 || o.over) && o.next === c.line && o.nextDir !== c.dir && o.nextLane === 0) {
        // On its way out of the junction into this road. It needs room there before it can move over.
        const d = c.line.length - this.clear(c.line, -c.dir, false) - o.span - ROOMY - c.s - c.len / 2;
        if (d > 0) gap = Math.min(gap, d);
        continue;
      }
      if (o.line !== c.line || o.dir === c.dir || o.lane > 0 || o.turn >= 0 || o.tucked) continue;
      // Not over yet, but there is room enough.
      if (laneAt(o.line, 0) + o.pull + laneAt(c.line, c.lane) + c.side > (o.wide + c.wide) / 2 + BY / 2) continue;
      const d = c.line.length - o.s - c.s - (o.len + c.len) / 2;
      if (d > -1 && d < 26) gap = Math.min(gap, Math.max(0, d - 2) / 2);
    }
    return gap;
  }

  /** Whoever hears a siren on this road keeps to the kerb until it has passed, but not forever. */
  private makeWay(c: Car, dt: number): void {
    c.deaf = Math.max(0, c.deaf - dt);
    const near = this.sirens.length > 0 && c.turn < 0 && c.dwell < 0 && c.swing <= 0 && this.hears(c);
    if (near) {
      if (c.v < 0.5) c.gave += dt;
      if (c.gave > POLITE) {
        c.deaf = DEAF;
        c.gave = 0;
      }
    } else c.gave = 0;
    c.aside = near;
    c.side = near ? berthing(c) : Math.min(keep(c, c.line, c.lane), c.turn < 0 ? this.beside(c) : Infinity);
  }

  /** Metres that it keeps to the left, or to the right, to get past those who stand at the kerb for a moment. */
  private beside(c: Car): number {
    let most = Infinity;
    for (const p of this.parked) {
      if (p.line !== c.line || p.dir !== c.dir || c.s > p.s + p.len / 2 + c.tail + 1 || c.s < p.s - (p.len + c.len) / 2 - 13) continue;
      const off = p.edge - BY - c.wide / 2 - laneAt(c.line, c.lane);
      const left = p.s - c.s - (p.len + c.len) / 2;
      // Close behind it there is no way back: whoever has begun drives on.
      if (left > 3 && c.lane === 0 && this.cramped(c, p, off)) this.holds = Math.min(this.holds, Math.max(0, left - 4.5));
      else most = Math.min(most, off);
    }
    return most;
  }

  /** Would it meet somebody nose to nose on its way past, or find no room to get back into its lane? */
  private cramped(c: Car, p: { s: number; len: number }, off: number): boolean {
    for (const o of this.cars) {
      if (o === c || !o.active || o.line !== c.line || o.turn >= 0 || o.lane > 0) continue;
      if (o.dir === c.dir) {
        const room = o.s - o.tail - p.s - p.len / 2;
        if (o.s > p.s && o.v < 2 && room < c.span + 3) return true;
        continue;
      }
      if (laneAt(o.line, 0) + o.pull + laneAt(c.line, 0) + off > (o.wide + c.wide) / 2 + BY / 2) continue;
      const d = c.line.length - o.s - p.s;
      if (d > -p.len / 2 - o.tail - c.span && d < 14 + o.v * 5) return true;
    }
    return false;
  }

  private hears(c: Car): boolean {
    for (const s of this.sirens) {
      // Face to face with it: neither of them gets any further before this one has moved over.
      if (s === c.foe && s.line === c.line && s.dir !== c.dir) return true;
      const half = (c.len + s.len) / 2 + 2;
      if (s.line === c.line && s.turn < 0) {
        // Metres from the siren to this car, in the direction in which the siren goes.
        const d = s.dir === c.dir ? c.s - s.s : c.line.length - c.s - s.s;
        // Out of patience, but nobody drives off while one of them is coming past.
        if (c.deaf > 0 && (d > half + 5 || s.v < 0.3)) continue;
        if (d > -half && d < HEARD) return true;
      } else if (s.next === c.line && c.deaf <= 0) {
        const left = s.turn >= 0 ? 0 : s.line.length - s.s;
        const d = s.nextDir === c.dir ? c.s : c.line.length - c.s;
        // Right where it wants to come out, somebody at the kerb is still in its way.
        if (baulked(s) && (s.nextDir !== c.dir || d < MOUTH)) continue;
        if (left < NEARBY && d < HEARD - left) return true;
      }
    }
    return false;
  }

  /** Is there a siren behind it, on this road or on its way into it, or one that cannot get into this road because of it? */
  private pressed(c: Car): boolean {
    for (const s of this.sirens) {
      if (s.line === c.line && s.dir === c.dir && s.turn < 0 && s.s < c.s && c.s - s.s < HEARD) return true;
      if (s.next === c.line && s.ahead === c.ahead && baulked(s)) return true;
      if (s.next === c.line && s.nextDir === c.dir && c.s + (s.turn >= 0 ? 0 : s.line.length - s.s) < HEARD) return true;
    }
    return false;
  }

  /** The bus stop, or the tram stop, on this side of this street that is still standing. No street has both. */
  stop(line: Line, side: number, kind: Halt['kind'] = 'bus'): Halt | null {
    for (const c of this.world.chunks.values()) for (const h of c.halts) if (h.kind === kind && h.line === line && h.side === side && h.standing) return h;
    return null;
  }

  /** Bus driver at work. Returns the speed that the next stop allows. */
  private serve(c: Car, dt: number, env: TrafficEnv): number {
    const o = c.obj;
    const { people } = this;
    if (!c.looked && c.turn < 0 && people) {
      c.looked = true;
      const halt = this.stop(c.line, c.dir);
      if (halt && (halt.waiting || o.riders > 2) && this.berth(c, halt) - c.s > (c.v * c.v) / 5) c.halt = halt;
    }
    const h = c.halt;
    c.doors = clamp(c.dwell > 0.2 ? 1 : 0, c.doors - 1.8 * dt, c.doors + 1.8 * dt);
    if (h && this.berth(c, h) - c.s < 13) {
      if (!c.aside) c.side = Math.max(c.side, 0.45);
      // Up to the kerb of the island or the raised path, never onto it.
      if (h.bay) c.side = Math.min(c.side, edge(c.line) - 0.05 - laneAt(c.line, c.lane) - (o.arch.w * o.sx) / 2);
    }
    // Nobody drives off with open doors.
    if (!h || !people) return c.doors > 0 ? 0 : Infinity;
    const d = this.berth(c, h) - c.s;
    const danger = Math.hypot(h.x - env.x, h.z - env.z) < env.r * 1.5 + 9;
    if (!h.standing || danger || d < -1) {
      c.halt = null;
      c.dwell = -1;
      return c.doors > 0 ? 0 : Infinity;
    }
    if (c.dwell < 0) {
      if (d > 0.15) return Math.max(0.5, Math.sqrt(2 * 2.6 * d));
      c.dwell = 0;
      c.exit = 0.9;
      c.off = Math.max(0, Math.min(o.riders - 1, 1 + this.rng.int(5)));
    }
    if (h.bay && !h.bay.island) {
      h.busAt = env.tick;
      // People get off onto the path. The doors stay closed until those who ride there are past, but not for ever.
      if (c.dwell === 0 && c.exit > -PASSING && this.cycling(c.line, h.bay)) {
        c.exit -= dt;
        return 0;
      }
      if (c.dwell === 0) c.exit = 0.9;
    }
    c.dwell += dt;
    h.open(env.tick);
    const kerb = (h.bay ? edge(c.line) + 0.25 : c.line.half + 0.55) - laneAt(c.line, c.lane) - c.pull;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    // First out through the back, then in through the front.
    const at = BUS_DOORS[c.off > 0 ? 1 : 0];
    if (c.doors > 0.8) h.door(o.x + fx * at - fz * kerb, o.z + fz * at + fx * kerb, o);
    c.exit -= dt;
    if (c.off > 0 && c.exit <= 0) {
      c.off = people.alight(h, 0, o) ? c.off - 1 : 0;
      c.exit = 0.7;
    }
    const done = c.off <= 0 && (!h.waiting || o.riders >= ROOM.bus);
    if ((done && c.dwell > 3) || c.dwell > 16) {
      c.halt = null;
      c.dwell = -1;
    }
    return 0;
  }

  /** Where the middle of a bus comes to rest: clear of both junctions. */
  private berth(c: Car, h: Halt): number {
    const lo = this.clear(c.line, c.dir, false) + c.len / 2 + 0.5;
    const hi = c.line.length - this.clear(c.line, c.dir, true) - boxAt(c.line, c.dir < 0) - c.len / 2 - 1.6;
    return clamp(h.s, Math.min(lo, hi), hi);
  }

  /** Rearmost car on a stretch of road. */
  private lastIn(line: Line, dir: number, lane: number, not: Car | null): Car | null {
    let last: Car | null = null;
    for (const o of this.cars) if (o !== not && Traffic.on(o, line, dir, lane) && (!last || o.s < last.s)) last = o;
    return last;
  }

  private mayEnter(c: Car, j: Junction, env: TrafficEnv): boolean {
    const { node } = j;
    if (j.rail && env.railClosed(node)) return false;
    const rush = c.rushing;
    if (!rush && this.sirens.length > 0) {
      // Whoever stands in the way of one of them drives on, also when another one comes: that one may be waiting for the first.
      const blocks = c.waited > CARE && this.sirens.some((s) => s.ahead === node && baulked(s) && s.next && this.crosses(s, c.box, NARROW));
      for (const s of this.sirens) {
        // Nobody overlooks a siren.
        if (s.ahead === node) c.blind = false;
        if (s.ahead !== node || s.turn >= 0 || (c.waited > POLITE && !(baulked(s) && s.queued < AGES && c.queued < AGES * 2)) || (s.line === c.line && s.dir === c.dir)) continue;
        // One that cannot get in waits for the road behind the junction to clear. Nobody else fills it up meanwhile.
        // But when there is room, only those keep it waiting who come across, one after the other.
        const full = baulked(s) && (!s.next || blocks || (s.queued < ENOUGH && this.full(s, s.next, this.clear(s.next, s.nextDir, false))));
        if (full ? s.next === c.next && s.nextDir === c.nextDir : s.line.length - s.s < NEARBY) return false;
      }
    }
    let group = 0;
    let lit = false;
    let bold = rush;
    let gives = false;
    if (!j.signal) for (const a of j.arms) if (a.gives && a.line === c.line && a.start === c.dir < 0) gives = true;
    if (j.signal) {
      const k = j.arms.findIndex((a) => a.line === c.line && a.start === c.dir < 0);
      group = j.arms[k]!.group;
      lit = this.world.lit(node, k);
      if (lit) {
        // Whoever has a light can rely on it.
        c.blind = false;
        // Whoever starts from further back needs longer to the line, and the others have green by then.
        const back = this.back(c.line, c.dir);
        // The box for cyclists is part of that way, unless somebody was stuck in it behind something and stands at the line now.
        const through = clamp(c.line.length - this.clear(c.line, c.dir, true) - 1 - back - c.s - c.len / 2, 0, boxAt(c.line, c.dir < 0));
        const early = back / PACE + (Math.sqrt(c.v * c.v + 2 * PULLING * through) - c.v) / PULLING;
        if (!rush && (signalPhase(this.world.seed, j.clock, env.time) !== group || (early > 0 && signalPhase(this.world.seed, j.clock, env.time + early) !== group))) {
          // Whoever stands in the way of a siren cannot move aside on the spot. The first one goes ahead, with care.
          if (c.v > 0.5 || c.waited < CARE || !this.pressed(c)) return false;
          bold = true;
        }
      }
    }
    // Rather another road than one where the hole lies. Whoever finds none goes there after all.
    if (!rush && !c.duty && !c.hunter && c.queued < FACED) {
      const to = j.arms.find((a) => a.line === c.next && a.start === c.nextDir > 0);
      if (to && this.holed(j, to, c, env) && j.arms.some((a) => a !== to && (a.line !== c.line || a.start !== c.dir < 0) && !this.holed(j, a, c, env))) {
        this.choose(c, j, env);
        return false;
      }
    }
    const next = c.next!;
    // In a ring everybody would soon wait for room that nobody else can give. So only a few are in there at a time.
    if (!rush && this.crowded(c, j)) return false;
    const out = this.clear(next, c.nextDir, false);
    // Past those who made room, but only when there is enough of it to get out of the junction.
    if (rush ? !this.exit(c, next, out) : this.full(c, next, out)) return false;
    // A tram goes first, however long anybody has waited.
    if (this.trams?.ways(node, c.line, c.dir, c.s, c.line.free ? c.box : null).some((b) => this.leads(c, b))) return false;
    // Nor does anybody take the room behind the junction for which it has waited so long.
    if (!rush && mixed(next) && this.trams?.owed(node, next, c.nextDir, c.line, c.s)) return false;
    if (this.crossing(c)) {
      c.gives = true;
      return false;
    }
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o.turn < 0) {
        // Somebody whose tail still sticks out of a road that starts here.
        const behind = o.dir > 0 ? o.line.a : o.line.b;
        if (behind === node && o.s - o.tail < this.clear(o.line, o.dir, false) + 1 && (this.crosses(c, o.box) || (o.tow && this.crosses(c, o.tow.box)))) return false;
      }
      // The two would stand nose to nose in there, and neither has room to back up.
      if (!rush && (c.tight || o.tight) && this.against(c, o, next)) return false;
      // Several nodes that are one junction share its ground: whoever is on the way through at another one of them is in there as well.
      if (j.outer && o.ahead !== node && o.next && (o.turn >= 0 || o.over) && o.line.free && this.world.cutter.junction(o.ahead).clock === j.clock && this.meets(c, o)) return false;
      if (o.ahead !== node || !o.next) continue;
      // It has hardly begun and its tail would swing into the very one who asks, who can still drive out from beside it.
      if (o.foe === c && o.turn >= 0 && o.turn < 1.5 && o.stuck > 2) continue;
      if (o.line === c.line && o.dir === c.dir && o.lane === c.lane) {
        // Not after somebody who has got stuck in there.
        if (o.turn >= 0 && o.v < 1) return false;
        continue;
      }
      // Somebody has waited long for room behind the junction, in the very lane that this one wants to fill.
      if (!rush && o.turn < 0 && !o.over && o.queued > OWED && o.queued > c.queued && o.next === next && o.nextDir === c.nextDir && o.nextLane === c.nextLane && this.full(o, next, out)) return false;
      // From the moment it cannot stop any more, not only once it is in there.
      if (o.turn >= 0 || o.over) {
        // Never while somebody is still on a path that crosses this one, except for those who do not look.
        if ((!c.blind || o.crash > 0 || o.spared > 0) && this.meets(c, o)) return false;
        continue;
      }
      // Where no light says who goes, streams that never end would keep somebody from another side waiting for ever.
      const late = lit ? o.queued > STARVED && o.queued > c.queued && j.arms.some((a) => a.group === group && a.line === o.line && a.start === o.dir < 0) : o.queued > OVERDUE && c.queued < KIND;
      // Whoever stands behind this one in the queue for a road with fewer lanes cannot go first.
      const after = o.line === c.line && o.dir === c.dir && o.next === next && o.s < c.s && c.line.lanes > next.lanes;
      if (late && !after && !rush && this.meets(c, o) && !this.full(o, o.next, this.clear(o.next, o.nextDir, false))) return false;
      // Those on the larger road go first, as long as they are really coming. Nobody waits for them for ever.
      if (gives && !rush && o.v > 2 && c.queued < STARVED / 3) {
        const arm = j.arms.find((a) => a.line === o.line && a.start === o.dir < 0);
        if (arm && !arm.gives && o.line.length - arm.clear - o.s - o.len / 2 < o.v * AHEAD && this.meets(c, o)) return false;
      }
      // On red, only when everybody who has green can still stop.
      if (bold && o.v > 3 && o.line !== c.line && o.line.length - this.clear(o.line, o.dir, true) - o.s - o.len / 2 < (o.v * o.v) / 10 && this.meets(c, o)) return false;
      // Turning left means waiting for those who come the other way.
      if (lit && c.way < 0 && o.way >= 0 && c.waited < 9 && o.v > 2 && o.line !== c.line) {
        const arm = j.arms.find((a) => a.line === o.line && a.start === o.dir < 0);
        if (arm?.group === group && o.line.length - arm.clear - o.s < 16 && this.meets(c, o)) return false;
      }
      // Long and wide ones need more room than their lane: nobody may be about to stop at the line there.
      // The same for those who stand there. After a while this one looks for another way, so nobody waits for ever.
      if (o.line === c.line && o.dir === c.dir) continue;
      const left = o.line.length - this.clear(o.line, o.dir, true) - 1 - Math.max(this.back(o.line, o.dir), o.rushing ? 0 : boxAt(o.line, o.dir < 0)) - o.s - o.len / 2;
      if (left > (o.rushing ? NEARBY : 14)) continue;
      this.standing(o, Math.max(0, left), this.other);
      if (this.crosses(c, this.other, o.v > 0.1 ? NARROW : tightly(c))) return false;
    }
    return true;
  }

  /** Nobody drives faster than in a street where somebody lives on one of its sides. */
  private brisk(l: Line): number {
    const pace = RANK_PACE[rankOf(l) ?? 'street'];
    const { areaOf } = this.world.plan;
    return pace > 1 && !(verge(l, areaOf(l.right)) && verge(l, areaOf(l.left))) ? 1 : pace;
  }

  /** Are there enough in a junction of several nodes already, for somebody who wants to come in from outside? */
  private crowded(c: Car, j: Junction): boolean {
    if (!j.outer) return false;
    const isIn = (l: Line, dir: number): boolean => this.within(l, dir) === j.clock;
    if (isIn(c.line, c.dir) || !isIn(c.next!, c.nextDir)) return false;
    let n = 0;
    // Whoever waits in there for the same place goes first, as in every roundabout.
    if (this.cars.some((o) => o !== c && o.active && o.turn < 0 && o.ahead === c.ahead && o.queued > 1 && o.queued < OVERDUE && isIn(o.line, o.dir))) return true;
    for (const o of this.cars) if (o !== c && o.active && (isIn(o.line, o.dir) || ((o.turn >= 0 || o.over) && o.next && isIn(o.next, o.nextDir)))) n++;
    return n >= INSIDERS;
  }

  /** The number of the junction that has this road inside of it, or -1. */
  private within(l: Line, dir: number): number {
    if (!l.free || l.length > INSIDE) return -1;
    const j = this.world.cutter.junction(dir > 0 ? l.b : l.a);
    return j.arms.some((a) => a.inner && a.line === l) ? j.clock : -1;
  }

  /** Is one of them on this short road, or on the way into it, while the other wants to come in from its other end? */
  private against(c: Car, o: Car, next: Line): boolean {
    if (o.turn >= 0 || o.over) return o.next === next && o.nextDir !== c.nextDir;
    return c.tight && !o.inside && o.line === next && o.dir !== c.nextDir;
  }

  /** Is there no room for this car on the road behind the junction, also when everybody who is on the way there gets their place? */
  private full(c: Car, next: Line, out: number): boolean {
    const last = this.lastIn(next, c.nextDir, c.nextLane, c);
    // In some streets trams and bicycles stand in the same lane.
    const other = Math.min(mixed(next) ? this.trams?.rear(next, c.nextDir) ?? Infinity : Infinity, mixed(next) || next.guests ? this.riders(next, c.nextDir) : Infinity);
    let need = c.span + 1.5;
    if (Math.min(last ? last.s - last.tail : Infinity, other) < out + need) return true;
    const alone = need;
    // Those who still drive come to rest one behind the other, behind the first one that stands or at the next line.
    let end = Math.min(this.endOf(next, c.nextDir), other);
    for (const o of this.cars) if (o !== c && Traffic.on(o, next, c.nextDir, c.nextLane) && o.v < SLOW) end = Math.min(end, o.s - o.tail);
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      if (o.turn >= 0 || o.over ? o.next === next && o.nextDir === c.nextDir && o.nextLane === c.nextLane : Traffic.on(o, next, c.nextDir, c.nextLane) && o.v >= SLOW && o.s - o.tail < end) need += o.span + 1.5;
    }
    // Whoever is the only one goes there, also when the road is shorter than they are.
    return need > alone && end < out + need;
  }

  /** Metres from the start of a road to where the first one stops at its other end, or no end where it simply goes on. */
  private endOf(line: Line, dir: number): number {
    const j = this.world.cutter.junction(dir > 0 ? line.b : line.a);
    if (j.through && !j.rail) return Infinity;
    return line.length - this.clear(line, dir, true) - 1 - Math.max(this.back(line, dir), boxAt(line, dir < 0));
  }

  /**
   * Looks for a way out of the junction for a siren: in its lane, in the middle of the road, or past those who
   * could not make room on the other side of it. What it finds is in `out`.
   */
  private exit(c: Car, next: Line, out: number): boolean {
    const middle = -laneAt(next, c.nextLane);
    const lane = keep(c, next, c.nextLane);
    const free = !this.full(c, next, out);
    const tries = (off: number): boolean => {
      c.out = off;
      if (!this.fits(c, next, out)) return false;
      this.trace(c);
      // Not so that it would cut off somebody at a line there, who may be waiting for the siren to go.
      return !this.cars.some((o) => o !== c && o.active && o.turn < 0 && !o.over && o.v <= 0.1 && o.ahead === c.ahead && o.line !== c.line && this.crosses(c, o.box, tightly(c)));
    };
    // One that is in the middle of the road stays there, but not where it would come out nose to nose with those on their way here.
    const own = free && (c.pull >= 0 || this.cars.some((o) => o !== c && o.active && o.line === next && o.dir !== c.nextDir && o.turn < 0 && !o.tucked && o.line.length - o.s < out + MOUTH));
    return (own && tries(lane)) || WEAVE.some((by) => tries(middle + by)) || (free && !own && tries(lane));
  }

  /** Does a siren touch somebody beside it, or almost? */
  private scrapes(c: Car, o: Car): boolean {
    const b = this.probe;
    [b.x, b.z, b.fx, b.fz, b.hw, b.hd] = [c.box.x, c.box.z, c.box.fx, c.box.fz, c.box.hw + AIR, c.box.hd];
    return depth(b, o.box) > 0;
  }

  /** Does nobody stand where a siren comes out of a junction? */
  private fits(c: Car, next: Line, out: number): boolean {
    const b = this.probe;
    b.hw = c.wide / 2 + NARROW;
    b.hd = c.len / 2;
    const off = laneAt(next, c.nextLane) + this.lean(c);
    for (const o of this.cars) {
      if (o === c || !o.active) continue;
      // Somebody who is still on the way into that road: nobody knows yet how far they get.
      if ((o.turn >= 0 || o.over) && o.next === next && o.nextDir === c.nextDir && Math.abs(laneAt(next, o.nextLane) + (o.turn >= 0 ? o.out : 0) - off) < (o.wide + c.wide) / 2 + BY) return false;
      if (o.line !== next || o.turn >= 0) continue;
      for (let by = 0; by < c.len / 2 + 2; by += 1) {
        glide(next, c.nextDir, out + by, off, b);
        if (depth(b, o.box) > GRAZE || (o.tow && depth(b, o.tow.box) > GRAZE)) return false;
      }
    }
    return true;
  }

  /** Where on its way the last car came too close to something in `crosses`: number of the point. */
  private touch = 0;

  /** Is its way through a junction of a real city so long that others may be gone before it gets to them? */
  distant(c: Car): boolean {
    return !!c.line.free && c.turnLen > LONG;
  }

  /** At least so many seconds until a car in front of a junction gets to where its way last came too close to something. */
  reaches(c: Car): number {
    const d = Math.max(0, (this.touch / (POINTS - 1)) * c.turnLen - c.len / 2);
    return Math.max(d / BRISK, c.v < 0.5 ? Math.sqrt((2 * d) / PULLING) : 0);
  }

  /** Do the ways of two cars through the same junction come too close? Only what the other one still has to do counts. */
  private meets(c: Car, o: Car): boolean {
    const done = o.turn < 0 || o.turnLen === 0 ? 0 : clamp(Math.floor((o.turn / o.turnLen) * (POINTS - 1)), 0, POINTS - 1);
    const b = this.other;
    b.hw = o.wide / 2;
    b.hd = o.len / 2;
    // In a real city a junction may be 60 m long. There it is enough that the other one is gone when this one gets to a place.
    const long = o.turn >= 0 && o.v > 3 && !o.crash && this.distant(c);
    for (let k = done; k < POINTS; k++) {
      this.along(o, k, b);
      if (!this.crosses(c, b)) continue;
      if (!long) return true;
      if ((((k + 1) / (POINTS - 1)) * o.turnLen - o.turn + o.tail) / (o.v * 0.8) + 1 > this.reaches(c)) return true;
    }
    for (let k = done; o.tow && k < POSES; k++) if (this.crosses(c, o.tow.at(k, 0, b))) return true;
    return false;
  }

  /** Does the way of a car through the junction lead through this box, or right past it? */
  private crosses(c: Car, o: Box, apart = APART): boolean {
    const b = this.probe;
    b.hw = c.wide / 2 + apart;
    b.hd = c.len / 2 + apart;
    const near = b.hw + o.hw;
    const reach = Math.sqrt(b.hw * b.hw + b.hd * b.hd) + Math.sqrt(o.hw * o.hw + o.hd * o.hd);
    for (let k = 0; k < POINTS; k++) {
      const dx = c.path[k * 2]! - o.x;
      const dz = c.path[k * 2 + 1]! - o.z;
      const d = dx * dx + dz * dz;
      if (d > reach * reach) continue;
      this.touch = k;
      if (d < near * near) return true;
      this.along(c, k, b);
      if (depth(b, o) > 0) return true;
    }
    for (let k = 0; c.tow && k < POSES; k++) if (depth(c.tow.at(k, apart, b), o) > 0) return true;
    return false;
  }

  /** Puts a new car in its lane, with its nose along it. */
  settleIn(c: Car): void {
    glide(c.line, c.dir, c.s, laneAt(c.line, c.lane) + c.pull, this.spot);
    c.body = chassis(c.len);
    this.pose(c, this.spot.x, this.spot.z, this.spot.fx, this.spot.fz, 0);
  }

  /** Where the middle of a car is on its way. */
  private middle(c: Car): void {
    const { spot } = this;
    if (c.turn < 0) glide(c.line, c.dir, c.s, laneAt(c.line, c.lane) + c.pull, spot);
    else {
      this.ends(c, this.clear(c.line, c.dir, true), this.clear(c.next!, c.nextDir, false));
      [spot.x, spot.z] = this.bend(Math.min(1, c.turn / c.turnLen));
    }
  }

  /** The middle of a car goes along its line, and the rest of it follows. */
  private place(c: Car, dt: number): void {
    const { spot } = this;
    const { box } = c;
    this.middle(c);
    spot.fx = box.fx;
    spot.fz = box.fz;
    trail(spot, c.body.rear, spot.x - box.x, spot.z - box.z);
    this.pose(c, spot.x, spot.z, spot.fx, spot.fz, dt);
  }

  private pose(c: Car, x: number, z: number, fx: number, fz: number, dt: number): void {
    const o = c.obj;
    const { box } = c;
    const right = box.fx * fz - box.fz * fx;
    const lean = dt > 0 ? banked(c.v, right / dt) : 0;
    c.bank += (lean - c.bank) * Math.min(1, dt * 5);
    if (dt > 0 && x === o.x && z === o.z && right === 0 && Math.abs(c.bank) < 1e-4) return;
    c.yaw = Math.atan2(fx, fz);
    o.x = x;
    o.z = z;
    tilt(o, c.yaw, c.bank);
    cover(o, box);
    this.world.stage.moved(o);
    if (saddled(o.arch.key)) this.saddles.carry(o);
  }
}

/**
 * Does a siren stand in front of a junction without getting in? Whoever is in its way there has to drive on. They
 * cannot move over while they stand, and if they waited for it as well, nobody would ever move.
 */
function baulked(s: Car): boolean {
  return s.turn < 0 && s.v < 0.3 && s.queued > CARE;
}

/**
 * Metres between the way of somebody through a junction and those who stand at the lines there. A siren that just fits
 * in between gets stuck in the turn. So at first it waits for them to drive on, and squeezes past when they cannot.
 */
function tightly(c: Car): number {
  return c.rushing && c.queued < PATIENCE ? NARROW : -GRAZE;
}

/** Is the hole where this road begins, for somebody so wide and long who rides `off` metres from its middle? They would have to stand in the junction. */
export function sunken({ node }: Junction, a: Arm, off: number, wide: number, len: number, env: { x: number; z: number; r: number }): boolean {
  const x = env.x - node.x;
  const z = env.z - node.z;
  const on = x * a.dx + z * a.dz;
  return on > 0 && on - env.r < a.clear + len + 2 && Math.abs(a.dx * z - a.dz * x - off) < env.r + wide / 2 + 0.4;
}

/** Is any of it over the hole, or right at the rim? */
function sinks(b: Box, env: TrafficEnv): boolean {
  const dx = env.x - b.x;
  const dz = env.z - b.z;
  const along = Math.max(0, Math.abs(dx * b.fx + dz * b.fz) - b.hd);
  const beside = Math.max(0, Math.abs(dx * b.fz - dz * b.fx) - b.hw);
  const r = env.r + RIM;
  return along * along + beside * beside < r * r;
}

/** Where the closest place on a line is: metres from its start, and metres that this is to the right of it. */
export function locate(line: Line, x: number, z: number): [s: number, off: number] {
  const p = line.pts;
  let best = Infinity;
  let at = 0;
  let off = 0;
  let from = 0;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2]!;
    const az = p[k - 1]!;
    const ex = p[k]! - ax;
    const ez = p[k + 1]! - az;
    const l = Math.sqrt(ex * ex + ez * ez);
    if (l === 0) continue;
    const u = clamp(((x - ax) * ex + (z - az) * ez) / l, 0, l);
    const d = Math.hypot(x - ax - (ex / l) * u, z - az - (ez / l) * u);
    if (d < best) {
      best = d;
      at = from + u;
      off = ((z - az) * ex - (x - ax) * ez) / l;
    }
    from += l;
  }
  return [at, off];
}

/** How far to the kerb a car has to go so that a siren can pass in the middle. A wide one goes up on the pavement. */
function berthing(c: Car): number {
  return clamp(MIDDLE + c.wide / 2 - laneAt(c.line, 0), 0.4, 1.3);
}

/** How far a wide vehicle keeps to the right on a narrow road, so that others can pass it on the other side. */
function keep(c: Car, line: Line, lane: number): number {
  return lane > 0 ? 0 : Math.max(0, c.wide / 2 + MARGIN - laneAt(line, 0));
}

/**
 * How far to the kerb it comes out of a turn to the right. The nose of anything long swings out over the middle of the
 * road there, and somebody waits on the other side. From there it drives back into its lane.
 */
function hug(c: Car): number {
  return c.way === 1 ? clamp(0.17 * c.len - 0.3, 0, 0.8) : 0;
}

/** Is there room beside somebody on the same road for a siren that comes from behind? */
function passes(c: Car, o: Car, pull: number): boolean {
  return c.turn < 0 && o.turn < 0 && clears(c, laneAt(c.line, c.lane) + pull, o);
}

/** The same for so many metres beside the middle of the road. */
function clears(c: Car, at: number, o: Car): boolean {
  return laneAt(o.line, o.lane) + o.pull - at > (o.wide + c.wide) / 2 + BY / 2;
}

/** How many roads meet at a node. */
function roads(n: Node): number {
  let k = 0;
  for (const l of n.lines) if (ROADS[l.kind] && !l.foot) k++;
  return k;
}
