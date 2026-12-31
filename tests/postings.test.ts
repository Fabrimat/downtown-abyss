import { INTERIORS } from '../src/sim/inside/layout';
/** The map knows where the Department is before anybody has been there, and its signs never leave the picture. */
import { describe, expect, test } from 'vitest';
import { t } from '../src/lang';
import { ARCH } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { FINDS, isFind, isListed } from '../src/sim/plan/finds';
import { BRANCHES } from '../src/sim/plan/offices';
import { Plan } from '../src/sim/plan/plan';
import { SIGN, TIP, around, footprint, meet, pinned, type Pinned, type Rect } from '../src/ui/margin';
import { brief, postAt, full, postsOf } from '../src/ui/posts';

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
  test('a foundry that has been entered says how far it has come', () => {
    const game = new Game({ seed: 3 });
    while (!game.plan.postings.work(1000, now));
    const find = () => postsOf(game).find((p) => p.office.branch === 'foundry')!;
    const id = find().office.id!;
    expect(brief(find())).not.toContain('%');
    game.insides.thaw([{ at: id, v: INTERIORS.corkworks!.layout, gone: 'ffffffff', weak: false }]);
    expect(brief(find())).toBe(t('map.post_share', { n: Math.floor(game.insides.share(id) * 100) }));
    expect(game.insides.share(id)).toBeGreaterThan(0);
    expect(full(find())).toContain(brief(find()));
    game.insides.thaw([{ at: id, v: INTERIORS.corkworks!.layout, gone: '', weak: true }]);
    expect(brief(find())).toBe(t('map.post_weak'));
    game.department.thaw({ gone: ['foundry'], parts: 0, stand: 0, asked: false });
    expect(postsOf(game).filter((p) => p.office.branch === 'foundry').map(brief)).not.toContain(t('map.post_weak'));
  });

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
    // Where it stood it stays, crossed out.
    expect(postsOf(game).find((p) => p.office.branch === first.office.branch)?.left).toBe(0);
    game.department.thaw({ gone: [...BRANCHES], parts: 0b0111, stand: 0, asked: false });
    const open = postsOf(game)[0]!;
    expect(open.path).not.toBe(home.path);
    expect(brief(open)).toContain(t('map.open'));
    expect(brief(open)).toContain('1/4');
    game.department.thaw({ gone: [], parts: 0b1111, stand: 0, asked: true });
    expect(postsOf(game)).toEqual([]);
  });
});

