/**
 * Large stations: every train on a track of its own, in and out over the same switches, and no two
 * at the same place. More cities with SEEDS=1,2,3,4,5,6,7,8.
 */
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { ARCH } from '../src/sim/archetypes';
import type { Halt } from '../src/sim/halts';
import type { People, Walker } from '../src/sim/people';
import type { Line, Node } from '../src/sim/plan/net';
import { CURVE, crossing, onward, ways, zone } from '../src/sim/plan/rails';
import { along } from '../src/sim/plan/shape';
import { RAMP, aside, furnish, reach, semaphores } from '../src/sim/plan/yards';
import { MAKES, Train, Trains, type Make, type RailEnv } from '../src/sim/trains';
import { World, type Obj } from '../src/sim/world';
import { empty, live } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,2,3,5').split(',').map(Number);
const DT = 1 / 30;
/** Half of a vehicle at its longest and widest, a little more than any of them has. */
const LONG = 6.1;
const WIDE = 1.45;
/** Half of the way from one vehicle to the next. */
const HALF = 6.35;

/** Parts of the trains that nobody else needs. */
interface Inside {
  timer: number;
  sent: number;
  put(t: Train, make: Make, line: Line, dir: number, s: number, n: number): boolean;
  closes(t: Train, env: RailEnv): boolean;
  leads(node: Node, l: Line): 'on' | 'end' | 'yard';
  route(t: Train, line: Line, node: Node): Line | null;
  bound(t: Train, env: RailEnv): boolean;
}
const inside = (trains: Trains): Inside => trains as unknown as Inside;
/** The hole is at this node. */
const beside = ({ x, z }: Node): RailEnv => ({ x, z, range: 200, tick: 0 });

const rails = (world: World): Line[] => world.plan.around(-2500, -2500, 2500, 2500).flatMap((f) => f.net.lines.filter((l) => l.kind === 'rail'));
const yards = (world: World): Line[] => rails(world).filter((l) => l.layout && !l.layout.goods);
/** Those of container terminals, which may be further away. */
function goodsYards(world: World): Line[] {
  const { plan } = world;
  const out: Line[] = [];
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if ([false, true].some((south) => plan.macro.link(i, j, south).large)) out.push(...plan.face(i, j).net.lines.filter((l) => l.layout?.goods));
  return out;
}
/** Vehicles that stand on the sidings. */
const PARKED = new Set([ARCH.loco, ARCH.carriage, ARCH.boxcar, ARCH.tankcar, ARCH.hopper, ARCH.flatcar]);

const cities = new Map<number, World>();
/** Planning a city takes a while, so all who leave it as it was share one. */
function city(seed: number): World {
  let w = cities.get(seed);
  if (!w) cities.set(seed, (w = new World(seed)));
  return w;
}

/** Trains in a city where no others set out. */
function quiet(world: World, seed: number): Trains {
  const trains = new Trains(world, new Rng(seed));
  inside(trains).timer = Infinity;
  return trains;
}

function sweep(world: World, trains: Trains): void {
  for (const t of trains.list) if (t.active) for (const o of [...t.cars, ...t.loads]) world.destroy(o);
  for (const o of [...world.strays]) world.destroy(o);
}

/** Where a vehicle points. */
function heading(o: Obj): [number, number] {
  const x = 2 * (o.qx * o.qz + o.qw * o.qy);
  const z = 1 - 2 * (o.qx * o.qx + o.qy * o.qy);
  const n = Math.hypot(x, z);
  return [x / n, z / n];
}

/** Metres of air between two vehicles, along the best of their four sides. Zero or less when they touch. */
function air(a: Obj, b: Obj): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const [u, v] = [heading(a), heading(b)];
  let best = -Infinity;
  for (const [x, z] of [u, [-u[1], u[0]], v, [-v[1], v[0]]] as const) {
    let half = 0;
    for (const [p, q] of [u, v]) half += Math.abs(p * x + q * z) * LONG + Math.abs(p * z - q * x) * WIDE;
    best = Math.max(best, Math.abs(dx * x + dz * z) - half);
  }
  return best;
}

