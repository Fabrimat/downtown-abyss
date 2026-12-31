/**
 * Looks a finished face over. Lines that wander can, once in a few hundred faces, end up in
 * each other's way. Whoever builds a face asks here, and builds it more simply if need be.
 * Only looks at what belongs to the face itself, so the answer never depends on the neighbours.
 */
import type { Face } from './face';
import { ROADS, type Line, type Node } from './net';
import { along, cross, dist } from './shape';

/** No block is smaller than this, in square metres, and no road shorter than this. */
const SLIVER = 40;
const STUMP = 9;
/** The same for a street for people alone, where nobody waits and nothing is painted. */
const STEPS = 7;
/** Cosine of the smallest angle between two roads. */
const SHARP = 0.975;
/** The same where the streets of a real city stay as they are, and how many roads may meet there. */
const REAL = { sharp: 0.9925, ways: 6 };
const CELL = 48;

export function faults(f: Face, real = false): string[] {
  const out = [...f.failed];
  const lines = new Set<Line>();
  const water = new Set<Line>();
  for (const b of f.net.blocks) {
    if (!(b.area >= SLIVER)) out.push(`sliver of ${b.area.toFixed(0)} at ${place(b.pts[0]!, b.pts[1]!)}`);
    const wet = f.area.get(b.id) === 'water';
    for (const { line } of b.ring) {
      lines.add(line);
      if (!wet) continue;
      water.add(line);
      if (line.kind !== 'shore' && line.kind !== 'open') out.push(`water at a ${line.kind} at ${place(line.a.x, line.a.z)}`);
    }
  }
  for (const l of lines) if (l.kind === 'shore' && !water.has(l)) out.push(`dry shore at ${place(l.a.x, l.a.z)}`);
  corners(lines, out, real ? REAL : { sharp: SHARP, ways: 4 });
  crossings(lines, out);
  return out;
}

const place = (x: number, z: number): string => `${x.toFixed(0)},${z.toFixed(0)}`;

/** Roads that meet: not too many, not too close together, at open angles. */
function corners(lines: ReadonlySet<Line>, out: string[], { sharp, ways: most }: typeof REAL): void {
  const nodes = new Map<Node, number[]>();
  for (const l of lines) {
    if (!ROADS[l.kind]) continue;
    if (l.length < (l.foot ? STEPS : STUMP)) out.push(`${l.kind} of ${l.length.toFixed(1)} m at ${place(l.a.x, l.a.z)}`);
    for (const n of [l.a, l.b]) {
      const [, , dx, dz] = along(l.pts, l.a === n ? 0 : l.length);
      const f = l.a === n ? 1 : -1;
      let ways = nodes.get(n);
      if (!ways) nodes.set(n, (ways = []));
      for (let k = 0; k < ways.length; k += 2) if ((ways[k]! * dx + ways[k + 1]! * dz) * f > sharp) out.push(`sharp corner at ${place(n.x, n.z)}`);
      ways.push(dx * f, dz * f);
      if (ways.length > most * 2) out.push(`more than ${most === 4 ? 'four' : most} roads at ${place(n.x, n.z)}`);
    }
  }
}

/** Lines may only touch where they share a node. */
function crossings(lines: ReadonlySet<Line>, out: string[]): void {
  const segs: { l: Line; k: number }[] = [];
  const cells = new Map<number, number[]>();
  for (const l of lines) {
    for (let k = 2; k < l.pts.length; k += 2) {
      const x0 = Math.floor(Math.min(l.pts[k - 2]!, l.pts[k]!) / CELL);
      const x1 = Math.floor(Math.max(l.pts[k - 2]!, l.pts[k]!) / CELL);
      const z0 = Math.floor(Math.min(l.pts[k - 1]!, l.pts[k + 1]!) / CELL);
      const z1 = Math.floor(Math.max(l.pts[k - 1]!, l.pts[k + 1]!) / CELL);
      const mine = segs.push({ l, k }) - 1;
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const key = x * 67108864 + z;
          const c = cells.get(key);
          if (!c) {
            cells.set(key, [mine]);
            continue;
          }
          for (const o of c) {
            const q = segs[o]!;
            if (q.l === l) continue;
            const a = l.pts;
            const b = q.l.pts;
            const hit = cross(a[k - 2]!, a[k - 1]!, a[k]!, a[k + 1]!, b[q.k - 2]!, b[q.k - 1]!, b[q.k]!, b[q.k + 1]!);
            if (!hit) continue;
            const px = a[k - 2]! + (a[k]! - a[k - 2]!) * hit[0];
            const pz = a[k - 1]! + (a[k + 1]! - a[k - 1]!) * hit[0];
            if ([l.a, l.b, q.l.a, q.l.b].some((n) => dist(n.x, n.z, px, pz) < 0.05)) continue;
            out.push(`${l.kind} crosses ${q.l.kind} at ${place(px, pz)}`);
          }
          c.push(mine);
        }
      }
    }
  }
}
