/** One run of the game. Knows nothing about drawing, sound or input devices. */
import { cos, hypot, sin } from '../core/exact';
import { TAU, clamp, damp, smoothstep } from '../core/math';
import { Rng, hash, hash01 } from '../core/rng';
import { ARCH, MENU, type ArchKey, type Archetype, type Category, type Milestone } from './archetypes';
import { Consequences, SPILL, type Aftermath } from './aftermath';
import { DISH } from './eateries';
import { Birds } from './birds';
import { Boats, type Boat } from './boats';
import { Bodies, MAX_BODIES, type HoleShape } from './bodies';
import { CarFerries } from './carferries';
import { Flotsam } from './flotsam';
import { FULL_ATTENTION, craftScale, type Landing, type Lid, type SiegeEvent } from './airlift';
import { Chase } from './chase';
import { Cordon, type CordonEvent } from './cordon';
import { Crews, MARGIN, type Patch } from './crews';
import { CH } from './terrain';
import { spotOf } from './plan/dam';
import type { Area } from './plan/face';
import type { Node } from './plan/net';
import { Plan } from './plan/plan';
import { corner } from './plan/streets';
import { shares, type Eye } from './around';
import { cradle } from './cradle';
import { Larder } from './larder';
import type { Lens } from './lens';
import type { Gap } from './gaps';
import { RUN_FORMAT, packPairs, packTaken, unpackPairs, unpackTaken, type Frozen, type Taken } from './frozen';
import { RULES, type ModeId, type Rules } from './modes';
import { MUTATIONS, TREATS, baseTraits,offer, traitsOf, type Mutation, type MutationId, type Traits } from './mutations';
import { GULP, Organs, treat } from './organs';
import { Animals } from './animals';
import { People } from './people';
import {
  CLOSING_TIME,
  PERSON_RATIO,
  Chain,
  CLOCK,
  attentionDecay,
  attentionGain,
  canSwallow,
  climb,
  drainRate,
  steady,
  feedOf,
  massForLevel,
  massForRadius,
  massOf,
  radiusForMass,
  scoreFor,
  speedFor,
  GROWTH_BASE,
  GROWTH_POWER,
  FILL_TIME,
  DIG,
  DIG_LEAST,
  DIG_TIME,
  filledRadius,
} from './rules';
import type { Feast } from './calendar';
import { chill } from './folk';
import { SEASON_LENGTH, crowdOf, seasonAt, weatherAt, yearOf, type Season, type Weather } from './seasons';
import { Cycles } from './cycles';
import { Deliveries } from './deliveries';
import { Traffic } from './traffic';
import { Reservoir, type DamEvent } from './dam';
import { Department, type DepartmentEvent } from './department';
import type { Branch } from './plan/offices';
import { Field, type FieldEvent } from './field';
import { Inspection, type InspectionEvent } from './inspection';
import { Lookout, type LookoutEvent } from './lookout';
import { HUSH, Quiet, type QuietEvent } from './quiet';
import { Funfair, type FairEvent } from './funfair';
import { GoldRun, type GoldEvent } from './goldrun';
import { Launch, type LaunchEvent } from './launch';
import { Shopping, type MallEvent } from './mall';
import { Meteor, type MeteorEvent } from './meteor';
import { Occasions } from './occasions';
import { Storm, type StormEvent } from './storm';
import { Match, type MatchEvent } from './stadium';
import { Zoo, type ZooEvent } from './zoo';
import type { Beast } from './plan/zoo';
import { Oddities, type OddEvent } from './oddities';
import { Services, type Fire, type Service } from './services';
import { Tender, type PlugEvent } from './tender';
import { Trains, type Train } from './trains';
import { UNSEEN, Witnesses, loud, watchers } from './watch';
import { Trams } from './trams';
import { Founder, LARGE } from './founder';
import { FIRST, Ufo, type UfoEvent } from './ufo';
import { COARSE, Whole, slicesOf } from './slices';
import { WIRE } from './wires';
import { DAWN_OFFSET, State, World, type Obj, type Stage } from './world';

/** Seconds that something slides on a wet floor before it lies still again. */
const SLIDING = 1.6;
/** Seconds that one may look at the ruins of the headquarters before the question comes. */
const RUINS = 4;

export type CityEvent = 'rush' | 'party' | 'gravy' | 'border';
/** What ended a run, when it was not hunger or the player: the cork, the spades, or the Department was closed and that was all. */
export type Ending = 'corked' | 'filled' | 'completed';

/** Everything the outside world may react to. */
export interface GameHooks {
  /** `people` is how many of them went down: the object itself, or everybody inside it. `unseen` when nobody will report it. */
  swallowed(o: Obj, points: number, multiplier: number, ratio: number, people: number, unseen: boolean): void;
  /** Another piece of something that has been counted already. */
  morsel(o: Obj, points: number, ratio: number): void;
  /** Something of an event of the year went down. It is worth nothing, but the museum wants to know. */
  kept(o: Obj, ratio: number): void;
  /** Something long breaks here, that many metres above the ground. */
  snap(x: number, y: number, z: number, size: number): void;
  squareMeal(bonus: number): void;
  levelUp(level: number): void;
  /** Something new fits. */
  menu(key: Milestone): void;
  district(d: Area): void;
  attention(level: number, up: boolean): void;
  cityEvent(e: CityEvent): void;
  gulp(ok: boolean): void;
  /** A mutation did something here, within this radius. */
  mutation(id: MutationId, x: number, z: number, r: number): void;
  pour(x: number, z: number, tx: number, tz: number, time: number, r: number): void;
  splat(p: Patch): void;
  /** Cement goes back to the mixer at (x, z). */
  returned(p: Patch, x: number, z: number, points: number): void;
  lidAim(lid: Lid): void;
  lidLanded(lid: Lid, how: Landing): void;
  hooked(big: boolean): void;
  snapped(big: boolean): void;
  /** The helicopter is in the hole. */
  downed(big: boolean, points: number): void;
  corkBite(left: number): void;
  siege(event: SiegeEvent, points: number): void;
  /** The Department left something useful behind: cards without a new level. */
  gift(): void;
  scream(n: number): void;
  /** An animal runs from the hole. */
  startled(key: ArchKey, x: number, z: number): void;
  /** A vehicle ran into somebody. */
  knocked(x: number, z: number): void;
  honk(x: number, z: number): void;
  /** Two vehicles ran into each other. */
  crashed(x: number, z: number, v: number): void;
  /** An ambulance, the police or a fire engine sets out. */
  called(what: Service, x: number, z: number): void;
  burning(f: Fire): void;
  doused(f: Fire, by: Service | 'hole' | 'none'): void;
  /** The city misses something that went down here. */
  aftermath(what: Aftermath, x: number, z: number): void;
  /** The survey crawler and its site. */
  field(e: FieldEvent, x: number, z: number, points: number): void;
  /** Fences on the way to a friend. */
  cordon(e: CordonEvent, x: number, z: number): void;
  shot(x: number, z: number, tx: number, tz: number, time: number): void;
  staked(x: number, z: number): void;
  /** The inspector of the ministry and the streets that are closed. */
  inspection(e: InspectionEvent, x: number, z: number, points: number): void;
  /** A crossing that is closed off for a while. */
  quiet(e: QuietEvent, x: number, z: number): void;
  /** The balloon of the survey crawler. */
  lookout(e: LookoutEvent, x: number, z: number, points: number): void;
  /** The harbour tender and its plug. */
  plug(e: PlugEvent, x: number, z: number, points: number): void;
  /** A dam gives way, step by step. */
  dam(e: DamEvent, x: number, z: number, points: number): void;
  /** The rides of an amusement park, and what becomes of them. */
  fair(e: FairEvent, x: number, z: number, points: number): void;
  /** A rocket and its countdown. For a tick `n` is the second, otherwise the points. */
  launch(e: LaunchEvent, x: number, z: number, n: number): void;
  /** The large shopping centre, its alarm and its sale. */
  mall(e: MallEvent, x: number, z: number, points: number): void;
  /** A place of the Department is gone. `branch` is which office it was, or null at the headquarters. */
  department(e: DepartmentEvent, x: number, z: number, points: number, branch: Branch | null): void;
  /** The Department is closed, and the run waits for `settle`. */
  verdict(): void;
  /** Something falls from the sky. */
  meteor(e: MeteorEvent, x: number, z: number, points: number): void;
  /** The golden train, and how many of its wagons are in the hole. */
  gold(e: GoldEvent, x: number, z: number, n: number, points: number): void;
  /** A thunderstorm, and each of its bolts. */
  storm(e: StormEvent, x: number, z: number, points: number): void;
  /** Visitors from far away. */
  ufo(e: UfoEvent, x: number, z: number): void;
  /** Something has happened in the stadium. `n` is what it was worth. */
  match(e: MatchEvent, x: number, z: number, n: number): void;
  /** Something has happened at the zoo. `beast` is who lived in an enclosure that is open now. */
  zoo(e: ZooEvent, x: number, z: number, n: number, beast: Beast): void;
  /** Something odd that a town was proud of. For a call of the bird and a stone that falls `n` is its number, otherwise the points. */
  odd(e: OddEvent, x: number, z: number, n: number): void;
  /** Something large has broken to pieces here: `size` is about how wide. */
  wrecked(x: number, z: number, size: number): void;
  /** Something heavy meets the water: `r` is about how wide. */
  splash(x: number, z: number, r: number): void;
  /** Air comes up from something that sinks. */
  bubbles(x: number, z: number, r: number): void;
  /** Birds take off from the water. */
  flight(x: number, z: number): void;
  closing(on: boolean): void;
  dawn(day: number): void;
  /** A long run has reached the next season. */
  season(s: Season): void;
  over(): void;
}

/** Where a run may begin. */
const BUSY: ReadonlySet<Area> = new Set<Area>(['suburbs', 'oldtown', 'downtown']);

/** Something that stands upright. */
const FLATLY = { qx: 0, qz: 0 } as const;
type Footprint = Pick<Obj, 'arch' | 'x' | 'z' | 'qx' | 'qy' | 'qz' | 'qw' | 'sx' | 'sz' | 'reach'>;

const noop = (): void => undefined;
export const NO_HOOKS: GameHooks = {
  swallowed: noop,
  morsel: noop,
  kept: noop,
  snap: noop,
  squareMeal: noop,
  levelUp: noop,
  menu: noop,
  district: noop,
  attention: noop,
  cityEvent: noop,
  gulp: noop,
  mutation: noop,
  pour: noop,
  splat: noop,
  lidAim: noop,
  lidLanded: noop,
  returned: noop,
  hooked: noop,
  snapped: noop,
  downed: noop,
  corkBite: noop,
  siege: noop,
  gift: noop,
  scream: noop,
  startled: noop,
  knocked: noop,
  honk: noop,
  crashed: noop,
  called: noop,
  burning: noop,
  doused: noop,
  aftermath: noop,
  field: noop,
  cordon: noop,
  shot: noop,
  staked: noop,
  inspection: noop,
  quiet: noop,
  lookout: noop,
  plug: noop,
  dam: noop,
  fair: noop,
  launch: noop,
  mall: noop,
  department: noop,
  verdict: noop,
  meteor: noop,
  gold: noop,
  storm: noop,
  ufo: noop,
  match: noop,
  zoo: noop,
  odd: noop,
  wrecked: noop,
  splash: noop,
  bubbles: noop,
  flight: noop,
  closing: noop,
  dawn: noop,
  season: noop,
  over: noop,
};

/** Everything that moves by itself in a city that a session looks after: shown here, and driven elsewhere. */
export interface Cast {
  /** Puts everybody where they are now. */
  update(dt: number): void;
  /** All of them go past the hole: `takes` says whether it got one. Those on rails only drop in with their middle. */
  offer(takes: (o: Obj, vx: number, vz: number, rail: boolean) => boolean): void;
}

/** Far away from everything, for what falls over in a city without a hole of its own. */
const NOWHERE = { x: 1e7, z: 1e7, r: 0.01, vx: 0, vz: 0 };

export interface GameOptions {
  seed: number;
  stage?: Stage;
  /** The plan of the city, when somebody has begun with it already. */
  plan?: Plan | undefined;
  hooks?: GameHooks;
  /** Start position in metres. */
  x?: number;
  z?: number;
  mass?: number;
  /** Fraction of the usual crowd and traffic. */
  density?: number;
  /** For the whole run. The normal one if there is none. */
  mode?: ModeId;
  /** Off: no mutation is ever offered. Can be changed during the run. */
  cards?: boolean;
  /** Shuffles the cards. Without it they depend on the city alone, and every run in it gets the same ones. */
  shuffle?: number;
  /** Season at the start. Long runs pass on to the next one. */
  season?: Season;
  /** Is it Christmas, see calendar.ts? It stays like that for the whole run. */
  christmas?: boolean;
  /** Which event of the year is it, see calendar.ts? That stays as well. */
  feast?: Feast | null;
  /** A city that others are in already: what they have taken from it, and its time. No cards there, because nobody can stop it. */
  joined?: { taken: Iterable<Taken>; time: number; season: Season; christmas: boolean };
  /** How many times the usual number of cars and people there is room for. A session looks after several players. */
  room?: number;
  /** A run that was put away. It decides about everything above, apart from the density. */
  from?: Frozen;
}