/** Where a train is on a line: metres from the start of the line, from and to, for the legs it is on. */
function spans(t: Train, line: Line): { dir: number; lo: number; hi: number }[] {
  const out = [];
  for (const l of t.path) {
    if (l.line !== line) continue;
    const lo = Math.max(0, t.tail - HALF - l.from);
    const hi = Math.min(line.length, t.at + HALF - l.from);
    if (lo < hi) out.push(l.dir > 0 ? { dir: 1, lo, hi } : { dir: -1, lo: line.length - hi, hi: line.length - lo });
  }
  return out;
}

describe('large stations', () => {
  test('tracks keep their distance from each other and from the platforms', () => {
    const kinds = new Set<number>();
    let n = 0;
    let beside = 0;
    for (const seed of SEEDS) {
      for (const l of yards(city(seed))) {
        const y = l.layout!;
        n++;
        kinds.add(Math.abs(y.end));
        // On the way through the two main tracks go on beside the others. At the end they are among them.
        const main = y.end === 0 ? [1, -1] : [];
        for (let s = 60; s < l.length - 60; s += 4) {
          const at = y.lanes.filter((k) => s >= reach(l, k)[0] + 40 && s <= reach(l, k)[1] - 40).map((k) => aside(l, k, s, Math.sign(k.off)));
          at.push(...main.map((dir) => aside(l, null, s, dir)));
          for (const [k, a] of at.entries()) for (const b of at.slice(k + 1)) expect(Math.abs(a - b)).toBeGreaterThan(4);
        }
        for (const d of y.decks) {
          const [x, z, dx, dz] = along(l.pts, d.s);
          // From one end of the platform to the other. It is straight, the tracks may bend a little.
          for (let s = d.s - ARCH.platform.w / 2; s <= d.s + ARCH.platform.w / 2; s += 3) {
            const [px, pz, ux, uz] = along(l.pts, s);
            const at = y.lanes.filter((k) => s >= reach(l, k)[0] && s <= reach(l, k)[1]).map((k) => aside(l, k, s, Math.sign(k.off)));
            at.push(...main.map((dir) => aside(l, null, s, dir)));
            for (const a of at) {
              const off = (pz + ux * a - z) * dx - (px - uz * a - x) * dz;
              beside++;
              expect(Math.abs(off - d.off) - ARCH.platform.d / 2 - WIDE, `city ${seed}, track ${a.toFixed(1)}, platform ${d.off}`).toBeGreaterThan(0.5);
            }
          }
        }
      }
    }
    expect(n).toBeGreaterThan(4);
    expect(beside).toBeGreaterThan(500);
    expect(kinds.size, 'stations on the way through and at the end').toBe(2);
  });

  test('everything that stands there is known and has a colour', () => {
    const known = new Set(Object.values(ARCH));
    let parked = 0;
    for (const seed of new Set([...SEEDS, 7, 8, 9])) {
      for (const l of [...yards(city(seed)), ...goodsYards(city(seed))]) {
        for (const it of furnish(l, seed)) {
          expect(known.has(it.arch)).toBe(true);
          expect(Number.isInteger(it.tint) && it.tint >= 0 && it.tint <= 0xffffff, `${it.arch.key} in city ${seed}`).toBe(true);
          if (it.arch !== ARCH.loco && it.arch !== ARCH.carriage) continue;
          parked++;
          // Plain white is what comes out when no paint was found.
          expect(it.tint, `${it.arch.key} in city ${seed}`).not.toBe(0xffffff);
        }
      }
    }
    expect(parked).toBeGreaterThan(50);
  });

  test.each([
    [1, 'station'],
    [-1, 'station'],
    [0, 'station'],
    [1, 'goods yard'],
  ] as const)('trains come and go without touching: end %i, %s', (end, what) => {
    const goods = what === 'goods yard';
    let looked = 0;
    let turned = 0;
    let beside = 0;
    let greens = 0;
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const world = city(seed);
      for (const line of (goods ? goodsYards : yards)(world).filter((l) => l.layout!.end === end).slice(0, 2)) {
        looked++;
        const [x, z] = along(line.pts, line.length / 2);
        const here = `city ${seed}, ${x.toFixed(0)},${z.toFixed(0)}`;
        // Only the first of its kind at each place, or one fault would fill the screen.
        const faults = new Map<string, string>();
        const fault = (kind: string, text: string): void => void (faults.has(kind) || faults.set(kind, `${here}${text}`));
        // The city around it is there, so that there are platforms.
        world.stream(x, z, 170, 9999);
        const parked = [...world.chunks.values()].flatMap((c) => c.objs.filter((o) => o && PARKED.has(o.arch))) as Obj[];
        const trains = quiet(world, seed);
        const env = { x, z, range: 5000, tick: 0 };
        // From outside, on the way through from both sides.
        const doors = (end === 0 ? [1, -1] : [end]).map((dir) => {
          const node = dir > 0 ? line.a : line.b;
          const from = node.lines.find((l) => l !== line && l.kind === 'rail')!;
          const way = from.b === node ? 1 : -1;
          const s = Math.max(20, from.length - 90);
          const [hx, hz] = along(from.pts, way > 0 ? s : from.length - s);
          return { from, way, s, hx, hz };
        });
        const lights = semaphores(line);
        const green = lights.map(() => false);
        const lanes = new Set<number>();
        /** Has turned back, and has left the station after that. */
        const back = new Set<Train>();
        const away = new Set<Train>();
        /** Since when each train has not moved. */
        const still = new Map<Train, number>();
        const ahead = new Map<string, number>();
        let sent = 0;
        for (let time = 0; time < 240; time += DT) {
          env.tick++;
          const door = doors[sent % doors.length]!;
          // More than there are tracks. Never on top of another: the longest reaches 76 m back from here.
          if (sent < 7 && time > sent * 9 && trains.list.every((t) => !t.active || t.cars.every((o) => Math.hypot(o.x - door.hx, o.z - door.hz) > 90))) {
            if (trains.launch(goods || (sent % 3 === 2 && end === 0) ? 'freight' : 'passenger', door.from, door.way, door.s, 3 + (sent % 3))) sent++;
          }
          trains.update(DT, env);
          const all = trains.list.filter((t) => t.active);
          const at = `, ${time.toFixed(0)} s: `;
          for (const t of all) {
            if (Math.abs(t.v) > 0.05) still.set(t, time);
            else if (time - (still.get(t) ?? time) > 100) fault('stands', `${at}a train does not get on`);
            if (t.retreat) fault('retreat', `${at}a train had to go back`);
            if (t.pushed) back.add(t);
            if (back.has(t) && spans(t, line).length === 0) away.add(t);
            for (const l of t.path) if (l.line === line && l.lane && t.at > l.from) lanes.add(l.lane.off);
          }
          for (const [k, m] of lights.entries()) {
            const s = m.dir > 0 ? m.s : line.length - m.s;
            const way = s < RAMP ? 'in' : 'out';
            let coming = false;
            for (const t of all) {
              for (const l of t.path) {
                if (l.line !== line || l.dir !== m.dir || (way === 'out' && l.lane !== m.lane)) continue;
                const left = l.from + s - t.at - HALF;
                if (left > 0 && left < 250) coming = true;
                const key = `${t.serial} ${k}`;
                if (left <= 0 && (ahead.get(key) ?? 0) > 0 && !green[k]) fault('red', `${at}a train passes a red signal, ${way}`);
                ahead.set(key, left);
              }
            }
            green[k] = trains.clear(m);
            if (!green[k]) continue;
            greens++;
            if (!coming) fault('nobody', `${at}green for nobody, ${way}`);
            // Whoever may go finds the switches empty. Each direction has its own on the way through.
            const [lo, hi] = way === 'in' === m.dir > 0 ? [0, RAMP] : [line.length - RAMP, line.length];
            const on = all.filter((t) => spans(t, line).some((p) => (end !== 0 || p.dir === m.dir) && p.hi > lo && p.lo < hi));
            if (on.some((t) => !t.path.some((l) => l.gates.some((g) => g.z === m.z && t.holds.has(g.z)))) || on.length > 1) fault('green', `${at}green, but the switches are not free, ${way}`);
          }
          if (env.tick % 5) continue;
          if (all.filter((t) => spans(t, line).length > 0).length > 1) beside++;
          for (const [k, a] of all.entries()) {
            // The way through is open to one after the other. All other tracks belong to one train.
            for (const g of a.path.flatMap((l) => l.gates)) {
              if (g.part !== 'lane' || g.lo > a.at + HALF || g.hi < a.tail - HALF) continue;
              if (all.some((b) => b !== a && b.path.some((l) => l.gates.some((h) => h.z === g.z && h.lo < b.at + HALF && h.hi > b.tail - HALF)))) fault('track', `${at}two trains on one track`);
            }
            for (const o of a.cars) {
              for (const p of [...all.slice(k + 1).flatMap((b) => b.cars), ...parked]) {
                if (Math.abs(o.x - p.x) > 14 || Math.abs(o.z - p.z) > 14) continue;
                const m = air(o, p);
                if (m <= 0.5) fault('touch', `${at}${m.toFixed(1)} m apart`);
              }
            }
          }
        }
        if (world.strays.some((o) => o.arch.cat === 'rail')) fault('wreck', ': a wreck');
        if (sent < 7) fault('sent', `: only ${sent} trains got in`);
        if (lanes.size < (end === 0 || goods ? 2 : 3)) fault('lanes', `: ${lanes.size} tracks in use`);
        // As many as there are platforms have to leave before the last ones get one.
        if (end !== 0 && away.size < 4) fault('away', `: only ${away.size} trains left again`);
        turned += away.size;
        bad.push(...faults.values());
        sweep(world, trains);
      }
    }
    expect(bad).toEqual([]);
    expect(looked).toBeGreaterThan(1);
    expect(beside).toBeGreaterThan(20);
    expect(greens).toBeGreaterThan(100);
    if (end !== 0) expect(turned).toBeGreaterThan(8);
  }, 240_000);

  test.each([
    ['the hall', true],
    ['the stairs', false],
  ] as const)('people get off, and leave through %s', (_, terminal) => {
    let looked = 0;
    for (const seed of SEEDS) {
      const line = yards(city(seed)).find((l) => (l.layout!.end !== 0) === terminal);
      if (!line) continue;
      const [x, z, dx, dz] = along(line.pts, line.length / 2);
      // Beside the station, so that nobody runs from the hole.
      const game = empty({ seed, x: x - dz * 45, z: z + dx * 45 });
      game.world.stream(x, z, 170, Infinity);
      // The same line in this copy of the city.
      const own = game.world.cutter.lines(x, z).find((l) => l.id === line.id)!;
      const dir = own.layout!.end || 1;
      const node = dir > 0 ? own.a : own.b;
      const from = node.lines.find((l) => l !== own && l.kind === 'rail')!;
      inside(game.trains).timer = Infinity;
      const t = game.trains.launch('passenger', from, from.b === node ? 1 : -1, Math.max(20, from.length - 60), 3)!;
      const exits = [...game.world.chunks.values()].flatMap((c) => c.objs.filter((o) => o && o.arch === (terminal ? ARCH.terminus : ARCH.stairs))) as Obj[];
      const exit = (w: { x: number; z: number }): number => Math.min(...exits.map((o) => Math.hypot(o.x - w.x, o.z - w.z)));
      const { people } = game as { people: People };
      const got = new Map<Walker, { x: number; z: number }>();
      const came = new Set<Walker>();
      const watch = <T extends unknown[], R>(call: (...a: T) => R, seen: (w: Walker) => void) => (...a: T): R => {
        const before = new Set(people.list.filter((w) => w.active));
        const r = call(...a);
        for (const w of people.list) if (w.active && !before.has(w)) seen(w);
        return r;
      };
      people.alight = watch(people.alight.bind(people), (w) => got.set(w, { x: w.obj.x, z: w.obj.z }));
      let halt: Halt | null = null;
      people.arrive = watch(people.arrive.bind(people), (w) => {
        came.add(w);
        expect(exit(w.obj), 'who arrives comes from there').toBeLessThan(terminal ? 12 : 3);
      });
      let off = 0;
      let gone = 0;
      const waited = new Set<Walker>();
      live(game, 90, () => {
        halt ??= t.halt;
        for (const w of came) if (w.mode === 'queue' && w.halt === halt) waited.add(w);
        for (const [w, last] of got) {
          if (w.active) {
            last.x = w.obj.x;
            last.z = w.obj.z;
            continue;
          }
          got.delete(w);
          gone++;
          expect(exit(last), 'where somebody was last seen').toBeLessThan(terminal ? 12 : 3);
        }
        off = Math.max(off, gone + got.size);
      }, ['trains', 'people']);
      const here = `city ${seed}, ${x.toFixed(0)},${z.toFixed(0)}: `;
      expect(halt, `${here}the train has called`).not.toBeNull();
      expect(off, `${here}somebody got off`).toBeGreaterThan(1);
      expect(gone, `${here}everybody has left`).toBe(off);
      expect(came.size, `${here}somebody arrived`).toBeGreaterThan(0);
      expect(waited.size, `${here}who arrived has waited for a train`).toBe(came.size);
      looked++;
    }
    expect(looked, 'stations of this kind').toBeGreaterThan(0);
  });
});

