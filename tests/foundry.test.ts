/** Going into the cork foundry from the city: how one gets in and out, what may not happen to the building, and what is kept. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import type { Difficulty } from '../src/sim/difficulty';
import { parseFrozen, type Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { parseRooms } from '../src/sim/inside/insides';
import { FOUNDRY } from '../src/sim/inside/layout';
import { INSIDE, THINGS } from '../src/sim/inside/numbers';
import { Room, type KeptRoom } from '../src/sim/inside/room';
import { BRANCHES, KEYS, PARTS, type Branch, type Office } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { RealPlan } from '../src/sim/plan/real';
import { siteOf } from '../src/sim/plan/site';
import type { Obj } from '../src/sim/world';
import { everything, messina, parts } from './cities';
import { massFor } from './places';

const SEED = 3;
const DT = 1 / 30;
const things = FOUNDRY.floors[0]!.things;
const vault = FOUNDRY.floors[0]!.vault!;

const places = new Map<Branch | null, Office>();
{
  const plan = new Plan(SEED);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of plan.face(i, j).net.blocks) if (b.office) places.set(b.office.branch, b.office);
}
const foundry = places.get('foundry')!;
const [X, Z] = siteOf(foundry, ...PARTS.branch);

interface Private {
  crushed(o: Obj): void;
}

class Visit {
  readonly game: Game;
  readonly said: [string, number, number][] = [];
  x = X;
  z = Z;

  constructor(
    private readonly r = 7,
    from?: Frozen,
    difficulty?: Difficulty,
    plan?: RealPlan,
    at?: [number, number],
  ) {
    if (at) [this.x, this.z] = at;
    this.game = new Game({
      seed: SEED,
      plan,
      difficulty,
      x: this.x,
      z: this.z,
      mass: massFor(r),
      from,
      hooks: { ...NO_HOOKS, inside: (e, thing, points) => void this.said.push([e, thing, points]) },
    });
    this.game.range = 120;
    this.game.prepare();
  }

  /** Keeps the hole where it is wanted. Inside nothing of the city is touched. */
  wait(seconds: number): void {
    const { game } = this;
    for (let k = 0; k < Math.round(seconds / DT); k++) {
      if (!game.insides.room) {
        game.mass = massFor(this.r);
        game.hunger = 90;
        game.attention = Math.min(game.attention, 1);
        Object.assign(game.hole, { x: this.x, z: this.z, vx: 0, vz: 0 });
      }
      game.update(DT, 0, 0);
      if (game.choice) game.choose(game.choice[0]!);
    }
  }

  go(x: number, z = Z): void {
    [this.x, this.z] = [x, z];
  }

  enter(): void {
    this.wait(INSIDE.enter + 0.05);
    expect(this.game.insides.room).not.toBeNull();
  }

  eat(i: number): void {
    const { insides } = this.game;
    for (let k = 0; k < 600 && !insides.room!.gone[i]; k++) {
      Object.assign(insides.me!, { x: things[i]!.x, z: things[i]!.z, vx: 0, vz: 0 });
      this.game.update(DT, 0, 0);
    }
    expect(insides.room!.gone[i]).toBe(1);
  }

  weaken(): void {
    const inVault = (i: number): boolean => Math.abs(things[i]!.x) < vault.x1 && things[i]!.z < vault.z1;
    const { insides } = this.game;
    for (let i = 0; i < things.length && !insides.room!.open; i++) if (!inVault(i) && !insides.room!.gone[i]) this.eat(i);
    this.eat(things.findIndex((t) => t.kind === 'boss'));
  }

  /** Out through the door. */
  leave(): void {
    const { game } = this;
    const me = game.insides.me!;
    Object.assign(me, { x: 0, z: FOUNDRY.floors[0]!.door!.z - me.r - 0.3, vx: 0, vz: 0 });
    for (let k = 0; k < 60 && game.insides.room; k++) game.update(DT, 0, 1);
    expect(game.insides.room).toBeNull();
  }

  building(): Obj | undefined {
    return this.game.world.chunkAt(X, Z)?.objs.find((o) => o?.arch === ARCH[KEYS.foundry] && Math.hypot(o.x - X, o.z - Z) < 0.1) ?? undefined;
  }

  freeze(): Frozen {
    return parseFrozen(JSON.parse(JSON.stringify(this.game.freeze(WORLD))), WORLD)!;
  }

  heard(e: string): number {
    return this.said.filter((s) => s[0] === e).length;
  }
}

