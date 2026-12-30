/** No area may ever be empty, and what lives on the fields behaves: it stays on its ground, runs away and counts. */
import { describe, expect, test } from 'vitest';
import { TETHER } from '../src/sim/animals';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import type { Game } from '../src/sim/game';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { CIVIC } from '../src/sim/plan/civic';
import { spotOf } from '../src/sim/plan/dam';
import type { Area } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, centroid } from '../src/sim/plan/shape';
import { away, inside } from '../src/sim/plan/shape';
import { siteOf } from '../src/sim/plan/site';
import { VILLAGES } from '../src/sim/plan/villages';
import { DEEP, HALF } from '../src/sim/plan/zoo';
import { lengthOf, onRound } from '../src/sim/rounds';
import { CH, WATER } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import { DT, empty, massFor } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,7,11,31').split(',').map(Number);

/**
 * The least there has to be: things in an average square of 56 by 56 metres, the share of squares
 * that may be nearly bare, and meals in a square for a hole of each size. Streets with traffic need
 * fewer, since vans and buses come on top. Open water has its own life.
 */
const LEAST: Readonly<Record<Exclude<Area, 'water' | 'shore'>, readonly [mean: number, bare: number, meals: number]>> = {
  suburbs: [50, 0.01, 1.5],
  oldtown: [70, 0.02, 0.4],
  downtown: [50, 0.02, 0.4],
  park: [50, 0.01, 2],
  village: [25, 0.02, 1.2],
  fishing: [30, 0.02, 1.2],
  beach: [22, 0.03, 1.5],
  harbour: [35, 0.02, 1.5],
  industrial: [25, 0.02, 1],
  fields: [55, 0.01, 1.5],
  meadow: [30, 0.01, 2],
  forest: [70, 0.01, 2],
  mountain: [30, 0.04, 2],
  food: [90, 0.02, 0.4],
  camping: [30, 0.03, 2],
  power: [25, 0.03, 0.8],
  wind: [20, 0.04, 0.8],
  solar: [20, 0.04, 0.8],
  landfill: [30, 0.03, 1],
  site: [30, 0.02, 0.5],
  hospital: [35, 0.02, 1],
  precinct: [35, 0.02, 1],
  firestation: [35, 0.02, 1],
  prison: [20, 0.04, 0.8],
  school: [35, 0.02, 1],
  sports: [25, 0.03, 0.8],
  cemetery: [45, 0.02, 1],
  airfield: [15, 0.05, 0.8],
  walled: [35, 0.02, 0.8],
  alpine: [35, 0.02, 0.8],
  yule: [35, 0.02, 0.8],
  dam: [20, 0.04, 0.8],
  funfair: [30, 0.03, 1],
  launch: [25, 0.04, 0.8],
  mall: [30, 0.04, 1],
  bureau: [25, 0.04, 0.8],
  branch: [25, 0.04, 0.8],
  stadium: [25, 0.04, 0.8],
  zoo: [25, 0.04, 0.8],
};
/** Small, and only here and there: every one of them is looked at. */
const RARE: ReadonlySet<Area> = new Set<Area>(['beach', 'fishing', 'food', 'camping', 'dam', 'funfair', 'launch', 'mall', 'bureau', 'branch', 'stadium', ...CIVIC, ...VILLAGES]);
const STATIONS: ReadonlySet<Area> = new Set<Area>(['power', 'wind', 'solar', 'prison']);
const SIZES = [
  ['the smallest hole', 0, 0.8],
  ['a hole of 1 to 2 m', 0.8, 1.6],
  ['a hole of 2 to 4 m', 1.6, 4],
] as const;

