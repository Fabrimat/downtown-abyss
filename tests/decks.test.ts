/** Shadows lie on quays and bridges, not on the bed of the water below them. */
import { expect, test } from 'vitest';
import { DECK } from '../src/render/materials';
import { CityStage } from '../src/render/stage';
import { AFLOAT, ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import type { Obj } from '../src/sim/world';

/** Shadow slots of large things on uneven land begin here, see stage.ts. */
const BENT = 65536;

function city(x: number, z: number) {
  const stage = new CityStage();
  const game = new Game({ seed: 7, stage, x, z, mass: 2500 });
  game.prepare();
  const { land } = game.world;
  const deckOf = (o: Obj): number => {
    const { mesh } = o.shadowSlot >= BENT ? stage.bent : stage.decals;
    return mesh.geometry.getAttribute('aTint').getZ(o.shadowSlot % BENT);
  };
  const onDeck = (px: number, pz: number): boolean => land.ground(px, pz) < 0 && land.surface(px, pz) === 0;
  const things = stage.pools.flatMap((p) => p.objs).filter((o) => o.shadowSlot >= 0);
  return { stage, game, land, deckOf, onDeck, things };
}

test('things that are too small to be seen ask for no place', () => {
  const { stage, land, things } = city(-1127, -469);
  const ground = land.ground.bind(land);
  let bad = 0;
  land.ground = (x, z) => {
    if (Number.isNaN(x) || Number.isNaN(z)) bad++;
    return ground(x, z);
  };
  // So large a hole that even houses are fading, and then gone.
  for (const r of [200, 600, 2000]) stage.flush(r, true);
  expect(things.some((o) => o.arch.cat === 'buildings' && stage.pools[o.arch.id]!.fade === 0)).toBe(true);
  expect(bad).toBe(0);
});

test('at the harbour, only cranes and other buildings look for the edge of the quay', () => {
  const { land, deckOf, onDeck, things } = city(-1127, -469);
  const seen = { on: 0, edge: 0, ships: 0 };
  for (const o of things) {
    const { key, cat } = o.arch;
    const deck = deckOf(o);
    if (AFLOAT.has(key)) {
      seen.ships++;
      expect(deck, key).toBe(DECK.none);
    } else if (cat === 'buildings') {
      if (deck === DECK.none) continue;
      seen.edge++;
      expect(deck, key).toBe(DECK.edge);
      expect(land.offshore(o.x, o.z), key).toBeLessThan(11 + Math.hypot(o.arch.w * o.sx, o.arch.d * o.sz) / 2);
    } else if (onDeck(o.x, o.z)) {
      seen.on++;
      expect(deck, key).toBe(DECK.whole);
    }
  }
  for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
  // This one stands on the land and reaches over the quay.
  const crane = things.find((o) => o.arch.key === 'gantry' && Math.hypot(o.x + 1136, o.z + 475) < 3)!;
  expect(land.ground(crane.x, crane.z)).toBeGreaterThanOrEqual(0);
  expect(deckOf(crane)).toBe(DECK.edge);
});

test('in the middle of a bridge, light and shadows are whole, however deep the water is', () => {
  const { game, land, deckOf, onDeck, things } = city(3311, -445);
  const deep = things.filter((o) => land.ground(o.x, o.z) < -3 && onDeck(o.x, o.z) && !AFLOAT.has(o.arch.key));
  expect(deep.filter((o) => o.arch.key === 'lamp').length).toBeGreaterThan(0);
  for (const o of deep) expect(deckOf(o), o.arch.key).toBe(DECK.whole);
  // Long and heavy, but no building.
  const { x, z } = deep[0]!;
  for (const arch of [ARCH.carriage, ARCH.bus]) {
    const o = game.world.spawn(arch, x, z, 0.4, 1, 1, 1, 0, deep[0]!.state);
    expect(o.shadowSlot, arch.key).toBeGreaterThanOrEqual(BENT);
    expect(deckOf(o), arch.key).toBe(DECK.whole);
  }
  // Whatever is on dry land knows nothing of a deck.
  for (const o of things) if (Math.max(o.arch.w * o.sx, o.arch.d * o.sz) < 2 && land.ground(o.x, o.z) > 0) expect(deckOf(o), o.arch.key).toBe(DECK.none);
});
