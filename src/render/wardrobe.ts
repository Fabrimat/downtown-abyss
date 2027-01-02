/**
 * Who somebody is: age, build, colours, clothes, and what they usually carry and do. One number
 * decides all of it, so a person looks the same whenever they come back into view.
 *
 * Whatever a person is (expression, skin, hair, covered head, beard, glasses, build, face) comes
 * from a number of its own, so no trait can lean on the job or the place, and neither the weather
 * nor the neighbours change it. Few of them know of each other: deep skin mostly goes with dark
 * hair, hair gets grey and thin with age, and nobody has a beard under a headscarf. Clothes come
 * from a generator that runs on, and only they know about the job.
 */
import { Rng, hash, hash01 } from '../core/rng';
import { FREE, ROLES, ageOf, type Age, type Aid, type Held, type Role } from '../sim/folk';
import type { ClipName } from './gait';
import { DYE, DYES, type Colour, type Wear } from './tailor';

/** How somebody comes across: as a woman, as a man, or not clearly as either. */
export const EXPRESSIONS = ['woman', 'man', 'either'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export interface Look {
  seed: number;
  /** Which of their clothes they have on. */
  outfit: number;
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
  /** What shows besides that: hair below a hat, cloth below a helmet, or a kippah on the hair. */
  under: Wear['under'] | null;
  /** Their own hair, whatever is worn over it. Null for none. */
  mane: Mane | null;
  /** What they cover their head with for faith or custom, at every job and in every weather. */
  cover: Cover | null;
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
  plate: { item: 'plate', hold: 'parcel' },
  hockeystick: { item: 'hockeystick', hold: 'carry' },
  bat: { item: 'bat', hold: 'shoulder' },
  racket: { item: 'racket', hold: 'carry' },
  pizza: { item: 'pizza', hold: 'bite' },
  pizzabox: { item: 'pizzabox', hold: 'parcel' },
  hamburger: { item: 'hamburger', hold: 'bite' },
  hotdog: { item: 'hotdog', hold: 'bite' },
  chips: { item: 'chips', hold: 'bite' },
  kebab: { item: 'kebab', hold: 'bite' },
  sandwich: { item: 'sandwich', hold: 'bite' },
  doughnut: { item: 'doughnut', hold: 'bite' },
  croissant: { item: 'croissant', hold: 'bite' },
  apple: { item: 'apple', hold: 'bite' },
  noodles: { item: 'noodles', hold: 'bite' },
  popcorn: { item: 'popcorn', hold: 'bite' },
  drink: { item: 'drink', hold: 'bite' },
  noholes: { item: 'noholes', hold: 'balloon' },
  holelove: { item: 'holelove', hold: 'balloon' },
  nocork: { item: 'nocork', hold: 'balloon' },
  sadcone: { item: 'sadcone', hold: 'balloon' },
  coffeeclock: { item: 'coffeeclock', hold: 'balloon' },
  benchbird: { item: 'benchbird', hold: 'balloon' },
  lampmiss: { item: 'lampmiss', hold: 'balloon' },
  moredonuts: { item: 'moredonuts', hold: 'balloon' },
  megaphone: { item: 'megaphone', hold: 'call' },
  drum: { item: 'drum', hold: 'parcel' },
  flag: { item: 'flag', hold: 'balloon' },
  banner_noholes: { item: 'banner_noholes', hold: 'parcel' },
  banner_holelove: { item: 'banner_holelove', hold: 'parcel' },
  banner_nocork: { item: 'banner_nocork', hold: 'parcel' },
  banner_sadcone: { item: 'banner_sadcone', hold: 'parcel' },
  banner_coffeeclock: { item: 'banner_coffeeclock', hold: 'parcel' },
  banner_benchbird: { item: 'banner_benchbird', hold: 'parcel' },
  banner_lampmiss: { item: 'banner_lampmiss', hold: 'parcel' },
  banner_moredonuts: { item: 'banner_moredonuts', hold: 'parcel' },
};

const SKIN = ['skin0', 'skin1', 'skin2', 'skin3', 'skin4', 'skin5', 'skin6', 'skin7', 'skin8'] as const;
const DARK_HAIR = ['black', 'black', 'black', 'coffee', 'coffee', 'brown'] as const;
const LIGHT_HAIR = ['black', 'coffee', 'brown', 'brown', 'chestnut', 'chestnut', 'ginger', 'sand', 'blond', 'ash'] as const;
const GREY_HAIR = ['ash', 'silver', 'silver', 'snow'] as const;

/** Every kind of hair, what of it shows below a hat, and the kippah that lies well on it. */
const MANE = {
  crop: ['short', 'kippah'],
  buzz: ['stubble', 'kippahLow'],
  quiff: ['short', 'kippah'],
  bob: ['bob', 'kippah'],
  long: ['long', 'kippah'],
  tail: ['tail', 'kippah'],
  bun: ['knot', 'kippahBun'],
  curls: ['curls', 'kippahCurls'],
  curlsLong: ['curlsLong', 'kippahCurls'],
  coils: ['coils', 'kippahCurls'],
  afro: ['afro', 'kippahAfro'],
  puffs: ['puffs', 'kippahLow'],
  locs: ['locs', 'kippahLow'],
  braids: ['braids', 'kippah'],
  cornrows: ['cornrows', 'kippah'],
  plaits: ['plaits', 'kippah'],
  crown: ['wreath', 'kippahLow'],
} as const satisfies Partial<Record<Wear['hair'], readonly [Wear['under'], Wear['under']]>>;
export type Mane = keyof typeof MANE;

/** Hair styles, and how often women, men and others wear them. */
const MANES: readonly (readonly [Mane | null, number, number, number])[] = [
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
  [null, 1, 4, 3],
];

/** What covers a head for faith or custom, and how often for women, men and others. */
const COVERS = [
  ['scarf', 6, 0, 3],
  ['wrap', 3, 1, 3],
  ['turban', 1, 4, 2],
  ['kippah', 1, 4, 2],
] as const;
export type Cover = (typeof COVERS)[number][0];
const CLOTH_COVERS = ['cream', 'rose', 'sea', 'navy', 'lilac', 'sage', 'wine', 'sky', 'mustard', 'white', 'ink', 'orange'] as const;

const TOPS = ['white', 'cream', 'grey', 'navy', 'denim', 'sky', 'mint', 'sage', 'forest', 'olive', 'mustard', 'sun', 'orange', 'coral', 'red', 'wine', 'pink', 'rose', 'lilac', 'violet', 'sea', 'tan'] as const;
const COATS = ['camel', 'tan', 'navy', 'slate', 'forest', 'wine', 'mustard', 'grey', 'coral', 'sea', 'olive', 'night', 'cream', 'red'] as const;
const TROUSERS = ['denim', 'denim', 'wash', 'navy', 'night', 'slate', 'grey', 'tan', 'earth', 'olive', 'ink', 'stone', 'wine'] as const;
const SUITS = ['navy', 'slate', 'night', 'grey', 'camel', 'stone', 'ink'] as const;
const BRIGHT = ['red', 'sun', 'sea', 'lilac', 'orange', 'mint', 'pink', 'sky', 'mustard', 'coral'] as const;
const SHOES = ['ink', 'earth', 'camel', 'night', 'white', 'red', 'grey'] as const;
const LEATHER = ['earth', 'camel', 'ink', 'tan', 'wine'] as const;
const TIGHTS = ['night', 'ink', 'earth', 'slate', 'wine'] as const;

/** Cloth that very dark skin merges with at night. */
const DIM: ReadonlySet<Colour> = new Set<Colour>(['navy', 'night', 'ink', 'slate', 'earth', 'wine', 'forest', 'violet', 'police']);
/** The three deepest tones: they wear dark cloth less often, so that arms, legs and faces stay readable. */
const DEEP: ReadonlySet<Colour> = new Set<Colour>(['skin6', 'skin7', 'skin8']);
/** One of these colours for somebody with this skin. */
function shade<T extends Colour>(r: Rng, skin: Colour, list: readonly T[]): T {
  const c = r.pick(list);
  if (!DEEP.has(skin) || !DIM.has(c) || !r.chance(0.7)) return c;
  const light = list.filter((k) => !DIM.has(k));
  return light.length ? r.pick(light) : c;
}

/** What a job asks for. A turban or a kippah is worn instead, a headscarf or a wrap under it. */
const HARD: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['helmet', 'peaked']);
/** Hair that fits into a hood. Whoever has more of it leaves the hood down. */
const HOODED: ReadonlySet<Mane | null> = new Set<Mane | null>(['crop', 'quiff', 'buzz', 'crown', null]);

