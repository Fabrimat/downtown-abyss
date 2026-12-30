import { describe, expect, it } from 'vitest';
import gent from '../src/cities/gent.json';
import { AFLOAT, ARCH } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { faults } from '../src/sim/plan/check';
import type { Item } from '../src/sim/plan/fill';
import { ROADS } from '../src/sim/plan/net';
import { Fence, RealPlan, type CityMap } from '../src/sim/plan/real';
import { along, away, inside } from '../src/sim/plan/shape';
import { CH, STEEPEST } from '../src/sim/terrain';

const map = gent as unknown as CityMap;
const SEED = 7;

describe('the map of Gent', () => {
  const plan = new RealPlan(map, SEED);
  const land = plan.land();
  const bridges = plan.face().net.lines.filter((l) => ROADS[l.kind] && plan.areaOf(l.left) === 'water' && plan.areaOf(l.right) === 'water');

  it('is a plan like any other, but with streets over the water', () => {
    expect(faults(plan.face()).filter((s) => !/^water at a (street|edge)/.test(s))).toEqual([]);
  });

  it('names its sources', () => {
    for (const word of ['OpenStreetMap contributors', 'ODbL', 'Digitaal Vlaanderen', 'Modellicentie Gratis Hergebruik']) expect(map.notice).toContain(word);
  });

  it('leaves no gap between its blocks', () => {
    const [w, n, e, s] = map.bounds;
    const all = plan.face().net.blocks.reduce((sum, b) => sum + b.area, 0);
    expect(all / ((e - w) * (s - n))).toBeCloseTo(1, 3);
  });

  it('has level bridges with water on both sides', () => {
    expect(bridges.length).toBeGreaterThan(6);
    for (const l of bridges) {
      const [x, z, dx, dz] = along(l.pts, l.length / 2);
      expect(land.deck(x, z)).toBe(true);
      expect(land.surface(x, z)).toBe(0);
      const by = l.half + 5;
      for (const s of [-1, 1]) if (inside(map.fence, x, z)) expect(land.ground(x - dz * by * s, z + dx * by * s), `beside ${x.toFixed(0)},${z.toFixed(0)}`).toBeLessThan(-1);
    }
  });

  it('has no ground that is too steep, and a hill where the towers stand', () => {
    let high = 0;
    for (let x = -240; x < 440; x += 7) {
      for (let z = -340; z < 280; z += 7) {
        if (land.ground(x, z) >= 0) expect(land.steepness(x, z)).toBeLessThan(STEEPEST);
        high = Math.max(high, land.ground(x, z));
      }
    }
    expect(high).toBeGreaterThan(4);
    expect(high).toBeLessThan(9);
  });
});

describe('what stands in Gent', () => {
  const plan = new RealPlan(map, SEED);
  const { world } = new Game({ seed: SEED, plan });
  const items: Item[] = [];
  for (let i = -5; i <= 8; i++) for (let j = -8; j <= 5; j++) items.push(...world.cutter.cut(i, j).items);

  it('has all of its landmarks', () => {
    const keys = new Set(items.map((it) => it.arch.key));
    for (const [key] of map.landmarks) expect(keys).toContain(key);
    expect(items.filter((it) => it.arch.key === 'stepgable').length).toBeGreaterThan(100);
  });

  it('has nothing in the water that does not float', () => {
    const { land } = world;
    const lost = items.filter((it) => !AFLOAT.has(it.arch.key) && it.arch !== ARCH.railing && !land.deck(it.x, it.z) && land.ground(it.x, it.z) < -0.5);
    expect(lost.map((it) => `${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}`)).toEqual([]);
  });

  it('has nothing afloat under a bridge or with its mast through one', () => {
    const bridges = plan.face().net.lines.filter((l) => l.kind === 'street');
    const afloat = items.filter((it) => AFLOAT.has(it.arch.key));
    expect(afloat.length).toBeGreaterThan(5);
    const stuck = afloat.filter((it) => bridges.some((l) => away(l.pts, it.x, it.z) < l.half + (Math.hypot(it.arch.w, it.arch.d) * it.sx) / 2));
    expect(stuck.map((it) => `${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}`)).toEqual([]);
  });
});

describe('the border of Gent', () => {
  it('holds a hole of any size on every side', () => {
    const fence = new Fence(map.fence, map.wet);
    for (const r of [0.85, 5, 15, 22]) {
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const h = { x: 0, z: 0, r, vx: 0, vz: 0 };
        for (let t = 0; t < 600; t++) {
          h.vx = Math.cos(a) * 45;
          h.vz = Math.sin(a) * 45;
          h.x += h.vx / 20;
          h.z += h.vz / 20;
          fence.hold(h);
          expect(inside(map.fence, h.x, h.z), `${r} m, way ${k}`).toBe(true);
        }
      }
    }
  });
});

describe('a run in Gent', () => {
  it.each([SEED, 1])('begins on the Korenmarkt, finds enough to eat and stays inside, seed %i', { timeout: 180_000 }, (seed) => {
    const game = new Game({ seed, plan: new RealPlan(map, seed) });
    expect(Math.hypot(game.hole.x, game.hole.z)).toBeLessThan(3 * CH);
    const auto = new Autoplayer(game);
    for (let t = 0; t < 200 && !game.over; t += 1 / 30) {
      auto.update(1 / 30);
      game.update(1 / 30, auto.ix, auto.iz);
      expect(inside(map.fence, game.hole.x, game.hole.z)).toBe(true);
    }
    if (process.env['TELL']) console.log(`seed ${seed} after ${game.time.toFixed(0)} s: ${game.widest.toFixed(1)} m, ${game.counts.buildings} buildings`);
    expect(game.over).toBe(false);
    expect(game.widest).toBeGreaterThan(3.5);
  });
});
