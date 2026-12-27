/** The land: the same for everybody who stands on it, drawn exactly, and felt by the hole. */
import type { BufferAttribute, InstancedBufferAttribute, Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { LAYER, drape } from '../src/render/drape';
import { LAYERS } from '../src/sim/plan/ground';
import { RELIEF, shared } from '../src/render/materials';
import { CityStage, origin } from '../src/render/stage';
import { AFLOAT } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH, NODE, WATER } from '../src/sim/terrain';
import { hillTown, mountain, shore } from './places';

const SEEDS = [7, 11, 1234];
/** In city 7: the flank of a mountain, a town on a hill and the shore of open water. */
const MOUNTAIN = mountain(7);
const HILLS = hillTown(7);
const SHORE = shore(7);

function city(seed: number): { land: Land; cutter: Cutter } {
  const plan = new Plan(seed);
  const land = new Land(plan);
  return { land, cutter: new Cutter(plan, land) };
}

/** The same ground, but only the pieces that are wanted. */
function only(t: Tile, wanted: (layer: number, dry: boolean) => boolean): Tile {
  const polys: number[] = [];
  const p = t.polys;
  for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
    if (wanted(p[q + 1]!, p[q + 4] === 1)) polys.push(...p.slice(q, q + 5 + p[q]! * 2));
  }
  return { ...t, polys, walls: [], drifts: [] };
}

