/**
 * Catalogue of everything that can exist in the city, without any geometry.
 * Dimensions are in metres: width (x), height (y), depth (z) at scale 1.
 */

export const CATEGORIES = ['street', 'people', 'animals', 'nature', 'vehicles', 'rail', 'buildings', 'civic'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Archetype {
  readonly id: number;
  readonly key: ArchKey;
  readonly label: string;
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

type Row = [label: string, cat: Category, w: number, h: number, d: number, opts?: { need?: number; worth?: number; solid?: boolean }];

const S = { solid: true };

const rows = {
  // Street clutter
  can: ['Soda can', 'street', 0.3, 0.42, 0.3],
  boxes: ['Cardboard box', 'street', 0.65, 0.5, 0.55],
  bag: ['Bin bag', 'street', 0.65, 0.6, 0.6],
  cone: ['Traffic cone', 'street', 0.5, 0.75, 0.5],
  hydrant: ['Fire hydrant', 'street', 0.55, 0.95, 0.55],
  bin: ['Litter bin', 'street', 0.7, 1.1, 0.7],
  postbox: ['Post box', 'street', 0.75, 1.5, 0.65],
  bench: ['Bench', 'street', 1.9, 0.9, 0.75],
  lamp: ['Street lamp', 'street', 0.7, 5.4, 0.7, { need: 0.75 }],
  signal: ['Traffic light', 'street', 0.7, 4.2, 0.7, { need: 0.7 }],
  sign: ['Road sign', 'street', 0.6, 2.4, 0.3],
  bike: ['Bicycle', 'street', 1.7, 1.05, 0.5],
  planter: ['Planter', 'street', 1.6, 1.0, 0.9],
  table: ['Cafe table', 'street', 1.7, 2.5, 1.7],
  stall: ['Market stall', 'street', 3.0, 2.7, 2.2, S],
  kiosk: ['News kiosk', 'street', 2.6, 3.0, 2.2, S],
  busstop: ['Bus shelter', 'street', 4.2, 2.6, 1.5],
  stopsign: ['Bus stop sign', 'street', 0.7, 3.0, 0.3, { need: 0.6 }],
  barrel: ['Barrel', 'street', 0.75, 1.0, 0.75],
  pallet: ['Pallet stack', 'street', 1.3, 1.1, 1.2],
  crate: ['Crate', 'street', 1.2, 1.2, 1.2],
  fence: ['Fence', 'street', 4.0, 1.0, 0.2, { need: 1.0 }],
  railing: ['Bridge railing', 'street', 3.6, 1.05, 0.14, { need: 1.0 }],
  trampoline: ['Trampoline', 'street', 2.8, 0.9, 2.8],
  swing: ['Swing set', 'street', 3.4, 2.4, 1.6],
  statue: ['Statue of a founder', 'street', 2.2, 5.2, 2.2, S],
  fountain: ['Fountain', 'street', 6.0, 2.6, 6.0, S],
  billboard: ['Billboard', 'street', 6.4, 6.6, 1.0, { need: 2.2 }],
  container: ['Shipping container', 'street', 6.4, 2.6, 2.5, S],
  containers: ['Container stack', 'street', 6.4, 5.2, 5.2, S],
  haystack: ['Haystack', 'nature', 3.8, 3.1, 3.8, { need: 2.1 }],
  scarecrow: ['Scarecrow', 'street', 1.5, 2.2, 0.5, { need: 0.45 }],
  trough: ['Water trough', 'street', 2.4, 0.7, 0.9],
  sprinkler: ['Sprinkler', 'street', 1.1, 1.3, 1.1],
  churn: ['Milk churn', 'street', 0.45, 0.75, 0.45],
  beehive: ['Beehive', 'street', 0.8, 1.2, 0.8, { worth: 1.3 }],
  tent: ['Tent', 'street', 3.0, 1.6, 2.6],
  campfire: ['Camp fire', 'street', 1.2, 0.8, 1.2],
  backpack: ['Backpack', 'street', 0.5, 0.75, 0.45],
  washline: ['Washing line', 'street', 4.2, 1.9, 0.5, { need: 0.8 }],
  // What people drop when they run or fall. The renderer knows which phone or bag it is.
  phone: ['Lost phone', 'street', 0.2, 0.06, 0.3],
  cup: ['Paper cup', 'street', 0.2, 0.16, 0.24],
  paper: ['Newspaper', 'street', 0.32, 0.08, 0.4],
  tool: ['Tool', 'street', 0.18, 0.1, 0.6],
  shopping: ['Shopping bag', 'street', 0.42, 0.24, 0.44],
  parcel: ['Parcel', 'street', 0.38, 0.3, 0.34],
  suitcase: ['Suitcase', 'street', 0.42, 0.26, 0.7],
  gate: ['Crossing barrier', 'rail', 0.7, 2.6, 0.7],
  buffers: ['Buffer stop', 'rail', 2.9, 1.7, 1.6, S],
  // People
  person: ['Pedestrian', 'people', 0.55, 1.75, 0.5],
  jogger: ['Jogger', 'people', 0.55, 1.8, 0.55],
  // Eyes on the phone, not on the road.
  gazer: ['Distracted walker', 'people', 0.55, 1.78, 0.55],
  worker: ['Office worker', 'people', 0.6, 1.8, 0.5],
  reveller: ['Party guest', 'people', 0.6, 2.5, 0.6],
  farmer: ['Farmer', 'people', 0.6, 1.85, 0.5],
  // Animals
  cow: ['Cow', 'animals', 0.95, 1.6, 2.4],
  sheep: ['Sheep', 'animals', 0.8, 1.05, 1.4],
  pig: ['Pig', 'animals', 0.7, 0.9, 1.45],
  hen: ['Hen', 'animals', 0.35, 0.55, 0.5],
  horse: ['Horse', 'animals', 0.8, 2.1, 2.5],
  // Nature
  bush: ['Bush', 'nature', 1.3, 1.0, 1.3],
  flowers: ['Flower bed', 'nature', 1.6, 0.5, 1.0],
  bloom: ['Wild flowers', 'nature', 0.9, 0.5, 0.9],
  tree: ['Tree', 'nature', 2.3, 5.2, 2.3, { need: 1.25 }],
  pine: ['Pine', 'nature', 2.3, 7.0, 2.3, { need: 1.35 }],
  poplar: ['Poplar', 'nature', 1.8, 8.0, 1.8, { need: 1.3 }],
  bigtree: ['Old oak', 'nature', 4.6, 8.6, 4.6, { need: 2.4 }],
  rock: ['Boulder', 'nature', 1.8, 1.2, 1.5],
  hedge: ['Hedge', 'nature', 4.0, 1.2, 0.8, { need: 1.15 }],
  crag: ['Crag', 'nature', 6.0, 5.0, 5.2, S],
  wheat: ['Wheat', 'nature', 3.8, 1.1, 3.4, { need: 0.8 }],
  corn: ['Corn', 'nature', 3.6, 2.3, 3.0, { need: 0.95 }],
  cabbage: ['Cabbages', 'nature', 2.0, 0.45, 0.7],
  pumpkin: ['Pumpkin', 'nature', 0.8, 0.65, 0.8],
  sunflower: ['Sunflowers', 'nature', 2.8, 2.0, 1.4, { need: 0.7 }],
  vine: ['Vines', 'nature', 4.0, 1.8, 0.9, { need: 0.95 }],
  appletree: ['Apple tree', 'nature', 3.2, 3.8, 3.2, { need: 1.25 }],
  bale: ['Hay bale', 'nature', 1.5, 1.4, 1.3],
  log: ['Log', 'nature', 3.6, 0.7, 0.7, { need: 1.1 }],
  // One for each season
  picnic: ['Picnic', 'street', 2.4, 0.6, 2.0, { need: 0.85, worth: 1.6 }],
  icecart: ['Ice cream cart', 'street', 2.0, 2.6, 1.3, { worth: 1.6 }],
  leafpile: ['Pile of leaves', 'nature', 2.4, 0.9, 2.2, { need: 0.8, worth: 1.6 }],
  snowman: ['Snowman', 'street', 1.3, 2.2, 1.2, { need: 0.75, worth: 1.6 }],
  // Vehicles
  car: ['Hatchback', 'vehicles', 1.85, 1.5, 4.0],
  sedan: ['Sedan', 'vehicles', 1.9, 1.45, 4.6],
  taxi: ['Taxi', 'vehicles', 1.9, 1.7, 4.6],
  van: ['Delivery van', 'vehicles', 2.1, 2.4, 5.2],
  truck: ['Truck', 'vehicles', 2.5, 3.2, 7.4],
  bus: ['Bus', 'vehicles', 2.6, 3.1, 9.6],
  foodtruck: ['Food truck', 'vehicles', 2.4, 3.0, 5.4, { worth: 1.4 }],
  tractor: ['Tractor', 'vehicles', 2.1, 2.9, 3.9],
  harvester: ['Harvester', 'vehicles', 5.2, 3.7, 6.6, { need: 2.7, worth: 1.3 }],
  trailer: ['Farm trailer', 'vehicles', 2.3, 1.9, 4.8],
  boat: ['Boat', 'vehicles', 2.4, 2.6, 6.4],
  barge: ['Barge', 'vehicles', 5.0, 4.6, 16.0],
  // On the water
  buoy: ['Buoy', 'street', 1.1, 2.0, 1.1],
  post: ['Mooring post', 'street', 0.5, 1.5, 0.5],
  jetty: ['Jetty', 'street', 2.4, 0.9, 12.0, S],
  gull: ['Seagull', 'nature', 2.0, 0.6, 0.95, { need: 0.42 }],
  swan: ['Swan', 'nature', 1.1, 1.3, 1.5, { need: 0.6 }],
  lilies: ['Water plants', 'nature', 2.4, 0.3, 2.2],
  shoal: ['Shoal of fish', 'nature', 2.4, 0.4, 2.4, { need: 0.9 }],
  dolphin: ['Dolphin', 'nature', 0.9, 1.0, 2.6],
  whale: ['Whale', 'nature', 4.4, 3.2, 14.0, { worth: 2 }],
  rowboat: ['Rowing boat', 'vehicles', 1.7, 1.6, 3.8],
  pedalo: ['Pedal boat', 'vehicles', 1.8, 2.2, 3.0],
  sailboat: ['Sailing boat', 'vehicles', 2.2, 8.4, 6.6],
  tug: ['Harbour tug', 'vehicles', 3.6, 5.2, 8.6],
  trawler: ['Fishing boat', 'vehicles', 3.2, 5.6, 9.4],
  ferry: ['Ferry', 'vehicles', 6.8, 7.6, 21.0],
  freighter: ['Cargo ship', 'vehicles', 7.6, 11.0, 28.0],
  // The port
  gantry: ['Container crane', 'buildings', 11.0, 23.0, 22.0, S],
  stacker: ['Container stacker', 'vehicles', 3.2, 4.4, 7.6],
  mole: ['Breakwater', 'street', 9.0, 3.4, 12.4, { need: 5.4, solid: true }],
  lighthouse: ['Lighthouse', 'buildings', 5.6, 19.0, 5.6, S],
  beacon: ['Harbour light', 'street', 1.6, 5.4, 1.6, { need: 1.2 }],
  ferryhall: ['Ferry terminal', 'buildings', 22.0, 8.5, 11.0, S],
  linkspan: ['Ferry ramp', 'street', 7.0, 4.6, 9.0, S],
  harbourmaster: ['Harbour office', 'buildings', 9.0, 13.0, 8.0, S],
  bollard: ['Bollard', 'street', 0.6, 0.7, 0.6],
  // Where the fish comes ashore
  fishhall: ['Fish market', 'buildings', 18.0, 7.0, 10.0, S],
  icehouse: ['Ice house', 'buildings', 5.4, 9.5, 5.4, S],
  smokehouse: ['Smokehouse', 'buildings', 4.4, 6.6, 4.4, S],
  fishhut: ['Fishing hut', 'buildings', 5.6, 5.4, 6.6, S],
  stilthouse: ['House on stilts', 'buildings', 6.6, 7.6, 8.6, S],
  netrack: ['Drying nets', 'street', 5.0, 2.3, 0.9, { need: 1.0 }],
  nets: ['Heap of nets', 'street', 1.8, 0.8, 1.6],
  pots: ['Lobster pots', 'street', 1.7, 1.2, 1.2],
  fishbox: ['Fish boxes', 'street', 1.3, 1.0, 0.9, { worth: 1.5 }],
  cradle: ['Boat on a cradle', 'vehicles', 2.8, 3.8, 6.8],
  // The marina
  pontoon: ['Pontoon', 'street', 2.2, 0.9, 12.0, S],
  yacht: ['Yacht', 'vehicles', 3.3, 13.5, 11.0],
  boatlift: ['Boat lift', 'street', 6.4, 7.2, 7.4, S],
  // The beach
  parasol: ['Parasol', 'street', 2.6, 2.6, 2.6, { need: 0.8 }],
  towel: ['Beach towel', 'street', 1.0, 0.12, 2.0, { need: 0.6 }],
  deckchair: ['Deck chair', 'street', 0.9, 1.0, 1.5],
  beachhut: ['Beach hut', 'buildings', 2.6, 3.5, 2.8, S],
  lifeguard: ['Lifeguard tower', 'buildings', 3.0, 5.0, 3.4, S],
  beachbar: ['Beach bar', 'buildings', 6.4, 4.4, 5.0, S],
  sandcastle: ['Sandcastle', 'street', 1.5, 1.0, 1.5, { worth: 1.5 }],
  volleynet: ['Volleyball net', 'street', 9.0, 2.5, 0.4, { need: 1.6 }],
  surfboards: ['Surfboards', 'street', 2.0, 2.4, 0.7],
  beachball: ['Beach ball', 'street', 0.5, 0.5, 0.5],
  driftwood: ['Driftwood', 'nature', 2.6, 0.7, 0.9],
  // Rail
  loco: ['Locomotive', 'rail', 2.8, 3.8, 12.0, { worth: 1.3 }],
  carriage: ['Train carriage', 'rail', 2.8, 3.6, 12.0, { worth: 1.2 }],
  gravy: ['Gravy tanker', 'rail', 2.8, 3.7, 12.0, { worth: 3.5 }],
  flatcar: ['Freight wagon', 'rail', 2.7, 1.1, 12.0],
  platform: ['Station platform', 'rail', 30.0, 4.2, 3.0, { need: 7.0 }],
  express: ['Express train', 'rail', 2.8, 3.8, 12.0, { worth: 1.8 }],
  expresscar: ['Express carriage', 'rail', 2.8, 3.7, 12.0, { worth: 1.5 }],
  railcar: ['Commuter train', 'rail', 2.8, 3.7, 12.0, { worth: 1.2 }],
  railcoach: ['Commuter carriage', 'rail', 2.8, 3.8, 12.0, { worth: 1.2 }],
  steamer: ['Steam engine', 'rail', 2.8, 4.0, 12.0, { worth: 2.2 }],
  oldcoach: ['Old carriage', 'rail', 2.7, 3.5, 12.0, { worth: 1.6 }],
  boxcar: ['Goods van', 'rail', 2.7, 3.7, 12.0, { worth: 1.1 }],
  tankcar: ['Tank wagon', 'rail', 2.6, 3.5, 12.0, { worth: 1.1 }],
  hopper: ['Coal wagon', 'rail', 2.8, 3.3, 12.0, { worth: 1.1 }],
  shunter: ['Shunting engine', 'rail', 2.7, 3.9, 12.0, { worth: 1.3 }],
  railcrane: ['Crane wagon', 'rail', 2.6, 4.2, 12.0, { worth: 1.6 }],
  points: ['Switch lamp', 'rail', 0.9, 1.4, 0.6],
  railsignal: ['Railway signal', 'rail', 0.7, 5.1, 0.7, { need: 0.75 }],
  stairs: ['Stairs to the street', 'rail', 3.8, 3.6, 2.1, { need: 1.6 }],
  station: ['Station', 'buildings', 30.0, 11.0, 9.0, { solid: true, need: 7 }],
  terminus: ['Terminus', 'buildings', 46.0, 17.0, 13.0, { solid: true, need: 10.5 }],
  portal: ['Tunnel mouth', 'rail', 26.0, 7.6, 13.0, S],
  // Buildings
  shed: ['Garden shed', 'buildings', 3.0, 2.6, 2.6, S],
  coop: ['Hen house', 'buildings', 2.4, 2.0, 2.0, S],
  barn: ['Barn', 'buildings', 12.0, 8.4, 10.0, S],
  greenhouse: ['Greenhouse', 'buildings', 7.0, 3.4, 9.0, S],
  windmill: ['Windmill', 'buildings', 6.0, 13.6, 6.0, S],
  cabin: ['Mountain hut', 'buildings', 7.4, 5.2, 6.4, S],
  house: ['House', 'buildings', 9.0, 7.0, 8.0, S],
  villa: ['Villa', 'buildings', 11.0, 7.6, 9.0, S],
  rowhouse: ['Town house', 'buildings', 8.0, 11.0, 9.0, S],
  cornershop: ['Corner shop', 'buildings', 9.0, 8.0, 9.0, S],
  church: ['Church', 'buildings', 10.0, 20.0, 18.0, S],
  gazebo: ['Bandstand', 'buildings', 5.4, 4.8, 5.4, S],
  warehouse: ['Warehouse', 'buildings', 16.0, 7.5, 12.0, S],
  factory: ['Factory', 'buildings', 17.0, 9.0, 14.0, S],
  chimney: ['Chimney', 'buildings', 3.4, 20.0, 3.4, { need: 3.0, solid: true }],
  tank: ['Storage tank', 'buildings', 7.4, 7.0, 7.4, S],
  silo: ['Silo', 'buildings', 4.2, 11.0, 4.2, S],
  crane: ['Dock crane', 'buildings', 8.0, 19.0, 9.0, S],
  office: ['Office block', 'buildings', 15.0, 18.0, 13.0, S],
  tower: ['Glass tower', 'buildings', 15.0, 34.0, 15.0, S],
  spire: ['Skyscraper', 'buildings', 17.0, 46.0, 17.0, S],
  slab: ['Apartment slab', 'buildings', 19.0, 24.0, 9.0, S],
  // The Department of Subsidence
  mixer: ['Cement mixer', 'civic', 2.5, 3.3, 7.0, { worth: 1.8 }],
  lid: ['Emergency lid', 'civic', 2.0, 0.25, 2.0, { need: 1.15, worth: 2 }],
  chopper: ['Department helicopter', 'civic', 3.0, 3.4, 8.6, { worth: 2.5 }],
  carrier: ['Operation Cork', 'civic', 3.6, 4.4, 12.0, { worth: 4 }],
  crawler: ['Survey crawler', 'civic', 2.3, 2.5, 3.8, { worth: 2 }],
  stake: ['Survey stake', 'civic', 0.35, 1.7, 0.35, { need: 0.3 }],
  tender: ['Harbour tender', 'civic', 3.4, 4.6, 8.0, { worth: 2 }],
  // Those who come for a reason
  ambulance: ['Ambulance', 'vehicles', 2.1, 2.7, 5.6, { worth: 1.5 }],
  police: ['Police car', 'vehicles', 1.9, 1.7, 4.6, { worth: 1.5 }],
  engine: ['Fire engine', 'vehicles', 2.5, 3.3, 7.0, { worth: 1.6 }],
  // Places to eat
  pizzeria: ['Pizzeria', 'buildings', 10.0, 8.0, 9.0, { solid: true, worth: 1.3 }],
  bakery: ['Bakery', 'buildings', 9.0, 7.2, 8.4, { solid: true, worth: 1.3 }],
  cafe: ['Cafe', 'buildings', 9.0, 6.8, 8.2, { solid: true, worth: 1.3 }],
  gelateria: ['Ice cream parlour', 'buildings', 8.0, 9.6, 7.6, { solid: true, worth: 1.3 }],
  burgerbar: ['Burger bar', 'buildings', 10.0, 7.8, 9.0, { solid: true, worth: 1.3 }],
  kebabhouse: ['Kebab house', 'buildings', 8.0, 9.0, 8.0, { solid: true, worth: 1.3 }],
  sushibar: ['Sushi bar', 'buildings', 10.0, 6.4, 8.2, { solid: true, worth: 1.3 }],
  noodlebar: ['Noodle bar', 'buildings', 9.0, 8.4, 8.0, { solid: true, worth: 1.3 }],
  taqueria: ['Taqueria', 'buildings', 9.6, 7.2, 8.0, { solid: true, worth: 1.3 }],
  trattoria: ['Trattoria', 'buildings', 12.0, 10.2, 8.8, { solid: true, worth: 1.3 }],
  fishgrill: ['Fish restaurant', 'buildings', 11.0, 8.7, 8.8, { solid: true, worth: 1.3 }],
  brewery: ['Brewery', 'buildings', 14.0, 11.6, 10.6, { solid: true, worth: 1.3 }],
  inn: ['Village inn', 'buildings', 13.0, 10.6, 10.4, { solid: true, worth: 1.3 }],
  farmshop: ['Farm shop', 'buildings', 8.0, 6.8, 6.0, { solid: true, worth: 1.3 }],
  diner: ['Diner', 'buildings', 16.0, 8.2, 8.6, { solid: true, worth: 1.3 }],
  beertable: ['Long table', 'street', 2.4, 0.95, 1.8],
  menuboard: ['Menu board', 'street', 0.7, 1.05, 0.5],
  scooter: ['Scooter', 'vehicles', 0.75, 1.4, 1.9],
  delivery: ['Delivery scooter', 'vehicles', 0.8, 1.85, 1.9, { worth: 1.4 }],
  garland: ['String of lights', 'street', 8.0, 3.8, 0.2, { need: 0.95 }],
  pizza: ['Flying pizza', 'street', 1.1, 0.14, 1.1, { need: 0.4, worth: 2 }],
  doughnut: ['Doughnut', 'street', 1.0, 0.35, 1.0, { need: 0.4, worth: 2 }],
  burger: ['Burger', 'street', 0.9, 0.62, 0.9, { need: 0.4, worth: 2 }],
  gelato: ['Ice cream cone', 'street', 0.5, 1.15, 0.5, { need: 0.4, worth: 2 }],
  taco: ['Taco', 'street', 0.9, 0.55, 0.4, { need: 0.4, worth: 2 }],
  maki: ['Sushi roll', 'street', 0.7, 0.42, 0.7, { need: 0.4, worth: 2 }],
  loaf: ['Loaf of bread', 'street', 1.35, 0.5, 0.6, { need: 0.4, worth: 2 }],
  // Camp sites
  motorhome: ['Motorhome', 'vehicles', 2.4, 2.95, 6.8, { worth: 1.3 }],
  campervan: ['Camper van', 'vehicles', 2.1, 2.35, 5.0, { worth: 1.3 }],
  caravan: ['Caravan', 'vehicles', 2.3, 2.4, 5.2, { worth: 1.2 }],
  awning: ['Awning', 'street', 3.3, 2.4, 2.4, { need: 0.95 }],
  powerpost: ['Power post', 'street', 0.35, 1.1, 0.35],
  pitchsign: ['Pitch number', 'street', 0.5, 0.95, 0.15],
  reception: ['Camp reception', 'buildings', 7.0, 6.2, 6.0, S],
  washhouse: ['Wash house', 'buildings', 9.0, 4.1, 5.8, S],
  campbar: ['Camp barrier', 'street', 5.0, 1.1, 0.4, { need: 1.0 }],
  gasbottle: ['Gas bottle', 'street', 0.42, 0.78, 0.42, { worth: 1.4 }],
  canoe: ['Canoe', 'vehicles', 0.95, 0.55, 4.4],
  coolbox: ['Cool box', 'street', 0.66, 0.46, 0.44],
  playtower: ['Climbing tower', 'street', 3.6, 3.4, 2.0],
  bigtent: ['Family tent', 'street', 3.7, 2.0, 4.7, { need: 1.5 }],
  grill: ['Grill', 'street', 0.7, 0.95, 0.7],
  // Villages: old walls, mountain, and the one where it is always Christmas
  timberhouse: ['Timber house', 'buildings', 8.0, 9.8, 9.0, S],
  townwall: ['Town wall', 'civic', 8.0, 5.2, 1.6, { solid: true, need: 2.6 }],
  walltower: ['Wall tower', 'civic', 5.4, 11.6, 5.4, S],
  towngate: ['Town gate', 'civic', 15.0, 12.6, 4.4, { worth: 1.5 }],
  belfry: ['Belfry', 'civic', 7.0, 22.0, 7.0, { solid: true, worth: 1.5 }],
  well: ['Village well', 'street', 2.3, 2.8, 2.2, S],
  pretzelcart: ['Pretzel cart', 'street', 2.3, 2.8, 1.5, S],
  pretzel: ['Pretzel', 'street', 1.1, 0.3, 0.9, { need: 0.4, worth: 2 }],
  chalet: ['Chalet', 'buildings', 10.0, 8.2, 9.9, S],
  onionchurch: ['Mountain church', 'civic', 7.4, 17.8, 12.6, { solid: true, worth: 1.4 }],
  woodpile: ['Wood pile', 'street', 3.0, 1.35, 1.05],
  maypole: ['Maypole', 'street', 3.0, 13.0, 3.0, { need: 0.9, worth: 1.5 }],
  cheesestand: ['Cheese stand', 'street', 2.7, 3.1, 1.8, S],
  cheesewheel: ['Wheel of cheese', 'street', 0.45, 1.0, 1.0, { need: 0.45, worth: 2 }],
  gingerhouse: ['Gingerbread house', 'buildings', 7.6, 8.5, 7.2, { solid: true, worth: 1.2 }],
  yuletree: ['Christmas tree', 'nature', 9.0, 15.9, 9.0, { solid: true, worth: 1.6 }],
  sleigh: ['Sleigh', 'vehicles', 1.6, 1.9, 3.6, { worth: 1.5 }],
  giftpile: ['Pile of presents', 'street', 2.2, 1.7, 2.0],
  gift: ['Present', 'street', 0.8, 0.8, 0.8, { need: 0.4, worth: 2 }],
  candycane: ['Candy cane', 'street', 0.9, 3.0, 0.3, { need: 0.6 }],
  reindeer: ['Reindeer', 'animals', 0.8, 2.2, 2.0],
  cocoastand: ['Cocoa stand', 'street', 3.2, 4.1, 2.4, S],
  nutcracker: ['Nutcracker', 'street', 1.2, 3.4, 0.9, { worth: 1.3 }],
  // What keeps the city running
  turbinehall: ['Power station', 'buildings', 20.0, 10.0, 11.5, { solid: true, worth: 1.5 }],
  coolingtower: ['Cooling tower', 'buildings', 13.0, 18.0, 13.0, { solid: true, worth: 1.3 }],
  pylon: ['Power pylon', 'civic', 6.6, 18.0, 3.8, { need: 2.2 }],
  transformer: ['Transformer', 'civic', 3.0, 3.3, 2.4, S],
  windturbine: ['Wind turbine', 'civic', 3.0, 27.0, 3.0, { need: 2.4, worth: 1.4 }],
  solarpanel: ['Solar panel', 'civic', 4.0, 1.9, 2.2],
  trashheap: ['Heap of rubbish', 'civic', 6.8, 2.6, 5.8, S],
  compactor: ['Compactor', 'vehicles', 2.9, 3.4, 6.0],
  bintruck: ['Bin lorry', 'vehicles', 2.4, 3.2, 7.0],
  towercrane: ['Tower crane', 'civic', 3.0, 22.0, 3.0, { need: 2.6, worth: 1.4 }],
  scaffold: ['Scaffolding', 'civic', 6.8, 7.6, 1.4, { need: 2.0 }],
  shellhouse: ['Unfinished building', 'buildings', 11.6, 10.9, 9.6, S],
  excavator: ['Excavator', 'vehicles', 2.6, 3.7, 5.5],
  sitehut: ['Site hut', 'civic', 4.9, 2.8, 2.3, S],
  sandpile: ['Sand pile', 'civic', 3.9, 1.75, 3.9],
  bricks: ['Bricks', 'street', 1.3, 1.2, 1.1],
  hospital: ['Hospital', 'buildings', 24.0, 14.1, 13.0, { solid: true, worth: 1.3 }],
  policestation: ['Police station', 'buildings', 17.4, 12.0, 11.0, { solid: true, worth: 1.4 }],
  firehouse: ['Fire station', 'buildings', 17.6, 14.4, 10.4, { solid: true, worth: 1.4 }],
  school: ['School', 'buildings', 23.0, 11.0, 10.8, { solid: true, worth: 1.3 }],
  schoolbus: ['School bus', 'vehicles', 2.4, 2.9, 8.2, { worth: 1.2 }],
  cellblock: ['Cell block', 'buildings', 21.4, 9.9, 9.4, { solid: true, worth: 1.4 }],
  prisonwall: ['Prison wall', 'civic', 8.0, 5.4, 0.9, { solid: true, need: 2.4 }],
  watchpost: ['Watchtower', 'civic', 3.3, 9.4, 3.4, S],
  prisongate: ['Prison gate', 'civic', 7.9, 6.4, 2.6, S],
  grandstand: ['Grandstand', 'buildings', 18.0, 6.4, 5.6, S],
  goal: ['Goal', 'street', 5.0, 2.2, 1.5, { need: 1.2 }],
  floodlight: ['Floodlight', 'civic', 3.0, 13.3, 1.2, { need: 1.1 }],
  football: ['Football', 'street', 0.4, 0.42, 0.4, { worth: 2 }],
  scoreboard: ['Scoreboard', 'civic', 5.8, 5.1, 0.6, { need: 1.6 }],
  crypt: ['Crypt', 'civic', 4.4, 4.9, 5.2, S],
  grave: ['Gravestone', 'civic', 0.8, 1.0, 1.6],
  ghost: ['Ghost', 'street', 0.95, 1.45, 0.8, { need: 0.4, worth: 3 }],
  hangar: ['Hangar', 'buildings', 19.2, 8.4, 15.2, S],
  lightplane: ['Light aircraft', 'vehicles', 9.6, 2.9, 7.0, { need: 2.4, worth: 1.6 }],
  controltower: ['Control tower', 'buildings', 5.8, 14.6, 5.8, S],
  windsock: ['Windsock', 'street', 1.8, 4.95, 0.7, { need: 0.6 }],
  petrolstation: ['Petrol station', 'buildings', 12.6, 7.9, 11.0, { worth: 1.4 }],
} satisfies Record<string, Row>;

export type ArchKey = keyof typeof rows;

/** Besides people and buildings. */
const UPRIGHT = new Set<ArchKey>(['townwall', 'walltower', 'towngate', 'belfry', 'well', 'pretzelcart', 'onionchurch', 'maypole', 'cheesestand', 'yuletree', 'candycane', 'reindeer', 'cocoastand', 'nutcracker', 'pylon', 'transformer', 'windturbine', 'solarpanel', 'towercrane', 'scaffold', 'sitehut', 'prisonwall', 'watchpost', 'prisongate', 'goal', 'floodlight', 'scoreboard', 'crypt', 'grave', 'ghost', 'windsock', 'menuboard', 'garland', 'awning', 'powerpost', 'pitchsign', 'playtower', 'hydrant', 'postbox', 'lamp', 'signal', 'sign', 'table', 'stall', 'kiosk', 'busstop', 'stopsign', 'statue', 'fountain', 'billboard', 'gate', 'tree', 'pine', 'poplar', 'bigtree', 'crag', 'portal', 'scarecrow', 'sprinkler', 'beehive', 'corn', 'sunflower', 'vine', 'appletree', 'cow', 'sheep', 'pig', 'hen', 'horse', 'post', 'jetty', 'stake', 'mole', 'beacon', 'linkspan', 'pontoon', 'boatlift', 'parasol', 'volleynet', 'points', 'railsignal']);
const ROUND = new Set<ArchKey>(['can', 'barrel', 'rock', 'log', 'pumpkin', 'bale', 'beachball', 'pizza', 'doughnut', 'gasbottle', 'cheesewheel', 'football']);

/** Everything that belongs on the water. Birds fly up, the rest makes way for nobody. */
export const AFLOAT: ReadonlySet<ArchKey> = new Set<ArchKey>(['boat', 'barge', 'buoy', 'post', 'jetty', 'gull', 'swan', 'lilies', 'shoal', 'dolphin', 'whale', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'tender', 'mole', 'pontoon', 'yacht', 'stilthouse']);
export const BIRDS: ReadonlySet<ArchKey> = new Set<ArchKey>(['gull', 'swan']);
/** Flat enough for a boat to pass over. */
export const FLAT: ReadonlySet<ArchKey> = new Set<ArchKey>(['lilies', 'shoal']);

export const ARCHETYPES: readonly Archetype[] = (Object.entries(rows) as [ArchKey, Row][]).map(([key, r], id) => ({
  id,
  key,
  label: r[0],
  cat: r[1],
  w: r[2],
  h: r[3],
  d: r[4],
  need: r[5]?.need ?? footprintNeed(r[2], r[4]),
  worth: r[5]?.worth ?? 1,
  solid: r[5]?.solid ?? false,
  upright: r[1] === 'people' || r[1] === 'buildings' || UPRIGHT.has(key),
  round: ROUND.has(key),
}));

export const ARCH = Object.fromEntries(ARCHETYPES.map((a) => [a.key, a])) as Readonly<Record<ArchKey, Archetype>>;

/** Milestones shown on the "next bite" gauge, in order of required radius. */
export const MENU: readonly { need: number; label: string; key: ArchKey }[] = (
  [
    ['bin', 'litter bins'],
    ['bench', 'benches'],
    ['tree', 'trees'],
    ['car', 'cars'],
    ['van', 'vans'],
    ['mixer', 'cement mixers'],
    ['bus', 'buses'],
    ['carriage', 'train carriages'],
    ['house', 'houses'],
    ['church', 'churches'],
    ['office', 'office blocks'],
    ['tower', 'glass towers'],
    ['spire', 'skyscrapers'],
  ] as [ArchKey, string][]
)
  .map(([key, label]) => ({ need: ARCH[key].need, label, key }))
  .sort((a, b) => a.need - b.need);
