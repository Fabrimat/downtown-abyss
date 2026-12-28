/**
 * Block and pavement are furnished one after the other, so a planter may end up right behind somebody's chair.
 * Nobody may be walled in: whoever has no way out gets up and stands beside it all.
 */
import { TAU } from '../../core/math';
import { AFLOAT, type ArchKey } from '../archetypes';
import { Act } from '../folk';
import type { Item } from './fill';

/** Half the width of somebody who walks. */
const BODY = 0.27;
/** People walk below these, through them or over them. */
const OPEN: ReadonlySet<ArchKey> = new Set<ArchKey>(['garland', 'fuelroof', 'bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'leafpile', 'busstop', 'platform', 'portal', 'jetty', 'pontoon', 'mole', 'linkspan']);
/** Less is in the way down here than the whole thing is wide: half width and half length. */
const FEET: Readonly<Partial<Record<ArchKey, readonly [number, number]>>> = { table: [0.88, 0.5], tree: [0.2, 0.2], bigtree: [0.5, 0.45], lamp: [0.17, 0.17], signal: [0.22, 0.22] };
const WAYS = 16;

/** Does somebody at this place stand inside a thing? */
function inside(it: Item, x: number, z: number): boolean {
  const [hw, hd] = FEET[it.arch.key] ?? [it.arch.w / 2, it.arch.d / 2];
  const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
  const [dx, dz] = [x - it.x, z - it.z];
  return Math.abs(dx * c - dz * s) < hw * it.sx + BODY && Math.abs(dx * s + dz * c) < hd * it.sz + BODY;
}

const inTheWay = ({ arch, y, on }: Item): boolean => arch.cat !== 'people' && arch.cat !== 'animals' && !on && !y && !OPEN.has(arch.key) && !AFLOAT.has(arch.key) && !(arch.h < 0.45 && arch.w * arch.d < 0.4);

/** Is there a direction to walk off to? Away from the own chair is always possible. */
export function wayOut(things: readonly Item[], x: number, z: number): boolean {
  const own = things.filter((it) => inside(it, x, z));
  for (let k = 0; k < WAYS; k++) {
    const [s, c] = [Math.sin((k / WAYS) * TAU), Math.cos((k / WAYS) * TAU)];
    if (things.every((it) => [0.3, 0.6, 0.9, 1.2, 1.5].every((d) => (d < 0.9 && own.includes(it)) || !inside(it, x + s * d, z + c * d)))) return true;
  }
  return false;
}

/** `beside` is what stands over the edge of the chunk. `free` says where somebody may stand: not on a road and not in the water. The things are shared with other chunks, so whoever moves is a copy. */
export function letOut(items: Item[], beside: readonly Item[], free: (x: number, z: number) => boolean): void {
  const solid = [...items, ...beside].filter(inTheWay);
  items.forEach((p, n) => {
    if (p.arch.cat !== 'people' || p.y || p.on) return;
    const things = solid.filter((it) => Math.hypot(it.x - p.x, it.z - p.z) < 5 + Math.hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2);
    if (wayOut(things, p.x, p.z)) return;
    for (let r = 0.8; r < 3.4; r += 0.4) {
      for (let k = 0; k < WAYS; k++) {
        const x = p.x + Math.sin((k / WAYS) * TAU) * r;
        const z = p.z + Math.cos((k / WAYS) * TAU) * r;
        if (!free(x, z) || things.some((it) => inside(it, x, z)) || !wayOut(things, x, z)) continue;
        // They look back at where they were.
        items[n] = { ...p, x, z, yaw: Math.atan2(p.x - x, p.z - z), folk: { ...p.folk, act: Act.Free } };
        return;
      }
    }
  });
}
