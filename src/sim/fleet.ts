/**
 * Who is on the road: which kinds of vehicles, where, at what time of the year, in which colours and with
 * what on the roof. traffic.ts asks `cast` for the next one, the plan asks `parked`, and nothing else in
 * the city has a table of cars.
 *
 * A new kind needs its row in archetypes.ts, a line in `MAKES`, a place in `MIXES` and a model.
 */
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { ArchKey } from './archetypes';
import { ARCH } from './archetypes';
import type { Area } from './plan/face';
import { WALK } from './plan/streets';
import { rankOf, type Rank } from './plan/ranks';
import { along } from './plan/shape';
import type { Line } from './plan/net';
import { snowAt } from './seasons';
import type { World } from './world';

interface Make {
  readonly paint: readonly number[];
  /** Metres per second on an open road. */
  readonly top?: number;
  /** Shares of its kits: none first, then 1 to 7 as in render/models. */
  readonly kits?: readonly number[];
  /** Passengers at least, and how many more at most. */
  readonly seats?: readonly [number, number];
}

const PLAIN = [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a, 0x8c8f99, 0xd97f52, 0x7a3b48, 0x4f6f52, 0xb9c7d6, 0xa9835e] as const;
const SOBER = [0xe9e6de, 0x2f3c4f, 0x8c8f99, 0x3a7ca5, 0x7a3b48, 0xb9c7d6, 0x4a4f5c, 0x5f7f6a] as const;
const FIRMS = [0xf2efe6, 0x4aa38a, 0xd9574a, 0x3a7ca5, 0xf0b63c, 0x7d6a9c] as const;

const LIGHT_FOOT = 9.4;
const HEAVY = 7.6;

