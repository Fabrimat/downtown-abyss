/** Every space and every pump that the plan writes down is one that a car can drive to and leave again. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Box, depth } from '../src/sim/boxes';
import { inside } from '../src/sim/plan/shape';
import { places } from '../src/sim/plan/stands';
import { laneAt, ride } from '../src/sim/plan/streets';
import { chassis, type Pose } from '../src/sim/steering';
import { Pilot, Traveller, type Vehicle, type Way } from '../src/sim/ways';
import { kindOf, meets, nameOf, reachOf, under, yardsOf } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 5, 7, 11];
const TELL = process.env['TELL'] === '1';
// Docks are for lorries and have a test of their own.
const all = SEEDS.flatMap((s) => yardsOf(s)).filter((g) => g.yard.stands[0]?.kind !== 'dock');
const vehicle = (key: ArchKey): Vehicle => ({ body: chassis(ARCH[key].d), wide: ARCH[key].w, long: ARCH[key].d });
const boxOf = (p: Pose, v: Vehicle): Box => Object.assign(new Box(), { x: p.x, z: p.z, fx: p.fx, fz: p.fz, hw: v.wide / 2, hd: v.long / 2 });

test('every yard has its places, and nothing but what is parked there stands in them', () => {
  const kinds = new Set<string>();
  const numbers = new Map<number, Set<number>>(SEEDS.map((s) => [s, new Set()]));
  for (const g of all) {
    const { yard, items } = g;
    const ids = numbers.get(g.seed)!;
    kinds.add(kindOf(g));
    expect(yard.stands.length, nameOf(g)).toBeGreaterThan(1);
    expect(yard.needs.length, nameOf(g)).toBeGreaterThan(0);
    for (const n of [...yard.needs, ...yard.stands.flatMap((s) => s.need ?? [])]) expect(items.some((it) => it.arch.key === n.key && it.x === n.x && it.z === n.z), `${n.key}, ${nameOf(g)}`).toBe(true);
    expect(places(yard, 4.6, 1.9)).toEqual(yard.stands);
    expect(places(yard, 11, 2.5)).toEqual([]);
    for (const s of yard.stands) {
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      expect(inside(g.block.pts, s.x, s.z)).toBe(true);
      expect(Math.hypot(s.fx, s.fz)).toBeCloseTo(1, 6);
      const b = boxOf(s, vehicle('sedan'));
      const there = items.filter((it) => it.arch.key !== 'fuelroof' && depth(b, under(it)) > 0);
      if (s.taken) expect(there.map((it) => it.arch.cat), `${s.kind} at ${s.x},${s.z}, ${nameOf(g)}`).toEqual(['vehicles']);
      else expect(there.map((it) => it.arch.key), `${s.kind} at ${s.x},${s.z}, ${nameOf(g)}`).toEqual([]);
    }
  }
  expect([...kinds].sort()).toEqual(['mall', 'petrol', 'retail', 'supermarket']);
});

test('what is written down is the same on every device', () => {
  // Only square roots are exact everywhere.
  const used = [...readFileSync('src/sim/plan/stands.ts', 'utf8').matchAll(/Math\.(\w+)/g)].map((m) => m[1]!);
  expect(used.filter((f) => !['sqrt', 'abs', 'min', 'max', 'floor', 'ceil', 'round', 'sign'].includes(f))).toEqual([]);
});

describe('ways to the places and back', () => {
  test.each(['car', 'sedan', 'taxi'] as const)('a %s gets into them and out again', { timeout: 300_000 }, (key) => {
    const v = vehicle(key);
    const wrong: string[] = [];
    let not = 0;
    let n = 0;
    let tails = 0;
    let most = 0;
    let spent = 0;
    for (const g of all) {
      const { yard } = g;
      const way = g.drives.find((d) => d.way !== 'out')!;
      const off = g.drives.find((d) => d.way !== 'in')!;
      const still = g.items.filter((it) => it.arch.key !== 'fuelroof' && Math.hypot(it.x - yard.x, it.z - yard.z) < reachOf(yard));
      for (const s of yard.stands) {
        n++;
        const place = boxOf(s, v);
        // Whatever is parked in this place has left.
        const things = still.map(under).filter((b) => depth(place, b) === 0);
        const pilot = new Pilot(yard, v, (b) => meets(things, b));
        const { line, side } = way;
        const at = (side > 0 ? way.s : line.length - way.s) - Pilot.before(v.body);
        const [x, z, fx, fz] = ride(line, side, at, laneAt(line, line.lanes - 1));
        const t0 = performance.now();
        // Nobody goes in where they do not get out again. Whoever cannot turn round in the lane goes in in reverse.
        const from = { x, z, fx, fz };
        let into = pilot.enter(from, way, s);
        if (into && !into.tail && !pilot.leave(s, off, s)) into = s.kind === 'space' ? pilot.enter(from, way, s, 'tail') : null;
        const what = `${s.kind} at ${s.x.toFixed(0)},${s.z.toFixed(0)}, ${nameOf(g)}`;
        if (!into) {
          not++;
          // The longer ones have no room to turn at the end of the lane.
          if (key === 'car') wrong.push(`in: ${what}`);
          continue;
        }
        const end = drive(into, v, things, what, wrong);
        expect(Math.hypot(end.x - s.x, end.z - s.z), what).toBeLessThan(0.02);
        expect(Math.abs(end.fx * s.fx + end.fz * s.fz), what).toBeGreaterThan(0.9999);
        if (into.tail) tails++;
        const out = pilot.leave(end, off, s);
        spent += performance.now() - t0;
        most = Math.max(most, performance.now() - t0);
        if (!out) {
          wrong.push(`out: ${into.tail ? 'tail first ' : ''}${what}`);
          continue;
        }
        const back = drive(out, v, things, what, wrong);
        // In its lane, along the road, and not yet on the pavement when it looks for a gap.
        const l = off.line;
        const [ox, oz, ofx, ofz] = ride(l, off.side, off.side > 0 ? off.s : l.length - off.s, laneAt(l, l.lanes - 1));
        const [dx, dz] = [back.x - ox, back.z - oz];
        expect(Math.abs(-dx * ofz + dz * ofx), what).toBeLessThan(0.05);
        expect(back.fx * ofx + back.fz * ofz, what).toBeGreaterThan(0.9999);
        expect(out.brink, what).toBeGreaterThan(0);
        expect(out.brink, what).toBeLessThan(out.long - 6);
      }
    }
    if (TELL) console.log(`${key}: ${n} places, ${not} left out, ${tails} tail first, ${(spent / n).toFixed(2)} ms each, at most ${most.toFixed(1)}\n${wrong.join('\n')}`);
    expect(wrong).toEqual([]);
    expect(not / n).toBeLessThan(0.16);
    expect(n).toBeGreaterThan(80);
  });
});

/** Drives all of a way in small steps, the same as in the game, and looks at what the vehicle touches. */
function drive(way: Way, v: Vehicle, things: readonly Box[], what: string, wrong: string[]): Pose {
  const t = new Traveller();
  t.start(way);
  let touched = false;
  while (!t.done) {
    const { x, z, fx, fz } = t;
    const { gear } = t;
    const by = t.step(0.05, v.body);
    // The rear axle only rolls.
    const dx = t.x - t.fx * v.body.rear - x + fx * v.body.rear;
    const dz = t.z - t.fz * v.body.rear - z + fz * v.body.rear;
    const [mx, mz] = [fx + t.fx, fz + t.fz];
    if (by > 0.04 && t.gear === gear) expect(Math.abs(dx * mz - dz * mx), what).toBeLessThan(0.002);
    if (by > 0 && t.gear === gear) expect(Math.sign(dx * mx + dz * mz), what).toBe(gear);
    touched ||= meets(things, boxOf(t, v), 0.03);
  }
  if (touched) wrong.push(`touches something: ${what}`);
  return { x: t.x, z: t.z, fx: t.fx, fz: t.fz };
}
