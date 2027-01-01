/** A run that is put away and taken up again, and two states that become one. See docs/saving.md. */
import { describe, expect, test } from 'vitest';
import { RUN_KEY, fileOpen, foreignRun, join, parseKept, readKept, takeUp, writeKept, type Kept, type State } from '../src/kept';
import { Ledger } from '../src/ledger';
import { FILED, SAVE_KEY, WORLD, defaultSave, loadSave, overtaken, parseSave, recordRun, runId, storeSave, type RunSummary, type Save } from '../src/save';
import type { Shelf } from '../src/shelf';
import { Autoplayer } from '../src/sim/autoplayer';
import { RUN_FORMAT, packPairs, packTaken, parseFrozen, unpackPairs, unpackTaken, type Frozen } from '../src/sim/frozen';
import { Game, TRAIL } from '../src/sim/game';
import { FOUNDRY } from '../src/sim/inside/layout';
import { radiusForMass } from '../src/sim/rules';
import { yearOf } from '../src/sim/seasons';
import { pack, replace, unpack } from '../src/transfer';
import { massFor } from './places';

const copy = (f: Frozen): Frozen => parseFrozen(JSON.parse(JSON.stringify(f)), WORLD)!;
/** What stands where, a digit for each thing of the plan. How many cars are parked depends on the hour at which their part of the city was loaded. */
const items = (g: Game): Map<string, string> => new Map([...g.world.chunks.values()].map((c) => [`${c.cx} ${c.cz}`, c.data.items.map((it, i) => (it.busy ? '-' : c.objs[i] ? 1 : 0)).join('')]));

/** A run that has been played for a while. */
function played(seconds: number, r = 5): Game {
  const game = new Game({ seed: 4, season: 'autumn', mass: massFor(r) });
  const auto = new Autoplayer(game);
  game.range = 90;
  game.prepare();
  for (let k = 0; k < seconds * 30; k++) {
    auto.update(1 / 30);
    game.update(1 / 30, auto.ix, auto.iz);
  }
  return game;
}

