/**
 * Contact sheets of single models, large in the picture, by day and by night, each turned a little.
 * MODELS=belfry,well picks them. Then what a power cut and a jailbreak look like. Output goes to shots/.
 */
import { expect, test } from '@playwright/test';

interface Obj {
  arch: { key: string };
}
interface Hook {
  game: {
    time: number;
    attention: number;
    hole: { x: number; z: number; r: number };
    update(): void;
    world: { dark: { x: number; z: number; r: number; t: number }; chunks: Map<number, { objs: (Obj | null)[] }>; strays: Obj[]; spawn(...a: unknown[]): Obj; abandon(o: Obj): void; destroy(o: Obj): void };
    people: { escape(x: number, z: number, r: number, n: number): number };
  };
  view: { camR: number; stage: { pools: { arch: { key: string; w: number; h: number; d: number } }[] }; render(g: unknown, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const VILLAGES = 'timberhouse,townwall,walltower,towngate,belfry,keep,roundtower,chapel,stonehouse,banner,well,pretzelcart,pretzel,chalet,onionchurch,woodpile,maypole,cheesestand,cheesewheel,gingerhouse,yuletree,sleigh,giftpile,gift,candycane,reindeer,cocoastand,nutcracker';
const CIVIC =
  'turbinehall,coolingtower,powerpylon,transformer,windturbine,solarpanel,trashheap,compactor,towercrane,scaffold,shellhouse,excavator,sitehut,sandpile,bricks,hospital,policestation,firehouse,school,cellblock,prisonwall,watchpost,prisongate,visitors,hoop,basketball,weights,grandstand,goal,floodlight,football,scoreboard,crypt,grave,ghost,hangar,lightplane,controltower,windsock';
const SETS: [string, string][] = process.env['MODELS'] ? [['some', process.env['MODELS']]] : [['villages', VILLAGES], ['civic', CIVIC]];
const SIDE = 480;

for (const [name, list] of SETS)
  for (const [light, time] of [['day', 30], ['night', 135]] as const) {
    test(`models ${name} ${light}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: SIDE, height: SIDE } });
      const page = await context.newPage();
      await page.goto('./?debug&nosw&fixed&seed=7&season=summer');
      await page.waitForFunction(() => 'abyss' in window);
      await page.getByRole('button', { name: 'Open up' }).click();
      await page.evaluate((time) => {
        const { game: g } = (window as never as { abyss: Hook }).abyss;
        g.update = () => {};
        g.time = time;
        g.hole.r = 0.3;
        for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
        document.head.insertAdjacentHTML('beforeend', '<style>body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }</style>');
      }, time);
      const cells: string[] = [];
      for (const key of list.split(',')) {
        await page.evaluate((key) => {
          const { game: g, view } = (window as never as { abyss: Hook }).abyss;
          for (const o of [...g.world.strays]) g.world.destroy(o);
          const a = view.stage.pools.find((p) => p.arch.key === key)!.arch;
          const size = Math.max(a.w, a.d, a.h * 1.1);
          view.camR = Math.max(0.3, size * 0.15);
          g.world.abandon(g.world.spawn(a, g.hole.x, g.hole.z - size * 0.1, 0.45, 1, 1, 1, 0xe8c49a, 0));
          view.render(g, 0);
          view.render(g, 0);
        }, key);
        await page.waitForTimeout(60);
        const png = await page.screenshot({ type: 'jpeg', quality: 80 });
        cells.push(`<figure><img src="data:image/jpeg;base64,${png.toString('base64')}" width="300"><figcaption>${key}</figcaption></figure>`);
      }
      expect(cells.length).toBeGreaterThan(0);
      const sheet = await context.newPage();
      await sheet.setViewportSize({ width: 1850, height: 400 });
      await sheet.setContent(`<style>body{margin:4px;font:15px sans-serif;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0}</style>${cells.join('')}`);
      await sheet.screenshot({ path: `shots/models-${name}-${light}.png`, fullPage: true });
      await context.close();
    });
  }

for (const what of ['blackout', 'jailbreak'] as const) {
  test(what, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(`./?debug&nosw&fixed&seed=7&season=summer&mass=${what === 'blackout' ? 3000 : 120}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: 'Open up' }).click();
    await page.evaluate((what) => {
      const { abyss } = window as never as { abyss: Hook };
      const { game: g } = abyss;
      g.time = what === 'blackout' ? 135 : 30;
      abyss.advance(2, 1 / 30, false);
      if (what === 'blackout') Object.assign(g.world.dark, { x: g.hole.x + 45, z: g.hole.z, r: 45, t: 30 });
      else g.people.escape(g.hole.x, g.hole.z, g.hole.r, 6);
      abyss.advance(what === 'blackout' ? 2 : 0.8, 1 / 30, true);
    }, what);
    await page.screenshot({ path: `shots/${what}.png` });
    await context.close();
  });
}
