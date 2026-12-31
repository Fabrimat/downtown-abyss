import { describe, expect, it } from 'vitest';
import messina from '../src/cities/messina.json';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { NULL_STAGE, World, type Obj } from '../src/sim/world';

const map = messina as unknown as CityMap;
const SEED = 7;
const city = (): RealPlan => new RealPlan(map, SEED);

/** Everything drawn that belongs to the border: its barriers, its buoys and the floats between them. */
function marks(game: Game): Obj[] {
  return [...game.world.chunks.values()].flatMap((c) => c.marks);
}

/** Puts the hole beside a corner of the border, and lets it eat for a moment. */
function visit(game: Game, plan: RealPlan, k: number): void {
  const { hole } = game;
  Object.assign(hole, { x: map.fence[k]!, z: map.fence[k + 1]!, vx: 0, vz: 0 });
  plan.fence.hold(hole);
  game.prepare();
  for (let t = 0; t < 1; t += 1 / 30) {
    if (game.choice) game.choose(game.choice[0]!);
    game.update(1 / 30, 0, 0);
  }
}

describe('the markers of the border', () => {
  it('stay, however large the hole that goes along all of it, by water and by land', { timeout: 300_000 }, () => {
    const plan = city();
    const game = new Game({ seed: SEED, plan, mass: 200_000 });
    expect(game.hole.r).toBeGreaterThan(10);
    let wet = 0;
    let dry = 0;
    const lost: string[] = [];
    for (let k = 0; k < map.fence.length; k += 2) {
      visit(game, plan, k);
      const near = [...game.world.chunks.values()].filter((c) => Math.hypot(c.cx * 64 + 32 - game.hole.x, c.cz * 64 + 32 - game.hole.z) < 150);
      for (const c of near) {
        const want = c.data.items.filter((it) => it.mark).length;
        const have = c.marks.filter((o) => o.arch === ARCH.fence || (o.arch === ARCH.buoy && o.sx >= 1)).length;
        if (have !== want) lost.push(`${c.cx},${c.cz}: ${have} of ${want}`);
      }
      for (const o of marks(game)) {
        if (o.arch === ARCH.fence) dry++;
        else wet++;
      }
    }
    expect(lost).toEqual([]);
    expect(wet).toBeGreaterThan(0);
    expect(dry).toBeGreaterThan(0);
  });

  it('are no things of the city: nothing there can be taken, and old runs that took them show them again', () => {
    const loaded = (before?: (world: World) => void): World => {
      const world = new World(SEED, NULL_STAGE, city());
      before?.(world);
      world.stream(map.fence[0]!, map.fence[1]!, 100, Infinity);
      return world;
    };
    const marked = [...loaded().chunks.values()].filter((c) => c.data.items.some((it) => it.mark));
    expect(marked.length).toBeGreaterThan(0);
    for (const c of marked) c.data.items.forEach((it, i) => it.mark && expect(c.objs[i]).toBeNull());

    // A run of an earlier version had eaten them: their bits are set, and they are drawn all the same.
    const gone = marked.map((c) => [c.cx, c.cz, new Uint8Array(Math.ceil(c.data.items.length / 8)).fill(255)] as const);
    const old = loaded((world) => world.miss(gone));
    for (const c of marked) {
      expect(old.chunks.get(c.key)!.marks.length).toBeGreaterThanOrEqual(c.data.items.filter((it) => it.mark).length);
    }
  });
});
