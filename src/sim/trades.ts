/**
 * The businesses on the ground floors: what there is, where it feels at home and what stands in
 * front of the door. A business is not a thing of its own but a part of its building: it comes
 * down with it. src/render/fronts.ts draws them, names are in the language files.
 */
import { hash, hash01 } from '../core/rng';
import type { ArchKey } from './archetypes';
import type { Area } from './plan/face';

/** What hangs over the window: nothing but a sign, an awning, or a flat roof with lights along its edge. */
export type Shade = 'sign' | 'awning' | 'canopy';

interface Trade {
  kind: 'food' | 'goods' | 'service';
  /** Colour of the front and its awning, and the second colour of the stripes. */
  a: number;
  b: number;
  shade: Shade;
  /** Still open when it is dark. */
  late?: boolean;
  /** Its shutters are always down. */
  closed?: boolean;
  /** Only a real city has it, where its map says so. */
  mapped?: boolean;
  /** Stands on the pavement in front. */
  out?: readonly ArchKey[];
}

const CREAM = 0xf8f0dc;

/** In an order that never changes: pictures and names go by the number. */
const rows = {
  pizzeria: { kind: 'food', a: 0xc8402f, b: CREAM, shade: 'awning', late: true, out: ['table', 'table'] },
  bakery: { kind: 'food', a: 0xd9914a, b: CREAM, shade: 'awning', out: ['bench'] },
  cafe: { kind: 'food', a: 0x3f7f74, b: CREAM, shade: 'awning', out: ['table', 'table', 'planter'] },
  gelateria: { kind: 'food', a: 0xf09ab0, b: 0xe8fbf4, shade: 'awning', out: ['bench', 'bench'] },
  burgers: { kind: 'food', a: 0xf0b23a, b: 0xc8402f, shade: 'awning', late: true, out: ['table'] },
  kebab: { kind: 'food', a: 0xa8362c, b: 0xf0c24a, shade: 'awning', late: true, out: ['table'] },
  noodles: { kind: 'food', a: 0x2f3c4f, b: 0xb8324a, shade: 'awning', late: true },
  sushi: { kind: 'food', a: 0x35404a, b: 0xf5825a, shade: 'canopy', late: true },
  tacos: { kind: 'food', a: 0x2f8f9d, b: 0xf0a03c, shade: 'awning', late: true, out: ['table'] },
  trattoria: { kind: 'food', a: 0x4f8a45, b: CREAM, shade: 'awning', late: true, out: ['table', 'table', 'planter'] },
  bar: { kind: 'food', a: 0x5b3a6e, b: 0xf0b23a, shade: 'canopy', late: true, out: ['barrel', 'barrel'] },
  fish: { kind: 'food', a: 0x2f7fa8, b: CREAM, shade: 'awning', out: ['crate'] },
  butcher: { kind: 'food', a: 0x9c2f3a, b: 0xf7d5d0, shade: 'awning' },
  sweets: { kind: 'food', a: 0xc2559a, b: 0xffe6f2, shade: 'awning' },
  grocer: { kind: 'goods', a: 0x4b9b4f, b: CREAM, shade: 'awning', out: ['crate', 'crate', 'crate'] },
  minimarket: { kind: 'goods', a: 0xe07f2c, b: CREAM, shade: 'canopy', late: true },
  clothes: { kind: 'goods', a: 0x2c2f3a, b: 0xe9c7b2, shade: 'canopy' },
  shoes: { kind: 'goods', a: 0x8a5a3c, b: 0xf0dcc0, shade: 'awning' },
  books: { kind: 'goods', a: 0x2f5a8a, b: 0xe9dcb8, shade: 'awning', out: ['crate', 'bench'] },
  toys: { kind: 'goods', a: 0xe4574c, b: 0x4fb3d9, shade: 'awning' },
  florist: { kind: 'goods', a: 0x7fb069, b: 0xf7d9e3, shade: 'awning', out: ['flowers', 'planter', 'planter'] },
  hardware: { kind: 'goods', a: 0xd97a2b, b: 0x3b4252, shade: 'sign', out: ['barrel'] },
  bicycles: { kind: 'goods', a: 0x2fa39a, b: 0xf4f1e4, shade: 'awning', out: ['bike', 'bike', 'bike'] },
  electronics: { kind: 'goods', a: 0x2f4fa8, b: 0x9fd8f0, shade: 'canopy' },
  pharmacy: { kind: 'goods', a: 0x2f9e6e, b: 0xffffff, shade: 'canopy' },
  optician: { kind: 'goods', a: 0x3f8fb0, b: 0xffffff, shade: 'sign' },
  jeweller: { kind: 'goods', a: 0x3a2f5a, b: 0xe8c25a, shade: 'sign' },
  pets: { kind: 'goods', a: 0xe0a03c, b: 0x5f9e4a, shade: 'awning' },
  newsagent: { kind: 'goods', a: 0xf4c430, b: 0x2c2f3a, shade: 'awning', out: ['postbox'] },
  antiques: { kind: 'goods', a: 0x7a4f35, b: 0xd9b36a, shade: 'awning', out: ['crate'] },
  music: { kind: 'goods', a: 0xb0344f, b: 0x2c2f3a, shade: 'sign' },
  sports: { kind: 'goods', a: 0x2b7fd0, b: 0xf6e04a, shade: 'canopy' },
  furniture: { kind: 'goods', a: 0x8f7a66, b: 0xf0e6d6, shade: 'sign', out: ['bench'] },
  barber: { kind: 'service', a: 0xc83c48, b: 0xf4f7fb, shade: 'awning' },
  laundry: { kind: 'service', a: 0x63b5dd, b: 0xffffff, shade: 'canopy', late: true },
  post: { kind: 'service', a: 0xe0a52e, b: 0x2f3c4f, shade: 'canopy', out: ['postbox'] },
  bank: { kind: 'service', a: 0x4f6172, b: 0xe8c25a, shade: 'canopy' },
  hotel: { kind: 'service', a: 0x8c2f45, b: 0xe8c25a, shade: 'canopy', late: true, out: ['planter', 'planter'] },
  gym: { kind: 'service', a: 0x33383f, b: 0xb6e04a, shade: 'canopy', late: true },
  theatre: { kind: 'service', a: 0xb8284a, b: 0xffd76a, shade: 'canopy', late: true },
  travel: { kind: 'service', a: 0x2aa0b8, b: 0xffe08a, shade: 'sign' },
  tailor: { kind: 'service', a: 0x5a6b8c, b: 0xf0e6d6, shade: 'awning' },
  // From here on only where the map of a real city has them.
  tobacco: { kind: 'goods', a: 0x23486b, b: 0xffffff, shade: 'sign', mapped: true },
  perfumery: { kind: 'goods', a: 0xa8839c, b: 0xf7e9ee, shade: 'sign', mapped: true },
  household: { kind: 'goods', a: 0x7f8f6a, b: 0xf4eeda, shade: 'awning', mapped: true },
  agency: { kind: 'service', a: 0x55656f, b: 0xe6e2d6, shade: 'sign', mapped: true },
  shop: { kind: 'goods', a: 0x8c8478, b: 0xefe8da, shade: 'sign', mapped: true },
  vacant: { kind: 'service', a: 0x8b8a86, b: 0xd8d4ca, shade: 'sign', closed: true, mapped: true },
} satisfies Record<string, Trade>;

