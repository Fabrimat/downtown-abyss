/** Shadows lie on quays and bridges, not on the bed of the water below them. */
import type { Mesh } from 'three';
import { expect, test } from 'vitest';
import { DECK } from '../src/render/materials';
import { CityStage } from '../src/render/stage';
import { AFLOAT } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import type { Obj } from '../src/sim/world';

/** Shadow slots of large things on uneven land begin here, see stage.ts. */
const BENT = 65536;

test('whatever stands on a quay is known to stand there, and nothing else is', () => {
  const stage = new CityStage();
  const game = new Game({ seed: 7, stage, x: -1127, z: -469, mass: 2500 });
  game.prepare();
  const { land } = game.world;
  const deckOf = (o: Obj): number => {
    const { mesh } = o.shadowSlot >= BENT ? stage.bent : stage.decals;
    return (mesh as Mesh).geometry.getAttribute('aTint').getZ(o.shadowSlot % BENT);
  };
  let on = 0;
  let edges = 0;
  let ships = 0;
  for (const p of stage.pools) {
    for (const o of p.objs) {
      if (o.shadowSlot < 0) continue;
      const deck = deckOf(o);
      if (AFLOAT.has(p.arch.key)) {
        ships++;
        expect(deck, p.arch.key).toBe(DECK.none);
      } else if (p.arch.key !== 'lamp' && land.ground(o.x, o.z) < 0 && land.surface(o.x, o.z) === 0) {
        // The light of a lamp lies beside it.
        on++;
        expect(deck, `${p.arch.key} ${o.x} ${o.z}`).not.toBe(DECK.none);
      }
      // Nothing that looks for an edge is far away from one.
      if (deck === DECK.edge) {
        edges++;
        expect(land.offshore(o.x, o.z), p.arch.key).toBeLessThan(11 + Math.hypot(p.arch.w * o.sx, p.arch.d * o.sz) / 2);
      }
    }
  }
  // This one stands on the land and reaches over the quay.
  const crane = stage.pools.find((p) => p.arch.key === 'gantry')!.objs.find((o) => Math.hypot(o.x + 1136, o.z + 475) < 3)!;
  expect(land.ground(crane.x, crane.z)).toBeGreaterThanOrEqual(0);
  expect(deckOf(crane)).toBe(DECK.edge);
  expect(on).toBeGreaterThan(5);
  expect(edges).toBeGreaterThan(0);
  expect(ships).toBeGreaterThan(0);
});
