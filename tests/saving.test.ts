/** A run that is put away and taken up again, and two states that become one. See docs/saving.md. */
import { describe, expect, test } from 'vitest';
import { RUN_KEY, fileOpen, join, parseKept, readKept, takeUp, writeKept, type Kept, type State } from '../src/kept';
import { Ledger } from '../src/ledger';
import { SAVE_KEY, WORLD, defaultSave, loadSave, recordRun, storeSave, type RunSummary } from '../src/save';
import type { Shelf } from '../src/shelf';
import { Autoplayer } from '../src/sim/autoplayer';
import { RUN_FORMAT, packPairs, packTaken, parseFrozen, unpackPairs, unpackTaken, type Frozen } from '../src/sim/frozen';
import { Game, TRAIL } from '../src/sim/game';
import { radiusForMass } from '../src/sim/rules';
import { yearOf } from '../src/sim/seasons';
import { pack, unpack } from '../src/transfer';
import { massFor } from './places';

const copy = (f: Frozen): Frozen => parseFrozen(JSON.parse(JSON.stringify(f)), WORLD)!;
const items = (g: Game): Map<string, string> => new Map([...g.world.chunks.values()].map((c) => [`${c.cx} ${c.cz}`, c.objs.slice(0, c.data.items.length).map((o) => (o ? 1 : 0)).join('')]));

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
    for (const wrong of [null, 3, {}, { ...frozen, v: RUN_FORMAT + 1 }, { ...frozen, mass: NaN }, { ...frozen, mass: -1 }, { ...frozen, x: 1e9 }, { ...frozen, counts: {} }, { ...frozen, taken: '!' }, { ...frozen, taken: frozen.taken.slice(0, 18) }, { ...frozen, owned: [3] }, { ...frozen, choice: [4] }]) {
      expect(parseFrozen(wrong, WORLD)).toBeNull();
    }
  });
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

const summary = (id: string, score = 500): RunSummary => ({ id, score, time: 60, radius: 2, city: 'Gravelton', world: WORLD, day: 1, meals: 1, counts: { street: 3, people: 2, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 }, relaxed: false, downs: 0, corks: 0 });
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
    expect(back.records).toHaveLength(0);
  });

  test('a run counts once, and an ended one cannot be continued', () => {
    const { save, kept } = state('a');
    recordRun(save, save.open!);
    expect(takeUp({ save, kept })).toMatchObject({ left: null });
    expect([save.totals.runs, save.records.length, save.open]).toEqual([1, 1, null]);
    expect(takeUp({ save, kept })).toEqual({ left: null, lost: false });
    expect(save.totals.runs).toBe(1);
  });

  test('a run that does not fit this version leaves its score', () => {
    const shelf = new Memory();
    const { save, kept } = state('a');
    shelf.write(RUN_KEY, JSON.stringify({ ...kept, run: { ...kept!.run, world: WORLD - 1 } }));
    expect(takeUp({ save, kept: readKept(shelf) })).toEqual({ left: null, lost: true });
    expect(save.records[0]).toMatchObject({ score: 500, city: 'Gravelton' });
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
    expect(unpack(pack(save, kept))).toEqual({ save, kept });
    expect(unpack(pack(save))!.save.open).toBeNull();
  });
});

describe('two states become one', () => {
  test('nothing that can be shown is lost', () => {
    const a = state(null);
    const b = state(null, false, 'two');
    a.save.records = [{ score: 900, time: 60, radius: 2, city: 'A', world: WORLD }, { score: 100, time: 9, radius: 1, city: 'Both', world: WORLD }];
    b.save.records = [{ score: 700, time: 60, radius: 2, city: 'B', world: WORLD }, { score: 100, time: 9, radius: 1, city: 'Both', world: WORLD }];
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
      expect(save.records.map((r) => r.score)).toEqual([900, 700, 100]);
      expect([save.totals.runs, save.totals.swallowed.people, save.feats.n.boats, save.feats.n.seasons]).toEqual([9, 40, 3, 0b0111]);
      expect([...save.feats.areas].sort()).toEqual(['beach', 'park']);
      expect(save.permits).toEqual({ size: 2, level: 3 });
      expect(save.settings.music).toBe(0.1);
    }
    // Twice is the same as once.
    const once = join(a, b).save;
    expect(join({ save: once, kept: null }, b).save).toEqual(once);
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
    expect([save.open, save.totals.runs, save.records.length]).toEqual([null, 1, 1]);
  });

  test('a run of which only the score is left counts, unless it can go on', () => {
    expect(join(state('a', false), state(null, false, 'two')).save.totals.runs).toBe(1);
    const { save, runs } = join(state('a', false), state('a', true, 'two'));
    expect([save.totals.runs, runs.length]).toEqual([0, 1]);
  });
});
