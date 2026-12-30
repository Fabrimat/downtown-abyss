/** Closing the Department: what each of its places is worth to it, in any order, and the question at the end. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import type { ArchKey } from '../src/sim/archetypes';
import { SCARCE_BUDGET } from '../src/sim/airlift';
import { BUILDINGS, FURY, STAND, parseClosed, type DepartmentEvent } from '../src/sim/department';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { ModeId } from '../src/sim/modes';
import { BRANCHES, KEYS, PARTS, type Branch, type Office } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { siteOf } from '../src/sim/plan/site';
import { massFor } from './places';

const SEED = 3;
const DT = 1 / 30;

const places = new Map<Branch | null, Office>();
{
  const plan = new Plan(SEED);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of plan.face(i, j).net.blocks) if (b.office) places.set(b.office.branch, b.office);
}

class Visit {
  readonly game: Game;
  readonly said: { e: DepartmentEvent; points: number; branch: Branch | null }[] = [];
  asked = 0;
  over = 0;
  /** Where the hole is kept. */
  x = 0;
  z = 0;

  constructor(
    readonly mode: ModeId = 'hungry',
    at: Branch | null = null,
    from?: Frozen,
    shared = false,
  ) {
    this.go(at);
    this.game = new Game({
      seed: SEED,
      x: this.x,
      z: this.z,
      mass: massFor(2),
      mode,
      from,
      ...(shared ? { joined: { taken: [], time: 0, season: 'summer' as const, christmas: false } } : {}),
      hooks: { ...NO_HOOKS, department: (e, _x, _z, points, branch) => void this.said.push({ e, points, branch }), verdict: () => void this.asked++, over: () => void this.over++ },
    });
    this.game.range = 120;
    this.game.prepare();
  }

  /** Beside a place, in front of its gate. */
  go(at: Branch | null): void {
    [this.x, this.z] = siteOf(places.get(at)!, 0, -6);
  }

  wait(seconds: number, calm = true): void {
    const { game } = this;
    for (let t = 0; t < seconds; t += DT) {
      game.mass = massFor(2);
      game.hunger = 90;
      if (calm) game.attention = Math.min(game.attention, 1);
      Object.assign(game.hole, { x: this.x, z: this.z, vx: 0, vz: 0 });
      game.update(DT, 0, 0);
      if (game.choice) game.choose(game.choice[0]!);
    }
  }

  /** Takes a building away, as a hole would that is large enough. */
  take(q: Office, key: ArchKey, a: number, b: number): void {
    const [x, z] = siteOf(q, a, b);
    const o = this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1);
    expect(o, `${key} at ${a},${b}`).toBeTruthy();
    this.game.world.destroy(o!);
  }

  office(b: Branch): void {
    this.go(b);
    this.wait(1);
    this.take(places.get(b)!, KEYS[b], ...PARTS.branch);
    this.wait(0.5);
  }

  building(k: number): void {
    const [key, a, b] = PARTS.bureau[k]!;
    this.take(places.get(null)!, key, a, b);
  }

  heard(e: DepartmentEvent): number {
    return this.said.filter((s) => s.e === e).length;
  }

  again(): Visit {
    const v = new Visit(this.mode, null, JSON.parse(JSON.stringify(this.game.freeze(WORLD))) as Frozen);
    [v.x, v.z] = [this.x, this.z];
    return v;
  }
}

/** Parts of the game that are nobody else's business. */
interface Inside {
  crews: { few: boolean; air: { late: boolean; scarce: boolean; dissolved: boolean; siege: { phase: string; t: number; bites: number; need: number }; ration(): void } };
  services: { few: boolean };
}
const inside = (g: Game): Inside => g as unknown as Inside;

