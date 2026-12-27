/** Strips of a whole blink, frame by frame and enlarged, in several looks, sizes and moods. Output goes to shots/. */
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

interface Hook {
  game: { hunger: number; stun: number; time: number; hole: { r: number }; wear(worn: [string, number][]): void };
  view: {
    camera: { projectionMatrix: unknown };
    hole: { position: { clone(): { x: number; y: number; z: number; project(c: unknown): { x: number; y: number } } } };
    eyes: { blink: { wait: number } };
    render(game: unknown, dt: number): void;
    gulp(): void;
    renderer: { domElement: HTMLCanvasElement };
  };
  save: { settings: { look: string } };
  mode: string;
}

const CASES: { name: string; query?: string; hunger?: number; stun?: number; gulp?: boolean; time?: number; worn?: [string, number][]; look?: string }[] = [
  { name: 'plain' },
  { name: 'small', query: '&mass=14' },
  { name: 'large', query: '&mass=200000' },
  { name: 'night', time: 135 },
  { name: 'hungry', hunger: 15 },
  { name: 'hurt', stun: 1 },
  { name: 'gulp', gulp: true },
  { name: 'evolved', worn: [['jaw', 2], ['kraken', 1], ['pup', 2]] },
  ...['basement', 'boiler', 'cake', 'nightbus', 'archive', 'vintage'].map((look) => ({ name: `look-${look}`, look })),
];

test.use({ viewport: { width: 800, height: 600 } });

test('strips of a blink', async ({ page }) => {
  test.setTimeout(600_000);
  for (const c of CASES) {
    await page.addInitScript((look) => {
      localStorage.clear();
      if (look) localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, look, totals: { meals: 99, bestRadius: 30, bestDay: 9, corks: 9, swallowed: { vehicles: 9999, buildings: 9999, people: 9999 } } }));
    }, c.look ?? '');
    await page.goto(`./?debug&nosw&fixed=medium&seed=1&season=summer${c.query ?? '&mass=900'}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.locator('.title .primary').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { abyss: Hook }).abyss.mode)).toBe('play');
    await page.waitForTimeout(1500);
    await page.keyboard.press('KeyP');
    const strip = await page.evaluate((given) => {
      const { game, view } = (window as unknown as { abyss: Hook }).abyss;
      if (given.time) game.time = given.time;
      if (given.worn) game.wear(given.worn);
      game.hunger = given.hunger ?? 90;
      const canvas = view.renderer.domElement;
      const frames = 14;
      const [w, h] = [220, 150];
      const out = document.createElement('canvas');
      out.width = w * frames;
      out.height = h;
      const pen = out.getContext('2d')!;
      view.eyes.blink.wait = 9;
      for (let k = 0; k < 8; k++) view.render(game, 0.15);
      if (given.stun) game.stun = given.stun;
      else if (given.gulp) view.gulp();
      else view.eyes.blink.wait = 0.02;
      for (let k = 0; k < frames; k++) {
        // Slower for what lasts longer than a blink.
        view.render(game, given.gulp || given.stun ? 1 / 20 : 1 / 45);
        const mid = view.hole.position.clone();
        const edge = view.hole.position.clone();
        edge.x += game.hole.r;
        const a = mid.project(view.camera);
        const r = ((edge.project(view.camera).x - a.x) * canvas.width) / 2;
        const x = ((a.x + 1) * canvas.width) / 2;
        const y = ((1 - a.y) * canvas.height) / 2;
        pen.drawImage(canvas, x - r * 0.75, y - r * 0.5, r * 1.5, r * 1.5 * (h / w), k * w, 0, w - 4, h);
      }
      return out.toDataURL('image/png');
    }, c);
    writeFileSync(`shots/eyes-${c.name}.png`, Buffer.from(strip.split(',')[1]!, 'base64'));
  }
});
