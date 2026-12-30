/**
 * Trams that run: on their tracks, past everybody else, through the junctions, to their stops and back, and
 * what becomes of them without a wire. SEEDS=1,2 picks cities, SECONDS makes it longer, TELL=1 prints the numbers.
 */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import { parseFrozen } from '../src/sim/frozen';
import { Game } from '../src/sim/game';
import type { Line, Node } from '../src/sim/plan/net';
import { along, away } from '../src/sim/plan/shape';
import { bends, easing, railed, terminus, trackAt, tramStops } from '../src/sim/plan/tracks';
import { mixed } from '../src/sim/plan/profile';
import { WORLD } from '../src/save';
import { signalPhase } from '../src/sim/signals';
import { chassis } from '../src/sim/steering';
import type { Tram } from '../src/sim/trams';
import { State, type Obj } from '../src/sim/world';
import { clear, massFor } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,2,17').split(',').map(Number);
const SECONDS = Number(process.env['SECONDS'] ?? 70);
const DT = 1 / 30;

interface Place {
  readonly seed: number;
  readonly line: Line;
}

/** The line with tracks that is closest to the middle of a city and is what `like` wants. */
function closest(seed: number, like: (l: Line, g: Game) => boolean = () => true): Place | null {
  const g = new Game({ seed });
  let best: Line | null = null;
  let d = Infinity;
  for (let x = -900; x <= 900; x += 60) {
    for (let z = -900; z <= 900; z += 60) {
      if (Math.hypot(x, z) > d + 90) continue;
      for (const l of g.world.cutter.lines(x, z)) {
        if (!railed(l)) continue;
        for (const n of [l.a, l.b]) g.world.cutter.junction(n);
        const far = Math.hypot(l.a.x, l.a.z);
        if (far >= d || !like(l, g)) continue;
        best = l;
        d = far;
      }
    }
  }
  return best && { seed, line: best };
}

/** A small hole beside the middle of a line, behind the houses. */
function visit({ seed, line }: Place, out = 20): { g: Game; line: Line } {
  const [x, z, dx, dz] = along(line.pts, line.length / 2);
  const g = new Game({ seed, x: x - dz * (line.half + out), z: z + dx * (line.half + out), mass: massFor(0.85), mode: 'sated' });
  g.range = 110;
  g.prepare();
  let same: Line | null = null;
  for (const l of g.world.cutter.lines(x, z)) if (l.id === line.id) same = l;
  return { g, line: same! };
}

/** The same without anybody else. */
function quiet(p: Place): { g: Game; line: Line } {
  const v = visit(p);
  clear(v.g);
  for (const c of [...v.g.cycles.list]) if (c.active) {
    v.g.traffic.saddles.vanish(c.obj);
    v.g.cycles.release(c);
    v.g.world.destroy(c.obj);
  }
  send(v.g);
  return v;
}

/** Sends all trams away. */
function send(g: Game): void {
  for (const t of g.trams.list) {
    for (const c of t.coaches) g.world.destroy(c.obj);
    t.coaches = [];
    t.active = false;
  }
}

/** Only the trams, the wires and those who are thrown about, with an hour in which nobody new comes. */
function drive(g: Game, seconds: number, each: (time: number) => unknown = () => undefined): void {
  const env = { x: g.hole.x, z: g.hole.z, r: g.hole.r, time: g.time, range: 110, tick: g.tick, railClosed: () => false };
  Object.assign(g.trams, { timer: 1e6 });
  for (let t = 0; t < seconds; t += DT) {
    env.time += DT;
    env.tick++;
    g.trams.update(DT, env);
    g.world.wires.update(DT);
    if (each(env.time) === true) return;
  }
}

/** Metres from the middle of the closest track. */
function off(g: Game, x: number, z: number): number {
  let best = Infinity;
  for (const l of g.world.cutter.lines(x, z)) if (railed(l)) best = Math.min(best, Math.abs(away(l.pts, x, z) - trackAt(l)));
  return best;
}

const inside = (t: Tram, by = 0): boolean => t.path.some((p) => p.node && t.at > p.from + 2 + by && t.tail < p.from + p.length - by);