describe('the building cannot just be eaten', { timeout: 120_000 }, () => {
  test('neither by a hole of twenty metres, nor a gulp, nor what is thrown or dropped', () => {
    const v = new Visit(20);
    v.wait(0.5);
    v.game.gulp();
    v.wait(2);
    const o = v.building()!;
    expect(o).toBeDefined();
    expect(v.game.claim(o, 1, 0)).toBe(false);
    (v.game as unknown as Private).crushed(o);
    v.wait(0.2);
    expect(v.building()).toBe(o);
  });
});

describe('going in and out', { timeout: 120_000 }, () => {
  test('takes three seconds under it, and the ring runs back', () => {
    const v = new Visit();
    v.wait(2.9);
    expect(v.game.insides.room).toBeNull();
    expect(v.game.insides.ring).toMatchObject({ kind: 'enter', x: X, z: Z });
    expect(v.game.insides.ring!.t).toBeGreaterThan(0.9);
    const full = v.game.insides.ring!.t;
    v.go(X + 60);
    v.wait(0.2);
    // Three times as fast as it fills.
    expect(v.game.insides.ring!.t).toBeCloseTo(full - (3 * 0.2) / INSIDE.enter, 5);
    v.wait(0.3);
    expect(v.game.insides.ring).toBeNull();
    v.go(X);
    v.wait(0.3);
    expect(v.game.insides.room).toBeNull();
    v.enter();
    expect(v.said.filter((s) => s[0] !== 'alarm')).toEqual([['enter', -1, 0]]);
  });

  test('an empty ring after half a second away, also when it was nearly full', () => {
    const v = new Visit();
    v.wait(2.9);
    v.go(X + 60);
    v.wait(0.5);
    expect(v.game.insides.ring).toBeNull();
  });

  test('not while the hole is stunned', () => {
    const v = new Visit();
    v.wait(0.2);
    v.game.stun = 100;
    v.wait(4);
    expect(v.game.insides.room).toBeNull();
  });

  test('the hole in there starts the same, however large the one outside', () => {
    for (const r of [7, 20]) {
      const v = new Visit(r);
      v.enter();
      expect(v.game.insides.me!.r).toBe(INSIDE.r);
      const before = v.game.hole.r;
      v.leave();
      expect(v.game.hole.r).toBe(before);
    }
  });

  test('the city stands still meanwhile', () => {
    const v = new Visit();
    v.enter();
    const { game } = v;
    const look = (): unknown => ({
      time: game.time,
      hunger: game.hunger,
      attention: game.attention,
      hole: { ...game.hole },
      cars: game.traffic.cars.filter((c) => c.active).map((c) => [c.obj.x, c.obj.z]),
    });
    const before = look();
    game.gulp();
    expect(game.gulpTime).toBe(0);
    const score = game.score;
    v.eat(things.findIndex((t) => t.kind === 'desk'));
    for (let k = 0; k < 90; k++) game.update(DT, 1, 0);
    expect(look()).toEqual(before);
    expect(game.score).toBeGreaterThan(score);
    expect(v.said.filter((s) => s[0] === 'eaten' || s[0] === 'person').reduce((n, s) => n + s[2], 0)).toBe(game.score - score);
    v.leave();
    expect(look()).toEqual(before);
    expect(v.said.at(-1)).toEqual(['leave', -1, 0]);
  });

  test('once out, one has to come out from under it first', () => {
    const v = new Visit();
    v.enter();
    v.eat(0);
    v.leave();
    v.wait(5);
    expect(v.game.insides.room).toBeNull();
    expect(v.game.insides.ring).toBeNull();
    v.go(X + 60);
    v.wait(0.5);
    v.go(X);
    v.enter();
    expect(v.game.insides.room!.gone[0]).toBe(1);
    v.leave();
  });

  test('hits dent the hole in the city, a tenth at the most', () => {
    const v = new Visit();
    v.enter();
    v.game.insides.me!.hurt = 1;
    expect(v.game.freeze(WORLD).dent).toBeCloseTo(INSIDE.hurt);
    v.game.insides.me!.hurt = 100;
    expect(v.freeze().dent).toBe(INSIDE.dent);
    v.leave();
    expect(v.game.freeze(WORLD).dent).toBe(INSIDE.dent);
  });
});

