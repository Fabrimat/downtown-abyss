/** The bus lines of Messina: real ways through the streets of the game, and buses that follow them with their number. */
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { after, routeOf, stopsOn, type Route } from '../src/sim/plan/buses';
import { Cutter } from '../src/sim/plan/chunk';
import type { Line, Node } from '../src/sim/plan/net';
import { laneFor } from '../src/sim/plan/profile';
import { along } from '../src/sim/plan/shape';
import { Land } from '../src/sim/plan/land';
import { CH } from '../src/sim/terrain';
import { RealPlan } from '../src/sim/plan/real';
import { inside } from '../src/sim/plan/shape';
import { railed } from '../src/sim/plan/tracks';
import { everything, messina, parts, read, sheets } from './cities';

const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const { lines } = everything(plan).net;
const used = lines.filter((l) => plan.buses!.on(l).length > 0);
const routes = [...new Set(used.flatMap((l) => plan.buses!.on(l).map((w) => w.route)))];

test('its bus lines lead through the streets without a gap, and never among people on foot', () => {
  expect(new Set(routes.map((r) => r.number)).size).toBeGreaterThan(6);
  expect(routes.map((r) => r.number)).toContain('1');
  for (const r of routes) {
    r.legs.forEach(({ line, dir }, k) => {
      const at = `line ${r.number}, leg ${k}`;
      expect(line?.kind, at).toBe('street');
      expect(line!.foot ?? false, at).toBe(false);
      const next = r.legs[after(r, k)];
      if (!next) return;
      const [end, start]: [Node, Node] = [dir > 0 ? line!.b : line!.a, next.dir > 0 ? next.line!.a : next.line!.b];
      expect(end === start, at).toBe(true);
      expect(next.line === line, `${at} turns round`).toBe(false);
    });
    expect(after(r, r.legs.length - 1)).toBe(-1);
  }
  // Nobody makes up another one.
  expect(routeOf(plan, plan.face())).toBeNull();
});

test('the map has nothing of the timetable, and the timetable no shapes of the map', () => {
  for (const map of [read<object>('messina'), ...sheets]) expect(Object.keys(map).filter((k) => ['buses', 'stops', 'ways', 'timetable'].includes(k))).toEqual([]);
  const { lines, ways, stops, ...more } = messina.timetable!;
  expect(more).toEqual({});
  for (const l of lines) expect(Object.keys(l)).toEqual(['number', 'often']);
  for (const way of ways) expect(way.every(Number.isInteger)).toBe(true);
  for (const stop of stops) expect(stop).toHaveLength(4);
});

test('they stop where the map says, on the side where they drive, but not where the tram does', () => {
  const stops = lines.flatMap((l) => stopsOn(plan, l).map((q) => ({ ...q, l })));
  expect(stops.length).toBeGreaterThan(80);
  const within = stops.filter(({ l }) => inside(messina.fence, l.a.x, l.a.z));
  expect(within.length).toBeGreaterThan(40);
  for (const { l, side, s } of stops) {
    expect(plan.buses!.on(l).some(({ route, leg }) => route.legs[leg]!.dir === side)).toBe(true);
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(l.length);
    expect(railed(l) && l.halts!.length > 0).toBe(false);
  }
});

test('every stop has a solar shelter, and where a path for cycles passes, it goes on over a platform', () => {
  const cutter = new Cutter(plan, new Land(plan));
  let beside = 0;
  let without = 0;
  for (const l of used) {
    const stops = cutter.halts(l);
    if (stops.length === 0) continue;
    const bays = cutter.bays(l);
    expect(bays.every((b) => b.platform && !b.island)).toBe(true);
    for (const stop of stops) {
      const [x, z] = along(l.pts, stop.s);
      const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items)).filter((it) => Math.hypot(it.x - x, it.z - z) < l.half + 8);
      const count = (key: string): number => near.filter((it) => it.arch.key === key).length;
      expect(count('busstop') + count('stopsign')).toBe(0);
      if (laneFor(l, 'cycle')) {
        beside++;
        expect([count('busdeck') >= 4, count('busramp') >= 2, count('buspost') >= 1, count('lanekerb') > 0]).toEqual([true, true, true, true]);
      } else {
        without++;
        expect(count('busdeck') + count('busramp') + count('lanekerb')).toBe(0);
      }
    }
  }
  expect(beside).toBeGreaterThan(4);
  expect(without).toBeGreaterThan(80);
});

test('a bus finds its own way again, not another one with the same number on the same street', () => {
  const game = new Game({ seed: 7, plan, near: [420, 860], mode: 'sated' });
  const traffic = game.traffic as unknown as { leg(route: Route, line: Line, dir: number): number };
  let shared = 0;
  for (const l of used) {
    const here = plan.buses!.on(l);
    for (const { route, leg } of here) {
      const { dir } = route.legs[leg]!;
      if (here.some((w) => w.route !== route && w.route.number === route.number && w.route.legs[w.leg]!.dir === dir)) shared++;
      const found = route.legs[traffic.leg(route, l, dir)];
      expect(found?.line === l && found.dir === dir, `line ${route.number}, leg ${leg}`).toBe(true);
    }
  }
  expect(shared).toBeGreaterThan(20);
});

/** Several lines meet near the station, and further north there are stops on the way. */
const STATION = [460, 760] as const;
const NORTH = [-100, -600] as const;

test.each([STATION, NORTH])('its buses carry their number and stay on their way around %i, %i', { timeout: 180_000 }, (...near) => {
  const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near, mode: 'sated' });
  const many = near[0] === STATION[0] ? 2 : 0;
  const stops = near[0] === NORTH[0];
  const numbers = new Set(routes.map((r) => r.number));
  const seen = new Set<string>();
  const legs = new Map<unknown, { leg: number; line: Line }>();
  let [stopped, on] = [0, 0];
  for (let k = 0; k < 450 * 30 &&(seen.size <= many || (stops && stopped === 0) || on < 4); k++) {
    game.hunger = 90;
    game.update(1 / 30, 0, 0);
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      expect(c.obj.arch.key).not.toBe('bus');
      if (c.obj.arch.key !== 'straitbus') continue;
      expect(numbers.has(c.obj.line)).toBe(true);
      seen.add(c.obj.line);
      if (c.dwell >= 0) stopped++;
      const was = legs.get(c.obj);
      if (c.route && c.leg >= 0) {
        // The leg belongs to its own way, not to the way back with the same number.
        const { line, dir } = c.route.legs[c.leg]!;
        expect(line === c.line && dir === c.dir).toBe(true);
        if (was && was.line !== c.line && was.leg >= 0 && c.leg === after(c.route, was.leg)) on++;
      }
      legs.set(c.obj, { leg: c.leg, line: c.line });
    }
  }
  expect(seen.size).toBeGreaterThan(many);
  if (stops) expect(stopped).toBeGreaterThan(0);
  expect(on).toBeGreaterThan(3);
});
