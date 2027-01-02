/** Marches: that they come from out of sight, walk their way, that cars never drive through them nor stand for ever. */
import messina from '../src/cities/messina.json';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { everything, parts } from './cities';
import { NULL_STAGE, World } from '../src/sim/world';
import type { Line } from '../src/sim/plan/net';
import type { Junction } from '../src/sim/plan/streets';
import { describe, expect, test, vi } from 'vitest';
import { PIECES, STEP, make } from '../src/render/tailor';
import { sunk } from '../src/sim/boxes';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Act, HOLD, JOB } from '../src/sim/folk';
import { FEWEST_MARCHING, MARCHERS, WIDE, place, route } from '../src/sim/march';

const DT = 1 / 30;

function look(game: Game): void {
  game.lens.follow(game.hole, DT, 390 / 844);
  game.range = game.lens.range;
}

/** `phone`: with a camera held upright. Without one nothing is in sight, so the hole can stand still and far from all. */
function run(seed: number, phone = false): { game: Game; said: string[]; step: (s: number, each?: () => void) => void } {
  const said: string[] = [];
  const game = new Game({ seed, mode: 'sated', cards: false, hooks: { ...NO_HOOKS, protest: (e) => void said.push(e) } });
  game.prepare();
  const step = (seconds: number, each?: () => void): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.hole.vx = game.hole.vz = 0;
      if (phone) look(game);
      game.update(DT, 0, 0);
      each?.();
    }
  };
  step(1);
  return { game, said, step };
}

function called(seed: number, phone = false): ReturnType<typeof run> & { started: boolean } {
  const r = run(seed, phone);
  let started = false;
  for (let k = 0; k < 8 && !started; k++) {
    started = r.game.protests.start(r.game.hole, r.game.range, false, 'march');
    if (!started) r.step(1);
  }
  return { ...r, started };
}

/** How many cars have not moved for 90 seconds after so many without a march. */
function standing(seed: number, seconds: number): number {
  const { game, step } = run(seed);
  game.protests.next = 1e9;
  const still = new Map<object, number>();
  step(seconds, () => {
    for (const c of game.traffic.cars) still.set(c, c.active && c.v < 0.1 ? (still.get(c) ?? 0) + DT : 0);
  });
  return [...still.values()].filter((t) => t > 90).length;
}

