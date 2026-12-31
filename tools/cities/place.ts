/** Where things of a map lie: from degrees to metres around one place, and how high the ground is there. */
import { readFileSync } from 'node:fs';
import type { XZ } from './graph.ts';

export interface Place { lat: number; lon: number }
export interface Thing {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: (Place | null)[];
  members?: { type: string; role: string; geometry?: (Place | null)[] }[];
  tags?: Record<string, string>;
}

export interface Frame {
  /** Metres east and south of the origin. */
  local(lat: number, lon: number): XZ;
  line(g: readonly (Place | null)[] | undefined): XZ[];
  /** Reads a height model, in UTM or in degrees, one value of 32 bits per place and not packed. */
  terrain(file: string): (x: number, z: number) => number;
  /** The same, with NaN where nothing was measured. */
  measured(file: string): (x: number, z: number) => number;
  /** What stands on the ground: a model of the surface minus one of the terrain, of the same place. NaN outside of them, and where one of them has nothing. */
  above(surface: string, terrain: string): (x: number, z: number) => number;
}

export function frame(origin: readonly [number, number]): Frame {
  /** UTM zones are six degrees wide. */
  const ZONE = Math.floor((origin[1] + 180) / 6) * 6 - 177;

  /** Metres east and north. */
  function utm(lat: number, lon: number): [number, number] {
    const a = 6378137;
    const f = 1 / 298.257223563;
    const e2 = f * (2 - f);
    const p = (lat * Math.PI) / 180;
    const l = ((lon - ZONE) * Math.PI) / 180;
    const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
    const t = Math.tan(p) ** 2;
    const c = (e2 / (1 - e2)) * Math.cos(p) ** 2;
    const q = l * Math.cos(p);
    const m = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * p - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * p) + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * p) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * p));
    return [500000 + 0.9996 * n * (q + ((1 - t + c) * q ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c) * q ** 5) / 120), 0.9996 * (m + n * Math.tan(p) * ((q * q) / 2 + ((5 - t + 9 * c + 4 * c * c) * q ** 4) / 24))];
  }

  const [east, north] = utm(...origin);
  /** Metres east and south of the origin. */
  const local = (lat: number, lon: number): XZ => {
    const [e, n] = utm(lat, lon);
    return [e - east, north - n];
  };
  const line = (g: readonly (Place | null)[] | undefined): XZ[] => (g ?? []).flatMap((p) => (p ? [local(p.lat, p.lon)] : []));

  /** Reads the heights. */
  function terrain(file: string, none = 0): (x: number, z: number) => number {
    const b = readFileSync(file);
    const le = b.toString('latin1', 0, 2) === 'II';
    const u16 = (o: number): number => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
    const u32 = (o: number): number => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
    const f32 = (o: number): number => (le ? b.readFloatLE(o) : b.readFloatBE(o));
    const f64 = (o: number): number => (le ? b.readDoubleLE(o) : b.readDoubleBE(o));
    const tags = new Map<number, number[]>();
    const dir = u32(4);
    for (let k = 0; k < u16(dir); k++) {
      const o = dir + 2 + k * 12;
      const type = u16(o + 2);
      const n = u32(o + 4);
      const size = { 3: 2, 4: 4, 12: 8 }[type];
      if (!size) continue;
      const at = size * n > 4 ? u32(o + 8) : o + 8;
      tags.set(u16(o), Array.from({ length: n }, (_, i) => (type === 3 ? u16 : type === 4 ? u32 : f64)(at + i * size)));
    }
    const one = (t: number): number => tags.get(t)?.[0] ?? NaN;
    if (one(259) !== 1 || one(258) !== 32) throw new Error('only plain heights of 32 bits');
    // In tiles, or in strips that are as wide as the whole.
    const tiled = tags.has(322);
    const [w, h] = [one(256), one(257)];
    const [tw, th, from] = tiled ? [one(322), one(323), tags.get(324)!] : [w, Math.min(h, one(278) || h), tags.get(273)!];
    const tie = tags.get(33922)!;
    const step = tags.get(33550)!;
    const at = (i: number, j: number): number => {
      if (Number.isNaN(none) && (i < 0 || j < 0 || i >= w || j >= h)) return none;
      const x = Math.min(w - 1, Math.max(0, i));
      const y = Math.min(h - 1, Math.max(0, j));
      const v = f32(from[Math.floor(y / th) * Math.ceil(w / tw) + Math.floor(x / tw)]! + ((y % th) * tw + (x % tw)) * 4);
      // Over the sea there is nothing.
      return v > -10 && v < 4000 ? v : none;
    };
    if (step[0]! > 0.01) return (x, z) => at(Math.floor((east + x - tie[3]!) / step[0]!), Math.floor((tie[4]! - (north - z)) / step[1]!));
    // In degrees. For a few hundred metres they are as good as straight, but not quite parallel to the metres.
    const [lat, lon] = origin;
    const [ex, ez] = local(lat, lon + 0.001);
    const [sx, sz] = local(lat - 0.001, lon);
    const den = ex * sz - ez * sx;
    return (x, z) => at(Math.floor((lon + ((x * sz - z * sx) / den) * 0.001 - tie[3]!) / step[0]!), Math.floor((tie[4]! - lat + ((ex * z - ez * x) / den) * 0.001) / step[1]!));
  }

  const above = (surface: string, ground: string): ((x: number, z: number) => number) => {
    const [top, low] = [terrain(surface, NaN), terrain(ground, NaN)];
    return (x, z) => top(x, z) - low(x, z);
  };

  return { local, line, terrain: (file) => terrain(file), measured: (file) => terrain(file, NaN), above };
}
