/** Who sees the hole: exactly those who keep the file open or are about to strike. */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { GROWTH_BASE, GROWTH_POWER, START_RADIUS, attentionDecay } from '../src/sim/rules';
import { WATCHERS, watchers, type Who } from '../src/sim/watch';

const DT = 1 / 30;
const massFor = (r: number): number => GROWTH_BASE * (Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);

/** Plays for a while with a file as thick as this, and looks after every step. */
function play(attention: number, seconds: number, each: (game: Game, who: Who[]) => void): void {
  const game = new Game({ seed: 7, mass: massFor(2.4), mode: 'sated' });
  const look = (dt: number): void => {
    game.lens.follow(game.hole, dt, 390 / 844);
    game.range = game.lens.range;
  };
  look(0);
  game.prepare();
  for (let t = 0; t < seconds; t += DT) {
    game.attention = attention;
    game.update(DT, 0, 0);
    look(DT);
    if (game.choice) game.choose(game.choice[0]!);
    each(game, watchers(game).map((w) => w.who));
  }
}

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
    let open = 0;
    play(2.6, 80, (game, who) => {
      const { watched } = game.services;
      expect(who.includes('patrol')).toBe(watched);
      if (!watched) return;
      open++;
      // What the rule makes of it: the file gets thinner more slowly.
      const usual = 2.6 - attentionDecay(2.6, game.time, game.night, DT);
      expect(2.6 - game.attention).toBeLessThan(usual * 0.5);
    });
    expect(open * DT).toBeGreaterThan(8);
  });

  test('a mixer that can pour', { timeout: 60_000 }, () => {
    let poured = 0;
    play(1.6, 60, (game, who) => {
      expect(who).not.toContain('helicopter');
      // Whoever has poured in this very step stands in reach.
      if (!game.crews.patches.some((p) => p.active && p.t > 1.06 && p.from?.active && p.from.hunter)) return;
      poured++;
      expect(who).toContain('mixer');
    });
    expect(poured).toBeGreaterThan(3);
  });

  test('a helicopter that takes aim, before all others', { timeout: 60_000 }, () => {
    let aimed = 0;
    play(3.6, 60, (game, who) => {
      const { heli, lid } = game.crews;
      const aims = heli.active && (lid.phase === 'aim' || lid.phase === 'fall');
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
});
