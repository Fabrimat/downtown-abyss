/**
 * What a small town is proud of: the ball of wool, the cuckoo clock, the dominoes, the pan, the gnomes, the house on its
 * roof and the smallest museum, before and during their moment.
 * Output goes to shots/odd-*.png. SCENE=wool,row picks some of them, SEED=11 another city.
 */
import { expect, test } from '@playwright/test';
import { WORLD } from '../src/save';

const SEED = Number(process.env['SEED'] ?? 1);
const only = process.env['SCENE']?.split(',');

type Kind = 'wool' | 'cuckoo' | 'domino' | 'pan' | 'gnome' | 'topsy' | 'tiny';

interface Scene {
  name: string;
  kind: Kind;
  mass: number;
  clock: number;
  season: string;
  size: { width: number; height: number };
  /** Where the hole is: metres along the road and into the place. */
  by: [number, number];
  /** Where it goes after the first picture, or that it goes after the ball, and the seconds after that at which there are more. */
  then?: [number, number] | 'after';
  at?: number[];
  /** Metres between the camera and the hole, for a picture of the place as a whole. Otherwise as in the game. */
  far?: number;
}

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const SCENES: Scene[] = [
  { name: 'wool', kind: 'wool', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 10], far: 62 },
  { name: 'wool-rolls', kind: 'wool', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [14, 24], then: 'after', at: [1.5, 4, 8, 16] },
  { name: 'wool-night', kind: 'wool', mass: 60, clock: 135, season: 'autumn', size: WIDE, by: [0, 10], far: 62 },
  { name: 'wool-phone', kind: 'wool', mass: 60, clock: 30, season: 'spring', size: PHONE, by: [14, 24], then: 'after', at: [4] },
  { name: 'cuckoo', kind: 'cuckoo', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [2, 6], far: 58 },
  { name: 'cuckoo-calls', kind: 'cuckoo', mass: 700, clock: 30, season: 'summer', size: WIDE, by: [0, 2], then: [6.4, 8], at: [1, 1.2, 6.5] },
  { name: 'cuckoo-falls', kind: 'cuckoo', mass: 9000, clock: 30, season: 'summer', size: WIDE, by: [0, -12], then: [6.4, 14], at: [0.6, 1.2, 1.8] },
  { name: 'cuckoo-night', kind: 'cuckoo', mass: 60, clock: 135, season: 'winter', size: WIDE, by: [2, 6], far: 58 },
  { name: 'row', kind: 'domino', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [-8, 3], far: 60 },
  { name: 'row-falls', kind: 'domino', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [-8, 3], far: 60, then: [2.2, 4.4], at: [1.5, 4, 6, 8, 12] },
  { name: 'row-night', kind: 'domino', mass: 60, clock: 135, season: 'autumn', size: WIDE, by: [-8, 3], far: 60 },
  { name: 'pan', kind: 'pan', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 3], far: 52 },
  { name: 'pan-flips', kind: 'pan', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 3], then: [9.9, 12.6], at: [0.4, 1.1, 1.8, 3.2] },
  { name: 'pan-night', kind: 'pan', mass: 60, clock: 135, season: 'autumn', size: WIDE, by: [0, 3], far: 52 },
  { name: 'gnome', kind: 'gnome', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 3], far: 46 },
  { name: 'gnome-stares', kind: 'gnome', mass: 60, clock: 30, season: 'summer', size: PHONE, by: [0, 3], then: [-3, 15], at: [1, 5] },
  { name: 'gnome-falls', kind: 'gnome', mass: 9000, clock: 30, season: 'summer', size: WIDE, by: [0, -14], then: [7.6, 17], at: [0.5, 1, 2] },
  { name: 'gnome-night', kind: 'gnome', mass: 60, clock: 135, season: 'winter', size: WIDE, by: [0, 3], far: 46 },
  { name: 'topsy', kind: 'topsy', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 3], far: 54 },
  { name: 'topsy-turns', kind: 'topsy', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [0, 3], far: 54, then: [2.2, 14], at: [0.8, 1.5, 2, 4] },
  { name: 'topsy-night', kind: 'topsy', mass: 60, clock: 135, season: 'autumn', size: WIDE, by: [0, 3], far: 54 },
  { name: 'tiny', kind: 'tiny', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [-2, 2], far: 46 },
  { name: 'tiny-rings', kind: 'tiny', mass: 60, clock: 30, season: 'summer', size: WIDE, by: [-2, 2], then: [2.6, 15.6], at: [1.5, 4, 7] },
  { name: 'tiny-night', kind: 'tiny', mass: 60, clock: 135, season: 'winter', size: WIDE, by: [-2, 2], far: 46 },
];

