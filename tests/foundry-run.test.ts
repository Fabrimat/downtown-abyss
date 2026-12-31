/**
 * The whole thing in one go: from the city into the cork foundry, past the sprayer, through the boss, out, under it
 * until it falls, and on to the open headquarters. The nine rules of the task, one after the other in one run.
 */
import { describe, expect, test } from 'vitest';
import { Game, NO_HOOKS } from '../src/sim/game';
import { FOUNDRY } from '../src/sim/inside/layout';
import { INSIDE, SPRAYER, THINGS } from '../src/sim/inside/numbers';
import { Room, type Visitor } from '../src/sim/inside/room';
import { PARTS, type Branch, type Office } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { siteOf } from '../src/sim/plan/site';
import { tuning } from '../src/sim/difficulty';
import { massFor } from './places';

const SEED = 3;
const DT = 1 / 30;
const things = FOUNDRY.floors[0]!.things;
const machine = things.find((t) => t.kind === 'sprayer')!;
const post = things.indexOf(machine);

const places = new Map<Branch | null, Office>();
{
  const plan = new Plan(SEED);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of plan.face(i, j).net.blocks) if (b.office) places.set(b.office.branch, b.office);
}
const [X, Z] = siteOf(places.get('foundry')!, ...PARTS.branch);

/** Over the machine, steering back to it when `holds`, hands off when not. */
function duel(r: number, holds: boolean): { won: boolean; hit: boolean; seconds: number; lost: number } {
  const room = new Room(FOUNDRY, 1);
  const me: Visitor = Object.assign(room.admit(), { r, x: machine.x, z: machine.z + 1 });
  let hit = false;
  let seconds = 0;
  for (; seconds < 3 && !room.gone[post]; seconds += DT) {
    const dx = machine.x - me.x;
    const dz = machine.z - me.z;
    const far = Math.hypot(dx, dz);
    me.ix = holds && far > 1 ? dx / far : 0;
    me.iz = holds && far > 1 ? dz / far : 0;
    room.update(DT, [me], tuning.normal, (e) => {
      hit ||= e === 'hit';
    });
  }
  return { won: !!room.gone[post], hit, seconds, lost: r - me.r };
}

describe('the duel with the sprayer', () => {
  test('who holds against it takes it, in about a second and a half, and is hit while at it', () => {
    for (const r of [INSIDE.r, 3, 5]) {
      const d = duel(r, true);
      expect(d.won).toBe(true);
      expect(d.hit).toBe(true);
      expect(d.seconds).toBeGreaterThan(1.4);
      expect(d.seconds).toBeLessThan(2);
    }
    expect(duel(5, true).lost).toBeGreaterThan(5 * SPRAYER.narrow);
  });

  test('who lets go is pushed off and does not get it', () => {
    const d = duel(5, false);
    expect(d.won).toBe(false);
    expect(d.hit).toBe(true);
    expect(THINGS.sprayer.hold).toBe(1.5);
  });
});

describe('the foundry from start to the open headquarters', () => {
  test('the nine rules in a row', () => {
    const said: string[] = [];
    const game = new Game({
      seed: SEED,
      x: X,
      z: Z,
      mass: massFor(20),
      hooks: { ...NO_HOOKS, inside: (e) => void said.push(e) },
    });
    game.range = 120;
    game.prepare();
    let at = [X, Z];
    const step = (seconds: number): void => {
      for (let k = 0; k < Math.round(seconds / DT); k++) {
        if (!game.insides.room) {
          game.mass = massFor(20);
          game.hunger = 90;
          game.attention = Math.min(game.attention, 1);
          Object.assign(game.hole, { x: at[0], z: at[1], vx: 0, vz: 0 });
        }
        game.update(DT, 0, 0);
        if (game.choice) game.choose(game.choice[0]!);
      }
    };
    const eat = (i: number): void => {
      const { room, me } = game.insides;
      for (let k = 0; k < 600 && !room!.gone[i]; k++) {
        Object.assign(me!, { x: things[i]!.x, z: things[i]!.z, vx: 0, vz: 0 });
        game.update(DT, 0, 0);
      }
      expect(room!.gone[i]).toBe(1);
    };
    const out = (): void => {
      const { door } = FOUNDRY.floors[0]!;
      Object.assign(game.insides.me!, { x: door!.x, z: door!.z - 2, vx: 0, vz: 0 });
      for (let k = 0; k < 90 && game.insides.room; k++) game.update(DT, 0, 1);
      expect(game.insides.room).toBeNull();
    };

    // 1: a hole of 20 m cannot take it from outside. 2: under three seconds nothing happens.
    step(INSIDE.enter - 0.2);
    expect(game.insides.room).toBeNull();
    expect(game.department.without('foundry')).toBe(false);
    step(0.4);
    const { room, me } = game.insides;
    expect(room).not.toBeNull();
    // 3: in there the hole is small, and the city waits. 8: nobody gets hungry.
    expect(me!.r).toBe(INSIDE.r);
    const city = { time: game.time, hunger: game.hunger, r: game.hole.r };

    // 9: the sprayer narrows the hole.
    Object.assign(me!, { x: machine.x, z: machine.z + 9 });
    for (let k = 0; k < 300 && !said.includes('hit'); k++) game.update(DT, 0, 0);
    expect(said).toContain('hit');

    // 4: what is in there can be eaten and counts. 5: at 60 percent the office of the boss opens.
    const boss = things.findIndex((t) => t.kind === 'boss');
    eat(post);
    for (let i = 0; i < things.length && room!.share < INSIDE.open; i++) if (i !== boss && !room!.gone[i]) eat(i);
    expect(room!.open).toBe(true);
    expect(said).toContain('open');
    eat(boss);
    expect(room!.weak).toBe(true);
    expect({ time: game.time, hunger: game.hunger, r: game.hole.r }).toEqual(city);

    // 6: out, and what is gone stays gone.
    const share = room!.share;
    out();
    expect(game.insides.share(places.get('foundry')!.id)).toBeCloseTo(share, 6);

    // 7: under the weakened building for ten seconds, and it falls.
    step(INSIDE.fall - 0.3);
    expect(game.department.without('foundry')).toBe(false);
    step(1);
    expect(said).toContain('fall');
    expect(game.department.without('foundry')).toBe(true);

    // And with the other two gone the headquarters is open to be taken.
    expect(game.department.locked).toBe(true);
    for (const branch of ['motorpool', 'heliport'] as const) {
      const office = places.get(branch)!;
      at = siteOf(office, ...PARTS.branch);
      for (let k = 0; k < 90 && !game.department.without(branch); k++) step(0.2);
      expect(game.department.without(branch)).toBe(true);
    }
    expect(game.department.locked).toBe(false);
  });
});