const MAKES = {
  car: { paint: PLAIN, kits: [10, 1.6, 1.4, 1.2, 1, 0.8] },
  mini: { paint: [0xc8443c, 0x3a7ca5, 0x6fae9a, 0xf0b23a, 0xd97f52, 0x4a4f5c, 0xf2a7b8], kits: [8, 0, 0, 1] },
  sedan: { paint: SOBER, kits: [10, 0.8, 0, 1, 0.8] },
  estate: { paint: SOBER, kits: [6, 2.4, 1.8, 1.2, 0.6] },
  suv: { paint: [0x2f3c4f, 0xe9e6de, 0x5f7f6a, 0xa9835e, 0x8c8f99, 0x7a3b48, 0xd97f52], kits: [6, 1.6, 0, 2, 0, 1.4] },
  sports: { paint: [0xd8352c, 0xf4c21f, 0xef7d1a, 0x1f8f9d, 0x2f3c4f, 0xe9e6de], top: 9.9, kits: [3, 2, 1] },
  cabrio: { paint: [0xc8443c, 0x9ed0c6, 0xf3dfae, 0x3a7ca5, 0xf2a7b8, 0x2f3c4f], kits: [0, 1, 4], seats: [2, 1] },
  classic: { paint: [0x7a2f38, 0x2f5a4c, 0xd9c48c, 0x3b5f8a, 0xb5654a, 0x9fb7a6], top: 7.4 },
  pickup: { paint: [0xc8443c, 0xe9e6de, 0x3a7ca5, 0x5f7f6a, 0xd97f52, 0x4a4f5c], kits: [2, 3, 2, 1, 0, 2] },
  electric: { paint: [0xf4f6f4, 0xbfe3dc, 0xa9c9e8, 0xd9d3ee, 0x59627a, 0xe98a6b], kits: [12, 0, 0, 1] },
  scooter: { paint: [0x6fae9a, 0xe9e6de, 0xd9574a, 0xf0b23a, 0x3a7ca5], top: HEAVY },
  delivery: { paint: [0xe4574c, 0x4aa38a, 0xf0b23a, 0x7d6a9c, 0xe07f3a], top: HEAVY },
  motorbike: { paint: [0xc8443c, 0x2f3c4f, 0x3a7ca5, 0xd97f52] },
  cruiser: { paint: [0x2f3c4f, 0x7a2f34, 0x8c8f99] },
  taxi: { paint: [0xf6b820] },
  van: { paint: FIRMS, kits: [4, 1.3, 1.2, 1, 1] },
  postvan: { paint: [0xe0982e] },
  icevan: { paint: [0xf2a7b8, 0x8fd0c4, 0xa9c9f0], top: HEAVY },
  foodtruck: { paint: [0xf4b942, 0xe98a6b, 0x3f8f86, 0xe4574c] },
  // Wherever one stands it has its legs down. On the road it comes without them, see towing.ts.
  caravan: { paint: [0x3a7ca5, 0xc8443c, 0x4aa38a, 0xf0b23a, 0xa9835e], kits: [0, 1] },
  tourer: { paint: [0x3a7ca5, 0xc8443c, 0x4aa38a, 0xf0b23a, 0x7a3b48], top: 7.2, seats: [2, 3] },
  motorhome: { paint: [0x4aa38a, 0xe98a3c, 0x2f7fa8, 0xd9574a, 0x8c6bb1], top: 7.2, seats: [2, 3] },
  campervan: { paint: [0xe98a3c, 0x4aa38a, 0x9ed0c6, 0xd9574a, 0xf0b23a], top: 7.8, seats: [2, 3] },
  minibus: { paint: [0x4aa38a, 0x3a7ca5, 0xd97f52, 0xb9c7d6], seats: [3, 6] },
  coach: { paint: [0x2f5f9a, 0x9a3048, 0x2f8f7d, 0xc9ced4, 0x6a4c93, 0xe07f3a], top: HEAVY, seats: [8, 20] },
  schoolbus: { paint: [0xf0a51e], top: HEAVY, seats: [6, 14] },
  bus: { paint: [0xe4574c, 0x2f8f9d], top: HEAVY, seats: [3, 12] },
  truck: { paint: [0xd9574a, 0x3a7ca5, 0xf2efe6, 0x4aa38a, 0xf0b63c], top: HEAVY },
  mover: { paint: [0x3f7fb0, 0xd9574a, 0x4aa38a, 0x7d6a9c], top: HEAVY, seats: [2, 1] },
  tipper: { paint: [0xe98a2c, 0x3a7ca5, 0xf0b63c, 0xc8443c], top: HEAVY, kits: [1, 3, 2, 2] },
  tanker: { paint: [0xc8443c, 0x3a7ca5, 0x4aa38a, 0xe07f3a], top: 7.2 },
  transporter: { paint: [0x3a7ca5, 0xc8443c, 0x4a4f5c], top: 7.2 },
  refuse: { paint: [0x4f9a5a, 0xe07f3a, 0x2f8f9d], top: 6.4, seats: [3, 1] },
  sweeper: { paint: [0xe98a2c, 0x4f9a5a, 0xc9ced4], top: 4.8 },
  plough: { paint: [0xe87a24], top: 6.4 },
  towtruck: { paint: [0xf2efe6, 0xc8443c, 0x3a7ca5], top: HEAVY, kits: [0, 3, 2] },
  tractor: { paint: [0xd9483b, 0x3f8f4f, 0x2f7fa8, 0xf0a63a], top: 5.2 },
} satisfies Partial<Record<ArchKey, Make>>;

/** Everything that this file knows how to paint. */
export type Kind = keyof typeof MAKES;
export const KINDS = Object.keys(MAKES) as Kind[];

const make = (key: ArchKey): Make | undefined => (MAKES as Partial<Record<ArchKey, Make>>)[key];

/** The colours in which a kind of vehicle leaves the factory. */
export const paints = (key: ArchKey): readonly number[] => make(key)?.paint ?? [];

export type Mix = Readonly<Partial<Record<Kind, number>>>;

/**
 * Who drives through each area on a mild day, by weight. A bus only comes where a line runs. Whatever is
 * longer than a country lane allows is left out there, see `cast`.
 */
