/**
 * How each kind of thing appears in the museum: in one of the colours that it has in the city, and
 * for people, who moves how with what in their hands.
 */
import type { ArchKey } from '../sim/archetypes';
import type { Role } from '../sim/folk';
import { tints } from '../sim/tints';
import { Person, loose, type Figure } from './figures';
import type { ClipName } from './gait';
import { DYE, PIECES, STEP, make, type Colour, type Wear } from './tailor';
import { cap, dress, type Mane } from './wardrobe';

const GREEN = 0x5f9e4a;
const YELLOW = 0xf0b63c;
const RED = 0xd9574a;
const TEAL = 0x3f8f86;
const BLUE = 0x2f7fa8;
const CREAM = 0xf2efe6;
const SOIL = 0x9c4f4a;

/**
 * One of the colours that each kind has in the city. Everything else is white there as well and has
 * only the colours of its model, or a run paints it, see sim/tints.ts.
 */
export const PAINT: Partial<Record<ArchKey, number>> = {
  // The terminal
  containership: BLUE,
  boxbay: RED,
  quaycrane: 0xe07f3a,
  yardcrane: BLUE,
  straddle: 0xe07f3a,
  carferry: 0x2f5d8c,
  // Street
  hydrant: 0xd9483b,
  bin: 0x3f7d6e,
  postbox: 0xe0a52e,
  sign: BLUE,
  bike: 0x2f8f9d,
  railing: 0xe9e2d2,
  planter: GREEN,
  busstop: 0xe4574c,
  stopsign: 0xe4574c,
  barrel: 0x9d6b45,
  billboard: YELLOW,
  // Shops
  table: RED,
  stall: RED,
  kiosk: TEAL,
  picnic: RED,
  icecart: 0xf2a7b8,
  cornershop: 0xf0cf8e,
  // The large shopping centre
  fashionshop: RED,
  toyshop: YELLOW,
  soundshop: BLUE,
  gardenshop: TEAL,
  stockroom: RED,
  mallgate: RED,
  mallend: RED,
  saleboard: RED,
  palmpot: GREEN,
  clothesrack: 0x6a4c93,
  // The offices of the Department
  guardhut: YELLOW,
  flagpole: YELLOW,
  // The stadium
  stand: 0xd9483b,
  stadiumwall: 0xd9483b,
  matchboard: YELLOW,
  stadiumgate: 0xd9483b,
  // The zoo
  elephant: 0x9a9da3,
  giraffe: 0xeec06a,
  lion: 0xdfaa58,
  kangaroo: 0xb9764a,
  flamingo: 0xf49aa8,
  parrot: 0xe4483c,
  zoofence: 0xb98556,
  zoosign: 0x3f8f6b,
  zoowall: 0xc07a58,
  zoomural: 0x5fb0a8,
  zooservice: 0x3f8f6b,
  zoogate: 0x3f8f6b,
  padwall: 0x2f6f5a,
  hallwall: 0xd9483b,
  icemachine: 0xd9483b,
  // What a small town is proud of
  woolball: 0xd9484f,
  woolroof: 0x9a5b3c,
  yarn: 0xd9484f,
  cuckoohouse: 0x9a5b3c,
  prideboard: YELLOW,
  // Homes
  trampoline: BLUE,
  swing: 0xe4574c,
  hedge: GREEN,
  shed: 0x4f6d7a,
  cabin: 0xb98a5e,
  house: 0xf4e3c1,
  villa: 0xf2b8a0,
  rowhouse: 0xe8a35c,
  slab: 0xe4d5bd,
  stilthouse: 0x2f6f8f,
  // Fields
  haystack: 0xe3c169,
  bale: 0xe3c169,
  scarecrow: 0x3d5a80,
  trough: 0x8d95a3,
  churn: 0xcfd6da,
  beehive: 0xf4d35e,
  wheat: 0xe6bf52,
  corn: 0x6f9f3f,
  cabbage: 0x9cc46a,
  pumpkin: 0xe88a34,
  sunflower: 0xf4c430,
  vine: GREEN,
  appletree: GREEN,
  coop: SOIL,
  barn: 0xb24a3a,
  windmill: 0xf4efe2,
  silo: 0xd9dde0,
  // Animals
  cow: 0xb9774a,
  sheep: 0xf7f3e8,
  pig: 0xf0b1a6,
  hen: 0xc9743c,
  horse: 0x8a5a3a,
  // Nature
  bush: 0x79b052,
  flowers: 0xf2b8c6,
  bloom: 0xf4d35e,
  tree: GREEN,
  pine: 0x3e7a5a,
  poplar: GREEN,
  bigtree: 0x4b8a55,
  rock: 0xa9a49a,
  crag: 0xa9a49a,
  log: 0xa9744a,
  tent: RED,
  backpack: 0xe98a3c,
  washline: 0xf2b8c6,
  snowman: 0xd9483b,
  lilies: GREEN,
  // Vehicles
  car: 0xc8443c,
  sedan: 0x3a7ca5,
  taxi: 0xf6b820,
  van: 0x4aa38a,
  truck: RED,
  bus: 0xe4574c,
  foodtruck: 0xf4b942,
  tractor: 0xd9483b,
  harvester: 0x3f8f4f,
  trailer: 0x2f7fa8,
  stacker: YELLOW,
  mini: 0x6fae9a,
  estate: 0x3a7ca5,
  suv: 0x5f7f6a,
  sports: 0xd8352c,
  cabrio: 0x9ed0c6,
  classic: 0x2f5a4c,
  pickup: 0xd97f52,
  electric: 0xbfe3dc,
  postvan: 0xe0982e,
  icevan: 0xf2a7b8,
  caravan: 0x3a7ca5,
  tourer: 0xc8443c,
  minibus: 0xd97f52,
  coach: 0x2f5f9a,
  schoolbus: 0xf0a51e,
  mover: 0x3f7fb0,
  tipper: 0xe98a2c,
  tanker: 0xc8443c,
  transporter: 0x3a7ca5,
  refuse: 0x4f9a5a,
  sweeper: 0xe98a2c,
  plough: 0xe87a24,
  towtruck: 0x3a7ca5,
  cycle: 0x3a7ca5,
  familybike: 0xf0b23a,
  cargobike: 0x4aa38a,
  racer: 0xc8443c,
  scooter: 0x6fae9a,
  motorbike: 0xd97f52,
  cruiser: 0x7a2f34,
  delivery: 0xe4574c,
  oldtram: 0x3f6b4f,
  tramcab: 0x2f8f9d,
  tramcar: 0x2f8f9d,
  worktram: 0xf0b23a,
  charger: 0xf4f6f4,
  // Food and shops
  pizzeria: 0xe8a35c,
  bakery: 0xf0cf8e,
  cafe: 0xc9d3b0,
  gelateria: 0xf3e6cf,
  burgerbar: 0xf2c4a4,
  kebabhouse: 0xe9b7a2,
  sushibar: 0xcfe0d2,
  noodlebar: 0xf4d58a,
  taqueria: 0xf6e3c0,
  trattoria: 0xd97b66,
  fishgrill: 0x2f6f8f,
  brewery: 0xf3ece0,
  inn: 0xf3ead3,
  farmshop: 0xd9b48c,
  diner: 0xe8e2d2,
  icekiosk: 0xf2a7b8,
  supermarket: 0x3f8f5a,
  mall: 0xe0862c,
  cinema: 0x8c2f45,
  fuelroof: 0xd9574a,
  fuelshop: 0xd9574a,
  pump: 0xd9574a,
  priceboard: 0xd9574a,
  trolley: 0x3f8f5a,
  pylon: 0x3f8f5a,
  flowerkiosk: 0x8a5aa8,
  marketstall: RED,
  // The port and what floats
  container: RED,
  containers: BLUE,
  boat: BLUE,
  barge: 0x4aa38a,
  buoy: 0xe07f3a,
  rowboat: YELLOW,
  pedalo: 0xf4d35e,
  sailboat: 0xe4574c,
  tug: RED,
  trawler: BLUE,
  ferry: BLUE,
  freighter: RED,
  gantry: 0xe07f3a,
  crane: YELLOW,
  mole: 0xa9a49a,
  lighthouse: 0xd9483b,
  beacon: 0x3f9a5f,
  ferryhall: CREAM,
  harbourmaster: CREAM,
  bollard: 0x3b4148,
  fishhall: 0x7fb6c9,
  icehouse: CREAM,
  smokehouse: SOIL,
  fishhut: 0xb5473c,
  netrack: TEAL,
  nets: 0xe07f3a,
  cradle: YELLOW,
  yacht: CREAM,
  boatlift: BLUE,
  // The beach
  parasol: 0xd9483b,
  towel: 0x2f8f9d,
  deckchair: YELLOW,
  beachhut: 0x2f8f9d,
  lifeguard: 0xd9483b,
  beachbar: TEAL,
  surfboards: 0xf4b942,
  beachball: 0xd9483b,
  // Rail
  loco: 0x2f8f9d,
  carriage: 0x2f8f9d,
  gravy: 0x8a4a2c,
  flatcar: 0x7a3d34,
  buffers: 0xd9483b,
  tramsign: 0x3f6b62,
  tramshelter: 0x3f6b62,
  platform: TEAL,
  station: 0xc8745a,
  stairs: 0xc8745a,
  terminus: 0xd9a86c,
  express: 0x2f8f9d,
  expresscar: 0x2f8f9d,
  crimson: 0xb3202c,
  crimsoncar: 0xb3202c,
  railcar: 0x4aa38a,
  railcoach: 0x4aa38a,
  steamer: 0x3f6b4f,
  oldcoach: 0x7a3d34,
  boxcar: 0xb0553f,
  tankcar: 0x6b7f99,
  hopper: 0x8a6f52,
  shunter: 0xf0b23a,
  railcrane: 0xf0b23a,
  // Large buildings
  church: 0xf3e6cf,
  warehouse: 0xcdb58c,
  factory: 0xb5654a,
  chimney: 0xc77b5a,
  tank: 0xe8e2d2,
  office: 0x5fa3b8,
  tower: 0x3f6f95,
  spire: 0x7fc0b4,
  tender: 0xf2a03a,
  // A camp site
  awning: 0xe98a3c,
  campervan: 0x4aa38a,
  canoe: 0x2f7fa8,
  coolbox: 0xd9574a,
  gasbottle: 0xd9574a,
  motorhome: 0xe98a3c,
  washhouse: 0xf4e3c1,
  bigtent: 0xe98a3c,
  // Villages
  timberhouse: 0xf3ead3,
  chalet: 0xc99a63,
  gingerhouse: 0xb9713a,
  walltower: 0xd9382e,
  towngate: 0xf3ead3,
  belfry: 0xd9382e,
  banner: 0xd9382e,
  stonehouse: 0xd9382e,
  chapel: 0xd9382e,
  roundtower: 0xd9382e,
  keep: 0xd9382e,
  onionchurch: 0x4f8a72,
  cheesestand: 0xf4c95a,
  pretzelcart: 0xd9574a,
  reindeer: 0xa9713f,
  cocoastand: 0xb8402f,
  // What the public pays for, and the dam
  turbinehall: 0xd98f6c,
  trashheap: 0xe6dcc8,
  compactor: 0xf0b23a,
  towercrane: 0xf0b23a,
  excavator: 0xf0a63a,
  sitehut: 0x3a7ca5,
  bricks: 0xc77b5a,
  sandpile: 0xe6cf96,
  policestation: 0xe6ecf2,
  firehouse: 0xd98f6c,
  prisonwall: 0xd6cfbf,
  prisongate: 0xd6cfbf,
  watchpost: 0xd6cfbf,
  cellblock: 0xe6c79c,
  school: 0xd98f6c,
  playtower: 0xe4574c,
  grandstand: 0x2f7fa8,
  grave: 0xc3bfb5,
  crypt: 0xd6d0c2,
  hangar: 0x8fb0c4,
  lightplane: 0xe4574c,
  windsock: 0xf08a2c,
  buttress: 0xc9c5ba,
  powerhouse: 0xe6c79c,
  winchhouse: CREAM,
  // The amusement park
  fairgate: 0xd9483b,
  ticketbooth: YELLOW,
  fairstall: 0xd9483b,
  balloonstand: YELLOW,
  coastercar: 0xd9483b,
  coasterpost: 0x3f8f9d,
  wheelframe: CREAM,
  // The launch site
  launchtower: 0xd9483b,
  launcharm: YELLOW,
  fuelhose: CREAM,
  bunker: 0x3f8f9d,
  rocketcarrier: YELLOW,
  spyglass: 0x3f8f9d,
  // Visitors from far away
  alien: 0xf2b07c,
};

