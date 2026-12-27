/**
 * The ground as it is built: on slopes, at the water and in snow each layer has to lie above the ones
 * below it, and the soft patches above all of them. SEEDS picks the cities, LIE=<file> writes a list
 * instead of failing.
 */
import { appendFileSync } from 'node:fs';
import type { BufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { drape, LAYER, TIER } from '../src/render/drape';
import { BENT, CityStage, type Decals } from '../src/render/stage';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';
import { hillTown, mountain, waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 7];
const REPORT = process.env['LIE'];
const RANGE = 45;
/** Places along each side of a chunk that are looked at. */
const GRID = 67;
/** A patch bends in five steps. In a sharp crease of a mountain the land may come through by this much: in one line, so the two do not fight. */
const DIP = 0.03;

function places(seed: number): [name: string, x: number, z: number][] {
  const hill = hillTown(seed);
  const top = mountain(seed);
  return [['start', 0, 0], ['hill', hill.x, hill.z], ['mountain', top.x, top.z], ...Object.entries(waters(seed)).map(([k, [x, z]]): [string, number, number] => [k, x, z])];
}

class List {
  private readonly found = new Map<string, { n: number; most: number; at: string }>();
  add(key: string, deep: number, at: string): void {
    const old = this.found.get(key) ?? { n: 0, most: 0, at: '' };
    old.n++;
    if (deep >= old.most) {
      old.most = deep;
      old.at = at;
    }
    this.found.set(key, old);
  }
  check(title: string): void {
    const list = [...this.found].map(([k, v]) => `${k}: ${v.n} places, up to ${(v.most * 1000).toFixed(0)} mm, at ${v.at}`);
    if (REPORT) appendFileSync(REPORT, [title, ...list].join('\n') + '\n');
    else expect(list).toEqual([]);
  }
}

/** Every triangle of the chunk that `drape` has just built, at the places of the grid that it covers. */
function cover(): Map<number, { y: number; layer: number }[]> {
  const out = new Map<number, { y: number; layer: number }[]>();
  const step = CH / GRID;
  for (let t = 0; t < drape.count; t += 3) {
    const [a, b, c] = [drape.index[t]!, drape.index[t + 1]!, drape.index[t + 2]!];
    // Walls stand upright.
    if (Math.abs(drape.nor[a * 4 + 1]!) < 10) continue;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [a, b, c].flatMap((v) => [drape.pos[v * 3]!, drape.pos[v * 3 + 1]!, drape.pos[v * 3 + 2]!]) as [number, number, number, number, number, number, number, number, number];
    const size = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(size) < 1e-6) continue;
    const layer = (drape.col[a * 4 + 3]! / 65535) / TIER;
    for (let i = Math.ceil(Math.min(ax, bx, cx) / step - 0.5); i <= Math.max(ax, bx, cx) / step - 0.5; i++) {
      for (let j = Math.ceil(Math.min(az, bz, cz) / step - 0.5); j <= Math.max(az, bz, cz) / step - 0.5; j++) {
        const [x, z] = [(i + 0.5) * step - ax, (j + 0.5) * step - az];
        const u = (x * (cz - az) - z * (cx - ax)) / size;
        const v = ((bx - ax) * z - (bz - az) * x) / size;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const key = i * GRID + j;
        let list = out.get(key);
        if (!list) out.set(key, (list = []));
        list.push({ y: ay + (by - ay) * u + (cy - ay) * v, layer });
      }
    }
  }
  return out;
}

describe.each(SEEDS)('city %i', (seed) => {
  test('each layer of the ground lies above the ones below it', { timeout: 120_000 }, () => {
    const list = new List();
    let looked = 0;
    const world = new World(seed);
    for (const [name, x, z] of places(seed)) {
      world.stream(x, z, RANGE, Infinity);
      for (const c of world.chunks.values()) {
        if (Math.hypot((c.cx + 0.5) * CH - x, (c.cz + 0.5) * CH - z) > RANGE + CH) continue;
        drape.build(c.data, world.land, c.cx, c.cz);
        for (const [key, all] of cover()) {
          all.sort((p, q) => p.layer - q.layer);
          for (let k = 1; k < all.length; k++) {
            const [p, q] = [all[k - 1]!, all[k]!];
            if (q.layer - p.layer < 0.4) continue;
            looked++;
            const short = p.y + (q.layer - p.layer) * LAYER - q.y;
            // A quay may stand high above the bed of a river: only what is close can fight.
            if (short < 0.002 || short > 0.4) continue;
            const at = `${name} ${(c.cx * CH + ((Math.floor(key / GRID) + 0.5) * CH) / GRID).toFixed(1)},${(c.cz * CH + (((key % GRID) + 0.5) * CH) / GRID).toFixed(1)}`;
            list.add(`layer ${q.layer.toFixed(1)} too low over ${p.layer.toFixed(1)}`, short, at);
          }
        }
      }
    }
    expect(looked).toBeGreaterThan(10_000);
    list.check(`city ${seed}, layers, ${looked} places`);
  });

  test('the soft patches follow the land', { timeout: 120_000 }, () => {
    const list = new List();
    let looked = 0;
    const stage = new CityStage();
    const world = new World(seed, stage);
    for (const [name, x, z] of places(seed)) {
      world.stream(x, z, RANGE, Infinity);
      const look = (d: Decals, slot: number, what: string): void => {
        const { attributes: a, index } = d.mesh.geometry as unknown as { attributes: Record<string, BufferAttribute>; index: BufferAttribute };
        const [px, pz, hw, hd] = [0, 1, 2, 3].map((k) => a['aPlace']!.getComponent(slot, k)) as [number, number, number, number];
        const [sin, cos, , margin] = [0, 1, 2, 3].map((k) => a['aShape']!.getComponent(slot, k)) as [number, number, number, number];
        // What the shader knows: the land and the water, but no quays and bridges.
        const top = (wx: number, wz: number): number => Math.max(world.land.ground(wx, wz), WATER);
        const at = (v: number): [number, number, number] => {
          const [lx, lz] = [a['position']!.getX(v) * (hw + margin), a['position']!.getZ(v) * (hd + margin)];
          const [wx, wz] = [px + lx * cos + lz * sin, pz - lx * sin + lz * cos];
          return [wx, top(wx, wz), wz];
        };
        for (let t = 0; t < index.count; t += 3) {
          const p = [0, 1, 2].map((k) => at(index.getX(t + k)));
          // Over the edge of a quay they go down steeply and cross the ground in a line.
          if (p.some((q) => q[1]! < 0)) continue;
          for (const w of [[0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
            const [mx, my, mz] = [0, 1, 2].map((k) => p.reduce((s, q, n) => s + q[k]! * w[n]!, 0)) as [number, number, number];
            looked++;
            // Its height above the ground, see decalMaterial.
            const deep = top(mx, mz) - my - 0.085;
            if (deep > DIP) list.add(what, deep, `${name} ${mx.toFixed(1)},${mz.toFixed(1)}`);
          }
        }
      };
      for (const c of world.chunks.values()) {
        for (const o of c.objs) {
          if (!o || o.shadowSlot < 0 || o.arch.cat === 'people') continue;
          if (o.shadowSlot >= BENT) look(stage.bent, o.shadowSlot - BENT, `${o.arch.cat}, bent`);
          else look(stage.decals, o.shadowSlot, o.arch.cat);
        }
      }
    }
    expect(looked).toBeGreaterThan(5000);
    list.check(`city ${seed}, patches, ${looked} places`);
  });
});
