import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { CityMap } from '../src/sim/plan/real';
import { inside } from '../src/sim/plan/shape';
import { Rim, type Around } from '../src/ui/around';
import { read } from './cities';

describe.each(['messina', 'gent'])('the surroundings of %s', (name) => {
  const map = read<CityMap>(name);
  const around = read<Around>(`${name}_around`);
  const rim = new Rim(map.fence);

  it('are a small file that names its sources', () => {
    expect(around.name).toBe(name);
    for (const word of ['OpenStreetMap contributors', 'ODbL', 'openstreetmap.org/copyright']) expect(around.notice).toContain(word);
    expect(gzipSync(readFileSync(`src/cities/${name}_around.json`)).length).toBeLessThan(60_000);
  });

  it('reach as far as one can look', () => {
    let [w, n, e, s] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const list of [around.land ?? [], around.built, around.green, around.water, around.hills, around.rails, around.roads.map((q) => q.slice(1))]) {
      for (const p of list) {
        let [x, z] = [0, 0];
        for (let k = 0; k < p.length; k += 2) {
          [x, z] = [x + p[k]! * around.unit, z + p[k + 1]! * around.unit];
          [w, n, e, s] = [Math.min(w, x), Math.min(n, z), Math.max(e, x), Math.max(s, z)];
        }
      }
    }
    const far = rim.margin + rim.end;
    for (let k = 0; k < map.fence.length; k += 2) {
      const [x, z] = [map.fence[k]!, map.fence[k + 1]!];
      expect(x - far).toBeGreaterThan(w);
      expect(x + far).toBeLessThan(e);
      expect(z - far).toBeGreaterThan(n);
      expect(z + far).toBeLessThan(s);
    }
  });

  it('end where the view is held, all around the city and along its real shape', () => {
    const [x, z] = [0, 0];
    expect(rim.beyond(x, z)).toBeLessThan(0);
    expect(rim.hold(x, z)).toEqual([x, z]);
    for (let a = 0; a < 6.28; a += 0.1) {
      const [u, v] = rim.hold(Math.cos(a) * 50_000, Math.sin(a) * 50_000);
      expect(inside(map.fence, u, v)).toBe(false);
      expect(rim.beyond(u, v)).toBeLessThanOrEqual(rim.margin * 0.5 + 0.01);
      expect(rim.beyond(u, v)).toBeGreaterThan(rim.margin * 0.49);
      // Who is held stays there.
      const [p, q] = rim.hold(u, v);
      expect(Math.hypot(p - u, q - v)).toBeLessThan(0.01);
    }
  });
});
