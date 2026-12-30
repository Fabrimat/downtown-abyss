/** The events of the year: when they are, that they bring something, and that nothing else notices them. */
import { describe, expect, test } from 'vitest';
import { CHRISTMAS, FEASTS, FEAST_DAYS, FEAST_ONLY, christmasOn, feastName, feastOn, type Feast } from '../src/sim/calendar';
import { furnishFeast, onDoorstep } from '../src/sim/feasts';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS, longNight, type GameHooks } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { dress } from '../src/sim/seasonal';
import { SEASONS } from '../src/sim/seasons';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';

const DT = 1 / 60;
const NEAR = 9;

const start = (seed: number, feast: Feast | null, hooks: Partial<GameHooks> = {}, mass = 0): Game => {
  const game = new Game({ seed, feast, mass, cards: false, density: 0.4, shuffle: 0, hooks: { ...NO_HOOKS, ...hooks } });
  game.prepare();
  return game;
};
const things = (game: Game): Obj[] => [...game.world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => o !== null));
const kept = (game: Game): Obj[] => things(game).filter((o) => o.keepsake);

describe('the days', () => {
  test('of each event', () => {
    const days: [number, number, Feast | null][] = [[3, 31, null], [4, 1, 'visits'], [4, 30, 'visits'], [5, 1, null], [6, 30, null], [7, 1, 'launches'], [7, 31, 'launches'], [8, 1, null], [10, 23, null], [10, 24, 'night'], [10, 31, 'night'], [11, 2, 'night'], [11, 3, null], [12, 24, null], [1, 1, null]];
    for (const [month, day, feast] of days) expect(feastOn(month, day), `${day}.${month}.`).toBe(feast);
  });

  test('never meet those of Christmas', () => {
    expect(CHRISTMAS).toEqual({ from: [12, 10], to: [1, 6] });
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) if (feastOn(m, d)) expect(christmasOn(m, d), `${d}.${m}.`).toBe(false);
  });

  test('have a name that grows from one event to the next', () => {
    const names = [2027, 2028].flatMap((y) => FEASTS.map((f) => feastName(y, f)));
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(6);
    expect(FEAST_DAYS.night.to).toEqual([11, 2]);
  });
});

describe('what they put into the city', () => {
  const plan = new Plan(5);
  const cutter = new Cutter(plan, new Land(plan));
  const tiles = Array.from({ length: (NEAR * 2 + 1) ** 2 }, (_, k) => cutter.cut((k % (NEAR * 2 + 1)) - NEAR, Math.floor(k / (NEAR * 2 + 1)) - NEAR));

  test.each(FEASTS)('%s: both things, on free ground beside the roads', (feast) => {
    const found = new Map<string, number>();
    const own = new Set<string>([...FEAST_ONLY[feast], 'person']);
    for (const tile of tiles) {
      const season = dress(tile, cutter, 'summer');
      const items = furnishFeast(tile, cutter, feast, season);
      for (const it of items) {
        const label = `${it.arch.key} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`;
        found.set(it.arch.key, (found.get(it.arch.key) ?? 0) + 1);
        expect(it.keepsake, label).toBe(true);
        // Nothing that somebody could drop: that would be worth something.
        if (it.arch.cat === 'people') expect(it.folk?.held, label).toBe('none');
        expect(own.has(it.arch.key), label).toBe(true);
        expect([Math.floor(it.x / CH), Math.floor(it.z / CH)], label).toEqual([tile.cx, tile.cz]);
        expect(cutter.onRoad(it.x, it.z, 0.4), label).toBe(false);
        // Whoever brings something to a door walks straight on.
        expect(tile.items.some((q) => onDoorstep(q, it.x, it.z, 0)), label).toBe(false);
        const half = (q: Item): number => Math.min(q.arch.w * q.sx, q.arch.d * q.sz) / 2;
        for (const q of [...tile.items, ...season, ...items]) if (q !== it && !(q.arch.cat === 'nature' && q.arch.h > 5)) expect(Math.hypot(q.x - it.x, q.z - it.z), `${label} and ${q.arch.key}`).toBeGreaterThan(half(q) + half(it));
      }
    }
    for (const key of FEAST_ONLY[feast]) expect(found.get(key) ?? 0, key).toBeGreaterThan(4);
    expect(found.has('person')).toBe(feast === 'launches');
  });

  test('has the same number in every season', () => {
    for (const tile of tiles.filter((_, k) => k % 5 === 0)) {
      const sets = SEASONS.map((s) => dress(tile, cutter, s));
      const where = sets.map((set) => JSON.stringify([set.length, furnishFeast(tile, cutter, 'night', set).map((it) => [it.arch.key, it.x, it.z])]));
      if (!tile.beach) expect(new Set(where).size, `${tile.cx}, ${tile.cz}`).toBe(1);
    }
  });
});

