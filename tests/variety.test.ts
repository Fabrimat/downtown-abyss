/**
 * Who is out there: no job, activity, place or season leans one way, and nobody turns into somebody
 * else. Whoever adds a job, a place or something to do finds it counted here, and keeps the shares
 * within these limits.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { hash } from '../src/core/rng';
import { BONE } from '../src/render/gait';
import { COLOURS, DYE, LEFT, PIECES, STEP, Shape, body, make, pieces, type Colour, type Slot, type Wear } from '../src/render/tailor';
import { EXPRESSIONS, YOUNG, cap, dress, dressApart, suit, type Climate, type Look, type Mane } from '../src/render/wardrobe';
import { AIDS, Act, CHAIRED, ELDERS, FREE, ROLES, ROUGH, WHEELS, type Aid, type Role } from '../src/sim/folk';
import { AREAS } from '../src/sim/plan/face';
import { ROWS, born, census, covered, doing, groups, hairKind, hatted, maneKind, mixing, share, shade, tone, type Census, type Soul } from './census';

const CLIMATES: readonly Climate[] = ['mild', 'hot', 'cool', 'cold'];
const grown = (s: Soul): boolean => s.look.age !== 'child';

/** What is aimed for, and among whom. Hair and coverings are counted as they are seen. */
const SHARE: readonly (readonly [string, number, (s: Soul) => boolean, ((s: Soul) => boolean)?])[] = [
  ['woman', 0.4, (s) => s.look.expression === 'woman'],
  ['man', 0.4, (s) => s.look.expression === 'man'],
  ['either', 0.2, (s) => s.look.expression === 'either'],
  ['light skin', 1 / 3, (s) => shade(s.look) === 'light'],
  ['medium skin', 1 / 3, (s) => shade(s.look) === 'medium'],
  ['deep skin', 1 / 3, (s) => shade(s.look) === 'deep'],
  // The years take hair away, and there are more old people where people walk with a stick.
  ['curly, coiled or braided hair', 0.537, (s) => ['curly', 'coiled', 'braided'].includes(hairKind(s.look)), (s) => !covered(s.look) && s.look.age !== 'old'],
  ['covered head', 0.1, (s) => covered(s.look), grown],
  ['broad body', 0.2, (s) => s.look.girth > 1.15, grown],
  ['slim body', 0.255, (s) => s.look.girth < 0.97, grown],
  ['beard or moustache', 0.159, (s) => ['beard', 'beardGlasses', 'moustache'].includes(s.look.face ?? ''), grown],
];
/** Smaller groups say nothing. */
const ENOUGH = 300;
/** People per job, place and activity. So many that a lean of two points is noticed everywhere. */
const MANY = 12_000;

/** Chance alone takes a share this far from its aim: four standard errors, about once in 16,000 times. */
const slack = (p: number, n: number): number => 4 * Math.sqrt((p * (1 - p)) / n);

function lopsided(souls: readonly Soul[], where: string): string[] {
  return SHARE.flatMap(([name, aim, is, among]) => {
    const some = among ? souls.filter(among) : souls;
    if (some.length === 0) return [];
    const got = share(some, is);
    return Math.abs(got - aim) <= slack(aim, some.length) ? [] : [`${where}: ${name} ${(got * 100).toFixed(1)}% of ${some.length}`];
  });
}

/** Everybody at one job, in the clothes for one climate. */
const team = (role: Role, climate: Climate = 'mild', n = MANY): Soul[] => Array.from({ length: n }, (_, k) => ({ seed: k, role, acts: [], place: '', look: suit(dress(hash(k, 5), role), climate) }));

/** What somebody is, apart from what they do and wear. */
const self = (l: Look): unknown[] => [
  l.expression, l.age, l.dyes[DYE.skin], l.dyes[DYE.hair], l.mane, l.cover, l.features, l.girth, l.wide, l.head, l.size,
  l.face === 'beard' || l.face === 'moustache' ? l.face : l.face === 'beardGlasses' ? 'beard' : 'none',
  l.face === 'glasses' || l.face === 'beardGlasses',
];

let all: Census;
beforeAll(() => {
  all = census([1, 3], 6);
}, 240_000);

