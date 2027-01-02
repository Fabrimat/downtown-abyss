/**
 * Houses whose walls do not stand at right angles to each other, like those around a circus. Cut along one direction alone
 * they fall apart into loose boxes, so each wall that faces a street at a slant first gets a piece of its own behind it.
 */
import { area2, dist, simplify, type XZ } from './graph.ts';

/** A piece behind a wall: its middle, the way out to the street, and metres along the wall and into the house. */
export interface Front { x: number; z: number; out: XZ; wide: number; deep: number }

/** A wall shorter than this is a corner, and no front. */
const SHORT = 5;
/** Cosine and sine of the angle from which on a wall does not go along with the others. */
const [ALONG, ACROSS] = [0.985, 0.17];
/** Metres from a wall to the edge of a street that it faces. */
const FACING = 9;
/** The most and the least that a piece reaches into the house. */
const [DEEP, FLAT] = [11, 5];
/** How far a front may move back from a street that is wider here than in reality. */
const BACK = 4;
/** So much of a piece has to be house. */
const FULL = 0.93;

/** Is a place in a piece, with so many metres of its edge left out? */
export function behind(f: Front, x: number, z: number, edge = 0): boolean {
  const [dx, dz] = [x - f.x, z - f.z];
  return Math.abs(dx * f.out[0] + dz * f.out[1]) < f.deep / 2 - edge && Math.abs(dx * f.out[1] - dz * f.out[0]) < f.wide / 2 - edge;
}

/**
 * The pieces behind the slanting walls of a house. `along` is the direction of the rest of it, `free` tells where it may
 * stand, and `street` how far a place is from the edge of the closest street.
 */
export function fronts(outer: readonly XZ[], along: XZ, free: (x: number, z: number) => boolean, street: (x: number, z: number) => number): Front[] {
  if (outer.length < 3) return [];
  const p = area2(outer) < 0 ? outer.slice().reverse() : outer.slice();
  // A ring has no ends: it is made simpler in two halves, from one corner to the one furthest from it and back.
  const far = p.reduce((best, q, k) => (dist(q, p[0]!) > dist(p[best]!, p[0]!) ? k : best), 0);
  const ring = [...simplify(p.slice(0, far + 1), 1), ...simplify([...p.slice(far), p[0]!], 1).slice(1)];
  const out: Front[] = [];
  for (let k = 1; k < ring.length; k++) {
    const [a, b] = [ring[k - 1]!, ring[k]!];
    const wide = dist(a, b);
    if (wide < SHORT) continue;
    const [ux, uz] = [(b[0] - a[0]) / wide, (b[1] - a[1]) / wide];
    const turn = Math.abs(ux * along[0] + uz * along[1]);
    if (turn > ALONG || turn < ACROSS) continue;
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (street(mx, mz) > FACING || street(mx + uz * 2, mz - ux * 2) > street(mx, mz)) continue;
    let best: Front | null = null;
    for (let back = 0; back <= BACK && !best; back += 0.5) {
      for (let deep = DEEP; deep >= FLAT && !best; deep--) {
        const o = back + deep / 2;
        const f: Front = { x: mx - uz * o, z: mz + ux * o, out: [uz, -ux], wide, deep };
        const [n, m] = [Math.ceil(wide), Math.ceil(deep)];
        let is = 0;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < m; j++) {
            const [s, t] = [((i + 0.5) / n - 0.5) * wide, back + ((j + 0.5) / m) * deep];
            const [x, z] = [mx + ux * s - uz * t, mz + uz * s + ux * t];
            if (free(x, z) && !out.some((q) => behind(q, x, z))) is++;
          }
        }
        if (is >= n * m * FULL) best = f;
      }
    }
    if (best) out.push(best);
  }
  return out;
}
