/**
 * The ground around a large station: taxis in a row in front of it, stalls, benches and people on
 * their way, and greenery along the tracks. Only where the plan has left open ground, so whatever
 * a block already has there comes first.
 */
import { hash } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import type { Area } from './face';
import type { Item } from './fill';
import type { Line } from './net';
import { along } from './shape';
import { YARD_HALF } from './yards';

/** Metres between two things in a row, and from the edge of the tracks to each row. */
const STEP = 6.5;
const ROWS = [3.2, 9.4, 15.6] as const;
/** How far all of it reaches beyond the edge of the tracks. */
export const COURT = 18;
/** Half of the hall across the end of the tracks, where nothing else stands. */
const HALL = 25;

const TOWN: ReadonlySet<Area> = new Set<Area>(['downtown', 'oldtown', 'suburbs', 'village', 'industrial', 'fishing']);
/** What stands there, some of it more often. */
const SQUARE: readonly ArchKey[] = ['planter', 'bench', 'tree', 'person', 'bin', 'worker', 'planter', 'person', 'tree', 'bench', 'kiosk', 'worker', 'stall', 'tree', 'icekiosk', 'bench', 'flowerkiosk'];
const GREEN: readonly ArchKey[] = ['tree', 'bush', 'tree', 'bush', 'pine'];
const ROOM: Partial<Record<ArchKey, number>> = { tree: 1.6, pine: 1.6, kiosk: 2, icekiosk: 2, flowerkiosk: 2, stall: 2,taxi: 2.6, bush: 1, bench: 1.1, planter: 1 };
const LEAVES = [0x8fae4e, 0x7ba05b, 0xa3b45a] as const;
const CANVAS = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a] as const;
const CLOTHES = [0xd9574a, 0x3a7ca5, 0xf0b23a, 0x4aa38a, 0xf2efe6, 0x5a4a78] as const;
const COACHES = [0x2f5f98, 0x9a3048, 0x2f8f78, 0xc8c8d0] as const;

/** `open` tells what a place belongs to if nothing stands within some metres of it. */
export function forecourt(line: Line, seed: number, open: (x: number, z: number, r: number) => Area | null): Item[] {
  const y = line.layout!;
  const out: Item[] = [];
  const put = (n: number, x: number, z: number, dx: number, dz: number, front: boolean): void => {
    const roll = hash(seed, line.id % 4294967296, n, 733);
    if (roll % 100 > 62) return;
    const area = open(x, z, 2.6);
    if (!area || area === 'fields') return;
    const town = TOWN.has(area);
    const pick = roll >>> 8;
    // A coach needs the places on both sides of its own, so these stay empty.
    const coach = (k: number): boolean => hash(seed, line.id % 4294967296, k, 734) % 5 === 0 && k % 2 === 0;
    if (town && front && (coach(n - 1) || coach(n + 1))) return;
    const long = town && front && coach(n) && open(x, z, 5.2) !== null;
    const key = !town ? GREEN[pick % GREEN.length]! : front ? (long ? 'coach' : 'taxi') : SQUARE[pick % SQUARE.length]!;
    if (!open(x, z, ROOM[key] ?? 0.7)) return;
    const turn = roll >>> 16;
    const tint = key === 'tree' || key === 'bush' || key === 'pine' ? LEAVES[turn % 3]! : key === 'stall' || key === 'kiosk' || key === 'icekiosk' || key === 'flowerkiosk' ? CANVAS[turn % 4]! : key === 'person' || key === 'worker' ? CLOTHES[turn % 6]! : key === 'taxi' ? 0xf6b820 : key === 'coach' ? COACHES[turn % 4]! : 0xffffff;
    const scale = key === 'tree' || key === 'pine' ? 0.8 + (turn % 40) / 100 : 1;
    // Taxis stand in a row along the tracks. Everything else looks away from them, and people look anywhere.
    const yaw = key === 'taxi' || key === 'coach' ? Math.atan2(dx, dz) : key === 'person' || key === 'worker' ? (turn % 628) / 100 : Math.atan2(-dz, dx);
    out.push({ arch: ARCH[key], x, z, yaw, sx: scale, sy: scale, sz: scale, tint });
  };
  let n = 0;
  for (const side of [1, -1]) {
    for (const [row, by] of ROWS.entries()) {
      for (let s = 8; s < line.length - 4; s += STEP) {
        n++;
        const [x, z, dx, dz] = along(line.pts, s);
        const off = (YARD_HALF + by) * side;
        // The rank is in front of the building.
        const front = y.end === 0 && side === y.house && row === 1 && Math.abs(s - line.length / 2) < 24;
        put(n, x - dz * off, z + dx * off, dx * side, dz * side, front);
      }
    }
  }
  if (y.end === 0) return out;
  // Beyond the hall.
  const [ex, ez, tx, tz] = along(line.pts, y.end > 0 ? line.length : 0);
  const [ux, uz] = [tx * y.end, tz * y.end];
  for (const [row, by] of ROWS.entries()) {
    for (let a = -HALL; a <= HALL; a += STEP) {
      n++;
      put(n, ex + ux * (by + 1) - uz * a, ez + uz * (by + 1) + ux * a, -uz, ux, row === 1 && Math.abs(a) < 16);
    }
  }
  return out;
}