export const MIXES: Readonly<Record<Area, Mix>> = {
  suburbs: { scooter: 1.6, delivery: 1.1, motorbike: 0.9, cruiser: 0.5, car: 4, estate: 4, suv: 3.6, sedan: 2.4, mini: 1, electric: 1.6, cabrio: 0.7, sports: 0.4, pickup: 0.8, van: 1.8, postvan: 0.7, minibus: 0.5, schoolbus: 0.7, refuse: 0.5, mover: 0.5, taxi: 0.6, tourer: 0.4, towtruck: 0.2, sweeper: 0.2, truck: 0.2, bus: 3 },
  oldtown: { scooter: 2.6, delivery: 1.4, motorbike: 0.9, cruiser: 0.4, mini: 4.6, car: 3.6, classic: 1.7, cabrio: 0.8, sedan: 1.4, estate: 0.7, taxi: 2, van: 2, postvan: 0.8, electric: 0.8, coach: 0.9, minibus: 0.6, sweeper: 0.6, foodtruck: 0.4, refuse: 0.35, mover: 0.3, bus: 3 },
  downtown: { scooter: 2.2, delivery: 1.4, motorbike: 1.1, cruiser: 0.4, taxi: 4.4, sedan: 3.4, car: 2.4, electric: 2.2, suv: 1.4, mini: 1.3, sports: 1.2, cabrio: 0.5, van: 2, postvan: 0.6, coach: 0.8, minibus: 0.6, foodtruck: 0.7, truck: 0.6, refuse: 0.4, mover: 0.4, sweeper: 0.4, towtruck: 0.3, bus: 3 },
  food: { scooter: 2.6, delivery: 2.4, motorbike: 1, cruiser: 0.3, taxi: 3.2, car: 3, sedan: 2, van: 2.4, mini: 1.4, electric: 1.4, suv: 1.4, estate: 1, foodtruck: 1.4, truck: 0.7, refuse: 0.6, postvan: 0.4, minibus: 0.5, coach: 0.4, bus: 3 },
  park: { scooter: 1.2, delivery: 0.5, motorbike: 0.7, cruiser: 0.4, car: 3, estate: 2, suv: 1.4, mini: 1.4, sedan: 1.4, cabrio: 1, electric: 1, classic: 0.5, taxi: 0.6, van: 0.8, postvan: 0.4, foodtruck: 0.7, minibus: 0.4, coach: 0.4, sweeper: 0.4, bus: 3 },
  harbour: { scooter: 0.9, motorbike: 0.9, cruiser: 0.4, truck: 4, transporter: 1.7, tanker: 1.5, tipper: 1.4, van: 2, pickup: 1.5, car: 2, sedan: 0.9, estate: 0.6, tourer: 0.8, coach: 0.5, taxi: 0.6, towtruck: 0.4, minibus: 0.3, bus: 2 },
  industrial: { scooter: 0.8, motorbike: 0.8, cruiser: 0.3, truck: 4, tipper: 2.4, tanker: 2, van: 2.4, pickup: 1.6, transporter: 1, car: 2, sedan: 1, estate: 0.4, refuse: 0.8, towtruck: 0.6, mover: 0.4, bus: 2 },
  village: { scooter: 1.1, delivery: 0.4, motorbike: 0.9, cruiser: 0.5, car: 3, estate: 2, tractor: 1.4, pickup: 1.5, suv: 1.2, mini: 1, classic: 0.8, van: 1.2, postvan: 0.8, schoolbus: 0.7, minibus: 0.5, coach: 0.4, tourer: 0.3, motorhome: 0.1, campervan: 0.2, tipper: 0.3, refuse: 0.3, bus: 2 },
  fields: { scooter: 0.4, motorbike: 0.8, cruiser: 0.5, tractor: 2.6, pickup: 2.2, car: 2, estate: 1.5, suv: 1.5, van: 1, truck: 0.7, postvan: 0.5, tourer: 0.5, tipper: 0.4, schoolbus: 0.4, classic: 0.4, coach: 0.3, bus: 2 },
  meadow: { scooter: 0.4, motorbike: 0.9, cruiser: 0.7, tractor: 1.8, pickup: 2, car: 2, estate: 1.8, suv: 1.6, van: 0.9, tourer: 0.8, motorhome: 0.3, campervan: 0.5, truck: 0.4, postvan: 0.4, classic: 0.5, cabrio: 0.5, coach: 0.4, bus: 2 },
  forest: { scooter: 0.3, motorbike: 0.9, cruiser: 0.7, suv: 2.2, pickup: 2.2, estate: 2, car: 2, tipper: 1, tractor: 0.7, van: 0.7, sedan: 0.8, tourer: 0.6, motorhome: 0.2, campervan: 0.4, truck: 0.4, bus: 1 },
  mountain: { scooter: 0.3, motorbike: 1.5, cruiser: 1, suv: 2.6, estate: 2, car: 2, coach: 0.9, pickup: 0.8, cabrio: 0.7, tourer: 0.6, motorhome: 0.2, campervan: 0.4, sports: 0.5, classic: 0.5, minibus: 0.5, van: 0.5, bus: 1 },
  fishing: { scooter: 1.6, delivery: 0.6, motorbike: 0.8, cruiser: 0.4, van: 2.4, pickup: 2, car: 2.8, mini: 1.6, estate: 1.4, truck: 0.7, postvan: 0.5, classic: 0.5, tourer: 0.4, coach: 0.4, bus: 2 },
  beach: { scooter: 1.8, delivery: 0.7, motorbike: 1, cruiser: 0.8, car: 3, estate: 2, cabrio: 1.8, suv: 1.5, mini: 1.4, tourer: 1.3, motorhome: 0.5, campervan: 0.8, electric: 0.8, minibus: 0.8, coach: 0.9, taxi: 0.6, van: 0.6, classic: 0.4, bus: 2 },
  shore: { scooter: 1, motorbike: 1, cruiser: 0.9, car: 3, estate: 2, suv: 1.6, tourer: 1.2, motorhome: 0.5, campervan: 0.7, cabrio: 1.2, pickup: 1, van: 0.8, mini: 0.8, coach: 0.6, bus: 2 },
  water: { scooter: 0.6, motorbike: 0.6, cruiser: 0.4, car: 3, sedan: 2, estate: 2, van: 1.5, truck: 1, bus: 1 },
  // Whoever is on the road here goes to the place itself, or only drives past it.
  camping: { scooter: 0.4, motorbike: 1, cruiser: 1, tourer: 2.6, motorhome: 1.2, campervan: 1.4, estate: 2.4, suv: 2, car: 2, minibus: 0.7, cabrio: 0.5, pickup: 0.6, van: 0.6, bus: 1 },
  power: { motorbike: 0.6, truck: 3, van: 2.6, tanker: 1.4, pickup: 1.6, car: 2.4, sedan: 1, suv: 0.8, bus: 2 },
  wind: { motorbike: 0.8, cruiser: 0.6, van: 2.2, pickup: 1.8, truck: 1.4, car: 2.4, estate: 1.4, suv: 1, tourer: 0.6, bus: 1 },
  solar: { motorbike: 0.6, van: 2.6, pickup: 1.8, truck: 1.6, car: 2.4, electric: 1.4, sedan: 1, suv: 0.8, bus: 1 },
  landfill: { motorbike: 0.4, refuse: 3.6, tipper: 2.6, truck: 2.4, pickup: 1.4, van: 1.4, car: 1.6, towtruck: 0.4, bus: 1 },
  site: { scooter: 0.6, motorbike: 0.6, tipper: 3, truck: 2.8, van: 2.2, pickup: 1.8, car: 2.4, sedan: 1, taxi: 0.6, bus: 2 },
  hospital: { scooter: 1.2, delivery: 0.7, motorbike: 0.6, taxi: 2, car: 3.6, estate: 2.2, sedan: 2.2, mini: 1.4, suv: 1.4, electric: 1.4, van: 1.6, minibus: 0.8, bus: 3 },
  precinct: { scooter: 1.4, motorbike: 1, taxi: 1.6, car: 3.4, sedan: 2.6, estate: 1.4, mini: 1.2, suv: 1.2, van: 1.6, towtruck: 0.7, electric: 1, bus: 3 },
  firestation: { scooter: 1.4, motorbike: 0.9, car: 3.4, sedan: 2, estate: 2, suv: 1.6, taxi: 1, mini: 1, van: 1.8, electric: 1, truck: 0.6, bus: 3 },
  prison: { motorbike: 0.6, car: 3, sedan: 2, estate: 1.6, van: 2, minibus: 1, truck: 1, pickup: 0.8, bus: 2 },
  school: { scooter: 1.8, delivery: 0.5, schoolbus: 2.4, estate: 3, car: 3.2, suv: 2.6, mini: 1.4, sedan: 1.4, minibus: 0.9, electric: 1.2, van: 1.2, bus: 3 },
  sports: { scooter: 1.4, motorbike: 0.7, estate: 2.6, car: 3.2, suv: 2, minibus: 1.4, coach: 1.2, mini: 1, sedan: 1.2, cabrio: 0.6, van: 0.8, bus: 3 },
  cemetery: { sedan: 2.8, car: 3, estate: 2.2, classic: 0.8, taxi: 1, mini: 1, van: 0.8, suv: 1, bus: 2 },
  airfield: { motorbike: 0.8, cruiser: 0.6, taxi: 1.2, car: 3, estate: 2, suv: 1.8, sports: 0.7, van: 1.6, tanker: 0.8, pickup: 1, minibus: 0.6, bus: 1 },
  walled: { scooter: 1.8, delivery: 0.6, mini: 2.6, car: 3, classic: 1.6, coach: 1.4, estate: 1.4, van: 1.4, taxi: 0.8, cabrio: 0.7, postvan: 0.6, minibus: 0.6, bus: 2 },
  alpine: { motorbike: 1.1, cruiser: 0.7, suv: 2.8, estate: 2.4, car: 2.4, coach: 1, pickup: 1, tractor: 0.8, tourer: 0.5, classic: 0.5, minibus: 0.6, van: 0.9, bus: 1 },
  yule: { suv: 2.2, estate: 2.4, car: 2.8, coach: 1.6, minibus: 1, postvan: 1.6, classic: 0.7, van: 1.4, mini: 1, bus: 2 },
  dam: { motorbike: 1.4, cruiser: 1, suv: 2.4, estate: 2.4, car: 2.6, coach: 1.2, tourer: 0.8, cabrio: 0.7, minibus: 0.7, van: 0.8, pickup: 0.8, bus: 1 },
  funfair: { scooter: 1.6, motorbike: 0.8, estate: 3, car: 3.2, suv: 2, minibus: 1.4, coach: 1.6, mini: 1.4, taxi: 1.2, van: 1, truck: 0.6, bus: 3 },
  launch: { motorbike: 0.6, car: 3, sedan: 2, estate: 2, suv: 1.4, coach: 1, minibus: 0.8, van: 1.8, truck: 1.4, tanker: 1.4, electric: 0.8, bus: 1 },
  mall: { scooter: 1.4, motorbike: 0.6, car: 3.4, estate: 2.8, sedan: 2, suv: 2, mini: 1.6, electric: 1.2, taxi: 1.4, van: 1.4, truck: 1, bus: 3 },
  bureau: { scooter: 0.8, sedan: 3.4, taxi: 2.6, car: 3, estate: 1.4, electric: 1.4, van: 1, postvan: 1.2, mini: 1, bus: 4 },
  branch: { motorbike: 0.6, car: 3, sedan: 1.8, van: 2.2, truck: 1.8, pickup: 1.2, estate: 1.4, tanker: 0.6, bus: 2 },
  stadium: { scooter: 1.6, motorbike: 0.8, car: 3.4, estate: 2.4, sedan: 1.6, suv: 1.6, mini: 1.4, taxi: 1.6, minibus: 1.6, coach: 2, van: 0.8, bus: 3 },
  zoo: { scooter: 1, car: 3.4, estate: 3, sedan: 1.6, suv: 1.8, mini: 1.4, taxi: 1.2, minibus: 1.8, coach: 1.6, van: 0.6, bus: 2.4 },
};

