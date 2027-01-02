/**
 * Measures how large a hole each model can hide from the camera, so that only things that
 * really stand in the way become see-through and a lamp post stays a lamp post.
 */

export interface Veil {
  /** Largest hole radius that is hidden for a good part when it is behind the model. */
  behind: number;
  /** The same for a hole anywhere around the model, also right under it. */
  over: number;
  /** Up to this radius a porthole leaves enough of the model standing; beyond it, it is screened. */
  porthole: number;
  /** A tree: its crown opens by itself, see CROWNS in geometry.ts. */
  crown?: boolean;
}

/** Metres of ground hidden per metre of height; the camera looks down at 56 to 60 degrees. */
const HIDDEN = 0.62;
/** Share of the hole that must be hidden. */
const SHARE = 0.45;
/** Below this height nothing hides more than a sliver. */
const LOW = 2.1;
const N = 56;

/** Marks the cells of ground that the model hides, with the camera looking along -z. */
function rasterize(pos: ArrayLike<number>, turn: boolean, cell: number, x0: number, z0: number): Uint8Array {
  const hit = new Uint8Array(N * N);
  const px = [0, 0, 0];
  const pz = [0, 0, 0];
  for (let t = 0; t < pos.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const x = pos[t + k * 3]!;
      const z = pos[t + k * 3 + 2]!;
      px[k] = ((turn ? z : x) - x0) / cell;
      pz[k] = ((turn ? x : z) - pos[t + k * 3 + 1]! * HIDDEN - z0) / cell;
    }
    const [ax, bx, cx] = px as [number, number, number];
    const [az, bz, cz] = pz as [number, number, number];
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const s = Math.sign(area);
    const i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx)));
    const j1 = Math.min(N - 1, Math.floor(Math.max(az, bz, cz)));
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= j1; j++)
      for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= i1; i++) {
        const x = i + 0.5;
        const z = j + 0.5;
        if (((bx - ax) * (z - az) - (bz - az) * (x - ax)) * s < 0) continue;
        if (((cx - bx) * (z - bz) - (cz - bz) * (x - bx)) * s < 0) continue;
        if (((ax - cx) * (z - cz) - (az - cz) * (x - cx)) * s < 0) continue;
        hit[j * N + i] = 1;
      }
  }
  return hit;
}

/** Radius of the largest hole that can have SHARE of its area on marked cells. */
function largest(hit: Uint8Array, cell: number): number {
  const sum = new Float64Array((N + 1) * (N + 1));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) sum[(j + 1) * (N + 1) + i + 1] = hit[j * N + i]! + sum[j * (N + 1) + i + 1]! + sum[(j + 1) * (N + 1) + i]! - sum[j * (N + 1) + i]!;
  const at = (i: number, j: number): number => sum[Math.min(N, Math.max(0, j)) * (N + 1) + Math.min(N, Math.max(0, i))]!;
  for (let s = Math.ceil(N * 1.5); s >= 1; s--) {
    const need = s * s * SHARE;
    for (let j = -s; j < N; j++) for (let i = -s; i < N; i++) if (at(i + s, j + s) - at(i, j + s) - at(i + s, j) + at(i, j) >= need) return (s * cell) / Math.sqrt(Math.PI);
  }
  return 0;
}

/** `pos` holds three coordinates per vertex and three vertices per triangle. */
export function measureVeil(pos: ArrayLike<number>): Veil {
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  const footLo = [Infinity, Infinity];
  const footHi = [-Infinity, -Infinity];
  let top = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const y = pos[i + 1]!;
    top = Math.max(top, y);
    for (const k of [0, 1]) {
      const v = pos[i + k * 2]!;
      lo[k] = Math.min(lo[k]!, v);
      hi[k] = Math.max(hi[k]!, v);
      if (y > 0.8) continue;
      footLo[k] = Math.min(footLo[k]!, v);
      footHi[k] = Math.max(footHi[k]!, v);
    }
  }
  const veil: Veil = { behind: 0, over: 0, porthole: 0 };
  for (const turn of [false, true]) {
    const a = turn ? 1 : 0;
    const b = 1 - a;
    const x0 = lo[a]!;
    const z0 = lo[b]! - top * HIDDEN;
    const cell = Math.max(hi[a]! - x0, hi[b]! - z0) / N;
    const hit = rasterize(pos, turn, cell, x0, z0);
    veil.over = Math.max(veil.over, largest(hit, cell));
    if (top < LOW) continue;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = x0 + (i + 0.5) * cell;
        const z = z0 + (j + 0.5) * cell;
        // The hole is not behind something when it is under its feet.
        if (x > footLo[a]! && x < footHi[a]! && z > footLo[b]! && z < footHi[b]!) hit[j * N + i] = 0;
      }
    veil.behind = Math.max(veil.behind, largest(hit, cell));
  }
  // The porthole over the small openings has a radius of about 1.22 r + 0.5; see openings.ts.
  const width = Math.min(hi[0]! - lo[0]!, hi[1]! - lo[1]!);
  veil.porthole = width > 6 ? Infinity : Math.max(0, (width / 2 - 0.5) / 1.22);
  return veil;
}
