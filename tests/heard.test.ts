import { describe, expect, test } from 'vitest';
import type { Game } from '../src/sim/game';
import { seat } from '../src/ui/edge';
import { heard } from '../src/ui/heard';

type Part = Record<string, unknown>;
/** Only what the signs read. */
function city(parts: { cars?: Part[]; heli?: Part; rover?: Part; boat?: Part | null; trains?: Part[]; fires?: Part[] } = {}): Game {
  return {
    hole: { x: 0, z: 0, r: 2 },
    range: 40,
    traffic: { cars: parts.cars ?? [] },
    crews: { heli: parts.heli ?? { active: false } },
    field: { rover: parts.rover ?? { active: false, obj: null } },
    tender: { boat: parts.boat ?? null },
    trains: { list: parts.trains ?? [] },
    services: { fires: parts.fires ?? [] },
  } as never;
}

describe('signs for sounds', () => {
  test('a quiet city has none', () => {
    expect(heard(city())).toEqual([]);
    expect(heard(city({ cars: [{ active: true, obj: { x: 5, z: 0 } }] }))).toEqual([]);
  });

  test('every kind has one, for the nearest', () => {
    const cars = [
      { active: true, rushing: true, obj: { x: 25, z: 0 } },
      { active: true, rushing: true, obj: { x: -12, z: 0 } },
      { active: false, rushing: true, obj: { x: 1, z: 0 } },
      { active: true, hunter: true, rushing: true, obj: { x: 0, z: 14 } },
    ];
    const now = heard(city({ cars, heli: { active: true, x: 0, z: -20 }, fires: [{ active: true, lit: false, x: 3, z: 3 }] }));
    expect(now.map((s) => [s.kind, s.x, s.z])).toEqual([['siren', -12, 0], ['helicopter', 0, -20], ['mixer', 0, 14]]);
  });

  test('what is too far to be heard, or stands still, is not there', () => {
    expect(heard(city({ cars: [{ active: true, rushing: true, obj: { x: 90, z: 0 } }] }))).toEqual([]);
    expect(heard(city({ trains: [{ active: true, v: 0, cars: [{ x: 9, z: 0 }] }] }))).toEqual([]);
    expect(heard(city({ trains: [{ active: true, v: -6, cars: [{ x: 9, z: 0 }] }] }))).toHaveLength(1);
  });

  test('a sign stands on the side it comes from, and on the screen', () => {
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1600, 900]] as const) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [3, -4]] as const) {
        const { x, y } = seat(dx, dz, w, h);
        expect(Math.sign(Math.round(x - w / 2))).toBe(Math.sign(dx));
        expect(Math.sign(Math.round(y - h / 2))).toBe(Math.sign(dz));
        expect(x).toBeGreaterThanOrEqual(30);
        expect(x).toBeLessThanOrEqual(w - 30);
        // On a phone the papers lie above and below.
        const room = Math.min(w, h) < 600 ? h * 0.2 : 30;
        expect(y).toBeGreaterThan(room);
        expect(y).toBeLessThan(h - room);
      }
    }
  });
});
