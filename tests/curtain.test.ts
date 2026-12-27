/** Which things open up in front of the hole, and when they open and close. */
import { expect, test } from 'vitest';
import { bulkOf, Curtain, type Solid } from '../src/render/curtain';
import { buildModel } from '../src/render/geometry';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Lens } from '../src/sim/lens';
import { Level } from '../src/sim/terrain';
import { Obj, type Chunk } from '../src/sim/world';

const land = new Level(0);
const solids = new Map<string, Solid>();

function solid(o: Obj): Solid {
  let s = solids.get(o.arch.key);
  if (!s) {
    const { geometry, veil } = buildModel(o.arch.key);
    solids.set(o.arch.key, (s = { veil, bulk: bulkOf(geometry.getAttribute('position').array) }));
  }
  return s;
}

function place(key: ArchKey, x: number, z: number): Obj {
  const o = new Obj();
  Object.assign(o, { arch: ARCH[key], x, z, reach: Math.hypot(ARCH[key].w, ARCH[key].d) / 2, index: 0 });
  return o;
}

/** Looks at a hole at (0, 0) for a while, with some things around it. */
function scene(r: number, ...objs: Obj[]) {
  const lens = new Lens(land);
  const hole = { x: 0, z: 0, r, vx: 0, vz: 0 };
  lens.cut(hole);
  const curtain = new Curtain(solid);
  const chunk = { cx: 0, cz: 0, objs: objs as (Obj | null)[] } as unknown as Chunk;
  const run = (s: number, dt = 1 / 60): void => {
    for (let t = 0; t < s; t += dt) {
      hole.x += hole.vx * dt;
      hole.z += hole.vz * dt;
      lens.follow(hole, dt, 16 / 9);
      curtain.update([chunk], land, lens, hole, dt);
    }
  };
  lens.follow(hole, 0, 16 / 9);
  run(1 / 60);
  return { hole, chunk, curtain, run };
}

/** Metres between the hole and the middle of a thing whose wall is `gap` metres away from the rim. */
const south = (key: ArchKey, r: number, gap = 0.5): number => r + gap + ARCH[key].d / 2;

test('a house in front of the hole opens, and one beside or behind it stays whole', () => {
  const front = place('house', 0, south('house', 1));
  const back = place('house', 0, -south('house', 1));
  const left = place('house', -(1 + 1 + ARCH.house.w / 2), 0);
  const { curtain, run } = scene(1, front, back, left);
  // At once, because a run starts here.
  expect(curtain.at(front)).toBe(1);
  run(1);
  expect(curtain.at(front)).toBe(1);
  expect(curtain.at(back)).toBe(0);
  expect(curtain.at(left)).toBe(0);
});

test('what covers only the ground near the hole stays whole', () => {
  // The hole looks out just beyond the corner of the house.
  const o = place('house', 1 + 0.2 + ARCH.house.w / 2, south('house', 1));
  const { curtain, run } = scene(1, o);
  run(1);
  expect(curtain.covered).toBeLessThan(0.1);
  expect(curtain.at(o)).toBe(0);
});

test('it is open before the hole has gone behind it, and closes soon after', () => {
  const o = place('house', 0, 0);
  const { hole, curtain, run } = scene(1, o);
  // Along the back wall from the left to the right.
  Object.assign(hole, { x: -16, z: -(1.5 + ARCH.house.d / 2) });
  run(0.8);
  expect(curtain.at(o)).toBe(0);
  hole.vx = 7;
  let worst = 0;
  let last = 0;
  let turns = 0;
  let up = true;
  for (let t = 0; t < 4.6; t += 1 / 60) {
    run(1 / 120, 1 / 60);
    const now = curtain.at(o);
    expect(Math.abs(now - last)).toBeLessThan(0.08);
    if (now !== last && now > last !== up) {
      turns++;
      up = !up;
    }
    last = now;
    if (curtain.covered > 0.5) worst = Math.max(worst, 1 - now);
  }
  expect(worst).toBeLessThan(0.3);
  // Open once, closed once.
  expect(turns).toBe(1);
  expect(last).toBe(0);
  expect(curtain.panes.length).toBe(0);
});

test('a large hole opens a house later than a small one, and what it can swallow never', () => {
  const small = place('tower', 0, south('tower', 1));
  expect(scene(1, small).curtain.at(small)).toBe(1);
  const large = place('house', 0, south('house', 9));
  const wide = scene(9, large);
  wide.run(1);
  expect(wide.curtain.at(large)).toBe(0);
});

test('what tips over or has been swallowed closes', () => {
  const o = place('house', 0, south('house', 1));
  const { chunk, curtain, run } = scene(1, o);
  o.qx = 0.3;
  run(1.2);
  expect(curtain.at(o)).toBe(0);
  o.qx = 0;
  run(1);
  expect(curtain.at(o)).toBe(1);
  o.index = -1;
  chunk.objs[0] = null;
  run(1 / 60);
  expect(curtain.panes.length).toBe(0);
});
