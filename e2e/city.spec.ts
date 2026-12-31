/**
 * The address of a real city: the page of the game with that city chosen, sharing everything else with the main
 * page. With SHOTS=1 it takes a few pictures, with PICTURE=1 it writes the one that is shown where the address is shared.
 */
import { expect, test, type Page } from '@playwright/test';
import { CITY_PAGES, PUBLISHED } from '../src/cities/pages';
import { CH } from '../src/sim/terrain';
import { card, t } from './words';

interface Abyss {
  mode: string;
  useAutoplayer(): void;
  advance(seconds: number, step: number, draw: boolean): void;
}

/** What the picture for sharing takes hold of. */
interface Picturing extends Abyss {
  view: {
    marksOn: boolean;
    ground(x: number, z: number): number;
    eye: (() => void) | null;
    scene: { fog: object };
    camera: { position: { set(...p: number[]): void }; lookAt(...p: number[]): void; updateProjectionMatrix(): void; updateMatrixWorld(): void };
  };
}

const SHOTS = process.env['SHOTS'] !== undefined;
const SLOW = { timeout: 120_000 };
const QUERY = '?debug&fixed=low&lang=en';
test.describe.configure({ timeout: 900_000 });
test.use({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true });

const shot = async (page: Page, name: string): Promise<void> => void (SHOTS && (await page.screenshot({ path: `shots/city-${name}.png` })));
const title = async (page: Page, address: string): Promise<void> => {
  await page.goto(address);
  await expect(page.locator('.title .primary')).toBeVisible(SLOW);
};
const where = (page: Page) => page.locator('.title .logo .whereabouts');
const play = (page: Page): Promise<void> => expect.poll(() => page.evaluate(() => (window as never as { abyss: Abyss }).abyss.mode), SLOW).toBe('play');

test('it opens with the city chosen, which can still be changed, and the run of the main page is there', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await title(page, `./${QUERY}&nosw`);
  await expect(where(page)).toHaveCount(0);
  await page.locator('.title .primary').tap();
  await play(page);
  await page.evaluate(() => {
    const a = (window as never as { abyss: Abyss }).abyss;
    a.useAutoplayer();
    a.advance(12, 1 / 30, false);
  });

  await title(page, `messina/${QUERY}&nosw`);
  await expect(page).toHaveTitle('Downtown Abyss: Messina');
  await expect(where(page)).toHaveText('Messina');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${PUBLISHED}messina/`);
  await expect(page.getByRole('button', { name: t('title.go_on') })).toBeVisible();
  // Its map is behind the title, with the line that says whose it is.
  await expect(page.locator('.source')).toContainText('OpenStreetMap', SLOW);
  await shot(page, 'run-left');
  await page.getByRole('button', { name: t('title.anew') }).tap();
  await page.getByRole('button', { name: t('title.anew_do') }).tap();
  // A large city asks where to begin.
  await page.getByRole('radio', { name: t('title.at_duomo') }).tap();
  await play(page);
  await expect(page.locator('.source')).toBeVisible();

  // Loaded again, it keeps what has been chosen since.
  await title(page, `messina/${QUERY}&nosw`);
  await page.getByRole('button', { name: t('title.anew') }).tap();
  await page.getByRole('button', { name: t('title.anew_do') }).tap();
  // A large city asks where to begin.
  await page.getByRole('radio', { name: t('title.at_duomo') }).tap();
  await play(page);
  await page.evaluate(() => {
    localStorage.removeItem('downtown-abyss run');
    sessionStorage.clear();
  });
  await title(page, `messina/${QUERY}&nosw`);
  await card(page, 'city', t('title.city_new'));
  await expect(where(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.title .primary')).toBeVisible(SLOW);
  await expect(where(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('once it was opened it opens without a connection, as the main page does', async ({ page, context }) => {
  await title(page, `messina/${QUERY}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat().filter((p) => p === '/messina/' || /\/messina-[^/]*\.json$/.test(p)).length), SLOW).toBeGreaterThan(1);
  await context.setOffline(true);
  await title(page, `messina/${QUERY}`);
  await expect(where(page)).toHaveText('Messina');
  await expect(page.locator('.source')).toContainText('OpenStreetMap', SLOW);
  await title(page, `./${QUERY}`);
  await expect(where(page)).toHaveText('Messina');
});

