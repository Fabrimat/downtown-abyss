/** No part of a lid of the Department goes under what it is above or lies on. Down the hole is another matter. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { DEPARTMENT } from '../src/sim/department';
import { Game, NO_HOOKS } from '../src/sim/game';
import { loadBase } from '../src/sim/lid';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import { State, type Obj } from '../src/sim/world';

const DT = 1 / 60;
const massFor = (r: number): number => GROWTH_BASE * ((r / START_RADIUS) ** (1 / GROWTH_POWER) - 1);

/** The lowest point of the lid that is not over the hole. */
function lowest(o: Obj, h: { x: number; z: number; r: number }): number {
  const { qx, qy, qz, qw } = o;
  let low = 0;
  for (const share of [1, 0.66, 0.33]) {
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const lx = Math.cos(a) * o.sx * share;
      const lz = Math.sin(a) * o.sx * share;
      const x = o.x + (1 - 2 * (qy * qy + qz * qz)) * lx + 2 * (qx * qz + qw * qy) * lz;
      const y = o.y + 2 * (qx * qy + qw * qz) * lx + 2 * (qy * qz - qw * qx) * lz;
      const z = o.z + 2 * (qx * qz - qw * qy) * lx + (1 - 2 * (qx * qx + qy * qy)) * lz;
      if (Math.hypot(x - h.x, z - h.z) > h.r + 0.01) low = Math.min(low, y);
    }
  }
  return low;
}

/** A lid of the size that the helicopter drops, lying `off` metres from the middle of the hole. */
function laid(r: number, off: (hole: number, lid: number) => number) {
  let eaten = false;
  const game = new Game({ seed: 5, mass: massFor(r), mode: 'sated', hooks: { ...NO_HOOKS } });
  game.prepare();
  const h = game.hole;
  const s = h.r * 0.85;
  const o = game.world.spawn(ARCH.lid, h.x + off(h.r, s), h.z, 0.7, s, 1 + s * 0.4, s, DEPARTMENT.lid, State.Still);
  o.need = s * 0.8;
  game.world.abandon(o);
  const serial = o.serial;
  /** Plays on and returns how deep the lid got. */
  const play = (seconds: number, steer: () => [number, number] = () => [0, 0]): number => {
    let low = 0;
    for (let t = 0; t < seconds; t += DT) {
      game.mass = massFor(r);
      const [x, z] = steer();
      game.update(DT, x, z);
      if (game.choice) game.choose(game.choice[0]!);
      if (o.serial !== serial || o.state === State.Gone) {
        eaten = true;
        break;
      }
      low = Math.min(low, lowest(o, game.hole));
    }
    return low;
  };
  return { game, o, play, eaten: () => eaten };
}

/** How far up the lid still points: 1 is flat. */
const flat = (o: Obj): number => 1 - 2 * (o.qx * o.qx + o.qz * o.qz);

describe('a lid in the street', () => {
  for (const r of [0.9, 6, 20]) {
    const misses: [string, (hole: number, lid: number) => number][] = [
      ['with its middle right beside the hole', (h) => h * 1.1],
      ['well over the rim', (h, l) => (h + l) * 0.8],
      ['just touching it', (h, l) => h + l],
    ];
    for (const [where, off] of misses) {
      test(`of a hole of ${r} m, ${where}, stays on top and lies flat`, () => {
        const { o, play, eaten } = laid(r, off);
        expect(play(4)).toBeGreaterThan(-0.05);
        if (!eaten()) expect(flat(o)).toBeGreaterThan(0.99);
      });
    }

    test(`stays on top while a hole of ${r} m passes by and leaves`, () => {
      const { play } = laid(r, (h, l) => (h + l) * 1.1);
      expect(play(3, () => [1, 0.35])).toBeGreaterThan(-0.05);
      expect(play(3, () => [-1, 0])).toBeGreaterThan(-0.05);
    });

    test(`goes down a hole of ${r} m that comes for it`, () => {
      const { game, o, play, eaten } = laid(r, (h, l) => (h + l) * 1.1);
      const low = play(8, () => {
        const dx = o.x - game.hole.x;
        const dz = o.z - game.hole.z;
        const n = Math.hypot(dx, dz) || 1;
        return n < 0.2 ? [0, 0] : [dx / n, dz / n];
      });
      expect(eaten()).toBe(true);
      expect(low).toBeGreaterThan(-0.05);
    });
  }
});

describe('a load on the cable', () => {
  const grounds: [string, (x: number, z: number) => number][] = [
    ['level ground', () => 0],
    ['a hill', (x, z) => 12 + x * 0.3 - z * 0.2],
    ['a crest', (x) => 12 - Math.abs(x) * 0.25],
  ];
  for (const [name, surface] of grounds) {
    for (const radius of [0.7, 5, 17]) {
      test(`of ${radius} m stays above ${name}, however it is turned`, () => {
        for (const hy of [0, 0.2, 2, 40]) {
          for (const [tx, tz] of [[0, 0], [0.12, 0], [-0.12, 0.12], [0, -0.12]] as const) {
            // Up, turned about x and then z, as the scene does it.
            const up = [-Math.sin(tz), Math.cos(tx) * Math.cos(tz), Math.sin(tx) * Math.cos(tz)] as const;
            const base = loadBase(surface, 0, 0, hy, radius, ...up);
            for (let k = 0; k < 24; k++) {
              const a = (k / 24) * Math.PI * 2;
              const x = Math.cos(a) * radius;
              const z = Math.sin(a) * radius;
              expect(base - (up[0] * x + up[2] * z) / up[1]).toBeGreaterThanOrEqual(surface(x, z) - 1e-6);
            }
            expect(base).toBeGreaterThanOrEqual(surface(0, 0) + hy);
          }
        }
      });
    }
  }
});

describe('what a lid comes down on', () => {
  test('is pressed flat and stays there, unless it is a wall', () => {
    const game = new Game({ seed: 5, mass: massFor(6), mode: 'sated', hooks: { ...NO_HOOKS } });
    game.prepare();
    const lid = { ...game.crews.lid, x: game.hole.x + 14, z: game.hole.z, r: 5 };
    const put = (key: 'car' | 'shed', dx: number): Obj => {
      const o = game.world.spawn(ARCH[key], lid.x + dx, lid.z, 0, 1, 1, 1, 0xffffff, State.Still);
      game.world.abandon(o);
      return o;
    };
    const [car, clear, shed] = [put('car', 1), put('car', 9), put('shed', -1)];
    (game as unknown as { lidLanded(l: typeof lid, how: 'miss'): void }).lidLanded(lid, 'miss');
    expect(car.state).toBe(State.Still);
    expect(car.arch.h * car.sy).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(clear.sy).toBe(1);
    expect(shed.sy).toBe(1);
  });
});
