/** Pictures of what mutations look like, and of the cards, the collection and the pause list. Output goes to shots/. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';
import { places } from './places';

interface Card {
  id: string;
}

interface Hook {
  game: {
    choice: Card[] | null;
    gifted: boolean;
    level: number;
    hunger: number;
    mass: number;
    attention: number;
    hooks: { levelUp(n: number): void };
    owned: Map<string, number>;
    hole: { x: number; z: number; r: number };
    wear(worn: [string, number][]): void;
    gulp(): void;
    update(dt: number, ix: number, iz: number): void;
  };
  view: { render(game: unknown, dt: number): void; marksOn: boolean; charmsOn: boolean };
  stats(): { calls: number; triangles: number };
}

/** What is worn, how long the hole moves, and how long before the picture it gulps. */
interface Pose {
  worn: [string, number][];
  move?: number;
  gulp?: number;
  rest?: number;
}

const POSES: Record<string, Pose> = {
  legs: { worn: [['legs', 1]], move: 2, gulp: 0.25 },
  ice: { worn: [['ice', 1]], move: 3 },
  runup: { worn: [['runup', 1]], move: 4 },
  jaw: { worn: [['jaw', 2]], move: 1, rest: 1.2 },
  grin: { worn: [['grin', 1]], move: 2.5 },
  pup: { worn: [['pup', 2]], move: 3 },
  seam: { worn: [['seam', 2]], move: 3.5 },
  rim: { worn: [['rim', 2], ['digestion', 1], ['lungs', 1], ['echo', 1]], move: 2 },
  cone: { worn: [['cone', 1]], move: 1.5, gulp: 0.4 },
  trap: { worn: [['trap', 2]], move: 2, gulp: 2.6 },
  helping: { worn: [['helping', 1], ['fare', 1], ['green', 1], ['rot', 1]], move: 2 },
  crowd: { worn: [['crowd', 1], ['owl', 1]], move: 1.5 },
  octane: { worn: [['octane', 1], ['crumbs', 1]], move: 3 },
  acid: { worn: [['acid', 1], ['breath', 1], ['paperwork', 1], ['green', 1]], move: 2 },
  rubber: { worn: [['rubber', 1]], move: 2 },
  tongue: { worn: [['tongue', 1]], move: 2 },
  memory: { worn: [['memory', 1], ['dish', 1], ['finale', 1], ['eye', 1]], move: 2 },
  metabolism: { worn: [['metabolism', 1], ['gluttony', 1], ['poster', 1], ['lean', 1]], move: 2 },
  sight: { worn: [['sight', 1], ['tremor', 1], ['decoy', 1], ['hiccups', 1]], move: 2 },
  decoy: { worn: [['decoy', 1]], move: 2, gulp: 1.4 },
  eye: { worn: [['eye', 1]], move: 2 },
  litter: { worn: [['pup', 1], ['rim', 1], ['litter', 1]], move: 3 },
  croc: { worn: [['grin', 2], ['jaw', 1], ['croc', 1]], move: 2.5 },
  joyride: { worn: [['legs', 1], ['octane', 1], ['joyride', 1]], move: 3 },
  horizon: { worn: [['cone', 1], ['echo', 1], ['horizon', 1]], move: 1.5, gulp: 0.7 },
  minefield: { worn: [['trap', 1], ['seam', 1], ['minefield', 1]], move: 2, gulp: 2.7 },
  headliner: { worn: [['crowd', 1], ['memory', 1], ['headliner', 1]], move: 2 },
  fault: { worn: [['rot', 1], ['tremor', 1], ['fault', 1]], move: 2 },
  owngoal: { worn: [['acid', 1], ['breath', 1], ['owngoal', 1]], move: 2 },
  licence: { worn: [['rubber', 1], ['tongue', 1], ['licence', 1]], move: 2 },
  critic: { worn: [['eye', 1], ['dish', 1], ['critic', 1]], move: 2 },
  many: { worn: [['jaw', 2], ['rubber', 1], ['pup', 1], ['rim', 1], ['litter', 1], ['crowd', 1], ['octane', 1], ['cone', 1], ['lungs', 2], ['echo', 1], ['poster', 1], ['owl', 1], ['sight', 1], ['finale', 1], ['dish', 1], ['eye', 1], ['crumbs', 1], ['acid', 1], ['paperwork', 1]], move: 3 },
};