/** What children wear on their heads. Every other hat, and everything worn for faith or custom, is for adults. */
export const YOUNG: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['cap', 'sunhat', 'beanie']);

/**
 * Puts a hat on, or takes it off with null. A child gets none that is not for children. Whatever somebody covers their head with stays, and
 * their own hair shows below everything that leaves room for it.
 */
export function cap(look: Look, hat: Wear['hair'] | null): void {
  const { cover, mane } = look;
  if (hat && look.age === 'child' && !YOUNG.has(hat)) hat = null;
  const [below, on] = mane ? MANE[mane] : ([null, 'kippahLow'] as const);
  const hard = hat !== null && HARD.has(hat);
  if (cover === 'kippah') [look.hair, look.under] = [mane, on];
  // The hair is wound up inside of it.
  else if (cover === 'turban') [look.hair, look.under] = [cover, null];
  else if (cover === 'scarf') [look.hair, look.under] = hard ? [hat, 'veil'] : [cover, null];
  else if (cover === 'wrap') [look.hair, look.under] = hard ? [hat, 'bind'] : [cover, below];
  else if (hat === 'hood') [look.hair, look.under] = [hat, mane === 'crop' || mane === 'quiff' ? 'fringe' : null];
  else [look.hair, look.under] = hat ? [hat, below] : [mane, null];
}

