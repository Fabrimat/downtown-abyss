/** The soft patches on the ground: under round and square things, and under a lid on its way down. Output goes to shots/patches-*.png. */
import { expect, test } from '@playwright/test';

interface Thing {
  arch: { key: string };
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    attention: number;
    choice: unknown;
    hole: { x: number; z: number; r: number };
    crews: { lid: { phase: string; hy: number; hx: number; hz: number } };
    world: { chunks: Map<number, { objs: (Thing | null)[] }>; strays: Thing[]; spawn(...a: unknown[]): Thing; destroy(o: Thing): void };
    decline(): void;
  };
  view: { stage: { pools: { arch: { key: string } }[] } };
  advance(s: number, dt: number, draw: boolean): void;
}

const ROW = ['lid', 'barrel', 'bin', 'parasol', 'table', 'fountain', 'bollard', 'crate', 'bike', 'bench', 'gazebo', 'silo', 'tank', 'log', 'rock', 'tree'];

test('soft patches', async ({ page }) => {
  test.setTimeout(280_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?debug&nosw&fixed=high&seed=1&season=summer&mass=9000');
  await page.getByRole('button', { name: 'Open up' }).click();
  await page.waitForFunction(() => 'abyss' in window);
  await page.evaluate((row) => {
    const { game, view, advance } = (window as unknown as { abyss: Hook }).abyss;
    for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o) game.world.destroy(o);
    for (const o of [...game.world.strays]) game.world.destroy(o);
    const { x, z, r } = game.hole;
    row.forEach((key, k) => {
      const { arch } = view.stage.pools.find((p) => p.arch.key === key)!;
      const a = (k / row.length) * Math.PI * 2;
      game.world.spawn(arch, x + Math.cos(a) * (r + 13), z + Math.sin(a) * (r + 9), 0, 1, 1, 1, 0xffffff, 0);
    });
    advance(0.1, 1 / 30, true);
  }, ROW);
  await page.screenshot({ path: 'shots/patches-row.png' });
  for (const phase of ['idle', 'fall']) {
    const seen = await page.evaluate((want) => {
      const { game, advance } = (window as unknown as { abyss: Hook }).abyss;
      const { lid } = game.crews;
      for (let k = 0; k < 3000; k++) {
        game.attention = 4;
        game.hunger = 100;
        if (game.choice) game.decline();
        advance(1 / 30, 1 / 30, false);
        const near = Math.hypot(lid.hx - game.hole.x, lid.hz - game.hole.z) < 26;
        if (lid.phase === want && near && (want !== 'fall' || lid.hy < 9)) break;
      }
      advance(1 / 60, 1 / 60, true);
      return `${lid.phase} ${lid.hy.toFixed(1)}`;
    }, phase);
    expect(seen).toContain(phase);
    await page.screenshot({ path: `shots/patches-${phase}.png` });
  }
});
