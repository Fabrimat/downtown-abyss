import type { ArchKey, Category } from '../sim/archetypes';

/**
 * What every sound is and how it behaves. Nothing in here touches the browser, so the same list drives the game, the tests
 * and tools/sound.
 *
 * To add a sound: put a recipe with its name in tools/sound/effects.py, add one line below, run tools/sound/pack.js.
 * To add a kind of thing that can be swallowed (an animal, say): one line in MATTER, or in OF for a single object.
 * To add an area: one line in AIR in ears.ts. If it needs a loop of its own, one more in BEDS.
 * What the traffic and the lights of the city can use already: `doors`, `air`, `horn`, `toot`, `brake`.
 */

export type Bus = 'effects' | 'ambience';
export type Group = 'bite' | 'matter' | 'people' | 'rim' | 'street' | 'team' | 'tune' | 'desk' | 'place' | 'beast';

/** How many sounds of one group may be heard together. */
export const ROOM: Readonly<Record<Group, number>> = { bite: 3, matter: 4, people: 2, rim: 2, street: 3, team: 4, tune: 2, desk: 3, place: 2, beast: 2 };
/** And all together, loops not counted. */
export const VOICES = 14;

export interface Cue {
  readonly group: Group;
  readonly bus: Bus;
  /** All files are equally loud, so this alone decides how loud a sound is, in dB. */
  readonly gain: number;
  /** Who gives way when it gets crowded: the lower number. */
  readonly rank: number;
  /** Shortest time between two starts, in seconds. */
  readonly gap: number;
  /** Random change of pitch, in semitones either way, and of level, in dB either way. */
  readonly vary: number;
  readonly sway: number;
  /** How far music and ambience step back while it plays, in dB. */
  readonly duck: number;
  /** Counts towards the crowd that makes everything in it quieter. */
  readonly crowd: boolean;
}

const cue = (group: Group, gain: number, rank: number, gap: number, more: Partial<Cue> = {}): Cue => ({
  group,
  bus: group === 'place' ? 'ambience' : 'effects',
  gain,
  rank,
  gap,
  vary: 0.8,
  sway: 1.2,
  duck: 0,
  crowd: group === 'bite' || group === 'matter' || group === 'people',
  ...more,
});

/** Tunes keep their pitch, or they would clash with the music. */
const tuned = { vary: 0, sway: 0 };

