/** Who sees the hole: exactly those who keep the file open, are about to strike, or would report the next bite. */
import { describe, expect, test } from 'vitest';
import { MARK_TIME } from '../src/sim/field';
import { Game, NO_HOOKS } from '../src/sim/game';
import { parseFrozen } from '../src/sim/frozen';
import { CLOCK, attentionDecay } from '../src/sim/rules';
import { AIM_TIME } from '../src/sim/tender';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { GLANCE, LOUD, SIGHT, UNSEEN, WATCHERS, watchers, type Who } from '../src/sim/watch';
import { State, type Obj } from '../src/sim/world';
import type { Runner } from '../src/sim/zoo';
import { empty, herds, massFor, walker, waters } from './places';

const DT = 1 / 30;
/** Whoever keeps the file open or strikes. Those who only look on have tests of their own below. */
const names = (game: Game): Who[] => watchers(game).filter((w) => w.holds || w.aims).map((w) => w.who);

const look = (game: Game, dt: number): void => {
  game.lens.follow(game.hole, dt, 390 / 844);
  game.range = game.lens.range;
};

const open = (seed = 7): Game => {
  const game = new Game({ seed, mass: massFor(2.4), mode: 'sated' });
  look(game, 0);
  game.prepare();
  return game;
};

/** One step with a file as thick as this. */
const step = (game: Game, attention: number): void => {
  game.attention = attention;
  game.update(DT, 0, 0);
  look(game, DT);
  if (game.choice) game.choose(game.choice[0]!);
};

/** Plays for a while, and looks after every step. */
function play(attention: number, seconds: number, each: (game: Game, who: Who[]) => void, seed?: number): void {
  const game = open(seed);
  for (let t = 0; t < seconds; t += DT) {
    step(game, attention);
    each(game, names(game));
  }
}

const strikes = ({ crews: { heli, lid } }: Game): boolean => heli.active && (lid.phase === 'aim' || lid.phase === 'fall');

