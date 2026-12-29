/** The timetable of the car ferries, and what is left of a route when its ship or a berth is gone. */
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { duration, Ferries, LAY, progress, type Call, type Crossing } from '../src/sim/ferries';

/** Straight out, a gentle bend, and straight in. */
const bend: Crossing = { id: 7, from: 1, to: 2, pts: [0, 0, 0, 80, 20, 140, 60, 190, 130, 220, 210, 220, 290, 220] };
const other: Crossing = { id: 8, from: 2, to: 3, pts: [0, 0, 400, 0] };
const length = (p: readonly number[]): number => p.reduce((a, _, k) => (k > 1 && k % 2 === 0 ? a + Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!) : a), 0);
const CYCLE = 2 * (LAY + duration(length(bend.pts) - ARCH.carferry.d - 10));
const STEP = 0.1;

/** Runs for a while and hands on a copy of every step. */
function run(f: Ferries, r: Crossing, from: number, seconds: number, see: (c: Call, t: number) => void, held: (t: number) => boolean = () => false): void {
  for (let k = 0; k * STEP < seconds; k++) {
    const t = from + k * STEP;
    see({ ...f.call(r, t, STEP, held(t))! }, t);
  }
}

const moved = (a: Call, b: Call): number => Math.hypot(a.x - b.x, a.z - b.z);

test('a way takes as long as it says, short or long', () => {
  for (const way of [0, 3, 60, 140, 150, 900]) {
    expect(progress(way, 0)).toBe(0);
    expect(progress(way, duration(way))).toBe(way);
    for (let t = STEP; t < duration(way); t += STEP) expect(progress(way, t) - progress(way, t - STEP), `${way} at ${t}`).toBeGreaterThanOrEqual(-1e-9);
    if (way) expect(progress(way, duration(way) / 2)).toBeCloseTo(way / 2, 6);
  }
});

test('the ferry calls at both berths in turn, and never jumps or turns round', () => {
  const calls: number[] = [];
  let last: Call | null = null;
  run(new Ferries(3), bend, 0, CYCLE * 2, (c) => {
    if (c.berth !== null && c.berth !== last?.berth) calls.push(c.berth);
    if (last) {
      expect(moved(c, last)).toBeLessThan(0.75);
      expect(Math.abs(c.yaw - last.yaw)).toBeLessThan(0.03);
      expect(Math.abs(c.v - last.v)).toBeLessThan(0.05);
    }
    last = c;
  });
  expect(calls.length).toBeGreaterThanOrEqual(4);
  calls.forEach((b, k) => k && expect(b).not.toBe(calls[k - 1]));
});

test('at its berth it lies in front of the edge, in line with the ramp', () => {
  const seen = new Set<number>();
  run(new Ferries(3), bend, 0, CYCLE, (c) => {
    if (c.berth === null) return;
    seen.add(c.berth);
    const out = ARCH.carferry.d / 2 + 5;
    const [x, z, yaw] = c.berth === 1 ? [0, out, 0] : [290 - out, 220, Math.PI / 2];
    expect(c.x).toBeCloseTo(x, 3);
    expect(c.z).toBeCloseTo(z, 3);
    expect(c.yaw).toBeCloseTo(yaw, 3);
  });
  expect(seen.size).toBe(2);
});

test('nobody drives while the ramp is up, and it sails with everybody who came aboard', () => {
  let last: Call | null = null;
  let sailings = 0;
  run(new Ferries(3), bend, 0, CYCLE * 3, (c) => {
    if (c.berth === null) expect(c.ramp).toBe(0);
    if (c.ramp > 0) expect(c.v).toBe(0);
    if (last && c.cars !== last.cars) expect(Math.max(c.ramp, last.ramp)).toBeGreaterThan(0.95);
    if (last && last.berth !== null && c.berth === null) {
      sailings++;
      expect(c.cars).toBeGreaterThanOrEqual(5);
      expect(c.cars).toBeLessThanOrEqual(24);
      expect(c.walkers).toBeGreaterThanOrEqual(6);
      expect(c.cars).toBe(last.cars);
    }
    last = c;
  });
  expect(sailings).toBeGreaterThanOrEqual(5);
});

