/**
 * What counts or changes while it is shown keeps its size: the panel of Operation Cork, the slips
 * around it and the way on the map button. SHOTS=1 also takes pictures to shots/steady-*.png.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/lang/en';
import { it } from '../src/lang/it';
import { WORLD } from '../src/save';
import { t } from './words';

type Todo = 'move' | 'dodge' | 'bite' | 'pull';
interface Siege { phase: string; t: number; bites: number; need: number; hits: number; limit: number }
interface Ui {
  update(...given: unknown[]): void;
  siege(game: unknown, project: () => boolean): void;
  heading(goal: { x: number; z: number; area: string }, from: { x: number; z: number }, project: () => boolean): void;
  notice(title: string, note: string, kind?: string, urgent?: boolean): void;
  score: { set(text: string): void };
}
interface Win {
  abyss: { mode: string; ui: Ui; advance(seconds: number, dt?: number, draw?: boolean): void; game: { score: number; attention: number; crews: { air: { siege: Siege; todo: Todo } } } };
}

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'small', width: 320, height: 568 },
  { name: 'side', width: 844, height: 390 },
  { name: 'low', width: 568, height: 320 },
  { name: 'desk', width: 1280, height: 800 },
] as const;

async function open(page: Page, lang: 'en' | 'it', settings: Record<string, unknown>, mass = 60): Promise<void> {
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
  await page.goto(`./?debug&nosw&fixed=low&seed=7&mass=${mass}&lang=${lang}`);
}
const play = async (page: Page, label: string): Promise<void> => {
  await page.getByRole('button', { name: label }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
};

for (const lang of ['en', 'it'] as const) {
  for (const text of [1, 2]) {
    test(`the panel of an operation has one size, whatever it says, ${lang}, text ${text}`, async ({ page }) => {
      await open(page, lang, { text, motion: 'reduced' });
      await play(page, String({ en, it }[lang].title.start));
      await page.evaluate(() => {
        const { ui } = (window as never as Win).abyss;
        // From here on only the test writes.
        ui.update = () => undefined;
        document.querySelector<HTMLElement>('.bite-label')!.hidden = true;
        document.querySelector('.notices')!.classList.remove('quiet');
      });
      for (const size of SIZES) {
        await page.setViewportSize(size);
        const seen = await page.evaluate(() => {
          const { ui } = (window as never as Win).abyss;
          const siege = { phase: 'on', t: 75, bites: 0, need: 5, hits: 0, limit: 5 };
          const show = (todo: Todo): void => ui.siege({ tuning: { force: 1 }, crews:{ air: { siege, todo, strain: 0 }, lid: { phase: 'idle' } }, hole: { x: 0, z: 0, r: 1 } }, () => false);
          const at = (q: string): string => {
            const b = document.querySelector(q)!.getBoundingClientRect();
            return [b.x, b.y, b.width, b.height].map((n) => n.toFixed(1)).join(' ');
          };
          show('move');
          ui.notice('First of the news', 'With a second line', 'yellow', true);
          const plan = new Set<string>();
          const slip = new Set<string>();
          const way = new Set<string>();
          const cut: string[] = [];
          for (const score of ['0', '9,999', '888,888', '9,999,999']) {
            ui.score.set(score);
            for (const todo of ['move', 'dodge', 'bite', 'pull'] as const) {
              for (let hits = 0; hits < 5; hits++) {
                Object.assign(siege, { hits, bites: hits, t: 75 - hits * 17 });
                show(todo);
                plan.add(at('.plan:not(.leaving)'));
                slip.add(at('.notice:not(.leaving)'));
                const box = document.querySelector('.plan:not(.leaving)')!;
                if (box.scrollWidth > box.clientWidth + 1) cut.push(`${todo} ${hits}`);
                // Also those that are bitten off already.
                const room = box.getBoundingClientRect();
                const out = [...box.querySelectorAll('.plan-bites i')].filter((i) => {
                  const b = i.getBoundingClientRect();
                  return b.width === 0 || b.left < room.left || b.right > room.right || b.top < room.top || b.bottom > room.bottom;
                });
                if (out.length > 0) cut.push(`${out.length} corks outside, ${todo} ${hits}`);
              }
            }
          }
          for (const far of [20, 90, 480, 990, 1200, 8800]) {
            ui.heading({ x: far, z: 0, area: 'park' }, { x: 0, z: 0 }, () => false);
            way.add(document.querySelector('.course')!.getBoundingClientRect().width.toFixed(1));
          }
          return { plan: [...plan], slip: [...slip], way: [...way], cut };
        });
        // Something that is not shown keeps its size as well.
        expect.soft([...seen.plan, ...seen.slip].filter((b) => b.endsWith(' 0.0')), `${size.name}: not shown`).toEqual([]);
        expect.soft(seen.way, `${size.name}: no way shown`).not.toContain('0.0');
        expect.soft(seen.plan, `${size.name}: the panel`).toHaveLength(1);
        expect.soft(seen.slip, `${size.name}: the slip below it`).toHaveLength(1);
        expect.soft(seen.way, `${size.name}: the way to the destination`).toHaveLength(1);
        expect.soft(seen.cut, `${size.name}: too narrow`).toEqual([]);
        if (process.env['SHOTS']) {
          for (const theme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme: theme });
            await page.screenshot({ path: `shots/steady-${size.name}-${lang}-${text}-${theme}.png` });
          }
        }
      }
    });
  }
}

test('over a whole operation the panel stays where it is and as large as it is', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await open(page, 'en', { motion: 'reduced' }, 900);
  await page.getByText(t('mode.sated')).click();
  await play(page, t('title.start'));
  const seen = await page.evaluate(() => {
    const { abyss } = window as never as Win;
    const { ui, game } = abyss;
    const { siege } = game.crews.air;
    const real = ui.update.bind(ui);
    return new Promise<{ boxes: string[]; todo: string[]; steps: number }>((done) => {
      ui.update = (...given) => {
        ui.update = () => undefined;
        // Only the panel: what the news says above and below it changes by itself.
        ui.notice = () => undefined;
        const boxes = new Set<string>();
        const todo = new Set<string>();
        let steps = 0;
        game.score ||= 100;
        game.attention = 5;
        for (let k = 0; k < 600 && siege.phase !== 'on'; k++) abyss.advance(0.2, 1 / 30, false);
        for (; steps < 600 && siege.phase === 'on' && abyss.mode === 'play'; steps++) {
          // Nobody steers, so one hit more than this would be the end before the time is up.
          siege.hits = Math.min(siege.hits, siege.limit - 2);
          real(...given);
          const b = document.querySelector('.plan:not(.leaving)')!.getBoundingClientRect();
          boxes.add([b.x, b.y, b.width, b.height].map((n) => n.toFixed(1)).join(' '));
          todo.add(document.querySelector('.plan-do')!.textContent);
          abyss.advance(0.25, 1 / 30, false);
        }
        done({ boxes: [...boxes], todo: [...todo], steps });
      };
    });
  });
  // It lasts 75 seconds, and says more than one thing.
  expect(seen.steps).toBeGreaterThan(200);
  expect(seen.todo.length).toBeGreaterThan(1);
  expect(seen.boxes).toHaveLength(1);
  expect(seen.boxes[0]).not.toMatch(/ 0\.0$/);
});
