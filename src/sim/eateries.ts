/**
 * Restaurants: which there are, which name is over the door and what flies out of the kitchen
 * when one goes down. The names themselves are in src/lang.
 */
import { hash } from '../core/rng';
import type { ArchKey } from './archetypes';

/** Every kind of kitchen, in an order that never changes: a save remembers them by number. */
export const KITCHENS = ['pizzeria', 'bakery', 'cafe', 'gelateria', 'burgerbar', 'kebabhouse', 'sushibar', 'noodlebar', 'taqueria', 'trattoria', 'fishgrill', 'brewery', 'inn', 'farmshop', 'diner', 'beachbar', 'cabin', 'servicehouse', 'grillhall'] as const satisfies readonly ArchKey[];
export type Kitchen = (typeof KITCHENS)[number];

/** So many names each kind has. */
export const EATERY_NAMES = 3;

const IS: ReadonlySet<ArchKey> = new Set<ArchKey>(KITCHENS);

export interface Sign {
  kitchen: Kitchen;
  name: number;
}

/** The name over the door, always the same for the same place. Null for anything that is not a restaurant. */
export function signOf(key: ArchKey, x: number, z: number): Sign | null {
  return IS.has(key) ? { kitchen: key as Kitchen, name: hash(Math.round(x), Math.round(z), 90) % EATERY_NAMES } : null;
}

/** The large sign that some of them put on the roof above the door: which, and where from the middle of the house. */
export const FIGURE: Readonly<Partial<Record<ArchKey, { key: ArchKey; x: number; y: number; z: number }>>> = {
  burgerbar: { key: 'burgersign', x: 2.6, y: 4.19, z: 2.5 },
  gelateria: { key: 'conesign', x: 2.4, y: 4.29, z: 2.5 },
  diner: { key: 'doughnutsign', x: 0, y: 4, z: 2.75 },
  pizzeria: { key: 'pizzasign', x: 2.6, y: 4.39, z: 3.4 },
};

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
  servicehouse: 'doughnut',
  grillhall: 'burger',
};
