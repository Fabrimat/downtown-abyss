/** A car that turns round in the road because something lies in front of it. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { ROADS } from '../src/sim/plan/net';
import { ride } from '../src/sim/plan/streets';
import { State } from '../src/sim/world';
import { driver, empty, linesAround, live } from './places';

test('it may turn round right behind a junction that is much smaller than the next one', () => {
  let tried = 0;
  let turned = 0;
  for (const seed of [3, 7, 21, 5, 11, 2]) {
    const game = empty({ seed });
    const { cutter } = game.world;
    // Those further out are too far from the hole to stay on the road.
    let here = 0;
    const reach = (node: ReturnType<typeof cutter.junction>['node'], line: unknown): number => cutter.junction(node).arms.find((a) => a.line === line)?.clear ?? 0;
    for (const line of linesAround(game.world, 0, 0, 12)) {
      if (!ROADS[line.kind] || line.a === line.b || here >= 12) continue;
      for (const dir of [1, -1]) {
        const behind = reach(dir > 0 ? line.a : line.b, line);
        const ahead = reach(dir > 0 ? line.b : line.a, line);
        // Where it stands afterwards would have been inside the junction it was driving to.
        const from = behind + ARCH.car.d / 2 + 2.05;
        if (ahead < from + 0.3 || line.length < behind + ahead + 14) continue;
        here++;
        tried++;
        const c = driver(game, 'car', line, dir, from + 0.1);
        c.v = 0;
        c.blocked = 5.1;
        const [x, z, dx, dz] = ride(line, dir, c.s + ARCH.car.d / 2 + ARCH.truck.d / 2 + 1.2, 1.8);
        const wall = game.world.spawn(ARCH.truck, x, z, Math.atan2(dx, dz), 1, 1, 1, 0, State.Still);
        game.world.abandon(wall);
        live(game, 0.5, () => undefined, ['traffic']);
        // Not every place has room for it.
        if (c.dir === -dir) turned++;
        expect(Number.isFinite(c.obj.x)).toBe(true);
        game.world.destroy(c.obj);
        c.active = false;
        game.world.destroy(wall);
      }
    }
  }
  if (process.env['TELL']) console.log(`${turned} of ${tried} turned round`);
  expect(turned).toBeGreaterThan(3);
});
