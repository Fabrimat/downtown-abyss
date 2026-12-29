/** Visitors from far away: how often they come, what they do, and that nothing of it stays behind or pops up. */
import { describe, expect, test } from 'vitest';
import { hash } from '../src/core/rng';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { ARRIVAL, CHANCE, COME, LIFT, STAY, arrival, type UfoEvent } from '../src/sim/ufo';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;
/** All of a visit, and some more. */
const WHOLE = 75;

interface Run {
  game: Game;
  said: UfoEvent[];
  /** What went down. */
  eaten: string[];
  /** Goes on for so many seconds with the hole held in its place, or where `at` says. */
  step(seconds: number, at?: () => readonly [number, number], each?: () => void): void;
  /** They come. As in a real run they look again when there is no place, and by then the hole is somewhere else, where it stays. */
  come(each?: () => void, shown?: boolean): boolean;
}

function run(seed: number, r: number, mode: 'hungry' | 'sated' = 'hungry'): Run {
  const said: UfoEvent[] = [];
  const eaten: string[] = [];
  const game = new Game({ seed, mass: massFor(r), mode, cards: false, density: 0.5, hooks: { ...NO_HOOKS, ufo: (e) => void said.push(e), swallowed: (o) => void eaten.push(o.arch.key) } });
  game.prepare();
  // Only when the test asks for them.
  game.ufo.due = -1;
  let still = [game.hole.x, game.hole.z] as const;
  const step = (seconds: number, at: () => readonly [number, number] = () => still, each?: () => void): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.mass = massFor(r);
      game.hunger = 90;
      game.attention = 0;
      [game.hole.x, game.hole.z] = at();
      game.hole.vx = game.hole.vz = 0;
      game.update(DT, 0, 0);
      each?.();
    }
  };
  const come = (each?: () => void, shown = false): boolean => {
    for (let k = 0; k < 12; k++) {
      if (game.ufo.begin(game.hole, shown)) return true;
      still = [still[0] + 9 + r, still[1]];
      step(0.5, undefined, each);
    }
    return false;
  };
  step(1);
  return { game, said, eaten, step, come };
}

const left = (game: Game): Obj[] => game.world.strays.filter((o) => o.arch.key === 'alien' || o.arch.key === 'ufo');

describe('how often they come', () => {
  const RUNS = 20_000;
  const all = Array.from({ length: RUNS }, (_, k) => arrival(hash(k, 92, k * 7)));
  /** The share of runs of so many minutes that see them. */
  const share = (minutes: number): number => all.filter((t) => t >= 0 && t < minutes * 60).length / RUNS;

  test('never in the first four minutes, and in few runs of ordinary length', () => {
    console.log([4, 6, 8, 10, 12, 20].map((m) => `${m} min: ${(share(m) * 100).toFixed(1)} %`).join(', '));
    expect(share(ARRIVAL[0] / 60)).toBe(0);
    expect(share(8)).toBeGreaterThan(0.1);
    expect(share(8)).toBeLessThan(0.2);
    expect(share(60)).toBeGreaterThan(CHANCE - 0.02);
    expect(share(60)).toBeLessThan(CHANCE + 0.02);
  });

  test('once at most, and not while something else goes on', { timeout: 120_000 }, () => {
    const { game, said, step } = run(7, 2);
    const { ufo, hole } = game;
    ufo.due = 10;
    ufo.update(DT, hole, 11, true);
    expect(ufo.on).toBe(false);
    for (let k = 0; k < 40 && !ufo.on; k++) ufo.update(1, hole, 12 + k, false);
    expect(ufo.on).toBe(true);
    expect(ufo.begin(hole)).toBe(false);
    step(WHOLE);
    expect(ufo.on).toBe(false);
    expect(ufo.due).toBe(-1);
    expect(said.filter((e) => e === 'sign')).toHaveLength(1);
  });

  test('there is nearly always a place for them within their time', { timeout: 240_000 }, () => {
    let [found, all] = [0, 0];
    for (const seed of [1, 2, 3, 7, 11, 21]) {
      for (const [r, dx, dz] of [[1, 0, 0], [2, 160, 0], [5, 0, 220], [14, -160, 0]] as const) {
        const { game, step } = run(seed, r);
        const [x, z] = [game.hole.x + dx, game.hole.z + dz];
        step(1, () => [x, z]);
        // They look again every few seconds, and by then the hole is somewhere else.
        let there = false;
        for (let k = 0; k < 8 && !there; k++) {
          step(0.5, () => [x + k * 9, z]);
          there = game.ufo.begin(game.hole);
        }
        all++;
        if (there) found++;
        else console.log(`no place in city ${seed} near ${x.toFixed(0)}, ${z.toFixed(0)} for ${r} m`);
      }
    }
    console.log(`a place in ${found} of ${all}`);
    expect(found / all).toBeGreaterThan(0.75);
  });

  test('they do not wait forever', () => {
    const { game } = run(7, 2);
    game.ufo.due = 10;
    game.ufo.update(DT, game.hole, 500, false);
    expect([game.ufo.on, game.ufo.due]).toEqual([false, -1]);
  });
});

