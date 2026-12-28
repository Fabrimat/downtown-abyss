/**
 * Who people are, as far as the city has to know: job, age, what goes along with them, what is in
 * their hands and what they are busy with. How all that looks is decided by whoever draws it.
 */
import { Rng, hash, hash01 } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Area } from './plan/face';
import type { Obj } from './world';

export const ROLES = ['casual', 'shopper', 'office', 'tourist', 'builder', 'farmer', 'fisher', 'nurse', 'police', 'pupil', 'sport', 'cleaner', 'courier', 'smart', 'biker', 'racer', 'waiter', 'cook', 'prisoner', 'home', 'guest', 'keeper', 'referee', 'skater', 'skaterguest', 'goalie', 'fielder', 'fielderguest', 'batter', 'batterguest'] as const;
export type Role = (typeof ROLES)[number];
export type Age = 'child' | 'adult' | 'old';
export const AIDS = ['none', 'stick', 'wheelchair', 'pram', 'dog'] as const;
export type Aid = (typeof AIDS)[number];

/** Everything that somebody can hold, by the way it is held. An object only carries the number. */
export const HELD = ['none', 'phone', 'call', 'film', 'bag', 'groceries', 'coffee', 'newspaper', 'suitcase', 'briefcase', 'flowers', 'hammer', 'balloon', 'icecream', 'camera', 'parcel', 'book', 'broom', 'hoe', 'rod', 'plate', 'hockeystick', 'bat', 'racket'] as const;
export type Held = (typeof HELD)[number];

const numbers = <T extends string>(names: readonly T[]): Readonly<Record<T, number>> => Object.fromEntries(names.map((n, i) => [n, i])) as Record<T, number>;
export const JOB = numbers(ROLES);
export const AID = numbers(AIDS);
export const HOLD = numbers(HELD);

/** What becomes of things that somebody drops. A balloon stays on its string. */
const DROPS: Readonly<Partial<Record<Held, ArchKey>>> = {
  phone: 'phone',
  call: 'phone',
  film: 'phone',
  camera: 'phone',
  coffee: 'cup',
  icecream: 'cup',
  newspaper: 'paper',
  book: 'paper',
  flowers: 'paper',
  bag: 'shopping',
  groceries: 'shopping',
  briefcase: 'shopping',
  suitcase: 'suitcase',
  parcel: 'parcel',
  hammer: 'tool',
  broom: 'tool',
  hoe: 'tool',
  rod: 'tool',
  plate: 'cup',
  hockeystick: 'tool',
  bat: 'tool',
  racket: 'tool',
};
export const dropOf = (held: number): ArchKey | undefined => DROPS[HELD[held]!];

/** What somebody is busy with. Walking, standing and running can be seen from the outside. */
export const enum Act {
  Free,
  Sit,
  Talk,
  /** The one who listens. */
  Chat,
  /** Hands on the hips or arms folded. */
  Rest,
  /** Busy with what is in the hands, or looking at a window without anything in them. */
  Use,
  Sweep,
  Hoe,
  Fish,
  Dance,
  Wave,
  Point,
  Film,
  Shock,
  /** Backwards, away from it. */
  Back,
  Flee,
  Trip,
  Fall,
  Floor,
  Rise,
  /** Gives somebody a hand. */
  Help,
  /** Through the air after a crash, and flat on the ground. */
  Fly,
  Flat,
  /** On two wheels: scooter, motorcycle, one with the feet far in front, and whoever sits behind the driver. */
  Scoot,
  Motor,
  Cruise,
  Pillion,
  /** Upright on a bicycle, and bent low over it. */
  Pedal,
  Race,
}

/** Whoever sits is no further than this from the middle of the seat. */
export const SEATED = 1.2;
/** Seconds that a fall takes, and getting up again. The movements in gait.ts take as long. */
export const FALL = 1.5;
export const RISE = 1.5;
/** Metres from losing the balance to finding it again. */
export const TRIP = 1.5;

