/** How the hole blinks: quick down, slower up, sometimes twice, and never in the middle of something. */
import { expect, test } from 'vitest';
import { Blink, Eyes, Face, type Mood } from '../src/render/eyes';
import { Friends } from '../src/render/friends';
import { LOOKS } from '../src/looks';
import { Gaps } from '../src/sim/gaps';

const STEP = 1 / 120;

/** Every closing, as the values of its frames. */
function watch(b: Blink, seconds: number, busy = false): { from: number; frames: number[] }[] {
  const out: { from: number; frames: number[] }[] = [];
  let before = 0;
  for (let t = 0; t < seconds; t += STEP) {
    b.update(STEP, busy);
    if (b.shut > 0 && before === 0) out.push({ from: t, frames: [] });
    if (b.shut > 0) out.at(-1)!.frames.push(b.shut);
    before = b.shut;
  }
  return out;
}

test('goes down quickly, closes fully, and comes up a little slower without a jump', () => {
  const seen = watch(new Blink(() => 0.5), 30);
  expect(seen.length).toBeGreaterThan(5);
  for (const { frames } of seen) {
    const first = frames.findIndex((s) => s === 1);
    const last = frames.lastIndexOf(1);
    expect(first).toBeGreaterThan(3);
    expect(frames.length - last).toBeGreaterThan(first * 1.5);
    expect(frames.length * STEP).toBeLessThan(0.4);
    for (const [k, s] of [...frames, 0].entries()) expect(Math.abs(s - (frames[k - 1] ?? 0))).toBeLessThan(0.25);
  }
});

test('closes twice now and then, never three times', () => {
  const always = watch(new Blink(() => 0.1), 30);
  const gaps = always.slice(1).map((s, k) => s.from - always[k]!.from);
  gaps.forEach((g, k) => expect(g < 0.6).toBe(k % 2 === 0));
  const never = watch(new Blink(() => 0.5), 30);
  expect(never.slice(1).every((s, k) => s.from - never[k]!.from > 1.5)).toBe(true);
});

test('closes rarely and never twice with reduced motion', () => {
  const usual = watch(new Blink(() => 0.1), 60);
  const b = new Blink(() => 0.1);
  b.calm = true;
  const calm = watch(b, 60);
  expect(calm.length).toBeGreaterThan(3);
  expect(calm.length).toBeLessThan(usual.length / 3);
  expect(calm.slice(1).every((s, k) => s.from - calm[k]!.from > 4)).toBe(true);
});

test('waits while something is going on, and still closes at a low frame rate', () => {
  const b = new Blink(() => 0.5);
  expect(watch(b, 20, true)).toEqual([]);
  expect(watch(b, 1).length).toBe(1);
  const slow = new Blink(() => 0.5);
  let most = 0;
  for (let t = 0; t < 10; t += 1 / 20) {
    slow.update(1 / 20, false);
    most = Math.max(most, slow.shut);
  }
  expect(most).toBe(1);
});

test('opens at once when something happens in the middle of a blink', () => {
  const b = new Blink(() => 0.5);
  while (b.shut < 1) b.update(STEP, false);
  for (let t = 0; t < 0.08; t += STEP) b.update(STEP, true);
  expect(b.shut).toBe(0);
  expect(watch(b, 5, true)).toEqual([]);
});

test('a friend has the same eyes as we have, in the same place, and looks where that hole goes', () => {
  const [own, friends, gaps] = [new Face(), new Friends(), new Gaps()];
  own.eyes.setLook(LOOKS[1]!);
  const g = gaps.open('friend', 110, 220, 2)!;
  gaps.open('pup', 0, 0, 1);
  Object.assign(g, { r: 2, vx: 6, vz: -3, look: 1 });
  let shut = 0;
  for (let t = 0; t < 20; t += STEP) {
    own.update(STEP, t, { r: 2, vx: 6, vz: -3 }, -1.1);
    friends.update(STEP, t, gaps.list, { surface: () => 7 }, -1.1, 100, 200, false);
    shut = Math.max(shut, (friends.group.children[0]!.children[0] as Eyes).material.uniforms['uShut']!.value as number);
  }
  expect(friends.group.children.length).toBe(1);
  const at = friends.group.children[0]!;
  const eyes = at.children[0] as Eyes;
  expect(at.position.toArray()).toEqual([10, 7, 20]);
  expect(eyes.position.toArray()).toEqual(own.eyes.position.toArray());
  expect(eyes.scale.toArray()).toEqual(own.eyes.scale.toArray());
  expect(eyes.rotation.x).toBe(own.eyes.rotation.x);
  expect(eyes.position.x).toBeGreaterThan(0);
  for (const name of ['uLook', 'uWhite', 'uPupil']) expect(eyes.material.uniforms[name]!.value).toEqual(own.eyes.material.uniforms[name]!.value);
  expect(shut).toBe(1);
  g.active = false;
  friends.update(STEP, 21, gaps.list, { surface: () => 7 }, -1.1, 100, 200, false);
  expect(friends.group.children.length).toBe(0);
});

/** The lowest and the highest position of the lids in some seconds, once they have settled. */
function lids(mood: Partial<Mood>): [number, number] {
  const eyes = new Eyes();
  const all: Mood = { hungry: false, hurt: false, busy: false, gape: 0, x: 0, z: 0, ...mood };
  let lo = 1;
  let hi = 0;
  for (let t = 0; t < 22; t += STEP) {
    eyes.update(STEP, all);
    const shut = eyes.material.uniforms['uShut']!.value as number;
    if (t < 1.5) continue;
    lo = Math.min(lo, shut);
    hi = Math.max(hi, shut);
  }
  return [lo, hi];
}

test('closes all the way from any mood, and hardly moves when hurt, busy or after a gulp', () => {
  expect(lids({})).toEqual([0, 1]);
  const [low, high] = lids({ hungry: true });
  expect(low).toBeCloseTo(0.36, 2);
  expect(high).toBe(1);
  const [a, b] = lids({ hurt: true });
  expect(a).toBeCloseTo(0.78, 2);
  expect(b).toBeCloseTo(0.78, 2);
  expect(lids({ busy: true })).toEqual([0, 0]);
  expect(lids({ gape: 0.5 })).toEqual([0, 0]);
});
