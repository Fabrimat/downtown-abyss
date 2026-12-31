/** The city behind the title: which one is built and when, and that it is the one in which the run begins. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Backdrop, Held, PAUSE, type Outlook } from '../src/backdrop';
import { Autoplayer } from '../src/sim/autoplayer';
import { seek } from '../src/sim/birth';
import { Game } from '../src/sim/game';
import { Plan } from '../src/sim/plan/plan';
import { SQUARES } from '../src/cities/names';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { World, type Chunk, type Obj, type Stage } from '../src/sim/world';
import { messina, parts } from './cities';

const outlook = (key: string): Outlook => ({ key, seed: 1, real: null });

/** A backdrop with a clock of its own. Every city takes `steps` milliseconds. */
function stand(steps = 5): { b: Backdrop<string>; begun: string[]; wait: (ms: number) => void; ready: () => string | null; lack: Set<string>; hold: Set<string> } {
  let now = 0;
  const begun: string[] = [];
  const lack = new Set<string>();
  const hold = new Set<string>();
  const b = new Backdrop<string>(function* ({ key }) {
    begun.push(key);
    while (hold.has(key)) yield true;
    for (let k = 0; k < steps; k++) {
      now++;
      yield false;
    }
    return lack.has(key) ? null : key;
  }, () => now);
  return {
    b,
    begun,
    lack,
    hold,
    wait: (ms) => (now += ms),
    ready: () => {
      for (let k = 0; k < 100 && b.busy; k++) {
        const city = b.work(2);
        if (city) return city;
        if (hold.size > 0) return null;
      }
      return null;
    },
  };
}

describe('the city that is asked for', () => {
  test('is only built once nobody types any more, and only the last one', () => {
    const { b, begun, wait, ready } = stand();
    b.shown = 'first';
    for (const name of ['G', 'Ge', 'Gen', 'Gent']) {
      b.ask(outlook(name), true);
      wait(PAUSE / 3);
      expect(ready()).toBeNull();
    }
    expect(begun).toEqual([]);
    wait(PAUSE);
    expect(ready()).toBe('Gent');
    expect([begun, b.shown, b.busy]).toEqual([['Gent'], 'Gent', false]);
  });

  test('takes the place of one that is still being built', () => {
    const { b, begun, ready } = stand();
    b.ask(outlook('Gent'));
    expect(b.work(2)).toBeNull();
    b.ask(outlook('Bruges'));
    expect(ready()).toBe('Bruges');
    expect(begun).toEqual(['Gent', 'Bruges']);
  });

  test('works no longer than it may, and begins only once', () => {
    const { b, begun } = stand(10);
    b.ask(outlook('Gent'));
    let turns = 1;
    while (!b.work(2)) turns++;
    expect([turns, begun]).toEqual([6, ['Gent']]);
  });

  test('is not built when it is there already, and nothing else is then', () => {
    const { b, begun, wait, ready } = stand();
    b.shown = 'Gent';
    b.ask(outlook('Bruges'), true);
    b.ask(outlook('Gent'), true);
    wait(PAUSE * 2);
    expect([ready(), b.busy, begun]).toEqual([null, false, []]);
  });

  test('does not wait any longer when the name is taken over', () => {
    const { b, ready } = stand();
    b.ask(outlook('Gent'), true);
    expect(b.busy).toBe(false);
    b.ask(outlook('Gent'));
    expect(ready()).toBe('Gent');
  });

  test('leaves the old one there when it cannot be had, and is tried again when it is asked for again', () => {
    const { b, begun, lack, ready } = stand();
    b.shown = 'first';
    lack.add('Messina');
    b.ask(outlook('Messina'));
    expect([ready(), b.shown, b.busy]).toEqual([null, 'first', false]);
    lack.clear();
    b.ask(outlook('Messina'));
    expect(ready()).toBe('Messina');
    expect(begun).toEqual(['Messina', 'Messina']);
  });

  test('is tried once more when it is asked for while the first try is failing', () => {
    const { b, begun, hold, lack, ready } = stand();
    b.shown = 'first';
    lack.add('Messina');
    hold.add('Messina');
    b.ask(outlook('Messina'));
    expect([b.work(1000), begun.length]).toEqual([null, 1]);
    // The first try has failed, and somebody presses Enter before the next picture.
    b.ask(outlook('Messina'));
    hold.clear();
    expect(ready()).toBeNull();
    // Not for ever: it was asked for once.
    expect([begun.length, b.busy]).toEqual([2, false]);
  });

  test('does nothing while it waits for a map', () => {
    const { b, hold, ready } = stand();
    hold.add('Messina');
    b.ask(outlook('Messina'));
    expect(b.work(1000)).toBeNull();
    expect(b.busy).toBe(true);
    hold.clear();
    expect(ready()).toBe('Messina');
  });
});

