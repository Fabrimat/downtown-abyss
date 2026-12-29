/**
 * Slips of the play view leave to the side, and the others move up. Everything is looked at in one
 * moment, with the animations stopped halfway, so it does not depend on how fast the machine draws.
 * SHOTS=1 also takes pictures of that moment to shots/passing-*.png.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { PERMITS } from '../src/permits';
import { WORLD } from '../src/save';
import { t } from './words';

interface Box { x: number; y: number; w: number; h: number }
interface Ui {
  notice(title: string, note: string, kind?: string, urgent?: boolean): void;
  hush(): void;
  guide(note: { at: string; text: string; how: string } | null): void;
  grant(news: { permit: string; step: number }[]): void;
  update(...given: unknown[]): void;
  turnGrant(): void;
  turnSlip(): void;
  grantAge: number;
  live: HTMLElement;
}
type Win = { abyss: { mode: string; ui: Ui }; look: Record<string, (...given: never[]) => unknown>; said: string[] };

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'small', width: 320, height: 568 },
  { name: 'side', width: 844, height: 390 },
  { name: 'desk', width: 1280, height: 800 },
] as const;

/** A run in which nothing says anything by itself, with a slip of news and one of new stamps on the screen. */
async function open(browser: Browser, size: { width: number; height: number }, settings: Record<string, unknown>): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.width < 1000, isMobile: size.width < 1000 });
  const page = await context.newPage();
  await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
  await page.goto('./?debug&nosw&fixed=low&seed=7&mass=60&lang=en');
  await page.getByRole('button', { name: t('title.start') }).click();
  await expect.poll(() => page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
  await page.evaluate((permits) => {
    const w = window as never as Win;
    const { ui } = w.abyss;
    // Tests name a permit, the game wants all of it.
    const grant = ui.grant.bind(ui);
    ui.grant = (news) => grant(news.map((n) => ({ ...n, permit: permits.find((p) => p.id === n.permit) as never })));
    // From here on only the test turns the slips.
    ui.update = () => undefined;
    document.querySelector('.notices')!.classList.remove('quiet');
    document.querySelector<HTMLElement>('.bite-label')!.hidden = true;
    const box = (q: string): Box | null => {
      const e = document.querySelector(q);
      if (!e || e.getClientRects().length === 0) return null;
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const moving = (): Animation[] => document.querySelector('.side')!.getAnimations({ subtree: true });
    w.look = {
      all: () => ({
        gone: [...document.querySelectorAll<HTMLElement>('.leaving')].map((e) => {
          const b = e.getBoundingClientRect();
          return {
            text: e.textContent,
            box: { x: b.x, y: b.y, w: b.width, h: b.height },
            dead: e.inert && e.getAttribute('aria-hidden') === 'true' && getComputedStyle(e).pointerEvents === 'none',
            opacity: Number(getComputedStyle(e).opacity),
            translate: getComputedStyle(e).translate,
          };
        }),
        notice: box('.notice:not(.leaving)'),
        grant: box('.grant:not(.leaving)'),
        said: ui.live.textContent,
        moves: [...new Set(moving().flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k))))].filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)),
      }),
      // What has left is taken away with one of the next pictures.
      rest: async () => {
        moving().forEach((a) => a.finish());
        for (let k = 0; k < 20 && document.querySelector('.leaving'); k++) await new Promise((go) => requestAnimationFrame(go));
      },
      stop: ((ms: number) =>
        moving().forEach((a) => {
          a.pause();
          a.currentTime = ms;
        })) as never,
      start: () => {
        ui.notice('First of the news', 'With a second line', 'yellow', true);
        ui.grant([{ permit: 'people', step: 1 }]);
        ui.grantAge = 99;
        ui.turnGrant();
      },
    };
    w.look['start']!();
  }, PERMITS.map(({ id, steps }) => ({ id, steps })));
  await page.evaluate(() => (window as never as Win).look['rest']!());
  return { page, close: () => context.close() };
}
interface State {
  gone: { text: string; box: Box; dead: boolean; opacity: number; translate: string }[];
  notice: Box | null;
  grant: Box | null;
  said: string;
  moves: string[];
}
const look = (page: Page): Promise<State> => page.evaluate(() => (window as never as Win).look['all']!() as never);
/** Does something and looks at it before the next picture, and again after `ms`. */
const act = (page: Page, what: string, ms: number): Promise<[State, State]> =>
  page.evaluate(
    ([code, at]) => {
      const w = window as never as Win;
      (new Function('ui', code as string) as (ui: Ui) => void)(w.abyss.ui);
      w.look['stop']!(0 as never);
      const first = w.look['all']!();
      w.look['stop']!(at as never);
      return [first, w.look['all']!()] as never;
    },
    [what, ms] as const,
  );
