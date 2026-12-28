/**
 * The city is built ahead in small steps, and the hole can be anywhere in it by then. Whoever looks for the place of a
 * stadium or a launch site asks about crossings before all of their roads are there. That may not be what is drawn later.
 */
import { expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { Cutter } from '../src/sim/plan/chunk';
import type { Face } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { forget, junction, type Junction } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';

const RUNS = Number(process.env['RUNS'] ?? 24);
const text = (j: Junction): string => JSON.stringify([j.arms.map((a) => [a.line.id, a.start, a.half, a.clear, a.group]), j.corners, j.rail, j.signal, j.through]);

test('whatever is built first, a crossing knows all of its roads when the hole gets there', () => {
  const wrong: string[] = [];
  let seen = 0;
  for (let run = 0; run < RUNS; run++) {
    const rng = new Rng(run + 1);
    const plan = new Plan(1);
    const cutter = new Cutter(plan, new Land(plan));
    const { faces } = plan as unknown as { faces: Map<unknown, Face> };
    const [x, z] = [1869 + rng.range(-250, 250), -1858 + rng.range(-250, 250)];
    const size = rng.range(1, 60);
    let t = 0;
    for (let k = 0; k < 160; k++) {
      plan.prepare(x, z, 700, rng.range(0, size), () => t++);
      if (k % 8 > 0) continue;
      const a = rng.range(0, 6.28);
      const r = rng.range(0, 60 + k * 1.5);
      cutter.cut(Math.floor((x + Math.cos(a) * r) / CH), Math.floor((z + Math.sin(a) * r) / CH));
    }
    const nodes = new Set<Node>();
    for (const f of [...faces.values()]) for (const l of plan.lines(f)) if (ROADS[l.kind]) nodes.add(l.a).add(l.b);
    for (const node of nodes) {
      const was = text(cutter.junction(node));
      forget(node);
      seen++;
      if (text(junction(node)) !== was) wrong.push(`run ${run}: ${node.x.toFixed(0)},${node.z.toFixed(0)}`);
    }
  }
  expect(seen).toBeGreaterThan(1000);
  expect(wrong).toEqual([]);
});