describe('a run during an event', () => {
  test.each(FEASTS)('%s: begins in the same city, at the same place, with everything in it', (feast) => {
    const [plain, festive] = [start(7, null), start(7, feast)];
    expect([festive.hole.x, festive.hole.z]).toEqual([plain.hole.x, plain.hole.z]);
    const list = (g: Game): string[] => things(g).filter((o) => !o.keepsake).map((o) => `${o.chunk!.key} ${o.index} ${o.arch.key}`).sort();
    expect(list(festive)).toEqual(list(plain));
    expect(kept(plain)).toEqual([]);
    expect(kept(festive).length).toBeGreaterThan(0);
    for (const o of kept(festive)) expect(Math.hypot(o.x - festive.hole.x, o.z - festive.hole.z), o.arch.key).toBeGreaterThan(4);
  });

  test('whoever plans a way to a door does not see what it brought, only what was there before', () => {
    const { world } = start(7, 'night');
    const all = [...world.chunks.values()].flatMap((c) => c.objs.filter((o): o is Obj => o !== null && world.solids.of(o) !== null));
    const lone = all.filter((o) => world.solids.at(o.x, o.z).length === 1);
    const [brought, old] = [lone.filter((o) => o.keepsake), lone.filter((o) => !o.keepsake && o.arch.key === 'tree')];
    expect(brought.length).toBeGreaterThan(0);
    expect(old.length).toBeGreaterThan(0);
    for (const o of [...brought, ...old]) {
      const { x, z } = world.solids.of(o)!;
      expect(world.solids.hit(x, z, 0.3)?.o, o.arch.key).toBe(o);
      expect(world.solids.bars(x, z, 0.3), o.arch.key).toBe(!o.keepsake);
    }
  });

  test('what it brought is worth nothing, and the museum hears of it', () => {
    const said: string[] = [];
    const eaten: string[] = [];
    const game = start(7, 'launches', { kept: (o) => void said.push(o.arch.key), swallowed: (o) => void eaten.push(o.arch.key) }, 60);
    const before = JSON.stringify([game.score, game.mass, game.hunger, game.attention, game.counts, game.chain.count, game.meals, game.biggest]);
    const inside = game as unknown as { swallow(o: Obj): void };
    const all = kept(game);
    for (const o of all) inside.swallow(o);
    expect(said.sort()).toEqual(all.map((o) => o.arch.key).sort());
    expect(eaten).toEqual([]);
    expect(JSON.stringify([game.score, game.mass, game.hunger, game.attention, game.counts, game.chain.count, game.meals, game.biggest])).toBe(before);
  });

  test('those who watch the sky stay where they are', () => {
    const game = start(7, 'launches');
    const folk = kept(game).filter((o) => o.arch.cat === 'people');
    expect(folk.length).toBeGreaterThan(0);
    for (const o of folk) expect(game.people.startle(o)).toBeNull();
    expect(folk.every((o) => o.chunk && o.state === State.Still)).toBe(true);
  });

  test('lightning and its dice pass by what an event has brought', () => {
    const [plain, festive] = [start(7, null, {}, 900), start(7, 'night', {}, 900)];
    const strike = (g: Game): unknown => {
      const storm = g.occasions.storm as unknown as { tall(h: object, seen: boolean): boolean; mark: Obj | null; rng: { state: number } };
      const there = storm.tall(g.hole, false);
      return [there, storm.mark?.arch.key, storm.mark?.x, storm.mark?.z, storm.rng.state];
    };
    expect(kept(festive).some((o) => o.arch.h > 3)).toBe(true);
    expect(strike(festive)).toEqual(strike(plain));
  });

  test('keeps its event, and what was taken from it, when it is put away', () => {
    const game = start(7, 'night');
    const [o] = kept(game);
    const at = [o!.x, o!.z];
    const n = kept(game).length;
    game.world.destroy(o!);
    const frozen = parseFrozen(JSON.parse(JSON.stringify(game.freeze(3))), 3)!;
    expect(frozen.feast).toBe('night');
    const back = new Game({ seed: 1, from: frozen, feast: 'visits', density: 0.4 });
    back.prepare();
    expect(back.feast).toBe('night');
    expect(kept(back).some((q) => q.x === at[0] && q.z === at[1])).toBe(false);
    expect(kept(back).length).toBe(n - 1);
    // Runs from before there were events.
    const { feast, ...old } = frozen;
    expect(feast).toBe('night');
    expect(new Game({ seed: 1, from: parseFrozen(old, 3)!, feast: 'visits' }).feast).toBeNull();
    expect(parseFrozen({ ...old, feast: 'easter' }, 3)).toBeNull();
  });

  test('a place that was left out at the start does not make it forget what is eaten later', () => {
    const game = start(7, 'night');
    const { world } = game;
    const o = kept(game)[0]!;
    const { key, cx, cz } = o.chunk!;
    const { index } = o;
    // As short as the start of a run writes it down.
    world.miss([[cx, cz, new Uint8Array(1)]]);
    world.destroy(o);
    const bits = [...world.missing()].find(([a, b]) => a === cx && b === cz)![2];
    expect(bits[index >> 3]! & (1 << (index & 7)), String(key)).not.toBe(0);
  });
});

