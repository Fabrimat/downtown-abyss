/** A newborn hole finds enough small things in Messina, and none of what was added for it is in the way. */
import { describe, expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { canSwallow } from '../src/sim/rules';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { RealPlan } from '../src/sim/plan/real';
import { away } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { everything, messina, parts } from './cities';

/** The Duomo, Piazza Cairoli, the Neptune, the station and Viale San Martino. */
const PLACES: [string, number, number][] = [['the Duomo', 0, 0], ['Piazza Cairoli', 130, 700], ['the Neptune', 283, -789], ['the station', 520, 690], ['the avenue', -130, 1097]];

describe('small food', () => {
  const plan = new RealPlan(messina, 7, false, parts());
  const { net } = everything(plan);
  const cutter = new Cutter(plan, new Land(plan));
  const around = (x: number, z: number, r: number) => {
    const items = [];
    for (let i = Math.floor((x - r) / CH); i <= Math.floor((x + r) / CH); i++) {
      for (let j = Math.floor((z - r) / CH); j <= Math.floor((z + r) / CH); j++) items.push(...cutter.cut(i, j).items);
    }
    return items.filter((it) => hypot(it.x - x, it.z - z) < r);
  };

  test.each(PLACES)('there is enough of it at %s, and no pot or post on a road, a lane or a track', { timeout: 600_000 }, (_, x, z) => {
    const items = around(x, z, 30);
    expect(items.filter((it) => it.arch.cat !== 'people' && canSwallow(it.arch.need * it.sx, 0.85)).length).toBeGreaterThan(30);
    // What this rule puts down, told apart by size and colour.
    const own = items.filter((it) => it.arch.key === 'planter' && it.sx === 1 && (it.tint === 0x3f7a4a || it.tint === 0x4b8a55));
    const wrong = own.filter((it) => net.lines.some((l) => (!l.foot || l.profile === 'promenade' || l.kind === 'rail') && away(l.pts, it.x, it.z) < l.half));
    expect(wrong.map((it) => `${it.arch.key} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`)).toEqual([]);
  });
});