describe('who is out there', () => {
  test('in total', () => {
    expect(all.souls.length).toBeGreaterThan(5000);
    expect(lopsided(all.souls, 'everybody')).toEqual([]);
    for (let k = 0; k < 9; k++) expect(Math.abs(share(all.souls, (s) => tone(s.look) === k) - 1 / 9), `tone ${k}`).toBeLessThan(slack(1 / 9, all.souls.length));
    expect(share(all.souls, (s) => s.look.aid === 'wheelchair')).toBeGreaterThan(0.02);
  });

  test.each(Object.keys(ROWS))('by %s', (dim) => {
    const list = groups(all.souls, ROWS[dim]!);
    expect(list.filter(([, l]) => l.length >= ENOUGH).length).toBeGreaterThan(7);
    expect(list.flatMap(([k, l]) => (l.length < ENOUGH ? [] : lopsided(l, k)))).toEqual([]);
  });

  test.each(ROLES)('every job, in every season: %s', (role) => {
    const souls = team(role);
    expect(lopsided(souls, role)).toEqual([]);
    for (let k = 0; k < 9; k++) expect(Math.abs(share(souls, (s) => tone(s.look) === k) - 1 / 9), `tone ${k}`).toBeLessThan(slack(1 / 9, MANY));
    for (const e of EXPRESSIONS) {
      const some = souls.filter((s) => s.look.expression === e);
      expect(new Set(some.map((s) => tone(s.look))).size, e).toBe(9);
      expect(new Set(some.map((s) => s.look.mane)).size, e).toBeGreaterThanOrEqual(16);
      // A headscarf is for women, and for those who are not clearly either.
      for (const cover of ['scarf', 'wrap', 'turban', 'kippah']) if (role !== 'pupil' && (cover !== 'scarf' || e !== 'man')) expect(some.some((s) => s.look.cover === cover), `${e} ${cover}`).toBe(true);
    }
    for (const climate of ['hot', 'cool', 'cold'] as const) expect(lopsided(team(role, climate), `${role}, ${climate}`)).toEqual([]);
  }, 60_000);

  test.each(AREAS)('every place, by day and by night: %s', (place) => {
    const souls = Array.from({ length: MANY }, (_, k): Soul => {
      const o = born((['person', 'person', 'worker', 'jogger', 'gazer'] as const)[k % 5]!, hash(k, 6), place, k % 2);
      return { seed: k, role: ROLES[o.job]!, acts: doing(o, Act.Free), place, look: dress(o.look, ROLES[o.job], AIDS[o.aid]) };
    });
    expect(lopsided(souls, place)).toEqual([]);
    for (const [job, l] of groups(souls, (s) => [s.role])) if (l.length >= ENOUGH) expect(lopsided(l, `${place}, ${job}`)).toEqual([]);
    for (const [act, l] of groups(souls, (s) => s.acts)) expect(lopsided(l, `${place}, ${act}`)).toEqual([]);
    // Grey hair and wheelchairs belong everywhere too. One in five here looks at a phone, and those walk.
    const wheels = share(souls, (s) => s.look.aid === 'wheelchair');
    expect(wheels).toBeGreaterThan(0.01);
    expect(wheels).toBeLessThan(0.045);
    const old = share(souls, (s) => s.look.age === 'old');
    expect(old).toBeGreaterThan(0.1);
    expect(old).toBeLessThan(0.27);
  }, 60_000);

  test('age: as much grey hair at every job, children at none', () => {
    for (const role of ROLES) {
      const souls = team(role);
      const old = share(souls, (s) => s.look.age === 'old');
      const child = share(souls, (s) => s.look.age === 'child');
      if (role === 'pupil') expect(child).toBe(1);
      else {
        const grey = ELDERS * (1 - child);
        expect(Math.abs(old - grey), role).toBeLessThan(slack(grey, MANY));
        if (FREE.has(role)) expect(Math.abs(child - 0.15), role).toBeLessThan(slack(0.15, MANY));
        else expect(child, role).toBe(0);
      }
    }
  }, 60_000);

  test('wheelchairs: the same share at every job that is done in one, busy with everything that goes', () => {
    const wheels = (role: Role, act: Act, still: boolean, place = 'suburbs', steep = false): number => {
      let n = 0;
      for (let k = 0; k < MANY; k++) if (AIDS[born(role === 'sport' ? 'jogger' : 'person', hash(k, 8), place, 0, role, still, act, steep).aid] === 'wheelchair') n++;
      return n / MANY;
    };
    for (const role of ROLES) {
      const aim = WHEELS.has(role) ? 0.045 : 0;
      expect(Math.abs(wheels(role, Act.Free, false) - aim), role).toBeLessThanOrEqual(slack(aim, MANY));
      for (const act of [Act.Free, Act.Sit, Act.Talk, Act.Chat, Act.Rest, Act.Use, Act.Sweep, Act.Hoe, Act.Fish, Act.Dance]) {
        const want = CHAIRED.has(act) ? aim : 0;
        expect(Math.abs(wheels(role, act, true) - want), `${role} ${act}`).toBeLessThanOrEqual(slack(want, MANY));
      }
    }
    // What is left out on purpose, see the comments in folk.ts.
    expect(ROLES.filter((r) => !WHEELS.has(r))).toEqual(['builder', 'farmer', 'cleaner', 'biker', 'racer', 'home', 'guest', 'keeper', 'referee', 'skater', 'skaterguest', 'goalie', 'fielder', 'fielderguest', 'batter', 'batterguest', 'zookeeper']);
    for (const place of ROUGH) expect(wheels('casual', Act.Rest, true, place)).toBe(0);
    expect(wheels('casual', Act.Free, false, 'suburbs', true)).toBe(0);
  }, 60_000);

  test('people in wheelchairs wear skirts, dresses and robes as often as others', () => {
    for (const climate of CLIMATES) {
      const skirts = (aid: Aid): number => {
        const souls = Array.from({ length: MANY }, (_, k) => suit(dress(hash(k, 9), 'casual', aid), climate));
        return souls.filter((l) => l.skirt && ['mini', 'knee', 'long', 'coat', 'tunic'].includes(l.skirt)).length / MANY;
      };
      const others = skirts('none');
      expect(others).toBeGreaterThan(0.15);
      expect(Math.abs(skirts('wheelchair') - others), climate).toBeLessThan(0.02);
    }
  }, 60_000);

  test('couples and groups are any mix', () => {
    const { pairs, same, sameTone } = mixing(all.company);
    expect(pairs).toBeGreaterThan(300);
    // What chance would give: 0.4² + 0.4² + 0.2², and one tone in nine.
    expect(Math.abs(same - 0.36)).toBeLessThan(slack(0.36, pairs));
    expect(Math.abs(sameTone - 1 / 9)).toBeLessThan(slack(1 / 9, pairs));
    for (const e of EXPRESSIONS) expect(all.company.some((g) => g.filter((s) => s.look.expression === e).length > 1), e).toBe(true);
    // Whoever is on wheels or walks with a stick has company too.
    for (const aid of ['wheelchair', 'stick', 'pram', 'dog']) expect(all.company.some((g) => g.some((s) => s.look.aid === aid)), aid).toBe(true);
  });

  test('a small lean at one job is noticed', () => {
    const souls = team('nurse');
    /** What is reported when one in so many is somebody else. */
    const bend = (one: number, change: (l: Look) => Partial<Look> | null): string => lopsided(souls.map((s, k) => {
      const more = k % one === 0 ? change(s.look) : null;
      return more ? { ...s, look: { ...s.look, ...more } } : s;
    }), 'nurse').join();
    const dyed = (l: Look, c: Colour): Partial<Look> => ({ dyes: l.dyes.map((d, i) => (i === DYE.skin ? c : d)) });
    expect(bend(1, () => null)).toBe('');
    expect(bend(20, () => ({ expression: 'woman' }))).toMatch(/ woman/);
    expect(bend(20, () => ({ expression: 'man' }))).toMatch(/ man/);
    expect(bend(20, (l) => dyed(l, 'skin1'))).toMatch(/light skin/);
    expect(bend(20, (l) => dyed(l, 'skin7'))).toMatch(/deep skin/);
    expect(bend(20, () => ({ girth: 1.2 }))).toMatch(/broad body/);
    // One covering in four missing, and curls below a helmet that turn smooth, as they once did.
    expect(bend(4, (l) => (l.cover ? { cover: null, hair: 'crop', under: null } : null))).toMatch(/covered head/);
    expect(lopsided(team('builder').map((s) => (s.look.under && !s.look.cover ? { ...s, look: { ...s.look, under: 'short' } } : s)), 'builder').join()).toMatch(/curly/);
  }, 60_000);
});