/** What the time of the year does to them. `snow` is how much of it lies on this road, 0 to 1. */
export interface Climate {
  readonly snow: number;
  readonly heat: number;
  readonly cold: number;
  /** Fallen leaves. */
  readonly litter: number;
}

/** Where people stop for an ice cream. */
const SWEET: Readonly<Partial<Record<Area, number>>> = { park: 2.4, funfair: 2.6, dam: 1.2, beach: 2.6, shore: 1.6, suburbs: 0.6, village: 0.5, oldtown: 0.4 };

export function weight(key: Kind, area: Area, c: Climate): number {
  if (key === 'plough') return c.snow > 0.5 ? 1.6 * c.snow : 0;
  if (key === 'icevan') return c.heat > 0.4 ? (SWEET[area] ?? 0) * c.heat : 0;
  const w = MIXES[area][key] ?? 0;
  switch (key) {
    case 'cabrio':
    case 'sports':
    case 'classic':
      return w * (1 + 0.6 * c.heat - 0.7 * c.cold) * (c.snow > 0.5 ? 0.3 : 1);
    case 'tourer':
    case 'motorhome':
    case 'campervan':
    case 'coach':
      return w * (1 + 0.8 * c.heat - (key === 'coach' ? 0.2 : 0.9) * c.cold);
    // Holidays.
    case 'schoolbus':
      return w * (1 - c.heat);
    // Brushes are no use against snow, but they like leaves.
    case 'sweeper':
      return c.snow > 0.2 ? 0 : w * (1 + 2 * c.litter);
    case 'tractor':
      return w * (1 - 0.6 * c.cold);
    // Hardly anybody rides when it freezes, and nobody through deep snow.
    case 'scooter':
    case 'delivery':
    case 'motorbike':
    case 'cruiser':
      return c.snow > 0.5 ? 0 : w * (1 + 0.3 * c.heat - 0.9 * c.cold);
    default:
      return w;
  }
}