describe.each([[7, 0.85], [11, 1.5], [21, 6], [3, 16]] as const)('city %i, a hole of %f m', { timeout: 240_000 }, (seed, r) => {
  test('a whole visit: they land where nothing stands, look around and leave nothing behind', () => {
    const { game, said, step, come } = run(seed, r);
    const { ufo, world } = game;
    expect(come(), 'there is room').toBe(true);
    const { x, z } = ufo;
    expect(Math.hypot(x - game.hole.x, z - game.hole.z)).toBeGreaterThan(game.hole.r + ufo.r);
    expect(world.cutter.onRoad(x, z, ufo.r * 0.7)).toBe(false);
    for (const c of world.chunks.values()) for (const o of c.objs) if (o && o.arch.h * o.sy > 0.6 && Math.hypot(o.x - x, o.z - z) < ufo.r) throw new Error(`${o.arch.key} stands there`);
    let most = 0;
    let [cx, cz, cy] = [ufo.craft!.x, ufo.craft!.z, ufo.craft!.y];
    const bad = new Set<string>();
    let [beam, landed] = [0, false];
    step(WHOLE, undefined, () => {
      const { craft, crew, size } = ufo;
      if (Math.abs(ufo.beam - beam) > 0.1) bad.add('the beam flashes');
      beam = ufo.beam;
      if (ufo.phase === 'stay' && !landed) {
        landed = true;
        for (const w of game.people.list) if (w.active && w.obj.y < 1 && Math.hypot(w.obj.x - x, w.obj.z - z) < ufo.r * 0.8) bad.add('somebody stands below it');
      }
      if (ufo.phase === 'stay' || ufo.phase === 'board') for (const c of world.chunks.values()) for (const i of c.herd) if (c.objs[i] && Math.hypot(c.objs[i].x - x, c.objs[i].z - z) < ufo.r) bad.add(`${c.objs[i].arch.key} goes through it`);
      most = Math.max(most, crew.length);
      if (craft) {
        // It glides. Nothing jumps from one step to the next.
        if (Math.hypot(craft.x - cx, craft.z - cz) > 60 * DT * size + 0.5 || (craft.y < 40 && Math.abs(craft.y - cy) > 60 * DT * size + 0.5)) bad.add('the craft jumps');
        [cx, cz, cy] = [craft.x, craft.z, craft.y];
      }
      for (const { o } of crew) {
        if (o.state !== State.Driven) bad.add('somebody is gone and still on the list');
        if (Math.hypot(o.x - x, o.z - z) < ufo.r) continue;
        if (world.cutter.onRoad(o.x, o.z)) bad.add('on the road');
        const wall = world.solids.hit(o.x, o.z, 0.05);
        if (wall) bad.add(`in a wall: ${wall.o.arch.key}`);
        if (world.land.ground(o.x, o.z) < world.land.tide(o.x, o.z)) bad.add('in the water');
      }
    });
    expect([...bad]).toEqual([]);
    expect(said).toEqual(['sign', 'beam', 'land', 'leave']);
    expect(most).toBeGreaterThanOrEqual(3);
    expect(most).toBeLessThanOrEqual(5);
    expect(ufo.on).toBe(false);
    expect(ufo.craft).toBeNull();
    expect(ufo.show(game.hole)).toBe(0);
    expect(left(game)).toEqual([]);
  });

  test('the hole can have the craft once it stands', () => {
    const { game, said, step, come } = run(seed, r);
    const { ufo } = game;
    expect(come()).toBe(true);
    const { x, z } = ufo;
    step(COME + LIFT + 10);
    expect(ufo.phase).toBe('stay');
    const fits = r > 5;
    step(24, () => [x, z]);
    expect(said.includes('eaten')).toBe(fits);
    expect(said.includes('leave')).toBe(!fits);
    expect(ufo.on).toBe(false);
    expect(ufo.craft).toBeNull();
  });
});

