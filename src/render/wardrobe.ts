/**
 * Who somebody is: age, build, colours, clothes, and what they usually carry and do. One number
 * decides all of it, so a person looks the same whenever they come back into view.
 *
 * Whatever a person is (expression, skin, hair, covered head, beard, glasses, build, face) comes
 * from a number of its own, so no trait can lean on the job or the place. Only nature joins two of
 * them: deep skin mostly goes with dark hair. Clothes come from a generator that runs on, and only
 * they know about the job.
 */
import { Rng, hash, hash01 } from '../core/rng';
import { ROLES, ageOf, type Age, type Aid, type Held, type Role } from '../sim/folk';
import type { ClipName } from './gait';
import { DYE, DYES, type Colour, type Wear } from './tailor';

/** How somebody comes across: as a woman, as a man, or not clearly as either. */
export const EXPRESSIONS = ['woman', 'man', 'either'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export interface Look {
  seed: number;
  role: Role;
  age: Age;
  expression: Expression;
  /** Height, 1 is 1.8 m. */
  size: number;
  /** Thickness of the body, width of the shoulders, size of the head, all around 1. */
  girth: number;
  wide: number;
  head: number;
  dyes: Colour[];
  /** What is on the head: their own hair, or what covers it. */
  hair: Wear['hair'] | null;
  /** Their own hair, whatever is worn over it. Null for none. */
  mane: Wear['hair'] | null;
  /** Shape of nose, eyes, mouth and brows, 16 bits, see figures.ts. */
  features: number;
  face: Wear['face'] | null;
  skirt: Wear['skirt'] | null;
  load: Wear['load'] | null;
  aid: Aid;
  /** How this person walks when nothing is the matter. */
  gait: ClipName;
}

export interface Habit {
  item: Wear['item'];
  /** Gesture while walking or standing. */
  hold: ClipName;
  /** Gesture while there is no time for it. */
  idle?: ClipName;
}

/** What each thing looks like, and how it is held. */
export const HABITS: Readonly<Record<Exclude<Held, 'none'>, Habit>> = {
  phone: { item: 'phone', hold: 'text' },
  call: { item: 'phone', hold: 'call' },
  film: { item: 'phone', hold: 'film' },
  bag: { item: 'bag', hold: 'carry' },
  groceries: { item: 'groceries', hold: 'carry' },
  coffee: { item: 'coffee', hold: 'sip' },
  newspaper: { item: 'newspaper', hold: 'read' },
  suitcase: { item: 'suitcase', hold: 'trolley' },
  briefcase: { item: 'briefcase', hold: 'carry' },
  flowers: { item: 'flowers', hold: 'bouquet' },
  hammer: { item: 'hammer', hold: 'carry' },
  balloon: { item: 'balloon', hold: 'balloon' },
  icecream: { item: 'icecream', hold: 'lick' },
  camera: { item: 'camera', hold: 'photo', idle: 'carry' },
  parcel: { item: 'parcel', hold: 'parcel' },
  book: { item: 'book', hold: 'carry' },
  broom: { item: 'broom', hold: 'shoulder' },
  hoe: { item: 'hoe', hold: 'shoulder' },
  rod: { item: 'rod', hold: 'cast' },
};

const SKIN = ['skin0', 'skin1', 'skin2', 'skin3', 'skin4', 'skin5', 'skin6', 'skin7', 'skin8'] as const;
const DARK_HAIR = ['black', 'black', 'black', 'coffee', 'coffee', 'brown'] as const;
const LIGHT_HAIR = ['black', 'coffee', 'brown', 'brown', 'chestnut', 'chestnut', 'ginger', 'sand', 'blond', 'ash'] as const;
const GREY_HAIR = ['ash', 'silver', 'silver', 'snow'] as const;

/** Hair styles, and how often women, men and others wear them. */
const MANES: readonly (readonly [Wear['hair'] | null, number, number, number])[] = [
  ['crop', 6, 14, 8],
  ['buzz', 2, 11, 6],
  ['quiff', 1, 8, 4],
  ['bob', 10, 2, 7],
  ['long', 12, 5, 8],
  ['tail', 9, 4, 6],
  ['bun', 8, 4, 6],
  ['curls', 9, 9, 10],
  ['curlsLong', 8, 3, 6],
  ['coils', 6, 11, 9],
  ['afro', 7, 7, 8],
  ['puffs', 6, 2, 5],
  ['locs', 6, 8, 8],
  ['braids', 9, 5, 7],
  ['cornrows', 5, 7, 6],
  ['plaits', 5, 1, 3],
  // These two come with the years.
  ['crown', 0, 4, 1],
  [null, 1, 4, 3],
];

/** What covers a head for faith or custom, and how often for women, men and others. */
const COVERS = [
  ['scarf', 6, 0, 3],
  ['wrap', 3, 1, 3],
  ['turban', 1, 4, 2],
  ['kippah', 1, 4, 2],
] as const;
const CLOTH_COVERS = ['cream', 'rose', 'sea', 'navy', 'lilac', 'sage', 'wine', 'sky', 'mustard', 'white', 'ink', 'orange'] as const;

const TOPS = ['white', 'cream', 'grey', 'navy', 'denim', 'sky', 'mint', 'sage', 'forest', 'olive', 'mustard', 'sun', 'orange', 'coral', 'red', 'wine', 'pink', 'rose', 'lilac', 'violet', 'sea', 'tan'] as const;
const COATS = ['camel', 'tan', 'navy', 'slate', 'forest', 'wine', 'mustard', 'grey', 'coral', 'sea', 'olive', 'night', 'cream', 'red'] as const;
const TROUSERS = ['denim', 'denim', 'wash', 'navy', 'night', 'slate', 'grey', 'tan', 'earth', 'olive', 'ink', 'stone', 'wine'] as const;
const SUITS = ['navy', 'slate', 'night', 'grey', 'camel', 'stone', 'ink'] as const;
const BRIGHT = ['red', 'sun', 'sea', 'lilac', 'orange', 'mint', 'pink', 'sky', 'mustard', 'coral'] as const;
const SHOES = ['ink', 'earth', 'camel', 'night', 'white', 'red', 'grey'] as const;
const LEATHER = ['earth', 'camel', 'ink', 'tan', 'wine'] as const;
const TIGHTS = ['night', 'ink', 'earth', 'slate', 'wine'] as const;

/** Hair that hangs or stands out: under a cap it shows at the back, under wool down the neck. */
const LONG: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['long', 'tail', 'bob', 'bun', 'curls', 'curlsLong', 'locs', 'braids', 'plaits', 'puffs', 'capTail', 'sunhat']);
/** Coverings that go with long sleeves and covered legs. */
const MODEST: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['scarf', 'helmetScarf', 'peakedScarf']);

