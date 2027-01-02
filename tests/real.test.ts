import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/cities/names';
import { AFLOAT } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Survey } from '../src/sim/atlas';
import { Game } from '../src/sim/game';
import { snowAt } from '../src/sim/seasons';
import { faults } from '../src/sim/plan/check';
import { Cutter } from '../src/sim/plan/chunk';
import type { Item } from '../src/sim/plan/fill';
import { Land } from '../src/sim/plan/land';
import { Painter, paintFence } from '../src/sim/plan/ground';
import { ROADS, type Block, type Line } from '../src/sim/plan/net';
import { ended } from '../src/sim/plan/paving';
import { laneFor } from '../src/sim/plan/profile';
import { along, away, inside, triangles } from '../src/sim/plan/shape';
import { clearance, inner, junction } from '../src/sim/plan/streets';
import { Parts } from '../src/sim/plan/parts';
import { FIRST, Fence, RealPlan } from '../src/sim/plan/real';
import { boxAt } from '../src/sim/plan/waiting';
import { BANK, CH } from '../src/sim/terrain';
import { corrections, everything, messina as map, parts, sheets, streets, ways } from './cities';

const SEED = 7;
const all = parts();
const city = (seed = SEED, of = all): RealPlan => new RealPlan(map, seed, false, of);

it('keeps the hills of Messina as snowy as the streets all year', () => {
  const game = new Game({ seed: SEED, plan: city() });
  const y = game.world.land.high(Math.floor(-875 / CH), Math.floor(-426 / CH));
  expect(y).toBeGreaterThan(74);
  for (let month = 0; month < 12; month++) {
    game.setYear(month / 3);
    expect(snowAt(game.weather, -875, y, -426)).toBe(game.weather.snow);
  }
});

