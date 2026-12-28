/** Who sees the hole: exactly those who keep the file open or are about to strike. */
import { describe, expect, test } from 'vitest';
import { MARK_TIME } from '../src/sim/field';
import { Game, NO_HOOKS } from '../src/sim/game';
import { attentionDecay } from '../src/sim/rules';
import { AIM_TIME } from '../src/sim/tender';
import { WATCHERS, watchers, type Who } from '../src/sim/watch';
import { herds, massFor, waters } from './places';

const DT = 1 / 30;
const names = (game: Game): Who[] => watchers(game).map((w) => w.who);

const look = (game: Game, dt: number): void => {
  game.lens.follow(game.hole, dt, 390 / 844);
  game.range = game.lens.range;
};

const open = (seed = 7): Game => {
  const game = new Game({ seed, mass: massFor(2.4), mode: 'sated' });
  look(game, 0);
  game.prepare();
  return game;
};

/** One step with a file as thick as this. */
const step = (game: Game, attention: number): void => {
  game.attention = attention;
  game.update(DT, 0, 0);
  look(game, DT);
  if (game.choice) game.choose(game.choice[0]!);
};

/** Plays for a while, and looks after every step. */
function play(attention: number, seconds: number, each: (game: Game, who: Who[]) => void, seed?: number): void {
  const game = open(seed);
  for (let t = 0; t < seconds; t += DT) {
    step(game, attention);
    each(game, names(game));
  }
}

const strikes = ({ crews: { heli, lid } }: Game): boolean => heli.active && (lid.phase === 'aim' || lid.phase === 'fall');

describe('who sees the hole', () => {
  test('nobody as long as there is no file, however many people stand around', { timeout: 60_000 }, () => {
    let people = 0;
    play(0, 20, (game, who) => {
      people = Math.max(people, game.people.list.filter((w) => w.active && Math.hypot(w.obj.x - game.hole.x, w.obj.z - game.hole.z) < 20).length);
      expect(who).toEqual([]);
    });
    expect(people).toBeGreaterThan(0);
  });

  test('a patrol, exactly while the file stays open for it', { timeout: 60_000 }, () => {
    let seconds = 0;
    play(2.6, 80, (game, who) => {
      const { watched } = game.services;
      expect(who.includes('patrol')).toBe(watched);
      if (!watched) return;
      seconds += DT;
      // What the rule makes of it: the file gets thinner more slowly.
      const usual = 2.6 - attentionDecay(2.6, game.time, game.night, DT);
      expect(2.6 - game.attention).toBeLessThan(usual * 0.5);
    });
    expect(seconds).toBeGreaterThan(8);
  });

  test('a mixer that can pour, and only that', { timeout: 180_000 }, () => {
    let poured = 0;
    let idle = 0;
    let longest = 0;
    // Whether a mixer gets that close depends on the streets of the city.
    for (const seed of [7, 3, 4, 5, 11, 12]) {
      if (poured > 3) break;
      idle = 0;
      play(1.6, 60, (game, who) => {
        expect(who).not.toContain('helicopter');
        const pours = game.crews.patches.some((p) => p.active && p.t > 1.06 && p.from?.active && p.from.hunter);
        // Whoever has poured in this very step stands in reach, and whoever stays in reach pours again soon.
        if (pours) {
          poured++;
          expect(who).toContain('mixer');
        }
        idle = pours || !who.includes('mixer') ? 0 : idle + DT;
        longest = Math.max(longest, idle);
      }, seed);
    }
    expect(poured).toBeGreaterThan(3);
    expect(longest).toBeLessThan(4.6);
  });

  test('a helicopter that takes aim, before all others', { timeout: 60_000 }, () => {
    let aimed = 0;
    play(3.6, 60, (game, who) => {
      const aims = strikes(game);
      expect(who.includes('helicopter')).toBe(aims);
      if (aims) {
        aimed++;
        expect(who[0]).toBe('helicopter');
      }
      const order = who.map((w) => WATCHERS.indexOf(w));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });
    expect(aimed).toBeGreaterThan(0);
  });

  test('not the one who aims at a painted hole, also after the paint is gone', { timeout: 60_000 }, () => {
    const game = open();
    const { paint } = game.organs;
    let painted = false;
    let fooled = false;
    let aims = 0;
    game.hooks = {
      ...NO_HOOKS,
      lidAim: () => {
        fooled = painted;
        aims++;
      },
    };
    const seen = { real: 0, fooled: 0, realInPaint: 0, fooledWithout: 0 };
    for (let t = 0; t < 90; t += DT) {
      // Every second lid is aimed at paint, and the paint changes while it is on its way.
      if (strikes(game) && game.crews.lid.t < 0.6) painted = aims % 2 === 1;
      Object.assign(paint, { x: game.hole.x + 12, z: game.hole.z, r: 2, t: painted ? 5 : 0 });
      step(game, 3.6);
      if (!strikes(game)) continue;
      expect(names(game).includes('helicopter')).toBe(!fooled);
      seen[fooled ? 'fooled' : 'real']++;
      if (!fooled && painted) seen.realInPaint++;
      if (fooled && !painted) seen.fooledWithout++;
    }
    for (const n of Object.values(seen)) expect(n, JSON.stringify(seen)).toBeGreaterThan(0);
  });

  test.each(['crawler', 'tender'] as const)('the %s while it aims, and not before', { timeout: 60_000 }, (which) => {
    const herd = herds(7);
    const [x, z] = which === 'crawler' ? [herd.x, herd.z] : (waters(7).offing ?? waters(7).coast!);
    let aims = false;
    const told = (e: string): void => {
      if (e === 'mark' || e === 'aim') aims = true;
    };
    const game = new Game({ seed: 7, x, z, mass: massFor(3), mode: 'hungry', hooks: { ...NO_HOOKS, field: told, plug: told } });
    look(game, 0);
    game.prepare();
    let shown = 0;
    let before = 0;
    const long = which === 'crawler' ? MARK_TIME : AIM_TIME;
    for (let t = 0; t < 150 && shown < long - 0.1; t += DT) {
      // No helicopter, no growing, no hunger.
      game.crews.air.truce = 0;
      game.crews.heli.active = false;
      game.mass = massFor(3);
      game.hunger = 90;
      step(game, 3);
      expect(names(game).includes(which)).toBe(aims);
      const there = which === 'crawler' ? game.field.rover.active : game.tender.boat !== null;
      if (aims) shown += DT;
      else if (there) before += DT;
    }
    expect(before, 'it comes first').toBeGreaterThan(0.5);
    expect(shown).toBeGreaterThan(long - 0.2);
  });
});
