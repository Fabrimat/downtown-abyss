/** Pictures of the ambulance, the police and the fire engine at work, of the survey crawler and of the harbour tender. */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';
import { places } from './places';

interface Obj {
  x: number;
  z: number;
  arch: { key: string };
}
interface Car {
  active: boolean;
  turn: number;
  route: object | null;
  crash: number;
  v: number;
  obj: Obj;
  duty: { x: number; z: number; there: boolean } | null;
}
interface Hooks {
  game: {
    attention: number;
    hunger: number;
    time: number;
    mass: number;
    choice: unknown[] | null;
    hole: Obj;
    lens: { sees(x: number, z: number, r: number, h: number): boolean };
    traffic: { cars: Car[] };
    world: { chunks: Map<number, { objs: (Obj | null)[] }> };
    services: { fires: { active: boolean; lit: boolean; heat: number; x: number; z: number; hose: object | null }[]; collapse(o: unknown): void };
    field: { ring: { phase: string; t: number }; rover: { obj: Obj | null } };
    tender: { plug: { phase: string; t: number }; boat: { obj: Obj } | null };
    choose(m: unknown): void;
  };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
declare const window: { abyss: Hooks };

const only = process.env['SCENE']?.split(',');

async function open(page: Page, at: string, mass: number, clock: number, errors: string[]): Promise<void> {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  await page.addInitScript(() => localStorage.setItem('downtown-abyss', JSON.stringify({ version: 1, taught: true })));
  await page.goto(`./?debug&nosw&fixed=high&seed=7&mass=${mass}${at}`);
  await page.waitForFunction(() => 'abyss' in window);
  await page.getByRole('button', { name: t('title.start') }).click();
  await page.evaluate((t) => void (window.abyss.game.time = t), clock);
}

/** Plays until `what` (the text of a function) says so, and takes a picture. Returns whether it came to that. */
async function until(page: Page, name: string, what: string, attention: number, mass: number, seconds = 90): Promise<void> {
  const found = await page.evaluate(
    ([test, level, weight, time]) => {
      const { abyss } = window;
      const ready = (0, eval)(`(${test})`) as (g: Hooks['game']) => boolean;
      for (let t = 0; t < time; t += 1 / 30) {
        const { game } = abyss;
        if (ready(game)) {
          // Let markers, flames and tape grow to their size on the screen.
          for (let k = 0; k < 3; k++) abyss.advance(0.034, 0.033);
          return true;
        }
        game.attention = level;
        game.hunger = 90;
        game.mass = weight;
        abyss.advance(0.033, 0.033, false);
        if (game.choice) game.choose(game.choice[0]);
      }
      return false;
    },
    [what, attention, mass, seconds] as const,
  );
  if (!found) {
    // What the picture would have shown, for whoever has to find out why.
    await page.evaluate(() => window.abyss.advance(0.034, 0.033));
    await page.screenshot({ path: `shots/sirens-${name}-missed.png` });
    const state = await page.evaluate(() => {
      const { game } = window.abyss;
      return game.traffic.cars.filter((c) => c.active && (c.duty || c.crash > 0)).map((c) => [c.obj.arch.key, Math.round(c.obj.x - game.hole.x), Math.round(c.obj.z - game.hole.z), c.v.toFixed(1), c.crash.toFixed(1), c.duty?.there, game.lens.sees(c.obj.x, c.obj.z, 0, 1)].join(' '));
    });
    console.log(name, state.join(' | ') || 'nobody');
  }
  expect(found, name).toBe(true);
  await page.screenshot({ path: `shots/sirens-${name}.png` });
}

const near = (key: string, there: boolean): string => `(g) => g.traffic.cars.some((c) => c.active && c.duty${there ? ' && c.duty.there' : ''} && c.obj.arch.key === '${key}' && g.lens.sees(c.obj.x, c.obj.z, -2, 1))`;

const SCENES: Record<string, (page: Page, errors: string[]) => Promise<void>> = {
  accident: async (page, errors) => {
    await open(page, '', 60, 20, errors);
    const crash = `(g) => { const c = g.traffic.cars.find((k) => k.active && k.turn < 0 && !k.route && !k.duty && Math.hypot(k.obj.x - g.hole.x, k.obj.z - g.hole.z) > 9 && g.lens.sees(k.obj.x, k.obj.z, -3, 1)); if (!c) return false; c.crash = 14; c.v = 0; return true; }`;
    await until(page, 'accident-0', crash, 0, 60);
    // One that cannot get through goes home. Then somebody else has an accident.
    const again = (there: boolean): string => `(g) => { if (!g.traffic.cars.some((c) => c.active && (c.duty || c.crash > 0))) (${crash})(g); return (${near('ambulance', there)})(g); }`;
    await until(page, 'accident-1', again(false), 0, 60, 180);
    await until(page, 'accident-2', again(true), 0, 60, 180);
  },
  police: async (page, errors) => {
    await open(page, '', 200, 130, errors);
    await until(page, 'police-0', near('police', false), 3, 200);
    await until(page, 'police-1', near('police', true), 3, 200, 180);
  },
  fire: async (page, errors) => {
    await open(page, '', 1400, 120, errors);
    await page.evaluate(() => {
      const { game } = window.abyss;
      const { hole } = game;
      let best: Obj | null = null;
      for (const c of game.world.chunks.values()) {
        for (const o of c.objs) {
          if (!o || (o.arch as unknown as { cat: string }).cat !== 'buildings') continue;
          const d = Math.hypot(o.x - hole.x, o.z - hole.z);
          if (d > 14 && d < 30 && (!best || d < Math.hypot(best.x - hole.x, best.z - hole.z))) best = o;
        }
      }
      const land = game.world as unknown as { destroy(o: Obj): void };
      for (let k = 0; k < 40 && !game.services.fires.some((f) => f.active); k++) game.services.collapse(best);
      land.destroy(best!);
    });
    await until(page, 'fire-0', '(g) => g.services.fires.some((f) => f.active && f.lit && f.heat > 0.95)', 0, 1400, 20);
    await until(page, 'fire-1', '(g) => g.services.fires.some((f) => f.active && f.hose && f.heat < 0.8)', 0, 1400, 60);
  },
  crawler: async (page, errors) => {
    const at = await place(page, 'fields');
    await open(page, at, 200, 20, errors);
    await until(page, 'crawler-0', "(g) => g.field.ring.phase === 'mark' && g.field.ring.t < 1", 3, 200);
    await until(page, 'crawler-1', "(g) => g.field.ring.phase === 'shoot'", 3, 200, 5);
    await until(page, 'crawler-2', "(g) => g.field.ring.phase === 'taped'", 3, 200, 5);
  },
  tender: async (page, errors) => {
    const at = await place(page, 'offing');
    await open(page, at, 200, 20, errors);
    await until(page, 'tender-0', "(g) => g.tender.plug.phase === 'aim' && g.tender.plug.t < 1", 3, 200);
    await until(page, 'tender-1', "(g) => g.tender.plug.phase === 'swing' && g.tender.plug.t < 1.1", 3, 200, 5);
  },
};

async function place(page: Page, name: string): Promise<string> {
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  return `&at=${(await places(page, [name]))[name]!.map((v) => v.toFixed(0)).join(',')}`;
}

for (const [name, run] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue;
  test(`sirens: ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    const errors: string[] = [];
    await run(page, errors);
    expect(errors).toEqual([]);
    await context.close();
  });
}
