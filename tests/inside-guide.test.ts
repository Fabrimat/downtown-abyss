import { describe, expect, test } from 'vitest';
import { FOUNDRY, areaAt } from '../src/sim/inside/layout';
import { THINGS } from '../src/sim/inside/numbers';
import { Room } from '../src/sim/inside/room';
import { goalOf, nearestArea, open } from '../src/ui/inside-guide';

const floor = FOUNDRY.floors[0]!;

describe('the way inside a building', () => {
  test('leads to the nearest area with much left, and past one that is eaten', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    const first = nearestArea(room, me)!;
    const a = areaAt(floor, first.x, first.z)!;
    floor.things.forEach((t, i) => {
      if (areaAt(floor, t.x, t.z) === a) room.gone[i] = 1;
    });
    const next = nearestArea(room, me)!;
    expect(next).not.toEqual(first);
    room.gone.fill(1);
    expect(nearestArea(room, me)).toBeNull();
  });

  test('has no goal at first, then the desk of the boss, then the door', () => {
    const room = new Room(FOUNDRY, 1);
    const boss = floor.things.findIndex((t) => t.kind === 'boss');
    expect(goalOf(room)).toBeNull();
    expect(open(room, boss, floor.things[boss]!)).toBe(false);
    room.open = true;
    expect(goalOf(room)).toBe(floor.things[boss]);
    expect(open(room, boss, floor.things[boss]!)).toBe(true);
    room.weak = true;
    expect(goalOf(room)).toBe(floor.door);
    expect(THINGS.boss.w).toBeGreaterThan(0);
  });
});