describe('a weakened foundry', { timeout: 240_000 }, () => {
  test('falls after ten seconds under it, and the Department notices', () => {
    const v = new Visit();
    const take = (b: Branch): void => {
      // The other two, as a hole takes them that is large enough. It waits beside them, in front of the gate.
      const [x, z] = siteOf(places.get(b)!, ...PARTS.branch);
      v.go(...siteOf(places.get(b)!, 0, -6));
      v.wait(1);
      v.game.world.destroy(v.game.world.chunkAt(x, z)!.objs.find((o) => o?.arch.key === KEYS[b])!);
      v.wait(0.5);
    };
    for (const b of BRANCHES) if (b !== 'foundry') take(b);
    expect(v.game.department.locked).toBe(true);
    v.go(X);
    v.wait(1);
    v.enter();
    v.weaken();
    expect(v.heard('weak')).toBe(1);
    expect(v.said.find((s) => s[0] === 'eaten' && things[s[1]]!.kind === 'boss')![2]).toBeGreaterThanOrEqual(INSIDE.boss * 0.85);
    v.leave();
    // No need to come out from under it.
    v.wait(9.9);
    expect(v.game.insides.ring).toMatchObject({ kind: 'fall' });
    expect(v.building()).toBeDefined();
    expect(v.heard('fall')).toBe(0);
    v.wait(1);
    expect(v.heard('fall')).toBe(1);
    expect(v.building()).toBeUndefined();
    expect(v.game.department.without('foundry')).toBe(true);
    expect(v.game.department.locked).toBe(false);
    expect(v.game.insides.room).toBeNull();
  });
});

