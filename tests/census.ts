/**
 * Counts who is out in a number of cities: everybody of the plan, walkers for the streets of every
 * place, and a street party. They are cast and dressed as in the game, so a test can ask whether
 * any job, activity or place leans one way.
 */
import { hash, hash01 } from '../src/core/rng';
import { COLOURS, DYE } from '../src/render/tailor';
import { alike, dressApart, type Climate, type Look } from '../src/render/wardrobe';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { AID, AIDS, Act, ROLES, cast, helps } from '../src/sim/folk';
import { CH } from '../src/sim/terrain';
import { World, type Obj } from '../src/sim/world';
import { herds, mountain, shore, waters } from './places';

export interface Soul {
  seed: number;
  role: string;
  /** What they are busy with, or how they take a fright. */
  acts: string[];
  place: string;
  look: Look;
}

/** Who was seen together: two on a walk, or a group that talks or dances. */
export type Company = Soul[];

export interface Census {
  souls: Soul[];
  company: Company[];
}

const ACTS = ['walk', 'sit', 'talk', 'listen', 'rest', 'use', 'sweep', 'hoe', 'fish', 'dance'];

/** Somebody as the city casts them, not dressed yet. */
export function born(key: ArchKey, look: number, place: string, night = 0, role?: (typeof ROLES)[number], still = false, act = Act.Free, steep = false): Obj {
  const o = { arch: ARCH[key], look, x: 0, z: 0, job: 0, aid: 0, held: 0 } as unknown as Obj;
  cast(o, place as never, night, role, still, 0, act, steep);
  return o;
}

/** What they are busy with, how they take a fright, and whether they help. The same numbers as in people.ts and render/folk.ts. */
export function doing(o: Obj, act: Act): string[] {
  const acts = [ACTS[act] ?? 'walk'];
  if (hash01(o.look, 6) < 0.4) acts.push('panics');
  if (hash01(o.look, 31) < 0.25) acts.push('lets go');
  if (o.aid === AID.none) acts.push('trips');
  if (helps(o)) acts.push('helps');
  return acts;
}

export function census(seeds: readonly number[], reach = 7, climate: Climate = 'mild'): Census {
  const souls: Soul[] = [];
  const company: Company[] = [];
  for (const seed of seeds) {
    const world = new World(seed);
    const { cutter } = world;
    const spots: [number, number][] = [[0, 0]];
    for (const find of [mountain, shore, herds]) {
      try {
        const p = find(seed);
        spots.push([p.x, p.z]);
      } catch {
        // Not every city has one of each.
      }
    }
    for (const p of Object.values(waters(seed))) spots.push([p[0], p[1]]);
    const done = new Set<string>();
    // Who is dressed already, by the part of the city, so that neighbours differ as in the game.
    const worn = new Map<string, { x: number; z: number; look: Look }[]>();
    let count = 0;

    const enter = (key: ArchKey, x: number, z: number, look: number, night: number, role: (typeof ROLES)[number] | undefined, still: boolean, act: Act, place: string): Soul => {
      const o = born(key, look, place, night, role, still, act, still && world.steep(x, z));
      const near: Look[] = [];
      const cx = Math.floor(x / 9);
      const cz = Math.floor(z / 9);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of worn.get(`${cx + i},${cz + j}`) ?? []) if (Math.abs(q.x - x) < 9 && Math.abs(q.z - z) < 9) near.push(q.look);
      const dressed = dressApart(look, near, ROLES[o.job], AIDS[o.aid], climate);
      const cell = `${cx},${cz}`;
      if (!worn.has(cell)) worn.set(cell, []);
      worn.get(cell)!.push({ x, z, look: dressed });
      const soul = { seed, role: ROLES[o.job]!, acts: doing(o, act), place, look: dressed };
      souls.push(soul);
      return soul;
    };

    for (const [px, pz] of spots) {
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          const cx = Math.floor(px / CH) + i;
          const cz = Math.floor(pz / CH) + j;
          if (done.has(`${cx},${cz}`)) continue;
          done.add(`${cx},${cz}`);
          const talkers: { x: number; z: number; soul: Soul }[] = [];
          for (const it of cutter.cut(cx, cz).items) {
            if (it.arch.cat !== 'people') continue;
            const place = cutter.areaAt(it.x, it.z) ?? 'suburbs';
            const act = it.folk?.act ?? Act.Free;
            const soul = enter(it.arch.key, it.x, it.z, hash(seed, Math.round(it.x * 8), Math.round(it.z * 8), 41), 0, it.folk?.role, true, act, place);
            if (act === Act.Talk || act === Act.Chat || act === Act.Dance) talkers.push({ x: it.x, z: it.z, soul });
          }
          while (talkers.length) {
            const first = talkers.pop()!;
            const group = [first.soul];
            for (let k = talkers.length - 1; k >= 0; k--) if (Math.hypot(talkers[k]!.x - first.x, talkers[k]!.z - first.z) < 1.7) group.push(talkers.splice(k, 1)[0]!.soul);
            if (group.length > 1) company.push(group);
          }
          // Those who walk the streets here, by day and by night, some of them two by two.
          const [mx, mz] = [(cx + 0.5) * CH, (cz + 0.5) * CH];
          const place = cutter.areaAt(mx, mz) ?? 'suburbs';
          for (let k = 0; k < 3; k++) {
            const look = hash(seed, ++count, 42);
            const roll = hash01(seed, count, 43);
            const key: ArchKey = roll < 0.13 ? 'jogger' : roll < 0.27 ? 'gazer' : roll < 0.49 ? 'worker' : 'person';
            const x = mx + (hash01(seed, count, 44) - 0.5) * CH;
            const z = mz + (hash01(seed, count, 45) - 0.5) * CH;
            // Whoever they are and whatever goes along with them, see pal() in people.ts.
            const pair = key === 'person' && hash01(seed, count, 46) < 0.24;
            const night = k === 2 ? 1 : 0;
            const one = enter(key, x, z, look, night, undefined, false, pair ? Act.Talk : Act.Free, place);
            if (pair) company.push([one, enter('person', x + 0.8, z, hash(seed, ++count, 42), night, undefined, false, Act.Chat, place)]);
          }
        }
      }
    }
    for (let k = 0; k < 26; k++) enter('reveller', k % 6, Math.floor(k / 6), hash(seed, ++count, 42), 0, undefined, false, Act.Dance, 'oldtown');
  }
  return { souls, company };
}