test('two sorts of fast trains share the lines, each with carriages of its own', () => {
  const world = new World(2);
  const trains = quiet(world, 2);
  const [x, z] = along(rails(world)[0]!.pts, 0);
  const env = { x, z, range: 200, tick: 0 };
  const came = { express: 0, crimson: 0 };
  let sent = 0;
  for (let k = 0; k < 20_000 && sent < 400; k++) {
    const t = trains.spawn(env, 'passenger');
    if (!t) continue;
    sent++;
    const [first, ...rest] = t.cars.map((o) => o.arch.key);
    if (first === 'express' || first === 'crimson') {
      came[first]++;
      expect(new Set(rest)).toEqual(new Set([`${first}car`]));
      expect(t.make.calls).toBe('large');
      expect(rest.length === 4 || rest.length === 5).toBe(true);
    }
    for (const o of [...t.cars]) world.destroy(o);
    t.active = false;
  }
  expect(sent).toBe(400);
  // Neither is rare next to the other.
  expect(came.express).toBeGreaterThan(20);
  expect(came.crimson).toBeGreaterThan(20);
  // The same train in every way but its looks.
  const { engine: a, cars: b, tints: c, ...white } = MAKES.express;
  const { engine: d, cars: e, tints: f, ...red } = MAKES.crimson;
  expect(red).toEqual(white);
  expect([a, ...b, ...c]).not.toEqual([d, ...e, ...f]);
});

