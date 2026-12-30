/** Finds the stadiums of a city, and puts a hole into one. For the tests of what is played there. */
import { expect } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import type { Pts } from '../src/sim/plan/shape';
import { localOf, siteOf, type Site } from '../src/sim/plan/site';
import { DEEP, HALF, MID, type Spot } from '../src/sim/plan/stadium';
import type { MatchEvent } from '../src/sim/stadium';
import { CH } from '../src/sim/terrain';
import type { Obj } from '../src/sim/world';
import { massFor } from './places';

const N = 3;

export interface Found {
  seed: number;
  q: Site;
  pts: Pts;
  land: Land;
  cutter: Cutter;
}

export function stadiums(seeds: readonly number[]): Found[] {
  const all: Found[] = [];
  for (const seed of seeds) {
    const plan = new Plan(seed);
    const land = new Land(plan);
    const cutter = new Cutter(plan, land);
    for (let i = -N - 1; i <= N; i++) for (let j = -N - 1; j <= N; j++) for (const b of plan.face(i, j).net.blocks) if (b.arena) all.push({ seed, q: b.arena, pts: b.pts, land, cutter });
  }
  return all;
}
export const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

export type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the site reaches, with its place in the frame of the site. */
export function things({ q, cutter }: Found): Placed[] {
  const out: Placed[] = [];
  const done = new Set<string>();
  for (let a = -HALF - 4; a <= HALF + 4; a += 10) {
    for (let b = -10; b <= DEEP + 4; b += 10) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        if (Math.abs(u) < HALF && v > -8 && v < DEEP) out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

export const DT = 1 / 30;

export class Visit {
  readonly game: Game;
  readonly said: { e: MatchEvent; n: number }[] = [];
  readonly q: Site;
  t = 0;

  constructor(readonly f: Found, readonly r = 1, public a = 0, public b = 20, relaxed = false, shared = false) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', ...(shared ? { joined: { taken: [], time: 0, season: 'summer' as const, christmas: false } } : {}), hooks: { ...NO_HOOKS, match: (e, _x, _z, n) => void this.said.push({ e, n }) } });
    this.game.range = 150;
    this.game.prepare();
  }

  /** The hole stays where it is put. */
  step(): void {
    const { game } = this;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    [game.hole.x, game.hole.z] = siteOf(this.q, this.a, this.b);
    game.hole.vx = game.hole.vz = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  wait(seconds: number, each: () => void = () => undefined): void {
    for (const end = this.t + seconds; this.t < end; ) {
      this.step();
      each();
    }
  }

  get news(): MatchEvent[] {
    return this.said.map((s) => s.e).filter((e) => e !== 'goal');
  }

  find(key: ArchKey, { a, b }: Pick<Spot, 'a' | 'b'>): Obj | undefined {
    const [x, z] = siteOf(this.q, a, b);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1) ?? undefined;
  }

  take(key: ArchKey, s: Pick<Spot, 'a' | 'b'>): void {
    const o = this.find(key, s);
    expect(o, `${key} at ${s.a},${s.b}`).toBeDefined();
    this.game.world.destroy(o!);
  }

  local(o: Obj): [number, number] {
    const [a, b] = localOf(this.q, o.x, o.z);
    return [a, b - MID];
  }
}
