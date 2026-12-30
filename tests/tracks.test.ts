/** Tracks, cycle paths and bus lanes on the plan. */
import { describe, expect, test } from 'vitest';
import { Macro } from '../src/sim/plan/macro';
import type { Line, Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { HALF, lanesOf, laneFor, mixed, motorLanes } from '../src/sim/plan/profile';
import { along, dist, lengthOf } from '../src/sim/plan/shape';
import { junction, ride } from '../src/sim/plan/streets';
import { bend, bends, crossover, easing, masts, railed, terminus, TRAM, trackAt, tracks, tramArms, tramStops } from '../src/sim/plan/tracks';

const SEEDS = (process.env.SEEDS ?? '1,7,31,1234').split(',').map(Number);
/** Sites around the first town that are looked at. */
const R = 5;

/** Every kind of street that trams run through. */
const RAILS: ReadonlySet<string> = new Set(['tram', 'setts']);

/** The tram town closest to the first one, or null. */
function town(m: Macro): [number, number] | null {
  let best: [number, number] | null = null;
  let d = Infinity;
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      if (m.trams(i, j) && i * i + j * j < d) {
        d = i * i + j * j;
        best = [i, j];
      }
    }
  }
  return best;
}

describe.each(SEEDS)('streets of world %i', (seed) => {
  const m = new Macro(seed);

  test('have the same profile whoever asks, and a use for all of their width', () => {
    const again = new Macro(seed);
    for (let j = R; j >= -R; j--) for (let i = R; i >= -R; i--) for (const south of [true, false]) expect(again.profile(i, j, south)).toBe(m.profile(i, j, south));
    for (const [profile, half] of Object.entries(HALF)) {
      const line = { profile, half } as Line;
      let edge = 0;
      // Where the tram shares the lane of the cars its rails lie in the middle of that.
      if (mixed(line)) expect(laneFor(line, 'tram')!.at, profile).toBe(laneFor(line, 'car')!.at);
      for (const l of lanesOf(line)) {
        if (l.use === 'tram' && mixed(line)) continue;
        expect(l.at - l.wide / 2, `${profile} ${l.use}`).toBeGreaterThanOrEqual(edge - 0.101);
        edge = l.at + l.wide / 2;
      }
      expect(edge, profile).toBeLessThanOrEqual(half);
      // A state road has a strip beside its lanes on which nobody drives.
      expect(edge, profile).toBeGreaterThan(half - (profile === 'state' ? 1.05 : 0.3));
    }
    expect(motorLanes('tram')).toBe(1);
    expect(motorLanes('setts')).toBe(1);
    expect(motorLanes('cycle')).toBe(2);
  });

  test('have trams in large towns only, and cycle paths that lead somewhere', () => {
    const kinds = new Map<string, number>();
    for (let j = -R; j <= R; j++) {
      for (let i = -R; i <= R; i++) {
        for (const south of [false, true]) {
          const p = m.profile(i, j, south);
          kinds.set(p, (kinds.get(p) ?? 0) + 1);
          // Along the coast and out in the country there is nothing but these.
          if (p === 'state' || p === 'provincial') continue;
          const l = m.link(i, j, south);
          expect(l.coast).toBe(-1);
          if (RAILS.has(p)) expect(Math.max(l.a.pop, l.b.pop)).toBeGreaterThan(0.7);
          if (p !== 'cycle' && p !== 'road') continue;
          const [a, b] = [[i, j], south ? [i, j + 1] : [i + 1, j]] as const;
          let more = 0;
          for (const [x, y] of [a, b]) for (const q of [m.profile(x!, y!, false), m.profile(x!, y!, true), m.profile(x! - 1, y!, false), m.profile(x!, y! - 1, true)]) if (q === 'cycle' || q === 'road' || RAILS.has(q!)) more++;
          // It counts itself at both ends.
          expect(more, `${i},${j}`).toBeGreaterThan(2);
        }
      }
    }
    if (process.env.TELL) console.log(seed, JSON.stringify([...kinds]));
  });
});

