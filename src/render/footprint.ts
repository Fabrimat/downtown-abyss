/**
 * The shape of the soft patch under a thing, read from its model, so that nobody has to keep a list
 * of what is round.
 */
import type { BufferGeometry } from 'three';

export interface Footprint {
  /** 0 fills the corners of its plot, 1 is as round as an oval in it. */
  round: number;
  /** Part of its plot that it covers, seen from above. */
  cover: number;
}

/** Squares along each side of the plot when its cover is counted. */
const GRID = 16;

export function footprintOf(geometry: BufferGeometry): Footprint {
  const p = geometry.getAttribute('position');
  const { index } = geometry;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < p.count; i++) {
    x0 = Math.min(x0, p.getX(i));
    x1 = Math.max(x1, p.getX(i));
    z0 = Math.min(z0, p.getZ(i));
    z1 = Math.max(z1, p.getZ(i));
  }
  const w = x1 - x0;
  const d = z1 - z0;
  if (!(w > 0.001 && d > 0.001)) return { round: 0, cover: 1 };
  // From -1 to 1 in both directions.
  const u = (i: number): number => ((p.getX(i) - x0) / w) * 2 - 1;
  const v = (i: number): number => ((p.getZ(i) - z0) / d) * 2 - 1;

  // How far it reaches towards each corner: 2 is a square corner, the root of 2 an oval.
  const reach = [0, 0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    const a = u(i);
    const b = v(i);
    for (let k = 0; k < 4; k++) reach[k] = Math.max(reach[k]!, (k & 1 ? a : -a) + (k & 2 ? b : -b));
  }
  const far = reach.reduce((a, b) => a + b, 0) / 4;
  const round = Math.min(1, Math.max(0, (2 - far) / (2 - Math.SQRT2)));

  const seen = new Uint8Array(GRID * GRID);
  const n = index ? index.count : p.count;
  const at = (i: number): number => (index ? index.getX(i) : i);
  const cell = (q: number): number => ((q + 1) / 2) * GRID - 0.5;
  for (let t = 0; t + 2 < n; t += 3) {
    const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
    const [ax, bx, cx] = [cell(u(a)), cell(u(b)), cell(u(c))];
    const [az, bz, cz] = [cell(v(a)), cell(v(b)), cell(v(c))];
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(GRID - 1, Math.max(ax, bx, cx)); i++) {
      for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(GRID - 1, Math.max(az, bz, cz)); j++) {
        const s = ((bx - ax) * (j - az) - (bz - az) * (i - ax)) / area;
        const r = ((i - ax) * (cz - az) - (j - az) * (cx - ax)) / area;
        if (s >= -1e-6 && r >= -1e-6 && s + r <= 1 + 1e-6) seen[i * GRID + j] = 1;
      }
    }
  }
  return { round, cover: seen.reduce((a, b) => a + b, 0) / seen.length };
}
