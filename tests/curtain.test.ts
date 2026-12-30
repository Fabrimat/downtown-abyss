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
  /** The smallest share that opens a building which comes closer from the side. */
  const least = (r: number, key: ArchKey): number => {
    for (let x = r + ARCH[key].w; x > 0; x -= r / 20) {
      const o = place(key, x, south(key, r));
      const { curtain } = scene(r, o);
      if (curtain.at(o) > 0) return curtain.covered;
    }
    return Infinity;
  };
  const [small, large] = [least(1, 'house'), least(9, 'tower')];
  expect(small).toBeGreaterThanOrEqual(0.3);
  expect(small).toBeLessThan(0.4);
  expect(large).toBeGreaterThanOrEqual(0.45);
  // Counted on a few points, so a straight wall takes it in steps.
  expect(large).toBeLessThan(0.65);
  const house = place('house', 0, south('house', 9));
  const { curtain, run } = scene(9, house);
  run(1);
  expect(curtain.at(house)).toBe(0);
});

test('a tower that reaches up to the camera goes as a whole, and comes back once the camera has left it', () => {
  // Beside the hole, so it covers nothing. The camera stands right next to its upper floors.
  const o = place('tower', 0, 0);
  const lens = new Lens(land);
  lens.cut({ x: 0, z: 0, r: 1, vx: 0, vz: 0 });
  lens.follow({ x: 0, z: 0, r: 1, vx: 0, vz: 0 }, 0, 16 / 9);
  Object.assign(o, { x: 1.5 + ARCH.tower.w / 2, z: lens.z });
  const { curtain, run } = scene(1, o);
  expect(lens.y).toBeLessThan(ARCH.tower.h);
  expect(curtain.gone(o)).toBe(1);
  expect(curtain.at(o)).toBe(0);
  expect(curtain.covered).toBe(0);
  // A little further away than where it goes it stays away, or it would come and go at that line.
  o.x += 4 - 0.1;
  run(1);
  expect(curtain.gone(o)).toBe(1);
  expect(scene(1, o).curtain.gone(o)).toBe(0);
  // A jump of more than 4 m would be another tower.
  o.x += 3.5;
  run(1 / 60);
  expect(curtain.gone(o)).toBeGreaterThan(0.9);
  run(1);
  expect(curtain.gone(o)).toBe(0);
  expect(curtain.panes.length).toBe(0);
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

test('a tower goes as well when it is too small to hide the hole', () => {
  const { veil } = crowd('spire', []);
  const r = veil.behind + 1;
  const lens = new Lens(land);
  lens.cut({ x: 0, z: 0, r, vx: 0, vz: 0 });
  lens.follow({ x: 0, z: 0, r, vx: 0, vz: 0 }, 0, 16 / 9);
  const o = place('spire', 0, 0);
  // Tall enough to reach the camera of such a large hole.
  o.sy = (lens.y + 10) / ARCH.spire.h;
  Object.assign(o, { x: 1.5 + ARCH.spire.w / 2, z: lens.z });
  const { curtain } = scene(r, o);
  expect(curtain.gone(o)).toBe(1);
  expect(curtain.at(o)).toBe(0);
});

test('the opening is small while a part of the hole can be seen, and large when it is covered', () => {
  const whole = scene(1, place('house', 0, south('house', 1)));
  whole.run(1);
  expect(whole.curtain.covered).toBe(1);
  expect(whole.curtain.need).toBeCloseTo(1, 1);
  // Over the corner of the house.
  for (let x = ARCH.house.w; x > 0; x -= 0.05) {
    const { curtain, run } = scene(1, place('house', x, south('house', 1)));
    run(1);
    if (curtain.covered < 0.45) continue;
    expect(curtain.covered).toBeLessThan(0.65);
    expect(curtain.need).toBeLessThan(0.05);
    return;
  }
  expect.unreachable();
});

test('a ship with one end at the camera does not vanish', () => {
  // A small hole, whose camera is not much higher than the bridge at the stern.
  const lens = new Lens(land);
  const hole = { x: 0, z: 0, r: 1, vx: 0, vz: 0 };
  lens.cut(hole);
  lens.follow(hole, 0, 16 / 9);
  expect(lens.y).toBeLessThan(ARCH.containership.h * 1.3);
  const goes = (key: ArchKey, z: number): number => {
    const o = place(key, 0, z);
    const curtain = new Curtain((q) => q.y);
    curtain.update([crowd(key, [o])], land, lens, hole, 1 / 60);
    return curtain.gone(o);
  };
  // The bridge is 48 m behind the middle.
  for (let z = -60; z <= 60; z += 4) expect(goes('containership', lens.z + 48 + z), `${z} m`).toBe(0);
  // Something short in the same place goes as a whole.
  expect(goes('tower', lens.z)).toBeGreaterThan(0);
});

test('the deck of a bridge and the roof of a tunnel open over a hole below them', () => {
  const deck = place('roadspan', 0, 0);
  deck.y = 5.6;
  const bridge = scene(3.4, deck);
  expect(bridge.curtain.at(deck)).toBe(1);
  // Not over one that is somewhere beside it.
  const far = place('roadspan', 14, -16);
  far.y = 5.6;
  expect(scene(3.4, far).curtain.at(far)).toBe(0);
  const roof = place('gallery', 0, 6);
  expect(scene(3.4, roof).curtain.at(roof)).toBe(1);
});
