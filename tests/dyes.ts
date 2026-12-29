/** Which colours the city really gives to each kind of thing, for whoever shows them outside of a run. */
import { hash } from '../src/core/rng';
import type { ArchKey } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';
import { NULL_STAGE, State, type Obj } from '../src/sim/world';
import { DT, waters } from './places';

/** How often each colour was seen on each kind. */
export type Dyes = Map<ArchKey, Map<number, number>>;

/** Vehicles keep in the last bits which roof box or board they have, see fleet.ts. */
export const plain = (tint: number): number => tint & 0xfffff8;

function note(all: Dyes, key: ArchKey, tint: number): void {
  let of = all.get(key);
  if (!of) all.set(key, (of = new Map()));
  of.set(plain(tint), (of.get(plain(tint)) ?? 0) + 1);
}

/** What stands in these cities from the beginning: so many spots from the middle outwards, each with its neighbourhood, which costs little more than the spot alone. */
export function planned(seeds: readonly number[], spots: number): Dyes {
  const all: Dyes = new Map();
  for (const seed of seeds) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    for (let k = 0; k < spots; k++) {
      const far = 3 + k * 3;
      const at = (hash(seed, k) % 6283) / 1000;
      const [cx, cz] = [Math.round(Math.sin(at) * far), Math.round(Math.cos(at) * far)];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const it of cutter.cut(cx + i, cz + j).items) note(all, it.arch.key, it.tint);
    }
  }
  return all;
}

/**
 * Whatever drives and floats while runs go on for so many seconds, in the middle of these cities and at their water.
 * Not what is only carried: a train paints its containers and barrels as it likes, and `planned` has them as they stand.
 */
export function driven(seeds: readonly number[], seconds: number): Dyes {
  const all: Dyes = new Map();
  // Freight learns only after it was made on which wagon it lies.
  const fresh: [Obj, ArchKey, number][] = [];
  const added = (o: Obj): void => {
    if (o.state === State.Driven) fresh.push([o, o.arch.key, o.tint]);
  };
  const sort = (): void => {
    for (const [o, key, tint] of fresh) if (!o.carrier) note(all, key, tint);
    fresh.length = 0;
  };
  for (const seed of seeds) {
    const { port, coast, lake } = waters(seed);
    for (const [x, z] of [[0, 0] as [number, number], port, coast, lake].filter((p) => p !== undefined)) {
      const game = new Game({ seed, x, z, stage: { ...NULL_STAGE, added } });
      game.range = CH * 4;
      game.prepare();
      sort();
      for (let t = 0; t < seconds; t += DT) {
        game.update(DT, 0, 0);
        sort();
      }
    }
  }
  return all;
}