/** Longer vehicles would never get round the bends of a country lane. */
const LANE = 7;

/** Draws one of a mix, or null when nobody is in it. */
function draw(rng: Rng, weigh: (key: Kind) => number): Kind | null {
  let all = 0;
  for (const key of KINDS) all += weigh(key);
  let roll = rng.next() * all;
  for (const key of KINDS) {
    const w = weigh(key);
    if (w <= 0) continue;
    roll -= w;
    if (roll <= 0) return key;
  }
  return null;
}

/**
 * A colour, and in its last three bits a kit: a roof box, a ladder, a load of sand. Three bits of blue are
 * less than anybody can see, they go wherever the colour goes, and all of a kind stay one draw call.
 */
export function paint(rng: Rng, key: Kind, kit = roll(rng, make(key)?.kits)): number {
  return (rng.pick<number>(make(key)!.paint) & 0xfffff8) | kit;
}

function roll(rng: Rng, shares: readonly number[] = []): number {
  if (shares.length === 0) return 0;
  // All the same: nothing to draw.
  if (shares.length === 2 && shares[0] === 0) return 1;
  let r = rng.next() * shares.reduce((a, b) => a + b, 0);
  for (const [k, w] of shares.entries()) if ((r -= w) < 0) return k;
  return 0;
}