export const DAY_LENGTH = 180;
/** Objects smaller than this fraction of the hole are neither drawn nor counted. They shrink before that, see the stage. */
export const CRUMB = 0.0155;
/** Points on each level for everything in the box of somebody who was bringing it to a door. */
const LOADED = 15;
/** So many metres around the first place of a run have nothing of an event. */
const OPENING = 5;
/** Slope on which a passing hole sets stones rolling. */
const ROLLING = 0.14;
/** While a run is gentle, waiting makes nobody hungrier than this in its first seconds. */
const SPARED = 35;
const SHELTER = 120;
/** What is left of the radius of a hole that has closed in a shared city. */
const SHUT = 0.05;
/** Hunger of a hole that opens again. */
const AGAIN = 70;
/** Attention just below the first stamp. */
const UNNOTICED = 0.9;
/** Most chunks remembered as visited. */
export const TRAIL = 4000;
/** Number of the day after so many seconds. */
export const dayAt = (time: number): number => Math.floor(time / DAY_LENGTH + DAWN_OFFSET) + 1;

const darkAt = (p: number): number => smoothstep(0.56, 0.68, p) * (1 - smoothstep(0.93, 1, p));

/** What the sky of the Long Night shows at each time of the usual day: a run begins at dusk, and it is dark for two thirds of the day. */
const LONG = [[0, 0], [0.06, 0.4], [0.12, 0.53], [0.22, 0.62], [0.32, 0.69], [0.88, 0.92], [1, 1]] as const;
export function longNight(p: number): number {
  const k = Math.max(1, LONG.findIndex(([at]) => p < at));
  const [[a, u], [b, v]] = [LONG[k - 1]!, LONG[k]!];
  return u + ((v - u) * (p - a)) / (b - a);
}

/** Chunks a hole has been under. The oldest are forgotten first, so an endless run stays small. */
export class Trail {
  private readonly seen = new Set<number>();
  private last = NaN;

  private key(cx: number, cz: number): number {
    return (cx + 0x1000000) * 0x2000000 + cz + 0x1000000;
  }

  has(cx: number, cz: number): boolean {
    return this.seen.has(this.key(cx, cz));
  }

  get size(): number {
    return this.seen.size;
  }

  /** All of them, the oldest first. */
  *[Symbol.iterator](): Generator<[number, number]> {
    for (const k of this.seen) yield [Math.floor(k / 0x2000000) - 0x1000000, (k % 0x2000000) - 0x1000000];
  }

  mark(cx: number, cz: number): void {
    const k = this.key(cx, cz);
    if (k === this.last) return;
    this.last = k;
    this.seen.delete(k);
    this.seen.add(k);
    if (this.seen.size > TRAIL) for (const old of this.seen) return void this.seen.delete(old);
  }
}

export interface Beacon {
  active: boolean;
  x: number;
  z: number;
  follow: Obj | null;
  time: number;
}

/** What everything that moves is told about a hole in each step. */
interface Env {
  x: number;
  z: number;
  r: number;
  time: number;
  range: number;
  tick: number;
  railClosed(node: Node): boolean;
  all?: readonly Env[] | undefined;
  eye?: Eye | undefined;
}

export class Game {
  readonly seed: number;
  readonly mode: ModeId;
  readonly rules: Rules;
  readonly plan: Plan;
  readonly world: World;
  readonly bodies: Bodies;
  readonly flotsam: Flotsam;
  /** Large ships that the hole has bitten. */
  readonly founder: Founder;
  readonly traffic: Traffic;
  readonly cycles: Cycles;
  readonly trains: Trains;
  readonly trams: Trams;
  readonly people: People;
  readonly deliveries: Deliveries;
  readonly animals: Animals;
  readonly boats: Boats;
  readonly ferries: CarFerries;
  readonly birds: Birds;
  readonly crews: Crews;
  readonly chase: Chase;
  /** In a shared city: what keeps this hole away from a friend, and the friend whose hole is to be closed. */
  readonly cordon: Cordon | null;
  site: { x: number; z: number; r: number } | null = null;
  readonly services: Services;
  readonly aftermath: Consequences;
  readonly field: Field;
  readonly tender: Tender;
  readonly inspection: Inspection;
  readonly quiet: Quiet;
  readonly lookout: Lookout;
  /** People who would report the next bite. */
  readonly witnesses = new Witnesses();
  /** Did anybody have the hole in sight at the last look around? */
  private noticed = false;
  /** Seconds that the Department has known about the hole. They pass more slowly while nobody sees it. */
  known = 0;
  /** The dam nearby, and the water around it. */
  readonly reservoir: Reservoir;
  /** The amusement park nearby. */
  readonly funfair: Funfair;
  /** The launch site nearby. */
  readonly launch: Launch;
  /** The odd things that the towns nearby are proud of. */
  readonly oddities: Oddities;
  /** The large shopping centre nearby. */
  readonly shopping: Shopping;
  /** The offices of the Department, and what is left of them. */
  readonly department: Department;
  readonly occasions: Occasions;
  /** Somebody from far away who may drop in. */
  readonly ufo: Ufo;
  /** The match in the stadium nearby. */
  readonly match: Match;
  /** Whoever has got out of the zoo. */
  readonly zoo: Zoo;
  /** What the mutations do. */
  readonly organs: Organs;
  /** What there is to eat around. */
  readonly larder: Larder;
  readonly chain = new Chain();
  readonly owned = new Map<string, number>();
  readonly beacon: Beacon = { active: false, x: 0, z: 0, follow: null, time: 0 };
  readonly counts: Record<Category, number> = { street: 0, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 };
  readonly trail = new Trail();
  /** Those of `counts.people` who were inside something. */
  aboard = 0;
  traits: Traits = baseTraits();
  hooks: GameHooks;

  /** The hole. */
  readonly hole: HoleShape = { x: 0, z: 0, r: 1, vx: 0, vz: 0 };
  time = 0;
  mass = 0;
  hunger = 100;
  /** Seconds left before a starving hole closes. */
  closing = CLOSING_TIME;
  score = 0;
  level = 1;
  attention = 0;
  meals = 0;
  /** Helicopters dragged down, and operations won. */
  downs = 0;
  corks = 0;
  /** Harbour tenders pulled in by their own chain. */
  plugs = 0;
  farthest = 0;
  biggest: ArchKey | '' = '';
  private biggestNeed = 0;
  over = false;
  /** Operation Cork has plugged it. */
  corked = false;
  /** The Department is closed, and the player has to say whether that was all. */
  verdict = false;
  /** It was. */
  completed = false;
  private ruins = RUINS;
  /** 0 to 1: how much of the hole has been shovelled full. What it had grown to is not lost, eating digs it out again. */
  filled = 0;
  /** Seconds in which a bite still counts as gone for by the player, not as something that fell in by itself. */
  private sought = 0;

  /** For records and permits: earth that was shovelled in does not take away how wide it has been. */
  get widest(): number {
    return this.filled > 0 ? radiusForMass(this.mass) : this.hole.r;
  }

  /** What ended the run, when it was not hunger or the player. */
  get end(): Ending | null {
    return this.completed ? 'completed' : this.corked ? 'corked' : this.filled >= 1 ? 'filled' : null;
  }

  /** Somebody is still learning how to move and to eat: the Department looks away, and hunger waits. Set from outside. */
  gentle = false;
  /**
   * Somebody is shown how to steer. Nothing falls in, so nobody gets points or a permit for watching, and nobody
   * loses anything by it: no hunger, no filling, and the Department does not get to know the hole.
   */
  fasting = false;
  /** Seconds that went by like that. They do not count for how hard the run is. */
  private watched = 0;
  /** Waiting for the player to pick one of these. */
  choice: Mutation[] | null = null;
  /** In a shared city: somebody looks at the cards. The city goes on, but the hole stands still and does not get hungry. */
  picking = false;
  /** The cards on offer are a gift, not a new level. */
  gifted = false;
  /** New levels come with cards to pick from. */
  cards: boolean;
  /** Nothing has ever been picked: the hole is still the one it started as. */
  pure = true;
  /** Mutations it could have had and went without. */
  without = 0;
  /** How often the cards may be dealt again. */
  rerolls = 1;
  private gifts = 0;
  private giftWait = 0;
  gulpTime = 0;
  /** Seconds since the last gulp the player asked for. */
  private gulpAge = 99;
  gulpWait = 0;
  stun = 0;
  /** 0 to 1, how much cement is holding the hole back. */
  stuck = 0;
  /** Radius of the living and loaded area. Set by the camera. */
  range = 90;
  density: number;
  /** Most people on foot at once. */
  crowd = 90;
  rush = 0;
  /** What the hole is in: the last one that has a name of its own. */
  district: Area;
  season: Season;
  /** Year position at the start; see seasons.ts. */
  private startYear: number;
  private menuIndex = 0;
  /** In a shared city: who drives and walks there. Then nobody of our own does. */
  cast: Cast | null = null;
  readonly guest: boolean;
  private attentionStep = 0;
  private eventWait = 38;
  private lastEvent = -1;
  private sweep = 0;
  /** The event of the year that it began in. */
  readonly feast: Feast | null;
  /** Where the run began. */
  startX: number;
  startZ: number;
  /** It has been told where the city ends. */
  private fenced = false;
  private readonly rng: Rng;
  /** Deals the cards and nothing else, so that a run that is taken up again gets the same ones. */
  private readonly dealer: Rng;