test('short goods trains turn off to the goods yard, and nobody else', () => {
  const bad: string[] = [];
  let chosen = 0;
  let closed = 0;
  // In the last cities some yards hang on a railway that leads nowhere else already from the site before.
  for (const seed of [...SEEDS, 84, 163]) {
    const world = city(seed);
    const { plan } = world;
    for (const yard of goodsYards(world).slice(0, SEEDS.includes(seed) ? 3 : Infinity)) {
      const trains = quiet(world, seed);
      // Back along the siding to where it leaves the other railways.
      let line = yard;
      let node = yard.layout!.end > 0 ? yard.a : yard.b;
      for (let k = 0; k < 20 && !crossing(node); k++) {
        plan.around(node.x - 1, node.z - 1, node.x + 1, node.z + 1);
        line = onward(line, node)!;
        node = line.a === node ? line.b : line.a;
      }
      const at = `city ${seed}, ${node.x.toFixed(0)},${node.z.toFixed(0)}`;
      if (!crossing(node)) bad.push(`${at}: the siding comes from nowhere`);
      const start = (make: Make, n: number): Train => trains.launch(make.kind, line, line.b === node ? -1 : 1, 0, n, make)!;
      const trainsOf = { passenger: start(MAKES.regional, 3), short: start(MAKES.shuttle, 4), long: start(MAKES.containers, 8) };
      // On the siding, everything leads to the yard and nowhere else.
      if (!inside(trains).bound(trainsOf.passenger, beside(node))) bad.push(`${at}: nobody knows where the siding ends`);
      // All of the junction: whoever comes in on another railway goes on from switch to switch until he is out of it.
      // The middle belongs to it even where nothing crosses there.
      const inner = (o: Node): boolean => o.lines.every((l) => l.kind !== 'rail' || (l.length < CURVE + 1 && crossing(l.a === o ? l.b : l.a)));
      const own = new Set([node]);
      for (const n of own) for (const l of n.lines) for (const o of [l.a, l.b]) if (l.kind === 'rail' && ((crossing(o) && zone(o) === zone(node)) || inner(o))) own.add(o);
      for (const n of own) {
        for (const from of n.lines) {
          if (from.kind !== 'rail' || from === line || (own.has(from.a) && own.has(from.b))) continue;
          const goes = (t: Train | null): Set<Line> => {
            const out = new Set<Line>();
            const look = (l: Line, at: Node): void => {
              for (const next of t ? [inside(trains).route(t, l, at)] : ways(l, at)) {
                if (!next) continue;
                const far = next.a === at ? next.b : next.a;
                if (own.has(far)) look(next, far);
                else out.add(next);
              }
            };
            look(from, n);
            return out;
          };
          const all = goes(null);
          if (!all.has(line)) continue;
          if (all.size < 2) {
            closed++;
            continue;
          }
          chosen++;
          if (!goes(trainsOf.short).has(line)) bad.push(`${at}: a short goods train passes the yard`);
          for (const key of ['passenger', 'long'] as const) if (goes(trainsOf[key]).has(line)) bad.push(`${at}: a ${key} train goes to the yard`);
        }
      }
      sweep(world, trains);
    }
  }
  expect(bad).toEqual([]);
  expect(chosen).toBeGreaterThan(5);
  expect(closed, 'railways that lead to a yard only').toBe(0);
});

