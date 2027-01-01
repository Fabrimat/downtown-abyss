/**
 * The museum of everything that was eaten: which kinds there are, in which room each of them
 * stands, and how many went down. docs/museum.md says how to add something.
 */
import type { Save } from './save';
import type { Shelf } from './shelf';
import { ARCHETYPES, type ArchKey } from './sim/archetypes';
import { CHRISTMAS_ONLY, FEASTS, FEAST_ONLY } from './sim/calendar';

export const ROOMS = ['people', 'animals', 'wild', 'farm', 'street', 'food', 'shops', 'vehicles', 'lorries', 'rail', 'port', 'beach', 'camp', 'homes', 'villages', 'city', 'public', 'fair', 'launch', 'odd', 'office'] as const;
export type Room = (typeof ROOMS)[number];

/** The kinds of people. */
export const KIN = ['person', 'jogger', 'gazer', 'worker', 'reveller', 'farmer'] as const;
export const kinOf = (key: ArchKey): (typeof KIN)[number] | undefined => KIN.find((k) => k === key);

export type Hall = 'living' | 'town' | 'wheels' | 'water' | 'houses' | 'special';

/** The way in: six large halls, each with a few rooms one below the other, and three things that stand at its door. */
export const HALLS: Readonly<Record<Hall, { rooms: readonly Room[]; door: readonly ArchKey[] }>> = {
  living: { rooms: ['people', 'animals', 'wild', 'farm'], door: ['worker', 'cow', 'tree'] },
  town: { rooms: ['street', 'food', 'shops', 'odd'], door: ['signal', 'pizzeria', 'hydrant'] },
  wheels: { rooms: ['vehicles', 'lorries'], door: ['taxi', 'bus', 'tractor'] },
  water: { rooms: ['rail', 'port', 'beach'], door: ['sailboat', 'steamer', 'lighthouse'] },
  houses: { rooms: ['homes', 'villages', 'city', 'camp'], door: ['tent', 'house', 'church'] },
  special: { rooms: ['public', 'fair', 'launch', 'office'], door: ['rocket', 'ferriswheel', 'chopper'] },
};