export type TradeKey = keyof typeof rows;

export const TRADES: readonly (Trade & { key: TradeKey })[] = (Object.entries(rows) as [TradeKey, Trade][]).map(([key, t]) => ({ key, ...t }));
const NUMBER = Object.fromEntries(TRADES.map((t, i) => [t.key, i])) as Record<TradeKey, number>;
export const tradeNumber = (key: TradeKey): number => NUMBER[key];

/** So many names each kind of business has. */
export const NAMES = 3;
/** After those comes one that only says what it is, for the businesses of a real city. */
export const PLAIN = NAMES;

/** One business on the ground floor of a building. */
export interface Front {
  /** Number of the kind, and of its name. */
  trade: number;
  name: number;
  /** Middle and width along the front of the building, in metres of its model. */
  x: number;
  w: number;
}

/** Where the businesses of a building are: middle and width along its front, and how far in front of its middle. With `level` the floor at the street is as high in a low building as in a high one. */
export const SHOPFRONTS: Readonly<Partial<Record<ArchKey, { z: number; level?: true; at: readonly (readonly [x: number, w: number])[] }>>> = {
  rowhouse: { z: 4.39, at: [[0, 7.3]] },
  cornershop: { z: 4.42, at: [[0, 8.3]] },
  office: { z: 6.32, at: [[-4.75, 4.7], [4.75, 4.7]] },
  palazzo: { z: 4.87, at: [[-2.95, 5.6], [2.95, 5.6]] },
  casa: { z: 5.42, level: true, at: [[-2.7, 5], [2.7, 5]] },
  canto: { z: 5.42, level: true, at: [[-2, 5.4]] },
  condominio: { z: 5.42, level: true, at: [[-2.7, 5], [2.7, 5]] },
  tower: { z: 7.32, at: [[-4.75, 4.7], [4.75, 4.7]] },
  spire: { z: 8.32, at: [[-5.4, 5.2], [5.4, 5.2]] },
  slab: { z: 4.32, at: [[-6.2, 5.8], [0, 5.8], [6.2, 5.8]] },
};

type Mix = Partial<Record<TradeKey, number>>;