/** The entry of a weighted list that `u` (0 to 1) points at. */
function weighted<T>(list: readonly T[], weight: (t: T) => number, u: number): T {
  let left = u * list.reduce((sum, t) => sum + weight(t), 0);
  return list.find((t) => (left -= weight(t)) < 0) ?? list[list.length - 1]!;
}

/** `outfit` is the number of other clothes for the same person. */
export function dress(seed: number, role: Role = ROLES[hash(seed, 11) % ROLES.length]!, aid: Aid = 'none', age: Age = ageOf(seed, role, aid), outfit = 0): Look {
  const r = new Rng(hash(seed, 7, outfit));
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
  const [grown] = weighted(MANES, (m) => m[column + 1 as 1 | 2 | 3], own(103));
  // Children have hair, and the years take it away from some.
  const thin = old && own(118) < by(0.03, 0.26, 0.1);
  const mane: Mane | null = thin ? (own(119) < 0.65 ? 'crown' : null) : (grown ?? (child ? 'buzz' : null));
  const natural = tone > 5 ? (own(104) < 0.92 ? DARK_HAIR : LIGHT_HAIR) : tone > 2 ? (own(104) < 0.6 ? DARK_HAIR : LIGHT_HAIR) : LIGHT_HAIR;
  const locks: Colour = old && own(105) < 0.85 ? GREY_HAIR[Math.floor(own(106) * GREY_HAIR.length)]! : !child && own(105) > 0.96 ? (own(106) < 0.5 ? 'plum' : 'teal') : natural[Math.floor(own(106) * natural.length)]!;
  const cover = !child && own(107) < 0.1 ? weighted(COVERS, (c) => c[column + 1 as 1 | 2 | 3], own(108))[0] : null;
  const bearded = !child && cover !== 'scarf' && own(109) < by(0, 0.35, 0.1);
  const sighted = own(110) < (old ? 0.5 : 0.17);
  const span = (k: number, lo: number, hi: number): number => lo + (hi - lo) * own(k);

  const look: Look = {
    seed,
    outfit,
    role,
    age,
    expression,
    size: child ? span(111, 0.6, 0.8) : (old ? span(111, 0.87, 0.97) : span(111, 0.92, 1.05)) * by(0.965, 1.01, 0.988),
    girth: child ? span(112, 0.92, 1.06) : own(113) < 0.2 ? span(112, 1.15, 1.32) : span(112, 0.9, 1.12),
    wide: child ? 0.94 : span(114, by(0.9, 0.98, 0.94), by(1, 1.1, 1.05)),
    head: child ? span(115, 1.22, 1.34) : span(115, 1.0, 1.08),
    dyes: new Array<Colour>(DYES).fill('white'),
    hair: mane,
    under: null,
    mane,
    cover,
    features: hash(seed, 116) >>> 16,
    face: bearded ? (sighted ? 'beardGlasses' : own(117) < 0.22 ? 'moustache' : 'beard') : sighted ? 'glasses' : null,
    skirt: null,
    load: null,
    aid,
    gait: child ? 'skip' : aid === 'stick' ? 'hobble' : old && FREE.has(role) && own(120) < 0.5 ? 'shuffle' : own(121) < 0.67 ? 'walk' : 'stroll',
  };
  cap(look, null);
  const set = (dyes: Partial<Record<keyof typeof DYE, Colour>>): void => {
    for (const [k, c] of Object.entries(dyes)) look.dyes[DYE[k as keyof typeof DYE]] = c;
  };
  const top = (c: Colour, front: Colour = c, long = true, half = true): void => set({ top: c, front, sleeve: half ? c : skin, cuff: long ? c : skin });
  const legs = (c: Colour, long = true): void => set({ thigh: c, shin: long ? c : skin });
  /** A hat, for some. */
  const hat = (piece: Wear['hair'], chance = 1): void => {
    if (r.chance(chance)) cap(look, piece);
  };
  const cloth = <T extends Colour>(list: readonly T[]): T => shade(r, skin, list);

  set({ skin, hair: locks, shoe: r.pick(SHOES), hat: r.pick(BRIGHT), item: r.pick(BRIGHT) });

  switch (role) {
    case 'casual':
    case 'shopper':
    case 'smart':
      everyday();
      break;
    case 'office': {
      const suit = cloth(SUITS);
      top(suit, 'white');
      if (r.chance(by(0.45, 0.03, 0.2))) {
        look.skirt = 'knee';
        set({ skirt: suit });
        legs(skin);
      } else {
        look.skirt = r.chance(0.3) ? 'coat' : 'jacket';
        legs(r.chance(0.75) ? suit : cloth(SUITS));
      }
      look.load = r.pick(['tie', 'sling', 'lanyard'] as const);
      set({ shoe: r.pick(['ink', 'earth', 'camel'] as const), hat: look.load === 'sling' ? r.pick(LEATHER) : r.pick(['red', 'sea', 'mustard', 'wine', 'violet'] as const), item: r.pick(LEATHER) });
      if (!old) look.gait = 'brisk';
      break;
    }
    case 'tourist':
      top(r.pick(BRIGHT), undefined, false);
      legs(r.pick(['tan', 'stone', 'denim', 'sage', 'cream'] as const), r.chance(0.35));
      hat(child ? r.pick(['sunhat', 'cap'] as const) : r.pick(['sunhat', 'cap', 'cap', 'bucket', 'straw'] as const), 0.55);
      if (r.chance(0.65) && !look.face) look.face = 'shades';
      look.load = r.chance(0.75) ? 'rucksack' : 'sling';
      look.gait = child ? 'skip' : 'stroll';
      set({ hat: r.pick(['cream', 'red', 'sea', 'sun', 'forest', 'orange'] as const) });
      break;
    case 'builder': {
      const vest = r.pick(['hivis', 'hivis', 'lime'] as const);
      top(vest);
      const shirt = cloth(['navy', 'grey', 'denim', 'slate'] as const);
      set({ sleeve: shirt, cuff: r.chance(0.5) ? shirt : skin, hat: r.pick(['sun', 'white', 'red', 'sky'] as const), shoe: r.pick(['camel', 'earth', 'ink'] as const) });
      legs(cloth(['navy', 'earth', 'olive', 'slate'] as const));
      hat('helmet');
      look.load = 'stripes';
      look.gait = 'laden';
      break;
    }
    case 'farmer':
      top(r.pick(['red', 'denim', 'mustard', 'sage', 'cream', 'orange'] as const), undefined, r.chance(0.5));
      legs(cloth(['denim', 'olive', 'earth'] as const));
      set({ skirt: look.dyes[DYE.thigh]!, hat: r.pick(['red', 'forest', 'navy', 'earth'] as const), shoe: r.pick(['forest', 'earth', 'ink'] as const) });
      set({ shin: look.dyes[DYE.shoe]! });
      look.skirt = 'apron';
      hat(r.chance(0.7) ? 'straw' : 'cap', 0.65);
      break;
    case 'fisher':
      top(cloth(['mustard', 'sun', 'navy', 'cream'] as const));
      legs(cloth(['mustard', 'olive', 'forest'] as const));
      set({ shoe: 'forest', shin: 'forest', hat: r.pick(['sage', 'navy', 'sun', 'red'] as const) });
      look.skirt = 'jacket';
      hat(r.pick(['bucket', 'beanie', 'bucket'] as const), 0.65);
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
      // Some in the light shirt of the uniform.
      top(cloth(['police', 'police', 'sky'] as const), undefined, r.chance(0.6));
      legs('police');
      set({ hat: 'police', shoe: 'ink' });
      hat('peaked');
      look.load = 'belt';
      look.gait = 'stroll';
      break;
    case 'pupil': {
      const c = cloth(['wine', 'navy', 'forest', 'red', 'sea', 'mustard'] as const);
      top(c, 'white');
      if (r.chance(by(0.55, 0.04, 0.3))) {
        look.skirt = 'mini';
        set({ skirt: r.pick(['slate', 'navy', 'wine'] as const), thigh: skin, shin: 'white' });
      } else legs(cloth(['slate', 'navy', 'tan', 'grey'] as const), r.chance(0.6));
      look.load = 'satchel';
      set({ hat: r.pick(BRIGHT), shoe: r.pick(['ink', 'white', 'red'] as const) });
      break;
    }
    case 'sport': {
      const c = r.pick(BRIGHT);
      top(c, undefined, false, r.chance(0.6));
      legs(cloth(['ink', 'navy', 'violet', 'slate', 'sea', 'grey'] as const), r.chance(0.5));
      set({ shoe: r.pick(['lime', 'white', 'orange', 'coral'] as const), hat: r.pick(BRIGHT) });
      hat('cap', 0.25);
      look.gait = 'jog';
      break;
    }
    // One colour for each team, one for whoever stands in the goal, and black for whoever knows better.
    case 'home':
    case 'guest':
    case 'keeper':
    case 'referee': {
      const c = ({ home: 'red', guest: 'sea', keeper: 'sun', referee: 'ink' } as const)[role];
      top(c, undefined, false, true);
      legs(role === 'home' ? 'white' : role === 'guest' ? 'navy' : role === 'referee' ? 'grey' : 'ink', true);
      set({ shoe: role === 'referee' ? 'ink' : 'white' });
      look.gait = 'jog';
      break;
    }
    case 'warden':
      // A yellow vest with two bright stripes, to be seen from far at both ends of a march.
      top('sun');
      legs('navy');
      set({ shoe: 'ink' });
      look.load = 'stripes';
      break;
    case 'zookeeper':
      // Green above, sand below, and for most a broad hat against the sun.
      top('forest', 'sun');
      legs('sand');
      set({ shoe: 'wood', hat: 'sand' });
      hat('straw', 0.65);
      look.gait = 'brisk';
      break;
    // On the ice in helmets and with dark skates. In the field with caps, and with a helmet where the ball comes.
    case 'skater':
    case 'skaterguest':
    case 'goalie':
    case 'fielder':
    case 'fielderguest':
    case 'batter':
    case 'batterguest': {
      const c = role === 'goalie' ? 'sun' : role.endsWith('guest') ? 'sea' : 'red';
      const ice = role === 'goalie' || role.startsWith('skater');
      top(c, undefined, ice, true);
      legs(!ice ? (c === 'red' ? 'white' : 'grey') : c === 'red' ? 'white' : c === 'sea' ? 'navy' : 'ink', true);
      set({ hat: c, shoe: 'ink' });
      hat(role.startsWith('fielder') ? 'cap' : 'helmet');
      look.gait = 'jog';
      break;
    }
    case 'waiter':
      top('white', r.pick(['ink', 'wine', 'forest'] as const));
      legs('ink');
      look.skirt = 'apron';
      look.load = 'tie';
      set({ skirt: look.dyes[DYE.front]!, shoe: 'ink', hat: look.dyes[DYE.front]! });
      look.gait = 'brisk';
      break;
    case 'cook':
      // A tall white hat.
      top('white');
      legs(r.pick(['slate', 'navy', 'grey'] as const));
      look.skirt = 'apron';
      set({ skirt: 'cream', hat: 'white', shoe: 'ink' });
      hat('chef');
      break;
    case 'prisoner':
      // Stripes, as nobody has worn them for a hundred years.
      top('white');
      legs('white');
      set({ cuff: 'ink', shin: 'grey', hat: 'white', shoe: 'ink' });
      hat('beanie', 0.6);
      look.load = 'bars';
      break;
    case 'cleaner':
      top(cloth(['orange', 'forest', 'sea'] as const));
      legs(look.dyes[DYE.top]!);
      set({ hat: look.dyes[DYE.top]!, shoe: 'ink' });
      hat('cap', 0.55);
      look.load = 'stripes';
      break;
    case 'courier':
      top(cloth(['earth', 'red', 'sun', 'violet'] as const), undefined, r.chance(0.4));
      legs(r.chance(0.5) ? cloth(['ink', 'ink', 'stone'] as const) : look.dyes[DYE.top]!, r.chance(0.6));
      set({ hat: look.dyes[DYE.top]! });
      hat('cap', 0.6);
      look.gait = 'brisk';
      break;
    case 'biker': {
      const c = cloth(['ink', 'night', 'slate', 'earth', 'wine', 'navy', 'red'] as const);
      top(c, r.chance(0.5) ? c : r.pick(['white', 'grey', 'mustard'] as const));
      legs(r.pick(['ink', 'denim', 'night', 'slate'] as const));
      set({ shoe: r.pick(['ink', 'earth'] as const), hat: r.pick(['white', 'red', 'sun', 'sky', 'ink', 'orange', 'mint', 'grey'] as const) });
      hat('helmet');
      if (r.chance(0.35)) look.load = 'rucksack';
      break;
    }
    case 'racer': {
      const c = r.pick(BRIGHT);
      top(c, r.pick(BRIGHT), false);
      legs('ink', false);
      set({ shoe: r.pick(['white', 'red', 'lime'] as const), hat: r.pick(['white', c, 'red', 'sun'] as const) });
      hat('helmet');
      look.gait = 'jog';
      break;
    }
  }
  // The colour of what covers the head. The hair keeps its own: brows and beards have it too.
  if (cover && !HELMETS.has(role)) {
    const c = r.pick(CLOTH_COVERS);
    set(look.under === 'veil' || look.under === 'bind' ? { skirt: c } : { hat: c });
  }
  // A headscarf goes with long sleeves and covered legs.
  if (cover === 'scarf') {
    const { dyes } = look;
    if (dyes[DYE.sleeve] === skin) dyes[DYE.sleeve] = dyes[DYE.top]!;
    if (dyes[DYE.cuff] === skin) dyes[DYE.cuff] = dyes[DYE.sleeve]!;
    if (look.skirt === 'mini') look.skirt = 'long';
    if (dyes[DYE.thigh] === skin) dyes[DYE.thigh] = r.pick(TIGHTS);
    if (dyes[DYE.shin] === skin) dyes[DYE.shin] = dyes[DYE.thigh]!;
    // The cloth lies where the hood would be.
    if (look.load === 'hood') look.load = null;
  }
  // Long cloth falls over the knees of somebody who sits, and hangs down along the legs.
  if (aid === 'wheelchair' && look.skirt === 'long') {
    look.skirt = 'knee';
    legs(look.dyes[DYE.skirt]!);
  }
  // The back of the chair is where a bag would hang.
  if (aid === 'wheelchair' && look.load !== 'hood' && look.load !== 'tie' && look.load !== 'stripes' && look.load !== 'bars') look.load = null;
  if (aid === 'dog') look.gait = 'walk';
  return look;

  /** What people wear when nobody tells them. */
  function everyday(): void {
    const shirt = cloth(TOPS);
    const roll_ = r.next();
    legs(cloth(TROUSERS),child ? r.chance(0.6) : r.chance(0.88));
    const skirted = by(0.36, 0.03, 0.18);
    if (roll_ < skirted) {
      // A dress, or a skirt with something else above it.
      const c = r.chance(0.55) ? shirt : cloth(TOPS);
      const sleeves = r.next();
      top(shirt, undefined,sleeves < 0.3, sleeves < 0.75);
      look.skirt = child ? 'mini' : old || column === 1 ? r.pick(['knee', 'long'] as const) : r.pick(['knee', 'mini', 'long', 'knee'] as const);
      set({ skirt: c });
      legs(r.chance(0.3) ? r.pick(['night', 'ink', 'earth'] as const) : skin);
    } else if (roll_ < skirted + 0.06) {
      // A long robe, or a long shirt over trousers.
      top(shirt);
      look.skirt = r.pick(['long', 'coat', 'tunic'] as const);
      set({ skirt: shirt });
      legs(look.skirt === 'long' ? shirt : cloth([shirt, 'cream', 'white', 'night'] as const));
    } else if (roll_ < 0.62) {
      const coat = cloth(COATS);
      top(coat, shirt);
      look.skirt = child || r.chance(0.45) ? 'jacket' : 'coat';
      if (r.chance(0.35) && !look.face) look.face = 'shawl';
    } else if (roll_ < 0.8 && !old) {
      top(shirt);
      look.load = 'hood';
      if (r.chance(0.2) && !child && !cover && HOODED.has(mane)) {
        look.load = null;
        hat('hood');
      }
    } else top(shirt, undefined, r.chance(0.45));
    if (look.hair !== 'hood') {
      const h = r.next();
      if (h < 0.08) hat('beanie');
      else if (h < 0.15) hat(child ? r.pick(['cap', 'sunhat'] as const) : r.pick(['cap', 'cap', 'beret', 'sunhat'] as const));
    }
    if (!look.load && r.chance(0.3)) look.load = child ? 'satchel' : r.pick(['sling', 'sling', 'rucksack'] as const);
    if (look.load === 'sling') set({ hat: r.pick(LEATHER) });
  }
}