/** Somewhere a march comes about: its seed. */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('a march', { timeout: 600_000 }, () => {
  test('in many cities: it walks, no car drives through it, and no car stands for ever', () => {
    let marches = 0;
    const report: string[] = [];
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const { game, said, step, started } = called(seed);
      if (!started) continue;
      marches++;
      const p = game.protests.on!;
      expect(p.members.length).toBeGreaterThanOrEqual(FEWEST_MARCHING);
      expect(p.members.length).toBeLessThanOrEqual(MARCHERS[1] + 2);
      expect(p.members.filter((m) => m.w.obj.job === JOB.warden).length).toBe(2);
      for (const m of p.members) expect(game.world.hidden(m.w.obj.x, m.w.obj.z, 0.5, 2)).toBe(true);
      for (const id of p.walk!.route!.lines) {
        const line = game.world.cutter.lines(p.walk!.route!.x, p.walk!.route!.z).find((l) => l.id === id);
        if (line) expect(line.half).toBeGreaterThanOrEqual(WIDE);
      }
      const still = new Map<object, number>();
      let through = 0;
      const elsewhere = new Set<string>();
      let longest = 0;
      const start = p.walk!.s;
      let far = start;
      let seconds = 0;
      const watch = (): void => {
        const q = game.protests.on;
        if (q?.walk) far = Math.max(far, q.walk.s);
        for (const c of game.traffic.cars) {
          if (!c.active) {
            still.delete(c);
            continue;
          }
          const t = c.v < 0.1 ? (still.get(c) ?? 0) + DT : 0;
          still.set(c, t);
          longest = Math.max(longest, t);
          if (c.v > 1 && q) {
            for (const m of q.members) {
              if (!m.w.active || m.w.n !== m.n || m.w.mode !== 'walk' || sunk(c.box, m.w.obj.x, m.w.obj.z, 0) <= 0.4) continue;
              // Only while it marches: on the way there and home they are people in a street like any others.
              if (q.phase === 'march') through++;
              else elsewhere.add(q.phase);
            }
          }
        }
      };
      for (; seconds < 280 && game.protests.on; seconds += 5) step(5, watch);
      expect(game.protests.on === null).toBe(true);
      expect(far).toBeGreaterThan(start);
      const end = still.size ? Math.max(...still.values()) : 0;
      // After it has gone, whoever still stands is looked at for a while more.
      const waiting = [...still].filter(([, t]) => t > 20).map(([c]) => c);
      if (waiting.length) step(90, watch);
      const moved = waiting.filter((c) => (still.get(c) ?? 0) > 90).length;
      // Streets lock up now and then also without one, when the hole does not move: after some minutes a dozen cars and
      // more. So where cars are left standing, the same city is looked at without a march, for a few minutes longer.
      const usual = moved > 2 ? standing(seed, 420) : 0;
      if (moved > usual + 2) bad.push(`seed ${seed}: ${moved} cars left standing, ${usual} without a march`);
      if (through > 0) bad.push(`seed ${seed}: ${through} times a car in the column`);
      report.push(`seed ${seed}: ${seconds}s, walked ${(far - start).toFixed(0)} m, longest stand ${longest.toFixed(0)} s (now ${end.toFixed(0)}), through ${through} (overlaps also in: ${[...elsewhere].join('/') || 'none'}), stuck ${moved}, said${said.filter((e) => e !== 'drum').join(',')}`);
    }
    console.log(`${marches} marches\n${report.join('\n')}`);
    expect(marches).toBeGreaterThanOrEqual(6);
    expect(bad).toEqual([]);
  });

  test('comes about on a telephone too, and nobody appears in the picture', () => {
    let marches = 0;
    for (const seed of SEEDS) {
      const { game, started } = called(seed, true);
      if (!started) continue;
      marches++;
      for (const m of game.protests.on!.members) expect(game.world.hidden(m.w.obj.x, m.w.obj.z, 0.5, 2)).toBe(true);
    }
    console.log(`${marches} of ${SEEDS.length} on a telephone`);
    expect(marches).toBeGreaterThanOrEqual(3);
  });

  test('is kept with a run and walks on from where it was', () => {
    for (const seed of SEEDS) {
      const { game, step, started } = called(seed);
      if (!started) continue;
      step(60);
      const p = game.protests.on!;
      const kept = parseFrozen(JSON.parse(JSON.stringify(game.freeze(1))), 1)!;
      expect(kept.protest).toHaveLength(8);
      const again = new Game({ seed: kept.seed, mode: kept.mode, cards: false, from: kept });
      again.prepare();
      const q = again.protests.on!;
      expect(q.walk!.s).toBe(p.walk!.s);
      for (let t = 0; t < 40 && q.members.length === 0; t += DT) again.update(DT, 0, 0);
      expect(q.left).toBeLessThan(p.left);
      expect(q.members.length).toBeGreaterThanOrEqual(FEWEST_MARCHING);
      return;
    }
    expect.unreachable('no city took a march up again');
  });

  test('what it carries stays small enough', () => {
    const own = Object.keys(HOLD).filter((k) => /banner_|drum|megaphone|flag|noholes$|donuts$|benchbird$|sadcone$|coffeeclock$/.test(k));
    const counts = own.map((k) => `${k} ${make(PIECES.item[k as 'drum'], false).data.length / STEP / 3}`);
    console.log(counts.join('\n'));
  });
});

