/**
 * Food against hunger. The probes measure, and are slow: LAND=300 for what every kind of land offers,
 * WAY=1 for the distance from town to town, NET=3 for what is left of the food after hunger, CROSS=4 for the way there with a hole of each size, RUN=1
 * for whole runs. See docs/tuning.md.
 */
import { expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { Plan } from '../src/sim/plan/plan';
import { drainRate, feedOf, massOf, speedFor, steady } from '../src/sim/rules';
import { yearOf } from '../src/sim/seasons';
import { CH, WATER } from '../src/sim/terrain';
import { World, type Obj } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3];
const SIZES = [2, 4, 6, 8, 10, 12, 15, 18];
/** Seconds after which a run is usually this large. */
const WHEN: Record<number, number> = { 2: 100, 4: 190, 6: 290, 8: 400, 10: 540, 12: 720, 15: 1000, 18: 1400 };

test.runIf(process.env['LAND'])('what the land offers', { timeout: 600_000 }, () => {
  const sum = new Map<string, { n: number; food: number[]; keys: Map<string, number> }>();
  for (const seed of SEEDS) {
    const { cutter } = new World(seed);
    for (let k = 0; k < Number(process.env['LAND']); k++) {
      const cx = ((k * 37) % 121) - 60;
      const cz = ((k * 71 + (k >> 5)) % 121) - 60;
      const area = cutter.areaAt((cx + 0.5) * CH, (cz + 0.5) * CH) ?? 'water';
      let s = sum.get(area);
      if (!s) sum.set(area, (s = { n: 0, food: SIZES.map(() => 0), keys: new Map() }));
      s.n++;
      for (const it of cutter.cut(cx, cz).items) {
        const need = it.arch.need * it.sx;
        SIZES.forEach((r, i) => {
          if (need > r || (need < r * 0.03 && it.arch.cat !== 'people')) return;
          const f = feedOf(it.arch.cat === 'people' ? Math.max(need, r * 0.12) : need, r, it.arch.worth);
          s.food[i]! += f;
          if (r === 12) s.keys.set(it.arch.key, (s.keys.get(it.arch.key) ?? 0) + f);
        });
      }
    }
  }
  const out = ['fullness per second along a straight way at full speed, for a hole of ' + SIZES.join(', ') + ' m'];
  for (const [area, s] of [...sum].sort((a, b) => b[1].food[5]! / b[1].n - a[1].food[5]! / a[1].n)) {
    const best = [...s.keys].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([key, f]) => `${key} ${(f / s.n).toFixed(1)}`).join(', ');
    out.push(`${area.padEnd(10)} ${String(s.n).padStart(5)} | ${s.food.map((f, i) => ((f / s.n / CH / CH) * 2 * SIZES[i]! * speedFor(SIZES[i]!)).toFixed(1).padStart(5)).join(' ')} | at 12 m, per square: ${best}`);
  }
  console.log(out.join('\n'));
});

interface Town {
  x: number;
  z: number;
  pop: number;
}

