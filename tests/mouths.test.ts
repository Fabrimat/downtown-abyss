/** The mouth of a tunnel is part of the mountain. Nobody ever takes it, however large they are. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { opens } from '../src/sim/plan/earth';
import type { Line, Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along } from '../src/sim/plan/shape';
import type { Obj } from '../src/sim/world';
import { massFor } from './places';

const SEED = 4;
const DT = 1 / 30;

/** Both ends of the first tunnel of this city. A border of a field may cut it into several lines. */
const mouths = ((): Node[] => {
  const plan = new Plan(SEED);
  for (let r = 1; r < 9; r++) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || plan.macro.highways.passes(i, j).length === 0) continue;
        const first = plan.face(i, j).net.lines.find((l) => l.tunnel && (opens(l.a) || opens(l.b)));
        if (!first) continue;
        const from = opens(first.a) ? first.a : first.b;
        let [l, n]: [Line, Node] = [first, from === first.a ? first.b : first.a];
        while (!opens(n)) {
          l = n.lines.find((q) => q !== l && q.tunnel)!;
          n = l.a === n ? l.b : l.a;
        }
        return [from, n];
      }
    }
  }
  throw new Error('no tunnel');
})();

const near = (o: Obj, n: Node): boolean => Math.hypot(o.x - n.x, o.z - n.z) < 24;
const fronts = (g: Game, n: Node): Obj[] => [...g.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch === ARCH.gallery && near(o, n));

function start(n: Node, r: number, eaten: Obj['arch'][] = [], from?: Frozen): Game {
  const g = new Game({ seed: SEED, x: n.x, z: n.z, mass: massFor(r), mode: 'sated', from, hooks: { ...NO_HOOKS, swallowed: (o) => void eaten.push(o.arch) } });
  g.range = 200;
  g.prepare();
  return g;
}

describe.each([0, 1])('mouth %i of a tunnel', (k) => {
  const n = mouths[k]!;
  const l = n.lines.find((q) => q.tunnel)!;
  const [, , ax, az] = along(l.pts, l.a === n ? 0 : l.length);
  const [ix, iz] = l.a === n ? [ax, az] : [-ax, -az];

  test.each([9, 25, 60])('stays where it is when a hole of %i m passes over it, along the road and across', (r) => {
    const eaten: Obj['arch'][] = [];
    const g = start(n, r, eaten);
    expect(fronts(g, n).length).toBe(2);
    for (const [dx, dz] of [[ix, iz], [-iz, ix]] as const) {
      for (let s = -45; s < 60; s += 0.6) {
        g.mass = massFor(r);
        Object.assign(g.hole, { x: n.x + dx * s, z: n.z + dz * s, vx: 0, vz: 0 });
        g.update(DT, 0, 0);
      }
    }
    expect(fronts(g, n).length).toBe(2);
    expect(eaten.length).toBeGreaterThan(5);
    expect(eaten).not.toContain(ARCH.gallery);
  });

  test('is of no interest to anything else that takes or breaks things', () => {
    const g = start(n, 25);
    for (const o of fronts(g, n)) {
      expect(g.bodies.add(o)).toBeNull();
      g.world.destroy(o);
    }
    expect(fronts(g, n).length).toBe(2);
  });

  test('is back in a run in which somebody has eaten it', () => {
    const g = start(n, 0.85);
    const all = [...g.world.chunks.values()];
    // As such a save has it: the number of the thing in its chunk.
    const taken = all.flatMap((c) => c.objs.flatMap((o, index) => (o?.arch === ARCH.gallery ? [{ key: c.key, index, of: c.objs.length }] : [])));
    expect(taken.length).toBeGreaterThan(1);
    for (const loan of taken) g.world.forfeit(loan);
    const w = start(n, 0.85, [], JSON.parse(JSON.stringify(g.freeze(WORLD))) as Frozen);
    expect(fronts(w, n).length).toBe(2);
  });
});

test('traffic goes on through a tunnel after a large hole has been there', { timeout: 60_000 }, () => {
  const n = mouths[0]!;
  const g = start(n, 25);
  const l = n.lines.find((q) => q.tunnel)!;
  const [, , ax, az] = along(l.pts, 0);
  // Across both galleries, and then out of the way.
  for (let s = -40; s < 60; s += 0.6) {
    g.mass = massFor(25);
    Object.assign(g.hole, { x: n.x - az * s, z: n.z + ax * s, vx: 0, vz: 0 });
    g.update(DT, 0, 0);
  }
  g.mass = massFor(0.85);
  const was = new Map<Obj, boolean>();
  let [ins, outs] = [0, 0];
  for (let t = 0; t < 90 && (ins < 2 || outs < 2); t += DT) {
    g.update(DT, 0, 0);
    for (const c of g.highway.list) {
      if (!c.active) continue;
      const inside = c.line.tunnel === true;
      if (was.get(c.obj) === false && inside) ins++;
      if (was.get(c.obj) === true && !inside) outs++;
      was.set(c.obj, inside);
    }
  }
  expect(ins).toBeGreaterThan(1);
  expect(outs).toBeGreaterThan(1);
});