export type Climate = 'mild' | 'hot' | 'cool' | 'cold';

/** What a day like this asks for. */
export const climateOf = (cold: number, heat: number): Climate => (cold > 0.75 ? 'cold' : cold > 0.3 ? 'cool' : heat > 0.5 ? 'hot' : 'mild');

/** Those whose head belongs to their job: a helmet, a tall white hat, a cap with stripes. */
const HELMETS: ReadonlySet<Role> = new Set<Role>(['builder', 'police', 'cook', 'biker', 'racer', 'skater', 'skaterguest', 'goalie', 'batter', 'batterguest']);

/** Clothes that go with a job and are not left at home because of the weather. */
const UNIFORM: ReadonlySet<Role> = new Set<Role>(['office', 'builder', 'farmer', 'fisher', 'nurse', 'police', 'cleaner', 'courier', 'waiter', 'cook', 'prisoner', 'biker', 'racer', 'home', 'guest', 'keeper', 'referee', 'skater', 'skaterguest', 'goalie', 'fielder', 'fielderguest', 'batter', 'batterguest', 'zookeeper', 'warden']);
/** Heads that need no wool on top. */
const WARM: ReadonlySet<Wear['hair'] | null> = new Set<Wear['hair'] | null>(['helmet', 'chef', 'peaked', 'hood', 'beanie']);