describe('no area is ever empty', () => {
  const seen = new Map<string, Tile[]>();
  for (const seed of SEEDS) {
    const plan = new Plan(seed, true);
    const cutter = new Cutter(plan, new Land(plan));
    const look = (cx: number, cz: number): void => {
      const a = cutter.areaAt((cx + 0.5) * CH, (cz + 0.5) * CH);
      // See below.
      if (!a || a === 'zoo') return;
      let list = seen.get(a);
      if (!list) seen.set(a, (list = []));
      list.push(cutter.cut(cx, cz));
    };
    for (let cx = -36; cx < 36; cx += 3) for (let cz = -36; cz < 36; cz += 3) look(cx, cz);
    // Beaches are narrow, and many other places small.
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const f = plan.face(i, j);
        for (const b of f.net.blocks) {
          const area = f.area.get(b.id);
          if (!area || !RARE.has(area)) continue;
          const [x, z] = centroid(b.pts);
          look(Math.floor(x / CH), Math.floor(z / CH));
          // There are only a few prisons and stations of each kind, but they are large: every square of them.
          if (STATIONS.has(area)) {
            const xs = b.pts.filter((_, n) => n % 2 === 0).map((u) => Math.floor(u / CH));
            const zs = b.pts.filter((_, n) => n % 2 === 1).map((v) => Math.floor(v / CH));
            for (let u = Math.min(...xs); u <= Math.max(...xs); u++) {
              for (let v = Math.min(...zs); v <= Math.max(...zs); v++) if (inside(b.pts, (u + 0.5) * CH, (v + 0.5) * CH)) look(u, v);
            }
          }
          // Hardly any city has more than two of these.
          if (b.dam) for (let d = 20; d < b.dam.deep; d += CH) for (const a of [-16, 16]) look(...(spotOf(b.dam, a, d).map((v) => Math.floor(v / CH)) as [number, number]));
          if (b.pad) for (const u of [-34, 26]) for (const v of [20, 60]) look(...(siteOf(b.pad, u, v).map((v) => Math.floor(v / CH)) as [number, number]));
          if (b.office) for (const u of [-12, 12]) for (const v of [8, 28]) look(...(siteOf(b.office, u, v).map((v) => Math.floor(v / CH)) as [number, number]));
          if (b.mall) for (const u of [-28, 28]) for (const v of [14, 54]) look(...(siteOf(b.mall, u, v).map((v) => Math.floor(v / CH)) as [number, number]));
          if (b.arena) for (const u of [-20, 20]) for (const v of [30, 60]) look(...(siteOf(b.arena, u, v).map((v) => Math.floor(v / CH)) as [number, number]));
          for (const { line, ahead } of b.ring) {
            if (line.kind !== 'shore' || area !== 'beach') continue;
            for (let s = 30; s < line.length; s += 60) {
              const [px, pz, dx, dz] = along(line.pts, s);
              const o = ahead ? 18 : -18;
              look(Math.floor((px - dz * o) / CH), Math.floor((pz + dx * o) / CH));
            }
          }
        }
      }
    }
    // Mountains are rare and further out.
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        const m = (seen.get('mountain')?.length ?? 0) < 150 ? plan.macro.massif(i, j) : null;
        if (!m) continue;
        const [x, z] = [Math.floor(m.x / CH), Math.floor(m.z / CH)];
        for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) look(x + a, z + b);
      }
    }
  }

  // Hardly any city has a zoo, so these come from more cities, each square once.
  const zoos: Tile[] = [];
  seen.set('zoo', zoos);
  for (let seed = 1; seed < 40 && zoos.length < 25; seed++) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        for (const { zoo } of plan.face(i, j).net.blocks) {
          if (!zoo) continue;
          const squares = new Set<string>();
          for (let u = -HALF; u <= HALF; u += 6) for (let v = 0; v <= DEEP; v += 6) squares.add(siteOf(zoo, u, v).map((w) => Math.floor(w / CH)).join());
          for (const s of squares) {
            const [cx, cz] = s.split(',').map(Number) as [number, number];
            if (cutter.areaAt((cx + 0.5) * CH, (cz + 0.5) * CH) === 'zoo') zoos.push(cutter.cut(cx, cz));
          }
        }
      }
    }
  }

  test.each(Object.entries(LEAST))('%s', (area, [mean, bare, meals]) => {
    const tiles = seen.get(area) ?? [];
    expect(tiles.length, 'squares looked at').toBeGreaterThan(20);
    const n = tiles.reduce((s, t) => s + t.items.length, 0) / tiles.length;
    console.info(`${area}: ${tiles.length} squares, ${n.toFixed(1)} things each, ${tiles.filter((t) => t.items.length < 5).length} nearly bare`);
    expect(n).toBeGreaterThan(mean);
    expect(tiles.filter((t) => t.items.length < 5).length / tiles.length).toBeLessThanOrEqual(bare);
    for (const [who, lo, hi] of SIZES) {
      const need = (it: Tile['items'][number]): number => it.arch.need * Math.max(it.sx, it.sz);
      const fed = tiles.reduce((q, t) => q + t.items.filter((it) => need(it) >= lo && need(it) < hi).length, 0) / tiles.length;
      expect(fed, `meals for ${who}`).toBeGreaterThan(meals);
    }
  });
});

