/**
 * Who needs a road has one: every station, near the middle of a city and far outside. TELL=1
 * prints how many stations there are and how far their ways are, SEEDS=1,2 picks the cities.
 */
import { describe, expect, test } from 'vitest';
import { Cutter } from '../src/sim/plan/chunk';
import { GATE } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { footway } from '../src/sim/plan/rails';
import { along, away, cross } from '../src/sim/plan/shape';
import { entrance } from '../src/sim/plan/yards';
import { CH } from '../src/sim/terrain';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,4,5,6').split(',').map(Number);
/** Faces to each side of the middle of what is looked at. */
const FACES = Number(process.env['FACES'] ?? 3);
const TELL = !!process.env['TELL'];

/** Is something that nobody can walk over between two places? */
function barred(lines: readonly Line[], ax: number, az: number, bx: number, bz: number): boolean {
  return lines.some((l) => {
    if (l.kind !== 'rail' && l.kind !== 'river' && l.kind !== 'shore') return false;
    for (let k = 2; k < l.pts.length; k += 2) if (cross(ax, az, bx, bz, l.pts[k - 2]!, l.pts[k - 1]!, l.pts[k]!, l.pts[k + 1]!)) return true;
    return false;
  });
}

/** Do the roads lead on from here to one that goes out of the face? */
function leads(from: Line): boolean {
  const seen = new Set([from]);
  const todo = [from];
  while (todo.length > 0) {
    const l = todo.pop()!;
    if (l.kind === 'link') return true;
    for (const n of [l.a, l.b]) {
      for (const q of n.lines) {
        if (!ROADS[q.kind] || seen.has(q)) continue;
        seen.add(q);
        todo.push(q);
      }
    }
  }
  return false;
}

/** Parts of a larger place that are reached from its yard, and houses that stand in the water. */
const NO_ROAD = new Set(['chimney', 'silo', 'tank', 'gazebo', 'gantry', 'quaycrane', 'yardcrane', 'stilthouse', 'washhouse', 'windmill', 'station', 'terminus', 'reactor', 'turbinehall']);
/** Metres between the middle of a house and the kerb of its road. */
const DOOR = 45;

describe.each(SEEDS)('city %i', (seed) => {
  test('farms, harbours, food and all other houses have a road close by', () => {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const bad: string[] = [];
    let looked = 0;
    for (let k = 0; k < 70; k++) {
      const cx = ((k * 37) % 81) - 40;
      const cz = ((k * 71 + (k >> 5)) % 81) - 40;
      const mine = cutter.cut(cx, cz).items.filter((it) => (it.arch.cat === 'buildings' && !NO_ROAD.has(it.arch.key)) || it.arch.key === 'foodtruck');
      if (mine.length === 0) continue;
      const [x0, z0] = [(cx + 0.5) * CH, (cz + 0.5) * CH];
      const lines = [...new Set(plan.around(x0 - 80, z0 - 80, x0 + 80, z0 + 80).flatMap((f) => plan.lines(f)))].filter((l) => away(l.pts, x0, z0) < 110);
      for (const it of mine) {
        looked++;
        const near = lines.some((l) => {
          // One comes to a service area from the motorway.
          if (!(ROADS[l.kind] || l.service) || away(l.pts, it.x, it.z) - l.half > DOOR) return false;
          for (let s = 0; s <= l.length; s += 3) {
            const [x, z] = along(l.pts, s);
            if (Math.hypot(x - it.x, z - it.z) - l.half <= DOOR && !barred(lines, it.x, it.z, x, z)) return true;
          }
          return false;
        });
        if (!near) bad.push(`${seed}: ${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}, ${cutter.areaAt(it.x, it.z) ?? 'water'}`);
      }
    }
    expect(bad).toEqual([]);
    expect(looked).toBeGreaterThan(60);
  });

  test('every station has a way to a road that leads somewhere', () => {
    const plan = new Plan(seed);
    const cutter = new Cutter(plan, new Land(plan));
    const bad: string[] = [];
    const ways: Record<'loop' | 'terminal' | 'stop', number[]> = { loop: [], terminal: [], stop: [] };
    // Half of the cities are looked at far away from the start.
    const [ci, cj] = seed % 2 ? [0, 0] : [((seed * 7919) % 201) - 100, ((seed * 104729) % 201) - 100];
    for (let i = ci - FACES; i < ci + FACES; i++) {
      for (let j = cj - FACES; j < cj + FACES; j++) {
        const f = plan.face(i, j);
        for (const l of f.net.lines) {
          const s = cutter.stop(l);
          if (s === null) continue;
          const y = l.layout;
          if (!y) {
            const [x, z] = along(l.pts, s);
            const at = `${seed}: stop at ${x.toFixed(0)},${z.toFixed(0)}`;
            const way = footway(l, s);
            if (!way) {
              bad.push(`${at} has no way`);
              continue;
            }
            ways.stop.push(way[1] - way[0]);
            const n = way[0] === 0 ? l.a : l.b;
            if (!n.lines.filter((q) => ROADS[q.kind]).some(leads)) bad.push(`${at}: its street leads nowhere`);
            continue;
          }
          const [x, z] = entrance(l);
          const at = `${seed}: station ${y.end} at ${x.toFixed(0)},${z.toFixed(0)}`;
          if (!y.gate) {
            bad.push(`${at} has no way`);
            continue;
          }
          const { pts, line, s: on } = y.gate;
          const [ex, ez] = [pts[2]!, pts[3]!];
          const d = Math.hypot(ex - x, ez - z) - line.half;
          ways[y.end ? 'terminal' : 'loop'].push(d);
          if (Math.hypot(pts[0]! - x, pts[1]! - z) > 0.01) bad.push(`${at}: the way begins somewhere else`);
          if (d > GATE) bad.push(`${at}: the road is ${d.toFixed(0)} m away`);
          if (!ROADS[line.kind] || away(line.pts, ex, ez) > 0.1 || on > line.length) bad.push(`${at}: no road where the way ends`);
          else if (!leads(line)) bad.push(`${at}: its road leads nowhere`);
          const lines = plan.around(x - 60, z - 60, x + 60, z + 60).flatMap((q) => plan.lines(q));
          if (barred(lines, pts[0]!, pts[1]!, ex, ez)) bad.push(`${at}: rails or water on the way`);
          // No walls stand on it.
          for (let k = 1; k < 8; k++) {
            const [px, pz] = [x + ((ex - x) * k) / 8, z + ((ez - z) * k) / 8];
            for (const it of cutter.cut(Math.floor(px / CH), Math.floor(pz / CH)).items) {
              if (it.arch.cat !== 'buildings' || it.arch.key === 'station' || it.arch.key === 'terminus') continue;
              if (Math.hypot(it.x - px, it.z - pz) < Math.min(it.arch.w * it.sx, it.arch.d * it.sz) / 2) bad.push(`${at}: ${it.arch.key} on the way`);
            }
          }
        }
      }
    }
    if (TELL) for (const [what, d] of Object.entries(ways)) console.log(`STATIONS ${seed} ${what} ${d.length}: ${d.sort((a, b) => a - b).map((v) => v.toFixed(0)).join(' ')}`);
    expect(bad).toEqual([]);
    expect(ways.loop.length + ways.terminal.length + ways.stop.length).toBeGreaterThan(0);
  });
});
