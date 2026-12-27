/** The land has to fit the plan: roads stay dry, nothing is too steep, and every visit finds the same. */
import { describe, expect, test } from 'vitest';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along } from '../src/sim/plan/shape';
import { NODE, STEEPEST, WATER } from '../src/sim/terrain';

const SEEDS = (process.env.SEEDS ?? '1,2,3').split(',').map(Number);
const PLACES = [
  [0, 0],
  [14000, -9000],
] as const;
const R = 1900;

describe.each(SEEDS)('land %i', (seed) => {
  const plan = new Plan(seed);
  const land = new Land(plan);

  test('is never steeper than the camera can take', () => {
    let worst = 0;
    let where = '';
    let high = 0;
    for (const [px, pz] of PLACES) {
      const i0 = Math.floor(px / NODE);
      const j0 = Math.floor(pz / NODE);
      const n = Math.floor(R / NODE);
      for (let i = i0 - n; i < i0 + n; i += 2) {
        for (let j = j0 - n; j < j0 + n; j += 2) {
          const a = land.node(i, j);
          high = Math.max(high, a);
          // Under water nobody looks, and a quay is a wall.
          if (a < 0) continue;
          const s = Math.hypot(land.node(i + 1, j) - a, land.node(i, j + 1) - a) / NODE;
          if (s > worst && land.node(i + 1, j) >= WATER && land.node(i, j + 1) >= WATER) {
            worst = s;
            where = `${i * NODE},${j * NODE}`;
          }
        }
      }
    }
    console.info(`seed ${seed}: steepest ${worst.toFixed(2)} at ${where}, highest ${high.toFixed(0)} m`);
    expect(worst, where).toBeLessThan(STEEPEST);
  });

  test('keeps every road and railway dry and gentle', () => {
    const wet: string[] = [];
    let steep = 0;
    let at = '';
    // The hairpins of a mountain road cross its terraces: steeper than a street, but only for short pieces.
    const up = { steep: 0, at: '', steps: 0, hard: 0 };
    const seen = new Set<Line>();
    for (const [px, pz] of PLACES) {
      for (const f of plan.around(px - R, pz - R, px + R, pz + R)) {
        for (const l of plan.lines(f)) {
          if (seen.has(l) || (!ROADS[l.kind] && l.kind !== 'rail')) continue;
          seen.add(l);
          let last = NaN;
          for (let s = 0; s <= l.length; s += 6) {
            const [x, z] = along(l.pts, s);
            const y = land.surface(x, z);
            if (y < -0.45) wet.push(`${l.kind} at ${x.toFixed(0)},${z.toFixed(0)}: ${y.toFixed(2)}`);
            const grade = Math.abs(y - last) / 6;
            const here = `${l.kind} at ${x.toFixed(0)},${z.toFixed(0)}`;
            if (l.climb) {
              up.steps++;
              if (grade >= 0.3) up.hard++;
              if (grade > up.steep) [up.steep, up.at] = [grade, here];
            } else if (grade > steep) [steep, at] = [grade, here];
            last = y;
          }
        }
      }
    }
    console.info(`seed ${seed}: steepest road ${steep.toFixed(2)}, ${at}; up a mountain ${up.steep.toFixed(2)}, ${up.at}, ${up.hard} of ${up.steps} steps`);
    expect(wet).toEqual([]);
    expect(steep, at).toBeLessThan(0.3);
    expect(up.steep, up.at).toBeLessThan(0.5);
    expect(up.hard).toBeLessThanOrEqual(up.steps * 0.05);
  });

  test('is the same whichever way one comes', () => {
    const other = new Land(new Plan(seed));
    const spots: [number, number][] = [];
    for (let k = 0; k < 400; k++) spots.push([((k * 97) % 300) - 150, ((k * 61) % 280) - 140]);
    const first = spots.map(([i, j]) => land.node(i, j));
    for (const [i, j] of spots.slice().reverse()) other.node(i, j);
    expect(spots.map(([i, j]) => other.node(i, j))).toEqual(first);
  });
});

test('building ahead gives the same world as building at once, and forgets what is far away', () => {
  const one = new Plan(5);
  const two = new Plan(5);
  let worst = 0;
  let steps = 0;
  const clock = (): number => performance.now();
  for (let x = 0; x < 9000; x += 40) {
    let done = false;
    while (!done) {
      const t = performance.now();
      done = two.prepare(x, 0, 700, 1.5, clock);
      worst = Math.max(worst, performance.now() - t);
      steps++;
    }
  }
  console.info(`${steps} steps, the longest ${worst.toFixed(1)} ms, ${two.size} faces kept`);
  expect(two.size).toBeLessThan(80);
  const shape = (p: Plan): string[] => p.around(-500, -500, 500, 500).flatMap((f) =>
        p.lines(f).map((l) => {
          // Further out the two have not built the same faces.
          const ends = [l.a, l.b].map((n) => (Math.max(Math.abs(n.x), Math.abs(n.z)) < 450 ? n.lines.length : 0));
          return `${l.id} ${l.kind} ${l.length} ${ends.join(' ')}`;
        }),
      )
      .sort();
  expect(shape(two)).toEqual(shape(one));
});
