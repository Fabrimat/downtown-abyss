/**
 * The museum of everything that was eaten: which kinds there are, in which room each of them
 * stands, and how many went down. docs/museum.md says how to add something.
 */
import type { Save } from './save';
import type { Shelf } from './shelf';
import { ARCHETYPES, type ArchKey } from './sim/archetypes';

export const ROOMS = ['people', 'animals', 'wild', 'farm', 'street', 'food', 'shops', 'vehicles', 'lorries', 'rail', 'port', 'beach', 'homes', 'city', 'office'] as const;
export type Room = (typeof ROOMS)[number];

/** Where to look for something that is still missing. The words are in the museum section of src/lang. */
export const HINTS = [
  'streets', 'gardens', 'oldtown', 'downtown', 'park', 'industry', 'village', 'farm', 'forest', 'meadow', 'mountain',
  'camp', 'shore', 'port', 'fishing', 'marina', 'beach', 'beach_summer', 'beach_cold', 'sea', 'deep', 'lake', 'river',
  'rails', 'crossing', 'station', 'passenger', 'goods', 'works', 'gravy', 'steam', 'hands', 'snack', 'phones', 'party', 'summer', 'mild', 'autumn', 'winter',
  'charging', 'snow', 'food', 'dish', 'errands', 'petrol', 'market', 'beach_road', 'country', 'tram', 'stamp_1', 'crawler', 'stamp_3', 'stamp_5', 'tender', 'emergency', 'worried',
] as const;
export type Hint = (typeof HINTS)[number];

type Place = readonly [room: Room, hint: Hint, rare?: 'rare'];

/**
 * Every archetype there is. The compiler asks for a line as soon as there is a new one. Null is for
 * what no city has, not yet or not any more: nobody can find it, so nobody misses it. It is also for
 * what is only another state of something else, see SAME.
 */
