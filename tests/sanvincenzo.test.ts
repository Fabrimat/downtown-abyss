import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAINTED } from '../src/cities/paints';
import { Game } from '../src/sim/game';
import { FLOORS } from '../src/sim/plan/floors';
import { RealPlan } from '../src/sim/plan/real';
import { terraces, type Part } from '../src/sim/plan/terraces';
import { messina as map, parts } from './cities';

const read = <T>(file: string): T => JSON.parse(readFileSync(`src/cities/${file}`, 'utf8')) as T;

/** Metres of the game: the paved oval of Piazza San Vincenzo and the middle of it. */
const [X, Z] = [98, -1011];

describe('Piazza San Vincenzo', () => {
  const marks = read<{ landmarks: [string, number, number][] }>('messina.json').landmarks.filter(([, x, z]) => Math.abs(x - X) < 32 && Math.abs(z - Z) < 24);
  const trees = marks.filter(([key]) => key === 'clipfig');

  it('has its belt of clipped figs, with the paving free inside', () => {
    expect(trees.length).toBeGreaterThanOrEqual(30);
    // No trunk stands in the paved oval.
    expect(trees.filter(([, x, z]) => x > 86 && x < 112 && z > -1020 && z < -1006)).toEqual([]);
  });

  it('is open towards the south east, between trees that stand apart', () => {
    const end = trees.filter(([, x]) => x > 115).sort((a, b) => a[2] - b[2]);
    expect(end.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < end.length; k++) expect(end[k]![2] - end[k - 1]![2]).toBeGreaterThan(7);
  });

  it('has benches and a small playground on a red floor', () => {
    expect(marks.filter(([key]) => key === 'bench').length).toBeGreaterThanOrEqual(4);
    expect(marks.map(([key]) => key)).toEqual(expect.arrayContaining(['playtower', 'swing']));
    const blocks = [0, 1, 2, 3, 4, 5].flatMap((k) => read<{ blocks: { floors?: number[][] }[] }>(`messina_${k}.json`).blocks);
    const red = blocks.flatMap((b) => b.floors ?? []).filter((f) => FLOORS[f[0]!] === 'rubber');
    expect(red).toHaveLength(1);
  });

  it('gives a house the colour and the roof that the map chose', () => {
    const rose = PAINTED.find((p) => p.name === 'rose')!;
    const cream = PAINTED.find((p) => p.name === 'cream')!;
    const part = (x: number, more: Partial<Part>): Part => ({ x, z: 0, yaw: 0, w: 10, d: 10, high: 13, tint: 0, ...more });
    const run = terraces([part(0, { paint: rose.colour, modern: true }), part(40, { paint: cream.colour, tiles: true })], () => null);
    let step = run.next();
    while (!step.done) step = run.next();
    const [west, north] = step.value;
    expect(west!.key).toBe('condominio');
    expect(west!.colour & 0xfffff0).toBe(rose.colour & 0xfffff0);
    expect(north!.key).toBe('casa');
    expect(north!.colour & 0xfffff0).toBe(cream.colour & 0xfffff0);
  });

  it('has parked cars round it that the traffic passes', { timeout: 120_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(map, 7, false, parts()), near: [X, Z] });
    // The hole is far enough to disturb nothing.
    Object.assign(game.hole, { x: X - 60, z: Z - 60 });
    // The blocks are filled a little at a time.
    for (let k = 0; k < 60; k++) game.update(1 / 30, 0, 0);
    const near = (o: { x: number; z: number }): boolean => Math.abs(o.x - X) < 36 && Math.abs(o.z - Z) < 30;
    const driven = new Set(game.traffic.cars.map((c) => c.obj));
    const parked = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o) => o !== null && o.arch.key === 'car' && near(o) && !driven.has(o));
    const before = parked.map((o) => [o!, o!.x, o!.z] as const);
    expect(before.length).toBeGreaterThanOrEqual(15);
    let past = 0;
    for (let k = 0; k < 90 * 30; k++) {
      game.update(1 / 30, 0, 0);
      if (k % 15 === 0) past += game.traffic.cars.filter((c) => c.active && near(c.obj)).length;
    }
    for (const [o, x, z] of before) expect(Math.hypot(o.x - x, o.z - z)).toBeLessThan(0.3);
    expect(past).toBeGreaterThan(20);
  });
});
