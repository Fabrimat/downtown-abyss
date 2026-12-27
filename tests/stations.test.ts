/** Nothing that belongs to a station stands on a track, or so close to one that a train would touch it. SEEDS=1,2 picks the cities. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import type { Line } from '../src/sim/plan/net';
import { TRACK } from '../src/sim/plan/rails';
import { along } from '../src/sim/plan/shape';
import { aside, reach } from '../src/sim/plan/yards';
import { CH } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
/** Metres to each side of the middle of the city. */
const FAR = Number(process.env['FAR'] ?? 1700);
/** Half the width of a train, how far its middle swings out in a curve, and a hand's breadth. */
const ROOM = 1.45 + 0.35 + 0.1;
const PARTS = new Set([ARCH.platform, ARCH.station, ARCH.terminus, ARCH.stairs]);

/** The middle of every track of a line, every other metre. */
function tracks(l: Line): [number, number][] {
  const out: [number, number][] = [];
  const put = (s: number, off: number): void => {
    const [x, z, dx, dz] = along(l.pts, s);
    out.push([x - dz * off, z + dx * off]);
  };
  for (let s = 0; s <= l.length; s += 2) {
    // In a terminal every track runs up to its own buffers.
    const [lo, hi] = l.layout ? reach(l, null) : [0, l.length];
    if (s >= lo && s <= hi) for (const dir of [1, -1]) if (!l.layout?.end) put(s, TRACK * dir);
    for (const lane of l.layout?.lanes ?? []) {
      const [from, to] = reach(l, lane);
      if (s >= from && s <= to) for (const dir of lane.base === 0 && l.layout!.end ? [1, -1] : [Math.sign(lane.off)]) put(s, aside(l, lane, s, dir));
    }
  }
  return out;
}

/** From a place to the outside of a thing. 0 inside of it. */
function gap(it: Item, x: number, z: number): number {
  const [c, s] = [Math.cos(it.yaw), Math.sin(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - it.arch.w / 2), Math.max(0, Math.abs(dx * s + dz * c) - it.arch.d / 2));
}

describe.each(SEEDS)('city %i', (seed) => {
  test('no part of a station is on or beside a track', { timeout: 120_000 }, () => {
    const world = new World(seed);
    const cutter: Cutter = world.cutter;
    expect(world.land).toBeInstanceOf(Land);
    const faces = world.plan.around(-FAR, -FAR, FAR, FAR);
    const rails = new Map<number, Line>();
    for (const f of faces) for (const l of f.net.lines) if (l.kind === 'rail') rails.set(l.id, l);
    const spots = [...rails.values()].flatMap((l) => tracks(l).map(([x, z]) => ({ l, x, z })));
    // Only where a railway is: a city has many chunks without one.
    const near = new Set(spots.flatMap(({ x, z }) => [-26, 0, 26].flatMap((i) => [-26, 0, 26].map((j) => `${Math.floor((x + i) / CH)},${Math.floor((z + j) / CH)}`))));
    const grid = new Map<string, typeof spots>();
    for (const p of spots) {
      const k = `${Math.floor(p.x / CH)},${Math.floor(p.z / CH)}`;
      grid.set(k, [...(grid.get(k)?.length ? [] : [])]);
    }
    for (const p of spots) grid.get(`${Math.floor(p.x / CH)},${Math.floor(p.z / CH)}`)!.push(p);
    const bad: string[] = [];
    let parts = 0;
    for (const k of near) {
      const [cx, cz] = k.split(',').map(Number) as [number, number];
      if (Math.max(Math.abs(cx), Math.abs(cz)) * CH > FAR - 200) continue;
      for (const it of cutter.cut(cx, cz).items) {
        if (!PARTS.has(it.arch)) continue;
        parts++;
        let best = Infinity;
        let where = '';
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const p of grid.get(`${cx + i},${cz + j}`) ?? []) {
              const d = gap(it, p.x, p.z);
              // The hall stands across the end of the tracks, and they run up to it.
              if (d < best) [best, where] = [d, `${p.l.layout ? 'of a large station' : 'of a railway'}`];
            }
        if (best < ROOM) bad.push(`${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}: ${best.toFixed(1)} m to a track ${where}`);
      }
    }
    expect(bad).toEqual([]);
    expect(parts).toBeGreaterThan(0);
  });
});