describe('the visits in April', () => {
  test('come again and again, are worth nothing and leave the usual visit alone', () => {
    const said: string[] = [];
    const game = start(11, 'visits', { ufo: (e) => void said.push(e) }, 60);
    const { ufo } = game;
    const { due } = ufo;
    ufo.due = -1;
    let there = 0;
    // Only they move: a whole city for five minutes would take a minute and a half here.
    for (let t = 0; t < 330; t += 0.1) {
      const was = ufo.on;
      ufo.update(0.1, game.hole, t, false);
      if (ufo.on && !was) there++;
      if (!ufo.on) continue;
      expect(ufo.guest).toBe(true);
      expect(ufo.engaged).toBe(false);
      expect(ufo.show(game.hole)).toBe(0);
      if (ufo.craft) expect(ufo.craft.keepsake).toBe(true);
      expect(ufo.crew.every((c) => c.o.keepsake)).toBe(true);
    }
    expect(there).toBeGreaterThan(1);
    expect(said.filter((e) => e === 'land').length).toBeGreaterThan(0);
    // The same dice as in any other month.
    expect(due).toBe(start(11, null, {}, 60).ufo.due);
  });

  test('make way for the usual one, which lifts and counts as always', () => {
    const game = start(11, 'visits', {}, 60);
    const { ufo, hole } = game;
    ufo.due = -1;
    ufo.again = 0;
    for (let k = 0; k < 200 && !ufo.on; k++) ufo.update(1, hole, k, false);
    expect(ufo.guest).toBe(true);
    ufo.due = 210;
    let t = 210;
    for (; t < 300 && !ufo.engaged; t += DT) ufo.update(DT, hole, t, false);
    expect(ufo.engaged).toBe(true);
    expect(ufo.craft!.keepsake).toBe(false);
  });

  test('leave as soon as something else begins', () => {
    const game = start(11, 'visits', {}, 60);
    const { ufo, hole } = game;
    ufo.due = -1;
    ufo.again = 0;
    for (let k = 0; k < 200 && !ufo.on; k++) ufo.update(1, hole, k, false);
    for (let k = 0; k < 200 && ufo.phase !== 'lift'; k++) ufo.update(0.1, hole, 200, false);
    expect(ufo.phase).toBe('lift');
    ufo.update(DT, hole, 200, true);
    expect(ufo.phase).toBe('up');
    for (const o of ufo.crew) expect(o.o.state).not.toBe(State.Driven);
  });
});

describe('the Long Night', () => {
  test('only looks later than it is, without a jump', () => {
    let last = longNight(0);
    expect(last).toBe(0);
    for (let p = 0.001; p < 1; p += 0.001) {
      const now = longNight(p);
      expect(now).toBeGreaterThan(last);
      expect(now - last).toBeLessThan(0.01);
      last = now;
    }
    expect(last).toBeLessThan(1);
  });

  test('is dark for most of the day, and by the usual clock nothing changes', () => {
    const [plain, night] = [start(7, null), start(7, 'night')];
    let [dark, usual] = [0, 0];
    for (let t = 0; t < 180; t++) {
      plain.time = night.time = t;
      expect(night.night).toBe(plain.night);
      expect(night.dayPhase).toBe(plain.dayPhase);
      expect(plain.skyPhase).toBe(plain.dayPhase);
      expect(plain.skyNight).toBe(plain.night);
      if (night.skyNight > 0.5) dark++;
      if (plain.night > 0.5) usual++;
    }
    expect(dark / 180).toBeGreaterThan(0.6);
    expect(usual / 180).toBeLessThan(0.4);
  });
});