describe('the height of the land', () => {
  test('has no hills where every run starts', () => {
    for (const seed of SEEDS) {
      const { land } = city(seed);
      for (let x = -600; x <= 600; x += 40) {
        for (let z = -600; z <= 600; z += 40) expect(land.ground(x, z), `${seed}: ${x}, ${z}`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('stays between the bounds of its chunk', () => {
    const { land } = city(7);
    const rng = new Rng(1);
    for (const at of [MOUNTAIN, HILLS, SHORE]) {
      for (let k = 0; k < 4000; k++) {
        const x = at.x + rng.range(-600, 600);
        const z = at.z + rng.range(-600, 600);
        const y = land.ground(x, z);
        const cx = Math.floor(x / CH);
        const cz = Math.floor(z / CH);
        expect(y).toBeGreaterThanOrEqual(land.low(cx, cz) - 1e-4);
        expect(y).toBeLessThanOrEqual(land.high(cx, cz) + 1e-4);
      }
    }
  });
});

describe('what is drawn', () => {
  test('lies exactly on the ground', () => {
    const { land, cutter } = city(7);
    let checked = 0;
    for (const at of [MOUNTAIN, HILLS, SHORE]) {
      for (let k = 0; k < 25; k++) {
        const cx = Math.floor(at.x / CH) + (k % 5) - 2;
        const cz = Math.floor(at.z / CH) + Math.floor(k / 5) - 2;
        const tile = cutter.cut(cx, cz);
        // Pieces of bridges and quays stay on level 0 where the land goes down.
        for (const dry of [false, true]) {
          drape.build(only(tile, (_, d) => d === dry), land, cx, cz);
          const { pos, index } = drape;
          for (let t = 0; t < drape.count; t += 3) {
            const p = [index[t]!, index[t + 1]!, index[t + 2]!].map((v) => [pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!] as const);
            // Corners, and the middle: no triangle may cut through a fold of the land.
            const mid = [0, 1, 2].map((a) => (p[0]![a]! + p[1]![a]! + p[2]![a]!) / 3) as unknown as readonly [number, number, number];
            let lift = NaN;
            // A dry piece folds where it leaves the land, so only its corners tell.
            for (const q of dry ? p : [...p, mid]) {
              const g = land.ground(cx * CH + q[0], cz * CH + q[2]);
              const above = q[1] - (dry ? Math.max(g, 0) : g);
              if (Number.isNaN(lift)) lift = above;
              expect(above, `chunk ${cx},${cz}`).toBeCloseTo(lift, 3);
              expect(above).toBeGreaterThan(-0.001);
              expect(above).toBeLessThan(LAYER * LAYERS + 0.001);
              checked++;
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10000);
  });

  test('covers the whole chunk without holes, whatever the land', () => {
    const { land, cutter } = city(7);
    for (const at of [MOUNTAIN, HILLS]) {
      const cx = Math.floor(at.x / CH);
      const cz = Math.floor(at.z / CH);
      drape.build(only(cutter.cut(cx, cz), (layer) => layer === 0), land, cx, cz);
      const { pos, index } = drape;
      let area = 0;
      for (let t = 0; t < drape.count; t += 3) {
        const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3] as const;
        const twice = (pos[b]! - pos[a]!) * (pos[c + 2]! - pos[a + 2]!) - (pos[c]! - pos[a]!) * (pos[b + 2]! - pos[a + 2]!);
        // All of them face up.
        expect(twice).toBeLessThan(0);
        area -= twice / 2;
      }
      expect(area).toBeCloseTo(CH * CH, 1);
    }
  });

  test.each([
    ['mountain', MOUNTAIN],
    ['hill town', HILLS],
  ] as const)('stands on the ground, and shaders read the same heights: %s', (name, { x, z }) => {
    const stage = new CityStage();
    const game = new Game({ seed: 7, stage, x, z, mass: 3000, relaxed: true });
    game.range = 150;
    game.prepare();
    stage.rebase(Math.round(x / CH) * CH, Math.round(z / CH) * CH);
    stage.relief.follow(x, z);
    const { land } = game.world;
    for (let k = 0; k < 30; k++) game.update(1 / 30, 0.3, 0.3);
    stage.folk.update(1 / 30, game.hole.x, game.hole.z, game.hole.r, land, () => 1);
    let foundations = 0;
    for (const p of stage.pools) {
      const m = p.mesh.instanceMatrix.array;
      const under = (p.mesh.geometry.getAttribute('aLand') as InstancedBufferAttribute).array;
      for (const o of p.objs) {
        const y = m[o.slot * 16 + 13]!;
        const g = land.surface(o.x, o.z);
        // People are drawn as figures. Whoever is small sits a little higher, whoever is tall a little lower.
        const figure = stage.folk.figure(o);
        if (figure) {
          expect(figure.ground).toBeCloseTo(g, 3);
          expect(figure.y - g - o.y, o.arch.key).toBeGreaterThan(-0.06);
          expect(figure.y - g - o.y, o.arch.key).toBeLessThan(0.3);
          continue;
        }
        expect(under[o.slot * 4]).toBeCloseTo(g, 3);
        const drop = under[o.slot * 4 + 3]!;
        if (o.arch.cat !== 'buildings') expect(y - g, o.arch.key).toBeCloseTo(o.y, 3);
        else if (o.state === 0) {
          foundations++;
          expect(y - g).toBeGreaterThanOrEqual(-0.001);
          // No corner of a building hangs in the air.
          for (const a of [-1, 1]) {
            for (const b of [-1, 1]) {
              const cos = 1 - 2 * o.qy * o.qy;
              const sin = 2 * o.qw * o.qy;
              const w = (a * o.arch.w * o.sx) / 2;
              const d = (b * o.arch.d * o.sz) / 2;
              expect(y - drop).toBeLessThan(land.ground(o.x + w * cos + d * sin, o.z - w * sin + d * cos) + 0.01);
            }
          }
        }
      }
    }
    // A mountain flank has few houses, if any.
    if (name === 'hill town') expect(foundations).toBeGreaterThan(1);
    // The same arithmetic as `land` in materials.ts.
    const { data } = stage.relief;
    const base = shared.uNodes.value;
    const texel = (i: number, j: number): number => data[(((j + base.y) & (RELIEF - 1)) * RELIEF + ((i + base.x) & (RELIEF - 1))) * 2]!;
    const rng = new Rng(4);
    for (let k = 0; k < 3000; k++) {
      const sx = rng.range(-380, 380);
      const sz = rng.range(-380, 380);
      const i = Math.floor(sx / NODE);
      const j = Math.floor(sz / NODE);
      const fx = sx / NODE - i;
      const fz = sz / NODE - j;
      const a = texel(i, j);
      const d = texel(i + 1, j + 1);
      const h = fx > fz ? a + (texel(i + 1, j) - a) * fx + (d - texel(i + 1, j)) * fz : a + (d - texel(i, j + 1)) * fx + (texel(i, j + 1) - a) * fz;
      expect(h).toBeCloseTo(land.ground(sx + origin.x, sz + origin.z), 2);
    }
    // Meshes of the ground know how high they are, or the camera would drop them.
    let meshes = 0;
    stage.group.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || !mesh.geometry.boundingSphere || 'instanceMatrix' in mesh) return;
      meshes++;
      const { center, radius } = mesh.geometry.boundingSphere;
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
      for (let k = 0; k < mesh.geometry.drawRange.count; k += 7) {
        const v = mesh.geometry.index!.getX(k);
        expect(Math.hypot(pos.getX(v) - center.x, pos.getY(v) - center.y, pos.getZ(v) - center.z)).toBeLessThanOrEqual(radius);
      }
    });
    expect(meshes).toBeGreaterThan(5);
  });
});

describe('open water', () => {
  test('carries boats, and nothing grows in it', () => {
    const { land, cutter } = city(7);
    let boats = 0;
    for (let i = -7; i <= 7; i++) {
      for (let j = -7; j <= 7; j++) {
        for (const o of cutter.cut(Math.floor(SHORE.x / CH) + i, Math.floor(SHORE.z / CH) + j).items) {
          // Bridges and quays carry what stands on them.
          if (land.surface(o.x, o.z) > WATER + 0.01) continue;
          expect(AFLOAT.has(o.arch.key), `${o.arch.key} at ${o.x.toFixed(0)},${o.z.toFixed(0)}`).toBe(true);
          if (o.riders || o.arch.key === 'boat' || o.arch.key === 'barge') boats++;
        }
      }
    }
    expect(boats).toBeGreaterThan(5);
    const [x, z] = SHORE.wet;
    expect(land.surface(x, z)).toBe(WATER);
    land.slope(x, z);
    expect([land.gx, land.gz]).toEqual([0, 0]);
  });
});

describe('gravity', () => {
  test('rolls a stone down the slope into the hole, and not away from it', () => {
    let rolled = 0;
    for (const [dx, dz] of [
      [0, 0],
      [60, 40],
      [-50, 90],
      [30, -60],
    ] as const) {
      const game = new Game({ seed: 7, x: MOUNTAIN.x + dx, z: MOUNTAIN.z + dz, mass: 900, relaxed: true });
      game.range = 90;
      game.prepare();
      const { hole } = game;
      const start = new Map<object, number>();
      for (let k = 0; k < 240; k++) {
        game.update(1 / 60, 0, 0);
        for (const b of game.bodies.list) {
          if (!b.active || b.obj.arch.key !== 'rock') continue;
          const d = Math.hypot(b.px - hole.x, b.pz - hole.z);
          if (!start.has(b.obj)) start.set(b.obj, d);
          else if (b.caught >= 0 && start.get(b.obj)! > hole.r * 1.3) rolled++;
        }
      }
    }
    expect(rolled).toBeGreaterThan(0);
  });

  test('makes the hole slower uphill and faster downhill', () => {
    const run = (sign: number): number => {
      const game = new Game({ seed: 7, x: MOUNTAIN.x, z: MOUNTAIN.z, mass: 300, relaxed: true });
      game.prepare();
      const { land } = game.world;
      land.slope(MOUNTAIN.x, MOUNTAIN.z);
      const s = Math.hypot(land.gx, land.gz);
      expect(s).toBeGreaterThan(0.2);
      const [ix, iz] = [(sign * land.gx) / s, (sign * land.gz) / s];
      for (let k = 0; k < 60; k++) game.update(1 / 60, ix, iz);
      return Math.hypot(game.hole.x - MOUNTAIN.x, game.hole.z - MOUNTAIN.z);
    };
    expect(run(-1) / run(1)).toBeGreaterThan(1.5);
  });
});
