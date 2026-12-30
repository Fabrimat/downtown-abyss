/**
 * Who stands in the museum for a kind of people. The first one is chosen by hand and always the same.
 * Everybody after that is cast and dressed as in the city, and there is no end to them: whoever comes
 * next looks different from those just before. Some have a dog, a pram, a stick or a wheelchair more
 * often than in the street, so that nobody has to wait long to meet them.
 */
import { hash } from '../core/rng';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { AIDS, HELD, ROLES, cast, type Role } from '../sim/folk';
import type { Area } from '../sim/plan/face';
import type { ClipName } from './gait';
import { DYE, type Colour, type Wear } from './tailor';
import { HABITS, alike, cap, dress, type Look, type Mane } from './wardrobe';

export interface Guest {
  readonly look: Look;
  readonly walk: ClipName;
  readonly hands: ClipName;
  readonly item: Wear['item'] | null;
}

interface Kind {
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
  /** Where the others come from. */
  from: readonly Area[];
  /** Nobody of this kind has any aid in the city. */
  alone?: true;
}

/**
 * Whoever stands for a kind is known by what they do and wear. Their hair is a plain style, so that
 * nobody takes it for the mark of the kind; who they are otherwise differs as much as in the city.
 */
export const PEOPLE: Partial<Record<ArchKey, Kind>> = {
  person: { role: 'casual', seed: 13, mane: 'bob', dye: 'black', walk: 'stroll', from: ['oldtown', 'harbour', 'suburbs', 'hospital', 'beach', 'precinct', 'school', 'food', 'site', 'village', 'downtown'] },
  jogger: { role: 'sport', seed: 7, mane: 'tail', dye: 'coffee', walk: 'jog', from: ['park'] },
  gazer: { role: 'casual', seed: 21, mane: 'crop', dye: 'black', load: 'hood', walk: 'stroll', hands: 'text', item: 'phone', from: ['oldtown', 'suburbs', 'food'], alone: true },
  worker: { role: 'office', seed: 10, mane: 'crop', dye: 'sand', load: 'tie', walk: 'brisk', hands: 'carry', item: 'briefcase', from: ['downtown', 'industrial', 'hospital', 'harbour', 'precinct', 'landfill'] },
  reveller: { role: 'smart', seed: 32, mane: 'long', dye: 'chestnut', walk: 'dance', hands: 'wave', from: ['food'] },
  farmer: { role: 'farmer', seed: 28, mane: 'crop', dye: 'snow', hat: 'straw', walk: 'stand', hands: 'shoulder', item: 'hoe', from: ['fields'], alone: true },
};
const KEYS = Object.keys(PEOPLE) as ArchKey[];

/** So many are asked whether they would like to come, and so many of them try something on. */
const ASKED = 240;
const TRIES = 12;
/** What those bring along who come with something, one after the other: by chance alone a pram could stay away for long. */
const TURNS = ['wheelchair', 'dog', 'pram', 'stick'] as const;
/** Those before from whom somebody has to differ. */
const LAST = 3;

const met = new Map<ArchKey, Guest[]>();

/** The nth one of a kind, counted from 0. The same number is always the same person. Null for whatever is not a person. */
export function guest(key: ArchKey, n = 0): Guest | null {
  const kind = PEOPLE[key];
  if (!kind) return null;
  let all = met.get(key);
  if (!all) met.set(key, (all = [first(kind)]));
  while (all.length <= n) all.push(another(key, kind, all));
  return all[n]!;
}

function first(kind: Kind): Guest {
  const look = dress(kind.seed, kind.role);
  look.mane = kind.mane;
  look.dyes[DYE.hair] = kind.dye;
  look.load = kind.load ?? null;
  cap(look, kind.hat ?? null);
  return { look, walk: kind.walk, hands: kind.hands ?? 'none', item: kind.item ?? null };
}

function another(key: ArchKey, kind: Kind, all: readonly Guest[]): Guest {
  const n = all.length;
  const before = all.slice(-LAST);
  // One of three brings something along, and one of three is of another age than the last one.
  const aided = !kind.alone && n % 3 === 2;
  // Only those who just walk about have more than a wheelchair.
  const turn = key === 'person' ? TURNS[Math.floor(n / 3) % TURNS.length]! : 'wheelchair';
  let best: Guest | null = null;
  let least = Infinity;
  for (let k = 0, tried = 0; tried < TRIES && (k < ASKED || !best); k++) {
    const look = hash(n, 41, KEYS.indexOf(key), k);
    const o = { arch: ARCH[key], look, job: 0, aid: 0, held: 0 };
    cast(o, kind.from[(n + k) % kind.from.length]!, 0);
    if (aided && AIDS[o.aid] !== turn && k < ASKED) continue;
    tried++;
    const next = outfit(kind, dress(look, ROLES[o.job]!, AIDS[o.aid]!), o.held);
    let like = before.reduce((most, g) => Math.max(most, alike(next.look, g.look)), 0);
    if (n % 3 === 1 && next.look.age === before.at(-1)!.look.age) like += 0.5;
    if (like >= least) continue;
    least = like;
    best = next;
  }
  return best!;
}

/** How somebody moves with whatever goes along, as in render/folk.ts. */
function outfit(kind: Kind, look: Look, held: number): Guest {
  const name = HELD[held]!;
  const habit = name === 'none' ? null : HABITS[name];
  const hands = habit?.hold ?? 'none';
  const item = habit?.item ?? null;
  switch (look.aid) {
    case 'wheelchair':
      return { look, walk: kind.walk === 'dance' ? 'jive' : 'roll', hands, item };
    case 'pram':
      return { look, walk: 'stroll', hands: 'push', item };
    case 'dog':
      return { look, walk: 'stroll', hands: 'leash', item };
    case 'stick':
      return { look, walk: look.gait, hands: 'none', item: 'stick' };
    default:
      return { look, walk: kind.walk === 'brisk' ? look.gait : kind.walk, hands: habit ? hands : (kind.hands === 'wave' ? 'wave' : 'none'), item };
  }
}