/** Metres from a place to a closed line. */
function apart(p: readonly number[], x: number, z: number): number {
  let best = Infinity;
  for (let k = 0; k < p.length; k += 2) {
    const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return best;
}

describe('the map of Messina', () => {
  const plan = city();
  const whole = everything(plan);

  it('is a plan like any other', () => {
    expect(faults(whole, true)).toEqual([]);
  });

  it('has the marks that lie out on the sea, each once, and they float', () => {
    // In the bay north of the Neptune, from beside the quay to far out. Their tint tells them from what is there anyway.
    const out = [[370, -800], [400, -837], [460, -913]] as const;
    const marked = new RealPlan({ ...map, landmarks: [...map.landmarks, ...out.map(([x, z]): (typeof map.landmarks)[number] => ['pontoon', x, z, 90, 1, 1, 1])] }, SEED, false, parts());
    const cutter = new Cutter(marked, marked.land());
    for (const [x, z] of out) {
      const chunk = cutter.cut(Math.floor(x / CH), Math.floor(z / CH));
      const found = chunk.items.flatMap((it, k) => (it.tint === 1 && it.x === x && it.z === z ? [k] : []));
      expect(found, `${x},${z}`).toHaveLength(1);
      expect(chunk.floats).toContain(found[0]);
    }
  });

  it('has its stop lines where a street has left the one beside it, or a car would wait on the rails there', () => {
    const over: string[] = [];
    let looked = 0;
    for (const n of whole.net.nodes) {
      if (n.lines.filter((l) => ROADS[l.kind]).length < 3) continue;
      const j = junction(n);
      if (j.rail) continue;
      for (const a of j.arms) {
        if (a.inner) continue;
        looked++;
        const [x, z, dx, dz] = along(a.line.pts, a.start ? a.clear + 3 : a.line.length - a.clear - 3);
        for (const b of j.arms) {
          if (b === a || a.dx * b.dx + a.dz * b.dz < 0) continue;
          if ([-a.half, 0, a.half].some((o) => away(b.line.pts, x - dz * o, z + dx * o) < b.half - 0.2)) over.push(`${n.x.toFixed(0)},${n.z.toFixed(0)}: ${a.line.length.toFixed(0)} m, line at ${a.clear.toFixed(0)}`);
        }
      }
    }
    expect(looked).toBeGreaterThan(2000);
    // A few stay: an avenue and a street that run side by side for 77 m, and those so short that a car would have no room before the next line.
    // Two more far south, past the border, where the wider map has a junction that is only looked at.
    expect(over.length, over.join('; ')).toBeLessThan(8);
  });

  it('has room for a car between two lines, or both junctions are one', () => {
    const none: string[] = [];
    for (const l of whole.net.lines) {
      if (!ROADS[l.kind] || inner(l)) continue;
      const [a, b] = [clearance(l, true), clearance(l, false)];
      // The very short ones that end somewhere never had it.
      if (l.length > 20 && l.length - a - b < 6) none.push(`${l.a.x.toFixed(0)},${l.a.z.toFixed(0)}: ${l.length.toFixed(1)} m, lines at ${a.toFixed(1)} and ${b.toFixed(1)}`);
      if (l.length < a + b) none.push(`over each other at ${l.a.x.toFixed(0)},${l.a.z.toFixed(0)}`);
    }
    expect(none).toEqual([]);
  });

  it('has the same junctions in whatever order its sheets arrive', { timeout: 120_000 }, () => {
    const some = parts([]);
    const late = city(SEED, some);
    const [one, other] = [new Cutter(plan, plan.land()), new Cutter(late, late.land())];
    const lines = (c: Cutter, nodes: typeof whole.net.nodes): string[] =>
      nodes.filter((n) => n.lines.some((l) => ROADS[l.kind])).map((n) => `${n.x.toFixed(1)},${n.z.toFixed(1)}: ${c.junction(n).arms.map((a) => `${a.clear.toFixed(2)} ${a.group} ${a.inner ?? false}`).sort().join('; ')}`).sort();
    // Somebody looks at all junctions while only the first sheets are there, from the last one on.
    [...sheets.keys()].reverse().forEach((k, i) => {
      some.take(k, sheets[k]!);
      if (i === 1) lines(other, everything(late).net.nodes);
    });
    expect(lines(other, everything(late).net.nodes)).toEqual(lines(one, whole.net.nodes));
  });

  it('has every street of the source in the centre, or a reason why not', () => {
    const roads = whole.net.lines.filter((l) => l.kind === 'street' || l.kind === 'link' || l.kind === 'lane');
    const lost: string[] = [];
    let there = 0;
    for (const [id, name, kind, why, p] of streets.ways) {
      if (why !== null) {
        expect(why.length, `the reason of ${id}`).toBeGreaterThan(8);
        continue;
      }
      let [far, all] = [0, 0];
      for (let k = 2; k < p.length; k += 2) {
        const n = Math.ceil(Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!) / 4);
        for (let i = 0; i < n; i++) {
          const [x, z] = [0, 1].map((c) => p[k - 2 + c]! + ((p[k + c]! - p[k - 2 + c]!) * (i + 0.5)) / n) as [number, number];
          all++;
          if (!roads.some((l) => away(l.pts, x, z) < 9)) far++;
        }
      }
      if (far > all * 0.25) lost.push(`${id} ${kind} ${name}`);
      else there++;
    }
    expect(lost).toEqual([]);
    expect(there).toBeGreaterThan(120);
  });

  it('has the streets that are for people alone, those of the source and those corrected by hand', () => {
    const [first] = map.sheets!.count;
    const alone = new Set(whole.net.lines.filter((l) => l.foot).map((l) => ways.lines[l.id - FIRST - first]!).flat());
    const byHand = corrections.flatMap((c) => c.foot ?? []);
    expect(byHand.length).toBeGreaterThan(2);
    for (const id of byHand) if (ways.lines.some((w) => w.includes(id))) expect(alone.has(id), `way ${id}`).toBe(true);
    const cars = new Set(whole.net.lines.filter((l) => l.kind === 'street' && !l.foot).map((l) => l.id));
    const wrong = streets.ways.filter(([id, , kind, why]) => why === null && (kind === 'pedestrian' || byHand.includes(id)) && ways.lines.some((w, k) => w[0] === id && w.length === 1 && cars.has(FIRST + first + k)));
    expect(wrong.map(([id, name]) => `${id} ${name}`)).toEqual([]);
  });

  it('has no house where a fountain or a statue stands', () => {
    const marks = map.landmarks.filter(([what]) => what === 'fountain' || what === 'statue');
    expect(marks.length).toBeGreaterThan(12);
    const houses = sheets.flatMap((q) => q.blocks.flatMap((b) => b.houses ?? []));
    const under: string[] = [];
    for (const [what, x, z] of marks) {
      for (let k = 0; k < houses.length; k += 7) {
        const [hx, hz, turn, w, d] = houses.slice(k, k + 5) as [number, number, number, number, number];
        const [c, q] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
        const [dx, dz] = [x - hx, z - hz];
        if (Math.abs(dx * c - dz * q) < w / 2 && Math.abs(dx * q + dz * c) < d / 2) under.push(`${what} at ${x.toFixed()},${z.toFixed()}`);
      }
    }
    expect(under).toEqual([]);
  });

  it('names its sources', () => {
    for (const word of ['OpenStreetMap contributors', 'ODbL', 'Regione Siciliana', 'CC BY 4.0']) expect(map.notice).toContain(word);
    for (const s of sheets) expect(s.notice).toBe(map.notice);
  });

  it('leaves no gap between its blocks', () => {
    const [w, n, e, s] = map.bounds;
    const area = whole.net.blocks.reduce((sum, b) => sum + b.area, 0);
    expect(area / ((e - w) * (s - n))).toBeCloseTo(1, 3);
  });

  it('has ground under all of every block', () => {
    const bare = whole.net.blocks.filter((b) => {
      const t = triangles(b.pts);
      let sum = 0;
      for (let k = 0; k < t.length; k += 3) {
        const [p, q, r] = [t[k]! * 2, t[k + 1]! * 2, t[k + 2]! * 2];
        sum += ((b.pts[q]! - b.pts[p]!) * (b.pts[r + 1]! - b.pts[p + 1]!) - (b.pts[r]! - b.pts[p]!) * (b.pts[q + 1]! - b.pts[p + 1]!)) / 2;
      }
      return Math.abs(sum - b.area) > 1;
    });
    expect(bare.map((b) => `${b.id} at ${b.pts[0]!.toFixed()},${b.pts[1]!.toFixed()}`)).toEqual([]);
  });

  it('has streets that are level from one pavement to the other, and even along their way', () => {
    const land = plan.land();
    let [all, leaning, climbing] = [0, 0, 0];
    for (const l of whole.net.lines) {
      if (l.kind !== 'street') continue;
      for (let s = 6; s < l.length - 6; s += 6) {
        const [x, z, dx, dz] = along(l.pts, s);
        const [a, b] = [-l.half, l.half].map((o) => land.ground(x - dz * o, z + dx * o)) as [number, number];
        all++;
        if (Math.abs(a - b) / l.half / 2 > 0.1) leaning++;
        if (Math.abs(land.ground(x + dx * 6, z + dz * 6) - land.ground(x - dx * 6, z - dz * 6)) / 12 > 0.2) climbing++;
      }
    }
    // Where two of them are close to each other on a steep hill there is no room for a bank between them.
    expect(leaning / all).toBeLessThan(0.045);
    expect(climbing / all).toBeLessThan(0.02);
  });

  it('has no ground that is too steep', () => {
    const land = plan.land();
    let high = 0;
    const [w, n, e, s] = map.bounds;
    const steep: string[] = [];
    for (let x = w; x < e; x += 13) {
      for (let z = n; z < s; z += 13) {
        if (!inside(map.fence, x, z)) continue;
        if (land.steepness(x, z) >= BANK) steep.push(`${x},${z}`);
        high = Math.max(high, land.ground(x, z));
      }
    }
    expect(steep).toEqual([]);
    expect(high).toBeGreaterThan(40);
  });

  it('knows both ends of a street wherever it can be built', () => {
    // Which sheets a line needs: all that have a block at one of its nodes.
    const at = new Map<number, Set<number>>();
    sheets.forEach((s, k) => s.numbers!.nodes.forEach((n) => at.set(n, (at.get(n) ?? new Set()).add(k))));
    for (const s of sheets) {
      s.lines.forEach(([, a, b, , ...between]) => {
        const need = new Set([...at.get(s.numbers!.nodes[a]!)!, ...at.get(s.numbers!.nodes[b]!)!]);
        const all = [s.nodes[a * 2]!, s.nodes[a * 2 + 1]!, ...between, s.nodes[b * 2]!, s.nodes[b * 2 + 1]!];
        for (let k = 0; k < all.length; k += 2) {
          for (const n of need) {
            const [w, north, e, south] = map.sheets!.list[n]!.bounds;
            expect(all[k]! >= w - 0.1 && all[k]! <= e + 0.1 && all[k + 1]! >= north - 0.1 && all[k + 1]! <= south + 0.1).toBe(true);
          }
        }
      });
    }
  });

  it('is the same every time', () => {
    const look = (): string => {
      const { world } = new Game({ seed: SEED, plan: city() });
      return JSON.stringify([world.cutter.cut(0, 0), world.cutter.cut(2, -1)].map((t) => t.items.map((i) => [i.arch.key, i.x, i.z, i.tint])));
    };
    expect(look()).toBe(look());
  });
});

