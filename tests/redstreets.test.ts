/**
 * The red of the bicycles has no gaps: a cycle street goes through a crossing in one piece at every angle,
 * and a cycle path reaches the box in which bicycles wait.
 */
import { describe, expect, test } from 'vitest';
import { CYCLING, Painter, paintLine, paintNode } from '../src/sim/plan/ground';
import { Plan } from '../src/sim/plan/plan';
import { laneFor } from '../src/sim/plan/profile';
import { along } from '../src/sim/plan/shape';
import { clearance, junction } from '../src/sim/plan/streets';
import { boxAt } from '../src/sim/plan/waiting';
import type { Line, Node } from '../src/sim/plan/net';

const SEEDS = [1, 3, 4, 7];
const R = 2000;
const FAR = 100_000;

/** All red pieces that the line and node painters lay, in world coordinates. */
function red(paint: (g: Painter) => void): number[][] {
  const g = new Painter(-FAR, -FAR, FAR * 2);
  paint(g);
  const out: number[][] = [];
  for (let q = 0; q < g.polys.length; q += 5 + g.polys[q]! * 2) {
    if (g.polys[q + 3] === CYCLING) out.push(g.polys.slice(q + 5, q + 5 + g.polys[q]! * 2).map((v) => v - FAR));
  }
  return out;
}

function inside(p: readonly number[], x: number, z: number): boolean {
  let [plus, minus] = [false, false];
  for (let k = 0; k < p.length; k += 2) {
    const j = (k + 2) % p.length;
    const c = (p[j]! - p[k]!) * (z - p[k + 1]!) - (p[j + 1]! - p[k + 1]!) * (x - p[k]!);
    if (c > 1e-6) plus = true;
    if (c < -1e-6) minus = true;
  }
  return !(plus && minus);
}

/** Direction in which a line leaves a node, at so many metres from it. */
function from(l: Line, n: Node, s: number): [number, number, number, number] {
  const start = l.a === n;
  const [x, z, dx, dz] = along(l.pts, start ? s : l.length - s);
  return start ? [x, z, dx, dz] : [x, z, -dx, -dz];
}