/** Where to look for something that is still missing. The words are in the museum section of src/lang. */
export const HINTS = [
  'streets', 'gardens', 'oldtown', 'downtown', 'park', 'industry', 'village', 'farm', 'forest', 'meadow', 'mountain',
  'camp', 'shore', 'port', 'fishing', 'marina', 'beach', 'beach_summer', 'beach_cold', 'sea', 'deep', 'lake', 'river',
  'rails', 'crossing', 'station', 'passenger', 'goods', 'works', 'gravy', 'steam', 'hands', 'snack', 'phones', 'party', 'summer', 'mild', 'autumn', 'winter',
  'charging', 'snow', 'food', 'dish', 'errands', 'petrol', 'market', 'beach_road', 'country', 'tram',
  'walled', 'alpine', 'christmas', 'spill', 'power', 'landfill', 'site', 'hospital', 'precinct', 'firestation', 'prison', 'school', 'sports', 'cemetery', 'crypt', 'airfield',
  'branch', 'headquarters', 'sights', 'gold', 'meteor',
  'dam', 'breach', 'fair', 'launch', 'flight', 'mall', 'stadium', 'sport', 'zoo', 'visit', 'april', 'july', 'longnight',
  'odd_wool', 'odd_thread', 'odd_cuckoo', 'odd_domino', 'odd_board',
  'stamp_1', 'crawler', 'stamp_3', 'stamp_4', 'stamp_5', 'tender', 'emergency', 'worried',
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
  cyclesign: ['street', 'streets'],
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
  tent: ['camp', 'camp'],
  campfire: ['camp', 'camp'],
  backpack: ['camp', 'camp'],
  washline: ['camp', 'camp'],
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
  containership: ['port', 'port', 'rare'],
  boxbay: ['port', 'port', 'rare'],
  quaycrane: ['port', 'port', 'rare'],
  yardcrane: ['port', 'port', 'rare'],
  straddle: ['lorries', 'port', 'rare'],
  carferry: ['port', 'port', 'rare'],
  ferryflap: ['port', 'port', 'rare'],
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
  crimson: ['rail', 'passenger'],
  crimsoncar: ['rail', 'passenger'],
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
  wirepole: ['rail', 'tram'],
  tramwire: ['rail', 'tram'],
  wirehang: null,
  wireflat: null,
  tramsign: ['rail', 'tram'],
  tramshelter: ['rail', 'tram'],
  tramdeck: ['rail', 'tram'],
  straitbus: null,
  straittramcab: null,
  straittrammid: null,
  straittramlink: null,
  straittramshelter: null,
  straittramdeck: null,
  busdeck: null,
  busramp: null,
  buspost: null,
  lanekerb: null,
  solarshelter: null,
  buspole: null,
  rimbin: null,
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
  parksign: ['street', 'streets'],
  flowerkiosk: ['shops', 'downtown'],
  marketstall: ['shops', 'market'],
  xmasstall: ['shops', 'christmas'],
  // The Department of Subsidence, and those who come for a reason
  mixer: ['office', 'stamp_1'],
  lid: ['office', 'stamp_3'],
  chopper: ['office', 'stamp_3'],
  carrier: ['office', 'stamp_5', 'rare'],
  crawler: ['office', 'crawler'],
  stake: ['office', 'crawler'],
  official: ['office', 'stamp_4'],
  riser: ['office', 'stamp_4'],
  trestle: ['office', 'stamp_4'],
  zonepost: ['office', 'stamp_4'],
  balloon: ['office', 'stamp_4', 'rare'],
  tender: ['office', 'tender', 'rare'],
  ambulance: ['vehicles', 'emergency'],
  police: ['vehicles', 'worried'],
  engine: ['lorries', 'emergency'],
  // A camp site
  bigtent: ['camp', 'camp'],
  awning: ['camp', 'camp'],
  campbar: ['camp', 'camp', 'rare'],
  campervan: ['vehicles', 'camp'],
  canoe: ['camp', 'camp'],
  coolbox: ['camp', 'camp'],
  gasbottle: ['camp', 'camp'],
  grill: ['camp', 'camp'],
  motorhome: ['vehicles', 'camp'],
  pitchsign: ['camp', 'camp'],
  powerpost: ['camp', 'camp'],
  reception: ['camp', 'camp', 'rare'],
  washhouse: ['camp', 'camp', 'rare'],
  // Villages with a character of their own
  timberhouse: ['villages', 'walled'],
  townwall: ['villages', 'walled'],
  walltower: ['villages', 'walled', 'rare'],
  towngate: ['villages', 'walled', 'rare'],
  keep: ['villages', 'walled', 'rare'],
  roundtower: ['villages', 'walled', 'rare'],
  chapel: ['villages', 'walled', 'rare'],
  stonehouse: ['villages', 'walled'],
  banner: ['villages', 'walled'],
  belfry: ['villages', 'walled', 'rare'],
  well: ['villages', 'walled'],
  chalet: ['villages', 'alpine'],
  onionchurch: ['villages', 'alpine', 'rare'],
  woodpile: ['villages', 'alpine'],
  maypole: ['villages', 'alpine', 'rare'],
  cheesestand: ['villages', 'alpine', 'rare'],
  cheesewheel: ['villages', 'spill'],
  pretzelcart: ['villages', 'walled'],
  pretzel: ['villages', 'spill'],
  gingerhouse: ['villages', 'christmas'],
  yuletree: ['villages', 'christmas', 'rare'],
  sleigh: ['villages', 'christmas', 'rare'],
  reindeer: ['villages', 'christmas'],
  giftpile: ['villages', 'christmas'],
  gift: ['villages', 'christmas'],
  candycane: ['villages', 'christmas'],
  cocoastand: ['villages', 'christmas', 'rare'],
  nutcracker: ['villages', 'christmas'],
  // What the public pays for
  turbinehall: ['public', 'power', 'rare'],
  reactor: ['public', 'power', 'rare'],
  coolingtower: ['public', 'power', 'rare'],
  powerpylon: ['public', 'power'],
  transformer: ['public', 'power'],
  solarpanel: ['public', 'power'],
  solarrow: ['public', 'power'],
  inverter: ['public', 'power'],
  windturbine: ['public', 'power'],
  trashheap: ['public', 'landfill'],
  compactor: ['public', 'landfill', 'rare'],
  towercrane: ['public', 'site', 'rare'],
  excavator: ['lorries', 'site', 'rare'],
  shellhouse: ['public', 'site', 'rare'],
  scaffold: ['public', 'site'],
  sitehut: ['public', 'site'],
  fence: ['public', 'site'],
  bricks: ['public', 'site'],
  sandpile: ['public', 'site'],
  hospital: ['public', 'hospital', 'rare'],
  policestation: ['public', 'precinct', 'rare'],
  firehouse: ['public', 'firestation', 'rare'],
  prisonwall: ['public', 'prison'],
  prisongate: ['public', 'prison', 'rare'],
  watchpost: ['public', 'prison', 'rare'],
  cellblock: ['public', 'prison', 'rare'],
  visitors: ['public', 'prison', 'rare'],
  weights: ['public', 'prison'],
  school: ['public', 'school', 'rare'],
  playtower: ['public', 'school'],
  goal: ['public', 'sports'],
  football: ['public', 'sports'],
  hoop: ['public', 'sports'],
  basketball: ['public', 'sports'],
  grandstand: ['public', 'sports'],
  floodlight: ['public', 'sports'],
  scoreboard: ['public', 'sports', 'rare'],
  grave: ['public', 'cemetery'],
  crypt: ['public', 'cemetery', 'rare'],
  ghost: ['public', 'crypt', 'rare'],
  controltower: ['public', 'airfield', 'rare'],
  hangar: ['public', 'airfield', 'rare'],
  lightplane: ['public', 'airfield'],
  windsock: ['public', 'airfield'],
  // The dam
  damwall: ['public', 'dam', 'rare'],
  buttress: ['public', 'dam', 'rare'],
  damblock: ['public', 'breach', 'rare'],
  powerhouse: ['public', 'dam', 'rare'],
  winchhouse: ['public', 'dam', 'rare'],
  sirenmast: ['public', 'dam', 'rare'],
  steeple: ['public', 'dam', 'rare'],
  // The amusement park
  fairgate: ['fair', 'fair', 'rare'],
  ticketbooth: ['fair', 'fair', 'rare'],
  fairstall: ['fair', 'fair'],
  balloonstand: ['fair', 'fair'],
  carousel: ['fair', 'fair', 'rare'],
  swingship: ['fair', 'fair', 'rare'],
  droptower: ['fair', 'fair', 'rare'],
  coaster: ['fair', 'fair', 'rare'],
  coastercar: ['fair', 'fair', 'rare'],
  coasterpost: ['fair', 'fair'],
  ferriswheel: ['fair', 'fair', 'rare'],
  loosewheel: null,
  wheelwreck: null,
  wheelframe: ['fair', 'fair', 'rare'],
  fusebox: ['fair', 'fair', 'rare'],
  // The launch site
  rocket: ['launch', 'launch', 'rare'],
  fallenrocket: null,
  stagedrop: null,
  rocketstage: ['launch', 'flight', 'rare'],
  launchtower: ['launch', 'launch', 'rare'],
  launcharm: ['launch', 'launch', 'rare'],
  fuelhose: ['launch', 'launch', 'rare'],
  fueltank: ['launch', 'launch', 'rare'],
  launchbutton: ['launch', 'launch', 'rare'],
  launchboard: ['launch', 'launch', 'rare'],
  bunker: ['launch', 'launch', 'rare'],
  assemblyhall: ['launch', 'launch', 'rare'],
  rocketcarrier: ['launch', 'launch', 'rare'],
  radardish: ['launch', 'launch', 'rare'],
  spyglass: ['launch', 'launch'],
  // The large shopping centre
  fashionshop: ['shops', 'mall', 'rare'],
  toyshop: ['shops', 'mall', 'rare'],
  soundshop: ['shops', 'mall', 'rare'],
  gardenshop: ['shops', 'mall', 'rare'],
  stockroom: ['shops', 'mall', 'rare'],
  mallgate: ['shops', 'mall', 'rare'],
  mallend: ['shops', 'mall', 'rare'],
  glassroof: ['shops', 'mall', 'rare'],
  glasspost: ['shops', 'mall', 'rare'],
  mallfountain: ['shops', 'mall', 'rare'],
  saleboard: ['shops', 'mall', 'rare'],
  escalator: ['shops', 'mall', 'rare'],
  podium: ['shops', 'mall', 'rare'],
  palmpot: ['shops', 'mall', 'rare'],
  clothesrack: ['shops', 'mall', 'rare'],
  // The offices of the Department, and what comes with the rare places and the large events
  motorhall: ['office', 'branch', 'rare'],
  helihangar: ['office', 'branch', 'rare'],
  corkworks: ['office', 'branch', 'rare'],
  bigcork: ['office', 'branch', 'rare'],
  guardhut: ['office', 'branch', 'rare'],
  flagpole: ['office', 'headquarters', 'rare'],
  bigstamp: ['office', 'headquarters', 'rare'],
  hqwing: ['office', 'headquarters', 'rare'],
  hqarchive: ['office', 'headquarters', 'rare'],
  hqtower: ['office', 'headquarters', 'rare'],
  sightsign: ['street', 'sights'],
  goldwagon: ['rail', 'gold', 'rare'],
  meteorite: ['wild', 'meteor', 'rare'],
  meteor: null,
  // Visitors from far away
  ufo: ['office', 'visit', 'rare'],
  alien: ['office', 'visit', 'rare'],
  // The events of the year
  wokdish: ['office', 'april', 'rare'],
  starpost: ['office', 'april', 'rare'],
  cardrocket: ['launch', 'july', 'rare'],
  stargazer: ['launch', 'july', 'rare'],
  moonlantern: ['street', 'longnight', 'rare'],
  broomrack: ['street', 'longnight', 'rare'],
  // The stadium
  stand: ['public', 'stadium', 'rare'],
  stadiumwall: ['public', 'stadium', 'rare'],
  stadiummast: ['public', 'stadium', 'rare'],
  matchboard: ['public', 'stadium', 'rare'],
  stadiumgate: ['public', 'stadium', 'rare'],
  // The zoo
  elephant: ['animals', 'zoo', 'rare'],
  giraffe: ['animals', 'zoo', 'rare'],
  lion: ['animals', 'zoo', 'rare'],
  zebra: ['animals', 'zoo', 'rare'],
  kangaroo: ['animals', 'zoo', 'rare'],
  penguin: ['animals', 'zoo', 'rare'],
  flamingo: ['animals', 'zoo', 'rare'],
  parrot: ['animals', 'zoo', 'rare'],
  zoofence: ['public', 'zoo', 'rare'],
  zoosign: ['public', 'zoo', 'rare'],
  zoowall: ['public', 'zoo', 'rare'],
  zoomural: ['public', 'zoo', 'rare'],
  zooservice: ['public', 'zoo', 'rare'],
  zoogate: ['public', 'zoo', 'rare'],
  birdhouse: ['public', 'zoo', 'rare'],
  matchball: ['public', 'sport', 'rare'],
  javelin: ['public', 'sport', 'rare'],
  baseball: ['public', 'sport', 'rare'],
  puck: ['public', 'sport', 'rare'],
  finisharch: ['public', 'sport', 'rare'],
  cauldron: ['public', 'sport', 'rare'],
  highbar: ['public', 'sport', 'rare'],
  padwall: ['public', 'sport', 'rare'],
  foulpole: ['public', 'sport', 'rare'],
  dugout: ['public', 'sport', 'rare'],
  rinkboard: ['public', 'sport', 'rare'],
  hockeygoal: ['public', 'sport', 'rare'],
  hallwall: ['public', 'sport', 'rare'],
  hallroof: ['public', 'sport', 'rare'],
  hallcorner: ['public', 'sport', 'rare'],
  icemachine: ['public', 'sport', 'rare'],
  // Real cities. A visit there does not count, so nobody misses them here.
  duomofront: null,
  duomonave: null,
  duomoaisle: null,
  duomotransept: null,
  duomoapse: null,
  duomoarch: null,
  duomowing: null,
  duomogate: null,
  immacolata: null,
  umbrellapine: null,
  yucca: null,
  youngtree: null,
  ironbench: null,
  duomotower: null,
  orion: null,
  pierstatue: null,
  senatefountain: null,
  catalani: null,
  alemanna: null,
  wallrail: null,
  cycad: null,
  olive: null,
  oldwall: null,
  stonebasin: null,
  palazzo: null,
  casa: null,
  canto: null,
  condominio: null,
  palazzata: null,
  zanca: null,
  zancafront: null,
  quaybay: null,
  quaydoor: null,
  centralefront: null,
  centraledoor: null,
  centraleside: null,
  centralehall: null,
  centraleroof: null,
  marittimabay: null,
  marittimagate: null,
  marittimablock: null,
  marittimahead: null,
  zancawing: null,
  zancaglass: null,
  zancaend: null,
  zancaside: null,
  squarewall: null,
  yardrail: null,
  yardsteps: null,
  bankwall: null,
  bankstair: null,
  wallfountain: null,
  stonelion: null,
  globelamp: null,
  magnolia: null,
  ficus: null,
  evergreen: null,
  clipfig: null,
  stonebench: null,
  pavbay: null,
  pavend: null,
  squarepav: null,
  oldkiosk: null,
  datepalm: null,
  bedhedge: null,
  balltree: null,
  planetree: null,
  darktree: null,
  fanpalm: null,
  banyan: null,
  parkrail: null,
  parkgate: null,
  longplanter: null,
  noticeboard: null,
  camerapole: null,
  rodcluster: null,
  bust: null,
  rockgrotto: null,
  papyrus: null,
  turtle: null,
  goldfish: null,
  pigeon: null,
  aquarium: null,
  aviary: null,
  playtower2: null,
  playslide: null,
  kidride: null,
  triplelamp: null,
  greatfig: null,
  columnpine: null,
  podocarp: null,
  jacaranda: null,
  harbourtower: null,
  lettera: null,
  fortwall: null,
  cristore: null,
  matagrifone: null,
  montaltofront: null,
  montaltobody: null,
  giulianofront: null,
  giulianocross: null,
  giulianoapse: null,
  francescofront: null,
  francesconave: null,
  francescoapse: null,
  veronafront: null,
  veronabrick: null,
  veronawing: null,
  maltachurch: null,
  maltagate: null,
  prefettfront: null,
  prefettend: null,
  prefettwing: null,
  prefettcorner: null,
  prefettback: null,
  altarino: null,
  roughwall: null,
  groundlamp: null,
  tilepath: null,
  nettuno: null,
  sanraineri: null,
  teatrofront: null,
  travertine: null,
  galleriafront: null,
  gallerywest: null,
  galleryeast: null,
  gallerydome: null,
  galleryarm: null,
  galleryhouse: null,
  masotto: null,
  boulders: null,
  tetrapods: null,
  stepgable: null,
  bellgable: null,
  longhouse: null,
  tilehouse: null,
  gothicnave: null,
  gothicaisle: null,
  gothicapse: null,
  gothicgable: null,
  gothicstump: null,
  niklaasfront: null,
  niklaastower: null,
  baafstower: null,
  gentbelfry: null,
  clothhall: null,
  meathall: null,
  meatgable: null,
  countskeep: null,
  countshouse: null,
  countswall: null,
  countsgate: null,
  masonhouse: null,
  grainhouse: null,
  spijker: null,
  tollhouse: null,
  measurers: null,
  skippers: null,
  unfreeskippers: null,
  cityhall: null,
  cityhallbay: null,
  postwing: null,
  posttower: null,
  openhall: null,
  fishgate: null,
  bridgelantern: null,
  centralebay: null,
  gridball: ['public', 'sport', 'rare'],
  courtball: ['public', 'sport', 'rare'],
  tennisball: ['public', 'sport', 'rare'],
  goalfork: ['public', 'sport', 'rare'],
  courthoop: ['public', 'sport', 'rare'],
  tennisnet: ['public', 'sport', 'rare'],
  umpirechair: ['public', 'sport', 'rare'],
  // What a small town is proud of. The bird never leaves its clock.
  woolball: ['odd', 'odd_wool', 'rare'],
  woolroof: ['odd', 'odd_wool', 'rare'],
  yarn: ['odd', 'odd_thread', 'rare'],
  cuckoohouse: ['odd', 'odd_cuckoo', 'rare'],
  cuckoobird: null,
  domino: ['odd', 'odd_domino', 'rare'],
  prideboard: ['odd', 'odd_board', 'rare'],
} as const satisfies Record<ArchKey, Place | null>;

