/** The large signs on the roofs of restaurants: few, never two alike side by side, and they fall by themselves when the house goes. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { ARCH } from '../src/sim/archetypes';
import { FIGURE } from '../src/sim/eateries';
import { Game } from '../src/sim/game';
import type { Gap } from '../src/sim/gaps';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { State, type Obj } from '../src/sim/world';

const SIGNS: ReadonlySet<ArchKey> = new Set(Object.values(FIGURE).map((f) => f.key));
const REACH = 17;

function city(seed: number): { signs: { it: Item; host: Item }[]; hosts: number; wrong: string[]; cutter: Cutter } {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const signs: { it: Item; host: Item }[] = [];
  const wrong: string[] = [];
  let hosts = 0;
  for (let i = -REACH; i < REACH; i++) {
    for (let j = -REACH; j < REACH; j++) {
      const { items } = cutter.cut(i, j);
      items.forEach((it, k) => {
        if (FIGURE[it.arch.key]) hosts++;
        if (!SIGNS.has(it.arch.key)) return;
        const host = items[k - 1];
        if (!it.on || !host || FIGURE[host.arch.key]?.key !== it.arch.key) wrong.push(`${it.arch.key} at ${it.x.toFixed(0)}, ${it.z.toFixed(0)} is not on its house`);
        else signs.push({ it, host });
      });
    }
  }
  return { signs, hosts, wrong, cutter };
}

const cities = [1, 3, 7, 11].map(city);

test('every sign stands on the house it belongs to, over its front and inside its edges', () => {
  let n = 0;
  for (const { signs, wrong } of cities) {
    expect(wrong).toEqual([]);
    for (const { it, host } of signs) {
      n++;
      const [s, c] = [Math.sin(host.yaw), Math.cos(host.yaw)];
      const [dx, dz] = [it.x - host.x, it.z - host.z];
      const [u, v] = [dx * c - dz * s, dx * s + dz * c];
      expect(it.yaw).toBe(host.yaw);
      expect(Math.abs(u) + it.arch.w / 2).toBeLessThan(host.arch.w / 2);
      expect(v).toBeGreaterThan(host.arch.d * 0.2);
      expect(v + it.arch.d / 2).toBeLessThan(host.arch.d / 2);
      // About a third of the front at most, and not larger than its house is high.
      expect(it.arch.w).toBeLessThan(host.arch.w * 0.34);
      expect(it.arch.h).toBeLessThan(host.arch.h * 0.6);
    }
  }
  expect(n).toBeGreaterThan(6);
});

test('only a few have one, one in a quarter, and no two alike are neighbours', () => {
  for (const { signs, hosts, cutter } of cities) {
    expect(signs.length).toBeLessThan(hosts * 0.5);
    signs.forEach(({ it }, k) => {
      for (const { it: o } of signs.slice(k + 1)) {
        const d = Math.hypot(o.x - it.x, o.z - it.z);
        // A quarter is smaller than this.
        expect(d, `${it.arch.key} and ${o.arch.key}`).toBeGreaterThan(it.arch === o.arch ? 180 : 100);
      }
    });
    expect(signs.filter(({ it }) => it.arch.key === 'pizzasign').every(({ it }) => cutter.areaAt(it.x, it.z) === 'food')).toBe(true);
  }
});

describe('when the hole comes', () => {
  /** A game right at a house with a sign, with a hole of this radius in front of it. */
  function at(r: number): { game: Game; house: Obj; sign: Obj } {
    const { it, host } = cities[2]!.signs.find(({ host: h }) => h.arch.key === 'burgerbar') ?? cities[2]!.signs[0]!;
    const game = new Game({ seed: 7 });
    const { hole } = game;
    // Behind the house, under its rear edge.
    hole.x = host.x - Math.sin(host.yaw) * 40;
    hole.z = host.z - Math.cos(host.yaw) * 40;
    game.world.stream(hole.x, hole.z, 90, 1000);
    const chunk = game.world.chunkAt(host.x, host.z)!;
    const house = chunk.objs.find((o) => o?.arch === host.arch && Math.hypot(o.x - host.x, o.z - host.z) < 0.1)!;
    const sign = chunk.objs.find((o) => o?.arch === it.arch && o.base === house)!;
    expect(sign.state).toBe(State.Aloft);
    expect(house.top).toBe(sign);
    expect(sign.y).toBeGreaterThan(3.5);
    hole.r = r;
    return { game, house, sign };
  }

  test('the sign falls on its own, over the front', () => {
    const { game, house, sign } = at(9);
    const y = sign.y;
    const [x, z] = [sign.x, sign.z];
    expect(game.bodies.add(house, 0, 0)).not.toBeNull();
    expect(sign.state).toBe(State.Loose);
    expect(sign.base).toBeNull();
    expect(house.top).toBeNull();
    const mine = game.bodies.list.find((b) => b.active && b.obj === sign)!;
    expect(mine).toBeDefined();
    expect(mine.vx * Math.sin(2 * Math.atan2(house.qy, house.qw)) + mine.vz * Math.cos(2 * Math.atan2(house.qy, house.qw))).toBeGreaterThan(1);
    // It starts where it was.
    expect(Math.hypot(sign.x - x, sign.z - z)).toBeLessThan(0.01);
    expect(sign.y).toBeCloseTo(y, 2);
  });

  test('while the house stands nothing takes it off the roof', () => {
    const { game, house, sign } = at(1.6);
    expect(sign.need).toBeLessThan(1.6);
    game.hole.x = sign.x;
    game.hole.z = sign.z;
    for (let k = 0; k < 30; k++) {
      game.hole.x = sign.x;
      game.hole.z = sign.z;
      game.hole.r = 1.6;
      game.update(1 / 30, 0, 0);
    }
    expect(house.state).toBe(State.Still);
    expect(sign.state).toBe(State.Aloft);
  });

  test('an opening elsewhere that takes the house gets the sign too', () => {
    const { game, house, sign } = at(9);
    const gap = {} as Gap;
    expect(game.bodies.add(house, 0, 0, gap)).not.toBeNull();
    expect(game.bodies.list.find((b) => b.active && b.obj === sign)!.home).toBe(gap);
  });

  test('without its house it does not come back', () => {
    const { game, house, sign } = at(9);
    const { key } = house.chunk!;
    const { index } = sign;
    expect(index).toBe(house.index + 1);
    game.world.destroy(house);
    expect(sign.state).toBe(State.Gone);
    const bits = [...game.world.missing()];
    expect(bits.length).toBeGreaterThan(0);
    // Even if only the house was written down as gone.
    for (const [, , taken] of bits) taken[index >> 3]! &= ~(1 << (index & 7));
    const again = new Game({ seed: 7 });
    again.world.miss(bits.map(([a, b, c]) => [a, b, c] as const));
    again.world.stream(house.x, house.z, 90, 1000);
    const chunk = again.world.chunks.get(key)!;
    expect(chunk.objs.some((o) => o && o.state === State.Aloft && o.arch === sign.arch && Math.hypot(o.x - sign.x, o.z - sign.z) < 1)).toBe(false);
  });
});

test('the shape of each sign is in the table', () => {
  for (const f of Object.values(FIGURE)) expect(ARCH[f.key].w).toBeGreaterThan(1);
});