describe.each(SEEDS)('red of world %i', (seed) => {
  const plan = new Plan(seed);
  const lines = [...new Set(plan.around(-R, -R, R, R).flatMap((f) => plan.lines(f)))];

  test('a cycle street goes through its crossings without a gap', () => {
    const nodes = new Set(lines.filter((l) => l.guests).flatMap((l) => [l.a, l.b]));
    const holes: string[] = [];
    let n = 0;
    let bent = 0;
    for (const node of nodes) {
      const arms = node.lines.filter((l) => l.guests);
      if (arms.length !== 2) continue;
      const [a, b] = arms as [Line, Line];
      const pieces = red((g) => {
        paintNode(g, node, plan.areaOf);
        for (const l of arms) paintLine(g, l, plan.areaOf);
      });
      n++;
      const [, , ax, az] = from(a, node, 0);
      const [, , bx, bz] = from(b, node, 0);
      if (ax * bx + az * bz > -Math.cos(0.05)) bent++;
      const bad: string[] = [];
      const need = (x: number, z: number): void => {
        if (!pieces.some((p) => inside(p, x, z))) bad.push(`${x.toFixed(1)},${z.toFixed(1)}`);
      };
      const half = Math.min(a.half, b.half) - 0.2;
      for (const l of arms) {
        const end = Math.min(clearance(l, l.a === node) + 3, l.length / 2);
        for (let s = 0; s <= end; s += 0.25) {
          const [x, z, dx, dz] = from(l, node, s);
          for (let o = -half; o <= half; o += 0.25) need(x - dz * o, z + dx * o);
        }
      }
      // Around the node itself, between the square ends of the two arms, on the outer side of the bend.
      const [mx, mz] = [-(ax + bx), -(az + bz)];
      const m = Math.hypot(mx, mz);
      if (m > 0.02) {
        const [nx, nz] = [az, -ax];
        const side = nx * mx + nz * mz > 0 ? 1 : -1;
        const [px, pz] = [-bz * -1, bx * -1];
        const other = px * mx + pz * mz > 0 ? 1 : -1;
        for (let t = 0; t <= 1; t += 0.125) {
          const ux = nx * side * (1 - t) + px * other * t;
          const uz = nz * side * (1 - t) + pz * other * t;
          const d = Math.hypot(ux, uz);
          for (let r = 0.1; r <= half; r += 0.25) need(node.x + (ux / d) * r, node.z + (uz / d) * r);
        }
      }
      if (bad.length > 0) holes.push(`${bad.length} places at ${bad[0]} by the node ${node.x.toFixed(0)},${node.z.toFixed(0)}`);
    }
    console.info(`seed ${seed}: ${n} crossings of a cycle street, ${bent} of them bent`);
    expect(holes).toEqual([]);
  });

  test('a way for cycles alone has no wedge where one piece of it ends and the next one begins', () => {
    const nodes = new Set(lines.filter((l) => l.kind === 'route').flatMap((l) => [l.a, l.b]));
    const holes: string[] = [];
    let [n, worst] = [0, 0];
    for (const node of nodes) {
      const ways = node.lines.filter((l) => l.kind === 'route');
      if (ways.length !== 2) continue;
      const [a, b] = ways as [Line, Line];
      const [, , ax, az] = from(a, node, 0);
      const [, , bx, bz] = from(b, node, 0);
      const bend = Math.acos(Math.min(1, Math.max(-1, -(ax * bx + az * bz))));
      const pieces = red((g) => {
        paintNode(g, node, plan.areaOf);
        for (const l of ways) paintLine(g, l, plan.areaOf);
      });
      n++;
      let bad = 0;
      const half = Math.min(a.half, b.half) - 0.3;
      for (const l of ways) {
        for (let s = 0; s <= Math.min(5, l.length / 2); s += 0.2) {
          const [x, z, dx, dz] = from(l, node, s);
          for (let o = -half; o <= half; o += 0.2) if (!pieces.some((p) => inside(p, x - dz * o, z + dx * o))) bad++;
        }
      }
      if (bad > 0) {
        worst = Math.max(worst, bend);
        holes.push(`${node.x.toFixed(0)},${node.z.toFixed(0)} roads ${node.lines.length - 2}`);
      }
    }
    console.info(`seed ${seed}: ${n} joints of ways for cycles, ${holes.length} with a gap, sharpest ${((worst * 180) / Math.PI).toFixed(0)} degrees`);
    expect(holes.slice(0, 8)).toEqual([]);
  });

  test('a cycle path reaches the box in front of a light', () => {
    const holes: string[] = [];
    let n = 0;
    for (const l of lines) {
      const lane = laneFor(l, 'cycle');
      if (!lane || l.guests) continue;
      for (const start of [true, false]) {
        const node = start ? l.a : l.b;
        const j = junction(node);
        const deep = boxAt(l, start);
        if (j.through || j.arms.length < 3 || j.rail || deep <= 0 || l.length - clearance(l, true) - clearance(l, false) < deep + 12) continue;
        const c = clearance(l, start);
        const pieces = red((g) => paintLine(g, l, plan.areaOf));
        n++;
        // Traffic keeps right: the path of those who arrive.
        for (let s = c + 1; s < c + deep + 8; s += 0.2) {
          const [x, z, dx, dz] = from(l, node, s);
          for (const d of [-0.5, 0, 0.5]) {
            const o = -(lane.at + d * (lane.wide - 0.9));
            const [px, pz] = [x - dz * o, z + dx * o];
            if (!pieces.some((p) => inside(p, px, pz))) holes.push(`${px.toFixed(1)},${pz.toFixed(1)}`);
          }
        }
      }
    }
    console.info(`seed ${seed}: ${n} boxes`);
    expect(holes.slice(0, 10)).toEqual([]);
  });
});
