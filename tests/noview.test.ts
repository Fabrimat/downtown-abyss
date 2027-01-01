/**
 * Nobody ever gets to see where the built map of Messina ends: from all along its border, with the smallest and the
 * largest hole, on every shape of screen, and also while the camera steps back for a landmark or goes around one.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { Lens, ZOOM } from '../src/sim/lens';
import { RealPlan } from '../src/sim/plan/real';
import { apart, boxOf, buildings, NEAR, type Sight } from '../src/sim/sights';
import type { Terrain } from '../src/sim/terrain';
import { distances } from '../src/render/tour';
import { messina, parts } from './cities';

const map = messina;
const plan = new RealPlan(map, 1, false, parts());
const land: Terrain = plan.land();
const fence = plan.fence;

/** West, north, east and south end of what is built: what the heights cover. */
const { x: x0, z: z0, step, wide, high } = map.land;
const WINDOW = [x0, z0, x0 + (wide - 1) * step, z0 + ((high ?? 0) - 1) * step] as const;

/** The outlines of the sea. */
const seas = map.blocks.filter((b) => b.area === 'water').map((b) => b.ring.flatMap((ref) => {
  const line = map.lines[Math.abs(ref) - 1]!;
  const [a, b2] = [line[1] as number, line[2] as number];
  const node = (k: number): number[] => [map.nodes[k * 2]!, map.nodes[k * 2 + 1]!];
  const pts = [node(a), ...Array.from({ length: (line.length - 4) / 2 }, (_, k) => [line[4 + k * 2] as number, line[5 + k * 2] as number]), node(b2)];
  return (ref > 0 ? pts : pts.reverse()).slice(0, -1);
}));
const inSea = (x: number, z: number): boolean => seas.some((ring) => ring.reduce((odd, [ax, az], k) => {
  const [bx, bz] = ring[(k + 1) % ring.length]!;
  return (az! > z) !== (bz! > z) && x < ax! + ((z - az!) / (bz! - az!)) * (bx! - ax!) ? !odd : odd;
}, false));

/** Metres by which a place lies beyond the end of the map, 0 if it is built or is water. */
function beyond(x: number, z: number): number {
  const [w, n, e, s] = WINDOW;
  const out = Math.max(w - x, n - z, x - e, z - s, 0);
  return out === 0 || inSea(x, z) ? 0 : out;
}

const SCREENS = { phone: 0.46, side: 2.17, wide: 1.78 };
const RADII = { small: 0.85, large: 22 };

interface Found {
  /** Metres that are missing, on the west, north, south and east side. */
  missing: number;
  /** Metres from the border to the farthest ground in the picture. */
  reach: number;
  where: string;
}
const found: Record<string, Found> = {};
const note = (key: string, x: number, z: number, hx: number, hz: number): void => {
  const by = beyond(x, z);
  const [w, n, , s] = WINDOW;
  const side = by === 0 ? '' : z < n ? 'north' : z > s ? 'south' : x < w ? 'west' : 'east';
  const f = (found[key] ??= { missing: 0, reach: 0, where: '' });
  f.reach = Math.max(f.reach, Math.hypot(x - hx, z - hz));
  if (by > f.missing) Object.assign(f, { missing: by, where: `${side} at ${Math.round(x)},${Math.round(z)} from ${Math.round(hx)},${Math.round(hz)}` });
};

/** The ground along the edges of the picture, no further than the haze. */
function corners(lens: Lens, aspect: number, see: (x: number, z: number) => void): void {
  const tanY = Math.tan((lens.fov * Math.PI) / 360);
  const tanX = tanY * aspect;
  const [sin, cos, south, east] = [Math.sin(lens.pitch), Math.cos(lens.pitch), Math.sin(lens.yaw), Math.cos(lens.yaw)];
  const haze = lens.dist + lens.range * 1.35;
  for (let k = 0; k <= 8; k++) {
    for (const [a, up] of [[k / 4 - 1, 1], [k / 4 - 1, -1], [-1, k / 4 - 1], [1, k / 4 - 1]] as const) {
      const side = a * tanX;
      const b = -cos - up * tanY * sin;
      const dx = side * east + b * south;
      const dz = b * east - side * south;
      const fall = sin - up * tanY * cos;
      const length = Math.hypot(dx, dz, fall);
      let t = 0;
      while (t * length < haze && lens.y - fall * t - land.surface(lens.x + dx * t, lens.z + dz * t) > 0.5) t += 4 / length;
      see(lens.x + dx * t, lens.z + dz * t);
    }
  }
}

/** Nothing is drawn further from the hole than what is loaded around it, see `plan_` in world.ts. */
function loaded(lens: Lens, h: { x: number; z: number }, x: number, z: number): [number, number] {
  const most = lens.range + 72;
  const d = Math.hypot(x - h.x, z - h.z);
  return d > most ? [h.x + ((x - h.x) * most) / d, h.z + ((z - h.z) * most) / d] : [x, z];
}

