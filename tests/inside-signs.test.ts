import { PerspectiveCamera, Vector3, type InstancedMesh, type Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { SlowMotion } from '../src/core/slow';
import { place as look, target } from '../src/render/inside/camera';
import { Prize } from '../src/render/inside/prize';
import { tuning } from '../src/sim/difficulty';
import { FOUNDRY } from '../src/sim/inside/layout';
import { INSIDE, THINGS } from '../src/sim/inside/numbers';
import { Room, type RoomEvent } from '../src/sim/inside/room';
import { MARK, place, type At } from '../src/ui/inside-pointer';
import { goalState } from '../src/ui/inside-signs';

const floor = FOUNDRY.floors[0]!;
const boss = floor.things.findIndex((t) => t.kind === 'boss');
const desk = floor.things[boss]!;

/** A room of which this much has gone, the desk last and only if asked. */
function played(share: number, eaten = false): Room {
  const room = new Room(FOUNDRY, 1);
  const total = floor.things.reduce((n, t) => n + THINGS[t.kind].w, 0);
  const bits = new Uint8Array(floor.things.length);
  let gone = 0;
  floor.things.forEach((t, i) => {
    if (i === boss || gone / total >= share) return;
    bits[i] = 1;
    gone += THINGS[t.kind].w;
  });
  if (eaten) bits[boss] = 1;
  room.gone.set(bits);
  const kept = room.freeze();
  return new Room(FOUNDRY, 1, kept);
}

const stateOf = (r: Room) => goalState(r.share, r.open, r.weak);

describe('the badge of the office', () => {
  test('is a lock, wakes as one comes near, then shows the desk, then a tick', () => {
    expect(stateOf(played(0.2))).toBe('lock');
    expect(stateOf(played(0.5))).toBe('near');
    expect(stateOf(played(INSIDE.open + 0.01))).toBe('open');
    expect(stateOf(played(INSIDE.open + 0.05, true))).toBe('done');
  });
});

describe('a kept run', () => {
  test('is right at once, and plays no moment again', () => {
    for (const [share, eaten] of [[0.3, false], [0.65, false], [0.65, true]] as const) {
      const room = played(share, eaten);
      expect(room.weak).toBe(eaten);
      expect(room.open).toBe(share >= INSIDE.open);
      const prize = new Prize(floor);
      prize.meet(room);
      prize.update(room, 1 / 60, false);
      const [light, whirl] = prize.group.children as [Mesh, InstancedMesh];
      expect(light.visible).toBe(share >= INSIDE.open && !eaten);
      expect(whirl.visible).toBe(false);
    }
  });

  test('whirls only when the desk goes before one\u2019s eyes, and never with reduced motion', () => {
    for (const calm of [false, true]) {
      const room = played(0.65);
      const prize = new Prize(floor);
      prize.meet(room);
      room.weak = true;
      prize.update(room, 1 / 60, calm);
      expect(prize.group.children[1]!.visible).toBe(!calm);
      for (let i = 0; i < 180; i++) prize.update(room, 1 / 60, calm);
      expect(prize.group.children[1]!.visible).toBe(false);
    }
  });

  test('tells that the building is weakened also where the desk went with the last scraps', () => {
    const room = played(0.98);
    const me = room.admit();
    const events: RoomEvent[] = [];
    room.update(1 / 30, [me], tuning.normal, (e) => events.push(e));
    expect(room.weak).toBe(true);
    expect(events).toContain('weak');
    expect(events).toContain('all');
  });
});

test('the desk slows the world for a third of a second and no more', () => {
  const slow = new SlowMotion();
  slow.start('desk');
  expect(slow.step(0.1)).toBeLessThan(0.5);
  for (let i = 0; i < 4; i++) slow.step(0.1);
  expect(slow.step(0.1)).toBe(1);
});

describe.each([
  ['upright', 390, 844],
  ['on its side', 844, 390],
])('the marker on a phone %s', (_, w, h) => {
  /** The bar ends here. The news at the bottom is there or not. */
  const news = [undefined, h * 0.78];
  const top = 100;
  const camera = new PerspectiveCamera();
  const v = new Vector3();
  const project = (x: number, y: number, z: number): { at: At; seen: boolean } => {
    v.set(x, y, z).project(camera);
    return { at: { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }, seen: v.z > -1 && v.z < 1 };
  };

  test('keeps out from under the bar, in the picture and off the hole, wherever one is', () => {
    const shown = { over: 0, edge: 0 };
    let tried = 0;
    for (const goal of [desk, floor.door!]) {
      for (let x = -40; x <= 40; x += 8) {
        for (let z = -58; z <= 56; z += 6) {
          for (const r of [INSIDE.r, INSIDE.most]) {
            look(camera, target(floor, x, z, w / h, r), w / h, r);
            const hole = project(x, 0, z).at;
            const wide = Math.abs(project(x + r, 0, z).at.x - hole.x);
            const g = project(goal.x, 0, goal.z);
            const head = project(goal.x, 2.5, goal.z).at;
            for (const low of news) {
              // The button in the corner, as large as it is on a phone.
              const button = { x0: w - 105, y0: h - 105, x1: w - 10, y1: h - 10 };
              const mark = place({ w, h, top, news: low, button }, g.at, head, g.seen, Math.atan2(goal.z - z, goal.x - x), hole, wide);
              const near = g.seen && Math.hypot(g.at.x - hole.x, g.at.y - hole.y) < wide * 2 + MARK * 4;
              tried++;
              if (!mark) {
                expect(near, `nothing at ${x} ${z}`).toBe(true);
                continue;
              }
              shown[mark.over ? 'over' : 'edge']++;
              const covers = mark.x + MARK > button.x0 && mark.y + MARK > button.y0;
              expect(covers, `on the button at ${x} ${z}`).toBe(false);
              expect(mark.y - MARK, `${x} ${z}`).toBeGreaterThanOrEqual(top);
              expect(mark.y + MARK).toBeLessThanOrEqual(low ?? h);
              expect(mark.x - MARK).toBeGreaterThanOrEqual(0);
              expect(mark.x + MARK).toBeLessThanOrEqual(w);
              expect(Math.hypot(mark.x - hole.x, mark.y - hole.y), `on the hole at ${x} ${z}`).toBeGreaterThanOrEqual(wide + MARK - 1e-6);
              // Where the goal is well in the picture the marker is at it, and no arrow at the edge.
              if (g.seen && !near && g.at.x > 60 && g.at.x < w - 160 && g.at.y > top && g.at.y < (low ?? h) - 60) expect(mark.over, `at ${x} ${z}`).toBe(true);
            }
          }
        }
      }
    }
    expect(shown.over).toBeGreaterThan(0);
    expect(shown.edge).toBeGreaterThan(0);
    expect(shown.over + shown.edge).toBeGreaterThan(tried * 0.8);
  });
});