export const CUES = {
  // The throat, small to large.
  'eat-s': cue('bite', -9, 2, 0.1),
  'eat-m': cue('bite', -5, 3, 0.14),
  'eat-l': cue('bite', -1, 5, 0.28, { duck: 2 }),
  // What it was made of.
  'metal-s': cue('matter', -12, 1, 0.14),
  'metal-m': cue('matter', -7, 2, 0.18),
  'metal-l': cue('matter', -2, 4, 0.35),
  'wood-s': cue('matter', -12, 1, 0.14),
  'wood-m': cue('matter', -8, 2, 0.18),
  'wood-l': cue('matter', -2, 4, 0.35),
  'glass-s': cue('matter', -14, 1, 0.14),
  'glass-m': cue('matter', -9, 2, 0.18),
  'glass-l': cue('matter', -3, 4, 0.35),
  'stone-s': cue('matter', -12, 1, 0.14),
  'stone-m': cue('matter', -8, 2, 0.18),
  'stone-l': cue('matter', -1, 4, 0.35),
  'leaf-s': cue('matter', -13, 1, 0.14),
  'leaf-m': cue('matter', -8, 2, 0.18),
  'leaf-l': cue('matter', -4, 4, 0.35),
  'soft-s': cue('matter', -11, 1, 0.14),
  'water-s': cue('matter', -11, 1, 0.14),
  'water-l': cue('matter', -3, 4, 0.35),
  people: cue('people', -9, 3, 0.18, { vary: 1.6 }),
  'people-many': cue('people', -7, 4, 0.9, { vary: 1 }),
  scream: cue('people', -9, 3, 0.7, { vary: 1.5 }),
  gasp: cue('people', -15, 1, 0.9, { vary: 1.8 }),
  tumble: cue('street', -14, 2, 0.4),
  clatter: cue('street', -17, 1, 0.3, { vary: 1.5 }),
  woof: cue('beast', -15, 2, 1.5, { vary: 2 }),
  photo: cue('street', -21, 0, 1.5),
  bonk: cue('street', -10, 2, 0.2),
  // At the edge of the hole.
  scrape: cue('rim', -12, 2, 0.5),
  'tip-wood': cue('rim', -10, 2, 0.6),
  'tip-metal': cue('rim', -10, 2, 0.6),
  grow: cue('rim', -7, 4, 0.6),
  // Rewards and warnings.
  level: cue('tune', -2, 8, 0.8, { ...tuned, duck: 6 }),
  meal: cue('tune', -3, 7, 1.5, { ...tuned, duck: 6 }),
  chain: cue('tune', -15, 1, 0.1, tuned),
  win: cue('tune', -1, 9, 2, { ...tuned, duck: 8 }),
  closed: cue('tune', -1, 9, 2, { ...tuned, duck: 12 }),
  dawn: cue('tune', -7, 6, 3, { ...tuned, duck: 3 }),
  gulp: cue('bite', 1, 9, 0.3, { duck: 4, vary: 0.5, crowd: false }),
  'gulp-empty': cue('bite', -7, 6, 0.3, { crowd: false }),
  hunger: cue('desk', -5, 6, 3, { duck: 2 }),
  heart: cue('desk', -9, 5, 0.6, { vary: 0, sway: 0.5 }),
  // The Department.
  pour: cue('team', -7, 4, 0.6),
  splat: cue('team', -3, 6, 0.25, { duck: 2 }),
  fall: cue('team', -8, 6, 0.5, { vary: 0.5 }),
  'lid-hit': cue('team', 0, 8, 0.4, { duck: 5 }),
  'lid-miss': cue('team', -4, 6, 0.3, { duck: 2 }),
  siren: cue('team', -9, 7, 4, { vary: 0, duck: 2 }),
  stake: cue('team', -11, 3, 0.08),
  links: cue('team', -8, 5, 0.8),
  plop: cue('team', -2, 8, 0.4, { duck: 4 }),
  hooked: cue('team', -4, 7, 0.4, { duck: 3 }),
  strain: cue('team', -10, 4, 0.7),
  snap: cue('team', -4, 7, 0.3, { duck: 2 }),
  crunch: cue('team', -3, 7, 0.2, { duck: 2 }),
  crash: cue('team', 1, 9, 0.5, { duck: 6 }),
  rumble: cue('team', -6, 5, 1),
  // The street.
  horn: cue('street', -14, 2, 0.5, { vary: 1.2 }),
  toot: cue('street', -13, 2, 1),
  brake: cue('street', -14, 2, 2.5, { vary: 1.2 }),
  car: cue('street', -21, 0, 1.2, { vary: 1.5 }),
  air: cue('street', -16, 1, 1.5),
  doors: cue('street', -14, 1, 1.5),
  'train-horn': cue('street', -8, 5, 3, { vary: 0.3 }),
  'tram-bell': cue('street', -17, 2, 12, { vary: 0.2 }),
  steam: cue('street', -13, 2, 3),
  // Paper and buttons.
  click: cue('desk', -15, 6, 0.04, { vary: 0.4 }),
  back: cue('desk', -15, 6, 0.04, { vary: 0.4 }),
  slide: cue('desk', -18, 3, 0.05, { vary: 0.4 }),
  cards: cue('desk', -8, 6, 0.3, { vary: 0.3 }),
  paper: cue('desk', -11, 4, 0.2),
  stamp: cue('desk', -4, 7, 0.15, { vary: 0.3, duck: 1 }),
  notice: cue('desk', -11, 5, 0.5),
  // In the country.
  moo: cue('beast', -13, 2, 1.2, { vary: 1.5 }),
  baa: cue('beast', -14, 2, 0.8, { vary: 2 }),
  oink: cue('beast', -14, 2, 0.6, { vary: 1.5 }),
  cluck: cue('beast', -16, 1, 0.6, { vary: 1.5 }),
  neigh: cue('beast', -12, 3, 1.5, { vary: 1 }),
  // Now and then, somewhere around.
  bird: cue('place', -20, 1, 2, { vary: 1.2, sway: 3 }),
  cricket: cue('place', -26, 1, 1.5, { vary: 1, sway: 3 }),
  crow: cue('place', -23, 1, 4, { vary: 1, sway: 3 }),
  owl: cue('place', -16, 1, 8),
  gull: cue('place', -21, 1, 5, { sway: 3 }),
  ship: cue('place', -18, 1, 25, { vary: 0.3 }),
  cheer: cue('place', -14, 2, 6),
  // The bird of a clock as large as a house.
  cuckoo: cue('beast', -9, 4, 0.25, { vary: 0.2, sway: 0.5 }),
} satisfies Record<string, Cue>;

