/** The line of the trams on the city map: all of the track, without a gap, and a mark where trams really stop. */
import { expect, test } from 'vitest';
import { Survey, type Sheet } from '../src/sim/atlas';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import type { Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { HALF } from '../src/sim/plan/profile';
import { along, away, lengthOf } from '../src/sim/plan/shape';
import { railed, terminus } from '../src/sim/plan/tracks';

const REACH = 1000;

function sheets(seed: number): Sheet[] {
  const survey = new Survey(seed, false);
  while (!survey.prepare(0, 0, REACH + 100, 1000, () => performance.now()));
  return survey.sheets(-REACH, -REACH, REACH, REACH)!;
}

/** All streets with tracks in the same square, from a plan of their own. */
function streets(seed: number): { cutter: Cutter; lines: Line[] } {
  const plan = new Plan(seed, false);
  const cutter = new Cutter(plan, new Land(plan));
  const lines = new Set<Line>();
  for (const f of plan.around(-REACH, -REACH, REACH, REACH)) for (const l of plan.lines(f)) if (railed(l)) lines.add(l);
  for (const l of lines) for (const n of [l.a, l.b]) cutter.junction(n);
  return { cutter, lines: [...lines] };
}

test('the map shows all of the track, from one end to the other', () => {
  let metres = 0;
  for (const seed of [1, 2, 17]) {
    const ways = sheets(seed).flatMap((s) => s.tram?.ways ?? []);
    for (const l of streets(seed).lines) {
      const from = terminus(l, true)?.buffers ?? 0;
      const to = l.length - (terminus(l, false)?.buffers ?? 0);
      // Also where two streets meet: there is no gap in a junction.
      for (let s = from; s <= to; s += Math.min(5, Math.max(0.1, to - s))) {
        const [x, z] = along(l.pts, s);
        expect(ways.some((w) => away(w, x, z) < 0.1), `${seed}: ${x.toFixed()}, ${z.toFixed()}`).toBe(true);
        if (s >= to) break;
      }
      // Behind the buffers there is none.
      if (from > 1) expect(ways.some((w) => away(w, l.a.x, l.a.z) < 0.5)).toBe(false);
      if (l.length - to > 1) expect(ways.some((w) => away(w, l.b.x, l.b.z) < 0.5)).toBe(false);
      metres += to - from;
    }
  }
  expect(metres).toBeGreaterThan(1000);
});

test('one mark stands for both platforms of a stop, and none where no tram stops', () => {
  let marks = 0;
  for (const seed of [1, 2, 17]) {
    const { cutter, lines } = streets(seed);
    const stops = lines.flatMap((l) => cutter.tramStops(l).map((q) => along(l.pts, q.s)));
    // A street between two regions is on the sheets of both.
    const shown = new Map(sheets(seed).flatMap((s) => s.tram?.stops ?? []).map((q) => [`${q.x.toFixed(1)}, ${q.z.toFixed(1)}`, q]));
    for (const [at, q] of shown) expect(stops.filter(([x, z]) => Math.hypot(x - q.x, z - q.z) < 16).length, `${seed}: ${at}`).toBeGreaterThan(0);
    for (const [x, z] of stops) expect([...shown.values()].filter((q) => Math.hypot(x - q.x, z - q.z) < 16)).toHaveLength(1);
    // Nobody has given a name to the stops of a city that is made up.
    for (const q of shown.values()) expect(q.name).toBe('');
    marks += shown.size;
  }
  expect(marks).toBeGreaterThan(3);
});

test('regions without a tram show nothing', () => {
  const all = sheets(1);
  expect(all.some((s) => s.tram === null)).toBe(true);
  for (const s of all) if (s.tram) expect(s.tram.ways.length).toBeGreaterThan(0);
});

test('a bus line in a street with a tram runs beside its line, not under it', () => {
  let shared = 0;
  for (const seed of [1, 2, 17]) {
    const all = sheets(seed);
    const streetsOf = streets(seed).lines;
    for (const s of all) {
      for (const w of s.bus?.ways ?? []) {
        const [x, z] = along(w, lengthOf(w) / 2);
        const l = streetsOf.find((q) => away(q.pts, x, z) < Math.max(q.half, HALF.tram) + 1);
        if (!l) continue;
        shared++;
        expect(away(l.pts, x, z), `${seed}: ${x.toFixed()}, ${z.toFixed()}`).toBeGreaterThan(8);
      }
    }
  }
  expect(shared).toBeGreaterThan(0);
});