interface Hook {
  game: {
    time: number;
    attention: number;
    hunger: number;
    lens: { wish: number; dist: number; jump(): void; follow(h: object, dt: number, aspect: number): void };
    hole: { x: number; z: number; vx: number; vz: number };
    oddities: { wool: { phase: string; ball: { x: number; z: number; sx: number } | null }; cuckoo: { phase: string }; dominoes: { phase: string }; pan: { phase: string }; gnomes: { phase: string }; topsy: { phase: string }; museum: { phase: string; out: number } };
    world: {
      odds: Partial<Record<Kind, { x: number; z: number; dx: number; dz: number }>>;
      cutter: { plan: { face(i: number, j: number): { net: { blocks: { odd?: { kind: Kind; x: number; z: number } }[] } } } };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, unknown>;
}

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`odd ${s.name}`, async ({ browser }) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ viewport: s.size, deviceScaleFactor: s.size === WIDE ? 1 : 2 });
    const page = await context.newPage();
    // For somebody new the hole eats nothing until it is steered.
    await page.addInitScript((world) => (localStorage['downtown-abyss'] ??= JSON.stringify({ version: 1, world, taught: true })), WORLD);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    const load = async (more: string): Promise<void> => {
      await page.goto(`./?debug&nosw&fixed&seed=${SEED}&lang=en${more}`);
      await page.waitForFunction(() => 'abyss' in window);
    };
    await load('');
    const at = await page.evaluate((kind) => {
      const { plan } = (window as never as { abyss: Hook }).abyss.game.world.cutter;
      for (let r = 0; r < 6; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) for (const b of plan.face(i, j).net.blocks) if (b.odd?.kind === kind) return [b.odd.x, b.odd.z] as const;
      return null;
    }, s.kind);
    expect(at, `there is a ${s.kind}`).not.toBeNull();
    // Not right there: the hole would begin its meal before the picture.
    await load(`&at=${(at![0] + 70).toFixed(0)},${at![1].toFixed(0)}&mass=${s.mass}&season=${s.season}`);
    await page.getByRole('button', { name: 'Open up' }).click();

    /** Goes on for so many seconds, with the hole held in its place, and takes a picture. */
    const go = async (seconds: number, by: [number, number] | 'after', shot: string): Promise<void> => {
      const now = await page.evaluate(
        ([time, clock, kind, to]) => {
          const { abyss } = window as never as { abyss: Hook };
          const { game } = abyss;
          for (let t = 0; t <= time; t += 1 / 30) {
            const q = game.world.odds[kind];
            const { ball } = game.oddities.wool;
            if (to === 'after') {
              // Behind it, at a distance.
              if (ball && Math.hypot(ball.x - game.hole.x, ball.z - game.hole.z) > 13) {
                const d = Math.hypot(ball.x - game.hole.x, ball.z - game.hole.z);
                Object.assign(game.hole, { x: ball.x + ((game.hole.x - ball.x) / d) * 13, z: ball.z + ((game.hole.z - ball.z) / d) * 13 });
              }
              Object.assign(game.hole, { vx: 0, vz: 0 });
            } else if (q) Object.assign(game.hole, { x: q.x + q.dx * to[0] - q.dz * to[1], z: q.z + q.dz * to[0] + q.dx * to[1], vx: 0, vz: 0 });
            game.time = Math.min(game.time, clock + 5);
            game.attention = Math.min(game.attention, 1);
            game.hunger = 90;
            abyss.advance(1 / 30, 1 / 30, false);
            // The camera goes along as if every step were drawn.
            game.lens.follow(game.hole, 1 / 30, innerWidth / innerHeight);
          }
          abyss.advance(0.04);
          const { wool, cuckoo, dominoes, pan, gnomes, topsy, museum } = game.oddities;
          return `${kind}: wool ${wool.phase} ${wool.ball?.sx.toFixed(2) ?? ''} cuckoo ${cuckoo.phase} dominoes ${dominoes.phase} pan ${pan.phase} gnomes ${gnomes.phase} topsy ${topsy.phase} museum ${museum.phase} ${museum.out} calls ${abyss.stats()['calls']} triangles ${abyss.stats()['triangles']}`;
        },
        [seconds, s.clock, s.kind, by] as const,
      );
      await page.waitForTimeout(400);
      await page.screenshot({ path: `shots/odd-${s.name}-${shot}.png` });
      console.log(s.name, shot, now);
    };
    await page.evaluate((clock) => void ((window as never as { abyss: Hook }).abyss.game.time = clock), s.clock);
    if (s.far) {
      await go(0.5, s.by, 'near');
      await page.evaluate((far) => {
        const { lens } = (window as never as { abyss: Hook }).abyss.game;
        lens.wish *= far / lens.dist;
        lens.jump();
      }, s.far);
    }
    await go(1, s.by, '0');
    let from = 0;
    for (const [k, t] of (s.at ?? []).entries()) {
      await go(t - from, s.then!, `${k + 1}`);
      from = t;
    }
    await context.close();
    expect(errors).toEqual([]);
  });
}
