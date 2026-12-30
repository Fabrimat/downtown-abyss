/** Streets in which the rails lie in the lane of the cars and the bicycles, and streets that belong to the bicycles. */
import { beforeAll, describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { depth } from '../src/sim/boxes';
import { Game, NO_HOOKS } from '../src/sim/game';
import type { Line } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { cyclable, laneFor, mixed } from '../src/sim/plan/profile';
import { along, locate } from '../src/sim/plan/shape';
import { clearance } from '../src/sim/plan/streets';
import { easing, railed, terminus, trackAt, tramStops } from '../src/sim/plan/tracks';
import { POLE } from '../src/sim/plan/tramway';
import { boxAt } from '../src/sim/plan/waiting';
import { GUEST, type Car } from '../src/sim/traffic';
import { DT, clear, driver, linesAround, live, massFor } from './places';

interface Place {
  readonly seed: number;
  readonly x: number;
  readonly z: number;
}

/** The middle of the first link of this kind. */
function link(seeds: readonly number[] = [2, 8]): Place {
  for (const seed of seeds) {
    const { macro } = new Plan(seed);
    for (let i = -5; i <= 5; i++) {
      for (let j = -5; j <= 5; j++) {
        for (const south of [false, true]) {
          if (macro.profile(i, j, south) !== 'setts') continue;
          const l = macro.link(i, j, south);
          const [x, z] = along(l.pts, l.length / 2);
          return { seed, x, z };
        }
      }
    }
  }
  throw new Error('no shared street');
}

/** A game at a street of this kind, with nobody in it, and the hole behind the houses. */
function visit(fits: (l: Line, g: Game) => boolean): { g: Game; line: Line } {
  const { seed, x, z } = link();
  const probe = new Game({ seed, x, z });
  for (const l of linesAround(probe.world, x, z, 8)) {
    if (!mixed(l)) continue;
    for (const n of [l.a, l.b]) probe.world.cutter.junction(n);
    if (!fits(l, probe)) continue;
    const [mx, mz, dx, dz] = along(l.pts, l.length / 2);
    const g = new Game({ seed, x: mx - dz * 24, z: mz + dx * 24, mass: massFor(0.4), mode: 'sated', cards: false, hooks: NO_HOOKS });
    g.range = 120;
    g.prepare();
    clear(g);
    for (const t of g.trams.list) {
      for (const c of t.coaches) g.world.destroy(c.obj);
      t.coaches = [];
      t.active = false;
    }
    Object.assign(g.trams, { timer: 1e6 });
    for (const q of linesAround(g.world, mx, mz, 3)) if (q.id === l.id) return { g, line: q };
  }
  throw new Error('no such street');
}

/** Only the traffic and the trams. Nobody else comes. */
const go = (g: Game, seconds: number, each: (t: number) => unknown): void => {
  g.traffic.target = 0;
  live(g, seconds, each, ['trams', 'traffic']);
};

describe('a street that trams share', () => {
  let place: { g: Game; line: Line };
  beforeAll(() => {
    place = visit((l) => l.length > 74);
  }, 60_000);

  test('has its rails in the lane of the cars, and no line ends there', () => {
    const { line } = place;
    expect(railed(line) && mixed(line)).toBe(true);
    expect(trackAt(line)).toBe(laneFor(line, 'car')!.at);
    for (const start of [true, false]) expect(terminus(line, start)).toBeNull();
    // No path leads into a box in front of the light, so there is none.
    for (const start of [true, false]) expect(boxAt(line, start)).toBe(0);
  });

  test('has its masts on the pavement, clear of the stops and of the ways into the yards', () => {
    const { g } = place;
    let n = 0;
    for (const l of linesAround(g.world, g.hole.x, g.hole.z, 3)) {
      if (!mixed(l)) continue;
      const poles = g.world.cutter.poles(l)!;
      const stops = tramStops(g.world.plan, l);
      for (const side of [1, -1]) {
        const all = poles[side > 0 ? 0 : 1];
        for (const s of all) {
          n++;
          for (const h of stops) if (h.side === side) expect(Math.abs(h.s - s)).toBeGreaterThan(6);
          for (const d of g.world.cutter.drives(l)) if (d.side === side) expect(Math.abs(d.s - s)).toBeGreaterThan(d.wide / 2);
        }
        all.forEach((s, k) => expect(k === 0 ? 9 : s - all[k - 1]!).toBeGreaterThan(4.9));
      }
      expect(POLE).toBeGreaterThan(l.half + ARCH.wirepole.w / 2);
    }
    expect(n).toBeGreaterThan(0);
  });

  test('cars stay behind a tram that stops, and a tram behind a car that stands, and nobody is pushed away', { timeout: 60_000 }, () => {
    const { g, line } = visit((l) => l.length > 74);
    const from = easing(line, true) + 22;
    const tram = g.trams.launch(line, 1, from)!;
    const first = driver(g, 'car', line, 1, from + 9);
    const last = driver(g, 'car', line, 1, Math.max(clearance(line, true) + 3, from - 21 - 8));
    first.v = last.v = 0;
    const at = first.s;
    let near = Infinity;
    // Somebody holds the first one there for longer than a red light takes.
    go(g, 40, () => {
      first.s = at;
      first.v = 0;
      for (const c of [first, last]) for (const o of tram.coaches) expect(depth(c.box, o.box)).toBeLessThan(0.05);
      near = Math.min(near, first.s - first.len / 2 - from);
    });
    expect(tram.v).toBeLessThan(0.05);
    expect(first.active && last.active).toBe(true);
    expect(last.v).toBeLessThan(0.05);
    expect(last.line).toBe(line);
    // Then it drives on, and both of them follow.
    let gone = false;
    go(g, 60, () => {
      for (const c of [first, last]) if (c.active) for (const o of tram.coaches) expect(depth(c.box, o.box)).toBeLessThan(0.05);
      gone ||= tram.path.every((p) => p.line !== line || p.node !== null);
    });
    expect(gone).toBe(true);
  });

  test('a tram does not stay in the way of the cars when the wire is down', { timeout: 60_000 }, () => {
    const { g, line } = visit((l) => l.length > 74);
    const tram = g.trams.launch(line, 1, easing(line, true) + 22)!;
    for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o?.arch === ARCH.wirepole) g.world.destroy(o);
    let most = 0;
    let gone = false;
    go(g, 60, () => {
      if (tram.path.some((p) => p.line === line && !p.node && tram.at < p.from + p.length)) most = Math.max(most, tram.v);
      gone ||= tram.path.every((p) => p.line !== line || p.node !== null);
    });
    expect(gone).toBe(true);
    // It has a battery, but no strong one.
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThan(5);
  });

  test('a tram does not wait in a junction when the street behind it is full', { timeout: 60_000 }, () => {
    const { g, line } = visit((l, probe) => l.length > 74 && probe.world.cutter.junction(l.b).arms.filter((a) => a.line !== l && railed(a.line)).some((a) => mixed(a.line)));
    // Which way it takes depends on its number, so this may need a few of them.
    let tram = g.trams.launch(line, 1, easing(line, true) + 22)!;
    const next = () => tram.path[tram.path.findIndex((p) => p.node !== null) + 1]!;
    for (let n = 0; n < 12 && !mixed(next().line); n++) {
      for (const c of tram.coaches) g.world.destroy(c.obj);
      tram.coaches = [];
      tram.active = false;
      tram = g.trams.launch(line, 1, easing(line, true) + 22)!;
    }
    expect(mixed(next().line)).toBe(true);
    // One who stands there leaves no room for all of it.
    const car: Car = driver(g, 'car', next().line, next().dir, next().lead + 12);
    const at = car.s;
    go(g, 45, () => {
      car.s = at;
      car.v = 0;
      // Its line is where the curve begins, a little into this piece.
      expect(tram.path.some((p) => p.bound)).toBe(false);
    });
    expect(tram.v).toBe(0);
    // Once that one drives on, so does the tram.
    let gone = false;
    go(g, 60, () => {
      gone ||= tram.path.some((p) => p.bound);
    });
    expect(gone).toBe(true);
  });

  test('a car does not drive into a junction either when a tram or a bicycle stands behind it', { timeout: 60_000 }, () => {
    const { g, line } = place;
    const full = (c: Car, out: number): boolean => (g.traffic as unknown as { full: (c: Car, next: Line, out: number) => boolean }).full(c, line, out);
    const out = clearance(line, true);
    const c = Object.assign(driver(g, 'car', line, -1, line.length / 2), { next: line, nextDir: 1, nextLane: 0 });
    expect(full(c, out)).toBe(false);
    const before = g.traffic.riders;
    // It counts those who wait, but nobody who rides on or stands at a door beside the lane.
    const rider = g.cycles.list[0]!;
    const was = { active: rider.active, line: rider.line, dir: rider.dir, turn: rider.turn, s: rider.s, v: rider.v, stop: rider.stop };
    Object.assign(rider, { active: true, line, dir: 1, turn: -1, s: out + 3, v: 0, stop: Infinity });
    expect(before(line, 1)).toBeLessThanOrEqual(out + 3);
    expect(full(c, out)).toBe(true);
    rider.v = 4;
    expect(before(line, 1)).toBe(Infinity);
    Object.assign(rider, { v: 0, stop: out + 3 });
    expect(before(line, 1)).toBe(Infinity);
    Object.assign(rider, was);
    g.traffic.riders = () => out + c.span + 1;
    expect(full(c, out)).toBe(true);
    g.traffic.riders = () => out + c.span + 2;
    expect(full(c, out)).toBe(false);
    // Somebody else is on the way there already, and needs a place as well.
    const other = Object.assign(driver(g, 'car', line, -1, line.length / 2 + 12), { next: line, nextDir: 1, nextLane: 0, over: true });
    expect(full(c, out)).toBe(true);
    g.traffic.riders = before;
    expect(full(c, out)).toBe(false);
    const tram = g.trams.launch(line, 1, easing(line, true) + 22)!;
    const rear = g.trams.rear(line, 1);
    expect(full(c, rear - c.span - 1)).toBe(true);
    expect(full(c, rear - c.span - 2)).toBe(true);
    other.over = false;
    expect(full(c, rear - c.span - 2)).toBe(false);
    for (const q of tram.coaches) g.world.destroy(q.obj);
    tram.coaches = [];
    tram.active = false;
    clear(g);
  });
});