/** What is only another state of something else, and counts as that. A tram wire hangs, or lies there, and so may a rocket. */
export const SAME: Partial<Record<ArchKey, PieceKey>> = {
  wirehang: 'tramwire',
  wireflat: 'tramwire',
  loosewheel: 'ferriswheel',
  wheelwreck: 'ferriswheel',
  fallenrocket: 'rocket',
  stagedrop: 'rocketstage',
  cuckoobird: 'cuckoohouse',
  meteor: 'meteorite',
};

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

/** What comes in few runs and only by itself. */
export const UNASKED: readonly ArchKey[] = ['ufo', 'alien'];

/** What belongs to a few weeks of the year, and is back in the next one. */
export const YEARLY: readonly ArchKey[] = [...CHRISTMAS_ONLY, ...FEASTS.flatMap((f) => FEAST_ONLY[f])];

/** What it takes to be complete. Whoever does not play around Christmas or during an event misses nothing, and nobody has to wait for a visit. */
export const COUNTED: readonly Piece[] = PIECES.filter((p) => !YEARLY.includes(p.key) && !UNASKED.includes(p.key));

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
export const found = (m: Museum, of: readonly Piece[] = COUNTED): number => of.filter((p) => has(m, p)).length;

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
  // A container ship was three kinds once: its stern, its bow and what is between them.
  const parts = ['shipstern', 'shipbow', 'shipmid'].flatMap((key) => out.kinds[key] ?? []);
  if (parts.length > 0) out.kinds['containership'] ??= { ...parts[0]! };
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
