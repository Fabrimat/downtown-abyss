/**
 * Catalogue of everything that can exist in the city, without any geometry.
 * Dimensions are in metres: width (x), height (y), depth (z) at scale 1.
 * What people call these things is in src/lang.
 */

export const CATEGORIES = ['street', 'people', 'animals', 'nature', 'vehicles', 'rail', 'buildings', 'civic'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Archetype {
  readonly id: number;
  readonly key: ArchKey;
  readonly cat: Category;
  readonly w: number;
  readonly h: number;
  readonly d: number;
  /** Hole radius needed to swallow it at scale 1. */
  readonly need: number;
  /** Extra worth multiplier. */
  readonly worth: number;
  /** Blocks walking people and prop scattering. */
  readonly solid: boolean;
  /** Stands straight on a slope. Everything else lies flat on the land. */
  readonly upright: boolean;
  /** Rolls downhill once it has come loose. */
  readonly round: boolean;
}

/** Radius needed for a footprint: long things can tip in lengthwise, wide things cannot. */
export function footprintNeed(w: number, d: number): number {
  return Math.max(0.4 * Math.max(w, d), 0.62 * Math.min(w, d));
}

type Row = [cat: Category, w: number, h: number, d: number, opts?: { need?: number; worth?: number; solid?: boolean }];

const S = { solid: true };

const rows = {
  // Street clutter
  can: ['street', 0.3, 0.42, 0.3],
  boxes: ['street', 0.65, 0.5, 0.55],
  bag: ['street', 0.65, 0.6, 0.6],
  cone: ['street', 0.5, 0.75, 0.5],
  hydrant: ['street', 0.55, 0.95, 0.55],
  bin: ['street', 0.7, 1.1, 0.7],
  postbox: ['street', 0.75, 1.5, 0.65],
  bench: ['street', 1.9, 0.9, 0.75],
  lamp: ['street', 0.7, 5.4, 0.7, { need: 0.75 }],
  signal: ['street', 0.7, 4.2, 0.7, { need: 0.7 }],
  sign: ['street', 0.6, 2.4, 0.3],
  bike: ['street', 1.7, 1.05, 0.5],
  planter: ['street', 1.6, 1.0, 0.9],
  table: ['street', 1.7, 2.5, 1.7],
  stall: ['street', 3.0, 2.7, 2.2, S],
  kiosk: ['street', 2.6, 3.0, 2.2, S],
  busstop: ['street', 4.2, 2.6, 1.5],
  stopsign: ['street', 0.7, 3.0, 0.3, { need: 0.6 }],
  barrel: ['street', 0.75, 1.0, 0.75],
  pallet: ['street', 1.3, 1.1, 1.2],
  crate: ['street', 1.2, 1.2, 1.2],
  fence: ['street', 4.0, 1.0, 0.2, { need: 1.0 }],
  railing: ['street', 3.6, 1.05, 0.14, { need: 1.0 }],
  trampoline: ['street', 2.8, 0.9, 2.8],
  swing: ['street', 3.4, 2.4, 1.6],
  statue: ['street', 2.2, 5.2, 2.2, S],
  fountain: ['street', 6.0, 2.6, 6.0, S],
  billboard: ['street', 6.4, 6.6, 1.0, { need: 2.2 }],
  container: ['street', 6.4, 2.6, 2.5, S],
  containers: ['street', 6.4, 5.2, 5.2, S],
  haystack: ['nature', 3.8, 3.1, 3.8, { need: 2.1 }],
  scarecrow: ['street', 1.5, 2.2, 0.5, { need: 0.45 }],
  trough: ['street', 2.4, 0.7, 0.9],
  sprinkler: ['street', 1.1, 1.3, 1.1],
  churn: ['street', 0.45, 0.75, 0.45],
  beehive: ['street', 0.8, 1.2, 0.8, { worth: 1.3 }],
  tent: ['street', 3.0, 1.6, 2.6],
  campfire: ['street', 1.2, 0.8, 1.2],
  backpack: ['street', 0.5, 0.75, 0.45],
  washline: ['street', 4.2, 1.9, 0.5, { need: 0.8 }],
  // What people drop when they run or fall. The renderer knows which phone or bag it is.
  phone: ['street', 0.2, 0.06, 0.3],
  cup: ['street', 0.2, 0.16, 0.24],
  paper: ['street', 0.32, 0.08, 0.4],
  tool: ['street', 0.18, 0.1, 0.6],
  shopping: ['street', 0.42, 0.24, 0.44],
  parcel: ['street', 0.38, 0.3, 0.34],
  suitcase: ['street', 0.42, 0.26, 0.7],
  gate: ['rail', 0.7, 2.6, 0.7],
  buffers: ['rail', 2.9, 1.7, 1.6, S],
  // People
  person: ['people', 0.55, 1.75, 0.5],
  jogger: ['people', 0.55, 1.8, 0.55],
  // Eyes on the phone, not on the road.
  gazer: ['people', 0.55, 1.78, 0.55],
  worker: ['people', 0.6, 1.8, 0.5],
  reveller: ['people', 0.6, 2.5, 0.6],
  farmer: ['people', 0.6, 1.85, 0.5],
  // Animals
  cow: ['animals', 0.95, 1.6, 2.4],
  sheep: ['animals', 0.8, 1.05, 1.4],
  pig: ['animals', 0.7, 0.9, 1.45],
  hen: ['animals', 0.35, 0.55, 0.5],
  horse: ['animals', 0.8, 2.1, 2.5],
  // Nature
  bush: ['nature', 1.3, 1.0, 1.3],
  flowers: ['nature', 1.6, 0.5, 1.0],
  bloom: ['nature', 0.9, 0.5, 0.9],
  tree: ['nature', 2.3, 5.2, 2.3, { need: 1.25 }],
  pine: ['nature', 2.3, 7.0, 2.3, { need: 1.35 }],
  poplar: ['nature', 1.8, 8.0, 1.8, { need: 1.3 }],
  bigtree: ['nature', 4.6, 8.6, 4.6, { need: 2.4 }],
  rock: ['nature', 1.8, 1.2, 1.5],
  hedge: ['nature', 4.0, 1.2, 0.8, { need: 1.15 }],
  crag: ['nature', 6.0, 5.0, 5.2, S],
  wheat: ['nature', 3.8, 1.1, 3.4, { need: 0.8 }],
  corn: ['nature', 3.6, 2.3, 3.0, { need: 0.95 }],
  cabbage: ['nature', 2.0, 0.45, 0.7],
  pumpkin: ['nature', 0.8, 0.65, 0.8],
  sunflower: ['nature', 2.8, 2.0, 1.4, { need: 0.7 }],
  vine: ['nature', 4.0, 1.8, 0.9, { need: 0.95 }],
  appletree: ['nature', 3.2, 3.8, 3.2, { need: 1.25 }],
  bale: ['nature', 1.5, 1.4, 1.3],
  log: ['nature', 3.6, 0.7, 0.7, { need: 1.1 }],
  // One for each season
  picnic: ['street', 2.4, 0.6, 2.0, { need: 0.85, worth: 1.6 }],
  icecart: ['street', 2.0, 2.6, 1.3, { worth: 1.6 }],
  leafpile: ['nature', 2.4, 0.9, 2.2, { need: 0.8, worth: 1.6 }],
  snowman: ['street', 1.3, 2.2, 1.2, { need: 0.75, worth: 1.6 }],
  // Vehicles
  car: ['vehicles', 1.85, 1.5, 4.0],
  sedan: ['vehicles', 1.9, 1.45, 4.6],
  taxi: ['vehicles', 1.9, 1.7, 4.6],
  van: ['vehicles', 2.1, 2.4, 5.2],
  truck: ['vehicles', 2.5, 3.2, 7.4],
  bus: ['vehicles', 2.6, 3.1, 9.6],
  foodtruck: ['vehicles', 2.4, 3.0, 5.4, { worth: 1.4 }],
  // On two wheels, or three. Whoever rides them is a person of their own.
  cycle: ['vehicles', 0.62, 1.05, 1.8],
  familybike: ['vehicles', 0.62, 1.25, 1.9, { worth: 1.1 }],
  cargobike: ['vehicles', 0.9, 1.05, 2.3, { worth: 1.3 }],
  racer: ['vehicles', 0.46, 1.0, 1.7, { worth: 1.3 }],
  scooter: ['vehicles', 0.74, 1.25, 1.9, { worth: 1.1 }],
  motorbike: ['vehicles', 0.78, 1.15, 2.1, { worth: 1.3 }],
  cruiser: ['vehicles', 0.88, 1.15, 2.4, { worth: 1.5 }],
  tractor: ['vehicles', 2.1, 2.9, 3.9],
  harvester: ['vehicles', 5.2, 3.7, 6.6, { need: 2.7, worth: 1.3 }],
  trailer: ['vehicles', 2.3, 1.9, 4.8],
  boat: ['vehicles', 2.4, 2.6, 6.4],
  barge: ['vehicles', 5.0, 4.6, 16.0],
  // On the water
  buoy: ['street', 1.1, 2.0, 1.1],
  post: ['street', 0.5, 1.5, 0.5],
  jetty: ['street', 2.4, 0.9, 12.0, S],
  gull: ['nature', 2.0, 0.6, 0.95, { need: 0.42 }],
  swan: ['nature', 1.1, 1.3, 1.5, { need: 0.6 }],
  lilies: ['nature', 2.4, 0.3, 2.2],
  shoal: ['nature', 2.4, 0.4, 2.4, { need: 0.9 }],
  dolphin: ['nature', 0.9, 1.0, 2.6],
  whale: ['nature', 4.4, 3.2, 14.0, { worth: 2 }],
  rowboat: ['vehicles', 1.7, 1.6, 3.8],
  pedalo: ['vehicles', 1.8, 2.2, 3.0],
  sailboat: ['vehicles', 2.2, 8.4, 6.6],
  tug: ['vehicles', 3.6, 5.2, 8.6],
  trawler: ['vehicles', 3.2, 5.6, 9.4],
  ferry: ['vehicles', 6.8, 7.6, 21.0],
  freighter: ['vehicles', 7.6, 11.0, 28.0],
  // The port
  gantry: ['buildings', 11.0, 23.0, 22.0, S],
  stacker: ['vehicles', 3.2, 4.4, 7.6],
  mole: ['street', 9.0, 3.4, 12.4, { need: 5.4, solid: true }],
  lighthouse: ['buildings', 5.6, 19.0, 5.6, S],
  beacon: ['street', 1.6, 5.4, 1.6, { need: 1.2 }],
  ferryhall: ['buildings', 22.0, 8.5, 11.0, S],
  linkspan: ['street', 7.0, 4.6, 9.0, S],
  harbourmaster: ['buildings', 9.0, 13.0, 8.0, S],
  bollard: ['street', 0.6, 0.7, 0.6],
  // Where the fish comes ashore
  fishhall: ['buildings', 18.0, 7.0, 10.0, S],
  icehouse: ['buildings', 5.4, 9.5, 5.4, S],
  smokehouse: ['buildings', 4.4, 6.6, 4.4, S],
  fishhut: ['buildings', 5.6, 5.4, 6.6, S],
  stilthouse: ['buildings', 6.6, 7.6, 8.6, S],
  netrack: ['street', 5.0, 2.3, 0.9, { need: 1.0 }],
  nets: ['street', 1.8, 0.8, 1.6],
  pots: ['street', 1.7, 1.2, 1.2],
  fishbox: ['street', 1.3, 1.0, 0.9, { worth: 1.5 }],
  cradle: ['vehicles', 2.8, 3.8, 6.8],
  // The marina
  pontoon: ['street', 2.2, 0.9, 12.0, S],
  yacht: ['vehicles', 3.3, 13.5, 11.0],
  boatlift: ['street', 6.4, 7.2, 7.4, S],
  // The beach
  parasol: ['street', 2.6, 2.6, 2.6, { need: 0.8 }],
  towel: ['street', 1.0, 0.12, 2.0, { need: 0.6 }],
  deckchair: ['street', 0.9, 1.0, 1.5],
  beachhut: ['buildings', 2.6, 3.5, 2.8, S],
  lifeguard: ['buildings', 3.0, 5.0, 3.4, S],
  beachbar: ['buildings', 6.4, 4.4, 5.0, S],
  sandcastle: ['street', 1.5, 1.0, 1.5, { worth: 1.5 }],
  volleynet: ['street', 9.0, 2.5, 0.4, { need: 1.6 }],
  surfboards: ['street', 2.0, 2.4, 0.7],
  beachball: ['street', 0.5, 0.5, 0.5],
  driftwood: ['nature', 2.6, 0.7, 0.9],
  // Rail
  loco: ['rail', 2.8, 3.8, 12.0, { worth: 1.3 }],
  carriage: ['rail', 2.8, 3.6, 12.0, { worth: 1.2 }],
  gravy: ['rail', 2.8, 3.7, 12.0, { worth: 3.5 }],
  flatcar: ['rail', 2.7, 1.1, 12.0],
  platform: ['rail', 30.0, 4.2, 3.0, { need: 7.0 }],
  express: ['rail', 2.8, 3.8, 12.0, { worth: 1.8 }],
  expresscar: ['rail', 2.8, 3.7, 12.0, { worth: 1.5 }],
  railcar: ['rail', 2.8, 3.7, 12.0, { worth: 1.2 }],
  railcoach: ['rail', 2.8, 3.8, 12.0, { worth: 1.2 }],
  steamer: ['rail', 2.8, 4.0, 12.0, { worth: 2.2 }],
  oldcoach: ['rail', 2.7, 3.5, 12.0, { worth: 1.6 }],
  boxcar: ['rail', 2.7, 3.7, 12.0, { worth: 1.1 }],
  tankcar: ['rail', 2.6, 3.5, 12.0, { worth: 1.1 }],
  hopper: ['rail', 2.8, 3.3, 12.0, { worth: 1.1 }],
  shunter: ['rail', 2.7, 3.9, 12.0, { worth: 1.3 }],
  railcrane: ['rail', 2.6, 4.2, 12.0, { worth: 1.6 }],
  points: ['rail', 0.9, 1.4, 0.6],
  railsignal: ['rail', 0.7, 5.1, 0.7, { need: 0.75 }],
  oldtram: ['rail', 2.5, 5.2, 9.7, { worth: 1.8 }],
  tramcab: ['rail', 2.7, 3.3, 6.8, { worth: 1.3 }],
  tramcar: ['rail', 2.7, 5.2, 6.4, { worth: 1.2 }],
  worktram: ['rail', 2.5, 5.2, 8.4, { worth: 1.7 }],
  trammast: ['rail', 4.1, 6.3, 0.5, { need: 0.8 }],
  tramwire: ['rail', 0.05, 5.3, 10.0, { need: 0.8 }],
  wirehang: ['rail', 0.3, 5.3, 10.0, { need: 0.8 }],
  wireflat: ['rail', 0.3, 0.1, 10.0, { need: 0.8 }],
  tramsign: ['rail', 0.7, 3.0, 0.3],
  tramlight: ['rail', 0.5, 3.5, 0.5, { need: 0.6 }],
  stairs: ['rail', 3.8, 3.6, 2.1, { need: 1.6 }],
  station: ['buildings', 30.0, 11.0, 9.0, { solid: true, need: 7 }],
  terminus: ['buildings', 46.0, 17.0, 13.0, { solid: true, need: 10.5 }],
  portal: ['rail', 26.0, 7.6, 13.0, S],
  // Buildings
  shed: ['buildings', 3.0, 2.6, 2.6, S],
  coop: ['buildings', 2.4, 2.0, 2.0, S],
  barn: ['buildings', 12.0, 8.4, 10.0, S],
  greenhouse: ['buildings', 7.0, 3.4, 9.0, S],
  windmill: ['buildings', 6.0, 13.6, 6.0, S],
  cabin: ['buildings', 7.4, 5.2, 6.4, S],
  house: ['buildings', 9.0, 7.0, 8.0, S],
  villa: ['buildings', 11.0, 7.6, 9.0, S],
  rowhouse: ['buildings', 8.0, 11.0, 9.0, S],
  cornershop: ['buildings', 9.0, 8.0, 9.0, S],
  church: ['buildings', 10.0, 20.0, 18.0, S],
  gazebo: ['buildings', 5.4, 4.8, 5.4, S],
  warehouse: ['buildings', 16.0, 7.5, 12.0, S],
  factory: ['buildings', 17.0, 9.0, 14.0, S],
  chimney: ['buildings', 3.4, 20.0, 3.4, { need: 3.0, solid: true }],
  tank: ['buildings', 7.4, 7.0, 7.4, S],
  silo: ['buildings', 4.2, 11.0, 4.2, S],
  crane: ['buildings', 8.0, 19.0, 9.0, S],
  office: ['buildings', 15.0, 18.0, 13.0, S],
  tower: ['buildings', 15.0, 34.0, 15.0, S],
  spire: ['buildings', 17.0, 46.0, 17.0, S],
  slab: ['buildings', 19.0, 24.0, 9.0, S],
  // The Department of Subsidence
  mixer: ['civic', 2.5, 3.3, 7.0, { worth: 1.8 }],
  lid: ['civic', 2.0, 0.25, 2.0, { need: 1.15, worth: 2 }],
  chopper: ['civic', 3.0, 3.4, 8.6, { worth: 2.5 }],
  carrier: ['civic', 3.6, 4.4, 12.0, { worth: 4 }],
  crawler: ['civic', 2.3, 2.5, 3.8, { worth: 2 }],
  stake: ['civic', 0.35, 1.7, 0.35, { need: 0.3 }],
  tender: ['civic', 3.4, 4.6, 8.0, { worth: 2 }],
  // Those who come for a reason
  ambulance: ['vehicles', 2.1, 2.7, 5.6, { worth: 1.5 }],
  police: ['vehicles', 1.9, 1.7, 4.6, { worth: 1.5 }],
  engine: ['vehicles', 2.5, 3.3, 7.0, { worth: 1.6 }],
  // Places to eat
  pizzeria: ['buildings', 10.0, 8.0, 9.0, { solid: true, worth: 1.3 }],
  bakery: ['buildings', 9.0, 7.2, 8.4, { solid: true, worth: 1.3 }],
  cafe: ['buildings', 9.0, 6.8, 8.2, { solid: true, worth: 1.3 }],
  gelateria: ['buildings', 8.0, 9.6, 7.6, { solid: true, worth: 1.3 }],
  burgerbar: ['buildings', 10.0, 7.8, 9.0, { solid: true, worth: 1.3 }],
  kebabhouse: ['buildings', 8.0, 9.0, 8.0, { solid: true, worth: 1.3 }],
  sushibar: ['buildings', 10.0, 6.4, 8.2, { solid: true, worth: 1.3 }],
  noodlebar: ['buildings', 9.0, 8.4, 8.0, { solid: true, worth: 1.3 }],
  taqueria: ['buildings', 9.6, 7.2, 8.0, { solid: true, worth: 1.3 }],
  trattoria: ['buildings', 12.0, 10.2, 8.8, { solid: true, worth: 1.3 }],
  fishgrill: ['buildings', 11.0, 8.7, 8.8, { solid: true, worth: 1.3 }],
  brewery: ['buildings', 14.0, 11.6, 10.6, { solid: true, worth: 1.3 }],
  inn: ['buildings', 13.0, 10.6, 10.4, { solid: true, worth: 1.3 }],
  farmshop: ['buildings', 8.0, 6.8, 6.0, { solid: true, worth: 1.3 }],
  diner: ['buildings', 16.0, 8.2, 8.6, { solid: true, worth: 1.3 }],
  beertable: ['street', 2.4, 0.95, 1.8],
  menuboard: ['street', 0.7, 1.05, 0.5],
  delivery: ['vehicles', 0.8, 1.85, 1.9, { worth: 1.4 }],
  garland: ['street', 8.0, 3.8, 0.2, { need: 0.95 }],
  pizza: ['street', 1.1, 0.14, 1.1, { need: 0.4, worth: 2 }],
  doughnut: ['street', 1.0, 0.35, 1.0, { need: 0.4, worth: 2 }],
  burger: ['street', 0.9, 0.62, 0.9, { need: 0.4, worth: 2 }],
  gelato: ['street', 0.5, 1.15, 0.5, { need: 0.4, worth: 2 }],
  taco: ['street', 0.9, 0.55, 0.4, { need: 0.4, worth: 2 }],
  maki: ['street', 0.7, 0.42, 0.7, { need: 0.4, worth: 2 }],
  loaf: ['street', 1.35, 0.5, 0.6, { need: 0.4, worth: 2 }],
  // Shops with a building of their own
  supermarket: ['buildings', 22.0, 10.4, 13.0, S],
  mall: ['buildings', 34.0, 10.9, 18.0, { solid: true, need: 11 }],
  cinema: ['buildings', 16.0, 13.0, 13.0, S],
  fuelroof: ['buildings', 13.0, 8.3, 5.0, { need: 4 }],
  fuelshop: ['buildings', 8.0, 5.0, 5.6, S],
  pump: ['street', 0.9, 1.9, 0.6],
  priceboard: ['street', 1.9, 6.0, 0.5, { need: 0.9 }],
  trolley: ['street', 0.7, 1.05, 1.1],
  icekiosk: ['street', 2.8, 4.4, 2.4, S],
  flowerkiosk: ['street', 3.0, 3.0, 2.6, S],
  marketstall: ['street', 3.2, 2.8, 2.4, S],
  chestnuts: ['street', 1.8, 2.5, 1.3, { worth: 1.6 }],
  xmasstall: ['street', 2.8, 4.6, 2.2, { solid: true, worth: 1.6 }],
  // Camp sites
  motorhome: ['vehicles', 2.4, 2.95, 6.8, { worth: 1.3 }],
  campervan: ['vehicles', 2.1, 2.35, 5.0, { worth: 1.3 }],
  caravan: ['vehicles', 2.3, 2.4, 5.2, { worth: 1.2 }],
  awning: ['street', 3.3, 2.4, 2.4, { need: 0.95 }],
  powerpost: ['street', 0.35, 1.1, 0.35],
  pitchsign: ['street', 0.5, 0.95, 0.15],
  reception: ['buildings', 7.0, 6.2, 6.0, S],
  washhouse: ['buildings', 9.0, 4.1, 5.8, S],
  campbar: ['street', 5.0, 1.1, 0.4, { need: 1.0 }],
  gasbottle: ['street', 0.42, 0.78, 0.42, { worth: 1.4 }],
  canoe: ['vehicles', 0.95, 0.55, 4.4],
  coolbox: ['street', 0.66, 0.46, 0.44],
  playtower: ['street', 3.6, 3.4, 2.0],
  bigtent: ['street', 3.7, 2.0, 4.7, { need: 1.5 }],
  grill: ['street', 0.7, 0.95, 0.7],
  // Villages: old walls, mountain, and the one where it is always Christmas
  timberhouse: ['buildings', 8.0, 9.8, 9.0, S],
  townwall: ['street', 8.0, 5.2, 1.6, { solid: true, need: 2.6 }],
  walltower: ['buildings', 5.4, 11.6, 5.4, S],
  towngate: ['buildings', 15.0, 12.6, 4.4, { worth: 1.5 }],
  belfry: ['buildings', 7.0, 22.0, 7.0, { solid: true, worth: 1.5 }],
  well: ['street', 2.3, 2.8, 2.2, S],
  pretzelcart: ['street', 2.3, 2.8, 1.5, S],
  pretzel: ['street', 1.1, 0.3, 0.9, { need: 0.4, worth: 2 }],
  chalet: ['buildings', 10.0, 8.2, 9.9, S],
  onionchurch: ['buildings', 7.4, 17.8, 12.6, { solid: true, worth: 1.4 }],
  woodpile: ['street', 3.0, 1.35, 1.05],
  maypole: ['street', 3.0, 13.0, 3.0, { need: 0.9, worth: 1.5 }],
  cheesestand: ['street', 2.7, 3.1, 1.8, S],
  cheesewheel: ['street', 0.45, 1.0, 1.0, { need: 0.45, worth: 2 }],
  gingerhouse: ['buildings', 7.6, 8.5, 7.2, { solid: true, worth: 1.2 }],
  yuletree: ['nature', 9.0, 15.9, 9.0, { solid: true, worth: 1.6 }],
  sleigh: ['vehicles', 1.6, 1.9, 3.6, { worth: 1.5 }],
  giftpile: ['street', 2.2, 1.7, 2.0],
  gift: ['street', 0.8, 0.8, 0.8, { need: 0.4, worth: 2 }],
  candycane: ['street', 0.9, 3.0, 0.3, { need: 0.6 }],
  reindeer: ['animals', 0.8, 2.2, 2.0],
  cocoastand: ['street', 3.2, 4.1, 2.4, S],
  nutcracker: ['street', 1.2, 3.4, 0.9, { worth: 1.3 }],
  // What keeps the city running
  turbinehall: ['buildings', 20.0, 10.0, 11.5, { solid: true, worth: 1.5 }],
  coolingtower: ['buildings', 13.0, 18.0, 13.0, { solid: true, worth: 1.3 }],
  pylon: ['street', 6.6, 18.0, 3.8, { need: 2.2 }],
  transformer: ['street', 3.0, 3.3, 2.4, S],
  windturbine: ['street', 3.0, 27.0, 3.0, { need: 2.4, worth: 1.4 }],
  solarpanel: ['street', 4.0, 1.9, 2.2],
  trashheap: ['street', 6.8, 2.6, 5.8, S],
  compactor: ['vehicles', 2.9, 3.4, 6.0],
  bintruck: ['vehicles', 2.4, 3.2, 7.0],
  towercrane: ['street', 3.0, 22.0, 3.0, { need: 2.6, worth: 1.4 }],
  scaffold: ['street', 6.8, 7.6, 1.4, { need: 2.0 }],
  shellhouse: ['buildings', 11.6, 10.9, 9.6, S],
  excavator: ['vehicles', 2.6, 3.7, 5.5],
  sitehut: ['street', 4.9, 2.8, 2.3, S],
  sandpile: ['street', 3.9, 1.75, 3.9],
  bricks: ['street', 1.3, 1.2, 1.1],
  hospital: ['buildings', 24.0, 14.1, 13.0, { solid: true, worth: 1.3 }],
  policestation: ['buildings', 17.4, 12.0, 11.0, { solid: true, worth: 1.4 }],
  firehouse: ['buildings', 17.6, 14.4, 10.4, { solid: true, worth: 1.4 }],
  school: ['buildings', 23.0, 11.0, 10.8, { solid: true, worth: 1.3 }],
  schoolbus: ['vehicles', 2.4, 2.9, 8.2, { worth: 1.2 }],
  cellblock: ['buildings', 21.4, 9.9, 9.4, { solid: true, worth: 1.4 }],
  prisonwall: ['street', 8.0, 5.4, 0.9, { solid: true, need: 2.4 }],
  watchpost: ['buildings', 3.3, 9.4, 3.4, S],
  prisongate: ['buildings', 7.9, 6.4, 2.6, S],
  grandstand: ['buildings', 18.0, 6.4, 5.6, S],
  goal: ['street', 5.0, 2.2, 1.5, { need: 1.2 }],
  floodlight: ['street', 3.0, 13.3, 1.2, { need: 1.1 }],
  football: ['street', 0.4, 0.42, 0.4, { worth: 2 }],
  scoreboard: ['street', 5.8, 5.1, 0.6, { need: 1.6 }],
  crypt: ['buildings', 4.4, 4.9, 5.2, S],
  grave: ['street', 0.8, 1.0, 1.6],
  ghost: ['street', 0.95, 1.45, 0.8, { need: 0.4, worth: 3 }],
  hangar: ['buildings', 19.2, 8.4, 15.2, S],
  lightplane: ['vehicles', 9.6, 2.9, 7.0, { need: 2.4, worth: 1.6 }],
  controltower: ['buildings', 5.8, 14.6, 5.8, S],
  windsock: ['street', 1.8, 4.95, 0.7, { need: 0.6 }],
  // The dam. Three pieces of wall make one, and the outer two are half in the ground.
  damwall: ['buildings', 19.0, 13.2, 5.0, { solid: true, worth: 1.6 }],
  buttress: ['buildings', 2.4, 9.0, 5.0, { solid: true, worth: 1.3 }],
  winchhouse: ['buildings', 4.4, 5.6, 4.4, { solid: true, worth: 1.4 }],
  powerhouse: ['buildings', 14.0, 7.4, 8.0, { solid: true, worth: 1.4 }],
  sirenmast: ['street', 1.4, 7.0, 1.0, { need: 0.8 }],
  spyglass: ['street', 0.7, 1.6, 0.9, { need: 0.55, worth: 1.5 }],
  steeple: ['buildings', 4.2, 12.0, 4.2, { solid: true, worth: 2 }],
  damblock: ['street', 2.8, 2.2, 2.4, S],
} satisfies Record<string, Row>;

export type ArchKey = keyof typeof rows;

/** Besides people and buildings. */
const UPRIGHT = new Set<ArchKey>(['trammast', 'tramsign', 'tramlight', 'townwall', 'walltower', 'towngate', 'belfry', 'well', 'pretzelcart', 'onionchurch', 'maypole', 'cheesestand', 'yuletree', 'candycane', 'reindeer', 'cocoastand', 'nutcracker', 'pylon', 'transformer', 'windturbine', 'solarpanel', 'towercrane', 'scaffold', 'sitehut', 'prisonwall', 'watchpost', 'prisongate', 'goal', 'floodlight', 'scoreboard', 'crypt', 'grave', 'ghost', 'windsock', 'menuboard', 'garland', 'pump', 'priceboard', 'trolley', 'icekiosk', 'flowerkiosk', 'marketstall', 'chestnuts', 'xmasstall', 'awning', 'powerpost', 'pitchsign', 'playtower', 'hydrant', 'postbox', 'lamp', 'signal', 'sign', 'table', 'stall', 'kiosk', 'busstop', 'stopsign', 'statue', 'fountain', 'billboard', 'gate', 'tree', 'pine', 'poplar', 'bigtree', 'crag', 'portal', 'scarecrow', 'sprinkler', 'beehive', 'corn', 'sunflower', 'vine', 'appletree', 'cow', 'sheep', 'pig', 'hen', 'horse', 'post', 'jetty', 'stake', 'mole', 'beacon', 'linkspan', 'pontoon', 'boatlift', 'parasol', 'volleynet', 'points', 'railsignal', 'sirenmast', 'spyglass']);
const ROUND = new Set<ArchKey>(['can', 'barrel', 'rock', 'log', 'pumpkin', 'bale', 'beachball', 'pizza', 'doughnut', 'gasbottle', 'cheesewheel', 'football']);

/** Everything that belongs on the water. Birds fly up, the rest makes way for nobody. */
export const AFLOAT: ReadonlySet<ArchKey> = new Set<ArchKey>(['boat', 'barge', 'buoy', 'post', 'jetty', 'gull', 'swan', 'lilies', 'shoal', 'dolphin', 'whale', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'tender', 'mole', 'pontoon', 'yacht', 'stilthouse']);
export const BIRDS: ReadonlySet<ArchKey> = new Set<ArchKey>(['gull', 'swan']);
/** Flat enough for a boat to pass over. */
export const FLAT: ReadonlySet<ArchKey> = new Set<ArchKey>(['lilies', 'shoal']);

export const ARCHETYPES: readonly Archetype[] = (Object.entries(rows) as [ArchKey, Row][]).map(([key, r], id) => ({
  id,
  key,
  cat: r[0],
  w: r[1],
  h: r[2],
  d: r[3],
  need: r[4]?.need ?? footprintNeed(r[1], r[3]),
  worth: r[4]?.worth ?? 1,
  solid: r[4]?.solid ?? false,
  upright: r[0] === 'people' || r[0] === 'buildings' || UPRIGHT.has(key),
  round: ROUND.has(key),
}));

export const ARCH = Object.fromEntries(ARCHETYPES.map((a) => [a.key, a])) as Readonly<Record<ArchKey, Archetype>>;

const MILESTONES = ['bin', 'bench', 'tree', 'car', 'van', 'mixer', 'bus', 'carriage', 'house', 'church', 'office', 'tower', 'spire'] as const satisfies readonly ArchKey[];
export type Milestone = (typeof MILESTONES)[number];

/** Milestones shown on the "next bite" gauge, in order of required radius. */
export const MENU: readonly { need: number; key: Milestone }[] = MILESTONES.map((key) => ({ need: ARCH[key].need, key })).sort((a, b) => a.need - b.need);