/** The entry of a weighted list that `u` (0 to 1) points at. */
function weighted<T>(list: readonly T[], weight: (t: T) => number, u: number): T {
  let left = u * list.reduce((sum, t) => sum + weight(t), 0);
  return list.find((t) => (left -= weight(t)) < 0) ?? list[list.length - 1]!;
}

export function dress(seed: number, role: Role = ROLES[hash(seed, 11) % ROLES.length]!, aid: Aid = 'none', age: Age = ageOf(seed, role, aid)): Look {
  const r = new Rng(hash(seed, 7));
  // The first number is the one that decides the age.
  r.next();
  const child = age === 'child';
  const old = age === 'old';

  // Who they are. Every line has its own number.
  const own = (k: number): number => hash01(seed, k);
  const u = own(101);
  const expression: Expression = u < 0.4 ? 'woman' : u < 0.8 ? 'man' : 'either';
  const column = EXPRESSIONS.indexOf(expression) as 0 | 1 | 2;
  const by = <T>(woman: T, man: T, either: T): T => [woman, man, either][column]!;
  const tone = Math.floor(own(102) * SKIN.length);
  const skin = SKIN[tone]!;
  const [mane] = weighted(MANES, (m) => (m[0] === 'crown' ? (old ? 4 : 0) : m[0] === null && child ? 0 : m[0] === null && old ? 2 : 1) * m[column + 1 as 1 | 2 | 3], own(103));
  const natural = tone > 5 ? (own(104) < 0.92 ? DARK_HAIR : LIGHT_HAIR) : tone > 2 ? (own(104) < 0.6 ? DARK_HAIR : LIGHT_HAIR) : LIGHT_HAIR;
  const locks: Colour = old && own(105) < 0.85 ? GREY_HAIR[Math.floor(own(106) * GREY_HAIR.length)]! : !child && own(105) > 0.96 ? (own(106) < 0.5 ? 'plum' : 'teal') : natural[Math.floor(own(106) * natural.length)]!;
  const cover = own(107) < 0.1 ? weighted(COVERS, (c) => c[column + 1 as 1 | 2 | 3], own(108))[0] : null;
  const bearded = !child && own(109) < by(0, 0.35, 0.1);
  const sighted = own(110) < (old ? 0.5 : 0.17);
  const span = (k: number, lo: number, hi: number): number => lo + (hi - lo) * own(k);

  const look: Look = {
    seed,
    role,
    age,
    expression,
    size: child ? span(111, 0.6, 0.8) : (old ? span(111, 0.87, 0.97) : span(111, 0.92, 1.05)) * by(0.965, 1.01, 0.988),
    girth: child ? span(112, 0.92, 1.06) : own(113) < 0.2 ? span(112, 1.15, 1.32) : span(112, 0.9, 1.12),
    wide: child ? 0.94 : span(114, by(0.9, 0.98, 0.94), by(1, 1.1, 1.05)),
    head: child ? span(115, 1.22, 1.34) : span(115, 1.0, 1.08),
    dyes: new Array<Colour>(DYES).fill('white'),
    hair: cover ?? mane,
    mane,
    features: hash(seed, 116) >>> 16,
    face: bearded ? (sighted ? 'beardGlasses' : own(117) < 0.22 ? 'moustache' : 'beard') : sighted ? 'glasses' : null,
    skirt: null,
    load: null,
    aid,
    gait: child ? 'skip' : aid === 'stick' ? 'hobble' : old && r.chance(0.5) ? 'shuffle' : r.pick(['walk', 'walk', 'stroll'] as const),
  };
  const set = (dyes: Partial<Record<keyof typeof DYE, Colour>>): void => {
    for (const [k, c] of Object.entries(dyes)) look.dyes[DYE[k as keyof typeof DYE]] = c;
  };
  const top = (c: Colour, front: Colour = c, long = true, half = true): void => set({ top: c, front, sleeve: half ? c : skin, cuff: long ? c : skin });
  const legs = (c: Colour, long = true): void => set({ thigh: c, shin: long ? c : skin });
  /** A hat of the job, for some. Whoever covers their head already keeps that. */
  const hat = (piece: Wear['hair'], chance = 1): void => {
    if (r.chance(chance) && !cover) look.hair = piece;
  };
  const long = mane !== null && LONG.has(mane);
  const cap: Wear['hair'] = long ? 'capTail' : 'cap';
  const wool: Wear['hair'] = long ? 'beanieLong' : 'beanie';

  set({ skin, hair: locks, shoe: r.pick(SHOES), hat: r.pick(BRIGHT), item: r.pick(BRIGHT) });

  switch (role) {
    case 'casual':
    case 'shopper':
    case 'smart':
      everyday();
      break;
    case 'office': {
      const suit = r.pick(SUITS);
      top(suit, 'white');
      if (r.chance(by(0.45, 0.03, 0.2))) {
        look.skirt = 'knee';
        set({ skirt: suit });
        legs(skin);
      } else {
        look.skirt = r.chance(0.3) ? 'coat' : 'jacket';
        legs(r.chance(0.75) ? suit : r.pick(SUITS));
      }
      look.load = r.pick(['tie', 'sling', 'lanyard'] as const);
      set({ shoe: r.pick(['ink', 'earth', 'camel'] as const), hat: look.load === 'sling' ? r.pick(LEATHER) : r.pick(['red', 'sea', 'mustard', 'wine', 'violet'] as const), item: r.pick(LEATHER) });
      if (look.gait !== 'shuffle') look.gait = 'brisk';
      break;
    }
    case 'tourist':
      top(r.pick(BRIGHT), undefined, false);
      legs(r.pick(['tan', 'stone', 'denim', 'sage', 'cream'] as const), r.chance(0.35));
      hat(long ? r.pick(['sunhat', 'capTail'] as const) : r.pick(['cap', 'bucket', 'straw'] as const), 0.55);
      if (r.chance(0.55) && !bearded) look.face = 'shades';
      look.load = r.chance(0.75) ? 'rucksack' : 'sling';
      look.gait = child ? 'skip' : 'stroll';
      set({ hat: r.pick(['cream', 'red', 'sea', 'sun', 'forest', 'orange'] as const) });
      break;
    case 'builder': {
      const vest = r.pick(['hivis', 'hivis', 'lime'] as const);
      top(vest);
      const shirt = r.pick(['navy', 'grey', 'denim', 'slate'] as const);
      set({ sleeve: shirt, cuff: r.chance(0.5) ? shirt : skin, hat: r.pick(['sun', 'white', 'red', 'sky'] as const), shoe: r.pick(['camel', 'earth', 'ink'] as const) });
      legs(r.pick(['navy', 'earth', 'olive', 'slate'] as const));
      // A turban stays. A scarf or a wrap goes under the helmet.
      look.hair = cover === 'turban' ? cover : cover === 'scarf' || cover === 'wrap' ? 'helmetScarf' : 'helmet';
      look.load = 'stripes';
      look.gait = 'laden';
      break;
    }
    case 'farmer':
      top(r.pick(['red', 'denim', 'mustard', 'sage', 'cream', 'orange'] as const), undefined, r.chance(0.5));
      legs(r.pick(['denim', 'olive', 'earth'] as const));
      set({ skirt: look.dyes[DYE.thigh]!, hat: r.pick(['red', 'forest', 'navy', 'earth'] as const), shoe: r.pick(['forest', 'earth', 'ink'] as const) });
      set({ shin: look.dyes[DYE.shoe]! });
      look.skirt = 'apron';
      hat(r.chance(0.7) ? 'straw' : cap, 0.65);
      break;
    case 'fisher':
      top(r.pick(['mustard', 'sun', 'navy', 'cream'] as const));
      legs(r.pick(['mustard', 'olive', 'forest'] as const));
      set({ shoe: 'forest', shin: 'forest', hat: r.pick(['sage', 'navy', 'sun', 'red'] as const) });
      look.skirt = 'jacket';
      hat(r.pick(['bucket', wool, 'bucket'] as const), 0.65);
      break;
    case 'nurse': {
      const c = r.pick(['scrubs', 'sky', 'mint', 'white'] as const);
      top(c, undefined, false);
      legs(r.chance(0.6) ? c : 'white');
      look.skirt = 'tunic';
      look.load = 'lanyard';
      set({ shoe: 'white', hat: r.pick(['red', 'navy', 'sea'] as const) });
      look.gait = 'brisk';
      break;
    }
    case 'police':
      top('police', 'police', r.chance(0.6));
      legs('police');
      set({ hat: 'police', shoe: 'ink' });
      look.hair = cover === 'turban' ? cover : cover === 'scarf' || cover === 'wrap' ? 'peakedScarf' : 'peaked';
      look.load = 'belt';
      look.gait = 'stroll';
      break;
    case 'pupil': {
      const c = r.pick(['wine', 'navy', 'forest', 'red', 'sea', 'mustard'] as const);
      top(c, 'white');
      if (r.chance(by(0.55, 0.04, 0.3))) {
        look.skirt = 'mini';
        set({ skirt: r.pick(['slate', 'navy', 'wine'] as const), thigh: skin, shin: 'white' });
      } else legs(r.pick(['slate', 'navy', 'tan'] as const), r.chance(0.6));
      look.load = 'satchel';
      set({ hat: r.pick(BRIGHT), shoe: r.pick(['ink', 'white', 'red'] as const) });
      break;
    }
    case 'sport': {
      const c = r.pick(BRIGHT);
      top(c, undefined, false, r.chance(0.6));
      legs(r.pick(['ink', 'navy', 'violet', 'slate'] as const), r.chance(0.5));
      set({ shoe: r.pick(['lime', 'white', 'orange', 'coral'] as const), hat: r.pick(BRIGHT) });
      hat(cap, 0.25);
      look.gait = 'jog';
      break;
    }
    case 'cleaner':
      top(r.pick(['orange', 'forest', 'sea'] as const));
      legs(look.dyes[DYE.top]!);
      set({ hat: look.dyes[DYE.top]!, shoe: 'ink' });
      hat(cap, 0.55);
      look.load = 'stripes';
      break;
    case 'courier':
      top(r.pick(['earth', 'red', 'sun', 'violet'] as const), undefined, r.chance(0.4));
      legs(r.chance(0.5) ? 'ink' : look.dyes[DYE.top]!, r.chance(0.6));
      set({ hat: look.dyes[DYE.top]! });
      hat(cap, 0.6);
      look.gait = 'brisk';
      break;
  }
  // The colour of what covers the head. Under a helmet or a cap it takes the place of the hair.
  if (cover) {
    const c = r.pick(CLOTH_COVERS);
    if (look.hair === 'helmetScarf' || look.hair === 'peakedScarf') {
      set({ hair: c });
      // Nothing but the scarf has that colour.
      if (bearded) look.face = sighted ? 'glasses' : null;
    } else if (look.hair === cover) set({ hat: c });
  }
  if (look.hair !== null && MODEST.has(look.hair)) {
    const { dyes } = look;
    if (dyes[DYE.sleeve] === skin) dyes[DYE.sleeve] = dyes[DYE.top]!;
    if (dyes[DYE.cuff] === skin) dyes[DYE.cuff] = dyes[DYE.sleeve]!;
    if (look.skirt === 'mini') look.skirt = 'long';
    if (dyes[DYE.thigh] === skin) dyes[DYE.thigh] = r.pick(TIGHTS);
    if (dyes[DYE.shin] === skin) dyes[DYE.shin] = dyes[DYE.thigh]!;
    if (look.load === 'hood') look.load = null;
  }
  // Both sit on the same lap.
  if (aid === 'wheelchair' && look.skirt !== 'jacket' && look.skirt !== 'tunic') look.skirt = null;
  if (aid === 'wheelchair' && look.load !== 'hood' && look.load !== 'tie' && look.load !== 'stripes') look.load = null;
  if (aid === 'wheelchair' && look.dyes[DYE.thigh] === skin) legs(r.pick(TROUSERS));
  if (aid === 'dog') look.gait = 'walk';
  return look;

  /** What people wear when nobody tells them. */
  function everyday(): void {
    const cloth = r.pick(TOPS);
    const roll_ = r.next();
    legs(r.pick(TROUSERS), child ? r.chance(0.6) : r.chance(0.88));
    const skirted = by(0.36, 0.03, 0.18);
    if (roll_ < skirted) {
      // A dress, or a skirt with something else above it.
      const c = r.chance(0.55) ? cloth : r.pick(TOPS);
      const sleeves = r.next();
      top(cloth, undefined, sleeves < 0.3, sleeves < 0.75);
      look.skirt = child ? 'mini' : old || column === 1 ? r.pick(['knee', 'long'] as const) : r.pick(['knee', 'mini', 'long', 'knee'] as const);
      set({ skirt: c });
      legs(r.chance(0.3) ? r.pick(['night', 'ink', 'earth'] as const) : skin);
    } else if (roll_ < skirted + 0.06) {
      // A long robe, or a long shirt over trousers.
      top(cloth);
      look.skirt = r.pick(['long', 'coat', 'tunic'] as const);
      set({ skirt: cloth });
      legs(look.skirt === 'long' ? cloth : r.pick([cloth, 'cream', 'white', 'night'] as const));
    } else if (roll_ < 0.62) {
      const coat = r.pick(COATS);
      top(coat, cloth);
      look.skirt = child || r.chance(0.45) ? 'jacket' : 'coat';
      if (r.chance(0.35) && !look.face) look.face = 'shawl';
    } else if (roll_ < 0.8 && !old) {
      top(cloth);
      look.load = 'hood';
      if (r.chance(0.12) && !cover) {
        look.load = null;
        look.hair = 'hood';
        if (bearded) look.face = sighted ? 'glasses' : null;
      }
    } else top(cloth, undefined, r.chance(0.45));
    if (look.hair !== 'hood') {
      const h = r.next();
      if (h < 0.08) hat(wool);
      else if (h < 0.15) hat(r.pick([cap, 'beret', long ? 'sunhat' : 'cap'] as const));
    }
    if (!look.load && r.chance(0.3)) look.load = child ? 'satchel' : r.pick(['sling', 'sling', 'rucksack'] as const);
    if (look.load === 'sling') set({ hat: r.pick(LEATHER) });
  }
}