export type CueName = keyof typeof CUES;

// Swallowing

export type Matter = 'metal' | 'wood' | 'glass' | 'stone' | 'leaf' | 'soft' | 'water';
type Size = 's' | 'm' | 'l';

/** The sound of a material, for each size. Something that has no sound of its own for a size borrows the nearest. */
export const MATTER: Readonly<Record<Matter, Readonly<Record<Size, CueName>>>> = {
  metal: { s: 'metal-s', m: 'metal-m', l: 'metal-l' },
  wood: { s: 'wood-s', m: 'wood-m', l: 'wood-l' },
  glass: { s: 'glass-s', m: 'glass-m', l: 'glass-l' },
  stone: { s: 'stone-s', m: 'stone-m', l: 'stone-l' },
  leaf: { s: 'leaf-s', m: 'leaf-m', l: 'leaf-l' },
  soft: { s: 'soft-s', m: 'soft-s', l: 'leaf-m' },
  water: { s: 'water-s', m: 'water-s', l: 'water-l' },
};

const BY_CATEGORY: Readonly<Record<Category, Matter | null>> = { street: 'metal', people: null, animals: 'soft', nature: 'leaf', vehicles: 'metal', rail: 'metal', buildings: 'stone', civic: 'metal' };

/** What single objects are made of, where that differs from the rest of their category. */
export const OF: Readonly<Partial<Record<ArchKey, Matter>>> = {
  boxes: 'soft',
  bag: 'soft',
  cone: 'soft',
  bench: 'wood',
  planter: 'stone',
  table: 'wood',
  stall: 'wood',
  kiosk: 'wood',
  busstop: 'glass',
  tramshelter: 'glass',
  tramdeck: 'stone',
  straittramdeck: 'stone',
  straittramramp: 'stone',
  straittramsign: 'metal',
  straittramboard: 'metal',
  straittramshelter: 'glass',
  straittramlamp: 'glass',
  solarshelter: 'glass',
  busdeck: 'soft',
  busramp: 'soft',
  lanekerb: 'soft',
  medianbed: 'soft',
  barrel: 'wood',
  pallet: 'wood',
  crate: 'wood',
  fence: 'wood',
  statue: 'stone',
  fountain: 'water',
  rock: 'stone',
  crag: 'stone',
  log: 'wood',
  scarecrow: 'wood',
  beehive: 'wood',
  tent: 'soft',
  backpack: 'soft',
  washline: 'soft',
  campfire: 'wood',
  pumpkin: 'soft',
  coop: 'wood',
  barn: 'wood',
  greenhouse: 'glass',
  windmill: 'wood',
  boat: 'water',
  barge: 'water',
  buoy: 'metal',
  post: 'wood',
  jetty: 'wood',
  gull: 'soft',
  swan: 'soft',
  lilies: 'water',
  shoal: 'water',
  dolphin: 'water',
  whale: 'water',
  rowboat: 'wood',
  pedalo: 'water',
  sailboat: 'wood',
  tug: 'metal',
  trawler: 'wood',
  ferry: 'metal',
  freighter: 'metal',
  containership: 'metal',
  carferry: 'metal',
  rigoletto: 'metal',
  rigopoppa: 'metal',
  roundcar: 'metal',
  boxbay: 'metal',
  ferryflap: 'metal',
  quaycrane: 'metal',
  yardcrane: 'metal',
  platform: 'stone',
  centralebay: 'stone',
  portal: 'stone',
  station: 'stone',
  terminus: 'stone',
  shed: 'wood',
  cabin: 'wood',
  house: 'wood',
  gazebo: 'wood',
  warehouse: 'metal',
  tank: 'metal',
  silo: 'metal',
  crane: 'metal',
  stake: 'wood',
  trestle: 'wood',
  riser: 'stone',
  zonepost: 'metal',
  balloon: 'wood',
  tender: 'metal',
  office: 'glass',
  tower: 'glass',
  spire: 'glass',
  beertable: 'wood',
  menuboard: 'wood',
  garland: 'glass',
  pizza: 'soft',
  doughnut: 'soft',
  burger: 'soft',
  gelato: 'soft',
  taco: 'soft',
  maki: 'soft',
  loaf: 'soft',
  awning: 'soft',
  bigtent: 'soft',
  pitchsign: 'wood',
  reception: 'wood',
  canoe: 'wood',
  coolbox: 'soft',
  playtower: 'wood',
  inn: 'wood',
  farmshop: 'wood',
  fishgrill: 'wood',
  diner: 'metal',
  supermarket: 'glass',
  mall: 'glass',
  cinema: 'glass',
  fuelshop: 'glass',
  icekiosk: 'wood',
  flowerkiosk: 'wood',
  marketstall: 'wood',
  xmasstall: 'wood',
  chestnuts: 'metal',
  timberhouse: 'wood',
  townwall: 'stone',
  walltower: 'stone',
  towngate: 'stone',
  belfry: 'stone',
  keep: 'stone',
  roundtower: 'stone',
  chapel: 'stone',
  stonehouse: 'stone',
  banner: 'soft',
  well: 'stone',
  pretzelcart: 'wood',
  pretzel: 'soft',
  chalet: 'wood',
  onionchurch: 'stone',
  duomofront: 'stone',
  duomonave: 'stone',
  duomoaisle: 'stone',
  duomotransept: 'stone',
  duomoapse: 'stone',
  duomoarch: 'stone',
  duomowing: 'stone',
  duomogate: 'stone',
  duomotreasury: 'stone',
  immacolata: 'stone',
  duomotower: 'stone',
  orion: 'stone',
  zancafront: 'stone',
  quaybay: 'stone',
  quaydoor: 'stone',
  centralefront: 'stone',
  centraledoor: 'stone',
  centraleside: 'stone',
  centralehall: 'stone',
  centraleroof: 'stone',
  marittimabay: 'stone',
  marittimagate: 'stone',
  marittimablock: 'stone',
  marittimahead: 'stone',
  zancawing: 'stone',
  zancaglass: 'stone',
  zancaend: 'stone',
  zancaside: 'stone',
  squarewall: 'stone',
  yardrail: 'metal',
  yardsteps: 'stone',
  bankwall: 'stone',
  bankstair: 'stone',
  plainwall: 'stone',
  wallfountain: 'stone',
  stonelion: 'stone',
  pierstatue: 'stone',
  senatefountain: 'stone',
  catalani: 'stone',
  parkrail: 'metal',
  parkgate: 'metal',
  longplanter: 'stone',
  noticeboard: 'wood',
  camerapole: 'metal',
  rodcluster: 'metal',
  bust: 'stone',
  rockgrotto: 'stone',
  papyrus: 'soft',
  turtle: 'soft',
  goldfish: 'soft',
  pigeon: 'soft',
  aquarium: 'stone',
  aviary: 'metal',
  playtower2: 'wood',
  playslide: 'metal',
  kidride: 'metal',
  triplelamp: 'metal',
  alemanna: 'stone',
  wallrail: 'stone',
  oldwall: 'stone',
  stonebasin: 'stone',
  drydock: 'stone',
  slipway: 'stone',
  shiphall: 'metal',
  steelplates: 'metal',
  hullsection: 'metal',
  basewall: 'stone',
  basegate: 'metal',
  basewing: 'stone',
  bastion: 'stone',
  rampart: 'stone',
  rampartgap: 'stone',
  rampartcorner: 'stone',
  polveriera: 'stone',
  rovina: 'stone',
  bifora: 'stone',
  lettera: 'stone',
  fortwall: 'stone',
  cristore: 'stone',
  matagrifone: 'stone',
  cristostair: 'stone',
  cristoclimb: 'stone',
  montaltofront: 'stone',
  montaltobody: 'stone',
  giulianofront: 'stone',
  giulianocross: 'stone',
  giulianoapse: 'stone',
  francescofront: 'stone',
  francesconave: 'stone',
  francescoapse: 'stone',
  veronafront: 'stone',
  veronabrick: 'stone',
  veronawing: 'stone',
  maltachurch: 'stone',
  maltagate: 'metal',
  prefettfront: 'stone',
  prefettend: 'stone',
  prefettwing: 'stone',
  prefettcorner: 'stone',
  prefettback: 'stone',
  carminefront: 'stone',
  carminecross: 'stone',
  carmineback: 'stone',
  carminetower: 'stone',
  carmineconvent: 'stone',
  salvatorefront: 'stone',
  salvatorenave: 'stone',
  salvatoredome: 'stone',
  salvatoreback: 'stone',
  caterinafront: 'stone',
  caterinanave: 'stone',
  caterinadome: 'stone',
  caterinaback: 'stone',
  caterinatower: 'stone',
  antoniofront: 'stone',
  antonionave: 'stone',
  antonioapse: 'stone',
  altarino: 'stone',
  roughwall: 'stone',
  groundlamp: 'metal',
  tilepath: 'stone',
  nettuno: 'stone',
  sanraineri: 'stone',
  teatrofront: 'stone',
  travertine: 'stone',
  galleriafront: 'stone',
  gallerywest: 'stone',
  galleryeast: 'stone',
  gallerydome: 'glass',
  galleryarm: 'glass',
  galleryhouse: 'stone',
  leonifront: 'stone',
  leonibay: 'stone',
  leoniside: 'stone',
  leonirear: 'stone',
  leonimid: 'stone',
  leoniglass: 'stone',
  postefront: 'stone',
  postebay: 'stone',
  posteblock: 'stone',
  postewing: 'stone',
  postecourt: 'stone',
  zancacurve: 'stone',
  leoninorth: 'stone',
  leoniend: 'stone',
  leonistub: 'stone',
  masotto: 'stone',
  seafountain: 'stone',
  whitedisc: 'stone',
  archwing: 'stone',
  fieratower: 'stone',
  fierahall: 'stone',
  fieracanopy: 'stone',
  fierawalk: 'stone',
  fierahouse: 'stone',
  fieradeck: 'stone',
  fierapavilion: 'stone',
  woodpile: 'wood',
  maypole: 'wood',
  cheesestand: 'wood',
  cheesewheel: 'soft',
  gingerhouse: 'soft',
  sleigh: 'wood',
  giftpile: 'soft',
  gift: 'soft',
  candycane: 'glass',
  cocoastand: 'wood',
  nutcracker: 'wood',
  turbinehall: 'metal',
  solarpanel: 'glass',
  solarrow: 'glass',
  reactor: 'stone',
  inverter: 'metal',
  trashheap: 'soft',
  sandpile: 'soft',
  bricks: 'stone',
  hospital: 'glass',
  prisonwall: 'stone',
  zoowall: 'stone',
  zoomural: 'stone',
  zooservice: 'wood',
  prisongate: 'stone',
  grandstand: 'metal',
  football: 'soft',
  basketball: 'soft',
  visitors: 'glass',
  crypt: 'stone',
  grave: 'stone',
  ghost: 'soft',
  hangar: 'metal',
  controltower: 'glass',
  windsock: 'soft',
  burgersign: 'metal',
  conesign: 'metal',
  doughnutsign: 'metal',
  pizzasign: 'glass',
  pylon: 'metal',
  parksign: 'metal',
  fashionshop: 'glass',
  toyshop: 'glass',
  soundshop: 'glass',
  gardenshop: 'glass',
  mallgate: 'glass',
  mallend: 'glass',
  glassroof: 'glass',
  mallfountain: 'stone',
  clothesrack: 'soft',
  woolball: 'soft',
  woolroof: 'wood',
  yarn: 'soft',
  cuckoohouse: 'wood',
  cuckoobird: 'wood',
  domino: 'stone',
  prideboard: 'wood',
  motorhall: 'metal',
  helihangar: 'metal',
  corkworks: 'stone',
  bigcork: 'wood',
  guardhut: 'wood',
  bigstamp: 'wood',
  hqwing: 'stone',
  hqarchive: 'stone',
  hqtower: 'stone',
};

