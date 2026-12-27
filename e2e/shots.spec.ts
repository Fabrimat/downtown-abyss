/** Takes pictures of many situations for visual review and for the README. Output goes to shots/. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';
import { places } from './places';

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

interface Shot {
  name: string;
  size?: { width: number; height: number };
  seed?: number;
  /** Start in the middle of the closest area of this kind, see places.ts. */
  area?: string;
  mass?: number;
  /** Seconds of automatic play before the picture. */
  play?: number;
  /** Jump to this second of the day. */
  clock?: number;
  look?: string;
  attention?: number;
  dpr?: number;
  /** Something specific to look at. */
  scene?: 'train' | 'lid' | 'party';
}

const SHOTS: Shot[] = [
  { name: 'birth', play: 6 },
  { name: 'suburbs', area: 'suburbs', mass: 60, play: 5 },
  { name: 'oldtown', area: 'oldtown', mass: 160, play: 5 },
  { name: 'park', area: 'park', mass: 250, play: 5 },
  { name: 'harbour', area: 'harbour', mass: 1500, play: 5, look: 'basement' },
  { name: 'industrial', area: 'industrial', mass: 2500, play: 11, attention: 5 },
  { name: 'downtown', area: 'downtown', mass: 9000, play: 5, look: 'boiler' },
  { name: 'huge', area: 'downtown', mass: 120000, play: 6 },
  { name: 'night', area: 'oldtown', mass: 500, play: 5, clock: 130, look: 'nightbus' },
  { name: 'night-downtown', area: 'downtown', mass: 6000, play: 5, clock: 130 },
  { name: 'dusk', area: 'downtown', mass: 3000, play: 5, clock: 78 },
  { name: 'station', mass: 500, play: 1, scene: 'train' },
  { name: 'lid', area: 'park', mass: 900, play: 9, attention: 5, scene: 'lid' },
  { name: 'party', area: 'oldtown', mass: 60, play: 1, scene: 'party' },
  { name: 'landscape', size: LANDSCAPE, area: 'oldtown', mass: 700, play: 5 },
];

const only = process.env['SHOT']?.split(',');

async function open(page: Page, s: Shot): Promise<void> {
  await page.goto(`./?debug&nosw&fixed&seed=${s.seed ?? 7}`);
  await page.waitForFunction(() => 'abyss' in window);
  const name = s.scene === 'train' ? 'station' : s.area;
  const at = name ? (await places(page, [name]))[name] : null;
  const query = new URLSearchParams({ debug: '', nosw: '', fixed: '', seed: String(s.seed ?? 7) });
  if (at) query.set('at', at.join(','));
  if (s.mass) query.set('mass', String(s.mass));
  await page.goto(`./?${query}`);
  await page.waitForFunction(() => 'abyss' in window);
}

for (const s of SHOTS) {
  if (only && !only.includes(s.name)) continue;
  test(`shot ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? PORTRAIT, deviceScaleFactor: s.dpr ?? 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await open(page, s);
    if (s.name === 'birth') await page.screenshot({ path: 'shots/title.png' });
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate((o) => {
      const a = (window as never as { abyss: { game: { time: number; attention: number }; useAutoplayer(): void; advance(s: number, dt?: number, draw?: boolean): void; setLook(id: string): void } }).abyss;
      if (o.look) a.setLook(o.look);
      if (!o.scene) a.useAutoplayer();
      if (o.clock !== undefined) a.game.time = o.clock;
      if (o.attention) a.game.attention = o.attention;
      a.advance(o.play ?? 3);
      if (!o.scene) return;
      const g = a.game as never as { trains: { list: { active: boolean; cars: { x: number; z: number }[] }[] }; crews: { lid: { phase: string; t: number } }; hole: { x: number }; people: { party(x: number, z: number, n: number): void }; attention: number };
      const h = g.hole as { x: number; z: number };
      if (o.scene === 'party') g.people.party(h.x + 9, h.z - 9, 26);
      for (let k = 0; k < 900; k++) {
        if (o.scene === 'party') break;
        if (o.scene === 'train' && g.trains.list.some((t) => t.active && t.cars.some((c) => Math.hypot(c.x - h.x, c.z - h.z) < 22))) break;
        if (o.scene === 'lid' && g.crews.lid.phase === 'aim' && g.crews.lid.t < 1) break;
        g.attention = o.attention ?? 0;
        a.advance(0.033, 0.033, false);
      }
    }, s);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `shots/${s.name}.png` });
    const stats = await page.evaluate(() => (window as never as { abyss: { stats(): Record<string, unknown> } }).abyss.stats());
    console.log(s.name, JSON.stringify(stats));
    expect(errors).toEqual([]);
    await context.close();
  });
}
