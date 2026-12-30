/** The stadium in cities that play football: a place that fits, a way in from the road, a match, and everybody on their way home, whatever is eaten first. The other sports are in sports.test.ts. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { WORLD } from '../src/save';
import { parseFrozen } from '../src/sim/frozen';
import { Game } from '../src/sim/game';
import { room } from '../src/sim/plan/drives';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { ROADS } from '../src/sim/plan/net';
import { inside } from '../src/sim/plan/shape';
import { localOf, siteOf } from '../src/sim/plan/site';
import { DEEP, FIELD, GATES, GOALS, GRASS, HALF, MASTS, MID, SHELLS, STANDS, WAY, type Spot } from '../src/sim/plan/stadium';
import { BALLS, ORDER, PANIC, PATIENCE, type MatchEvent } from '../src/sim/stadium';
import type { Obj } from '../src/sim/world';
import { DT, Visit, name, stadiums, things } from './arena';

const SEEDS = (process.env.SEEDS ?? '13,17,22').split(',').map(Number);
const all = stadiums(SEEDS);

describe('the plan of the stadium', () => {
  test('there are some, and never two next to each other', () => {
    console.info(`${all.length} stadiums in ${SEEDS.length} cities, the nearest at ${SEEDS.map((s) => Math.min(...all.filter((f) => f.seed === s).map((f) => Math.hypot(f.q.x, f.q.z))).toFixed(0)).join(', ')} m`);
    expect(all.length).toBeGreaterThanOrEqual(SEEDS.length);
    for (const f of all) for (const g of all) if (f !== g && f.seed === g.seed) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), name(f)).toBeGreaterThan(1000);
  });

  test('lies inside its block, on level ground', () => {
    for (const f of all) {
      for (let a = -HALF; a <= HALF; a += 4) {
        for (let b = 0; b <= DEEP; b += 4) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts, x, z), `${name(f)}: ${a},${b}`).toBe(true);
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
        const way = Math.abs(it.a) < WAY / 2 + r && it.b > -q.verge && it.b < 12;
        const lane = Math.abs(it.b - 9) < 2.9 + r && Math.abs(it.a) < HALF - 2;
        expect(way || lane, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });

  test('is complete, with a free pitch and free gates', () => {
    const wanted: Partial<Record<ArchKey, number>> = { stand: 12, stadiumwall: 12, stadiummast: 4, stadiumgate: 2, matchboard: 2, goal: 2, matchball: 0 };
    for (const f of all) {
      const list = things(f);
      for (const [key, n] of Object.entries(wanted)) expect(list.filter((it) => it.arch.key === key).length, `${name(f)}: ${key}`).toBe(n);
      expect(list.filter((it) => it.arch.cat === 'vehicles').length, `${name(f)}: parked cars`).toBeGreaterThan(20);
      for (const it of list) {
        const pitch = Math.abs(it.a) < FIELD[0] && Math.abs(it.b - MID) < FIELD[1];
        const gate = GATES.some((g) => Math.abs(it.a - g.a) < 3 && Math.abs(it.b - g.b) < 3) && it.arch.key !== 'stadiumgate';
        expect(pitch || gate, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });
});

const first = all.filter((f, k) => all.findIndex((g) => g.seed === f.seed) === k).slice(0, 2);

describe.each(first.map((f) => [name(f), f] as const))('the stadium of %s', { timeout: 240_000 }, (_name, f) => {
  test('a match goes on, with goals on both sides, and nobody and nothing leaves the grass', () => {
    // Out in the car park, where it disturbs nobody.
    const v = new Visit(f, 0.6, 0, 9);
    v.wait(0.5);
    const { match } = v.game;
    expect(match.phase).toBe('play');
    expect(match.players.length).toBe(13);
    const from = match.score[0] + match.score[1];
    const had = new Set<number>();
    let still = 0;
    let longest = 0;
    let [pa, pb] = [0, 0];
    v.wait(240, () => {
      const [a, b] = v.local(match.ball!);
      expect(Math.abs(a)).toBeLessThan(FIELD[0] + 1);
      expect(Math.abs(b)).toBeLessThan(GRASS[1]);
      expect(match.ball!.y).toBeGreaterThanOrEqual(0);
      // Turned over, it would be below the grass.
      expect(Math.hypot(match.ball!.qx, match.ball!.qz)).toBeLessThan(0.001);
      for (const p of match.players) {
        expect(Math.abs(p.a)).toBeLessThanOrEqual(FIELD[0]);
        expect(Math.abs(p.b)).toBeLessThan(GRASS[1]);
        if (Math.hypot(p.a - a, p.b - b) < 1) had.add(match.players.indexOf(p));
      }
      still = Math.hypot(a - pa, b - pb) < 0.01 ? still + DT : 0;
      longest = Math.max(longest, still);
      [pa, pb] = [a, b];
    });
    console.info(`${v.said.length} goals in four minutes, now ${match.score.join(':')}, the ball never lay still for longer than ${longest.toFixed(1)} s`);
    expect(v.news).toEqual([]);
    expect(match.score[0] + match.score[1]).toBeGreaterThan(from);
    expect(v.said.length).toBeLessThan(24);
    // Almost everybody gets the ball.
    expect(had.size).toBeGreaterThan(9);
    expect(longest).toBeLessThan(6);
    expect(match.share).toBe(1);
  });

  test('every ball that goes down counts for the hole, and the last one is the last', () => {
    const v = new Visit(f, 1.1, 0, MID);
    v.wait(0.2);
    const { match } = v.game;
    let most = 0;
    v.wait(150, () => {
      if (match.phase !== 'play') return;
      // Right after the ball.
      if (match.ball) [v.a, v.b] = [v.local(match.ball)[0], v.local(match.ball)[1] + MID];
      most = Math.max(most, match.players.length);
      expect(match.score[2]).toBe(v.said.filter((s) => s.e === 'ball').length);
    });
    expect(most).toBeGreaterThan(8);
    expect(v.news.slice(0, BALLS)).toEqual([...Array<MatchEvent>(BALLS - 1).fill('ball'), 'won']);
    expect(match.score[2]).toBe(BALLS);
    for (const s of v.said) if (s.e !== 'goal') expect(s.n).toBeGreaterThan(0);
    expect(match.phase).toBe('empty');
    expect(match.share).toBe(0);
    expect(match.lit).toBe(false);
    // Nobody is left on the pitch who belongs to the match.
    expect(match.near.filter((o) => o.arch.cat === 'people')).toEqual([]);
  });

  test('those who leave go through the gates and to the road, and the streets fill up', () => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(2);
    const { game } = v;
    const usual = game.traffic.target;
    v.take('stadiummast', MASTS[0]!);
    v.wait(1);
    expect(v.news).toEqual(['dark']);
    expect(game.match.phase).toBe('play');
    v.take('stadiummast', MASTS[3]!);
    v.wait(1);
    expect(v.news).toEqual(['dark', 'off']);
    expect(game.match.phase).toBe('order');
    // The players as well: whoever stopped to talk on the way out would forget where it leads.
    const going = game.people.list.filter((w) => w.active && w.via.length > 8 && Math.hypot(...localOf(v.q, w.obj.x, w.obj.z).map((k, n) => k - n * MID)) < FIELD[0] + 8);
    expect(going.length).toBeGreaterThan(5);
    expect(going.filter((w) => !w.led)).toHaveLength(0);
    let through = 0;
    const seen = new Set<Obj>();
    const out = new Set<Obj>();
    v.wait(ORDER, () => {
      expect(game.traffic.target).toBeGreaterThanOrEqual(usual);
      for (const w of game.people.list) {
        if (!w.active) continue;
        const [a, b] = localOf(v.q, w.obj.x, w.obj.z);
        if (GATES.some((g) => Math.abs(a - g.a) < 4 && Math.abs(b - g.b) < 0.6) && !seen.has(w.obj)) {
          seen.add(w.obj);
          through++;
        }
        if (b < 1 && seen.has(w.obj)) out.add(w.obj);
      }
    });
    console.info(`${through} people through the gates, and ${out.size} of them as far as the road`);
    expect(through).toBeGreaterThan(20);
    // The others are still on their way past the cars.
    expect(out.size).toBeGreaterThan(8);
    v.wait(2);
    expect(game.match.phase).toBe('empty');
    // Nobody is stuck in the corners.
    v.wait(45);
    const inside = game.people.list.filter((w) => w.active && Math.abs(localOf(v.q, w.obj.x, w.obj.z)[0]) < 43 && localOf(v.q, w.obj.x, w.obj.z)[1] > 27 && localOf(v.q, w.obj.x, w.obj.z)[1] < 78);
    expect(inside.map((w) => `${w.mode} at ${localOf(v.q, w.obj.x, w.obj.z).map((k) => k.toFixed(0)).join()}`)).toEqual([]);
  });

  test.each([['stand', STANDS[5]!], ['stadiumwall', SHELLS[0]!]] as const)('they run when a %s goes down, and are told once', (key, s) => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(2);
    expect(v.find('stand', STANDS[1]!)!.riders).toBeGreaterThan(30);
    v.take(key, s);
    v.wait(1);
    expect(v.news).toEqual(['panic']);
    expect(v.said.find((q) => q.e === 'panic')!.n).toBeGreaterThan(0);
    v.take('stand', STANDS[2]!);
    v.wait(PANIC + 2);
    expect(v.news).toEqual(['panic']);
    expect(v.game.match.phase).toBe('empty');
    expect(v.find('stand', STANDS[1]!)!.riders).toBe(0);
  });

  test('whatever is taken first, everything comes to an end', () => {
    const parts: readonly (readonly [ArchKey, Spot])[] = [...MASTS.map((s) => ['stadiummast', s] as const), ...GOALS.map((s) => ['goal', s] as const), ...STANDS.map((s) => ['stand', s] as const), ...SHELLS.map((s) => ['stadiumwall', s] as const), ...GATES.map((s) => ['stadiumgate', s] as const)];
    for (let n = 0; n < 6; n++) {
      const v = new Visit(f, 0.6, 43, 3);
      v.wait(0.5);
      // Always another order, but the same one in every run of this test.
      const order = parts.map((p, k) => [((k + 1) * (n * 7 + 5) * 37) % 101, p] as const).sort((a, b) => a[0] - b[0]);
      for (const [, [key, s]] of order) {
        v.take(key, s);
        v.wait(0.4);
      }
      v.wait(ORDER + 2);
      expect(v.game.match.phase, `order ${n}`).toBe('empty');
      for (const e of ['won', 'off', 'panic', 'dark'] as const) expect(v.news.filter((x) => x === e).length, `order ${n}: ${e}`).toBeLessThan(2);
      expect(v.news.length).toBeGreaterThan(0);
    }
  });

  test.each([0.4, 3, 9, 24])('a hole of %f m in the middle of the pitch does not stop anything for ever', (r) => {
    const v = new Visit(f, r, 0, -60);
    v.wait(1);
    v.b = MID;
    v.wait(ORDER + 90);
    const { match } = v.game;
    for (const p of match.players) expect(Number.isFinite(p.a + p.b)).toBe(true);
    // A small hole only gets the ball now and then. Nobody goes on around a large one.
    if (r >= 9) {
      expect(match.phase).toBe('empty');
      expect(v.news.filter((x) => x === 'off' || x === 'won' || x === 'panic').length).toBe(1);
    }
    for (const e of ['won', 'off', 'panic'] as const) expect(v.news.filter((x) => x === e).length, e).toBeLessThan(2);
  });

  test('nobody plays around a hole of 9 m for longer than their patience lasts, but one that goes away again does no harm', () => {
    const v = new Visit(f, 9, 0, -60);
    v.wait(1);
    v.b = MID;
    // A ball may well go down meanwhile. There is always another one here: this is only about their patience.
    const stay = (s: number): void => v.wait(s, () => (v.game.match.score[2] = 0));
    stay(PATIENCE - 2);
    expect(v.news).not.toContain('off');
    v.b = -60;
    v.wait(PATIENCE + 2);
    expect(v.game.match.phase).toBe('play');
    v.b = MID;
    stay(PATIENCE - 2);
    expect(v.news).not.toContain('off');
    stay(4);
    expect(v.news.filter((x) => x !== 'ball')).toEqual(['off']);
  });

  test('in a shared city each page has its own match, and gets its own balls', () => {
    const v = new Visit(f, 1.1, 0, MID, false, true);
    v.wait(150, () => {
      const { ball, phase } = v.game.match;
      if (phase === 'play' && ball) [v.a, v.b] = [v.local(ball)[0], v.local(ball)[1] + MID];
    });
    expect(v.news.slice(0, BALLS)).toEqual([...Array<MatchEvent>(BALLS - 1).fill('ball'), 'won']);
  });

  test('a stand that a friend brings down is no merit of this hole', () => {
    for (const shared of [false, true]) {
      const v = new Visit(f, 1, 0, -60, false, shared);
      v.wait(1);
      v.take('stand', STANDS[0]!);
      const { attention } = v.game;
      v.wait(2);
      const panic = v.said.find((s) => s.e === 'panic')!;
      expect(panic.n > 0).toBe(!shared);
      if (shared) expect(v.game.attention).toBeLessThan(attention + 0.3);
    }
  });

  test('a new match begins with new patience', () => {
    const v = new Visit(f, 9, 0, MID);
    const stay = (s: number): void => v.wait(s, () => (v.game.match.score[2] = 0));
    stay(PATIENCE - 2);
    v.b = -1500;
    v.wait(4);
    expect(v.game.match.phase).toBe('none');
    v.b = MID;
    stay(PATIENCE - 4);
    expect(v.game.match.phase).toBe('play');
    expect(v.news).not.toContain('off');
  });

  test('a hole of 6 m may stay as long as it likes', () => {
    const v = new Visit(f, 6, 0, -60);
    v.wait(1);
    v.b = MID;
    v.wait(PATIENCE + 10);
    expect(v.news).not.toContain('off');
  });

  test.each([9, 24])('a hole of %f m under the stands takes those who sit there, and everybody else runs', (r) => {
    const v = new Visit(f, r, 0, -60);
    v.wait(1);
    v.b = STANDS[1]!.b;
    v.wait(3);
    expect(v.news.filter((x) => x === 'panic').length).toBe(1);
    expect(v.game.counts.people).toBeGreaterThan(30);
    v.wait(PANIC + 30);
    expect(v.game.match.phase).toBe('empty');
  });

  test('a relaxed run has the same match', () => {
    const v = new Visit(f, 1, 0, 20, true);
    v.wait(1);
    expect(v.game.match.phase).toBe('play');
    expect(v.game.match.alarm()).toBe(true);
    v.wait(PANIC + 1);
    expect(v.game.match.phase).toBe('empty');
    expect(v.game.match.alarm()).toBe(false);
  });

  test('a match that is over does not begin again, neither for those who come back nor in a run that goes on later', () => {
    const v = new Visit(f, 1, 0, 9);
    v.wait(1);
    expect(v.game.match.alarm()).toBe(true);
    v.b = -1500;
    v.wait(4);
    v.b = 9;
    v.wait(4);
    expect(v.game.match.phase).toBe('empty');
    const kept = parseFrozen(JSON.parse(JSON.stringify(v.game.freeze(WORLD))), WORLD)!;
    const later = new Game({ seed: f.seed, from: kept });
    later.range = 150;
    later.prepare();
    for (let t = 0; t < 2; t += DT) {
      later.update(DT, 0, 0);
      if (later.choice) later.choose(later.choice[0]!);
    }
    expect(later.match.phase).toBe('empty');
    expect(later.match.players).toEqual([]);
    // Runs from before there were stadiums.
    delete kept.matches;
    expect(parseFrozen(kept, WORLD)).not.toBeNull();
    expect(parseFrozen({ ...kept, matches: 7 }, WORLD)).toBeNull();
  });

  test('whoever comes back after a part was eaten finds no match', () => {
    const v = new Visit(f, 0.6, 0, 9);
    v.wait(1);
    v.take('stand', STANDS[0]!);
    v.b = -1500;
    v.wait(8);
    expect(v.game.match.near).toEqual([]);
    v.b = 9;
    v.wait(8);
    expect(v.game.match.phase).toBe('empty');
    expect(v.game.match.near).toEqual([]);
  });
});