/** The colour of a thing on its pedestal. What a run paints always has a colour of the run: from the list above, or else the first one. */
export function colourOf(key: ArchKey): number {
  const mine = PAINT[key];
  const run = tints(key);
  return run.length > 0 && (mine === undefined || !run.includes(mine)) ? run[0]! : (mine ?? 0xffffff);
}

interface Part {
  role: Role;
  /** Decides the face, the build and the clothes, see wardrobe.ts. */
  seed: number;
  /** Their hair, chosen for the kind and not by the seed. */
  mane: Mane;
  dye: Colour;
  hat?: Wear['hair'];
  load?: Wear['load'];
  walk: ClipName;
  hands?: ClipName;
  item?: Wear['item'];
}

/**
 * Whoever stands for a kind is known by what they do and wear. Their hair is a plain style, so that
 * nobody takes it for the mark of the kind; who they are otherwise differs as much as in the city.
 */
export const PEOPLE: Partial<Record<ArchKey, Part>> = {
  person: { role: 'casual', seed: 13, mane: 'bob', dye: 'black', walk: 'stroll' },
  jogger: { role: 'sport', seed: 7, mane: 'tail', dye: 'coffee', walk: 'jog' },
  gazer: { role: 'casual', seed: 21, mane: 'crop', dye: 'black', load: 'hood', walk: 'stroll', hands: 'text', item: 'phone' },
  worker: { role: 'office', seed: 10, mane: 'crop', dye: 'sand', load: 'tie', walk: 'brisk', hands: 'carry', item: 'briefcase' },
  reveller: { role: 'smart', seed: 32, mane: 'long', dye: 'chestnut', walk: 'dance', hands: 'wave' },
  farmer: { role: 'farmer', seed: 28, mane: 'crop', dye: 'snow', hat: 'straw', walk: 'stand', hands: 'shoulder', item: 'hoe' },
};