describe('keeping it', { timeout: 120_000 }, () => {
  const desk = things.findIndex((t) => t.kind === 'desk');

  test('a run put away inside comes back outside, with the same things gone', () => {
    const v = new Visit();
    v.enter();
    v.eat(desk);
    const gone = Array.from(v.game.insides.room!.gone);
    const share = v.game.insides.room!.share;
    const kept = v.freeze();
    expect(kept.insides).toHaveLength(1);
    expect([kept.x, kept.z]).toEqual([v.game.hole.x, v.game.hole.z]);
    const w = new Visit(7, kept);
    expect(w.game.insides.room).toBeNull();
    expect(w.game.insides.share(foundry.id)).toBe(share);
    const all = things.reduce((n, t) => n + THINGS[t.kind].w, 0);
    expect(share).toBeGreaterThanOrEqual(THINGS.desk.w / all);
    expect(w.game.insides.weak(foundry.id)).toBe(false);
    w.enter();
    expect(Array.from(w.game.insides.room!.gone)).toEqual(gone);
  });

  test('a run from before has nothing gone inside, and nonsense is left out', () => {
    const v = new Visit();
    const old = JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Record<string, unknown>;
    expect(old['insides']).toBeUndefined();
    expect(new Visit(7, parseFrozen(old, WORLD)!).game.insides.share(foundry.id)).toBe(0);
    for (const insides of ['nonsense', 7, [null, 1, { at: 'x' }], {}]) {
      const read = parseFrozen({ ...old, insides }, WORLD);
      expect(read).not.toBeNull();
      expect(read!.insides).toBeUndefined();
    }
  });

  /** A record of the hall as it is now with these things gone. */
  const record = (at: number, gone: readonly number[], weak = false): KeptRoom => {
    const room = new Room(FOUNDRY, at);
    for (const i of gone) room.gone[i] = 1;
    return { ...room.freeze(), weak };
  };
  const boss = things.findIndex((t) => t.kind === 'boss');
  const most = things.map((_, i) => i).filter((i) => i !== boss && i % 4 !== 0);

  test('only a limited number of buildings is remembered in full', () => {
    const many = Array.from({ length: 25 }, (_, at) => record(at, [0]));
    expect(parseRooms(many).map((r) => r.at)).toEqual(many.slice(-INSIDE.remembered).map((r) => r.at));
  });

  test('a room record that cannot be true is left out, and the building stands', () => {
    const good = record(foundry.id, [0]);
    const bad = [
      { ...good, gone: '', weak: true },
      { ...good, gone: good.gone.slice(2) },
      { ...good, gone: `${good.gone}00` },
      // A bit beyond the last thing, and the boss with next to nothing else gone.
      { ...good, gone: `${good.gone.slice(0, -2)}f0` },
      record(foundry.id, [boss], true),
    ];
    for (const k of bad) expect(parseRooms([k]), k.gone.slice(-8)).toEqual([]);
    // The flag alone says nothing where the bits are there to say it.
    expect(parseRooms([{ ...good, weak: true }])).toEqual([good]);
    expect(parseRooms([record(3, [...most, boss])])).toEqual([record(3, [...most, boss], true)]);
    expect(parseRooms([{ at: 3, v: 1, gone: 'ff', weak: true }])).toEqual([{ at: 3, v: 0, gone: '', weak: true }]);
    expect(parseRooms([{ at: 3, v: 1, gone: 'ff', weak: false }])).toEqual([]);
  });

  test('a weakened building is not forgotten, however many come after it', () => {
    const v = new Visit();
    const { insides } = v.game;
    const others = Array.from({ length: 25 }, (_, k) => record(foundry.id + 1 + k, [0]));
    insides.thaw([record(foundry.id, [...most, boss], true), ...others]);
    expect(insides.weak(foundry.id)).toBe(true);
    const kept = parseRooms(JSON.parse(JSON.stringify(insides.freeze())));
    expect(kept.filter((k) => k.v === FOUNDRY.layout)).toHaveLength(INSIDE.remembered);
    insides.thaw(kept);
    expect(insides.weak(foundry.id)).toBe(true);
    expect(parseRooms(insides.freeze())).toEqual(kept);
  });

  test('the last scraps count as eaten, with their points', () => {
    const v = new Visit();
    const all = things.reduce((n, t) => n + THINGS[t.kind].w, 0);
    const taken: number[] = [];
    let weight = 0;
    // Just short of the end, the office and all.
    for (const i of [...things.keys()].filter((i) => i !== boss).reverse()) {
      if (weight + THINGS[things[i]!.kind].w > all * INSIDE.all - THINGS.boss.w) continue;
      taken.push(i);
      weight += THINGS[things[i]!.kind].w;
    }
    v.game.insides.thaw([record(foundry.id, [...taken, boss])]);
    // Weakened already, it would fall: so it is taken for not yet weakened.
    (v.game.insides as unknown as { weakened: Set<number> }).weakened.clear();
    v.enter();
    const { room, me } = v.game.insides;
    const score = v.game.score;
    for (let k = 0; k < 600 && room!.share < 1; k++) {
      const i = room!.gone.findIndex((g) => !g);
      Object.assign(me!, { x: room!.xs[i]!, z: room!.zs[i]!, vx: 0, vz: 0 });
      v.game.update(DT, 0, 0);
    }
    expect(room!.share).toBe(1);
    expect(v.heard('all')).toBe(1);
    expect(room!.gone.every((g) => g === 1)).toBe(true);
    expect(v.said.filter((s) => s[0] === 'eaten' || s[0] === 'person' || s[0] === 'all').reduce((n, s) => n + s[2], 0)).toBe(v.game.score - score);
  });
});

describe('where the old rules hold', { timeout: 240_000 }, () => {
  test('for the autoplayer', () => {
    const v = new Visit(20);
    new Autoplayer(v.game);
    expect(v.game.insides.allowed).toBe(false);
    v.wait(2);
    expect(v.building()).toBeUndefined();
  });

  test('in a real city', () => {
    const plan = new RealPlan(messina, 7, false, parts());
    plan.land();
    const q = everything(plan).net.blocks.find((b) => b.office?.branch === 'foundry')!.office!;
    const v = new Visit(7, undefined, undefined, plan, siteOf(q, ...PARTS.branch));
    v.wait(4);
    expect(v.game.insides.ring).toBeNull();
    expect(v.game.insides.room).toBeNull();
    expect(v.game.insides.holds({ arch: ARCH.corkworks, x: v.x, z: v.z } as Obj)).toBe(false);
  });
});