test('a railway that goes straight over a crossing of four and then only to a yard is known as one', () => {
  const none = [false, false, false, false];
  /** From the first site east to a crossing of four, and from there to a site with nothing else but a yard in its south. */
  const known = (curve: [number, number]): string => {
    const hubs = [
      { ux: 1, uz: 0, arms: [true, true, true, false], count: 3, yard: -1, curves: [] },
      { ux: 1, uz: 0, arms: [true, true, true, true], count: 4, yard: -1, curves: [curve] },
      { ux: 1, uz: 0, arms: [false, true, true, false], count: 2, yard: 1, curves: [[1, 2]] },
    ];
    const world = { plan: { macro: { hub: (i: number, j: number) => (j === 0 && hubs[i]) || { ux: 1, uz: 0, arms: none, count: 0, yard: -1, curves: [] } } } };
    const trains = Object.assign(Object.create(Trains.prototype) as Trains, { world });
    const node = { id: (32768 * 65536 + 32768) * 16384 } as Node;
    return inside(trains).leads(node, { a: node, pts: [0, 0, 50, 0], length: 50 } as unknown as Line);
  };
  // Who comes from the west has no switch here.
  expect(known([0, 1])).toBe('yard');
  expect(known([3, 0])).toBe('yard');
  // And here he may turn.
  expect(known([2, 3])).toBe('on');
  expect(known([1, 2])).toBe('on');
});

