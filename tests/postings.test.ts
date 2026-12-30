/** The map knows where the Department is before anybody has been there, and its signs never leave the picture. */
import { describe, expect, test } from 'vitest';
import { t } from '../src/lang';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { FINDS, isFind, isListed } from '../src/sim/plan/finds';
import { BRANCHES } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { boxOf, largest, meet, pinned, type Extent, type Pinned, type Rect } from '../src/ui/margin';
import { brief, postAt, postsOf } from '../src/ui/posts';

const now = (): number => performance.now();
const names = (p: Plan): string[] => p.postings.offices.map((q) => q.branch ?? 'bureau').sort();
const ALL = [...BRANCHES, 'bureau'].sort();

describe('where the Department is', () => {
  test('every city knows all four, and they are the ones that get built', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const plan = new Plan(seed);
      expect(plan.postings.any).toBe(true);
      expect(names(plan)).toEqual([]);
      while (!plan.postings.work(1000, now));
      expect(names(plan), `city ${seed}`).toEqual(ALL);
      const other = new Plan(seed);
      const built = other.posts().flatMap(([i, j]) => other.face(i, j).net.blocks.flatMap((b) => (b.office ? [[b.office.branch, b.office.x, b.office.z]] : [])));
      expect(plan.postings.offices.map((q) => [q.branch, q.x, q.z]).sort()).toEqual(built.sort());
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
    for (let k = 1; k <= 3; k++) while (!plan.prepare(k * 4000, 0, 1700, 1000, now));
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
    expect(brief(home)).toBe(t('map.locked', { n: 3 }));
    expect(first.first).toBe(ARCH.motorhall.need);
    expect(postAt(game, home.x, home.z)?.office).toBe(home.office);
    expect(postAt(game, home.x + 500, home.z)?.office).not.toBe(home.office);

    game.department.thaw({ gone: [first.office.branch!], parts: 0b0111, stand: 0, asked: false });
    const [then] = postsOf(game);
    expect([then.left, then.first, then.last]).toEqual([1, ARCH.hqtower.need, ARCH.hqtower.need]);
    expect(then.locked).toBe(2);
    expect(postsOf(game).some((p) => p.office.branch === first.office.branch)).toBe(false);
    game.department.thaw({ gone: [...BRANCHES], parts: 0b0111, stand: 0, asked: false });
    const open = postsOf(game)[0]!;
    expect(open.path).not.toBe(home.path);
    expect(brief(open)).toContain(t('map.open'));
    expect(brief(open)).toContain('1/4');
    game.department.thaw({ gone: [], parts: 0b1111, stand: 0, asked: true });
    expect(postsOf(game)).toEqual([]);
  });
});

describe('signs at the edge', () => {
  const E: Extent = { side: 30, up: 22, down: 50 };
  const sheet: Rect = [0, 0, 360, 740];
  const slips: Rect[] = [[14, 14, 180, 84], [14, 490, 346, 726]];
  const free: Rect = [6, 90, 354, 480];
  const hole: Rect = [158, 248, 202, 292];
  const within = (p: Pinned, r = free): boolean => p.x >= r[0] + E.side && p.x <= r[2] - E.side && p.y >= r[1] + E.up && p.y <= r[3] - E.down;
  const apart = (a: Pinned, b: Pinned): boolean => !meet(boxOf(a.x, a.y, E), boxOf(b.x, b.y, E));
  const pin = (at: readonly { x: number; y: number }[], room = free): Pinned[] => pinned(at.map((p) => ({ ...p, home: E, edge: E })), sheet, slips, room, hole);

  test('one that can be seen stays on its place, also beside a slip', () => {
    expect(pin([{ x: 180, y: 270 }, { x: 250, y: 30 }])).toEqual([{ x: 180, y: 270, to: null }, { x: 250, y: 30, to: null }]);
  });

  test('one under a slip points to its place from beside it', () => {
    const [p] = pin([{ x: 180, y: 600 }]) as [Pinned];
    expect([p.x, p.y]).toEqual([180, 430]);
    expect(p.to).toBeCloseTo(Math.PI / 2);
  });

  test('on a small phone four find room around the edge, and none on the hole', () => {
    const small: Rect = [6, 124, 314, 306];
    const out = pinned([{ x: 700, y: 60 }, { x: 760, y: 420 }, { x: 740, y: 500 }, { x: -300, y: 180 }].map((p) => ({ ...p, home: E, edge: E })), [0, 0, 320, 568], [], small, [138, 188, 182, 232]);
    for (const p of out) {
      expect(within(p, small), JSON.stringify(out)).toBe(true);
      expect(meet(boxOf(p.x, p.y, E), [138, 188, 182, 232]), JSON.stringify(out)).toBe(false);
    }
    out.forEach((p, k) => out.slice(k + 1).forEach((q) => expect(apart(p, q), JSON.stringify(out)).toBe(true)));
  });

  test('one outside points to its place from the edge', () => {
    const [east, north] = pin([{ x: 2000, y: 270 }, { x: 180, y: -900 }]) as [Pinned, Pinned];
    expect([east.x, east.y, east.to]).toEqual([324, 270, 0]);
    expect([north.x, north.y]).toEqual([180, 112]);
    expect(north.to).toBeCloseTo(-Math.PI / 2);
  });

  test('four in the same direction can all be read', () => {
    for (const at of [{ x: 2000, y: 270 }, { x: -900, y: 260 }, { x: 180, y: -900 }, { x: 170, y: 3000 }, { x: 2000, y: -2000 }]) {
      const out = pin([at, { x: at.x + 10, y: at.y }, { x: at.x, y: at.y + 10 }, { x: at.x + 5, y: at.y + 5 }]);
      for (const p of out) expect(within(p), JSON.stringify(out)).toBe(true);
      out.forEach((p, k) => out.slice(k + 1).forEach((q) => expect(apart(p, q), JSON.stringify(out)).toBe(true)));
      for (const p of out) expect(Math.cos(p.to! - Math.atan2(at.y - p.y, at.x - p.x))).toBeGreaterThan(0.99);
    }
  });

  test('the largest free part is taken', () => {
    expect(largest([[0, 0, 10, 10], [0, 0, 30, 5], [50, 0, 10, 90]])).toEqual([0, 0, 30, 5]);
  });
});

test('the arrows keep one complete group through a border, a course and a fight', () => {
  const g = new Game({ seed: 3 });
  const { postings, macro } = g.plan;
  const follow = (i: number, held = false): void => postings.follow(...macro.anchor(i, 0), held || g.department.attacking);
  while (!postings.work(1000, now));
  const first = postings.offices;
  for (const i of [8.05, 7.99, 8.08]) follow(i);
  follow(16, true);
  g.department.stand = 1;
  follow(16);
  expect(postings.work(0, now)).toBe(true);
  expect(postings.offices).toBe(first);
  g.department.stand = 0;
  follow(9);
  let tick = 0;
  while (!postings.work(1, () => ++tick)) expect(postings.offices).toHaveLength(4);
  expect(tick).toBeGreaterThan(20);
  const east = postings.offices;
  expect(east.every((q) => Math.hypot(q.x, q.z) > 10000)).toBe(true);
  follow(7.95);
  expect(postings.offices).toBe(east);
  g.department.thaw({ gone: ['foundry'], parts: 0, stand: 0, asked: false });
  expect(postsOf(g).map((p) => p.locked)).toEqual([2, 0, 0]);
}, 30000);
