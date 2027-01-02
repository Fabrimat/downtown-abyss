/**
 * Geometry for the plan of the world: polylines and polygons as flat lists x, z, x, z, ...
 *
 * Only + - * / and square roots are used here and in everything the plan is made of. Those
 * give the same bits in every browser, so the same name gives the same world on every phone.
 * Where an angle is needed, `core/exact.ts` has it, and the linter keeps the others out.
 */

export type Pts = number[];

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
}

export function lengthOf(p: Pts): number {
  let n = 0;
  for (let k = 2; k < p.length; k += 2) n += dist(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
  return n;
}

/** Place and direction at a distance along a polyline: [x, z, dx, dz]. */
export function along(p: Pts, s: number): [number, number, number, number] {
  let left = s;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2]!;
    const az = p[k - 1]!;
    const d = dist(ax, az, p[k]!, p[k + 1]!);
    if (d === 0) continue;
    if (left <= d || k === p.length - 2) {
      const ux = (p[k]! - ax) / d;
      const uz = (p[k + 1]! - az) / d;
      return [ax + ux * left, az + uz * left, ux, uz];
    }
    left -= d;
  }
  return [p[0]!, p[1]!, 1, 0];
}

/** The part of a polyline between two distances. */
export function slice(p: Pts, s0: number, s1: number): Pts {
  const a = along(p, s0);
  const b = along(p, s1);
  const out: Pts = [a[0], a[1]];
  let s = 0;
  for (let k = 2; k < p.length; k += 2) {
    s += dist(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
    if (s > s0 + 0.5 && s < s1 - 0.5) out.push(p[k]!, p[k + 1]!);
  }
  out.push(b[0], b[1]);
  return out;
}

export function reversed(p: Pts): Pts {
  const out: Pts = [];
  for (let k = p.length - 2; k >= 0; k -= 2) out.push(p[k]!, p[k + 1]!);
  return out;
}

/** Joins two polylines that share an end point. */
export function join(a: Pts, b: Pts): Pts {
  return a.concat(b.slice(2));
}

/** Smooth curve between two places with given directions (unit vectors) and a pull. */
export function curve(ax: number, az: number, adx: number, adz: number, bx: number, bz: number, bdx: number, bdz: number, pull = 1, step = 11): Pts {
  const d = dist(ax, az, bx, bz);
  const n = Math.max(2, Math.ceil(d / step));
  const k = d * pull;
  const out: Pts = [ax, az];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const t2 = t * t;
    const t3 = t2 * t;
    const h0 = 2 * t3 - 3 * t2 + 1;
    const h1 = t3 - 2 * t2 + t;
    const h2 = 3 * t2 - 2 * t3;
    const h3 = t3 - t2;
    out.push(h0 * ax + h1 * k * adx + h2 * bx + h3 * k * bdx, h0 * az + h1 * k * adz + h2 * bz + h3 * k * bdz);
  }
  out.push(bx, bz);
  return out;
}

/** Quarter of a circle from a to b around the corner where both straight lines would meet. */
export function quarter(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, steps = 10): Pts {
  // The centre is opposite the corner. Points come from repeated halving, without angles.
  const ox = ax + bx - cx;
  const oz = az + bz - cz;
  const r = dist(ox, oz, ax, az);
  let ring: Pts = [ax, az, bx, bz];
  for (let n = 1; n < steps; n *= 2) {
    const next: Pts = [ring[0]!, ring[1]!];
    for (let k = 2; k < ring.length; k += 2) {
      const mx = (ring[k - 2]! + ring[k]!) / 2 - ox;
      const mz = (ring[k - 1]! + ring[k + 1]!) / 2 - oz;
      const m = Math.sqrt(mx * mx + mz * mz);
      next.push(ox + (mx / m) * r, oz + (mz / m) * r, ring[k]!, ring[k + 1]!);
    }
    ring = next;
  }
  return ring;
}

/** The same line, moved sideways: positive is to the right when looking along it with z pointing down. */
export function offset(p: Pts, by: number): Pts {
  const out: Pts = [];
  const n = p.length;
  for (let k = 0; k < n; k += 2) {
    const a = Math.max(0, k - 2);
    const b = Math.min(n - 2, k + 2);
    const dx = p[b]! - p[a]!;
    const dz = p[b + 1]! - p[a + 1]!;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    out.push(p[k]! - (dz / d) * by, p[k + 1]! + (dx / d) * by);
  }
  return out;
}