describe('a run that is put away', () => {
  const game = played(50);
  const frozen = game.freeze(WORLD);

  test('comes back as it was', () => {
    const back = new Game({ seed: 1, from: copy(frozen) });
    expect(back.freeze(WORLD)).toEqual(frozen);
    expect(back.hole.r).toBeCloseTo(radiusForMass(game.mass));
    expect([back.season, back.day, back.district]).toEqual([game.season, game.day, game.district]);
    expect(back.traits).toEqual(game.traits);
    expect(back.weather.year).toBeCloseTo(game.weather.year);
  });

  test('what was eaten stays eaten, here and further away', () => {
    const back = new Game({ seed: 1, from: copy(frozen) });
    back.range = 90;
    back.prepare();
    const was = items(game);
    const now = items(back);
    let same = 0;
    let gone = 0;
    for (const [key, objs] of now) {
      const before = was.get(key);
      if (before === undefined) continue;
      expect(objs, key).toBe(before);
      same++;
      if (before.includes('0')) gone++;
    }
    expect(same).toBeGreaterThan(8);
    expect(gone).toBeGreaterThan(2);
  });

  test('goes on', () => {
    const back = new Game({ seed: 1, from: copy(frozen) });
    const auto = new Autoplayer(back);
    back.range = 90;
    back.prepare();
    for (let k = 0; k < 20 * 30; k++) {
      auto.update(1 / 30);
      back.update(1 / 30, auto.ix, auto.iz);
    }
    expect(back.score).toBeGreaterThan(game.score);
    expect(back.time).toBeGreaterThan(game.time + 15);
  });

  test('keeps the cards on the table, and does not deal others', () => {
    const g = played(1);
    while (g.choice) g.decline();
    g.mass = massFor(9);
    g.update(1 / 30, 0, 0);
    // A bite sets the levels right.
    for (let k = 0; k < 30 * 60 && !g.choice; k++) g.update(1 / 30, 1, 0);
    expect(g.choice).not.toBeNull();
    const back = new Game({ seed: 1, from: copy(g.freeze(WORLD)) });
    expect(back.choice).toEqual(g.choice);
    const m = back.choice![0]!;
    back.choose(m);
    if (!m.treat) expect(back.owned.has(m.id)).toBe(true);
  });

  test('deals the same cards afterwards, whatever the streets do in between', () => {
    const f = game.freeze(WORLD);
    // Which cards are of use depends on who and what is around, down to a single tram. That is not what this is about: the same for both.
    const around = game.organs.situation();
    const next = (streets: number): string[] => {
      const g = new Game({ seed: 1, from: copy({ ...f, choice: null }) });
      g.organs.situation = () => around;
      g.range = streets;
      g.prepare();
      const { dice } = g.freeze(WORLD);
      expect(dice).toEqual(f.dice);
      g.mass = massFor(9);
      (g as unknown as { checkLevel(): void }).checkLevel();
      return g.choice!.map((m) => m.id);
    };
    expect(next(90)).toEqual(next(140));
  });

  test('keeps its mode, also one from before there were modes', () => {
    const { mode, ...before } = new Game({ seed: 4, mode: 'sated' }).freeze(WORLD);
    expect(mode).toBe('sated');
    expect(new Game({ seed: 1, mode: 'hungry', from: copy({ ...before, mode }) }).mode).toBe('sated');
    expect(parseFrozen({ ...before, relaxed: true }, WORLD)).toEqual({ ...before, mode: 'sated' });
    expect(parseFrozen({ ...before, relaxed: false }, WORLD)).toEqual({ ...before, mode: 'hungry' });
    // One that this version does not know has other rules, so nobody can go on with it.
    for (const other of [{ mode: 'upside down' }, { mode: 'upside down', relaxed: true }, { mode: 3 }, {}]) expect(parseFrozen({ ...before, ...other }, WORLD)).toBeNull();
  });

  test('remembers that the golden train has been there, and one from before there was such a train can still get it', () => {
    const run = new Game({ seed: 4 });
    run.occasions.gold.been = true;
    const { golden, ...before } = run.freeze(WORLD);
    expect(golden).toBe(true);
    expect(new Game({ seed: 1, from: copy({ ...before, golden }) }).occasions.gold.been).toBe(true);
    expect(parseFrozen(before, WORLD)).toEqual({ ...before, golden: false });
    expect(parseFrozen({ ...before, golden: 1 }, WORLD)).toBeNull();
  });

  test('has to wait as long as before for what takes its time', () => {
    const g = played(1);
    g.gulpWait = 4;
    g.organs.waits = [20, 30, 50];
    const back = new Game({ seed: 1, from: copy(g.freeze(WORLD)) });
    expect([back.gulpWait, ...back.organs.waits]).toEqual([4, 20, 30, 50]);
  });

  test.each([12, 18, 21])('comes back with a hole of %i metres', (r) => {
    let mass = 1000;
    while (radiusForMass(mass) < r) mass *= 1.1;
    const f = new Game({ seed: 4, mass }).freeze(WORLD);
    expect(parseFrozen(f, WORLD)).toEqual(f);
    expect(new Game({ seed: 1, from: copy(f) }).hole.r).toBeGreaterThanOrEqual(r);
  });

  test('an operation that was on begins again, and is not counted twice', () => {
    const g = played(1, 9);
    g.cards = false;
    g.decline();
    g.attention = 5;
    for (let k = 0; k < 30 * 20 && g.crews.air.siege.phase === 'none'; k++) {
      g.attention = 5;
      g.update(1 / 30, 0, 0);
    }
    expect(g.crews.air.siege.wave).toBe(1);
    const back = new Game({ seed: 1, from: copy(g.freeze(WORLD)) });
    expect(back.crews.air.final).toBe(true);
    back.range = 90;
    back.prepare();
    back.update(1 / 30, 0, 0);
    expect(back.crews.air.siege).toMatchObject({ phase: 'warn', wave: 1 });
  });

  test('fits on a phone, however long it lasted', () => {
    const f = game.freeze(WORLD);
    f.trail = packPairs(Array.from({ length: TRAIL }, (_, k) => [k % 80, Math.floor(k / 80)] as const));
    f.taken = packTaken(Array.from({ length: 600 }, (_, k) => [k, -k, new Uint8Array(24).fill(255)] as const));
    expect(JSON.stringify(f).length).toBeLessThan(60_000);
    const save = defaultSave();
    save.open = { ...summary('a'), id: 'a' };
    const kept = { ...keptRun('a'), run: f };
    expect(unpack(pack(save, kept))!.kept!.run).toEqual(f);
  });

  test('is kept without a hitch', () => {
    const g = new Game({ seed: 3 });
    for (let k = 0; k < TRAIL; k++) g.trail.mark(k % 80, Math.floor(k / 80));
    g.world.miss(Array.from({ length: 600 }, (_, k) => [k, -k, new Uint8Array(24).fill(255)] as const));
    let least = Infinity;
    for (let k = 0; k < 8; k++) {
      const from = performance.now();
      JSON.stringify(g.freeze(WORLD));
      least = Math.min(least, performance.now() - from);
    }
    // Milliseconds, on a machine that is busy with other tests.
    expect(least).toBeLessThan(12);
  });

  test('is refused when it does not fit', () => {
    expect(parseFrozen(frozen, WORLD)).not.toBeNull();
    expect(parseFrozen(frozen, WORLD + 1)).toBeNull();
    for (const wrong of [null, 3, {}, { ...frozen, v: RUN_FORMAT + 1 }, { ...frozen, mass: NaN }, { ...frozen, mass: -1 }, { ...frozen, x: 1e9 }, { ...frozen, counts: {} }, { ...frozen, taken: '!' }, { ...frozen, taken: frozen.taken.slice(0, 8) }, { ...frozen, taken: frozen.taken.slice(0, -4) }, { ...frozen, owned: [3] }, { ...frozen, choice: [4] }, { ...frozen, waits: [1, 2, 3] }, { ...frozen, waits: [1, 2, 3, 1e9] }]) {
      expect(parseFrozen(wrong, WORLD)).toBeNull();
    }
  });

  test('a mass beyond all sense does not hold up the page', () => {
    const from = parseFrozen({ ...frozen, mass: 1e308 }, WORLD)!;
    const began = performance.now();
    const back = new Game({ seed: from.seed, from });
    expect(performance.now() - began).toBeLessThan(5000);
    expect(Number.isFinite(back.hole.r)).toBe(true);
  });

  test('another run in the same city is dealt other cards', () => {
    const hand = (shuffle: number): string => {
      const g = new Game({ seed: 4, mass: massFor(5), shuffle });
      return Array.from({ length: 6 }, () => (g as unknown as { dealer: { next(): number } }).dealer.next()).join();
    };
    expect(hand(1)).toBe(hand(1));
    expect(hand(1)).not.toBe(hand(2));
  });

  test('cannot ask for more memory than a run needs', () => {
    const empty = (n: number, bytes: number): string => packTaken(Array.from({ length: n }, (_, k) => [k, 0, new Uint8Array(bytes)] as const));
    expect(parseFrozen({ ...frozen, taken: empty(600, 60) }, WORLD)).not.toBeNull();
    expect(parseFrozen({ ...frozen, taken: empty(601, 60) }, WORLD)).toBeNull();
    expect(parseFrozen({ ...frozen, taken: empty(1, 60_000) }, WORLD)).toBeNull();
    // The fullest chunk there is stays far below the limit.
    const most = Math.max(...[...game.world.chunks.values()].map((c) => c.data.items.length));
    expect(most / 8).toBeLessThan(512 / 4);
  });
});

