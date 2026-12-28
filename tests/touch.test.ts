/**
 * What stands next to or in something else in the built city, and on the ground: no two faces of
 * different things may share a plane where the camera can see them. SEEDS picks the cities,
 * TOUCH=<file> writes a list instead of failing.
 */
import { appendFileSync } from 'node:fs';
import type { InstancedBufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { CityStage } from '../src/render/stage';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { weatherAt } from '../src/sim/seasons';
import { State, World, type Obj } from '../src/sim/world';
import { hillTown, mountain, waters } from './places';
import { clash, face, facesOf, seen, type Tri, type V } from './planes';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [2, 3];
const REPORT = process.env['TOUCH'];
/** See flush.test.ts. */
const APART = 0.019;
const PATCH = 0.004;
/** Metres around each place. */
const RANGE = 45;

const models = new Map<ArchKey, Tri[]>();
function modelOf(key: ArchKey): Tri[] {
  let m = models.get(key);
  if (!m) models.set(key, (m = facesOf(key)));
  return m;
}

/** The faces of something where the renderer puts them, with the foundation that it has on a slope. */
function placed(stage: CityStage, o: Obj): Tri[] {
  const { mesh } = stage.pools[o.arch.id]!;
  const m = mesh.instanceMatrix.array as Float32Array;
  const i = o.slot * 16;
  const drop = (mesh.geometry.getAttribute('aLand') as InstancedBufferAttribute).getW(o.slot);
  const sy = Math.hypot(m[i + 4]!, m[i + 5]!, m[i + 6]!);
  const move = ([x, high, z]: V): V => {
    // The same as PLINTH in materials.ts.
    const y = drop > 0 && high < 0.01 ? high - drop / sy : high;
    return [0, 1, 2].map((k) => m[i + k]! * x + m[i + 4 + k]! * y + m[i + 8 + k]! * z + m[i + 12 + k]!) as V;
  };
  return modelOf(o.arch.key).map((t) => face(t.p.map(move) as Tri['p'], t.tinted ? `${t.paint},${o.tint}` : t.paint, t.tinted));
}

interface Box {
  lo: V;
  hi: V;
}

function boxOf(points: readonly V[]): Box {
  const b: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
  for (const p of points) {
    for (let k = 0; k < 3; k++) {
      b.lo[k] = Math.min(b.lo[k]!, p[k]!);
      b.hi[k] = Math.max(b.hi[k]!, p[k]!);
    }
  }
  return b;
}

const meet = (a: Box, b: Box): boolean => [0, 1, 2].every((k) => a.lo[k]! < b.hi[k]! + APART && b.lo[k]! < a.hi[k]! + APART);

function places(seed: number): [name: string, x: number, z: number][] {
  const hill = hillTown(seed);
  const top = mountain(seed);
  return [['start', 0, 0], ['east', 500, 200], ['west', -700, -400], ['hill', hill.x, hill.z], ['mountain', top.x, top.z], ...Object.entries(waters(seed)).map(([k, [x, z]]): [string, number, number] => [k, x, z])];
}

test('two houses that share a wall are found', () => {
  const stage = new CityStage();
  const world = new World(1, stage);
  const at = (dx: number, tint: number): Tri[] => placed(stage, world.spawn(ARCH.rowhouse, dx, 0, 0, 1, 1, 1, tint, State.Still));
  const [a, b] = [at(0, 0xff0000), at(4, 0x00ff00)];
  expect(a.some((p) => b.some((q) => p.paint !== q.paint && clash(p, q, APART, PATCH)))).toBe(true);
});

describe.each(SEEDS)('city %i', (seed) => {
  test('no two things share a plane', { timeout: 120_000 }, () => {
    const found = new Map<string, { n: number; area: number; least: number; at: string }>();
    let looked = 0;
    const stage = new CityStage();
    const world = new World(seed, stage);
    // Each place in another season, which leaves its own things there.
    for (const [k, [name, x, z]] of places(seed).entries()) {
      weatherAt((k + seed) % 4, world.weather);
      world.stream(x, z, RANGE, Infinity);
      const things: { o: Obj; faces: Tri[]; box: Box }[] = [];
      for (const c of world.chunks.values()) {
        for (const o of c.objs) {
          if (!o || stage.pools[o.arch.id]!.ghost) continue;
          const faces = placed(stage, o);
          things.push({ o, faces, box: boxOf(faces.flatMap((t) => t.p)) });
        }
      }
      looked += things.length;
      things.sort((a, b) => a.box.lo[0] - b.box.lo[0]);
      things.forEach((p, i) => {
        for (let j = i + 1; j < things.length && things[j]!.box.lo[0] < p.box.hi[0] + APART; j++) {
          const q = things[j]!;
          if (!meet(p.box, q.box)) continue;
          const near = (faces: readonly Tri[], b: Box): Tri[] => faces.filter((t) => t.n[1] > -0.1 && meet(boxOf(t.p), b));
          const others = near(q.faces, p.box);
          for (const a of near(p.faces, q.box)) {
            for (const b of others) {
              if (a.paint === b.paint) continue;
              const c = clash(a, b, APART, PATCH);
              if (!c || !seen(c.at, a.n, [...p.faces, ...q.faces])) continue;
              const key = `${[p.o.arch.key, q.o.arch.key].sort().join(' and ')}, facing ${Math.abs(a.n[1]) > 0.7 ? 'up' : 'sideways'}`;
              const old = found.get(key) ?? { n: 0, area: 0, least: Infinity, at: '' };
              old.n++;
              old.least = Math.min(old.least, c.apart);
              if (c.area > old.area) {
                old.area = c.area;
                old.at = `${name} ${c.at.map((v) => v.toFixed(1)).join()}`;
              }
              found.set(key, old);
            }
          }
        }
      });
    }
    expect(looked).toBeGreaterThan(1000);
    const list = [...found].map(([k, v]) => `${k}: ${v.n} pairs, up to ${v.area.toFixed(2)} m2, from ${(v.least * 1000).toFixed(1)} mm apart, at ${v.at}`);
    if (REPORT) appendFileSync(REPORT, [`city ${seed}, ${looked} things`, ...list].join('\n') + '\n');
    else expect(list).toEqual([]);
  });
});
