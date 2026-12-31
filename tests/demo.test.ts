/** Who has never steered is shown how, and the show gives way to the player. */
import { describe, expect, test } from 'vitest';
import { Demo, lasts, momentOf } from '../src/demo';
import { Game } from '../src/sim/game';
import { CH } from '../src/sim/terrain';
import type { Hand } from '../src/ui/steps';

const HANDS: readonly Hand[] = ['touch', 'mouse', 'keys', 'pad'];
const DT = 1 / 60;

describe.each(HANDS)('with %s', (by) => {
  test('one showing goes in every direction, and ends where it began', () => {
    let x = 0;
    let z = 0;
    const far = { left: 0, right: 0, up: 0, down: 0 };
    for (let t = 0; t < lasts(by, false); t += DT) {
      const m = momentOf(by, t, false);
      expect(Math.hypot(m.x, m.z)).toBeLessThanOrEqual(1.001);
      if (!m.down) expect([m.x, m.z]).toEqual([0, 0]);
      x += m.x * DT;
      z += m.z * DT;
      far.left = Math.min(far.left, m.x);
      far.right = Math.max(far.right, m.x);
      far.up = Math.min(far.up, m.z);
      far.down = Math.max(far.down, m.z);
    }
    for (const d of Object.values(far)) expect(Math.abs(d)).toBeGreaterThan(0.9);
    // Whoever only watches is not carried away.
    expect(Math.hypot(x, z)).toBeLessThan(0.35);
  });

  test('with less movement there are still pictures, one after the other', () => {
    const seen = new Set<string>();
    for (let t = 0; t < lasts(by, true); t += DT) {
      const m = momentOf(by, t, true);
      seen.add(`${m.key} ${m.x} ${m.z} ${m.here}`);
    }
    expect(seen.size).toBe(5);
  });

  test('stops for the player at once, and comes back after a while', () => {
    const d = new Demo();
    for (let t = 0; t < 2; t += DT) d.update(DT, true, false, by, false);
    expect(d.steers).toBe(true);
    expect(d.update(DT, true, true, by, false)).toBe(false);
    expect(d.steers).toBe(false);
    // Drawn keys go down with those of the player. Everything else is out of the way.
    expect(d.now === null).toBe(by !== 'keys');
    for (let t = 0; t < 2; t += DT) expect(d.update(DT, true, false, by, false)).toBe(false);
    for (let t = 0; t < 1.5; t += DT) d.update(DT, true, false, by, false);
    expect(d.steers).toBe(true);
    d.update(DT, false, false, by, false);
    expect(d.now).toBeNull();
    expect(d.steers).toBe(false);
  });
});

test.each(['keys', 'mouse'] as const)('at a desk the keys come first and the mouse now and then, also with the %s in hand', (hand) => {
  const d = new Demo();
  const seen: Hand[] = [];
  for (let t = 0; t < 40; t += DT) {
    d.update(DT, true, false, hand, false);
    if (d.by !== seen.at(-1)) seen.push(d.by);
  }
  expect(seen.slice(0, 4)).toEqual(['keys', 'mouse', 'keys', 'mouse']);
});

test('nothing moves the hole with less movement', () => {
  const d = new Demo();
  for (let t = 0; t < 8; t += DT) expect(d.update(DT, true, false, 'touch', true)).toBe(false);
  expect(d.now).not.toBeNull();
});

test('the stick rests at each side in turn, and goes round once', () => {
  const rests: string[] = [];
  let [lx, lz, still] = [0, 0, 0];
  for (let t = 0; t < lasts('touch', false); t += DT) {
    const { x, z, down } = momentOf('touch', t, false);
    still = down && Math.hypot(x, z) > 0.9 && x === lx && z === lz ? still + DT : 0;
    if (still > 0.4 && rests.at(-1) !== `${x} ${z}`) rests.push(`${x} ${z}`);
    [lx, lz] = [x, z];
  }
  expect(rests).toEqual(['0 -1', '1 0', '0 1', '-1 0']);
});

test('nothing falls in while somebody else shows how to steer', () => {
  const game = new Game({ seed: 7, density: 0 });
  game.prepare();
  const { hole, world } = game;
  const near = world.chunkAt(hole.x, hole.z)!;
  const snack = near.objs.find((o) => o && o.arch.cat === 'street' && o.need < hole.r * 0.8 && o.y < 0.5)!;
  expect(Math.abs(snack.x - hole.x)).toBeLessThan(CH);
  Object.assign(hole, { x: snack.x, z: snack.z });
  const eaten = (): number => Object.values(game.counts).reduce((a, n) => a + n, 0);
  game.fasting = true;
  for (let t = 0; t < 2; t += 0.05) game.update(0.05, 0, 0);
  expect([eaten(), game.score]).toEqual([0, 0]);
  // Nor does watching cost anything.
  expect([game.hunger, game.known, game.attention]).toEqual([100, 0, 0]);
  game.fasting = false;
  for (let t = 0; t < 2; t += 0.05) game.update(0.05, 0, 0);
  expect(eaten()).toBeGreaterThan(0);
  expect(game.known).toBe(0);
  game.update(0.05, 1, 0);
  expect(game.known).toBeGreaterThan(0);
});
