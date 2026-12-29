/**
 * People in the water beside a quay: jumping in, swimming, and on the way out. Output goes to shots/swim-*.png.
 * SCENE=near picks some of them, SEED=3 another city.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 7);
const only = process.env['SCENE']?.split(',');

interface Scene {
  name: string;
  /** Radius of the hole, and where it is: metres along the quay and out to sea. */
  r: number;
  at: [u: number, v: number];
  /** People: the first and the last place along the quay, how far out, and how many. */
  who: [from: number, to: number, out: number, n: number][];
  /** Seconds until the picture is taken. */
  after: number;
}
const SCENES: Scene[] = [
  { name: 'near', r: 0.9, at: [0, -1.6], who: [[-3, 3, 4.5, 4], [-2, 2.5, 7, 3]], after: 1.6 },
  { name: 'flight', r: 3, at: [0, -5], who: [[-6, 6, -1.4, 9], [-5, 5, 5, 4]], after: 1.1 },
  { name: 'climb', r: 0.9, at: [0, -5], who: [[-3, 3, 2.2, 5]], after: 3 },
];

interface Obj {
  look: number;
}
interface Quay {
  x: number;
  z: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    people: { startle(o: Obj): unknown };
    world: { spawn(...a: unknown[]): Obj; plan: { macro: { centre(i: number, j: number): [number, number]; quay(x: number, z: number): Quay | null } } };
  };
  view: { stage: { pools: { arch: { key: string } }[] } };
  advance(s: number, dt?: number, draw?: boolean): void;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`swim ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const load = async (more = ''): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed&seed=${SEED}&season=summer${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load();
    const q = await page.evaluate(() => {
      const { macro } = (window as never as { abyss: Hook }).abyss.game.world.plan;
      for (let r = 0; r < 8; r++) {
        for (let i = -r; i <= r; i++) {
          for (let j = -r; j <= r; j++) {
            const q = macro.quay(...macro.centre(i, j));
            // The camera looks from the south, so the water has to be there.
            if (q && q.vz > 0.6) return q;
          }
        }
      }
      throw new Error('no quay');
    });
    const at = [q.x + q.vx * s.at[1], q.z + q.vz * s.at[1]] as const;
    // About as heavy as it has to be for its size.
    await load(`&at=${at.map((v) => v.toFixed(1)).join(',')}&mass=${s.r > 1 ? 700 : 0}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate(
      ({ s, q }) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game: g, view } = a;
        g.time = 30;
        a.advance(0.2, 1 / 30, false);
        const { arch } = view.stage.pools.find((p) => p.arch.key === 'person')!;
        let k = 0;
        for (const [from, to, out, n] of s.who) {
          for (let i = 0; i < n; i++) {
            const u = from + ((to - from) * i) / Math.max(1, n - 1);
            const v = out + 0.6 * Math.sin(k * 2.4);
            const o = g.world.spawn(arch, q.x + q.ux * u + q.vx * v, q.z + q.uz * u + q.vz * v, k, 1, 1, 1, 0, 0);
            o.look = 1000 + k++ * 77;
            g.people.startle(o);
          }
        }
        a.advance(s.after, 1 / 60, true);
        document.head.insertAdjacentHTML('beforeend', '<style>body > :not(canvas):not(:has(canvas)), .hud, .hud * { visibility: hidden !important }</style>');
      },
      { s, q },
    );
    await page.waitForTimeout(150);
    await page.screenshot({ path: `shots/swim-${s.name}.png` });
    await context.close();
    expect(errors).toEqual([]);
  });
}
