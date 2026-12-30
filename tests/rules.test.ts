/** Growth, hunger, chains, save data and quality. */
import { describe, expect, test } from 'vitest';
import { LOOKS } from '../src/looks';
import { MODES } from '../src/modes';
import { Governor, LEVELS } from '../src/render/quality';
import { ZOOM } from '../src/sim/lens';
import { MAX_RECORDS, WORLD, defaultSave, elsewhere, parseSave, recordRun, type RunSummary } from '../src/save';
import { ARCH, ARCHETYPES, MENU, footprintNeed, rooted } from '../src/sim/archetypes';
import { Chain, SOFT_CAP, START_RADIUS, attentionDecay, attentionGain, canSwallow, drainRate, feedOf, massForLevel, massOf, radiusForMass, scoreFor, speedFor } from '../src/sim/rules';

describe('growth', () => {
  test('is steady, never shrinks and slows down past the soft cap', () => {
    expect(radiusForMass(0)).toBeCloseTo(START_RADIUS);
    let last = 0;
    for (let m = 0; m < 1e7; m = m * 1.2 + 1) {
      const r = radiusForMass(m);
      expect(r).toBeGreaterThan(last);
      expect(r).toBeLessThan(SOFT_CAP + 9);
      last = r;
    }
  });

  test('has no jump at the soft cap', () => {
    let lo = 0;
    let hi = 1e6;
    for (let k = 0; k < 80; k++) {
      const mid = (lo + hi) / 2;
      if (radiusForMass(mid) < SOFT_CAP) lo = mid;
      else hi = mid;
    }
    expect(radiusForMass(hi * 1.001) - radiusForMass(lo * 0.999)).toBeLessThan(0.05);
  });

  test('bigger food is worth more, and levels need ever more of it', () => {
    expect(massOf(4)).toBeGreaterThan(massOf(2) * 2);
    expect(massForLevel(1)).toBe(0);
    for (let l = 2; l < 30; l++) expect(massForLevel(l + 1) - massForLevel(l)).toBeGreaterThan(massForLevel(l) - massForLevel(l - 1) - 1e-9);
  });

  test('a larger hole moves faster', () => {
    expect(speedFor(8)).toBeGreaterThan(speedFor(1));
    expect(speedFor(1, 1.1)).toBeCloseTo(speedFor(1) * 1.1);
  });
});

describe('swallowing', () => {
  test('needs a wide enough hole', () => {
    expect(canSwallow(1, 1)).toBe(true);
    expect(canSwallow(1.01, 1)).toBe(false);
    expect(canSwallow(1.07, 1, 1.07)).toBe(true);
  });

  test('long things tip in, wide things do not', () => {
    expect(footprintNeed(2.6, 9.6)).toBeLessThan(footprintNeed(9.6, 9.6));
    expect(ARCH.bus.need).toBeLessThan(ARCH.house.need);
    expect(ARCH.can.need).toBeLessThan(START_RADIUS);
  });

  test('the menu is sorted and every entry has a sane size', () => {
    for (let k = 1; k < MENU.length; k++) expect(MENU[k]!.need).toBeGreaterThanOrEqual(MENU[k - 1]!.need);
    for (const a of ARCHETYPES) {
      expect(a.need).toBeGreaterThan(0);
      // The mouth of a tunnel and the end of a dam belong to the land.
      if (rooted(a)) continue;
      // The headquarters of the Department are the last thing one grows for.
      if (a.key === 'hqtower') expect(a.need).toBe(SOFT_CAP);
      else expect(a.need).toBeLessThan(SOFT_CAP);
    }
  });
});

describe('hunger', () => {
  test('gets worse with time and at night, and better with slow digestion', () => {
    expect(drainRate(300)).toBeGreaterThan(drainRate(0));
    expect(drainRate(60, 1, 1)).toBeGreaterThan(drainRate(60));
    expect(drainRate(60, 0.86)).toBeLessThan(drainRate(60));
  });

  test('crumbs stop filling a big hole', () => {
    expect(feedOf(1, 1)).toBeGreaterThan(5);
    expect(feedOf(1, 10)).toBeLessThan(0.5);
    expect(feedOf(50, 1)).toBeLessThanOrEqual(30);
  });
});