test('what has gone inside a building is read back, and a bad entry never refuses the run', () => {
  const run = new Game({ seed: 4 }).freeze(WORLD);
  const inside = { at: 7, v: FOUNDRY.layout, gone: '0300'.padEnd(2 * Math.ceil(FOUNDRY.floors[0]!.things.length / 8), '0'), weak: false };
  // Of a hall as it was before only that the building is weakened is kept.
  const old = { at: 9, v: 1, gone: '0300', weak: true };
  const flag = { at: 9, v: 0, gone: '', weak: true };
  expect(run.insides).toBeUndefined();
  expect(copy({ ...run, insides: [inside, old] }).insides).toEqual([flag, inside]);
  expect(copy({ ...run, insides: [{ ...inside, gone: 'xx' }, inside, { ...inside, weak: 1 as unknown as boolean }] }).insides).toEqual([inside]);
  const game = new Game({ seed: 4, from: copy({ ...run, insides: [inside, old] }) });
  expect(game.insides.weak(9)).toBe(true);
  expect(game.insides.weak(7)).toBe(false);
  expect(game.freeze(WORLD).insides).toEqual([flag, inside]);
});

test('places are packed without loss, on every side of the middle', () => {
  const pairs: [number, number][] = [[0, 0], [-1, 1], [300, -300], [-32000, 32000]];
  expect(unpackPairs(packPairs(pairs))).toEqual(pairs);
  const taken = pairs.map(([a, b], k) => [a, b, Uint8Array.from([k, 0, 255 - k, 0, 0])] as const);
  expect(unpackTaken(packTaken(taken))).toEqual(taken);
});