describe('the branch offices', { timeout: 240_000 }, () => {
  test('stand as long as nobody touches anything', () => {
    const v = new Visit();
    v.wait(5);
    expect(v.said).toEqual([]);
    expect(v.game.department.offices).toBe(0);
    expect(v.game.department.fury).toBe(0);
  });

  test('each of them takes something away from the Department, and is told once', () => {
    const v = new Visit();
    const state = (): boolean[] => {
      const { crews, services } = inside(v.game);
      return [crews.few && services.few, crews.air.late, crews.air.scarce, crews.air.dissolved];
    };
    expect(state()).toEqual([false, false, false, false]);
    v.office('heliport');
    expect(state()).toEqual([false, true, false, false]);
    v.office('foundry');
    expect(state()).toEqual([false, true, true, false]);
    v.office('motorpool');
    expect(state()).toEqual([true, true, true, false]);
    expect(v.said.map((s) => [s.e, s.branch])).toEqual([['branch', 'heliport'], ['branch', 'foundry'], ['branch', 'motorpool']]);
    for (const s of v.said) expect(s.points).toBeGreaterThan(0);

    // They stay gone in a run that is put away and taken up far from all of them.
    const w = v.again();
    w.go(null);
    w.wait(2);
    expect(w.said).toEqual([]);
    expect(w.game.department.offices).toBe(BRANCHES.length);
    expect(inside(w.game).crews.air).toMatchObject({ late: true, scarce: true });
    expect(inside(w.game).crews.few).toBe(true);
  });

  test('fewer mixers come without the motor pool, and no helicopter before the fourth stamp without the heliport', () => {
    const most = (v: Visit): [mixers: number, flown: boolean] => {
      let [n, flown] = [0, false];
      for (let t = 0; t < 45; t += 0.5) {
        v.game.attention = 3.6;
        v.wait(0.5, false);
        n = Math.max(n, v.game.crews.mixers);
        flown ||= v.game.crews.heli.active;
      }
      return [n, flown];
    };
    expect(most(new Visit())).toEqual([3, true]);
    const v = new Visit();
    v.office('heliport');
    v.office('motorpool');
    expect(most(v)).toEqual([2, false]);
  });

  test('the foundry that goes in the middle of an operation cuts it short', () => {
    const v = new Visit();
    v.go('foundry');
    v.wait(1);
    const { siege } = inside(v.game).crews.air;
    Object.assign(siege, { phase: 'on', t: 70, bites: 0, need: 5 });
    v.take(places.get('foundry')!, KEYS.foundry, ...PARTS.branch);
    v.wait(0.6);
    expect(siege.need).toBe(2);
    expect(siege.t).toBeLessThanOrEqual(SCARCE_BUDGET);
  });

  test('what is closed does not stand there again after a journey on which the city has forgotten it', () => {
    const v = new Visit();
    v.office('heliport');
    v.go(null);
    v.wait(1);
    v.building(0);
    v.wait(0.5);
    const frozen = JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Frozen;
    const empty = new Visit().game.freeze(WORLD).taken;
    const w = new Visit('hungry', null, { ...frozen, taken: empty });
    const there = (at: Branch | null, key: ArchKey, a: number, b: number): boolean => {
      w.go(at);
      w.wait(1);
      const [x, z] = siteOf(places.get(at)!, a, b);
      return w.game.world.chunkAt(x, z)!.objs.some((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1);
    };
    expect(there('heliport', KEYS.heliport, ...PARTS.branch)).toBe(false);
    expect(there('foundry', KEYS.foundry, ...PARTS.branch)).toBe(true);
    expect(PARTS.bureau.map(([key, a, b]) => there(null, key, a, b))).toEqual([false, true, true, true]);
    expect(w.said).toEqual([]);
  });

  test('without the foundry an operation that is under way gets short, and there is always a bite left to take', () => {
    for (const [bites, need, after] of [[0, 5, 2], [1, 5, 2], [3, 5, 4], [4, 5, 5]] as const) {
      const v = new Visit();
      const { air } = inside(v.game).crews;
      Object.assign(air.siege, { phase: 'on', t: 70, bites, need });
      air.ration();
      expect(air.siege.need, `${bites} of ${need}`).toBe(after);
      expect(air.siege.need).toBeGreaterThan(bites);
      expect(air.siege.t).toBe(SCARCE_BUDGET);
    }
  });
});

describe('the headquarters', { timeout: 240_000 }, () => {
  const fall = (v: Visit): void => {
    v.wait(1);
    for (let k = 0; k < BUILDINGS; k++) {
      v.building(k);
      v.wait(0.5);
    }
  };

  test('the first building brings the last stand, which ends if nothing else happens', () => {
    const v = new Visit();
    v.wait(1);
    v.building(0);
    v.wait(1, false);
    expect(v.said.map((s) => s.e)).toEqual(['part', 'stand']);
    expect(v.game.department.fury).toBe(FURY.cork);
    expect(v.game.attention).toBeGreaterThanOrEqual(FURY.cork);
    v.wait(STAND + 1);
    expect(v.game.department.fury).toBe(0);
    expect(v.heard('stand')).toBe(1);
  });

  test('is milder for those who have no hunger to fear, and without the foundry', () => {
    const relaxed = new Visit('sated');
    relaxed.wait(1);
    relaxed.building(2);
    relaxed.wait(1);
    expect(relaxed.game.department.fury).toBe(FURY.relaxed);
    // Also in a run with the first steps, where nobody comes otherwise.
    relaxed.game.gentle = true;
    relaxed.wait(0.5, false);
    expect(relaxed.game.attention).toBeGreaterThanOrEqual(FURY.relaxed);
    const v = new Visit();
    v.office('foundry');
    v.go(null);
    v.wait(1);
    v.building(1);
    v.wait(1);
    expect(v.game.department.fury).toBe(FURY.none);
  });

  test('once all four are gone nobody hunts the hole any more, and the question comes once', () => {
    const v = new Visit();
    fall(v);
    expect(v.heard('part')).toBe(BUILDINGS - 1);
    expect(v.heard('closed')).toBe(1);
    expect(v.game.department.closed).toBe(true);
    v.wait(12);
    expect(v.asked).toBe(1);
    expect(v.game.verdict).toBe(true);
    // The city holds its breath meanwhile.
    const { time } = v.game;
    v.wait(1);
    expect(v.game.time).toBe(time);

    v.game.settle(false);
    expect(v.game.verdict).toBe(false);
    v.game.attention = 5;
    v.wait(40, false);
    expect(v.game.time).toBeGreaterThan(time + 30);
    expect(v.game.attention).toBe(0);
    expect(v.game.crews.mixers).toBe(0);
    expect(v.game.crews.heli.active).toBe(false);
    expect([v.asked, v.over, v.game.completed]).toEqual([1, 0, false]);

    const w = v.again();
    w.wait(12);
    expect([w.asked, w.said.length]).toEqual([0, 0]);
    expect(w.game.department.closed).toBe(true);
  });

  test('the last stand goes on in a run that is put away, and is announced once', () => {
    const v = new Visit();
    v.wait(1);
    v.building(0);
    v.wait(10);
    const w = v.again();
    w.wait(1, false);
    expect(w.game.department.fury).toBe(FURY.cork);
    expect(w.game.department.stand).toBeGreaterThan(STAND - 15);
    w.building(1);
    w.wait(1);
    expect(w.heard('part')).toBe(1);
    expect(w.heard('stand')).toBe(0);
  });

  test('offices that outlive the headquarters still count, and large events come again', () => {
    const v = new Visit();
    fall(v);
    v.wait(12);
    v.game.settle(false);
    v.office('heliport');
    expect(v.said.at(-1)).toMatchObject({ e: 'branch', branch: 'heliport' });
    expect(v.game.department.offices).toBe(1);
    // Whether one begins is asked with whatever keeps it from beginning.
    const { occasions } = v.game;
    const heard: boolean[] = [];
    const update = occasions.update.bind(occasions);
    occasions.update = (dt, h, busy) => (heard.push(busy), update(dt, h, busy));
    v.wait(3);
    expect(heard.some((busy) => !busy)).toBe(true);
  });

  test('a cork that is already on its way no longer ends a run without hunger', () => {
    const v = new Visit('sated');
    v.wait(1);
    const { air } = v.game.crews;
    for (let t = 0; t < 120 && !(air.siege.phase === 'on' && air.lid.phase === 'aim'); t += 0.1) {
      v.game.attention = 5;
      v.wait(0.1, false);
    }
    expect(air.lid.phase).toBe('aim');
    air.siege.hits = air.siege.limit - 1;
    air.lid.t = Math.max(air.lid.t, 1.4);
    for (let k = 0; k < BUILDINGS; k++) v.building(k);
    for (let t = 0; t < 120 && !v.game.verdict && !v.game.over; t++) v.wait(1, false);
    expect([v.game.corked, v.asked]).toEqual([false, 1]);
  });

  test('whoever says that this was all has completed the run', () => {
    const v = new Visit();
    fall(v);
    v.wait(12);
    v.game.settle(true);
    expect([v.over, v.game.over, v.game.end]).toEqual([1, true, 'completed']);
    // A second answer changes nothing.
    v.game.settle(true);
    expect(v.over).toBe(1);
  });

  test('a run that was put away before the answer asks again', () => {
    const v = new Visit();
    fall(v);
    v.wait(12);
    expect(v.asked).toBe(1);
    const w = v.again();
    w.wait(12);
    expect(w.asked).toBe(1);
  });

  test('falls during Operation Cork as well: the cork comes down first, then the question', () => {
    const v = new Visit();
    v.wait(1);
    v.game.attention = 5;
    for (let t = 0; t < 40 && v.game.crews.air.siege.phase !== 'on'; t++) v.wait(1, false);
    expect(v.game.crews.air.siege.phase).toBe('on');
    fall(v);
    expect(v.game.department.closed).toBe(true);
    for (let t = 0; t < 120 && !v.game.verdict; t++) v.wait(1, false);
    expect(v.asked).toBe(1);
    expect(v.game.crews.air.siege.phase).toBe('none');
  });
});

test('in a shared city it is closed for all, the points go to whoever was there, and nobody is asked', { timeout: 240_000 }, () => {
  const v = new Visit('hungry', null, undefined, true);
  v.wait(1);
  // A friend takes the first ones, from the other side of the yard.
  const q = places.get(null)!;
  const [last] = PARTS.bureau.slice(-1);
  [v.x, v.z] = siteOf(q, last![1], last![2] - 80);
  for (let k = 0; k < BUILDINGS - 1; k++) v.building(k);
  v.wait(1);
  expect(v.said.filter((s) => s.e === 'part').map((s) => s.points)).toEqual(Array<number>(BUILDINGS - 1).fill(0));
  expect(v.game.department.fury).toBe(FURY.cork);
  [v.x, v.z] = siteOf(q, last![1], last![2] - 10);
  v.building(BUILDINGS - 1);
  v.wait(1);
  expect(v.said.at(-1)!.e).toBe('closed');
  expect(v.said.at(-1)!.points).toBeGreaterThan(0);
  v.wait(30, false);
  expect(v.asked).toBe(0);
  expect(v.over).toBe(0);
  expect(v.game.attention).toBe(0);
  expect(v.game.crews.wanted(v.game.attention)).toBe(0);
});

test('in a shared city nobody pays for what a friend has eaten before they came', { timeout: 240_000 }, () => {
  const v = new Visit('hungry', null, undefined, true);
  // Before the first look at it.
  for (let k = 0; k < 2; k++) v.building(k);
  v.wait(1);
  expect(v.game.department.buildings).toBe(2);
  expect(v.said).toEqual([]);
  expect(v.game.department.stand).toBe(0);
  // Now it falls before everybody's eyes.
  v.building(2);
  v.wait(1);
  expect(v.said.map((s) => s.e)).toEqual(['part', 'stand']);
});

test('runs from before have all four, and nonsense is not read', () => {
  const none = { gone: [], parts: 0, stand: 0, asked: false };
  expect(parseClosed(undefined)).toEqual(none);
  expect(parseClosed({ gone: ['foundry', 'foundry'], parts: 5, stand: 12.5, asked: true })).toEqual({ gone: ['foundry'], parts: 5, stand: 12.5, asked: true });
  for (const bad of [null, 3, {}, { ...none, gone: ['bakery'] }, { ...none, parts: 16 }, { ...none, stand: 1e9 }, { ...none, stand: undefined }, { ...none, asked: 1 }]) expect(parseClosed(bad), JSON.stringify(bad)).toBeNull();
});
