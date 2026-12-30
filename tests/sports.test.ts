/** The other sports in a stadium: everything is where it belongs, they really play, and every match comes to an end. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { ROLES } from '../src/sim/folk';
import { fillBlock } from '../src/sim/plan/fill';
import { Plan } from '../src/sim/plan/plan';
import type { Pts } from '../src/sim/plan/shape';
import { localOf, siteOf } from '../src/sim/plan/site';
import { FENCE, GATES, GROUNDS, HALF, HOME_BASE, LAWN, MID, SECTOR, SPORTS, sportOf, type Ground, type Sport, type Spot } from '../src/sim/plan/stadium';
import { BALLS, ORDER, PANIC, PATIENCE, type MatchEvent } from '../src/sim/stadium';
import type { Obj } from '../src/sim/world';
import { DT, Visit, name, stadiums, things, type Found, type Placed } from './arena';

const SEEDS = (process.env.SEEDS ?? '4,13,17,0,2,3,1,7,8,9').split(',').map(Number);
const all = stadiums(SEEDS);
const played = SPORTS.filter((s) => s !== 'football');

describe('the plan of the other stadiums', () => {
  test('every sport is played somewhere, and about as often as the others', () => {
    const count = new Map<Sport, number>();
    for (let seed = 0; seed < 4000; seed++) count.set(sportOf(seed), (count.get(sportOf(seed)) ?? 0) + 1);
    for (const s of SPORTS) expect(count.get(s), s).toBeGreaterThan(480);
    for (const s of played) expect(all.filter((f) => sportOf(f.seed) === s).length, s).toBeGreaterThan(0);
  });

  test('each is complete, once, with a free field and free gates', () => {
    for (const f of all) {
      const ground = GROUNDS[sportOf(f.seed)];
      const list = things(f);
      const at = (key: ArchKey, { a, b }: Pick<Spot, 'a' | 'b'>): number => list.filter((it) => it.arch.key === key && Math.hypot(it.a - a, it.b - b) < 0.1).length;
      const parts: [ArchKey, Spot][] = [...ground.stands.map((s) => ['stand', s] as [ArchKey, Spot]), ...ground.shells.map((s) => [ground.shell, s] as [ArchKey, Spot]), ...ground.masts.map((s) => ['stadiummast', s] as [ArchKey, Spot]), ...ground.boards.map((s) => ['matchboard', s] as [ArchKey, Spot]), ...ground.gear.map((s) => [s.key, s] as [ArchKey, Spot]), ...GATES.map((s) => ['stadiumgate', s] as [ArchKey, Spot])];
      for (const [key, s] of parts) expect(at(key, s), `${name(f)}: ${key} at ${s.a.toFixed(1)},${s.b.toFixed(1)}`).toBe(1);
      for (const key of new Set(parts.map((p) => p[0]))) expect(list.filter((it) => it.arch.key === key && Math.abs(it.a) < (key === 'tennisnet' ? 30 : HALF)).length, `${name(f)}: ${key}`).toBe(parts.filter((p) => p[0] === key).length);
      expect(list.filter((it) => it.arch.cat === 'vehicles').length, `${name(f)}: parked cars`).toBeGreaterThan(20);
      const own = new Set(ground.gear.map((s) => s.key));
      for (const it of list) {
        const gate = GATES.some((g) => Math.abs(it.a - g.a) < 3 && Math.abs(it.b - g.b) < 3) && it.arch.key !== 'stadiumgate';
        const free = sportOf(f.seed) === 'baseball' ? Math.hypot(it.a, it.b - HOME_BASE) < FENCE - 1 && HOME_BASE - it.b > Math.abs(it.a) : Math.abs(it.a) < ground.field[0] - 2 && Math.abs(it.b - MID) < ground.field[1] - 1;
        const field = free && !own.has(it.arch.key) && it.arch.key !== 'rinkboard' && it.arch.key !== 'hallroof';
        expect(gate || field, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });

  test('whoever leaves the stands comes out from inside one, where nobody sees them appear', () => {
    for (const s of SPORTS) {
      for (const d of GROUNDS[s].doors) {
        const o = GROUNDS[s].stands[d.from]!;
        const [a, b] = [d.at[0] - o.a, d.at[1] - o.b];
        expect(Math.abs(a * o.fb - b * o.fa), s).toBeLessThan(SECTOR[0] / 2 - 0.1);
        expect(Math.abs(a * o.fa + b * o.fb), s).toBeLessThan(SECTOR[1] / 2 - 0.1);
      }
    }
  });

  test('nothing in the grounds stands inside something else', () => {
    /** Corners seen along the sides of either: two boxes are apart if there is a side along which they are. */
    const apart = (p: Placed, q: Placed): boolean =>
      [p, q].some((o) =>
        [0, Math.PI / 2].some((turn) => {
          const [ux, uz] = [Math.cos(o.yaw + turn), -Math.sin(o.yaw + turn)];
          const half = (it: Placed): number => (Math.abs(Math.cos(it.yaw) * ux - Math.sin(it.yaw) * uz) * it.arch.w * it.sx + Math.abs(Math.sin(it.yaw) * ux + Math.cos(it.yaw) * uz) * it.arch.d * it.sz) / 2;
          return Math.abs((p.x - q.x) * ux + (p.z - q.z) * uz) > half(p) + half(q) - 0.05;
        }),
      );
    const loose = new Set<ArchKey>(['stall', 'table', 'bin', 'bench', 'planter', 'cone', 'bag', 'tree']);
    for (const f of all) {
      const list = things(f).filter((it) => it.arch.cat !== 'people' && it.arch.key !== 'hallroof' && it.b > MID - 28);
      for (const it of list) {
        if (!loose.has(it.arch.key)) continue;
        const hit = list.find((o) => o !== it && !apart(it, o));
        expect(hit?.arch.key, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeUndefined();
      }
    }
  });

  test('no two colours lie on top of each other in the same layer, for they would flicker', () => {
    const seen = new Set<Sport>();
    for (const { seed } of all) {
      const sport = sportOf(seed);
      if (seen.has(sport)) continue;
      const plan = new Plan(seed);
      const block = Array.from({ length: 64 }, (_, k) => plan.face((k % 8) - 4, Math.floor(k / 8) - 4).net.blocks.find((b) => b.arena)).find(Boolean);
      if (!block) continue;
      seen.add(sport);
      const { pads } = fillBlock(block, 'stadium', seed, 0, []);
      /** Along the sides of either: by how much they overlap at least. */
      const deep = (p: Pts, q: Pts): number => {
        let least = Infinity;
        for (const o of [p, q]) {
          for (let k = 0; k < o.length; k += 2) {
            const n = (k + 2) % o.length;
            const long = Math.hypot(o[n]! - o[k]!, o[n + 1]! - o[k + 1]!);
            if (long < 1e-6) continue;
            const [ux, uz] = [(o[n + 1]! - o[k + 1]!) / long, (o[k]! - o[n]!) / long];
            const range = (s: Pts): [number, number] => {
              const d = Array.from({ length: s.length / 2 }, (_, m) => s[m * 2]! * ux + s[m * 2 + 1]! * uz);
              return [Math.min(...d), Math.max(...d)];
            };
            const [[p0, p1], [q0, q1]] = [range(p), range(q)];
            least = Math.min(least, Math.min(p1, q1) - Math.max(p0, q0));
          }
        }
        return least;
      };
      const wrong = new Set<string>();
      pads.forEach((p, k) => {
        for (const q of pads.slice(k + 1)) if (p.layer === q.layer && p.colour !== q.colour && deep(p.pts, q.pts) > 0.02) wrong.add(`${p.colour.toString(16)} and ${q.colour.toString(16)} in layer ${p.layer}`);
      });
      expect([...wrong], `${sport} in city ${seed}`).toEqual([]);
    }
    expect(seen).toEqual(new Set(all.map((f) => sportOf(f.seed))));
  });

  test('those who leave have a free way from the door of their stand to the gate', () => {
    for (const f of all) {
      const ground = GROUNDS[sportOf(f.seed)];
      const list = things(f).filter((it) => it.arch.cat !== 'people' && it.arch.key !== 'hallroof' && it.arch.key !== 'stadiumgate' && it.arch.key !== 'hallcorner');
      for (const [k, door] of ground.doors.entries()) {
        // The door itself is in the end of the stand.
        const way = [...door.off, ...door.way, [GATES[k]!.a, GATES[k]!.b + 2] as const];
        // Always towards the road, and never back.
        for (let i = 1; i < way.length; i++) expect(way[i]![1], `${name(f)}: door ${k}, part ${i}`).toBeLessThanOrEqual(way[i - 1]![1]);
        for (let i = 1; i < way.length; i++) {
          const [p, q] = [way[i - 1]!, way[i]!];
          for (let t = 0; t <= 1; t += 0.05) {
            const [a, b] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
            const hit = list.find((it) => {
              // The place in the frame of the thing itself.
              const [x, z] = siteOf(f.q, a, b);
              const [c, s] = [Math.cos(it.yaw), Math.sin(it.yaw)];
              const [dx, dz] = [x - it.x, z - it.z];
              return Math.abs(dx * c - dz * s) < (it.arch.w * it.sx) / 2 + 0.2 && Math.abs(dx * s + dz * c) < (it.arch.d * it.sz) / 2 + 0.2;
            });
            expect(hit?.arch.key, `${name(f)}: door ${k}, at ${a.toFixed(1)},${b.toFixed(1)}`).toBeUndefined();
          }
        }
      }
    }
  });
});

