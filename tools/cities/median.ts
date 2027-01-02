/**
 * A street of two carriageways with a strip of trees between them. The recipe names the street and says between which
 * latitudes the aerial photo shows the strip. The two carriageways are drawn narrow enough to leave room for it, and
 * the strip is laid only where there really is room, clear of the streets that cross it and of the crossings for people.
 */
import { away, type Edge, type XZ } from './graph.ts';

export interface Median {
  why: string;
  streets: string[];
  /** Latitudes, north and south, of the stretches that have the strip. */
  stretches: [number, number][];
  /** Latitudes of openings in it: no strip, but nothing stands between the two carriageways either. */
  open?: [number, number][];
}

type Item = (string | number)[];

/** The longest piece of the strip, and what is too narrow for one: a piece is 1.6 m wide. */
const PIECE = 3;
const NARROWEST = 1.2;
/** Metres from one tall tree to the next, and to a tree that stands there already. */
const EVERY = 9;
const APART = 3.5;
const LEAVES = [0x5f9048, 0x6da04f, 0x55864a];

/** Where a line crosses this latitude of the game, if it runs more north than east there. */
function crossing(pts: readonly XZ[], z: number): number | null {
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1]!, pts[k]!];
    if (z >= Math.min(a[1], b[1]) && z < Math.max(a[1], b[1]) && Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0])) return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
  }
  return null;
}

/** The carriageways that have another one beside them are drawn narrower: 5.5 keeps the way for cycles, 5 has none. */
export function narrow(edges: readonly Edge[], twins: ReadonlySet<Edge>, halfOf: Map<Edge, number>): void {
  for (const e of twins) {
    const [x, z] = e.pts[Math.floor(e.pts.length / 2)]!;
    const [a, b] = [e.pts[Math.floor((e.pts.length - 1) / 2)]!, e.pts[Math.ceil((e.pts.length - 1) / 2)]!];
    const at: XZ = [(a[0] + b[0]) / 2 || x, (a[1] + b[1]) / 2 || z];
    if (!edges.some((o) => o !== e && twins.has(o) && away(o.pts, ...at) > 6 && away(o.pts, ...at) < 24)) continue;
    const half = halfOf.get(e)!;
    if (half > 5.5) halfOf.set(e, half === 8.9 ? 5.5 : 5);
  }
}

export interface Laid {
  items: Item[];
  /** The side of each carriageway on which the strip lies, 1 right and -1 left of it. */
  sides: Map<Edge, number>;
}

export function strip(m: Median, z: (lat: number) => number, edges: readonly Edge[], twins: ReadonlySet<Edge>, halfOf: Map<Edge, number>, people: readonly XZ[], trees: readonly XZ[]): Laid {
  const items: Item[] = [];
  const sides = new Map<Edge, number>();
  const streets = edges.filter((e) => e.kind === 'street');
  /** The middle of the strip at this place and the room there, or null. */
  const room = (at: number): { x: number } | null => {
    const across = [...twins].flatMap((e) => {
      const x = crossing(e.pts, at);
      return x === null ? [] : [{ e, x }];
    }).sort((p, q) => p.x - q.x);
    for (let k = 1; k < across.length; k++) {
      const [w, e] = [across[k - 1]!, across[k]!];
      if (e.x - w.x < 6 || e.x - w.x > 24) continue;
      const from = w.x + halfOf.get(w.e)!;
      const to = e.x - halfOf.get(e.e)!;
      const x = (from + to) / 2;
      if (to - from < NARROWEST) return null;
      if (streets.some((o) => !twins.has(o) && away(o.pts, x, at) < halfOf.get(o)! + 1.2)) return null;
      if (people.some(([px, pz]) => Math.abs(pz - at) < 2.5 && Math.abs(px - x) < 12)) return null;
      // Seen from the line, (-dz, dx) is its right.
      for (const [q, dx] of [[w.e, 1], [e.e, -1]] as const) {
        const p = q.pts;
        const southward = p[p.length - 1]![1] > p[0]![1] ? 1 : -1;
        sides.set(q, -southward * dx);
      }
      return { x };
    }
    return null;
  };
  // Looking for room is enough to know on which side the other carriageway is.
  for (const [north, south] of m.open ?? []) for (let at = z(north); at <= z(south); at += 0.5) room(at);
  let n = 0;
  for (const [north, south] of m.stretches) {
    let run: { z: number; x: number }[] = [];
    const lay = (): void => {
      const [a, b] = [run[0], run[run.length - 1]];
      run = run.slice();
      if (a && b && b.z - a.z >= 4) {
        const count = Math.ceil((b.z - a.z) / PIECE);
        const long = (b.z - a.z) / count;
        const at = (s: number): { x: number } => run[Math.min(run.length - 1, Math.max(0, Math.round((s - a.z) * 2)))]!;
        const round = (v: number): number => Math.round(v * 100) / 100;
        for (let k = 0; k < count; k++) {
          const s = a.z + (k + 0.5) * long;
          const [p, q] = [at(s - long / 2), at(s + long / 2)];
          // The piece is long in x, so that its length goes along the strip.
          const turn = (Math.atan2(-long, q.x - p.x) * 180) / Math.PI;
          items.push(['medianbed', round(at(s).x), round(s), round((turn + 360) % 360), round(long / PIECE), 1, 0xffffff]);
        }
        const tall = Math.max(1, Math.round((b.z - a.z - 3) / EVERY));
        const step = (b.z - a.z - 3) / tall;
        const plant = (key: string, s: number, size: number, tint: number): void => {
          const { x } = at(s);
          if (trees.some(([tx, tz]) => Math.hypot(tx - x, tz - s) < APART)) return;
          items.push([key, round(x), round(s), (n++ * 137) % 360, size, size, tint]);
        };
        for (let k = 0; k <= tall; k++) {
          plant('tree', a.z + 1.5 + k * step, 1.4, LEAVES[(n + k) % LEAVES.length]!);
          if (k < tall) plant('fanpalm', a.z + 1.5 + (k + 0.5) * step, 0.55, 0xffffff);
        }
      }
      run = [];
    };
    for (let at = z(north); at <= z(south); at += 0.5) {
      const r = room(at);
      if (r) run.push({ z: at, ...r });
      else lay();
    }
    lay();
  }
  return { items, sides };
}