/** Where it matters what the land is like: on a slope, on open water and on its edge. */
const LANDED: Record<string, Pose & { at: string; mass: number }> = {
  slide: { at: 'flank', mass: 900, worn: [['slide', 2]], move: 2, gulp: 0.8 },
  'slope-openings': { at: 'flank', mass: 900, worn: [['grin', 2], ['pup', 2], ['seam', 1]], move: 3 },
  'slope-many': { at: 'hill', mass: 3000, worn: [['rubber', 1], ['jaw', 2], ['cone', 1], ['dish', 1], ['owl', 1], ['minefield', 1], ['trap', 1], ['seam', 1]], move: 2, gulp: 2.6 },
  glide: { at: 'open', mass: 300, worn: [['glide', 1], ['haven', 1], ['seafood', 1]], move: 2.5 },
  kraken: { at: 'open', mass: 3000, worn: [['glide', 1], ['seafood', 1], ['kraken', 1]], move: 1.5, gulp: 0.4 },
  'water-openings': { at: 'open', mass: 900, worn: [['litter', 1], ['pup', 1], ['rim', 1], ['grin', 1]], move: 2.5 },
  'shore-openings': { at: 'shore-edge', mass: 900, worn: [['pup', 2], ['trap', 2], ['decoy', 1]], move: 2, gulp: 2.6 },
};

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`./?debug&nosw&fixed&seed=7${query}`);
  await page.getByRole('button', { name: t('title.start') }).click();
  await page.waitForTimeout(300);
}

/** Plays up to the moment of the picture, in the page. Returns the number of draw calls. */
function strike({ pose, mass, heading }: { pose: Pose; mass: number; heading: number }): number {
  const { game, view, stats } = (window as never as { abyss: Hook }).abyss;
  view.marksOn = false;
  // What this is about. Players have to switch it on.
  view.charmsOn = true;
  const rest = pose.rest ?? 0;
  const move = pose.move ?? 2;
  const gulp = pose.gulp ?? -1;
  const end = move + rest + Math.max(0, gulp);
  game.wear(pose.worn);
  for (let t = 0; t < end; t += 1 / 30) {
    game.choice = null;
    game.mass = mass;
    game.hunger = 90;
    game.attention = 0;
    if (gulp > 0 && Math.abs(t - move - rest) < 1 / 60) game.gulp();
    const go = t < move || gulp > 0 ? 1 : 0;
    game.update(1 / 30, Math.cos(heading) * go, Math.sin(heading) * go);
    // Drawing is slow here: only the last moments matter.
    if (t > end - 0.8 && Math.round(t * 30) % 4 === 0) view.render(game, 4 / 30);
  }
  view.render(game, 1 / 30);
  // Hold still for the picture.
  game.choice = [];
  return stats().calls;
}

const only = process.env['POSES']?.split(',');

