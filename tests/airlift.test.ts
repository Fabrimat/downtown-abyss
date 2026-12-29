/** The helicopter, Operation Cork and cement that goes back where it came from. */
import { describe, expect, test } from 'vitest';
import { BUDGET, LIMITS, TRUCE_HELD, TRUCE_WON, craftScale, type Landing, type SiegeEvent } from '../src/sim/airlift';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS } from '../src/sim/rules';
import type { ModeId } from '../src/sim/modes';

const DT = 1 / 60;
const massFor = (r: number): number => GROWTH_BASE * ((r / START_RADIUS) ** (1 / GROWTH_POWER) - 1);

interface Log {
  landings: Landing[];
  siege: SiegeEvent[];
  downed: boolean[];
  snapped: number;
  hooked: number;
  bites: number;
  returned: number;
  gifts: number;
}

function start(r: number, mode: ModeId = 'hungry', seed = 5): { game: Game; log: Log } {
  const log: Log = { landings: [], siege: [], downed: [], snapped: 0, hooked: 0, bites: 0, returned: 0, gifts: 0 };
  const game = new Game({
    seed,
    mass: massFor(r),
    mode,
    hooks: {
      ...NO_HOOKS,
      lidLanded: (_, how) => void log.landings.push(how),
      siege: (e) => void log.siege.push(e),
      downed: (big) => void log.downed.push(big),
      snapped: () => void log.snapped++,
      hooked: () => void log.hooked++,
      corkBite: () => void log.bites++,
      returned: () => void log.returned++,
      gift: () => void log.gifts++,
    },
  });
  game.range = 70 + 8.5 * game.hole.r;
  game.prepare();
  return { game, log };
}

type Steer = (g: Game) => [number, number];

/** Plays on, with the size held steady, until `done` or the time is up. Returns whether it was done. */
function play(game: Game, r: number, seconds: number, steer: Steer, done: () => boolean, attention: number | null = 3.5): boolean {
  for (let t = 0; t < seconds; t += DT) {
    if (done()) return true;
    if (attention !== null) game.attention = attention;
    game.mass = massFor(r);
    game.hunger = 100;
    const [x, z] = steer(game);
    const n = Math.hypot(x, z) || 1;
    game.update(DT, x / n, z / n);
    if (game.choice) game.choose(game.choice[0]!);
  }
  return done();
}

/** Dodges, comes back for the lid while the cable is on, and pulls. */
const skilled: Steer = (g) => {
  const { lid, heli } = g.crews;
  const h = g.hole;
  if (lid.phase === 'tug') return [h.x - heli.x, h.z - heli.z];
  if (lid.phase === 'rest') return [lid.hx - h.x, lid.hz - h.z];
  if (lid.phase === 'aim' || lid.phase === 'fall') {
    // Just far enough.
    const d = Math.hypot(h.x - lid.x, h.z - lid.z);
    return d > (h.r + lid.r) * 0.8 ? [0, 0] : [h.x - lid.x + 0.01, h.z - lid.z];
  }
  return [0, 0];
};
const still: Steer = () => [0, 0];

describe('the helicopter', () => {
  for (const r of [0.9, 2, 5, 12, 20]) {
    test(`can be dragged down by a hole of ${r} m`, () => {
      const { game, log } = start(r);
      const score = game.score;
      expect(play(game, r, 90, skilled, () => log.downed.length > 0)).toBe(true);
      expect(log.downed).toEqual([false]);
      expect(game.downs).toBe(1);
      expect(game.score).toBeGreaterThan(score + 1200);
      expect(game.crews.heli.active).toBe(false);
      // The wreck goes down like anything else, and the next one takes its time.
      const civic = game.counts.civic;
      play(game, r, 6, still, () => false);
      expect(game.counts.civic).toBeGreaterThan(civic);
      expect(play(game, r, 30, still, () => game.crews.heli.active)).toBe(false);
      expect(play(game, r, 30, still, () => game.crews.heli.active)).toBe(true);
    });
  }

  test('works the same without hunger', () => {
    const { game, log } = start(3, 'sated');
    expect(play(game, 3, 90, skilled, () => log.downed.length > 0)).toBe(true);
  });

  test('hits whoever stays, unless they gulp at the right moment', () => {
    const a = start(3);
    play(a.game, 3, 40, still, () => a.log.landings.length > 0);
    expect(a.log.landings).toEqual(['hit']);
    expect(a.game.stun).toBeGreaterThan(0);
    const b = start(3);
    const caught = play(
      b.game,
      3,
      40,
      (g) => {
        if (g.crews.lid.phase === 'fall') g.gulp();
        return [0, 0];
      },
      () => b.log.hooked > 0,
    );
    expect(caught).toBe(true);
    expect(b.log.landings).toEqual(['caught']);
    expect(b.game.stun).toBe(0);
  });

  test('gets away from whoever does not pull', () => {
    const { game, log } = start(3);
    expect(play(game, 3, 90, (g) => (g.crews.lid.phase === 'tug' ? [0, 0] : skilled(g)), () => log.snapped > 0)).toBe(true);
    expect(log.downed).toEqual([]);
    expect(play(game, 3, 40, still, () => log.landings.length > 1), 'and tries again').toBe(true);
  });
});

