/**
 * The place where a run begins, found in short steps: whoever builds a city beside another one has only a moment in
 * every picture. The place itself is the same as when it is looked for in one go.
 */
import { cos, sin } from '../core/exact';
import { SPAN, cradle, type Cradle } from './cradle';
import type { Area } from './plan/face';
import type { Tile } from './plan/chunk';
import { corner } from './plan/streets';
import { CH } from './terrain';
import type { World } from './world';

const BUSY: ReadonlySet<Area> = new Set<Area>(['suburbs', 'oldtown', 'downtown']);

/** The pavement corner of a busy junction, as close to the middle of the map as there is one. */
function birthplace({ cutter, land }: World): [number, number] {
  for (let ring = 0; ring < 14; ring++) {
    const n = Math.max(1, ring * 6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.2832;
      for (const l of cutter.lines(cos(a) * ring * CH, sin(a) * ring * CH)) {
        if (l.kind !== 'street') continue;
        const j = cutter.junction(l.a);
        if (j.rail || j.arms.length < 3) continue;
        const spot = corner(j, 0);
        const area = cutter.areaAt(spot[0] + (spot[0] - l.a.x) * 0.8, spot[1] + (spot[1] - l.a.z) * 0.8);
        if (area && BUSY.has(area) && land.firm(spot[0], spot[1])) return spot;
      }
    }
  }
  return [10, 10];
}

/** Every step fills one block or cuts one chunk. `square` is where to look instead of the middle of the map. */
export function* seek(world: World, square?: readonly [x: number, z: number]): Generator<undefined, Cradle> {
  const { cutter } = world;
  const [x, z] = square ?? birthplace(world);
  yield;
  // The chunks that are looked at in any case, and each of them after the blocks in it.
  const tiles: Tile[] = [];
  for (let i = Math.floor((x - SPAN) / CH); i <= Math.floor((x + SPAN) / CH); i++) {
    for (let j = Math.floor((z - SPAN) / CH); j <= Math.floor((z + SPAN) / CH); j++) {
      while (cutter.warm([i, j])) yield;
      tiles.push(cutter.cut(i, j));
      yield;
    }
  }
  return cradle(cutter, x, z, tiles);
}

/** All of it at once. */
export function born(world: World, square?: readonly [x: number, z: number]): Cradle {
  return cradle(world.cutter, ...(square ?? birthplace(world)));
}
