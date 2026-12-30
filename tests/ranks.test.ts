/** The order of the roads: where each kind runs, who goes first where two of them meet, and that none ends in nothing. */
import { describe, expect, test } from 'vitest';
import type { Painter } from '../src/sim/plan/ground';
import { paintLine } from '../src/sim/plan/ground';
import { Macro } from '../src/sim/plan/macro';
import type { Line, Node } from '../src/sim/plan/net';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { RANKS, above, meeting, rankOf } from '../src/sim/plan/ranks';
import { junction, turning } from '../src/sim/plan/streets';
import { Game } from '../src/sim/game';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '1,7,31').split(',').map(Number);
const R = 9;

test('there is one answer for every pair of roads, whoever asks first', () => {
  for (const a of RANKS) for (const b of RANKS) expect(meeting(a, b), `${a} ${b}`).toBe(meeting(b, a));
  for (const b of RANKS) for (const a of ['motorway', 'expressway'] as const) expect(meeting(a, b)).toBe('over');
  expect(above('state', 'provincial')).toBe(true);
  expect(above('lane', 'street')).toBe(false);
});

describe.each(SEEDS)('roads of world %i', (seed) => {
  const m = new Macro(seed);
  const plan = new Plan(seed);

  test('a state road goes on from place to place until the sea', () => {
    let n = 0;
    for (let j = -R; j <= R; j++) {
      for (let i = -R; i <= R; i++) {
        for (const south of [false, true]) {
          const l = m.link(i, j, south);
          if (!l.state || !l.road) continue;
          n++;
          expect(l.quiet, `${i},${j}`).toBe(false);
          // Straight on lies the next piece of the same road.
          const next = south ? m.link(i, j + 1, true) : m.link(i + 1, j, false);
          expect(next.state).toBe(true);
          if (!l.b.sea) expect(next.road && !next.quiet).toBe(true);
        }
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  test('the larger road has the right of way, and only a road that goes on has it', () => {
    const seen = new Set<Node>();
    let waits = 0;
    for (let j = 2; j < 6; j++) {
      for (let i = 2; i < 6; i++) {
        for (const l of plan.lines(plan.face(i, j))) {
          if (!ROADS[l.kind]) continue;
          for (const n of [l.a, l.b]) seen.add(n);
        }
      }
    }
    for (const n of seen) {
      const { arms, signal } = junction(n);
      const giving = arms.filter((a) => a.gives);
      if (giving.length === 0) continue;
      waits++;
      expect(signal).toBe(false);
      // At least two arms are of one larger road, so it comes here and goes on.
      for (const a of giving) {
        const larger = arms.map((b) => rankOf(b.line)!).filter((r) => above(r, rankOf(a.line)!));
        expect(larger.some((r, k) => larger.indexOf(r) !== k), `${n.x} ${n.z}`).toBe(true);
      }
    }
    // And the other way round: nobody forgets to give way to a road that goes on.
    for (const n of seen) {
      const { arms, signal, rail } = junction(n);
      if (signal || rail || arms.length < 3) continue;
      const ranks = arms.map((a) => rankOf(a.line)!);
      for (const a of arms) if (ranks.some((r, k) => ranks.indexOf(r) !== k && meeting(rankOf(a.line)!, r) === 'yield' && above(r, rankOf(a.line)!))) expect(a.gives, `${n.x} ${n.z}`).toBe(true);
    }
    expect(waits).toBeGreaterThan(0);
  });

  test('no state or provincial road ends in nothing', () => {
    // A road between two places leads to another one. Only at the water it may stop, and cars turn round there.
    const wet = (n: Node): boolean => [n, ...n.lines.flatMap((q) => (q.kind === 'edge' && q.length < 80 ? [q.a, q.b] : []))].some((e) => e.lines.some((q) => q.kind === 'shore' || q.kind === 'open'));
    // A place only knows all of its roads once every field around it is there.
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) plan.face(i, j);
    for (let j = 1; j < 5; j++) {
      for (let i = 1; i < 5; i++) {
        for (const l of plan.lines(plan.face(i, j)).filter((q: Line) => q.kind === 'link')) {
          for (const n of [l.a, l.b]) expect(n.lines.filter((q) => ROADS[q.kind]).length > 1 || (turning(n) && wet(n)), `${n.x} ${n.z}: ${rankOf(l)}, ${n.lines.map((q) => q.kind).join()}`).toBe(true);
        }
      }
    }
  });
});

test('a road with one lane each way has a line in the middle, and a wide one has none there', () => {
  const middle = (half: number, lanes: number): number => {
    let n = 0;
    const g = {
      near: () => true,
      ribbon: () => {},
      slush: () => {},
      piece: (p: number[]) => {
        const xs = p.filter((_, k) => k % 2 === 0);
        if (Math.max(...xs.map(Math.abs)) < 0.2) n++;
      },
    } as unknown as Painter;
    const node = (z: number): Node => ({ id: z, x: 0, z, lines: [] });
    const line: Line = { id: 1, a: node(0), b: node(100), pts: [0, 0, 0, 100], length: 100, kind: 'street', half, lanes, open: false, right: null, left: null };
    line.a.lines.push(line);
    line.b.lines.push(line);
    paintLine(g, line, () => 'suburbs');
    return n;
  };
  expect(middle(3.6, 1)).toBeGreaterThan(15);
  expect(middle(7, 2)).toBe(0);
});

test('whoever comes from a small road lets those on a state road pass, and gets through in the end', () => {
  const plan = new Plan(7);
  let near = Infinity;
  let at: Node | null = null;
  for (let j = 1; j < 6; j++) {
    for (let i = 1; i < 6; i++) {
      for (const l of plan.lines(plan.face(i, j))) {
        if (rankOf(l) !== 'state') continue;
        const d = Math.hypot(l.a.x, l.a.z);
        if (d < near && junction(l.a).arms.some((a) => a.gives && ['provincial', 'street'].includes(rankOf(a.line)!))) [near, at] = [d, l.a];
      }
    }
  }
  expect(at).not.toBeNull();
  const { x, z, id } = at!;
  const g = new Game({ seed: 7, x: x + 24, z: z + 24, mass: massFor(0.85), mode: 'sated' });
  g.range = 90;
  g.prepare();
  let crossed = 0;
  let small = 0;
  let longest = 0;
  // Somebody from the small road sets off right in front of somebody on the large one.
  let rude = 0;
  const { arms } = junction(at!);
  const armOf = (c: (typeof g.traffic.cars)[number]): (typeof arms)[number] | undefined => arms.find((a) => a.line.id === c.line.id && a.start === c.dir < 0);
  const inside = new Set<unknown>();
  for (let t = 0; t < 120; t += 1 / 30) {
    g.update(1 / 30, 0, 0);
    for (const c of g.traffic.cars) {
      if (!c.active || c.ahead?.id !== id) {
        inside.delete(c);
        continue;
      }
      longest = Math.max(longest, c.queued);
      if (c.turn >= 0 && !inside.has(c)) {
        inside.add(c);
        crossed++;
        if (!armOf(c)?.gives) continue;
        small++;
        const close = g.traffic.cars.some((o) => o.active && o !== c && o.turn < 0 && o.ahead?.id === id && armOf(o)?.gives === false && o.v > 4 && o.line.length - armOf(o)!.clear - o.s - o.len / 2 < o.v && c.queued < 10);
        if (close) rude++;
      }
    }
  }
  if (process.env.TELL) console.log(`${crossed} crossed, ${small} of them from the small road, ${rude} right in front of others, longest ${longest.toFixed(1)} s`);
  expect(crossed).toBeGreaterThan(5);
  expect(small).toBeGreaterThan(0);
  expect(rude).toBeLessThanOrEqual(small / 4);
  expect(longest).toBeLessThan(60);
});
