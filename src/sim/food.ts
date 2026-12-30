/**
 * Who has something to eat in their hands, and what. It depends on what is sold nearby, the time of
 * day and the weather, and on nothing that somebody looks like.
 *
 * Whoever knows of another kind of place only has to name it in `MENUS`, or to map it to one that
 * is there: `foodOf` gives the food for it.
 */
import { hypot } from '../core/exact';
import { hash01 } from '../core/rng';
import type { ArchKey } from './archetypes';
import { AID, AIDS, HELD, HOLD, ROLES, type Held, type Role } from './folk';
import type { Obj } from './world';

/** What is eaten from the hand. Each of them can fall and be swallowed as a thing of its own. */
export const SNACKS = ['pizza', 'pizzabox', 'hamburger', 'hotdog', 'chips', 'kebab', 'sandwich', 'doughnut', 'croissant', 'apple', 'noodles', 'popcorn', 'drink'] as const satisfies readonly Held[];
/** Everything that counts as food. Coffee is not counted: it is only a drink. */
export const FOODS: ReadonlySet<Held> = new Set<Held>([...SNACKS, 'icecream']);
export const isFood = (held: number): boolean => FOODS.has(HELD[held]!);

/** Parts of the day, by the time of day at which each one ends. */
export const HOURS = [
  ['morning', 0.18],
  ['noon', 0.36],
  ['afternoon', 0.52],
  ['evening', 0.72],
  ['night', 1],
] as const;
export type Hour = (typeof HOURS)[number][0];
export const hourOf = (day: number): Hour => HOURS.find(([, end]) => day < end)?.[0] ?? 'night';

/** When each thing is eaten. `warm` things are wanted twice as much in the cold, `cool` ones not at all. `heat` only in summer. */
const WHEN: Readonly<Partial<Record<Held, { at: readonly Hour[]; warm?: true; cool?: true; heat?: true }>>> = {
  pizza: { at: ['noon', 'evening', 'night'], warm: true },
  pizzabox: { at: ['noon', 'evening', 'night'] },
  hamburger: { at: ['noon', 'afternoon', 'evening', 'night'] },
  hotdog: { at: ['noon', 'afternoon', 'evening'], warm: true },
  chips: { at: ['noon', 'evening', 'night'], warm: true },
  kebab: { at: ['noon', 'evening', 'night'], warm: true },
  sandwich: { at: ['morning', 'noon', 'afternoon'] },
  doughnut: { at: ['morning', 'afternoon'] },
  croissant: { at: ['morning'] },
  apple: { at: ['morning', 'noon', 'afternoon'] },
  noodles: { at: ['noon', 'evening', 'night'], warm: true },
  popcorn: { at: ['afternoon', 'evening'] },
  drink: { at: ['noon', 'afternoon', 'evening'], cool: true },
  coffee: { at: ['morning', 'afternoon'], warm: true },
  icecream: { at: ['noon', 'afternoon', 'evening'], cool: true, heat: true },
};

/** What each kind of place sells. Whoever is nowhere near one has what was brought along: `street`. */
export const MENUS = {
  street: ['sandwich', 'apple', 'drink', 'croissant', 'doughnut', 'pizzabox', 'icecream'],
  table: ['pizza', 'pizza', 'pizzabox', 'noodles', 'croissant', 'coffee', 'drink'],
  foodtruck: ['hamburger', 'hotdog', 'chips', 'kebab', 'noodles', 'drink', 'sandwich', 'coffee'],
  stall: ['hotdog', 'apple', 'doughnut', 'popcorn', 'sandwich'],
  kiosk: ['hotdog', 'sandwich', 'croissant', 'popcorn', 'drink', 'coffee', 'icecream'],
  beachbar: ['chips', 'drink', 'icecream', 'sandwich'],
  icecart: ['icecream'],
  corner: ['sandwich', 'apple', 'croissant', 'doughnut', 'drink'],
  pizzeria: ['pizza', 'pizza', 'pizzabox'],
  bakery: ['croissant', 'sandwich', 'doughnut'],
  cafe: ['coffee', 'croissant', 'doughnut'],
  gelateria: ['icecream'],
  burgers: ['hamburger', 'chips', 'drink'],
  kebab: ['kebab', 'chips', 'drink'],
  noodles: ['noodles', 'drink'],
  roadside: ['coffee', 'sandwich', 'croissant', 'coffee', 'drink', 'sandwich'],
  grocer: ['apple', 'sandwich', 'drink'],
  cinema: ['popcorn', 'drink'],
} as const satisfies Record<string, readonly Held[]>;
export type Seller = keyof typeof MENUS;

