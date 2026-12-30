import { describe, expect, it } from 'vitest';
import { Box, cover, depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { faults } from '../src/sim/plan/check';
import { Cutter } from '../src/sim/plan/chunk';
import { CYCLING, STRIP } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Line, type Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { first } from '../src/sim/plan/routes';
import { along, away, inside } from '../src/sim/plan/shape';
import { WALK } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';
import { massFor } from './places';

const SEEDS = [1, 7, 11, 21];
const WIDE = 7;

/** Whatever stands on the ways for cycles where they cross the pavement of a road. */
function onWay(cutter: Cutter, n: Node): string[] {
  const out: string[] = [];
  const reach = Math.max(...n.lines.filter((q) => ROADS[q.kind]).map((q) => q.half)) + WALK;
  for (const l of n.lines) {
    if (l.kind !== 'route') continue;
    for (const cx of [-1, 0, 1]) {
      for (const cz of [-1, 0, 1]) {
        for (const it of cutter.cut(Math.floor(n.x / CH) + cx, Math.floor(n.z / CH) + cz).items) {
          // The wires of the trams hang high above it.
          if (it.folk || it.hung || Math.hypot(it.x - n.x, it.z - n.z) > reach * 1.5) continue;
          if (away(l.pts, it.x, it.z) < l.half) out.push(`${it.arch.key} at ${it.x.toFixed(1)},${it.z.toFixed(1)}`);
        }
      }
    }
  }
  return out;
}

/** The faces of a city with a way for cycles, and all such ways in them. */
function routes(seed: number): { plan: Plan; faces: [number, number][]; lines: Line[] } {
  const plan = new Plan(seed);
  const faces: [number, number][] = [];
  const lines = new Set<Line>();
  for (let j = -WIDE; j < WIDE; j++) for (let i = -WIDE; i < WIDE; i++) if (plan.macro.route(i, j)) faces.push([i, j]);
  // The neighbours as well: only then everything is there that meets at the border.
  for (const [i, j] of faces) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const l of plan.lines(plan.face(i + a, j + b))) if (l.kind === 'route') lines.add(l);
  return { plan, faces, lines: [...lines] };
}