/** What people drop, in two of the colours that wardrobe.ts gives to what they carry. */
const THINGS: Partial<Record<ArchKey, readonly [Wear['item'], Colour, Colour]>> = {
  phone: ['phone', 'coral', 'coral'],
  cup: ['coffee', 'sea', 'sea'],
  paper: ['newspaper', 'white', 'white'],
  tool: ['hammer', 'red', 'red'],
  shopping: ['groceries', 'mint', 'coral'],
  parcel: ['parcel', 'camel', 'camel'],
  suitcase: ['suitcase', 'sea', 'mustard'],
  // Food has colours of its own.
  pizzaslice: ['pizza', 'white', 'white'],
  pizzabox: ['pizzabox', 'white', 'white'],
  hamburger: ['hamburger', 'white', 'white'],
  hotdog: ['hotdog', 'white', 'white'],
  chips: ['chips', 'white', 'white'],
  kebab: ['kebab', 'white', 'white'],
  sandwich: ['sandwich', 'white', 'white'],
  ringdoughnut: ['doughnut', 'white', 'white'],
  croissant: ['croissant', 'white', 'white'],
  apple: ['apple', 'white', 'white'],
  noodles: ['noodles', 'white', 'white'],
  popcorn: ['popcorn', 'white', 'white'],
  drink: ['drink', 'white', 'white'],
};

/** A person or a thing from somebody's hand, and the room it takes, with its foot at height 0. */
export interface Sitter {
  figure: Figure;
  lo: readonly [number, number, number];
  hi: readonly [number, number, number];
}

/** Null for everything that has a model. */
export function sitter(key: ArchKey): Sitter | null {
  const who = PEOPLE[key];
  if (who) {
    const look = dress(who.seed, who.role);
    look.mane = who.mane;
    look.dyes[DYE.hair] = who.dye;
    look.load = who.load ?? null;
    cap(look, who.hat ?? null);
    const p = new Person(look);
    p.motion.play(who.walk, who.hands);
    // Far enough for the change to be over.
    p.motion.step(1, 0);
    if (who.item) p.hold(who.item);
    const high = 1.95 * look.size;
    return { figure: p, lo: [-0.42, 0, -0.42], hi: [0.42, high, 0.42] };
  }
  const thing = THINGS[key];
  if (!thing) return null;
  const { data } = make(PIECES.item[thing[0]], false);
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += STEP)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, data[i + k]!);
      hi[k] = Math.max(hi[k]!, data[i + k]!);
    }
  const figure = loose(...thing);
  figure.upright = false;
  return { figure, lo, hi };
}