  constructor(given: GameOptions) {
    const { from } = given;
    const opts = from ? { ...given, seed: from.seed, mode: from.mode, cards: from.cards, christmas: from.christmas, feast: from.feast ?? null, x: from.x, z: from.z, mass: from.mass } : given;
    this.seed = opts.seed;
    this.mode = opts.mode ?? 'hungry';
    this.rules = RULES[this.mode];
    this.guest = !!opts.joined;
    this.cards = opts.cards ?? true;
    const room = opts.room ?? 1;
    this.hooks = opts.hooks ?? NO_HOOKS;
    this.density = opts.density ?? 1;
    this.rng = new Rng(hash(opts.seed, 99));
    this.dealer = new Rng(hash(opts.seed, 95, opts.shuffle ?? 0));
    const rng = this.rng;
    // A plan that somebody began with on another day is of no use.
    const christmas = opts.joined?.christmas ?? opts.christmas ?? opts.plan?.christmas ?? false;
    this.world = new World(opts.seed, opts.stage, opts.plan?.christmas === christmas ? opts.plan : new Plan(opts.seed, christmas));
    this.plan = this.world.plan;
    // Not in a shared city: each page has a date of its own.
    this.feast = this.world.feast = opts.joined ? null : (opts.feast ?? null);
    this.larder = new Larder(this.world, (cx, cz) => this.trail.has(cx, cz));
    this.season = opts.joined?.season ?? opts.season ?? 'summer';
    this.startYear = yearOf(this.season);
    weatherAt(this.startYear, this.weather);
    this.bodies = new Bodies(this.world, (o, home) => {
      if (home?.kind !== 'friend') this.swallow(o);
    });
    this.bodies.onSplash = (x, z, r) => this.hooks.splash(x, z, r);
    this.bodies.onBubbles = (x, z, r) => this.hooks.bubbles(x, z, r);
    this.flotsam = new Flotsam(this.world, this.bodies);
    this.founder = new Founder(this.world, { splash: (x, z, r) => this.hooks.splash(x, z, r), bubbles: (x, z, r) => this.hooks.bubbles(x, z, r) });
    this.traffic = new Traffic(this.world, rng, 90 * room);
    this.cycles = new Cycles(this.world, this.traffic, new Rng(hash(opts.seed, 94)), 30 * room);
    this.trains = new Trains(this.world, rng);
    // Luck of their own, so that a city without them stays as it was.
    this.trams = new Trams(this.world, new Rng(hash(opts.seed, 93)));
    this.people = new People(this.world, rng, 150 * room);
    // The water has luck of its own, so that the streets do not notice it.
    this.boats = new Boats(this.world, new Rng(hash(opts.seed, 98)), 30 * room);
    this.people.swimming.hulls = this.boats.list;
    this.people.swimming.onSplash = (x, z, r) => this.hooks.splash(x, z, r);
    this.ferries = new CarFerries(this.world, this.boats, this.people, this.traffic);
    this.people.swimming.ships = this.ferries.ships;
    this.people.swimming.wrecks = this.founder.wrecks;
    this.birds = new Birds(this.world, this.boats);
    this.boats.onSplash = (x, z, r) => this.hooks.splash(x, z, r);
    this.birds.onFlight = (x, z) => this.hooks.flight(x, z);
    this.birds.onSplash = (x, z, r) => this.hooks.splash(x, z, r);
    this.crews = new Crews(this.world, this.traffic, rng, {
      pour: (...a) => this.hooks.pour(...a),
      splat: (p) => {
        this.organs.wasted(p.x, p.z);
        this.hooks.splat(p);
      },
      lidAim: (l) => this.hooks.lidAim(l),
      lidLanded: (l, how) => this.lidLanded(l, how),
      returned: (p, c) => {
        const points = this.reward(150 * this.level);
        this.attention = Math.max(0, this.attention - 0.25);
        this.hooks.returned(p, c.obj.x, c.obj.z, points);
      },
      hooked: (big) => this.hooks.hooked(big),
      snapped: (big) => this.hooks.snapped(big),
      downed: (big) => this.downed(big),
      corkBite: (left) => this.hooks.corkBite(left),
      siege: (e) => this.siege(e),
    });
    this.crews.air.plugging = this.rules.plug;
    this.crews.remote = this.people.shared = this.guest;
    this.chase = new Chase(this.traffic);
    this.cordon = this.guest ? new Cordon(this.world, this.traffic.cars, (e, x, z) => this.hooks.cordon(e, x, z)) : null;
    this.organs = new Organs(this, new Rng(hash(opts.seed, 97)));
    const shove = (o: Obj, vx: number, vz: number): void => {
      // The ball of wool goes its own way, however small it is by now.
      if (o === this.oddities.guest?.obj) return;
      if (this.bodies.add(o, vx, vz)) return;
      // No room in the solver. Cargo has to come down now, anything else can wait for the next push.
      if (o.y > 0.3 && !this.world.strays.includes(o)) {
        o.y = 0;
        // Not far: it can be seen.
        o.z += Math.sign(vz) * 1.5;
      }
      if (!o.chunk) this.world.abandon(o);
      this.world.stage.moved(o);
    };
    this.deliveries = new Deliveries(this.world, this.traffic, this.cycles, this.people);
    this.traffic.people = this.trains.people = this.traffic.saddles.people = this.people;
    this.trains.traffic = this.traffic;
    this.traffic.trams = this.trains.trams = Object.assign(this.trams, { people: this.people, traffic: this.traffic, cycles: this.cycles, trains: this.trains });
    this.traffic.shove = this.trains.shove = this.trams.shove = shove;
    this.traffic.onHonk = (x, z) => this.hooks.honk(x, z);
    this.traffic.onCrash = (x, z, v) => this.hooks.crashed(x, z, v);
    // Those who come later have luck of their own, so that the streets do not notice it.
    this.services = new Services(this.world, this.traffic, {
      called: (...a) => this.hooks.called(...a),
      burning: (f) => this.hooks.burning(f),
      doused: (f, by) => this.hooks.doused(f, by),
    });
    this.traffic.fires = this.services.fires;
    this.aftermath = new Consequences(this.world, this.services, this.people);
    const luck = new Rng(hash(opts.seed, 96));
    this.field = new Field(this.world, luck, { field: (e, x, z) => this.surveyed(e, x, z), shot: (...a) => this.hooks.shot(...a), staked: (x, z) => this.hooks.staked(x, z) }, shove, this.traffic);
    this.tender = new Tender(this.world, this.boats, luck, { plug: (e, x, z) => this.plugged(e, x, z), sink: (o) => this.sink(o) });
    this.inspection = new Inspection(this.world, new Rng(hash(opts.seed, 98)), { inspection: (e, x, z) => this.inspected(e, x, z) }, this.traffic);
    this.lookout = new Lookout(this.world, this.field, { lookout: (e, x, z) => this.lookedOut(e, x, z), sink: (o) => this.sink(o) });
    this.quiet = new Quiet(this.world, new Rng(hash(opts.seed, 100)), { quiet: (e, x, z) => this.hooks.quiet(e, x, z) }, this.traffic, this.people);
    // Without hunger there is no hurry: these give more time.
    const calm = !this.rules.hunger;
    this.funfair = new Funfair(this.world, this.people, { fair: (e, x, z) => this.amused(e, x, z), thrown: (o, vx, vy, vz) => void this.claim(o, vx, vz, null, 0, vy), crushed: (o) => this.crushed(o) }, calm);
    this.launch = new Launch(this.world, this.people, { launch: (e, x, z) => this.launched(e, x, z), crushed: (o) => this.crushed(o) }, calm);
    this.match = new Match(this.world, this.people, { match: (e, x, z) => this.played(e, x, z) });
    this.zoo = new Zoo(this.world, this.people, this.traffic, { zoo: (e, x, z, beast) => this.loose(e, x, z, beast) });
    this.reservoir = new Reservoir(this.world, this.people, { dam: (e, x, z) => this.dammed(e, x, z), swept: (o, vx, vz) => this.swept(o, vx, vz) }, calm);
    // Slowly at first: the water does the rest.
    const slid = (o: Obj, dx: number, dz: number): boolean => this.bodies.count < MAX_BODIES / 3 && this.claim(o, dx * 2, dz * 2, null, SLIDING);
    this.shopping = new Shopping(this.world, this.people, { mall: (e, x, z) => this.shopped(e, x, z), crushed: (o) => this.crushed(o), slid }, calm);
    this.oddities = new Oddities(this.world, this.people, { odd: (e, x, z, n) => this.marvelled(e, x, z, n), crushed: (o) => this.crushed(o), thrown: (o, vx, vz) => void this.claim(o, vx, vz) }, calm);
    this.department = new Department(this.world, { department: (e, x, z, b) => this.reduced(e, x, z, b) }, calm, this.guest);
    // Numbers of their own, so that everything else stays as it is.
    const chance = new Rng(hash(opts.seed, 93, opts.shuffle ?? 0));
    this.occasions = new Occasions(chance, new Meteor(this.world, this.people, chance, { meteor: (e, x, z) => this.fallen(e, x, z), thrown: (o, vx, vy, vz) => void this.claim(o, vx, vz, null, 0, vy), crushed: (o) => this.crushed(o) }, calm), new GoldRun({ gold: (e, x, z, n) => this.golden(e, x, z, n), send: () => this.special('golden'), point: (o, time) => this.setBeacon(o.x, o.z, o, time) }, calm), new Storm(this.world, this.people, chance, { storm: (e, x, z) => this.thunder(e, x, z), thrown: (o, vx, vy, vz) => void this.claim(o, vx, vz, null, 0, vy), shorted: (o) => this.shorted(o) }, calm));
    this.ufo = new Ufo(this.world, this.people, hash(opts.seed, 92, opts.shuffle ?? 0), { ufo: (e, x, z) => this.visited(e, x, z), dropped: (o) => this.dropped(o) }, calm);
    if (this.feast === 'visits') this.ufo.again = (from?.time ?? 0) + FIRST;
    this.animals = new Animals(this.world);
    this.people.rover = this.field.rover;
    this.people.rushing = (x, z) => this.traffic.rushing(x, z) || this.trams.rushing(x, z);
    this.people.cars = this.traffic.cars;
    this.people.visits = this.traffic.visits.list;
    this.people.cycles = this.cycles.list;
    this.people.cycling = this.cycles.passing;
    this.people.driving = this.traffic.rolling;
    this.people.onKnock = (x, z) => this.hooks.knocked(x, z);
    // Born beside the pavement corner of a block, next to a crossing.
    if (opts.x !== undefined && opts.z !== undefined) [this.hole.x, this.hole.z] = [opts.x, opts.z];
    else if (!from) {
      const { x, z, without, cut } = cradle(this.world.cutter, ...this.birthplace());
      [this.hole.x, this.hole.z] = [x, z];
      this.world.miss(without);
      this.world.keep(cut);
      this.world.vacate(x, z, OPENING);
    }
    this.startX = this.hole.x;
    this.startZ = this.hole.z;
    this.mass = opts.mass ?? 0;
    this.hole.r = radiusForMass(this.mass);
    while (this.mass >= massForLevel(this.level + 1)) this.level++;
    while (this.menuIndex < MENU.length && MENU[this.menuIndex]!.need <= this.hole.r) this.menuIndex++;
    this.district = this.world.cutter.areaAt(this.hole.x, this.hole.z) ?? 'suburbs';
    if (from) this.thaw(from);
    if (opts.joined) {
      this.time = opts.joined.time;
      this.lastDay = this.day;
      this.world.miss(opts.joined.taken);
    }
  }

  /** The run as it is now, to be put away. What moves is not part of it, see docs/saving.md. */
  freeze(world: number): Frozen {
    const { hole, organs } = this;
    return {
      v: RUN_FORMAT,
      world,
      seed: this.seed,
      mode: this.mode,
      cards: this.cards,
      year: this.startYear,
      christmas: this.plan.christmas,
      ...(this.feast && { feast: this.feast }),
      dice: [this.dealer.state, organs.rng.state],
      waits: [this.gulpWait, ...organs.waits],
      time: this.time,
      known: this.known,
      x: hole.x,
      z: hole.z,
      startX: this.startX,
      startZ: this.startZ,
      farthest: this.farthest,
      mass: this.mass,
      level: this.level,
      hunger: this.hunger,
      closing: this.closing,
      score: this.score,
      attention: this.attention,
      ...this.crews.air.freeze(),
      filled: this.filled,
      meals: this.meals,
      downs: this.downs,
      corks: this.corks,
      plugs: this.plugs,
      aboard: this.aboard,
      counts: { ...this.counts },
      biggest: this.biggest,
      biggestNeed: this.biggestNeed,
      menu: this.menuIndex,
      owned: [...this.owned],
      pure: this.pure,
      without: this.without,
      rerolls: this.rerolls,
      gifts: this.gifts,
      choice: this.choice?.map((m) => m.id) ?? null,
      gifted: this.gifted,
      golden: this.occasions.gold.been,
      department: this.department.freeze(),
      pantry: organs.pantry,
      spare: organs.spare,
      trail: packPairs(this.trail),
      taken: packTaken(this.world.missing()),
      ferries: this.ferries.timetable.save(),
      ufo: this.ufo.due,
      matches: packPairs(this.match.ended),
      stones: this.oddities.save(),
    };
  }

  private thaw(f: Frozen): void {
    this.time = f.time;
    this.known = f.known;
    this.startYear = f.year;
    weatherAt(f.year + f.time / SEASON_LENGTH, this.weather);
    this.season = seasonAt(this.weather.year);
    this.startX = f.startX;
    this.startZ = f.startZ;
    this.farthest = f.farthest;
    this.level = f.level;
    this.hunger = f.hunger;
    this.closing = f.closing;
    this.score = f.score;
    this.attention = f.attention;
    this.attentionStep = f.attention >= FULL_ATTENTION ? 5 : Math.floor(f.attention);
    this.crews.air.thaw(f);
    this.department.thaw(f.department);
    this.weaken();
    if (this.rules.fill) {
      this.filled = f.filled;
      this.hole.r = filledRadius(this.hole.r, this.filled);
    }
    this.meals = f.meals;
    this.downs = f.downs;
    this.corks = f.corks;
    this.plugs = f.plugs;
    this.aboard = f.aboard;
    Object.assign(this.counts, f.counts);
    // Anything that is not the name of a thing is left out of the report.
    this.biggest = Object.hasOwn(ARCH, f.biggest) ? (f.biggest as ArchKey) : '';
    this.biggestNeed = f.biggestNeed;
    this.menuIndex = Math.min(MENU.length, f.menu);
    this.wear(f.owned.flatMap(([id, n]) => {
      const m = MUTATIONS.find((k) => k.id === id);
      return m && n >= 1 ? [[id, Math.min(m.max, n)] as const] : [];
    }));
    this.pure = f.pure;
    this.without = f.without;
    this.rerolls = f.rerolls;
    this.gifts = f.gifts;
    this.giftWait = 2.4;
    const cards = f.choice?.flatMap((id) => [...MUTATIONS, ...TREATS].find((m) => m.id === id) ?? []) ?? [];
    this.choice = cards.length > 0 ? cards : null;
    this.gifted = f.gifted;
    this.occasions.gold.been = f.golden;
    this.organs.pantry = f.pantry;
    this.organs.spare = Math.min(f.spare, this.organs.level.lungs);
    this.lastDay = this.day;
    for (const [cx, cz] of unpackPairs(f.trail)) this.trail.mark(cx, cz);
    this.world.miss(unpackTaken(f.taken));
    if (f.ferries) this.ferries.timetable.load(f.ferries);
    // Whoever was here when the run was put away has left since.
    if (f.ufo !== undefined) this.ufo.due = f.ufo;
    else if (this.ufo.due < f.time) this.ufo.due = -1;
    this.match.ended.push(...unpackPairs(f.matches ?? ''));
    if (f.stones) this.oddities.load(f.stones);
    this.dealer.state = f.dice[0];
    this.organs.rng.state = f.dice[1];
    this.gulpWait = f.waits[0];
    this.organs.waits = [f.waits[1], f.waits[2], f.waits[3]];
  }

  /** The pavement corner of a busy junction, as close to the middle of the map as there is one. */
  private birthplace(): [number, number] {
    const { cutter, land } = this.world;
    let best: [number, number] | null = null;
    for (let ring = 0; ring < 14 && !best; ring++) {
      const n = Math.max(1, ring * 6);
      for (let k = 0; k < n && !best; k++) {
        const a = (k / n) * 6.2832;
        for (const l of cutter.lines(cos(a) * ring * CH, sin(a) * ring * CH)) {
          if (l.kind !== 'street') continue;
          const j = cutter.junction(l.a);
          if (j.rail || j.arms.length < 3) continue;
          const spot = corner(j, 0);
          const area = cutter.areaAt(spot[0] + (spot[0] - l.a.x) * 0.8, spot[1] + (spot[1] - l.a.z) * 0.8);
          if (!area || !BUSY.has(area) || !land.firm(spot[0], spot[1])) continue;
          best = spot;
          break;
        }
      }
    }
    return best ?? [10, 10];
  }

  get weather(): Weather {
    return this.world.weather;
  }

  /** Moves the run to another time of the year. The city turns with it, there and then. */
  setYear(year: number): void {
    this.startYear = year - this.time / SEASON_LENGTH;
    weatherAt(year, this.weather);
    this.season = seasonAt(year);
    this.world.redress();
    for (const w of this.people.list) if (w.active) chill(w.obj, this.weather.cold);
  }

  private turnYear(): void {
    weatherAt(this.startYear + this.time / SEASON_LENGTH, this.weather);
    const s = seasonAt(this.weather.year);
    if (s === this.season) return;
    this.season = s;
    this.hooks.season(s);
  }

  /** What the player can see. Whoever draws the game keeps it up to date. */
  get lens(): Lens {
    return this.world.lens;
  }

  /** From how many metres away one sees all of what goes on around the hole: a dam that breaks, a wheel that rolls, a rocket. 0 when there is nothing. */
  get spectacle(): number {
    return Math.max(this.reservoir.show(this.hole), this.funfair.show(this.hole), this.launch.show(this.hole), this.match.show(this.hole), this.zoo.show(this.hole), this.occasions.show(this.hole), this.ufo.show(this.hole));
  }

  /** Does something large go on that the hole has begun itself? Also while there is nothing to see of it yet, or no longer. */
  private get underway(): boolean {
    const { reservoir, launch, shopping } = this;
    if (this.spectacle > 0 || shopping.phase === 'warn' || reservoir.phase === 'warn' || reservoir.phase === 'flow') return true;
    return launch.phase !== 'none' && launch.phase !== 'ready' && launch.phase !== 'done';
  }