/** Writes down what there is to be drawn. */
class Listed implements Stage {
  readonly chunks = new Set<Chunk>();
  readonly objs = new Set<Obj>();
  begin(): void {
    expect([this.chunks.size, this.objs.size]).toEqual([0, 0]);
  }
  chunkAdded(c: Chunk): void {
    this.chunks.add(c);
  }
  chunkRemoved(c: Chunk): void {
    this.chunks.delete(c);
  }
  added(o: Obj): void {
    this.objs.add(o);
  }
  moved(): void {
    // The list has the thing itself.
  }
  removed(o: Obj): void {
    this.objs.delete(o);
  }
  get text(): string {
    return [...[...this.chunks].map((c) => `chunk ${c.cx} ${c.cz}`), ...[...this.objs].map((o) => `${o.arch.key} ${o.x} ${o.y} ${o.z} ${o.qy} ${o.tint}`)].sort().join('\n');
  }
}

const real = (name: string): CityMap => JSON.parse(readFileSync(new URL(`../src/cities/${name}.json`, import.meta.url), 'utf8')) as CityMap;
const made = (name: string): RealPlan => (name === 'messina' ? new RealPlan(messina, 5, false, parts()) : new RealPlan(real(name), 5));
type Case = [name: string, make: () => Plan, near?: readonly [number, number]];
const REAL = Object.entries(SQUARES);
const CITIES: Case[] = [...[1, 7, 4242].map((seed): Case => [`city ${seed}`, () => new Plan(seed)]), ...REAL.map(([name, near]): Case => [name, () => made(name), near])];

describe.each(CITIES)('%s', (_, make, near) => {
  /** How a run in it begins, and what is there after a few seconds. */
  const begin = (plan: Plan): string => {
    const stage = new Listed();
    const game = new Game({ seed: plan.seed, plan, stage });
    game.prepare();
    for (let k = 0; k < 90; k++) game.update(1 / 30, 0.5, 0.2);
    return [game.startX, game.startZ, game.hole.x, game.hole.z, game.score, stage.text].join('\n');
  };

  test('is the same for a run after the title has played in it', () => {
    const plan = make();
    const title = new Game({ seed: plan.seed, plan, square: near, mass: 30 });
    title.prepare();
    const auto = new Autoplayer(title, 1);
    for (let k = 0; k < 30 * 40; k++) {
      auto.update(1 / 30);
      title.update(1 / 30, auto.ix, auto.iz);
      if (k % 10 === 0) title.world.prepare(title.hole.x, title.hole.z, 1, () => 0);
    }
    expect(title.score).toBeGreaterThan(0);
    expect(begin(plan)).toBe(begin(make()));
  });

  test('is the same in small steps as in one go, and all of it is handed over', () => {
    const [aspect, orbit] = [0.5, 0.12];
    const steps = (): Game => {
      const plan = make();
      const held = new Held();
      const world = new World(plan.seed, held, plan);
      const search = seek(world, near);
      let at = search.next();
      while (!at.done) at = search.next();
      const game = new Game({ seed: plan.seed, plan, mass: 30, site: { world, at: at.value } });
      while (!game.approach(aspect, orbit));
      game.prepare();
      const stage = new Listed();
      let between = 0;
      held.handTo(stage, () => between++);
      world.stage = stage;
      expect(between).toBe(1);
      return game;
    };
    const once = (): Game => {
      const plan = make();
      const game = new Game({ seed: plan.seed, plan, square: near, mass: 30, stage: new Listed() });
      game.lens.cut(game.hole);
      game.lens.follow(game.hole, 0, aspect, orbit);
      game.range = game.lens.range;
      game.prepare();
      return game;
    };
    const [a, b] = [steps(), once()];
    expect([a.hole.x, a.hole.z]).toEqual([b.hole.x, b.hole.z]);
    const tell = (g: Game): string => (g.world.stage as Listed).text;
    expect(tell(a)).toBe(tell(b));
    // And goes on in the same way.
    for (const g of [a, b]) for (let k = 0; k < 60; k++) g.update(1 / 30, 0.3, -0.4);
    expect(tell(a)).toBe(tell(b));
  });
});

test.each(REAL)('the title begins on the best known square of %s', (name, near) => {
  const { hole, world } = new Game({ seed: 5, plan: made(name), square: near, mass: 30 });
  expect(Math.hypot(hole.x - near[0], hole.z - near[1])).toBeLessThan(20);
  expect(world.land.firm(hole.x, hole.z)).toBe(true);
  expect(real(name).landmarks.filter(([, x, z]) => Math.hypot(x - hole.x, z - hole.z) < 45).length).toBeGreaterThan(2);
});