test('it is where the clock says, whether somebody looked or not', () => {
  const seen = new Ferries(3);
  run(seen, bend, 0, 500, () => {});
  expect(new Ferries(3).call(bend, 500, STEP)).toEqual(seen.call(bend, 500, STEP));
});

test('something in its way makes it stop gently, and it goes on from there', () => {
  const f = new Ferries(3);
  let start = 0;
  while (f.call(bend, start, STEP)!.v < 6.9) start += STEP;
  let last: Call | null = null;
  let far = 0;
  run(f, bend, start + STEP, 60, (c, t) => {
    if (last) {
      expect(moved(c, last)).toBeLessThan(0.75);
      expect(Math.abs(c.v - last.v)).toBeLessThan(0.15);
      if (t > start + 31) far += moved(c, last);
    }
    if (t > start + 9 && t < start + 30) expect(c.v).toBeCloseTo(0, 6);
    last = c;
  }, (t) => t < start + 30);
  expect(far).toBeGreaterThan(20);
});

test('when it gives up a trip it goes back with everybody aboard, and sets out again', () => {
  for (const part of [0.1, 0.35, 0.6, 0.9]) {
    const f = new Ferries(3);
    let t = 0;
    // The first trip that begins while somebody looks.
    while (f.call(bend, t, STEP)!.berth !== 1) t += STEP;
    while (f.call(bend, t, STEP)!.berth === 1) t += STEP;
    const goes = { ...f.call(bend, t, STEP)! };
    t += part * (CYCLE / 2 - LAY);
    expect(f.turn(bend), 'while it moves').toBe(false);
    for (let k = 0; k < 90; k++) f.call(bend, (t += STEP), STEP, true);
    const stood = { ...f.call(bend, t, 0)! };
    expect(stood.v).toBeCloseTo(0, 6);
    expect(f.turn(bend)).toBe(true);
    let last = stood;
    last = { ...f.call(bend, (t += STEP), STEP)! };
    expect(moved(last, stood), 'it does not jump').toBeLessThan(0.05);
    const called: number[] = [];
    run(f, bend, t + STEP, CYCLE * 1.5, (c) => {
      expect(moved(c, last)).toBeLessThan(0.75);
      expect(Math.abs(c.v - last.v)).toBeLessThan(0.15);
      if (c.berth !== null && c.berth !== last.berth) called.push(c.berth);
      if (called.length === 0) expect([c.cars, c.walkers]).toEqual([goes.cars, goes.walkers]);
      if (called.length === 0 && c.berth === null) expect(c.v).toBeLessThanOrEqual(0);
      last = c;
    });
    expect(called.slice(0, 2), `after ${part} of the way`).toEqual([1, 2]);
  }
});

test('when the way back is blocked as well it turns again, with the same people aboard', () => {
  const f = new Ferries(3);
  let t = 0;
  while (f.call(bend, t, STEP)!.berth !== 1) t += STEP;
  while (f.call(bend, t, STEP)!.berth === 1) t += STEP;
  const aboard = (): number[] => {
    const c = f.call(bend, t, 0)!;
    return [c.cars, c.walkers];
  };
  const goes = aboard();
  t += 0.5 * (CYCLE / 2 - LAY);
  for (let n = 0; n < 5; n++) {
    for (let k = 0; k < 90; k++) f.call(bend, (t += STEP), STEP, true);
    const { x, z } = f.call(bend, t, 0)!;
    expect(f.turn(bend)).toBe(true);
    const c = f.call(bend, (t += STEP), STEP)!;
    expect(Math.hypot(c.x - x, c.z - z), 'it does not jump').toBeLessThan(0.05);
    for (let k = 0; k < 40; k++) f.call(bend, (t += STEP), STEP);
    expect(aboard(), `after ${n + 1} turns`).toEqual(goes);
    expect(Math.sign(f.call(bend, t, 0)!.v)).toBe(n % 2 ? 1 : -1);
  }
});