test('the name of the city is in sight at every size and covers nothing', async ({ page }) => {
  await title(page, `messina/${QUERY}&nosw`);
  for (const [width, height] of [[320, 568], [390, 740], [640, 360], [844, 390], [1280, 800]] as const) {
    for (const letters of ['', 'big-text', 'huge-text']) {
      await page.setViewportSize({ width, height });
      const under = await page.evaluate((cls) => {
        document.documentElement.classList.remove('big-text', 'huge-text');
        if (cls) document.documentElement.classList.add(...(cls === 'huge-text' ? ['big-text', cls] : [cls]));
        const b = document.querySelector('.title .whereabouts')!.getBoundingClientRect();
        const met = [...document.querySelectorAll('.title .run, .title .dossier, .title .news, .title .byline, .title h1')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
        });
        // The line under the name of the game, with its shadow of 4 pixels, does not cut into the letters.
        const sink = document.querySelector('.title .sink')!;
        const s = sink.getBoundingClientRect();
        const line = s.left < b.right && s.right > b.left && s.bottom - parseFloat(getComputedStyle(sink).borderBottomWidth) < b.bottom - 0.5 && s.bottom + 4 > b.top + 0.5;
        return [...(b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight ? ['outside'] : []), ...(line ? ['under the line of the title'] : []), ...met.map((e) => e.className)];
      }, letters);
      expect.soft(under, `${width}x${height} ${letters}`).toEqual([]);
      await shot(page, `${width}x${height}-${letters || 'plain'}`);
    }
  }
});

// The title of a phone held upright may be longer than the screen. A real city does not make it any longer.
for (const lang of ['en', 'it']) {
  test(`on a phone held upright the city takes nothing off the screen, ${lang}`, async ({ page }) => {
    const sizes = [[360, 640], [375, 667], [390, 740], [390, 844], [412, 915]] as const;
    const measure = async (address: string) => {
      await title(page, address);
      if (address.startsWith('messina/')) await expect(page.locator('.source')).toContainText('OpenStreetMap', SLOW);
      const out = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        out.push(
          await page.evaluate(() => {
            const screen = document.querySelector('.title')!;
            const end = screen.getBoundingClientRect().bottom;
            const files = [...document.querySelectorAll('.title .dossier:not(.settings)')].slice(0, 2);
            return {
              over: screen.scrollHeight - screen.clientHeight,
              below: [document.querySelector('.title .primary')!, ...files].map((e) => e.getBoundingClientRect().bottom > end + 0.5),
            };
          }),
        );
      }
      return out;
    };
    const query = `?debug&nosw&fixed=low&lang=${lang}`;
    const without = await measure(`./${query}`);
    const city = await measure(`messina/${query}`);
    sizes.forEach((size, i) => {
      const at = `${size.join('x')}: ${JSON.stringify({ without: without[i], city: city[i] })}`;
      expect.soft(city[i]!.over, at).toBeLessThanOrEqual(without[i]!.over + 1);
      city[i]!.below.forEach((is, k) => expect.soft(is && !without[i]!.below[k], at).toBe(false));
    });
  });
}

// The pictures that are shown where an address is shared: what the city is known by with the hole before it, and
// nothing written on it. Where the hole is, how large it is, and where the camera stands and looks, in metres.
const PICTURES: Partial<Record<string, { at: [number, number]; mass: number; eye: [number, number, number]; look: [number, number, number]; fov: number }>> = {
  messina: { at: [-17, 34], mass: 700, eye: [-52, 21, 46], look: [30, 16.5, 12], fov: 58 },
};

for (const { city } of CITY_PAGES) {
  test(`the picture of ${city}`, async ({ browser }) => {
    test.skip(process.env['PICTURE'] === undefined, 'only when the picture is to be taken anew');
    const view = PICTURES[city]!;
    const context = await browser.newContext({ viewport: { width: 1200, height: 630 } });
    const page = await context.newPage();
    await title(page, `${city}/?debug&nosw&fixed=high&lang=en&season=summer&date=6-20&at=${view.at.join(',')}&mass=${view.mass}`);
    await expect(page.locator('.source')).toContainText('OpenStreetMap', SLOW);
    await page.locator('.title .primary').click();
    await play(page);
    await page.addStyleTag({ content: '#app > :not(canvas) { visibility: hidden !important; }' });
    await page.evaluate(({ at, eye, look, fov, CH }) => {
      const a = (window as never as { abyss: Picturing }).abyss;
      a.view.marksOn = false;
      // The scene is drawn around the corner of the grid closest to where the run began, and the city lies on its slope.
      const [ox, oz] = at.map((v) => Math.round(v / CH) * CH) as [number, number];
      const seen = ([x, y, z]: [number, number, number]): number[] => [x - ox, y + a.view.ground(x, z), z - oz];
      a.view.eye = () => {
        const { camera, scene } = a.view;
        camera.position.set(...seen(eye));
        camera.lookAt(...seen(look));
        Object.assign(camera, { fov, near: 1, far: 3000 });
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        Object.assign(scene.fog, { near: 900, far: 2600 });
      };
      a.advance(1, 1 / 30, true);
    }, { ...view, CH });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `public/store/${city}.jpg`, type: 'jpeg', quality: 80 });
    await context.close();
  });
}