export type Climate = 'mild' | 'hot' | 'cool' | 'cold';

/** What a day like this asks for. */
export const climateOf = (cold: number, heat: number): Climate => (cold > 0.75 ? 'cold' : cold > 0.3 ? 'cool' : heat > 0.5 ? 'hot' : 'mild');

/** Clothes that go with a job and are not left at home because of the weather. */
const UNIFORM: ReadonlySet<Role> = new Set<Role>(['office', 'builder', 'farmer', 'fisher', 'nurse', 'police', 'cleaner', 'courier']);
/** Heads that need no wool on top. */
const COVERED: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['helmet', 'peaked', 'scarf', 'turban', 'wrap', 'kippah', 'helmetScarf', 'peakedScarf', 'hood', 'beanie', 'beanieLong']);

/** Dresses somebody for the weather: the same person, with less on or with more. */
export function suit(look: Look, climate: Climate): Look {
  if (climate === 'mild') return look;
  const r = new Rng(hash(look.seed, 9));
  const { role, age } = look;
  const dyes = [...look.dyes];
  const skin = dyes[DYE.skin]!;
  const out: Look = { ...look, dyes };
  const job = UNIFORM.has(role);
  const seated = look.aid === 'wheelchair';
  if (climate === 'hot') {
    if (job || (look.hair !== null && MODEST.has(look.hair))) return out;
    // Coats stay at home, and sleeves and trousers get short.
    if (look.skirt === 'coat' || look.skirt === 'jacket') {
      out.skirt = null;
      dyes[DYE.top] = dyes[DYE.sleeve] = dyes[DYE.front]!;
    }
    if (out.load === 'hood') out.load = null;
    if (out.face === 'shawl') out.face = r.chance(0.5) ? 'shades' : null;
    if (out.hair === 'beanie' || out.hair === 'beanieLong' || out.hair === 'hood') out.hair = out.mane;
    dyes[DYE.cuff] = skin;
    if (r.chance(0.25)) dyes[DYE.sleeve] = skin;
    if (r.chance(0.6)) dyes[DYE.shin] = skin;
    return out;
  }
  const deep = climate === 'cold';
  // Long sleeves first, and nobody has bare legs.
  if (dyes[DYE.sleeve] === skin) dyes[DYE.sleeve] = dyes[DYE.top]!;
  if (dyes[DYE.cuff] === skin) dyes[DYE.cuff] = dyes[DYE.sleeve]!;
  if (deep || r.chance(0.6)) {
    const tights = r.pick(TIGHTS);
    if (dyes[DYE.thigh] === skin) dyes[DYE.thigh] = tights;
    if (dyes[DYE.shin] === skin) dyes[DYE.shin] = dyes[DYE.thigh]!;
  }
  if (!job && role !== 'sport' && (deep || r.chance(0.55)) && (out.skirt === null || out.skirt === 'mini' || out.skirt === 'jacket')) {
    // Something warm over it all. What was worn before looks out at the front.
    const coat = r.pick(COATS);
    if (out.skirt !== 'jacket') dyes[DYE.front] = dyes[DYE.top]!;
    dyes[DYE.top] = dyes[DYE.sleeve] = dyes[DYE.cuff] = coat;
    out.skirt = seated || age === 'child' || r.chance(0.4) ? 'jacket' : 'coat';
    if (out.load === 'hood') out.load = null;
  }
  if (!deep) return out;
  // Not everybody: hair should show in winter too.
  if (!(look.hair !== null && COVERED.has(look.hair)) && r.chance(job ? 0.4 : 0.6)) {
    out.hair = look.hair !== null && LONG.has(look.hair) ? 'beanieLong' : 'beanie';
    dyes[DYE.hat] = r.pick(BRIGHT);
  }
  if ((out.face === null || out.face === 'shades') && r.chance(0.6)) out.face = 'shawl';
  return out;
}