test('the time of the year moves on during a long run, also after a break', () => {
  const g = new Game({ seed: 1, season: 'summer' });
  g.time = 500;
  g.setYear(yearOf('autumn'));
  const back = new Game({ seed: 1, from: g.freeze(WORLD) });
  expect(back.season).toBe('autumn');
  expect(back.weather.year).toBeCloseTo(yearOf('autumn'));
});

class Memory implements Shelf {
  readonly all = new Map<string, string>();
  room = Infinity;
  read = (key: string): string | null => this.all.get(key) ?? null;
  write = (key: string, text: string): boolean => text.length <= this.room && this.all.set(key, text) !== undefined;
  remove = (key: string): void => void this.all.delete(key);
}

const summary = (id: string, score = 500): RunSummary => ({ id, score, time: 60, radius: 2, city: 'Gravelton', world: WORLD, day: 1, meals: 1, counts: { street: 3, people: 2, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 }, mode: 'hungry', downs: 0, corks: 0 });
const small = new Game({ seed: 4 }).freeze(WORLD);
const keptRun = (id: string, n = 1, device = 'one', at = 100): Kept => ({ id, device, at, n, city: 'Gravelton', run: small, books: { gulps: 0, crops: 2, night: -1, lamps: 0, bites: 0, skated: 0, low: true, hot: false, bite: null, services: ['police'] }, stamped: [['size', 1, 1]] });
const state = (id: string | null, kept = true, device = 'one', at = 100): State => {
  const save = defaultSave();
  save.device = device;
  if (id) save.open = summary(id);
  return { save, kept: id && kept ? keptRun(id, 1, device, at) : null };
};

