/** What the chunks of the city hold, near the start and far away: sound, edible and out of the way. */
import { describe, expect, test } from 'vitest';
import { hash, hash01, Rng, seedFromText } from '../src/core/rng';
import { front } from '../src/sim/plan/bays';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import type { Area } from '../src/sim/plan/face';
import { SURFACE } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { PLATFORM_AT } from '../src/sim/plan/rails';
import { along, away } from '../src/sim/plan/shape';
import { WALK } from '../src/sim/plan/streets';
import { START_RADIUS } from '../src/sim/rules';
import { CH, WATER } from '../src/sim/terrain';
import { linesAround } from './places';

const SEEDS = [1, 7, 4242, 987654321];
/** Chunks around the start, across the origin, and tens of kilometres out in both signs. */
const PLACES: readonly (readonly [number, number])[] = [
  [0, 0],
  [-7, 3],
  [520, -410],
  [-830, 760],
];
const R = 3;
const BUILT: ReadonlySet<Area> = new Set<Area>(['suburbs', 'oldtown', 'downtown', 'village', 'industrial', 'harbour']);

interface World {
  seed: number;
  cutter: Cutter;
  tiles: Tile[];
  station: Tile[];
}

const worlds: World[] = SEEDS.map((seed) => {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const tiles: Tile[] = [];
  for (const [px, pz] of PLACES) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) tiles.push(cutter.cut(px + i, pz + j));
  // Stations are rare, so the closest one is looked up.
  const station: Tile[] = [];
  for (const l of linesAround({ cutter }, 0, 0, 40)) {
    const s = cutter.stop(l);
    if (s === null) continue;
    const [x, z] = along(l.pts, s);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) station.push(cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j));
    break;
  }
  return { seed, cutter, tiles, station };
});

const where = (w: World, t: Tile): string => `seed ${w.seed}, chunk ${t.cx},${t.cz}`;

describe('random numbers', () => {
  test('are repeatable and spread out', () => {
    expect(hash(1, 2, 3, 4)).toBe(hash(1, 2, 3, 4));
    expect(hash(1, 2, 3)).not.toBe(hash(1, 3, 2));
    expect(hash(1, -2, 3)).not.toBe(hash(1, 2, 3));
    const bins = new Array<number>(10).fill(0);
    for (let i = 0; i < 20000; i++) bins[Math.floor(hash01(5, i, -i) * 10)]!++;
    for (const b of bins) expect(Math.abs(b - 2000)).toBeLessThan(250);
    const a = new Rng(9);
    const b = new Rng(9);
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });

  test('city names become stable seeds', () => {
    expect(seedFromText('gravelton')).toBe(seedFromText('gravelton'));
    expect(seedFromText('gravelton')).not.toBe(seedFromText('gravelten'));
    expect(seedFromText('')).toBeGreaterThanOrEqual(0);
  });
});