/** Towns, and for each the closest other one that is worth the way. */
function towns(plan: Plan, n: number, least = 0.45): { from: Town; to: Town; d: number; sea: boolean }[] {
  const all: Town[] = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) all.push(plan.macro.site(i, j));
  const big = all.filter((t) => t.pop >= least);
  // One town is all sites that touch each other.
  const group = new Map<Town, number>();
  let id = 0;
  for (const t of big) {
    if (group.has(t)) continue;
    const open = [t];
    group.set(t, ++id);
    while (open.length > 0) {
      const a = open.pop()!;
      for (const b of big) {
        if (group.has(b) || Math.hypot(a.x - b.x, a.z - b.z) > (0.3 + 0.72 * a.pop + 0.3 + 0.72 * b.pop) * 960 * 0.75) continue;
        group.set(b, id);
        open.push(b);
      }
    }
  }
  const land = new World(plan.seed).land;
  const out: { from: Town; to: Town; d: number; sea: boolean }[] = [];
  for (let k = 1; k <= id; k++) {
    let best: { from: Town; to: Town; d: number; cost: number; sea: boolean } | null = null;
    for (const a of big) {
      if (group.get(a) !== k || Math.max(Math.abs(a.x), Math.abs(a.z)) > (n - 3) * 960) continue;
      for (const b of big) {
        if (group.get(b) === k) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (best && d >= best.cost) continue;
        // Nobody sensible goes straight out to sea.
        let wet = 0;
        for (let q = 0.05; q < 1; q += 0.1) if (land.ground(a.x + (b.x - a.x) * q, a.z + (b.z - a.z) * q) < WATER) wet++;
        const cost = d * (1 + 0.3 * wet);
        if (!best || cost < best.cost) best = { from: a, to: b, d, cost, sea: wet > 3 };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

/** Metres from the middle of a town to where its streets thin out. */
const edge = (t: Town): number => (0.3 + 0.72 * t.pop) * 960 * 0.75;

test.runIf(process.env['WAY'])('how far it is from town to town', { timeout: 600_000 }, () => {
  const all: number[] = [];
  let groups = 0;
  for (const seed of SEEDS) {
    const list = towns(new Plan(seed), 12);
    groups += list.length;
    all.push(...list.map(({ from, to, d }) => Math.max(0, d - edge(from) - edge(to))));
  }
  all.sort((a, b) => a - b);
  const at = (q: number): string => all[Math.min(all.length - 1, Math.floor(all.length * q))]!.toFixed(0);
  console.log(`${groups} towns in ${SEEDS.length} plans, open country to the next one: a quarter below ${at(0.25)} m, half below ${at(0.5)}, three quarters below ${at(0.75)}, nine of ten below ${at(0.9)}, at most ${at(1)}`);
});

/** A hole of this size has had a card for every level: it wears them, or went without. */
function grown(game: Game): void {
  while (game.choice) game.choose(game.choice[0]!);
}

/** Goes to a place, and eats what lies ahead without turning round for it. */
function travel(game: Game, x: number, z: number, near: number, skill: number, empty: Town | null = null): { arrived: boolean; low: number; ate: number; seconds: number; left: number } {
  const { world } = game;
  const cleared = new Set<unknown>();
  // Nothing is left of the town it comes from.
  const clear = (): void => {
    if (!empty) return;
    for (const c of world.chunks.values()) {
      if (cleared.has(c) || Math.hypot((c.cx + 0.5) * CH - empty.x, (c.cz + 0.5) * CH - empty.z) > edge(empty)) continue;
      cleared.add(c);
      for (const o of [...c.objs]) if (o) world.destroy(o);
    }
  };
  let low = 100;
  let ate = 0;
  let wait = 0;
  let goal: Obj | null = null;
  // Whoever comes through a village hungry stops there and eats.
  let filling = false;
  const from = game.time;
  for (let k = 0; k < 30 * 400 && !game.over; k++) {
    const h = game.hole;
    const [dx, dz] = [x - h.x, z - h.z];
    const d = Math.hypot(dx, dz);
    if (d < near) return { arrived: true, low, ate, seconds: game.time - from, left: 0 };
    if (k % 10 === 0) clear();
    grown(game);
    game.range = 70 + 8.5 * h.r;
    if ((wait -= 1 / 30) < 0) {
      wait = 0.35;
      goal = null;
      filling = skill > 0 && game.larder.plenty > 0.3 && game.hunger < (filling ? 90 : 50);
      let best = skill > 0 ? 0.04 / skill : Infinity;
      const see = 14 + 4 * h.r;
      for (const c of game.world.chunks.values()) {
        if (Math.abs((c.cx + 0.5) * CH - h.x) > see + 40 || Math.abs((c.cz + 0.5) * CH - h.z) > see + 40) continue;
        for (const o of c.objs) {
          if (!o || o.need > h.r * 0.97) continue;
          const [ox, oz] = [o.x - h.x, o.z - h.z];
          const q = Math.hypot(ox, oz);
          if (q > see || (!filling && (ox * dx + oz * dz) / (q * d || 1) < 0.35)) continue;
          const v = feedOf(o.need, h.r, o.arch.worth) / (q + h.r);
          if (v > best) {
            best = v;
            goal = o;
          }
        }
      }
    }
    const [gx, gz] = goal ? [goal.x - h.x, goal.z - h.z] : [dx, dz];
    const g = Math.hypot(gx, gz) || 1;
    if (skill > 0 && game.gulpTime <= 0 && game.gulpWait <= 0 && game.hunger > 30) game.gulp();
    const was = game.hunger;
    game.update(1 / 30, gx / g, gz / g);
    ate += Math.max(0, game.hunger - was);
    low = Math.min(low, game.hunger);
  }
  return { arrived: false, low, ate, seconds: game.time - from, left: Math.hypot(x - game.hole.x, z - game.hole.z) - near };
}

const cross = process.env['CROSS'];
test.runIf(cross)('the way to the next town', { timeout: 1_200_000 }, () => {
  const sizes = process.env['AT']?.split(',').map(Number) ?? SIZES.slice(1);
  const seasons = (process.env['SEASON'] ?? 'summer').split(',') as ('spring' | 'summer' | 'autumn' | 'winter')[];
  for (const skill of [1, 0]) {
    for (const season of seasons) {
      for (const r of sizes) {
        const all: { arrived: boolean; low: number; ate: number; seconds: number; way: number; left: number; sea: boolean }[] = [];
        for (const seed of SEEDS) {
          for (const { from, to, d, sea } of towns(new Plan(seed), 8).slice(0, Number(cross))) {
            const e = (edge(from) * 0.5) / d;
            const game = new Game({ seed, season, x: from.x + (to.x - from.x) * e, z: from.z + (to.z - from.z) * e, mass: massFor(r), cards: process.env['PLAIN'] !== '1' });
            game.time = Number(process.env['TIME'] ?? WHEN[r]);
            game.setYear(yearOf(season));
            game.range = 70 + 8.5 * r;
            game.prepare();
            // The last street of a town is a thin one.
            game.larder.plenty = 0.4;
            game.update(1 / 30, 0, 0);
            grown(game);
            game.hunger = 100;
            all.push({ ...travel(game, to.x, to.z, edge(to), skill, from), sea, way: d - edge(from) * 0.5 - edge(to) });
          }
        }
        const mean = (f: (a: (typeof all)[number]) => number): string => (all.reduce((n, a) => n + f(a), 0) / all.length).toFixed(0);
        console.log(`${skill ? 'eats on the way' : 'straight on    '} ${season} ${String(r).padStart(2)} m at ${WHEN[r]} s: ${all.filter((a) => a.arrived).length} of ${all.length} arrive, way ${mean((a) => a.way)} m in ${mean((a) => a.seconds)} s, lowest ${mean((a) => a.low)}, eaten ${mean((a) => a.ate)}${all.filter((a) => !a.arrived).map((a) => ` | ${a.sea ? 'sea' : 'land'} way ${a.way.toFixed(0)}, ${a.left.toFixed(0)} left after ${a.seconds.toFixed(0)} s`).join('')}`);
      }
    }
  }
});

/** A whole run in windows of a minute and a half: what is around, what hunger takes, what comes in. `SLOW` is how much of the time the player dawdles. */
test.runIf(process.env['RUN'])('a run', { timeout: 300_000 }, () => {
  const seed = Number(process.env['RUN']);
  const out: string[] = [];
  for (const slow of (process.env['SLOW'] ?? '0,0.5').split(',').map(Number)) {
    const game = new Game({ seed, season: 'summer' });
    const auto = new Autoplayer(game);
    let [plenty, takes, eats, spill, n, low, hungry] = [0, 0, 0, 0, 0, 100, 0];
    const { feed } = game;
    game.feed = (v: number) => {
      eats += v;
      spill += Math.max(0, game.hunger + v - 100);
      feed.call(game, v);
    };
    game.range = 78;
    game.prepare();
    const line: string[] = [];
    for (let i = 1; i < 30 * 1200 && !game.over; i++) {
      game.range = 70 + 8.5 * game.hole.r;
      auto.update(1 / 30);
      const lazy = (i % 180) / 180 < slow;
      game.update(1 / 30, lazy ? 0 : auto.ix, lazy ? 0 : auto.iz);
      plenty += game.larder.plenty;
      takes += drainRate(game.time, game.traits.drain * steady(game.without), game.night, game.larder.plenty);
      low = Math.min(low, game.hunger);
      if (game.hunger < 35) hungry++;
      if (++n === 30 * 120) {
        line.push(`${(plenty / n).toFixed(2)}/${(takes / n).toFixed(1)}/${(eats / 120).toFixed(1)}/${(spill / 120).toFixed(1)}/${low.toFixed(0)}`);
        [plenty, takes, eats, spill, n, low] = [0, 0, 0, 0, 0, 100];
      }
    }
    out.push(`RUN ${seed} dawdles ${slow}: ended ${game.time.toFixed(0)} r ${game.hole.r.toFixed(1)} hungry ${(hungry / 30).toFixed(0)} s | ${line.join(' ')}`);
  }
  console.log(out.join('\n'));
});

const TOWNS = ['suburbs', 'oldtown', 'downtown'];

/** Starts of straight ways that lie in one kind of land from end to end. */
function stretches(world: World, kinds: readonly string[], length: number, n: number): { x: number; z: number; dx: number; dz: number }[] {
  const out: { x: number; z: number; dx: number; dz: number }[] = [];
  const within = (x: number, z: number): boolean => kinds.includes(world.cutter.areaAt(x, z) ?? '');
  for (let k = 0; k < 6000 && out.length < n; k++) {
    const x = (((k * 37) % 201) - 100) * CH;
    const z = (((k * 71 + (k >> 5)) % 201) - 100) * CH;
    if (!within(x, z) || out.some((o) => Math.hypot(o.x - x, o.z - z) < length)) continue;
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      let fits = 0;
      for (let q = 1; q <= 10; q++) if (within(x + (dx * length * q) / 10, z + (dz * length * q) / 10)) fits++;
      if (fits < 9) continue;
      out.push({ x, z, dx, dz });
      break;
    }
  }
  return out;
}

/** Fullness that comes in and that hunger takes, per second, for somebody who eats on the way through fresh land. */
function balance(world: World, kinds: readonly string[], r: number, n: number, length = 500): { eats: number; takes: number; n: number } {
  let [eats, takes, seconds] = [0, 0, 0];
  const ways = stretches(world, kinds, length, n);
  for (const { x, z, dx, dz } of ways) {
    const game = new Game({ seed: world.seed, season: 'summer', x, z, mass: massFor(r), cards: false });
    game.time = WHEN[r]!;
    game.range = 70 + 8.5 * r;
    game.prepare();
    game.larder.plenty = game.larder.smell(x, z, r) > 1 ? 1 : 0;
    game.hunger = 70;
    const { feed, update } = game;
    game.feed = (v: number) => {
      eats += v;
      feed.call(game, v);
    };
    // Always a little hungry, so that nothing is spilt.
    game.update = (dt: number, ix: number, iz: number) => {
      update.call(game, dt, ix, iz);
      takes += drainRate(game.time, game.traits.drain * steady(game.without), game.night, game.larder.plenty) * dt;
      seconds += dt;
      game.hunger = 70;
    };
    travel(game, x + dx * length, z + dz * length, r, 1);
  }
  return { eats: eats / seconds, takes: takes / seconds, n: ways.length };
}

test.runIf(process.env['NET'])('food less hunger, by land', { timeout: 600_000 }, () => {
  for (const r of process.env['AT']?.split(',').map(Number) ?? [8, 12, 18]) {
    for (const kinds of [TOWNS, ['village'], ['forest'], ['fields'], ['meadow']]) {
      let [eats, takes, n] = [0, 0, 0];
      for (const seed of SEEDS) {
        const b = balance(new World(seed), kinds, r, Number(process.env['NET']));
        if (b.n === 0) continue;
        eats += b.eats * b.n;
        takes += b.takes * b.n;
        n += b.n;
      }
      console.log(`${String(r).padStart(2)} m ${kinds[0]!.padEnd(8)} ${n} ways: eats ${(eats / n).toFixed(1)}, hunger ${(takes / n).toFixed(1)}, left ${((eats - takes) / n).toFixed(1)}`);
    }
  }
});

/** The way from one emptied town to the next, for a hole of this size at the usual time. */
function crossing(seed: number, { from, to, d }: { from: Town; to: Town; d: number }, r: number, cards = true): ReturnType<typeof travel> {
  const e = (edge(from) * 0.5) / d;
  const game = new Game({ seed, season: 'summer', x: from.x + (to.x - from.x) * e, z: from.z + (to.z - from.z) * e, mass: massFor(r), cards });
  game.time = WHEN[r]!;
  game.range = 70 + 8.5 * r;
  game.prepare();
  game.update(1 / 30, 0, 0);
  grown(game);
  game.hunger = 100;
  return travel(game, to.x, to.z, edge(to), 1, from);
}

const LARGE = SIZES.filter((r) => r >= 8);

test('hunger always rises, but never beyond what a town can give', () => {
  for (const plenty of [0, 0.5, 1]) for (let t = 0; t < 3000; t += 60) expect(drainRate(t + 60, 1, 0, plenty)).toBeGreaterThan(drainRate(t, 1, 0, plenty));
  for (const r of LARGE) {
    // Who eats what lies ahead in a town gets 9 to 12 a second, who only goes straight on 3 to 4.
    expect(drainRate(WHEN[r]!), `${r} m`).toBeGreaterThan(5.5);
    expect(drainRate(WHEN[r]!), `${r} m`).toBeLessThan(12);
    // A full hole gets a kilometre and a half over land with nothing on it.
    expect((1500 / speedFor(r)) * drainRate(WHEN[r]!, 1, 0, 0), `${r} m`).toBeLessThan(140);
  }
});

test.each([
  [4, 1],
  [8, 2],
  [15, 1],
  [18, 5],
])('a full hole of %i m gets from an empty town to the next one, plan %i', { timeout: 120_000 }, (r, seed) => {
  // Nine of ten ways are shorter than 1900 m.
  const list = towns(new Plan(seed), 8).filter((t) => !t.sea && t.d - edge(t.from) - edge(t.to) < 2500).slice(0, 3);
  expect(list.length).toBeGreaterThan(1);
  for (const t of list) {
    const { arrived, low } = crossing(seed, t, r, r !== 15);
    expect(arrived, `${t.d.toFixed(0)} m`).toBe(true);
    expect(low, `${t.d.toFixed(0)} m`).toBeGreaterThan(5);
  }
});

test('whoever stands still starves, in the city sooner than in the country', () => {
  const last = (x: number, z: number): number => {
    const game = new Game({ seed: 1, season: 'summer', x, z, mass: massFor(10) });
    game.time = WHEN[10]!;
    game.range = 155;
    game.prepare();
    game.update(1 / 30, 0, 0);
    grown(game);
    game.hunger = 100;
    // What was over the opening goes down first.
    for (let k = 0; k < 60; k++) game.update(1 / 30, 0, 0);
    grown(game);
    game.hunger = 100;
    const from = game.time;
    while (!game.over && game.time < from + 200) {
      game.update(1 / 30, 0, 0);
      grown(game);
    }
    return game.time - from;
  };
  const { from, to, d } = towns(new Plan(1), 8).filter((t) => !t.sea).sort((a, b) => a.d - edge(a.from) - edge(a.to) < b.d - edge(b.from) - edge(b.to) ? 1 : -1)[0]!;
  const city = last(from.x, from.z);
  const q = (edge(from) + (d - edge(from) - edge(to)) / 2) / d;
  const country = last(from.x + (to.x - from.x) * q, from.z + (to.z - from.z) * q);
  expect(city).toBeLessThan(45);
  expect(city).toBeLessThan(country);
  expect(country).toBeLessThan(160);
});

test('a town is worth more than any forest', { timeout: 60_000 }, () => {
  const { cutter } = new World(1);
  const sum = new Map<string, { n: number; mass: number[]; points: number[] }>();
  for (let k = 0; k < 2000; k++) {
    const [cx, cz] = [((k * 37) % 121) - 60, ((k * 71 + (k >> 5)) % 121) - 60];
    const area = cutter.areaAt((cx + 0.5) * CH, (cz + 0.5) * CH) ?? 'water';
    if (area !== 'forest' && area !== 'suburbs' && area !== 'oldtown') continue;
    const s = sum.get(area) ?? { n: 0, mass: LARGE.map(() => 0), points: LARGE.map(() => 0) };
    sum.set(area, s);
    s.n++;
    const { items } = cutter.cut(cx, cz);
    LARGE.forEach((r, i) => {
      const fits = items.filter((it) => it.arch.need * it.sx <= r);
      const mass = fits.reduce((m, it) => m + massOf(it.arch.need * it.sx, it.arch.worth), 0);
      s.mass[i]! += mass;
      // Every kind in the chain counts once more.
      s.points[i]! += mass * new Set(fits.filter((it) => it.arch.need * it.sx > r * 0.09).map((it) => it.arch.cat)).size;
    });
  }
  LARGE.forEach((r, i) => {
    const per = (area: string, what: 'mass' | 'points'): number => sum.get(area)![what][i]! / sum.get(area)!.n;
    if (process.env['LAND']) console.log(`mass and points per square at ${r} m: ${['forest', 'suburbs', 'oldtown'].map((a) => `${a} ${per(a, 'mass').toFixed(0)} ${per(a, 'points').toFixed(0)}`).join(', ')}`);
    expect(per('suburbs', 'points'), `suburbs at ${r} m`).toBeGreaterThan(per('forest', 'points') * 0.85);
    expect(per('oldtown', 'points'), `old town at ${r} m`).toBeGreaterThan(per('forest', 'points') * 1.1);
    expect(per('oldtown', 'mass'), `old town at ${r} m`).toBeGreaterThan(per('forest', 'mass') * 0.9);
  });
});

test.each([12, 18])('nobody of %i m lives much better in the country than in a town, or for ever', { timeout: 120_000 }, (r) => {
  const world = new World(1);
  const left = (kinds: readonly string[]): number => {
    const { eats, takes, n } = balance(world, kinds, r, 2);
    expect(n, kinds[0]).toBe(2);
    return eats - takes;
  };
  const town = left(TOWNS);
  for (const land of ['forest', 'fields']) {
    const rest = left([land]);
    expect(rest, land).toBeLessThan(Math.max(town, -1) + 1.2);
    // Nor does it last for ever there.
    if (r === 18) expect(rest, land).toBeLessThan(0.6);
  }
});

test('whoever finds no town does not look for one all the time', () => {
  const game = new Game({ seed: 1, mass: massFor(10) });
  let looks = 0;
  game.larder.next = () => (looks++, null);
  for (let k = 0; k < 60 * 20; k++) game.larder.update(1 / 60, 0, 0, 10, 20);
  expect(looks).toBeGreaterThan(1);
  expect(looks).toBeLessThan(7);
});

test('a hungry hole in an empty town is shown the next one', () => {
  const { from } = towns(new Plan(1), 8)[0]!;
  const game = new Game({ seed: 1, x: from.x, z: from.z, mass: massFor(10) });
  game.range = 155;
  game.prepare();
  const look = (hunger: number): typeof game.larder.town => {
    for (let k = 0; k < 40; k++) game.larder.update(0.5, from.x, from.z, 10, hunger);
    return game.larder.town;
  };
  expect(look(20)).toBeNull();
  for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
  expect(look(90)).toBeNull();
  const town = look(20)!;
  expect(Math.hypot(town.x - from.x, town.z - from.z)).toBeGreaterThan(200);
  // Once the hole has been all over that one, it is not worth the way either.
  for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) game.trail.mark(Math.floor(town.x / CH) + i, Math.floor(town.z / CH) + j);
  expect(game.larder.next(from.x, from.z)).not.toEqual(town);
});