/** Twice the signed area. Positive for the order east, south, west, north. */
export function area2(p: Pts): number {
  let a = 0;
  const n = p.length;
  for (let k = 0; k < n; k += 2) {
    const j = k + 2 === n ? 0 : k + 2;
    a += p[k]! * p[j + 1]! - p[j]! * p[k + 1]!;
  }
  return a;
}

export function centroid(p: Pts): [number, number] {
  const ox = p[0]!;
  const oz = p[1]!;
  let a = 0;
  let x = 0;
  let z = 0;
  for (let k = 2; k + 2 < p.length; k += 2) {
    const ux = p[k]! - ox;
    const uz = p[k + 1]! - oz;
    const vx = p[k + 2]! - ox;
    const vz = p[k + 3]! - oz;
    const c = ux * vz - vx * uz;
    a += c;
    x += c * (ux + vx);
    z += c * (uz + vz);
  }
  return a === 0 ? [ox, oz] : [ox + x / (3 * a), oz + z / (3 * a)];
}

export function inside(p: Pts, x: number, z: number): boolean {
  let hit = false;
  const n = p.length;
  for (let k = 0, j = n - 2; k < n; j = k, k += 2) {
    const zk = p[k + 1]!;
    const zj = p[j + 1]!;
    if (zk > z !== zj > z && x < ((p[j]! - p[k]!) * (z - zk)) / (zj - zk) + p[k]!) hit = !hit;
  }
  return hit;
}

/** Closest distance from a place to a polyline. */
export function away(p: Pts, x: number, z: number): number {
  let best = Infinity;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2]!;
    const az = p[k - 1]!;
    const dx = p[k]! - ax;
    const dz = p[k + 1]! - az;
    const l = dx * dx + dz * dz;
    let t = l === 0 ? 0 : ((x - ax) * dx + (z - az) * dz) / l;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x;
    const ez = az + dz * t - z;
    const d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** The closest place on a polyline: how far away it is, metres from the start, and the side: 1 on the right, -1 on the left. */
export function locate(p: Pts, x: number, z: number): [number, number, number] {
  let best = Infinity;
  let at = 0;
  let side = 1;
  let s = 0;
  for (let k = 2; k < p.length; k += 2) {
    const dx = p[k]! - p[k - 2]!;
    const dz = p[k + 1]! - p[k - 1]!;
    const l = Math.sqrt(dx * dx + dz * dz) || 1e-9;
    let t = ((x - p[k - 2]!) * dx + (z - p[k - 1]!) * dz) / (l * l);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - p[k - 2]! - dx * t;
    const ez = z - p[k - 1]! - dz * t;
    const d = Math.sqrt(ex * ex + ez * ez);
    if (d < best) {
      best = d;
      at = s + l * t;
      side = -dz * ex + dx * ez >= 0 ? 1 : -1;
    }
    s += l;
  }
  return [best, at, side];
}

/** Where two segments cross: how far along each, or null. */
export function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const rx = bx - ax;
  const rz = bz - az;
  const sx = dx - cx;
  const sz = dz - cz;
  const den = rx * sz - rz * sx;
  // Parallel, as far as rounding lets one tell. One may well go on where the other ends.
  if (den * den <= 1e-14 * (rx * rx + rz * rz) * (sx * sx + sz * sz)) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den;
  if (t < 0 || t > 1) return null;
  const u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return u < 0 || u > 1 ? null : [t, u];
}

/** Smallest radius of a polyline, measured over three neighbouring points. */
export function tightest(p: Pts): number {
  let best = Infinity;
  for (let k = 4; k < p.length; k += 2) {
    const a = dist(p[k - 4]!, p[k - 3]!, p[k - 2]!, p[k - 1]!);
    const b = dist(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!);
    const c = dist(p[k - 4]!, p[k - 3]!, p[k]!, p[k + 1]!);
    const ar = (p[k - 2]! - p[k - 4]!) * (p[k + 1]! - p[k - 3]!) - (p[k]! - p[k - 4]!) * (p[k - 1]! - p[k - 3]!);
    if (ar === 0) continue;
    const r = (a * b * c) / (2 * (ar < 0 ? -ar : ar));
    if (r < best) best = r;
  }
  return best;
}

