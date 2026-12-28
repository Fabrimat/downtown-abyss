/** Trams that run: on their tracks, past each other, through the junctions, to their stops and back. */
import { describe, expect, test } from 'vitest';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import type { Line } from '../src/sim/plan/net';
import { away } from '../src/sim/plan/shape';
import { railed, trackAt } from '../src/sim/plan/tracks';
import type { Tram } from '../src/sim/trams';

const SEEDS = (process.env.SEEDS ?? '2,12,15,17').split(',').map(Number);
const SECONDS = Number(process.env.SECONDS ?? 90);
const DT = 1 / 30;

/** The place with tracks that is closest to the middle of a city, on a line that `like` wants. */
function tracksOf(seed: number, like: (l: Line) => boolean = () => true): [Game, Line] | null {
  const g = new Game({ seed, relaxed: true });
  let best: Line | null = null;
  let d = Infinity;
  for (let x = -900; x <= 900; x += 60) {
    for (let z = -900; z <= 900; z += 60) {
      if (Math.hypot(x, z) > d + 90) continue;
      for (const l of g.world.cutter.lines(x, z)) {
        const far = Math.hypot(l.a.x, l.a.z);
        if (!railed(l) || far >= d || !like(l)) continue;
        best = l;
        d = far;
      }
    }
  }
  return best ? [g, best] : null;
}

/** Puts a small hole beside this line, out of everybody's way, and fills the streets around it. */
function visit(g: Game, l: Line): void {
  const k = Math.floor(l.pts.length / 4) * 2;
  const [x, z] = [l.pts[k]!, l.pts[k + 1]!];
  const [dx, dz] = [l.b.x - l.a.x, l.b.z - l.a.z];
  const n = Math.hypot(dx, dz);
  g.hole.x = x - (dz / n) * (l.half + 9);
  g.hole.z = z + (dx / n) * (l.half + 9);
  g.prepare();
}

/** Metres from the middle of the closest track. */
function off(g: Game, x: number, z: number): number {
  let best = Infinity;
  for (const l of g.world.cutter.lines(x, z)) if (railed(l)) best = Math.min(best, Math.abs(away(l.pts, x, z) - trackAt(l)));
  return best;
}

describe.each(SEEDS)('trams of city %i', (seed) => {
  const found = tracksOf(seed);

  test('drive on their tracks, touch nobody, and stand in no junction', () => {
    expect(found).not.toBeNull();
    const [g, line] = found!;
    visit(g, line);
    const still = new Map<Tram, number>();
    const said = new Set<string>();
    const tell = (what: string): void => void said.add(what);
    let driven = 0;
    let most = 0;
    let calls = 0;
    let longest = 0;
    const calling = new Set<Tram>();
    for (let step = 0; step < SECONDS / DT; step++) {
      g.update(DT, 0, 0);
      const now = (step * DT).toFixed(1);
      const on = g.trams.list.filter((t) => t.active);
      most = Math.max(most, on.length);
      for (const t of on) {
        driven += t.v * DT;
        if (t.dwell >= 0 !== calling.has(t)) {
          if (t.dwell >= 0) {
            calls++;
            calling.add(t);
          } else calling.delete(t);
        }
        still.set(t, t.v > 0.05 ? 0 : (still.get(t) ?? 0) + DT);
        longest = Math.max(longest, still.get(t)!);
        for (const p of t.path) {
          if (!p.node || t.at < p.from + 2.5 || t.tail > p.from + p.length - 1) continue;
          if (still.get(t)! > 6) tell(`stands in a junction at ${now}`);
        }
        for (const c of t.coaches) {
          const inside = t.path.some((p) => p.node && t.at > p.from - 1 && t.tail < p.from + p.length + 1);
          if (!inside && !t.path.some((p) => p.back) && off(g, c.box.x, c.box.z) > 0.35) tell(`${off(g, c.box.x, c.box.z).toFixed(2)} m off the track`);
          for (const o of g.traffic.cars) if (o.active && depth(c.box, o.box) > 0.25) tell(`inside a ${o.obj.arch.key} at ${now}, ${t.v.toFixed(1)} and ${o.v.toFixed(1)} m/s, turn ${o.turn.toFixed(1)}`);
          for (const o of g.cycles.list) if (o.active && depth(c.box, o.box) > 0.2) tell(`inside a cyclist at ${now}`);
          for (const o of on) if (o !== t) for (const q of o.coaches) if (depth(c.box, q.box) > 0.1) tell(`inside another tram at ${now}`);
        }
      }
    }
    if (process.env.TELL) process.stderr.write(`\n${seed}: ${most} trams, ${driven.toFixed(0)} m, ${calls} stops, longest stand ${longest.toFixed(0)} s, ${g.traffic.crashes} crashes\n${[...said].slice(0, 12).join('\n')}\n`);
    expect([...said]).toEqual([]);
    expect(most).toBeGreaterThan(0);
    expect(driven).toBeGreaterThan(SECONDS);
  });
});

