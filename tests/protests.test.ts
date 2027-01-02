/** Protests: when they come, that everybody walks there from out of sight, how they take the hole, and that they go. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { parseFrozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { CALM, CAUSES, FEWEST, FIRST, SOONEST, STAY, type ProtestEvent } from '../src/sim/protests';
import { State } from '../src/sim/world';

const DT = 1 / 30;
const FANS = CAUSES.indexOf('holelove');

interface Run {
  game: Game;
  said: ProtestEvent[];
  step: (seconds: number) => void;
}

function run(seed = 7): Run {
  const said: ProtestEvent[] = [];
  const game = new Game({ seed, mode: 'sated', cards: false, hooks: { ...NO_HOOKS, protest: (e) => void said.push(e) } });
  game.prepare();
  const step = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      game.hole.vx = game.hole.vz = 0;
      game.update(DT, 0, 0);
    }
  };
  step(1);
  return { game, said, step };
}

/** A run with a protest that has just been called. */
function called(cause?: number): Run {
  const r = run();
  for (let k = 0; k < 20 && !r.game.protests.start(r.game.hole, r.game.range, false, 'sitin'); k++) r.step(1);
  expect(r.game.protests.on).not.toBeNull();
  if (cause !== undefined) r.game.protests.on!.cause = cause;
  return r;
}

const placards = (game: Game): number => game.world.strays.filter((o) => o.arch === ARCH.placard).length;
const standing = (game: Game): number => game.protests.on!.members.filter((m) => m.w.mode === 'busy').length;

/** Puts the hole some metres from the middle of the protest. */
function approach(game: Game, by: number): void {
  const p = game.protests.on!;
  // In front of them, so that nobody has it right at the heels.
  game.hole.x = p.x + Math.sin(p.yaw) * by;
  game.hole.z = p.z + Math.cos(p.yaw) * by;
}

describe('a protest', { timeout: 180_000 }, () => {
  test('the first one comes late, and between two there is a long calm', () => {
    const { game } = run();
    expect(game.protests.next).toBeGreaterThan(SOONEST + FIRST[0] - 2);
    expect(game.protests.next).toBeLessThanOrEqual(SOONEST + FIRST[1]);
    expect(CALM[0]).toBeGreaterThanOrEqual(600);
    expect(CALM[1]).toBeLessThanOrEqual(900);
  });

  test('everybody sets out from a place that nobody sees, and the tent goes up when they are there', () => {
    const { game, said, step } = called();
    const p = game.protests.on!;
    expect(p.members.length).toBeGreaterThanOrEqual(FEWEST);
    for (const m of p.members) expect(game.world.hidden(m.w.obj.x, m.w.obj.z, 0.5, 2)).toBe(true);
    expect(p.things).toHaveLength(0);
    step(45);
    expect(standing(game)).toBeGreaterThanOrEqual(FEWEST - 2);
    expect(p.things.length).toBeGreaterThan(0);
    expect(said).toEqual(['sign']);
    expect(game.protests.start(game.hole, game.range)).toBe(false);
  });

  test('at the end they walk away, and the tent is folded', () => {
    const { game, step } = called();
    step(45);
    const p = game.protests.on!;
    const members = [...p.members];
    const things = p.things.map((t) => ({ o: t.o, serial: t.serial }));
    expect(p.left).toBeLessThanOrEqual(STAY[1]);
    step(p.left + DT);
    expect(p.phase).toBe('leave');
    const next = game.protests.next;
    expect(next).toBeGreaterThanOrEqual(CALM[0]);
    expect(next).toBeLessThanOrEqual(CALM[1]);
    const saved = game.protests.save();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toBe(next);
    for (let t = 0; t < 20 && game.protests.on; t += DT) step(DT);
    expect(game.protests.on).toBeNull();
    // Whoever is still the same person walks about like anybody.
    for (const m of members) if (m.w.n === m.n) expect(m.w.sent).toBe(false);
    // What the world has taken back may be something else by now.
    for (const { o, serial } of things) expect(o.serial !== serial || o.state === State.Gone).toBe(true);
    expect(game.protests.next).toBe(next);
  });

  test('those against the hole point, step back and run, and their placards stay', () => {
    const { game, said, step } = called(0);
    step(45);
    approach(game, 12);
    step(1);
    expect(game.protests.on!.phase).toBe('wary');
    step(8);
    expect(game.protests.on).toBeNull();
    expect(said).toContain('wary');
    expect(placards(game)).toBeGreaterThan(0);
  });

  test('its fans come after it and do not run', () => {
    const { game, said, step } = called(FANS);
    step(45);
    approach(game, 12);
    const p = game.protests.on!;
    const near = (): number => {
      const far = p.members.map((m) => Math.hypot(m.w.obj.x - game.hole.x, m.w.obj.z - game.hole.z));
      return far.sort((a, b) => a - b)[far.length >> 1]!;
    };
    step(1);
    const first = near();
    step(11);
    expect(p.phase).toBe('follow');
    expect(said).toContain('cheer');
    expect(p.members.length).toBeGreaterThanOrEqual(FEWEST - 2);
    expect(near()).toBeLessThan(first - 1);
  });

  test('its fans stay also when it comes up suddenly at the end of their row', () => {
    const { game, step } = called(FANS);
    step(45);
    const p = game.protests.on!;
    const end = p.members[p.members.length - 1]!.w.obj;
    const d = Math.hypot(end.x - p.x, end.z - p.z) || 1;
    game.hole.x = end.x + ((end.x - p.x) / d) * 4;
    game.hole.z = end.z + ((end.z - p.z) / d) * 4;
    step(8);
    expect(game.protests.on).toBe(p);
    expect(p.members.length).toBeGreaterThanOrEqual(FEWEST - 2);
  });

  test('is kept with a run, and its people walk there again', () => {
    const { game, step } = called();
    step(45);
    const p = game.protests.on!;
    const kept = parseFrozen(JSON.parse(JSON.stringify(game.freeze(1))), 1)!;
    expect(kept.protest).toHaveLength(7);
    const again = new Game({ seed: kept.seed, mode: kept.mode, cards: false, from: kept });
    again.prepare();
    const q = again.protests.on!;
    expect([q.cause, q.x, q.z]).toEqual([p.cause, p.x, p.z]);
    expect(again.protests.next).toBe(game.protests.next);
    expect(q.members).toHaveLength(0);
    for (let t = 0; t < 30 && q.members.length === 0; t += DT) again.update(DT, 0, 0);
    expect(q.members.length).toBeGreaterThanOrEqual(FEWEST);
    for (const m of q.members) expect(again.world.hidden(m.w.obj.x, m.w.obj.z, 0.5, 2)).toBe(true);
  });

  test('the same seed gives the same protest', () => {
    const [a, b] = [called().game.protests.on!, called().game.protests.on!];
    expect([b.cause, b.x, b.z, b.members.length]).toEqual([a.cause, a.x, a.z, a.members.length]);
  });
});