export const matterOf = (key: ArchKey, cat: Category): Matter | null => OF[key] ?? BY_CATEGORY[cat];

/** What animals say. */
export const VOICE: Readonly<Partial<Record<ArchKey, CueName>>> = { cow: 'moo', sheep: 'baa', pig: 'oink', hen: 'cluck', horse: 'neigh' };

/**
 * How heavy a mouthful sounds, 0 to 1. Mostly how much of the hole it fills, partly how large it really is: a car is a feast
 * for a small hole and a crumb for a large one, but never quite the same crumb as a soda can.
 */
export function weight(need: number, ratio: number): number {
  const real = Math.min(1, Math.max(0, Math.log2(need / 0.2) / 6));
  return Math.min(1, Math.max(0, 0.68 * Math.min(1, ratio) + 0.32 * real));
}

export const sizeOf = (w: number): Size => (w < 0.4 ? 's' : w < 0.66 ? 'm' : 'l');

/** Speed of a take: within each size it goes on falling with the weight, so heavier is always lower. */
export function deepen(w: number): number {
  const [from, to] = w < 0.4 ? [0, 0.4] : w < 0.66 ? [0.4, 0.66] : [0.66, 1];
  return 2 ** ((2.5 - (5 * (w - from)) / (to - from)) / 12);
}

