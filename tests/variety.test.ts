/**
 * Who is out there: no job, activity or place leans one way. Whoever adds a job, a place or
 * something to do finds it counted here, and keeps the shares within these limits.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { hash } from '../src/core/rng';
import { COLOURS, DYE, make, pieces } from '../src/render/tailor';
import { EXPRESSIONS, dress, suit, type Look } from '../src/render/wardrobe';
import { ROLES } from '../src/sim/folk';
import { ROWS, census, covered, groups, maneKind, mixing, share, shade, tone, type Census, type Soul } from './census';

/** What is aimed for. */
const SHARE: readonly (readonly [string, number, (s: Soul) => boolean])[] = [
  ['woman', 0.4, (s) => s.look.expression === 'woman'],
  ['man', 0.4, (s) => s.look.expression === 'man'],
  ['either', 0.2, (s) => s.look.expression === 'either'],
  ['light skin', 1 / 3, (s) => shade(s.look) === 'light'],
  ['medium skin', 1 / 3, (s) => shade(s.look) === 'medium'],
  ['deep skin', 1 / 3, (s) => shade(s.look) === 'deep'],
  ['curly, coiled or braided', 0.53, (s) => ['curly', 'coiled', 'braided'].includes(maneKind(s.look))],
  ['covered head', 0.1, (s) => covered(s.look)],
];
/** Smaller groups say nothing. */
const ENOUGH = 40;

/** Chance alone takes a share this far from its aim: five points, or four standard errors. */
const slack = (p: number, n: number): number => Math.max(0.06, 4 * Math.sqrt((p * (1 - p)) / n));

function lopsided(souls: readonly Soul[], where: string): string[] {
  return SHARE.flatMap(([name, aim, is]) => {
    const got = share(souls, is);
    return Math.abs(got - aim) <= slack(aim, souls.length) ? [] : [`${where}: ${name} ${(got * 100).toFixed(1)}% of ${souls.length}`];
  });
}

let all: Census;
beforeAll(() => {
  all = census([1, 3], 6);
}, 240_000);

describe('who is out there', () => {
  test('in total', () => {
    expect(all.souls.length).toBeGreaterThan(5000);
    expect(lopsided(all.souls, 'everybody')).toEqual([]);
    for (let k = 0; k < 9; k++) expect(share(all.souls, (s) => tone(s.look) === k), `tone ${k}`).toBeCloseTo(1 / 9, 1);
    expect(share(all.souls, (s) => s.look.aid === 'wheelchair')).toBeGreaterThan(0.012);
  });

  test.each(Object.keys(ROWS))('by %s', (dim) => {
    const list = groups(all.souls, ROWS[dim]!);
    expect(list.filter(([, l]) => l.length >= ENOUGH).length).toBeGreaterThan(8);
    expect(list.flatMap(([k, l]) => (l.length < ENOUGH ? [] : lopsided(l, k)))).toEqual([]);
  });

  test.each(ROLES)('every job, also the rare ones: %s', (role) => {
    const souls = Array.from({ length: 3000 }, (_, k) => ({ seed: k, role, acts: [], place: '', look: dress(hash(k, 5), role) }));
    expect(lopsided(souls, role)).toEqual([]);
    for (const e of EXPRESSIONS) {
      const some = souls.filter((s) => s.look.expression === e);
      expect(new Set(some.map((s) => tone(s.look))).size, e).toBe(9);
      expect(new Set(some.map((s) => s.look.mane)).size, e).toBeGreaterThanOrEqual(16);
    }
  });

  test('jobs that can be done sitting are also done in a wheelchair', () => {
    for (const role of ['casual', 'shopper', 'smart', 'tourist', 'office', 'nurse']) expect(all.souls.some((s) => s.role === role && s.look.aid === 'wheelchair'), role).toBe(true);
  });

  test('couples and groups are any mix', () => {
    const { pairs, same, sameTone } = mixing(all.company);
    expect(pairs).toBeGreaterThan(300);
    // What chance would give: 0.4² + 0.4² + 0.2², and one tone in nine.
    expect(Math.abs(same - 0.36)).toBeLessThan(0.08);
    expect(Math.abs(sameTone - 1 / 9)).toBeLessThan(0.05);
    for (const e of EXPRESSIONS) expect(all.company.some((g) => g.filter((s) => s.look.expression === e).length > 1), e).toBe(true);
  });
});

describe('traits', () => {
  /** What somebody is, apart from what they do and wear. */
  const self = (l: Look): unknown[] => [l.expression, l.dyes[DYE.skin], l.mane, l.features, l.girth, l.wide, l.head, l.size];

  test('the job does not change who somebody is', () => {
    for (let k = 0; k < 500; k++) {
      const [first, ...rest] = ROLES.map((role) => dress(k, role, 'none', 'adult'));
      for (const look of rest) expect(self(look), look.role).toEqual(self(first!));
    }
  });

  test('a headscarf comes with covered arms and legs, on every job and in every weather', () => {
    let n = 0;
    for (let k = 0; k < 20_000; k++) {
      const look = dress(k);
      if (!['scarf', 'helmetScarf', 'peakedScarf'].includes(look.hair ?? '')) continue;
      n++;
      for (const l of [look, suit(look, 'hot'), suit(look, 'cold')]) {
        for (const part of [DYE.sleeve, DYE.cuff, DYE.thigh, DYE.shin]) expect(COLOURS[l.dyes[part]!], `${l.role} ${part}`).not.toBe(COLOURS[l.dyes[DYE.skin]!]);
        expect(l.skirt).not.toBe('mini');
      }
    }
    expect(n).toBeGreaterThan(300);
  });

  test('new hair costs no more than the old: every body pays for the largest piece', () => {
    for (const [far, most] of [[false, 88], [true, 46]] as const) for (const [name, piece] of pieces('hair')) expect(make(piece, far).triangles, name).toBeLessThanOrEqual(most);
  });
});
