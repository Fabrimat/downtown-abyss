/**
 * Every railway belongs to the network, and no road or tram line is a piece that nothing reaches.
 * SEEDS=20 looks at more cities, TELL=1 prints the numbers.
 */
import { expect, test } from 'vitest';
import { Macro } from '../src/sim/plan/macro';
import { ROADS, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { stations } from '../src/sim/plan/rails';
import { railed } from '../src/sim/plan/tracks';

const SEEDS = Number(process.env['SEEDS'] ?? 12);
/** Cities whose lines are really drawn, which takes longer. */
const BUILT = (process.env['BUILT'] ?? '1,2,6,7').split(',').map(Number);
const TELL =Number(process.env['TELL'] ?? 0);
/** Sites on each side of the first town. */
const FAR = 14;

/** Sites that railways connect, and how many links each of these pieces has. A piece at the border of the square may go on. */
function pieces(macro: Macro): { links: number; open: boolean; at: string }[] {
  const seen = new Set<string>();
  const out: { links: number; open: boolean; at: string }[] = [];
  for (let j = -FAR; j <= FAR; j++) {
    for (let i = -FAR; i <= FAR; i++) {
      if (seen.has(`${i},${j}`) || macro.hub(i, j).count === 0) continue;
      const piece = { links: 0, open: false, at: `${i},${j}` };
      const todo: [number, number][] = [[i, j]];
      seen.add(`${i},${j}`);
      while (todo.length > 0) {
        const [x, z] = todo.pop()!;
        if (Math.max(Math.abs(x), Math.abs(z)) > FAR) {
          piece.open = true;
          continue;
        }
        const { arms } = macro.hub(x, z);
        for (const [k, a, b] of [[0, x + 1, z], [1, x, z + 1], [2, x - 1, z], [3, x, z - 1]] as const) {
          if (!arms[k]) continue;
          piece.links += 0.5;
          if (seen.has(`${a},${b}`)) continue;
          seen.add(`${a},${b}`);
          todo.push([a, b]);
        }
      }
      out.push(piece);
    }
  }
  return out;
}

/** Pieces of lines that hang together, and whether each of them ends at the border of what was built. */
function parts(lines: Line[], inner: (x: number, z: number) => boolean): { metres: number; open: boolean; at: string }[] {
  const left = new Set(lines);
  const out: { metres: number; open: boolean; at: string }[] = [];
  for (const first of lines) {
    if (!left.delete(first)) continue;
    const part = { metres: 0, open: false, at: `${first.a.x.toFixed(0)},${first.a.z.toFixed(0)} ${first.kind}` };
    const todo = [first];
    while (todo.length > 0) {
      const l = todo.pop()!;
      part.metres += l.length;
      for (const n of [l.a, l.b]) {
        if (!inner(n.x, n.z)) part.open = true;
        for (const o of n.lines) if (left.delete(o)) todo.push(o);
      }
    }
    out.push(part);
  }
  return out.sort((p, q) => q.metres - p.metres);
}

test.each(BUILT)('city %i as it is built: no loose piece of railway, road or tram line', { timeout: 120_000 }, (seed) => {
  const macro = Macro.prototype as unknown as { connected: unknown; kept: unknown };
  const { connected } = macro;
  // BEFORE=1 counts what there was without the links.
  if (process.env['BEFORE']) macro.connected = macro.kept;
  const plan = new Plan(seed);
  const faces = plan.around(-1500, -1500, 1500, 1500);
  // None was forgotten and made again, or its borders would not be the same objects.
  expect(plan.version).toBe(0);
  // The roads along the links belong to no field alone.
  const found = new Set(faces.flatMap((f) => f.net.lines));
  for (const l of found) for (const n of [l.a, l.b]) for (const o of n.lines) found.add(o);
  const lines = [...found];
  const inner = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < 1200;
  const kinds: [string, (l: Line) => boolean][] = [
    ['railway', (l) => l.kind === 'rail'],
    ['road', (l) => ROADS[l.kind]],
    ['tram', (l) => railed(l)],
  ];
  const loose: string[] = [];
  const told: string[] = [];
  for (const [what, is] of kinds) {
    const all = parts(lines.filter(is), inner);
    // Each large town has trams of its own, which need no more than each other.
    const alone = all.slice(1).filter((p) => !p.open && (what !== 'tram' || p.metres < 400));
    for (const p of alone) loose.push(`${what} of ${p.metres.toFixed(0)} m at ${p.at}`);
    told.push(`${what} ${all.length} pieces, ${alone.length} loose`);
  }
  const stops = faces.reduce((n, f) => n + stations(plan, f).length, 0);
  if (TELL) console.log(`BUILT ${seed}: ${told.join(', ')}, ${stops} stations`);
  macro.connected = connected;
  expect(loose).toEqual([]);
});

test('the railways are the same from wherever one comes, and quickly known', () => {
  const rails = (macro: Macro, i: number, j: number): string => macro.hub(i, j).arms.map(Number).join('');
  for (let seed = 1; seed <= 4; seed++) {
    const here = new Macro(seed);
    const t = performance.now();
    for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) here.hub(i, j);
    const first = performance.now() - t;
    const there = new Macro(seed);
    let most = 0;
    for (let d = 24; d >= 0; d--) {
      const s = performance.now();
      there.hub(d, d);
      there.hub(d, d - 1);
      most = Math.max(most, performance.now() - s);
    }
    if (TELL) console.log(`NETWORK ${seed}: ${first.toFixed(1)} ms for the first town, at most ${most.toFixed(1)} ms for the next one`);
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) expect(rails(here, i, j), `city ${seed} at ${i},${j}`).toBe(rails(there, i, j));
  }
});

test('every railway belongs to one network', () => {
  const lonely: string[] = [];
  const large: number[] = [];
  let links = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const all = pieces(new Macro(seed));
    const most = all.reduce((p, q) => (q.links > p.links ? q : p));
    for (const p of all) {
      links += p.links;
      if (p !== most && !p.open) lonely.push(`${seed}: ${p.links} links at ${p.at}`);
      else large.push(p.links);
    }
    if (TELL) console.log(`NETWORK ${seed}: ${JSON.stringify(all.map((p) => `${p.links}${p.open ? '+' : ''}`))}`);
  }
  if (TELL) console.log(`NETWORK lonely ${lonely.length}, links in all ${links}`);
  expect(lonely).toEqual([]);
});
