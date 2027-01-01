/**
 * Who people are, as far as the city has to know: job, age, what goes along with them, what is in
 * their hands and what they are busy with. How all that looks is decided by whoever draws it.
 */
import { Rng, hash, hash01 } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Area } from './plan/face';
import type { Obj } from './world';

export const ROLES = ['casual', 'shopper', 'office', 'tourist', 'builder', 'farmer', 'fisher', 'nurse', 'police', 'pupil', 'sport', 'cleaner', 'courier', 'smart', 'waiter', 'cook', 'biker', 'racer', 'prisoner', 'home', 'guest', 'keeper', 'referee', 'skater', 'skaterguest', 'goalie', 'fielder', 'fielderguest', 'batter', 'batterguest', 'zookeeper', 'warden'] as const;
export type Role = (typeof ROLES)[number];
export type Age = 'child' | 'adult' | 'old';
export const AIDS = ['none', 'stick', 'wheelchair', 'pram', 'dog'] as const;
export type Aid = (typeof AIDS)[number];

/** Everything that somebody can hold, by the way it is held. An object only carries the number. */
export const HELD = ['none', 'phone', 'call', 'film', 'bag', 'groceries', 'coffee', 'newspaper', 'suitcase', 'briefcase', 'flowers', 'hammer', 'balloon', 'icecream', 'camera', 'parcel', 'book', 'broom', 'hoe', 'rod', 'plate', 'pizza', 'pizzabox', 'hamburger', 'hotdog', 'chips', 'kebab', 'sandwich', 'doughnut', 'croissant', 'apple', 'noodles', 'popcorn', 'drink', 'hockeystick', 'bat', 'racket', 'noholes', 'holelove', 'nocork', 'sadcone', 'coffeeclock', 'benchbird', 'lampmiss', 'moredonuts', 'megaphone', 'drum', 'flag', 'banner_noholes', 'banner_holelove', 'banner_nocork', 'banner_sadcone', 'banner_coffeeclock', 'banner_benchbird', 'banner_lampmiss', 'banner_moredonuts'] as const;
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
  pizza: 'pizzaslice',
  pizzabox: 'pizzabox',
  hamburger: 'hamburger',
  hotdog: 'hotdog',
  chips: 'chips',
  kebab: 'kebab',
  sandwich: 'sandwich',
  doughnut: 'ringdoughnut',
  croissant: 'croissant',
  apple: 'apple',
  noodles: 'noodles',
  popcorn: 'popcorn',
  drink: 'drink',
  noholes: 'placard',
  holelove: 'placard',
  nocork: 'placard',
  sadcone: 'placard',
  coffeeclock: 'placard',
  benchbird: 'placard',
  lampmiss: 'placard',
  moredonuts: 'placard',
  megaphone: 'tool',
  drum: 'drum',
  flag: 'placard',
  banner_noholes: 'placard',
  banner_holelove: 'placard',
  banner_nocork: 'placard',
  banner_sadcone: 'placard',
  banner_coffeeclock: 'placard',
  banner_benchbird: 'placard',
  banner_lampmiss: 'placard',
  banner_moredonuts: 'placard',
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
  /** In deep water, and out of it over the edge of a quay. */
  Swim,
  Climb,
}

/** The feet of somebody who swims are so many metres below the surface, for a tall adult. Climbing out takes so many seconds. */
export const DEEP = 1.28;
export const CLIMB = 1.1;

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
  wind: ['tourist', 'casual', 'builder', 'farmer'],
  solar: ['builder', 'farmer', 'casual'],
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
  mall: ['shopper', 'shopper', 'shopper', 'pupil', 'casual', 'smart'],
  bureau: ['office', 'office', 'smart', 'smart', 'courier', 'cleaner'],
  branch: ['builder', 'builder', 'office', 'casual', 'courier'],
  stadium: ['casual', 'casual', 'pupil', 'sport', 'tourist', 'casual', 'shopper'],
  zoo: ['casual', 'casual', 'pupil', 'pupil', 'tourist', 'shopper', 'tourist'],
};
const LATE: readonly Role[] = ['smart', 'smart', 'casual', 'casual', 'nurse', 'police', 'courier', 'cleaner'];

const CALM: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart']);
/** Nobody is at work here: children too, and those who have all the time in the world. */
export const FREE: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart', 'tourist']);
/** Old people among all grown-ups, the same at every job and without one. */
export const ELDERS = 0.22;
/**
 * Who is also seen in a wheelchair, and what one can be busy with in it. Not on building sites and
 * fields or in the pens of a zoo, nor on a motorcycle or a racing bicycle, nor in this kind of match.
 * A broom takes both hands, and whoever sits on a bench has left the chair.
 */