/** Who is likely to be seen in a part of the city, by day and by night. */
const TOWN: readonly Role[] = ['casual', 'casual', 'shopper', 'pupil', 'pupil', 'courier', 'nurse', 'smart', 'cleaner'];
const WILD: readonly Role[] = ['tourist', 'tourist', 'casual', 'pupil', 'casual'];
const LOCALS: Readonly<Record<Area, readonly Role[]>> = {
  water: WILD,
  suburbs: TOWN,
  village: ['casual', 'casual', 'shopper', 'farmer', 'pupil', 'smart', 'courier'],
  oldtown: ['tourist', 'tourist', 'shopper', 'shopper', 'casual', 'smart', 'police', 'cleaner', 'casual', 'pupil'],
  downtown: ['office', 'office', 'office', 'shopper', 'courier', 'tourist', 'police', 'smart', 'casual', 'nurse'],
  park: ['casual', 'casual', 'pupil', 'tourist', 'smart', 'cleaner'],
  harbour: ['fisher', 'fisher', 'builder', 'casual', 'tourist', 'courier'],
  industrial: ['builder', 'builder', 'casual', 'courier', 'cleaner', 'office'],
  fields: ['farmer', 'farmer', 'casual'],
  meadow: WILD,
  forest: WILD,
  shore: ['tourist', 'fisher', 'casual', 'pupil'],
  beach: ['tourist', 'tourist', 'casual', 'pupil', 'pupil', 'casual', 'smart'],
  fishing: ['fisher', 'fisher', 'casual', 'shopper', 'tourist', 'pupil'],
  mountain: WILD,
  food: ['tourist', 'casual', 'smart', 'smart', 'shopper', 'casual', 'tourist', 'waiter'],
  camping: ['tourist', 'tourist', 'casual', 'pupil', 'tourist'],
  power: ['builder', 'builder', 'office', 'cleaner'],
  landfill: ['cleaner', 'builder', 'cleaner', 'casual'],
  site: ['builder', 'builder', 'builder', 'casual', 'office'],
  hospital: ['nurse', 'nurse', 'casual', 'casual', 'smart', 'cleaner'],
  precinct: ['police', 'police', 'casual', 'smart', 'shopper'],
  firestation: ['builder', 'casual', 'pupil', 'shopper'],
  prison: ['police', 'casual', 'smart'],
  school: ['pupil', 'pupil', 'pupil', 'pupil', 'casual', 'office'],
  sports: ['sport', 'sport', 'pupil', 'casual', 'tourist'],
  cemetery: ['smart', 'casual', 'smart', 'cleaner'],
  airfield: ['tourist', 'smart', 'builder', 'casual'],
  walled: ['tourist', 'tourist', 'shopper', 'casual', 'smart', 'waiter', 'pupil'],
  alpine: ['tourist', 'tourist', 'farmer', 'farmer', 'casual', 'pupil'],
  yule: ['tourist', 'pupil', 'pupil', 'shopper', 'casual', 'smart'],
  dam: ['tourist', 'tourist', 'builder', 'pupil', 'casual'],
  funfair: ['pupil', 'pupil', 'tourist', 'casual', 'casual', 'pupil'],
  launch: ['tourist', 'tourist', 'builder', 'office', 'pupil', 'casual'],
  stadium: ['casual', 'casual', 'pupil', 'sport', 'tourist', 'casual', 'shopper'],
};
const LATE: readonly Role[] = ['smart', 'smart', 'casual', 'casual', 'nurse', 'police', 'courier', 'cleaner'];

const CALM: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart']);
const FREE: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart', 'tourist']);

/** The same number is always as old. Some jobs are for grown-ups. */
export function ageOf(seed: number, role: Role, aid: Aid): Age {
  if (aid === 'stick') return 'old';
  if (aid === 'pram') return 'adult';
  if (role === 'pupil') return 'child';
  const roll = new Rng(hash(seed, 7)).next();
  if (!FREE.has(role)) return 'adult';
  return roll < 0.15 ? (aid === 'dog' ? 'adult' : 'child') : roll > 0.78 ? 'old' : 'adult';
}

const CARRIES: Readonly<Partial<Record<Role, readonly Held[]>>> = {
  casual: ['phone', 'call', 'coffee', 'bag', 'film'],
  shopper: ['bag', 'groceries'],
  smart: ['flowers', 'bag', 'phone'],
  office: ['briefcase', 'coffee', 'call', 'phone', 'briefcase'],
  tourist: ['camera', 'icecream', 'film', 'suitcase', 'camera'],
  builder: ['hammer', 'coffee'],
  nurse: ['coffee', 'phone'],
  police: ['call'],
  pupil: ['book', 'icecream'],
};
const CHILD: readonly Held[] = ['icecream', 'balloon'];
const OLD: readonly Held[] = ['newspaper', 'bag', 'flowers'];
/** Those who cannot do their work without it. */
const TOOL: Readonly<Partial<Record<Role, Held>>> = { cleaner: 'broom', courier: 'parcel', farmer: 'hoe' };

const from = <T>(list: readonly T[], roll: number): T => list[Math.floor(roll * list.length)]!;

/** Nobody eats ice cream in the snow. */
export function chill(o: Obj, cold: number): void {
  if (cold > 0.3 && o.held === HOLD.icecream) o.held = HOLD.none;
}

/** Gives somebody a job that fits the place and the time, and what goes with it. `look` has to be there already. */
export function cast(o: Obj, area: Area, night: number, role?: Role, still = false, cold = 0): void {
  const seed = o.look;
  const { key } = o.arch;
  let job = role ?? (key === 'jogger' ? 'sport' : key === 'farmer' ? 'farmer' : hash01(seed, 21) < night * 0.85 ? from(LATE, hash01(seed, 22)) : from(LOCALS[area], hash01(seed, 22)));
  if (!role && key === 'worker' && FREE.has(job)) job = 'office';
  if (!role && key === 'gazer' && !FREE.has(job)) job = 'casual';
  if (key === 'reveller') job = hash01(seed, 23) < 0.6 ? 'smart' : 'casual';
  const odd = hash01(seed, 24);
  const aid: Aid = !CALM.has(job) || key !== 'person' || still ? 'none' : odd < 0.045 ? 'wheelchair' : odd < 0.1 && night < 0.5 ? 'pram' : odd < 0.2 ? 'dog' : odd < 0.26 ? 'stick' : 'none';
  o.job = JOB[job];
  o.aid = AID[aid];
  const age = ageOf(seed, job, aid);
  const list = age === 'child' && job !== 'pupil' ? CHILD : age === 'old' ? OLD : CARRIES[job];
  let held: Held = 'none';
  if (key === 'gazer') held = 'phone';
  else if (key === 'reveller') held = hash01(seed, 25) < 0.4 ? 'balloon' : 'none';
  else if (aid === 'none' && list && hash01(seed, 25) < 0.72) held = from(list, hash01(seed, 26));
  // Nobody eats ice cream in the snow.
  if (held === 'icecream' && cold > 0.3) held = age === 'child' ? 'none' : 'coffee';
  o.held = HOLD[TOOL[job] ?? held];
}

/** People with a stick, in a wheelchair or with a pram do not dash across roads. */
export const slow = (o: Obj): boolean => o.aid === AID.stick || o.aid === AID.wheelchair || o.aid === AID.pram;