describe('chunks', () => {
  test('stay finite and inside their own square', () => {
    for (const w of worlds) {
      for (const t of w.tiles) {
        expect(t.items.length, where(w, t)).toBeLessThan(500);
        for (const it of t.items) {
          expect(Number.isFinite(it.x + it.z + it.yaw + it.sx + it.sy + it.sz), where(w, t)).toBe(true);
          expect([Math.floor(it.x / CH), Math.floor(it.z / CH)], `${it.arch.key} in ${where(w, t)}`).toEqual([t.cx, t.cz]);
        }
      }
    }
  });

  test('have lights, barriers, stops and platforms that belong to something', () => {
    const seen = { signals: 0, gates: 0, stops: 0, platforms: 0 };
    for (const w of worlds) {
      for (const t of [...w.tiles, ...w.station]) {
        const at = where(w, t);
        for (const [list, key] of [[t.signals, 'signal'], [t.gates, 'gate']] as const) {
          for (const s of list) {
            expect(t.items[s.item]!.arch.key, at).toBe(key);
            const j = w.cutter.junction(s.node);
            expect(key === 'signal' ? j.signal : j.rail, at).toBe(true);
            expect(j.arms[s.arm], at).toBeDefined();
          }
        }
        for (const s of t.stops) {
          const it = t.items[s.item]!;
          expect(it.arch.key, at).toBe(s.tram ? 'tramshelter' : 'busstop');
          expect(ROADS[s.line.kind], at).toBe(true);
          expect(w.cutter.lines(it.x, it.z), at).toContain(s.line);
          expect(Math.abs(s.side)).toBe(1);
          expect(s.s).toBeGreaterThan(0);
          expect(s.s).toBeLessThan(s.line.length);
          // On the pavement beside its road, or on an island between the road and the cycle path.
          const d = away(s.line.pts, it.x, it.z);
          const island = w.cutter.bays(s.line).find((b) => b.side === s.side && b.island);
          expect(d, at).toBeGreaterThan(island ? front(s.line, island) : s.line.half);
          expect(d, at).toBeLessThan(s.line.half + WALK + 0.5);
        }
        for (const s of t.platforms) {
          const it = t.items[s.item]!;
          expect(it.arch.key, at).toBe('platform');
          expect(s.line.kind, at).toBe('rail');
          expect(w.cutter.station(s.line), at).toBe(true);
          expect(Math.abs(s.side)).toBe(1);
          expect(away(s.line.pts, it.x, it.z), at).toBeCloseTo(PLATFORM_AT, 0);
        }
        seen.signals += t.signals.length;
        seen.gates += t.gates.length;
        seen.stops += t.stops.length;
        seen.platforms += t.platforms.length;
      }
    }
    expect(Math.min(seen.signals, seen.gates, seen.stops), JSON.stringify(seen)).toBeGreaterThan(10);
    // Two to a station.
    expect(seen.platforms, JSON.stringify(seen)).toBeGreaterThanOrEqual(2 * SEEDS.length);
  });

  test('always hold something a newborn hole can swallow, and something it cannot, where people live', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const w of worlds) {
      for (const t of w.tiles) {
        if (!BUILT.has(t.area)) continue;
        // The neighbourhood of a hole: this chunk and the ones it touches. Open water has only boats.
        const near = [0, 1].flatMap((i) => [0, 1].map((j) => [t.cx + i, t.cz + j] as const));
        if (near.some(([a, b]) => w.cutter.land.low(a, b) < WATER)) continue;
        seen++;
        let small = 0;
        let large = 0;
        for (const [a, b] of near) {
          for (const it of w.cutter.cut(a, b).items) {
            if (it.arch.need * Math.max(it.sx, it.sz) <= START_RADIUS) small++;
            else large++;
          }
        }
        if (small <= 5 || large <= 5) bad.push(`${where(w, t)} ${t.area}: ${small} small, ${large} large`);
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  test('never have buildings on asphalt or rails', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const w of worlds) {
      for (const t of w.tiles) {
        for (const it of t.items) {
          if (it.arch.cat !== 'buildings') continue;
          seen++;
          const c = Math.cos(it.yaw);
          const s = Math.sin(it.yaw);
          const hw = ((it.arch.w * it.sx) / 2) * 0.98;
          const hd = ((it.arch.d * it.sz) / 2) * 0.98;
          // Corners and the middles of the sides.
          for (const a of [-1, 0, 1]) {
            for (const b of [-1, 0, 1]) {
              const x = it.x + c * hw * a + s * hd * b;
              const z = it.z - s * hw * a + c * hd * b;
              if (w.cutter.onRoad(x, z)) bad.push(`${it.arch.key} at ${it.x.toFixed(1)},${it.z.toFixed(1)} in ${where(w, t)}`);
            }
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(500);
    expect([...new Set(bad)]).toEqual([]);
  });

  test('road surfaces meet exactly at the borders', () => {
    /** The asphalt and ballast along one edge of a chunk, as joined pieces of that edge. */
    const touching = (t: Tile, axis: 0 | 1, at: number): [number, number][] => {
      const out: [number, number][] = [];
      const p = t.polys;
      for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
        if (p[q + 2] !== SURFACE.asphalt && p[q + 2] !== SURFACE.ballast) continue;
        const on: number[] = [];
        for (let k = 0; k < p[q]!; k++) if (Math.abs(p[q + 5 + k * 2 + axis]! - at) < 1e-6) on.push(p[q + 5 + k * 2 + 1 - axis]!);
        // Slivers at a corner may be left out on one side.
        if (on.length > 1 && Math.max(...on) - Math.min(...on) > 0.05) out.push([Math.min(...on), Math.max(...on)]);
      }
      out.sort((a, b) => a[0] - b[0]);
      const joined: [number, number][] = [];
      for (const [a, b] of out) {
        const last = joined.at(-1);
        if (last && a <= last[1] + 0.02) last[1] = Math.max(last[1], b);
        else joined.push([a, b]);
      }
      return joined;
    };
    const bad: string[] = [];
    let compared = 0;
    for (const w of worlds) {
      for (const [px, pz] of PLACES) {
        for (let i = -R; i < R; i++) {
          for (let j = -R; j < R; j++) {
            const here = w.cutter.cut(px + i, pz + j);
            for (const axis of [0, 1] as const) {
              const next = w.cutter.cut(px + i + 1 - axis, pz + j + axis);
              const a = touching(here, axis, CH);
              const b = touching(next, axis, 0);
              compared += a.length;
              const same = a.length === b.length && a.every((v, k) => Math.abs(v[0] - b[k]![0]) < 0.05 && Math.abs(v[1] - b[k]![1]) < 0.05);
              if (!same) bad.push(`${where(w, here)} ${axis ? 'south' : 'east'}: ${JSON.stringify(a)} ${JSON.stringify(b)}`);
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