/** Which of the eight rising notes a chain has reached. It stops at the top instead of climbing out of hearing. */
export function rung(chain: number): number {
  const i = Math.floor((chain - 3) / 2);
  return i < 0 ? -1 : i < 6 ? i : 5 + ((i - 5) % 3);
}

// Loops

/** What the loops need to know about the moment, all from 0 to 1. */
export interface Scene {
  /** How large the hole has become, how closely it is watched, and how dark it is. */
  size: number;
  danger: number;
  night: number;
  /** How much there is around of each. */
  people: number;
  green: number;
  water: number;
  traffic: number;
  /** Height of the view: wind and distance come in as the hole grows. */
  height: number;
  /** Wind of the season, and how much a cover of snow swallows. */
  gusts: number;
  snow: number;
}

export const LAYERS = ['base', 'calm', 'size', 'danger', 'night'] as const;
export type Layer = (typeof LAYERS)[number];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How loud each layer of the music is. The tune makes room for danger, and at night another one takes over. */
export function layers(s: Scene): Record<Layer, number> {
  const danger = smooth(0.25, 0.8, s.danger);
  return {
    base: 1 - 0.3 * s.night * (1 - danger),
    calm: (1 - danger) * (1 - 0.85 * s.night),
    size: smooth(0.15, 0.75, s.size),
    danger,
    night: s.night * (1 - 0.6 * danger),
  };
}

