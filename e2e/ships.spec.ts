/**
 * The large ships and the machines of the terminal from close by, put down in front of an emptied quay.
 * Output goes to shots/ships-*.png. SCENE=ferry,bow picks some of them. The terminal as it stands in a
 * city is in harbour.spec.ts.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

const only = process.env['SCENE']?.split(',');

/** Something to put down: metres along the quay and out to sea, which way it looks, and its paint. */
type Put = [key: string, u: number, v: number, turn?: number, tint?: number];

const NAVY = 0x2f5d8c;
const CORAL = 0xe4574c;
const TEAL = 0x2f8f9d;

const ship: Put[] = [
  ['shipstern', -48, 13, 1, NAVY],
  ['shipmid', -24, 13, 1, NAVY],
  ['shipmid', 0, 13, 3, NAVY],
  ['shipmid', 24, 13, 1, NAVY],
  ['shipbow', 48, 13, 1, NAVY],
];
const yard: Put[] = [
  ...[-3, -2, 2, 3].map((k): Put => ['boxbay', k * 7, -51, k % 2 ? 1 : 3, TEAL]),
  ['yardcrane', 0, -53, 0, TEAL],
  ['straddle', -14, -33, 1, CORAL],
  ['truck', 14, -61, 1, 0xe9e6de],
];

interface Scene {
  name: string;
  put: Put[];
  /** Where the hole is, and how large. */
  at: [u: number, v: number];
  r: number;
  size?: { width: number; height: number };
  time?: number;
  /** How long the cranes have been at work. */
  work?: number;
}
const WIDE = { width: 1280, height: 800 };
const SCENES: Scene[] = [
  { name: 'whole', put: [...ship, ['quaycrane', -27, -4, 0, CORAL], ['quaycrane', 27, -4, 0, CORAL]], at: [0, -20], r: 22, size: WIDE },
  { name: 'stern', put: ship, at: [-40, 34], r: 9 },
  { name: 'bow', put: ship, at: [44, 34], r: 9 },
  { name: 'crane', put: [...ship, ['quaycrane', 0, -4, 0, CORAL]], at: [14, -20], r: 11 },
  { name: 'yard', put: yard, at: [0, -36], r: 7 },
  { name: 'yard-later', put: yard, at: [0, -36], r: 7, work: 16 },
  { name: 'ferry', put: [['carferry', 0, 40, 0, NAVY]], at: [16, 40], r: 9 },
  { name: 'ferry-side', put: [['carferry', 0, 26, 1, NAVY]], at: [0, 44], r: 9, size: WIDE },
  { name: 'ferry-night', put: [['carferry', 0, 26, 1, NAVY]], at: [0, 44], r: 9, size: WIDE, time: 135 },
];

interface Obj {
  x: number;
  z: number;
}
interface Quay {
  x: number;
  z: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  large: number;
}
interface Hook {
  game: {
    time: number;
    hole: { x: number; z: number; r: number };
    update(): void;
    world: {
      cutter: { plan: { macro: { centre(i: number, j: number): [number, number]; quay(x: number, z: number): Quay | null } } };
      chunks: Map<number, { objs: (Obj | null)[] }>;
      strays: Obj[];
      spawn(...a: unknown[]): Obj;
      abandon(o: Obj): void;
      destroy(o: Obj): void;
    };
  };
  view: { camR: number; clock: number; stage: { pools: { arch: { key: string } }[] }; render(g: unknown, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`ships ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const load = async (more = ''): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed&seed=1&season=summer${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load();
    // The middle of the quay of the closest large terminal: 400 m straight, with deep water in front.
    const q = await page.evaluate(() => {
      const { macro } = (window as never as { abyss: Hook }).abyss.game.world.cutter.plan;
      for (let r = 0; r < 7; r++) {
        for (let i = -r; i <= r; i++) {
          for (let j = -r; j <= r; j++) {
            const q = macro.quay(...macro.centre(i, j));
            if (q?.large) return { ...q, x: q.x + q.ux * q.large * 200, z: q.z + q.uz * q.large * 200 };
          }
        }
      }
      throw new Error('no large terminal');
    });
    const at = [q.x + q.ux * s.at[0] + q.vx * s.at[1], q.z + q.uz * s.at[0] + q.vz * s.at[1]] as const;
    await load(`&at=${at.map((v) => v.toFixed(0)).join(',')}`);
    await page.getByRole('button', { name: t('title.start') }).click();
    await page.evaluate(
      ({ s, q, at }) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game: g, view } = a;
        a.advance(0.5, 1 / 30, false);
        g.update = () => {};
        g.time = s.time ?? 30;
        view.clock = s.work ?? 3;
        [g.hole.x, g.hole.z] = at;
        g.hole.r = view.camR = s.r;
        for (const c of g.world.chunks.values()) for (const o of [...c.objs]) if (o) g.world.destroy(o);
        for (const o of [...g.world.strays]) g.world.destroy(o);
        for (const [key, u, v, turn, tint] of s.put) {
          const { arch } = view.stage.pools.find((p) => p.arch.key === key)!;
          // 0 faces the sea, 1 along the quay, 3 back along it.
          const yaw = turn ? Math.atan2(q.ux, q.uz) + (turn === 3 ? Math.PI : 0) : Math.atan2(q.vx, q.vz);
          g.world.abandon(g.world.spawn(arch, q.x + q.ux * u + q.vx * v, q.z + q.uz * u + q.vz * v, yaw, 1, 1, 1, tint ?? 0xffffff, 0));
        }
        document.head.insertAdjacentHTML('beforeend', '<style>body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }</style>');
        view.render(g, 0);
      },
      { s, q, at },
    );
    await page.waitForTimeout(500);
    await page.screenshot({ path: `shots/ships-${s.name}.png` });
    await context.close();
    expect(errors).toEqual([]);
  });
}
