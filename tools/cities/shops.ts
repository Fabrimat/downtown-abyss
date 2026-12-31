/** Which business of the game a shop of OpenStreetMap is. Only its kind is read, never its name. */

/** The kinds of the game, in the order of `TRADES` in src/sim/trades.ts. A test holds them together. */
export const KINDS = [
  'pizzeria', 'bakery', 'cafe', 'gelateria', 'burgers', 'kebab', 'noodles', 'sushi', 'tacos', 'trattoria', 'bar', 'fish', 'butcher', 'sweets', 'grocer', 'minimarket',
  'clothes', 'shoes', 'books', 'toys', 'florist', 'hardware', 'bicycles', 'electronics', 'pharmacy', 'optician', 'jeweller', 'pets', 'newsagent', 'antiques', 'music', 'sports', 'furniture',
  'barber', 'laundry', 'post', 'bank', 'hotel', 'gym', 'theatre', 'travel', 'tailor', 'tobacco', 'perfumery', 'household', 'agency', 'shop', 'vacant',
] as const;
export type Kind = (typeof KINDS)[number];

type Tags = Record<string, string>;

const SHOPS: Partial<Record<Kind, readonly string[]>> = {
  bakery: ['bakery', 'pasta'],
  cafe: ['coffee', 'tea'],
  gelateria: ['ice_cream'],
  fish: ['seafood'],
  butcher: ['butcher'],
  sweets: ['pastry', 'confectionery', 'chocolate'],
  grocer: ['greengrocer', 'farm'],
  minimarket: ['supermarket', 'convenience', 'deli', 'cheese', 'frozen_food', 'food', 'wine', 'beverages', 'alcohol', 'general', 'department_store'],
  clothes: ['clothes', 'boutique', 'bag', 'leather', 'fashion_accessories', 'fashion', 'baby_goods'],
  shoes: ['shoes'],
  books: ['books', 'stationery', 'anime', 'office_supplies', 'copyshop'],
  toys: ['toys', 'model', 'games', 'party'],
  florist: ['florist', 'garden_centre'],
  hardware: ['hardware', 'doityourself', 'paint', 'locksmith', 'electrical', 'trade'],
  bicycles: ['bicycle'],
  electronics: ['electronics', 'computer', 'computer;telecommunication;outpost', 'telecommunication', 'mobile_phone', 'video_games', 'photo', 'printer_ink', 'hifi', 'appliance'],
  pharmacy: ['medical_supply'],
  optician: ['optician'],
  jeweller: ['jewelry', 'watches', 'gold', 'gold_buyer'],
  pets: ['pet', 'pet_grooming'],
  newsagent: ['newsagent', 'kiosk'],
  antiques: ['antiques', 'second_hand', 'art', 'frame'],
  music: ['musical_instrument', 'music'],
  sports: ['sports', 'outdoor'],
  furniture: ['furniture', 'bed', 'interior_decoration', 'kitchen', 'lighting'],
  barber: ['hairdresser'],
  laundry: ['laundry', 'dry_cleaning'],
  travel: ['travel_agency'],
  tailor: ['tailor'],
  tobacco: ['tobacco', 'e-cigarette', 'lottery'],
  perfumery: ['perfumery', 'cosmetics', 'chemist', 'beauty', 'herbalist', 'hairdresser_supply', 'massage', 'health_food', 'nutrition_supplements'],
  household: ['houseware', 'variety_store', 'gift', 'curtain', 'fabric', 'carpet', 'craft', 'sewing'],
  agency: ['ticket', 'money_lender', 'estate_agent'],
  vacant: ['vacant'],
};
const OF_SHOP = new Map(Object.entries(SHOPS).flatMap(([kind, tags]) => tags.map((t) => [t, kind as Kind] as const)));

const AMENITIES: Readonly<Record<string, Kind>> = {
  bar: 'bar', pub: 'bar', cafe: 'cafe', ice_cream: 'gelateria', pharmacy: 'pharmacy', bank: 'bank', post_office: 'post', theatre: 'theatre', cinema: 'theatre', driving_school: 'agency', bureau_de_change: 'agency',
  // Whoever is ill should not find a joke there, so they are shops that say nothing more.
  doctors: 'shop', dentist: 'shop', clinic: 'shop', veterinary: 'shop',
};
const CRAFTS: Readonly<Record<string, Kind>> = { jeweller: 'jeweller', watchmaker: 'jeweller', clockmaker: 'jeweller', photographer: 'electronics', tailor: 'tailor', shoemaker: 'shoes' };

/** What a kitchen is known for: the first of these that is among its words. */
const KITCHENS: readonly (readonly [RegExp, Kind])[] = [
  [/sushi|japanese/, 'sushi'], [/chinese|asian|noodle/, 'noodles'], [/kebab/, 'kebab'], [/mexican|taco/, 'tacos'], [/^(burger|chicken)/, 'burgers'], [/^ice_cream/, 'gelateria'], [/^(italian_)?pizza/, 'pizzeria'],
];
/** Those that sell what comes out of the oven or the fryer over a counter. */
const COUNTER = /sicilian|arancino|focaccia|sandwich|regional/;

/** Kinds that have no window to the street in the game: whoever repairs cars, or sells what nobody would call a shop. */
const ELSEWHERE = /^(car|car_repair|car_parts|motorcycle|motorcycle_repair|tyres|caravan|boat|fuel|gas|storage_rental)$/;

/** The words of the map that make it a business, or null when it is none. */
export function tagOf(t: Tags): string | null {
  if (t.shop && t.shop !== 'no') return `shop=${t.shop}`;
  if (t.amenity === 'restaurant' || t.amenity === 'fast_food' || AMENITIES[t.amenity ?? '']) return `amenity=${t.amenity}`;
  if (t.craft) return `craft=${t.craft}`;
  if (t.tourism === 'hotel') return 'tourism=hotel';
  if (t.office) return `office=${t.office}`;
  return t.leisure === 'fitness_centre' ? 'leisure=fitness_centre' : null;
}

/** Its kind in the game, or why it has none. */
export function kindOf(t: Tags): Kind | { why: string } {
  if (t.shop && t.shop !== 'no') {
    if (ELSEWHERE.test(t.shop)) return { why: 'cars and motorcycles have no shop window in the game' };
    return OF_SHOP.get(t.shop) ?? 'shop';
  }
  if (t.amenity === 'restaurant' || t.amenity === 'fast_food') {
    const cuisine = t.cuisine ?? '';
    const known = KITCHENS.find(([words]) => words.test(cuisine))?.[1];
    return known ?? (t.amenity === 'restaurant' ? 'trattoria' : COUNTER.test(cuisine) || !cuisine ? 'bakery' : 'burgers');
  }
  const amenity = AMENITIES[t.amenity ?? ''];
  if (amenity) return amenity;
  if (t.craft) return CRAFTS[t.craft] ?? 'shop';
  if (t.tourism === 'hotel') return 'hotel';
  if (t.office) return /^(government|educational_institution|association|diplomatic|political_party|religion|union)$/.test(t.office) ? { why: 'an office of the state, a school or a club has no shop window' } : 'agency';
  return 'gym';
}
