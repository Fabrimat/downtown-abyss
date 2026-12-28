/** What the save knows about each mode, and what it cannot know about runs from before there were modes. */
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { LOOKS } from '../src/looks';
import { MODES, split, together } from '../src/modes';
import { settle } from '../src/permits';
import { BITELESS, WORLD, defaultSave, parseSave, recordRun, type RunSummary, type Save } from '../src/save';
import { CATEGORIES } from '../src/sim/archetypes';
import { CLOSING_TIME, drainRate } from '../src/sim/rules';

const best = (list: [score: number, time: number, radius: number][]) => list.map(([score, time, radius]) => ({ score, time, radius, city: '', world: WORLD }));
const LIST = best([[13_154_117, 1522, 18.3], [9_506_366, 1482, 17.9], [230_417, 876, 6.3], [100_612, 593, 5], [98_107, 480, 4.8]]);
const HUNGRY = best([[4000, 300, 4], [900, 100, 2]]);
/** Size and days only count with hunger. */
const SUM = { runs: 8, time: 5204, meals: 572, bestRadius: 0, bestDay: 0, downs: 10, corks: 3, swallowed: { street: 900, people: 700, animals: 1, nature: 80, vehicles: 300, rail: 2, buildings: 90, civic: 4 } };
const none = defaultSave().totals;

const again = (s: Save): Save => parseSave(JSON.stringify(s));
/** What the first version with modes has made of a save: everything went to the normal mode. */
const first = (records: unknown[], relaxed: unknown[], totals: object) => ({ modes: { hungry: { records, totals }, sated: { records: relaxed, totals: none } }, totals });
const run = (score: number, extra: Partial<RunSummary> = {}): RunSummary => ({ score, time: 100, radius: 3, city: '', world: WORLD, day: 1, meals: 0, counts: { ...none.swallowed, street: 1 }, mode: 'hungry', ...extra });

