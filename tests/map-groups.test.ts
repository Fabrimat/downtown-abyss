/** The map marks the nearest group of offices, all of it, and each kind only while there is something to do about it. */
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { BRANCHES, PARTS, type Branch, type Office } from '../src/sim/plan/offices';
import { RealPlan } from '../src/sim/plan/real';
import { siteOf } from '../src/sim/plan/site';
import { listed, postsOf } from '../src/ui/posts';
import { messina, parts } from './cities';

const now = (): number => performance.now();
const SEED = 3;

/** A run with the offices around the start known, and a way to go elsewhere with the hole. */
function run() {
  const game = new Game({ seed: SEED });
  const { postings, macro } = game.plan;
  const settle = (): void => {
    while (!postings.work(1000, now));
  };
  const go = (i: number, j: number): void => {
    postings.follow(...macro.anchor(i, j));
    settle();
  };
  settle();
  return { game, go, settle };
}

/** The hole has taken a branch of the group that is shown, as the Department notes it down. */
function fall(game: Game, branch: Branch): void {
  const office = game.plan.postings.offices.find((q) => q.branch === branch) as Office;
  const { gone, parts: hq, sites = [] } = game.department.freeze();
  const slots = BRANCHES.map((b, k) => (b === branch ? office.id : (sites[k] ?? 0)));
  game.department.thaw({ gone: [...gone, branch], parts: hq, stand: 0, asked: false, sites: slots });
}

const marks = (game: Game) => postsOf(game).map((p) => ({ kind: p.office.branch ?? 'bureau', far: Math.hypot(p.x, p.z) > 8000, shut: p.left === 0, locked: p.locked }));
const kinds = (game: Game) => marks(game).map((m) => m.kind).sort();
const ALL = [...BRANCHES, 'bureau'].sort();

describe('the marks of the nearest group', () => {
  test('are all of one group, and change together while the hole moves on', () => {
    const { game, go } = run();
    expect(kinds(game)).toEqual(ALL);
    expect(marks(game).every((m) => !m.far)).toBe(true);
    const home = listed(postsOf(game));
    go(16, 0);
    expect(kinds(game)).toEqual(ALL);
    expect(marks(game).every((m) => m.far)).toBe(true);
    expect(marks(game)[0]).toMatchObject({ kind: 'bureau', locked: 3 });
    // As many signs as before, and the legend still has to be written anew.
    expect(listed(postsOf(game))).not.toBe(home);
  });

  test('do not flicker at the border between two groups', () => {
    const { game, settle } = run();
    const { postings, macro } = game.plan;
    const [ax, az] = macro.anchor(0, 0);
    const [bx, bz] = macro.anchor(16, 0);
    const towards = (metres: number): void => {
      const d = Math.hypot(bx - ax, bz - az);
      const s = (d / 2 + metres) / d;
      postings.follow(ax + (bx - ax) * s, az + (bz - az) * s);
      settle();
    };
    const home = listed(postsOf(game));
    for (const m of [-60, 60, -60, 100, 0]) {
      towards(m);
      expect(listed(postsOf(game)), `${m} m past the middle`).toBe(home);
    }
    towards(200);
    const east = listed(postsOf(game));
    expect(east).not.toBe(home);
    for (const m of [60, -60, 60, -100]) {
      towards(m);
      expect(listed(postsOf(game)), `${m} m past the middle`).toBe(east);
    }
  });

  test('leave a crossed-out mark only in the group where the office fell', () => {
    const { game, go } = run();
    fall(game, 'foundry');
    expect(marks(game).filter((m) => m.shut).map((m) => m.kind)).toEqual(['foundry']);
    expect(kinds(game)).toEqual(ALL);
    go(16, 0);
    expect(kinds(game)).toEqual(['bureau', 'heliport', 'motorpool']);
    expect(marks(game)[0]!.locked).toBe(2);
    fall(game, 'heliport');
    expect(marks(game).filter((m) => m.shut).map((m) => m.kind)).toEqual(['heliport']);
    go(0, 0);
    // Home again: what fell elsewhere is not marked here any more.
    expect(kinds(game)).toEqual(['bureau', 'foundry', 'motorpool']);
    expect(marks(game).filter((m) => m.shut).map((m) => m.kind)).toEqual(['foundry']);
  });

  test('writes the legend anew when the progress changes, though as many signs are left', () => {
    const { game } = run();
    const before = listed(postsOf(game));
    fall(game, 'foundry');
    expect(postsOf(game)).toHaveLength(4);
    expect(listed(postsOf(game))).not.toBe(before);
  });

  test('keep the lock open in every group once the three kinds are done', () => {
    const { game, go } = run();
    for (const b of BRANCHES) fall(game, b);
    go(16, 0);
    expect(marks(game)).toEqual([{ kind: 'bureau', far: true, shut: false, locked: 0 }]);
  });

  test('are gone after the finale, in every group', () => {
    const { game, go } = run();
    for (const b of BRANCHES) fall(game, b);
    game.department.thaw({ gone: [...BRANCHES], parts: (1 << PARTS.bureau.length) - 1, stand: 0, asked: true });
    expect(postsOf(game)).toEqual([]);
    go(16, 0);
    expect(postsOf(game)).toEqual([]);
  });

  test('stay those of the one group of a real city, wherever the hole goes', () => {
    const plan = new RealPlan(messina, SEED, false, parts());
    while (!plan.postings.work(1000, now));
    const before = plan.postings.offices.map((q) => [q.branch, q.x, q.z]);
    expect(before).toHaveLength(4);
    plan.postings.follow(...plan.macro.anchor(16, 0));
    plan.postings.work(1000, now);
    expect(plan.postings.offices.map((q) => [q.branch, q.x, q.z])).toEqual(before);
    expect(siteOf(plan.postings.offices[0]!, 0, 0)).toHaveLength(2);
  });
});
