/** Landmarks: which one the hole is near, and that the camera shows all of it without a jump, and comes back. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { corners, type Box } from '../src/sim/framing';
import { Lens } from '../src/sim/lens';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { NEAR, Sights, apart, boxOf, buildings } from '../src/sim/sights';
import { NULL_STAGE, World } from '../src/sim/world';
import { distances } from '../src/render/tour';
import { parts } from './cities';

const DT = 1 / 60;
const map = (name: string): CityMap => JSON.parse(readFileSync(`src/cities/${name}.json`, 'utf8')) as CityMap;
const messina = map('messina');
const gent = map('gent');

const SCREENS = { portrait: 390 / 844, landscape: 844 / 390 };
const church: Box = { front: 0.4, x: 0, z: -22, wide: 5, deep: 9, low: 0, high: 20, points: corners([], 0, -22, 0.4, 5, 9, 0, 20) };
const cathedral: Box = boxOf(buildings(messina.landmarks).find((b) => b.name === 'duomo')!, buildings(messina.landmarks).find((b) => b.name === 'duomo')!.parts, () => 0);
const subject = (x: number, z: number, r: number) => ({ x, z, r, vx: 0, vz: 0 });

/** The largest share of the way from the middle to an edge that any corner is away from the middle. */
function spread(lens: Lens, b: Box, aspect: number): number {
  const tanY = Math.tan((lens.fov * Math.PI) / 360);
  let most = 0;
  for (let k = 0; k < b.points.length; k += 3) {
    const [x, y] = seen(lens, b.points[k]!, b.points[k + 1]!, b.points[k + 2]!);
    most = Math.max(most, Math.abs(x) / (tanY * aspect), Math.abs(y) / tanY);
  }
  return most;
}

/** Where a place is in the picture, as slopes from its middle: to the right and up. */
function seen(lens: Lens, x: number, y: number, z: number): [number, number] {
  const [sin, cos] = [Math.sin(lens.pitch), Math.cos(lens.pitch)];
  const [south, east] = [Math.sin(lens.yaw), Math.cos(lens.yaw)];
  const [wx, dy, wz] = [x - lens.x, y - lens.y, z - lens.z];
  const [dx, dz] = [wx * east - wz * south, wx * south + wz * east];
  const ahead = -dy * sin - dz * cos;
  return [dx / ahead, (dy * cos - dz * sin) / ahead];
}

/** The share of the picture that a box around all of it takes up. */
function share(lens: Lens, b: Box, aspect: number): number {
  const tanY = Math.tan((lens.fov * Math.PI) / 360);
  const at = Array.from({ length: b.points.length / 3 }, (_, k) => seen(lens, b.points[k * 3]!, b.points[k * 3 + 1]!, b.points[k * 3 + 2]!));
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  return ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))) / (4 * tanY * tanY * aspect);
}

function settle(lens: Lens, h: ReturnType<typeof subject>, aspect: number, seconds: number, dt = DT): void {
  for (let t = 0; t < seconds; t += dt) lens.follow(h, dt, aspect);
}