test('what hangs in the beam comes back, a little crooked', { timeout: 240_000 }, () => {
  let lifted = 0;
  for (const [seed, r] of [[7, 1], [11, 1], [21, 1], [3, 1], [5, 1], [42, 1]] as const) {
    const { game, step } = run(seed, r);
    const { ufo } = game;
    if (!ufo.begin(game.hole)) continue;
    const inside = ufo as unknown as { load: { o: Obj; chunk: object; index: number } | null };
    let load: typeof inside.load = null;
    let top = 0;
    step(COME + LIFT + 3, undefined, () => {
      if (!inside.load) return;
      load ??= inside.load;
      top = Math.max(top, inside.load.o.y);
    });
    if (!load) continue;
    lifted++;
    const { o, chunk } = load as { o: Obj; chunk: object };
    expect(top).toBeGreaterThan(3);
    expect([o.state, o.chunk === chunk]).toEqual([State.Still, true]);
    expect(o.y).toBeLessThan(0.3);
    const { yaw } = load as unknown as { yaw: number };
    const turned = Math.abs(Math.sin((2 * Math.atan2(o.qy, o.qw) - yaw) / 2)) * 2;
    if (o.arch.cat !== 'animals') expect(turned).toBeGreaterThan(0.1);
    if (o.arch.cat !== 'animals') expect(turned).toBeLessThan(0.5);
  }
  expect(lifted, 'they find something to lift').toBeGreaterThan(0);
});

test('when the hole waits where they want to land they turn round, and nothing stays in the air', { timeout: 120_000 }, () => {
  const { game, said, step } = run(11, 1.5);
  const { ufo } = game;
  expect(ufo.begin(game.hole)).toBe(true);
  const { x, z } = ufo;
  step(COME + LIFT / 2);
  step(12, () => [x, z]);
  expect(said).toEqual(['sign', 'beam', 'leave']);
  expect(ufo.on).toBe(false);
  expect((ufo as unknown as { load: unknown }).load).toBeNull();
});

test('a hole for people can have the crew', { timeout: 120_000 }, () => {
  const { game, eaten, step } = run(11, 1.5);
  const { ufo } = game;
  expect(ufo.begin(game.hole)).toBe(true);
  step(COME + LIFT + 12);
  expect(ufo.phase).toBe('stay');
  expect(ufo.crew.length).toBeGreaterThan(0);
  const { o } = ufo.crew[0]!;
  expect(o.y).toBeLessThan(0.5);
  step(5, () => (o.arch.key === 'alien' && o.state !== State.Gone ? [o.x, o.z] : [game.hole.x, game.hole.z]));
  expect(eaten).toContain('alien');
  expect(eaten).not.toContain('ufo');
});

test('when the hole comes while they are out they hurry back, and leave earlier', { timeout: 120_000 }, () => {
  const { game, said, step } = run(11, 0.85);
  const { ufo } = game;
  expect(ufo.begin(game.hole)).toBe(true);
  const { x, z } = ufo;
  // Long enough for the crew to be some way off.
  step(COME + LIFT + 16);
  expect(ufo.phase).toBe('stay');
  // Beside the craft, where it is close enough to be a nuisance.
  step(0.1, () => [x + ufo.r + 1, z]);
  expect(ufo.phase).toBe('board');
  // No time at all: whoever did not make it stands there like anybody else, on the ground.
  const stranded: (readonly [State, number])[] = [];
  step(8, () => [x + ufo.r + 1, z], () => {
    if (ufo.phase === 'board') (ufo as unknown as { t: number }).t = 0;
    if (said.includes('leave') && stranded.length === 0) for (const o of left(game)) stranded.push([o.state, o.y]);
  });
  expect(stranded, 'they leave, and not all of them were quick enough').not.toHaveLength(0);
  for (const o of stranded) expect(o).toEqual([State.Still, 0]);
  step(12, () => [x + ufo.r + 1, z]);
  expect(ufo.on).toBe(false);
});

