/**
 * Restaurants: which there are, which name is over the door and what flies out of the kitchen
 * when one goes down. The names themselves are in src/lang.
 */
import { hash } from '../core/rng';
import type { ArchKey } from './archetypes';

/** Every kind of kitchen, in an order that never changes: a save remembers them by number. */
export const KITCHENS = ['pizzeria', 'bakery', 'cafe', 'gelateria', 'burgerbar', 'kebabhouse', 'sushibar', 'noodlebar', 'taqueria', 'trattoria', 'fishgrill', 'brewery', 'inn', 'farmshop', 'diner', 'beachbar', 'cabin'] as const satisfies readonly ArchKey[];
export type Kitchen = (typeof KITCHENS)[number];

/** So many names each kind has. */
export const EATERY_NAMES = 3;

const IS: ReadonlySet<ArchKey> = new Set<ArchKey>(KITCHENS);

/** The name over the door, always the same for the same place. Null for anything that is not a restaurant. */
export function signOf(key: ArchKey, x: number, z: number): { kitchen: Kitchen; name: number } | null {
  return IS.has(key) ? { kitchen: key as Kitchen, name: hash(Math.round(x), Math.round(z), 90) % EATERY_NAMES } : null;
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