describe('the same person', () => {
  test('at every job, in every season and beside any neighbour', () => {
    const near: Look[] = [];
    for (let k = 0; k < 1500; k++) {
      const seed = hash(k, 13);
      const first = JSON.stringify(self(dress(seed, 'casual', 'none', 'adult')));
      for (const role of ROLES) for (const climate of CLIMATES) if (JSON.stringify(self(suit(dress(seed, role, 'none', 'adult', k % 6), climate))) !== first) expect.fail(`${seed} is somebody else as ${role}, ${climate}`);
      // The same again among those who are there already, one of them in the very same clothes.
      const role = ROLES[k % ROLES.length]!;
      const alone = dressApart(seed, [], role);
      const twin = dressApart(seed, [alone, ...near.slice(-8)], role, 'none', CLIMATES[k % 4]);
      expect(self(twin), role).toEqual(self(alone));
      near.push(twin);
    }
  }, 60_000);

  test('children wear caps, sun hats and woolly hats, and nothing else on their heads', () => {
    const own: ReadonlySet<string | null> = new Set(YOUNG);
    expect([...own].sort()).toEqual(['beanie', 'cap', 'sunhat']);
    const seen = new Set<string>();
    for (const role of ROLES) {
      for (const climate of CLIMATES) {
        for (let k = 0; k < 3000; k++) {
          const l = suit(dress(hash(k, 13), role, 'none', 'child'), climate);
          if (l.cover || covered(l)) expect.fail(`${role}, ${climate}: ${l.cover} ${l.hair} ${l.under}`);
          if (!hatted(l)) continue;
          if (!own.has(l.hair)) expect.fail(`${role}, ${climate}: ${l.hair}`);
          seen.add(l.hair!);
        }
      }
    }
    expect(seen).toEqual(own);
    // Whoever is out in the city as a child, too.
    expect(all.souls.filter((s) => s.look.age === 'child').length).toBeGreaterThan(300);
    expect(all.souls.filter((s) => s.look.age === 'child' && (s.look.cover || (hatted(s.look) && !own.has(s.look.hair)))).length).toBe(0);
  }, 60_000);

  test('it is the clothes that change for the neighbours', () => {
    let other = 0;
    for (let k = 0; k < 300; k++) if (dressApart(k, [dress(k, 'casual')], 'casual').outfit > 0) other++;
    expect(other).toBeGreaterThan(280);
  });

  test('hair and coverings can be seen with every hat, at every job and in every season', () => {
    for (const role of ROLES) {
      const below = new Set<string>();
      for (const climate of CLIMATES) {
        for (const { look: l } of team(role, climate, 3000)) {
          const kind = hairKind(l);
          if (kind !== (l.cover ? 'covered' : maneKind(l))) expect.fail(`${role}, ${climate}: ${l.mane} ${l.cover} shows as ${l.hair} ${l.under}`);
          if (l.cover === 'kippah' && l.hair !== l.mane) expect.fail(`${role}: ${l.hair} and a kippah`);
          if (hatted(l)) below.add(kind);
        }
      }
      // Under the hats of the job or of the season there is hair of every kind.
      for (const kind of ['straight or wavy', 'very short or none', 'curly', 'coiled', 'braided']) expect(below, role).toContain(kind);
    }
    // A headscarf and a wrap are seen under a helmet, a turban and a kippah instead of it.
    for (const role of ['builder', 'police'] as const) {
      const some = team(role).map((s) => s.look);
      expect(new Set(some.filter((l) => l.cover).map((l) => `${l.cover}: ${hatted(l) ? 'hat' : 'no hat'}`))).toEqual(new Set(['scarf: hat', 'wrap: hat', 'turban: no hat', 'kippah: no hat']));
      expect(some.some((l) => l.cover === 'wrap' && l.face === 'beard')).toBe(true);
    }
  }, 60_000);

  test('the cloth below a helmet leaves brows and beards the colour of the hair', () => {
    const paints = (['veil', 'bind'] as const).flatMap((name) => make(PIECES.under[name], false).data.filter((_, i) => i % STEP === 6));
    expect(new Set(paints)).toEqual(new Set([DYE.skirt]));
    // That dye is free: there is no skirt below a helmet or the cap of a uniform.
    for (const role of ['builder', 'police'] as const) for (const { look } of team(role, 'cold', 2000)) expect(look.skirt).toBeNull();
  });

  test('a headscarf comes with covered arms and legs, on every job and in every weather', () => {
    let n = 0;
    for (let k = 0; k < 20_000; k++) {
      const look = dress(k);
      if (look.cover !== 'scarf') continue;
      n++;
      for (const l of [look, suit(look, 'hot'), suit(look, 'cold')]) {
        for (const part of [DYE.sleeve, DYE.cuff, DYE.thigh, DYE.shin]) expect(COLOURS[l.dyes[part]!], `${l.role} ${part}`).not.toBe(COLOURS[l.dyes[DYE.skin]!]);
        expect(l.skirt).not.toBe('mini');
      }
    }
    expect(n).toBeGreaterThan(300);
  });

  test('very dark skin does not disappear in dark clothes', () => {
    const dim: readonly Colour[] = ['navy', 'night', 'ink', 'slate', 'earth', 'wine', 'forest', 'violet', 'police'];
    for (const role of ROLES) for (const climate of ['mild', 'cold'] as const) {
      const deep = team(role, climate, 6000).filter((s) => tone(s.look) > 5);
      expect(share(deep, ({ look: l }) => dim.includes(l.dyes[DYE.top]!) && dim.includes(l.dyes[DYE.thigh]!)), `${role} ${climate}`).toBeLessThan(0.3);
    }
  }, 60_000);
});