  /** The picture has changed at once, for example because the phone was turned. */
  refit(): void {
    this.range = this.lens.range;
    this.surround(Infinity);
  }

  /**
   * Loads the city around the hole. On top of a mountain the view is much wider than on level
   * ground, but only in some directions: the world adds what the camera sees out there itself.
   */
  private surround(budget: number): void {
    // Who is asleep and what is sold depends on the time, also where a run goes on.
    this.world.hour = this.dayPhase;
    this.world.night = this.night;
    const radius = this.lens.open ? Math.min(this.range, this.lens.near) : this.range;
    this.world.stream(this.hole.x, this.hole.z - radius * 0.12, radius, budget);
  }

  /** Builds the surroundings in one go. Call after the range is known. */
  prepare(): void {
    this.surround(Infinity);
    if (this.mass === 0 && this.time === 0) this.breakfast();
    if (this.guest) return;
    this.population();
    this.prefill(this.env());
  }

  private prefill(env: Env): void {
    this.traffic.prefill(env);
    this.cycles.prefill(env);
    this.people.prefill(env);
    this.ferries.update(0, env, true);
    this.boats.prefill(env);
    this.trams.prefill(env);
  }

  /** A trail of rubbish along the pavement, so that the first bites are easy to find. */
  private breakfast(): void {
    const first = [ARCH.can, ARCH.boxes, ARCH.can, ARCH.bag, ARCH.cone, ARCH.can] as const;
    const { hole, world } = this;
    // Straight on from the opening, where most of it lies beside the road and not in a wall.
    const spots = (a: number): [number, number][] =>
      first.map((_, k) => {
        const [u, v] = [3.2 + k * 1.9, (k % 2) * 0.7 - 0.35];
        return [hole.x + cos(a) * u - sin(a) * v, hole.z + sin(a) * u + cos(a) * v];
      });
    let trail = spots(0);
    let most = -1;
    // The closer ones count for more: they are the first bites.
    const best = (first.length * (first.length + 1)) / 2;
    for (let k = 0; k < 16 && most < best; k++) {
      const s = spots((k / 16) * TAU);
      const good = s.reduce((sum, [x, z], n) => (!world.solids.hit(x, z, 0.45) && !world.cutter.onRoad(x, z, 0.3) && world.cutter.areaAt(x, z) !== null ? sum + first.length - n : sum), 0);
      if (good > most) [trail, most] = [s, good];
    }
    first.forEach((arch, k) => {
      const [x, z] = trail[k]!;
      const at = world.solids.free(x, z, 0.45, 5, (qx, qz) => hypot(qx - hole.x, qz - hole.z) > hole.r + 1.2 && !world.cutter.onRoad(qx, qz, 0.3));
      if (!at) return;
      const [px, pz] = at;
      this.world.abandon(this.world.spawn(arch, px, pz, k * 1.3, 1, 1, 1, arch === ARCH.cone ? 0xf2703a : 0xe4574c, State.Still));
    });
  }

  private readonly envCache: Env = { x: 0, z: 0, r: 0, time: 0, range: 0, tick: 0, railClosed: (node: Node): boolean => this.trains.closed(node) };

  private env(): Env {
    const e = this.envCache;
    e.x = this.hole.x;
    e.z = this.hole.z;
    e.r = this.hole.r;
    e.time = this.time;
    e.range = this.range;
    return e;
  }

  private readonly calmEnv = { ...this.envCache };

  /** What people see of the hole. If they are not afraid of it, it has no size to run from. */
  private crowdEnv(env: Env): Env {
    if (this.organs.scary) return env;
    return Object.assign(this.calmEnv, env, { r: -3 });
  }

  /** Number of the current step. */
  get tick(): number {
    return this.envCache.tick;
  }

  /** 0 at noon, 1 at midnight. */
  get night(): number {
    return darkAt(this.dayPhase);
  }

  /** What the sky shows. In the Long Night the evening comes early and morning late, but everything else goes by the usual clock. */
  get skyPhase(): number {
    return this.feast === 'night' ? longNight(this.dayPhase) : this.dayPhase;
  }

  /** How dark it looks. */
  get skyNight(): number {
    return this.feast === 'night' ? darkAt(this.skyPhase) : this.night;
  }

  /** 0 is dawn, 0.25 noon, 0.55 dusk, 0.8 midnight. */
  get dayPhase(): number {
    return (this.time / DAY_LENGTH + DAWN_OFFSET) % 1;
  }

  get day(): number {
    return dayAt(this.time);
  }

  /** Next thing to look forward to, with progress from 0 to 1. */
  get nextBite(): { key: Milestone; need: number; progress: number } | null {
    const next = MENU[this.menuIndex];
    if (!next) return null;
    const from = this.menuIndex > 0 ? MENU[this.menuIndex - 1]!.need : 0.5;
    return { key: next.key, need: next.need, progress: clamp((this.hole.r - from) / (next.need - from), 0, 1) };
  }

  get levelProgress(): number {
    const a = massForLevel(this.level);
    const b = massForLevel(this.level + 1);
    return clamp((this.mass - a) / (b - a), 0, 1);
  }

  get gulpCooldown(): number {
    return 5.5;
  }

  /** `wide`: how far one sees, and how much of that nobody else looks at. */
  private population(wide: readonly (readonly [range: number, own: number])[] = [[this.range, 1]]): void {
    // Roughly constant density: the living area grows with the camera.
    const of = (by: number, least: number, most: number): number => wide.reduce((n, [range, own]) => n + clamp(by * (range / 62) ** 2, least, most) * own, 0);
    const { night } = this;
    this.traffic.target = Math.round(of(20, 14, 62) * this.density * (1 - 0.35 * night) * (this.rush > 0 ? 1.7 : this.match.busy > 0 ? 1.5 : 1));
    this.boats.density = this.density * (1 - 0.35 * night);
    this.trams.density = Math.min(1, this.density) * (1 - 0.5 * night);
    this.cycles.target = Math.round(of(9, 7, 26) * this.density * (1 - 0.6 * night) * (1 - 0.75 * this.weather.cold));
    this.people.target = Math.round(Math.min(of(38, 22, 90) * this.density, this.crowd * wide.length) * (1 - 0.6 * night) * crowdOf(this.weather));
  }

  /** Does the run wait for an answer? In a shared city it never does. */
  private get asks(): boolean {
    return this.verdict || (this.choice !== null && !this.guest);
  }

  gulp(): void {
    if (this.over || this.asks || this.picking || this.stun > 0) return;
    const { organs } = this;
    if (this.gulpWait <= 0) this.gulpWait = this.gulpCooldown;
    else if (organs.spare > 0 && this.gulpTime <= 0) organs.spare--;
    else {
      this.hooks.gulp(false);
      return;
    }
    this.gulpTime = organs.gulpLength;
    this.gulpAge = 0;
    this.sought = DIG_TIME;
    if (this.rules.hunger) this.hunger = Math.max(1,this.hunger - organs.gulpCost);
    organs.gulped();
    this.hooks.gulp(true);
  }

  /** A gulp that nobody asked for. */
  puff(seconds: number): void {
    this.gulpTime = Math.max(this.gulpTime, seconds);
  }

  /** Points for something else than eating. Returns how many it were. */
  reward(points: number): number {
    const n = Math.round(points * this.traits.score);
    this.score += n;
    return n;
  }

  /** The same for a piece of something. */
  private credit(whole: Whole, share: number): number {
    const n = whole.pay(share, this.shopping.factor * this.traits.score);
    this.score += n;
    return n;
  }

  /** How many times there are cards to pick from: those on the table, and what comes after them. */
  get waiting(): number {
    if (!this.choice) return 0;
    let n = 1;
    while (this.mass >= massForLevel(this.level + n)) n++;
    return n + this.gifts;
  }

  /** Deals the cards on the table again, if there is a try left. */
  reroll(): boolean {
    if (!this.choice || this.rerolls <= 0) return false;
    this.rerolls--;
    this.choice = this.deal(this.choice);
    return true;
  }

  private deal(not: readonly Mutation[] = []): Mutation[] {
    return offer(this.owned, this.dealer, this.organs.situation(), not);
  }

  /** Puts on exactly these mutations. */
  wear(owned: Iterable<readonly [string, number]>): void {
    this.owned.clear();
    for (const [id, n] of owned) this.owned.set(id, n);
    if (this.owned.size > 0) this.pure = false;
    this.traits = traitsOf(this.owned);
    this.organs.refit();
  }

  /** Takes one of the offered mutations. */
  choose(m: Mutation): void {
    if (!this.choice) return;
    this.choice = null;
    if (m.treat) treat(this, m);
    else this.wear([...this.owned, [m.id, (this.owned.get(m.id) ?? 0) + 1]]);
    this.cleared();
  }

  /** Takes none of them, which costs nothing. */
  decline(): void {
    if (!this.choice) return;
    this.choice = null;
    this.without++;
    this.cleared();
  }

  /** Turns the cards of this run off, those on the table included, or on again. */
  deals(on: boolean): void {
    this.cards = on;
    if (!on) this.decline();
  }

  private abstain(): void {
    this.without++;
    this.snack();
  }

  private cleared(): void {
    this.snack();
    this.gifted = false;
    this.checkLevel();
    this.unwrap();
  }

  /** What every new level brings, with or without a mutation. */
  private snack(): void {
    this.hunger = Math.min(100, this.hunger + 12);
  }

