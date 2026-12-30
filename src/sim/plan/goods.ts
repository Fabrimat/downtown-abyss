/**
 * The goods yard of a container terminal, where its siding ends. Short goods trains come in on two tracks,
 * wagons wait on two more, and cranes reach over all of them to a row of containers and a lane for trucks.
 *
 * It is a layout like that of a large station, see yards.ts, but nobody gets on or off here. So it has no
 * platforms and no hall, and no list of stations knows it. How lorries get in from the road, see gates.ts.
 */
import { atan2 } from '../../core/exact';
import { hash } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import type { Item } from './fill';
import type { Line } from './net';
import { TRACK } from './rails';
import { along } from './shape';
import { RAMP, reach, type Lane, type Layout } from './yards';

/** Length of the stretch and half of its width, everything included. */
export const GOODS = 200;
export const GOODS_HALF = 17.4;
/** On the side of the containers: where the ballast ends and the concrete begins. */
export const EDGE = 4.1;
/** Metres between the buffers and the end of the stretch: there is no hall across it. */
const OPEN = 6;
/** Middle of the two sidings, on the side away from the containers. */
const SIDINGS = [6.9, 11.5] as const;
/** On the other side the row that the cranes reach, the lane for trucks, those that wait beside it, and the row beyond. */
const ROW = 5.7;
export const GOODS_LANE = 10.15;
const WAITING = 13;
const LAST = 15.95;
/** Middle of the cranes, whose legs stand beyond the sidings and between the row and the lane. */
const CRANE = -3.1;
/** Metres from the end to each crane, and between two containers in a row. */
const CRANES = [46, 104] as const;
const STEP = 6.9;
/** From one wagon to the next. */
const WAGON = 12.7;

const WAGONS = ['boxcar', 'tankcar', 'hopper', 'flatcar'] as const;
const BOXES = [0xd9574a, 0x2f7fa8, 0xe07f3a, 0xf0b63c, 0x4aa38a, 0xe8e2d2] as const;
const PAINT = [0xb0553f, 0x5b7a5e, 0x6b7f99, 0xc9a44c] as const;
const CABS = [0xe9e6de, 0x3a7ca5, 0xc8443c, 0xf0b23a] as const;

/** The tracks. `side` is where the containers stand. */
export function tracks(end: -1 | 1, side: -1 | 1): Layout {
  const lanes: Lane[] = [-1, 1].map((f) => ({ off: TRACK * f, base: 0, calls: true }));
  const [near, far] = SIDINGS;
  lanes.push({ off: -near * side, base: 0, calls: false }, { off: -far * side, base: -near * side, calls: false });
  return { end, lanes, decks: [], house: side, head: OPEN, goods: true };
}

/** Everything that stands in it. */
export function cargo(line: Line, seed: number): Item[] {
  const { end, house: side, lanes } = line.layout!;
  const out: Item[] = [];
  const id = line.id % 4294967296;
  const roll = (n: number): number => hash(seed, id, n, 961);
  /** `d` metres before the end of the line. `turn`: 1 looks at the buffers, -1 away from them, 2 at the containers. */
  const put = (key: ArchKey, d: number, off: number, turn: 1 | -1 | 2, tint = 0xffffff, high = 1): void => {
    const [x, z, dx, dz] = along(line.pts, end > 0 ? line.length - d : d);
    const [fx, fz] = turn === 2 ? [-dz * side, dx * side] : [dx * end * turn, dz * end * turn];
    out.push({ arch: ARCH[key], x: x - dz * off, z: z + dx * off, yaw: atan2(fx, fz), sx: 1, sy: high, sz: 1, tint });
  };
  for (const l of lanes) put('buffers', OPEN - 0.6, l.off, -1, 0xd9483b);
  const paint = BOXES[roll(1) % 3];
  for (const [k, d] of CRANES.entries()) {
    const r = roll(2 + k);
    // Another height for each of them, or all would work at the same time: see `ownNumber` in season.ts.
    put('yardcrane', d + (r % 9), side * CRANE, 2, paint, 0.97 + ((r >>> 4) % 31) / 1000);
  }
  // Nothing stands beside the switches.
  for (let k = 0; OPEN + 6 + k * STEP < line.length - RAMP - 6; k++) {
    const d = OPEN + 6 + k * STEP;
    const near = roll(20 + k);
    const last = roll(70 + k);
    // The first row stays low, so that the trains behind it can be seen.
    if (near % 4 !== 0) put('container', d, side * ROW, 2, BOXES[(near >>> 4) % 6]);
    if (last % 5 !== 0) put('container', d, side * LAST, 2, BOXES[(last >>> 4) % 6]);
  }
  for (const [k, d] of [24, 78, 132].entries()) {
    const r = roll(120 + k);
    if (r % 4 !== 0) put('truck', d + (r % 11), side * WAITING, r % 2 ? 1 : -1, CABS[(r >>> 4) % 4]);
    else put('stacker', d + (r % 11), side * WAITING, 1, 0xf0b63c);
  }
  for (const [n, l] of lanes.entries()) {
    if (l.calls) continue;
    const [from, to] = reach(line, l);
    // As far as the switches of the next track.
    const most = Math.floor((to - from - RAMP - 8) / WAGON);
    const some = most - (roll(140 + n) % 4);
    for (let k = 0; k < some; k++) {
      const r = roll(150 + n * 20 + k);
      put(WAGONS[r % 4]!, OPEN + 5 + WAGON * (k + 0.5), l.off, 1, PAINT[(r >>> 4) % 4]);
    }
  }
  return out;
}