describe('chains', () => {
  test('reward variety, not quantity', () => {
    const c = new Chain();
    for (let k = 0; k < 10; k++) c.bite('street', 1, 1, 3);
    expect(c.count).toBe(10);
    expect(c.multiplier).toBe(1);
    c.bite('people', 1, 1, 3);
    c.bite('nature', 1, 1, 3);
    expect(c.multiplier).toBe(3);
    expect(c.has('people')).toBe(true);
    expect(c.has('rail')).toBe(false);
    expect(scoreFor(1, 1, 3)).toBe(3 * scoreFor(1, 1, 1));
  });

  test('five kinds make a square meal', () => {
    const c = new Chain();
    for (const k of ['street', 'people', 'nature', 'vehicles'] as const) expect(c.bite(k, 1, 1, 3)).toBe(false);
    expect(c.bite('buildings', 1, 1, 3)).toBe(true);
  });

  test('break when the timer runs out, and ignore crumbs', () => {
    const c = new Chain();
    c.bite('street', 1, 1, 2);
    c.tick(1.9);
    expect(c.count).toBe(1);
    c.bite('street', 0.5, 10, 2);
    expect(c.count).toBe(1);
    // Nobody is a crumb.
    c.bite('people', 0.22, 20, 2);
    expect(c.count).toBe(2);
    c.tick(1.95);
    c.tick(0.2);
    expect(c.count).toBe(0);
    expect(c.multiplier).toBe(1);
  });
});

describe('attention', () => {
  test('stays between 0 and 5 and never drops below what the run length asks for', () => {
    let a = 5;
    for (let k = 0; k < 6000; k++) a = attentionDecay(a, 600, 1, 0.1);
    expect(a).toBeCloseTo(2.2);
    expect(attentionDecay(9, 0, 0, 0)).toBe(5);
    expect(attentionGain('civic', 1, 1)).toBeGreaterThan(attentionGain('street', 1, 1));
  });
});

const run = (score: number, extra: Partial<RunSummary> = {}): RunSummary => ({
  score,
  time: 100,
  radius: 3,
  city: '',
  world: WORLD,
  day: 1,
  meals: 0,
  counts: { street: 1, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 },
  mode: 'hungry',
  ...extra,
});