  /** Advances the run. (ix, iz) is the wanted direction, with a length of at most 1. */
  update(dt: number, ix: number, iz: number): void {
    if (this.over && this.guest) return this.look(dt);
    if (this.over || this.asks) return;
    if (this.picking) ix = iz = 0;
    this.time += dt;
    this.turnYear();
    this.move(dt, ix, iz);
    // More of the city is visible to the north, away from the camera.
    this.surround(1);
    this.population();
    this.envCache.tick++;
    const env = this.env();
    if (this.guest) {
      this.cast?.update(dt);
      // Only whoever has jumped off a ride of ours.
      this.people.target = 0;
    } else {
      this.trains.update(dt, env);
      this.trams.update(dt, env);
      this.cycles.update(dt, env);
      this.meet();
      this.traffic.update(dt, env);
      this.deliveries.update(dt, env);
    }
    this.people.screams = 0;
    this.people.update(dt, this.crowdEnv(env));
    if (!this.guest) {
      this.animals.update(dt, this.hole, this.range, !this.organs.hushed);
      this.ferries.update(dt, env);
      // To a boat that sees no hole it is as small as this, and there is nothing to steer around.
      this.boats.update(dt, this.organs.level.glide ? Object.assign(this.calmEnv, env, { r: -1.2 }) : env);
    }
    this.birds.update(dt, env);
    // One thing at a time. The helicopter waits for the others, they wait for its lid, and during the big operation they stay away.
    const { heli, lid } = this.crews;
    if (this.struck || this.inspection.warning) heli.cooldown = Math.max(heli.cooldown, 2.5);
    // However long it lasts, only the beginning of a gulp catches a lid or a plug.
    this.gulpAge += dt;
    const snap = this.gulpTime > 0 && this.gulpAge < GULP;
    this.crews.air.wait = this.occasions.now !== null;
    this.crews.update(dt, this.hole, this.attention, snap, env);
    const busy = lid.phase !== 'idle';
    const pause = this.crews.air.final || this.crews.air.truce > 0;
    const quiet = pause || this.department.closed;
    this.aftermath.update(dt);
    if (!this.guest) this.services.update(dt, env, this.attention, quiet);
    this.field.update(dt, this.hole, this.attention, quiet, busy || this.inspection.warning, this.range);
    this.cordon?.update(dt, this.hole, this.department.closed ? null : this.site);
    // Cars and boats are driven by the session, and it has none of these yet.
    if (!this.guest) {
      this.lookout.update(dt, this.hole, this.attention, quiet, snap);
      this.tender.update(dt, this.hole, this.attention, quiet, busy || this.inspection.warning, snap, env);
      this.inspection.update(dt, this.hole, this.attention, quiet, busy || this.struck || this.occasions.now !== null || this.ufo.engaged, env);
      this.quiet.update(dt, this.hole, this.attention, this.crews.air.truce > 0, this.range);
    }
    if (this.witnesses.update(dt, this)) this.noticed = watchers(this).length > 0;
    if (!this.fasting) this.known += dt * (this.noticed ? CLOCK.seen : CLOCK.unseen);
    this.reservoir.update(dt, this.hole);
    this.funfair.update(dt, this.hole);
    this.launch.update(dt, this.hole);
    this.shopping.update(dt, this.hole);
    // What rolls or runs there would be somewhere else on each page.
    if (!this.guest) this.oddities.update(dt, this.hole);
    this.bodies.steady = this.oddities.guest?.obj ?? null;
    this.traffic.visits.alarmed = this.shopping.shut;
    this.match.update(dt, this.hole, this.pull(true));
    if (!this.guest) this.zoo.update(dt, this.hole, this.range);
    this.department.update(dt);
    // Nothing large begins while the Department is at work or has closed a street, falls, or something else is coming down, and not for somebody who is about to close.
    const falling = this.department.stand > 0 || (this.department.closed && !this.department.asked);
    const shut = this.inspection.warning || this.inspection.closed;
    if (!this.guest) this.occasions.update(dt, this.hole, pause || falling || busy || shut || this.underway || this.ufo.engaged || this.hunger <= 0 || this.field.ring.phase !== 'none' || this.tender.plug.phase !== 'idle' || this.choice !== null);
    // Nor do the visitors come in the middle of any of that. In a shared city each page would have its own, so there are none.
    if (!this.guest) this.ufo.update(dt, this.hole, this.time, pause || falling || busy || shut || this.underway || this.occasions.now !== null || this.hunger <= 0 || this.field.ring.phase !== 'none' || this.tender.plug.phase !== 'idle');
    if (!this.fasting) this.capture();
    if (this.people.screams > 0) this.hooks.scream(this.people.screams);
    if (this.animals.scared > 0) this.hooks.startled(this.animals.scaredKey, this.animals.scaredX, this.animals.scaredZ);
    this.organs.update(dt);
    this.gulpTime = Math.max(0, this.gulpTime - dt);
    this.gulpWait = Math.max(0, this.gulpWait - dt);
    this.bodies.gulp = this.gulpTime > 0 ? 1 : 0;
    this.bodies.step(dt, this.hole, this.reach, this.organs.gaps);
    this.founder.update(dt);
    this.flotsam.update(dt, this.crews.air.tethered);
    this.world.ease(dt);
    this.world.wires.update(dt);
    this.world.tidy((o) => this.quiet.needs(o));
    const kinds = this.chain.variety;
    this.chain.linger = this.organs.linger;
    this.chain.tick(dt);
    if (kinds > 0 && this.chain.count === 0) this.organs.chainOver(kinds);
    this.live(dt);
    this.events(dt);
    this.giftWait -= dt;
    this.unwrap();
    this.sweep += dt;
    if (this.sweep > 1) {
      this.sweep = 0;
      const { strays } = this.world;
      for (let k = strays.length - 1; k >= 0; k--) {
        const o = strays[k]!;
        if (Math.hypot(o.x - this.hole.x, o.z - this.hole.z) > Math.max(this.range * 1.3 + 30, this.oddities.reach(o)) && !this.quiet.needs(o) && this.world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy)) this.world.destroy(o);
      }
    }
  }

  /**
   * A step of a city without a hole of its own, for everybody who is in it: what drives, walks, sails and
   * grazes there. Nothing is eaten here, see `surrender`.
   */
  tend(dt: number, eyes: readonly Eye[]): void {
    const { world } = this;
    this.time += dt;
    this.turnYear();
    if (eyes.length === 0) return;
    this.envCache.tick++;
    // One at a time: nobody sees the city here, and a long step holds up all of them.
    const all = this.watch(eyes, 1);
    const env = all[0]!;
    this.trains.update(dt, env);
    this.trams.update(dt, env);
    this.cycles.update(dt, env);
    this.meet();
    this.chase.update(dt, all);
    this.traffic.update(dt, env);
    this.people.update(dt, env);
    this.animals.update(dt, env, env.range);
    this.ferries.update(dt, env);
    this.boats.update(dt, env);
    for (const e of all) if (e.r > 0) this.frighten(e);
    this.bodies.step(dt, NOWHERE, 1);
    this.flotsam.update(dt, null);
    world.ease(dt);
    world.wires.update(dt);
    this.sweep += dt;
    if (this.sweep < 1) return;
    this.sweep = 0;
    for (const o of [...world.strays]) if (all.every((e) => Math.hypot(o.x - e.x, o.z - e.z) > e.range * 1.3 + 30) && world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy)) world.destroy(o);
  }

  /** Somebody new looks at the city. Where nobody else does, its streets are full at once. */
  welcome(eyes: readonly Eye[], e: Eye): void {
    const all = this.watch(eyes, Infinity);
    const at = all[eyes.indexOf(e)]!;
    if (all.some((o) => o !== at && Math.hypot(o.x - at.x, o.z - at.z) < o.range + at.range)) return;
    this.prefill({ ...at, all: undefined });
  }

  /** Builds the city around everybody, and says how full it should be. */
  private watch(eyes: readonly Eye[], budget: number): Env[] {
    const { world } = this;
    world.hour = this.dayPhase;
    world.night = this.night;
    world.looking = eyes.map((e) => e.lens);
    world.streamAll(eyes.map(({ x, z, lens }) => [x, z - lens.near * 0.12, Math.min(lens.range, lens.near)] as const), budget);
    const { tick, railClosed } = this.envCache;
    const all: Env[] = [];
    for (const eye of eyes) all.push({ x: eye.x, z: eye.z, r: eye.r, time: this.time, range: eye.lens.range, tick, railClosed, all, eye });
    const own = shares(all);
    this.population(all.map((e, k) => [e.range, own[k]!]));
    return all;
  }

  /** Whoever sits or stands close to a hole gets up and runs. */
  private frighten({ x, z, r }: Env): void {
    const fear = r * 1.5 + 4.5;
    const alert = 3 + r * 0.6;
    const span = fear + alert;
    for (let cx = Math.floor((x - span) / CH); cx <= Math.floor((x + span) / CH); cx++) {
      for (let cz = Math.floor((z - span) / CH); cz <= Math.floor((z + span) / CH); cz++) {
        const chunk = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (chunk) for (const o of chunk.objs) if (o && o.arch.cat === 'people' && !o.base && Math.hypot(o.x - x, o.z - z) < fear + alert * hash01(o.look, 61)) this.people.startle(o);
      }
    }
  }

  /** Somebody's hole has got this. Whoever sat in it, or hung on it, is left behind as usual. */
  surrender(o: Obj): void {
    if (o.state === State.Gone) return;
    const { boarding } = this.ferries;
    const { saddles } = this.traffic;
    const body = this.bodies.list.find((b) => b.active && b.obj === o);
    if (body) body.active = false;
    const drives = o.state === State.Driven;
    // It is on its way down, so nobody holds on to it.
    o.state = State.Loose;
    if (saddles.riders.includes(o)) {
      const on = o.carrier!;
      saddles.leave(o);
      if (!saddles.driven(on)) {
        this.traffic.unmanned(on);
        this.cycles.unmanned(on);
      }
    } else if (drives) {
      this.traffic.offer((q) => q === o);
      for (const c of this.cycles.list) if (c.active && c.obj === o) this.cycles.release(c);
      for (const w of this.people.list) if (w.active && w.obj === o) this.people.release(w);
      for (const b of this.boats.list) if (b.active && b.obj === o) this.boats.release(b);
      for (const s of this.ferries.ships) if (s.obj === o) this.ferries.lose(s);
      for (const m of [...boarding.movers]) if (m.obj === o) boarding.lose(m);
      for (const t of this.trains.list) {
        if (t.loads.includes(o)) this.trains.unload(t, o);
        const k = t.cars.indexOf(o);
        if (k >= 0) this.trains.uncouple(t, k);
      }
      for (const t of this.trams.list) {
        const k = t.coaches.findIndex((c) => c.obj === o);
        if (k >= 0) this.trams.uncouple(t, k);
      }
    }
    this.world.destroy(o);
  }

  /** Is the crawler or the tender at work on the hole right now? */
  private get struck(): boolean {
    const { plug } = this.tender;
    return this.field.ring.phase !== 'none' || (plug.phase !== 'idle' && plug.phase !== 'reel');
  }

  /** Tells the traffic what else is on the move: the crawler, and large things that slide about. */
  private meet(): void {
    const { guests } = this.traffic;
    guests.length = 0;
    if (this.field.rover.obj) guests.push(this.field.guest);
    const ball = this.oddities.guest;
    if (ball) guests.push(ball);
    for (const c of this.cycles.list) if (c.active) guests.push(c);
    for (const m of this.ferries.boarding.movers) if (m.exit?.side === 0 && !m.ship) guests.push(m);
    for (const w of this.zoo.out) guests.push(w);
    for (const t of this.trams.list) for (const c of t.coaches) guests.push(c);
    // What has begun to fall, or flies over the roofs, is out of everybody's way.
    for (const b of this.bodies.list) if (b.active && b.caught < 0 && !b.eaten && b.obj.need >= 0.9 && b.obj.y < 1.5 && b.obj.arch.cat !== 'people') guests.push(b);
  }

  /** How much larger than the hole something may be right now, without a gulp. */
  get bite(): number {
    return this.organs.bite;
  }

  private get reach(): number {
    return this.bite * (this.gulpTime > 0 ? 1.12 : 1);
  }

  private move(dt: number, ix: number, iz: number): void {
    const h = this.hole;
    const target = filledRadius(radiusForMass(this.mass), this.filled) * (this.hunger <= 0 ? 0.72 + 0.28 * (this.closing / CLOSING_TIME) : 1);
    h.r += (target - h.r) * damp(3.5, dt);
    this.stun = Math.max(0, this.stun - dt);
    this.stuck = this.crews.grip(h) * this.organs.stick;
    let top = speedFor(h.r, this.organs.pace) * (1 - 0.62 * this.stuck);
    if (this.crews.lid.phase === 'tug') top *= 0.8;
    if (this.stun > 0) top = 0;
    const len = Math.hypot(ix, iz);
    this.sought = len > 0.01 ? DIG_TIME : Math.max(0, this.sought - dt);
    const k = len > 1 ? 1 / len : 1;
    if (len > 0.01) {
      const { land } = this.world;
      land.slope(h.x, h.z);
      top *= climb((land.gx * ix + land.gz * iz) / len);
    }
    // On ice it goes a little faster, and takes longer to turn and to stop.
    const ice = this.world.frozen(h.x, h.z);
    if (ice) top *= 1.15;
    const a = damp((this.stun > 0 ? 10 : this.organs.turn(len > 0.01)) * (ice ? 0.25 : 1), dt);
    h.vx += (ix * k * top - h.vx) * a;
    h.vz += (iz * k * top - h.vz) * a;
    this.organs.move(dt, ix, iz);
    if (this.field.taped) [h.vx, h.vz] = this.field.hold(h, dt, h.vx, h.vz);
    if (this.cordon) [h.vx, h.vz] = this.cordon.hold(h, h.vx, h.vz);
    if (this.inspection.closed) [h.vx, h.vz] = this.inspection.hold(h, dt, h.vx, h.vz);
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    this.launch.hold(h, dt);
    this.reservoir.hold(h);
    if (this.plan.fence?.hold(h) && !this.fenced) {
      this.fenced = true;
      this.hooks.cityEvent('border');
    }
    this.farthest = Math.max(this.farthest, Math.hypot(h.x - this.startX, h.z - this.startZ));
    const cx = Math.floor(h.x / CH);
    const cz = Math.floor(h.z / CH);
    this.trail.mark(cx, cz);
    const d = this.world.cutter.areaAt(h.x, h.z);
    if (d && d !== this.district) {
      this.district = d;
      this.hooks.district(d);
      // Bigger means wider, and mass counts for less the more there is.
      this.mass = (this.mass + GROWTH_BASE) * (1 + this.organs.arrived()) ** (1 / GROWTH_POWER) - GROWTH_BASE;
    }
  }

  /** Does an opening overlap the footprint of an object by at least a little? The hole does, if no place is given. */
  under(o: Footprint, r: number, x = this.hole.x, z = this.hole.z): boolean {
    const dx = x - o.x;
    const dz = z - o.z;
    const lim = r + o.reach;
    if (dx * dx + dz * dz > lim * lim) return false;
    // Yaw only: tilted wrecks are close enough.
    const c = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
    const s = 2 * (o.qx * o.qz + o.qw * o.qy);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const ex = Math.max(0, Math.abs(lx) - (o.arch.w * o.sx) / 2);
    const ez = Math.max(0, Math.abs(lz) - (o.arch.d * o.sz) / 2);
    return ex * ex + ez * ez < r * r;
  }

  /** How far from its middle the hole takes things, as of the last time it looked. */
  private rim = 0;

  /** Metres from its middle within which the hole takes things, with a gulp or without. */
  private pull(gulping: boolean): number {
    const { r } = this.hole;
    return r * 0.93 + (gulping ? (r * 1.3 + 3) * this.organs.breadth : 0);
  }

  private capture(): void {
    const h = this.hole;
    const bite = this.reach;
    const gulping = this.gulpTime > 0;
    const { scary } = this.organs;
    const rim = (this.rim = this.pull(gulping));
    const crumb = h.r * CRUMB;
    const fear = scary ? h.r * 1.5 + 4.5 : rim;
    // Those who sit, stand and talk notice it sooner or later than others, so a group does not jump up as one.
    const alert = scary ? 3 + h.r * 0.6 : 0;
    const span = Math.max(rim + 12, fear + alert);
    const x0 = Math.floor((h.x - span) / CH);
    const x1 = Math.floor((h.x + span) / CH);
    const z0 = Math.floor((h.z - span) / CH);
    const z1 = Math.floor((h.z + span) / CH);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const chunk = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!chunk) continue;
        for (const o of chunk.objs) {
          if (!o) continue;
          if (o.arch.cat === 'people') {
            // Up on a tower there is no way to run. They come down with it.
            if (o.base) continue;
            // Everybody runs. When the streets are too full for that, they go down where they stand.
            if (Math.hypot(o.x - h.x, o.z - h.z) < fear + alert * hash01(o.look, 61) && !(scary && !this.guest && this.people.startle(o)) && this.under(o, rim)) this.take(o, 0, 0);
            continue;
          }
          if (!canSwallow(o.need, h.r, bite)) continue;
          if (o.arch.round && o.need >= crumb) this.loosen(o);
          if (o.state !== State.Still || !this.under(o, rim)) continue;
          if (o.need < crumb) this.world.destroy(o);
          else this.take(o, 0, 0);
        }
      }
    }
    const { strays, liners } = this.world;
    for (let k = liners.length - 1; k >= 0; k--) {
      const o = liners[k]!;
      if (canSwallow(o.need, h.r, bite) && this.under(o, rim)) this.take(o, 0, 0);
    }
    for (let k = strays.length - 1; k >= 0; k--) {
      const o = strays[k];
      if (!o) continue;
      if (o === this.crews.air.tethered && !gulping && Math.hypot(o.x - h.x, o.z - h.z) > h.r * 0.75) continue;
      if (o.stands && this.world.wires.draw(o, h.x, h.z, rim)) continue;
      if (canSwallow(o.need, h.r, bite) && this.under(o, rim)) this.take(o, 0, 0);
      // Whoever escaped from the rim gets up and runs.
      else if (o.arch.cat === 'people') this.people.startle(o);
    }
    if (this.guest) {
      // Each page has a match of its own, and those who play in it.
      this.pitch(bite, rim, crumb);
      for (const w of this.people.list) if (w.active && this.under(w.obj, rim) && this.take(w.obj, 0, 0)) this.people.release(w);
      this.cast?.offer((o, vx, vz, rail) => {
        const over = rail ? Math.hypot(o.x - h.x, o.z - h.z) <= rim + o.reach * 0.45 : this.under(o, rim);
        return over && (o.arch.cat === 'people' || canSwallow(o.need, h.r, bite)) && this.take(o, vx, vz);
      });
      this.graze(bite, rim, crumb);
      return;
    }
    // Whoever sits on two wheels can go down without them. The other way round they are thrown off.
    const { saddles } = this.traffic;
    for (let k = saddles.riders.length - 1; k >= 0; k--) {
      const o = saddles.riders[k];
      if (!o || !this.under(o, rim)) continue;
      const on = o.carrier!;
      if (!this.take(o, 0, 0)) continue;
      saddles.leave(o);
      if (saddles.driven(on)) continue;
      this.traffic.unmanned(on);
      this.cycles.unmanned(on);
    }
    for (const c of this.cycles.list) if (c.active && canSwallow(c.obj.need, h.r, bite) && this.under(c.obj, rim) && this.take(c.obj, c.vx, c.vz)) this.cycles.release(c);
    this.traffic.offer((o, vx, vz) => {
      if (!canSwallow(o.need, h.r, bite) || !this.under(o, rim) || !this.take(o, vx, vz)) return false;
      if (o.arch !== ARCH.official) return true;
      // The door on the far side opens just in time.
      const d = Math.hypot(o.x - h.x, o.z - h.z) || 1;
      const out = Math.max(d, h.r) + 2;
      this.people.bolt(h.x + ((o.x - h.x) / d) * out, h.z + ((o.z - h.z) / d) * out);
      return true;
    });
    const { rover } = this.field;
    if (rover.active && canSwallow(rover.obj!.need, h.r, bite) && this.under(rover.obj!, rim) && this.take(rover.obj!, Math.sin(rover.yaw) * rover.v, Math.cos(rover.yaw) * rover.v)) this.field.release(true);
    const { ufo } = this;
    for (let k = ufo.crew.length - 1; k >= 0; k--) {
      const o = ufo.crew[k]!.o;
      if (o.y < 0.5 * o.sy && canSwallow(o.need, h.r, bite) && this.under(o, rim) && this.take(o, 0, 0)) ufo.taken(o);
    }
    const craft = ufo.low;
    if (craft && canSwallow(craft.need, h.r, bite) && this.under(craft, rim) && this.take(craft, 0, 0)) {
      ufo.taken(craft);
      if (this.beacon.x === ufo.x && this.beacon.z === ufo.z) this.beacon.time = 0;
    }
    this.graze(bite, rim, crumb);
    for (const b of this.boats.list) {
      // On its own chain it has an end of its own.
      if (b === this.tender.boat && this.tender.plug.phase === 'pull') continue;
      if (!b.active || !b.up || !canSwallow(b.obj.need, h.r, bite) || !this.under(b.obj, rim)) continue;
      if (!this.take(b.obj, Math.sin(b.yaw) * b.v, Math.cos(b.yaw) * b.v)) continue;
      this.boats.release(b);
      if (b === this.tender.boat) this.tender.release(true);
    }
    for (const s of this.ferries.ships) if (s.obj && canSwallow(s.obj.need, h.r, bite) && this.under(s.obj, rim) && this.take(s.obj, Math.sin(s.yaw) * s.v, Math.cos(s.yaw) * s.v)) this.ferries.lose(s);
    const { boarding } = this.ferries;
    for (let k = boarding.movers.length - 1; k >= 0; k--) {
      const m = boarding.movers[k]!;
      if (canSwallow(m.obj.need, h.r, bite) && this.under(m.obj, rim) && this.take(m.obj, 0, 0)) boarding.lose(m);
    }
    this.pitch(bite, rim, crumb);
    const { out } = this.zoo;
    for (let k = out.length - 1; k >= 0; k--) {
      const { obj: o, vx, vz } = out[k]!;
      if (!canSwallow(o.need, h.r, bite) || !this.under(o, rim)) continue;
      if (o.need < crumb) this.world.destroy(o);
      else if (!this.take(o, vx, vz)) continue;
      this.zoo.eaten(o);
    }
    for (const w of this.people.list) {
      if (!w.active || !this.under(w.obj, rim)) continue;
      if (this.take(w.obj, 0, 0)) this.people.release(w);
    }
    for (const t of this.trains.list) {
      if (!t.active) continue;
      // Freight comes off piece by piece, long before the wagon fits.
      for (let k = t.loads.length - 1; k >= 0; k--) {
        const o = t.loads[k]!;
        if (!canSwallow(o.need, h.r, bite) || !this.under(o, rim)) continue;
        // On with the train, and off the wagon towards the hole.
        const c = o.carrier!;
        const f = t.pushed ? -1 : 1;
        const dx = 2 * (c.qx * c.qz + c.qw * c.qy) * f;
        const dz = (1 - 2 * (c.qx * c.qx + c.qy * c.qy)) * f;
        const out = Math.sign((h.x - o.x) * -dz + (h.z - o.z) * dx) * 2.5;
        if (this.take(o, dx * t.v * 0.45 - dz * out, dz * t.v * 0.45 + dx * out)) this.trains.unload(t, o);
      }
      for (let k = 0; k < t.cars.length; k++) {
        const o = t.cars[k]!;
        // Trains only drop in once the middle of a vehicle is over the rim.
        if (!canSwallow(o.need, h.r, bite) || Math.hypot(o.x - h.x, o.z - h.z) > rim + o.reach * 0.45) continue;
        const f = (t.pushed ? -0.6 : 0.6) * t.v;
        if (!this.take(o, 2 * (o.qx * o.qz + o.qw * o.qy) * f, (1 - 2 * (o.qx * o.qx + o.qy * o.qy)) * f)) continue;
        this.trains.uncouple(t, k);
        break;
      }
    }
    for (const t of this.trams.list) {
      for (let k = 0; k < t.coaches.length; k++) {
        const { obj: o, vx, vz } = t.coaches[k]!;
        if (!canSwallow(o.need, h.r, bite) || Math.hypot(o.x - h.x, o.z - h.z) > rim + o.reach * 0.45 || !this.take(o, vx * 0.6, vz * 0.6)) continue;
        this.trams.uncouple(t, k);
        break;
      }
    }
  }

  /** Animals and machines on the fields. */
  private graze(bite: number, rim: number, crumb: number): void {
    for (const o of this.animals.near) {
      if (o.state !== State.Still || !canSwallow(o.need, this.hole.r, bite) || !this.under(o, rim)) continue;
      if (o.need < crumb) this.world.destroy(o);
      else this.take(o, 0, 0);
    }
  }

  /** Round things on the slope above the hole lose their hold and roll down to it. */
  private loosen(o: Obj): void {
    const dx = o.x - this.hole.x;
    const dz = o.z - this.hole.z;
    const d = Math.hypot(dx, dz);
    if (d > this.hole.r * 2 + 6 + o.reach || d < this.hole.r) return;
    const { land } = this.world;
    land.slope(o.x, o.z);
    const steep = Math.hypot(land.gx, land.gz);
    if (steep < ROLLING || dx * land.gx + dz * land.gz < d * steep * 0.75 || this.bodies.count > MAX_BODIES / 2) return;
    this.bodies.add(o, -dx / d, -dz / d);
  }

  /** The same for a boat, on behalf of whoever wants it. The tender that swings its plug has an end of its own. */
  sip(b: Boat, take: (o: Obj) => boolean): void {
    const { tender } = this;
    const mine = b === tender.boat;
    if (!b.active || !b.up || (mine && (tender.plug.phase === 'swing' || tender.plug.phase === 'pull')) || !take(b.obj)) return;
    this.boats.release(b);
    if (mine) tender.release(true);
  }

  /** Lets something go that the opening has caught. Returns false when there is no room. */
  private fell(o: Obj, vx = 0, vz = 0): boolean {
    const b = this.bodies.add(o, vx, vz);
    // The solver pulls as far as an ordinary gulp goes. Whatever a wider one has caught needs a hand.
    if (b && this.gulpTime > 0 && this.organs.breadth > 1) b.tow = Math.max(b.tow, GULP);
    return b !== null;
  }

  private take(o: Obj, vx: number, vz: number): boolean {
    if (this.split(o)) return true;
    // A large ship never goes down in one piece for want of room: it waits a moment.
    if (LARGE.has(o.arch.key) && !o.whole && this.bodies.count >= MAX_BODIES - 1) return false;
    if (this.fell(o, vx, vz)) return true;
    // Solver is full: small fry over the opening goes down without ceremony, the rest waits its turn.
    if (o.need > this.hole.r * 0.35 || Math.hypot(o.x - this.hole.x, o.z - this.hole.z) > this.hole.r * 0.9) return false;
    this.swallow(o);
    this.world.destroy(o);
    return true;
  }

  /**
   * Hands something over to an opening, by default the hole. `tow` lets it slide there for a
   * while from any distance, `hop` throws it up first. Returns false when there is no room.
   * A large ship is only ever broken by the hole itself, see split.
   */
  claim(o: Obj, vx: number, vz: number, home: Gap | null = null, tow = 0, hop = 0): boolean {
    // It breaks up first. For a friend it goes down as it is, for nothing breaks up there.
    if (LARGE.has(o.arch.key) && !o.whole && home?.kind !== 'friend') return false;
    const b = this.bodies.add(o, vx, vz, home);
    if (!b) return false;
    b.tow = tow;
    b.vy = hop;
    return true;
  }

  /** Something long falls apart where the opening is below it. The rest stays, and is taken when the hole gets there. */
  private split(o: Obj): boolean {
    // In a shared city the others would not have the pieces.
    if (this.guest) return false;
    const ship = LARGE.has(o.arch.key);
    if (o.whole || (o.state !== State.Still && !(ship && o.state === State.Driven)) || o.need < this.hole.r * COARSE || this.bodies.count >= MAX_BODIES - 1) return false;
    const { world, rim, hole } = this;
    if (o.arch === ARCH.tramwire) {
      const over = world.wires.tear(o, hole.x, hole.z, rim);
      if (!over) return false;
      this.hooks.snap(over.x, WIRE, over.z, 0.3);
      this.fell(over);
      return true;
    }
    const slices = slicesOf(o.arch);
    // What has been knocked over is taken as it lies.
    if (!slices || Math.abs(o.qx) + Math.abs(o.qz) > 0.01) return false;
    const sin = 2 * o.qw * o.qy;
    const cos = 1 - 2 * o.qy * o.qy;
    const places = slices.map((arch) => {
      const by = ((arch.from + arch.to) / 2) * (arch.axis === 'x' ? o.sx : o.sz);
      const [x, z] = arch.axis === 'x' ? [o.x + cos * by, o.z - sin * by] : [o.x + sin * by, o.z + cos * by];
      return { ...FLATLY, qy: o.qy, qw: o.qw, arch, x, z, sx: o.sx, sz: o.sz, reach: Math.hypot(arch.w * o.sx, arch.d * o.sz) / 2 };
    });
    const falls = places.map((p) => this.under(p, rim));
    if (!falls.includes(true) || !falls.includes(false)) return false;
    const { sx, sy, sz, tint, need, y, x: midX, z: midZ } = o;
    const adrift = o.state === State.Driven;
    if (ship) this.people.overboard(o, hole);
    const yaw = 2 * Math.atan2(o.qy, o.qw);
    const whole = new Whole();
    world.destroy(o);
    const pieces = places.map(({ arch, x, z }) => {
      const q = world.spawn(arch, x, z, yaw, sx, sy, sz, tint, State.Still);
      q.y = y;
      world.stage.moved(q);
      return world.leave(q, whole, arch.part, need);
    });
    pieces.forEach((q, k) => {
      if (k > 0 && falls[k] !== falls[k - 1]) this.hooks.snap((q.x + pieces[k - 1]!.x) / 2, (q.arch.h * sy) / 2, (q.z + pieces[k - 1]!.z) / 2, 1);
      if (falls[k]) this.fell(q);
    });
    if (ship) this.founder.begin(whole, pieces, midX, midZ, yaw, adrift);
    return true;
  }

  /** Another piece of something that has been counted already: only what it is worth. */
  private morsel(o: Obj, whole: Whole): void {
    const { hole: h, organs } = this;
    const worth = o.arch.worth * organs.worth(o);
    const points = this.credit(whole, o.share);
    this.mass += massOf(o.need, worth) * o.share * this.traits.growth;
    this.feed(feedOf(organs.size(o), h.r, worth) * o.share);
    this.hooks.morsel(o, points, o.need / h.r);
    this.checkLevel();
  }

  /** Something that an event has brought. It neither feeds nor counts, and nobody reports it. */
  private treasure(o: Obj): void {
    if (o.arch === ARCH.ufo) this.visited('eaten', this.hole.x, this.hole.z);
    this.hooks.kept(o, o.need / this.hole.r);
  }

  /** Does anybody see this go down who would report it? What goes down itself does not. */
  private reported(o: Obj): boolean {
    return this.witnesses.sees(o) || watchers(this).some((w) => w.who !== 'driver' && w.who !== 'passer' && Math.hypot(w.x - o.x, w.z - o.z) > 0.01);
  }

  private swallow(o: Obj): void {
    if (o.keepsake) return this.treasure(o);
    if (o.whole?.bitten) return this.morsel(o, o.whole);
    const a = o.arch;
    const h = this.hole;
    const { organs } = this;
    const worth = a.worth * organs.worth(o);
    const need = organs.size(o);
    const ratio = o.need / h.r;
    const window = 2.7;
    let meal = this.chain.bite(a.cat, need, h.r, window);
    // Whoever was inside counts like anybody else.
    let people = a.cat === 'people' ? 0 : o.riders;
    const each = organs.riderWorth;
    if (people > 0) meal = this.chain.bite('people', ARCH.person.need, h.r, window) || meal;
    const mult = this.chain.multiplier;
    // A box that is still full is worth something of its own.
    const score = scoreFor(o.need, worth, mult);
    if (o.whole) o.whole.points = score;
    // Nobody is inside of something that breaks.
    const points = o.whole ? this.credit(o.whole, o.share) : this.reward((score + people * scoreFor(ARCH.person.need, each, mult) + this.deliveries.eaten(o) * LOADED * this.level) * this.shopping.factor);
    this.mass += (massOf(o.need, worth) * o.share + people * massOf(ARCH.person.need, each)) * this.traits.growth;
    this.counts[a.cat]++;
    if (a.cat === 'people') people = 1;
    else {
      this.feed(feedOf(need, h.r, worth) * o.share);
      this.counts.people += people;
      this.aboard += people;
    }
    if (people > 0) this.feed(people * feedOf(Math.max(ARCH.person.need, h.r * PERSON_RATIO), h.r, a.cat === 'people' ? worth : each));
    if (o.need > this.biggestNeed) {
      this.biggestNeed = o.need;
      this.biggest = a.key;
    }
    const unseen = !loud(a, o.need) && !this.reported(o);
    // A street that is closed for inspection and nobody there who would tell are the same half, not a quarter.
    const part = Math.min(unseen ? UNSEEN : 1, this.quiet.holds(o.x, o.z) ? HUSH : 1);
    this.attention = Math.min(5, this.attention + attentionGain(a.cat, o.need, h.r) * this.traits.notice * part);
    if (a === ARCH.lid) this.crews.air.eaten(o);
    if (a === ARCH.stake) this.field.eaten(o);
    if (a === ARCH.goldwagon) this.occasions.gold.wagon(o);
    if (a === ARCH.official) this.inspection.caught(o);
    if (a === ARCH.ufo) this.visited('eaten', h.x, h.z);
    if (a.cat === 'buildings' && !this.guest) this.services.collapse(o);
    this.miss(o);
    const dish = DISH[a.key] ?? SPILL[a.key];
    if (dish) this.serve(ARCH[dish], h.x, h.z, h.r);
    if (a === ARCH.gasbottle) this.pop(o.x, o.z);
    meal = organs.swallowed(o, ratio, people) || meal;
    this.oddities.swallowed(o);
    this.hooks.swallowed(o, points, mult, ratio, people, unseen);
    if (meal) {
      this.meals++;
      const bonus = this.reward(250 * this.level);
      // A part of what is there already, but never enough to feed on itself.
      const step = massForLevel(this.level + 1) - massForLevel(this.level);
      this.mass += (6 + Math.min(this.mass * 0.018, step * 0.1)) * this.traits.growth;
      this.feed(20);
      organs.meal();
      const kinds = this.chain.variety;
      this.chain.reset();
      organs.chainOver(kinds);
      this.hooks.squareMeal(bonus);
    }
    this.checkLevel();
    // One big meal can open up several entries: announce the best of them.
    let news: Milestone | '' = '';
    for (let next = MENU[this.menuIndex]; next && filledRadius(radiusForMass(this.mass), this.filled) >= next.need; next = MENU[this.menuIndex]) {
      this.menuIndex++;
      news = next.key;
    }
    if (news) this.hooks.menu(news);
  }

  /** Tells the city what it has just lost. */
  private miss(o: Obj): void {
    const { x, z, r } = this.hole;
    const what = this.aftermath.after(o, x, z, r);
    if (!what) return;
    // Nobody is left to open the file, or everybody is out looking for somebody else as well.
    if (what === 'police') this.attention = Math.max(0, this.attention - 1.2);
    else if (what === 'jailbreak') this.attention = Math.max(this.attention, 2.2);
    // Somebody at the Department has a telephone only for this.
    else if (what === 'reactor') this.attention = Math.max(this.attention, 3);
    this.hooks.aftermath(what, o.x, o.z);
  }

  /** The kitchen has sent something up: what it sold flies out and lands around the hole. */
  private serve(dish: Archetype, x: number, z: number, r: number): void {
    const from = this.rng.range(0, TAU);
    for (let k = 0; k < 5; k++) {
      const a = from + k * (TAU / 5);
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const o = this.world.spawn(dish, x + dx * (r + 0.6), z + dz * (r + 0.6), a, 1, 1, 1, 0xffffff, State.Still);
      if (!this.claim(o, dx * this.rng.range(2, 5), dz * this.rng.range(2, 5), null, 0, this.rng.range(7, 11))) this.world.destroy(o);
    }
  }

  /** One gas bottle goes, and those beside it jump. */
  private pop(x: number, z: number): void {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const q of this.world.chunkAt(x + i * 7, z + j * 7)?.objs ?? []) {
          if (!q || q.arch !== ARCH.gasbottle || q.state !== State.Still || Math.hypot(q.x - x, q.z - z) > 7) continue;
          this.claim(q, (x - q.x) * 0.6, (z - q.z) * 0.6, null, 0, this.rng.range(5, 10));
        }
      }
    }
  }

  feed(points: number): void {
    this.filled = Math.max(0, this.filled - Math.max(points * DIG, this.sought > 0 ? DIG_LEAST : 0));
    const full = Math.max(0, this.hunger) + points;
    this.hunger = Math.min(100, full);
    if (full > 100) this.organs.surplus(full - 100);
  }

  private checkLevel(): void {
    while (!this.choice && !this.over && this.mass >= massForLevel(this.level + 1)) {
      this.level++;
      if (this.cards) this.choice = this.deal();
      else this.abstain();
      this.hooks.levelUp(this.level);
    }
  }

  /** Offers a card that was earned some other way, once no others are on the table. */
  private unwrap(): void {
    if (this.gifts === 0 || this.giftWait > 0 || this.choice || this.verdict || this.over) return;
    this.gifts--;
    if (!this.cards) return this.abstain();
    this.choice = this.deal();
    this.gifted = true;
    this.hooks.gift();
  }

  /** The hole has closed, and the city goes on for the others. */
  private look(dt: number): void {
    const { hole } = this;
    this.time += dt;
    hole.vx = hole.vz = 0;
    hole.r = Math.max(SHUT, hole.r - dt * hole.r * 3);
    this.surround(1);
    this.cast?.update(dt);
    if (this.attention > 0) {
      this.attention = this.attentionStep = 0;
      this.crews.quit();
      this.field.quit();
      this.cordon?.quit();
    }
    this.crews.update(dt, hole, 0, false, this.env());
    this.field.update(dt, hole, 0, true, false, this.range);
    this.bodies.gulp = 0;
    this.bodies.step(dt, NOWHERE, 1, this.organs.gaps);
    this.organs.gaps.update(dt, this.bodies);
    this.world.ease(dt);
    this.world.wires.update(dt);
  }

  /** In a shared city: a hole that has closed opens again somewhere else, as large as it is told to. */
  reopen(x: number, z: number, r: number): void {
    const { hole } = this;
    this.over = this.corked = false;
    this.department.stand = 0;
    this.mass = Math.min(this.mass, massForRadius(r));
    Object.assign(hole, { x, z, vx: 0, vz: 0, r: radiusForMass(this.mass) });
    this.hunger = AGAIN;
    this.closing = CLOSING_TIME;
    this.filled = 0;
    this.chain.reset();
    this.lens.cut(hole);
    this.prepare();
  }

  private live(dt: number): void {
    if (this.fasting) this.watched += dt;
    const time = this.time - this.watched;
    // Somebody who is still learning is spared at first, and during the big operation everybody else stands back.
    const spared = this.fasting || (this.gentle && time < SHELTER);
    if (this.rules.fill && !spared && this.crews.air.siege.phase === 'none') this.filled = Math.min(1, this.filled + dt / FILL_TIME);
    if (this.corked || this.filled >= 1) {
      this.over = true;
      this.hooks.over();
      return;
    }
    const wasClosing = this.hunger <= 0;
    this.larder.update(dt, this.hole.x, this.hole.z, this.hole.r, this.hunger);
    if (!this.rules.hunger) this.hunger = 100;
    else if (!this.fasting && !this.picking) {
      const least = this.gentle && time < SHELTER ? Math.min(this.hunger, SPARED) : 0;
      this.hunger = Math.max(least, this.hunger - dt * (drainRate(time, this.traits.drain * steady(this.without), this.night, this.larder.plenty) + this.stuck * 2.2 + (this.field.taped ? 1.2 : 0)));
    }
    if (this.hunger <= 0) this.hunger = this.organs.reserve();
    if (this.hunger <= 0) {
      if (!wasClosing) this.hooks.closing(true);
      if (!this.picking) this.closing -= dt;
      if (this.closing <= 0) {
        this.over = true;
        this.hooks.over();
        return;
      }
    } else {
      if (this.closing < CLOSING_TIME && wasClosing) this.hooks.closing(false);
      this.closing = Math.min(CLOSING_TIME, this.closing + dt * 1.5);
    }
    const { air } = this.crews;
    if (this.department.closed) {
      // Nobody is left who could open a file.
      this.attention = 0;
      this.ponder(dt);
    } else if (air.final) this.attention = 5;
    else {
      // While a patrol is looking, the file stays open on the desk. With somebody up in a balloon it is not closed at all.
      const eased = attentionDecay(this.attention, this.known, this.night, dt);
      const slow = this.lookout.sees ? 0 : this.services.watched ? 0.35 : 1;
      this.attention += (eased - this.attention) * (eased < this.attention ? slow : 1);
      this.attention = Math.max(this.attention, this.department.fury);
      // Whoever eats the headquarters is not new here any more.
      if (air.truce > 0 || (this.gentle && this.department.fury === 0)) this.attention = Math.min(this.attention, UNNOTICED);
    }
    const step = this.attention >= FULL_ATTENTION ? 5 : Math.floor(this.attention);
    // Hysteresis, so the stamps do not flicker around a threshold.
    if (step > this.attentionStep || this.attention < this.attentionStep - MARGIN) {
      const up = step > this.attentionStep;
      this.attentionStep = step;
      this.hooks.attention(step, up);
    }
    const day = this.day;
    if (day !== this.lastDay) {
      this.lastDay = day;
      this.hooks.dawn(day);
    }
  }

  private lastDay = 1;

  get attentionLevel(): number {
    return this.attentionStep;
  }

  private events(dt: number): void {
    const { beacon } = this;
    this.rush = Math.max(0, this.rush - dt);
    if (beacon.active) {
      beacon.time -= dt;
      if (beacon.follow) {
        beacon.x = beacon.follow.x;
        beacon.z = beacon.follow.z;
      }
      const reached = Math.hypot(beacon.x - this.hole.x, beacon.z - this.hole.z) < this.hole.r + 6;
      if (beacon.time <= 0 || reached || beacon.follow?.state === State.Gone) {
        beacon.active = false;
        beacon.follow = null;
      }
    }
    // Trains and crowds of one page alone would be in nobody else's city.
    if (this.guest) return;
    this.eventWait -= dt;
    // The small ones wait for a large one, and until the visitors are gone.
    if (this.eventWait > 0 || this.occasions.now || this.ufo.engaged) return;
    this.eventWait = this.rng.range(34, 52);
    let pick = this.rng.int(3);
    if (pick === this.lastEvent) pick = (pick + 1) % 3;
    if (pick === 2 && !this.gravy()) pick = 0;
    if (pick === 1 && !this.party()) pick = 0;
    if (pick === 0) {
      this.rush = 24;
      this.hooks.cityEvent('rush');
    }
    this.lastEvent = pick;
  }

  /** A corner of a junction near a place, a few steps back from the traffic. */
  private square(x: number, z: number): [number, number] | null {
    const { cutter } = this.world;
    for (const l of cutter.lines(x, z)) {
      if (l.kind !== 'link' && l.kind !== 'street') continue;
      const j = cutter.junction(l.a);
      if (j.rail || j.arms.length < 3) continue;
      const k = this.rng.int(j.arms.length);
      const [cx, cz] = corner(j, k);
      const dx = cx - l.a.x;
      const dz = cz - l.a.z;
      const d = Math.hypot(dx, dz) || 1;
      return [cx + (dx / d) * 6, cz + (dz / d) * 6];
    }
    return null;
  }

  private party(): boolean {
    // On a crossing just out of sight, so that nobody sees the guests arrive out of thin air.
    let x = 0;
    let z = 0;
    let found = false;
    for (let tries = 0; tries < 16 && !found; tries++) {
      const a = this.rng.range(0, TAU);
      const d = this.range * this.rng.range(0.6, 1);
      const spot = this.square(this.hole.x + Math.cos(a) * d, this.hole.z + Math.sin(a) * d);
      if (!spot) continue;
      [x, z] = spot;
      found = this.world.chunkAt(x, z) !== undefined && Math.hypot(x - this.hole.x, z - this.hole.z) < this.range * 1.05 + 6 && this.world.hidden(x, z, 8, 4);
    }
    if (!found) return false;
    this.people.party(x, z, 26);
    this.setBeacon(x, z, null, 26);
    this.hooks.cityEvent('party');
    return true;
  }

  /** A train that is worth a detour, on rails nearby. */
  private special(kind: 'gravy' | 'golden'): Train | null {
    let t: Train | null = null;
    for (let tries = 0; tries < 40 && !t; tries++) t = this.trains.spawn(this.env(), kind);
    return t;
  }

  private gravy(): boolean {
    if (this.hole.r < 2.6) return false;
    const t = this.special('gravy');
    if (!t) return false;
    const wagon = t.cars[1] ?? t.cars[0]!;
    this.setBeacon(wagon.x, wagon.z, wagon, 24);
    this.hooks.cityEvent('gravy');
    return true;
  }

  private setBeacon(x: number, z: number, follow: Obj | null, time: number): void {
    this.beacon.active = true;
    this.beacon.x = x;
    this.beacon.z = z;
    this.beacon.follow = follow;
    this.beacon.time = time;
  }

  private lidLanded(l: Lid, how: Landing): void {
    if (how === 'hit') {
      // Without hunger a lid costs time instead.
      this.stun = (this.rules.hunger ? 1.1 : 1.8) + (l.big ? 0.5 : 0);
      if (this.rules.hunger) this.hunger = Math.max(4, this.hunger - (l.big ? 26 : 18));
      this.chain.reset();
      this.organs.chainBroken();
    } else if (how === 'miss') this.organs.wasted(l.x, l.z);
    this.hooks.lidLanded(l, how);
  }

  /** The survey crawler reports. */
  private surveyed(e: FieldEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'cut' || e === 'empty') {
      points = this.reward((e === 'cut' ? 100 : 200) * this.level);
      if (e === 'empty') this.attention = Math.max(0, this.attention - 0.4);
    }
    this.hooks.field(e, x, z, points);
  }

  /** The balloon reports. */
  private lookedOut(e: LookoutEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'down') {
      points = this.reward(400 * this.level);
      this.attention = Math.max(0, this.attention - 0.6);
    }
    this.hooks.lookout(e, x, z, points);
  }

  /** The inspection reports. */
  private inspected(e: InspectionEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'open') points = this.reward(100 * this.level);
    if (e === 'caught') {
      points = this.reward(600 * this.level);
      // The file went down with the car, or a good part of it.
      this.attention = Math.max(0, this.attention - 0.8);
    }
    this.hooks.inspection(e, x, z, points);
  }

  /** The harbour tender reports. */
  private plugged(e: PlugEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'hit') {
      this.stun = this.rules.hunger ? 1 : 1.4;
      if (this.rules.hunger) this.hunger = Math.max(4, this.hunger - 12);
      this.chain.reset();
      this.organs.chainBroken();
    }
    if (e === 'sunk') {
      this.plugs++;
      points = this.reward(800 + 250 * this.level);
      this.attention = Math.max(0, this.attention - 0.8);
    }
    this.hooks.plug(e, x, z, points);
  }

  /** The dam reports. */
  private dammed(e: DamEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'break') {
      points = this.reward(3000 + 600 * this.level);
      this.attention = Math.min(5, this.attention + 0.8);
      // What is left of the wall tumbles down the gorge ahead of the water.
      const q = this.reservoir.dam!;
      for (let k = 0; k < 6 && this.bodies.count < MAX_BODIES / 2; k++) {
        const size = this.rng.range(0.8, 1.4);
        const [bx, bz] = spotOf(q, (k - 2.5) * 3.1, q.deep - 6 - (k % 2) * 3);
        const o = this.world.spawn(ARCH.damblock, bx, bz, this.rng.range(0, TAU), size, size, size, 0xffffff, State.Still);
        o.y = 3 + (k % 3) * 1.5;
        const v = this.rng.range(8, 13);
        if (!this.bodies.add(o, q.dz * v, -q.dx * v)) this.world.destroy(o);
      }
    }
    this.hooks.dam(e, x, z, points);
  }

  /** The amusement park reports. */
  private amused(e: FairEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'derail') points = this.reward(1200 + 300 * this.level);
    else if (e === 'loose') points = this.reward(2500 + 500 * this.level);
    else if (e === 'caught') points = this.reward(3000 + 600 * this.level);
    if (e === 'loose') this.attention = Math.min(5, this.attention + 0.6);
    this.hooks.fair(e, x, z, points);
  }

  /** The visitors report. */
  private visited(e: UfoEvent, x: number, z: number): void {
    const { beacon } = this;
    // An arrow only for a visit that is worth something.
    if (e === 'sign' && !this.ufo.guest) this.setBeacon(x, z, null, 40);
    else if (e === 'leave' && beacon.x === this.ufo.x && beacon.z === this.ufo.z) beacon.time = 0;
    this.hooks.ufo(e, x, z);
  }

  /** Somebody loses the floor under their feet. */
  private dropped(o: Obj): void {
    if (this.claim(o, 0, 0)) return;
    o.y = 0;
    this.world.abandon(o);
    this.world.stage.moved(o);
  }

  /** The launch site reports. */
  private launched(e: LaunchEvent, x: number, z: number): void {
    let n = 0;
    if (e === 'tick') n = Math.ceil(this.launch.t);
    else if (e === 'up') n = this.reward(1500 + 300 * this.level);
    else if (e === 'topple') n = this.reward(2500 + 500 * this.level);
    else if (e === 'thrust') n = this.reward(4000 + 800 * this.level);
    if (e === 'up' || e === 'topple' || e === 'thrust') this.attention = Math.min(5, this.attention + 0.7);
    this.hooks.launch(e, x, z, n);
  }

  /** The large shopping centre reports. */
  private shopped(e: MallEvent, x: number, z: number): void {
    let points = 0;
    if (e === 'glass') points = this.reward(200 + 50 * this.level);
    else if (e === 'down') points = this.reward(2500 + 500 * this.level);
    if (e === 'alarm' || e === 'down') this.attention = Math.min(5, this.attention + 0.5);
    this.hooks.mall(e, x, z, points);
  }

  /** Has this hole taken what is gone there? In a shared city it may have been a friend. */
  private own(x: number, z: number): boolean {
    return !this.guest || Math.hypot(x - this.hole.x, z - this.hole.z) < this.hole.r * 2 + 20;
  }

  /** Those on the pitch, and the ball. With the last ball the match ends, and most of them are not on the list any more. */
  private pitch(bite: number, rim: number, crumb: number): void {
    const { near } = this.match;
    for (let k = near.length - 1; k >= 0; k--) {
      const o = near[k];
      if (!o || !canSwallow(o.need, this.hole.r, bite) || !this.under(o, rim)) continue;
      if (o.need < crumb) this.world.destroy(o);
      else if (!this.take(o, 0, 0)) continue;
      this.match.eaten(o);
    }
  }

  /** The zoo reports. */
  private loose(e: ZooEvent, x: number, z: number, beast: Beast): void {
    // It counts, but nobody notices.
    if (e === 'empty') return this.hooks.zoo(e, x, z, 0, beast);
    const n = this.reward((e === 'out' ? 500 : e === 'birds' ? 900 : 2500) + (e === 'all' ? 500 : 150) * this.level);
    this.attention = Math.min(5, this.attention + (e === 'out' ? 0.25 : 0.4));
    this.hooks.zoo(e, x, z, n, beast);
  }

  /** A place of the Department is gone. */
  private reduced(e: DepartmentEvent, x: number, z: number, branch: Branch | null): void {
    let points = 0;
    // What a friend has closed is closed for this hole as well, but the reward is theirs.
    const own = this.own(x, z) && !this.department.found;
    const earn = (n: number): number => (own ? this.reward(n) : 0);
    if (e === 'branch') {
      points = earn(3000 + 600 * this.level);
      if (own) this.attention = Math.min(5, this.attention + 0.5);
      if (branch === 'foundry') this.crews.air.ration();
    } else if (e === 'part') points = earn(4000 + 800 * this.level);
    else if (e === 'closed') {
      points = earn(20_000 + 4000 * this.level);
      if (own) this.feed(100);
    } else if (this.crews.air.siege.phase === 'none') this.crews.air.truce = 0;
    this.weaken();
    this.hooks.department(e, x, z, points, branch);
  }

  /** What the Department can still send after what it has lost. */
  private weaken(): void {
    const { department, crews } = this;
    crews.few = this.services.few = department.without('motorpool');
    crews.air.late = department.without('heliport');
    crews.air.scarce = department.without('foundry');
    crews.air.dissolved = department.closed;
  }

  /** After a look at the ruins comes the question, once in a run. Not while cards are on the table or something still hangs on the cable. */
  private ponder(dt: number): void {
    if (this.department.asked || this.crews.air.final || this.crews.lid.phase === 'tug' || this.crews.lid.phase === 'crash') return;
    this.ruins -= dt;
    if (this.ruins > 0 || (this.choice && !this.guest)) return;
    if (this.guest) {
      // A shared run goes on until everybody has closed.
      this.department.asked = true;
      return;
    }
    this.verdict = true;
    this.hooks.verdict();
  }

  /** The answer: the run is complete, or it goes on without anybody who hunts the hole. */
  settle(done: boolean): void {
    if (!this.verdict) return;
    this.verdict = false;
    this.department.asked = true;
    if (!done) return;
    this.over = this.completed = true;
    this.hooks.over();
  }

  private golden(e: GoldEvent, x: number, z: number, n: number): void {
    this.hooks.gold(e, x, z, n, e === 'all' ? this.reward(5000 + 1000 * this.level) : 0);
  }

  /** Lightning in the hole is better than any meal. */
  private thunder(e: StormEvent, x: number, z: number): void {
    if (e === 'charged') this.feed(100);
    this.hooks.storm(e, x, z, e === 'charged' ? this.reward(800 + 200 * this.level) : 0);
  }

  /** Lightning has struck something that carried current. The city misses it as if it had gone down the hole. */
  private shorted(o: Obj): void {
    this.miss(o);
    this.crushed(o);
  }

  /** What came from the sky. The stone itself is worth something once it is swallowed. */
  private fallen(e: MeteorEvent, x: number, z: number): void {
    this.hooks.meteor(e, x, z, e === 'caught' ? this.reward(3000 + 600 * this.level) : 0);
  }

  /** The stadium reports. */
  private played(e: MatchEvent, x: number, z: number): void {
    let n = 0;
    if (e === 'panic' && !this.own(x, z)) return this.hooks.match(e, x, z, 0);
    if (e === 'ball') n = this.reward(900 + 200 * this.level);
    else if (e === 'won') n = this.reward(3000 + 600 * this.level);
    else if (e === 'panic') n = this.reward(1500 + 300 * this.level);
    if (e === 'won' || e === 'panic') this.attention = Math.min(5, this.attention + 0.6);
    this.hooks.match(e, x, z, n);
  }

  /** One of the odd things that a town is proud of reports. */
  private marvelled(e: OddEvent, x: number, z: number, n: number): void {
    let points = n;
    if (e === 'roll' || e === 'push') points = this.reward(300 + 100 * this.level);
    else if (e === 'slam') points = this.reward(800 + 200 * this.level);
    else if (e === 'caught' || e === 'swansong') points = this.reward(1500 + 300 * this.level);
    else if (e === 'thread' || e === 'row') points = this.reward(2500 + 500 * this.level);
    if (e === 'roll' || e === 'row' || e === 'slam') this.attention = Math.min(5, this.attention + 0.4);
    this.hooks.odd(e, x, z, points);
  }

  /** Water takes something along: what is small tumbles on, what is large breaks. */
  private swept(o: Obj, vx: number, vz: number): void {
    if (o.arch.cat !== 'buildings' && this.bodies.count < MAX_BODIES / 2 && this.bodies.add(o, vx * 0.7, vz * 0.7)) return;
    this.crushed(o);
  }

  /** Something breaks where it stands. A large ship holds out, see claim. */
  private crushed(o: Obj): void {
    if (LARGE.has(o.arch.key) && !o.whole) return;
    this.hooks.wrecked(o.x, o.z, o.reach);
    this.world.destroy(o);
  }

  /** A boat on its own chain goes down, whatever its size. */
  private sink(o: Obj): void {
    o.need = Math.min(o.need, this.hole.r * 0.7);
    if (this.bodies.add(o, 0, 0)) return;
    this.swallow(o);
    this.world.destroy(o);
  }

  /** What is left of a helicopter goes the way of everything else. */
  private downed(big: boolean): void {
    const h = this.hole;
    const { heli } = this.crews;
    const s = craftScale(h.r, big);
    const o = this.world.spawn(big ? ARCH.carrier : ARCH.chopper, h.x, h.z, heli.yaw, s, s, s, 0xffffff, State.Still);
    o.y = 0.5;
    o.need = Math.min(o.need, h.r * 0.7);
    const points = this.reward(big ? 6000 + 1500 * this.level : 1200 + 300 * this.level);
    this.mass += big ? 20 + this.mass * 0.09 : 8 + this.mass * 0.03;
    this.feed(big ? 100 : 35);
    if (big) this.corks++;
    else {
      this.downs++;
      this.attention = Math.max(0, this.attention - 1.6);
    }
    if (!this.bodies.add(o, 0, 0)) {
      this.swallow(o);
      this.world.destroy(o);
    }
    this.hooks.downed(big, points);
  }

  private siege(e: SiegeEvent): void {
    let points = 0;
    if (e === 'lost') this.corked = true;
    if (e === 'held') {
      points = this.reward(1500 + 400 * this.level);
      this.feed(40);
    }
    if (e === 'won') {
      // First the applause, then the cards.
      this.gifts++;
      this.giftWait = 2.4;
    }
    if (e === 'held' || e === 'won') this.attention = 0.5;
    this.hooks.siege(e, points);
  }

  /** Names of the mutations taken so far, for the summary. */
  get taken(): { m: Mutation; n: number }[] {
    return MUTATIONS.filter((m) => this.owned.has(m.id)).map((m) => ({ m, n: this.owned.get(m.id)! }));
  }
}