/** How far those who play and their ball may be from the middle, along and across. */
const REACH: Readonly<Record<Sport, (a: number, b: number) => boolean>> = {
  football: () => true,
  athletics: (a, b) => Math.abs(a) < 31 && Math.abs(b) < 17.5,
  baseball: (a, b) => Math.hypot(a, b - (HOME_BASE - MID)) < FENCE + 6,
  hockey: (a, b) => Math.abs(a) < 22.1 && Math.abs(b) < 10.7,
  gridiron: (a, b) => Math.abs(a) < 32 && Math.abs(b) < 17,
  basketball: (a, b) => Math.abs(a) < 16.1 && Math.abs(b) < 9.6,
  tennis: (a, b) => Math.abs(a) < 20 && Math.abs(b) < 10.6,
};
const many: Readonly<Record<Sport, number>> = { football: 13, athletics: 10, baseball: 17, hockey: 11, gridiron: 15, basketball: 11, tennis: 5 };

const partsOf = (g: Ground): [ArchKey, Spot][] => [
  ...g.masts.map((s) => ['stadiummast', s] as [ArchKey, Spot]),
  ...g.gear.map((s) => [s.key, s] as [ArchKey, Spot]),
  ...g.stands.map((s) => ['stand', s] as [ArchKey, Spot]),
  ...g.shells.map((s) => [g.shell, s] as [ArchKey, Spot]),
  ...GATES.map((s) => ['stadiumgate', s] as [ArchKey, Spot]),
];

