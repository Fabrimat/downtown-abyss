/** Houses wall to wall, see src/sim/plan/terraces.ts: pieces of one house look like one. */
import { describe, expect, it } from 'vitest';
import { buildModel, type Parts } from '../src/render/geometry';
import { SLICE } from '../src/render/models/parts';
import { OPEN, TERRACE, floorsOf, terraces, type Part } from '../src/sim/plan/terraces';

const part = (x: number, z: number, more: Partial<Part> = {}): Part => ({ x, z, yaw: 0, w: 10, d: 10, high: 13, tint: 1, ...more });
/** One street in the south at z = 5, and one in the east at `x`. */
const streets = (x: number) => (px: number, pz: number): number | null => (pz >= 4.9 && pz < 6 ? 1 : px >= x - 0.1 && px < x + 1 ? 2 : null);
const sides = (colour: number): number => colour & 7;

describe('houses wall to wall', () => {
  it('have no ledge between two pieces, and the same colour and roof', () => {
    const [a, b, c] = terraces([part(0, 0), part(10, 0), part(20, 0)], streets(1000));
    expect([a, b, c].map((t) => t!.key)).toEqual(['casa', 'casa', 'casa']);
    expect(sides(a!.colour)).toBe(OPEN.left | OPEN.back);
    expect(sides(b!.colour)).toBe(OPEN.back);
    expect(sides(c!.colour)).toBe(OPEN.right | OPEN.back);
    expect(new Set([a, b, c].map((t) => t!.colour >> 3)).size).toBe(1);
  });

  it('cut off the corner between two streets, whichever way the piece was turned', () => {
    for (const [yaw, open] of [[0, OPEN.back], [Math.PI / 2, OPEN.back]] as const) {
      // Another house leans against its left side as seen from the south.
      const [corner] = terraces([part(0, 0, { yaw }), part(-10, 0, { tint: 2 })], streets(5));
      expect(corner!.key).toBe('canto');
      // South is always its front, and the street in the east on its right.
      expect(Math.sin(corner!.yaw)).toBeCloseTo(0, 5);
      expect(Math.cos(corner!.yaw)).toBeCloseTo(1, 5);
      // It always looks at both streets.
      expect(sides(corner!.colour)).toBe(open | OPEN.right);
    }
  });

  it('keep width and depth when a corner is turned', () => {
    const [corner] = terraces([part(0, 0, { yaw: Math.PI / 2, w: 10, d: 14 })], (x, z) => (x > 6.9 ? 1 : z > 4.9 ? 2 : null));
    expect(corner!.key).toBe('canto');
    expect(corner!.w).toBeGreaterThanOrEqual(14.1);
    expect(corner!.w).toBeLessThan(14.16);
    expect(corner!.d).toBeCloseTo(10.1, 5);
  });

  it('show the side above a lower neighbour, and not the one behind a higher', () => {
    const [low, tall] = terraces([part(0, 0, { high: 9 }), part(10, 0, { high: 17 })], streets(1000));
    expect(sides(low!.colour) & OPEN.right).toBe(0);
    expect(sides(tall!.colour) & OPEN.left).toBe(OPEN.left);
  });

  it('have as many floors as fit into the height that was measured', () => {
    expect([4.6, 9.1, 15, 16.5, 21.5, 25, 29].map((h) => floorsOf(h))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(floorsOf(21.5, true)).toBe(6);
    const [low, seven] = terraces([part(0, 0, { high: 4.6 }), part(40, 0, { high: 29 })], streets(1e6));
    expect(low!.high).toBe(5.2);
    expect(seven!.key).toBe('casa');
    expect(seven!.high).toBe(29);
  });

  it('are plain blocks where the map says so or when they are very high, without tiles', () => {
    const all = terraces(Array.from({ length: 40 }, (_, k) => part(k * 30, 0, k % 2 ? { modern: true } : { high: 36 })), streets(1e6));
    expect(all.every((t) => t.key === 'condominio' && (t.colour & OPEN.tiles) === 0)).toBe(true);
  });

  it('do not all have the same roof and colour', () => {
    const all = terraces(Array.from({ length: 60 }, (_, k) => part(k * 30, 0, { tint: k % 6 })), streets(1e6));
    const tiles = all.filter((t) => t.colour & OPEN.tiles).length;
    expect(tiles).toBeGreaterThan(5);
    expect(tiles).toBeLessThan(30);
    expect(new Set(all.map((t) => t.colour >> 4)).size).toBeGreaterThan(6);
  });

  it('keep the small things on their roofs whole, and draw them last', () => {
    const ONTOP: readonly number[] = [SLICE.some, SLICE.tank, SLICE.aerial, SLICE.wash, SLICE.shade];
    for (const key of ['casa', 'canto', 'condominio'] as const) {
      const { geometry } = buildModel(key);
      const [pos, fx] = [geometry.getAttribute('position'), geometry.getAttribute('aFx')];
      const { extras, leaves } = geometry.userData as Parts;
      expect(extras).toBeGreaterThan(0);
      expect(extras).toBeLessThan(pos.count);
      // Winter takes nothing away.
      expect(leaves).toBe(pos.count);
      const places = new Map<number, Set<string>>();
      for (let i = 0; i < pos.count; i++) {
        const [move, x, z] = [fx.getZ(i), pos.getX(i), pos.getZ(i)];
        if (move >= SLICE.tank) expect(i).toBeGreaterThanOrEqual(extras!);
        if (move === SLICE.some) expect(i).toBeLessThan(extras!);
        // Simple graphics do without the balconies of the fifth floor.
        if (key !== 'condominio' && fx.getW(i) >> 5 === 5) expect(i).toBeGreaterThanOrEqual(extras!);
        if (!ONTOP.includes(move)) continue;
        // In the middle, or close to one edge: whatever lies on both sides of the limit would be pulled apart.
        const half = (v: number): number => (Math.abs(v) < TERRACE.size / 4 ? 0 : v < 0 ? -1 : 1);
        places.set(move, (places.get(move) ?? new Set<string>()).add(`${half(x)},${half(z)}`));
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(TERRACE.size / 2 - 0.2);
      }
      expect([...places.keys()].sort()).toEqual(ONTOP);
      for (const place of places.values()) expect(place.size).toBe(1);
    }
  });
});