test('at a stop of such a street the tram stands at the pavement, and people get on and off', { timeout: 60_000 }, () => {
  const { g, line } = visit((l, probe) => tramStops(probe.world.plan, l).length > 0);
  expect(g.world.cutter.bays(line)).toEqual([]);
  const halt = [...g.world.chunks.values()].flatMap((c) => c.halts).find((h) => h.kind === 'tram' && h.line === line && h.side === 1)!;
  // They wait on the pavement.
  expect(locate(line.pts, halt.x, halt.z)[0]).toBeGreaterThan(line.half);
  const people = g.people as unknown as { slot(): object; stand(w: object, h: object): boolean };
  for (let k = 0; k < 3; k++) people.stand(people.slot(), halt);
  const tram = g.trams.launch(line, 1, halt.s - 4)!;
  let open = 0;
  let on = 0;
  let out = 0;
  const count = (): number => tram.coaches.reduce((n, c) => n + c.obj.riders, 0);
  let last = count();
  live(g, 25, () => {
    if (tram.dwell >= 0) open++;
    const now = count();
    if (now > last) on++;
    if (now < last) out++;
    last = now;
  }, ['trams', 'traffic', 'people']);
  expect(open * DT).toBeGreaterThan(3);
  expect(on).toBeGreaterThan(0);
  expect(out).toBeGreaterThan(0);
});

