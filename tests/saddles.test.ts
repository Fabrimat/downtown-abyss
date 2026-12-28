/**
 * Those who sit on two wheels: they are people of their own, they stay on the saddle while it drives, and
 * nobody is left in the air when it does not.
 */
import { describe, expect, test } from 'vitest';
import { BODY, BONE, CLIPS, PERCH, rotate, type Vec } from '../src/render/gait';
import { Act } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { saddled } from '../src/sim/saddles';
import type { Car } from '../src/sim/traffic';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;

function start(seed: number): Game {
  const game = new Game({ seed, mass: massFor(0.85), mode: 'sated' });
  game.range = 120;
  game.prepare();
  return game;
}

function step(game: Game): void {
  game.hunger = 90;
  game.attention = 0;
  game.mass = massFor(0.85);
  game.update(DT, 0, 0);
  if (game.choice) game.decline();
}

const on = (game: Game, c: Car): Obj[] => game.traffic.saddles.riders.filter((p) => p.carrier === c.obj);

/** Runs until somebody on two wheels drives on an open road, not close to the hole. */
function until(game: Game, seats: number): Car {
  for (let k = 0; k < 30 * 240; k++) {
    step(game);
    const c = game.traffic.cars.find((o) => o.active && saddled(o.obj.arch.key) && o.v > 4 && o.turn < 0 && Math.hypot(o.obj.x - game.hole.x, o.obj.z - game.hole.z) > 15 && on(game, o).length === seats);
    if (c) return c;
  }
  throw new Error('nobody came past');
}

/** Every rider has a saddle under them, and every vehicle a driver. */
function sound(game: Game): void {
  const { saddles, cars } = game.traffic;
  const driven = new Set([...cars, ...game.cycles.list].filter((c) => c.active && saddled(c.obj.arch.key)).map((c) => c.obj));
  for (const p of saddles.riders) {
    expect(p.state).toBe(State.Driven);
    expect(driven.has(p.carrier!)).toBe(true);
    expect(Math.hypot(p.x - p.carrier!.x, p.z - p.carrier!.z)).toBeCloseTo(Math.abs(p.offset), 5);
  }
  for (const o of driven) expect(saddles.driven(o)).toBe(true);
}

const walks = (game: Game, p: Obj): boolean => game.people.list.some((w) => w.active && w.obj === p);

describe('on two wheels', () => {
  test('riders stay on the saddle, and come and go with it', () => {
    const game = start(3);
    let most = 0;
    for (let k = 0; k < 30 * 60; k++) {
      step(game);
      if (k % 10) continue;
      sound(game);
      most = Math.max(most, game.traffic.saddles.riders.length);
    }
    expect(most).toBeGreaterThan(1);
  });

  test('without its driver a vehicle falls over, and a passenger gets off', () => {
    const game = start(4);
    const c = until(game, 2);
    const [driver, behind] = on(game, c) as [Obj, Obj];
    const { obj } = c;
    game.traffic.saddles.leave(driver);
    game.world.destroy(driver);
    game.traffic.unmanned(obj);
    expect(c.active).toBe(false);
    expect(game.traffic.saddles.riders).not.toContain(behind);
    expect(walks(game, behind)).toBe(true);
    expect(behind.act).toBe(Act.Fly);
    // It lies somewhere, or it is on its way there.
    expect(obj.state).not.toBe(State.Driven);
    sound(game);
  });

  test('without its passenger it drives on', () => {
    const game = start(4);
    const c = until(game, 2);
    const behind = on(game, c)[1]!;
    game.traffic.saddles.leave(behind);
    game.world.destroy(behind);
    step(game);
    expect(c.active).toBe(true);
    sound(game);
  });

  test('nobody hangs in the air when the vehicle is taken away', () => {
    const game = start(5);
    const c = until(game, 1);
    const [rider] = on(game, c) as [Obj];
    game.traffic.release(c);
    game.world.destroy(c.obj);
    expect(rider.carrier).toBeNull();
    expect(walks(game, rider)).toBe(true);
    for (let k = 0; k < 60; k++) step(game);
    sound(game);
  });
});

describe('how they sit', () => {
  test.each(Object.keys(PERCH) as (keyof typeof PERCH)[])('hands and feet of %s are where they belong', (key) => {
    const s = PERCH[key];
    const clip = CLIPS[key];
    const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let k = 0; k <= 8; k++) {
      const b = clip.at(k / 8);
      const end = (bone: number, length: number): Vec => plus(rotate(b[bone]!.q, [0, -length, 0]), b[bone]!.p);
      const chest = b[BONE.chest]!;
      expect(apart(plus(rotate(chest.q, end(BONE.foreL, BODY.fore)), chest.p), s.grip)).toBeLessThan(0.05);
      // Pedals go round, so a foot is somewhere on that circle.
      expect(apart(end(BONE.shinR, BODY.shin), [-s.foot[0], s.foot[1], s.foot[2]])).toBeLessThan(key === 'pedal' || key === 'race' ? 0.24 : 0.04);
    }
  });
});