test('eaten on the last metre nothing of it stays, and people run from the hole again', { timeout: 120_000 }, () => {
  const { game, step, come } = run(21, 6);
  const { ufo, people } = game;
  expect(come()).toBe(true);
  for (let k = 0; k < 60 / DT && !(ufo.phase === 'down' && ufo.low); k++) step(DT / 2);
  expect(ufo.phase).toBe('down');
  expect(people.pad.r).toBeGreaterThan(0);
  const craft = ufo.craft!;
  game.world.destroy(craft);
  ufo.taken(craft);
  expect([ufo.on, people.pad.r, left(game).length]).toEqual([false, 0, 0]);
});

test('not while the Department has a truce, but soon after', { timeout: 120_000 }, () => {
  const { game, step } = run(7, 2);
  const { ufo, crews } = game;
  ufo.due = game.time;
  crews.air.truce = 5;
  step(8, undefined, () => void (crews.air.truce = 5));
  expect([ufo.on, ufo.due > 0]).toEqual([false, true]);
  crews.air.truce = 0;
  let there = false;
  step(70, undefined, () => void (there ||= ufo.on));
  expect(there).toBe(true);
});

test('nobody sees them appear or vanish', { timeout: 240_000 }, () => {
  for (const [seed, r] of [[7, 0.85], [21, 6], [3, 16]] as const) {
    const { game, step, come } = run(seed, r);
    const { ufo, world } = game;
    const { lens } = world;
    // A phone held upright. The camera steps back as in the game.
    const look = (): void => {
      lens.event = game.spectacle;
      lens.follow(game.hole, DT, 9 / 16);
    };
    step(3, undefined, look);
    const seen = (o: Obj): boolean => {
      const y = world.land.ground(o.x, o.z) + o.y;
      return lens.seesBox(o.x, o.z, o.x, o.z, y, y + o.arch.h * o.sy, ufo.r);
    };
    expect(come(look, true)).toBe(true);
    expect(seen(ufo.craft!), 'at first').toBe(false);
    let last = true;
    let once = false;
    let stands = false;
    step(WHOLE, undefined, () => {
      look();
      if (!ufo.craft) return;
      if (ufo.phase === 'stay') stands ||= lens.sees(ufo.x, ufo.z, 0, 0);
      last = seen(ufo.craft);
      once ||= last;
    });
    expect(once, `in between it is in the picture, city ${seed}`).toBe(true);
    expect(stands, `its place on the ground as well, city ${seed}`).toBe(true);
    expect(last, 'at the end').toBe(false);
    expect(ufo.on).toBe(false);
  }
});

test('a relaxed run has more time to look at them', { timeout: 240_000 }, () => {
  const stay = (mode: 'hungry' | 'sated'): number => {
    const { game, step } = run(11, 1.5, mode);
    expect(game.ufo.begin(game.hole)).toBe(true);
    let t = 0;
    step(WHOLE, undefined, () => void (t += game.ufo.phase === 'stay' ? DT : 0));
    return t;
  };
  expect(stay('hungry')).toBeCloseTo(STAY, 0);
  expect(stay('sated')).toBeGreaterThan(STAY + 10);
});

test('a run that is put away in the middle goes on without them, and they do not come again', { timeout: 120_000 }, () => {
  const { game, step } = run(11, 1.5);
  expect(game.ufo.begin(game.hole)).toBe(true);
  step(COME + LIFT + 10);
  expect(game.ufo.phase).toBe('stay');
  const kept = parseFrozen(JSON.parse(JSON.stringify(game.freeze(7))), 7)!;
  const again = new Game({ seed: 11, from: kept, shuffle: 1234, hooks: NO_HOOKS });
  again.prepare();
  expect([again.ufo.on, again.ufo.due]).toEqual([false, -1]);
  expect(left(again)).toEqual([]);
  // Whoever has not seen them yet still can, at the same time.
  game.ufo.due = 400;
  expect(new Game({ seed: 11, from: parseFrozen(JSON.parse(JSON.stringify(game.freeze(7))), 7)! }).ufo.due).toBe(400);
  // Runs from before do not know them.
  const old = JSON.parse(JSON.stringify(game.freeze(7))) as Record<string, unknown>;
  delete old['ufo'];
  old['time'] = 5000;
  expect(new Game({ seed: 11, from: parseFrozen(old, 7)! }).ufo.due).toBe(-1);
  expect(parseFrozen({ ...old, ufo: 'soon' }, 7)).toBeNull();
});