test.each([30, 12, 6])('it stands still before it gets to something %i m ahead', (gap) => {
  const f = new Ferries(3);
  let t = 0;
  while (f.call(bend, t, STEP)!.v < 6.9) t += STEP;
  const { x, z } = f.call(bend, t, 0)!;
  let far = 0;
  for (let k = 0; k < 90; k++) {
    const c = f.call(bend, (t += STEP), STEP, true, gap - far)!;
    far = Math.hypot(c.x - x, c.z - z);
  }
  expect(f.call(bend, t, 0)!.v).toBeCloseTo(0, 6);
  expect(far).toBeLessThan(gap - 1);
});

test('when a berth is gone the ship goes to the other one and stays, from wherever it was', () => {
  for (let at = 0; at < CYCLE; at += CYCLE / 23) {
    for (const [gone, home] of [[1, 2], [2, 1]] as const) {
      const f = new Ferries(3);
      let last: Call = { ...f.call(bend, at, STEP)! };
      f.loseBerth(gone);
      run(f, bend, at, 200, (c) => {
        expect(moved(c, last)).toBeLessThan(0.75);
        if (c.v !== 0) expect(c.ramp).toBe(0);
        last = c;
      });
      expect({ berth: last.berth, ramp: last.ramp, v: last.v, cars: last.cars, left: last.left }).toEqual({ berth: home, ramp: 1, v: 0, cars: 0, left: Infinity });
      expect(f.standing(bend)).toEqual({ open: false, ship: true, from: gone !== 1, to: gone !== 2 });
    }
  }
});

test('with no berth left it stops at sea', () => {
  const f = new Ferries(3);
  let t = 0;
  while (f.call(bend, t, STEP)!.v < 5) t += STEP;
  f.loseBerth(1);
  f.loseBerth(2);
  let last!: Call;
  run(f, bend, t, 60, (c) => (last = c));
  expect([last.v, last.berth, last.ramp]).toEqual([0, null, 0]);
});

test('a berth closes every route that calls there, a ship only its own', () => {
  const f = new Ferries(3);
  expect(f.standing(bend).open && f.standing(other).open).toBe(true);
  f.loseShip(7);
  expect(f.call(bend, 0, STEP)).toBeNull();
  expect(f.standing(bend)).toEqual({ open: false, ship: false, from: true, to: true });
  expect(f.standing(other).open).toBe(true);
  f.loseBerth(2);
  expect(f.standing(other)).toEqual({ open: false, ship: true, from: false, to: true });
  const again = new Ferries(3);
  again.load(JSON.parse(JSON.stringify(f.save())));
  for (const r of [bend, other]) expect(again.standing(r)).toEqual(f.standing(r));
});

test('a ferry that is late is just as late in a run that comes back', () => {
  const f = new Ferries(3);
  let t = 0;
  while (f.call(bend, t, STEP)!.v < 5) t += STEP;
  for (let k = 0; k < 400; k++) f.call(bend, (t += STEP), STEP, true);
  for (let k = 0; k < 100; k++) f.call(bend, (t += STEP), STEP);
  f.call(other, t, STEP);
  const log = JSON.parse(JSON.stringify(f.save())) as ReturnType<Ferries['save']>;
  // The other one is on time.
  expect(log.late!.map((l) => l[0])).toEqual([7]);
  expect(log.late![0]![1]).toBeGreaterThan(35);
  const again = new Ferries(3);
  again.load(log);
  // Put away once more before anybody has asked for it.
  expect(again.save()).toEqual(log);
  for (let k = 0; k < 50; k++) {
    const there = f.call(bend, (t += STEP), STEP)!;
    expect(moved(again.call(bend, t, STEP)!, there)).toBeLessThan(0.1);
  }
  expect(again.save()).toEqual(log);
});

test('two cities do not have the same timetable', () => {
  const at = (seed: number): number => new Ferries(seed).call(bend, 0, 0)!.left;
  expect(new Set([1, 2, 3, 4, 5, 6].map(at)).size).toBeGreaterThan(1);
});