for (const [size, mass, at] of [
  ['small', 40, '60,60'],
  ['large', 9000, '60,60'],
] as const) {
  test(`on the hole, ${size}`, async ({ browser }) => {
    // Fifty pictures, one after the other.
    test.setTimeout(900_000);
    const context = await browser.newContext({ viewport: { width: 420, height: 420 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await open(page, `&mass=${mass}&at=${at}`);
    await page.addStyleTag({ content: '.hud { display: none !important; }' });
    let heading = 0.2;
    for (const [name, pose] of Object.entries(POSES)) {
      if (only && !only.includes(name)) continue;
      heading += 0.7;
      const calls = await page.evaluate(strike, { pose, mass, heading });
      await page.screenshot({ path: `shots/mutation-${size}-${name}.png` });
      console.log(`${size} ${name}: ${calls} draw calls`);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}

for (const [name, pose] of Object.entries(LANDED)) {
  if (only && !only.includes(name)) continue;
  test(`on the land, ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto('./?debug&nosw&fixed&seed=7');
    const [x, z] = (await places(page, [pose.at]))[pose.at]!;
    await open(page, `&mass=${pose.mass}&at=${x},${z}`);
    await page.addStyleTag({ content: '.hud { display: none !important; }' });
    const calls = await page.evaluate(strike, { pose, mass: pose.mass, heading: 0.6 });
    await page.screenshot({ path: `shots/mutation-land-${name}.png` });
    console.log(`${name}: ${calls} draw calls`);
    expect(errors).toEqual([]);
    await context.close();
  });
}

/** COST=1 times the same picture with and without mutations. Not a test: the numbers depend on the machine. */
test('what they cost to draw', async ({ browser }) => {
  test.skip(!process.env['COST']);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await open(page, '&mass=2000&at=60,60');
  for (const [name, worn] of [
    ['nothing', []],
    ['on the rim', [['rubber', 1], ['jaw', 2], ['cone', 1], ['dish', 1], ['owl', 1], ['poster', 1]]],
    ['a slot', [['grin', 2]]],
    ['two pups', [['pup', 2]]],
    ['every opening', [['grin', 2], ['pup', 1], ['rim', 1], ['litter', 1], ['trap', 2], ['seam', 2], ['minefield', 1]]],
  ] as [string, [string, number][]][]) {
    const got = await page.evaluate(
      ({ worn }) => {
        const { game, view, stats } = (window as never as { abyss: Hook }).abyss;
        const { renderer } = view as unknown as { renderer: { getContext(): WebGL2RenderingContext } };
        // The same bench can time an older build, which cannot wear anything.
        if ('wear' in game) game.wear(worn);
        else if (worn.length > 0) return null;
        game.hunger = 90;
        for (let k = 0; k < 90; k++) {
          game.choice = null;
          game.mass = 2000;
          if (k === 20) game.gulp();
          game.update(1 / 30, Math.cos(k / 20), Math.sin(k / 20));
        }
        game.choice = [];
        const gl = renderer.getContext();
        const pixel = new Uint8Array(4);
        const open = (game as unknown as { organs?: { gaps: { list: { active: boolean }[] } } }).organs?.gaps.list.filter((g) => g.active) ?? [];
        // The same picture in turns, with the openings and with all of them closed.
        const times: [number[], number[]] = [[], []];
        const calls = [0, 0];
        for (let k = 0; k < 40; k++) {
          const shut = k % 2;
          for (const g of open) g.active = shut === 0;
          const t = performance.now();
          view.render(game, 0);
          // Waits until everything is really drawn.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          times[shut]!.push(performance.now() - t);
          calls[shut] = stats().calls;
        }
        const [ms, without] = times.map((l) => l.sort((a, b) => a - b)[4]!);
        return { ms: ms!, without: without!, calls, holes: open.length };
      },
      { worn },
    );
    if (got) console.log(`${name}: ${got.holes} openings, ${got.ms.toFixed(1)} ms and ${got.calls[0]} calls, without them ${got.without.toFixed(1)} ms and ${got.calls[1]} calls`);
  }
  await context.close();
});

const FOUND = ['legs', 'jaw', 'pup', 'rim', 'litter', 'cone', 'echo', 'crowd', 'octane', 'acid', 'dish', 'poster', 'owl', 'decoy', 'eye'];

for (const [mode, size, bigText] of [
  ['p', { width: 390, height: 844 }, false],
  ['l', { width: 844, height: 390 }, false],
  ['small', { width: 360, height: 640 }, false],
  ['big', { width: 360, height: 640 }, true],
] as const) {
  test(`cards and lists ${mode}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((s) => localStorage.setItem('downtown-abyss', JSON.stringify(s)), { version: 1, settings: { bigText }, taught: true, feats: { mutations: FOUND } });
    await page.goto('./?debug&nosw&fixed&seed=7&mass=300');
    const shot = (name: string): Promise<Buffer> => page.screenshot({ path: `shots/cards-${mode}-${name}.png` });
    await shot('title');
    await page.getByRole('button', { name: t('page.mutations'), exact: true }).click();
    await shot('collection');
    await page.locator('.screen').evaluate((s) => s.scrollTo(0, 1e6));
    await shot('collection-end');
    await page.getByRole('button', { name: t('page.back') }).click();
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.waitForTimeout(300);
    /** Drawing is slow here, so the cards may still be on their way after any fixed time. */
    const settled = async (): Promise<void> => {
      await page.locator('.copy').nth(2).waitFor();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    };
    /** Deals until the first card is the one that is wanted. */
    const deal = (worn: [string, number][], first: string): Promise<void> =>
      page.evaluate(
        ({ worn, first }) => {
          const g = (window as never as { abyss: { game: Hook['game'] & { deal(): Card[] } } }).abyss.game;
          g.wear(worn);
          for (let k = 0; k < 500 && g.choice?.[0]?.id !== first; k++) g.choice = g.deal();
          g.hooks.levelUp(g.level);
        },
        { worn, first },
      );
    await deal([['legs', 1], ['jaw', 1], ['echo', 1], ['rim', 1], ['ice', 1]], 'jaw');
    await settled();
    await shot('cards');
    // Nothing may be cut off, and nothing is out of reach of a thumb.
    const box = await page.locator('.screen').evaluate((s) => [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight]);
    expect(box[0]).toBeLessThanOrEqual(0);
    if (!bigText) expect(box[1]).toBeLessThanOrEqual(0);
    await page.locator('.copy').first().click();
    await deal([['legs', 1], ['octane', 1], ['rubber', 1], ['poster', 1]], 'joyride');
    await settled();
    await shot('cards-evolved');
    await page.locator('.copy').first().click();
    await page.evaluate(() => {
      const g = (window as never as { abyss: Hook }).abyss.game;
      g.wear([['legs', 2], ['octane', 1], ['joyride', 1], ['jaw', 2], ['dish', 1], ['lungs', 1], ['poster', 1], ['pup', 2]]);
      (g as unknown as { organs: { spare: number } }).organs.spare = 1;
    });
    await page.waitForTimeout(900);
    await shot('hud');
    await page.getByRole('button', { name: t('hud.pause') }).click();
    await shot('paused');
    await page.locator('.screen').evaluate((s) => s.scrollTo(0, 1e6));
    await shot('paused-end');
    expect(errors).toEqual([]);
    await context.close();
  });
}