/** Dresses somebody for the weather: the same person, with less on or with more. */
export function suit(look: Look, climate: Climate): Look {
  if (climate === 'mild') return look;
  const r = new Rng(hash(look.seed, 9, look.outfit));
  const { role, age } = look;
  const dyes = [...look.dyes];
  const skin = dyes[DYE.skin]!;
  const out: Look = { ...look, dyes };
  const job = UNIFORM.has(role);
  if (climate === 'hot') {
    if (job || look.cover === 'scarf') return out;
    // Coats stay at home, and sleeves and trousers get short.
    if (look.skirt === 'coat' || look.skirt === 'jacket') {
      out.skirt = null;
      dyes[DYE.top] = dyes[DYE.sleeve] = dyes[DYE.front]!;
    }
    if (out.load === 'hood') out.load = null;
    if (out.face === 'shawl') out.face = r.chance(0.5) ? 'shades' : null;
    if (out.hair === 'beanie' || out.hair === 'hood') cap(out, null);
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
    const coat = shade(r, skin, COATS);
    if (out.skirt !== 'jacket') dyes[DYE.front] = dyes[DYE.top]!;
    dyes[DYE.top] = dyes[DYE.sleeve] = dyes[DYE.cuff] = coat;
    out.skirt = age === 'child' || r.chance(0.4) ? 'jacket' : 'coat';
    if (out.load === 'hood') out.load = null;
  }
  if (!deep) return out;
  // Not everybody: hair should show in winter too. And the cap of a fielder tells them from the batter.
  if (!look.cover && !WARM.has(look.hair) && !role.startsWith('fielder') && r.chance(job ? 0.4 : 0.6)) {
    cap(out, 'beanie');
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

/** Somebody in clothes that those who are already there do not wear. Only the clothes give way, never the person. */
export function dressApart(seed: number, near: readonly Look[], role: Role = ROLES[hash(seed, 11) % ROLES.length]!, aid: Aid = 'none', climate: Climate = 'mild'): Look {
  const age = ageOf(seed, role, aid);
  let best = suit(dress(seed, role, aid, age), climate);
  let least = Infinity;
  for (let k = 0; k < 10; k++) {
    const look = k ? suit(dress(seed, role, aid, age, k), climate) : best;
    const most = near.reduce((m, n) => Math.max(m, alike(look, n)), 0);
    if (most < least) {
      least = most;
      best = look;
    }
    if (least <= 0.5) break;
  }
  return best;
}