describe('on the device', () => {
  test('the run and the save survive a restart', () => {
    const shelf = new Memory();
    const { save, kept } = state('a');
    writeKept(shelf, kept!);
    storeSave(shelf, save);
    const back = loadSave(shelf);
    expect(readKept(shelf)).toEqual(kept);
    expect(takeUp({ save: back, kept: readKept(shelf) })).toEqual({ left: kept, lost: false });
    expect(back.modes.hungry.records).toHaveLength(0);
  });

  test('a run counts once, and an ended one cannot be continued', () => {
    const { save, kept } = state('a');
    recordRun(save, save.open!);
    expect(takeUp({ save, kept })).toMatchObject({ left: null });
    expect([save.totals.runs, save.modes.hungry.records.length, save.open]).toEqual([1, 1, null]);
    expect(takeUp({ save, kept })).toEqual({ left: null, lost: false });
    expect(save.totals.runs).toBe(1);
  });

  test('a run that does not fit this version leaves its score', () => {
    const shelf = new Memory();
    const { save, kept } = state('a');
    shelf.write(RUN_KEY, JSON.stringify({ ...kept, run: { ...kept!.run, world: WORLD - 1 } }));
    expect(takeUp({ save, kept: readKept(shelf) })).toEqual({ left: null, lost: true });
    expect(save.modes.hungry.records[0]).toMatchObject({ score: 500, city: 'Gravelton' });
    // So does a run from before runs were kept.
    const old = defaultSave();
    old.open = summary('');
    delete old.open.id;
    expect(takeUp({ save: old, kept: null }).lost).toBe(true);
    expect(old.totals.runs).toBe(1);
  });

  test('without room the old copy goes, and the score still counts', () => {
    const shelf = new Memory();
    writeKept(shelf, keptRun('a'));
    shelf.room = 100;
    expect(writeKept(shelf, keptRun('a', 2))).toBe(false);
    expect(readKept(shelf)).toBeNull();
    for (const text of ['', '{', '7', '{"id":"a"}']) {
      shelf.all.set(RUN_KEY, text);
      expect(readKept(shelf)).toBeNull();
    }
  });

  test('a window notices that another one has saved', () => {
    const shelf = new Memory();
    const one = loadSave(shelf);
    expect(overtaken(shelf, one)).toBe(false);
    storeSave(shelf, one);
    const two = loadSave(shelf);
    storeSave(shelf, two);
    // Nothing has changed, so nobody knows too little.
    expect([overtaken(shelf, one), overtaken(shelf, two)]).toEqual([false, false]);
    two.open = summary('a');
    storeSave(shelf, two);
    expect([overtaken(shelf, one), overtaken(shelf, two)]).toEqual([true, false]);
    // A window that only opens writes what it has read, also while a run is on.
    storeSave(shelf, loadSave(shelf));
    expect(overtaken(shelf, two)).toBe(false);
    // Without room, or with the storage emptied, there is nothing newer.
    shelf.room = 0;
    two.totals.runs++;
    expect([storeSave(shelf, two), overtaken(shelf, two)]).toEqual([false, false]);
    shelf.remove(SAVE_KEY);
    expect(overtaken(shelf, two)).toBe(false);
  });

  test('says why a run could not come along', () => {
    const shelf = new Memory();
    expect(foreignRun(shelf)).toBe(false);
    writeKept(shelf, keptRun('a'));
    expect(foreignRun(shelf)).toBe(false);
    shelf.write(RUN_KEY, JSON.stringify({ ...keptRun('a'), run: { ...small, world: WORLD - 1 } }));
    expect(foreignRun(shelf)).toBe(true);
    for (const text of ['{', 'null', '7', '{"run":null}']) {
      shelf.write(RUN_KEY, text);
      expect(foreignRun(shelf), text).toBe(false);
    }
  });

  test('a new run counts the one that was left', () => {
    const { save } = state('a');
    fileOpen(save);
    expect([save.totals.runs, save.open]).toEqual([1, null]);
  });

  test('settings remember when they changed, and nothing else moves that', () => {
    const shelf = new Memory();
    const save = loadSave(shelf);
    expect(save.device).toMatch(/^[0-9a-f]{24}$/);
    storeSave(shelf, save, 10);
    expect(save.settingsMark.n).toBe(0);
    save.settings.music = 0.1;
    storeSave(shelf, save, 20);
    save.totals.runs++;
    storeSave(shelf, save, 30);
    expect(save.settingsMark).toEqual({ device: save.device, at: 20, n: 1 });
    expect(shelf.read(SAVE_KEY)).toContain(save.device);
    expect(loadSave(shelf)).toEqual(save);
  });

  test('the books go on where they were', () => {
    const game = new Game({ seed: 4 });
    const { books } = parseKept(JSON.parse(JSON.stringify(keptRun('a'))))!;
    expect(new Ledger(game, defaultSave(), () => undefined, books).books).toEqual(books);
  });

  test('a copy takes the run along, and without one the score is not sent', () => {
    const { save, kept } = state('a');
    expect(unpack(pack(save, kept))).toEqual({ save, kept, museum: null });
    expect(unpack(pack(save))!.save.open).toBeNull();
  });
});

