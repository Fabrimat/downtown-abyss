/** Which things open up in front of the hole, and when they open and close. */
import { expect, test } from 'vitest';
import { bulkOf, Curtain, type Crowd } from '../src/render/curtain';
import { buildModel } from '../src/render/geometry';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Lens } from '../src/sim/lens';
import { Level } from '../src/sim/terrain';
import { Obj } from '../src/sim/world';

const land = new Level(0);
const models = new Map<ArchKey, Pick<Crowd, 'veil' | 'bulk'>>();

function crowd(key: ArchKey, objs: Obj[]): Crowd {
  let m = models.get(key);
  if (!m) {
    const { geometry, veil } = buildModel(key);
    models.set(key, (m = { veil, bulk: bulkOf(geometry.getAttribute('position').array) }));
  }
  return { ...m, objs };
}

function place(key: ArchKey, x: number, z: number): Obj {
  const o = new Obj();
  Object.assign(o, { arch: ARCH[key], x, z, reach: Math.hypot(ARCH[key].w, ARCH[key].d) / 2, slot: 0 });
  return o;
}

/** Looks at a hole at (0, 0) for a while, with some things around it. */
function scene(r: number, ...objs: Obj[]) {
  const lens = new Lens(land);
  const hole = { x: 0, z: 0, r, vx: 0, vz: 0 };
  lens.cut(hole);
  const curtain = new Curtain((o) => o.y);
  const run = (s: number, dt = 1 / 60): void => {
    for (let t = 0; t < s; t += dt) {
      hole.x += hole.vx * dt;
      hole.z += hole.vz * dt;
      lens.follow(hole, dt, 16 / 9);
      const crowds = [...new Set(objs.map((o) => o.arch.key))].map((key) => crowd(key, objs.filter((o) => o.arch.key === key && o.slot >= 0)));
      curtain.update(crowds, land, lens, hole, dt);
    }
  };
  lens.follow(hole, 0, 16 / 9);
  run(1 / 60);
  return { hole, curtain, run };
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

test('what drives or floats opens as well', () => {
  for (const key of ['bus', 'railcar', 'ferry'] as const) {
    const o = place(key, 0, 0);
    // Across the picture, with the hole right behind it.
    o.setYaw(Math.PI / 2);
    o.z = 1 + 0.3 + ARCH[key].w / 2;
    const { curtain, run } = scene(1, o);
    expect(curtain.covered, key).toBeGreaterThan(0.2);
    expect(curtain.at(o), key).toBe(1);
    // It takes its opening along, but one that comes back elsewhere starts closed.
    o.x += 0.2;
    run(1 / 60);
    expect(curtain.at(o), key).toBe(1);
    o.x += 60;
    run(1 / 60);
    expect(curtain.at(o), key).toBe(0);
  }
});

test('a large hole has to be covered more than a small one, and what it can swallow never opens', () => {
  /** The smallest share that opens a tower which comes closer from the side. */
  const least = (r: number): number => {
    for (let x = r + ARCH.tower.w; x > 0; x -= r / 20) {
      const o = place('tower', x, south('tower', r));
      const { curtain } = scene(r, o);
      if (curtain.at(o) > 0) return curtain.covered;
    }
    return Infinity;
  };
  const [small, large] = [least(1), least(9)];
  expect(small).toBeGreaterThanOrEqual(0.2);
  expect(small).toBeLessThan(0.35);
  expect(large).toBeGreaterThanOrEqual(0.4);
  // Counted on a few points, so a straight wall takes it in steps.
  expect(large).toBeLessThan(0.65);
  const house = place('house', 0, south('house', 9));
  const { curtain, run } = scene(9, house);
  run(1);
  expect(curtain.at(house)).toBe(0);
});

test('what tips over or has been swallowed closes', () => {
  const o = place('house', 0, south('house', 1));
  const { curtain, run } = scene(1, o);
  o.qx = 0.3;
  run(1.2);
  expect(curtain.at(o)).toBe(0);
  o.qx = 0;
  run(1);
  expect(curtain.at(o)).toBe(1);
  o.slot = -1;
  run(1 / 60);
  expect(curtain.panes.length).toBe(0);
});
