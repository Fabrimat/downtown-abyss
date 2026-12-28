import { describe, expect, it } from 'vitest';
import { faults } from '../src/sim/plan/check';
import { ROADS, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, away } from '../src/sim/plan/shape';

const SEEDS = [1, 7, 11, 21];
const WIDE = 7;

/** The faces of a city with a way for cycles, and all such ways in them. */
function routes(seed: number): { plan: Plan; faces: [number, number][]; lines: Line[] } {
  const plan = new Plan(seed);
  const faces: [number, number][] = [];
  const lines = new Set<Line>();
  for (let j = -WIDE; j < WIDE; j++) for (let i = -WIDE; i < WIDE; i++) if (plan.macro.route(i, j)) faces.push([i, j]);
  // The neighbours as well: only then everything is there that meets at the border.
  for (const [i, j] of faces) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const l of plan.lines(plan.face(i + a, j + b))) if (l.kind === 'route') lines.add(l);
  return { plan, faces, lines: [...lines] };
}

describe('ways for cycles', () => {
  it.each(SEEDS)('are where the large plan wants them, and lead from road to road in city %i', (seed) => {
    const { plan, faces, lines } = routes(seed);
    expect(faces.length).toBeGreaterThan(2);
    for (const [i, j] of faces) {
      const f = plan.face(i, j);
      expect(faults(f), `face ${i},${j}`).toEqual([]);
      expect(f.net.lines.some((l) => l.kind === 'route'), `face ${i},${j}`).toBe(true);
    }
    for (const l of lines) {
      for (const n of [l.a, l.b]) {
        const on = n.lines.filter((q) => q.kind === 'route').length;
        expect(on > 1 || n.lines.some((q) => ROADS[q.kind]), `loose end at ${n.x.toFixed(0)},${n.z.toFixed(0)}`).toBe(true);
        // Trains do not cross them.
        expect(n.lines.some((q) => q.kind === 'rail')).toBe(false);
      }
    }
  });

  it('stay out of the water, but for the bridges over the streams that join it', () => {
    const wet: string[] = [];
    for (const seed of SEEDS) {
      const { plan, faces } = routes(seed);
      for (const [i, j] of faces) {
        const f = plan.face(i, j);
        const rivers = f.net.lines.filter((l) => l.kind === 'river');
        for (const l of f.net.lines) {
          if (l.kind !== 'route') continue;
          for (let s = 0; s <= l.length; s += 4) {
            const [x, z] = along(l.pts, s);
            if (rivers.some((r) => ![r.a, r.b].some((n) => n === l.a || n === l.b) && away(r.pts, x, z) < r.half + l.half)) wet.push(`city ${seed} at ${x.toFixed(0)},${z.toFixed(0)}`);
          }
        }
      }
    }
    expect(wet).toEqual([]);
  });
});
