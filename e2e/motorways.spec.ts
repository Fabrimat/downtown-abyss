/**
 * Pictures of motorways and expressways in the running game: the road, a bridge, a junction, and a bridge that falls.
 * Output goes to shots/motorways-*.png. SCENE=over,ramp picks some of them, SEED=13 another city.
 */
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

const SEED = Number(process.env['SEED'] ?? 4);
const only = process.env['SCENE']?.split(',');
const WIDE = { width: 1280, height: 800 };

interface Scene {
  name: string;
  /** Metres from the middle of the crossing: along the motorway, and to its right. */
  along: number;
  aside: number;
  mass: number;
  rank?: 'motorway' | 'expressway';
  size?: { width: number; height: number };
  /** Seconds of the day. */
  clock?: number;
  /** Takes away the closest pier, and looks this many seconds later. */
  falls?: number;
  /** Not at a junction, but where a motorway has this. */
  at?: 'viaduct' | 'tunnel' | 'grand' | 'small' | 'toll' | 'sign' | 'rail' | 'route';
  /** Waits until so many vehicles are beside the hole, wherever the crossing is. */
  busy?: number;
  /** Waits until so many people have got out of their vehicles. */
  guests?: number;
  /** The hole goes over that thing and comes back. */
  passes?: boolean;
  /** The hole stands this many metres below the nearest thing of this kind, as one sees it. */
  below?: readonly [string, number];
  /** Or this many metres further south than the place itself. */
  south?: number;
}
const SCENES: Scene[] = [
  { name: 'traffic', along: 130, aside: 25, mass: 24000, size: WIDE, busy: 6 },
  { name: 'over', along: 0, aside: 22, mass: 2500, size: WIDE },
  { name: 'phone', along: 6, aside: 20, mass: 900 },
  { name: 'open', along: 150, aside: 20, mass: 2500, size: WIDE },
  { name: 'ramp', along: 60, aside: 34, mass: 6000, size: WIDE },
  { name: 'far', along: 0, aside: 40, mass: 40000, size: WIDE },
  { name: 'falls', along: 0, aside: 22, mass: 2500, size: WIDE, falls: 0.7 },
  { name: 'fallen', along: 0, aside: 22, mass: 2500, size: WIDE, falls: 6 },
  { name: 'night', along: 0, aside: 22, mass: 2500, size: WIDE, clock: 135 },
  { name: 'viaduct', along: 20, aside: 20, mass: 14000, size: WIDE, at: 'viaduct', below: ['roadspan', 17] },
  { name: 'bridge', along: 20, aside: 20, mass: 900, size: WIDE, at: 'viaduct', below: ['abutment', 12] },
  { name: 'bridgeunder', along: 20, aside: 6.6, mass: 900, size: WIDE, at: 'viaduct', below: ['roadspan', 0] },
  { name: 'bridgenight', along: 20, aside: 20, mass: 900, size: WIDE, at: 'viaduct', below: ['abutment', 12], clock: 135 },
  { name: 'bridgephone', along: 20, aside: 20, mass: 900, at: 'viaduct', below: ['abutment', 11] },
  { name: 'bridgefallen', along: 20, aside: 20, mass: 2500, size: WIDE, at: 'viaduct', below: ['abutment', 14], falls: 5 },
  { name: 'bridgerail', along: 0, aside: 20, mass: 900, size: WIDE, at: 'rail', below: ['abutment', 12] },
  { name: 'bridgeroute', along: 0, aside: 20, mass: 900, size: WIDE, at: 'route', below: ['abutment', 12] },
  { name: 'tunnel', along: 11, aside: 6.6, mass: 6000, size: WIDE, at: 'tunnel', south: 16 },
  { name: 'grand', along: 132, aside: 26, mass: 9000, size: WIDE, at: 'grand', below: ['grillhall', 19], guests: 4 },
  { name: 'grandfar', along: 132, aside: 26, mass: 60000, size: WIDE, at: 'grand', below: ['grillhall', 24], guests: 4 },
  { name: 'grandnight', along: 132, aside: 26, mass: 9000, size: WIDE, at: 'grand', below: ['grillhall', 19], guests: 3, clock: 135 },
  { name: 'grandphone', along: 132, aside: 26, mass: 4000, at: 'grand', below: ['grillwing', 16], guests: 4 },
  { name: 'small', along: 132, aside: -26, mass: 4000, size: WIDE, at: 'small', below: ['servicehouse', 15], guests: 4 },
  { name: 'smallnight', along: 132, aside: -26, mass: 4000, size: WIDE, at: 'small', below: ['servicehouse', 15], guests: 3, clock: 135 },
  { name: 'smallphone', along: 132, aside: -26, mass: 2500, at: 'small', below: ['servicehouse', 13], guests: 4 },
  { name: 'pumps', along: 132, aside: 26, mass: 4000, size: WIDE, at: 'grand', below: ['fuelroof', 14], guests: 2 },
  { name: 'tunnelbefore', along: 11, aside: 6.6, mass: 300000, size: WIDE, at: 'tunnel', south: 34 },
  { name: 'tunnelafter', along: 11, aside: 6.6, mass: 300000, size: WIDE, at: 'tunnel', south: 34, passes: true },
  { name: 'toll', along: 40, aside: 9, mass: 2500, size: WIDE, at: 'toll', below: ['tollgate', 11] },
  { name: 'sign', along: 150, aside: 10, mass: 2500, size: WIDE, at: 'sign', below: ['signbridge', 10] },
  { name: 'tunnelphone', along: 11, aside: 6.6, mass: 2500, at: 'tunnel', south: 15 },
  { name: 'expressway', along: 0, aside: 22, mass: 2500, size: WIDE, rank: 'expressway' },
];

