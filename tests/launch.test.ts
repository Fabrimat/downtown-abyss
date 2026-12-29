/** The launch site: a place that fits, a way in from the road, and three ways in which a countdown can end. */
import { describe, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import type { ArchKey } from '../src/sim/archetypes';
import type { Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { COUNT, type LaunchEvent } from '../src/sim/launch';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { TRACK_WIDE } from '../src/sim/plan/farm';
import { Land } from '../src/sim/plan/land';
import { ARMS, BUTTON, DEEP, HALF, HOSES, ROCKET, SLIDE, TALL, TOWER, TRACKWAY, WAY } from '../src/sim/plan/launch';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { inside, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf, type Site } from '../src/sim/plan/site';
import { CH } from '../src/sim/terrain';
import type { Obj } from '../src/sim/world';
import { GLYPHS } from '../src/ui/lettering';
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
  for (let i = -N - 1; i <= N; i++) for (let j = -N - 1; j <= N; j++) for (const b of plan.face(i, j).net.blocks) if (b.pad) all.push({ seed, q: b.pad, pts: b.pts, land, cutter });
}
const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the site reaches, with its place in the frame of the site. */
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

describe('the plan of the launch site', () => {
  test('there are some, and never two next to each other', () => {
    console.info(`${all.length} launch sites in ${SEEDS.length} cities, the nearest at ${SEEDS.map((s) => Math.min(...all.filter((f) => f.seed === s).map((f) => Math.hypot(f.q.x, f.q.z))).toFixed(0)).join(', ')} m`);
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

  test('has a way in from a road that is there, clear of crossings and stops, with a free lane', () => {
    for (const f of all) {
      const { q, cutter } = f;
      expect(ROADS[q.line.kind], name(f)).toBe(true);
      expect(room(q.line, q.side, q.s, WAY), name(f)).toBe(true);
      expect(cutter.drives(q.line).filter((d) => d.block === q.id && d.wide !== TRACK_WIDE).length, name(f)).toBe(1);
      for (const h of cutter.halts(q.line)) if (h.side === q.side) expect(Math.abs(h.s - q.s), name(f)).toBeGreaterThan(8);
      for (const it of things(f)) {
        if (it.arch.cat === 'people') continue;
        const r = Math.min(it.arch.w, it.arch.d) / 2;
        const way = Math.abs(it.a) < WAY / 2 + r && it.b > -q.verge && it.b < TRACKWAY - 7;
        const lane = Math.abs(it.b - 14.4) < 2.9 + r && it.a > -53 && it.a < 10;
        expect(way || lane, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });

  test('is complete, and the ground where the rocket may fall is free', () => {
    const wanted: Partial<Record<ArchKey, number>> = { rocket: 1, launchtower: 1, launcharm: 2, fuelhose: 2, fueltank: 2, launchbutton: 1, assemblyhall: 1, rocketcarrier: 1, bunker: 1, launchboard: 1, radardish: 2, fallenrocket: 0, stagedrop: 0, rocketstage: 0 };
    for (const f of all) {
      const list = things(f);
      for (const [key, n] of Object.entries(wanted)) expect(list.filter((it) => it.arch.key === key).length, `${name(f)}: ${key}`).toBe(n);
      for (const it of list) {
        if (['people', 'animals'].includes(it.arch.cat) || ['rocket', 'launcharm', 'fuelhose', 'launchtower'].includes(it.arch.key)) continue;
        const r = Math.min(it.arch.w, it.arch.d) / 2;
        expect(it.a > ROCKET[0] - TALL - SLIDE - 1 && it.a < ROCKET[0] && Math.abs(it.b - ROCKET[1]) < 2.4 + r, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBe(false);
      }
    }
  });
});

const DT = 1 / 30;

class Visit {
  readonly game: Game;
  readonly said: { e: LaunchEvent; n: number }[] = [];
  readonly q: Site;
  t = 0;

  constructor(readonly f: Found, readonly r = 1, relaxed = false, public a = -20, public b = 30, from?: Frozen) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, launch: (e, _x, _z, n) => void this.said.push({ e, n }) } });
    this.game.range = 150;
    this.game.prepare();
  }

  /** The hole stays where it is put, unless it is let go. */
  step(free = false): void {
    const { game } = this;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    if (!free) {
      [game.hole.x, game.hole.z] = siteOf(this.q, this.a, this.b);
      game.hole.vx = game.hole.vz = 0;
    }
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  wait(seconds: number, free = false): void {
    for (const end = this.t + seconds; this.t < end; ) this.step(free);
  }

  until(e: LaunchEvent, seconds: number): boolean {
    for (const end = this.t + seconds; this.t < end && !this.heard(e); ) this.step();
    return this.heard(e);
  }

  heard(e: LaunchEvent): boolean {
    return this.said.some((s) => s.e === e);
  }

  /** What was told, without the seconds. */
  get news(): LaunchEvent[] {
    return this.said.map((s) => s.e).filter((e) => e !== 'tick');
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

  strays(key: ArchKey): Obj[] {
    return this.game.world.strays.filter((o) => o.arch.key === key);
  }

  again(): Visit {
    return new Visit(this.f, this.r, false, this.a, this.b, JSON.parse(JSON.stringify(this.game.freeze(WORLD))) as Frozen);
  }
}

const first = all.filter((f, k) => all.findIndex((g) => g.seed === f.seed) === k).slice(0, 2);

describe.each(first.map((f) => [name(f), f] as const))('the launch site of %s', { timeout: 240_000 }, (_name, f) => {
  test('waits as long as nobody touches anything', () => {
    const v = new Visit(f, 0.6);
    v.wait(20);
    expect(v.said).toEqual([]);
    expect(v.game.launch.phase).toBe('ready');
    expect(v.find('rocket', ...ROCKET)).toBeDefined();
  });

  test('the button starts the countdown, the rocket flies, and pieces come back', () => {
    const v = new Visit(f, 1.4);
    v.wait(1);
    v.take('launchbutton', ...BUTTON);
    const from = v.t;
    expect(v.until('up', COUNT + 2)).toBe(true);
    expect(v.t - from).toBeCloseTo(COUNT, 0);
    expect(v.said.filter((s) => s.e === 'tick').map((s) => s.n)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    // They are shown in the letters of the game.
    for (const { n } of v.said) for (const c of String(n)) expect(GLYPHS[c], c).toBeDefined();
    expect(v.until('stage', 40)).toBe(true);
    let last = Infinity;
    const p = v.game.launch.pieces[0]!;
    for (let t = 0; t < 40 && v.game.launch.pieces.includes(p); t += DT) {
      v.step();
      expect(p.o.y).toBeLessThanOrEqual(last);
      last = p.o.y;
    }
    v.wait(12);
    expect(v.game.launch.phase).toBe('done');
    expect(v.game.launch.pieces).toEqual([]);
    expect(v.strays('rocketstage').length).toBeGreaterThan(0);
    for (const o of v.strays('rocketstage')) {
      expect(o.need).toBeLessThan(v.r);
      expect(Math.hypot(o.x - v.game.hole.x, o.z - v.game.hole.z)).toBeLessThan(45);
    }
    expect(v.news).toEqual(['count', 'up', 'stage']);
    expect(v.find('rocket', ...ROCKET)).toBeUndefined();
  });

  test('without its arms it does not wait any longer', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('launcharm', ...ARMS[0]);
    v.wait(1);
    expect(v.news).toEqual(['arm']);
    v.take('launcharm', ...ARMS[1]);
    v.wait(1);
    expect(v.news).toEqual(['arm', 'count']);
    const w = new Visit(f);
    w.wait(1);
    w.take('launchtower', ...TOWER);
    w.wait(1);
    expect(w.news).toEqual(['count']);
    // They do not hang in the air.
    for (const [a, b, y] of ARMS) expect(w.find('launcharm', a, b, y)).toBeUndefined();
    // Nor when the rocket was gone before.
    const u = new Visit(f);
    u.wait(1);
    u.take('rocket', ...ROCKET);
    u.wait(1);
    expect(u.find('launcharm', ...ARMS[0])).toBeDefined();
    u.take('launchtower', ...TOWER);
    u.wait(1);
    for (const [a, b, y] of ARMS) expect(u.find('launcharm', a, b, y)).toBeUndefined();
    expect(u.news).toEqual([]);
  });

  test('what comes back lands on the ground on a slope as well', () => {
    const v = new Visit(f, 1.4);
    v.wait(1);
    v.game.launch.press();
    expect(v.until('up', COUNT + 2)).toBe(true);
    // The land here is level, so it is raised by hand once the city stands.
    const { land } = v.game.world;
    const flat = land.ground.bind(land);
    land.ground = (x, z) => flat(x, z) + 12;
    expect(v.until('stage', 40)).toBe(true);
    v.wait(25);
    expect(v.strays('rocketstage').length).toBeGreaterThan(0);
    for (const o of v.strays('rocketstage')) expect(o.y).toBe(0);
  });

  test.each(['close by', 'without fuel', 'without fuel, right above the hole'])('it falls over %s, slides and lies there', (why) => {
    const v = why === 'close by' ? new Visit(f, 1.4, false, ROCKET[0] - 3, ROCKET[1] - 12) : new Visit(f);
    v.wait(1);
    if (why !== 'close by') for (const [k, [a, b]] of HOSES.entries()) {
      v.take('fuelhose', a, b);
      v.wait(0.5);
      expect(v.heard(k ? 'empty' : 'hose')).toBe(true);
    }
    v.take('launchbutton', ...BUTTON);
    v.wait(1);
    if (why.endsWith('hole')) [v.a, v.b] = ROCKET;
    expect(v.until('topple', COUNT + 2)).toBe(true);
    expect(v.said.find((s) => s.e === 'topple')!.n).toBeGreaterThan(0);
    expect(v.until('slam', 20)).toBe(true);
    v.wait(8);
    expect(v.game.launch.phase).toBe('done');
    const flat = v.strays('fallenrocket');
    expect(flat.length).toBe(1);
    const [a, b] = localOf(v.q, flat[0]!.x, flat[0]!.z);
    expect(a).toBeCloseTo(ROCKET[0] - TALL / 2 - SLIDE, 0);
    expect(b).toBeCloseTo(ROCKET[1], 1);
    v.wait(20);
    expect(v.heard('up') || v.heard('stage')).toBe(false);
  });

  test.each([1, 4, 6.5])('a hole of %f m right below it is blown away, and the rocket flies all the same', (r) => {
    const v = new Visit(f, r);
    v.wait(1);
    if (v.game.launch.phase === 'ready') v.game.launch.press();
    [v.a, v.b] = [ROCKET[0], ROCKET[1] + 0.4];
    expect(v.until('thrust', COUNT + 3)).toBe(true);
    const { hole } = v.game;
    const [x, z] = [hole.x, hole.z];
    let most = 0;
    for (let t = 0; t < 4; t += DT) {
      const [px, pz] = [hole.x, hole.z];
      v.step(true);
      most = Math.max(most, Math.hypot(hole.x - px, hole.z - pz));
      expect(Number.isFinite(hole.x + hole.z)).toBe(true);
    }
    expect(Math.hypot(hole.x - x, hole.z - z)).toBeGreaterThan(25);
    expect(most / DT).toBeLessThan(65);
    expect(v.said.filter((s) => s.e === 'thrust').map((s) => s.n > 0)).toEqual([true]);
  });

  test('a giant hole takes everything at once, and nothing is told twice', () => {
    const v = new Visit(f, 24, false, 24, 44);
    v.wait(30);
    for (const e of ['count', 'up', 'topple', 'thrust', 'scrub'] as const) expect(v.said.filter((s) => s.e === e).length, e).toBeLessThan(2);
    expect(v.find('rocket', ...ROCKET)).toBeUndefined();
    expect(v.game.launch.phase).toBe('done');
  });

  test('a relaxed run has more time', () => {
    const v = new Visit(f, 1, true);
    v.wait(1);
    v.game.launch.press();
    const from = v.t;
    expect(v.until('up', 40)).toBe(true);
    expect(v.t - from).toBeGreaterThan(COUNT + 4);
  });

  test('a run that is put away starts the countdown anew, and is not paid again', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('fuelhose', ...HOSES[0]);
    v.take('launchbutton', ...BUTTON);
    v.wait(4);
    const one = v.again();
    expect(one.until('up', COUNT + 3)).toBe(true);
    expect(one.t).toBeGreaterThan(COUNT - 1);
    expect(one.said.find((s) => s.e === 'up')!.n).toBeGreaterThan(0);
    expect(one.heard('hose')).toBe(false);
    one.wait(2);
    const two = one.again();
    two.wait(30);
    expect(two.said).toEqual([]);
    expect(two.game.launch.phase).toBe('done');
  });

  test('the rocket is still full when a run goes on in the middle of the countdown', () => {
    const v = new Visit(f, 2.4);
    v.wait(1);
    v.take('launchbutton', ...BUTTON);
    v.wait(2);
    // Whoever waits below it swallows both of them.
    v.take('fuelhose', ...HOSES[0]);
    v.take('fuelhose', ...HOSES[1]);
    v.wait(1);
    const one = v.again();
    expect(one.until('up', COUNT + 3)).toBe(true);
    expect(one.news).toEqual(['count', 'up']);
  });

  test('nothing is left behind by somebody who goes away', () => {
    const v = new Visit(f);
    v.wait(1);
    v.game.launch.press();
    expect(v.until('up', COUNT + 3)).toBe(true);
    v.b = -900;
    v.wait(40);
    expect(v.game.launch.ship).toBeNull();
    expect(v.game.launch.pieces).toEqual([]);
    v.b = 30;
    v.wait(5);
    expect(v.find('rocket', ...ROCKET)).toBeUndefined();
    expect(v.said.filter((s) => s.e === 'up').length).toBe(1);
  });
});