/** A closed outline (positive order) that lies so many metres further inside on every side. Null if a corner would turn over. */
export function inset(p: Pts, by: number): Pts | null {
  const n = p.length;
  const out: Pts = [];
  for (let k = 0; k < n; k += 2) {
    const [ax, az, bx, bz, cx, cz] = [p[(k + n - 2) % n]!, p[(k + n - 1) % n]!, p[k]!, p[k + 1]!, p[(k + 2) % n]!, p[(k + 3) % n]!];
    const [ux, uz, vx, vz] = [bx - ax, bz - az, cx - bx, cz - bz];
    const [u, v] = [Math.sqrt(ux * ux + uz * uz), Math.sqrt(vx * vx + vz * vz)];
    const den = (ux * vz - uz * vx) / (u * v);
    // Nearly straight on, or a needle.
    const [mx, mz] = [-uz / u - vz / v, ux / u + vx / v];
    const m = (mx * -uz + mz * ux) / u;
    if (!(u > 0 && v > 0) || m < 0.2 || Math.abs(den) > 1) return null;
    out.push(bx + (mx / m) * by, bz + (mz / m) * by);
  }
  for (let k = 0; k < n; k += 2) {
    const j = (k + 2) % n;
    if ((out[j]! - out[k]!) * (p[j]! - p[k]!) + (out[j + 1]! - out[k + 1]!) * (p[j + 1]! - p[k + 1]!) <= 0) return null;
  }
  return out;
}

/** Cuts a simple polygon (positive order) into triangles. Returns point numbers. */
export function triangles(p: Pts): number[] {
  let out = ears(p, false);
  let left = missed(p, out);
  // An outline that touches itself, as around a dead end, has corners that lie on each other. Around several of them it can
  // matter with which corner one begins.
  for (let from = 0; left > 1 && from < p.length / 2; from++) {
    const other = ears(p, true, from);
    const rest = missed(p, other);
    if (rest < left) [out, left] = [other, rest];
  }
  return out;
}

/** Twice the area by which some triangles miss that of an outline: they may leave a part out, or lie over each other. */
function missed(p: Pts, out: readonly number[]): number {
  let left = area2(p);
  for (let k = 0; k < out.length; k += 3) {
    const [a, b, c] = [out[k]! * 2, out[k + 1]! * 2, out[k + 2]! * 2];
    left -= (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!);
  }
  return Math.abs(left);
}

function ears(p: Pts, touching: boolean, from = 0): number[] {
  const left: number[] = [];
  for (let k = 0; k < p.length / 2; k++) left.push(k);
  const out: number[] = [];
  const turn = (a: number, b: number, c: number): number =>
    (p[b * 2]! - p[a * 2]!) * (p[c * 2 + 1]! - p[a * 2 + 1]!) - (p[c * 2]! - p[a * 2]!) * (p[b * 2 + 1]! - p[a * 2 + 1]!);
  let idle = 0;
  let k = from;
  while (left.length > 3) {
    const n = left.length;
    const a = left[(k + n - 1) % n]!;
    const b = left[k % n]!;
    const c = left[(k + 1) % n]!;
    let ear = turn(a, b, c) > 0;
    if (ear) {
      for (const q of left) {
        if (q === a || q === b || q === c) continue;
        if (touching && blocksNot(p, left, q, a, b, c)) continue;
        if (turn(a, b, q) >= 0 && turn(b, c, q) >= 0 && turn(c, a, q) >= 0) {
          ear = false;
          break;
        }
      }
    }
    // A flat corner, or no proper ear after a whole round: take what is there.
    if (ear || idle > n) {
      if (ear) out.push(a, b, c);
      left.splice(k % n, 1);
      idle = 0;
      // Next but one, so that the triangles do not all fan out from one corner.
      k = (k % n) + 1;
      if (k >= left.length) k = 0;
    } else {
      idle++;
      k = (k + 1) % n;
    }
  }
  if (left.length === 3 && turn(left[0]!, left[1]!, left[2]!) > 0) out.push(left[0]!, left[1]!, left[2]!);
  return out;
}

/** Does corner q lie on one of the corners of an ear, with nothing of its own two sides inside of the ear? */
function blocksNot(p: Pts, left: readonly number[], q: number, a: number, b: number, c: number): boolean {
  const same = (n: number): boolean => p[n * 2] === p[q * 2] && p[n * 2 + 1] === p[q * 2 + 1];
  if (!same(a) && !same(b) && !same(c)) return false;
  const right = (n: number, m: number, o: number): boolean =>
    (p[m * 2]! - p[n * 2]!) * (p[o * 2 + 1]! - p[n * 2 + 1]!) - (p[o * 2]! - p[n * 2]!) * (p[m * 2 + 1]! - p[n * 2 + 1]!) > 0;
  const at = left.indexOf(q);
  for (const by of [1, left.length - 1]) {
    const o = left[(at + by) % left.length]!;
    const [ab, bc, ca] = [right(a, b, o), right(b, c, o), right(c, a, o)];
    if ((same(a) && ca && ab) || (same(b) && ab && bc) || (same(c) && bc && ca)) return false;
  }
  return true;
}