const near = (a: Box, b: Box, what: string): void => {
  for (const k of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(a[k] - b[k]), `${what}: ${k} ${a[k]} and ${b[k]}`).toBeLessThan(1.5);
};

for (const size of SIZES) {
  for (const theme of ['light', 'dark'] as const) {
    test(`slips leave to the side and the others move up, ${size.name}, ${theme}`, async ({ browser }) => {
      const { page, close } = await open(browser, size, { theme });
      const was = await look(page);
      expect(was.gone).toEqual([]);
      const column = was.grant!.y > was.notice!.y + was.notice!.h - 2 && was.grant!.x < was.notice!.x + 20;

      // One leaves: at first nothing on the screen has changed, then it fades and slides, and the other is on its way.
      const [first, half] = await act(page, 'ui.hush()', 120);
      expect(first.gone).toHaveLength(1);
      expect(first.gone[0]!.dead).toBe(true);
      near(first.gone[0]!.box, was.notice!, 'the one that leaves');
      near(first.grant!, was.grant!, 'the one that stays');
      expect(first.gone[0]!.opacity).toBe(1);
      expect(half.gone[0]!.opacity).toBeLessThan(0.9);
      expect(half.gone[0]!.box.x).toBeLessThan(was.notice!.x - 2);
      expect(half.moves.filter((k) => !['translate', 'opacity', 'transform'].includes(k))).toEqual([]);
      if (process.env['SHOTS']) await page.screenshot({ path: `shots/passing-${size.name}-${theme}-one.png` });
      await page.evaluate(() => (window as never as Win).look['rest']!());
      const then = await look(page);
      expect(then.gone).toEqual([]);
      expect(then.notice).toBeNull();
      if (size.name !== 'side') {
        expect(column, 'one below the other').toBe(true);
        expect(then.grant!.y).toBeLessThan(was.grant!.y - 10);
        expect(half.grant!.y).toBeGreaterThan(then.grant!.y);
        expect(half.grant!.y).toBeLessThan(was.grant!.y);
      }

      // News that replaces news, and stamps that replace stamps, at the same time.
      await page.evaluate(() => (window as never as Win).look['start']!());
      await page.evaluate(() => (window as never as Win).look['rest']!());
      const [both, later] = await act(
        page,
        `ui.notice('Second of the news', 'It cannot wait', 'pink', true);
         ui.grant([['people', 2], ['vehicles', 1], ['size', 2], ['days', 1], ['hours', 1], ['score', 1], ['meal', 1]].map(([permit, step]) => ({ permit, step })));
         ui.grantAge = 99;
         ui.turnGrant();`,
        120,
      );
      expect(both.gone.map((g) => g.text!.includes('First of the news'))).toEqual([true, false]);
      expect(both.gone.every((g) => g.dead)).toBe(true);
      expect(both.notice).not.toBeNull();
      expect(both.grant).not.toBeNull();
      expect(later.gone).toHaveLength(2);
      if (process.env['SHOTS']) await page.screenshot({ path: `shots/passing-${size.name}-${theme}-both.png` });
      // While those leave, the next one replaces the new ones too.
      const [more] = await act(page, `ui.notice('Third of the news', 'At once', 'plain', true)`, 60);
      expect(more.gone).toHaveLength(3);
      expect(more.said).toContain('Third of the news');

      // Pause meanwhile: nothing of it is left behind.
      await page.getByRole('button', { name: t('hud.pause') }).click();
      await expect(page.getByRole('button', { name: t('pause.resume') })).toBeVisible();
      // They were only stopped for the pictures. From here on they run by their own clock.
      await page.evaluate(() => document.querySelector('.side')!.getAnimations({ subtree: true }).forEach((a) => a.play()));
      await expect(page.locator('.leaving')).toHaveCount(0);
      await close();
    });
  }
}

test('with less movement a slip only fades, and the others stand still', async ({ browser }) => {
  const { page, close } = await open(browser, SIZES[0], { motion: 'reduced' });
  const was = await look(page);
  const [first, half] = await act(page, `ui.notice('Second of the news', 'It cannot wait', 'pink', true)`, 60);
  expect(first.gone).toHaveLength(1);
  near(first.gone[0]!.box, was.notice!, 'the one that leaves');
  near(half.gone[0]!.box, was.notice!, 'the one that leaves, later');
  expect(half.gone[0]!.opacity).toBeLessThan(0.9);
  expect(half.moves).toEqual(['opacity']);
  await page.evaluate(() => (window as never as Win).look['rest']!());
  expect((await look(page)).gone).toEqual([]);
  await close();
});