// What can be seen

export const tone = (l: Look): number => Number(l.dyes[DYE.skin]!.slice(4));
export const shade = (l: Look): 'light' | 'medium' | 'deep' => (['light', 'medium', 'deep'] as const)[Math.floor(tone(l) / 3)]!;

/** Kinds of hair, on the bare head and below a hat. */
const KINDS: Readonly<Record<string, readonly string[]>> = {
  'straight or wavy': ['crop', 'quiff', 'bob', 'long', 'tail', 'bun', 'short', 'knot', 'fringe'],
  'very short or none': ['none', 'buzz', 'crown', 'stubble', 'wreath'],
  curly: ['curls', 'curlsLong'],
  coiled: ['coils', 'afro', 'puffs', 'locs'],
  braided: ['braids', 'cornrows', 'plaits'],
  covered: ['scarf', 'turban', 'wrap', 'veil', 'bind', 'kippah', 'kippahLow', 'kippahCurls', 'kippahAfro', 'kippahBun', 'kippahPuffs'],
};
const kindOf = (piece: string | null): string | undefined => Object.keys(KINDS).find((k) => KINDS[k]!.includes(piece ?? 'none'));
/** Is there a hat, a helmet or a hood on the head? */
export const hatted = (l: Look): boolean => kindOf(l.hair) === undefined;
/** What can be seen, whatever the numbers behind it say: the covering, or else the hair, also below a hat. */
export const hairKind = (l: Look): string => {
  const [on, under] = [kindOf(l.hair), kindOf(l.under)];
  return on === 'covered' || (l.under && under === 'covered') ? 'covered' : (on ?? under)!;
};
/** Their own hair, under whatever they wear. */
export const maneKind = (l: Look): string => kindOf(l.mane)!;
export const covered = (l: Look): boolean => hairKind(l) === 'covered';

export const TRAITS: Readonly<Record<string, (l: Look) => string>> = {
  'skin tone (0 lightest)': (l) => `${tone(l)}`,
  'gender expression': (l) => l.expression,
  age: (l) => l.age,
  'body': (l) => (l.girth > 1.14 ? 'broad' : l.girth < 0.97 ? 'slim' : 'middling'),
  'hair, under any hat': maneKind,
  'hair that shows, also below hats, or a covering': hairKind,
  'hat, helmet or hood': (l) => (hatted(l) ? 'yes' : 'no'),
  'hair or hat': (l) => l.hair ?? 'none',
  'below it': (l) => l.under ?? 'nothing',
  face: (l) => l.face ?? 'bare',
  'clothes below the waist': (l) => (l.skirt === null || l.skirt === 'jacket' ? 'trousers or shorts' : l.skirt === 'mini' || l.skirt === 'knee' || l.skirt === 'long' ? 'skirt or dress' : l.skirt),
  aid: (l) => l.aid,
};

