/**
 * After a hit there is always a fair chance: see "After a hit" in docs/tuning.md.
 * `TELL=1 npx vitest run tests/held.test.ts --silent=false` prints the times it is about.
 */
import { describe, expect, test } from 'vitest';
import { LID_FALL } from '../src/sim/airlift';
import { LEVELS, type Difficulty } from '../src/sim/difficulty';
import { Game, NO_HOOKS } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS, speedFor } from '../src/sim/rules';
import type { ModeId } from '../src/sim/modes';

const DT = 1 / 60;
const massFor = (r: number): number => GROWTH_BASE * ((r / START_RADIUS) ** (1 / GROWTH_POWER) - 1);
/** As in airlift.ts. */
const SETTLED = [1.75, 1.5, 1.3];
/** The least seconds between becoming free and the next circle that stays. */
const REACT: Record<Difficulty, number> = { calm: 1.6, normal: 1.4, hard: 1.2, merciless: 1 };
const MODES: ModeId[] = ['hungry', 'sated'];
const SIZES = [1, 2.5, 5, 10, 18];

interface Run {
  hit: number;
  free: number;
  settle: number;
  land: number;
  /** How far the hole gets from rest until that one lands, and how far it has to. */
  reach: number;
  radius: number;
  again: number;
}

/** A hole that stands still until the cork has hit it, and from then on turns away from every circle. */
function once(difficulty: Difficulty, mode: ModeId, r: number, operation: number): Run {
  const run: Run = { hit: 0, free: 0, settle: 0, land: 0, reach: 0, radius: 0, again: 0 };
  let t = 0;
  const game = new Game({
    seed: 5,
    mass: massFor(r),
    mode,
    difficulty,
    hooks: {
      ...NO_HOOKS,
      lidLanded: (_, how) => {
        if (run.hit && run.settle && !run.land) run.land = t;
        if (how !== 'hit') return;
        if (run.hit) run.again++;
        else run.hit = t;
      },
    },
  });
  game.range = 70 + 8.5 * game.hole.r;
  game.prepare();
  const { air } = game.crews;
  air.siege.wave = operation - 1;
  let away: [number, number] | null = null;
  for (let step = 0; step < 60 / DT; step++) {
    t = step * DT;
    game.attention = 5;
    game.mass = massFor(r);
    game.hunger = 100;
    // Only the cork: no cement.
    for (const p of game.crews.patches) p.active = false;
    const { lid } = air;
    const counts = air.siege.limit > 0;
    const settled = lid.phase === 'fall' || (lid.phase === 'aim' && (!counts || lid.t + LID_FALL <= SETTLED[operation - 1]!));
    if (run.hit && !run.settle && lid.phase === 'aim' && settled) {
      run.settle = t;
      run.radius = game.hole.r * 1.1;
    }
    if (!settled) away = null;
    else if (run.hit && !away) {
      const dx = game.hole.x - lid.x;
      const dz = game.hole.z - lid.z;
      const d = Math.hypot(dx, dz);
      away = d > 0.05 ? [dx / d, dz / d] : [1, 0];
    }
    game.update(DT, away?.[0] ?? 0, away?.[1] ?? 0);
    if (run.hit && !run.free && game.stun <= 0) run.free = t;
    if (game.choice) game.choose(game.choice[0]!);
    if (run.hit && (t > run.hit + 20 || air.siege.phase === 'none')) break;
  }
  run.reach = speedFor(game.hole.r) * (run.land - run.settle);
  return run;
}

describe.each(LEVELS)('after a hit of the cork on %s', (level) => {
  test.each(MODES)('the next circle waits for the hole, in the %s mode', { timeout: 600_000 }, (mode) => {
    for (const r of SIZES) for (const operation of [1, 2, 3]) {
      const run = once(level, mode, r, operation);
      const what = `${level} ${mode} r=${r} operation ${operation} ${JSON.stringify(run)}`;
      if (process.env.TELL) {
        const since = (v: number): string => (v - run.hit).toFixed(2);
        console.log(`ROW ${level} ${mode} ${r} ${operation} free=${since(run.free)} settle=${since(run.settle)} land=${since(run.land)} reach=${run.reach.toFixed(1)} need=${run.radius.toFixed(1)} again=${run.again}`);
      }
      expect.soft(run.hit, what).toBeGreaterThan(0);
      expect.soft(run.free, what).toBeGreaterThan(run.hit);
      expect.soft(run.settle - run.free, what).toBeGreaterThanOrEqual(REACT[level] - 3 * DT);
      expect.soft(run.again, what).toBe(0);
      expect.soft(run.reach, what).toBeGreaterThan(run.radius);
    }
  });
});

describe.each(LEVELS)('a held hole on %s', (level) => {
  function operation(): Game {
    const game = new Game({ seed: 5, mass: massFor(4), mode: 'sated', difficulty: level });
    game.range = 70 + 8.5 * game.hole.r;
    game.prepare();
    return game;
  }

  function step(game: Game): void {
    game.attention = 5;
    game.mass = massFor(4);
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
  }

  test('gets no lid while cement holds it, and the budget waits', () => {
    const game = operation();
    const { air, patches } = game.crews;
    const patch = patches[0]!;
    let waited = 0;
    for (let k = 0; k < 30 / DT; k++) {
      // A patch that never wears off.
      Object.assign(patch, { active: true, t: -1, r: 4, full: 4, x: game.hole.x, z: game.hole.z });
      const before = air.siege.t;
      step(game);
      if (!air.waiting) continue;
      waited++;
      expect(air.lid.phase).toBe('idle');
      if (waited > 1) expect(air.siege.t).toBe(before);
    }
    expect(waited).toBeGreaterThan(5 / DT);
    patch.active = false;
    let aimed = 0;
    for (let k = 1; k < 10 / DT && !aimed; k++) {
      step(game);
      if (air.lid.phase === 'aim') aimed = k * DT;
    }
    expect(aimed).toBeGreaterThan(0);
  });

  test('a hit of the plug sends the lid on its way back up', () => {
    const game = operation();
    const { air } = game.crews;
    for (let k = 0; k < 30 / DT && air.lid.phase !== 'aim'; k++) step(game);
    expect(air.lid.phase).toBe('aim');
    (game as unknown as { plugged(e: 'hit', x: number, z: number): void }).plugged('hit', game.hole.x, game.hole.z);
    expect(air.lid.phase).toBe('idle');
    expect(game.shelter).toBeCloseTo((game.stun * game.tuning.force) / game.tuning.recovery + game.tuning.react);
  });
});