const PLACES = {
  // Street clutter
  can: ['street', 'streets'],
  boxes: ['street', 'streets'],
  bag: ['street', 'streets'],
  cone: ['street', 'streets'],
  hydrant: ['street', 'streets'],
  bin: ['street', 'streets'],
  postbox: ['street', 'streets'],
  bench: ['street', 'park'],
  lamp: ['street', 'streets'],
  signal: ['street', 'streets'],
  sign: ['street', 'streets'],
  bike: ['vehicles', 'oldtown'],
  planter: ['street', 'downtown'],
  table: ['food', 'oldtown'],
  stall: ['shops', 'station'],
  kiosk: ['shops', 'downtown'],
  busstop: ['street', 'streets'],
  stopsign: ['street', 'streets'],
  barrel: ['street', 'industry'],
  pallet: ['street', 'industry'],
  crate: ['street', 'industry'],
  fence: null,
  railing: ['street', 'river'],
  trampoline: ['homes', 'gardens'],
  swing: ['homes', 'gardens'],
  statue: ['street', 'oldtown'],
  fountain: ['street', 'oldtown'],
  billboard: ['street', 'industry'],
  container: ['port', 'port'],
  containers: ['port', 'port'],
  haystack: ['farm', 'farm'],
  scarecrow: ['farm', 'farm'],
  trough: ['farm', 'farm'],
  sprinkler: ['farm', 'farm'],
  churn: ['farm', 'farm'],
  beehive: ['farm', 'farm'],
  tent: ['wild', 'camp'],
  campfire: ['wild', 'camp'],
  backpack: ['wild', 'camp'],
  washline: ['wild', 'camp'],
  phone: ['street', 'phones'],
  cup: ['street', 'hands'],
  paper: ['street', 'hands'],
  tool: ['street', 'hands'],
  shopping: ['shops', 'hands'],
  parcel: ['shops', 'hands'],
  suitcase: ['street', 'hands'],
  pizzaslice: ['food', 'snack'],
  pizzabox: ['food', 'snack'],
  hamburger: ['food', 'snack'],
  hotdog: ['food', 'snack'],
  chips: ['food', 'snack'],
  kebab: ['food', 'snack'],
  sandwich: ['food', 'snack'],
  ringdoughnut: ['food', 'snack'],
  croissant: ['food', 'snack'],
  apple: ['food', 'snack'],
  noodles: ['food', 'snack'],
  popcorn: ['food', 'snack'],
  drink: ['food', 'snack'],
  gate: ['rail', 'crossing'],
  buffers: ['rail', 'station'],
  // People
  person: ['people', 'streets'],
  jogger: ['people', 'park'],
  gazer: ['people', 'phones'],
  worker: ['people', 'downtown'],
  reveller: ['people', 'party', 'rare'],
  farmer: ['people', 'farm'],
  // Animals
  cow: ['animals', 'farm'],
  sheep: ['animals', 'farm'],
  pig: ['animals', 'farm'],
  hen: ['animals', 'farm'],
  horse: ['animals', 'farm'],
  // Nature
  bush: ['wild', 'park'],
  flowers: ['wild', 'gardens'],
  bloom: ['wild', 'meadow'],
  tree: ['wild', 'park'],
  pine: ['wild', 'forest'],
  poplar: ['wild', 'village'],
  bigtree: ['wild', 'forest'],
  rock: ['wild', 'mountain'],
  hedge: ['homes', 'gardens'],
  crag: ['wild', 'mountain'],
  wheat: ['farm', 'farm'],
  corn: ['farm', 'farm'],
  cabbage: ['farm', 'farm'],
  pumpkin: ['farm', 'farm'],
  sunflower: ['farm', 'farm'],
  vine: ['farm', 'farm'],
  appletree: ['farm', 'farm'],
  bale: ['farm', 'farm'],
  log: ['wild', 'mountain'],
  picnic: ['food', 'mild'],
  icecart: ['food', 'summer'],
  leafpile: ['wild', 'autumn'],
  snowman: ['wild', 'winter'],
  // Vehicles
  car: ['vehicles', 'streets'],
  sedan: ['vehicles', 'streets'],
  taxi: ['vehicles', 'station'],
  van: ['lorries', 'streets'],
  truck: ['lorries', 'industry'],
  bus: ['vehicles', 'streets'],
  foodtruck: ['lorries', 'downtown'],
  tractor: ['lorries', 'farm'],
  harvester: ['lorries', 'farm'],
  trailer: ['lorries', 'farm'],
  boat: ['port', 'lake'],
  barge: ['port', 'river', 'rare'],
  // On the water
  buoy: ['port', 'sea'],
  post: ['port', 'fishing'],
  jetty: ['port', 'fishing'],
  gull: ['animals', 'shore'],
  swan: ['animals', 'lake'],
  lilies: ['wild', 'lake'],
  shoal: ['animals', 'sea'],
  dolphin: ['animals', 'deep', 'rare'],
  whale: ['animals', 'deep', 'rare'],
  rowboat: ['port', 'lake'],
  pedalo: ['port', 'lake'],
  sailboat: ['port', 'sea'],
  tug: ['port', 'port'],
  trawler: ['port', 'sea'],
  ferry: ['port', 'sea'],
  freighter: ['port', 'sea', 'rare'],
  // The port
  gantry: ['port', 'port', 'rare'],
  stacker: ['lorries', 'port', 'rare'],
  mole: ['port', 'port'],
  lighthouse: ['port', 'port', 'rare'],
  beacon: ['port', 'port', 'rare'],
  ferryhall: ['port', 'port', 'rare'],
  linkspan: ['port', 'port', 'rare'],
  harbourmaster: ['port', 'port', 'rare'],
  bollard: ['port', 'port'],
  fishhall: ['port', 'fishing', 'rare'],
  icehouse: ['port', 'fishing', 'rare'],
  smokehouse: ['port', 'fishing', 'rare'],
  fishhut: ['port', 'fishing'],
  stilthouse: ['homes', 'fishing'],
  netrack: ['port', 'fishing'],
  nets: ['port', 'fishing'],
  pots: ['port', 'fishing'],
  fishbox: ['port', 'fishing'],
  cradle: ['port', 'fishing'],
  pontoon: ['port', 'marina'],
  yacht: ['port', 'marina'],
  boatlift: ['port', 'marina', 'rare'],
  // The beach
  parasol: ['beach', 'beach_summer'],
  towel: ['beach', 'beach_summer'],
  deckchair: ['beach', 'beach_summer'],
  beachhut: ['beach', 'beach'],
  lifeguard: ['beach', 'beach', 'rare'],
  beachbar: ['beach', 'beach', 'rare'],
  sandcastle: ['beach', 'beach_summer'],
  volleynet: ['beach', 'beach', 'rare'],
  surfboards: ['beach', 'beach', 'rare'],
  beachball: ['beach', 'beach_summer'],
  driftwood: ['beach', 'beach_cold'],
  // Rail
  loco: ['rail', 'rails'],
  carriage: ['rail', 'passenger'],
  gravy: ['rail', 'gravy', 'rare'],
  flatcar: ['rail', 'goods'],
  platform: ['rail', 'station'],
  express: ['rail', 'passenger'],
  expresscar: ['rail', 'passenger'],
  railcar: ['rail', 'passenger'],
  railcoach: ['rail', 'passenger'],
  steamer: ['rail', 'steam', 'rare'],
  oldcoach: ['rail', 'steam', 'rare'],
  boxcar: ['rail', 'goods'],
  tankcar: ['rail', 'goods'],
  hopper: ['rail', 'goods'],
  shunter: ['rail', 'works', 'rare'],
  railcrane: ['rail', 'works', 'rare'],
  points: ['rail', 'rails'],
  railsignal: ['rail', 'rails'],
  oldtram: ['rail', 'tram'],
  tramcab: ['rail', 'tram'],
  tramcar: ['rail', 'tram'],
  worktram: ['rail', 'tram', 'rare'],
  trammast: ['rail', 'tram'],
  tramwire: ['rail', 'tram'],
  wirehang: null,
  wireflat: null,
  tramsign: ['rail', 'tram'],
  tramlight: null,
  stairs: ['rail', 'station'],
  station: ['rail', 'station'],
  terminus: ['rail', 'station', 'rare'],
  portal: null,
  // Buildings
  shed: ['homes', 'gardens'],
  coop: ['farm', 'farm'],
  barn: ['farm', 'farm'],
  greenhouse: ['farm', 'farm'],
  windmill: ['farm', 'farm', 'rare'],
  cabin: ['homes', 'mountain', 'rare'],
  house: ['homes', 'gardens'],
  villa: ['homes', 'gardens'],
  rowhouse: ['homes', 'oldtown'],
  cornershop: ['shops', 'streets'],
  church: ['city', 'village'],
  gazebo: ['city', 'park', 'rare'],
  warehouse: ['city', 'industry'],
  factory: ['city', 'industry'],
  chimney: ['city', 'industry'],
  tank: ['city', 'industry'],
  silo: ['farm', 'farm'],
  crane: ['port', 'port', 'rare'],
  office: ['city', 'downtown'],
  tower: ['city', 'downtown'],
  spire: ['city', 'downtown'],
  slab: ['homes', 'downtown'],
  // More on the road, see fleet.ts
  mini: ['vehicles', 'oldtown'],
  estate: ['vehicles', 'streets'],
  suv: ['vehicles', 'mountain'],
  sports: ['vehicles', 'downtown'],
  cabrio: ['vehicles', 'beach_road'],
  classic: ['vehicles', 'oldtown'],
  pickup: ['vehicles', 'farm'],
  electric: ['vehicles', 'downtown'],
  caravan: ['vehicles', 'camp'],
  tourer: ['vehicles', 'beach_road'],
  minibus: ['vehicles', 'beach_road'],
  coach: ['vehicles', 'oldtown'],
  schoolbus: ['vehicles', 'gardens'],
  cycle: ['vehicles', 'streets'],
  familybike: ['vehicles', 'streets'],
  cargobike: ['vehicles', 'streets'],
  racer: ['vehicles', 'country'],
  scooter: ['vehicles', 'oldtown'],
  motorbike: ['vehicles', 'streets'],
  cruiser: ['vehicles', 'country'],
  delivery: ['vehicles', 'food'],
  postvan: ['lorries', 'village'],
  icevan: ['lorries', 'summer', 'rare'],
  mover: ['lorries', 'gardens'],
  tipper: ['lorries', 'industry'],
  tanker: ['lorries', 'industry'],
  transporter: ['lorries', 'industry'],
  refuse: ['lorries', 'gardens'],
  sweeper: ['lorries', 'oldtown'],
  plough: ['lorries', 'snow'],
  towtruck: ['lorries', 'industry', 'rare'],
  charger: ['street', 'charging'],
  // Places to eat, and what they put on a plate or on the roof
  pizzeria: ['food', 'food'],
  bakery: ['food', 'village'],
  cafe: ['food', 'food'],
  gelateria: ['food', 'food'],
  burgerbar: ['food', 'food'],
  kebabhouse: ['food', 'food'],
  sushibar: ['food', 'food'],
  noodlebar: ['food', 'food'],
  taqueria: ['food', 'food'],
  trattoria: ['food', 'food'],
  fishgrill: ['food', 'fishing', 'rare'],
  brewery: ['food', 'food', 'rare'],
  inn: ['food', 'village'],
  farmshop: ['food', 'village', 'rare'],
  diner: ['food', 'industry', 'rare'],
  beertable: ['food', 'food'],
  menuboard: ['food', 'food'],
  garland: ['food', 'food'],
  pizza: ['food', 'dish'],
  doughnut: ['food', 'dish'],
  burger: ['food', 'dish'],
  gelato: ['food', 'dish'],
  taco: ['food', 'dish'],
  maki: ['food', 'dish'],
  loaf: ['food', 'dish'],
  burgersign: ['food', 'food', 'rare'],
  conesign: ['food', 'food', 'rare'],
  doughnutsign: ['food', 'industry', 'rare'],
  pizzasign: ['food', 'food', 'rare'],
  icekiosk: ['food', 'downtown'],
  chestnuts: ['food', 'winter', 'rare'],
  // Shops with a building of their own, and what stands around them
  supermarket: ['shops', 'errands', 'rare'],
  mall: ['shops', 'errands', 'rare'],
  cinema: ['city', 'oldtown', 'rare'],
  fuelroof: ['shops', 'petrol'],
  fuelshop: ['shops', 'petrol'],
  pump: ['shops', 'petrol'],
  priceboard: ['shops', 'petrol'],
  trolley: ['shops', 'errands'],
  pylon: ['shops', 'errands'],
  flowerkiosk: ['shops', 'downtown'],
  marketstall: ['shops', 'market'],
  xmasstall: ['shops', 'winter'],
  // The Department of Subsidence, and those who come for a reason
  mixer: ['office', 'stamp_1'],
  lid: ['office', 'stamp_3'],
  chopper: ['office', 'stamp_3'],
  carrier: ['office', 'stamp_5', 'rare'],
  crawler: ['office', 'crawler'],
  stake: ['office', 'crawler'],
  tender: ['office', 'tender', 'rare'],
  ambulance: ['vehicles', 'emergency'],
  police: ['vehicles', 'worried'],
  engine: ['lorries', 'emergency'],
} as const satisfies Record<ArchKey, Place | null>;

