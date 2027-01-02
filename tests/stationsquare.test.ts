import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import { along } from '../src/sim/plan/shape';
import { everything, messina, parts } from './cities';

const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const stop = everything(plan).net.lines.find((l) => l.halts?.some((h) => h.name === 'Via La Farina'))!;

/** Where the tram comes out of Via La Farina into Via Primo Settembre. */
const CROSSING = [489, 698] as const;

describe('Piazza della Repubblica at the central station', () => {
  test('has the tram stop in Via La Farina, shortly after the crossing with Via Primo Settembre', () => {
    for (const h of stop.halts!) {
      const [x, z] = along(stop.pts, h.s);
      expect(Math.hypot(x - CROSSING[0], z - CROSSING[1])).toBeLessThan(100);
      expect(z).toBeGreaterThan(CROSSING[1]);
    }
    expect(stop.halts!.map((h) => h.side).sort()).toEqual([-1, 1]);
  });

  test('lets the trams of both directions through for five minutes, and nothing jams at the crossing', { timeout: 600_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [478, 740], mode: 'sated' });
    game.range = 300;
    const since = new Map<object, number>();
    const seen = new Set<number>();
    let [tram, car] = [0, 0];
    const still = (who: object, standing: boolean): number => {
      if (!standing) since.delete(who);
      else if (!since.has(who)) since.set(who, game.time);
      return standing ? game.time - since.get(who)! : 0;
    };
    for (let k = 0; k < 300 * 30; k++) {
      // Beside the square, too small to take anything that drives.
      Object.assign(game.hole, { x: 530, z: 760 });
      game.attention = 0;
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      for (const t of game.trams.list) {
        const o = t.coaches[0]?.obj;
        const near = t.active && !!o && Math.hypot(o.x - 462, o.z - 735) < 90;
        tram = Math.max(tram, still(t, near && t.v < 0.05));
        // Northbound and southbound, told apart by the way they move between two looks.
        if (near && t.v > 1 && k % 30 === 0) seen.add(Math.sign(t.coaches[0]!.obj.z - t.coaches[4]!.obj.z));
      }
      for (const c of game.traffic.cars) {
        const near = c.active && Math.hypot(c.obj.x - CROSSING[0], c.obj.z - CROSSING[1]) < 60;
        car = Math.max(car, still(c, near && c.v < 0.05 && c.visit?.phase !== 'stay'));
      }
    }
    console.log(`longest stand near the square: tram ${tram.toFixed(1)} s, car ${car.toFixed(1)} s`);
    expect([...seen].sort()).toEqual([-1, 1]);
    // A red light can cost two or three rounds of 25.8 s, a stop some seconds more.
    expect(tram).toBeLessThan(90);
    expect(car).toBeLessThan(100);
  });
});
