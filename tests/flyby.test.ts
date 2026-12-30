/** What crosses the picture in April and in July has to be in the picture, above the roofs and never right in front of the camera. */
import { describe, expect, test } from 'vitest';
import type { Feast } from '../src/sim/calendar';
import { Game, NO_HOOKS } from '../src/sim/game';
import { EVERY, Flyby } from '../src/render/flyby';

const FIRST = 7;
const STEP = 0.1;

interface Seen {
  /** Seconds in the picture, of all turns together, and how many turns had one. */
  inside: number;
  turns: number;
  nearest: number;
  lowest: number;
  /** How much of the picture is free between it and the hole, in parts of half its height. */
  gap: number;
}

function watch(seed: number, feast: Feast, mass: number, aspect: number, turns: number): Seen {
  const game = new Game({ seed, feast, mass, cards: false, shuffle: 0, hooks: NO_HOOKS });
  game.prepare();
  const { lens } = game;
  const flyby = new Flyby();
  const seen: Seen = { inside: 0, turns: 0, nearest: Infinity, lowest: Infinity, gap: Infinity };
  const ground = (x: number, z: number): number => game.world.land.surface(x, z);
  lens.follow(game.hole, 0, aspect);
  const tan = Math.tan((lens.fov * Math.PI) / 360);
  const project = (x: number, y: number, z: number): [east: number, up: number, depth: number] => {
    const [dx, dy, dz] = [x - lens.x, y - lens.y, z - lens.z];
    const depth = -dy * Math.sin(lens.pitch) - dz * Math.cos(lens.pitch);
    return [dx / (depth * tan), (dy * Math.cos(lens.pitch) - dz * Math.sin(lens.pitch)) / (depth * tan), depth];
  };
  const { x: hx, z: hz, r } = game.hole;
  const hole = project(hx, ground(hx, hz), hz);
  for (let n = 0; n < turns; n++) {
    let there = false;
    for (let t = 0; t < 14; t += STEP) {
      Object.assign(game, { time: FIRST + n * EVERY[feast as keyof typeof EVERY] + t });
      flyby.update(game, aspect, 0, 0, false, 1, ground, () => undefined);
      if (!flyby.on) continue;
      const [east, up, depth] = project(flyby.x, flyby.y, flyby.z);
      seen.gap = Math.min(seen.gap, Math.hypot(east - hole[0], up - hole[1]) - flyby.r / (depth * tan) - r / (hole[2] * tan));
      seen.nearest = Math.min(seen.nearest, depth / lens.dist);
      seen.lowest = Math.min(seen.lowest, flyby.y - ground(flyby.x, flyby.z));
      if (Math.abs(east) > aspect || Math.abs(up) > 1) continue;
      seen.inside += STEP;
      there = true;
    }
    if (there) seen.turns++;
  }
  return seen;
}

describe.each(['visits', 'launches'] as const)('%s', (feast) => {
  test.each([
    [7, 6, 1.57],
    [7, 6, 0.46],
    [11, 900, 1.57],
    [11, 900, 0.46],
  ])('city %i, a mass of %i, a picture of %f', (seed, mass, aspect) => {
    const turns = 6;
    const { inside, turns: seen, nearest, lowest, gap } = watch(seed, feast, mass, aspect, turns);
    expect(seen).toBeGreaterThan(turns / 2);
    // Long enough to look at.
    expect(inside / seen).toBeGreaterThan(3);
    expect(nearest).toBeGreaterThan(0.2);
    expect(lowest).toBeGreaterThan(0);
    // Nobody loses the hole behind it.
    expect(gap).toBeGreaterThan(0);
  });
});

test('nothing flies in the Long Night, nor without an event', () => {
  for (const feast of ['night', null] as const) {
    const game = new Game({ seed: 7, feast, cards: false, shuffle: 0, hooks: NO_HOOKS });
    game.lens.follow(game.hole, 0, 1.5);
    const flyby = new Flyby();
    for (let t = 0; t < 130; t += 1) {
      Object.assign(game, { time: t });
      flyby.update(game, 1.5, 0, 0, false, 1, () => 0, () => undefined);
      expect(flyby.on).toBe(false);
    }
  }
});