describe('who sees the hole', () => {
  test('nobody of the Department as long as there is no file, however many people stand around', { timeout: 60_000 }, () => {
    let people = 0;
    play(0, 20, (game, who) => {
      people = Math.max(people, game.people.list.filter((w) => w.active && Math.hypot(w.obj.x - game.hole.x, w.obj.z - game.hole.z) < 20).length);
      expect(who).toEqual([]);
    });
    expect(people).toBeGreaterThan(0);
  });

  test('a patrol, exactly while the file stays open for it', { timeout: 60_000 }, () => {
    let seconds = 0;
    play(2.6, 80, (game, who) => {
      const { watched } = game.services;
      expect(who.includes('patrol')).toBe(watched);
      if (!watched) return;
      seconds += DT;
      // What the rule makes of it: the file gets thinner more slowly.
      const usual = 2.6 - attentionDecay(2.6, game.time, game.night, DT);
      expect(2.6 - game.attention).toBeLessThan(usual * 0.5);
    });
    expect(seconds).toBeGreaterThan(8);
  });

  test('a mixer that can pour, and only that', { timeout: 180_000 }, () => {
    let poured = 0;
    let idle = 0;
    let longest = 0;
    // Whether a mixer gets that close depends on the streets of the city.
    for (const seed of [7, 3, 4, 5, 11, 12]) {
      if (poured > 3) break;
      idle = 0;
      play(1.6, 60, (game, who) => {
        expect(who).not.toContain('helicopter');
        const pours = game.crews.patches.some((p) => p.active && p.t > 1.06 && p.from?.active && p.from.hunter);
        // Whoever has poured in this very step stands in reach, and whoever stays in reach pours again soon.
        if (pours) {
          poured++;
          expect(who).toContain('mixer');
        }
        idle = pours || !who.includes('mixer') ? 0 : idle + DT;
        longest = Math.max(longest, idle);
      }, seed);
    }
    expect(poured).toBeGreaterThan(3);
    expect(longest).toBeLessThan(4.6);
  });

  test('a helicopter that takes aim, before all others', { timeout: 60_000 }, () => {
    let aimed = 0;
    play(3.6, 60, (game, who) => {
      const aims = strikes(game);
      expect(who.includes('helicopter')).toBe(aims);
      if (aims) {
        aimed++;
        expect(who[0]).toBe('helicopter');
      }
      const order = who.map((w) => WATCHERS.indexOf(w));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });
    expect(aimed).toBeGreaterThan(0);
  });

  test('not the one who aims at a painted hole, also after the paint is gone', { timeout: 60_000 }, () => {
    const game = open();
    const { paint } = game.organs;
    let painted = false;
    let fooled = false;
    let aims = 0;
    game.hooks = {
      ...NO_HOOKS,
      lidAim: () => {
        fooled = painted;
        aims++;
      },
    };
    const seen = { real: 0, fooled: 0, realInPaint: 0, fooledWithout: 0 };
    for (let t = 0; t < 90; t += DT) {
      // Every second lid is aimed at paint, and the paint changes while it is on its way.
      if (strikes(game) && game.crews.lid.t < 0.6) painted = aims % 2 === 1;
      Object.assign(paint, { x: game.hole.x + 12, z: game.hole.z, r: 2, t: painted ? 5 : 0 });
      step(game, 3.6);
      if (!strikes(game)) continue;
      expect(names(game).includes('helicopter')).toBe(!fooled);
      seen[fooled ? 'fooled' : 'real']++;
      if (!fooled && painted) seen.realInPaint++;
      if (fooled && !painted) seen.fooledWithout++;
    }
    for (const n of Object.values(seen)) expect(n, JSON.stringify(seen)).toBeGreaterThan(0);
  });

  test.each(['crawler', 'tender'] as const)('the %s while it aims, and not before', { timeout: 60_000 }, (which) => {
    const herd = herds(7);
    const [x, z] = which === 'crawler' ? [herd.x, herd.z] : (waters(7).offing ?? waters(7).coast!);
    let aims = false;
    const told = (e: string): void => {
      if (e === 'mark' || e === 'aim') aims = true;
    };
    const game = new Game({ seed: 7, x, z, mass: massFor(3), mode: 'hungry', hooks: { ...NO_HOOKS, field: told, plug: told } });
    look(game, 0);
    game.prepare();
    let shown = 0;
    let before = 0;
    const long = which === 'crawler' ? MARK_TIME : AIM_TIME;
    for (let t = 0; t < 150 && shown < long - 0.1; t += DT) {
      // No helicopter, no growing, no hunger.
      game.crews.air.truce = 0;
      game.crews.heli.active = false;
      game.mass = massFor(3);
      game.hunger = 90;
      step(game, 3);
      expect(names(game).includes(which)).toBe(aims);
      const there = which === 'crawler' ? game.field.rover.active : game.tender.boat !== null;
      if (aims) shown += DT;
      else if (there) before += DT;
    }
    expect(before, 'it comes first').toBeGreaterThan(0.5);
    expect(shown).toBeGreaterThan(long - 0.2);
  });
});

