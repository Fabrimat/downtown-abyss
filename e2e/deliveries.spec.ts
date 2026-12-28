/**
 * Those who bring things to a door, one picture after the other: on the road, at the kerb, at the door, and what falls
 * out when the vehicle is pushed over. Every vehicle by day, and by night those that are still out then.
 * One car has somebody in it who stays there: its lamps are off all the same.
 * Output goes to shots/deliveries-*.png. DELIVERIES=van,cycle picks some of the vehicles.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';

interface Obj {
  x: number;
  z: number;
  arch: { key: string };
  riders: number;
}
interface Ride {
  active: boolean;
  obj: Obj;
  fresh: boolean;
}
interface Round {
  phase: string;
  ride: Ride;
  obj: Obj;
  yard: boolean;
  load: number;
  door: { nx: number; nz: number } | null;
}
interface Hook {
  game: {
    hole: { x: number; z: number };
    mass: number;
    range: number;
    attention: number;
    choice: unknown;
    time: number;
    dayPhase: number;
    deliveries: { rounds: Round[] };
    traffic: { cars: Ride[]; shove(o: Obj, vx: number, vz: number): void };
  };
  view: { reset(g: unknown): void; render(g: unknown, dt: number): void };
  advance(s: number, dt?: number, draw?: boolean): void;
}

/** Everything that brings something, and the part of the day: 0.25 is noon, and at 0.65 it is dark and people still eat. Post only comes by day. */
const VEHICLES = ['delivery', 'cycle', 'cargobike', 'car', 'van', 'postvan'];
const LIGHTS = { day: 0.25, night: 0.65 } as const;
const PHASES = ['stop', 'off', 'door'] as const;
const MASS = 14;

const only = process.env['DELIVERIES']?.split(',');

for (const key of VEHICLES) {
  if (only && !only.includes(key)) continue;
  for (const [light, time, company] of [['day', LIGHTS.day, false], ['night', LIGHTS.night, false], ['night', LIGHTS.night, true]] as const) {
    if (light === 'night' && (key === 'postvan' || key === 'van' || key === 'cargobike')) continue;
    if (company && key !== 'car') continue;
    const name = company ? `${key}-company` : key;
    test(`deliveries: ${key} by ${light}${company ? ', with a passenger' : ''}`, async ({ browser }) => {
      test.setTimeout(400_000);
      const context = await browser.newContext({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`./?debug&nosw&fixed&seed=8&mass=${MASS}`);
      await page.getByText(t('title.hunger'), { exact: true }).click();
      await page.getByRole('button', { name: t('title.start') }).click();
      // The script chooses nothing, so the level cards would stay in front of every picture.
      await page.addStyleTag({ content: '.screen, .hud { display: none !important }' });

      /** Goes on until the one in the picture has got that far. The first time it looks for one. */
      const until = (phase: string): Promise<boolean> =>
        page.evaluate(
          ([key, time, phase, mass, company]) => {
            const a = (window as never as { abyss: Hook & { one?: Round } }).abyss;
            const g = a.game;
            for (let k = 0; k < 30 * 1500; k++) {
              g.mass = mass;
              g.choice = null;
              g.attention = 0;
              // Nine seconds go by, and then it is the next day. With a new day in every step no traffic light would make sense.
              const late = (g.dayPhase - time + 1) % 1;
              if (late > 0.05) g.time += (1 - late) * 180;
              // Few of them bring something, and each is asked only once. Here they are asked until one does.
              if (!a.one) for (const c of g.traffic.cars) if (c.active && c.obj.arch.key === key && !g.deliveries.rounds.some((r) => r.ride === c)) c.fresh = true;
              a.advance(1 / 30, 1 / 30, false);
              // Its door has to look to the south, or the house hides it.
              a.one ??= g.deliveries.rounds.find((r) => r.phase === 'stop' && r.obj.arch.key === key && !r.yard && r.door !== null && r.door.nz > 0.4 && Math.hypot(r.obj.x - g.hole.x, r.obj.z - g.hole.z) < g.range * 0.9);
              if (!a.one) {
                // Nobody here: on to another part of the city.
                if (k % 1500 === 1499) g.hole.x += 56 * 3;
                continue;
              }
              if (company && a.one.phase === 'stop') a.one.obj.riders = 2;
              // Nobody stops close to the hole. Once they are off it may come nearer, so that the door is in the picture.
              g.hole.x = a.one.obj.x + 2;
              g.hole.z = a.one.obj.z + (a.one.phase === 'stop' ? 14.5 : 10.5);
              if (a.one.phase === phase) {
                a.view.reset(g);
                a.view.render(g, 1 / 60);
                return true;
              }
            }
            return false;
          },
          [key, time, phase, MASS, company] as const,
        );
      for (const [k, phase] of PHASES.entries()) {
        expect(await until(phase), `somebody gets as far as "${phase}"`).toBe(true);
        if (company) expect(await page.evaluate(() => (window as never as { abyss: { one: Round } }).abyss.one.obj.riders), 'who is in the car').toBe(phase === 'stop' ? 2 : 1);
        await page.screenshot({ path: `shots/deliveries-${name}-${light}-${k}-${phase}.png` });
      }
      // And over it goes.
      await page.evaluate((time) => {
        const a = (window as never as { abyss: Hook & { one: Round } }).abyss;
        a.game.traffic.shove(a.one.obj, 3, 5);
        for (let k = 0; k < 30; k++) {
          a.game.time += ((time - a.game.dayPhase + 1) % 1) * 180;
          a.advance(1 / 30, 1 / 30, false);
        }
        a.view.render(a.game, 1 / 60);
      }, time);
      await page.screenshot({ path: `shots/deliveries-${name}-${light}-3-fallen.png` });
      expect(errors).toEqual([]);
      await context.close();
    });
  }
}
