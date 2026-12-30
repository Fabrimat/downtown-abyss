/** Rails that the map of a real city lays into its streets. */
import { describe, expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { Parts, type Sheet } from '../src/sim/plan/parts';
import { mixed } from '../src/sim/plan/profile';
import { RealPlan } from '../src/sim/plan/real';
import { railed, tramStops } from '../src/sim/plan/tracks';
import { everything, messina, sheets } from './cities';

/** A long street without corners in this sheet, by its place in it. */
function straight(sheet: Sheet): number {
  return sheet.lines.findIndex(([kind, a, b, half, ...between]) => kind === 'street' && half === 3.6 && between.length === 0 && hypot(sheet.nodes[a * 2]! - sheet.nodes[b * 2]!, sheet.nodes[a * 2 + 1]! - sheet.nodes[b * 2 + 1]!) > 60);
}

describe('rails in the map of a real city', () => {
  const which = sheets.findIndex((s) => straight(s) >= 0);
  const sheet = sheets[which]!;
  const at = straight(sheet);
  const city = (own: Sheet): RealPlan => {
    const parts = new Parts(messina.sheets);
    parts.take(which, own);
    return new RealPlan(messina, 7, false, parts);
  };

  test('lie in the streets that it names, and nowhere else', () => {
    const lines = everything(city({ ...sheet, rails: [[at, 'shared']], halts: [[at, 1, 25, 'Here'], [at, -1, 32, 'There']] })).net.lines.filter(railed);
    expect(lines).toHaveLength(1);
    const [l] = lines;
    expect(mixed(l!)).toBe(true);
    expect(l!.halts!.map((h) => h.name)).toEqual(['Here', 'There']);
  });

  test('have their stops where the map says', () => {
    const plan = city({ ...sheet, rails: [[at, 'shared']], halts: [[at, 1, 25, 'Here'], [at, -1, 32, 'There']] });
    const [l] = everything(plan).net.lines.filter(railed);
    expect(tramStops(plan, l!)).toEqual([{ side: 1, s: 25, last: false }, { side: -1, s: 32, last: false }]);
  });

  test('have a strip of their own where there is room for it, and share the lane where there is none', () => {
    const kind = (half: number, way: 'own' | 'shared' | 'foot'): string | undefined => {
      const lines = sheet.lines.map((l, k): Sheet['lines'][number] => (k === at ? [l[0], l[1], l[2], half] : l));
      return everything(city({ ...sheet, lines, rails: [[at, way]] })).net.lines.find(railed)!.profile;
    };
    expect([kind(8.9, 'own'), kind(7, 'own'), kind(5, 'own')]).toEqual(['tram', 'strip', 'setts']);
    expect([kind(7, 'shared'), kind(3.6, 'foot')]).toEqual(['setts', 'setts']);
  });

  test('are not made up where it has none', () => {
    expect(everything(city({ ...sheet, rails: [], halts: [] })).net.lines.some(railed)).toBe(false);
  });
});
