/** Mutations: the list, the cards that are dealt, and what each of them does while it is worn. */
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { t } from '../src/lang';
import { ARCH, CATEGORIES, type ArchKey, type Category } from '../src/sim/archetypes';
import { Bodies } from '../src/sim/bodies';
import { Game, NO_HOOKS, type GameHooks } from '../src/sim/game';
import { Gaps, MAX_GAPS } from '../src/sim/gaps';
import { KINDS, MUTATIONS, TREATS, offer, traitsOf, type Mutation, type MutationId, type Situation } from '../src/sim/mutations';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS, massForLevel, speedFor } from '../src/sim/rules';
import { State, World, type Obj } from '../src/sim/world';
import { effectText } from '../src/ui/texts';
import type { ModeId } from '../src/sim/modes';
import { clear as deserted, mountain, waters } from './places';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);
const byId = (id: string): Mutation => MUTATIONS.find((m) => m.id === id)!;

const situation = (over: Partial<Situation> = {}, near = 40): Situation => ({
  r: 4,
  hunger: true,
  hunted: true,
  airborne: true,
  dusk: true,
  near: Object.fromEntries(CATEGORIES.map((c) => [c, near])) as Record<Category, number>,
  almost: 3,
  water: 0.5,
  steep: 0.5,
  adrift: 9,
  ...over,
});

interface Heard {
  id: MutationId;
  t: number;
}

/** A run that stays at one size, wearing exactly these. */
function wearing(worn: [string, number][], r = 4, opts: { seed?: number; at?: readonly [number, number]; mode?: ModeId; hooks?: Partial<GameHooks> } = {}): { game: Game; heard: Heard[]; run: (seconds: number, ix?: number, iz?: number, each?: () => void) => void } {
  const heard: Heard[] = [];
  const game: Game = new Game({ seed: opts.seed ?? 4, x: opts.at?.[0] ?? 28, z: opts.at?.[1] ?? 28, mass: massFor(r), mode: opts.mode ?? 'hungry', hooks: { ...NO_HOOKS, mutation: (id) => void heard.push({ id, t: game.time }), ...opts.hooks } });
  game.range = 78;
  game.prepare();
  game.wear(worn);
  return {
    game,
    heard,
    run: (seconds, ix = 0, iz = 0, each) => {
      for (let t = 0; t < seconds; t += DT) {
        game.choice = null;
        game.mass = massFor(r);
        each?.();
        game.update(DT, ix, iz);
      }
    },
  };
}

const sane = (game: Game, what: string): void => {
  const h = game.hole;
  expect(Number.isFinite(h.x + h.z + h.r + h.vx + h.vz + game.score + game.mass + game.hunger + game.attention), what).toBe(true);
  expect(game.organs.gaps.list.filter((g) => g.active).length, what).toBeLessThanOrEqual(MAX_GAPS);
  for (const g of game.organs.gaps.list) expect(Number.isFinite(g.x + g.z + g.r + g.ax + g.az), what).toBe(true);
};

