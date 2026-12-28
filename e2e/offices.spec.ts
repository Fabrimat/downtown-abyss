/**
 * The places of the Department, and how it is closed: the three branch offices, the headquarters by day, at night and
 * falling, the case file and the question at the end. Output goes to shots/offices-*.png. SCENE=foundry,asked picks some
 * of them, SEED=11 another city, WORDS=it the language of the pages.
 */
import { expect, test } from '@playwright/test';
import { speak, t } from '../src/lang';
import { Plan } from '../src/sim/plan/plan';

const SEED = Number(process.env['SEED'] ?? 3);
const LANG = process.env['WORDS'] === 'it' ? 'it' : 'en';
speak(LANG);
const only = process.env['SCENE']?.split(',');

type Place = 'motorpool' | 'heliport' | 'foundry' | 'bureau';

interface Scene {
  name: string;
  place: Place;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Where the hole is: metres along the road and into the place. */
  by: [number, number];
  /** Metres between the camera and the hole. Otherwise as in the game. */
  far?: number;
  /** How many buildings go, and the seconds after each of them at which there is a picture. */
  take?: number;
  at?: number[];
  /** Where the hole goes after that, to eat what stands there, with a picture at each of the moments of `at`. */
  eats?: [number, number];
  /** What is on the screen at the end. */
  page?: 'case' | 'verdict';
}

const WIDE = { width: 1280, height: 800 };
const SMALL = { width: 320, height: 568 };
const SIDE = { width: 640, height: 320 };
const SCENES: Scene[] = [
  { name: 'motorpool', place: 'motorpool', mass: 1200, clock: 30, season: 'summer', size: WIDE, by: [0, 6], far: 85 },
  { name: 'heliport', place: 'heliport', mass: 1200, clock: 30, season: 'spring', size: WIDE, by: [0, 6], far: 85 },
  { name: 'foundry', place: 'foundry', mass: 1200, clock: 30, season: 'autumn', size: WIDE, by: [0, 6], far: 85 },
  { name: 'bureau', place: 'bureau', mass: 1200, clock: 30, season: 'summer', size: WIDE, by: [0, 8], far: 125 },
  { name: 'night', place: 'bureau', mass: 1200, clock: 135, season: 'winter', size: WIDE, by: [0, 8], far: 125 },
  { name: 'forge', place: 'foundry', mass: 1200, clock: 135, season: 'winter', size: WIDE, by: [0, 6], far: 85 },
  { name: 'phone', place: 'bureau', mass: 9000, clock: 30, season: 'summer', size: SMALL, by: [0, 8] },
  { name: 'stand', place: 'bureau', mass: 30000, clock: 30, season: 'summer', size: WIDE, by: [0, 6], take: 1, at: [0.4, 3] },
  { name: 'closed', place: 'bureau', mass: 30000, clock: 30, season: 'summer', size: WIDE, by: [0, 6], take: 4, at: [0.5] },
  { name: 'case', place: 'bureau', mass: 9000, clock: 30, season: 'summer', size: SMALL, by: [0, 6], take: 2, page: 'case' },
  { name: 'asked', place: 'bureau', mass: 9000, clock: 30, season: 'summer', size: SMALL, by: [0, 6], take: 4, page: 'verdict' },
  { name: 'side', place: 'bureau', mass: 9000, clock: 30, season: 'summer', size: SIDE, by: [0, 6], take: 4, page: 'verdict' },
  // As a hole sees it that is just large enough for the tower: in front of the gate, some streets away, and at night.
  { name: 'gate', place: 'bureau', mass: 97000, clock: 30, season: 'summer', size: WIDE, by: [0, -18] },
  { name: 'gate-phone', place: 'bureau', mass: 97000, clock: 30, season: 'summer', size: SMALL, by: [0, -18] },
  { name: 'afar', place: 'bureau', mass: 97000, clock: 30, season: 'summer', size: WIDE, by: [-14, -30], far: 235 },
  // From behind, where the stamp on top comes up over the roofs.
  { name: 'behind', place: 'bureau', mass: 97000, clock: 30, season: 'summer', size: WIDE, by: [0, 82] },
  { name: 'gate-night', place: 'bureau', mass: 97000, clock: 135, season: 'summer', size: WIDE, by: [-14, -30], far: 235 },
  { name: 'eaten-wing', place: 'bureau', mass: 110000, clock: 30, season: 'summer', size: SMALL, by: [0, 6], eats: [21.6, 31.8], at: [0.2, 0.3, 0.3, 0.4, 0.5, 0.8] },
  { name: 'eaten-tower', place: 'bureau', mass: 260000, clock: 30, season: 'summer', size: SMALL, by: [0, 6], eats: [0, 44.1], at: [0.2, 0.3, 0.3, 0.4, 0.5, 0.8] },
];

