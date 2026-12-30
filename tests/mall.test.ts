/** The large shopping centre: a place that fits, a way in from the road to every space, and a building that comes apart in any order. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import type { ArchKey } from '../src/sim/archetypes';
import { Box, cover, depth } from '../src/sim/boxes';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { COUNT, DOUBLE, ENOUGH, SALE, SPRAY, WARNING, type MallEvent } from '../src/sim/mall';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { Land } from '../src/sim/plan/land';
import { BOARD, BROAD, DEEP, EAVES, FIELDS, HALF, HALL, LANES, POST, POSTS, REACH, SHELL, SHOPS, WAY } from '../src/sim/plan/mall';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { inside, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf, type Site } from '../src/sim/plan/site';
import { CH } from '../src/sim/terrain';
import type { Obj } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '1,2,3,5,7,11').split(',').map(Number);
const N = 3;

interface Found {
  seed: number;
  q: Site;
  pts: Pts;
  land: Land;
  cutter: Cutter;
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = -N - 1; i <= N; i++) for (let j = -N - 1; j <= N; j++) for (const b of plan.face(i, j).net.blocks) if (b.mall) all.push({ seed, q: b.mall, pts: b.pts, land, cutter });
}
const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the place reaches, with its place in the frame of the site. */
function things({ q, cutter }: Found): Placed[] {
  const out: Placed[] = [];
  const done = new Set<string>();
  for (let a = -HALF - 4; a <= HALF + 4; a += 10) {
    for (let b = -10; b <= DEEP + 4; b += 10) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        if (Math.abs(u) < HALF && v > -8 && v < DEEP) out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

describe('the plan of the shopping centre', () => {
  test('there are some, and never two next to each other', () => {
    console.info(`${all.length} shopping centres in ${SEEDS.length} cities, the nearest at ${SEEDS.map((s) => Math.min(...all.filter((f) => f.seed === s).map((f) => Math.hypot(f.q.x, f.q.z))).toFixed(0)).join(', ')} m`);
    expect(all.length).toBeGreaterThanOrEqual(SEEDS.length);
    for (const f of all) for (const g of all) if (f !== g && f.seed === g.seed) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), name(f)).toBeGreaterThan(300);
  });

  test('lies inside its block, on level ground', () => {
    for (const f of all) {
      for (let a = -HALF; a <= HALF; a += 4) {
        for (let b = 0; b <= DEEP; b += 4) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts, x, z), `${name(f)}: ${a},${b}`).toBe(true);
          expect(Math.abs(f.land.ground(x, z)), `${name(f)}: ${a},${b}`).toBeLessThan(0.05);
        }
      }
    }
  });

  test('has a way in from a road that is there, clear of crossings and stops, and free lanes to the spaces and the yard', () => {
    const box = new Box();
    for (const f of all) {
      const { q, cutter } = f;
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, WAY), name(f)).toBe(true);
      expect(cutter.drives(q.line).filter((d) => d.block === q.id && d.wide !== TRACK_WIDE).length, name(f)).toBe(1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(8);
      const list = things(f).filter((it) => it.arch.cat !== 'people' && !it.y);
      /** Nothing stands on this piece of the ground. */
      const free = (a0: number, a1: number, b0: number, b1: number): void => {
        const [x, z] = siteOf(q, (a0 + a1) / 2, (b0 + b1) / 2);
        const lane = Object.assign(new Box(), { x, z, fx: -q.dz, fz: q.dx, hw: (a1 - a0) / 2, hd: (b1 - b0) / 2 });
        for (const it of list) {
          Object.assign(box, { x: it.x, z: it.z, fx: Math.sin(it.yaw), fz: Math.cos(it.yaw), hw: (it.arch.w * it.sx) / 2, hd: (it.arch.d * it.sz) / 2 });
          expect(depth(lane, box), `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeLessThan(0.02);
        }
      };
      free(-WAY / 2 + 0.2, WAY / 2 - 0.2, -q.verge, LANES[1]);
      for (const b of LANES) free(-REACH, REACH, b - 3, b + 3);
      free(38.6, 44.4, LANES[1], 62);
    }
  });

  test('is complete, and so is the building', () => {
    const wanted: Partial<Record<ArchKey, number>> = { mallgate: 1, mallend: 2, stockroom: 1, glassroof: FIELDS.length, glasspost: FIELDS.length * POSTS.length, mallfountain: 1, saleboard: 1, escalator: 2, podium: 1 };
    for (const f of all) {
      const list = things(f);
      for (const [key, n] of Object.entries(wanted)) expect(list.filter((it) => it.arch.key === key).length, `${name(f)}: ${key}`).toBe(n);
      expect(list.filter((it) => ['fashionshop', 'toyshop', 'soundshop', 'gardenshop', 'stockroom'].includes(it.arch.key)).length, name(f)).toBe(COUNT);
      // Enough in the hall for a hole that does not fit anything else.
      expect(list.filter((it) => Math.abs(it.b - HALL) < BROAD && it.a > FIELDS[0] - 6 && it.a < FIELDS[5] + 6 && it.arch.need < 0.8).length, name(f)).toBeGreaterThan(25);
      expect(list.filter((it) => it.arch.cat === 'vehicles' && it.b < 28).length, name(f)).toBeGreaterThan(12);
    }
  });
});

const DT = 1 / 30;

class Visit {
  readonly game: Game;
  readonly said: { e: MallEvent; points: number }[] = [];
  readonly q: Site;
  t = 0;

  constructor(readonly f: Found, readonly r = 0.5, relaxed = false, public a = 60, public b = -20, from?: Frozen) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, mall: (e, _x, _z, points) => void this.said.push({ e, points }) } });
    this.game.range = 150;
    this.game.prepare();
  }

  /** The hole stays where it is put. */
  step(): void {
    const { game } = this;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    [game.hole.x, game.hole.z] = siteOf(this.q, this.a, this.b);
    game.hole.vx = game.hole.vz = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  wait(seconds: number): void {
    for (const end = this.t + seconds; this.t < end; ) this.step();
  }

  until(e: MallEvent, seconds: number): number {
    for (const end = this.t + seconds; this.t < end && !this.heard(e); ) this.step();
    return this.heard(e);
  }

  heard(e: MallEvent): number {
    return this.said.filter((s) => s.e === e).length;
  }

  find(key: ArchKey, a: number, b: number, y = 0): Obj | undefined {
    const [x, z] = siteOf(this.q, a, b);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1 && Math.abs(o.y - y) < 0.1) ?? undefined;
  }

  take(key: ArchKey, a: number, b: number, y = 0): void {
    const o = this.find(key, a, b, y);
    expect(o, `${key} at ${a},${b}`).toBeDefined();
    this.game.world.destroy(o!);
  }

  again(): Visit {
    return new Visit(this.f, this.r, false, this.a, this.b, JSON.parse(JSON.stringify(this.game.freeze(WORLD))) as Frozen);
  }
}

const first = all.filter((f, k) => all.findIndex((g) => g.seed === f.seed) === k).slice(0, 2);
const shop = (k: number): readonly [ArchKey, number, number] => [SHOPS[k]![0], SHOPS[k]![1], SHOPS[k]![2]];

describe.each(first.map((f) => [name(f), f] as const))('the shopping centre of %s', { timeout: 240_000 }, (_name, f) => {
  test('stands as long as nobody touches anything', () => {
    const v = new Visit(f);
    v.wait(15);
    expect(v.said).toEqual([]);
    expect(v.game.shopping.phase).toBe('open');
    expect(v.game.shopping.glass.every((g) => g)).toBe(true);
  });

  test('one post is enough for the glass above it, and the first damage for alarm and water', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('glasspost', FIELDS[1] + POST, POSTS[0]);
    v.wait(1);
    expect(v.said.map((s) => s.e)).toEqual(['glass', 'alarm']);
    expect(v.said[0]!.points).toBeGreaterThan(0);
    expect(v.find('glassroof', FIELDS[1], HALL, EAVES)).toBeUndefined();
    expect(v.find('glassroof', FIELDS[2], HALL, EAVES)).toBeDefined();
    expect(v.until('wet', 5)).toBe(1);
    v.wait(SPRAY + 1);
    expect(v.game.shopping.spray).toBeLessThanOrEqual(0);
    v.take('glasspost', FIELDS[1] + POST, POSTS[1]);
    v.take('glasspost', FIELDS[4] + POST, POSTS[1]);
    v.wait(6);
    expect(v.heard('glass')).toBe(2);
    expect(v.heard('alarm')).toBe(1);
    expect(v.heard('wet')).toBe(1);
  });

  test('the glass does not hang in the air without the shops beside it', () => {
    const v = new Visit(f);
    v.wait(1);
    for (const [key, a, b] of SHOPS) if (a === FIELDS[0]) v.take(key, a, b);
    v.wait(1);
    expect(v.heard('glass')).toBe(1);
    expect(v.find('glassroof', FIELDS[0], HALL, EAVES)).toBeUndefined();
  });

  test('on the wet floor things slide to the hole that would not have reached it', () => {
    const eaten = (wet: boolean): number => {
      const v = new Visit(f, 1.2, false, FIELDS[2], HALL + 2);
      if (!wet) Object.defineProperty(v.game.shopping, 'spray', { get: () => 0, set: () => undefined });
      v.wait(1);
      if (v.find('glasspost', FIELDS[2] + POST, POSTS[0])) v.take('glasspost', FIELDS[2] + POST, POSTS[0]);
      v.wait(SPRAY);
      return v.game.counts.street + v.game.counts.nature;
    };
    const [wet, dry] = [eaten(true), eaten(false)];
    expect(wet, `${wet} on a wet floor, ${dry} on a dry one`).toBeGreaterThan(dry + 5);
  });

  test('the board starts the sale: everything counts double for half a minute, once', () => {
    const v = new Visit(f);
    v.wait(1);
    expect(v.game.shopping.factor).toBe(1);
    v.take('saleboard', ...BOARD);
    v.wait(0.5);
    expect(v.heard('sale')).toBe(1);
    expect(v.game.shopping.factor).toBe(DOUBLE);
    v.wait(SALE - 1);
    expect(v.game.shopping.factor).toBe(DOUBLE);
    v.wait(1.5);
    expect(v.heard('over')).toBe(1);
    expect(v.game.shopping.factor).toBe(1);
    const w = v.again();
    w.wait(3);
    expect(w.said).toEqual([]);
  });

  test.each([false, true])('without most of its shops the rest falls after a warning (relaxed: %s)', (relaxed) => {
    const v = new Visit(f, 0.5, relaxed);
    v.wait(1);
    for (let k = 0; k < ENOUGH - 1; k++) v.take(...shop(k));
    v.wait(3);
    expect(v.heard('creak')).toBe(0);
    v.take(...shop(ENOUGH - 1));
    expect(v.until('creak', 1)).toBe(1);
    const from = v.t;
    expect(v.until('down', 20)).toBe(1);
    expect(v.t - from).toBeGreaterThan(WARNING - 0.5 + (relaxed ? 3 : 0));
    expect(v.said.find((s) => s.e === 'down')!.points).toBeGreaterThan(0);
    v.wait(1);
    for (const [key, a, b] of SHELL) expect(v.find(key, a, b), key).toBeUndefined();
    for (const a of FIELDS) expect(v.find('glassroof', a, HALL, EAVES)).toBeUndefined();
    // What is left of the shops is still a meal.
    expect(v.find(...shop(COUNT - 1))).toBeDefined();
    // And nobody is paid twice.
    const w = v.again();
    w.wait(8);
    expect(w.said).toEqual([]);
  });

  test('a giant hole takes it in two bites, and nothing is told twice', () => {
    const v = new Visit(f, 26, false, -4, HALL);
    v.wait(6);
    // Both ends still stand on their own posts, between their own shops.
    for (const a of [FIELDS[0], FIELDS[5]]) expect(v.find('glassroof', a, HALL, EAVES)).toBeDefined();
    v.a = 24;
    v.wait(WARNING + 6);
    for (const e of ['wet', 'sale', 'creak'] as const) expect(v.heard(e), e).toBeLessThan(2);
    for (const e of ['alarm', 'down'] as const) expect(v.heard(e), e).toBe(1);
    expect(v.heard('glass')).toBeLessThanOrEqual(FIELDS.length);
    for (const a of FIELDS) expect(v.find('glassroof', a, HALL, EAVES)).toBeUndefined();
    expect(v.game.shopping.phase).toBe('done');
  });

  test('people leave when the alarm rings', () => {
    const v = new Visit(f);
    v.wait(1);
    const within = (): number => {
      let n = 0;
      for (const c of v.game.world.chunks.values()) {
        for (const o of c.objs) {
          if (o?.arch.cat !== 'people') continue;
          const [a, b] = localOf(v.q, o.x, o.z);
          if (Math.abs(b - HALL) < BROAD && a > FIELDS[0] - 6 && a < FIELDS[5] + 6) n++;
        }
      }
      return n;
    };
    const before = within();
    expect(before).toBeGreaterThan(8);
    v.take('glasspost', FIELDS[1] + POST, POSTS[0]);
    v.wait(1);
    expect(v.heard('alarm')).toBe(1);
    expect(v.heard('creak')).toBe(0);
    v.wait(8);
    expect(within()).toBeLessThan(before * 0.3);
  });

  test('what one eats during the sale counts double', () => {
    const score = (sale: boolean): number => {
      const v = new Visit(f, 1.2);
      if (!sale) Object.defineProperty(v.game.shopping, 'factor', { get: () => 1 });
      v.wait(0.5);
      v.take('saleboard', ...BOARD);
      v.wait(0.5);
      const before = v.game.score;
      // At one of the tables.
      [v.a, v.b] = [-14.4, HALL + 0.6];
      v.wait(3);
      return v.game.score - before;
    };
    const [twice, once] = [score(true), score(false)];
    expect(once).toBeGreaterThan(0);
    expect(twice, `${twice} in the sale, ${once} without`).toBeGreaterThan(once * 1.4);
  });

  test('whoever takes the hall first and the shops last is told as well', () => {
    const v = new Visit(f);
    v.wait(1);
    for (const [key, a, b] of SHELL) v.take(key, a, b);
    for (const a of FIELDS) v.take('glasspost', a + POST, POSTS[0]);
    v.wait(1);
    expect(v.heard('glass')).toBe(FIELDS.length);
    for (let k = 0; k < ENOUGH; k++) v.take(...shop(k));
    v.wait(2);
    expect(v.heard('down')).toBe(1);
    const w = v.again();
    w.wait(3);
    expect(w.said).toEqual([]);
  });
});

test('back at the first of two whose streets are both there', () => {
  const [f] = first;
  const v = new Visit(f!, 0.5, false, 0, HALL);
  v.wait(0.5);
  const { world } = v.game;
  // As if another one had come into the picture since.
  world.mall = { ...f!.q, id: -7, x: f!.q.x + 900 };
  v.a = 30;
  v.wait(2);
  expect(world.mall.id).toBe(f!.q.id);
});

test('cars come to shop, and drive away when the alarm rings', { timeout: 400_000 }, () => {
  let came = 0;
  let left = 0;
  let held = 0;
  for (const f of first) {
    // Far enough away for people to turn in, and close enough for the street to be there.
    const v = new Visit(f, 0.85, true, 0, DEEP + 22);
    const { visits } = v.game.traffic;
    const inside = (): number => visits.list.filter((o) => o.inside && o.yard.block === f.q.id && o.car.active && o.car.visit === o).length;
    for (let t = 0; t < 180 && inside() < 2; t++) v.wait(1);
    const n = inside();
    came += n;
    // Nobody would leave by themselves for a long time.
    for (const o of visits.list) if (o.phase === 'stay') o.timer = 1e4;
    v.take('glasspost', FIELDS[1] + POST, POSTS[0]);
    // Whoever is just turning in finishes that first, and only one of them moves at a time.
    v.wait(45);
    // On a full road each of them may need more than a minute to find a gap.
    for (let t = 0; t < 180 && inside() > 0; t++) {
      v.wait(1);
      expect(visits.list.filter((o) => o.phase === 'in' && o.yard.block === f.q.id).length, name(f)).toBe(0);
    }
    left += n - inside();
    // An accident at the next junction can keep the street full. Then they stand at the way out, ready to go.
    const here = visits.list.filter((o) => o.inside && o.yard.block === f.q.id && o.car.active && o.car.visit === o && o.phase === 'go' && o.shut).length;
    if (here > 0) expect(v.game.traffic.crashes, name(f)).toBeGreaterThan(0);
    held += here;
  }
  console.info(`${came} cars parked, ${left} of them left after the alarm`);
  expect(came).toBeGreaterThan(0);
  expect(left + held).toBe(came);
  expect(left).toBeGreaterThan(came / 2);
});

test('no two pieces of the building are in each other', () => {
  for (const f of first) {
    const { world } = new Visit(f).game;
    const own: Obj[] = [];
    for (const c of world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.arch.cat === 'people') continue;
        const [a, b] = localOf(f.q, o.x, o.z);
        if (Math.abs(a) < HALF && b > 28 && b < DEEP) own.push(o);
      }
    }
    const wrong: string[] = [];
    for (let i = 0; i < own.length; i++) {
      for (let j = i + 1; j < own.length; j++) {
        const [p, q] = [own[i]!, own[j]!];
        if (p.y > q.y + q.arch.h * q.sy - 0.05 || q.y > p.y + p.arch.h * p.sy - 0.05) continue;
        if (depth(cover(p, new Box()), cover(q, new Box())) > 0.06) wrong.push(`${p.arch.key} and ${q.arch.key} at ${localOf(f.q, p.x, p.z).map((n) => n.toFixed(1)).join(',')}`);
      }
    }
    expect(wrong, name(f)).toEqual([]);
  }
});