interface Bed {
  /** Level in dB at full strength. */
  readonly gain: number;
  readonly when: (s: Scene) => number;
}

/** Ambience that is always there, more or less of it. A new area is one more line. */
export const BEDS = {
  city: { gain: -21, when: (s) => (0.35 + 0.65 * s.traffic) * (1 - 0.45 * s.night) * (1 - 0.4 * s.snow) },
  crowd: { gain: -23, when: (s) => s.people * (1 - 0.7 * s.night) * (1 - 0.6 * s.height) },
  wind: { gain: -23, when: (s) => Math.min(1, 0.15 + 0.85 * s.height + 0.45 * s.gusts) },
  water: { gain: -22, when: (s) => s.water * (1 - 0.5 * s.height) },
  night: { gain: -25, when: (s) => s.night * (0.35 + 0.65 * s.green) * (1 - 0.8 * s.snow) },
} satisfies Record<string, Bed>;

export type BedName = keyof typeof BEDS;

/** Loops that belong to a thing in the city, heard while it is near. */
export const NEAR = {
  helicopter: { gain: -10 },
  mixer: { gain: -16 },
  engine: { gain: -20 },
  train: { gain: -12 },
  crossing: { gain: -17 },
  fire: { gain: -18 },
  'siren-high': { gain: -19 },
  'siren-low': { gain: -18 },
  stands: { gain: -11 },
} satisfies Record<string, { readonly gain: number }>;

export type NearName = keyof typeof NEAR;
