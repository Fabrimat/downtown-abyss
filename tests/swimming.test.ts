/** Whoever ends up in the water swims, gets out again, and counts like anybody else when the hole is faster. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { AID, Act, DEEP, HOLD } from '../src/sim/folk';
import { NO_HOOKS, type Game } from '../src/sim/game';
import type { Walker } from '../src/sim/people';
import { WATER } from '../src/sim/terrain';
import { yearOf } from '../src/sim/seasons';
import { State } from '../src/sim/world';
import { DT, clear, empty, live, massFor, walker, waters } from './places';

const wet = (g: Game, x: number, z: number): boolean => g.world.land.ground(x, z) < WATER && !g.world.land.deck(x, z);
const height = (w: Walker, g: Game): number => g.world.land.surface(w.obj.x, w.obj.z) + w.obj.y;

/** A game beside the first water of this kind, and a place in the water some metres from its edge. */
function bay(seed: number, kind: 'coast' | 'lake' | 'river' | 'port', out: number, season?: 'winter'): { game: Game; x: number; z: number } | null {
  const at = waters(seed)[kind];
  if (!at) return null;
  const game = empty({ seed, x: at[0], z: at[1] });
  if (season) game.setYear(yearOf(season));
  const { land } = game.world;
  for (let r = 0; r < 260; r += 3) {
    for (let k = 0; k < 24; k++) {
      const [x, z] = [at[0] + Math.cos(k * 0.2618) * r, at[1] + Math.sin(k * 0.2618) * r];
      if (land.ground(x, z) > WATER - 1.5) continue;
      const near = (d: number): boolean => Array.from({ length: 16 }, (_, j) => j * 0.3927).some((a) => !wet(game, x + Math.cos(a) * d, z + Math.sin(a) * d));
      if (!near(out) || near(out * 0.6)) continue;
      // Everything around the place is there, and the hole is too far away to matter.
      [game.hole.x, game.hole.z] = [x, z];
      game.prepare();
      clear(game);
      game.hole.x += 150;
      return { game, x, z };
    }
  }
  return null;
}

describe('out of the water', () => {
  test.each([1, 2, 3, 5, 7])('city %i: everybody swims to the shore and climbs out, without a jump', { timeout: 120_000 }, (seed) => {
    let came = 0;
    for (const kind of ['coast', 'lake', 'river', 'port'] as const) {
      const b = bay(seed, kind, 9);
      if (!b) continue;
      const { game, x, z } = b;
      const w = walker(game, x, z);
      expect(w.obj.state, kind).toBe(State.Driven);
      let [px, pz, py] = [w.obj.x, w.obj.z, height(w, game)];
      let low = 0;
      let on = 0;
      live(game, 70, (t) => {
        const { x: ox, z: oz } = w.obj;
        const y = height(w, game);
        expect(Math.hypot(ox - px, oz - pz), `${kind} ${w.mode}`).toBeLessThan(0.12);
        expect(Math.abs(y - py), `${kind} ${w.mode} at ${t.toFixed(2)}`).toBeLessThan(0.12);
        [px, pz, py] = [ox, oz, y];
        low = Math.min(low, w.obj.y);
        if (w.mode === 'swim' && t > 1 && WATER - game.world.land.ground(ox, oz) > 1.4) {
          expect(w.obj.act).toBe(Act.Swim);
          expect(w.obj.y).toBeLessThan(0.3 - DEEP);
        }
        if (w.mode !== 'walk') return false;
        expect(wet(game, ox, oz), kind).toBe(false);
        return (on += DT) > 3;
      }, ['people']);
      expect(low, kind).toBeLessThan(-1);
      expect(on, `${kind}: ${w.mode} at ${w.obj.x.toFixed(1)}, ${w.obj.z.toFixed(1)}`).toBeGreaterThan(3);
      expect(w.obj.y).toBeGreaterThanOrEqual(0);
      came++;
    }
    expect(came).toBeGreaterThan(1);
  });
});