describe('ways for cycles', () => {
  it.each(SEEDS)('are where the large plan wants them, and lead from road to road in city %i', (seed) => {
    const { plan, faces, lines } = routes(seed);
    expect(faces.length).toBeGreaterThan(2);
    for (const [i, j] of faces) {
      const f = plan.face(i, j);
      expect(faults(f), `face ${i},${j}`).toEqual([]);
      expect(f.net.lines.some((l) => l.kind === 'route'), `face ${i},${j}`).toBe(true);
    }
    for (const l of lines) {
      for (const n of [l.a, l.b]) {
        const on = n.lines.filter((q) => q.kind === 'route').length;
        expect(on > 1 || n.lines.some((q) => ROADS[q.kind]), `loose end at ${n.x.toFixed(0)},${n.z.toFixed(0)}`).toBe(true);
        // Trains do not cross them.
        expect(n.lines.some((q) => q.kind === 'rail')).toBe(false);
      }
    }
  });

  it('stay out of the water, but for the bridges over the streams that join it', () => {
    const wet: string[] = [];
    for (const seed of SEEDS) {
      const { plan, faces } = routes(seed);
      for (const [i, j] of faces) {
        const f = plan.face(i, j);
        const rivers = f.net.lines.filter((l) => l.kind === 'river');
        for (const l of f.net.lines) {
          if (l.kind !== 'route') continue;
          for (let s = 0; s <= l.length; s += 4) {
            const [x, z] = along(l.pts, s);
            if (rivers.some((r) => ![r.a, r.b].some((n) => n === l.a || n === l.b) && away(r.pts, x, z) < r.half + l.half)) wet.push(`city ${seed} at ${x.toFixed(0)},${z.toFixed(0)}`);
          }
        }
      }
    }
    expect(wet).toEqual([]);
  });

  it.each(SEEDS)('have nothing standing on them where they cross a pavement in city %i', (seed) => {
    const { plan, lines } = routes(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const nodes = new Set(lines.flatMap((l) => [l.a, l.b]).filter((n) => n.lines.some((q) => ROADS[q.kind] && q.kind !== 'lane')));
    expect(nodes.size).toBeGreaterThan(0);
    expect([...nodes].flatMap((n) => onWay(cutter, n))).toEqual([]);
  });

  it('are red without a gap from the middle of a road they cross to the far side of its pavement, at every angle', () => {
    const grey: string[] = [];
    let slant = 0;
    for (const seed of SEEDS) {
      const { plan, lines } = routes(seed);
      const cutter = new Cutter(plan, new Land(plan));
      const red = (x: number, z: number): boolean => {
        const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
        const { polys: p } = cutter.cut(cx, cz);
        const [px, pz] = [x - cx * CH, z - cz * CH];
        let top = -1;
        let colour = 0;
        for (let q = 0; q < p.length; q += 5 + p[q]! * 2) {
          // The lines that are painted on it do not count.
          if (p[q + 1]! < top || p[q + 1]! > STRIP || !inside(p.slice(q + 5, q + 5 + p[q]! * 2), px, pz)) continue;
          top = p[q + 1]!;
          colour = p[q + 3]!;
        }
        return colour === CYCLING;
      };
      for (const l of lines) {
        for (const n of [l.a, l.b]) {
          const road = n.lines.find((q) => ROADS[q.kind]);
          if (!road || n.lines.filter((q) => q.kind === 'route').length < 2) continue;
          const start = l.a === n;
          const [, , dx, dz] = along(l.pts, start ? 0 : l.length);
          const [, , rx, rz] = along(road.pts, road.a === n ? 0 : road.length);
          const steep = Math.abs(dx * rz - dz * rx);
          if (steep < 0.9) slant++;
          for (let s = 0.5; s < Math.min((road.half + 4) / Math.max(0.5, steep) + 3, l.length / 2); s += 0.5) {
            const [x, z, ux, uz] = along(l.pts, start ? s : l.length - s);
            for (const o of [-0.8, 0, 0.8]) if (!red(x - uz * l.half * o, z + ux * l.half * o)) grey.push(`city ${seed} at ${x.toFixed(0)},${z.toFixed(0)}, ${s} m along, ${o}`);
          }
        }
      }
    }
    expect(grey).toEqual([]);
    expect(slant).toBeGreaterThan(0);
  });
});

describe('those who ride there', () => {
  it('cross the roads without touching a car, and nobody waits for ever', { timeout: 280_000 }, () => {
    const seed = 21;
    const { faces, plan } = routes(seed);
    // A road that such a way crosses, and one where it ends.
    const nodes = [...new Set(faces.flatMap(([i, j]) => plan.lines(plan.face(i, j)).filter((l) => l.kind === 'route').flatMap((l) => [l.a, l.b])))].filter((n) => n.lines.some((l) => ROADS[l.kind]));
    const places = [nodes.find((n) => first(n)), nodes.find((n) => n.lines.filter((l) => l.kind === 'route').length === 1)].filter((n) => n !== undefined);
    expect(places.length).toBeGreaterThan(0);
    const over = new Set<string>();
    const hits: string[] = [];
    const strays: string[] = [];
    let longest = 0;
    let held = 0;
    let who = '';
    for (const at of places) {
      // The hole waits beside the road, out of everybody's way.
      const way = at.lines.find((l) => l.kind === 'route')!;
      const [hx, hz] = along(way.pts, way.a === at ? Math.min(40, way.length / 2) : Math.max(way.length - 40, way.length / 2));
      const game = new Game({ seed, x: hx + 9, z: hz + 9, mass: massFor(0.85), mode: 'sated' });
      game.range = 110;
      game.prepare();
      const still = new Map<object, number>();
      const boxes = [new Box(), new Box()] as const;
      for (let t = 0; t < 90; t += 1 / 30) {
        game.hunger = 90;
        game.attention = 0;
        game.mass = massFor(0.85);
        game.update(1 / 30, 0, 0);
        if (game.choice) game.decline();
        for (const k of game.traffic.cars) {
          if (k.active && k.line.kind === 'route') strays.push(k.obj.arch.key);
          // Cars that wait where the way crosses. Those that are parked or at a light of their own do not count.
          const s = k.active && k.v < 0.1 && k.ahead === at ? (still.get(k) ?? 0) + 1 / 30 : 0;
          still.set(k, s);
          held = Math.max(held, s);
        }
        for (const c of game.cycles.list) {
          const s = c.active && c.v < 0.1 ? (still.get(c) ?? 0) + 1 / 30 : 0;
          still.set(c, s);
          if (s > longest) {
            longest = s;
            const end = c.dir > 0 ? c.line.b : c.line.a;
            const j = game.world.cutter.junction(end);
            who = `${c.line.kind} to ${c.next?.kind ?? '-'}, ${(c.line.length - c.s).toFixed(1)} m before the end, turn ${c.turn.toFixed(1)}, rails ${j.rail}, light ${j.signal}, trams ${game.trams.ways(end).length}, stuck ${c.stuck.toFixed(0)}`;
          }
          if (!c.active || c.turn < 0 || (c.line.kind !== 'route' && c.next?.kind !== 'route')) continue;
          over.add(`${at.id} ${c.born} ${game.cycles.list.indexOf(c)}`);
          for (const k of game.traffic.cars) {
            if (!k.active || Math.hypot(k.obj.x - c.obj.x, k.obj.z - c.obj.z) > 9) continue;
            const d = depth(cover(k.obj, boxes[0]), cover(c.obj, boxes[1]));
            if (d > 0.1) hits.push(`${k.obj.arch.key} ${d.toFixed(2)} deep at ${t.toFixed(1)} s, v ${k.v.toFixed(1)}`);
          }
        }
      }
    }
    if (process.env['TELL']) console.log(`${places.length} places, ${over.size} rode over, longest wait ${longest.toFixed(0)} s (${who}), of a car ${held.toFixed(0)} s, ${hits.length} touches`, hits.slice(0, 5));
    expect(strays).toEqual([]);
    expect(hits).toEqual([]);
    expect(over.size).toBeGreaterThan(3);
    expect(longest).toBeLessThan(45);
    expect(held).toBeLessThan(45);
  });
});
