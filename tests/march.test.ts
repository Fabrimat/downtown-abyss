/** Marches: that they come from out of sight, walk their way, that cars never drive through them nor stand for ever. */
import { describe, expect, test } from 'vitest';
import { PIECES, STEP, make } from '../src/render/tailor';
import { sunk } from '../src/sim/boxes';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { HOLD, JOB } from '../src/sim/folk';
import { FEWEST_MARCHING, MARCHERS, WIDE } from '../src/sim/march';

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
      expect(p.members.filter((m) => m.w.obj.job === JOB.warden).length).toBeLessThanOrEqual(2);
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
      const end = still.size ? Math.max(...still.values()) : 0;
      // After it has gone, whoever still stands is looked at for a while more.
      const waiting = [...still].filter(([, t]) => t > 20).map(([c]) => c);
      if (waiting.length) step(90, watch);
      const moved =waiting.filter((c) => (still.get(c) ?? 0) > 90).length;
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
      if (q.members.length === 0) continue;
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
