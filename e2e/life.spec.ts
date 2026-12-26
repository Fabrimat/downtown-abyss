/**
 * Short picture series of the living city: crossings, accidents, buses, stations and freight.
 * Output goes to shots/life-*.png, one frame after the other. LIFE picks some of the scenes.
 */
import { expect, test } from '@playwright/test';
import { places } from './places';

type Scene = 'crossing' | 'accident' | 'bus' | 'station' | 'freight' | 'spill';

const SCENES: { name: Scene; frames: number; every: number; mass: number }[] = [
  { name: 'crossing', frames: 4, every: 1.6, mass: 14 },
  { name: 'accident', frames: 6, every: 0.2, mass: 14 },
  { name: 'bus', frames: 6, every: 1.6, mass: 14 },
  { name: 'station', frames: 6, every: 2, mass: 14 },
  { name: 'freight', frames: 4, every: 0.7, mass: 700 },
  { name: 'spill', frames: 5, every: 0.7, mass: 5200 },
];

interface Obj {
  x: number;
  z: number;
}
interface Halt {
  waiting: boolean;
}
interface Train {
  active: boolean;
  kind: string;
  dwell: number;
  runaway: boolean;
  cars: Obj[];
  loads: Obj[];
}
interface Hook {
  game: {
    hole: Obj & { r: number };
    mass: number;
    range: number;
    attention: number;
    choice: unknown;
    time: number;
    seed: number;
    people: { list: { active: boolean; over: object | null; mode: string; obj: Obj }[]; onKnock(x: number, z: number): void };
    traffic: { cars: { active: boolean; dwell: number; halt: Halt | null; obj: Obj }[] };
    trains: { list: Train[] };
  };
  view: { reset(g: unknown): void; render(g: unknown, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const only = process.env['LIFE']?.split(',');

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`life: ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 520, height: 620 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`./?debug&nosw&fixed&seed=7&mass=${s.mass}`);
    // Rail scenes start next to the closest station.
    const rail = s.name === 'station' || s.name === 'freight' || s.name === 'spill';
    const start = rail ? (await places(page, ['station']))['station']! : null;
    await page.getByText('Hunger', { exact: true }).click();
    await page.getByRole('button', { name: 'Open up' }).click();
    const found = await page.evaluate(([scene, at]) => {
      const a = (window as never as { abyss: Hook }).abyss;
      const g = a.game;
      const still = g.mass;
      const step = (): void => {
        // The camera keeps its height, and the hole stays out of it.
        g.mass = still;
        g.choice = null;
        g.attention = 0;
        a.advance(1 / 30, 1 / 30, false);
      };
      const go = (x: number, z: number): void => {
        g.hole.x = x;
        g.hole.z = z;
      };
      if (at) go(at[0], at[1]);
      let hit: Obj | null = null;
      const knock = g.people.onKnock;
      g.people.onKnock = (x, z) => {
        knock(x, z);
        hit = { x, z };
      };
      for (let k = 0; k < 30 * 240; k++) {
        step();
        const near = (o: Obj): boolean => Math.hypot(o.x - g.hole.x, o.z - g.hole.z) < g.range * 0.9;
        if (scene === 'accident' && hit && near(hit)) return go((hit as Obj).x - 2, (hit as Obj).z + 9), true;
        if (scene === 'crossing') {
          const list = g.people.list.filter((w) => w.active && w.over && w.mode === 'walk' && near(w.obj));
          for (const w of list) if (list.filter((q) => Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z) < 14).length > 2) return go(w.obj.x + 9, w.obj.z + 12), true;
        }
        if (scene === 'bus') for (const c of g.traffic.cars) if (c.active && c.dwell > 0 && c.dwell < 0.3 && c.halt!.waiting && near(c.obj)) return go(c.obj.x + 7, c.obj.z + 11), true;
        for (const t of g.trains.list) {
          if (!t.active) continue;
          const [head, next] = t.cars as [Obj, Obj];
          // One car length along the track, whichever way it runs here.
          const d = Math.hypot(head.x - next.x, head.z - next.z) || 1;
          const [dx, dz] = [(head.x - next.x) / d, (head.z - next.z) / d];
          // Just south of the train, so that it stands above the hole in the picture.
          const south = dx < 0 ? -10 : 10;
          if (scene === 'station' && t.dwell > 0 && t.dwell < 0.3) return go(next.x - dz * south, next.z + dx * south), true;
          if ((scene === 'freight' || scene === 'spill') && t.kind === 'freight' && !t.runaway && near(t.cars[3]!)) {
            const o = t.cars[4]!;
            const side = scene === 'spill' ? 0 : 2.5;
            return go(o.x + dx * 3 - dz * side, o.z + dz * 3 + dx * side), true;
          }
        }
        // Wander along a road until it happens.
        if (!at && k % 1500 === 1499) go(g.hole.x + 56 * 3, g.hole.z);
      }
      return false;
    }, [s.name, start] as const);
    expect(found, 'the scene took place').toBe(true);
    // The script chooses nothing, so the level cards would stay in front of every picture.
    await page.addStyleTag({ content: '.screen { display: none !important }' });
    for (let k = 0; k < s.frames; k++) {
      await page.evaluate(
        ([first, every]) => {
          const a = (window as never as { abyss: Hook }).abyss;
          const { mass } = a.game;
          if (first) {
            a.view.reset(a.game);
            a.view.render(a.game, 1 / 60);
          } else
            for (let t = 0; t < every; t += 1 / 30) {
              a.game.mass = mass;
              a.game.choice = null;
              a.game.attention = 0;
              a.advance(1 / 30, 1 / 30, false);
            }
          a.view.render(a.game, 1 / 60);
        },
        [k === 0, s.every] as const,
      );
      await page.screenshot({ path: `shots/life-${s.name}-${k}.png` });
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}