describe.each(SEEDS)('tram town of world %i', (seed) => {
  const plan = new Plan(seed);
  const at = town(plan.macro);
  const lines = new Set<Line>();
  const nodes = new Set<Node>();
  if (at) {
    const [i, j] = at;
    for (const [a, b, south] of [[i, j, false], [i, j, true], [i - 1, j, false], [i, j - 1, true]] as const) {
      for (const l of plan.border(a, b, south).lines) {
        if (!railed(l)) continue;
        lines.add(l);
        for (const n of [l.a, l.b]) nodes.add(n);
      }
    }
    // What meets at an end is only certain with all faces around it.
    for (const n of nodes) plan.around(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
  }

  test('exists', () => {
    expect(at).not.toBeNull();
    expect(lines.size).toBeGreaterThan(10);
  });

  test('has no loose rail ends', () => {
    // Where rails begin and where they end, with the direction of travel.
    const ends: number[][] = [];
    const starts: number[][] = [];
    for (const l of lines) {
      for (const { dir, from, to } of tracks(l)) {
        expect(to - from, `${l.id}`).toBeGreaterThan(2);
        const [s0, s1] = dir > 0 ? [from, to] : [l.length - to, l.length - from];
        starts.push(ride(l, dir, s0, trackAt(l)));
        ends.push(ride(l, dir, s1, trackAt(l)));
      }
      for (const start of [true, false]) {
        const t = terminus(l, start);
        if (!t) continue;
        // Out of the terminus: from the buffers over the switch to the other track.
        const dir = start ? 1 : -1;
        expect(crossover(l, t, t.near)).toBeCloseTo(-trackAt(l), 6);
        expect(crossover(l, t, t.far)).toBeCloseTo(trackAt(l), 6);
        ends.push(ride(l, dir, t.far, trackAt(l)));
        const stop = ride(l, -dir, l.length - t.buffers, trackAt(l));
        starts.push(stop);
        expect(t.far + easing(l, !start), 'room for the switch').toBeLessThan(l.length);
      }
    }
    for (const n of nodes) {
      for (const p of bends(n)) {
        const e = p.length;
        ends.push([p[e - 2]!, p[e - 1]!]);
        starts.push([p[0]!, p[1]!]);
      }
    }
    const meets = (p: number[], all: number[][]): boolean => all.some((q) => dist(p[0]!, p[1]!, q[0]!, q[1]!) < 0.01);
    const edge = (p: number[]): boolean => ![...nodes].some((n) => tramArms(junction(n)).every((a) => lines.has(a.line)) && dist(p[0]!, p[1]!, n.x, n.z) < 24);
    for (const p of starts) expect(meets(p, ends) || edge(p), `nothing leads to ${p[0]!.toFixed(0)},${p[1]!.toFixed(0)}`).toBe(true);
    for (const p of ends) expect(meets(p, starts) || edge(p), `nothing goes on at ${p[0]!.toFixed(0)},${p[1]!.toFixed(0)}`).toBe(true);
  });

  test('has curves that a tram can take', () => {
    let tight = Infinity;
    for (const n of nodes) {
      const arms = tramArms(junction(n));
      for (const a of arms) {
        for (const b of arms) {
          if (a === b) continue;
          const p = bend(a, b);
          // Radius from three points in a row.
          for (let k = 4; k < p.length; k += 2) {
            const [ax, az, bx, bz, cx, cz] = p.slice(k - 4, k + 2) as [number, number, number, number, number, number];
            const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
            if (area > 1e-6) tight = Math.min(tight, (dist(ax, az, bx, bz) * dist(bx, bz, cx, cz) * dist(ax, az, cx, cz)) / (4 * area));
          }
          expect(lengthOf(p)).toBeLessThan(60);
        }
      }
    }
    if (process.env.TELL) console.log(seed, 'tightest curve', tight.toFixed(1));
    expect(tight).toBeGreaterThan(7);
  });

  test('has stops with room for the longest tram, clear of switches, crossings and junctions', () => {
    let stops = 0;
    let ends = 0;
    for (const l of lines) {
      for (const h of tramStops(plan, l)) {
        stops++;
        if (h.last) ends++;
        const s0 = h.s - TRAM / 2;
        const s1 = h.s + TRAM / 2;
        const t = tracks(l).find((q) => q.dir === h.side)!;
        expect(s0).toBeGreaterThanOrEqual(t.from - 0.01);
        expect(s1).toBeLessThanOrEqual(t.to + 0.01);
        for (const start of [true, false]) {
          const e = terminus(l, start);
          if (!e) continue;
          const [near, far] = start ? [e.near, e.far] : [l.length - e.far, l.length - e.near];
          expect(s1 <= near || s0 >= far, 'on the switch').toBe(true);
        }
      }
    }
    expect(stops).toBeGreaterThan(5);
    if (process.env.TELL) console.log(seed, stops, 'stops', ends, 'ends', lines.size, 'lines');
  });

  test('has masts that hold the wire everywhere and stand in nobody’s way', () => {
    for (const l of lines) {
      const all = masts(l);
      all.forEach((s, k) => {
        expect(s).toBeGreaterThan(0);
        expect(s).toBeLessThan(l.length);
        if (k > 0) {
          expect(s - all[k - 1]!).toBeGreaterThan(1.5);
          expect(s - all[k - 1]!).toBeLessThan(31);
        }
        for (const start of [true, false]) {
          const t = terminus(l, start);
          if (!t) continue;
          const u = start ? s : l.length - s;
          expect(u <= t.near || u >= t.far, 'in the switch').toBe(true);
        }
        const [x, z] = along(l.pts, s);
        for (const n of nodes) for (const p of bends(n)) for (let q = 0; q < p.length; q += 2) expect(dist(x, z, p[q]!, p[q + 1]!)).toBeGreaterThan(1.5);
      });
    }
  });

  test('has cycle paths beside the tracks', () => {
    for (const l of lines) if (l.profile !== 'setts') expect(laneFor(l, 'cycle')).not.toBeNull();
  });
});