/** How many of the things that one sees from far away two people have in common, from 0 to 1. */
export function alike(a: Look, b: Look): number {
  const same = [a.dyes[DYE.top] === b.dyes[DYE.top], a.dyes[DYE.thigh] === b.dyes[DYE.thigh] && a.dyes[DYE.shin] === b.dyes[DYE.shin], a.hair === b.hair, a.dyes[DYE.hair] === b.dyes[DYE.hair], a.skirt === b.skirt, a.dyes[DYE.skin] === b.dyes[DYE.skin], Math.abs(a.size - b.size) < 0.04, a.load === b.load];
  return same.filter(Boolean).length / same.length;
}

/** Somebody who does not look like those who are already there. */
export function dressApart(seed: number, near: readonly Look[], role: Role = ROLES[hash(seed, 11) % ROLES.length]!, aid: Aid = 'none', climate: Climate = 'mild'): Look {
  // The city knows how old they are, and has them walk like it: whatever else is tried stays that old.
  const age = ageOf(seed, role, aid);
  let best = suit(dress(seed, role, aid, age), climate);
  let least = Infinity;
  for (let k = 0; k < 4; k++) {
    const look = k ? suit(dress(hash(seed, k), role, aid, age), climate) : best;
    const most = near.reduce((m, n) => Math.max(m, alike(look, n)), 0);
    if (most < least) {
      least = most;
      best = look;
    }
    if (least <= 0.5) break;
  }
  return best;
}
