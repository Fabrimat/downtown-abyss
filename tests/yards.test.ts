/** Yards below the streets of Messina: the ground of the old city around the Catalani and behind the Duomo, and around Santa Maria Alemanna. And terraces above them: Montalto and Cristo Re. */
import { describe, expect, it } from 'vitest';
import { LAYER, drape } from '../src/render/drape';
import { CityStage } from '../src/render/stage';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { LAYERS } from '../src/sim/plan/ground';
import { RealPlan } from '../src/sim/plan/real';
import { along, away } from '../src/sim/plan/shape';
import { CH, inYard, type Yard } from '../src/sim/terrain';
import { pack, unpack } from '../src/cities/heights';
import { everything, messina as map, parts } from './cities';

const plan = new RealPlan(map, 7, false, parts());
const land = plan.land();
const all = land.yards;
/** Below the streets, and above them. */
const yards = all.slice(0, 4);
const raised = all.slice(4);
/** How far the street is above the floor, at least and at most. Around the Alemanna the land falls from west to east. */
const DEPTHS = [[1.7, 3.5], [1.7, 3.5], [1.7, 3.5], [0.5, 3.2]] as const;

/** Places in a yard and right beside it, on a net of half a metre. */
function* around({ pts }: Yard): Generator<[number, number]> {
  const xs = pts.filter((_, k) => k % 2 === 0);
  const zs = pts.filter((_, k) => k % 2 === 1);
  for (let x = Math.min(...xs) - 6; x < Math.max(...xs) + 6; x += 0.5) for (let z = Math.min(...zs) - 6; z < Math.max(...zs) + 6; z += 0.5) yield [x, z];
}

