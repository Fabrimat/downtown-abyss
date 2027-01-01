/**
 * The harbour of a real city: where its ferries land, which way they take, and what stands on the quay there. The
 * places come from the file of the city, see real.ts. In a city that is made up port.ts and ferries.ts do the same.
 *
 * All of it happens in the frame of a berth, as in boarding.ts: `u` metres from its edge out to sea, and `w` to the side.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { hash, Rng } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import { drive, nearest } from './drives';
import { course, type Berth, type Route } from './ferries';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import { ROADS } from './net';
import type { CityMap, Mooring } from './real';
import { along, inside, type Pts } from './shape';

const PAINT = 0xf3efe2;
const COATS = [0xf2efe6, 0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a] as const;
/** The four lanes for cars that wait, and the lines between them. */
const LANES = [-5.4, -1.8, 1.8, 5.4] as const;
const LINES = [-7.2, -3.6, 0, 3.6, 7.2] as const;
/** The first car waits here, and the last one ends before that. */
const FIRST = -15;
const LAST = -51;
/** The yard, from the edge inland and to both sides. Those who come ashore drive along its sides. */
const DEEP = 60;
const HALF = 13;
/** The way in from the road: its width, and where the road lies at least and at most. */
const GATE = 8;
const NEAR = 58;
const FAR = 84;
/** The first numbers of the other ends out at sea. Those of the berths are smaller. */
const OFFING = 1000000;

export const landing = ({ id, x, z, turn }: Mooring): Berth => {
  const a = (turn * Math.PI) / 180;
  return { id, x, z, dx: sin(a), dz: cos(a), landing: true, queueSide: 1 };
};

/** The ways of the ferries. One that leads out to sea ends at a berth that is not there: the ship stays as long, and comes back. */
export function sailings({ berths = [], lanes = [] }: Pick<CityMap, 'berths' | 'lanes'>): Route[] {
  return lanes.map(({ from, to, pts }, k) => {
    const berth = (id: number): Berth => landing(berths.find((b) => b.id === id)!);
    const n = pts.length;
    const start = berth(from);
    let end: Berth;
    if (to === null) {
      const [x, z] = [pts[n - 2]!, pts[n - 1]!];
      const [dx, dz] = [pts[n - 4]! - x, pts[n - 3]! - z];
      const d = hypot(dx, dz);
      end = { id: OFFING + k, x, z, dx: dx / d, dz: dz / d, landing: false, sea: true };
    } else end = berth(to);
    const over = Array.from({ length: n / 2 }, (_, i): [number, number] => [pts[i * 2]!, pts[i * 2 + 1]!]);
    // The first and the last corner are the berths themselves, whatever was rounded on the way here.
    over[0] = [start.x, start.z];
    over[over.length - 1] = [end.x, end.z];
    return { id: k + 1, from: start, to: end, pts: course(over) };
  });
}

/** The quay at a berth: a bridge for the ramp, lanes with cars that wait, a place to buy a ticket and somebody who does. Before anything else is built in the block. */
export function moor(l: Lot, b: Berth): void {
  const rng = new Rng(hash(l.seed, b.id, 0x3a9));
  const at = (u: number, w: number): [number, number] => [b.x + b.dx * u - b.dz * w, b.z + b.dz * u + b.dx * w];
  /** `fu` and `fw` say where its front looks. What would hang over the water is left out. */
  const add = (key: ArchKey, u: number, w: number, fu: number, fw: number, tint = 0xffffff): boolean => {
    const { w: wide, d: deep } = ARCH[key];
    const [x, z] = at(u, w);
    const r = Math.min(wide, deep) / 2;
    if (![[r, 0], [-r, 0], [0, r], [0, -r]].every(([p, q]) => inside(l.block.pts, x + p!, z + q!))) return false;
    l.put(key, x, z, atan2(b.dx * fu - b.dz * fw, b.dz * fu + b.dx * fw), tint);
    return true;
  };

  const [sx, sz] = at(-ARCH.linkspan.d / 2 - 0.8, 0);
  l.put('linkspan', sx, sz, atan2(b.dx, b.dz), 0xffffff);
  for (const w of LANES) {
    // `u` is the bumper of the next one, whatever its length. Some are later than others.
    for (let u = FIRST - rng.int(2) * 7; u > LAST; u -= 2) {
      if (rng.chance(0.3)) {
        u -= 5;
        continue;
      }
      const [key, tint] = parked(rng, 'ferry');
      u -= ARCH[key].d;
      if (u > LAST - 2) add(key, u + ARCH[key].d / 2, w, 1, 0, tint);
    }
  }
  for (const w of [-9, 9]) for (let u = LAST - 1; u < FIRST; u += 7) add('cone', u, w, 1, 0);
  // On one side only: on the other one they come ashore.
  add('kiosk', LAST - 5, 13.5, 0, -1, 0xd9574a);
  for (const u of [-50, -42]) add('bench', u, 13.6, 0, -1);
  for (const u of [-52, -28]) for (const e of [-1, 1]) add('lamp', u, e * 14, 0, -e);
  for (const w of [-14, -10, 10, 14]) add('bollard', -0.8, w, 1, 0, 0x3b4148);
  for (const e of [-1, 1]) add('beacon', -1.8, e * 12, 1, 0, e > 0 ? 0x3f9a5f : 0xd9483b);
  for (let k = 0; k < 6; k++) {
    if (!add('person', -21 - k * 3.6 + rng.range(-1, 1), rng.range(10.6, 13), 1, rng.range(-1, 1), rng.pick(COATS))) continue;
    // They wait for the ship and do nothing else there. The others find something to do: see folk.ts.
    if (k < 4) l.out[l.out.length - 1]!.folk = { act: k % 2 ? Act.Use : Act.Rest, held: k % 2 ? 'none' : 'bag' };
  }
  l.hold(...at(-DEEP / 2, 0), -b.dz, b.dx, HALF, DEEP / 2);

  const paint = (u0: number, u1: number, w0: number, w1: number): void => void l.pads.push({ layer: 2, pts: [...at(u0, w0), ...at(u1, w0), ...at(u1, w1), ...at(u0, w1)], surface: SURFACE.asphalt, colour: PAINT });
  for (const w of LINES) paint(LAST - 1, -14, w - 0.08, w + 0.08);
  paint(-14, -13.6, -7.2, 7.2);
  gate(l, b, at);
}

/** Opens the kerb of the road behind the yard, if there is one, right in line with the berth. */
function gate(l: Lot, b: Berth, at: (u: number, w: number) => [number, number]): void {
  for (const { line, ahead } of l.block.ring) {
    if (!ROADS[line.kind]) continue;
    let best = Infinity;
    let s0 = 0;
    for (let s = 0; s <= line.length; s++) {
      const [x, z] = along(line.pts, s);
      const u = (x - b.x) * b.dx + (z - b.z) * b.dz;
      const w = Math.abs((z - b.z) * b.dx - (x - b.x) * b.dz);
      if (u < -NEAR && u > -FAR && w < best) [best, s0] = [w, s];
    }
    if (best > 1) continue;
    const s = nearest(line, ahead ? 1 : -1, s0, GATE, 3, l.berths(line), l.drives);
    if (s === null) continue;
    const way: Pts = [...at(-DEEP, 0), ...at(LAST - 5, 0), ...at(LAST - 5, -11), ...at(-12.3, -11), ...at(-12.3, 0)];
    l.drives.push(drive(l.block.id, line, ahead ? 1 : -1, s, GATE, way, 'both', 0.6));
    return;
  }
}