/** What is only another state of something else, and counts as that. A tram wire hangs, or lies there. */
export const SAME: Partial<Record<ArchKey, PieceKey>> = { wirehang: 'tramwire', wireflat: 'tramwire' };

/** Whatever can still be found somewhere. */
export type PieceKey = { [K in ArchKey]: (typeof PLACES)[K] extends null ? never : K }[ArchKey];

export interface Piece {
  key: PieceKey;
  room: Room;
  hint: Hint;
  rare: boolean;
}

/** Everything that can be found, from small to large. */
export const PIECES: readonly Piece[] = [...ARCHETYPES]
  .sort((a, b) => a.need - b.need)
  .flatMap(({ key }) => {
    const place: Place | null = PLACES[key];
    return place ? [{ key: key as PieceKey, room: place[0], hint: place[1], rare: place[2] === 'rare' }] : [];
  });

/** What is known about one kind. */
export interface Memory {
  /** How many went down. */
  n: number;
  /** The day of the first one, written as 2026-01-31, and its city. Empty if nobody has written it down. */
  day: string;
  city: string;
  /** Nobody has looked at it yet. */
  fresh: boolean;
}

export interface Museum {
  /** The day it opened on this device. */
  opened: string;
  /** Runs were played before that, and nobody counted kinds then. */
  late: boolean;
  /** Also holds kinds that this version does not know: a newer one may have been here. */
  kinds: Record<string, Memory>;
}