describe('what stands in Messina', () => {
  const plan = city();
  const { world } = new Game({ seed: SEED, plan });
  const { cutter } = world;
  const { net } = plan.around(-260, -480, 420, 380).reduce((a, f) => ({ net: { blocks: [...a.net.blocks, ...f.net.blocks], lines: [...new Set([...a.net.lines, ...f.net.lines])] } }), { net: { blocks: [] as Block[], lines: [] as Line[] } });
  const items: Item[] = [];
  const [w, n, e, s] = map.bounds;
  for (let i = Math.floor(Math.max(w, -260) / CH); i <= Math.min(e, 420) / CH; i++) for (let j = Math.floor(Math.max(n, -480) / CH); j <= Math.min(s, 380) / CH; j++) items.push(...cutter.cut(i, j).items);
  const yards = net.blocks.flatMap((b) => cutter.fill(b, plan.areaOf(b)).yards);

  it('has parked cars, all of them in a space that one reaches from the road', () => {
    const cars = items.filter((it) => it.arch.cat === 'vehicles' && !AFLOAT.has(it.arch.key));
    // The map itself may stand a car in a bay painted at the kerb, which needs no yard.
    const kerbside = (it: Item): boolean => map.landmarks.some(([what, x, z]) => what === it.arch.key && Math.hypot(x - it.x, z - it.z) < 0.5);
    const lost = cars.filter((it) => !kerbside(it) && !yards.some((y) => y.stands.some((q) => q.taken && Math.hypot(q.x - it.x, q.z - it.z) < 0.5)));
    expect(cars.length).toBeGreaterThan(10);
    expect(lost.map((it) => `${it.arch.key} at ${it.x.toFixed(0)},${it.z.toFixed(0)}`)).toEqual([]);
    for (const y of yards) expect(y.drives.length).toBeGreaterThan(0);
  });

  it('has no parked cars and no ways into a yard on the streets for people alone', () => {
    const alone = net.lines.filter((l) => l.foot);
    expect(alone.length).toBeGreaterThan(20);
    for (const l of alone) expect(cutter.drives(l), `street at ${l.a.x.toFixed()},${l.a.z.toFixed()}`).toEqual([]);
    const parked = items.filter((it) => it.arch.cat === 'vehicles' && !AFLOAT.has(it.arch.key) && alone.some((l) => away(l.pts, it.x, it.z) < l.half + 2.6));
    expect(parked.map((it) => `${it.arch.key} at ${it.x.toFixed()},${it.z.toFixed()}`)).toEqual([]);
  });

  it('has red boxes at the lights only where cyclists have a lane', () => {
    let boxes = 0;
    for (const l of net.lines) {
      cutter.junction(l.a);
      cutter.junction(l.b);
      for (const start of [true, false]) {
        if (boxAt(l, start) === 0) continue;
        boxes++;
        expect(laneFor(l, 'cycle')).not.toBeNull();
      }
    }
    expect(boxes).toBeGreaterThan(0);
  });

  it('has ships at the quay, afloat and clear of everything, and no water lilies', () => {
    const ships = items.filter((it) => ['carferry', 'ferry', 'freighter'].includes(it.arch.key));
    expect(ships.length).toBe(4);
    for (const q of ships) {
      for (const [u, v] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const [dx, dz] = [(u * q.arch.w) / 2, (v * q.arch.d) / 2];
        const [x, z] = [q.x + Math.cos(q.yaw) * dx + Math.sin(q.yaw) * dz, q.z - Math.sin(q.yaw) * dx + Math.cos(q.yaw) * dz];
        expect(world.land.ground(x, z), `${q.arch.key} at ${x.toFixed(0)},${z.toFixed(0)}`).toBeLessThan(-1);
      }
      for (const it of items) if (it !== q && AFLOAT.has(it.arch.key)) expect(Math.hypot(it.x - q.x, it.z - q.z), `${it.arch.key} beside ${q.arch.key}`).toBeGreaterThan(q.arch.w / 2);
    }
    expect(items.some((it) => it.arch.key === 'lilies')).toBe(false);
  });
});

