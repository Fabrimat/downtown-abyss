/** Inside a church: it opens for a small hole only, everything in it can be eaten once, and from outside it stays what it was. */
import { beforeAll, describe, expect, test } from 'vitest';
import { buildModel, buildPiece } from '../src/render/geometry';
import { WORLD } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { INSIDE, PIECES, SMALL, type Piece } from '../src/sim/rooms';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { empty } from './places';

const SEED = 7;
const DT = 1 / 30;
let church: { x: number; z: number; yaw: number; size: number };

/** From the middle of the building to the map. */
const at = (a: number, b: number): { x: number; z: number } => {
  const { x, z, yaw, size } = church;
  const [cos, sin] = [Math.cos(yaw) * size, Math.sin(yaw) * size];
  return { x: x + a * cos + b * sin, z: z + b * cos - a * sin };
};

const run = (r: number, a: number, b: number): Game => {
  const g = empty({ seed: SEED, r, ...at(a, b), mode: 'sated' });
  g.density = 0;
  g.cards = false;
  return g;
};
const put = (g: Game, a: number, b: number, seconds = 0.5): void => {
  Object.assign(g.hole, at(a, b), { vx: 0, vz: 0 });
  for (let t = 0; t < seconds; t += DT) {
    g.update(DT, 0, 0);
    Object.assign(g.hole, at(a, b), { vx: 0, vz: 0 });
  }
};
const standing = (g: Game): Obj | undefined => g.world.chunkAt(church.x, church.z)!.objs.find((o) => o?.arch.key === 'church' && Math.hypot(o.x - church.x, o.z - church.z) < 0.1) ?? undefined;
const left = (g: Game): number => g.rooms.things.filter(Boolean).length;

beforeAll(() => {
  const g = empty({ seed: SEED });
  const { cutter, land } = g.world;
  search: for (let n = 0; n < 60; n++) {
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== n || !land.level(i, j)) continue;
        const it = cutter.cut(i, j).items.find((k) => k.arch === ARCH.church);
        if (!it || ![-12, 12].every((d) => land.level(Math.floor((it.x + d) / CH), Math.floor((it.z + d) / CH)))) continue;
        church = { x: it.x, z: it.z, yaw: it.yaw, size: it.sx };
        break search;
      }
    }
  }
}, 60_000);

describe('a church', () => {
  test('is made ready for a small hole that is close, and open once that is inside', () => {
    const g = run(1, 0, 17);
    put(g, 0, 17);
    expect(standing(g)!.arch).toBe(PIECES[0]);
    expect(g.rooms.things).toHaveLength(INSIDE.length);
    expect(g.rooms.inside).toBe(false);
    expect(g.rooms.lifted.size).toBe(0);
    // Through the door, and up to the steps.
    for (const b of [8, 6, 4.8, -5]) {
      put(g, 0, b, 0.3);
      expect(g.rooms.inside, `${b}`).toBe(true);
    }
    const names = [...g.rooms.lifted].map((o) => (o.arch as Piece).name);
    expect(names).toContain('roof');
    // Two or three walls stay, as the background.
    expect(names.length).toBeGreaterThan(1);
    expect(names.length).toBeLessThan(4);
  });

  test('is one bite for a large one, as it always was', () => {
    const g = run(SMALL.in + 0.5, 0, 14);
    put(g, 0, 0, 1);
    expect(standing(g)!.arch).toBe(ARCH.church);
    expect(g.rooms.inside).toBe(false);
  });

  test('gives away what stands in it one by one, and it stays gone', () => {
    const g = run(1.1, 0, 14);
    put(g, 0, 14);
    const before = g.score;
    put(g, 2.25, 1.15, 1.5);
    put(g, 2.25, -1.55, 1.5);
    const some = left(g);
    expect(some).toBeLessThan(INSIDE.length - 1);
    expect(some).toBeGreaterThan(INSIDE.length / 2);
    expect(g.score).toBeGreaterThan(before);
    // It is put back in one piece when the hole has gone, and has not grown anything new later.
    put(g, 0, 60, 2);
    expect(standing(g)!.arch).toBe(ARCH.church);
    expect(g.rooms.things).toHaveLength(0);
    put(g, 0, 16);
    expect(left(g)).toBe(some);
    const from = JSON.parse(JSON.stringify(g.freeze(WORLD))) as Frozen;
    const back = new Game({ seed: SEED, ...at(0, 16), mass: 0, mode: 'sated', from, hooks: { ...NO_HOOKS } });
    back.range = 120;
    back.prepare();
    put(back, 0, 16);
    expect(left(back)).toBe(some);
  });

  test('nothing is taken through a wall from outside', () => {
    const g = run(1.2, 7, 0);
    put(g, 5.9, 0, 1.5);
    expect(g.rooms.inside).toBe(false);
    expect(left(g)).toBe(INSIDE.length);
  });

  test('what stood inside stays when somebody else brings the building down', () => {
    const g = run(1, 0, 16);
    put(g, 0, 16);
    const pews = g.rooms.things.filter((o) => o?.arch.key === 'pew') as Obj[];
    g.world.destroy(standing(g)!);
    put(g, 0, 16, 0.1);
    expect(g.rooms.things).toHaveLength(0);
    for (const o of pews) expect(o.state).toBe(State.Still);
    for (const o of pews) expect(g.world.strays).toContain(o);
  });
});

test('the pieces look like the building they replace', () => {
  const box = (geometry: ReturnType<typeof buildModel>['geometry'], x = 0, z = 0): number[] => {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return [min.x + x, min.y, min.z + z, max.x + x, max.y, max.z + z];
  };
  const whole = box(buildModel('church').geometry);
  const parts = PIECES.map((p) => box(buildPiece(p).geometry, ...p.at));
  for (let k = 0; k < 6; k++) {
    const all = parts.map((p) => p[k]!);
    // The leaves of the door stand out to the front.
    expect(Math.abs((k < 3 ? Math.min(...all) : Math.max(...all)) - whole[k]!)).toBeLessThan(k === 5 ? 0.9 : 0.15);
  }
});