test('with the hole behind and the water in front people jump, and swim away from it', () => {
  let jumped = 0;
  for (const seed of [1, 2, 3, 5]) {
    const b = bay(seed, 'port', 3);
    if (!b) continue;
    const { game, x, z } = b;
    // The closest land, and the hole on it, coming closer.
    let [lx, lz, near] = [x, z, Infinity];
    for (let k = 0; k < 64; k++) for (let d = 1; d < 6; d += 0.5) {
      const [px, pz] = [x + Math.cos(k * 0.0982) * d, z + Math.sin(k * 0.0982) * d];
      if (d < near && !wet(game, px, pz) && !game.world.solids.hit(px, pz, 0.6)) [lx, lz, near] = [px, pz, d];
    }
    const [ux, uz] = [(lx - x) / near, (lz - z) / near];
    const w = walker(game, lx + ux, lz + uz);
    w.obj.held = HOLD.bag;
    let gap = 7;
    let least = Infinity;
    let sea = false;
    const env = { x: 0, z: 0, r: 6, time: 0, range: 200, tick: 0, railClosed: () => false };
    game.people.target = 0;
    for (let t = 0; t < 12 && !sea; t += DT) {
      gap = Math.max(1.5, gap - DT * 7);
      env.x = lx + ux * (gap + 6);
      env.z = lz + uz * (gap + 6);
      env.time = t;
      game.people.update(DT, env);
      sea = w.mode === 'swim';
    }
    if (!sea) continue;
    jumped++;
    expect(w.obj.held).toBe(0);
    const from = Math.hypot(w.obj.x - env.x, w.obj.z - env.z);
    for (let t = 0; t < 3; t += DT) {
      game.people.update(DT, env);
      least = Math.min(least, Math.hypot(w.obj.x - env.x, w.obj.z - env.z));
    }
    expect(least).toBeGreaterThan(from - 0.8);
  }
  expect(jumped).toBeGreaterThan(0);
});

test('a dog comes along, a stick and a pram do not', () => {
  const b = bay(1, 'port', 9)!;
  const swims = (aid: number): number => {
    const o = b.game.world.spawn(ARCH.person, b.x, b.z, 0, 1, 1, 1, 0, State.Driven);
    o.state = State.Still;
    o.aid = aid;
    // Far from every shore, so that nobody is thrown back onto it.
    const w = b.game.people.startle(o)!;
    if (w.mode !== 'swim') return -1;
    return o.aid;
  };
  expect(swims(AID.dog)).toBe(AID.dog);
  expect(swims(AID.stick)).toBe(AID.none);
  expect([AID.none, -1]).toContain(swims(AID.pram));
});

test('on the ice of a lake nobody swims, and the sea stays open', { timeout: 180_000 }, () => {
  for (const [kind, ice] of [['lake', true], ['coast', false]] as const) {
    const b = [1, 2, 3, 5, 7].map((s) => bay(s, kind, 9, 'winter')).find(Boolean)!;
    expect(b, kind).toBeTruthy();
    expect(b.game.world.frozen(b.x, b.z), kind).toBe(ice);
    const w = walker(b.game, b.x, b.z);
    let swam = false;
    live(b.game, 2, () => void (swam ||= w.mode === 'swim'), ['people']);
    expect(swam, kind).toBe(!ice);
  }
});

test('whoever lies on the ice when it melts swims', { timeout: 120_000 }, () => {
  const { game, x, z } = [1, 2, 3, 5, 7].map((s) => bay(s, 'lake', 9, 'winter')).find(Boolean)!;
  const w = walker(game, x, z);
  Object.assign(w, { mode: 'down', timer: 45 });
  Object.assign(w.obj, { act: Act.Flat, lean: 1 });
  live(game, 1, undefined, ['people']);
  expect(w.mode).toBe('down');
  game.setYear(yearOf('summer'));
  live(game, 0.5, undefined, ['people']);
  expect([w.mode, w.obj.act, w.obj.lean]).toEqual(['swim', Act.Swim, 0]);
});

test('the hole takes swimmers, and they count', () => {
  const b = bay(1, 'port', 12)!;
  const { game } = b;
  clear(game);
  game.mass = massFor(4);
  game.hole.r = 4;
  game.density = 0;
  const w = walker(game, b.x, b.z);
  live(game, 1.5, undefined, ['people']);
  expect(w.mode).toBe('swim');
  const { obj } = w;
  let gone = 0;
  game.hooks = { ...NO_HOOKS, swallowed: (o, _p, _m, _r, n) => void (o === obj && (gone += n)) };
  [game.hole.x, game.hole.z] = [w.obj.x + 1, w.obj.z];
  for (let k = 0; k < 180; k++) {
    game.choice = null;
    game.update(DT, 0, 0);
  }
  expect(gone).toBe(1);
});
