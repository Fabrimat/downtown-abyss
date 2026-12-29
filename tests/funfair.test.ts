/** The amusement park: a place that fits, a way in from the road, a free way for the wheel, and what happens there. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { WORLD } from '../src/save';
import type { Frozen } from '../src/sim/frozen';
import { WARNING, type FairEvent } from '../src/sim/funfair';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { CARS, COASTER, DEEP, FRAME, FUSE, HALF, RIM, ROUND, START, STOP, WAY, WHEEL, carAt, hill, localOf, posts, siteOf, track, type Fair } from '../src/sim/plan/funfair';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { inside } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import type { Obj } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '1,2,3,5,7,11').split(',').map(Number);
const N = 2;

interface Found {
  seed: number;
  q: Fair;
  pts: ArrayLike<number>;
  land: Land;
  cutter: Cutter;
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = -N - 1; i <= N; i++) for (let j = -N - 1; j <= N; j++) for (const b of plan.face(i, j).net.blocks) if (b.fair) all.push({ seed, q: b.fair, pts: b.pts, land, cutter });
}
const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the park reaches, with its place in the frame of the park. */
function things({ q, cutter }: Found): Placed[] {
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

describe('the plan of the amusement park', () => {
  test('there are some, and never two next to each other', () => {
    console.info(`${all.length} parks in ${SEEDS.length} cities, the nearest at ${SEEDS.map((s) => Math.min(...all.filter((f) => f.seed === s).map((f) => Math.hypot(f.q.x, f.q.z))).toFixed(0)).join(', ')} m`);
    expect(all.length).toBeGreaterThanOrEqual(SEEDS.length);
    for (const f of all) for (const g of all) if (f !== g && f.seed === g.seed) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), name(f)).toBeGreaterThan(300);
  });

  test('lies inside its block, on level ground', () => {
    for (const f of all) {
      for (let a = -HALF; a <= HALF; a += 4) {
        for (let b = 0; b <= DEEP; b += 4) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts as never, x, z), `${name(f)}: ${a},${b}`).toBe(true);
          expect(Math.abs(f.land.ground(x, z)), `${name(f)}: ${a},${b}`).toBeLessThan(0.05);
        }
      }
    }
  });

  test('has a way in from a road that is there, clear of crossings and stops, with a free lane', () => {
    for (const f of all) {
      const { q, cutter } = f;
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, WAY), name(f)).toBe(true);
      expect(cutter.drives(q.line).filter((d) => d.block === q.id && d.wide !== TRACK_WIDE).length, name(f)).toBe(1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(8);
      for (const it of things(f)) {
        if (it.arch.cat === 'people') continue;
        const r = Math.min(it.arch.w, it.arch.d) / 2;
        const way = Math.abs(it.a) < WAY / 2 + r && it.b > -q.verge && it.b < 9;
        const lane = Math.abs(it.b - 9) < 2.9 + r && Math.abs(it.a) < HALF - 5;
        expect(way || lane, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });

  test('is complete', () => {
    const wanted: Partial<Record<ArchKey, number>> = { ferriswheel: 1, wheelframe: 2, coaster: 1, coasterpost: posts.length, coastercar: CARS, carousel: 1, swingship: 1, droptower: 1, fairgate: 1, fusebox: 1, ticketbooth: 3, loosewheel: 0, wheelwreck: 0 };
    for (const f of all) {
      const list = things(f);
      for (const [key, n] of Object.entries(wanted)) expect(list.filter((it) => it.arch.key === key).length, `${name(f)}: ${key}`).toBe(n);
      expect(list.filter((it) => it.arch.key === 'fairstall').length, name(f)).toBeGreaterThan(3);
      expect(list.filter((it) => it.arch.cat === 'vehicles').length, name(f)).toBeGreaterThan(5);
    }
  });

  test('nothing but people stands in the way of the wheel, and nothing large where it comes down', () => {
    for (const f of all) {
      for (const it of things(f)) {
        if (['people', 'animals'].includes(it.arch.cat) || ['ferriswheel', 'wheelframe'].includes(it.arch.key)) continue;
        const r = Math.min(it.arch.w, it.arch.d) / 2;
        const at = `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`;
        expect(it.a > WHEEL[0] - 2 && it.a < STOP + 2 && Math.abs(it.b - WHEEL[1]) < 1.6 + r, at).toBe(false);
        if (Math.hypot(it.a - STOP, it.b - WHEEL[1] - RIM) < RIM) expect(it.arch.need, at).toBeLessThan(4);
      }
    }
  });

  test('the coaster is a closed way, and its train fits into the station', () => {
    let last = track(0, [0, 0, 0]);
    let n = 0;
    for (let k = 1; k <= 400; k++) {
      const p = track(k / 400, [0, 0, 0]);
      n += Math.hypot(p[0] - last[0], p[2] - last[2]);
      expect(Math.abs(p[1] - last[1])).toBeLessThan(0.4);
      last = p;
    }
    expect(n).toBeCloseTo(ROUND, 0);
    expect(hill(0)).toBe(hill(1));
    const [p, q] = [START, START - 1].map((u) => carAt(u, { a: 0, b: 0, y: 0, fa: 0, fb: 0, up: 0 }));
    expect(Math.hypot(p!.a - q!.a, p!.b - q!.b)).toBeLessThan(0.01);
  });
});

