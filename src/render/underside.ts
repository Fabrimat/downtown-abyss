/**
 * Things tip over the edge and turn while they fall, so no model may be open from below. Every
 * shape leaves the outline it stands on here. Most shapes stand on others, though, and what
 * nobody can see costs no triangle.
 */

type Corner = readonly number[];

/** Kits from this number on are parts that move, see rides.ts. */
export const RIDES = 8;

/** May one part hide what another one stands on? Not what others have to do without, and not what moves away. */
const together = (a: number, b: number): boolean => a === b || (a === 0 && b < RIDES);

/** What a shape stands on: flat, convex, with its corners in the order in which they are seen from below. */
export interface Foot {
  /** The kit it belongs to, 0 for what is always there. Kits do not hide what others have. */
  kit: number;
  ring: readonly Corner[];
  hex: number;
  tint: number;
  /** How much of the model was there when the shape was complete. */
  after: number;
  /** The moving part it belongs to, see MOVES in models/parts.ts: a part that drives away hides nothing of the others. */
  part: number;
  /** What goes along with that part, see `Geo.hinge`. */
  hinge: number;
}

/** Hides what ends inside or on top of it. Half its width and depth are given for its foot and for its top. */
export interface Solid {
  kit: number;
  x: number;
  z: number;
  y0: number;
  y1: number;
  low: readonly [number, number];
  high: readonly [number, number];
  /** The moving part of its foot and of its top. A shape between two parts stretches, and hides nothing. */
  parts: readonly [number, number];
}

/** Nobody looks through a gap as narrow as this. */
const SLIT = 0.03;
const TINY = 1e-3;

const height = (f: Foot): number => f.ring[0]![1]!;

function size({ ring }: Foot): number {
  const [xs, zs] = [ring.map((p) => p[0]!), ring.map((p) => p[2]!)];
  return Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs);
}

function hides(s: Solid, f: Foot): boolean {
  const y = height(f);
  if (s.parts[0] !== f.part || s.parts[1] !== f.part) return false;
  if (!together(s.kit, f.kit)) return false;
  if (s.y0 > y - TINY || y > s.y1 + SLIT) return false;
  const t = Math.min(1, (y - s.y0) / Math.max(TINY, s.y1 - s.y0));
  const w = s.low[0] + (s.high[0] - s.low[0]) * t + TINY;
  const d = s.low[1] + (s.high[1] - s.low[1]) * t + TINY;
  return f.ring.every(([x, , z]) => Math.abs(x! - s.x) <= w && Math.abs(z! - s.z) <= d);
}

/** Do all corners of `b` lie inside of `a`, in the same plane? */
function covers(a: Foot, b: Foot): boolean {
  if (!together(a.kit, b.kit)) return false;
  if (a.part !== b.part || Math.abs(height(a) - height(b)) > TINY) return false;
  return b.ring.every(([x, , z]) =>
    a.ring.every(([ax, , az], k) => {
      const [bx, , bz] = a.ring[(k + 1) % a.ring.length]!;
      return (bx! - ax!) * (z! - az!) - (bz! - az!) * (x! - ax!) >= -TINY;
    }),
  );
}

/** The feet that can be seen, the largest first. */
export function visible(feet: readonly Foot[], solids: readonly Solid[]): Foot[] {
  const out: Foot[] = [];
  for (const f of [...feet].sort((a, b) => size(b) - size(a))) if (!solids.some((s) => hides(s, f)) && !out.some((o) => covers(o, f))) out.push(f);
  return out;
}
