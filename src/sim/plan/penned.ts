/**
 * Block and pavement are furnished one after the other, so a planter may end up right behind somebody's chair.
 * Nobody may be walled in: whoever has no way out gets up and stands beside it all.
 */
import { atan2, cos, hypot, sin } from '../../core/exact';
import { TAU } from '../../core/math';
import { AFLOAT, type ArchKey } from '../archetypes';
import { Act } from '../folk';
import type { Item } from './fill';
import { SEATS } from './folk';

/** Half the width of somebody who walks, and a little more: nobody runs exactly down the middle of a gap. */
const BODY = 0.31;
/** People walk below these, through them or over them. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['garland', 'fuelroof', 'bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'leafpile', 'busstop', 'tramshelter', 'straittramshelter', 'tramdeck', 'straittramdeck', 'busdeck', 'busramp', 'lanekerb', 'medianbed', 'solarshelter', 'platform', 'portal', 'jetty', 'pontoon', 'mole', 'linkspan']);
/** Less is in the way down here than the whole thing is wide: half width and half length. */
const FEET: Readonly<Partial<Record<ArchKey, readonly [number, number]>>> = { table: [0.88, 0.5], tree: [0.2, 0.2], bigtree: [0.5, 0.45], lamp: [0.17, 0.17], signal: [0.22, 0.22] };
const WAYS = 16;
const ENOUGH = 3;

/** How far somebody at this place is inside a thing, in metres to its closest side. Nothing or less: beside it. */
function within(it: Item, x: number, z: number, body = BODY): number {
  const [hw, hd] = FEET[it.arch.key] ?? [it.arch.w / 2, it.arch.d / 2];
  const [s, c] = [sin(it.yaw), cos(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  return Math.min(hw * it.sx + body - Math.abs(dx * c - dz * s), hd * it.sz + body - Math.abs(dx * s + dz * c));
}

const inTheWay = ({ arch, y, on }: Item): boolean => arch.cat !== 'people' && arch.cat !== 'animals' && !on && !y && !OPEN.has(arch.key) && !AFLOAT.has(arch.key) && !(arch.h < 0.45 && arch.w * arch.d < 0.4);

/**
 * Is there room to run? One narrow gap is not enough, since the hole may come from there. Whoever sits
 * touches the own seat and gets out of it, but nothing else; others may start at a counter.
 */
export function wayOut(things: readonly Item[], x: number, z: number, sits = false): boolean {
  const start = things.map((it) => within(it, x, z));
  if (sits && things.some((it, k) => start[k]! > 0 && !SEATS.has(it.arch.key) && it.arch.key !== 'beertable')) return false;
  let ways = 0;
  for (let k = 0; k < WAYS; k++) {
    const [s, c] = [sin((k / WAYS) * TAU), cos((k / WAYS) * TAU)];
    // Never deeper into what they are in already.
    if (things.every((it, n) => [0.25, 0.5, 0.75, 1].every((d) => within(it, x + s * d, z + c * d) <= Math.max(0, d < 1 ? start[n]! + 0.01 : 0)))) ways++;
  }
  return ways >= ENOUGH;
}

/** `beside` is what stands over the edge of the chunk. `free` says where somebody may stand: not on a road and not in the water. The things are shared with other chunks, so whoever moves is a copy. */
export function letOut(items: Item[], beside: readonly Item[], free: (x: number, z: number) => boolean): void {
  const solid = [...items, ...beside].filter(inTheWay);
  /** Nobody gets up into somebody else. */
  const taken = (x: number, z: number, p: Item): boolean => items.some((q) => q !== p && q.arch.cat === 'people' && Math.abs(q.x - x) < 0.7 && Math.abs(q.z - z) < 0.7);
  items.forEach((p, n) => {
    if (p.arch.cat !== 'people' || p.y || p.on || p.ring) return;
    const things = solid.filter((it) => hypot(it.x - p.x, it.z - p.z) < 5 + hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2);
    if (wayOut(things, p.x, p.z, p.folk?.act === Act.Sit)) return;
    for (let r = 0.8; r < 3.4; r += 0.4) {
      for (let k = 0; k < WAYS; k++) {
        const x = p.x + sin((k / WAYS) * TAU) * r;
        const z = p.z + cos((k / WAYS) * TAU) * r;
        if (!free(x, z) || things.some((it) => within(it, x, z, BODY + 0.1) > 0) || taken(x, z, p) || !wayOut(things, x, z)) continue;
        // They look back at where they were.
        items[n] = { ...p, x, z, yaw: atan2(p.x - x, p.z - z), folk: { ...p.folk, act: Act.Free } };
        return;
      }
    }
  });
}