describe('save data', () => {
  test('a city is another one with every other number, also with a larger one', () => {
    expect(elsewhere(WORLD)).toBe(false);
    for (const n of [1, WORLD - 1, WORLD + 1, WORLD + 20]) expect(elsewhere(n), `${n}`).toBe(true);
    // Whoever comes back from a newer game keeps its number until the news has been shown.
    const back = parseSave(JSON.stringify({ taught: true, world: WORLD + 1, records: [{ score: 5, city: 'Gravelton', world: WORLD + 1 }] }));
    expect(elsewhere(back.world)).toBe(true);
    expect(elsewhere(back.modes.hungry.records[0]!.world)).toBe(true);
  });

  test('a run cut off by the browser survives, damaged ones do not', () => {
    const counts = { street: 3, people: 2, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 };
    const s = defaultSave();
    s.open = { id: 'k3x-1', score: 900, time: 60, radius: 2, city: 'Gravelton', world: WORLD, day: 1, meals: 1, downs: 2, corks: 1, counts, mode: 'sated' };
    const back = parseSave(JSON.stringify(s));
    expect(back.open).toEqual(s.open);
    recordRun(back, back.open!);
    expect(back.modes.sated.records).toHaveLength(1);
    expect(back.modes.hungry.records).toHaveLength(0);
    // One from before there were modes.
    for (const [relaxed, mode] of [[true, 'sated'], [false, 'hungry'], [undefined, 'hungry']] as const) expect(parseSave(JSON.stringify({ open: { ...s.open, mode: undefined, relaxed } })).open!.mode).toBe(mode);
    for (const open of [null, 7, {}, { score: 'x' }, []]) expect(parseSave(JSON.stringify({ open })).open).toBeNull();
    expect(parseSave('{"open":{"score":5}}').open).toMatchObject({ score: 5, counts: { people: 0 } });
  });

  test('survives a round trip', () => {
    const s = defaultSave();
    s.settings.city = 'Gravelton';
    s.settings.quality = 'low';
    recordRun(s, run(500));
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });

  test('a completed run is on the list as one, and the others are not', () => {
    const s = defaultSave();
    recordRun(s, run(500, { completed: true }));
    recordRun(s, run(700));
    expect(parseSave(JSON.stringify(s)).modes.hungry.records.map((r) => r.completed)).toEqual([undefined, true]);
  });

  test('a save from before the collection keeps everything and starts with an empty one', () => {
    const s = defaultSave();
    recordRun(s, run(700, { radius: 9, downs: 2, corks: 1 }));
    recordRun(s, run(300, { mode: 'sated' }));
    s.look = 'cake';
    s.taught = true;
    s.totals.runs = 40;
    const { feats, ...old } = s;
    expect(feats.mutations).toEqual([]);
    const back = parseSave(JSON.stringify({ ...old, version: 1 }));
    expect({ ...back, look: 'cake' }).toEqual(s);
  });

  test('the collection survives, without strangers or doubles', () => {
    const s = defaultSave();
    s.feats.mutations = ['jaw', 'litter'];
    expect(parseSave(JSON.stringify(s)).feats.mutations).toEqual(['jaw', 'litter']);
    expect(parseSave('{"feats":{"mutations":["litter","jaw","jaw","dessert","planet",7,null]}}').feats.mutations).toEqual(['jaw', 'litter']);
    for (const list of ['"jaw"', '{}', '3', 'null']) expect(parseSave(`{"feats":{"mutations":${list}}}`).feats.mutations).toEqual([]);
    // Everything that could be collected before there were so many is still there.
    const before = ['jaw', 'digestion', 'legs', 'rim', 'memory', 'lungs', 'acid', 'owl', 'crowd', 'fare', 'tremor', 'paperwork'];
    expect(new Set(parseSave(JSON.stringify({ feats: { mutations: before } })).feats.mutations)).toEqual(new Set(before));
  });

  test('falls back field by field when it is damaged', () => {
    const base = defaultSave();
    for (const raw of [null, '', '{', 'null', '[]', '42', '"x"', '{"settings":7,"records":"no","totals":[]}']) expect(parseSave(raw)).toEqual(base);
    const s = parseSave(
      JSON.stringify({
        settings: { sound: 9, music: 'loud', shake: false, quality: 'cinema', city: 'x'.repeat(99) },
        records: [{ score: 5 }, null, { score: 'a' }, { score: 90, time: -4 }],
        totals: { runs: 3, swallowed: { rail: 4, planets: 9 } },
        look: 'cake',
      }),
    );
    expect(s.settings.sound).toBe(1);
    expect(s.settings.music).toBe(base.settings.music);
    expect(s.settings.ambience).toBe(base.settings.ambience);
    expect(s.settings.shake).toBe(false);
    expect(s.settings.quality).toBe('auto');
    expect(s.settings.city).toHaveLength(24);
    expect(s.modes.hungry.records.map((r) => r.score)).toEqual([90, 5]);
    expect(s.modes.hungry.records[0]!.time).toBe(0);
    expect(s.totals.runs).toBe(3);
    expect(s.totals.swallowed.rail).toBe(4);
    expect(s.look, 'a locked look cannot be worn').toBe(LOOKS[0]!.id);
  });

  test('keeps the best runs in order and reports the rank', () => {
    const s = defaultSave();
    for (const n of [10, 50, 30, 20, 40]) recordRun(s, run(n));
    expect(s.modes.hungry.records.map((r) => r.score)).toEqual([50, 40, 30, 20, 10]);
    expect(recordRun(s, run(45)).rank).toBe(2);
    expect(recordRun(s, run(1)).rank).toBe(0);
    expect(recordRun(s, run(0)).rank).toBe(0);
    expect(s.modes.hungry.records).toHaveLength(MAX_RECORDS);
    expect(s.totals.runs).toBe(8);
    expect(s.totals.swallowed.street).toBe(8);
  });

  test('every mode has results of its own, and size or days unlock nothing without hunger', () => {
    const s = defaultSave();
    recordRun(s, run(100));
    expect(recordRun(s, run(900, { mode: 'sated', radius: 20, day: 9, meals: 12 }))).toEqual({ rank: 1, unlocked: ['cake'] });
    const [hungry, sated] = MODES;
    expect(hungry!.records(s).map((r) => r.score)).toEqual([100]);
    expect(sated!.records(s).map((r) => r.score)).toEqual([900]);
    expect(hungry!.totals(s)).toMatchObject({ runs: 1, meals: 0, bestRadius: 3, bestDay: 1 });
    expect(sated!.totals(s)).toMatchObject({ runs: 1, meals: 12, bestRadius: 20, bestDay: 9 });
    expect(s.totals).toMatchObject({ runs: 2, meals: 12, bestRadius: 3, bestDay: 1 });
    s.settings.mode = 'sated';
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });

  test('a save from before there were modes loses nothing', () => {
    const totals = { runs: 7, time: 900, meals: 5, bestRadius: 6.5, bestDay: 2, downs: 1, corks: 0, swallowed: { people: 40 } };
    const old = parseSave(JSON.stringify({ settings: { hunger: false }, records: [{ score: 5 }, { score: 9 }], relaxed: [{ score: 800, radius: 12 }], totals }));
    expect(old.settings.mode).toBe('sated');
    expect(old.modes.hungry.records.map((r) => r.score)).toEqual([9, 5]);
    expect(old.modes.sated.records.map((r) => r.score)).toEqual([800]);
    // The sums were never kept apart: each mode has what the lists prove, see sums.test.ts.
    expect(old.modes.hungry.totals).toMatchObject({ runs: 2, meals: 0, bestRadius: 6.5, bestDay: 2 });
    expect(old.totals).toMatchObject({ ...totals, swallowed: { people: 40, rail: 0 } });
    expect(old.modes.sated.totals).toMatchObject({ runs: 5, meals: 0, bestRadius: 12 });
    expect(old.feats.n).toMatchObject({ score: 800, radius: 12 });
    // Once is enough.
    expect(parseSave(JSON.stringify(old))).toEqual(old);
    for (const settings of [{}, { hunger: true }, { hunger: 'no' }, { mode: 'upside down' }]) expect(parseSave(JSON.stringify({ settings })).settings.mode).toBe('hungry');
    expect(parseSave('{"settings":{"mode":"hungry","hunger":false}}').settings.mode).toBe('hungry');
    expect(parseSave('{"modes":{"sated":7,"upside down":{"records":[{"score":5}]}}}')).toEqual(defaultSave());
    // A run left in a mode of a later version is not counted for another one.
    expect(parseSave('{"open":{"score":5,"mode":"sated"}}').open?.mode).toBe('sated');
    expect(parseSave('{"open":{"score":5,"mode":"upside down"}}').open).toBeNull();
  });

  test('settings from before there was a choice', () => {
    // The volume of the city used to be part of the other sounds.
    expect(parseSave('{"settings":{"sound":0.3,"music":0.1}}').settings).toMatchObject({ sound: 0.3, music: 0.1, ambience: 0.6 });
    expect(parseSave('{"settings":{"sound":0.3}}').settings.distance).toBe(ZOOM.usual);
    expect(parseSave('{"settings":{"distance":"far"}}').settings.distance).toBe(ZOOM.usual);
    expect(parseSave('{"settings":{"distance":9}}').settings.distance).toBe(ZOOM.max);
    expect(parseSave('{"settings":{"distance":0.1}}').settings.distance).toBe(ZOOM.min);
    expect(parseSave('{"settings":{"sound":0,"music":0.4}}').settings).toMatchObject({ sound: 0, music: 0.4, ambience: 0 });
    expect(parseSave('{"settings":{"sound":0,"ambience":0.9}}').settings).toMatchObject({ sound: 0, ambience: 0.9 });
    expect(parseSave('{"settings":{"sound":0.5},"records":[{"score":5}]}')).toMatchObject({ settings: { mode: 'hungry' }, modes: { hungry: { records: [{ score: 5 }] }, sated: { records: [] } } });
  });

  test('records from before the new map are kept, and the player is told once', () => {
    const old = parseSave('{"taught":true,"totals":{"runs":3},"records":[{"score":5,"city":"Gravelton"}]}');
    expect(old.world).toBeLessThan(WORLD);
    expect(old.modes.hungry.records).toEqual([{ score: 5, time: 0, radius: 0, city: 'Gravelton', world: 1 }]);
    recordRun(old, run(9, { city: 'Gravelton' }));
    expect(old.modes.hungry.records.map((r) => r.world)).toEqual([WORLD, 1]);
    old.world = WORLD;
    expect(parseSave(JSON.stringify(old)).world).toBe(WORLD);
    // Nothing has changed for somebody who is new here.
    expect(parseSave(null).world).toBe(WORLD);
    expect(parseSave('{}').world).toBe(WORLD);
  });

  test('looks unlock once, when their goal is met', () => {
    const s = defaultSave();
    expect(recordRun(s, run(10, { meals: 11 })).unlocked).toEqual([]);
    expect(recordRun(s, run(10, { meals: 1, radius: 6.5 })).unlocked.sort()).toEqual(['boiler', 'cake']);
    expect(recordRun(s, run(10, { meals: 5 })).unlocked).toEqual([]);
  });
});

describe('quality governor', () => {
  const feed = (g: Governor, dt: number, seconds: number): void => {
    for (let t = 0; t < seconds; t += dt) g.sample(dt);
  };

  test('steps down when slow and does not come back to a level that failed', () => {
    const g = new Governor(LEVELS.length - 1);
    feed(g, 1 / 25, 5);
    expect(g.level).toBeLessThan(LEVELS.length - 1);
    const settled = g.level;
    feed(g, 1 / 60, 120);
    expect(g.level).toBe(settled);
    feed(g, 1 / 15, 60);
    expect(g.level).toBe(0);
  });

  test('steps up after a long smooth stretch and ignores hiccups', () => {
    const g = new Governor(1);
    feed(g, 1 / 60, 60);
    expect(g.level).toBe(LEVELS.length - 1);
    for (let k = 0; k < 50; k++) g.sample(1.5);
    expect(g.level).toBe(LEVELS.length - 1);
  });
});
