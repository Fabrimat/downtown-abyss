/**
 * Lorries at the docks of a harbour: on the way in, in their place, and on the way out. Output goes to
 * shots/lorries-*.png. SCENE=store,pier picks some of them, SEED=3 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 8);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** So many docks: two or three at a store or a terminal, four on a pier. */
  docks: 3 | 4;
  when: 'back' | 'stay' | 'go';
  mass: number;
  size?: { width: number; height: number };
  clock?: number;
}

const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'store', docks: 3, when: 'back', mass: 900, size: WIDE },
  { name: 'phone', docks: 3, when: 'stay', mass: 900 },
  { name: 'leaving', docks: 3, when: 'go', mass: 900, size: WIDE },
  { name: 'pier', docks: 4, when: 'stay', mass: 2500, size: WIDE },
];

interface Yard {
  block: number;
  x: number;
  z: number;
  stands: { kind: string }[];
}
interface Line {
  length: number;
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    attention: number;
    choice: object[] | null;
    choose(o: object): void;
    hole: { x: number; z: number };
    traffic: { visits: { list: { yard: Yard; phase: string; road: { gear: number }; car: { v: number; obj: { x: number; z: number; arch: { key: string } } } }[] } };
    world: { cutter: { drives(l: Line): object[]; yard(d: object): Yard | null; plan: { around(x0: number, z0: number, x1: number, z1: number): object[]; lines(f: object): Line[] } } };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** Some yards with so many docks. */
const find = (page: Page, docks: number): Promise<[number, number][]> =>
  page.evaluate((n) => {
    const { cutter } = (window as never as { abyss: Hook }).abyss.game.world;
    const out: [number, number][] = [];
    for (const f of cutter.plan.around(-1000, -1000, 1000, 1000)) {
      for (const l of cutter.plan.lines(f)) {
        for (const d of cutter.drives(l)) {
          const y = cutter.yard(d);
          if (y?.stands.length === n && y.stands[0]!.kind === 'dock' && !out.some(([x]) => x === y.x)) out.push([y.x, y.z]);
        }
      }
    }
    return out.slice(0, 6);
  }, docks);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`lorries ${s.name}`, async ({ browser }) => {
    test.setTimeout(420_000);
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    // Every yard is a run of its own, and nobody is asked whether to go on with the last one.
    await context.addInitScript(() => localStorage.clear());
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    let seen = -1;
    const yards = await find(page, s.docks);
    expect(yards.length, 'yards with docks').toBeGreaterThan(0);
    for (const [x, z] of yards) {
      // Nobody turns in beside the hole, so it waits further away and only comes for the picture.
      await load(page, `&at=${(x + 30).toFixed(0)},${(z + 30).toFixed(0)}&mass=${s.mass}&season=summer`);
      await page.getByRole('button', { name: t('title.start') }).click();
      seen = await page.evaluate(({ when, clock }) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game } = a;
        if (clock !== undefined) game.time = clock;
        for (let k = 0; k < 2600; k++) {
          a.advance(0.1, 1 / 30, false);
          [game.hunger, game.attention] = [90, 0];
          if (game.choice) game.choose(game.choice[0]!);
          const v = game.traffic.visits.list.find((q) => q.yard.stands[0]!.kind === 'dock' && (when === 'back' ? q.phase === 'in' && q.road.gear < 0 && q.car.v > 0.8 : when === 'go' ? q.phase === 'go' && q.car.v > 1.5 : q.phase === 'stay'));
          if (!v) continue;
          const { obj } = v.car;
          // Between the lorry and the middle of its yard, where no roof is in the way.
          const [dx, dz] = [v.yard.x - obj.x, v.yard.z - obj.z];
          const far = Math.hypot(dx, dz) || 1;
          [game.hole.x, game.hole.z] = [obj.x + (dx / far) * 8, obj.z + (dz / far) * 8];
          a.advance(0.04, 1 / 30, true);
          return k / 10;
        }
        return -1;
      }, { when: s.when, clock: s.clock });
      if (seen >= 0) break;
    }
    expect(seen, 'a lorry came').toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/lorries-${s.name}.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