describe.each(SEEDS)('trams of city %i', (seed) => {
  test('drive on their tracks, touch nobody, pass no red light and stand in no junction', { timeout: 280_000 }, () => {
    const place = closest(seed);
    expect(place).not.toBeNull();
    const { g } = visit(place!);
    const still = new Map<Tram, number>();
    const entered = new Set<unknown>();
    const said = new Set<string>();
    let driven = 0;
    let most = 0;
    let junctions = 0;
    let longest = 0;
    for (let step = 0; step < SECONDS / DT; step++) {
      g.hunger = 90;
      g.update(DT, 0, 0);
      const tell = (what: string): void => void said.add(`${(step * DT).toFixed(1)} s: ${what}`);
      const on = g.trams.list.filter((t) => t.active);
      most = Math.max(most, on.length);
      for (const t of on) {
        driven += t.v * DT;
        still.set(t, t.v > 0.05 ? 0 : (still.get(t) ?? 0) + DT);
        longest = Math.max(longest, still.get(t)!);
        if (inside(t, 0.6) && still.get(t)! > 6) tell('stands in a junction');
        t.path.forEach((p, k) => {
          if (!p.node || !p.bound || entered.has(p)) return;
          entered.add(p);
          junctions++;
          // One that had to be promised together with the junction before it follows no light.
          if (k > 1 && t.path[k - 1]!.length < t.len) return;
          const j = g.world.cutter.junction(p.node);
          const n = j.arms.findIndex((a) => a.line === p.line && a.start === p.dir < 0);
          if (j.signal && step > 30 && g.world.lit(p.node, n) && signalPhase(seed, p.node.id, g.time) !== j.arms[n]!.group) tell('passes a red light');
          if (j.rail && g.trains.closed(p.node)) tell('passes closed barriers');
        });
        for (const { box } of t.coaches) {
          // On the switch and in a curve it is between two of them.
          if (!inside(t, -1) && !t.path.some((p) => p.back) && off(g, box.x, box.z) > 0.35) tell(`${off(g, box.x, box.z).toFixed(2)} m off the track`);
          for (const o of g.traffic.cars) if (o.active && depth(box, o.box) > 0.25) tell(`inside a ${o.obj.arch.key}, ${t.v.toFixed(1)} and ${o.v.toFixed(1)} m/s, turn ${o.turn.toFixed(1)}`);
          for (const o of g.cycles.list) if (o.active && depth(box, o.box) > 0.2) tell('inside a cyclist');
          for (const o of on) if (o !== t) for (const q of o.coaches) if (depth(box, q.box) > 0.1) tell('inside another tram');
          for (const r of g.trains.list) if (r.active) for (const c of r.cars) if (Math.hypot(c.x - box.x, c.z - box.z) < 4) tell('meets a train');
        }
      }
    }
    if (process.env['TELL']) process.stderr.write(`\nTRAMS ${seed}${said.size > 0 ? ' FAULTS' : ''}:${most} at once, ${driven.toFixed(0)} m, ${junctions} junctions, longest stand ${longest.toFixed(0)} s, ${g.traffic.crashes} crashes\n${[...said].slice(0, 12).join('\n')}\n`);
    expect([...said].slice(0, 5)).toEqual([]);
    expect(most).toBeGreaterThan(1);
    expect(driven).toBeGreaterThan(SECONDS * 2);
  });
});

