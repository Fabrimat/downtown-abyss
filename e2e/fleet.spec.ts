/**
 * All vehicles side by side, as the camera of the game sees them: every kind once, and what they carry.
 * By day, by night and with snow. In every other one somebody is at the wheel, and only those have their lamps on. Output goes to shots/fleet-*.png. FLEET=kinds,cars,wheels,kits picks some of the sheets.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Obj {
  arch: { key: string };
  riders: number;
}
interface Mover {
  active: boolean;
  obj: Obj;
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    update(): void;
    setYear(y: number): void;
    lens: { wish: number; jump(): void };
    traffic: { cars: Mover[] };
    people: { list: Mover[] };
    world: { chunks: Map<number, { objs: (Obj | null)[] }>; strays: Obj[]; spawn(...a: unknown[]): Obj; abandon(o: Obj): void; destroy(o: Obj): void };
  };
  view: { stage: { pools: { arch: { key: string; w: number; d: number } }[]; moved(o: Obj): void }; render(g: unknown, dt: number): void };
}

/** One row after the other from the back to the front, from left to right: kind, colour, kit. */
type Row = [string, number, number?][];
/** `far` is how far out the camera stands, see ZOOM in lens.ts. */
const SHEETS: Record<string, { far: number; rows: Row[] }> = {
  kinds: {
    far: 1.85,
    rows: [
      [['coach', 0x2f5f98], ['schoolbus', 0xf0a518], ['bus', 0xe45748], ['transporter', 0x3a7ca0], ['tanker', 0xc84438]],
      [['truck', 0xd95748], ['mover', 0x3f7fb0], ['tipper', 0xe98a28, 1], ['refuse', 0x4f9a58], ['plough', 0xe87a20], ['towtruck', 0xf2efe0, 1]],
      [['tourer', 0xc84438], ['caravan', 0x3a7ca0], ['minibus', 0x4aa388], ['icevan', 0xf2a7b8], ['foodtruck', 0xe98a68], ['sweeper', 0xe98a28]],
    ],
  },
  cars: {
    far: 1.15,
    rows: [
      [['van', 0xf2efe0], ['postvan', 0xe09828], ['pickup', 0xc84438], ['tractor', 0x3f8f48], ['suv', 0x5f7f68], ['estate', 0x7a3b48]],
      [['mini', 0xc84438], ['car', 0x3a7ca0], ['sedan', 0x2f3c48], ['taxi', 0xf6b820], ['electric', 0xf4f6f0], ['charger', 0xf4f6f0]],
      [['sports', 0xf4c218], ['sports', 0xd83528, 1], ['sports', 0xef7d18, 2], ['cabrio', 0x9ed0c0, 2], ['cabrio', 0xc84438, 1], ['classic', 0x2f5a48]],
    ],
  },
  wheels: {
    far: 0.75,
    rows: [
      [['scooter', 0x6fae98], ['delivery', 0xe45748], ['delivery', 0x4aa388], ['delivery', 0xf0b238], ['motorbike', 0xc84438]],
      [['cycle', 0x3a7ca0], ['familybike', 0xc84438], ['cargobike', 0x4aa388], ['racer', 0xf0b238], ['cruiser', 0x2f3c48]],
    ],
  },
  kits: {
    far: 1.5,
    rows: [
      [['tipper', 0x3a7ca0], ['tipper', 0x3a7ca0, 1], ['tipper', 0xf0b638, 2], ['tipper', 0xc84438, 3], ['towtruck', 0xc84438, 1], ['towtruck', 0x3a7ca0, 2]],
      [['van', 0x4aa388, 1], ['van', 0xd95748, 2], ['van', 0xf2efe0, 3], ['van', 0x7d6a98, 4], ['pickup', 0xe9e6d8, 1], ['pickup', 0x3a7ca0, 2], ['pickup', 0xd97f50, 3], ['pickup', 0x5f7f68, 5]],
      [['car', 0xe9e6d8, 1], ['car', 0xc84438, 2], ['car', 0x6fae98, 3], ['car', 0x3a7ca0, 4], ['car', 0xf0b238, 5], ['estate', 0x8c8f98, 1], ['estate', 0x3a7ca0, 2], ['suv', 0xe9e6d8, 3], ['suv', 0xd97f50, 5]],
    ],
  },
};
const only = process.env['FLEET']?.split(',');
const LIGHTS = { day: [30, 1], night: [135, 1], snow: [30, 3.4] } as const;

for (const [sheet, { far, rows }] of Object.entries(SHEETS)) {
  if (only && !only.includes(sheet)) continue;
  test(`fleet ${sheet}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto('./?debug&nosw&fixed&seed=7');
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
    for (const [light, [time, year]] of Object.entries(LIGHTS)) {
      const n = await page.evaluate(
        ([time, year, far, rows]) => {
          const { game: g, view } = (window as never as { abyss: Hook }).abyss;
          g.update = () => {};
          g.time = time;
          g.setYear(year);
          g.hole.r = 0.4;
          g.lens.wish = far;
          g.lens.jump();
          const clear = (): void => {
            for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
            for (const o of [...g.world.strays]) g.world.destroy(o);
            // Who was on their way here when the game began.
            for (const m of [...g.traffic.cars, ...g.people.list]) {
              if (m.active) g.world.destroy(m.obj);
              m.active = false;
            }
          };
          clear();
          let n = 0;
          const archs = rows.map((row) => row.map(([key]) => view.stage.pools.find((p) => p.arch.key === key)!.arch));
          const deep = archs.map((row) => Math.max(...row.map((a) => a.d)) * 0.85 + 1.6);
          let z = g.hole.z - deep.reduce((a, b) => a + b, 0) / 2;
          rows.forEach((row, i) => {
            z += deep[i]! / 2;
            // Turned a little, so that front and side can both be seen.
            const wide = archs[i]!.map((a) => a.w + a.d * 0.4 + 0.5);
            let x = g.hole.x - wide.reduce((a, b) => a + b, 0) / 2;
            row.forEach(([, tint, kit = 0], k) => {
              x += wide[k]! / 2;
              const o = g.world.spawn(archs[i]![k], x, z, 0.5, 1, 1, 1, tint | kit, 0);
              g.world.abandon(o);
              o.riders = 1 - (k % 2);
              view.stage.moved(o);
              x += wide[k]! / 2;
              n++;
            });
            z += deep[i]! / 2;
          });
          for (let k = 0; k < 3; k++) view.render(g, 0);
          return n;
        },
        [time, year, far, rows] as const,
      );
      expect(n).toBeGreaterThan(9);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `shots/fleet-${sheet}-${light}.png` });
    }
    await context.close();
  });
}
