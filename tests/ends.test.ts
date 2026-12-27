/** Nothing just stops: every road goes on or ends in a turning circle, every railway at its buffers. */
import { expect, test } from 'vitest';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Line, type Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { TRACK } from '../src/sim/plan/rails';
import { along, away } from '../src/sim/plan/shape';
import { TURN, turning } from '../src/sim/plan/streets';
import { reach } from '../src/sim/plan/yards';
import { CH } from '../src/sim/terrain';

/** Near the start and far away, in many worlds. More with SURVEY=200. */
const SEEDS = [1, 7, 11, 31, 334, 1234, ...Array.from({ length: Number(process.env.SURVEY ?? 10) }, (_, k) => 2000 + k)];

test('no road and no railway ends in nothing', () => {
  const bad: string[] = [];
  let circles = 0;
  let buffers = 0;
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const far = seed % 2 ? [0, 0] : [((seed * 7919) % 2001) - 1000, ((seed * 104729) % 2001) - 1000];
    const [ci, cj] = far as [number, number];
    // One ring more than is looked at, so that nothing is missing on the far side of a border.
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) plan.face(ci + i, cj + j);
    const nodes = new Set<Node>();
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const l of plan.lines(plan.face(ci + i, cj + j))) {
          nodes.add(l.a);
          nodes.add(l.b);
        }
      }
    }
    for (const n of nodes) {
      const at = `seed ${seed} at ${n.x.toFixed(0)},${n.z.toFixed(0)}`;
      const roads = n.lines.filter((l) => ROADS[l.kind]);
      const rails = n.lines.filter((l) => l.kind === 'rail');
      if (rails.length === 1) {
        buffers++;
        if (roads.length > 0) bad.push(`${at}: rails run into a road`);
        const [line] = rails as [Line];
        const y = line.layout;
        // In a large station every track has its own, some metres before the hall. The rest have them at the very end.
        const ends = y ? y.lanes.map((l) => ({ s: reach(line, l)[y.end > 0 ? 1 : 0], off: l.off })) : [{ s: line.a === n ? 0 : line.length, off: 0 }];
        if (y && y.end !== (line.b === n ? 1 : -1)) bad.push(`${at}: the station ends on the wrong side`);
        for (const e of ends) {
          const [px, pz, dx, dz] = along(line.pts, e.s);
          const [x, z] = [px - dz * e.off, pz + dx * e.off];
          const { items } = cutter.cut(Math.floor(x / CH), Math.floor(z / CH));
          const near = items.some((it) => it.arch.key === 'buffers' && Math.hypot(it.x - x, it.z - z) < 2);
          // Close to the border of a square they may stand in the next one.
          const inner = [x, z].every((v) => Math.abs(v / CH - Math.round(v / CH)) * CH > 1);
          if (inner && !near) bad.push(`${at}: rails without buffers`);
        }
      }
      if (roads.length === 1) {
        circles++;
        if (!turning(n)) bad.push(`${at}: a ${roads[0]!.kind} ends at rails`);
        if (roads[0]!.length < TURN) bad.push(`${at}: a stump of ${roads[0]!.length.toFixed(0)} m`);
        // The circle needs dry and free ground all around.
        const around = new Set(n.lines.flatMap((l) => [l.left, l.right]).flatMap((b) => (b ? b.ring.map((s) => s.line) : [])));
        for (const l of around) {
          if (l === roads[0] || l.kind === 'edge') continue;
          if (away(l.pts, n.x, n.z) < l.half + TURN) bad.push(`${at}: the circle lies on a ${l.kind}`);
        }
      }
    }
  }
  expect(bad).toEqual([]);
  // There are some of both, or the test would prove nothing.
  expect(circles).toBeGreaterThan(20);
  expect(buffers).toBeGreaterThan(5);
}, 240_000);