describe('hair and hats', () => {
  type V = [number, number, number];
  type Tri = [V, V, V];
  const triangles = (slot: 'hair' | 'under', name: string, far = false): Tri[] => {
    const { data } = make((PIECES[slot] as Record<string, Parameters<typeof make>[0]>)[name]!, far);
    const at = (i: number): V => [data[i * STEP]!, data[i * STEP + 1]!, data[i * STEP + 2]!];
    return Array.from({ length: data.length / STEP / 3 }, (_, t) => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)]);
  };
  const SPOTS = [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.34, 0.33], [0.7, 0.15], [0.15, 0.7], [0.15, 0.15]] as const;
  /** Places all over a piece. */
  const dots = (list: readonly Tri[]): V[] => list.flatMap((t) => SPOTS.map(([a, b]) => [0, 1, 2].map((i) => t[0][i]! * a + t[1][i]! * b + t[2][i]! * (1 - a - b)) as V));
  const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  /** How far along a ray the first triangle is, or Infinity. */
  const hit = (from: V, dir: V, list: readonly Tri[]): number => {
    let best = Infinity;
    for (const [a, b, c] of list) {
      const e = sub(b, a);
      const f = sub(c, a);
      const p = cross(dir, f);
      const det = dot(e, p);
      if (Math.abs(det) < 1e-12) continue;
      const s = sub(from, a);
      const u = dot(s, p) / det;
      const q = cross(s, e);
      const v = dot(dir, q) / det;
      const t = dot(f, q) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && t > 1e-6) best = Math.min(best, t);
    }
    return best;
  };

  const HATS = ['cap', 'beanie', 'sunhat', 'straw', 'bucket', 'beret', 'helmet', 'peaked', 'bonnet', 'wrap'] as const;
  const BELOW = (Object.keys(PIECES.under) as Wear['under'][]).filter((k) => !k.startsWith('kippah') && k !== 'fringe');

  test.each(HATS)('nothing sticks through: %s', (hat) => {
    const bad: string[] = [];
    for (const far of [false, true]) {
      const shell = triangles('hair', hat, far);
      for (const under of BELOW) {
        let worst = 0;
        for (const [x, y, z] of dots(triangles('under', under, far))) {
          const d = Math.hypot(x, z + 0.01);
          if (d < 0.05) continue;
          // From there to the middle of the head: is there any hat on the way?
          const t = hit([x, y, z], [-x / d, 0, -(z + 0.01) / d], shell);
          if (t < d) worst = Math.max(worst, t);
        }
        // From far away a finger more does no harm.
        if (worst > (far ? 0.022 : 0.008)) bad.push(`${under}${far ? ' far' : ''} ${(worst * 100).toFixed(1)} cm`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('no scalp comes through hair', () => {
    const s = new Shape(false);
    body(s);
    const { data } = s;
    const scalp: V[] = [];
    // The upper back of the head, all over its surface. The head is the only skin on that bone.
    const at = (i: number): V => [data[i * STEP]!, data[i * STEP + 1]!, data[i * STEP + 2]!];
    const skull = Array.from({ length: data.length / STEP / 3 }, (_, t) => t * 3).filter((i) => data[i * STEP + 3] === BONE.head && data[i * STEP + 6] === DYE.skin).map((i): Tri => [at(i), at(i + 1), at(i + 2)]);
    for (const p of dots(skull)) if (p[1] > 0.28 && p[2] < 0.08) scalp.push(p);
    expect(scalp.length).toBeGreaterThan(50);
    const bad: string[] = [];
    for (const mane of ['crop', 'buzz', 'quiff', 'bob', 'long', 'tail', 'bun', 'curls', 'curlsLong', 'coils', 'afro', 'puffs', 'locs', 'braids', 'cornrows', 'plaits']) {
      const hair = triangles('hair', mane);
      const bare = scalp.filter(([x, y, z]) => {
        const d = Math.hypot(x, y - 0.2, z);
        return hit([x, y, z], [x / d, (y - 0.2) / d, z / d], hair) === Infinity;
      });
      if (bare.length) bad.push(`${mane}: ${bare.length} of ${scalp.length}, at ${bare[0]!.map((v) => v.toFixed(3)).join(' ')}`);
    }
    expect(bad).toEqual([]);
  });

  test('a kippah lies on every kind of hair, neither in it nor above it', () => {
    const head = triangles('hair', 'buzz').map((t) => t.map(([x, y, z]) => [x * 0.98, y - 0.008, z * 0.98]) as Tri);
    const bad: string[] = [];
    for (const mane of [null, 'crop', 'buzz', 'quiff', 'bob', 'long', 'tail', 'bun', 'curls', 'curlsLong', 'coils', 'afro', 'puffs', 'locs', 'braids', 'cornrows', 'plaits', 'crown'] as (Mane | null)[]) {
      const look: Look = { ...dress(1), cover: 'kippah', mane };
      cap(look, 'helmet');
      expect(look.hair).toBe(mane);
      const hair = [...head, ...(mane ? triangles('hair', mane) : [])];
      const cloth = triangles('under', look.under!);
      const spots = dots(cloth);
      const hidden = share(spots as never, ((p: V) => hit(p, [0, 1, 0], hair) < 1) as never);
      const corners = cloth.flat();
      const low = Math.min(...corners.map((p) => p[1]));
      const gap = Math.max(...corners.filter((p) => p[1] < low + 0.03).map((p) => hit([p[0], p[1] + 0.03, p[2]], [0, -1, 0], hair) - 0.03));
      if (hidden > 0.3 || gap > 0.035) bad.push(`${mane}: ${(hidden * 100).toFixed(0)}% hidden, ${(gap * 100).toFixed(1)} cm above`);
    }
    expect(bad).toEqual([]);
  });

  test('hair below a hat fits into the place of the left hand, and the whole figure stays within its budget', () => {
    for (const far of [false, true]) {
      const most = (slot: Slot): number => Math.max(...pieces(slot).map(([, p]) => make(p, far).triangles));
      const room = far ? most('item') : LEFT;
      for (const [name, piece] of pieces('under')) expect(make(piece, far).triangles, `${name} ${far}`).toBeLessThanOrEqual(room);
      const s = new Shape(far);
      body(s);
      const sum = s.triangles + most('hair') + most('face') + most('skirt') + most('load') + most('item') + Math.min(LEFT, most('item'));
      expect(sum).toBeLessThanOrEqual(far ? 303 : 834);
    }
  });
});
