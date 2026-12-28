/**
 * Who somebody is: age, build, colours, clothes, and what they usually carry and do. One number
 * decides all of it, so a person looks the same whenever they come back into view.
 */
import { Rng, hash } from '../core/rng';
import { ROLES, ageOf, type Age, type Aid, type Held, type Role } from '../sim/folk';
import type { ClipName } from './gait';
import { DYE, DYES, type Colour, type Wear } from './tailor';

export interface Look {
  seed: number;
  role: Role;
  age: Age;
  /** Height, 1 is 1.8 m. */
  size: number;
  /** Thickness of the body, width of the shoulders, size of the head, all around 1. */
  girth: number;
  wide: number;
  head: number;
  dyes: Colour[];
  hair: Wear['hair'] | null;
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
};

const SKIN = ['skin0', 'skin1', 'skin1', 'skin2', 'skin2', 'skin3', 'skin4', 'skin5', 'skin6', 'skin7', 'skin8'] as const;
const DARK_HAIR = ['black', 'black', 'black', 'coffee', 'coffee', 'brown'] as const;
const LIGHT_HAIR = ['black', 'coffee', 'brown', 'brown', 'chestnut', 'chestnut', 'ginger', 'sand', 'blond', 'ash'] as const;
const GREY_HAIR = ['ash', 'silver', 'silver', 'snow'] as const;

const TOPS = ['white', 'cream', 'grey', 'navy', 'denim', 'sky', 'mint', 'sage', 'forest', 'olive', 'mustard', 'sun', 'orange', 'coral', 'red', 'wine', 'pink', 'rose', 'lilac', 'violet', 'sea', 'tan'] as const;
const COATS = ['camel', 'tan', 'navy', 'slate', 'forest', 'wine', 'mustard', 'grey', 'coral', 'sea', 'olive', 'night', 'cream', 'red'] as const;
const TROUSERS = ['denim', 'denim', 'wash', 'navy', 'night', 'slate', 'grey', 'tan', 'earth', 'olive', 'ink', 'stone', 'wine'] as const;
const SUITS = ['navy', 'slate', 'night', 'grey', 'camel', 'stone', 'ink'] as const;
const BRIGHT = ['red', 'sun', 'sea', 'lilac', 'orange', 'mint', 'pink', 'sky', 'mustard', 'coral'] as const;
const SHOES = ['ink', 'earth', 'camel', 'night', 'white', 'red', 'grey'] as const;
const LEATHER = ['earth', 'camel', 'ink', 'tan', 'wine'] as const;

