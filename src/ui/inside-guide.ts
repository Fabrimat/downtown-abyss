/** Where the arrow inside a building leads when there is nothing to eat in sight. */
import type { Area, Spot, Thing } from '../sim/inside/layout';
import { THINGS } from '../sim/inside/numbers';
import { within } from '../sim/inside/plan';
import type { Room, Visitor } from '../sim/inside/room';

/** An area with this share of its weight still standing has much left. */
const MUCH = 0.5;

/** May it be eaten now? The office of the boss is shut until enough has gone. */
export function open(room: Room, i: number, t: Thing): boolean {
  if (room.gone[i]) return false;
  const v = room.interior.floors[0]!.vault;
  return room.open || !v || t.x < v.x0 || t.x > v.x1 || t.z < v.z0 || t.z > v.z1;
}

const inside = (a: Area, p: Spot): boolean => within(a.outline, p.x, p.z);

/**
 * The nearest area with much left, as the middle of what stands there. Where no area has much any more, the one
 * with the most. Null when nothing can be eaten.
 */
export function nearestArea(room: Room, me: Visitor): Spot | null {
  const { things, areas = [] } = room.interior.floors[0]!;
  const found = areas.flatMap((a) => {
    let all = 0;
    let left = 0;
    let x = 0;
    let z = 0;
    things.forEach((t, i) => {
      if (!inside(a, t)) return;
      const { w } = THINGS[t.kind];
      all += w;
      if (!open(room, i, t)) return;
      left += w;
      x += t.x * w;
      z += t.z * w;
    });
    if (!left) return [];
    const spot = { x: x / left, z: z / left };
    return [{ spot, left, much: left >= all * MUCH, far: Math.hypot(spot.x - me.x, spot.z - me.z) }];
  });
  const much = found.filter((f) => f.much).sort((a, b) => a.far - b.far);
  return (much[0] ?? found.sort((a, b) => b.left - a.left)[0])?.spot ?? null;
}

/** Where the desk of the boss stands, and the door. */
export function goalOf(room: Room): Spot | null {
  const { things, door } = room.interior.floors[0]!;
  if (room.weak) return door;
  if (!room.open) return null;
  return things.find((t) => t.kind === 'boss') ?? null;
}