describe('at a stop', () => {
  const place = closest(17, (l, g) => tramStops(g.plan, l).some((s) => !s.last))!;

  test('people get on and off, and nobody drives past the open doors', { timeout: 120_000 }, () => {
    const { g, line } = visit(place);
    send(g);
    const stop = tramStops(g.plan, line).find((s) => s.side > 0)!;
    const t = g.trams.launch(line, 1, stop.s - 4)!;
    expect(t.len).toBeCloseTo(20, 5);
    const before = t.coaches.map((c) => c.obj.riders);
    let opened = 0;
    let past = 0;
    let served = false;
    let out = 0;
    for (let k = 0; k < 40 / DT && !served; k++) {
      g.hunger = 90;
      const was = g.traffic.cars.filter((c) => c.active && c.line === line && c.dir === 1 && c.turn < 0 && c.s + c.len / 2 < t.path[0]!.lead + t.tail - 1);
      const had = t.coaches.reduce((n, c) => n + c.obj.riders, 0);
      g.update(DT, 0, 0);
      if (t.dwell < 0) {
        served = opened > 0;
        continue;
      }
      opened += DT;
      if (t.coaches.reduce((n, c) => n + c.obj.riders, 0) < had) out++;
      for (const c of was) if (c.line === line && c.s + c.len / 2 > t.path[0]!.lead + t.tail) past++;
    }
    expect(served).toBe(true);
    expect(opened).toBeGreaterThan(4);
    expect(out).toBeGreaterThan(0);
    expect(past).toBe(0);
    expect(before.length).toBe(3);
    // The middle of it is where the stop is.
    const [x, z] = along(line.pts, stop.s);
    expect(Math.hypot(t.coaches[1]!.box.x - x, t.coaches[1]!.box.z - z)).toBeLessThan(trackAt(line) + 1.5);
  });

  test('those who wait get in', { timeout: 120_000 }, () => {
    const { g, line } = visit(place);
    send(g);
    const h = [...g.world.chunks.values()].flatMap((c) => c.halts).find((q) => q.kind === 'tram' && q.line === line && q.side === 1)!;
    expect(h).toBeDefined();
    const people = g.people as unknown as { slot(): object; stand(w: object, h: object): boolean };
    for (let k = 0; k < 3; k++) people.stand(people.slot(), h);
    const waiting = g.people.list.filter((w) => w.halt === h);
    expect(waiting.length).toBeGreaterThan(2);
    const t = g.trams.launch(line, 1, h.s - 4)!;
    let got = 0;
    for (let k = 0; k < 30 / DT && got < 3; k++) {
      g.hunger = 90;
      const riders = t.coaches.map((c) => c.obj.riders);
      g.update(DT, 0, 0);
      t.coaches.forEach((c, n) => (got += Math.max(0, c.obj.riders - riders[n]!)));
    }
    expect(got).toBeGreaterThanOrEqual(3);
  });
});

test('at the end of the line the driver changes cabs, one tram after the other', { timeout: 120_000 }, () => {
  const place = closest(17, (l) => terminus(l, true) !== null || terminus(l, false) !== null)!;
  const { g, line } = quiet(place);
  const end = terminus(line, false) ?? terminus(line, true)!;
  const dir = end.start ? -1 : 1;
  const t = g.trams.launch(line, dir, line.length - end.buffers - 8)!;
  const nose = t.coaches[0]!.obj;
  let turned = false;
  let closestToBuffers = Infinity;
  drive(g, 60, () => {
    const [x, z] = along(line.pts, end.start ? end.buffers : line.length - end.buffers);
    if (!turned) closestToBuffers = Math.min(closestToBuffers, Math.hypot(nose.x - x, nose.z - z));
    turned ||= t.coaches.at(-1)!.obj === nose;
    return turned && inside(t);
  });
  expect(turned).toBe(true);
  expect(closestToBuffers).toBeGreaterThan(ARCH.tramcab.d / 2);
  // On the right hand track by now, with the other cab in front.
  expect(t.path.some((p) => p.dir === -dir)).toBe(true);
  expect([t.coaches[0]!.face, t.coaches.at(-1)!.face]).toEqual([1, -1]);
  expect(t.coaches.map((c) => c.obj.arch.key)).toEqual(['tramcab', 'tramcar', 'tramcab']);
});

test('only one tram at a time goes to the end of a line', { timeout: 120_000 }, () => {
  const place = closest(17, (l) => terminus(l, true) !== null || terminus(l, false) !== null)!;
  const { g, line } = quiet(place);
  const end = terminus(line, false) ?? terminus(line, true)!;
  const dir = end.start ? -1 : 1;
  // The other one comes along the road before this one.
  const node = end.start ? line.b : line.a;
  const road = node.lines.find((l) => l !== line && railed(l))!;
  const way = road.b === node ? 1 : -1;
  const one = g.trams.launch(line, dir, line.length - end.buffers - 8)!;
  const two = g.trams.launch(road, way, easing(road, way > 0) + 21)!;
  let waited = false;
  let left = Infinity;
  let came = Infinity;
  let time = 0;
  drive(g, 90, () => {
    time += DT;
    if (one.zone === -1 && two.zone !== -1) came = Math.min(came, time);
    if (one.zone === -1 && time > 5) left = Math.min(left, time);
    if (one.zone !== -1) expect(two.zone).toBe(-1);
    waited ||= two.v === 0 && one.zone !== -1;
    for (const a of one.coaches) for (const b of two.coaches) expect(depth(a.box, b.box)).toBeLessThan(0.1);
    return came < Infinity && two.coaches[0]!.face === 1 && time > came + 25;
  });
  expect(waited).toBe(true);
  expect(left).toBeLessThan(60);
  expect(came).toBeGreaterThanOrEqual(left);
  expect(came).toBeLessThan(90);
});

