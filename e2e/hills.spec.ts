/**
 * Pictures and numbers of the hills, the mountains and the water, in the same city as the other
 * pictures. Every picture is a moment of a real run: the hole is put down, plays by the rules
 * and is drawn.
 */
import { expect, test } from '@playwright/test';
import { t } from './words';
import { places } from './places';

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

interface Shot {
  name: string;
  /** A place of the city, see places.ts. */
  at: string;
  size?: { width: number; height: number };
  mass?: number;
  /** Steers in these directions for so many seconds. */
  go?: [number, number, number][];
  /** Waits on the spot instead, with the streets alive. */
  wait?: number;
  clock?: number;
  /** Puts the hole next to the closest one of these and takes the picture while it goes down. */
  eats?: string;
}

// From 'flank' the summit lies to the west, so uphill is to the left.
const SHOTS: Shot[] = [
  { name: 'hill-gentle', at: 'hill', mass: 60, go: [[0, 1, 4]] },
  { name: 'hill-street', at: 'hill', mass: 700, go: [[0, -1, 4]] },
  { name: 'hill-street-wide', at: 'hill', mass: 700, size: LANDSCAPE, go: [[1, 0, 3]] },
  { name: 'hill-oldtown', at: 'hill-oldtown', mass: 4000, go: [[0, 1, 4]] },
  { name: 'hill-suburbs', at: 'hill-suburbs', mass: 300, go: [[1, 0, 3]] },
  { name: 'steep-up', at: 'flank', mass: 300, go: [[-1, 0, 4]] },
  { name: 'steep-across', at: 'flank', mass: 900, go: [[0, 1, 4]] },
  { name: 'steep-wide', at: 'flank', mass: 900, size: LANDSCAPE, go: [[-1, 0, 3]] },
  { name: 'summit', at: 'summit', mass: 900, go: [[0, -1, 1]] },
  { name: 'summit-wide', at: 'summit', mass: 3000, size: LANDSCAPE, go: [[0, -1, 1]] },
  { name: 'foot', at: 'foot', mass: 1500, go: [[0, -1, 3]] },
  { name: 'flank-small', at: 'flank', mass: 80, wait: 2 },
  { name: 'fall-house', at: 'hill-suburbs', mass: 10500, eats: 'house' },
  { name: 'fall-truck', at: 'industrial', mass: 1900, eats: 'truck' },
  { name: 'fall-rowhouse', at: 'oldtown', mass: 9000, eats: 'rowhouse' },
  { name: 'fall-crag', at: 'flank', mass: 4500, eats: 'crag' },
  { name: 'hill-night', at: 'hill', mass: 500, clock: 130, go: [[0, -1, 3]] },
  { name: 'steep-night', at: 'flank', mass: 500, clock: 130, wait: 2 },
  { name: 'hill-huge', at: 'hill', mass: 20000, go: [[0, 1, 4]] },
  { name: 'steep-huge', at: 'flank', mass: 20000, go: [[-0.7, 0.7, 4]] },
  { name: 'steep-huge-wide', at: 'flank', mass: 20000, size: LANDSCAPE, go: [[-0.7, 0.7, 4]] },
  { name: 'flat', at: 'flat', mass: 300, go: [[1, 0, 3]] },
  { name: 'flat-huge', at: 'flat', mass: 20000, go: [[1, 0, 3]] },
  { name: 'shore', at: 'shore-edge', mass: 60, wait: 1 },
  { name: 'shore-mid', at: 'shore-edge', mass: 900, wait: 1.5 },
  { name: 'shore-wide', at: 'shore-edge', mass: 900, size: LANDSCAPE, wait: 1 },
  { name: 'shore-huge', at: 'shore-edge', mass: 20000, wait: 1 },
  { name: 'shore-night', at: 'shore-edge', mass: 900, clock: 130, wait: 1.5 },
  { name: 'open-small', at: 'open', mass: 60, wait: 2 },
  { name: 'open-mid', at: 'open', mass: 900, go: [[1, 0, 2]] },
  { name: 'open-wide', at: 'open', mass: 3000, size: LANDSCAPE, go: [[1, 0, 2]] },
  { name: 'open-huge', at: 'open', mass: 20000, go: [[1, 0, 2]] },
  { name: 'sea-ships', at: 'offing', mass: 6000, wait: 12 },
  { name: 'sea-wide', at: 'offing', mass: 20000, size: LANDSCAPE, wait: 12 },
  { name: 'sea-small', at: 'offing', mass: 60, go: [[1, 0, 2]] },
  { name: 'lake', at: 'lake', mass: 900, wait: 8 },
  { name: 'lake-small', at: 'lake', mass: 60, wait: 4 },
  { name: 'lake-night', at: 'lake', mass: 3000, clock: 130, wait: 8 },
  { name: 'river', at: 'river', mass: 900, wait: 8 },
  { name: 'harbour-ships', at: 'roads', mass: 6000, wait: 12 },
  { name: 'fall-ferry', at: 'offing', mass: 30000, eats: 'ferry' },
  { name: 'fall-sailboat', at: 'lake', mass: 900, eats: 'sailboat' },
  { name: 'fall-boat', at: 'quay', mass: 1500, eats: 'boat' },
  { name: 'quay', at: 'quay', mass: 900, wait: 1 },
  { name: 'bridge', at: 'bridge', mass: 900, wait: 1 },
  { name: 'joint-dirt', at: 'dirt', mass: 700, wait: 0.2 },
  { name: 'joint-dirt-huge', at: 'dirt', mass: 12000, wait: 0.2 },
  { name: 'joint-dirt-huge-wide', at: 'dirt', mass: 40000, size: LANDSCAPE, wait: 0.2 },
  { name: 'joint-rail-huge-wide', at: 'crossing', mass: 40000, size: LANDSCAPE, wait: 0.2 },
  { name: 'joint-bridge-huge-wide', at: 'bridge', mass: 40000, size: LANDSCAPE, wait: 0.2 },
  { name: 'joint-quay-huge-wide', at: 'quay', mass: 40000, size: LANDSCAPE, wait: 0.2 },
  { name: 'farm-yard', at: 'by-barn', mass: 300, wait: 2 },
  { name: 'farm-yard-wide', at: 'by-barn', mass: 2500, size: LANDSCAPE, wait: 2 },
  { name: 'farm-herd', at: 'by-cow', mass: 60, wait: 1 },
  { name: 'farm-sheep', at: 'by-sheep', mass: 300, wait: 1 },
  { name: 'farm-wheat', at: 'by-harvester', mass: 900, wait: 2 },
  { name: 'farm-orchard', at: 'by-appletree', mass: 900, size: LANDSCAPE, wait: 1 },
  { name: 'farm-beds', at: 'by-sprinkler', mass: 60, wait: 1 },
  { name: 'farm-mill', at: 'by-windmill', mass: 900, wait: 1 },
  { name: 'farm-huge-wide', at: 'by-harvester', mass: 20000, size: LANDSCAPE, wait: 1 },
  { name: 'camp-night', at: 'by-campfire', mass: 60, clock: 130, wait: 1 },
  { name: 'camp-day', at: 'by-campfire', mass: 300, wait: 1 },
  { name: 'end-road', at: 'road-end', mass: 60, wait: 1 },
  { name: 'end-road-wide', at: 'road-end', mass: 900, size: LANDSCAPE, wait: 1 },
  { name: 'end-rail', at: 'rail-end', mass: 60, wait: 1 },
  { name: 'end-rail-wide', at: 'rail-end', mass: 900, size: LANDSCAPE, wait: 1 },
];