describe('the list', () => {
  test('is long, varied, and says exactly what everything does', () => {
    expect(MUTATIONS.filter((m) => m.tier < 4).length).toBeGreaterThanOrEqual(30);
    expect(MUTATIONS.filter((m) => m.tier === 4).length).toBeGreaterThanOrEqual(8);
    for (const kind of KINDS) expect(MUTATIONS.filter((m) => m.kind === kind).length, kind).toBeGreaterThanOrEqual(2);
    const name = (m: Mutation): string => t(`mutation.${m.id}`);
    expect(new Set([...MUTATIONS, ...TREATS].map(name)).size).toBe(MUTATIONS.length + TREATS.length);
    for (const m of [...MUTATIONS, ...TREATS]) {
      const lines = m.dose.map((_, k) => effectText(m, k + 1));
      expect(new Set(lines).size, `${m.id}: every level says something else`).toBe(m.max);
      for (const line of [...lines, t(`mutation.${m.id}_remark`), name(m)]) {
        expect(line).not.toMatch(/[#\u2013\u2014\u2019]|undefined|NaN/);
        expect(line.length, line).toBeLessThan(105);
      }
    }
  });

  test('does not speak of feeding where there is no hunger', () => {
    for (const m of MUTATIONS.filter((k) => !k.hungry)) {
      const lines = m.dose.map((_, k) => effectText(m, k + 1, false));
      expect(new Set(lines).size, m.id).toBe(m.max);
      for (const line of lines) expect(line).not.toMatch(/feed|hung|starv|fullness|undefined|NaN/i);
    }
  });

  test('every evolved one grows out of two others, and nothing is a half of three', () => {
    for (const m of MUTATIONS) {
      expect(m.from !== null).toBe(m.tier === 4);
      for (const half of m.from ?? []) expect(byId(half).tier).toBeLessThan(4);
    }
    expect(new Set(MUTATIONS.flatMap((m) => m.from ?? [])).size).toBe(2 * MUTATIONS.filter((m) => m.from).length);
  });
});

describe('cards', () => {
  test('are three, of three kinds, and never dead, whatever has been picked before', () => {
    const rng = new Rng(3);
    for (let round = 0; round < 60; round++) {
      const owned = new Map<string, number>();
      for (let pick = 0; pick < 110; pick++) {
        const s = situation({ r: rng.range(0.85, 20), hunger: round % 3 !== 0, hunted: rng.next() < 0.5, airborne: rng.next() < 0.3, dusk: rng.next() < 0.5, almost: rng.next() < 0.5 ? 0 : 2, water: rng.next() < 0.5 ? 0 : 0.6, steep: rng.next() < 0.5 ? 0 : 0.6, adrift: rng.next() < 0.5 ? 0 : 9 }, rng.next() < 0.3 ? 0 : 20);
        const cards = offer(owned, rng, s);
        expect(cards).toHaveLength(3);
        expect(new Set(cards.map((c) => c.kind)).size).toBe(3);
        for (const c of cards) {
          if (c.treat) continue;
          expect(owned.get(c.id) ?? 0, c.id).toBeLessThan(c.max);
          expect(!s.hunger && c.hungry, `${c.id} in a run without hunger`).toBe(false);
          if (c.from) expect(c.from.every((k) => owned.has(k))).toBe(true);
          expect(c.fits(s), `${c.id} is of no use here`).toBe(true);
        }
        const c = cards[rng.int(3)]!;
        if (!c.treat) owned.set(c.id, (owned.get(c.id) ?? 0) + 1);
      }
    }
  });

  test('two halves bring up what they evolve into', () => {
    const rng = new Rng(8);
    for (const m of MUTATIONS) {
      if (!m.from) continue;
      const owned = new Map<string, number>(m.from.map((k) => [k, 1]));
      for (let k = 0; k < 10; k++) expect(offer(owned, rng, situation()).map((c) => c.id)).toContain(m.id);
      expect(offer(new Map([[m.from[0], 1]]), rng, situation())).not.toContain(m);
    }
  });

  test('are dealt from what the city really has around the hole', () => {
    for (const [seed, r] of [[1, 0.85], [2, 3], [3, 9]] as const) {
      const { game, run } = wearing([], r, { seed, mode: seed === 2 ? 'sated' : 'hungry' });
      run(1);
      const s = game.organs.situation();
      expect(s.near.street + s.near.nature + s.near.buildings).toBeGreaterThan(5);
      game.mass = massForLevel(game.level + 1) + 1;
      game.update(DT, 0, 0);
      game.choice = null;
      (game as unknown as { checkLevel(): void }).checkLevel();
      expect(game.choice).toHaveLength(3);
    }
  });

  test('can be dealt again once, and come up different', () => {
    const { game } = wearing([], 2);
    game.mass = massForLevel(game.level + 1) + 1;
    (game as unknown as { checkLevel(): void }).checkLevel();
    const first = game.choice!.map((c) => c.id);
    expect(game.reroll()).toBe(true);
    const second = game.choice!.map((c) => c.id);
    expect(second).toHaveLength(3);
    for (const id of second) expect(first).not.toContain(id);
    expect(game.reroll()).toBe(false);
    expect(game.choice!.map((c) => c.id)).toEqual(second);
    // A second opinion brings one more.
    game.choice = [TREATS[2]!];
    game.choose(TREATS[2]!);
    expect(game.rerolls).toBe(1);
  });

  test('square meals do not feed on themselves, however many there are', () => {
    const { game } = wearing([], 14);
    const level = game.level;
    let meals = 0;
    game.hooks = { ...game.hooks, squareMeal: () => void meals++ };
    for (let k = 0; k < 400; k++) {
      // Every other kind is in the chain already.
      game.chain.mask = ((1 << CATEGORIES.length) - 1) & ~(1 << CATEGORIES.indexOf('vehicles'));
      (game as unknown as { swallow(o: Obj): void }).swallow(game.world.spawn(ARCH.car, 0, 0, 0, 1, 1, 1, 0, State.Still));
      game.choice = null;
    }
    expect(meals).toBe(400);
    expect(game.level).toBeLessThan(level + 60);
  });

  test('a treat works at once, leaves nothing to wear and does not deal the next card', () => {
    const { game } = wearing([], 6);
    game.level = 60;
    game.mass = massForLevel(60);
    const level = game.level;
    game.choice = [TREATS[0]!];
    game.choose(TREATS[0]!);
    expect(game.mass).toBeGreaterThan(massForLevel(60));
    expect(game.level).toBe(level);
    expect(game.owned.size).toBe(0);
    const score = game.score;
    game.choice = [TREATS[1]!];
    game.choose(TREATS[1]!);
    expect(game.score).toBeGreaterThan(score);
  });
});

/** Something of this kind, put on the street next to the hole. */
function put(game: Game, key: ArchKey, dx: number, dz = 0): Obj {
  const o = game.world.spawn(ARCH[key], game.hole.x + dx, game.hole.z + dz, 0, 1, 1, 1, 0xffffff, State.Still);
  game.world.strays.push(o);
  return o;
}

/** Takes away everything around, so that only what a test puts there can be eaten. */
function clear(game: Game, reach = 60): void {
  const all: Obj[] = [];
  game.organs.around(game.hole.x, game.hole.z, reach, (o) => void all.push(o));
  for (const o of all) if (o.state !== State.Gone) game.world.destroy(o);
}

describe('what they do', () => {
  test('restless ground: a gulp is also a dash, and black ice slides on', () => {
    const plain = wearing([]);
    const legs = wearing([['legs', 1]]);
    for (const k of [plain, legs]) {
      k.run(1, 1, 0);
      k.game.gulp();
      k.run(0.5, 1, 0);
    }
    expect(legs.game.hole.x - plain.game.hole.x).toBeGreaterThan(4);
    const ice = wearing([['ice', 1]]);
    ice.run(3, 1, 0);
    ice.run(0.5, 0, 0);
    plain.run(3, 1, 0);
    plain.run(0.5, 0, 0);
    expect(Math.abs(ice.game.hole.vx)).toBeGreaterThan(2);
    expect(Math.abs(plain.game.hole.vx)).toBeLessThan(0.5);
  });

  test('long run-up: faster the longer it goes straight, gone after a turn', () => {
    const { game, run } = wearing([['runup', 2]]);
    run(4, 1, 0);
    expect(game.hole.vx).toBeGreaterThan(speedFor(game.hole.r) * 1.45);
    run(0.6, -1, 0);
    expect(game.organs.run).toBeLessThan(0.3);
  });

  test('loose jaw: opens standing still, closes on the move', () => {
    const { game, run } = wearing([['jaw', 3]]);
    run(1, 1, 0);
    expect(game.bite).toBeCloseTo(1);
    run(2, 0, 0);
    expect(game.bite).toBeCloseTo(1.35);
  });

  test.each([['grin'], ['pup'], ['seam'], ['trap']] as const)('%s: an opening of its own that swallows', (id) => {
    const { game, run } = wearing([[id, byId(id).max]], 5, { seed: 1 });
    // What is gone comes back as something else at once, so its state says nothing afterwards.
    const eaten = new Set<Obj>();
    game.hooks = { ...game.hooks, swallowed: (e) => void eaten.add(e) };
    const { gaps } = game.organs;
    run(1, 1, 0);
    if (id === 'trap') game.gulp();
    // Away from it, or the hole would do the work.
    run(2.5, 1, 0);
    const g = gaps.list.find((k) => k.active)!;
    expect(g.kind).toBe(id === 'grin' ? 'slot' : id);
    expect(g.r).toBeGreaterThan(0.8);
    if (id === 'trap') expect(Math.hypot(g.x - game.hole.x, g.z - game.hole.z)).toBeGreaterThan(game.hole.r + g.r);
    const o = game.world.spawn(ARCH.hydrant, g.x + g.ax * 0.9, g.z + g.az * 0.9, 0, 1, 1, 1, 0xffffff, State.Still);
    game.world.strays.push(o);
    eaten.clear();
    run(1.5, 0, 0);
    expect(eaten.has(o)).toBe(true);
  });

  test.each([1, 2])('trapdoor level %i draws in a crate beyond the gulp when it opens', (level) => {
    const eaten = new Set<Obj>();
    const { game, run } = wearing([['trap', level]], 4, { hooks: { swallowed: (o) => void eaten.add(o) } });
    deserted(game);
    const crate = game.world.spawn(ARCH.crate, game.hole.x - 13, game.hole.z, 0, 1, 1, 1, 0xffffff, State.Still);
    game.world.strays.push(crate);
    game.gulp();
    run(1.9, 1);
    expect(crate.state).toBe(State.Still);
    run(0.2, 1);
    expect(game.bodies.list.find((b) => b.active && b.obj === crate)?.home?.kind).toBe('trap');
    run(2.4, 1);
    expect(eaten.has(crate)).toBe(true);
  });

  test('a trapdoor closes again, but not on what is still falling', () => {
    const world = new World(1);
    const eaten: Obj[] = [];
    const bodies = new Bodies(world, (o) => eaten.push(o));
    const gaps = new Gaps();
    const hole = { x: 200, z: 0, r: 2, vx: 0, vz: 0 };
    const g = gaps.open('trap', 0, 0, 1.5, 0.6)!;
    for (let t = 0; t < 0.5; t += DT) gaps.update(DT, bodies);
    const b = bodies.add(world.spawn(ARCH.crate, 0.3, 0, 0, 1, 1, 1, 0, State.Still))!;
    b.home = g;
    for (let t = 0; t < 4; t += DT) {
      gaps.update(DT, bodies);
      bodies.step(DT, hole, 1, gaps);
      if (eaten.length === 0) expect(g.active).toBe(true);
    }
    expect(eaten).toHaveLength(1);
    expect(g.active).toBe(false);
  });

  test('there is a limit to the number of openings, and asking for more is harmless', () => {
    const gaps = new Gaps();
    for (let k = 0; k < MAX_GAPS; k++) expect(gaps.open('trap', k * 9, 0, 1, 1)).not.toBeNull();
    expect(gaps.open('trap', 0, 0, 1, 1)).toBeNull();
  });

  test('second stomach: keeps what was too much, and gives it back at the last moment', () => {
    const { game } = wearing([['digestion', 3]]);
    game.hunger = 100;
    (game as unknown as { feed(n: number): void }).feed(80);
    expect(game.organs.pantry).toBe(50);
    clear(game);
    game.hunger = 0.01;
    game.update(DT, 0, 0);
    expect(game.hunger).toBeGreaterThan(40);
    expect(game.organs.pantry).toBe(0);
  });

  test('deep breath: one more gulp than usual', () => {
    const { game, run } = wearing([['lungs', 1]]);
    run(14);
    expect(game.organs.spare).toBe(1);
    let gulps = 0;
    game.hooks = { ...game.hooks, gulp: (ok) => void (ok && gulps++) };
    for (let k = 0; k < 3; k++) {
      game.gulp();
      run(1.1);
    }
    expect(gulps).toBe(2);
  });

  test('long throat: far ahead, not behind', () => {
    const { game, run } = wearing([['cone', 2]], 4);
    run(1.2, 1, 0);
    run(0.6, 0, 0);
    clear(game);
    // Nor may a car push the crate away.
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      game.traffic.release(c);
      game.world.destroy(c.obj);
    }
    const far = game.hole.r * 4.5;
    const ahead = put(game, 'crate', far);
    const behind = put(game, 'crate', -far);
    game.gulp();
    // No car may push the crate away meanwhile. What is gone may be used again for somebody else at once.
    let gone = false;
    run(2.5, 0, 0, () => {
      gone ||= ahead.state === State.Gone;
      deserted(game);
    });
    expect(gone).toBe(true);
    expect(behind.state).toBe(State.Still);
  });

  test('sightseer: as much bigger as it says', () => {
    const { game } = wearing([['sight', 1]]);
    const before = game.hole.r;
    game.district = 'water';
    game.mass = massFor(4);
    game.update(DT, 0, 0);
    game.update(DT, 0, 0);
    for (let t = 0; t < 3; t += DT) game.update(DT, 0, 0);
    expect(game.hole.r / before).toBeGreaterThan(1.019);
    expect(game.hole.r / before).toBeLessThan(1.04);
  });

  test('a dash ends when something hits the hole', () => {
    const { game, run } = wearing([]);
    (game.organs as unknown as { dash: number }).dash = 1;
    game.stun = 0.5;
    run(0.6);
    expect((game.organs as unknown as { dash: number }).dash).toBe(0);
    expect(Math.hypot(game.hole.vx, game.hole.vz)).toBeLessThan(1);
  });

  test('wanted: everything means the Department too', () => {
    const points = (worn: [string, number][]): number => {
      const { game } = wearing(worn);
      const from = game.score;
      (game as unknown as { surveyed(e: string, x: number, z: number): void }).surveyed('cut', 0, 0);
      return game.score - from;
    };
    expect(points([['poster', 1]])).toBeCloseTo(points([]) * 1.6);
  });

  test('echo: comes back for free, as often as it says', () => {
    const { game, heard, run } = wearing([['echo', 2]]);
    game.gulp();
    run(4);
    expect(heard.filter((h) => h.id === 'echo')).toHaveLength(2);
  });

  test('people person: nobody runs, they come closer', () => {
    const near = (worn: [string, number][]): number => {
      const { game, run } = wearing(worn, 3, { seed: 9 });
      let screams = 0;
      game.hooks = { ...game.hooks, scream: (n) => void (screams += n) };
      run(12, 0.3, 0.2);
      return screams;
    };
    expect(near([])).toBeGreaterThan(0);
    expect(near([['crowd', 2]])).toBe(0);
  });

  test('people person: whoever climbs out of a wreck walks on instead of running', () => {
    const out = (worn: [string, number][]): number => {
      const { game, run } = wearing(worn, 3, { seed: 9 });
      run(1);
      const bus = game.world.spawn(ARCH.bus, game.hole.x + 14, game.hole.z, 0, 1, 1, 1, 0xffffff, State.Still);
      bus.riders = 5;
      const before = game.people.screams;
      game.people.evacuate(bus, 3);
      expect(bus.riders).toBe(2);
      return game.people.screams - before;
    };
    expect(out([])).toBe(3);
    expect(out([['crowd', 1]])).toBe(0);
  });

  test('undermining: a building that is too big gives in after a while', () => {
    const { game, run } = wearing([['rot', 2]], 4);
    const homes: Obj[] = [];
    game.organs.around(game.hole.x, game.hole.z, 150, (o) => void (o.arch.cat === 'buildings' && homes.push(o)));
    const o = homes.sort((a, b) => a.need - b.need)[Math.floor(homes.length / 2)]!;
    const r = o.need / 1.2;
    for (let t = 0; t < 7 && o.state !== State.Gone; t += DT) {
      game.choice = null;
      game.mass = massFor(r);
      game.hole.r = r;
      game.hole.x = o.x;
      game.hole.z = o.z;
      game.update(DT, 0, 0);
    }
    run(0);
    expect(o.state === State.Gone || o.state === State.Loose).toBe(true);
  });

  test('rubber lip: a lid bounces off once, the next one does not', () => {
    const { game } = wearing([['rubber', 1]], 4);
    const { shield } = game.crews.air;
    expect(shield()).toBe('bounce');
    expect(shield()).toBe('none');
    game.wear([['rubber', 2], ['tongue', 1], ['licence', 1]]);
    game.organs.lipWait = 0;
    expect(shield()).toBe('hook');
  });

  test('painted hole: that is where the Department aims', () => {
    const { game, run } = wearing([['decoy', 1]], 4);
    const x = game.hole.x;
    game.gulp();
    run(2, 1, 0);
    expect(game.crews.bait).not.toBeNull();
    expect(game.crews.bait!.x).toBeCloseTo(x, 0);
    // What lands there is a meal, what lands elsewhere is not.
    game.hunger = 50;
    game.organs.wasted(x, game.crews.bait!.z);
    expect(game.hunger).toBe(59);
    game.organs.wasted(x + 40, game.crews.bait!.z);
    expect(game.hunger).toBe(59);
    run(4, 1, 0);
    expect(game.crews.bait).toBeNull();
  });

  test('the Department never forgets a hole completely', () => {
    const { game } = wearing([['paperwork', 2], ['green', 2]], 4);
    game.known = 400;
    game.attention = 4;
    game.organs.calm(1);
    expect(game.attention).toBe(3);
    for (let k = 0; k < 9; k++) game.organs.calm(1);
    expect(game.attention).toBeGreaterThan(1.5);
  });

  test('long lunch: a chain fades kind by kind', () => {
    const { game } = wearing([['memory', 2]]);
    const { chain } = game;
    chain.linger = game.organs.linger;
    chain.bite('street', 1, 1, 2);
    chain.bite('nature', 1, 1, 2);
    chain.bite('people', 1, 1, 2);
    chain.tick(2.1);
    expect(chain.variety).toBe(2);
    chain.tick(2.6);
    expect(chain.variety).toBe(1);
    chain.tick(2.6);
    expect(chain.count).toBe(0);
  });

  test('risks have a price', () => {
    expect(traitsOf(new Map([['metabolism', 1]])).drain).toBeCloseTo(1.1);
    expect(traitsOf(new Map([['poster', 1]])).notice).toBe(2);
    const { game } = wearing([['gluttony', 1]]);
    game.hunger = 80;
    game.gulp();
    expect(game.hunger).toBe(74);
  });

  test('lean and mean: only when it is hungry', () => {
    const { game } = wearing([['lean', 1]]);
    game.hunger = 60;
    expect(game.organs.mean).toBe(false);
    game.hunger = 20;
    expect(game.organs.mean).toBe(true);
  });

  describe('on water and on slopes', () => {
    const at = (worn: [string, number][], [x, z]: readonly [number, number], r = 4): ReturnType<typeof wearing> => {
      const run = wearing([], r, { seed: 7, at: [x, z] });
      run.game.wear(worn);
      return run;
    };
    const sea = waters(7).coast!;
    const hill = mountain(7);

    test('sea legs: faster on water, and only there', () => {
      const speed = (worn: [string, number][], where: readonly [number, number]): number => {
        const { game, run } = at(worn, where);
        run(0.8, 1, 0);
        return Math.hypot(game.hole.vx, game.hole.vz);
      };
      expect(speed([['glide', 2]], sea) / speed([], sea)).toBeCloseTo(1.7, 1);
      expect(speed([['glide', 2]], [28, 28]) / speed([], [28, 28])).toBeCloseTo(1, 1);
    });

    test('sea legs: a boat close by does not take fright', () => {
      const haste = (worn: [string, number][]): number => {
        const { game, run } = at(worn, sea, 2);
        // Too large to eat, and heading away.
        const b = game.boats.put('trawler', sea[0], sea[1] + 11, 0)!;
        let most = 0;
        run(1.5, 0, 0, () => {
          most = Math.max(most, b.haste);
        });
        return most;
      };
      expect(haste([])).toBeGreaterThan(1.5);
      expect(haste([['glide', 1]])).toBe(1);
    });

    test('seafood platter: what floats counts more, what is built into the shore does not', () => {
      const { game } = at([['seafood', 2]], sea);
      const thing = (key: ArchKey): Obj => ({ arch: ARCH[key], need: ARCH[key].need, sx: 1, sz: 1 }) as unknown as Obj;
      expect(game.organs.worth(thing('buoy'))).toBe(3);
      expect(game.organs.worth(thing('trawler'))).toBe(3);
      expect(game.organs.worth(thing('jetty'))).toBe(1);
      expect(game.organs.worth(thing('sedan'))).toBe(1);
    });

    test('offshore account: stamps come off out there, not on land', () => {
      for (const [where, helps] of [[sea, true], [[28, 28], false]] as const) {
        const { game, run, heard } = at([['haven', 2]], where);
        run(11, 0, 0, () => {
          game.attention = 4;
        });
        expect(heard.some((q) => q.id === 'haven')).toBe(helps);
      }
    });

    test('landslide: brings things down from above, and nothing on flat ground', () => {
      const { game, heard } = at([['slide', 2]], [hill.x, hill.z]);
      const { land } = game.world;
      game.gulp();
      expect(heard.map((q) => q.id)).toContain('slide');
      land.slope(game.hole.x, game.hole.z);
      const { gx, gz } = land;
      const falling = game.bodies.list.slice(0, game.bodies.count).filter((b) => b.tow > 0);
      expect(falling.length).toBeGreaterThan(0);
      for (const { obj } of falling) expect((obj.x - game.hole.x) * gx + (obj.z - game.hole.z) * gz).toBeGreaterThan(0);
      const flat = at([['slide', 2]], sea);
      flat.game.gulp();
      expect(flat.heard.map((q) => q.id)).not.toContain('slide');
    });

    test('kraken: a wider gulp on water, an ordinary one on land', () => {
      const worn: [string, number][] = [['glide', 1], ['seafood', 1], ['kraken', 1]];
      const wet = at(worn, sea);
      wet.run(0.2);
      expect(wet.game.organs.breadth).toBe(2);
      const dry = at(worn, [28, 28]);
      dry.run(0.2);
      expect(dry.game.organs.breadth).toBe(1);
    });
  });

  test('taking everything off closes every opening and stops every effect', () => {
    const { game, run } = wearing(MUTATIONS.map((m) => [m.id, m.max]), 6);
    run(6, 1, 0.3, () => game.gulp());
    expect(game.organs.gaps.list.some((g) => g.active)).toBe(true);
    game.wear([]);
    run(9);
    expect(game.organs.gaps.list.some((g) => g.active)).toBe(false);
    expect(game.organs.gaze).toBeNull();
    expect(game.organs.dish).toBeNull();
  });
});

describe('living together', () => {
  const need = (m: Mutation): [string, number][] => (m.from ?? []).map((k) => [k, 1]);
  const play = (game: Game, run: ReturnType<typeof wearing>['run'], seconds: number, turn: number): void => {
    run(seconds, Math.cos(turn), Math.sin(turn), () => {
      game.gulp();
      game.hunger = Math.max(game.hunger, 20);
      game.attention = 4.6;
    });
  };

  test.each(MUTATIONS.map((m) => m.id))('%s alone, at every level', (id) => {
    const m = byId(id);
    const { game, run } = wearing([], 4);
    for (let n = 1; n <= m.max; n++) {
      game.wear([...need(m), [id, n]]);
      play(game, run, 6, n);
      play(game, run, 1.5, n + 2.5);
      sane(game, `${id} ${n}`);
    }
  });

  test('every pair, in cities that never stop', { timeout: 600_000 }, () => {
    const pairs: [Mutation, Mutation][] = [];
    MUTATIONS.forEach((a, i) => MUTATIONS.slice(i + 1).forEach((b) => pairs.push([a, b])));
    const sizes = [1.3, 4, 9];
    const cities = sizes.map((r, k) => wearing([], r, { seed: 20 + k, mode: k === 1 ? 'sated' : 'hungry' }));
    pairs.forEach(([a, b], k) => {
      const { game, run } = cities[k % 3]!;
      game.organs.lipWait = 0;
      game.wear([...need(a), ...need(b), [a.id, a.max], [b.id, b.max]]);
      play(game, run, 2.6, k * 0.7);
      sane(game, `${a.id} with ${b.id}`);
      expect(game.over, `${a.id} with ${b.id}`).toBe(false);
    });
  });

  test('all of them at once, small and large', { timeout: 120_000 }, () => {
    for (const r of [0.9, 5, 16]) {
      const { game, run } = wearing(MUTATIONS.map((m) => [m.id, m.max]), r);
      for (let k = 0; k < 6; k++) play(game, run, 5, k * 1.3);
      sane(game, `everything at ${r} m`);
      expect(game.bodies.count).toBeLessThanOrEqual(110);
      expect(game.world.strays.length).toBeLessThan(400);
    }
  });
});