const DT = 1 / 30;

class Visit {
  readonly game: Game;
  readonly said: { e: FairEvent; t: number; points: number }[] = [];
  readonly q: Fair;
  t = 0;

  constructor(readonly f: Found, readonly r = 1, relaxed = false, public a = 8, public b = -12, from?: Frozen) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, fair: (e, _x, _z, points) => void this.said.push({ e, t: this.t, points }) } });
    this.game.range = 150;
    this.game.prepare();
  }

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

  wait(seconds: number, each?: () => void): void {
    for (const end = this.t + seconds; this.t < end; ) {
      this.step();
      each?.();
    }
  }

  until(e: FairEvent, seconds: number): boolean {
    for (const end = this.t + seconds; this.t < end && !this.heard(e); ) this.step();
    return this.heard(e);
  }

  heard(e: FairEvent): boolean {
    return this.said.some((s) => s.e === e);
  }

  at(e: FairEvent): number {
    return this.said.find((s) => s.e === e)!.t;
  }

  find(key: ArchKey, a: number, b: number): Obj | undefined {
    const [x, z] = siteOf(this.q, a, b);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1) ?? undefined;
  }

  take(key: ArchKey, a: number, b: number): void {
    const o = this.find(key, a, b);
    expect(o, `${key} at ${a},${b}`).toBeDefined();
    this.game.world.destroy(o!);
  }

  frame(): void {
    this.take('wheelframe', WHEEL[0], WHEEL[1] - FRAME);
  }

  strays(key: ArchKey): Obj[] {
    return [...this.game.world.strays].filter((o) => o.arch.key === key);
  }
}

const first = all.filter((f, k) => all.findIndex((g) => g.seed === f.seed) === k).slice(0, 2);