/** Things in the city where food is sold. */
const SELLERS: Readonly<Partial<Record<ArchKey, Seller>>> = { table: 'table', foodtruck: 'foodtruck', stall: 'stall', kiosk: 'kiosk', beachbar: 'beachbar', icecart: 'icecart', cornershop: 'corner', pizzeria: 'pizzeria', trattoria: 'pizzeria', bakery: 'bakery', farmshop: 'bakery', cafe: 'cafe', gelateria: 'gelateria', burgerbar: 'burgers', diner: 'burgers', servicehouse: 'roadside', grillhall: 'roadside', grillwing: 'roadside', kebabhouse: 'kebab', taqueria: 'kebab', sushibar: 'noodles', noodlebar: 'noodles', supermarket: 'grocer' };

/** Metres from the edge of such a place within which it counts. */
export const NEAR = 9;
/** Of those who could eat, so many do beside a place that sells food, and so many elsewhere. */
const BESIDE = 0.55;
const ELSEWHERE = 0.06;

/** Who is not at work here and may have a bite. */
const EATERS: ReadonlySet<Role> = new Set<Role>(['casual', 'shopper', 'smart', 'tourist', 'office', 'pupil']);
/** What is put away for a meal. Bags, cases and the like stay in the hand. */
const SPARE: ReadonlySet<Held> = new Set<Held>(['none', 'phone', 'call', 'film', 'coffee', ...FOODS]);

/** Something with a place and a kind: a thing of the plan or one in the city. */
type Placed = { readonly arch: { readonly key: ArchKey; readonly w: number; readonly d: number }; readonly x: number; readonly z: number };

/** The closest place that sells food, among some lists of things. */
export function sellerNear(lists: readonly (readonly (Placed | null)[])[], x: number, z: number): Seller | undefined {
  let best: Seller | undefined;
  let least = NEAR;
  for (const list of lists) {
    for (const it of list) {
      const seller = it && SELLERS[it.arch.key];
      if (!seller) continue;
      const d = hypot(it.x - x, it.z - z) - Math.max(it.arch.w, it.arch.d) / 2;
      if (d < least) {
        least = d;
        best = seller;
      }
    }
  }
  return best;
}

/** What such a place hands out at this time of day (0 to 1) in this weather, or null. `roll` from 0 to 1 picks. */
export function foodOf(seller: Seller, day: number, cold: number, heat: number, roll: number): Held | null {
  const hour = hourOf(day);
  const list: Held[] = [];
  for (const food of MENUS[seller]) {
    const when = WHEN[food]!;
    if (!when.at.includes(hour) || (when.cool && cold > 0.3) || (when.heat && heat <= 0.5)) continue;
    list.push(food);
    if (when.warm && cold > 0.3) list.push(food);
  }
  return list[Math.floor(roll * list.length)] ?? null;
}

/**
 * Puts something to eat into the hands of somebody, or does not. To be called after `cast`.
 * Nobody with both hands full gets any: not with a pram, a dog or a stick, nor at work.
 */
export function serve(o: Obj, seller: Seller | undefined, day: number, cold: number, heat: number): void {
  const aid = AIDS[o.aid]!;
  if (!EATERS.has(ROLES[o.job]!) || (o.aid !== AID.none && aid !== 'wheelchair')) return;
  // Whoever is out to look at a screen or to party has that in their hands.
  if (o.arch.key === 'gazer' || o.arch.key === 'reveller' || !SPARE.has(HELD[o.held]!)) return;
  if (hash01(o.look, 141) >= (seller ? BESIDE : ELSEWHERE)) return;
  const food = foodOf(seller ?? 'street', day, cold, heat, hash01(o.look, 142));
  if (food) o.held = HOLD[food];
}