export interface Looks {
  key: ArchKey;
  tint: number;
}

/** Who takes a road between the towns more often than the streets around it, or less often. */
const THROUGH: Readonly<Partial<Record<Rank, Mix>>> = {
  state: { truck: 2.4, tanker: 2.2, transporter: 2.4, tipper: 1.6, mover: 1.5, coach: 1.8, tourer: 1.5, motorbike: 1.3, scooter: 0.3, tractor: 0.35, refuse: 0.5, sweeper: 0.2 },
  provincial: { tractor: 1.3, pickup: 1.2, scooter: 0.8, transporter: 0.5 },
};

/** The next vehicle for this road. `bus`: may it be one that runs on a line? */
export function cast(rng: Rng, world: World, line: Line, bus = true): Looks {
  // What lies on one side of the road or the other.
  const [x, z, dx, dz] = along(line.pts, line.length / 2);
  const o = (line.half + WALK + 2) * (rng.chance(0.5) ? 1 : -1);
  const area = world.cutter.areaAt(x - dz * o, z + dx * o) ?? 'shore';
  const w = world.weather;
  const climate: Climate = { snow: snowAt(w, x, world.land.ground(x, z), z), heat: w.heat, cold: w.cold, litter: w.litter };
  const own = THROUGH[rankOf(line) ?? 'street'];
  const key = draw(rng, (k) => ((k === 'bus' && !bus) || (line.kind === 'lane' && ARCH[k].d > LANE) ? 0 : weight(k, area, climate) * (own?.[k] ?? 1))) ?? 'car';
  // The roof goes up when it gets cold.
  return { key, tint: key === 'cabrio' && w.cold > 0.4 ? paint(rng, key, 1) : paint(rng, key) };
}

