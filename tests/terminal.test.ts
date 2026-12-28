/** Container terminals: near enough, on a straight quay with free water, with a road, and with a siding from the network. SEEDS=20 looks at more cities. */
import { expect, test } from 'vitest';
import { faults } from '../src/sim/plan/check';
import { Macro, TERMINAL } from '../src/sim/plan/macro';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { stations } from '../src/sim/plan/rails';
import { along, away, inside } from '../src/sim/plan/shape';

const SEEDS = Number(process.env['SEEDS'] ?? 24);
const TELL = Number(process.env['TELL'] ?? 0);

test('most cities have a container terminal within a fair distance', () => {
  const far: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const macro = new Macro(seed);
    let best = Infinity;
    for (let j = -8; j <= 8; j++) {
      for (let i = -8; i <= 8; i++) {
        for (const south of [false, true]) {
          const l = macro.link(i, j, south);
          if (l.large) best = Math.min(best, Math.hypot(...macro.at(l, l.coast)));
        }
      }
    }
    far.push(best);
  }
  far.sort((a, b) => a - b);
  if (TELL) console.log('TERMINALS', far.map((d) => (d / 1000).toFixed(1)).join(' '));
  expect(far[Math.floor(SEEDS / 2)]).toBeLessThan(3500);
  expect(far.filter((d) => d < 6000).length / SEEDS).toBeGreaterThan(0.8);
});

test('a terminal has its quay, its road and a goods yard on its siding', { timeout: 120_000 }, () => {
  const bad: string[] = [];
  let n = 0;
  for (let seed = 1; seed <= SEEDS / 2; seed++) {
    const plan = new Plan(seed);
    const { macro } = plan;
    let left = 2;
    for (let j = -6; j <= 6; j++) {
      for (let i = -6; i <= 6; i++) {
        for (const south of [false, true]) {
          const l = macro.link(i, j, south);
          if (!l.large || left <= 0) continue;
          left--;
          n++;
          const f = plan.face(i, j);
          const say = (what: string): void => void bad.push(`city ${seed}, field ${i},${j} ${south ? 'south' : 'east'}: ${what}`);
          for (const e of faults(f)) say(e);
          const [cx, cz] = macro.at(l, l.coast);
          const q = macro.quay(cx, cz)!;
          const place = (a: number, v: number): [number, number] => [q.x + q.ux * a * q.large + q.vx * v, q.z + q.uz * a * q.large + q.vz * v];
          const area = (a: number, v: number): string => {
            const [x, z] = place(a, v);
            const b = f.net.blocks.find((c) => inside(c.pts, x, z));
            return b ? f.area.get(b.id)! : 'none';
          };
          // Free water in front of all of it, and one piece of ground behind.
          for (let a = 20; a < TERMINAL.quay - 20; a += 40) {
            for (const v of [3, 60, 100]) if (area(a, v) !== 'water') say(`${area(a, v)} ${v} m out at ${a}`);
            for (const v of [-3, -80, -150]) if (area(a, v) !== 'harbour') say(`${area(a, v)} ${-v} m behind the quay at ${a}`);
          }
          const rails = f.net.lines.filter((k) => k.kind === 'rail');
          const [ex, ez] = place(TERMINAL.quay - 60, -TERMINAL.siding);
          const siding = rails.find((k) => away(k.pts, ex, ez) < 2);
          if (!siding) {
            say('no siding');
            continue;
          }
          // Trains come in from the junction and end at buffers beside the containers, on a straight stretch far enough from it.
          const y = siding.layout;
          if (!y?.goods) {
            say('no goods yard');
            continue;
          }
          if (f.net.lines.filter((k) => k.layout?.goods).length !== 1) say('more than one goods yard');
          // What is built on a block, and which stations there are, follows from these numbers.
          if ([...f.net.lines, ...f.net.blocks].some((k) => k.id > siding.id)) say('the goods yard moves the numbers of others');
          if (y.end !== (siding.b.lines.some((k) => k !== siding && k.kind === 'rail') ? -1 : 1)) say('the buffers stand at the wrong end');
          if (stations(plan, f).some(([k]) => k === siding)) say('people wait in the goods yard');
          for (let s = 0; s <= siding.length; s += 20) {
            const [px, pz, dx, dz] = along(siding.pts, s);
            if (Math.abs(dx * q.vx + dz * q.vz) > 0.01) say(`the goods yard is not beside the quay at ${s}`);
            const out = (px - dz * y.house * 10 - q.x) * q.vx + (pz + dx * y.house * 10 - q.z) * q.vz;
            if (Math.abs(out + TERMINAL.siding - 10) > 1) say(`the containers stand on the wrong side at ${s}`);
          }
          const hub = macro.hub(i, j);
          if (hub.yard !== (south ? 1 : 0)) say('the junction does not know its goods yard');
          const from = y.end > 0 ? siding.a : siding.b;
          if (Math.hypot(from.x - hub.x, from.z - hub.z) < 150) say('a train that waits for the yard stands in the junction');
          // The network may go on in the fields next to it.
          const { x, z } = macro.hub(i, j);
          plan.around(x - 300, z - 300, x + 300, z + 300);
          const seen = new Set([siding]);
          for (const k of seen) for (const m of [k.a, k.b]) for (const o of m.lines) if (o.kind === 'rail') seen.add(o);
          if ([...seen].reduce((s, k) => s + k.length, 0) < 900) say('the siding leads nowhere');
          if (![...seen].some((k) => [k.a, k.b].some((m) => m.lines.some((o) => ROADS[o.kind])))) say('the siding crosses no road');
        }
      }
    }
  }
  if (TELL) console.log(`TERMINALS ${n} looked at, ${bad.length} faults\n${bad.slice(0, 40).join('\n')}`);
  expect(n).toBeGreaterThan(SEEDS / 4);
  expect(bad).toEqual([]);
});