/** The first square with some of the wanted things that may move about. */
function find(seed: number, key: ArchKey, least = 1): { game: Game; x: number; z: number } {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  for (let r = 1; r < 45; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const mine = cutter.cut(i, j).items.filter((it) => it.arch.key === key && (it.roam ?? 0) > 6);
        if (mine.length < least) continue;
        const { x, z } = mine[0]!;
        return { game: empty({ seed, x: x + 60, z }), x, z };
      }
    }
  }
  throw new Error(`no ${key} in city ${seed}`);
}

interface Beast {
  o: Obj;
  x: number;
  z: number;
  roam: number;
}

function beasts(game: Game): Beast[] {
  const out: Beast[] = [];
  for (const c of game.world.chunks.values()) {
    for (const i of c.herd) {
      const o = c.objs[i];
      const it = c.data.items[i]!;
      if (o) out.push({ o, x: it.x, z: it.z, roam: it.roam! });
    }
  }
  return out;
}

describe('life on the fields', () => {
  test.each([
    [7, 'cow'],
    [1, 'sheep'],
    [31, 'horse'],
    [7, 'tractor'],
    [1, 'harvester'],
  ] as const)('city %i: a %s and its neighbours stay on their ground, off roads and out of the water', (seed, key) => {
    const { game, x, z } = find(seed, key);
    const all = beasts(game);
    expect(all.some((b) => b.o.arch.key === key)).toBe(true);
    const lines = game.world.plan.around(x - 250, z - 250, x + 250, z + 250).flatMap((f) => f.net.lines);
    const roads = lines.filter((l) => ROADS[l.kind] || l.kind === 'rail');
    let moved = 0;
    for (let t = 0; t < 60; t += 1 / 20) {
      // A hole that goes round among them, so that they walk as well as run.
      const a = t / 6;
      const far = t < 25 ? 1000 : 30;
      game.animals.update(1 / 20, { x: x + Math.cos(a) * far, z: z + Math.sin(a) * far, r: 3 }, 2000);
      if (Math.round(t * 20) % 20) continue;
      for (const b of all) {
        const d = Math.hypot(b.o.x - b.x, b.o.z - b.z);
        moved = Math.max(moved, d);
        expect(d).toBeLessThanOrEqual(b.roam + 0.1);
        expect(b.roam).toBeLessThanOrEqual(TETHER);
        if (d < 0.5) continue;
        expect(game.world.land.ground(b.o.x, b.o.z)).toBeGreaterThan(WATER);
        for (const l of roads) if (away(l.pts, b.o.x, b.o.z) < l.half) throw new Error(`${b.o.arch.key} on a ${l.kind} at ${b.o.x.toFixed(0)}, ${b.o.z.toFixed(0)}`);
      }
    }
    expect(moved).toBeGreaterThan(3);
  });

  // Cuts four whole cities, which takes its time on a busy machine.
  test('animals have room to walk, and the rows of the machines are free', { timeout: 120_000 }, () => {
    let beastsSeen = 0;
    let machines = 0;
    let cramped = 0;
    const faults: string[] = [];
    for (const seed of [1, 2, 7, 31]) {
      const plan = new Plan(seed);
      const cutter = new Cutter(plan, new Land(plan));
      const cut = new Map<string, Tile>();
      const at = (cx: number, cz: number): Tile => {
        const key = `${cx},${cz}`;
        let t = cut.get(key);
        if (!t) cut.set(key, (t = cutter.cut(cx, cz)));
        return t;
      };
      for (let cx = -16; cx < 16; cx++) {
        for (let cz = -16; cz < 16; cz++) {
          for (const it of at(cx, cz).items) {
            if (it.roam === undefined) continue;
            const around = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => at(cx + i, cz + j).items)).filter((q) => q !== it && q.roam === undefined && q.arch.cat !== 'people');
            const machine = it.arch.cat === 'vehicles';
            if (machine) machines++;
            else {
              beastsSeen++;
              if (it.roam < 1.5) cramped++;
            }
            const way: [number, number, number, number][] = [];
            if (machine) {
              expect(it.round, `${it.arch.key} without a way in ${seed}`).toBeDefined();
              for (let d = 0; d < lengthOf(it.round!); d += 1) {
                const spot = onRound({ x: 0, z: 0, yaw: 0, bend: false }, it.arch.key, it.round!, it.x, it.z, it.yaw, d);
                way.push([spot.x, spot.z, Math.sin(spot.yaw), Math.cos(spot.yaw)]);
              }
            }
            for (const q of around) {
              const dx = q.x - it.x;
              const dz = q.z - it.z;
              if (machine) {
                // As wide as the machine, over the whole way, and the middle of nothing may be there.
                if (dx * dx + dz * dz > 2500 || !way.some(([x, z, sin, cos]) => Math.abs((q.x - x) * cos - (q.z - z) * sin) < it.arch.w / 2 && Math.abs((q.x - x) * sin + (q.z - z) * cos) < it.arch.d / 2)) continue;
                faults.push(`${it.arch.key} drives over a ${q.arch.key} in ${seed} at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`);
              } else if (q.arch.cat === 'buildings' || q.arch.key === 'coop' || q.arch.key === 'haystack') {
                const u = Math.abs(dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw)) - (q.arch.w * q.sx) / 2;
                const v = Math.abs(dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw)) - (q.arch.d * q.sz) / 2;
                if (Math.hypot(Math.max(0, u), Math.max(0, v)) < it.roam) faults.push(`${it.arch.key} walks through a ${q.arch.key} in ${seed} at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`);
              }
            }
          }
        }
      }
    }
    console.info(`${beastsSeen} animals, ${cramped} with less than 1.5 m, ${machines} machines`);
    expect(faults).toEqual([]);
    expect(machines).toBeGreaterThan(10);
    expect(cramped / beastsSeen).toBeLessThan(0.35);
  });

  test('animals run from the hole, and it is told once', () => {
    const { game, x, z } = find(7, 'cow', 3);
    const cow = beasts(game).filter((b) => b.o.arch.key === 'cow').sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0]!;
    const hole = { x: cow.o.x - 5, z: cow.o.z, r: 2 };
    game.animals.update(DT, hole, 2000);
    expect(game.animals.scared).toBeGreaterThan(0);
    let again = 0;
    for (let t = 0; t < 1.5; t += DT) {
      game.animals.update(DT, hole, 2000);
      again += game.animals.scared;
    }
    expect(again).toBeLessThan(3);
    expect(Math.hypot(cow.o.x - hole.x, cow.o.z - hole.z)).toBeGreaterThan(6);
  });

  test.each([
    ['cow', 'animals', 0],
    ['tractor', 'vehicles', 1],
  ] as const)('a %s that is eaten counts, with whoever drives it', (key, cat, people) => {
    const { game } = find(7, key);
    const b = beasts(game).find((q) => q.o.arch.key === key)!;
    game.density = 0;
    game.mass = massFor(b.o.need * 1.7);
    for (let k = 0; k < 60 && b.o.state !== State.Gone; k++) {
      // Right under it, wherever it goes.
      game.hole.x = b.o.x;
      game.hole.z = b.o.z;
      game.choice = null;
      game.update(DT, 0, 0);
      if (b.o.state !== State.Still) break;
    }
    for (let k = 0; k < 200 && game.counts[cat] === 0; k++) {
      game.choice = null;
      game.update(DT, 0, 0);
    }
    expect(game.counts[cat]).toBeGreaterThan(0);
    expect(game.counts.people).toBeGreaterThanOrEqual(people);
  });

  test('grazing costs next to nothing', () => {
    const { game, x, z } = find(7, 'cow');
    const t = performance.now();
    for (let k = 0; k < 2000; k++) game.animals.update(DT, { x, z, r: 6 }, 120);
    const ms = (performance.now() - t) / 2000;
    console.info(`${beasts(game).length} of them: ${ms.toFixed(3)} ms per step`);
    expect(ms).toBeLessThan(0.5);
  });

  test('every crop and every animal has a size a hole can grow to', () => {
    for (const key of ['cabbage', 'wheat', 'cow', 'tractor', 'harvester', 'barn', 'windmill', 'tent', 'campfire'] as const) expect(ARCH[key].need).toBeLessThan(13);
  });
});