/** The hole has got this one. */
function swallow(v: Visit, o: Obj): void {
  v.game.match.eaten(o);
  v.game.world.destroy(o);
}

const cases = played.map((s) => [s, all.find((f) => sportOf(f.seed) === s)!] as const);

describe.each(cases)('%s', { timeout: 240_000 }, (sport: Sport, f: Found) => {
  const ground = GROUNDS[sport];

  test('they play, both sides score, and nobody and nothing leaves the field or stands still for ever', () => {
    const v = new Visit(f, 0.6, 0, 9);
    v.wait(0.5);
    const { match } = v.game;
    expect(match.sport).toBe(sport);
    expect(match.phase).toBe('play');
    expect(match.players.length).toBe(many[sport]);
    const went = match.players.map(() => 0);
    const last = match.players.map((p) => [p.a, p.b]);
    const held = [0, 0];
    const points = [0, 0];
    let [still, longest, high] = [0, 0, 0];
    let [pa, pb] = [0, 0];
    // A game of tennis takes about a minute. In baseball only one side can score at a time, and it takes a while until they change places.
    v.wait(sport === 'tennis' || sport === 'baseball' ? 480 : 240, () => {
      const [a, b] = v.local(match.ball!);
      expect(REACH[sport](a, b), `the ball at ${a.toFixed(1)},${b.toFixed(1)}`).toBe(true);
      expect(match.ball!.y).toBeGreaterThanOrEqual(0);
      high = Math.max(high, match.ball!.y);
      for (const [k, p] of match.players.entries()) {
        expect(REACH[sport](p.a, p.b), `player ${k} at ${p.a.toFixed(1)},${p.b.toFixed(1)}`).toBe(true);
        const step = Math.hypot(p.a - last[k]![0]!, p.b - last[k]![1]!);
        // Nobody appears anywhere else.
        expect(step, `player ${k}`).toBeLessThan(0.6);
        went[k]! += step;
        last[k] = [p.a, p.b];
      }
      // A baseball is thrown back from wherever it was, and a glove reaches this far.
      if (sport === 'baseball' && v.t > 1) expect(Math.hypot(a - pa, b - pb), `the ball jumps to ${a.toFixed(1)},${b.toFixed(1)}`).toBeLessThan(2.5);
      still = Math.hypot(a - pa, b - pb) < 0.01 ? still + DT : 0;
      longest = Math.max(longest, still);
      [pa, pb] = [a, b];
      for (const t of [0, 1] as const) {
        if (v.t > 1) points[t]! += Math.max(0, match.score[t] - held[t]!);
        held[t] = match.score[t];
      }
    });
    const goals = v.said.filter((s) => s.e === 'goal').length;
    console.info(`${sport}: ${goals} times somebody scored, now ${held.join(':')}, the ball up to ${high.toFixed(1)} m high and never still for longer than ${longest.toFixed(1)} s, everybody ran ${Math.min(...went).toFixed(0)} to ${Math.max(...went).toFixed(0)} m`);
    expect(v.news).toEqual([]);
    expect(goals).toBeGreaterThan(1);
    for (const t of [0, 1]) expect(points[t], `points of team ${t}`).toBeGreaterThan(0);
    expect(goals).toBeLessThan(30);
    expect(longest).toBeLessThan(20);
    expect(went.filter((d) => d > 30).length).toBeGreaterThan(match.players.length * 0.7);
  });

  test.skipIf(!['hockey', 'gridiron', 'baseball'].includes(sport))('whoever needs a helmet has one, and the others have a cap', () => {
    const v = new Visit(f, 0.6, 0, 9);
    v.wait(0.5);
    const { match } = v.game;
    const most = [0, 0];
    v.wait(60, () => {
      const worn = [0, 1].map((t) => match.players.filter((p) => p.team === t).map((p) => ROLES[p.obj.job]!));
      if (sport === 'hockey') for (const w of worn) expect(w.every((r) => r === 'goalie' || r.startsWith('skater'))).toBe(true);
      if (sport === 'gridiron') for (const w of worn) expect(w.every((r) => r.startsWith('skater'))).toBe(true);
      if (sport !== 'baseball') return;
      const helmets = worn.map((w) => w.filter((r) => r.startsWith('batter')).length);
      for (const w of worn) expect(w.every((r) => r.startsWith('batter') || r.startsWith('fielder'))).toBe(true);
      // The one who catches on one side, and whoever bats or runs on the other.
      expect(Math.min(...helmets)).toBeLessThanOrEqual(1);
      expect(Math.max(...helmets)).toBeLessThanOrEqual(5);
      for (const t of [0, 1] as const) most[t] = Math.max(most[t]!, helmets[t]!);
    });
    if (sport === 'baseball') expect(Math.min(...most)).toBeGreaterThan(0);
  });

  test('what flies counts for the hole when it goes down, and the last one is the last', () => {
    const v = new Visit(f, 1.1, 0, MID);
    v.wait(0.2);
    const { match } = v.game;
    v.wait(200, () => {
      if (match.phase !== 'play') return;
      if (match.ball) [v.a, v.b] = [v.local(match.ball)[0], v.local(match.ball)[1] + MID];
      expect(match.score[2]).toBe(v.said.filter((s) => s.e === 'ball').length);
    });
    console.info(`${sport}: ${v.said.map((s) => s.e).join(' ')}`);
    expect(['won', 'off']).toContain(v.news.at(-1));
    expect(match.phase).toBe('empty');
    expect(match.near.filter((o) => o.arch.cat === 'people')).toEqual([]);
    if (v.news.at(-1) === 'won') expect(match.score[2]).toBe(BALLS);
  });

  test.skipIf(sport !== 'hockey')('a puck that lies at the edge or in a corner comes back', () => {
    interface Inside {
      a: number;
      b: number;
      h: number;
      va: number;
      vb: number;
      vh: number;
      drop(): void;
    }
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(0.5);
    const { match } = v.game;
    for (const [a, b] of [[21.2, 4], [-21.2, 0], [21, 9.8], [-20.5, -9.8], [0, 9.9]] as const) {
      const r = (match as unknown as { rules: Inside }).rules;
      r.drop();
      Object.assign(r, { a, b, h: 0, va: 0, vb: 0, vh: 0 });
      let away = 0;
      v.wait(8, () => {
        away = Math.max(away, Math.hypot(r.a - a, r.b - b));
        const [ca, cb] = [Math.abs(r.a) - 17, Math.abs(r.b) - 5.6];
        if (ca > 0 && cb > 0) expect(Math.hypot(ca, cb), 'inside of the round corner').toBeLessThan(4.9);
      });
      expect(away, `from ${a},${b}`).toBeGreaterThan(3);
    }
  });

  test.skipIf(sport !== 'gridiron')('a kick comes from the foot of somebody, and nobody waits long for the next try', () => {
    interface Inside {
      state: string;
      a: number;
      b: number;
      own: number;
    }
    const v = new Visit(f, 0.4, 43, 3);
    v.wait(0.5);
    const { match } = v.game;
    const r = (match as unknown as { rules: Inside }).rules;
    let [kicks, before, waits, line, long] = [0, '', 0, 0, 0];
    v.wait(400, () => {
      if (r.state === 'kick' && before !== 'kick') {
        kicks++;
        expect(Math.min(...match.players.filter((p) => p.team === r.own).map((p) => Math.hypot(p.a - r.a, p.b - r.b))), 'from the ball to the one who kicks').toBeLessThan(2);
      }
      line = r.state === 'line' ? line + DT : 0;
      if (r.state === 'still' && before === 'line') waits++;
      if (line > 4.9 && line < 4.9 + DT) long++;
      before = r.state;
    });
    console.info(`${kicks} kicks, ${waits} tries, ${long} of them after a long wait`);
    expect(kicks).toBeGreaterThan(0);
    expect(long).toBeLessThan(waits * 0.25);
  });

  test.skipIf(sport !== 'tennis')('the next ball does not come out where the hole waits, and nobody is pushed through the net', () => {
    const waits = new Visit(f, 1.1, 0.6, MID - LAWN[1] - 2.2);
    waits.wait(0.5);
    // The first one may be gone before.
    if (waits.game.match.ball) swallow(waits, waits.game.match.ball);
    const lost = waits.game.match.score[2];
    waits.wait(4.4);
    expect(waits.game.match.score[2]).toBe(lost);
    expect(waits.game.match.ball).not.toBeNull();
    // Once behind each of the two teams.
    for (const side of [1, -1]) {
      const v = new Visit(f, 3, 4 * side, MID + 2.7 * side);
      v.wait(60, () => {
        for (const p of v.game.match.phase === 'play' ? v.game.match.players : []) if (p.team >= 0) expect(p.team ? p.a : -p.a, `team ${p.team}`).toBeGreaterThan(0.55);
      });
    }
  });

  test.skipIf(sport !== 'basketball')('nobody runs through the foot of a basket, also away from the hole', () => {
    const v = new Visit(f, 2, 11.4, MID);
    v.wait(60, () => {
      const { match } = v.game;
      for (const p of match.phase === 'play' ? match.players : []) expect(Math.abs(p.a) > 14.4 && Math.abs(p.b) < 0.8, `somebody at ${p.a.toFixed(1)},${p.b.toFixed(1)}`).toBe(false);
    });
  });

  test.skipIf(sport !== 'gridiron')('the next try never begins in the hole', () => {
    const v = new Visit(f, 3, 5, MID + 5);
    v.wait(0.2);
    const r = (v.game.match as unknown as { rules: { from: [number, number]; spot(a: number, b: number): void } }).rules;
    for (const a of [-20, 2, 5, 8, 20]) {
      for (const b of [-12.8, 0, 5, 12.8]) {
        r.spot(a, b);
        expect(Math.hypot(r.from[0] - 5, r.from[1] - 5), `from ${a},${b}`).toBeGreaterThan(5);
      }
    }
  });

  test.skipIf(!ground.gear.some((s) => s.vital))('what the match needs is there from the start, and without it nobody plays on', () => {
    for (const s of ground.gear.filter((g) => g.vital)) {
      const v = new Visit(f, 0.6, 43, 3);
      v.wait(3);
      expect(v.find(s.key, s), s.key).toBeDefined();
      expect(v.game.match.phase).toBe('play');
      v.take(s.key, s);
      v.wait(0.5);
      expect(v.news, s.key).toEqual(['off']);
      expect(v.game.match.phase).toBe('order');
    }
  });

  test('whoever loses all that flies has lost', () => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(0.5);
    const { match } = v.game;
    for (let n = 1; n <= BALLS; n++) {
      v.wait(12);
      expect(match.ball, `ball ${n}`).not.toBeNull();
      swallow(v, match.ball!);
      expect(match.score[2]).toBe(n);
    }
    expect(v.news).toEqual([...Array.from({ length: BALLS - 1 }, () => 'ball'), 'won']);
  });

  test.each([[0, 0.5], [1, 0.5], [0, 30]] as const)('without the whole of team %i after %f s they play on or go home, but nobody waits for ever', (team, before) => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(before);
    const { match } = v.game;
    for (const p of match.players.filter((x) => x.team === team)) swallow(v, p.obj);
    let [still, longest, pa, pb] = [0, 0, 0, 0];
    const watch = (seconds: number): void => {
      for (const end = v.t + seconds; v.t < end && match.phase === 'play'; ) {
        v.step();
        const [a, b] = match.ball ? v.local(match.ball) : [pa, pb];
        still = Math.hypot(a - pa, b - pb) < 0.01 ? still + DT : 0;
        longest = Math.max(longest, still);
        [pa, pb] = [a, b];
      }
      expect(longest).toBeLessThan(20);
    };
    watch(35);
    if (match.ball && match.phase === 'play') swallow(v, match.ball);
    watch(30);
    if (match.phase === 'play') expect(match.ball).not.toBeNull();
    else expect(v.news).toEqual(['off']);
  });

  test('taken one by one, those who are left play until there are too few', () => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(0.5);
    const { match } = v.game;
    for (let n = 0; match.phase === 'play' && n < 40; n++) {
      const p = match.players[(n * 7) % Math.max(1, match.players.length)];
      if (p) swallow(v, p.obj);
      v.wait(4, () => {
        for (const o of match.players) expect(Number.isFinite(o.a + o.b)).toBe(true);
      });
    }
    expect(v.news).toEqual(['off']);
  });

  test('those who leave go through the gates to the road, and nobody is left inside', () => {
    const v = new Visit(f, 0.6, 43, 3);
    v.wait(2);
    const { game } = v;
    expect(game.match.alarm()).toBe(true);
    const seen = new Set<Obj>();
    const out = new Set<Obj>();
    v.wait(PANIC + 25, () => {
      for (const w of game.people.list) {
        if (!w.active) continue;
        const [a, b] = localOf(v.q, w.obj.x, w.obj.z);
        if (GATES.some((g) => Math.abs(a - g.a) < 4 && Math.abs(b - g.b) < 0.8)) seen.add(w.obj);
        if (b < 1 && seen.has(w.obj)) out.add(w.obj);
      }
    });
    console.info(`${sport}: ${seen.size} through the gates, and ${out.size} as far as the road`);
    expect(seen.size).toBeGreaterThan(15);
    expect(out.size).toBeGreaterThan(8);
    v.wait(30);
    expect(game.match.phase).toBe('empty');
    const left = game.people.list.map((w) => [w, ...localOf(v.q, w.obj.x, w.obj.z)] as const).filter(([w, a, b]) => w.active && Math.abs(a) < 43 && b > 27 && b < 78);
    expect(left.map(([w, a, b]) => `${w.mode} at ${a.toFixed(0)},${b.toFixed(0)}`)).toEqual([]);
  });

  test('whatever is taken first, everything comes to an end, and is told once', () => {
    const parts = partsOf(ground);
    for (let n = 0; n < 4; n++) {
      const v = new Visit(f, 0.6, 43, 3);
      v.wait(0.5);
      const order = parts.map((p, k) => [((k + 1) * (n * 7 + 5) * 37) % 101, p] as const).sort((a, b) => a[0] - b[0]);
      for (const [, [key, s]] of order) {
        // Something else may have fallen on it, or it lay on what is gone.
        const o = v.find(key, s);
        if (o) v.game.world.destroy(o);
        v.wait(0.3);
      }
      v.wait(ORDER + 2);
      expect(v.game.match.phase, `order ${n}`).toBe('empty');
      for (const e of ['won', 'off', 'panic', 'dark'] as MatchEvent[]) expect(v.news.filter((x) => x === e).length, `order ${n}: ${e}`).toBeLessThan(2);
      expect(v.news.length).toBeGreaterThan(0);
    }
  });

  test.each([0.4, 3, 9, 24])('a hole of %f m in the middle does not stop anything for ever', (r) => {
    const v = new Visit(f, r, 0, -60);
    v.wait(1);
    v.b = MID;
    v.wait(PATIENCE + ORDER + 60);
    const { match } = v.game;
    for (const p of match.players) expect(Number.isFinite(p.a + p.b)).toBe(true);
    if (r >= 9) {
      expect(match.phase).toBe('empty');
      expect(v.news.filter((x) => x === 'off' || x === 'won' || x === 'panic').length).toBe(1);
    }
    for (const e of ['won', 'off', 'panic'] as MatchEvent[]) expect(v.news.filter((x) => x === e).length, e).toBeLessThan(2);
  });
});
