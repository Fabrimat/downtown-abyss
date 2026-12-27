/** What restaurants are called, and what flies out of the kitchen when one goes down. */
import { hash } from '../core/rng';
import type { ArchKey } from './archetypes';

const NAMES: Readonly<Partial<Record<ArchKey, readonly string[]>>> = {
  pizzeria: ['The Upper Crust', 'Slice of Life', 'Dough Regrets', 'Lean Tower of Pizza'],
  bakery: ['Loaf Story', 'Rise and Shine', 'The Daily Bread', 'Knead to Know'],
  cafe: ['Brewed Awakening', 'The Grind', 'Bean There', 'Second Cup First'],
  gelateria: ['Cone Zone', 'Meltdown', 'The Cold Shoulder', 'Scoop Dreams'],
  burgerbar: ['Bun Intended', 'Patty Cash', 'The Big Beef', 'Lettuce Meat'],
  kebabhouse: ['Spit Happens', 'Turning Point', 'Wrap Star', 'The Daily Grill'],
  sushibar: ['Raw Deal', 'Roll Call', 'Soy Happy', 'The Codfather'],
  noodlebar: ['Use Your Noodle', 'Wok This Way', 'Send Noodles', 'Broth and Sister'],
  taqueria: ['Let Us Taco', 'Wrap Battle', 'Holy Guacamole', 'Shell Shock'],
  trattoria: ['Pasta La Vista', 'Nonna Knows', 'The Saucy Vine', 'Penne for Them'],
  fishgrill: ['The Plaice to Be', 'Cod Almighty', 'Off the Hook', 'Frying Tonight'],
  brewery: ['Ale and Hearty', 'Hop to It', 'The Froth Estate', 'Barrel of Laughs'],
  inn: ['The Bottomless Mug', 'The Sunken Bell', 'The Last Straw', 'The Crooked Beam'],
  farmshop: ['Eggs and Exits', 'Turnip Here', 'Lettuce Begin', 'The Honest Box'],
  diner: ['The Hole in One', 'Glazed Over', 'Last Exit Eggs', 'Hash and Dash'],
  beachbar: ['Sip Happens', 'Shore Thing', 'The Sandbar', 'High Tide'],
  cabin: ['The Last Crumb', 'Peak Soup', 'Summit to Eat', 'The Cheese Ledge'],
};

/** Every kind of kitchen, in an order that never changes: a save remembers them by number. */
export const KITCHENS: readonly ArchKey[] = ['pizzeria', 'bakery', 'cafe', 'gelateria', 'burgerbar', 'kebabhouse', 'sushibar', 'noodlebar', 'taqueria', 'trattoria', 'fishgrill', 'brewery', 'inn', 'farmshop', 'diner', 'beachbar', 'cabin'];

/** The name over the door, always the same for the same place. Null for anything that is not a restaurant. */
export function signOf(key: ArchKey, x: number, z: number): string | null {
  const names = NAMES[key];
  return names ? names[hash(Math.round(x), Math.round(z), 90) % names.length]! : null;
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