/** Places of a hole of radius `r` all along the border, on land or on water. */
function* along(r: number): Generator<[x: number, z: number, on: 'land' | 'water']> {
  const { pts } = fence!;
  const n = pts.length / 2;
  for (let k = 0; k < n; k++) {
    const [ax, az, bx, bz] = [pts[k * 2]!, pts[k * 2 + 1]!, pts[((k + 1) % n) * 2]!, pts[((k + 1) % n) * 2 + 1]!];
    const d = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < d; s += 25) {
      const [px, pz] = [ax + ((bx - ax) * s) / d, az + ((bz - az) * s) / d];
      const h = { x: px - ((bz - az) / d) * (r + 0.2), z: pz + ((bx - ax) / d) * (r + 0.2), r, vx: 0, vz: 0 };
      fence!.hold(h);
      yield [h.x, h.z, k >= map.wet[0] && k < map.wet[1] ? 'water' : 'land'];
    }
  }
}

const sights: Sight[] = buildings(map.landmarks).map((b) => boxOf(b, b.parts, (x, z) => land.surface(x, z)));
/** Is the border so close that its end could show at all? */
const near = (s: Sight): boolean => !fence!.within(s.x, s.z, 450);

describe('the end of the built map of Messina', () => {
  it('never shows from the border', () => {
    for (const [size, r] of Object.entries(RADII)) {
      for (const [x, z, on] of along(r)) {
        for (const aspect of Object.values(SCREENS)) {
          for (const zoom of [ZOOM.usual, ZOOM.max]) {
            const lens = new Lens(land);
            lens.wish = zoom;
            const h = { x, z, r, vx: 0, vz: 0 };
            lens.cut(h);
            lens.follow(h, 0, aspect);
            corners(lens, aspect, (gx, gz) => note(`${on}, ${size} hole, ${zoom === ZOOM.max ? 'far' : 'usual'} camera`, ...loaded(lens, h, gx, gz), x, z));
          }
        }
      }
    }
    expect(Object.entries(found).filter(([, f]) => f.missing > 0)).toEqual([]);
  });

  it('never shows while the camera steps back for a landmark', () => {
    for (const s of sights.filter(near)) {
      for (const [size, r] of Object.entries(RADII)) {
        for (let k = 0; k < 8; k++) {
          const out = Math.max(s.wide, s.deep) + NEAR.in + r;
          const h = { x: s.x + Math.sin((k * Math.PI) / 4) * out, z: s.z + Math.cos((k * Math.PI) / 4) * out, r, vx: 0, vz: 0 };
          fence!.hold(h);
          if (apart(s, h.x, h.z) > NEAR.out + NEAR.radii * r) continue;
          for (const aspect of Object.values(SCREENS)) {
            const lens = new Lens(land);
            lens.wish = ZOOM.max;
            lens.cut(h);
            lens.sight = s;
            for (let t = 0; t < 80; t++) lens.follow(h, 0.1, aspect);
            if (lens.moved) corners(lens, aspect, (gx, gz) => note(`landmark, ${size} hole`, ...loaded(lens, h, gx, gz), h.x, h.z));
          }
        }
      }
    }
    expect(Object.entries(found).filter(([k, f]) => k.startsWith('landmark') && f.missing > 0)).toEqual([]);
  });

  it('never shows during a tour', () => {
    const short: string[] = [];
    for (const s of sights) {
      // All that a tour loads, see Tour in src/render/tour.ts, and what of it can be on the screen.
      const around = Math.min(330, Math.max(90, Math.hypot(s.wide, s.deep) * 2.6 + 70));
      let worst = 0;
      let where = '';
      for (const aspect of Object.values(SCREENS)) {
        const tanY = Math.tan((((aspect < 1 ? 50 : 36) / 2) * Math.PI) / 180);
        const far = distances(s, 0.45, tanY * aspect, tanY);
        far.forEach((dist, k) => {
          const yaw = (k / far.length) * Math.PI * 2;
          const lens = new Lens(land);
          const y = (s.low + s.high) / 2;
          const flat = Math.cos(0.34) * dist;
          Object.assign(lens, { x: s.x + Math.sin(yaw) * flat, y: y + Math.sin(0.34) * dist, z: s.z + Math.cos(yaw) * flat, pitch: 0.34, yaw, fov: (Math.atan(tanY) * 360) / Math.PI, dist, range: (around * 0.95) / 1.35 });
          corners(lens, aspect, (gx, gz) => {
            // Nothing is drawn further from the building than what has been loaded.
            const d = Math.hypot(gx - s.x, gz - s.z);
            const [x, z] = d > around ? [s.x + ((gx - s.x) * around) / d, s.z + ((gz - s.z) * around) / d] : [gx, gz];
            const by = beyond(x, z);
            if (by > worst) [worst, where] = [by, `${Math.round(x)},${Math.round(z)}`];
          });
        });
      }
      if (worst > 0) short.push(`${s.name ?? s.id}: ${Math.round(worst)} m at ${where}`);
    }
    expect(short).toEqual([]);
  });
});

// The table of the measurement.
afterAll(() => {
  if (process.env.NOVIEW) console.log(Object.entries(found).map(([key, f]) => `${key}: reach ${Math.round(f.reach)} m, missing ${Math.round(f.missing)} m ${f.where}`).join('\n'), '\nwindow', WINDOW.join());
});