interface Obj {
  x: number;
  z: number;
  qy: number;
  arch: { key: string };
}
interface Line {
  kind: string;
  tunnel?: boolean;
  service?: boolean;
  grand?: boolean;
  pts: number[];
  a: Node;
  b: Node;
}
interface Node {
  x: number;
  z: number;
  lines: Line[];
}
interface Hook {
  game: {
    time: number;
    hunger: number;
    rush: number;
    hole: { x: number; z: number };
    bodies: { add(o: Obj): void };
    highway: { list: { active: boolean; high: boolean; obj: Obj }[]; stopovers: { guests: { who: object | null }[] } };
    world: {
      prepare(x: number, z: number, budget: number, now: () => number): void;
      chunks: Map<number, { objs: (Obj | null)[] }>;
      cutter: {
        plan: {
          macro: { link(i: number, j: number, south: boolean): { fast?: { rank: string; ends: boolean; joined: boolean }; slots: { what: string }[] } };
          border(i: number, j: number, south: boolean): { nodes: Node[] };
          face(i: number, j: number): { net: { lines: Line[] } };
        };
      };
    };
  };
  advance(s: number, dt?: number, draw?: boolean): void;
}

const load = async (page: Page, more = ''): Promise<void> => {
  await page.goto(`./?debug&nosw&fixed&relaxed&seed=${SEED}${more}`);
  await page.waitForFunction(() => 'abyss' in window);
};

/** The nearest crossing with ramps: its middle, and the direction of the motorway there. */
const find = (page: Page, rank: string): Promise<[number, number, number, number]> =>
  page.evaluate((what) => {
    const { plan } = (window as never as { abyss: Hook }).abyss.game.world.cutter;
    for (let r = 1; r < 10; r++) {
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const south of [false, true]) {
            const l = plan.macro.link(i, j, south);
            if (l.fast?.rank !== what || !l.fast.joined || l.fast.ends) continue;
            for (const [di, dj] of south ? [[0, 0], [-1, 0]] : [[0, 0], [0, -1]]) plan.face(i + di!, j + dj!);
            const n = plan.border(i, j, south).nodes[l.slots.findIndex((s) => s.what === 'fast') + 1]!;
            const f = n.lines.find((q) => q.kind === 'fast');
            if (!f) continue;
            const [x, z] = f.a === n ? [f.pts[2]!, f.pts[3]!] : [f.pts.at(-4)!, f.pts.at(-3)!];
            const d = Math.hypot(x - n.x, z - n.z);
            return [n.x, n.z, (x - n.x) / d, (z - n.z) / d] as [number, number, number, number];
          }
        }
      }
    }
    throw new Error(`no ${what}`);
  }, rank);

