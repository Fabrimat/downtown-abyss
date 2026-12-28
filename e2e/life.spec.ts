/**
 * Short picture series of the living city: crossings, accidents, buses, stations, freight and junctions without lights.
 * Output goes to shots/life-*.png, one frame after the other. LIFE picks some of the scenes.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';
import { places } from './places';

type Scene = 'crossing' | 'accident' | 'bus' | 'station' | 'freight' | 'spill' | 'dark';

const SCENES: { name: Scene; frames: number; every: number; mass: number }[] = [
  { name: 'crossing', frames: 4, every: 1.6, mass: 14 },
  { name: 'accident', frames: 6, every: 0.2, mass: 14 },
  { name: 'bus', frames: 6, every: 1.6, mass: 14 },
  { name: 'station', frames: 6, every: 2, mass: 14 },
  { name: 'freight', frames: 4, every: 0.7, mass: 700 },
  { name: 'spill', frames: 5, every: 0.7, mass: 5200 },
  { name: 'dark', frames: 5, every: 3, mass: 14 },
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
    traffic: { onCrash(x: number, z: number, v: number): void; cars: { active: boolean; dwell: number; halt: Halt | null; obj: Obj & { qy: number; qw: number } }[] };
    world: { destroy(o: Obj): void; chunks: Map<number, { objs: (Obj | null)[]; data: { signals: { item: number }[] } }> };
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
    // Some scenes need a particular place.
    const rail = s.name === 'station' || s.name === 'freight' || s.name === 'spill';
    const place = rail ? 'station' : s.name === 'bus' ? 'stop' : s.name === 'dark' ? 'lights' : null;
    const start = place ? (await places(page, [place]))[place]! : null;
    await page.getByRole('combobox', { name: t('mode.label') }).selectOption('sated');
    await page.getByRole('button', { name: t('title.start') }).click();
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
        if (scene === 'accident') hit = { x, z };
      };
      const crash = g.traffic.onCrash;
      g.traffic.onCrash = (x, z, v) => {
        crash(x, z, v);
        if (scene === 'dark') hit = { x, z };
      };
      for (let k = 0; k < 30 * 240; k++) {
        // As if every light around had been swallowed.
        if (scene === 'dark' && k % 30 === 0) for (const c of g.world.chunks.values()) for (const { item } of c.data.signals) if (c.objs[item]) g.world.destroy(c.objs[item]);
        step();
        const near = (o: Obj): boolean => Math.hypot(o.x - g.hole.x, o.z - g.hole.z) < g.range * 0.9;
        if (scene === 'accident' && hit && near(hit)) return go((hit as Obj).x - 2, (hit as Obj).z + 9), true;
        if (scene === 'dark' && hit && near(hit)) return go((hit as Obj).x + 2, (hit as Obj).z + 9), true;
        if (scene === 'crossing') {
          const list = g.people.list.filter((w) => w.active && w.over && w.mode === 'walk' && near(w.obj));
          for (const w of list) if (list.filter((q) => Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z) < 14).length > 2) return go(w.obj.x + 9, w.obj.z + 12), true;
        }
        if (scene === 'bus') for (const c of g.traffic.cars) if (c.active && c.dwell > 0 && c.dwell < 0.3 && c.halt?.waiting && near(c.obj)) {
          // Its stop has to be on the far side, or the bus and the houses hide it. Any closer and the driver would flee.
          const yaw = 2 * Math.atan2(c.obj.qy, c.obj.qw);
          if (Math.sin(yaw) < -0.6) return go(c.obj.x + 2, c.obj.z + 12.5), true;
        }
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
    await page.addStyleTag({ content: '.screen, .hud { display: none !important }' });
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
