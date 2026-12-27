/** Which name a restaurant has over its door, and what flies out of the kitchen when one goes down. */
import { hash } from '../core/rng';
import type { ArchKey } from './archetypes';
import { NAMES } from './trades';

/** Where the names of each kitchen are in src/lang. Some share them with the businesses of the same kind. */
const SIGNS = {
  pizzeria: 'signs.pizzeria',
  bakery: 'signs.bakery',
  cafe: 'signs.cafe',
  gelateria: 'signs.gelateria',
  burgerbar: 'signs.burgers',
  kebabhouse: 'signs.kebab',
  sushibar: 'signs.sushi',
  noodlebar: 'signs.noodles',
  taqueria: 'signs.tacos',
  trattoria: 'signs.trattoria',
  fishgrill: 'signs.fish',
  brewery: 'kitchen.brewery',
  inn: 'kitchen.inn',
  farmshop: 'kitchen.farmshop',
  diner: 'kitchen.diner',
  beachbar: 'kitchen.beachbar',
  cabin: 'kitchen.cabin',
} as const satisfies Partial<Record<ArchKey, string>>;

/** One name out of a list of them. */
export interface Sign {
  key: (typeof SIGNS)[keyof typeof SIGNS];
  n: number;
}

/** Every kind of kitchen, in an order that never changes: a save remembers them by number. */
export const KITCHENS: readonly ArchKey[] = ['pizzeria', 'bakery', 'cafe', 'gelateria', 'burgerbar', 'kebabhouse', 'sushibar', 'noodlebar', 'taqueria', 'trattoria', 'fishgrill', 'brewery', 'inn', 'farmshop', 'diner', 'beachbar', 'cabin'];

/** The name over the door, always the same for the same place. Null for anything that is not a restaurant. */
export function signOf(key: ArchKey, x: number, z: number): Sign | null {
  if (!(key in SIGNS)) return null;
  return { key: SIGNS[key as keyof typeof SIGNS], n: hash(Math.round(x), Math.round(z), 90) % NAMES };
}

/** What each kitchen sells. */
export const DISH: Readonly<Partial<Record<ArchKey, ArchKey>>> = {
  pizzeria: 'pizza',
  trattoria: 'pizza',
  bakery: 'loaf',
  farmshop: 'loaf',
  inn: 'loaf',
  cafe: 'doughnut',
  diner: 'doughnut',
  gelateria: 'gelato',
  burgerbar: 'burger',
  kebabhouse: 'taco',
  taqueria: 'taco',
  sushibar: 'maki',
  noodlebar: 'maki',
  fishgrill: 'fishbox',
  brewery: 'barrel',
};
