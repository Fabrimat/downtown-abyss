/** Cranes move in the shader, by a number that each corner of their models carries. */
import type { BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { MOVES, SLICE } from '../src/render/models/parts';
import { SHAPE_BODY } from '../src/render/season';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Plan } from '../src/sim/plan/plan';
import { Ports } from '../src/sim/plan/port';

/** Height and distance to the front of all corners, by the part they move with. */
function corners(key: ArchKey): Map<number, [y: number, z: number][]> {
  const { geometry } = buildModel(key);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const fx = geometry.getAttribute('aFx') as BufferAttribute;
  const by = new Map<number, [number, number][]>();
  for (let i = 0; i < pos.count; i++) {
    const k = fx.getZ(i);
    by.set(k, [...(by.get(k) ?? []), [pos.getY(i), pos.getZ(i)]]);
  }
  return by;
}

test('only cranes and birds have parts that move', () => {
  // From `SLICE.plain` on it is a house made to size, and stands still.
  const moving = (Object.keys(ARCH) as ArchKey[]).filter((k) => [...corners(k).keys()].some((m) => m > 0 && m < SLICE.plain));
  expect(moving.sort()).toEqual(['crane', 'gantry', 'gull', 'hen', 'quaycrane', 'swan', 'yardcrane']);
});

test('the load of a container crane stays on its arm, and never goes into the ground', () => {
  const by = corners('gantry');
  const arm = Math.max(...by.get(0)!.map(([, z]) => z));
  for (const part of [MOVES.trolley, MOVES.load]) {
    const z = by.get(part)!.map(([, v]) => v);
    // As far as SHAPE_BODY moves it.
    expect(Math.max(...z) + 1.4).toBeLessThanOrEqual(arm);
    expect(Math.min(...z) - 9.9).toBeGreaterThan(-arm);
  }
  // Shaders are shipped without spaces.
  const shape = SHAPE_BODY.replace(/\s/g, '');
  expect(shape).toContain('mix(1.4,-9.9,');
  expect(shape).toContain('8.8*(');
  expect(Math.min(...by.get(MOVES.load)!.map(([y]) => y)) - 8.8).toBeGreaterThan(0);
});

test('a dock crane turns above its legs, and the legs stand still', () => {
  const by = corners('crane');
  expect(Math.max(...by.get(0)!.map(([y]) => y))).toBeLessThanOrEqual(10.2);
  expect(by.get(MOVES.jib)!.length).toBeGreaterThan(100);
});

test('the cranes of a port do not all work at the same time', () => {
  const plan = new Plan(7);
  const ports = new Ports(plan);
  const seen = new Set<number>();
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const q = plan.macro.quay(...plan.macro.centre(i, j));
      // Those of a large terminal are looked at in wharf.test.ts.
      if (!q || q.large || seen.has(q.id)) continue;
      seen.add(q.id);
      const sizes = ports.get(q).ashore.filter((s) => s.key === 'gantry').map((s) => s.high!);
      expect(sizes).toHaveLength(8);
      expect(new Set(sizes.map((s) => s.toFixed(4))).size).toBeGreaterThan(5);
      for (const s of sizes) expect(s).toBeGreaterThan(0.96);
    }
  }
  expect(seen.size).toBeGreaterThan(0);
});