test('long trains do not set out where others only join and buffers follow', () => {
  let looked = 0;
  for (const seed of SEEDS) {
    const world = city(seed);
    const trains = quiet(world, seed);
    for (const node of new Set(rails(world).flatMap((l) => [l.a, l.b]))) {
      if (Math.abs(node.x) > 2300 || Math.abs(node.z) > 2300 || node.lines.filter((l) => l.kind === 'rail').length !== 3) continue;
      for (const line of node.lines) {
        if (line.kind !== 'rail' || ways(line, node).length !== 1) continue;
        // On from here to the very end, if there is no choice on the way.
        let l = line;
        let n = node;
        let far = 0;
        let ends = false;
        while (far < 1500) {
          world.plan.around(n.x - 1, n.z - 1, n.x + 1, n.z + 1);
          const on = ways(l, n);
          ends = on.length === 0;
          if (on.length !== 1) break;
          l = on[0]!;
          n = l.a === n ? l.b : l.a;
          far += l.length;
        }
        if (!ends) continue;
        looked++;
        const t = new Train();
        inside(trains).put(t, MAKES.containers, line, line.b === node ? 1 : -1, Math.max(5, line.length - 60), 8);
        expect(inside(trains).closes(t, beside(node)), `city ${seed}, ${node.x.toFixed(0)},${node.z.toFixed(0)}`).toBe(true);
      }
    }
  }
  expect(looked).toBeGreaterThan(0);
});