export const WHEELS: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart', 'tourist', 'office', 'nurse', 'pupil', 'police', 'courier', 'sport', 'fisher', 'waiter', 'cook', 'prisoner']);
export const CHAIRED: ReadonlySet<Act> = new Set<Act>([Act.Free, Act.Talk, Act.Chat, Act.Rest, Act.Use, Act.Dance, Act.Fish]);
/** Furrows, scree, roots and sand. Only those of the plan are out there, away from the streets. */
export const ROUGH: ReadonlySet<Area> = new Set<Area>(['fields', 'mountain', 'forest', 'beach']);
/** Metres up per metre: no wheelchair is left standing on a steeper bank. */
export const STEEP = 0.1;
/** What can be held on a lap. Bags and cases would hang into the wheels. */
const LAP: ReadonlySet<Held> = new Set<Held>(['phone', 'call', 'film', 'coffee', 'newspaper', 'flowers', 'balloon', 'icecream', 'camera', 'parcel', 'plate', 'rod', 'pizza', 'pizzabox', 'hamburger', 'hotdog', 'chips', 'kebab', 'sandwich', 'doughnut', 'croissant', 'apple', 'noodles', 'popcorn', 'drink']);

/** The same number is always as old. Jobs are for grown-ups of any age. */
export function ageOf(seed: number, role: Role, aid: Aid): Age {
  if (role === 'pupil') return 'child';
  const roll = new Rng(hash(seed, 7)).next();
  // Not everybody who needs a stick is old, and some grandparents push the pram.
  if (aid === 'stick') return roll < 0.25 ? 'adult' : 'old';
  if (aid === 'pram') return roll > 0.9 ? 'old' : 'adult';
  const young = FREE.has(role) ? 0.15 : 0;
  if (roll < young) return aid === 'dog' ? 'adult' : 'child';
  return roll > 1 - ELDERS * (1 - young) ? 'old' : 'adult';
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

/**
 * Gives somebody a job that fits the place and the time, and what goes with it. `look` has to be there already.
 * `still` is for those of the plan, who are busy with `act` where they are, and `steep` for places
 * that nobody gets to on wheels: stairs and banks.
 */
export function cast(o: Pick<Obj, 'look' | 'arch' | 'job' | 'aid' | 'held'>, area: Area, night: number, role?: Role, still = false, cold = 0, act = Act.Free, steep = false): void {
  const seed = o.look;
  const { key } = o.arch;
  let job = role ?? (key === 'jogger' ? 'sport' : key === 'farmer' ? 'farmer' : hash01(seed, 21) < night * 0.85 ? from(LATE, hash01(seed, 22)) : from(LOCALS[area], hash01(seed, 22)));
  if (!role && key === 'worker' && FREE.has(job)) job = 'office';
  if (!role && key === 'gazer' && !FREE.has(job)) job = 'casual';
  if (key === 'reveller') job = hash01(seed, 23) < 0.6 ? 'smart' : 'casual';
  const odd = hash01(seed, 24);
  // Those with their eyes on a screen walk into the traffic and get knocked over. That is only funny on foot.
  const wheels = odd < 0.045 && WHEELS.has(job) && key !== 'gazer' && !steep && (!still || (CHAIRED.has(act) && !ROUGH.has(area)));
  const aid: Aid = wheels ? 'wheelchair' : !CALM.has(job) || key !== 'person' || still || odd < 0.045 ? 'none' : odd < 0.1 && night < 0.5 ? (steep ? 'none' : 'pram') : odd < 0.2 ? 'dog' : odd < 0.26 ? 'stick' : 'none';
  o.job = JOB[job];
  o.aid = AID[aid];
  const age = ageOf(seed, job, aid);
  const list = age === 'child' && job !== 'pupil' ? CHILD : age === 'old' && FREE.has(job) ? OLD : CARRIES[job];
  let held: Held = 'none';
  if (key === 'gazer') held = 'phone';
  else if (key === 'reveller') held = hash01(seed, 25) < 0.4 ? 'balloon' : 'none';
  else if ((aid === 'none' || aid === 'wheelchair') && list && hash01(seed, 25) < 0.72) held = from(list, hash01(seed, 26));
  if (aid === 'wheelchair' && !LAP.has(held)) held = 'none';
  // Nobody eats ice cream in the snow.
  if (held === 'icecream' && cold > 0.3) held = age === 'child' ? 'none' : 'coffee';
  o.held = HOLD[TOOL[job] ?? held];
}

/** People with a stick, in a wheelchair or with a pram do not dash across roads. */
export const slow = (o: Obj): boolean => o.aid === AID.stick || o.aid === AID.wheelchair || o.aid === AID.pram;
/** Who has a hand free for somebody on the ground. */
export const helps = (o: Obj): boolean => o.aid !== AID.stick && o.aid !== AID.pram;