const only = process.env['SHOT']?.split(',');

interface Hooks {
  game: {
    time: number;
    mass: number;
    choice: string[] | null;
    choose(k: string): void;
    update(dt: number, x: number, z: number): void;
    hole: { x: number; z: number; r: number };
    traffic: { cars: { active: boolean; obj: Thing }[] };
    boats: { list: { active: boolean; obj: Thing }[]; put(kind: string, x: number, z: number, yaw: number): unknown };
    world: { chunks: Map<number, { objs: (Thing | null)[] }> };
    bodies: { list: { active: boolean; obj: Thing }[] };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
  stats(): Record<string, number>;
}
interface Thing {
  arch: { key: string; h: number };
  need: number;
  reach: number;
  sy: number;
  x: number;
  y: number;
  z: number;
}

for (const s of SHOTS) {
  if (only && !only.some((k) => s.name.startsWith(k))) continue;
  test(`hills ${s.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: s.size ?? PORTRAIT, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.goto('./?debug&nosw&fixed&seed=7');
    const at = (await places(page, [s.at]))[s.at]!;
    const query = new URLSearchParams({ debug: '', nosw: '', fixed: '', seed: '7', at: at.join(','), mass: String(s.mass ?? 100) });
    await page.goto(`./?${query}`);
    await page.waitForFunction(() => 'abyss' in window);
    await page.getByRole('button', { name: t('title.start') }).click();
    const found = await page.evaluate((o) => {
      const a = (window as never as { abyss: Hooks }).abyss;
      // From here on only this script moves the city.
      window.requestAnimationFrame = () => 0;
      const g = a.game;
      const run = (x: number, z: number, seconds: number): void => {
        for (let t = 0; t < seconds; t += 1 / 30) {
          if (g.choice) g.choose(g.choice[0]!);
          g.update(1 / 30, x, z);
          // The camera follows every step, as it would in the game.
          if (Math.round(t * 30) % 6 === 0) a.advance(0, 0.2);
        }
      };
      if (o.clock !== undefined) g.time = o.clock;
      let done = true;
      if (o.eats) {
        run(0, 0, 2);
        const all: Thing[] = [];
        for (const c of g.world.chunks.values()) for (const k of c.objs) if (k) all.push(k);
        for (const c of g.traffic.cars) if (c.active) all.push(c.obj);
        // Not every kind of ship is always around.
        if (o.eats === 'ferry') g.boats.put('ferry', g.hole.x, g.hole.z - 45, 1.5);
        for (const b of g.boats.list) if (b.active) all.push(b.obj);
        const what = all.filter((k) => k.arch.key === o.eats).sort((p, q) => Math.hypot(p.x - g.hole.x, p.z - g.hole.z) - Math.hypot(q.x - g.hole.x, q.z - g.hole.z))[0];
        done = what !== undefined;
        if (what) {
          const { key } = what.arch;
          g.hole.x = what.x;
          g.hole.z = what.z + what.reach + g.hole.r * 1.2;
          run(0, 0, 0.1);
          done = false;
          for (let k = 0; k < 600 && !done && what.arch.key === key; k++) {
            if (g.choice) g.choose(g.choice[0]!);
            const dx = what.x - g.hole.x;
            const dz = what.z - g.hole.z;
            const d = Math.hypot(dx, dz) || 1;
            g.update(1 / 60, (dx / d) * 0.6, (dz / d) * 0.6);
            if (k % 6 === 0) a.advance(0, 0.1);
            done = what.y < -what.arch.h * what.sy * 0.22;
          }
        }
      }
      for (const [x, z, t] of o.go ?? []) run(x, z, t);
      if (o.wait) run(0, 0, o.wait);
      a.advance(0, 1 / 30);
      return done;
    }, s);
    await page.screenshot({ path: `shots/${s.name}.png` });
    const stats = await page.evaluate(() => {
      const memory = (performance as never as { memory?: { usedJSHeapSize: number } }).memory;
      return { ...(window as never as { abyss: Hooks }).abyss.stats(), heap: Math.round((memory?.usedJSHeapSize ?? 0) / 1048576) };
    });
    console.log(s.name, at.join(','), JSON.stringify(stats));
    expect(found, `a ${s.eats ?? 'thing'} went down`).toBe(true);
    expect(errors).toEqual([]);
    await context.close();
  });
}