describe('sums that nobody kept apart', () => {
  test.each([
    ['from before the modes', { records: [], relaxed: LIST, totals: SUM }],
    ['that the first version with modes has written', first([], LIST, SUM)],
  ])('belong to the only mode with runs, in a save %s', (_, data) => {
    const s = parseSave(JSON.stringify(data));
    expect(split(s, 'sated')).toEqual({ runs: 8, time: 5204, meals: 572, downs: 10, corks: 3, bestRadius: 18.3, since: false });
    expect(s.modes.sated.totals.swallowed).toEqual(SUM.swallowed);
    expect(split(s, 'hungry')).toEqual({ runs: 0, time: 0, meals: 0, downs: 0, corks: 0, bestRadius: 0, since: false });
    expect(together(s)).toEqual({ ...SUM, bestRadius: 18.3 });
    // Size without hunger still unlocks nothing.
    expect(s.totals).toEqual(SUM);
    expect(again(again(s))).toEqual(s);
    recordRun(s, run(50, { mode: 'sated', meals: 2 }));
    recordRun(s, run(60, { meals: 1 }));
    expect(again(s)).toEqual(s);
    expect([split(s, 'sated'), split(s, 'hungry')]).toMatchObject([{ runs: 9, meals: 574, since: false }, { runs: 1, meals: 1, since: false }]);
    expect(together(s)).toMatchObject({ runs: 10, meals: 575 });
  });

  test('also when more runs than fit into the list were played with the first version', () => {
    const { modes } = first([], LIST, SUM);
    const s = parseSave(JSON.stringify({ totals: { ...SUM, runs: 14, time: 14_204 }, modes: { ...modes, sated: { records: LIST, totals: { ...none, runs: 6, time: 9000, bestRadius: 20 } } } }));
    expect(split(s, 'sated')).toMatchObject({ runs: 14, time: 14_204, meals: 572, bestRadius: 20, since: false });
    expect(split(s, 'hungry').runs).toBe(0);
  });

  test.each([
    ['from before the modes', { records: HUNGRY, relaxed: LIST, totals: { ...SUM, time: 6000, bestRadius: 4.5, bestDay: 2 } }],
    ['that the first version with modes has written', first(HUNGRY, LIST, { ...SUM, time: 6000, bestRadius: 4.5, bestDay: 2 })],
  ])('go to the other mode as far as a list with room proves it, in a save %s', (_, data) => {
    const s = parseSave(JSON.stringify(data));
    expect(split(s, 'sated')).toEqual({ runs: 6, time: 5600, meals: null, downs: null, corks: null, bestRadius: 18.3, since: true });
    expect(split(s, 'hungry')).toEqual({ runs: 2, time: 400, meals: null, downs: null, corks: null, bestRadius: 4.5, since: true });
    expect(together(s)).toEqual({ ...SUM, time: 6000, bestRadius: 18.3, bestDay: 2 });
    expect(again(s)).toEqual(s);
    // From now on it counts, and what came before stays out of it.
    recordRun(s, run(50, { mode: 'sated', meals: 2 }));
    expect(again(s)).toEqual(s);
    expect(split(s, 'sated')).toMatchObject({ runs: 7, meals: 2, downs: null, since: true });
    expect(split(s, 'hungry')).toMatchObject({ runs: 2, meals: null });
    expect(together(s)).toMatchObject({ runs: 9, meals: 574 });
  });

  test('of two full lists are only in the sum', () => {
    const full = best([[5000, 200, 4], [4000, 200, 3], [3000, 200, 3], [2000, 200, 3], [1000, 200, 3]]);
    const s = parseSave(JSON.stringify({ records: full, relaxed: LIST, totals: { ...SUM, runs: 14, time: 7000, bestRadius: 4 } }));
    expect(split(s, 'hungry')).toEqual({ runs: 5, time: 1000, meals: null, downs: null, corks: null, bestRadius: 4, since: true });
    expect(split(s, 'sated')).toEqual({ runs: 5, time: 4953, meals: null, downs: null, corks: null, bestRadius: 18.3, since: true });
    expect(again(s)).toEqual(s);
  });

  describe('after playing with the first version with modes', () => {
    /** Counts a run the way that version did. */
    const play = (old: ReturnType<typeof first>, runs: RunSummary[]): Save => {
      const s = { ...defaultSave(), ...JSON.parse(JSON.stringify(old)) } as Save;
      for (const r of runs) recordRun(s, r);
      return parseSave(JSON.stringify({ ...s, divided: undefined }));
    };

    test('one run with hunger does not take the others away', () => {
      const s = play(first([], LIST, SUM), [run(50, { time: 30, meals: 1 })]);
      expect(split(s, 'hungry')).toEqual({ runs: 1, time: 30, meals: null, downs: null, corks: null, bestRadius: 3, since: true });
      expect(split(s, 'sated')).toMatchObject({ runs: 8, time: 5204, meals: null, bestRadius: 18.3 });
      expect(together(s)).toMatchObject({ runs: 9, time: 5234, meals: 573 });
    });

    test('five better runs do not hide the older ones', () => {
      const better = Array.from({ length: 5 }, (_, k) => run(20_000_000 + k, { mode: 'sated', time: 1600, radius: 19, meals: 1 }));
      const s = play(first([], LIST, SUM), [run(50, { time: 30, meals: 1 }), ...better]);
      expect(split(s, 'hungry')).toMatchObject({ runs: 1, time: 30, meals: null });
      expect(split(s, 'sated')).toMatchObject({ runs: 13, time: 13_204, meals: 5, since: true });
    });

    test('a run without a bite ends in the time that is reckoned with', () => {
      let [time, left] = [0, 100];
      // By day and where there is nothing to eat, hunger is slowest.
      for (; left > 0; time += 0.1) left -= drainRate(time, 1, 0, 0) * 0.1;
      expect(time + CLOSING_TIME).toBeLessThan(BITELESS);
      expect(time + CLOSING_TIME).toBeGreaterThan(BITELESS * 0.8);
    });

    test('who began with it loses nothing', () => {
      const rng = new Rng(5);
      for (let k = 0; k < 80; k++) {
        const s = defaultSave();
        for (let n = rng.int(16); n > 0; n--) {
          // Some are filled in before the first bite. Without hunger that can take as long as one likes.
          const mode = rng.chance(0.5) ? 'sated' : 'hungry';
          if (rng.chance(0.2)) recordRun(s, run(0, { mode, time: rng.range(1, mode === 'hungry' ? BITELESS : 900), counts: { ...none.swallowed } }));
          else recordRun(s, run(1 + rng.int(100_000), { mode, time: rng.range(1, 2000), radius: rng.range(1, 20), meals: rng.int(3) }));
        }
        expect(parseSave(JSON.stringify({ ...s, divided: undefined }))).toEqual(again(s));
        expect(again(s).modes).toEqual(s.modes);
      }
    });
  });

  test('with hunger only stay there, and new runs are never moved', () => {
    const s = parseSave(JSON.stringify({ records: HUNGRY, relaxed: [], totals: { ...SUM, bestRadius: 4 } }));
    expect(split(s, 'hungry')).toEqual({ runs: 8, time: 5204, meals: 572, downs: 10, corks: 3, bestRadius: 4, since: false });
    const fresh = defaultSave();
    // Filled in before the first bite.
    recordRun(fresh, run(0, { counts: { ...none.swallowed } }));
    recordRun(fresh, run(70, { mode: 'sated' }));
    expect(again(fresh)).toEqual(fresh);
    expect(split(fresh, 'hungry')).toMatchObject({ runs: 1, since: false });
  });

  test('never contradict the lists, whatever is played and however often it is opened', () => {
    const rng = new Rng(3);
    for (let k = 0; k < 60; k++) {
      const list = (n: number) => best(Array.from({ length: n }, () => [1 + rng.int(1_000_000), rng.range(1, 2000), rng.range(1, 20)]));
      const [h, r] = [list(rng.int(6)), list(rng.int(6))];
      const time = [...h, ...r].reduce((n, x) => n + x.time, 0);
      const sum = { ...SUM, runs: h.length + r.length + rng.int(4), time: time + rng.range(0, 900), bestRadius: Math.max(0, ...h.map((x) => x.radius)) };
      let s = parseSave(JSON.stringify(k % 2 ? { records: h, relaxed: r, totals: sum } : first(h, r, sum)));
      // Exactly the stamps and looks that the untouched sum and the best runs are worth.
      expect(s.totals).toEqual(sum);
      expect(settle(structuredClone(s))).toEqual(settle({ ...defaultSave(), totals: structuredClone(sum), feats: structuredClone(s.feats) }));
      expect(LOOKS.filter((l) => l.unlocked(s))).toEqual(LOOKS.filter((l) => l.unlocked({ ...s, totals: sum })));
      for (let n = 0; n < 9; n++) {
        const all = together(s);
        for (const m of MODES) {
          const own = split(s, m.id);
          const records = m.records(s);
          expect(own.runs).toBeGreaterThanOrEqual(records.length);
          expect((own.time ?? 0) + 1).toBeGreaterThan(records.reduce((q, x) => q + x.time, 0));
          expect(Math.min(own.bestRadius, all.bestRadius)).toBeGreaterThanOrEqual(Math.max(0, ...records.map((x) => x.radius)));
        }
        for (const f of ['runs', 'meals', 'downs', 'corks'] as const) expect(MODES.reduce((q, m) => q + m.totals(s)[f], 0)).toBeLessThanOrEqual(all[f]);
        for (const c of CATEGORIES) expect(MODES.reduce((q, m) => q + m.totals(s).swallowed[c], 0)).toBeLessThanOrEqual(all.swallowed[c]);
        recordRun(s, run(1 + rng.int(1_000_000), { mode: rng.chance(0.5) ? 'sated' : 'hungry', time: rng.range(1, 2000), radius: rng.range(1, 20), meals: rng.int(3) }));
        const before = structuredClone(s.modes);
        s = again(s);
        for (const m of MODES) {
          expect(s.modes[m.id].totals).toMatchObject({ runs: before[m.id].totals.runs, meals: before[m.id].totals.meals });
          expect(s.modes[m.id].totals.time).toBeCloseTo(before[m.id].totals.time, 5);
        }
      }
    }
  });
});