describe('a yard below the streets', () => {
  it('is there four times, with a level floor and the street well above it', () => {
    expect(yards).toHaveLength(4);
    for (const [n, y] of yards.entries()) {
      for (const [x, z] of around(y)) {
        const within = inYard(y, x, z);
        const deep = land.streets(x, z) - y.floor;
        if (within) {
          expect(land.ground(x, z)).toBe(y.floor);
          expect(land.steepness(x, z)).toBe(0);
          expect(deep, `${x}, ${z}`).toBeGreaterThan(DEPTHS[n]![0]);
          expect(deep, `${x}, ${z}`).toBeLessThan(DEPTHS[n]![1]);
        } else {
          expect(land.ground(x, z)).toBe(land.streets(x, z));
          // The streets beside it do not lean into it.
          expect(land.steepness(x, z), `${x}, ${z}`).toBeLessThan(0.12);
        }
      }
    }
  });

  it('is a place where a house at its edge stands on the street', () => {
    const stage = new CityStage();
    const game = new Game({ seed: 7, plan: new RealPlan(map, 7, false, parts()), stage, x: 146, z: -34, mass: 60 });
    game.range = 150;
    game.prepare();
    const high = stage.pools.flatMap((p) => [...p.objs].filter((o) => o.arch === ARCH.duomoapse || o.arch === ARCH.duomotransept).map((o) => p.mesh.instanceMatrix.array[o.slot * 16 + 13]!));
    expect(high).toHaveLength(5);
    for (const y of high) expect(y).toBeGreaterThan(2.7);
    for (const y of high) expect(y).toBeLessThan(3.4);
  });

  it('has no corner that points inwards', () => {
    for (const { pts } of all) {
      for (let k = 0; k < pts.length; k += 2) {
        const [a, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map((q) => pts[(k + q) % pts.length]!) as [number, number, number, number, number, number];
        expect((c - a) * (f - d) - (d - b) * (e - c)).toBeGreaterThan(0);
      }
    }
  });

  it('is drawn without a gap, with upright walls that look down', () => {
    const cutter = new Cutter(plan, land);
    let walls = 0;
    let floor = 0;
    for (const y of all) {
      for (let cx = Math.floor((y.pts[0]! - 60) / CH); cx <= Math.floor((y.pts[0]! + 60) / CH); cx++) {
        for (let cz = Math.floor((y.pts[1]! - 60) / CH); cz <= Math.floor((y.pts[1]! + 60) / CH); cz++) {
          if (!land.touches(y, cx, cz)) continue;
          const tile = cutter.cut(cx, cz);
          const polys: number[] = [];
          for (let q = 0; q < tile.polys.length; q += 5 + tile.polys[q]! * 2) if (tile.polys[q + 1] === 0) polys.push(...tile.polys.slice(q, q + 5 + tile.polys[q]! * 2));
          drape.build({ ...tile, polys, walls: [], drifts: [] }, land, cx, cz);
          const { pos, index } = drape;
          let area = 0;
          for (let t = 0; t < drape.count; t += 3) {
            const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => pos[index[t + k]! * 3 + q]!)) as [number[], number[], number[]];
            const flat = -((b[0]! - a[0]!) * (c[2]! - a[2]!) - (c[0]! - a[0]!) * (b[2]! - a[2]!)) / 2;
            const [mx, mz] = [(a[0]! + b[0]! + c[0]!) / 3 + cx * CH, (a[2]! + b[2]! + c[2]!) / 3 + cz * CH];
            const high = (a[1]! + b[1]! + c[1]!) / 3;
            if (Math.abs(flat) < 1e-4 && Math.max(a[1]!, b[1]!, c[1]!) - Math.min(a[1]!, b[1]!, c[1]!) > 0.1) {
              // Another wall close by, which is none of its edge, has its own test.
              if (away([...y.pts, y.pts[0]!, y.pts[1]!], mx, mz) > 1) continue;
              // A little further along the direction in which it looks is the yard.
              const n = [(b[1]! - a[1]!) * (c[2]! - a[2]!) - (b[2]! - a[2]!) * (c[1]! - a[1]!), (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)] as const;
              const d = Math.hypot(...n);
              const [ahead, behind] = [1, -1].map((s) => land.ground(mx + ((s * n[0]) / d) * 0.1, mz + ((s * n[1]) / d) * 0.1)) as [number, number];
              expect(behind, `${mx}, ${mz}`).toBeGreaterThan(ahead);
              walls += d / 2;
              continue;
            }
            // The very end of a wall, where it is hardly higher than the ground.
            if (Math.abs(flat) < 1e-4) continue;
            expect(flat).toBeGreaterThan(-1e-6);
            area += flat;
            const above = high - land.ground(mx, mz);
            expect(above, `${mx}, ${mz}`).toBeGreaterThan(-0.002);
            expect(above, `${mx}, ${mz}`).toBeLessThan(LAYER * LAYERS + 0.002);
            if (inYard(y, mx, mz)) floor += flat;
          }
          expect(area).toBeCloseTo(CH * CH, 1);
        }
      }
    }
    // About 1100 and 800 square metres, and walls all around.
    expect(floor).toBeGreaterThan(1500);
    expect(walls).toBeGreaterThan(500);
  });

  it('has a rail along the street, and the church stands on its floor', () => {
    const cutter = new Cutter(plan, land);
    const items = [0, 1, 2, 3].flatMap((i) => [-1, 0, 1, 2].flatMap((j) => cutter.cut(i, j).items));
    const rails = items.filter((it) => it.arch === ARCH.yardrail);
    expect(rails.length).toBeGreaterThan(40);
    for (const r of rails.filter((r) => ![...raised, ...land.strips].some((y) => inYard(y, r.x, r.z, 1)))) expect(yards.some((y) => inYard(y, r.x, r.z, 0.6)) && !yards.some((y) => inYard(y, r.x, r.z))).toBe(true);
    const church = items.find((it) => it.arch === ARCH.catalani)!;
    expect(land.ground(church.x, church.z)).toBe(yards[1]!.floor);
    const [w, d] = [church.arch.w / 2, church.arch.d / 2];
    for (const [a, b] of [[-w, -d], [w, -d], [w, d], [-w, d]] as const) {
      expect(inYard(yards[1]!, church.x + a * Math.cos(church.yaw) + b * Math.sin(church.yaw), church.z - a * Math.sin(church.yaw) + b * Math.cos(church.yaw))).toBe(true);
    }
    expect(items.filter((it) => it.arch === ARCH.yardsteps)).toHaveLength(2);
  });

  it('holds Santa Maria Alemanna with its garden, closed by a wall with a rail at street level', () => {
    const cutter = new Cutter(plan, land);
    const items = [2, 3, 4].flatMap((i) => [5, 6, 7, 8].flatMap((j) => cutter.cut(i, j).items));
    const yard = yards[3]!;
    const church = items.find((it) => it.arch === ARCH.alemanna)!;
    const [w, d] = [church.arch.w / 2, church.arch.d / 2];
    for (const [a, b] of [[-w, -d], [w, -d], [w, d], [-w, d]] as const) {
      expect(inYard(yard, church.x + a * Math.cos(church.yaw) + b * Math.sin(church.yaw), church.z - a * Math.sin(church.yaw) + b * Math.cos(church.yaw))).toBe(true);
    }
    for (const kind of [ARCH.lamp, ARCH.hydrant, ARCH.bin, ARCH.planter]) expect(items.filter((it) => it.arch === kind && inYard(yard, it.x, it.z)), kind.key).toEqual([]);
    const walls = items.filter((it) => it.arch === ARCH.wallrail);
    expect(walls).toHaveLength(28);
    for (const r of walls) expect(!inYard(yard, r.x, r.z) && inYard(yard, r.x, r.z, 0.6)).toBe(true);
    for (const kind of [ARCH.cycad, ARCH.olive, ARCH.oldwall, ARCH.stonebasin]) {
      const found = items.filter((it) => it.arch === kind);
      expect(found.length, kind.key).toBeGreaterThan(0);
      for (const it of found) expect(inYard(yard, it.x, it.z), `${kind.key} ${it.x}, ${it.z}`).toBe(true);
    }
  });

  it('may lie above the streets: there the walls are high, and no street runs over an edge that is not level', () => {
    expect(raised).toHaveLength(2);
    const [montalto, cristo] = raised as [Yard, Yard];
    const drops = (y: Yard): number[] => [...around(y)].filter(([x, z]) => inYard(y, x, z) && !inYard(y, x, z, -0.8)).map(([x, z]) => y.floor - land.streets(x, z));
    expect(Math.max(...drops(montalto))).toBeGreaterThan(5);
    expect(Math.max(...drops(cristo))).toBeGreaterThan(10);
    expect(Math.min(...drops(cristo))).toBeGreaterThan(2);
    for (const l of everything(plan).net.lines) {
      if (l.kind === 'shore') continue;
      for (let s = 1; s < l.length; s += 1) {
        const [ax, az] = along(l.pts, s - 1);
        const [bx, bz] = along(l.pts, s);
        for (const y of all) if (inYard(y, ax, az) !== inYard(y, bx, bz)) expect(Math.abs(y.floor - land.streets(bx, bz)), `${bx}, ${bz}`).toBeLessThan(0.5);
      }
    }
  });

  it('lets the hole go down and out again, and eat what is in there', () => {
    const game = new Game({ seed: 7, plan: new RealPlan(map, 7, false, parts()), mass: 900, x: 143, z: 4 });
    const was = game.world.land.yard(game.hole.x, game.hole.z);
    const go = (dx: number, until: () => boolean): void => {
      for (let t = 0; t < 40 && !until(); t += 1 / 30) {
        if (game.choice) game.choose(game.choice[0]!);
        game.update(1 / 30, dx, 0);
      }
    };
    expect(was).toBeNull();
    go(-1, () => game.hole.x < 126);
    expect(game.world.land.yard(game.hole.x, game.hole.z)).not.toBeNull();
    go(1, () => game.hole.x > 143);
    expect(game.world.land.yard(game.hole.x, game.hole.z)).toBeNull();
  });
});

describe('packed heights', () => {
  it('come out as they went in', () => {
    const v = Array.from({ length: 64 }, (_, k) => (k * 7919) % 3 === 0 ? 1900 - k : (k * 37) % 90);
    expect([...unpack(pack(v), 64)]).toEqual(v);
    expect(pack(v)).not.toMatch(/["\\\\]/);
  });
});