/** A mast between the two tracks, `on` of the way along a line. */
function mast(g: Game, line: Line, on: number): Obj {
  const [x, z] = along(line.pts, line.length * on);
  let best: Obj | null = null;
  let d = Infinity;
  for (const c of g.world.chunks.values()) {
    for (const o of c.objs) {
      if (!o || o.arch !== ARCH.trammast || Math.hypot(o.x - x, o.z - z) >= d || away(line.pts, o.x, o.z) > 0.5) continue;
      best = o;
      d = Math.hypot(o.x - x, o.z - z);
    }
  }
  return best!;
}

describe('without a wire', () => {
  const place = closest(12, (l, g) => l.length > 60 && g.world.cutter.junction(l.b).arms.filter((a) => railed(a.line)).length === 2)!;

  test('a tram stops before the place, outside of the junction, and everybody gets out', { timeout: 120_000 }, () => {
    const { g, line } = quiet(place);
    const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
    const next = t.path[2]!.line;
    g.world.destroy(mast(g, next, 0.5));
    drive(g, 40);
    expect(t.v).toBe(0);
    expect(inside(t)).toBe(false);
    expect(t.path.find((p) => p.from <= t.at && p.from + p.length > t.at - 3)!.line).toBe(line);
    expect(t.coaches.map((c) => c.obj.riders)).toEqual([1, 1, 1]);
  });

  test('it is still down in a run that is taken up again', { timeout: 120_000 }, () => {
    const { g, line } = quiet(place);
    g.world.destroy(mast(g, line, 0.5));
    g.trams.launch(line, 1, easing(line, true) + 21);
    // Trams are not in the save, but the masts that are gone are.
    const from = parseFrozen(JSON.parse(JSON.stringify(g.freeze(WORLD))), WORLD)!;
    const back = new Game({ seed: 1, from });
    back.range = 110;
    back.prepare();
    clear(back);
    send(back);
    const [x, z] = along(line.pts, line.length / 2);
    const same = [...back.world.cutter.lines(x, z)].find((l) => l.id === line.id)!;
    const t = back.trams.launch(same, 1, easing(same, true) + 21)!;
    expect(t.path[0]!.cuts.length).toBeGreaterThan(0);
    drive(back, 25);
    expect(t.v).toBe(0);
    expect(t.coaches.map((c) => c.obj.riders)).toEqual([1, 1, 1]);
  });

  test('one that was right below it rolls out of a junction first',{ timeout: 120_000 }, () => {
    const { g, line } = quiet(place);
    const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
    drive(g, 60, () => {
      const p = t.path.find((q) => q.node)!;
      return p.bound && t.at > p.from + 6;
    });
    expect(inside(t)).toBe(true);
    g.world.destroy(mast(g, line, 1));
    g.world.destroy(mast(g, t.path.find((p) => p.node)!.node!.lines.find((l) => l !== line && railed(l))!, 0.1));
    drive(g, 40);
    expect(t.v).toBe(0);
    expect(inside(t)).toBe(false);
  });

  test.each([1, 4])('one that is %i m in when the next road goes dead does not stay in the junction', { timeout: 120_000 }, (into) => {
    const { g, line } = quiet(place);
    const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
    drive(g, 60, () => {
      const p = t.path.find((q) => q.node)!;
      return p.bound && t.at > p.from + 2 + into;
    });
    const k = t.path.findIndex((p) => p.node);
    const { node } = t.path[k]!;
    const next = t.path[k + 1]!.line;
    for (let m = mast(g, next, 0.5); m; m = mast(g, next, 0.5)) g.world.destroy(m);
    drive(g, 45);
    expect(t.v).toBe(0);
    expect(inside(t)).toBe(false);
    expect(g.trams.ways(node!).length).toBe(0);
  });

  test('where there is another way they take it',{ timeout: 120_000 }, () => {
    const fork = closest(23, (l, g) => l.length > 60 && g.world.cutter.junction(l.b).arms.filter((a) => railed(a.line)).length > 2)!;
    const { g, line } = quiet(fork);
    const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
    const first = t.path[2]!.line;
    g.world.destroy(mast(g, first, 0.4));
    drive(g, DT * 2);
    expect(t.path[2]!.line).not.toBe(first);
    let far = false;
    drive(g, 60, () => (far ||= t.path[0]!.line === t.path.at(-1)!.line || !t.path.some((p) => p.line === line)));
    expect(far).toBe(true);
  });
});