describe('a switch without its lamp', () => {
  /** Ways into a junction where there is a choice, one after the other, with the lamp in place. */
  function* switches(world: World, fits: (node: Node, line: Line) => boolean = () => true): Generator<{ node: Node; line: Line; all: Line[]; lamp: Obj }> {
    const nodes = new Set(rails(world).flatMap((l) => [l.a, l.b]).filter((n) => crossing(n) && Math.abs(n.x) < 2300 && Math.abs(n.z) < 2300));
    let found = 0;
    for (const node of nodes) {
      const line = node.lines.find((l) => l.kind === 'rail' && ways(l, node).length > 1 && fits(node, l));
      if (!line) continue;
      world.stream(node.x, node.z, 60, 9999);
      const c = [...world.chunks.values()].find((k) => k.data.points.some((p) => p.node === node));
      const lamp = c?.objs[c.data.points.find((p) => p.node === node)!.item];
      if (lamp) yield { node, line, all: ways(line, node), lamp };
      if (lamp && ++found === 3) return;
    }
  }

  test('is passed straight on by everybody', () => {
    let looked = 0;
    let bent = 0;
    for (const seed of SEEDS) {
      const world = new World(seed);
      for (const { node, line, all, lamp } of switches(world)) {
        looked++;
        const trains = quiet(world, seed);
        const dir = line.b === node ? 1 : -1;
        const next = (n: number): Line => {
          const t = new Train();
          inside(trains).sent = n;
          inside(trains).put(t, MAKES.regional, line, dir, Math.max(5, line.length - 60), 3);
          return t.path[t.path.findIndex((l) => l.line === line && l.dir === dir) + 1]!.line;
        };
        for (let n = 0; n < 12; n++) if (next(n) !== all[0]) bent++;
        world.destroy(lamp);
        for (let n = 0; n < 12; n++) expect(next(n)).toBe(all[0]);
        // And nobody stands in front of it.
        const t = trains.launch('passenger', line, dir, Math.max(5, line.length - 60), 3)!;
        const env = { x: node.x, z: node.z, range: 5000, tick: 0 };
        let over = false;
        for (let time = 0; time < 40 && !over; time += DT) {
          trains.update(DT, env);
          over = spans(t, all[0]!).length > 0 && spans(t, line).length === 0;
        }
        expect(over, `city ${seed}, ${node.x.toFixed(0)},${node.z.toFixed(0)}`).toBe(true);
        sweep(world, trains);
      }
    }
    expect(looked).toBeGreaterThan(3);
    // With a lamp some do turn off, or this would prove nothing.
    expect(bent).toBeGreaterThan(5);
  });

  test('does not let long trains set out towards buffers', () => {
    let looked = 0;
    // Here a railway goes straight on to its end behind a junction.
    for (const seed of [2, 3]) {
      const world = new World(seed);
      const trains = quiet(world, seed);
      for (const { node, line, lamp } of switches(world, (n, l) => inside(trains).leads(n, ways(l, n)[0]!) !== 'on')) {
        looked++;
        const closes = (): boolean => {
          const t = new Train();
          inside(trains).put(t, MAKES.containers, line, line.b === node ? 1 : -1, Math.max(5, line.length - 60), 8);
          return inside(trains).closes(t, beside(node));
        };
        expect(closes()).toBe(false);
        world.destroy(lamp);
        expect(closes()).toBe(true);
      }
    }
    expect(looked).toBeGreaterThan(0);
  });
});