export const MUSEUM_KEY = 'downtown-abyss museum';
/** More kinds than there will ever be. */
const MOST = 3000;

/** The day where the player is. */
export function today(now = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function swallow(m: Museum, what: ArchKey, city: string, day = today()): void {
  const key = SAME[what] ?? what;
  const known = m.kinds[key];
  if (known) known.n++;
  else m.kinds[key] = { n: 1, day, city, fresh: true };
}

export const has = (m: Museum, p: Piece): boolean => Object.hasOwn(m.kinds, p.key);
export const found = (m: Museum, of: readonly Piece[] = PIECES): number => of.filter((p) => has(m, p)).length;

/** What the permits prove about the time before the museum: at least this many of these kinds. */
function proven({ feats: { n } }: Save): Partial<Record<ArchKey, number>> {
  return {
    freighter: n.ship,
    snowman: n.snowmen,
    gantry: n.cranes,
    lighthouse: n.lighthouse,
    ferry: n.ferry,
    bus: n.bus,
    buffers: n.buffers,
    mixer: n.convoy * 2,
    ambulance: n.trio,
    police: n.trio,
    engine: n.trio,
    lamp: n.lamps,
    tent: n.camp,
  };
}

/** Puts in what the save knows and the museum does not. */
function catchUp(m: Museum, save: Save): Museum {
  for (const [key, n] of Object.entries(proven(save))) if (n > 0 && !Object.hasOwn(m.kinds, key)) m.kinds[key] = { n, day: '', city: '', fresh: false };
  return m;
}

/** An empty one, apart from what an older save can tell. */
export const openMuseum = (save: Save, day = today()): Museum => catchUp({ opened: day, late: save.totals.runs > 0 || save.open !== null, kinds: {} }, save);

/** One short row for each kind: there are hundreds. */
type Row = [n: number, day: string, city: string, fresh: 0 | 1];

export const dump = (m: Museum): object => ({ v: 1, opened: m.opened, late: m.late, kinds: Object.fromEntries(Object.entries(m.kinds).map(([key, k]): [string, Row] => [key, [k.n, k.day, k.city, k.fresh ? 1 : 0]])) });

const dayOf = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');

/** Null if there is nothing to read. Single rows that make no sense are left out. */
export function parseMuseum(v: unknown, save: Save): Museum | null {
  if (typeof v !== 'object' || v === null) return null;
  const { opened, late, kinds } = v as Record<string, unknown>;
  if (typeof kinds !== 'object' || kinds === null || Array.isArray(kinds)) return null;
  const out: Museum = { opened: dayOf(opened) || today(), late: late === true, kinds: {} };
  for (const [key, row] of Object.entries(kinds).slice(0, MOST)) {
    if (!/^[a-z]\w{0,31}$/i.test(key) || !Array.isArray(row)) continue;
    const [n, day, city, fresh] = row as unknown[];
    if (typeof n !== 'number' || !(n >= 1)) continue;
    out.kinds[key] = { n: Math.min(Number.MAX_SAFE_INTEGER, Math.floor(n)), day: dayOf(day), city: typeof city === 'string' ? city.slice(0, 24) : '', fresh: fresh === 1 };
  }
  return catchUp(out, save);
}

export function loadMuseum(shelf: Shelf, save: Save): Museum {
  try {
    return parseMuseum(JSON.parse(shelf.read(MUSEUM_KEY) ?? 'null'), save) ?? openMuseum(save);
  } catch {
    return openMuseum(save);
  }
}

export const storeMuseum = (shelf: Shelf, m: Museum): boolean => shelf.write(MUSEUM_KEY, JSON.stringify(dump(m)));