describe('streets of the bicycles', () => {
  test('lead from one cycle path to another without a gap, through quiet districts', () => {
    let n = 0;
    for (const seed of [1, 2, 7]) {
      const plan = new Plan(seed);
      for (let i = -3; i < 3; i++) {
        for (let j = -3; j < 3; j++) {
          const f = plan.face(i, j);
          const red = f.net.lines.filter((l) => l.guests);
          if (red.length === 0) continue;
          n++;
          let ends = 0;
          for (const l of red) {
            expect(l.kind).toBe('street');
            for (const b of [l.right, l.left]) expect(['downtown', 'harbour', 'industrial']).not.toContain(f.area.get(b!.id));
            for (const node of [l.a, l.b]) {
              const on = red.filter((q) => q.a === node || q.b === node).length;
              expect(on).toBeLessThan(3);
              if (on > 1) continue;
              ends++;
              expect(node.lines.some((q) => q !== l && (q.kind === 'route' || cyclable(q)))).toBe(true);
            }
          }
          expect(ends).toBe(2);
        }
      }
    }
    expect(n).toBeGreaterThan(3);
  });

  test('cars drive slowly there and stay behind whoever rides, and a sign says so at both ends', { timeout: 60_000 }, () => {
    const plan = new Plan(2);
    let found: Line | null = null;
    let red: Line[] = [];
    for (let i = -2; i < 2 && !found; i++) {
      for (let j = -2; j < 2 && !found; j++) {
        red = plan.face(i, j).net.lines.filter((l) => l.guests);
        found = red.find((l) => l.length > 45) ?? null;
      }
    }
    const [x, z] = along(found!.pts, found!.length / 2);
    const g = new Game({ seed: 2, x, z, mass: massFor(0.3), mode: 'sated', cards: false, hooks: NO_HOOKS });
    g.range = 200;
    g.prepare();
    const signs = [...g.world.chunks.values()].flatMap((c) => c.data.items).filter((it) => it.arch === ARCH.cyclesign);
    let ends = 0;
    for (const n of red.flatMap((l) => [l.a, l.b])) {
      if (red.filter((l) => l.a === n || l.b === n).length > 1 || Math.hypot(n.x - x, n.z - z) > 150) continue;
      ends++;
      expect(signs.filter((it) => Math.hypot(it.x - n.x, it.z - n.z) < 30).length).toBeGreaterThan(0);
    }
    expect(ends).toBeGreaterThan(0);
    g.range = 120;
    let there = 0;
    let bikes = 0;
    let behind = 0;
    for (let t = 0; t < 40; t += DT) {
      g.hunger = 90;
      g.update(DT, 0, 0);
      for (const c of g.traffic.cars) {
        if (!c.active || !c.line.guests || c.turn >= 0 || c.rushing) continue;
        there++;
        // Whoever comes from a faster street brakes at the beginning.
        if (c.s > clearance(c.line, c.dir > 0) + 14) expect(c.v).toBeLessThan(GUEST + 0.1);
        for (const b of g.cycles.list) {
          if (!b.active || b.line !== c.line || b.dir !== c.dir || b.turn >= 0 || b.s < c.s || b.s > c.s + 12) continue;
          behind++;
          expect(depth(c.box, b.box)).toBeLessThan(0.05);
        }
      }
      for (const c of g.cycles.list) if (c.active && c.line.guests) bikes++;
    }
    expect(there).toBeGreaterThan(0);
    expect(bikes).toBeGreaterThan(0);
    expect(behind).toBeGreaterThan(0);
  });
});