test('roads cross a railway as a whole, and railways meet only where they cross', () => {
  const bad: string[] = [];
  let crossings = 0;
  let railways = 0;
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) plan.face(i, j);
    const nodes = new Set<Node>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const l of plan.lines(plan.face(i, j))) nodes.add(l.a).add(l.b);
    for (const n of nodes) {
      const at = `seed ${seed} at ${n.x.toFixed(0)},${n.z.toFixed(0)}`;
      /** The way out along a line. */
      const out = (l: Line): [number, number] => {
        const [, , dx, dz] = along(l.pts, l.a === n ? 0 : l.length);
        return l.a === n ? [dx, dz] : [-dx, -dz];
      };
      const cos = (a: Line, b: Line): number => out(a)[0] * out(b)[0] + out(a)[1] * out(b)[1];
      const rails = n.lines.filter((l) => l.kind === 'rail');
      const roads = n.lines.filter((l) => ROADS[l.kind]);
      if (rails.length === 0) continue;
      // Whoever comes along one of them finds another straight ahead. The last one ends at its buffers.
      if (rails.length > 1) for (const r of rails) if (!rails.some((q) => q !== r && cos(q, r) < -0.97)) bad.push(`${at}: a railway runs into another one, or has a corner`);
      if (rails.length > 2) railways++;
      if (roads.length === 0) continue;
      crossings++;
      if (rails.length !== 2 || roads.length !== 2) bad.push(`${at}: ${roads.length} roads meet ${rails.length} railways`);
      else {
        const [rx, rz] = out(rails[0]!);
        const [ax, az] = out(roads[0]!);
        const [bx, bz] = out(roads[1]!);
        if ((ax * rz - az * rx) * (bx * rz - bz * rx) > 0) bad.push(`${at}: the road does not go on at the other side`);
        const bend = 180 - (Math.acos(cos(roads[0]!, roads[1]!)) * 180) / Math.PI;
        if (bend > 35) bad.push(`${at}: the road bends on the rails, ${bend.toFixed(0)} degrees`);
        for (const l of roads) if (Math.abs(cos(l, rails[0]!)) > 0.77) bad.push(`${at}: ${l.kind} crosses at a sharp angle`);
        const [dx, dz] = out(rails[0]!);
        const { arms } = cutter.junction(n);
        // Cars stop, and the barriers stand, clear of a train on either track.
        for (const a of arms) if (Math.abs((a.dx * dz - a.dz * dx) * a.clear) < TRACK + 2) bad.push(`${at}: the barriers stand on the rails`);
      }
    }
  }
  expect(bad).toEqual([]);
  expect(crossings).toBeGreaterThan(50);
  expect(railways).toBeGreaterThan(3);
}, 240_000);

test('what stands in a square does not depend on what is known around it', () => {
  const bad: string[] = [];
  let looked = 0;
  for (const seed of [1, 7, 11, 334, 1234, 2001]) {
    const known = new Plan(seed);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) known.face(i, j);
    const all = new Cutter(known, new Land(known));
    const squares = new Set<string>();
    // Squares in the middle of blocks where a corner looks different while the other side of a border is unknown.
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const f = known.face(i, j);
      for (const b of f.net.blocks) {
        const own = Math.floor(b.id / 16384);
        const open = (n: Node): boolean => n.lines.filter((l) => ROADS[l.kind] && (l.left === b || l.right === b || Math.floor(l.id / 16384) === own)).length === 1;
        if (!b.ring.some((s) => [s.line.a, s.line.b].some((n) => open(n) !== turning(n) && !n.lines.some((l) => l.kind === 'rail')))) continue;
        for (let k = 0; k < b.pts.length; k += 2) squares.add(`${Math.floor(b.pts[k]! / CH)},${Math.floor(b.pts[k + 1]! / CH)}`);
      }
    }
    for (const at of [...squares].slice(0, 40)) {
      const [cx, cz] = at.split(',').map(Number) as [number, number];
      const plan = new Plan(seed);
      const tell = (c: Cutter): string => c.cut(cx, cz).items.map((i) => `${i.arch.key} ${i.x.toFixed(2)} ${i.z.toFixed(2)}`).join();
      if (tell(new Cutter(plan, new Land(plan))) !== tell(all)) bad.push(`seed ${seed} square ${cx},${cz}`);
      looked++;
    }
  }
  expect(looked).toBeGreaterThan(20);
  expect(bad).toEqual([]);
}, 240_000);

test('the road up a mountain leaves a real road, and ends in a turning circle at the top', () => {
  const bad: string[] = [];
  let up = 0;
  let wild = 0;
  for (const seed of SEEDS) {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        if (!plan.macro.massif(i, j)) continue;
        const at = `seed ${seed}, mountain ${i},${j}`;
        const climb = plan.macro.climb(i, j);
        if (!climb) {
          wild++;
          continue;
        }
        up++;
        const { path } = climb;
        const lanes = plan.face(i, j).net.lines.filter((l) => l.climb && ROADS[l.kind]);
        // Every metre of it belongs to the streets, so cars and people can use it.
        for (let k = 0; k < path.length; k += 14) if (!lanes.some((l) => away(l.pts, path[k]!, path[k + 1]!) < 0.6)) bad.push(`${at}: a stretch that belongs to no street`);
        const ends = [...new Set(lanes.flatMap((l) => [l.a, l.b]))];
        const feet = ends.filter((n) => n.lines.some((l) => l.kind === 'link'));
        for (const n of feet) plan.around(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
        if (feet.length !== 1 || cutter.junction(feet[0]!).arms.length < 3) bad.push(`${at}: no junction at the foot`);
        const tops = ends.filter((n) => turning(n));
        if (tops.length !== 1 || Math.hypot(tops[0]!.x - path[path.length - 2]!, tops[0]!.z - path[path.length - 1]!) > 1) bad.push(`${at}: no turning circle at the top`);
      }
    }
  }
  expect(bad).toEqual([]);
  expect(up).toBeGreaterThan(20);
  expect(wild).toBeLessThan(up * 0.1);
}, 240_000);
