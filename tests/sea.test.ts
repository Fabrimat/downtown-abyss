/** The sea of Messina inside of the border: how far out it goes, and that one can swim there and back. */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import { canSwallow } from '../src/sim/rules';
import { buildings } from '../src/sim/sights';
import { State } from '../src/sim/world';
import { messina as map, parts } from './cities';

const SEED = 7;
const plan = (): RealPlan => new RealPlan(map, SEED, false, parts());
const land = plan().land();
/** The corners of the border on the water, from north to south, with the first one on land again. */
const wet = Array.from({ length: map.wet[1] - map.wet[0] + 1 }, (_, k): [number, number] => [map.fence[(map.wet[0] + k) * 2]!, map.fence[(map.wet[0] + k) * 2 + 1]!]);
const toBorder = (x: number, z: number): number => Math.min(...wet.slice(1).map(([bx, bz], k) => {
  const [ax, az] = wet[k]!;
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
  return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
}));

describe('the sea of Messina', () => {
  it('has every landmark inside of the border', () => {
    const { fence } = plan();
    const out = buildings(map.landmarks).filter((b) => !fence.within(b.parts[0]!.x, b.parts[0]!.z, 0)).map((b) => b.id);
    expect(out).toEqual([]);
  });

  it('has its border far out, and on land only at its two ends', () => {
    // The lighthouse on the outer shore, the Madonna at the mouth of the harbour, and two places of the northern shore.
    for (const [x, z, least] of [[1722, -151, 380], [721, -478, 500], [700, -1430, 270], [620, -1250, 290]] as const) expect(toBorder(x, z), `${x},${z}`).toBeGreaterThan(least);
    const dry: string[] = [];
    let run = 0;
    const length = wet.slice(1).reduce((n, [x, z], k) => n + Math.hypot(x - wet[k]![0], z - wet[k]![1]), 0);
    for (let k = 1; k < wet.length; k++) {
      const [[ax, az], [bx, bz]] = [wet[k - 1]!, wet[k]!];
      const d = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < d; s += 5) {
        const [x, z] = [ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d];
        const at = run + s;
        if (at > 120 && at < length - 120 && land.ground(x, z) >= -1.2) dry.push(`${Math.round(x)},${Math.round(z)}`);
      }
      run += d;
    }
    expect(dry).toEqual([]);
  });

  it('lets a hole swim along the inside of all of it', () => {
    const { fence } = plan();
    const h = { x: 0, z: 0, r: 4, vx: 0, vz: 0 };
    [h.x, h.z] = [wet[0]![0] - 40, wet[0]![1] + 20];
    fence.hold(h);
    let next = 1;
    for (let t = 0; t < 8000 && next < wet.length - 1; t++) {
      // Towards a place just beyond the next corner, so that the border is what holds the hole.
      const [x, z] = wet[next]!;
      const d = Math.hypot(x - h.x, z - h.z);
      if (d < h.r + 12) next++;
      else {
        h.x += ((x - h.x) / d) * 1.5;
        h.z += ((z - h.z) / d) * 1.5;
        fence.hold(h);
        expect(fence.within(h.x, h.z, h.r - 0.6), `${Math.round(h.x)},${Math.round(h.z)}`).toBe(true);
      }
    }
    expect(next).toBe(wet.length - 1);
  });

  it('feeds a small hole on the way from the lighthouse out to the border and back', () => {
    // From the shore beside the lighthouse out to the east and back, as a player would who eats what lies ahead.
    const game = new Game({ seed: SEED, plan: plan(), x: 1700, z: -140 });
    let least = 100;
    let out = true;
    let back = false;
    let t = 0;
    for (; t < 400 && !back && !game.over; t += 1 / 30) {
      if (game.choice) game.choose(game.choice[0]!);
      // On towards the goal, and aside for what can be eaten close ahead.
      const { x, z, r } = game.hole;
      // The largest bite for the way to it counts.
      let [dx, dz, best] = [out ? 1 : -1, 0, 0];
      for (const c of game.world.chunks.values()) {
        for (const o of c.objs) {
          if (!o || o.state !== State.Still || !canSwallow(o.arch.need, r)) continue;
          const d = Math.hypot(o.x - x, o.z - z);
          const worth = Math.min(1.2, o.arch.need / r) ** 1.7 / (d + 4);
          // Walk the border only for a better bite that is close enough to reach.
          if (worth > best && d < 45 && (o.x - x) * (out ? 1 : -1) > -5 && game.plan.fence!.within(o.x, o.z, 1)) [dx, dz, best] = [(o.x - x) / (d || 1), (o.z - z) / (d || 1), worth];
        }
      }
      game.update(1 / 30, dx, dz);
      least = Math.min(least, game.hunger);
      if (out && toBorder(game.hole.x, game.hole.z) < game.hole.r + 3) out = false;
      else if (!out && game.hole.x < 1745) back = true;
    }
    expect(back).toBe(true);
    expect(least).toBeGreaterThan(20);
  });
});