export function dress(seed: number, role: Role = ROLES[hash(seed, 11) % ROLES.length]!, aid: Aid = 'none'): Look {
  const r = new Rng(hash(seed, 7));
  // The first number is the one that decides the age.
  r.next();
  const age = ageOf(seed, role, aid);
  const child = age === 'child';
  const old = age === 'old';
  // One of two wardrobes. Much is in both of them.
  const she = r.chance(0.5);
  const tone = r.int(SKIN.length);
  const skin = SKIN[tone]!;

  const look: Look = {
    seed,
    role,
    age,
    size: child ? r.range(0.6, 0.8) : (old ? r.range(0.87, 0.97) : r.range(0.92, 1.05)) * (she ? 0.965 : 1.01),
    girth: child ? r.range(0.92, 1.06) : r.chance(0.2) ? r.range(1.15, 1.32) : r.range(0.9, 1.12),
    wide: child ? 0.94 : she ? r.range(0.9, 1) : r.range(0.98, 1.1),
    head: child ? r.range(1.22, 1.34) : r.range(1.0, 1.08),
    dyes: new Array<Colour>(DYES).fill('white'),
    hair: null,
    face: null,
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

  set({ skin, shoe: r.pick(SHOES), hat: r.pick(BRIGHT), item: r.pick(BRIGHT) });
  set({ hair: old && r.chance(0.85) ? r.pick(GREY_HAIR) : r.chance(0.04) && !child ? r.pick(['plum', 'teal'] as const) : tone > 5 && r.chance(0.92) ? r.pick(DARK_HAIR) : r.pick(LIGHT_HAIR) });
  look.hair = she ? r.pick(old ? (['bob', 'bun', 'curls', 'crop', 'bob'] as const) : child ? (['plaits', 'tail', 'long', 'bob', 'curls'] as const) : (['bob', 'long', 'tail', 'bun', 'curls', 'long', 'crop'] as const)) : r.pick(old ? (['crown', 'crop', 'crown', 'buzz'] as const) : (['crop', 'buzz', 'quiff', 'crop', 'curls'] as const));
  const covered = she && !child && r.chance(0.13);
  const bearded = !she && !child && r.chance(0.38);
  const sighted = r.chance(old ? 0.5 : 0.17);
  if (bearded) look.face = sighted ? 'beardGlasses' : r.chance(0.22) ? 'moustache' : 'beard';
  else if (sighted) look.face = 'glasses';

  switch (role) {
    case 'casual':
    case 'shopper':
    case 'smart':
      everyday();
      break;
    case 'office': {
      const suit = r.pick(SUITS);
      top(suit, 'white');
      if (she && r.chance(0.5)) {
        look.skirt = 'knee';
        set({ skirt: suit });
        legs(skin);
      } else {
        look.skirt = r.chance(0.3) ? 'coat' : 'jacket';
        legs(r.chance(0.75) ? suit : r.pick(SUITS));
      }
      look.load = she ? (r.chance(0.5) ? 'sling' : 'lanyard') : 'tie';
      set({ shoe: r.pick(['ink', 'earth', 'camel'] as const), hat: look.load === 'sling' ? r.pick(LEATHER) : r.pick(['red', 'sea', 'mustard', 'wine', 'violet'] as const), item: r.pick(LEATHER) });
      if (look.gait !== 'shuffle') look.gait = 'brisk';
      break;
    }
    case 'tourist':
      top(r.pick(BRIGHT), undefined, false);
      legs(r.pick(['tan', 'stone', 'denim', 'sage', 'cream'] as const), r.chance(0.35));
      look.hair = she ? r.pick(['sunhat', 'capTail', 'long'] as const) : r.pick(['cap', 'bucket', 'straw', 'crop'] as const);
      if (r.chance(0.55)) look.face = bearded ? 'beard' : 'shades';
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
      look.hair = 'helmet';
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
      look.hair = r.chance(0.7) ? 'straw' : 'cap';
      break;
    case 'fisher':
      top(r.pick(['mustard', 'sun', 'navy', 'cream'] as const));
      legs(r.pick(['mustard', 'olive', 'forest'] as const));
      set({ shoe: 'forest', shin: 'forest', hat: r.pick(['sage', 'navy', 'sun', 'red'] as const) });
      look.skirt = 'jacket';
      look.hair = r.pick(['bucket', 'beanie', 'bucket'] as const);
      break;
    case 'nurse': {
      const c = r.pick(['scrubs', 'sky', 'mint', 'white'] as const);
      top(c, undefined, false);
      legs(r.chance(0.6) ? c : 'white');
      look.skirt = 'tunic';
      look.load = 'lanyard';
      set({ shoe: 'white', hat: r.pick(['red', 'navy', 'sea'] as const) });
      if (she && !covered) look.hair = r.pick(['bun', 'tail', 'bob', 'crop'] as const);
      look.gait = 'brisk';
      break;
    }
    case 'police':
      top('police', 'police', r.chance(0.6));
      legs('police');
      set({ hat: 'police', shoe: 'ink' });
      look.hair = 'peaked';
      look.load = 'belt';
      look.gait = 'stroll';
      break;
    case 'pupil': {
      const c = r.pick(['wine', 'navy', 'forest', 'red', 'sea', 'mustard'] as const);
      top(c, 'white');
      if (she && r.chance(0.6)) {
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
      look.hair = she ? r.pick(['tail', 'capTail', 'bun'] as const) : r.pick(['buzz', 'crop', 'cap'] as const);
      look.gait = 'jog';
      look.girth = Math.min(look.girth, 1.1);
      break;
    }
    // One colour for each team, one for whoever stands in the goal, and black for whoever knows better.
    case 'home':
    case 'guest':
    case 'keeper':
    case 'referee': {
      const c = ({ home: 'red', guest: 'sea', keeper: 'sun', referee: 'ink' } as const)[role];
      top(c, undefined, false, true);
      legs(role === 'home' ? 'white' : role === 'guest' ? 'navy' : 'ink', true);
      set({ shoe: role === 'referee' ? 'ink' : 'white' });
      look.hair = she ? r.pick(['tail', 'bun'] as const) : r.pick(['buzz', 'crop'] as const);
      look.gait = 'jog';
      look.girth = Math.min(look.girth, 1.05);
      break;
    }
    // On the ice in helmets, padded, and with dark skates. In the field with caps, and with a helmet where the ball comes.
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
      look.hair = role.startsWith('fielder') ? (she ? 'capTail' : 'cap') : 'helmet';
      look.gait = 'jog';
      look.girth = ice ? Math.max(look.girth, 1.08) : Math.min(look.girth, 1.05);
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
      look.hair = 'chef';
      set({ skirt: 'cream', hat: 'white', shoe: 'ink' });
      break;
    case 'prisoner':
      // Stripes, as nobody has worn them for a hundred years.
      top('white');
      legs('white');
      set({ cuff: 'ink', shin: 'grey', hat: 'white', shoe: 'ink' });
      look.hair = r.chance(0.6) ? 'beanie' : 'buzz';
      look.load = 'bars';
      break;
    case 'cleaner':
      top(r.pick(['orange', 'forest', 'sea'] as const));
      legs(look.dyes[DYE.top]!);
      set({ hat: look.dyes[DYE.top]!, shoe: 'ink' });
      look.hair = r.chance(0.6) ? (she ? 'capTail' : 'cap') : look.hair;
      look.load = 'stripes';
      break;
    case 'courier':
      top(r.pick(['earth', 'red', 'sun', 'violet'] as const), undefined, r.chance(0.4));
      legs(r.chance(0.5) ? 'ink' : look.dyes[DYE.top]!, r.chance(0.6));
      set({ hat: look.dyes[DYE.top]! });
      look.hair = she ? 'capTail' : 'cap';
      look.gait = 'brisk';
      break;
    case 'biker': {
      const c = r.pick(['ink', 'night', 'slate', 'earth', 'wine', 'navy', 'red'] as const);
      top(c, r.chance(0.5) ? c : r.pick(['white', 'grey', 'mustard'] as const));
      legs(r.pick(['ink', 'denim', 'night', 'slate'] as const));
      set({ shoe: r.pick(['ink', 'earth'] as const), hat: r.pick(['white', 'red', 'sun', 'sky', 'ink', 'orange', 'mint', 'grey'] as const) });
      look.hair = 'helmet';
      if (r.chance(0.35)) look.load = 'rucksack';
      break;
    }
    case 'racer': {
      const c = r.pick(BRIGHT);
      top(c, r.pick(BRIGHT), false);
      legs('ink', false);
      set({ shoe: r.pick(['white', 'red', 'lime'] as const), hat: r.pick(['white', c, 'red', 'sun'] as const) });
      look.hair = 'helmet';
      look.girth = Math.min(look.girth, 1.02);
      look.gait = 'jog';
      break;
    }
  }
  if (covered && !HELMETS.has(role)) {
    look.hair = 'scarf';
    set({ hat: r.pick(['cream', 'rose', 'sea', 'navy', 'lilac', 'sage', 'wine', 'sky', 'mustard'] as const) });
    if (look.load === 'hood') look.load = null;
    set({ cuff: look.dyes[DYE.top]!, sleeve: look.dyes[DYE.top]! });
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
    if (she && roll_ < 0.36) {
      // A dress, or a skirt with something else above it.
      const c = r.chance(0.55) ? cloth : r.pick(TOPS);
      const sleeves = r.next();
      top(cloth, undefined, sleeves < 0.3, sleeves < 0.75);
      look.skirt = child ? 'mini' : old ? r.pick(['knee', 'long'] as const) : r.pick(['knee', 'mini', 'long', 'knee'] as const);
      set({ skirt: c });
      legs(r.chance(0.3) ? r.pick(['night', 'ink', 'earth'] as const) : skin);
    } else if (roll_ < 0.58) {
      const coat = r.pick(COATS);
      top(coat, cloth);
      look.skirt = child || r.chance(0.45) ? 'jacket' : 'coat';
      if (r.chance(0.35) && !look.face) look.face = 'shawl';
    } else if (roll_ < 0.78 && !old) {
      top(cloth);
      look.load = 'hood';
      if (r.chance(0.12) && !covered) {
        look.load = null;
        look.hair = 'hood';
        if (bearded) look.face = null;
      }
    } else top(cloth, undefined, r.chance(0.45));
    if (look.hair !== 'hood') {
      const h = r.next();
      if (h < 0.1) look.hair = she ? 'beanieLong' : 'beanie';
      else if (h < 0.17) look.hair = she ? (r.chance(0.5) ? 'sunhat' : 'beret') : r.pick(['cap', 'cap', 'beret'] as const);
      else if (h < 0.2 && !she && !child) look.hair = 'turban';
    }
    if (!look.load && r.chance(0.3)) look.load = child ? 'satchel' : r.pick(['sling', 'sling', 'rucksack'] as const);
    if (look.load === 'sling') set({ hat: r.pick(LEATHER) });
  }
}

export type Climate = 'mild' | 'hot' | 'cool' | 'cold';

/** What a day like this asks for. */
export const climateOf = (cold: number, heat: number): Climate => (cold > 0.75 ? 'cold' : cold > 0.3 ? 'cool' : heat > 0.5 ? 'hot' : 'mild');

/** Those whose head belongs to their job: a helmet, a tall white hat, a cap with stripes. */
const HELMETS: ReadonlySet<Role> = new Set<Role>(['builder', 'police', 'cook', 'prisoner', 'biker', 'racer', 'skater', 'skaterguest', 'goalie', 'batter', 'batterguest']);

/** Clothes that go with a job and are not left at home because of the weather. */
const UNIFORM: ReadonlySet<Role> = new Set<Role>(['office', 'builder', 'farmer', 'fisher', 'nurse', 'police', 'cleaner', 'courier', 'waiter', 'cook', 'prisoner', 'biker', 'racer', 'home', 'guest', 'keeper', 'referee', 'skater', 'skaterguest', 'goalie', 'fielder', 'fielderguest', 'batter', 'batterguest']);
const COVERED: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['helmet', 'chef', 'peaked', 'scarf', 'turban', 'hood', 'beanie', 'beanieLong']);
const LONG: ReadonlySet<Wear['hair']> = new Set<Wear['hair']>(['long', 'tail', 'bob', 'capTail', 'plaits', 'curls']);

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
    if (job || look.hair === 'scarf') return out;
    // Coats stay at home, and sleeves and trousers get short.
    if (look.skirt === 'coat' || look.skirt === 'jacket') {
      out.skirt = null;
      dyes[DYE.top] = dyes[DYE.sleeve] = dyes[DYE.front]!;
    }
    if (out.load === 'hood') out.load = null;
    if (out.face === 'shawl') out.face = r.chance(0.5) ? 'shades' : null;
    if (out.hair === 'beanie') out.hair = 'crop';
    else if (out.hair === 'beanieLong') out.hair = 'long';
    else if (out.hair === 'hood') out.hair = 'crop';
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
    const tights = r.pick(['night', 'ink', 'earth', 'slate', 'wine'] as const);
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
  // A cap is a part of what fielders wear, and tells them from the batter.
  if (!COVERED.has(look.hair ?? 'crop') && role !== 'fielder' && role !== 'fielderguest' && r.chance(job ? 0.5 : 0.75)) {
    out.hair = LONG.has(look.hair ?? 'crop') ? 'beanieLong' : 'beanie';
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
export function dressApart(seed: number, near: readonly Look[], role?: Role, aid?: Aid, climate: Climate = 'mild'): Look {
  let best = suit(dress(seed, role, aid), climate);
  let least = Infinity;
  for (let k = 0; k < 4; k++) {
    const look = k ? suit(dress(hash(seed, k), role, aid), climate) : best;
    const most = near.reduce((m, n) => Math.max(m, alike(look, n)), 0);
    if (most < least) {
      least = most;
      best = look;
    }
    if (least <= 0.5) break;
  }
  return best;
}
