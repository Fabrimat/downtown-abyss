/** People and the water: whoever runs from the hole stays on land, on bridges and on quays, or swims. */
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { WATER } from '../src/sim/terrain';
import { State, type Obj, type World } from '../src/sim/world';
import { DT, massFor, waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 5, 7, 11];

/** Would somebody here stand on the surface of the water? */
const wet = ({ land }: World, x: number, z: number): boolean => land.ground(x, z) < WATER && !land.deck(x, z);

/** The closest dry place to the water with a street nearby, seen from a place on it. */
function beside(seed: number, x: number, z: number): [number, number] | null {
  const { cutter, land } = new Game({ seed }).world;
  for (let r = 8; r < 260; r += 8) {
    for (let k = 0; k < 24; k++) {
      const [px, pz] = [x + Math.cos(k * 0.2618) * r, z + Math.sin(k * 0.2618) * r];
      if (land.ground(px, pz) > -0.2 && cutter.lines(px, pz).some((l) => l.kind === 'street' || l.kind === 'link')) return [px, pz];
    }
  }
  return null;
}

let met = 0;
let ran = 0;

test.each(SEEDS)('city %i: nobody walks on the water', { timeout: 120_000 }, (seed) => {
  let people = 0;
  let fled = 0;
  const wrong = new Map<string, number>();
  for (const [kind, [x, z]] of Object.entries(waters(seed))) {
    const at = beside(seed, x, z);
    if (!at) continue;
    const game = new Game({ seed, x: at[0], z: at[1], mass: massFor(3.5), mode: 'sated' });
    game.prepare();
    const since = new Map<Obj, number>();
    const drives = (o: Obj): void => {
      if (wet(game.world, o.x, o.z) && !game.world.frozen(o.x, o.z)) wrong.set(`${kind} ${o.arch.key}`, (wrong.get(`${kind} ${o.arch.key}`) ?? 0) + 1);
    };
    // To and fro between the streets and the shore, so that people run towards the water.
    for (let t = 0; t < 40; t += DT) {
      const [dx, dz] = [x - game.hole.x, z - game.hole.z];
      const d = Math.hypot(dx, dz) || 1;
      const f = Math.floor(t / 7) % 2 === 0 ? 1 : -1;
      game.update(DT, ((dx / d) * f + Math.sin(t * 0.9) * 0.8) * 0.7, ((dz / d) * f + Math.cos(t * 0.7) * 0.8) * 0.7);
      // Nothing on legs or wheels goes there either.
      for (const c of game.traffic.cars) if (c.active) drives(c.obj);
      for (const c of game.cycles.list) if (c.active) drives(c.obj);
      for (const o of game.animals.near) if (o.state === State.Still) drives(o);
      if (game.field.rover.active) drives(game.field.rover.obj!);
      for (const w of game.people.list) {
        if (!w.active) continue;
        people++;
        if (w.mode === 'flee') fled++;
        if (w.mode === 'fly' || w.mode === 'leap' || !wet(game.world, w.obj.x, w.obj.z)) {
          since.delete(w.obj);
          continue;
        }
        // In the water the feet are below its surface, after the moment that it takes to go under.
        const secs = (since.get(w.obj) ?? 0) + DT;
        since.set(w.obj, secs);
        const deep = Math.min(1, WATER - game.world.land.ground(w.obj.x, w.obj.z));
        if (w.mode === 'climb' || (w.mode === 'swim' && (secs < 0.6 || w.obj.y < 0.25 - deep))) continue;
        const key = `${kind} ${w.mode}`;
        wrong.set(key, (wrong.get(key) ?? 0) + 1);
        if (process.env['REPORT'] && wrong.get(key) === 1) console.log(seed, key, w.obj.x.toFixed(1), w.obj.z.toFixed(1), game.world.land.ground(w.obj.x, w.obj.z).toFixed(2), w.line?.kind, w.halt?.kind);
      }
    }
  }
  met += people;
  ran += fled;
  expect(Object.fromEntries(wrong)).toEqual({});
});

test('there were people to look at, and many of them ran', () => {
  expect(met).toBeGreaterThan(1000 * SEEDS.length);
  expect(ran).toBeGreaterThan(100 * SEEDS.length);
});