/** Gets out of the way and then does nothing. */
const lazy: Steer = (g) => {
  const { lid } = g.crews;
  return (lid.phase === 'aim' || lid.phase === 'fall') && Math.hypot(g.hole.x - lid.x, g.hole.z - lid.z) < g.hole.r * 1.25 ? skilled(g) : [0, 0];
};

test('nothing comes for free: whoever only dodges gets no cable and no bite', () => {
  for (const r of [3, 12]) {
    const a = start(r);
    expect(play(a.game, r, 60, lazy, () => a.log.hooked > 0), `lid at ${r} m`).toBe(false);
    expect(a.log.landings).toContain('miss');
    const b = start(r);
    b.game.attention = 5;
    play(b.game, r, 90, lazy, () => b.log.siege.includes('held'), null);
    expect(b.log.bites, `cork at ${r} m`).toBe(0);
  }
});

test('the cork hangs clear of its carrier at every size', () => {
  for (const r of [1, 4, 8, 14, 21]) {
    const { game } = start(r);
    game.attention = 5;
    const { air, heli, lid } = game.crews;
    expect(play(game, r, 60, still, () => heli.big && heli.active && lid.phase === 'aim', null)).toBe(true);
    expect(lid.hy).toBeGreaterThan(0);
    expect(lid.hy + air.tall).toBeLessThan(heli.y - 1.3 * craftScale(r, true));
  }
});

test('attention that touched 5 while a lid was falling is not forgotten', () => {
  const { game, log } = start(3);
  expect(play(game, 3, 40, still, () => game.crews.lid.phase === 'aim')).toBe(true);
  game.attention = 4.901;
  play(game, 3, 6, still, () => false, null);
  expect(log.siege).toContain('warn');
});

describe('Operation Cork', () => {
  for (const r of [1.5, 4, 14])
    test(`can be beaten at ${r} m`, () => {
      const { game, log } = start(r);
      game.attention = 5;
      play(game, r, 150, skilled, () => log.siege.includes('won') || log.siege.includes('held'), null);
      expect(log.siege).toEqual(['warn', 'start', 'won']);
      expect(log.downed.at(-1)).toBe(true);
      expect(game.corks).toBe(1);
      expect(log.gifts, 'the cards wait until the wreck is down').toBe(0);
      play(game, r, 3, still, () => false, null);
      expect(log.gifts).toBe(1);
      expect(game.attention).toBeLessThan(1);
      expect(game.crews.air.truce).toBeGreaterThan(TRUCE_WON - 5);
      // Quiet for a while, whatever happens.
      game.attention = 5;
      play(game, r, 20, still, () => false, 5);
      expect(game.attentionLevel).toBe(0);
      expect(game.crews.mixers).toBe(0);
      expect(game.crews.heli.active).toBe(false);
    });

  test('ends by itself for whoever holds out', () => {
    const { game, log } = start(4);
    game.attention = 5;
    const run: Steer = () => [1, 0.3];
    expect(play(game, 4, BUDGET + 40, run, () => log.siege.includes('held'), null)).toBe(true);
    expect(log.siege).toEqual(['warn', 'start', 'held']);
    expect(game.crews.air.truce).toBeGreaterThan(TRUCE_HELD - 2);
    expect(game.attention).toBeLessThan(1);
    // The carrier leaves, and an ordinary life goes on.
    expect(play(game, 4, 30, still, () => !game.crews.heli.active, null)).toBe(true);
  });

  test('comes back stronger', () => {
    const { game, log } = start(4);
    for (const wave of [1, 2]) {
      game.crews.air.truce = 0;
      game.attention = 5;
      expect(play(game, 4, 200, skilled, () => log.siege.filter((e) => e === 'won').length === wave, null), `wave ${wave}`).toBe(true);
      expect(game.crews.air.siege.need).toBe(2 + wave);
    }
  });

  test('level 5 is reached by eating, not only by chance', () => {
    const { game } = start(3);
    game.attention = 4.95;
    game.update(DT, 0, 0);
    expect(game.attentionLevel).toBe(5);
  });
});

