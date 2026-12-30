/**
 * Everybody keeps to the lanes that are painted: nothing with an engine drives over the strip in the middle
 * of a wide road, on its tracks or on its cycle paths. TELL=1 prints how close they come. SEEDS=1,2 picks cities.
 */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import type { Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { lanesOf, type Profile } from '../src/sim/plan/profile';
import { bentAt } from '../src/sim/plan/bays';
import { along, away } from '../src/sim/plan/shape';
import { massFor } from './places';

const DT = 1 / 30;
const SEEDS = (process.env['SEEDS'] ?? '1,2').split(',').map(Number);
const SECONDS = Number(process.env['SECONDS'] ?? 60);
/** Half of the green strip between the two directions. */
const STRIP = 0.32;
/** An axle on the line is nobody's fault. */
const SLACK = 0.12;
/** Around the platform of a tram a lane bends: so many metres earlier or later than the paint. */
const EARLY = 2.5;
/** Seconds that it takes to come back from the kerb after a siren. */
const BACK = 3;

/** The nearest long road of a sort, and a place beside it where the hole troubles nobody. */
function road(seed: number, profile: Profile): Line | null {
  const plan = new Plan(seed);
  let best: Line | null = null;
  let most = Infinity;
  for (let i = -4; i < 4; i++) {
    for (let j = -4; j < 4; j++) {
      for (const l of plan.lines(plan.face(i, j))) {
        if (l.profile !== profile || l.length < 70) continue;
        const [x, z] = along(l.pts, l.length / 2);
        if (Math.hypot(x, z) >= most) continue;
        most = Math.hypot(x, z);
        best = l;
      }
    }
  }
  return best;
}

describe.each(SEEDS)('city %i', (seed) => {
  test.each(['avenue', 'bus', 'cycle', 'tram'] as const)('nobody leaves the lanes of a wide road: %s', (profile) => {
    const line = road(seed, profile);
    // Not every city has all of them close to the start. The second one has.
    if (!line) return void expect(seed).not.toBe(2);
    const [lx, lz, dx, dz] = along(line.pts, line.length / 2);
    const game = new Game({ seed, x: lx - dz * (line.half + 9), z: lz + dx * (line.half + 9), mass: massFor(0.85), mode: 'sated' });
    game.range = 90;
    game.prepare();
    const lanes = lanesOf(line).filter((l) => l.use === 'car' || l.use === 'bus');
    const inner = Math.max(STRIP, lanes[0]!.at - lanes[0]!.wide / 2);
    const outer = lanes.at(-1)!.at + lanes.at(-1)!.wide / 2;
    const made = new Map<unknown, number>();
    const bad = new Set<string>();
    let seen = 0;
    let least = Infinity;
    let most = 0;
    for (let t = 0; t < SECONDS; t += DT) {
      game.hunger = 90;
      game.attention = 0;
      game.update(DT, 0, 0);
      for (const c of game.traffic.cars) {
        // Sirens take the middle and others make room for them. Whoever turns round or has crashed is somewhere else for a moment.
        if (!c.active || c.line.profile !== profile || c.turn >= 0 || c.duty || c.aside || c.swing > 0 || c.crash > 0 || c.over || !c.obj) {
          made.set(c, t);
          continue;
        }
        // Nor is anybody back in the lane at once.
        if (c.pull > c.side && t - (made.get(c) ?? -99) < BACK) continue;
        const off = away(c.line.pts, c.obj.x, c.obj.z);
        const [a, b] = [off - c.wide / 2, off + c.wide / 2];
        seen++;
        least = Math.min(least, a);
        most = Math.max(most, b);
        const s = c.dir > 0 ? c.s : c.line.length - c.s;
        const bends = [-EARLY, 0, EARLY].map((by) => bentAt(c.dir, s + by, game.world.cutter.bays(c.line)));
        if (a < inner + Math.min(...bends) - SLACK || b > outer + Math.max(...bends) + SLACK) bad.add(`${c.obj.arch.key} from ${a.toFixed(2)} to ${b.toFixed(2)}, the lanes from ${inner.toFixed(2)} to ${outer.toFixed(2)}, bent by ${bends.map((q) => q.toFixed(2)).join(' ')}, v ${c.v.toFixed(1)}, ${t.toFixed(1)} s, shift ${c.pull.toFixed(2)} on its way to ${c.side.toFixed(2)}, lane ${c.lane}, ${c.halt ? 'stops here' : 'no stop'}, sirens ${game.traffic.cars.filter((k) => k.active && k.duty).length}`);
      }
    }
    if (process.env['TELL']) console.log(`LANES ${seed} ${profile}: ${seen} looks, from ${least.toFixed(2)} to ${most.toFixed(2)}, lanes from ${inner.toFixed(2)} to ${outer.toFixed(2)}`);
    expect([...bad].slice(0, 10)).toEqual([]);
    expect(seen).toBeGreaterThan(100);
  });
});
