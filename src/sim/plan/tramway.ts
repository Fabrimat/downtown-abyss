/** What stands along the tracks of the trams: masts, the wire over each track and the buffers at the end. */
import { ARCH } from '../archetypes';
import type { Item } from './fill';
import type { Line, Node } from './net';
import { along, dist, lengthOf, type Pts } from './shape';
import { bends, masts, railed, terminus, trackAt } from './tracks';

/** A curve is hung up in two pieces when it is this much longer than the straight way. */
const BENT = 1.02;

/** A piece of wire between two places. */
function wire(ax: number, az: number, bx: number, bz: number, hung: Item['hung'] = [ax, az, bx, bz]): Item {
  const d = dist(ax, az, bx, bz);
  return { arch: ARCH.tramwire, x: (ax + bx) / 2, z: (az + bz) / 2, yaw: Math.atan2(bx - ax, bz - az), sx: 1, sy: 1, sz: d / ARCH.tramwire.d, tint: 0xffffff, hung };
}

/** Along a line. */
export function hang(l: Line): Item[] {
  const out: Item[] = [];
  if (!railed(l)) return out;
  const at = trackAt(l);
  const spot = (s: number, o: number): [number, number, number, number] => {
    const [x, z, dx, dz] = along(l.pts, s);
    return [x - dz * o, z + dx * o, dx, dz];
  };
  const all = masts(l);
  for (const s of all) {
    const [x, z, dx, dz] = spot(s, 0);
    out.push({ arch: ARCH.trammast, x, z, yaw: Math.atan2(dx, dz), sx: 1, sy: 1, sz: 1, tint: 0xffffff });
  }
  const ends = [terminus(l, true), terminus(l, false)];
  for (let k = 1; k < all.length; k++) {
    const s0 = all[k - 1]!;
    const s1 = all[k]!;
    const mid = (s0 + s1) / 2;
    for (const dir of [1, -1]) {
      let [o0, o1] = [dir * at, dir * at];
      // Trams leave a terminus on the track on which they came, and change over on the switch.
      const t = ends[dir > 0 ? 0 : 1];
      if (t) {
        const u = t.start ? mid : l.length - mid;
        if (u < t.near) continue;
        if (u < t.far) [o0, o1] = t.start ? [-dir * at, dir * at] : [dir * at, -dir * at];
      }
      const [ax, az] = spot(s0, o0);
      const [bx, bz] = spot(s1, o1);
      out.push(wire(ax, az, bx, bz));
    }
  }
  for (const t of ends) {
    if (!t) continue;
    const f = t.start ? 1 : -1;
    const [x, z, dx, dz] = spot(t.start ? t.buffers - 0.6 : l.length - t.buffers + 0.6, -f * at);
    out.push({ arch: ARCH.buffers, x, z, yaw: Math.atan2(dx * f, dz * f), sx: 0.8, sy: 0.8, sz: 0.8, tint: 0xd9483b });
  }
  return out;
}

/** Over a junction. */
export function hangOver(n: Node): Item[] {
  const out: Item[] = [];
  const add = (p: Pts, s0: number, s1: number): void => {
    const e = p.length;
    const [ax, az] = along(p, s0);
    const [bx, bz] = along(p, s1);
    out.push(wire(ax, az, bx, bz, [p[0]!, p[1]!, p[e - 2]!, p[e - 1]!]));
  };
  for (const p of bends(n)) {
    const long = lengthOf(p);
    const e = p.length;
    if (long < dist(p[0]!, p[1]!, p[e - 2]!, p[e - 1]!) * BENT) add(p, 0, long);
    else {
      add(p, 0, long / 2);
      add(p, long / 2, long);
    }
  }
  return out;
}
