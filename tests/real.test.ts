import { describe, expect, it } from 'vitest';
import messina from '../src/cities/messina.json';
import { AFLOAT } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { faults } from '../src/sim/plan/check';
import type { Item } from '../src/sim/plan/fill';
import { laneFor } from '../src/sim/plan/profile';
import { inside } from '../src/sim/plan/shape';
import { Fence, RealPlan, type CityMap } from '../src/sim/plan/real';
import { boxAt } from '../src/sim/plan/waiting';
import { CH, STEEPEST } from '../src/sim/terrain';

const map = messina as unknown as CityMap;
const SEED = 7;

/** Metres from a place to a closed line. */
function apart(p: readonly number[], x: number, z: number): number {
  let best = Infinity;
  for (let k = 0; k < p.length; k += 2) {
    const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return best;
}

describe('the map of Messina', () => {
  const plan = new RealPlan(map, SEED);

  it('is a plan like any other', () => {
    expect(faults(plan.face())).toEqual([]);
  });

  it('names its sources', () => {
    for (const word of ['OpenStreetMap contributors', 'ODbL', 'Regione Siciliana', 'CC BY 4.0']) expect(map.notice).toContain(word);
  });

  it('leaves no gap between its blocks', () => {
    const [w, n, e, s] = map.bounds;
    const all = plan.face().net.blocks.reduce((sum, b) => sum + b.area, 0);
    expect(all / ((e - w) * (s - n))).toBeCloseTo(1, 3);
  });

  it('has no ground that is too steep', () => {
    const land = plan.land();
    let high = 0;
    for (let x = -240; x < 240; x += 7) {
      for (let z = -240; z < 240; z += 7) {
        expect(land.steepness(x, z)).toBeLessThan(STEEPEST);
        high = Math.max(high, land.ground(x, z));
      }
    }
    expect(high).toBeGreaterThan(5);
  });

  it('is the same every time', () => {
    const look = (): string => {
      const { world } = new Game({ seed: SEED, plan: new RealPlan(map, SEED) });
      return JSON.stringify([world.cutter.cut(0, 0), world.cutter.cut(2, -1)].map((t) => t.items.map((i) => [i.arch.key, i.x, i.z, i.tint])));
    };
    expect(look()).toBe(look());
  });
});

describe('what stands in Messina', () => {
  const plan = new RealPlan(map, SEED);
  const { world } = new Game({ seed: SEED, plan });
  const { cutter } = world;
  const { net } = plan.face();
  const items: Item[] = [];
  const [w, n, e, s] = map.bounds;
  for (let i = Math.floor(Math.max(w, -260) / CH); i <= Math.min(e, 420) / CH; i++) for (let j = Math.floor(Math.max(n, -480) / CH); j <= Math.min(s, 380) / CH; j++) items.push(...cutter.cut(i, j).items);
  const yards = net.blocks.flatMap((b) => cutter.fill(b, plan.areaOf(b)).yards);

  it('has parked cars, all of them in a space that one reaches from the road', () => {
    const cars = items.filter((it) => it.arch.cat === 'vehicles' && !AFLOAT.has(it.arch.key));
    const lost = cars.filter((it) => !yards.some((y) => y.stands.some((q) => q.taken && Math.hypot(q.x - it.x, q.z - it.z) < 0.5)));
    expect(cars.length).toBeGreaterThan(10);
    expect(lost.map((it) => `${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}`)).toEqual([]);
    for (const y of yards) expect(y.drives.length).toBeGreaterThan(0);
  });

  it('has red boxes at the lights only where cyclists have a lane', () => {
    let boxes = 0;
    for (const l of net.lines) {
      cutter.junction(l.a);
      cutter.junction(l.b);
      for (const start of [true, false]) {
        if (boxAt(l, start) === 0) continue;
        boxes++;
        expect(laneFor(l, 'cycle')).not.toBeNull();
      }
    }
    expect(boxes).toBeGreaterThan(0);
    expect(boxes).toBeLessThan(12);
  });

  it('has ships at the quay, afloat and clear of everything, and no water lilies', () => {
    const ships = items.filter((it) => ['carferry', 'ferry', 'freighter'].includes(it.arch.key));
    expect(ships.length).toBe(4);
    for (const q of ships) {
      for (const [u, v] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const [dx, dz] = [(u * q.arch.w) / 2, (v * q.arch.d) / 2];
        const [x, z] = [q.x + Math.cos(q.yaw) * dx + Math.sin(q.yaw) * dz, q.z - Math.sin(q.yaw) * dx + Math.cos(q.yaw) * dz];
        expect(world.land.ground(x, z), `${q.arch.key} at ${x.toFixed(0)},${z.toFixed(0)}`).toBeLessThan(-1);
      }
      for (const it of items) if (it !== q && AFLOAT.has(it.arch.key)) expect(Math.hypot(it.x - q.x, it.z - q.z)).toBeGreaterThan(q.arch.w / 2);
    }
    expect(items.some((it) => it.arch.key === 'lilies')).toBe(false);
  });
});

describe('the border', () => {
  it('holds a hole of any size, from any side and at any speed', () => {
    const fence = new Fence(map.fence, map.wet);
    for (const r of [0.85, 5, 15, 22]) {
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const h = { x: 40, z: -40, r, vx: 0, vz: 0 };
        for (let t = 0; t < 600; t++) {
          h.vx = Math.cos(a) * 45;
          h.vz = Math.sin(a) * 45;
          h.x += h.vx / 20;
          h.z += h.vz / 20;
          fence.hold(h);
          expect(inside(map.fence, h.x, h.z), `${r} m, way ${k}`).toBe(true);
          expect(apart(map.fence, h.x, h.z), `${r} m, way ${k}`).toBeGreaterThan(r - 0.6);
        }
      }
    }
  });

  it('is told once, and holds in a run, also on the water', () => {
    let told = 0;
    const plan = new RealPlan(map, SEED);
    const game = new Game({ seed: SEED, plan, mass: 200 });
    game.hooks.cityEvent = (e) => {
      if (e === 'border') told++;
    };
    let wet = false;
    for (let t = 0; t < 60; t += 1 / 30) {
      if (game.choice) game.choose(game.choice[0]!);
      game.update(1 / 30, 1, 0);
      wet ||= game.world.land.ground(game.hole.x, game.hole.z) < -1.2;
      expect(inside(map.fence, game.hole.x, game.hole.z)).toBe(true);
    }
    expect(wet).toBe(true);
    expect(told).toBe(1);
  });

  it('is respected by visitors, or the hole would not get there', { timeout: 120_000 }, () => {
    const plan = new RealPlan(map, SEED);
    const game = new Game({ seed: SEED, plan });
    const { hole, ufo } = game;
    let found = 0;
    for (let k = 0; k < map.fence.length; k += 2) {
      Object.assign(hole, { x: map.fence[k]!, z: map.fence[k + 1]!, vx: 0, vz: 0 });
      plan.fence.hold(hole);
      game.prepare();
      const at = ufo['spot'](hole, false);
      if (!at) continue;
      found++;
      expect(plan.fence.within(...at, ufo.r), at.join()).toBe(true);
    }
    expect(found).toBeGreaterThan(3);
  });
});

describe('a run in Messina', () => {
  it.each([SEED, 1, 2])('begins on the square, finds enough to eat and stays inside, seed %i', { timeout: 180_000 }, (seed) => {
    const game = new Game({ seed, plan: new RealPlan(map, seed) });
    expect(Math.hypot(game.hole.x, game.hole.z)).toBeLessThan(3 * CH);
    const auto = new Autoplayer(game);
    for (let t = 0; t < 240 && !game.over; t += 1 / 30) {
      auto.update(1 / 30);
      game.update(1 / 30, auto.ix, auto.iz);
      expect(inside(map.fence, game.hole.x, game.hole.z)).toBe(true);
    }
    if (process.env['TELL']) console.log(`seed ${seed} after ${game.time.toFixed(0)} s: ${game.widest.toFixed(1)} m, ${game.counts.buildings} buildings`);
    expect(game.over).toBe(false);
    expect(game.widest).toBeGreaterThan(3.5);
    expect(game.counts.buildings).toBeGreaterThan(5);
  });
});