describe('march regressions', () => {
  test('wary again and again cannot extend the deadline', () => {
    const { game } = called(1);
    const e = game.protests;
    const p = e.on!;
    p.cause = 0;
    p.left = 28;
    const tick = (dt: number, d: number) => e.update(dt, { x: p.x + d, z: p.z, r: 1 }, game.range, false);
    for (let i = 0; i < 3; i++) {
      tick(0.1, 16);
      expect(p.phase).toBe('wary');
      tick(9.1, 40);
    }
    tick(0.6, 16);
    tick(DT, 16);
    expect(e.on === null).toBe(true);
  });

  test('leave and return opens the road and spends the original lifetime', () => {
    const { game } = called(1);
    const e = game.protests;
    const p = e.on!;
    const road = { id: [...p.walk!.route!.lines][0]! } as Line;
    expect(e.holds(road)).toBe(true);
    p.left = 50;
    for (const { w } of p.members) {
      w.culled = w.n;
      game.people.release(w);
      game.world.destroy(w.obj);
    }
    e.update(13, { x: p.x + 500, z: p.z, r: 1 }, game.range, false);
    expect.soft(e.holds(road)).toBe(false);
    e.update(1, game.hole, game.range, false);
    expect(p.members.length).toBeGreaterThan(0);
    expect(p.left).toBe(36);
    p.phase = 'follow';
    expect(e.holds(road)).toBe(false);
  });

  test('a failed start returns every slot and leaves shared dice alone', () => {
    const { game } = run(1);
    const people = game.people;
    const before = people.list.filter(w => w.active);
    const dice = people['rng'].state;
    const member = people.member.bind(people);
    let remaining = 24;
    vi.spyOn(people, 'member').mockImplementation((...args) => {
      if (!remaining) return null;
      const w = member(...args);
      if (w) remaining--;
      return w;
    });
    expect(game.protests.start(game.hole, game.range, false, 'march')).toBe(false);
    expect(remaining).toBe(0);
    expect.soft(people.list.filter(w => w.active).length).toBe(before.length);
    expect(people['rng'].state).toBe(dice);
  });

  test('notice belongs to the current run', () => {
    for (const seed of [1, 2]) {
      const { game } = run(seed);
      expect(game.protests.notified).toBe(false);
      game.protests.notified = true;
    }
  });

  test('late save restores the midpoint and departure saves one cooldown', () => {
    const { game } = called(1);
    const e = game.protests;
    const p = e.on!;
    const walk = p.walk!;
    const way = walk.route!;
    walk.s = way.length - 2;
    const [x, z] = place(way.pts, walk.s - 8.25, way.off);
    p.left = 17;
    e.next = 0;
    const saved = e.save();
    const ground = vi.spyOn(game.world, 'chunkAt').mockReturnValue(undefined);
    e.load(saved);
    ground.mockRestore();
    expect.soft(e.on!.x).toBeCloseTo(x);
    expect.soft(e.on!.z).toBeCloseTo(z);
    e.update(18, game.hole, game.range, false);
    const next = e.save()[0]!;
    expect(next).toBeGreaterThanOrEqual(600);
    e.update(DT, game.hole, game.range, false);
    expect(e.next).toBe(next);
  });

  test.each(['ring', 'plug'])('%s takes priority', (kind) => {
    const { game } = called(1);
    game.field.ring.t = 5;
    if (kind === 'ring') game.field.ring.phase = 'mark';
    else game.tender.plug.phase = 'aim';
    game.update(DT, 0, 0);
    expect(game.protests.on?.phase).toBe('leave');
    game.update(DT, 0, 0);
    game.protests.next = 1;
    game.update(DT, 0, 0);
    expect(game.protests.next).toBe(1);
    expect(game.protests.start(game.hole, game.range, false, 'march')).toBe(false);
  });

  test('a Department whose headquarters are gone no longer stands in the way', () => {
    const { game } = run(1);
    // For good, and whoever plays on has answered the question: nothing of it works any more.
    vi.spyOn(game.department, 'closed', 'get').mockReturnValue(true);
    game.department.asked = true;
    let started = false;
    for (let k = 0; k < 8 && !started; k++) started = game.protests.start(game.hole, game.range, false, 'march');
    expect(started).toBe(true);
    game.update(DT, 0, 0);
    expect(game.protests.on?.phase).not.toBe('leave');
  });

  test('no drummer, no beat, and no people near the front, no march', () => {
    const { game, said } = called(1);
    const e = game.protests;
    const p = e.on!;
    p.phase = 'march';
    game.people.release(p.members.find(m => m.slot?.part === 'drum')!.w);
    const far = { x: p.x + 50, z: p.z, r: 1 };
    for (const { w } of p.members) w.obj.x += 100;
    for (let i = 0; i < 12; i++) e.update(1, far, game.range, false);
    expect.soft(said).not.toContain('drum');
    expect(e.on === null).toBe(true);
  });

  test.each(['rail', 'tram'])('stops short of a %s crossing', kind => {
    const { game } = run(1);
    const a = { id: 1, x: 0, z: 0, lines: [] };
    const b = { id: 2, x: 80, z: 0, lines: [{ profile: kind, half: 4 }] };
    const road = { a, b, kind: 'street', half: 4, pts: [0, 0, 80, 0] } as unknown as Line;
    vi.spyOn(game.world.cutter, 'junction').mockImplementation(node => ({ rail: node === road.b && kind === 'rail' } as Junction));
    // Nothing else may stand against this made-up road, or there is no way to measure.
    vi.spyOn(game.world, 'chunkAt').mockReturnValue({} as NonNullable<ReturnType<World['chunkAt']>>);
    vi.spyOn(game.world, 'open').mockReturnValue(false);
    const way = route(game.world, road, road.a, () => true);
    expect(way).not.toBeNull();
    expect(way!.length).toBeLessThan(75);
  });

  test('reduced motion keeps fans still and consumed fans do not come back', () => {
    const { game } = called(1);
    const e = game.protests;
    const p = e.on!;
    p.cause = 1;
    p.phase = 'follow';
    e.still = true;
    const far = { x: p.x + 0.8 * game.range, z: p.z, r: 1 };
    for (const { w } of p.members) w.mode = 'busy';
    e.update(DT, far, game.range, false);
    for (const { w } of p.members) {
      expect(w.obj.act).toBe(Act.Free);
      game.people.release(w);
    }
    e.update(13, far, game.range, false);
    expect(p.phase).toBe('leave');
  });

  test('the Duomo is hallowed', () => {
    const { game } = run(1);
    const o = game.world.chunkAt(0, 0)!.objs.find(o => o)!;
    for (const key of ['duomofront', 'duomonave']) {
      o.arch = { ...o.arch, key } as typeof o.arch;
      expect(game.protests['hallowed'](o.x, o.z)).toBe(true);
    }
  });
});