/** Top speed of a kind. Things that nobody has in this table drive like a car. */
export const topOf = (key: ArchKey): number => make(key)?.top ?? LIGHT_FOOT;

/** Heavy engines, which can be heard. */
export const GROWLS: ReadonlySet<ArchKey> = new Set<ArchKey>([...KINDS.filter((k) => topOf(k) <= HEAVY && !['classic', 'tourer', 'motorhome', 'icevan', 'scooter'].includes(k)), 'engine', 'straitbus']);

/** How many people sit in it. */
export function aboard(rng: Rng, key: ArchKey): number {
  const s = make(key)?.seats;
  if (s) return s[0] + rng.int(s[1]);
  return key === 'taxi' || (key !== 'mixer' && rng.chance(0.35)) ? 2 : 1;
}

/** What stands still, and where. */
export const PARKED = {
  drive: { car: 3, estate: 3, suv: 2.8, sedan: 2, mini: 0.8, electric: 1.6, cabrio: 0.6, pickup: 0.5, sports: 0.4, classic: 0.4, caravan: 0.7 },
  /** At the foot of a mountain, and along the road up. */
  trail: { suv: 3, estate: 2.6, car: 3, minibus: 0.6, cabrio: 0.5, pickup: 0.5 },
  /** In front of the ferry. Nothing longer than a truck: two of them would touch where they turn onto the ramp, see boarding.ts. */
  ferry: { car: 3, estate: 2.6, suv: 2, van: 1.6, cabrio: 0.6, minibus: 1.2, truck: 0.7, classic: 0.3, sports: 0.3 },
  yard: { truck: 4, tipper: 2.4, van: 1.2, pickup: 1.2, tanker: 1, transporter: 0.8 },
  beach: { car: 3, estate: 2, cabrio: 1.2, suv: 1.4, mini: 1.2, electric: 0.6, caravan: 0.7 },
  town: { mini: 3, car: 2, classic: 1, van: 0.8, electric: 0.4 },
  /** At a dam, an amusement park, a launch site, a stadium or a zoo. Nothing that is longer than the spaces there. */
  visit: { car: 3, estate: 2.4, sedan: 2, suv: 1.6, mini: 1.4, electric: 0.8, van: 0.7, cabrio: 0.5, classic: 0.3 },
} as const satisfies Record<string, Mix>;

/** Always the same for the same numbers: the plan has no seasons. Nobody sits in a parked car. */
export function parked(rng: Rng, where: keyof typeof PARKED): [Kind, number] {
  const mix: Mix = PARKED[where];
  const key = draw(rng, (k) => mix[k] ?? 0) ?? 'car';
  return [key, key === 'cabrio' ? paint(rng, key, rng.int(2)) : paint(rng, key)];
}

/** Share of the ordinary mix of an area that one kind has, 0 to 1. */
export function shareOf(key: Kind, area: Area, c: Climate): number {
  const all = KINDS.reduce((n, k) => n + weight(k, area, c), 0);
  return clamp(weight(key, area, c) / Math.max(all, 1e-9), 0, 1);
}
