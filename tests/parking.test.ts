/** Every space and every pump that the plan writes down is one that a car can drive to and leave again. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Box, depth } from '../src/sim/boxes';
import { FLARE } from '../src/sim/plan/drives';
import { away, inside } from '../src/sim/plan/shape';
import { places } from '../src/sim/plan/stands';
import { laneAt, ride } from '../src/sim/plan/streets';
import { chassis, roll, type Pose } from '../src/sim/steering';
import { Pilot, Traveller, gateOf, type Vehicle, type Way } from '../src/sim/ways';
import { kindOf, meets, nameOf, reachOf, under, yardsOf } from './yards';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 5, 7, 11, 13];
const TELL = process.env['TELL'] === '1';
// Docks are for lorries and have a test of their own.
const all = SEEDS.flatMap((s) => yardsOf(s)).filter((g) => g.yard.stands[0]?.kind !== 'dock');
const cars = all.filter((g) => kindOf(g) !== 'coach');
const vehicle = (key: ArchKey): Vehicle => ({ body: chassis(ARCH[key].d), wide: ARCH[key].w, long: ARCH[key].d });
const boxOf = (p: Pose, v: Vehicle): Box => Object.assign(new Box(), { x: p.x, z: p.z, fx: p.fx, fz: p.fz, hw: v.wide / 2, hd: v.long / 2 });

test('every yard has its places, and nothing but what is parked there stands in them', () => {
  const kinds = new Set<string>();
  const numbers = new Map<number, Set<number>>(SEEDS.map((s) => [s, new Set()]));
  for (const g of all) {
    const { yard, items } = g;
    const ids = numbers.get(g.seed)!;
    const kind = kindOf(g);
    kinds.add(kind);
    if (yard.needs.length > 0 || g.block.office) expect(yard.stands.length, nameOf(g)).toBeGreaterThan(1);
    else if (kind !== 'coach') {
      expect(yard.stands.length, nameOf(g)).toBeGreaterThanOrEqual(6);
      expect(yard.stands.length, nameOf(g)).toBeLessThanOrEqual(11);
      expect(yard.hw * yard.hd * 4, nameOf(g)).toBeLessThan(g.block.area / 3);
    }
    for (const n of [...yard.needs, ...yard.stands.flatMap((s) => s.need ?? [])]) expect(items.some((it) => it.arch.key === n.key && it.x === n.x && it.z === n.z), `${n.key}, ${nameOf(g)}`).toBe(true);
    expect(places(yard, 4.6, 1.9)).toEqual(kind === 'coach' ? [] : yard.stands);
    expect(places(yard, 11, 2.5)).toEqual(kind === 'coach' ? yard.stands : []);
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
  expect([...kinds].sort()).toEqual(expect.arrayContaining(['branch', 'bureau', 'coach', 'cuckoo', 'downtown', 'gnome', 'industrial', 'mall', 'oldtown', 'pan', 'park', 'petrol', 'retail', 'suburbs', 'supermarket', 'tiny', 'topsy', 'village', 'wool']));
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
    for (const g of cars) {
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

test('a search over several steps finds the same way, and no step looks at more than 600 places', () => {
  const v = vehicle('sedan');
  let boxes = 0;
  const counted = Pilot.prototype as unknown as { outside(b: Box): boolean };
  const { outside } = counted;
  counted.outside = function (b) {
    boxes++;
    return outside.call(this, b);
  };
  let [most, whole, long] = [0, 0, 0];
  try {
    for (const g of cars.filter((_, k) => k % 5 === 0)) {
      const { yard } = g;
      const way = g.drives.find((d) => d.way !== 'out')!;
      const off = g.drives.find((d) => d.way !== 'in')!;
      const things = g.items.filter((it) => it.arch.key !== 'fuelroof' && Math.hypot(it.x - yard.x, it.z - yard.z) < 45).map(under);
      const { line, side } = way;
      const [x, z, fx, fz] = ride(line, side, (side > 0 ? way.s : line.length - way.s) - Pilot.before(v.body), laneAt(line, line.lanes - 1));
      for (const s of yard.stands.slice(0, 5)) {
        const place = boxOf(s, v);
        const free = things.filter((b) => depth(place, b) === 0);
        const pilot = new Pilot(yard, v, (b) => meets(free, b));
        for (const [name, search] of [['in', () => pilot.enter({ x, z, fx, fz }, way, s, 'nose')], ['tail', () => pilot.enter({ x, z, fx, fz }, way, s, 'tail')], ['out', () => pilot.leave(s, off, s)]] as const) {
          boxes = 0;
          const once = search();
          const { hindered } = pilot;
          whole = Math.max(whole, boxes);
          let steps = 0;
          let bit: Way | null | undefined;
          do {
            boxes = 0;
            bit = pilot.step(name, search);
            most = Math.max(most, boxes);
            steps++;
          } while (bit === undefined && steps < 50);
          long = Math.max(long, steps);
          expect(bit, nameOf(g)).toEqual(once);
          expect(pilot.hindered, nameOf(g)).toBe(hindered);
        }
      }
    }
  } finally {
    counted.outside = outside;
  }
  if (TELL) console.log(`at once up to ${whole} places, in steps up to ${most}, ${long} steps`);
  expect(whole).toBeGreaterThan(1000);
  expect(most).toBeLessThanOrEqual(600);
  expect(long).toBeLessThan(12);
});

test('the bay of a coach has room for its way in and its way out', { timeout: 240_000 }, () => {
  const v: Vehicle = { body: chassis(12), wide: 2.55, long: 12 };
  const radius = 1 / v.body.curve;
  const bays = SEEDS.flatMap((s) => yardsOf(s, 1000, 6)).filter((g) => kindOf(g) === 'coach');
  const wrong = new Set<string>();
  for (const g of bays) {
    const { yard } = g;
    const [s] = yard.stands as [(typeof yard.stands)[number]];
    expect(yard.stands.length).toBe(1);
    expect([s.long, s.wide]).toEqual([13, 3.2]);
    expect(g.drives.map((d) => d.way).sort()).toEqual(['in', 'out']);
    const things = g.items.filter((it) => Math.hypot(it.x - yard.x, it.z - yard.z) < 45).map(under);
    for (const d of g.drives) {
      // From its place it swings over into the lane: a curve, a straight piece and the same curve back. The way in is that in reverse.
      const gate = gateOf(d);
      const over = (s.x - gate.x) * gate.nx + (s.z - gate.z) * gate.nz + d.line.half - laneAt(d.line, d.line.lanes - 1);
      const on = d.way === 'out' ? 1 : -1;
      const fits = (turn: number, first: number): boolean => {
        const straight = (over - 2 * radius * (1 - Math.cos(turn))) / Math.sin(turn);
        if (straight < 0) return false;
        const p: Pose = { x: s.x, z: s.z, fx: s.fx, fz: s.fz };
        for (const [long, curve] of [[first, 0], [radius * turn, -1], [straight, 0], [radius * turn, 1]] as const) {
          for (let k = 0; k < 60; k++) {
            // The road is to the left of whoever stands there.
            roll(p, v.body, (on * long) / 60, curve * v.body.curve);
            if (meets(things, boxOf(p, v))) return false;
            for (const [f, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
              const x = p.x + (p.fx * v.long * f) / 2 - (p.fz * v.wide * w) / 2;
              const z = p.z + (p.fz * v.long * f) / 2 + (p.fx * v.wide * w) / 2;
              const deep = away(d.line.pts, x, z) - d.line.half;
              const u = Math.abs((x - gate.x) * gate.ux + (z - gate.z) * gate.uz);
              const [dx, dz] = [x - yard.x, z - yard.z];
              const inside = Math.abs(dx * yard.ux + dz * yard.uz) <= yard.hw && Math.abs(dz * yard.ux - dx * yard.uz) <= yard.hd;
              if (deep > 0.12 && !inside && u > gate.half + FLARE * Math.max(0, 1 - deep / gate.walk) + 0.35) return false;
            }
          }
        }
        return true;
      };
      if (![0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9].some((turn) => [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4].some((first) => fits(turn, first)))) wrong.add(`${d.way}: ${nameOf(g)}`);
    }
  }
  expect([...wrong]).toEqual([]);
  expect(bays.length).toBeGreaterThan(5);
});

/** Drives all of a way in small steps, the same as in the game, and looks at what the vehicle touches. */
function drive(way: Way, v: Vehicle, things: readonly Box[], what: string, wrong: string[]): Pose {
  const t = new Traveller();
  t.start(way);
  let touched = '';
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
    // A corner may come a little closer between two looks of the driver.
    if (!touched && meets(things, boxOf(t, v), 0.03)) touched = `${t.x.toFixed(1)},${t.z.toFixed(1)}`;
  }
  if (touched) wrong.push(`touches something at ${touched}: ${what}`);
  return { x: t.x, z: t.z, fx: t.fx, fz: t.fz };
}