describe('the camera at a landmark', () => {
  for (const [name, aspect] of Object.entries(SCREENS)) {
    for (const [what, box, h] of [
      ['a church in front of a small hole', church, subject(0, 0, 1.5)],
      ['a church behind a small hole', church, subject(3, -45, 1.5)],
      ['a cathedral beside a hole that has grown', cathedral, subject(0, 10, 5)],
      ['a cathedral south of it', cathedral, subject(60, -50, 5)],
    ] as const) {
      test(`shows all of ${what}, ${name}`, () => {
        const lens = new Lens();
        lens.cut(h);
        settle(lens, h, aspect, 0.1);
        const usual = { dist: lens.dist, y: lens.y, pitch: lens.pitch };
        lens.sight = box;
        settle(lens, h, aspect, 10);
        expect(lens.suits).toBe(true);
        expect(spread(lens, box, aspect)).toBeLessThan(0.97);
        expect(share(lens, box, aspect)).toBeLessThan(0.52);
        expect(lens.sees(h.x, h.z, h.r, 0, -h.r)).toBe(true);
        lens.sight = null;
        settle(lens, h, aspect, 12);
        expect(lens.dist).toBeCloseTo(usual.dist, 1);
        expect(lens.y).toBeCloseTo(usual.y, 1);
        expect(lens.pitch).toBeCloseTo(usual.pitch, 3);
        expect(lens.yaw).toBeCloseTo(0, 3);
      });
    }

    test(`stays where it is when a small hole is at a large one, ${name}`, () => {
      const h = subject(2, 6, 1);
      const [lens, plain] = [new Lens(), new Lens()];
      for (const l of [lens, plain]) l.cut(h);
      lens.sight = cathedral;
      for (const l of [lens, plain]) settle(l, h, aspect, 5);
      expect(lens.suits).toBe(false);
      for (const k of ['x', 'y', 'z', 'pitch', 'yaw', 'dist'] as const) expect(lens[k]).toBe(plain[k]);
    });

    test(`from every side it shows all or nothing, with the hole near the middle, ${name}`, () => {
      const tanY = Math.tan(((aspect < 1 ? 50 : 36) * Math.PI) / 360);
      for (const box of [church, cathedral]) {
        for (const r of [1, 2, 3, 5, 8]) {
          for (let k = 0; k < 12; k++) {
            const far = Math.hypot(box.wide, box.deep) + 6;
            const h = subject(box.x + Math.sin((k / 6) * Math.PI) * far, box.z + Math.cos((k / 6) * Math.PI) * far, r);
            const lens = new Lens();
            lens.cut(h);
            lens.sight = box;
            settle(lens, h, aspect, 9, 1 / 20);
            const [x, y] = seen(lens, h.x, 0, h.z);
            expect(Math.abs(x) / (tanY * aspect)).toBeLessThan(aspect < 1 ? 0.77 : 0.44);
            expect(Math.abs(y) / tanY).toBeLessThan(0.52);
            if (!lens.moved) continue;
            expect(spread(lens, box, aspect)).toBeLessThan(0.97);
            expect(share(lens, box, aspect)).toBeLessThan(0.52);
            expect(r / (lens.dist * tanY * Math.min(1, aspect))).toBeGreaterThan(0.044);
          }
        }
      }
    }, 20_000);
  }

  test('turns a little towards the front, and right stays right for whoever steers', () => {
    const h = subject(2, 6, 3.12);
    const lens = new Lens();
    lens.cut(h);
    settle(lens, h, SCREENS.landscape, 0.1);
    lens.sight = cathedral;
    let was = 0;
    for (let t = 0; t < 10; t += DT) {
      lens.follow(h, DT, SCREENS.landscape);
      // Softly: never more than a few degrees in a second.
      expect(Math.abs(lens.yaw - was) / DT).toBeLessThan(0.13);
      was = lens.yaw;
    }
    // Its front looks to the west, so the camera stands a little further there.
    expect(Math.sin(cathedral.front)).toBeLessThan(0);
    expect(lens.yaw).toBeLessThan(-0.15);
    expect(lens.yaw).toBeGreaterThan(-0.23);
    for (const [x, z] of [[1, 0], [0, -1]] as const) {
      const way = { x, z };
      lens.steer(way);
      const [a, b] = [seen(lens, h.x, 0, h.z), seen(lens, h.x + way.x * 0.1, 0, h.z + way.z * 0.1)];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      expect(Math.atan2(dy, dx)).toBeCloseTo(Math.atan2(-z, x), 0);
      expect(Math.hypot(way.x, way.z)).toBeCloseTo(1, 9);
    }
  });

  test('does not go to and fro where it only just fits', () => {
    const h = subject(2, 6, 1);
    const lens = new Lens();
    lens.cut(h);
    lens.sight = cathedral;
    let changes = 0;
    let was = false;
    for (let t = 0; t < 60; t += 1 / 30) {
      // A hole that grows past the size at which it fits, while somebody steers back and forth.
      h.r = 2 + t / 40;
      h.vx = Math.sin(t * 2) * 6;
      lens.follow(h, 1 / 30, SCREENS.landscape);
      if (lens.suits !== was) changes++;
      was = lens.suits;
    }
    expect(was).toBe(true);
    expect(changes).toBe(1);
  });

  test('leaves the picture alone when all of it is there already', () => {
    const h = subject(0, 0, 30);
    const lens = new Lens();
    lens.cut(h);
    settle(lens, h, 1.6, 0.1);
    const { x, y, z, pitch, dist } = lens;
    lens.sight = church;
    settle(lens, h, 1.6, 5);
    [lens.x - x, lens.y - y, lens.z - z, lens.pitch - pitch, lens.dist - dist].forEach((d) => expect(d).toBeCloseTo(0, 9));
  });

  test('goes there and back without a jump, also when another one takes its place', () => {
    const h = subject(0, 0, 3);
    const lens = new Lens();
    lens.cut(h);
    settle(lens, h, 0.5, 0.1);
    let speed = 0;
    for (let t = 0; t < 24; t += DT) {
      lens.sight = t < 6 ? church : t < 12 ? cathedral : t < 18 ? church : null;
      const was = { x: lens.x, y: lens.y, z: lens.z, pitch: lens.pitch };
      lens.follow(h, DT, 0.5);
      const now = Math.hypot(lens.x - was.x, lens.y - was.y, lens.z - was.z) / DT;
      expect(Math.abs(now - speed)).toBeLessThan(12);
      expect(Math.abs(lens.pitch - was.pitch)).toBeLessThan(0.004);
      speed = now;
    }
  });

  test('is the same with many pictures per second and with few', () => {
    const h = subject(0, 0, 3);
    const [a, b] = [new Lens(), new Lens()];
    for (const [lens, dt] of [[a, 1 / 120], [b, 1 / 20]] as const) {
      lens.cut(h);
      lens.sight = church;
      settle(lens, h, 1, 1.9999, dt);
    }
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.5);
  });
});