describe('signs of offices on the map', () => {
  const text = { wide: 60, high: 40 };
  const line = { wide: 60, high: 22 };
  /** Screens with the slips where they are there: the title, the button that closes, the card and the buttons. */
  const SCREENS: Record<string, { sheet: Rect; slips: Rect[] }> = {
    phone: { sheet: [0, 0, 360, 740], slips: [[14, 14, 200, 104], [292, 14, 346, 68], [14, 560, 346, 726], [292, 314, 346, 548]] },
    small: { sheet: [0, 0, 320, 568], slips: [[14, 12, 216, 117], [250, 12, 306, 66], [14, 382, 306, 554], [56, 312, 306, 368]] },
    side: { sheet: [0, 0, 740, 360], slips: [[14, 12, 200, 100], [672, 12, 726, 66], [14, 190, 302, 346], [672, 112, 726, 346]] },
    pc: { sheet: [0, 0, 1280, 800], slips: [[20, 20, 220, 116], [1206, 20, 1260, 74], [20, 610, 404, 780], [1206, 360, 1260, 598]] },
  };
  const middle = ([, , w, h]: Rect): [number, number] => [w / 2, h * (h > w ? 0.37 : 0.5)];
  const pin = ({ sheet, slips }: { sheet: Rect; slips: Rect[] }, at: readonly { x: number; y: number }[]): Pinned[] => pinned(at.map((p) => ({ ...p, home: text, edge: [text, line] })), sheet, slips, middle(sheet), around(...middle(sheet), 22));
  const boxes = (p: Pinned): Rect[] => [...footprint(p), ...(p.text ? [p.text] : [])];
  const rim = (p: Pinned, [x0, y0, x1, y1]: Rect): number => Math.min(p.x - x0, p.y - y0, x1 - p.x, y1 - p.y);

  test.each(Object.entries(SCREENS))('one that can be seen stands exactly on its place, and any other one at the very edge, %s', (_, screen) => {
    const { sheet, slips } = screen;
    const [, , w, h] = sheet;
    for (let x = -w; x <= 2 * w; x += w / 9.7) {
      for (let y = -h; y <= 2 * h; y += h / 9.7) {
        const [p] = pin(screen, [{ x, y }]) as [Pinned];
        const at = JSON.stringify([x, y, p]);
        const under = slips.some((r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
        if (x >= 0 && x <= w && y >= 0 && y <= h && !under) {
          expect([p.x, p.y, p.to], at).toEqual([x, y, null]);
          continue;
        }
        expect(rim(p, sheet), at).toBeCloseTo(TIP);
        expect(p.to, at).toBeCloseTo(Math.atan2(y - p.y, x - p.x));
        for (const r of boxes(p)) for (const q of slips) expect(meet(r, q), at).toBe(false);
      }
    }
  });

  test('one just below a large screen stands at its lower edge, and not in the middle', () => {
    const [p] = pin(SCREENS['pc']!, [{ x: 700, y: 830 }]) as [Pinned];
    expect(p.y).toBe(800 - TIP);
    expect(Math.abs(p.x - 700)).toBeLessThan(10);
    // The arrow points down, so the text is not there.
    expect(p.text![3]).toBeLessThanOrEqual(p.y - SIGN);
  });

  test('nothing jumps when a place leaves the sheet', () => {
    const { pc } = SCREENS as { pc: { sheet: Rect; slips: Rect[] } };
    const [here] = pin(pc, [{ x: 1280, y: 300 }]) as [Pinned];
    const [gone] = pin(pc, [{ x: 1281, y: 300 }]) as [Pinned];
    expect(here.to).toBeNull();
    expect(Math.hypot(here.x - gone.x, here.y - gone.y)).toBeLessThan(TIP + 6);
  });

  test.each(Object.entries(SCREENS))('four in the same direction can all be read, %s', (_, screen) => {
    const [, , w, h] = screen.sheet;
    for (const [x, y] of [[w * 3, h / 2], [-w * 3, h / 3], [w / 2, -h * 3], [w / 2, h * 4], [w * 3, -h * 3]] as const) {
      const out = pin(screen, [{ x, y }, { x: x + 10, y }, { x, y: y + 10 }, { x: x + 5, y: y + 5 }]);
      out.forEach((p, k) => {
        const at = JSON.stringify([x, y, out]);
        expect(rim(p, screen.sheet), at).toBeCloseTo(TIP);
        for (const r of boxes(p)) {
          for (const q of [...screen.slips, ...out.slice(k + 1).flatMap(boxes)]) expect(meet(r, q), at).toBe(false);
        }
      });
    }
  });

  test('with large letters on a small phone they say less, and lie on nothing', () => {
    const { sheet } = SCREENS['small']!;
    const at = [{ x: 700, y: 60 }, { x: 760, y: 420 }, { x: 740, y: 500 }, { x: -300, y: 180 }];
    const said = new Set<number>();
    for (let grown = 0; grown <= 80; grown += 5) {
      // The card grows with its text, and pushes the buttons up.
      const slips: Rect[] = [[14, 12, 240, 117 + grown / 4], [250, 12, 306, 66], [14, 382 - grown, 306, 554], [56, 312 - grown, 306, 368 - grown]];
      const [wide, high] = [60 + grown / 2, 40 + grown / 4];
      const out = pinned(at.map((p) => ({ ...p, home: { wide, high }, edge: [{ wide, high }, { wide, high: high / 2 }] })), sheet, slips, middle(sheet), around(...middle(sheet), 22));
      out.forEach((p, k) => {
        const what = JSON.stringify([grown, out]);
        said.add(p.short);
        expect(rim(p, sheet), what).toBeCloseTo(TIP);
        for (const r of boxes(p)) for (const q of [...slips, ...out.slice(k + 1).flatMap(boxes)]) expect(meet(r, q), what).toBe(false);
      });
    }
    expect(said.size).toBeGreaterThan(1);
  });

  test('where not even the signs have room at the edge, they stand beside each other', () => {
    // A long card in Italian: only a corner on the right is left.
    const slips: Rect[] = [[14, 12, 228, 133], [246, 12, 306, 72], [32, 154, 306, 214], [14, 231, 306, 554]];
    const out = pinned([{ x: 700, y: 60 }, { x: 760, y: 420 }, { x: 740, y: 500 }, { x: -300, y: 180 }].map((p) => ({ ...p, home: text, edge: [text, line] })), [0, 0, 320, 568], slips, [160, 210], around(160, 210, 22));
    out.forEach((p, k) => {
      expect(p.text).toBeNull();
      for (const r of boxes(p)) for (const q of [...slips, ...out.slice(k + 1).flatMap(boxes)]) expect(meet(r, q), JSON.stringify(out)).toBe(false);
    });
  });

  test('the text of one gives way, and never the sign', () => {
    const [a, b] = pin(SCREENS['pc']!, [{ x: 600, y: 200 }, { x: 610, y: 235 }]) as [Pinned, Pinned];
    expect([a.x, a.y, b.x, b.y]).toEqual([600, 200, 610, 235]);
    expect(meet(a.text!, around(610, 235, SIGN))).toBe(false);
    expect(meet(a.text!, b.text!)).toBe(false);
    // Right beside a slip as well.
    const [c] = pin(SCREENS['pc']!, [{ x: 200, y: 600 }]) as [Pinned];
    expect([c.x, c.y]).toEqual([200, 600]);
    expect(meet(c.text!, [20, 610, 404, 780])).toBe(false);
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