/** The nearest viaduct over a river, mouth of a tunnel, service area, or ramp from a road, with the way from there. */
const special = (page: Page, what: NonNullable<Scene['at']>): Promise<[number, number, number, number]> =>
  page.evaluate((kind) => {
    const { plan } = (window as never as { abyss: Hook }).abyss.game.world.cutter;
    for (let r = 1; r < 10; r++) {
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const l of plan.face(i, j).net.lines) {
            const other = (q: Line): boolean => (kind === 'tunnel' ? q.kind === 'fast' && !q.tunnel : kind === 'viaduct' ? q.kind === 'river' : kind === 'rail' || kind === 'route' ? q.kind === kind : kind === 'toll' ? q.kind === 'link' : kind === 'sign' ? q.kind === 'ramp' : q.kind === 'fast');
            if (l.kind !== (kind === 'toll' ? 'ramp' : 'fast') || (kind === 'tunnel') !== (l.tunnel === true) || (kind === 'grand' || kind === 'small') !== (l.service === true) || (l.service && (kind === 'grand') !== (l.grand === true))) continue;
            for (const n of [l.a, l.b]) {
              if (!n.lines.some((q) => q !== l && other(q))) continue;
              const [x, z] = l.a === n ? [l.pts[2]!, l.pts[3]!] : [l.pts.at(-4)!, l.pts.at(-3)!];
              const d = Math.hypot(x - n.x, z - n.z);
              return [n.x, n.z, (x - n.x) / d, (z - n.z) / d] as [number, number, number, number];
            }
          }
        }
      }
    }
    throw new Error(`no ${kind}`);
  }, what);

for (const s of SCENES) {
  if (only && !only.includes(s.name)) continue;
  test(`motorways ${s.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: s.size ?? { width: 390, height: 844 }, deviceScaleFactor: s.size ? 1 : 2, hasTouch: !s.size, isMobile: !s.size });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await load(page);
    const [x, z, dx, dz] = s.at ? await special(page, s.at) : await find(page, s.rank ?? 'motorway');
    let px = x + dx * s.along - dz * s.aside;
    let pz = z + dz * s.along + dx * s.aside;
    pz += s.south ?? 0;
    if (s.below) {
      await load(page, `&at=${px.toFixed(0)},${pz.toFixed(0)}`);
      await page.getByRole('button', { name: t('title.start') }).click();
      [px, pz] = await page.evaluate(({ px, pz, key }) => {
        const a = (window as never as { abyss: Hook }).abyss;
        const { game } = a;
        a.advance(1, 1 / 30, false);
        const all = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch.key === key);
        // Rather a house that shows its front.
        const far = (o: Obj): number => Math.hypot(o.x - px, o.z - pz) + (/^(grill|service|fuel)/.test(key) && 1 - 2 * o.qy * o.qy < -0.1 ? 500 : 0);
        all.sort((p, q) => far(p) - far(q));
        if (!all[0]) throw new Error(`no ${key}`);
        return [all[0].x, all[0].z] as [number, number];
      }, { px, pz, key: s.below[0] });
      pz += s.below[1];
    }
    await load(page, `&at=${px.toFixed(0)},${pz.toFixed(0)}&mass=${s.mass}&season=summer`);
    await page.getByRole('button', { name: t('title.start') }).click();
    const seen = await page.evaluate(({ clock, x, z, falls, busy, guests, passes }) => {
      const a = (window as never as { abyss: Hook }).abyss;
      const { game } = a;
      if (clock !== undefined) game.time = clock;
      const near = (reach: number): number => game.highway.list.filter((c) => c.active && Math.hypot(c.obj.x - x, c.obj.z - z) < reach).length;
      // The fields around it are planned between two pictures. Here none is drawn meanwhile.
      for (let k = 0; k < 200; k++) game.world.prepare(game.hole.x, game.hole.z, 20, () => performance.now());
      // Wait until some traffic is close by.
      for (let k = 0; k < 600; k++) {
        a.advance(0.1, 1 / 30, false);
        game.hunger = 90;
        // The full motorway is the one at rush hour.
        if (busy) game.rush = 20;
        if (guests) {
          if (k > 60 && game.highway.stopovers.guests.filter((q) => q.who).length >= guests) break;
          continue;
        }
        if (k > 60 && near(falls ? 9 : busy ? 35 : 45) >= (falls ? 1 : busy ?? 2)) break;
      }
      if (falls) {
        const piers = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch.key === 'roadpier');
        piers.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
        for (const p of piers.slice(0, 2)) game.bodies.add(p);
        a.advance(falls, 1 / 60, false);
      }
      if (passes) {
        const from = game.hole.z;
        for (let k = 0; k <= 80; k++) {
          game.hole.z = from - 60 * (1 - Math.abs(k - 40) / 40);
          a.advance(0.1, 1 / 30, false);
        }
        a.advance(4, 1 / 30, false);
      }
      a.advance(0.05, 1 / 30, true);
      return game.highway.list.filter((c) => c.active).length;
    }, { clock: s.clock, x: s.busy ? x + dx * s.along : s.falls && s.below ? px : x, z: s.busy ? z + dz * s.along : s.falls && s.below ? pz : z, falls: s.falls, busy: s.busy, guests: s.guests, passes: s.passes });
    expect(seen, 'there is traffic').toBeGreaterThan(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `shots/motorways-${s.name}.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
}