describe('landmarks of real cities', () => {
  test('the parts of the cathedral are one building', () => {
    const all = buildings(messina.landmarks);
    const parts = messina.landmarks.filter((m) => m[0].startsWith('duomo')).length;
    expect(all.find((b) => b.name === 'duomo')!.parts).toHaveLength(parts);
    expect(all.filter((b) => b.name === null).map((b) => b.kind).sort()).toEqual(['alemanna', 'altarino', 'banyan', 'banyan', 'catalani', 'harbourtower', 'orion', 'zancafront']);
  });

  test('the three pieces of San Giuliano are one church, seen from the square to its north', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'giuliano')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['giulianoapse', 'giulianocross', 'giulianofront']);
    expect(Math.cos(church.front)).toBeLessThan(-0.99);
  });

  test('San Francesco is one church of three pieces, its front to the west', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'francesco')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['francescoapse', 'francescofront', 'francesconave']);
    expect(Math.sin(church.front)).toBeLessThan(-0.9);
  });

  test('Montalto is one church of two pieces, seen from the east', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'montalto')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['montaltobody', 'montaltofront']);
    expect(Math.sin(church.front)).toBeGreaterThan(0.99);
  });

  test('a garden is known by the grotto in its middle, under its own name', () => {
    const garden = buildings(messina.landmarks).find((b) => b.name === 'mazzini')!;
    expect(garden.parts.map((p) => p.key)).toEqual(['rockgrotto']);
  });

  test('San Giovanni di Malta has its court gate, and the Prefecture is one building that looks east', () => {
    const all = buildings(messina.landmarks);
    expect(all.find((b) => b.name === 'malta')!.parts.map((p) => p.key).sort()).toEqual(['maltachurch', 'maltagate']);
    const palace = all.find((b) => b.name === 'prefettura')!;
    expect(palace.parts).toHaveLength(messina.landmarks.filter((m) => m[0].startsWith('prefett')).length);
    expect(Math.sin(palace.front)).toBeGreaterThan(0.99);
  });

  test('the Carmine is one church of five pieces that looks south', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'carmine')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['carmineback', 'carmineconvent', 'carminecross', 'carminefront', 'carminetower']);
    expect(Math.cos(church.front)).toBeGreaterThan(0.95);
  });

  test("Sant'Antonio is one church of three pieces that looks north-east", () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'antonio')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['antonioapse', 'antoniofront', 'antonionave']);
    expect(Math.sin(church.front)).toBeGreaterThan(0.4);
    expect(Math.cos(church.front)).toBeLessThan(-0.7);
  });

  test('Santa Caterina is one church of five pieces that looks south-east', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'caterina')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['caterinaback', 'caterinadome', 'caterinafront', 'caterinanave', 'caterinatower']);
    expect(Math.sin(church.front)).toBeGreaterThan(0.7);
    expect(Math.cos(church.front)).toBeGreaterThan(0.4);
  });

  test('the Santissimo Salvatore is one church of four pieces that looks east', () => {
    const church = buildings(messina.landmarks).find((b) => b.name === 'salvatore')!;
    expect(church.parts.map((p) => p.key).sort()).toEqual(['salvatoreback', 'salvatoredome', 'salvatorefront', 'salvatorenave']);
    expect(Math.sin(church.front)).toBeGreaterThan(0.8);
    expect(Math.cos(church.front)).toBeGreaterThan(0.2);
  });

  test('every part of a church in Gent belongs to its own one', () => {
    const all = buildings(gent.landmarks);
    expect(all.filter((b) => b.name).map((b) => b.name).sort()).toEqual(['baafs', 'belfort', 'castle', 'meathall', 'michiels', 'niklaas']);
    const gothic = gent.landmarks.filter((m) => m[0].startsWith('gothic')).length;
    expect(all.flatMap((b) => b.parts).filter((p) => p.key.startsWith('gothic'))).toHaveLength(gothic);
    // Only one of them has each tower.
    for (const key of ['niklaastower', 'baafstower', 'gothicstump']) expect(all.filter((b) => b.parts.some((p) => p.key === key))).toHaveLength(1);
  });

  const world = (): World => new World(1, NULL_STAGE, new RealPlan(messina, 1, false, parts()));

  test('it is found close by, and kept until the hole is well away', () => {
    const sights = new Sights(world());
    const at = (x: number, z: number): string | undefined => {
      sights.update(1, { x, z, r: 1.5 });
      return sights.now?.id;
    };
    expect(at(150, -60)).toBeUndefined();
    expect(at(12, 22)).toBe('duomo');
    const { now } = sights;
    const span = NEAR.out + NEAR.more * 1.5;
    // To and fro at the border nothing changes.
    let z = -40;
    while (apart(now!, 70, z) < NEAR.in + NEAR.radii * 1.5 + 2) z -= 1;
    expect(apart(now!, 70, z)).toBeLessThan(span);
    expect(at(70, -45)).toBe('duomo');
    for (let k = 0; k < 6; k++) expect(at(70, z + (k % 2) * 3)).toBe('duomo');
    expect(at(70, z - 20)).toBeUndefined();
    // On the way back it has to come closer first.
    expect(at(70, z)).toBeUndefined();
  });

  test('it is over when most of it has been eaten', () => {
    const w = world();
    w.stream(60, 0, 120, Infinity);
    const sights = new Sights(w);
    const h = { x: 60, z: -45, r: 8 };
    sights.update(1, h);
    expect(sights.now?.id).toBe('duomo');
    const whole = sights.now!;
    for (const c of w.chunks.values()) c.objs.forEach((o, i) => o && o.arch.key === 'duomotower' && (c.objs[i] = null));
    sights.update(1, h);
    expect(sights.now!.high).toBeLessThan(whole.high - 20);
    for (const c of w.chunks.values()) c.objs.forEach((o, i) => o && o.arch.key.startsWith('duomo') && o.arch.key !== 'duomoapse' && (c.objs[i] = null));
    sights.update(1, h);
    expect(sights.now?.id).not.toBe('duomo');
  });
});

test('on the way around, all of the building is in the picture from every side', () => {
  const s = { ...cathedral, id: 'duomo', name: 'duomo', kind: 'duomofront' } as const;
  for (const aspect of Object.values(SCREENS)) {
    const tanY = Math.tan((aspect < 1 ? 25 : 18) * (Math.PI / 180));
    const far = distances(s, 0.45, tanY * aspect, tanY);
    expect(Math.max(...far)).toBeLessThanOrEqual(330);
    far.forEach((d, k) => expect(Math.abs(d - far[(k + 1) % far.length]!), 'no jumps').toBeLessThan(14));
  }
});