test('a tram is eaten in parts, and what is left stays on the tracks', { timeout: 120_000 }, () => {
  const { g, line } = quiet(closest(17, (l) => l.length > 60)!);
  const t = g.trams.launch(line, 1, easing(line, true) + 24)!;
  drive(g, 1.5);
  expect(t.v).toBeGreaterThan(1);
  const [a, b, c] = t.coaches.map((q) => q.obj) as [Obj, Obj, Obj];
  g.trams.uncouple(t, 1);
  g.world.destroy(b);
  drive(g, 6);
  expect(g.trams.count).toBe(0);
  for (const o of [a, c]) {
    expect(o.state).toBe(State.Still);
    expect(g.world.strays).toContain(o);
    expect(off(g, o.x, o.z)).toBeLessThan(0.4);
  }
  expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThan(8);
  // Every part of it is small enough for a hole that could not take all of it.
  expect(a.need).toBeLessThan(ARCH.oldtram.need);
});

test.each([2, 8, 19, 23])('bicycles in city %i cross the rails at a safe angle', (seed) => {
  const g = new Game({ seed });
  const nodes = new Set<Node>();
  for (let x = -900; x <= 900; x += 90) for (let z = -900; z <= 900; z += 90) for (const l of g.world.cutter.lines(x, z)) if (railed(l)) nodes.add(l.a).add(l.b);
  const { trace, side } = { trace: Reflect.get(g.cycles, 'trace') as (c: object) => void, side: Reflect.get(g.cycles.constructor, 'side') as (l: Line) => number };
  let crossed = 0;
  let flat = 90;
  let near = 90;
  for (const n of nodes) {
    const { arms } = g.world.cutter.junction(n);
    const rails = bends(n);
    for (const a of arms) {
      for (const b of arms) {
        if (a === b) continue;
        const path = new Float64Array(20);
        trace.call(g.cycles, { line: a.line, dir: a.start ? -1 : 1, next: b.line, ahead: n, nextDir: b.start ? 1 : -1, off: side(a.line), path, turnLen: 0 });
        for (const r of rails) {
          for (let k = 2; k < path.length; k += 2) {
            for (let m = 2; m < r.length; m += 2) {
              const [px, pz, rx, rz] = [path[k]! - path[k - 2]!, path[k + 1]! - path[k - 1]!, r[m]! - r[m - 2]!, r[m + 1]! - r[m - 1]!];
              const den = px * rz - pz * rx;
              if (Math.abs(den) < 1e-9) continue;
              const [ox, oz] = [r[m - 2]! - path[k - 2]!, r[m - 1]! - path[k - 1]!];
              const u = (ox * rz - oz * rx) / den;
              const v = (ox * pz - oz * px) / den;
              if (u < 0 || u > 1 || v < 0 || v > 1) continue;
              crossed++;
              const angle = (Math.asin(Math.min(1, Math.abs(den) / Math.hypot(px, pz) / Math.hypot(rx, rz))) * 180) / Math.PI;
              if (mixed(a.line) || mixed(b.line)) near = Math.min(near, angle);
              else flat = Math.min(flat, angle);
            }
          }
        }
      }
    }
  }
  expect(crossed).toBeGreaterThan(50);
  // Flatter than this a wheel gets caught beside the rail.
  expect(flat).toBeGreaterThan(35);
  // Where the rails lie in the lane itself they turn away right beside whoever rides on, and nobody can cross them so well.
  expect(near).toBeGreaterThan(20);
});

test('a tram waits in front of closed barriers,and goes over the railway when they are open', { timeout: 120_000 }, () => {
  // Long enough to stand on, and with tracks behind the railway.
  const crossed = (l: Line, g: Game): boolean => {
    const j = g.world.cutter.junction(l.b);
    return l.length > 50 && j.rail && j.arms.filter((a) => railed(a.line)).length === 2;
  };
  const place = [12, 2, 17, 23, 5, 8, 19].map((seed) => closest(seed, crossed)).find((p) => p !== null)!;
  const { g, line } = quiet(place);
  let shut = true;
  Object.assign(g.trains, { closed: () => shut });
  const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
  drive(g, 30);
  expect(t.v).toBe(0);
  expect(inside(t)).toBe(false);
  expect(t.path.find((p) => p.node)!.from + 2 - t.at).toBeLessThan(1);
  shut = false;
  drive(g, 40, () => t.path[0]!.line !== line);
  expect(t.path[0]!.line).not.toBe(line);
});

