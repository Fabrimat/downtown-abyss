/** Ferry berths and the ways between them: the same from everywhere, over open water, with a road to each. SEEDS=20 looks at more cities. */
import { expect, test } from 'vitest';
import { faults } from '../src/sim/plan/check';
import { FERRY, type Route } from '../src/sim/plan/ferries';
import { Macro } from '../src/sim/plan/macro';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { along, away, dist, inside, lengthOf, slice, tightest } from '../src/sim/plan/shape';

const SEEDS = Number(process.env['SEEDS'] ?? 12);
const TELL = Number(process.env['TELL'] ?? 0);

/** All routes around the middle of a city. */
function routes(macro: Macro, wide = 5): Route[] {
  const all = new Map<number, Route>();
  for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) for (const r of macro.routes(...macro.centre(i, j))) all.set(r.id, r);
  return [...all.values()];
}

test('ferries go the same ways from wherever one looks', { timeout: 60_000 }, () => {
  const told: string[] = [];
  let n = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const list = routes(new Macro(seed));
    n += list.length;
    told.push(`${seed}: ${list.map((r) => `${lengthOf(r.pts).toFixed(0)}${r.to.landing ? 'L' : ''}`).join(' ')}`);
    expect(new Set(list.map((r) => r.id)).size).toBe(list.length);
    for (const r of list.slice(0, 4)) {
      // Another city object that has only seen the other end.
      const again = new Macro(seed);
      const there = again.routes(r.to.x, r.to.z).find((q) => q.id === r.id);
      expect(there).toEqual(r);
      expect(again.berths(r.to.x, r.to.z).find((b) => b.id === r.to.id)).toEqual(r.to);
      const { pts } = r;
      const long = lengthOf(pts);
      expect(tightest(pts)).toBeGreaterThan(40);
      for (const [b, p] of [[r.from, slice(pts, 0, 80)], [r.to, slice(pts, long - 80, long)]] as const) {
        for (let k = 0; k < p.length; k += 2) expect(Math.abs((p[k]! - b.x) * b.dz - (p[k + 1]! - b.z) * b.dx)).toBeLessThan(0.5);
      }
      // Nobody passes in front of the berth of somebody else.
      for (const o of list) for (const b of [o.from, o.to]) if (b.id !== r.from.id && b.id !== r.to.id) expect(away(pts, b.x, b.z)).toBeGreaterThan(80);
    }
  }
  if (TELL) console.log(`ROUTES ${n}\n${told.join('\n')}`);
  expect(n).toBeGreaterThan(SEEDS);
});

test('every ferry has open water all the way, and a road at both ends', { timeout: 200_000 }, () => {
  const bad: string[] = [];
  let n = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const plan = new Plan(seed);
    const near = routes(plan.macro, 3).sort((a, b) => Math.hypot(a.from.x, a.from.z) - Math.hypot(b.from.x, b.from.z));
    // The first one of a kind each.
    for (const r of new Set([near[0], near.find((q) => q.to.landing)])) {
      if (!r) continue;
      n++;
      const say = (what: string): void => void bad.push(`city ${seed}, ${r.id}${r.to.landing ? ' to a landing' : ''}: ${what}`);
      const long = lengthOf(r.pts);
      for (let s = 4; s < long - 3; s += 24) {
        const [x, z, dx, dz] = along(r.pts, s);
        for (const o of [-14, 0, 14]) {
          const [px, pz] = [x - dz * o, z + dx * o];
          const wet = plan.around(px - 1, pz - 1, px + 1, pz + 1).some((f) => f.net.blocks.some((b) => f.area.get(b.id) === 'water' && inside(b.pts, px, pz)));
          if (!wet) say(`no water at ${s.toFixed(0)} of ${long.toFixed(0)}, ${o}`);
        }
      }
      for (const b of [r.from, r.to]) {
        const faces = plan.around(b.x - 90, b.z - 90, b.x + 90, b.z + 90);
        for (const f of faces) for (const e of faults(f)) say(e);
        const lines = faces.flatMap((f) => [...plan.lines(f)]);
        const back = b.landing ? 70 : FERRY.out - FERRY.stop;
        const [x, z] = [b.x - b.dx * back, b.z - b.dz * back];
        const road = lines.find((l) => ROADS[l.kind] && [l.a, l.b].some((m) => dist(m.x, m.z, x, z) < 1));
        if (!road) {
          say(`no road to ${b.landing ? 'the landing' : 'the harbour'}`);
          continue;
        }
        const seen = new Set([road]);
        for (const l of seen) if (seen.size < 40) for (const m of [l.a, l.b]) for (const o of m.lines) if (ROADS[o.kind]) seen.add(o);
        if (seen.size < 20) say('the road leads nowhere');
        const [px, pz] = [b.x - b.dx * 30, b.z - b.dz * 30];
        const ground = faces.flatMap((f) => f.net.blocks.filter((c) => inside(c.pts, px, pz)).map((c) => f.area.get(c.id)));
        if (ground[0] !== 'harbour') say(`the cars wait on ${ground.join()}`);
      }
    }
  }
  if (TELL) console.log(`FERRIES ${n} looked at, ${bad.length} faults\n${bad.slice(0, 40).join('\n')}`);
  expect(bad).toEqual([]);
});