describe('two states become one', () => {
  test('nothing that can be shown is lost', () => {
    const a = state(null);
    const b = state(null, false, 'two');
    a.save.modes.hungry.records = [{ score: 900, time: 60, radius: 2, city: 'A', world: WORLD }, { score: 100, time: 9, radius: 1, city: 'Both', world: WORLD }];
    a.save.modes.sated.totals.runs = 2;
    b.save.modes.sated = { records: [{ score: 5000, time: 60, radius: 2, city: 'C', world: WORLD }], totals: { ...b.save.modes.sated.totals, runs: 1, meals: 8 } };
    b.save.modes.hungry.records = [{ score: 700, time: 60, radius: 2, city: 'B', world: WORLD }, { score: 100, time: 9, radius: 1, city: 'Both', world: WORLD }];
    a.save.totals.runs = 9;
    b.save.totals.swallowed.people = 40;
    a.save.feats.n.boats = 3;
    [a.save.feats.n.seasons, b.save.feats.n.seasons] = [0b0011, 0b0110];
    a.save.feats.areas = ['park'];
    b.save.feats.areas = ['beach', 'park'];
    a.save.permits = { size: 2 };
    b.save.permits = { size: 1, level: 3 };
    b.save.settings.music = 0.1;
    b.save.settingsMark = { device: 'two', at: 5, n: 1 };
    for (const { save } of [join(a, b), join(b, a)]) {
      expect(save.modes.hungry.records.map((r) => r.score)).toEqual([900, 700, 100]);
      expect(save.modes.sated.records.map((r) => r.score)).toEqual([5000]);
      expect(save.modes.sated.totals).toMatchObject({ runs: 2, meals: 8 });
      expect([save.totals.runs, save.totals.swallowed.people, save.feats.n.boats, save.feats.n.seasons]).toEqual([9, 40, 3, 0b0111]);
      expect([...save.feats.areas].sort()).toEqual(['beach', 'park']);
      expect(save.permits).toEqual({ size: 2, level: 3 });
      expect(save.settings.music).toBe(0.1);
    }
    // Twice is the same as once.
    const once = join(a, b).save;
    expect(join({ save: once, kept: null }, b).save).toEqual(once);
  });

  test('a copy from another city is no news to whoever has already played in this one', () => {
    for (const other of [WORLD - 1, WORLD + 1]) {
      const [here, there] = [state(null), state(null, false, 'two')];
      here.save.taught = there.save.taught = true;
      here.save.world = WORLD;
      there.save.world = other;
      expect([join(here, there).save.world, join(there, here).save.world]).toEqual([WORLD, WORLD]);
      expect(join(there, there).save.world).toBe(other);
    }
  });

  test('a device that was never played has seen no city, and a copy that is brought in follows the same rule', () => {
    for (const other of [WORLD - 1, WORLD + 1]) {
      const [here, there, fresh] = [state(null).save, state(null, false, 'two').save, defaultSave()];
      for (const s of [here, there]) s.taught = true;
      there.world = other;
      expect([join({ save: fresh, kept: null }, { save: there, kept: null }).save.world, join({ save: there, kept: null }, { save: fresh, kept: null }).save.world]).toEqual([other, other]);
      const brought = (into: Save): number => {
        replace(into, unpack(pack(there))!.save);
        return into.world;
      };
      expect([brought(defaultSave()), brought(here)]).toEqual([other, WORLD]);
    }
  });

  test('on one device the counter decides, not the clock', () => {
    const a = state(null);
    const b = state(null);
    a.save.settingsMark = { device: 'one', at: 900, n: 1 };
    b.save.settingsMark = { device: 'one', at: 100, n: 2 };
    b.save.settings.sound = 0.2;
    expect(join(a, b).save.settings.sound).toBe(0.2);
  });

  test('one run goes on, two are for the player to choose from', () => {
    const one = join(state('a'), state(null, false, 'two'));
    expect([one.runs.length, one.save.open?.id]).toEqual([1, 'a']);
    const same = join(state('a'), state('a', true, 'two', 200));
    expect(same.runs.map((r) => r.kept.at)).toEqual([200]);
    const two = join(state('a'), state('b', true, 'two'));
    expect(two.runs.map((r) => r.kept.id)).toEqual(['a', 'b']);
    expect([two.save.open, two.save.totals.runs]).toEqual([null, 0]);
  });

  test('a run that is over on one device is over', () => {
    const b = state('a', false, 'two');
    fileOpen(b.save);
    const { save, runs } = join(state('a'), b);
    expect(runs).toEqual([]);
    expect([save.open, save.totals.runs, save.modes.hungry.records.length]).toEqual([null, 1, 1]);
  });

  test('no run counts twice when both sides know as many names as they can', () => {
    const name = (k: number): string => runId(1e12 + k * 1000);
    const [a, b] = [state(name(200), false), state(name(100), false, 'two')];
    a.save.filed = Array.from({ length: FILED }, (_, k) => name(80 + k));
    b.save.filed = Array.from({ length: FILED }, (_, k) => name(20 + k));
    a.save.filed[20] = b.save.open!.id!;
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const once = join(p, q).save;
      expect(once.totals.runs).toBe(1);
      expect(once.filed).toHaveLength(FILED);
      expect(once.filed).toContain(b.save.open!.id);
      expect(join({ save: once, kept: null }, q).save.totals.runs).toBe(1);
    }
    expect(join(a, b).save.filed).toEqual(join(b, a).save.filed);
  });

  test('a run from a version without names counts once as well', () => {
    const raw = { ...defaultSave(), open: { ...summary(''), id: undefined } };
    const old = (): State => ({ save: parseSave(JSON.stringify(raw)), kept: null });
    const { save } = join(old(), old());
    expect(save.totals.runs).toBe(1);
    expect(join({ save, kept: null }, old()).save.totals.runs).toBe(1);
  });

  test('a run of which only the score is left counts, unless it can go on', () => {
    expect(join(state('a', false), state(null, false, 'two')).save.totals.runs).toBe(1);
    const { save, runs } = join(state('a', false), state('a', true, 'two'));
    expect([save.totals.runs, runs.length]).toEqual([0, 1]);
  });
});