describe('who would report a bite', () => {
  /** A meadow without anybody, a hole of two metres, and nothing in the way. */
  const meadow = (): Game => {
    const { x, z } = herds(7);
    const game = empty({ seed: 7, x, z, r: 2 });
    for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o && Math.hypot(o.x - x, o.z - z) < 40) game.world.destroy(o);
    return game;
  };
  const glance = (game: Game, night = 0, times = 2, hushed = false): boolean => {
    for (let k = 0; k < times; k++) game.witnesses.update(GLANCE, { hole: game.hole, night, people: game.people, traffic: game.traffic, world: game.world, zoo: game.zoo, organs: { hushed } });
    return watchers(game).length > 0;
  };
  const bite = (game: Game, key: ArchKey, need?: number): { gain: number; unseen: boolean } => {
    let unseen = false;
    game.hooks = { ...NO_HOOKS, swallowed: (_o, _p, _m, _r, _n, un) => (unseen = un) };
    const o = game.world.spawn(ARCH[key], game.hole.x, game.hole.z, 0, 1, 1, 1, 0, State.Still);
    if (need !== undefined) o.need = need;
    const before = game.attention;
    (game as unknown as { swallow(o: Obj): void }).swallow(o);
    game.world.destroy(o);
    return { gain: game.attention - before, unseen };
  };

  test('somebody near who looks for a moment, and nobody far away', () => {
    const game = meadow();
    expect(glance(game)).toBe(false);
    const { obj } = walker(game, game.hole.x + 6, game.hole.z);
    expect(glance(game, 0, 1), 'at the first glance').toBe(false);
    expect(glance(game, 0, 1)).toBe(true);
    expect(watchers(game).map((w) => [w.who, w.holds, w.aims])).toEqual([['passer', false, false]]);
    obj.x = game.hole.x + SIGHT.least + SIGHT.more * game.hole.r + game.hole.r + 1;
    expect(glance(game)).toBe(false);
  });

  test('not through a wall or a tree', () => {
    for (const key of ['house', 'tree'] as const) {
      const game = meadow();
      walker(game, game.hole.x + 11, game.hole.z);
      expect(glance(game)).toBe(true);
      const o = game.world.spawn(ARCH[key], game.hole.x + 6.8, game.hole.z, 0, key === 'house' ? 0.5 : 1, 1, key === 'house' ? 0.5 : 1, 0, State.Still);
      game.world.solids.add(o);
      expect(glance(game), key).toBe(false);
    }
  });

  test('less far at night, unless there is a lamp', () => {
    const game = meadow();
    walker(game, game.hole.x + 2 + 0.7 * (SIGHT.least + SIGHT.more * 2), game.hole.z);
    expect(glance(game)).toBe(true);
    expect(glance(game, 1)).toBe(false);
    game.world.solids.add(game.world.spawn(ARCH.lamp, game.hole.x - 4, game.hole.z, 0, 1, 1, 1, 0, State.Still));
    expect(glance(game, 1)).toBe(true);
    expect(glance(game, 1, 2, true), 'with the mutation that nobody notices in the dark').toBe(false);
  });

  test('a bite that nobody sees counts for less, but whatever is loud always counts in full', () => {
    const game = meadow();
    const alone = bite(game, 'bench');
    expect(alone.unseen).toBe(true);
    const house = bite(game, 'house');
    expect(house.unseen).toBe(false);
    const { obj } = walker(game, game.hole.x + 6, game.hole.z);
    glance(game);
    const seen = bite(game, 'bench');
    expect(seen.unseen).toBe(false);
    // The house has made the hole larger, so once more on two meadows that are the same.
    const [quiet, watched] = [meadow(), meadow()];
    walker(watched, watched.hole.x + 6, watched.hole.z);
    glance(watched);
    const full = bite(watched, 'bench').gain;
    expect(full).toBeGreaterThan(0.004);
    expect(bite(quiet, 'bench').gain / full).toBeCloseTo(UNSEEN, 5);
    // The only one who has seen it goes down: nobody is left to tell.
    let told = true;
    game.hooks = { ...NO_HOOKS, swallowed: (_o, _p, _m, _r, _n, un) => (told = !un) };
    (game as unknown as { swallow(o: Obj): void }).swallow(obj);
    expect(told).toBe(false);
    // Not either while still falling.
    obj.y = -1;
    expect(watchers(game)).toEqual([]);
    expect(bite(game, 'bench').unseen).toBe(true);
  });

  test('whoever sits on two wheels', () => {
    const game = meadow();
    const bike = game.world.spawn(ARCH.cycle, game.hole.x + 6, game.hole.z, 0, 1, 1, 1, 0, State.Driven);
    game.traffic.saddles.mount(bike, 1);
    expect(glance(game)).toBe(true);
    expect(watchers(game).map((w) => w.who)).toEqual(['passer']);
    expect(bite(game, 'bench').unseen).toBe(false);
  });

  test('a keeper on the run, but not the animal in front of them', () => {
    const game = meadow();
    const run = (key: ArchKey, keeper: boolean): void => {
      const obj = game.world.spawn(ARCH[key], game.hole.x + 6, game.hole.z, 0, 1, 1, 1, 0, State.Driven);
      game.zoo.out.push({ obj, keeper } as Runner);
    };
    run('lion', false);
    expect(glance(game)).toBe(false);
    run('person', true);
    expect(glance(game)).toBe(true);
    expect(watchers(game).map((w) => w.who)).toEqual(['passer']);
  });

  test('those behind them are still there when the closest go down', () => {
    const game = meadow();
    // One gulp can take eight.
    const all = Array.from({ length: 9 }, (_, k) => walker(game, game.hole.x + 5 + (k % 3) * 0.1, game.hole.z - 3 + k * 0.5).obj);
    glance(game);
    for (const o of all.slice(0, 8)) o.y = -1;
    expect(bite(game, 'bench').unseen).toBe(false);
    all[8]!.y = -1;
    expect(bite(game, 'bench').unseen).toBe(true);
  });

  test('whatever is large or runs on rails is heard, whoever looks', () => {
    const game = meadow();
    expect(bite(game, 'bench', LOUD).unseen).toBe(false);
    expect(bite(game, 'bench', LOUD - 0.1).unseen).toBe(true);
    expect(bite(game, 'carriage').unseen).toBe(false);
  });

  test('past a mast that lies in the grass, but not through one that is thick', () => {
    for (const [key, sees] of [['lamp', true], ['silo', false]] as const) {
      const game = meadow();
      walker(game, game.hole.x + 11, game.hole.z);
      // It lies along z, across the way.
      const o = game.world.spawn(ARCH[key], game.hole.x + 6.8, game.hole.z - 1, 0, 1, 1, 1, 0, State.Still);
      Object.assign(o, { qx: Math.SQRT1_2, qw: Math.SQRT1_2 });
      game.world.solids.add(o);
      expect(glance(game), key).toBe(sees);
    }
  });

  test('not past a hedge that is high enough, but under a parasol and past a post', () => {
    for (const [key, sees, tall] of [['hedge', false, 1.6], ['parasol', true, 1], ['lamp', true, 1]] as const) {
      const game = meadow();
      walker(game, game.hole.x + 9, game.hole.z);
      // Across the way, and thin.
      const o = game.world.spawn(ARCH[key], game.hole.x + 7.9, game.hole.z, 0, 1, tall, 1, 0, State.Still);
      if (key === 'hedge') Object.assign(o, { qy: Math.SQRT1_2, qw: Math.SQRT1_2 });
      game.world.solids.add(o);
      expect(glance(game), key).toBe(sees);
    }
  });

  test('a driver, but not a car that everybody has got out of', () => {
    const game = meadow();
    const car = game.traffic.cars.find((c) => !c.active)!;
    car.active = true;
    car.obj = game.world.spawn(ARCH.car, game.hole.x + 7, game.hole.z, 0, 1, 1, 1, 0, State.Driven);
    car.obj.riders = 1;
    expect(glance(game)).toBe(true);
    expect(watchers(game).map((w) => w.who)).toEqual(['driver']);
    car.obj.riders = 0;
    expect(glance(game)).toBe(false);
  });

  test('while nobody sees the hole the file fills more slowly, but it fills', () => {
    /** Seconds on the clock of the Department after so many in the city. */
    const known = (seen: boolean, seconds: number): number => {
      const game = meadow();
      const o = game.world.spawn(ARCH.bench, game.hole.x + 6, game.hole.z, 0, 1, 1, 1, 0, State.Still);
      game.witnesses.update = () => true;
      game.witnesses.list = seen ? [{ o, who: 'passer', sure: true }] : [];
      for (let k = 0; k < seconds * 30; k++) game.update(DT, k % 2 ? 1 : -1, 0);
      return game.known;
    };
    expect(known(false, 20)).toBeCloseTo(20 * CLOCK.unseen, 1);
    expect(known(true, 20)).toBeCloseTo(20 * CLOCK.seen, 1);
    expect(CLOCK.unseen).toBeGreaterThan(0);
    expect(CLOCK.unseen).toBeLessThan(CLOCK.seen);
    let a = 0;
    for (let s = 0; s < 1200; s++) a = attentionDecay(a, s * CLOCK.unseen, 0, 1);
    expect(a, 'nobody hides for good').toBeCloseTo(2.2);
  });

  test('the file settles by the clock of the Department, not by the time in the city', () => {
    const game = meadow();
    game.witnesses.update = () => false;
    game.witnesses.list = [];
    game.known = 300;
    // The city is only 20 seconds old: by its time the file would stop at 0.13.
    for (let k = 0; k < 20 * 30; k++) game.update(DT, k % 2 ? 1 : -1, 0);
    expect(game.attention).toBeGreaterThan(0.4);
  });

  test('the clock goes on where it was, and an older run had it at its full time', () => {
    const game = meadow();
    game.time = 300;
    game.known = 170;
    const kept = game.freeze(1);
    expect(kept.known).toBe(170);
    expect(new Game({ seed: 7, mode: 'sated', from: kept }).known).toBe(170);
    expect(parseFrozen({ ...kept, known: undefined }, 1)?.known).toBe(300);
    for (const wrong of [-1, NaN, 'long']) expect(parseFrozen({ ...kept, known: wrong }, 1)).toBeNull();
  });

  test('a helicopter while it looks for the hole, and not on its way home', () => {
    const game = meadow();
    const { heli, air } = game.crews;
    heli.active = true;
    expect(watchers(game).map((w) => [w.who, w.aims])).toEqual([['helicopter', false]]);
    expect(bite(game, 'bench').unseen).toBe(false);
    air.away = true;
    expect(watchers(game)).toEqual([]);
  });
});