export const share = (souls: readonly Soul[], is: (s: Soul) => boolean): number => souls.filter(is).length / Math.max(1, souls.length);

export function groups(souls: readonly Soul[], by: (s: Soul) => readonly string[]): [string, Soul[]][] {
  const map = new Map<string, Soul[]>();
  for (const s of souls) for (const k of by(s)) (map.get(k) ?? map.set(k, []).get(k)!).push(s);
  return [...map].sort((a, b) => b[1].length - a[1].length);
}

export const ROWS: Readonly<Record<string, (s: Soul) => readonly string[]>> = {
  job: (s) => [s.role],
  activity: (s) => s.acts,
  place: (s) => [s.place],
};

const COLUMNS: readonly [string, (s: Soul) => boolean][] = [
  ['woman', (s) => s.look.expression === 'woman'],
  ['man', (s) => s.look.expression === 'man'],
  ['either', (s) => s.look.expression === 'either'],
  ['light', (s) => shade(s.look) === 'light'],
  ['medium', (s) => shade(s.look) === 'medium'],
  ['deep', (s) => shade(s.look) === 'deep'],
  ['curly, coiled, braided', (s) => ['curly', 'coiled', 'braided'].includes(maneKind(s.look))],
  ['the same, visible', (s) => ['curly', 'coiled', 'braided'].includes(hairKind(s.look))],
  ['covered', (s) => covered(s.look)],
  ['broad', (s) => s.look.girth > 1.14],
  ['child', (s) => s.look.age === 'child'],
  ['old', (s) => s.look.age === 'old'],
  ['wheelchair', (s) => s.look.aid === 'wheelchair'],
  ['any aid', (s) => s.look.aid !== 'none'],
];

/** Two who are of one expression, and two of one tone, of all pairs in company. */
export function mixing(company: readonly Company[]): { pairs: number; same: number; sameTone: number; twins: number } {
  let pairs = 0;
  let same = 0;
  let sameTone = 0;
  let twins = 0;
  for (const g of company) {
    for (let i = 0; i < g.length; i++) {
      for (let k = i + 1; k < g.length; k++) {
        pairs++;
        if (g[i]!.look.expression === g[k]!.look.expression) same++;
        if (tone(g[i]!.look) === tone(g[k]!.look)) sameTone++;
        if (alike(g[i]!.look, g[k]!.look) > 0.75) twins++;
      }
    }
  }
  return { pairs, same: same / pairs, sameTone: sameTone / pairs, twins: twins / pairs };
}

const pct = (v: number): string => (v * 100).toFixed(v > 0 && v < 0.095 ? 1 : 0);

export function report({ souls, company }: Census, title: string): string {
  const out = [`# ${title}`, '', `${souls.length} people, ${new Set(souls.map((s) => s.seed)).size} cities. Shares in percent.`, '', '## In total', ''];
  for (const [name, of] of Object.entries(TRAITS)) {
    const list = groups(souls, (s) => [of(s.look)]);
    if (name.startsWith('skin')) list.sort((a, b) => a[0].localeCompare(b[0]));
    out.push(`- ${name}: ${list.map(([k, l]) => `${k} ${pct(l.length / souls.length)}`).join(', ')}`);
  }
  out.push(`- skin colours in use: ${new Set(souls.map((s) => COLOURS[s.look.dyes[DYE.skin]!])).size}`);
  const m = mixing(company);
  out.push(`- company: ${m.pairs} pairs, same expression ${pct(m.same)}, same skin tone ${pct(m.sameTone)}`);
  for (const [dim, by] of Object.entries(ROWS)) {
    out.push('', `## By ${dim}`, '', `| ${dim} | n | ${COLUMNS.map(([n]) => n).join(' | ')} |`, `|---|---|${COLUMNS.map(() => '---|').join('')}`);
    for (const [k, list] of groups(souls, by)) out.push(`| ${k} | ${list.length} | ${COLUMNS.map(([, is]) => pct(share(list, is))).join(' | ')} |`);
  }
  return out.join('\n') + '\n';
}