test('a gulp sends cement back to the mixer', () => {
  // A mixer does not find a hole that waits in every city, and which ones changes with every street. So a few are tried.
  const back = [7, 6, 4, 1, 8, 3, 2].some((seed) => {
    const { game, log } = start(2, 'hungry', seed);
    return play(
      game,
      2,
      120,
      (g) => {
        const p = g.crews.patches.find((q) => q.active && q.t > 0 && q.t < 0.5);
        if (p) g.gulp();
        // Waits for the mixer: racing away, it depends on luck whether one catches up.
        return [0, 0];
      },
      () => log.returned > 0,
      2.5,
    );
  });
  expect(back).toBe(true);
});

describe('Operation Cork without hunger', () => {
  /** The operation is on, and nobody moves until this many corks have hit. */
  const plugged = (hits: number, r = 4): ReturnType<typeof start> => {
    const run = start(r, 'sated');
    run.game.attention = 5;
    const { siege } = run.game.crews.air;
    expect(play(run.game, r, 120, still, () => run.game.over || siege.hits >= hits, null)).toBe(true);
    return run;
  };

  for (const r of [1.5, 4, 14])
    test(`plugs whoever stays for good at ${r} m, and the cork stays where it is`, () => {
      const { game, log } = start(r, 'sated');
      let overs = 0;
      game.hooks = { ...game.hooks, over: () => void overs++ };
      game.attention = 5;
      play(game, r, 120, still, () => game.over, null);
      expect(log.siege).toEqual(['warn', 'start', 'lost']);
      expect([game.over, game.corked, overs]).toEqual([true, true, 1]);
      expect(log.landings.filter((l) => l === 'hit')).toHaveLength(LIMITS[0]);
      const { lid } = game.crews;
      expect([lid.phase, lid.big, lid.hx, lid.hy, lid.hz]).toEqual(['rest', true, game.hole.x, 0, game.hole.z]);
      const at = game.time;
      play(game, r, 2, skilled, () => false, null);
      expect([game.time, overs]).toEqual([at, 1]);
    });

  test('never ends a run with hunger', () => {
    const { game, log } = start(4);
    game.attention = 5;
    play(game, 4, BUDGET + 40, still, () => log.siege.includes('held'), null);
    expect(log.siege).toEqual(['warn', 'start', 'held']);
    expect(log.landings.length).toBeGreaterThan(LIMITS[0]);
    expect([game.over, game.crews.air.siege.limit]).toEqual([false, 0]);
  });

  test('can still be beaten one hit before the end, and dodged until it is over', () => {
    const { game, log } = plugged(LIMITS[0] - 1);
    expect(play(game, 4, 150, skilled, () => log.siege.includes('won') || game.over, null)).toBe(true);
    expect(log.siege.at(-1)).toBe('won');
    // The cork comes down where the hole is heading: running on is no way out, turning away is.
    const straight: Steer = () => [1, 0.3];
    const turning: Steer = (g) => {
      const { lid } = g.crews;
      return lid.phase === 'aim' || lid.phase === 'fall' ? [g.hole.x - lid.x + 0.01, g.hole.z - lid.z] : [1, 0.3];
    };
    for (const [steer, end] of [[straight, 'lost'], [turning, 'held']] as const) {
      const b = start(4, 'sated');
      b.game.attention = 5;
      expect(play(b.game, 4, BUDGET + 40, steer, () => b.log.siege.includes('held') || b.game.over, null)).toBe(true);
      expect(b.log.siege.at(-1)).toBe(end);
    }
  });

  test('allows fewer hits each time, and counts them anew', () => {
    const { game, log } = start(4, 'sated');
    const { air } = game.crews;
    for (const [k, limit] of [...LIMITS, LIMITS.at(-1)!].entries()) {
      air.truce = 0;
      game.attention = 5;
      expect(play(game, 4, 60, still, () => air.siege.phase === 'on' && air.siege.hits === 1, null)).toBe(true);
      expect(air.siege.limit).toBe(limit);
      expect(play(game, 4, 200, skilled, () => log.siege.filter((e) => e === 'won' || e === 'held').length > k || game.over, null)).toBe(true);
      expect(game.over).toBe(false);
    }
  });

  test('leaving the run is no way out: the hits stay, and one is always left', () => {
    const { game } = plugged(3);
    const kept = game.freeze(1);
    expect([kept.siege, kept.wave, kept.hits]).toEqual([true, 0, 3]);
    // Before it begins again they are not forgotten either.
    expect(new Game({ seed: 5, mode: 'sated', from: kept }).freeze(1).hits).toBe(3);
    const back = new Game({ seed: 5, mode: 'sated', from: { ...kept, hits: 9 } });
    back.range = 100;
    back.prepare();
    expect(play(back, 4, 30, still, () => back.crews.air.siege.phase !== 'none', null)).toBe(true);
    expect(back.crews.air.siege).toMatchObject({ hits: LIMITS[0] - 1, limit: LIMITS[0] });
    // A run from before had none.
    expect(parseFrozen({ ...kept, hits: undefined }, 1)?.hits).toBe(0);
    expect(parseFrozen({ ...kept, hits: -1 }, 1)).toBeNull();
  });

  test('does not count what is caught, what bounces off, or what lands when the budget is gone', () => {
    const next = (change: (g: Game) => void, steer: Steer = still): ReturnType<typeof start> => {
      const run = plugged(LIMITS[0] - 1);
      change(run.game);
      const n = run.log.landings.length;
      play(run.game, 4, 30, steer, () => run.log.landings.length > n || run.game.over, null);
      return run;
    };
    const caught = next(() => {}, (g) => {
      if (g.crews.lid.phase === 'fall') g.gulp();
      return [0, 0];
    });
    expect([caught.log.landings.at(-1), caught.game.over]).toEqual(['caught', false]);
    const bounced = next((g) => void (g.crews.air.shield = () => 'bounce'));
    expect([bounced.log.landings.at(-1), bounced.game.over]).toEqual(['miss', false]);
    const late = next(() => {}, (g) => {
      if (g.crews.lid.phase === 'fall') g.crews.air.siege.t = 0;
      return [0, 0];
    });
    expect([late.log.landings.at(-1), late.game.over]).toEqual(['hit', false]);
    expect(play(late.game, 4, 5, still, () => late.log.siege.includes('held'), null)).toBe(true);
    expect(next(() => {}).game.over).toBe(true);
  });

  test('leaves the ordinary lids as they are', () => {
    const lead = (limit: number): number => {
      const { game } = start(4, 'sated');
      const { air, lid } = game.crews;
      Object.assign(air.siege, { limit, wave: 1 });
      let at = NaN;
      game.hooks = { ...game.hooks, lidAim: () => void (at = Math.hypot(lid.x - game.hole.x, lid.z - game.hole.z)) };
      expect(play(game, 4, 60, () => [1, 0.3], () => !Number.isNaN(at))).toBe(true);
      expect([lid.big, air.todo]).toEqual([false, 'move']);
      return at;
    };
    expect(lead(LIMITS[0])).toBeCloseTo(lead(0), 5);
  });

  test('says what to do in every moment', () => {
    const { game, log } = start(4, 'sated');
    const { air, lid } = game.crews;
    const seen = new Map<string, string>();
    game.attention = 5;
    play(game, 4, 150, (g) => (seen.set(lid.phase, air.todo), skilled(g)), () => log.siege.includes('won'), null);
    expect(Object.fromEntries(seen)).toEqual({ idle: 'move', aim: 'dodge', fall: 'dodge', rest: 'bite', tug: 'pull', crash: 'move' });
  });
});