test('a tram that has to stop on its way to a junction does not keep others out of it', { timeout: 120_000 }, () => {
  const { g, line } = quiet([12, 2, 23, 8].map((seed) => closest(seed, (l) => l.length > 85)).find((p) => p !== null)!);
  const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
  const p = t.path.find((q) => q.node)!;
  drive(g, 60, () => p.claimed && !p.bound);
  expect(g.trams.ways(p.node!).length).toBeGreaterThan(0);
  const [x, z, dx, dz] = along(line.pts, line.length - easing(line, false) - 4);
  g.hole.x = x - dz * trackAt(line);
  g.hole.z = z + dx * trackAt(line);
  drive(g, 15);
  expect(t.v).toBe(0);
  expect(g.trams.ways(p.node!).length).toBe(0);
});

test('what is left of a tram behind a junction does not stop the line for good', { timeout: 120_000 }, () => {
  const { g, line } = quiet(closest(12, (l, h) => l.length > 60 && h.world.cutter.junction(l.b).arms.filter((a) => railed(a.line)).length === 2)!);
  const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
  const next = t.path[2]!;
  const s = next.dir > 0 ? next.lead + 8 : next.line.length - next.lead - 8;
  const [x, z, dx, dz] = along(next.line.pts, s);
  const side = trackAt(next.line) * next.dir;
  const wreck = g.world.spawn(ARCH.tramcab, x - dz * side, z + dx * side, Math.atan2(dx, dz), 1, 1, 1, 0xffffff, State.Still);
  g.world.abandon(wreck);
  // Nobody else is there to push it away.
  Object.assign(g.traffic, { update: () => undefined });
  let past = false;
  for (let k = 0; k < 110 / DT && !past; k++) {
    g.hunger = 90;
    g.update(DT, 0, 0);
    past = t.path[0]!.line !== line && !t.path[0]!.node;
  }
  expect(past).toBe(true);
});

test('a tram stops in front of the hole', { timeout: 120_000 }, () => {
  const { g, line } = quiet(closest(17, (l) => l.length > 60)!);
  const t = g.trams.launch(line, 1, easing(line, true) + 21)!;
  const [x, z, dx, dz] = along(line.pts, line.length - easing(line, false) - 3);
  g.hole.x = x - dz * trackAt(line);
  g.hole.z = z + dx * trackAt(line);
  drive(g, 12);
  const { box } = t.coaches[0]!;
  const left = Math.hypot(g.hole.x - box.x, g.hole.z - box.z) - box.hd - g.hole.r;
  expect(t.v).toBe(0);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(5);
});

test('nobody pulls out of a yard in front of a tram', { timeout: 120_000 }, () => {
  let place: Place | null = null;
  for (const seed of [1, 2, 3, 11]) place ??= closest(seed, (l, g) => g.world.cutter.drives(l).some((d) => g.world.cutter.yard(d)));
  expect(place, 'a yard on a road with tracks').not.toBeNull();
  const { g, line } = quiet(place!);
  const { cutter } = g.world;
  const out = cutter.drives(line).find((d) => cutter.yard(d))!;
  const visits = g.traffic.visits as unknown as { trams: unknown; gap(v: unknown): boolean };
  visits.trams = g.trams;
  const car = { wide: 1.9, len: 4.4, body: chassis(4.4), box: { x: 0, z: 0 } };
  // Back in its lane nine metres on, and never in the lanes of the other side.
  const free = (): boolean => visits.gap({ out, car, waits: 0, end: 9, edge: 0 });
  const at = out.side > 0 ? out.s : line.length - out.s;
  expect(free()).toBe(true);
  const asks = (front: number, v: number, dir: 1 | -1 = out.side): boolean => {
    send(g);
    const t = g.trams.launch(line, dir, 1)!;
    t.at += front - 1;
    t.v = v;
    return free();
  };
  expect(asks(at - 12, 8), 'one that comes').toBe(false);
  expect(asks(at + 3, 8), 'one that drives past').toBe(false);
  expect(asks(at - 60, 8), 'one that is far away').toBe(true);
  expect(asks(at - 12, 0), 'one that stands at its stop').toBe(true);
  expect(asks(line.length - at - 12, 8, out.side > 0 ? -1 : 1), 'one on the other track').toBe(true);
});