describe.each(first.map((f) => [name(f), f] as const))('the amusement park of %s', { timeout: 240_000 }, (_name, f) => {
  test('runs by itself, and nothing is said about it', () => {
    const v = new Visit(f, 0.6);
    let top = 0;
    v.wait(45, () => {
      for (const o of v.game.world.chunks.values()) for (const c of o.objs) if (c?.arch.key === 'coastercar') top = Math.max(top, c.y);
    });
    expect(v.said).toEqual([]);
    expect(v.game.funfair.phase).toBe('turning');
    expect(top).toBeGreaterThan(9);
  });

  test('the rides stop without the fuse box, and only once', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('fusebox', ...FUSE);
    v.wait(12);
    expect(v.said.map((s) => s.e)).toEqual(['power']);
    expect(v.game.funfair.power).toBe(0);
    const { wheel, table } = v.game.funfair;
    v.wait(2);
    expect([v.game.funfair.wheel, v.game.funfair.table]).toEqual([wheel, table]);
  });

  test('the train leaves the rails where a post is missing', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('coasterpost', posts[0]!.a, posts[0]!.b);
    v.wait(0.5);
    expect(v.said.map((s) => s.e)).toEqual(['wobble']);
    expect(v.until('derail', 50)).toBe(true);
    v.wait(12);
    expect(v.said.filter((s) => s.e === 'derail').length).toBe(1);
    expect(v.said.find((s) => s.e === 'derail')!.points).toBeGreaterThan(0);
    // None of them hangs in the air.
    const { world } = v.game;
    for (const c of world.chunks.values()) for (const o of c.objs) expect(o?.arch.key).not.toBe('coastercar');
    for (const o of v.strays('coastercar')) expect(o.y).toBeLessThan(12);
  });

  test('the wheel warns, rolls to the end of the avenue and lies down there', () => {
    const v = new Visit(f);
    v.wait(1);
    v.frame();
    expect(v.until('loose', WARNING + 2)).toBe(true);
    expect(v.at('loose') - v.at('creak')).toBeCloseTo(WARNING, 0);
    let most = 0;
    let last = localOf(v.q, v.game.funfair.rim!.x, v.game.funfair.rim!.z)[0];
    for (let t = 0; t < 40 && !v.heard('flat'); t += DT) {
      v.step();
      const { rim, phase } = v.game.funfair;
      if (phase !== 'roll' || !rim) continue;
      const [a, b] = localOf(v.q, rim.x, rim.z);
      expect(b).toBeCloseTo(WHEEL[1], 3);
      most = Math.max(most, Math.abs(a - last));
      last = a;
    }
    expect(v.heard('flat')).toBe(true);
    expect(last).toBeCloseTo(STOP, 0);
    // It does not jump.
    expect(most).toBeLessThan(0.4);
    const flat = v.strays('wheelwreck');
    expect(flat.length).toBe(1);
    expect(v.strays('loosewheel').length).toBe(0);
    v.wait(5);
    expect(v.said.map((s) => s.e)).toEqual(['creak', 'loose', 'flat']);
  });

  test('a relaxed run has more time', () => {
    const v = new Visit(f, 1, true);
    v.wait(1);
    v.frame();
    expect(v.until('loose', 20)).toBe(true);
    expect(v.at('loose') - v.at('creak')).toBeGreaterThan(WARNING + 3);
  });

  test('a large hole catches the wheel while it rolls, once', () => {
    const v = new Visit(f, 9, false, STOP - 20, WHEEL[1]);
    v.wait(0.2);
    if (v.game.funfair.phase === 'turning') v.game.funfair.release();
    expect(v.until('caught', 40)).toBe(true);
    v.wait(4);
    expect(v.said.filter((s) => s.e === 'caught').length).toBe(1);
    expect(v.heard('flat')).toBe(false);
    expect(v.strays('wheelwreck').length).toBe(0);
  });

  test('a small hole in its way is rolled over, and nothing breaks', () => {
    const v = new Visit(f, 2, false, 0, WHEEL[1]);
    v.wait(1);
    v.game.funfair.release();
    expect(v.until('flat', 50)).toBe(true);
    expect(v.heard('caught')).toBe(false);
  });

  test('a giant hole takes everything at once without a word too many', () => {
    const v = new Visit(f, 24, false, -20, 38);
    v.wait(25);
    for (const e of ['power', 'derail', 'loose', 'caught', 'flat'] as const) expect(v.said.filter((s) => s.e === e).length, e).toBeLessThan(2);
    expect(v.find('ferriswheel', ...WHEEL)).toBeUndefined();
  });

  test('a wheel that nobody sees any more is not caught', () => {
    const v = new Visit(f);
    v.wait(1);
    v.frame();
    expect(v.until('loose', 10)).toBe(true);
    // Far enough for it to be tidied away, and close enough for the park to go on.
    v.b = -330;
    v.wait(5);
    v.b = -12;
    v.wait(4);
    expect(v.said.map((s) => s.e)).toEqual(['creak', 'loose']);
    expect(v.strays('loosewheel')).toEqual([]);
  });

  test('without its rails the train comes down, on its way and in the station', () => {
    for (const wait of [1, 14]) {
      const v = new Visit(f);
      v.wait(wait);
      v.take('coaster', ...COASTER);
      v.wait(8);
      for (const c of v.game.world.chunks.values()) for (const o of c.objs) expect(o?.arch.key).not.toBe('coastercar');
      for (const o of v.strays('coastercar')) expect(o.y).toBeLessThan(1.5);
      expect(v.heard('derail')).toBe(false);
    }
  });

  test('a run that was put away while the train left the rails is not paid again', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('coasterpost', posts[0]!.a, posts[0]!.b);
    expect(v.until('derail', 50)).toBe(true);
    const next = new Visit(f, 1, false, v.a, v.b, JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Frozen);
    next.wait(40);
    expect(next.said).toEqual([]);
  });

  test('a car that was eaten in the station does not count as one that left the rails', () => {
    const v = new Visit(f);
    v.wait(1);
    const car = [...v.game.world.chunks.values()].flatMap((c) => c.objs).find((o) => o?.arch.key === 'coastercar');
    v.game.world.destroy(car!);
    const next = new Visit(f, 1, false, v.a, v.b, JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Frozen);
    next.wait(1);
    next.take('coasterpost', posts[0]!.a, posts[0]!.b);
    expect(next.until('derail', 50)).toBe(true);
    expect(next.said.find((s) => s.e === 'derail')!.points).toBeGreaterThan(0);
  });

  test('a run that is put away goes on where the park was', () => {
    const again = (v: Visit): Visit => new Visit(f, 1, false, v.a, v.b, JSON.parse(JSON.stringify(v.game.freeze(WORLD))) as Frozen);
    const v = new Visit(f);
    v.wait(1);
    v.take('fusebox', ...FUSE);
    v.wait(1);
    const one = again(v);
    one.wait(8);
    expect(one.said).toEqual([]);
    expect(one.game.funfair.power).toBe(0);
    v.frame();
    v.wait(1);
    const two = again(v);
    expect(two.until('loose', WARNING + 3)).toBe(true);
    // Put away while it rolls: there is no wheel afterwards, or one that can be taken, and it is not told again.
    two.wait(2);
    const three = again(two);
    three.wait(5);
    expect(three.said).toEqual([]);
    expect(three.find('ferriswheel', ...WHEEL)).toBeUndefined();
  });

  test('the end of it waits for nobody who has gone away', () => {
    const v = new Visit(f);
    v.wait(1);
    v.frame();
    expect(v.until('loose', 10)).toBe(true);
    v.b = -700;
    v.wait(3);
    expect(v.game.funfair.phase === 'done' || v.game.world.fair?.id !== v.q.id).toBe(true);
    v.b = -12;
    v.wait(4);
    expect(v.find('ferriswheel', ...WHEEL)).toBeUndefined();
    expect(v.said.filter((s) => s.e === 'loose').length).toBe(1);
  });
});