/** What people need around the corner. */
const DAILY: Mix = { bakery: 5, grocer: 5, minimarket: 4, pharmacy: 3, barber: 4, laundry: 3, newsagent: 3, cafe: 4, butcher: 2, florist: 2, pizzeria: 3, kebab: 2, post: 1, bicycles: 1, pets: 1, tailor: 1 };
const MIXES: Partial<Record<Area, Mix>> = {
  downtown: { cafe: 6, burgers: 4, noodles: 4, sushi: 4, kebab: 3, tacos: 3, bar: 4, clothes: 7, shoes: 4, electronics: 4, sports: 3, pharmacy: 3, optician: 2, jeweller: 2, books: 2, toys: 2, bank: 5, hotel: 4, gym: 3, theatre: 2, travel: 2, minimarket: 4, newsagent: 2, bakery: 3, music: 1, post: 1, barber: 1, florist: 1 },
  oldtown: { trattoria: 6, cafe: 6, gelateria: 3, bakery: 4, pizzeria: 4, bar: 4, sweets: 3, fish: 2, butcher: 2, antiques: 4, books: 4, clothes: 3, shoes: 3, jeweller: 3, florist: 3, toys: 2, music: 2, tailor: 3, grocer: 3, pharmacy: 2, barber: 2, optician: 1, furniture: 2, hotel: 2, post: 1, theatre: 1, newsagent: 2 },
  suburbs: DAILY,
  food: { gelateria: 4, sweets: 3, cafe: 3, bakery: 2, bar: 2 },
  village: { bakery: 5, grocer: 5, butcher: 3, bar: 4, cafe: 3, post: 2, pharmacy: 2, barber: 2, hardware: 3, florist: 1, trattoria: 2, antiques: 1 },
  fishing: { fish: 6, bar: 3, cafe: 3, trattoria: 3, grocer: 3, bakery: 3, gelateria: 3, hardware: 2, post: 1 },
  beach: { gelateria: 6, burgers: 3, cafe: 4, bar: 3, fish: 3, sports: 3, minimarket: 2, sweets: 2 },
  harbour: { fish: 4, bar: 3, hardware: 3, kebab: 2, minimarket: 2, hotel: 1 },
  industrial: { hardware: 4, burgers: 3, kebab: 3, cafe: 3, minimarket: 2, gym: 2, furniture: 3, bicycles: 2 },
  hospital: { pharmacy: 6, florist: 5, cafe: 3, optician: 2, bakery: 2, newsagent: 2 },
  precinct: DAILY,
  firestation: DAILY,
  school: { sweets: 5, books: 4, toys: 3, bakery: 3, bicycles: 2, minimarket: 2, gelateria: 2 },
  sports: { sports: 5, bar: 4, burgers: 3, gym: 3, bicycles: 2, gelateria: 2 },
  cemetery: { florist: 6, cafe: 2, bakery: 2, antiques: 2, post: 1 },
  walled: { trattoria: 5, antiques: 4, bakery: 4, bar: 4, books: 2, jeweller: 2, sweets: 2, hotel: 2 },
  alpine: { sports: 4, bakery: 4, butcher: 3, bar: 4, hotel: 3, hardware: 2, trattoria: 2 },
  yule: { toys: 6, sweets: 5, bakery: 4, cafe: 3, florist: 1, clothes: 2 },
};

/** Streets that are known for one thing. */
const THEMES: readonly Mix[] = [
  { trattoria: 4, pizzeria: 4, sushi: 3, noodles: 3, tacos: 3, kebab: 3, burgers: 3, bar: 3, gelateria: 2, cafe: 3 },
  { clothes: 6, shoes: 5, jeweller: 3, tailor: 2, sports: 2, optician: 1, cafe: 1 },
  { books: 5, antiques: 5, music: 3, toys: 2, cafe: 2, sweets: 1 },
  { furniture: 4, hardware: 3, electronics: 4, bicycles: 3, pets: 2, cafe: 1 },
];
/** Share of the streets of the centre and the old town that have a theme. */
const THEMED = 0.3;

function draw(mix: Mix, luck: number, but: number): number {
  const all = Object.entries(mix) as [TradeKey, number][];
  let sum = 0;
  for (const [key, n] of all) if (NUMBER[key] !== but) sum += n;
  let roll = luck * sum;
  for (const [key, n] of all) {
    if (NUMBER[key] === but) continue;
    roll -= n;
    if (roll < 0) return NUMBER[key];
  }
  return NUMBER[all[0]![0]];
}

/**
 * How likely a ground floor is to hold a business. `main` is for the streets that everybody
 * passes through, with the high street of a town and of every village among them.
 */
export function chance(area: Area, main: boolean): number {
  switch (area) {
    case 'downtown':
      return main ? 1 : 0.9;
    case 'oldtown':
      return main ? 0.97 : 0.62;
    case 'village':
    case 'fishing':
    case 'suburbs':
    case 'walled':
    case 'alpine':
    case 'yule':
      return 1;
    default:
      return MIXES[area] ? 0.8 : 0;
  }
}

/** Which business is at this place of a street, other than the one next door. */
export function choose(seed: number, area: Area, street: number, x: number, z: number, but: number): Pick<Front, 'trade' | 'name'> {
  const at = [Math.round(x * 4), Math.round(z * 4)] as const;
  const mix = MIXES[area] ?? DAILY;
  const themed = (area === 'downtown' || area === 'oldtown') && hash01(seed, street % 4294967296, Math.floor(street / 4294967296), 770) < THEMED;
  const from = themed && hash01(seed, ...at, 771) < 0.75 ? THEMES[hash(seed, street % 4294967296, Math.floor(street / 4294967296), 772) % THEMES.length]! : mix;
  return { trade: draw(from, hash01(seed, ...at, 773), but), name: hash(seed, ...at, 774) % NAMES };
}