describe('the border', () => {
  it('holds a hole of any size, from any side and at any speed', () => {
    const fence = new Fence(map.fence, map.wet);
    const bad: string[] = [];
    for (const r of [0.85, 5, 15, 22]) {
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const h = { x: 40, z: -40, r, vx: 0, vz: 0 };
        for (let t = 0; t < 600; t++) {
          h.vx = Math.cos(a) * 45;
          h.vz = Math.sin(a) * 45;
          h.x += h.vx / 20;
          h.z += h.vz / 20;
          fence.hold(h);
          const by = apart(map.fence, h.x, h.z);
          if (bad.length < 9 && (!inside(map.fence, h.x, h.z) || by <= r - 0.6)) bad.push(`${r} m, way ${k}, at ${h.x.toFixed()},${h.z.toFixed()}: ${by.toFixed(2)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('is told once, and holds in a run, also on the water', () => {
    let told = 0;
    const plan = city();
    // On the sea off the arm of land around the harbour.
    const game = new Game({ seed: SEED, plan, mass: 200, x: 1900, z: -85 });
    game.hooks.cityEvent = (e) => {
      if (e === 'border') told++;
    };
    let wet = false;
    for (let t = 0; t < 60; t += 1 / 30) {
      if (game.choice) game.choose(game.choice[0]!);
      game.update(1 / 30, 1, 0);
      wet ||= game.world.land.ground(game.hole.x, game.hole.z) < -1.2;
      expect(inside(map.fence, game.hole.x, game.hole.z)).toBe(true);
    }
    expect(wet).toBe(true);
    expect(told).toBe(1);
  });

  it('is respected by visitors, or the hole would not get there', { timeout: 120_000 }, () => {
    const plan = city();
    const game = new Game({ seed: SEED, plan });
    const { hole, ufo } = game;
    let found = 0;
    for (let k = 0; k < map.fence.length; k += 2) {
      Object.assign(hole, { x: map.fence[k]!, z: map.fence[k + 1]!, vx: 0, vz: 0 });
      plan.fence.hold(hole);
      game.prepare();
      const at = ufo['spot'](hole, false);
      if (!at) continue;
      found++;
      expect(plan.fence.within(...at, ufo.r), at.join()).toBe(true);
    }
    expect(found).toBeGreaterThan(3);
  });
});

describe('a run in Messina', () => {
  let houses = 0;
  let runs = 0;
  it.each([SEED, 1, 2])('begins on the square, finds enough to eat and stays inside, seed %i', { timeout: 180_000 }, (seed) => {
    const game = new Game({ seed, plan: city(seed) });
    expect(Math.hypot(game.hole.x, game.hole.z)).toBeLessThan(3 * CH);
    const auto = new Autoplayer(game);
    for (let t = 0; t < 240 && !game.over; t += 1 / 30) {
      auto.update(1 / 30);
      game.update(1 / 30, auto.ix, auto.iz);
      expect(inside(map.fence, game.hole.x, game.hole.z)).toBe(true);
    }
    if (process.env['TELL']) console.log(`seed ${seed} after ${game.time.toFixed(0)} s: ${game.widest.toFixed(1)} m, ${game.counts.buildings} buildings`);
    expect(game.over).toBe(false);
    expect(game.widest).toBeGreaterThan(3.5);
    houses += game.counts.buildings;
    runs++;
  });

  // How many it is in one run depends on where that ends: among houses, or at the harbour.
  it('takes houses too, over all runs', () => {
    if (runs === 3) expect(houses).toBeGreaterThan(15);
  });
});

describe('traffic in Messina', () => {
  it.each([[-40, 40], [100, 780]])('keeps off the streets for people alone around %i, %i', { timeout: 120_000 }, (x, z) => {
    const game = new Game({ seed: SEED, plan: city(), near: [x, z] });
    const seen = new Set<string>();
    let driving = 0;
    for (let k = 0; k < 60 * 30; k++) {
      game.update(1 / 30, 0, 0);
      if (k % 10 > 0) continue;
      for (const c of game.traffic.cars) {
        if (!c.active || c.duty || c.hunter) continue;
        driving++;
        if (c.line.foot) seen.add(`${c.obj.arch.key} at ${c.obj.x.toFixed()},${c.obj.z.toFixed()}`);
      }
    }
    expect(driving).toBeGreaterThan(500);
    expect([...seen]).toEqual([]);
  });
});

describe('streets that end among people', () => {
  const plan = city();
  const ends = [...new Set(everything(plan).net.lines.filter((l) => ROADS[l.kind]).flatMap((l) => [l.a, l.b]))].flatMap((n) => {
    const a = ended(junction(n));
    return a ? [{ x: n.x, z: n.z, a }] : [];
  });

  it('are none at Piazza Duomo, whose street runs along the houses', () => {
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.filter((e) => Math.hypot(e.x, e.z) < 130).map((e) => `${e.x.toFixed()},${e.z.toFixed()}`)).toEqual([]);
  });

  it('lets the traffic of the square run for three minutes, off the paving', { timeout: 240_000 }, () => {
    const game = new Game({ seed: SEED, plan: city(), near: [-44, 49] });
    const since = new Map<object, number>();
    const seen = new Set<string>();
    let [longest, there] = [0, 0];
    for (let k = 0; k < 180 * 30; k++) {
      game.update(1 / 30, 0, 0);
      for (const c of game.traffic.cars) {
        if (!c.active || c.duty || c.hunter || c.v >= 0.05) since.delete(c);
        else if (!since.has(c)) since.set(c, game.time);
        else if (Math.hypot(c.obj.x + 44, c.obj.z - 49) < 100) longest = Math.max(longest, game.time - since.get(c)!);
        if (!c.active || c.duty || c.hunter) continue;
        if (c.line.foot) seen.add(`${c.obj.arch.key} at ${c.obj.x.toFixed()},${c.obj.z.toFixed()}`);
        if (Math.hypot(c.obj.x + 7, c.obj.z - 72) < 25) there++;
      }
    }
    expect([...seen]).toEqual([]);
    expect(longest).toBeLessThan(60);
    // Cars do use the street on the south side of the square.
    expect(there).toBeGreaterThan(0);
  });
});

describe('the places to begin', () => {
  it.each(Object.entries(PLACES))('%s is on land, inside the border and with a crossing close by', (_, [x, z]) => {
    const game = new Game({ seed: SEED, plan: city(), near: [x, z] });
    const { hole } = game;
    expect(Math.hypot(hole.x - x, hole.z - z)).toBeLessThan(90);
    expect(inside(map.fence, hole.x, hole.z)).toBe(true);
    expect(apart(map.fence, hole.x, hole.z)).toBeGreaterThan(20);
    expect(game.world.land.ground(hole.x, hole.z)).toBeGreaterThanOrEqual(0);
    expect(game.world.cutter.areaAt(hole.x, hole.z)).not.toBeNull();
  });
});

describe('the sheets of a large city', () => {
  const tell = (plan: RealPlan): string => {
    const { cutter } = new Game({ seed: SEED, plan }).world;
    return JSON.stringify([[0, 0], [3, -8], [8, 2]].map(([i, j]) => cutter.cut(i!, j!).items.map((q) => [q.arch.key, q.x, q.z, q.yaw, q.tint])));
  };
  const walk = (plan: RealPlan, x: number, z: number): void => {
    while (!plan.prepare(x, z, 400, 1000, () => performance.now()));
  };

  it('are dropped when nobody is around, and come back the same', () => {
    const plan = city();
    walk(plan, 0, 0);
    const before = tell(plan);
    const near = plan.size;
    const old = plan.at(0, 0);
    walk(plan, -400, 2300);
    expect(plan.ready(0, 0, 0, 0)).toBeNull();
    walk(plan, 0, 0);
    expect(plan.size).toBeLessThan(near * 1.6);
    expect(plan.at(0, 0)).not.toBe(old);
    expect(tell(plan)).toBe(before);
    // Whichever way one came.
    const other = city();
    walk(other, 500, -1400);
    walk(other, 0, 0);
    expect(tell(other)).toBe(before);
  });

  it('do not depend on which of their neighbours are there', () => {
    // Around bus stops at the edges of tiles, where it once did.
    const all = city();
    all.around(-3000, -3000, 3000, 3000);
    const { cutter } = new Game({ seed: SEED, plan: all }).world;
    const show = (c: Cutter, i: number, j: number): string => JSON.stringify(c.cut(i, j).items.map((q) => [q.arch.key, q.x, q.z, q.yaw, q.tint]));
    for (const [i, j] of [[0, -13], [-5, -15], [4, 14], [7, -23], [6, 14], [-2, -15]] as const) {
      expect(show(new Game({ seed: SEED, plan: city() }).world.cutter, i, j), `chunk ${i}, ${j}`).toBe(show(cutter, i, j));
    }
  });

  it('are filled a little at a time, and end up the same', () => {
    const show = (c: Cutter, i: number, j: number): string => JSON.stringify(c.cut(i, j).items.map((q) => [q.arch.key, q.x, q.z, q.yaw, q.tint]));
    // The hill with the most houses, the harbour, and the square of the Duomo.
    for (const [i, j] of [[-10, -18], [19, 3], [0, 0]] as const) {
      // Without a game, which fills the blocks around its start.
      const fresh = (): Cutter => {
        const plan = city();
        return new Cutter(plan, new Land(plan));
      };
      const cutter = fresh();
      let pieces = 0;
      while (cutter.advance(i, j)) {
        // Somebody needs one of them at once.
        if (++pieces === 15) for (const f of cutter.plan.around(i * CH, j * CH, i * CH, j * CH)) for (const b of f.net.blocks.slice(0, 2)) cutter.fill(b, cutter.plan.areaOf(b));
        if (pieces > 100_000) throw new Error('it goes on and on');
      }
      expect(pieces, `pieces of chunk ${i}, ${j}`).toBeGreaterThanOrEqual(15);
      expect(cutter.advance(i, j)).toBe(false);
      expect(show(cutter, i, j), `chunk ${i}, ${j}`).toBe(show(fresh(), i, j));
    }
  });

  it('has every post of the border in the chunk where it stands', () => {
    const fence = city().fence!;
    const { posts, land } = fence;
    const keys = new Set(posts.map((q) => `${Math.floor(q.x / CH)},${Math.floor(q.z / CH)}`));
    expect([...keys].reduce((n, k) => n + fence.postsIn(...(k.split(',').map(Number) as [number, number])).length, 0)).toBe(posts.length);
    expect(fence.postsIn(10_000, 10_000)).toEqual([]);
    // And the whole line on land is painted, however long it is.
    let painted = 0;
    const [p] = land as [number[]];
    for (const c of new Set(p.flatMap((x, k) => (k % 2 === 0 ? [`${Math.floor(x / CH)},${Math.floor(p[k + 1]! / CH)}`] : [])))) {
      const [i, j] = c.split(',').map(Number) as [number, number];
      const g = new Painter(i * CH, j * CH, CH);
      paintFence(g, land);
      expect(g.polys.length, `chunk ${c}`).toBeGreaterThan(0);
      painted++;
    }
    expect(painted).toBeGreaterThan(50);
  });

  it('may go and come back while one plays', () => {
    const plan = city();
    const game = new Game({ seed: SEED, plan, mass: 60, x: 0, z: 0 });
    game.prepare();
    const look = (): string => JSON.stringify(game.world.cutter.cut(0, 0).items.map((q) => [q.arch.key, q.x, q.z, q.yaw, q.tint]));
    const before = look();
    const old = plan.at(0, 0);
    const go = (x: number, z: number): void => {
      for (let k = 0; k < 900; k++) {
        const { hole } = game;
        const d = Math.hypot(x - hole.x, z - hole.z);
        if (d < 1) return;
        game.hunger = 100;
        game.update(1 / 30, 0, 0);
        if (game.choice) game.choose(game.choice[0]!);
        [hole.x, hole.z] = [hole.x + ((x - hole.x) / d) * Math.min(d, 3), hole.z + ((z - hole.z) / d) * Math.min(d, 3)];
        game.world.prepare(hole.x, hole.z, 4, () => performance.now());
      }
      throw new Error('it did not get there');
    };
    go(280, -1500);
    expect(plan.ready(0, 0, 0, 0)).toBeNull();
    go(0, 0);
    expect(plan.at(0, 0)).not.toBe(old);
    expect(look()).toBe(before);
  }, 120_000);

  // Blocks far ahead look farther than tiles are kept. Dropped again at once, such a block was begun anew in every
  // picture for ever, and nothing behind it was filled.
  it('are not dropped while a block needs them, so that all that lies ahead is filled in the end', () => {
    const game = new Game({ seed: 5, plan: city(5), x: -8, z: 2, mass: 30 });
    game.prepare();
    // A clock that is counted, so that no machine gets more done in a picture than another.
    let clock = 0;
    const world = game.world as unknown as { yonder: number[] };
    for (let k = 0; k < 1500 && (k === 0 || world.yonder.length > 0); k++) game.world.prepare(game.hole.x, game.hole.z, 40, () => clock++);
    expect(world.yonder).toEqual([]);
  }, 120_000);

  it('bring the ground with them, and the land behind them goes on as high', () => {
    const land = city().land();
    const some = parts([]);
    const plan = city(SEED, some);
    const late = new Cutter(plan, plan.land());
    // Somebody looked at the hills before they were there.
    expect(late.land.streets(-900, 700)).toBe(0);
    sheets.forEach((s, k) => some.take(k, s));
    expect(late.renew()).toBe(true);
    expect(late.renew()).toBe(false);
    expect(late.land.streets(-900, 700)).toBe(land.streets(-900, 700));
    expect(land.streets(-900, 700)).toBeGreaterThan(10);
    // Steps between the last sheet and what lies behind it would be cliffs.
    for (let z = -1500; z < 1790; z += 35) expect(land.steepness(-1792, z)).toBeLessThan(BANK);
    for (let x = -1790; x < 0; x += 35) expect(land.steepness(x, 1792)).toBeLessThan(BANK);
  });

  it('are on the map of the city as far as they have arrived', () => {
    const last = map.sheets!.list.findIndex(({ at }) => at[0] === 0 && at[1] === 0);
    const some = parts(sheets.flatMap((_, k) => (k === last ? [] : [k])));
    const survey = new Survey(SEED, false, city(SEED, some));
    for (let k = 0; k < 400 && (k < 20 || !survey.sheets(200, -900, 300, -700)); k++) survey.prepare(240, -800, 700, 20, () => performance.now());
    expect(survey.sheets(200, -900, 300, -700)).not.toBeNull();
    expect([...survey.drawn(-300, -1500, 700, -300)].length).toBeGreaterThan(3);
    const { parcels } = survey;
    some.take(last, sheets[last]!);
    expect(survey.parcels).toBe(parcels + 1);
  });

  it('do not keep the map of the city busy while one is on its way', () => {
    const last = map.sheets!.list.findIndex(({ at }) => at[0] === 0 && at[1] === 0);
    const survey = new Survey(SEED, false, city(SEED, parts(sheets.flatMap((_, k) => (k === last ? [] : [k])))));
    for (let k = 0; k < 400; k++) survey.prepare(240, -300, 700, 20, () => performance.now());
    expect(survey.here(240, -300, 700)).toBe(false);
    let asked = 0;
    // A clock that stands still: only the work that is left can end it.
    survey.prepare(240, -300, 700, 20, () => {
      if (asked++ > 500) throw new Error('it goes on and on');
      return 0;
    });
  });

  it('do not fail together when only one fails', async () => {
    let fail = true;
    const some = new Parts(map.sheets, async (n) => {
      await new Promise((go) => setTimeout(go, n === 0 ? 5 : 30));
      return n === 0 && fail ? null : sheets[n]!;
    });
    // One far away does not come, while those around the start are on their way.
    const far = some.around(-1000, -2400, 10);
    const near = some.around(700, 700, 10);
    expect(await far).toBe(false);
    expect(await near).toBe(true);
    // Those on their way already are waited for.
    fail = false;
    expect(await Promise.all([some.around(-1000, -2400, 10), some.around(-1000, -2400, 10)])).toEqual([true, true]);
  });

  it('share the street between two tiles', () => {
    const { net } = everything(city());
    expect(new Set(net.lines.map((l) => l.id)).size).toBe(net.lines.length);
    expect(new Set(net.nodes.map((q) => q.id)).size).toBe(net.nodes.length);
    const ids = new Set(net.blocks.map((b) => b.id));
    expect(ids.size).toBe(net.blocks.length);
    for (const l of net.lines) expect(l.left ?? l.right).not.toBeNull();
  });

  it('hold the hole where they have not arrived yet', () => {
    // North of the harbour, on the way to the sheet with the Duomo.
    const last = map.sheets!.list.findIndex(({ at }) => at[0] === 0 && at[1] === 0);
    const some = parts(sheets.flatMap((_, k) => (k === last ? [] : [k])));
    const plan = city(SEED, some);
    expect(plan.here(200, -840, 280, -760)).toBe(true);
    expect(plan.here(0, 0, 10, 10)).toBe(false);
    const game = new Game({ seed: SEED, plan, mass: 200, x: 240, z: -800 });
    let told = 0;
    game.hooks.cityEvent = (what) => void (what === 'waiting' && told++);
    const south = (seconds: number): void => {
      for (let t = 0; t < seconds; t += 1 / 30) {
        if (game.choice) game.choose(game.choice[0]!);
        game.update(1 / 30, 0, 1);
      }
    };
    south(30);
    const { z, r } = game.hole;
    expect(told).toBe(1);
    expect(plan.here(240 - r, z - r, 240 + r, z + r)).toBe(true);
    some.take(last, sheets[last]!);
    south(8);
    expect(game.hole.z).toBeGreaterThan(z + 20);
    expect(told).toBe(1);
  });
});