test('the panel of an operation leaves as it was, and the next run does not see the end of the last one', async ({ browser }) => {
  const { page, close } = await open(browser, SIZES[0], {});
  const seen = await page.evaluate(() => {
    const ui = (window as never as Win).abyss.ui as never as { passing: { leave(e: Element): void; clear(): void }; shown: Record<string, string>; planTodo: Element; planHits: Element; showHud(on: boolean): void };
    const hud = document.querySelector('.hud')!;
    const plan = document.querySelector('.plan')!;
    const alarm = document.querySelector('.alarm')!;
    hud.classList.add('besieged', 'decisive');
    ui.planHits.textContent = 'Two of three corks';
    ui.planTodo.textContent = 'Keep moving';
    const height = plan.getBoundingClientRect().height;
    ui.passing.leave(plan);
    hud.classList.remove('besieged', 'decisive');
    const copy = document.querySelector('.plan.leaving')!.getBoundingClientRect().height;
    // A run ends in the middle of an operation, and with the alarm on.
    hud.classList.add('besieged', 'decisive');
    ui.shown['plan'] = 'decisive';
    alarm.classList.add('on');
    ui.showHud(false);
    ui.showHud(true);
    // The game turns the slips again.
    delete (ui as { update?: unknown }).update;
    return { height, copy };
  });
  expect(seen.height).toBeGreaterThan(40);
  expect(Math.abs(seen.copy - seen.height)).toBeLessThan(1.5);
  const left = await page.evaluate(async () => {
    const all: string[] = [];
    for (let k = 0; k < 4; k++) {
      await new Promise((go) => requestAnimationFrame(go));
      document.querySelectorAll('.alarm.on, .alarm.leaving, .plan.leaving, .besieged').forEach((e) => all.push(e.className));
    }
    return all;
  });
  expect(left).toEqual([]);
  await close();
});

test('nothing is read out twice, and a slip that leaves by itself is gone in the end', async ({ browser }) => {
  const { page, close } = await open(browser, SIZES[0], {});
  const said = await page.evaluate(async () => {
    const w = window as never as Win;
    const heard: string[] = [];
    const watch = new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => heard.push(n.textContent ?? ''))));
    watch.observe(w.abyss.ui.live, { childList: true });
    w.abyss.ui.notice('Second of the news', 'It cannot wait', 'pink', true);
    w.abyss.ui.hush();
    // A copy stands outside of what is read out.
    const copies = [...document.querySelectorAll('.leaving')];
    if (copies.length === 0) heard.push('nothing leaves');
    if (copies.some((e) => e.closest('[aria-live]'))) heard.push('a copy');
    await new Promise((go) => setTimeout(go, 100));
    return heard;
  });
  expect(said).toHaveLength(1);
  // By its own clock.
  await expect(page.locator('.leaving')).toHaveCount(0);
  await expect(page.locator('.notice')).toHaveCount(0);
  await close();
});

test('a slip goes also when the browser never plays its animation', async ({ browser }) => {
  const { page, close } = await open(browser, SIZES[0], {});
  const seen = await page.evaluate(() => {
    const { ui } = (window as never as Win).abyss;
    // Without a clock an animation begins and never ends, and nobody is told anything.
    Element.prototype.animate = function (this: Element, frames, how) {
      const a = new Animation(new KeyframeEffect(this, frames, how), null);
      a.play();
      return a;
    };
    ui.hush();
    return { copies: document.querySelectorAll('.leaving').length, translate: getComputedStyle(document.querySelector('.grant')!).translate };
  });
  expect(seen.copies).toBe(1);
  expect(seen.translate).not.toBe('none');
  await expect(page.locator('.leaving')).toHaveCount(0);
  // The one below has moved up and stands still.
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.grant')!).translate)).toBe('none');
  await close();
});

test('from step to step of the tutorial a copy leaves, and the way out is the same button all the time', async ({ browser }) => {
  const { page, close } = await open(browser, SIZES[0], {});
  const seen = await page.evaluate(() => {
    const { ui } = (window as never as Win).abyss;
    const slip = document.querySelector<HTMLElement>('.notices > .guide')!;
    const copies = (): string[] => [...document.querySelectorAll('.guide.leaving')].map((e) => e.textContent!);
    ui.guide({ at: 'hole', text: 'First step', how: 'look' });
    slip.hidden = false;
    const button = slip.querySelector('.guide-skip');
    ui.guide({ at: 'hole', text: 'Second step', how: 'look' });
    const next = { same: slip.querySelector('.guide-skip') === button, there: !slip.hidden, text: slip.textContent, copies: copies() };
    ui.guide(null);
    return { next, end: { hidden: slip.hidden, copies: copies() } };
  });
  expect(seen.next.same).toBe(true);
  expect(seen.next.there).toBe(true);
  expect(seen.next.text).toContain('Second step');
  expect(seen.next.copies).toHaveLength(1);
  expect(seen.next.copies[0]).toContain('First step');
  expect(seen.end.hidden).toBe(true);
  expect(seen.end.copies).toHaveLength(2);
  expect(seen.end.copies[1]).toContain('Second step');
  await expect(page.locator('.leaving')).toHaveCount(0);
  await close();
});