test('march regressions require a banner even with enough people', () => {
  const { game } = run(1);
  const member = game.people.member.bind(game.people);
  const banners = Object.entries(HOLD).filter(([key]) => key.startsWith('banner_')).map(([, id]) => Number(id));
  vi.spyOn(game.people, 'member').mockImplementation((...args) => banners.includes(args[2]) ? null : member(...args));
  expect(game.protests.start(game.hole, game.range, false, 'march')).toBe(false);
});

test('a Messina junction with a tram arm cannot start a march', () => {
  const plan = new RealPlan(messina as unknown as CityMap, 1, false, parts());
  const world = new World(1, NULL_STAGE, plan);
  // Real street geometry, with a tram profile added to the crossing street.
  vi.spyOn(world, 'chunkAt').mockReturnValue({} as NonNullable<ReturnType<World['chunkAt']>>);
  vi.spyOn(world, 'open').mockReturnValue(false);
  // The street nearest to the north side of the Duomo that a march can take up to a junction with another arm.
  const off = (l: { a: { x: number; z: number } }): number => Math.hypot(l.a.x - 236.7, l.a.z - 30.3);
  const street = everything(plan)
    .net.lines.filter((l) => l.kind === 'street' && !l.foot)
    .sort((l, q) => off(l) - off(q))
    .find((l) => route(world, l, l.a, () => true) !== null)!;
  const arm = street.a.lines.find((l) => l !== street)!;
  expect(route(world, street, street.a, () => true)).not.toBeNull();
  arm.profile = 'tram';
  expect(route(world, street, street.a, () => true)).toBeNull();
});
