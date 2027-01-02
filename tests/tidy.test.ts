/** Messina has no rubbish about its streets for people, and the city that is made up is as strewn as it was. */
import { describe, expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { RealPlan } from '../src/sim/plan/real';
import { along, away } from '../src/sim/plan/shape';
import { dress } from '../src/sim/seasonal';
import { CH } from '../src/sim/terrain';
import { everything, messina, parts } from './cities';

const RUBBISH = new Set(['can', 'boxes', 'bag']);
/** Where a run begins, on the square of the cathedral, on Viale San Martino and on Piazza Cairoli. */
const PLACES: [string, number, number][] = [['the start', 0, 0], ['the avenue', -130, 1097], ['Piazza Cairoli', 121, 744]];

describe('rubbish', () => {
  const all = parts();
  const plan = new RealPlan(messina, 7, false, all);
  const { net } = everything(plan);
  const foot = net.lines.filter((l) => l.foot);
  const cutter = new Cutter(plan, new Land(plan));

  test('none lies on the ground for people, in any season, and elsewhere only a bag beside a basket', { timeout: 600_000 }, () => {
    const spots: [number, number][] = messina.landmarks.map((m) => [m[1], m[2]]);
    for (const l of foot) for (let s = 0; s <= l.length; s += 40) spots.push(along(l.pts, s).slice(0, 2) as [number, number]);
    for (const [, x, z] of PLACES) spots.push([x, z]);
    const chunks = new Set(spots.map(([x, z]) => `${Math.floor(x / CH)},${Math.floor(z / CH)}`));
    const wrong: string[] = [];
    let bags = 0;
    for (const c of chunks) {
      const [cx, cz] = c.split(',').map(Number) as [number, number];
      const data = cutter.cut(cx, cz);
      // A basket may stand just across the edge of the chunk.
      const bins = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(cx + i, cz + j).items.filter((q) => q.arch.key === 'bin')));
      const items = [...data.items, ...dress(data, cutter, 'spring'), ...dress(data, cutter, 'summer')];
      for (const it of items) {
        if (!RUBBISH.has(it.arch.key)) continue;
        const bin = bins.some((q) => hypot(q.x - it.x, q.z - it.z) < 1.5);
        const walked = foot.some((l) => away(l.pts, it.x, it.z) < l.half);
        if (it.arch.key === 'bag' && bin && !walked) bags++;
        else wrong.push(`${it.arch.key} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`);
      }
    }
    expect(wrong).toEqual([]);
    // There were pavements to look at.
    expect(chunks.size).toBeGreaterThan(50);
    expect(bags).toBeGreaterThan(0);
    expect(bags).toBeLessThan(chunks.size / 4);
  });

  test.each(PLACES)('none is put before the hole at %s', { timeout: 240_000 }, (_, x, z) => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), x, z });
    game.range = 78;
    game.prepare();
    const near = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o) => o && hypot(o.x - x, o.z - z) < 25);
    expect(near.filter((o) => RUBBISH.has(o!.arch.key)).map((o) => o!.arch.key)).toEqual([]);
    // And there is something to begin with.
    expect(near.filter((o) => o!.need <= game.hole.r).length).toBeGreaterThan(5);
  });

  test('lies about the city that is made up as before', () => {
    const made = new Plan(7);
    const cut = new Cutter(made, new Land(made));
    const count: Record<string, number> = { can: 0, boxes: 0, bag: 0 };
    for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) for (const it of cut.cut(i, j).items) if (RUBBISH.has(it.arch.key)) count[it.arch.key]!++;
    expect(count).toEqual({ can: 307, boxes: 144, bag: 126 });
  });
});
