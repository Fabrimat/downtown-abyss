/** What a small town is proud of: places that fit, never two of a kind close to each other, and a moment for each of them. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { LEISURE, SHORT, THREAD, type OddEvent } from '../src/sim/oddities';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { BALL, CLOCK, NEST, ODDS, ROUND, SECOND, SIZES, STONES, STONE_ROW, type Odd, type OddKey } from '../src/sim/plan/oddities';
import { Plan } from '../src/sim/plan/plan';
import { along, inside, lengthOf, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf } from '../src/sim/plan/site';
import { CH } from '../src/sim/terrain';
import type { Obj } from '../src/sim/world';
import { GLYPHS } from '../src/ui/lettering';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '1,2,3,5,7,11').split(',').map(Number);
/** Four tiles of four by four regions, the one around the beginning first. */
const [FROM, TO] = [-2, 5];
const tileOf = (v: number): number => Math.floor((v + 2) / 4);

interface Found {
  seed: number;
  tile: string;
  area: string | undefined;
  q: Odd;
  pts: Pts;
  land: Land;
  cutter: Cutter;
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = FROM; i <= TO; i++) {
    for (let j = FROM; j <= TO; j++) {
      const f = plan.face(i, j);
      for (const b of f.net.blocks) if (b.odd) all.push({ seed, tile: `${tileOf(i)},${tileOf(j)}`, area: f.area.get(b.id), q: b.odd, pts: b.pts, land, cutter });
    }
  }
}
const name = ({ seed, q }: Found): string => `${q.kind} of city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the place reaches, with its spot in the frame of the place. */
function things({ q, cutter }: Found): Placed[] {
  const { half, deep } = SIZES[q.kind];
  const out: Placed[] = [];
  const done = new Set<string>();
  for (let a = -half - 4; a <= half + 4; a += 8) {
    for (let b = -10; b <= deep + 4; b += 8) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        if (Math.abs(u) < half && v > -8 && v < deep) out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

describe('the plan', () => {
  test('has two or three of them where a run begins, and one of each kind at most', () => {
    const near = SEEDS.map((seed) => all.filter((f) => f.seed === seed && f.tile === '0,0'));
    console.info(`around the beginning: ${near.map((l, k) => `city ${SEEDS[k]} ${l.map((f) => `${f.q.kind} at ${Math.hypot(f.q.x, f.q.z).toFixed(0)} m`).join(', ') || 'nothing'}`).join(' | ')}`);
    console.info(`in ${SEEDS.length * 4} tiles: ${ODDS.map((k) => `${all.filter((f) => f.q.kind === k).length} ${k}`).join(', ')}`);
    for (const kind of ODDS) expect(all.filter((f) => f.q.kind === kind).length, kind).toBeGreaterThan(SEEDS.length);
    near.forEach((l, k) => expect(l.length, `city ${SEEDS[k]}`).toBeGreaterThanOrEqual(2));
    const seen = new Set<string>();
    for (const f of all) {
      const key = `${f.seed} ${f.tile} ${f.q.kind}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      expect(f.q.first, name(f)).toBe(f.tile === '0,0');
    }
  });

  test('puts them inside their block, on level ground', () => {
    for (const f of all) {
      const { half, deep } = SIZES[f.q.kind];
      for (let a = -half; a <= half; a += 3) {
        for (let b = 0; b <= deep; b += 3) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts, x, z), `${name(f)}: ${a},${b}`).toBe(true);
          expect(Math.abs(f.land.ground(x, z)), `${name(f)}: ${a},${b}`).toBeLessThan(0.05);
        }
      }
    }
  });

  test('gives each a road, and a car park where there is one its way in', () => {
    for (const f of all) {
      const { q, cutter } = f;
      const { way } = SIZES[q.kind];
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, way), name(f)).toBe(true);
      // A farm on the rest of the block has a track of its own.
      expect(cutter.drives(q.line).filter((d) => d.block === q.id && Math.abs(d.s - q.s) < SIZES[q.kind].half).length, name(f)).toBe(q.kind === 'domino' ? 0 : 1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(6);
      if (q.kind === 'domino') continue;
      for (const it of things(f)) {
        if (it.arch.cat === 'people') continue;
        const r = Math.min(it.arch.w, it.arch.d) / 2;
        expect(Math.abs(it.a) < way / 2 + r && it.b > -q.verge && it.b < 6, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });

  test('and all that belongs to it, with somebody who looks', () => {
    const wanted: Record<OddKey, Partial<Record<ArchKey, number>>> = {
      wool: { woolball: 1, woolroof: 1, prideboard: 1, marketstall: 1, yarn: 0 },
      cuckoo: { cuckoohouse: 1, prideboard: 1, marketstall: 1, cuckoobird: 0 },
      domino: { domino: STONES, prideboard: 1, marketstall: 1 },
    };
    for (const f of all) {
      const list = things(f);
      for (const [key, n] of Object.entries(wanted[f.q.kind])) expect(list.filter((it) => it.arch.key === key).length, `${name(f)}: ${key}`).toBe(n);
      expect(list.filter((it) => it.arch.cat === 'people').length, name(f)).toBeGreaterThan(3);
      if (f.q.kind !== 'domino') continue;
      // Nothing stands between the stones, or they would not reach each other.
      for (const it of list) {
        if (it.arch.key === 'domino' || it.arch.cat === 'people') continue;
        for (const s of STONE_ROW) expect(Math.hypot(it.a - s.a, it.b - s.b), `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeGreaterThan(s.size);
      }
    }
  });
});

test('every stone reaches the next one', () => {
  for (const [k, s] of STONE_ROW.entries()) {
    const next = STONE_ROW[k + 1];
    if (!next) continue;
    const gap = Math.hypot(next.a - s.a, next.b - s.b);
    expect(gap, `stone ${k}`).toBeGreaterThan(0.25 * (s.size + next.size));
    expect(gap, `stone ${k}`).toBeLessThan(ARCH.domino.h * s.size * 0.75);
  }
});

const DT = 1 / 30;

class Visit {
  readonly game: Game;
  readonly said: { e: OddEvent; n: number }[] = [];
  readonly q: Odd;
  t = 0;

  constructor(readonly f: Found, readonly r: number, public a: number, public b: number, relaxed = false, from?: Frozen) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, odd: (e, _x, _z, n) => void this.said.push({ e, n }) } });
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

  wait(seconds: number): void {
    for (const end = this.t + seconds; this.t < end; ) this.step();
  }

  until(e: OddEvent, seconds: number): boolean {
    for (const end = this.t + seconds; this.t < end && !this.heard(e); ) this.step();
    return this.heard(e);
  }

  heard(e: OddEvent): boolean {
    return this.said.some((s) => s.e === e);
  }

  count(e: OddEvent): number {
    return this.said.filter((s) => s.e === e).length;
  }

  find(key: ArchKey, a: number, b: number): Obj | undefined {
    const [x, z] = siteOf(this.q, a, b);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1) ?? undefined;
  }

  strays(key: ArchKey): Obj[] {
    return this.game.world.strays.filter((o) => o.arch.key === key);
  }

  /** Brings the hole to a thing. */
  go(o: Obj): void {
    [this.a, this.b] = localOf(this.q, o.x, o.z);
  }

  again(): Visit {
    return new Visit(this.f, this.r, this.a, this.b, false, JSON.parse(JSON.stringify(this.game.freeze(WORLD))) as Frozen);
  }
}

const some = (kind: OddKey, n = 2): [string, Found][] => {
  const list = all.filter((f) => f.q.kind === kind);
  // The largest and the second largest, if there are both.
  return [...list.filter((f) => f.q.first), ...list.filter((f) => !f.q.first)].filter((_f, k, l) => k === 0 || k === l.length - 1).slice(0, n).map((f) => [name(f), f]);
};
const boast = (q: Odd): OddEvent => (q.first ? q.kind : `${q.kind}2`);

test('every ball of wool has a road to roll away on', { timeout: 240_000 }, () => {
  const roads: [string, number][] = [];
  for (const seed of SEEDS) {
    const { wool } = new Game({ seed, x: 0, z: 0, mass: 0, mode: 'hungry', hooks: { ...NO_HOOKS } }).oddities;
    const { route } = wool as unknown as { route(q: Odd, side: number): Pts };
    for (const f of all) if (f.seed === seed && f.q.kind === 'wool') roads.push([name(f), Math.max(...[1, -1].map((side) => lengthOf(route.call(wool, f.q, side))))]);
  }
  console.info(`the longer way: ${roads.map(([, long]) => Math.min(THREAD, long).toFixed(0)).join(', ')} m`);
  for (const [at, long] of roads) expect(long, at).toBeGreaterThan(SHORT);
});

describe.each(some('wool'))('the %s', { timeout: 240_000 }, (_name, f) => {
  test('lies there until somebody comes too close, and the town tells about it once', () => {
    const v = new Visit(f, 0.6, 0, 8);
    v.wait(12);
    expect(v.said.map((s) => s.e)).toEqual([boast(f.q)]);
    expect(v.find('woolball', ...BALL)?.sx).toBeCloseTo(f.q.first ? 1 : SECOND, 5);
    expect(v.strays('yarn')).toEqual([]);
  });

  test('rolls away, gets smaller, leaves its thread on the road and stops', () => {
    const v = new Visit(f, 0.8, BALL[0], BALL[1] + 8);
    expect(v.until('roll', 3)).toBe(true);
    const wool = v.game.oddities.wool;
    const ball = wool.ball!;
    expect(ball).not.toBeNull();
    let size = ball.sx;
    let [x, z, turn, fast] = [ball.x, ball.z, wool.roll, 0];
    for (let t = 0; t < 90 && !v.heard('rest'); t += DT) {
      v.step();
      if (wool.phase !== 'roll') break;
      expect(ball.sx).toBeLessThanOrEqual(size + 1e-9);
      size = ball.sx;
      const by = Math.hypot(ball.x - x, ball.z - z);
      // It turns as far as it has moved.
      if (by > 0.05) expect(wool.roll === turn, 'does not turn').toBe(false);
      // Nor does it jump, not even at the very beginning.
      fast = Math.max(fast, by / DT);
      [x, z, turn] = [ball.x, ball.z, wool.roll];
    }
    expect(v.heard('rest')).toBe(true);
    expect(fast).toBeLessThan(13);
    expect(size).toBeLessThan(0.3);
    const thread = v.strays('yarn');
    const { d } = ARCH.yarn;
    expect(thread.length).toBeGreaterThan(8);
    expect(thread.length).toBeLessThanOrEqual(Math.ceil(THREAD / d) + 1);
    // It lies on a road, except for the first few metres, and no piece is longer than it should be.
    for (const o of thread) expect(o.sz * d).toBeLessThan(d + 0.2);
    // Not onto the tracks, where a train would end it.
    const rails = v.game.world.cutter.plan.around(x - 5, z - 5, x + 5, z + 5).flatMap((face) => face.net.lines).filter((l) => l.kind === 'rail');
    for (const l of rails) for (let s = 0; s <= l.length; s += 2) expect(Math.hypot(along(l.pts, s)[0] - x, along(l.pts, s)[1] - z)).toBeGreaterThan(4);
    const { cutter } = v.game.world;
    for (const o of thread) if (localOf(f.q, o.x, o.z)[1] < -5 || Math.abs(localOf(f.q, o.x, o.z)[0]) > SIZES.wool.half) expect(cutter.ridden(o.x, o.z, 2), `thread at ${o.x.toFixed(0)},${o.z.toFixed(0)}`).toBe(true);
    expect(thread.filter((o) => cutter.ridden(o.x, o.z, 2)).length).toBeGreaterThan(thread.length / 2);
    expect(cutter.ridden(x, z, 1), 'where it rests').toBe(true);
  });

  test('counts as caught when a gulp pulls it in from far away', () => {
    const v = new Visit(f, 3, BALL[0], BALL[1] + 9);
    expect(v.until('roll', 3)).toBe(true);
    const { wool } = v.game.oddities;
    v.wait(1.5);
    const ball = wool.ball!;
    [v.a, v.b] = localOf(v.q, ball.x, ball.z);
    v.b += v.r + 5.5;
    [v.game.hole.x, v.game.hole.z] = siteOf(v.q, v.a, v.b);
    expect(v.game.claim(ball, 0, 0, null, 3)).toBe(true);
    v.step();
    expect(wool.phase).toBe('held');
    expect(v.heard('caught')).toBe(false);
    expect(v.game.oddities.guest).toBeNull();
    expect(v.until('caught', 6)).toBe(true);
    v.wait(2);
    expect(v.count('caught')).toBe(1);
    expect(wool.phase).toBe('done');
  });

  test('pays whoever follows the thread to its end', () => {
    const v = new Visit(f, 2, BALL[0], BALL[1] + 9);
    expect(v.until('roll', 3)).toBe(true);
    expect(v.until('rest', 90)).toBe(true);
    for (let k = 0; k < 60 && !v.heard('thread'); k++) {
      const next = v.strays('yarn')[0];
      if (!next) break;
      v.go(next);
      v.wait(0.7);
    }
    expect(v.count('thread')).toBe(1);
    expect(v.said.find((s) => s.e === 'thread')!.n).toBeGreaterThan(0);
  });

  test('can be caught on its way', () => {
    const v = new Visit(f, 4.5, BALL[0], BALL[1] + 11);
    expect(v.until('roll', 3)).toBe(true);
    const wool = v.game.oddities.wool;
    for (let t = 0; t < 12 && wool.ball && !v.heard('caught'); t += DT) {
      v.go(wool.ball);
      v.step();
    }
    expect(v.count('caught')).toBe(1);
    expect(v.heard('rest')).toBe(false);
    v.wait(3);
    expect(wool.phase).toBe('done');
    expect(v.game.oddities.guest).toBeNull();
  });

  test('takes its time in a relaxed run, and is not there twice when a run goes on', () => {
    const v = new Visit(f, 0.8, BALL[0], BALL[1] + 8, true);
    expect(v.until('roll', 3)).toBe(true);
    const { wool } = v.game.oddities;
    const speed = (g: Visit): number => {
      const b = g.game.oddities.wool.ball!;
      const [x, z] = [b.x, b.z];
      g.step();
      return Math.hypot(b.x - x, b.z - z) / DT;
    };
    let fast = 0;
    for (let t = 0; t < 4 && wool.phase === 'roll'; t += DT) fast = Math.max(fast, speed(v));
    const u = new Visit(f, 0.8, BALL[0], BALL[1] + 8);
    expect(u.until('roll', 3)).toBe(true);
    let faster = 0;
    for (let t = 0; t < 4 && u.game.oddities.wool.phase === 'roll'; t += DT) faster = Math.max(faster, speed(u));
    expect(fast).toBeLessThan(LEISURE * 1.05);
    expect(faster).toBeGreaterThan(LEISURE * 1.1);
    const w = v.again();
    w.wait(4);
    expect(w.find('woolball', ...BALL)).toBeUndefined();
    expect(w.heard('roll')).toBe(false);
  });
});

describe.each(some('cuckoo'))('the %s', { timeout: 240_000 }, (_name, f) => {
  test('calls now and then, and loses count when the hole is close', () => {
    const v = new Visit(f, 0.6, -9, 4);
    v.wait(16);
    expect(v.said.filter((s) => s.e !== 'call').map((s) => s.e)).toEqual([boast(f.q)]);
    expect(v.count('call')).toBeGreaterThan(0);
    expect(v.count('call')).toBeLessThan(3);
    expect(v.said.filter((s) => s.e === 'call').every((s) => s.n === 0)).toBe(true);
    v.a = CLOCK[0];
    v.b = CLOCK[1] - 8;
    expect(v.until('chime', 2)).toBe(true);
    v.wait(16);
    // Before that it did not count.
    const hours = v.said.filter((s) => s.e === 'call' && s.n > 0).map((s) => s.n);
    expect(hours).toEqual(hours.map((_, k) => k + 1));
    expect(Math.max(...hours)).toBe(25);
    // Those after twelve are shown in the letters of the game.
    for (const n of hours) for (const c of String(n)) expect(GLYPHS[c], c).toBeDefined();
  });

  test('its bird comes out of the door and goes in again', () => {
    const v = new Visit(f, 0.6, -9, 4);
    const { cuckoo } = v.game.oddities;
    let most = 0;
    for (let t = 0; t < 9; t += DT) {
      v.step();
      if (!cuckoo.bird) continue;
      const [a, b] = localOf(v.q, cuckoo.bird.x, cuckoo.bird.z);
      expect(a).toBeCloseTo(CLOCK[0], 1);
      expect(cuckoo.bird.y).toBeCloseTo(NEST[1], 1);
      most = Math.max(most, CLOCK[1] - b);
    }
    expect(most).toBeGreaterThan(3);
    expect(cuckoo.bird).toBeNull();
  });

  test('goes on calling on its way down, and is quiet afterwards', () => {
    const v = new Visit(f, 9, ...CLOCK);
    expect(v.until('swansong', 8)).toBe(true);
    v.wait(12);
    expect(v.count('swansong')).toBe(1);
    expect(v.count('call')).toBeGreaterThan(1);
    const n = v.said.length;
    v.wait(8);
    expect(v.said.length).toBe(n);
    expect(v.game.oddities.cuckoo.bird).toBeNull();
  });

  // Its part of the city goes while the clock is still being watched, or long after that.
  test.each([[-225, 40], [-900, 150]])('still calls when the hole has been away and comes back, from %d m', (b, range) => {
    const v = new Visit(f, 0.6, -9, 4);
    expect(v.until('call', 16)).toBe(true);
    expect(v.find('cuckoohouse', ...CLOCK)).toBeDefined();
    v.game.range = range;
    v.b = b;
    for (let t = 0; t < 20 && v.find('cuckoohouse', ...CLOCK); t += DT) v.step();
    v.wait(1);
    expect(v.find('cuckoohouse', ...CLOCK), 'its part of the city is gone').toBeUndefined();
    v.game.range = 150;
    v.a = CLOCK[0];
    v.b = CLOCK[1] - 8;
    expect(v.until('chime', 8)).toBe(true);
  });
});

describe.each(some('domino'))('the %s', { timeout: 240_000 }, (_name, f) => {
  const [start, last] = [STONE_ROW[0]!, STONE_ROW[STONES - 1]!];
  /** How many of them lie or lean there. */
  const lying = (v: Visit): number => [...v.game.world.chunks.values()].flatMap((c) => c.objs).filter((o) => o?.arch.key === 'domino' && o.y > 0.02 && Math.hypot(o.x - f.q.x, o.z - f.q.z) < 60).length;

  test('stands until somebody touches it', () => {
    const v = new Visit(f, 0.5, -8, 2);
    v.wait(12);
    // The bird of a clock nearby has its own hours.
    expect(v.said.filter((s) => s.e !== 'call').map((s) => s.e)).toEqual([boast(f.q)]);
    for (const s of STONE_ROW) expect(v.find('domino', s.a, s.b)).toBeDefined();
  });

  test('falls to the last one when the first is pushed, one after the other', () => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    expect(v.until('push', 3)).toBe(true);
    const from = v.t;
    expect(v.until('row', 40)).toBe(true);
    console.info(`the row takes ${(v.t - from).toFixed(1)} s`);
    expect(v.t - from).toBeGreaterThan(3);
    expect(v.t - from).toBeLessThan(25);
    expect(v.said.filter((s) => s.e === 'stone').map((s) => s.n)).toEqual(Array.from({ length: STONES - 1 }, (_, k) => k + 1));
    expect(v.heard('slam')).toBe(false);
    v.wait(2);
    const n = v.said.length;
    v.wait(6);
    expect(v.said.length).toBe(n);
  });

  test('does not count when it began in the middle', () => {
    const s = STONE_ROW[14]!;
    const v = new Visit(f, 1, s.a + s.fb * 2.3, s.b - s.fa * 2.3);
    expect(v.until('push', 6)).toBe(true);
    expect(v.until('slam', 30)).toBe(true);
    expect(v.heard('row')).toBe(false);
    expect(v.count('stone')).toBeLessThan(STONES - 1);
  });

  test('stops at a gap, and does not count then', () => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    for (const k of [9, 10, 11]) v.game.world.destroy(v.find('domino', STONE_ROW[k]!.a, STONE_ROW[k]!.b)!);
    expect(v.until('push', 3)).toBe(true);
    v.wait(20);
    expect(v.count('stone')).toBe(8);
    expect(v.heard('row') || v.heard('slam')).toBe(false);
    expect(v.find('domino', last.a, last.b)?.y).toBe(0);
  });

  test('stays down when the run goes on, and pays nothing again', () => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    expect(v.until('row', 40)).toBe(true);
    v.wait(1);
    const w = v.again();
    w.wait(6);
    expect(w.said.filter((s) => s.e !== boast(f.q) && s.e !== 'call')).toEqual([]);
    expect(lying(w)).toBe(STONES);
  });

  // Its part of the city goes while somebody still looks at the row, or long after that.
  test.each([[-225, 40], [-900, 150]])('stays down when the hole has been away and comes back, from %d m', (b, range) => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    expect(v.until('row', 40)).toBe(true);
    v.wait(1);
    expect(lying(v)).toBe(STONES);
    const at = v.b;
    v.game.range = range;
    v.b = b;
    for (let t = 0; t < 20 && lying(v) > 0; t += DT) v.step();
    expect(lying(v), 'its part of the city is gone').toBe(0);
    v.game.range = 150;
    v.b = at;
    v.wait(8);
    expect(lying(v)).toBe(STONES);
    expect(v.count('push')).toBe(1);
  });

  test('tells about the push once, also when the run was put away right after it', () => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    expect(v.until('push', 3)).toBe(true);
    const w = v.again();
    expect(w.until('stone', 6)).toBe(true);
    expect(w.heard('push')).toBe(false);
  });

  test('can still be finished when the run was put away while it fell', () => {
    const v = new Visit(f, 0.6, start.a - start.fa * 1.2, start.b - start.fb * 1.2);
    for (let t = 0; t < 40 && v.count('stone') < 9; t += DT) v.step();
    expect(v.count('stone')).toBe(9);
    const w = v.again();
    w.wait(2);
    expect(w.heard('stone')).toBe(false);
    // The next one that stands: somebody has to touch it again.
    const next = STONE_ROW.find((s) => w.find('domino', s.a, s.b)?.y === 0)!;
    w.a = next.a + next.fb * 1.2;
    w.b = next.b - next.fa * 1.2;
    expect(w.until('row', 40)).toBe(true);
    expect(w.heard('push')).toBe(false);
  });

  test('a giant hole takes all of it without telling twice', () => {
    const v = new Visit(f, 16, last.a / 2, 14);
    v.wait(25);
    expect(v.count('push')).toBeLessThan(2);
    expect(v.count('slam') + v.count('row')).toBeLessThan(2);
    for (const s of STONE_ROW) expect(v.find('domino', s.a, s.b)).toBeUndefined();
    expect(v.game.oddities.dominoes.phase).toBe('done');
  });
});

test('the ball fits between the posts of its roof, and below it', () => {
  expect(ROUND * 2).toBeLessThan(4.1 * 2 - 0.36);
  expect(ROUND * 2).toBeLessThan(5.7);
});
