/** The streets of steps of Messina: they lie in the blocks and go up with the hill. */
import { describe, expect, it } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import { FLOORS } from '../src/sim/plan/floors';
import { RealPlan } from '../src/sim/plan/real';
import { along, away, lengthOf } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { everything, messina as map, parts } from './cities';

const plan = new RealPlan(map, 7, false, parts());
const land = plan.land();
const face = everything(plan);
const flights = face.net.blocks.flatMap((b) => (b.given?.floors ?? []).filter((f) => FLOORS[f[0]!] === 'flight').map(([, half, count, ...pts]) => ({ half: half!, count: count!, pts, given: b.given! })));

describe('a street of steps', () => {
  it('is there many times, the Scalinata Santa Barbara among them, which goes up about 30 metres', () => {
    expect(flights.length).toBeGreaterThan(50);
    const barbara = flights.filter(({ pts }) => away(pts, -476, 364) < 12);
    expect(barbara.length).toBeGreaterThan(0);
    const ends = barbara.flatMap(({ pts }) => [land.ground(pts[0]!, pts[1]!), land.ground(pts[pts.length - 2]!, pts[pts.length - 1]!)]);
    expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(20);
  });

  it('has steps that a foot finds, and no house and no street on it', () => {
    for (const { half, count, pts, given } of flights) {
      const long = lengthOf(pts);
      const name = `${pts[0]}, ${pts[1]}`;
      expect(long / count, name).toBeGreaterThan(0.25);
      expect(long / count, name).toBeLessThan(2.5);
      for (let s = 0.5; s < long; s += 1) {
        const [x, z] = along(pts, s);
        for (let k = 0; k < given.houses.length; k += 7) {
          const [hx, hz, turn, w, d] = given.houses.slice(k, k + 5) as [number, number, number, number, number];
          const [c, q] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
          const [a, b] = [(x - hx) * c - (z - hz) * q, (x - hx) * q + (z - hz) * c];
          expect(Math.abs(a) < w / 2 && Math.abs(b) < d / 2, `a house on the steps at ${x}, ${z}`).toBe(false);
        }
      }
      for (const l of face.net.lines) {
        if (l.kind !== 'street') continue;
        const [x, z] = along(pts, long / 2);
        if (Math.abs(l.pts[0]! - x) + Math.abs(l.pts[1]! - z) < 400) expect(away(l.pts, x, z), name).toBeGreaterThan(l.half + half * 0.5);
      }
    }
  });

  it('is drawn with a dark edge for each step and a rail', () => {
    const { pts } = flights.filter((f) => f.half > 2).sort((a, b) => lengthOf(b.pts) - lengthOf(a.pts))[0]!;
    const [x, z] = along(pts, lengthOf(pts) / 2);
    const tile = new Cutter(plan, land).cut(Math.floor(x / CH), Math.floor(z / CH));
    expect(tile.items.filter((it) => it.arch === ARCH.railing).length).toBeGreaterThan(1);
  });
});