interface Spot {
  x: number;
  z: number;
  dx: number;
  dz: number;
}
interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    verdict: boolean;
    choice: unknown[] | null;
    choose(m: unknown): void;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number };
    department: { targets(): Iterable<object>; closed: boolean; buildings: number };
    world: { destroy(o: object): void };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

/** The plan knows the places, long before a city stands there. */
function where(place: Place): Spot | null {
  const plan = new Plan(SEED);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const { office } of plan.face(i, j).net.blocks) if (office && (office.branch ?? 'bureau') === place) return { x: office.x, z: office.z, dx: office.dx, dz: office.dz };
  return null;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`offices ${s.name}`, async ({ browser }) => {
    test.setTimeout(170_000);
    const began = Date.now();
    const note = (what: string): void => console.log(s.name, ((Date.now() - began) / 1000).toFixed(1), what);
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) errors.push(m.text());
    });
    const q = where(s.place);
    expect(q, `there is a ${s.place}`).not.toBeNull();
    // Beside it, or the hole would begin its meal before the picture.
    const from = [q!.x - q!.dz * -12, q!.z + q!.dx * -12];
    await page.goto(`./?debug&nosw&fixed=${s.size === WIDE ? 'ultra' : 'high'}&seed=${SEED}&lang=${LANG}&at=${from[0]!.toFixed(0)},${from[1]!.toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    note('page');
    await page.waitForFunction(() => 'abyss' in window);
    note('game');
    await page.getByRole('button', { name: t('title.start') }).click();
    note('started');
    // From here on nothing is drawn that was not asked for.
    await page.evaluate(() => void (window.requestAnimationFrame = (then) => ((window as never as { then: FrameRequestCallback }).then = then, 0)));
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);

    /** Goes on for so many seconds, with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, shot: string | null, by = s.by): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, [a, b], q, draw, parts]) => {
          const first = performance.now();
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 15) {
            Object.assign(game.hole, { x: q.x + q.dx * a - q.dz * b, z: q.z + q.dz * a + q.dx * b, vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.hunger = 90;
            if (game.choice) game.choose(game.choice[0]);
            // Parts only move in pictures.
            abyss.advance(1 / 15, 1 / 30, parts);
            if (!parts) game.lens.follow(game.hole, 1 / 15, innerWidth / innerHeight);
          }
          const then = performance.now();
          abyss.advance(0.04, 1 / 30, draw);
          return `steps ${(then - first).toFixed(0)} ms, picture ${(performance.now() - then).toFixed(0)} ms, closed ${game.department.closed} asked ${game.verdict} attention ${game.attention.toFixed(1)} calls ${abyss.stats()['calls']}`;
        },
        [seconds, s.clock, by, q!, shot !== null, by !== s.by] as const,
      );
      note(`${seconds} s: ${now}`);
      if (!shot) return;
      // The papers around the picture are only written in a real frame.
      await page.evaluate(() => (window as never as { then?: FrameRequestCallback }).then?.(performance.now()));
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/offices-${s.name}-${LANG}-${shot}.png` });
    };
    if (s.far) {
      await go(0.5, null);
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
    }
    await go(1, '0');
    for (let k = 0; k < (s.take ?? 0); k++) {
      const done = await page.evaluate(() => {
        const { game } = (window as never as { abyss: Hook }).abyss;
        for (const o of game.department.targets()) {
          game.world.destroy(o);
          return true;
        }
        return false;
      });
      expect(done, `building ${k + 1} is there`).toBe(true);
      await go(0.4, null);
    }
    for (const [k, t] of (s.at ?? []).entries()) await go(t, `${k + 1}`, s.eats);
    if (s.eats) expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.department.buildings), 'buildings that were eaten').toBeGreaterThan(0);
    if (s.page === 'case') {
      await page.keyboard.press('c');
      await go(0, null);
      await page.waitForTimeout(600);
      await expect(page.locator('.case-losses li')).toHaveCount(1);
      await page.locator('.case-losses').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `shots/offices-${s.name}-${LANG}-page.png` });
    } else if (s.page === 'verdict') {
      await go(14, null);
      const slip = page.locator('.verdict');
      await expect(slip).toBeVisible();
      await page.waitForTimeout(900);
      // Both answers can be reached without looking for them, and nothing leaves the paper.
      for (const b of await slip.locator('button').all()) await expect(b).toBeInViewport({ ratio: 1 });
      expect(await slip.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `shots/offices-${s.name}-${LANG}-page.png` });
      await slip.locator('button').first().click();
      await expect(slip).toHaveCount(0);
      expect(await page.evaluate(() => (window as never as { abyss: Hook }).abyss.game.verdict)).toBe(false);
    }
    await context.close();
    expect(errors).toEqual([]);
  });
}
