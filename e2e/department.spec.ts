/** Pictures of the helicopter, Operation Cork and the case file, to be looked at by a person. */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Hooks {
  game: {
    attention: number;
    hunger: number;
    time: number;
    hole: { x: number; z: number; r: number };
    choice: unknown[] | null;
    crews: { lid: { phase: string; t: number; big: boolean; x: number; z: number }; heli: { active: boolean }; air: { strain: number; truce: number; siege: { phase: string; bites: number } } };
  };
  mode: string;
  useAutoplayer(): void;
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
/** What the lid or the cork has to be doing. */
interface Moment {
  phase?: string;
  big?: boolean;
  /** Seconds left in the phase, at most. */
  below?: number;
  strain?: number;
  bites?: number;
  siege?: string;
}
declare const window: { abyss: Hooks };

const SCREENS = [
  { name: 'p', width: 390, height: 844, mass: 900, clock: 20 },
  { name: 'l', width: 844, height: 390, mass: 260, clock: 128 },
  { name: 's', width: 320, height: 568, mass: 9000, clock: 60 },
];

for (const s of SCREENS) {
  test(`department ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.goto(`./?debug&nosw&fixed&seed=7&mass=${s.mass}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => {
      window.abyss.useAutoplayer();
      window.abyss.game.time = clock;
    }, s.clock);
    /** Plays on until the Department is where the picture needs it. */
    const until = async (name: string, attention: number, want: Moment): Promise<void> => {
      const found = await page.evaluate(
        ([a, w]) => {
          const { abyss } = window;
          for (let k = 0; k < 4000; k++) {
            const { lid, heli, air } = abyss.game.crews;
            if (air.siege.phase === 'none') abyss.game.attention = a;
            abyss.game.hunger = 90;
            abyss.advance(0.033, 0.033, false);
            if (w.siege) {
              if (air.siege.phase === w.siege) return true;
            } else if (heli.active && lid.phase === w.phase && lid.big === (w.big ?? false) && lid.t < (w.below ?? 99) && air.strain >= (w.strain ?? 0) && air.siege.bites >= (w.bites ?? 0)) return true;
          }
          return false;
        },
        [attention, want] as const,
      );
      expect(found, name).toBe(true);
      await page.screenshot({ path: `shots/dep-${s.name}-${name}.png` });
    };
    await until('1-hanging', 3.5, { phase: 'aim', below: 1.5 });
    await until('2-rest', 3.5, { phase: 'rest', below: 2.75 });
    await until('3-tug', 3.5, { phase: 'tug', strain: 0.35 });
    await until('4-crash', 3.5, { phase: 'crash', below: 0.7 });
    await until('5-warn', 5, { siege: 'warn' });
    await until('6-cork', 5, { phase: 'aim', big: true, below: 1.2 });
    await until('7-cork-rest', 5, { phase: 'rest', big: true, below: 2.7 });
    await until('8-cork-bitten', 5, { phase: 'aim', big: true, bites: 1 });
    await until('9-cork-tug', 5, { phase: 'tug', big: true, strain: 0.5 });
    await page.keyboard.press('c');
    await expect(page.getByRole('heading', { name: t('page.casefile') })).toBeVisible();
    await page.screenshot({ path: `shots/dep-${s.name}-case.png` });
    expect(await page.evaluate(() => window.abyss.mode)).toBe('paused');
    await page.getByRole('button', { name: t('pause.resume') }).tap();
    expect(await page.evaluate(() => window.abyss.mode)).toBe('play');
    expect(errors).toEqual([]);
    await context.close();
  });

  test(`cork at rest ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.goto(`./?debug&nosw&fixed&seed=7&mass=${s.mass}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((clock) => {
      window.abyss.useAutoplayer();
      window.abyss.game.time = clock;
    }, s.clock);
    // The cork at rest, seen by somebody who only just got away.
    await page.evaluate(() => {
      const { abyss } = window;
      for (let k = 0; k < 4000 && !(abyss.game.crews.lid.big && abyss.game.crews.lid.phase === 'fall'); k++) {
        abyss.game.hunger = 90;
        if (abyss.game.crews.air.siege.phase === 'none') abyss.game.attention = 5;
        abyss.advance(0.033, 0.033, false);
      }
      const { lid } = abyss.game.crews;
      lid.x = abyss.game.hole.x - abyss.game.hole.r * 2.6;
      lid.z = abyss.game.hole.z - abyss.game.hole.r * 0.6;
      while (abyss.game.crews.lid.phase === 'fall') abyss.advance(0.033, 0.033, false);
    });
    await page.screenshot({ path: `shots/dep-${s.name}-cork-down.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