/**
 * The step of the public game from world 61 to 76 (src/kept.ts). A preview has a number of its own, in which no older
 * run goes on. A new number has to be put here, so that nobody skips these without noticing.
 */
const PUBLIC = (WORLD as number) === 76;

test('this world is the public one or a known preview', () => {
  expect([76, 77]).toContain(WORLD);
});

// What the preview people played until 31 December (all33c, world 75) left on the device, opened in this one.
test.runIf(!PUBLIC)(`preview, world ${WORLD}: a run of world 75 ends and counts, and records, looks and settings stay`, () => {
  const shelf = new Memory();
  const save = defaultSave();
  save.device = 'one';
  save.taught = true;
  save.settings.city = 'Messina';
  save.settings.cities = ['Messina'];
  save.settings.sound = !save.settings.sound;
  recordRun(save, { ...summary('over', 900), world: 75 });
  save.permits = { first: 2 };
  save.open = { ...summary('open', 400), world: 75 };
  save.world = 75;
  storeSave(shelf, save);
  const old = keptRun('open');
  shelf.write(RUN_KEY, JSON.stringify({ ...old, run: { ...old.run, world: 75, x: 900, z: -400 } }));
  const before = parseSave(shelf.read(SAVE_KEY));

  const back = loadSave(shelf);
  expect(foreignRun(shelf)).toBe(true);
  expect(takeUp({ save: back, kept: readKept(shelf) })).toEqual({ left: null, lost: true });
  expect(back.modes.hungry.records.map((r) => [r.score, r.world])).toEqual([[900, 75], [400, 75]]);
  expect(back.totals.runs).toBe(2);
  expect([back.settings, back.look, back.permits, back.learned, back.taught]).toEqual([before.settings, before.look, before.permits, before.learned, true]);
  expect(back.feats).toEqual(before.feats);
  // The title says once that the city is another one.
  expect(back.world).toBe(75);
});

test.runIf(PUBLIC)('public line, world 76: the previous single group save keeps losses by kind and drops distant object indices', () => {
  const kept = keptRun('old');
  const taken = packTaken([[0, 0, Uint8Array.of(1)], [300, 0, Uint8Array.of(2)]]);
  for (const parts of [0, 5, 15]) {
    const department = { gone: ['motorpool', 'foundry'], parts, stand: 0, asked: parts === 15 };
    expect(parseKept({ ...kept, run: { ...kept.run, world: 60, department, taken } })).toBeNull();
    const f = parseKept({ ...kept, run: { ...kept.run, world: 61, department, taken } })!.run;
    expect(f.world).toBe(WORLD);
    expect(unpackTaken(f.taken)).toEqual([[0, 0, Uint8Array.of(1)]]);
    const g = new Game({ seed: f.seed, from: f });
    expect(g.department.without('foundry')).toBe(true);
    expect(g.department.without('motorpool')).toBe(true);
    expect(g.department.closed).toBe(parts === 15);
    expect(g.department.freeze()).toEqual(department);
  }
});

test.runIf(PUBLIC)('public line, world 76: a run of world 61 with the hole far from the start ends, like one of an older world', () => {
  const kept = keptRun('old');
  // Where the hole was free in world 61, world 76 has a corner shop.
  const at = (x: number, z: number, world: number) => ({ ...kept, run: { ...kept.run, world, x, z } });
  expect(parseKept(at(-11985, 10, 61))).toBeNull();
  expect(parseKept(at(2800, 2800, 61))).toBeNull();
  // Closer in the town is the same, and a run of this world goes on wherever it is.
  expect(parseKept(at(2700, 2700, 61))).not.toBeNull();
  expect(parseKept(at(-11985, 10, WORLD))).not.toBeNull();
  const shelf = new Memory();
  shelf.write(RUN_KEY, JSON.stringify(at(-11985, 10, 61)));
  expect(foreignRun(shelf)).toBe(true);
  shelf.write(RUN_KEY, JSON.stringify(at(2700, 2700, 61)));
  expect(foreignRun(shelf)).toBe(false);
});
