/** The map knows where the Department is before anybody has been there, and its signs never leave the picture. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { FINDS, isFind, isListed } from '../src/sim/plan/finds';
import { BRANCHES } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { largest, pinned, type Extent, type Pinned, type Rect } from '../src/ui/margin';
import { brief, full, postAt, postsOf } from '../src/ui/posts';

const now = (): number => performance.now();
const names = (p: Plan): string[] => p.postings.offices.map((q) => q.branch ?? 'bureau').sort();
const ALL = [...BRANCHES, 'bureau'].sort();

describe('where the Department is', () => {
  test('every city knows all four, and they are the ones that get built', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const plan = new Plan(seed);
      expect(plan.postings.any).toBe(true);
      expect(names(plan)).toEqual([]);
      while (!plan.postings.work(1000, now));
      expect(names(plan), `city ${seed}`).toEqual(ALL);
      const other = new Plan(seed);
      const built = other.posts().flatMap(([i, j]) => other.face(i, j).net.blocks.flatMap((b) => (b.office ? [[b.id, b.office.branch, b.office.x, b.office.z]] : [])));
      expect(plan.postings.offices.map((q) => [q.id, q.branch, q.x, q.z]).sort()).toEqual(built.sort());
    }
  });

  test('they are found a little at a time, in between other work on the plan', () => {
    const plan = new Plan(5);
    let time = 0;
    let turns = 0;
    // Every look at the clock takes a millisecond: one step of the plan each time.
    const slow = (): number => time++;
    while (!plan.postings.work(1, slow)) {
      plan.prepare(0, 0, 500, 1, slow);
      expect(++turns).toBeLessThan(5000);
    }
    expect(turns).toBeGreaterThan(20);
    expect(names(plan)).toEqual(ALL);
  });

  test('they stay known when their part of the city is forgotten', () => {
    const plan = new Plan(3);
    while (!plan.postings.work(1000, now));
    for (let k = 1; k <= 6; k++) while (!plan.prepare(k * 4000, 0, 1700, 1000, now));
    expect(plan.posts().some(([i, j]) => !plan.planned(i, j))).toBe(true);
    expect(names(plan)).toEqual(ALL);
    expect(plan.postings.work(0, now)).toBe(true);
  });

  test('it hides from nobody, unlike the other rare places', () => {
    expect(FINDS.filter(isListed)).toEqual(['branch', 'bureau']);
    expect(isFind('dam') && !isListed('dam')).toBe(true);
  });
});

describe('what their signs say', () => {
  test('the size, what is left, and whether they are closed', () => {
    const game = new Game({ seed: 3 });
    while (!game.plan.postings.work(1000, now));
    const posts = postsOf(game);
    expect(posts).toHaveLength(4);
    const [home, first] = [posts[0]!, posts[1]!];
    expect(home.office.branch).toBeNull();
    expect([home.left, home.all]).toEqual([4, 4]);
    expect(home.first).toBe(ARCH.hqarchive.need);
    expect(home.last).toBe(ARCH.hqtower.need);
    expect(brief(home)).toContain('4/4');
    expect(first.first).toBe(ARCH.motorhall.need);
    expect(postAt(game, home.x, home.z)?.office).toBe(home.office);
    expect(postAt(game, home.x + 500, home.z)?.office).not.toBe(home.office);

    game.department.thaw({ gone: [first.office.branch!], parts: 0b0111, stand: 0, asked: false });
    const [then, gone] = postsOf(game) as [(typeof posts)[number], (typeof posts)[number]];
    expect([then.left, then.first, then.last]).toEqual([1, ARCH.hqtower.need, ARCH.hqtower.need]);
    expect(gone.left).toBe(0);
    expect(brief(gone)).toBe(full(gone));
    game.department.thaw({ gone: [], parts: 0b1111, stand: 0, asked: true });
    expect(postsOf(game)[0]!.left).toBe(0);
  });
});

describe('signs at the edge', () => {
  const E: Extent = { side: 30, up: 22, down: 50 };
  const free: Rect = [6, 90, 354, 480];
  const within = (p: Pinned): boolean => p.x >= free[0] + E.side && p.x <= free[2] - E.side && p.y >= free[1] + E.up && p.y <= free[3] - E.down;
  const apart = (a: Pinned, b: Pinned): boolean => Math.abs(a.x - b.x) >= E.side * 2 || Math.abs(a.y - b.y) >= E.up + E.down;

  test('one in the picture stays on its place', () => {
    expect(pinned([{ x: 180, y: 270 }], [E], free)).toEqual([{ x: 180, y: 270, to: null }]);
  });

  test('one outside points to its place from the edge', () => {
    const [east, north] = pinned([{ x: 2000, y: 270 }, { x: 180, y: -900 }], [E, E], free) as [Pinned, Pinned];
    expect([east.x, east.y, east.to]).toEqual([324, 270, 0]);
    expect([north.x, north.y]).toEqual([180, 112]);
    expect(north.to).toBeCloseTo(-Math.PI / 2);
  });

  test('four in the same direction can all be read', () => {
    for (const at of [{ x: 2000, y: 270 }, { x: -900, y: 260 }, { x: 180, y: -900 }, { x: 170, y: 3000 }, { x: 2000, y: -2000 }]) {
      const out = pinned([at, { x: at.x + 10, y: at.y }, { x: at.x, y: at.y + 10 }, { x: at.x + 5, y: at.y + 5 }], [E, E, E, E], free);
      for (const p of out) expect(within(p), JSON.stringify(out)).toBe(true);
      out.forEach((p, k) => out.slice(k + 1).forEach((q) => expect(apart(p, q), JSON.stringify(out)).toBe(true)));
      for (const p of out) expect(Math.cos(p.to! - Math.atan2(at.y - p.y, at.x - p.x))).toBeGreaterThan(0.99);
    }
  });

  test('the largest free part is taken', () => {
    expect(largest([[0, 0, 10, 10], [0, 0, 30, 5], [50, 0, 10, 90]])).toEqual([0, 0, 30, 5]);
  });
});
