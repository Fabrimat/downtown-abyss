/**
 * Nothing stands inside anything else. First what the plan has put there, over many cities and all areas, then
 * what gets there in some minutes of play. SEEDS, SECONDS, STARTS and RUNS make it longer or shorter.
 * TELL=1 prints the tables, TELL=2 the pairs by name with a place for each.
 */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import type { Area } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { centroid } from '../src/sim/plan/shape';
import { dress } from '../src/sim/seasonal';
import { CH } from '../src/sim/terrain';
import { State } from '../src/sim/world';
import { kindOf, label, pairs, type Pair } from './inside';
import { Inside, type Log, type Meeting } from './insiders';
import { massFor } from './places';

const SEEDS = (process.env['SEEDS'] ?? '1,7,11').split(',').map(Number);
const TELL = Number(process.env['TELL'] ?? 0);
/** Patches of each area in every city, and chunks along the side of one. */
const PATCHES = Number(process.env['PATCHES'] ?? 6);
const SIDE = 3;
/** Pairs per chunk that the plan may leave. It was 0.36 when nobody looked, and is 0.02 now that restaurants fill the pavement. */
const PLACED = 0.025;
/** Pairs per hour of play that anybody could notice, 5400 to 10000 before. A default run is so short that it varies a lot. */
const MET = 1200;
const HOUSED = 200;

interface Found extends Pair<Item> {
  seed: number;
  area: Area;
}

/** Looks at some patches of every area, and at everything that reaches over the edges of their chunks. */
function survey(seed: number, out: Found[], count: Map<string, number>): number {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const done = new Set<string>();
  const patches = new Map<Area, number>();
  let chunks = 0;
  const look = (x: number, z: number, area: Area): void => {
    if ((patches.get(area) ?? 0) >= PATCHES) return;
    const [cx, cz] = [Math.floor(x / CH / SIDE), Math.floor(z / CH / SIDE)];
    if (done.has(`${cx} ${cz}`)) return;
    done.add(`${cx} ${cz}`);
    patches.set(area, (patches.get(area) ?? 0) + 1);
    const items: Item[] = [];
    for (let i = 0; i < SIDE; i++) {
      for (let j = 0; j < SIDE; j++) {
        const tile = cutter.cut(cx * SIDE + i, cz * SIDE + j);
        items.push(...tile.items, ...dress(tile, cutter, (['summer', 'autumn', 'winter', 'spring'] as const)[(cx + cz) & 3]!));
        chunks++;
      }
    }
    for (const it of items) count.set(kindOf(it.arch), (count.get(kindOf(it.arch)) ?? 0) + 1);
    for (const p of pairs(items)) out.push({ ...p, seed, area });
  };
  for (let r = 0; r <= 5; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const f = plan.face(i, j);
        for (const b of f.net.blocks) {
          const area = f.area.get(b.id);
          if (!area || area === 'water' || b.area < 500) continue;
          const [x, z] = centroid(b.pts);
          look(x, z, area);
        }
      }
    }
  }
  return chunks;
}

const tell = (p: Found): string => `seed ${p.seed} ${p.area} at ${p.a.x.toFixed(1)},${p.a.z.toFixed(1)}: ${p.a.arch.key} in ${p.b.arch.key}, ${p.deep.toFixed(2)} m`;

function table(found: readonly Found[], chunks: number, by?: (a: Item['arch']) => string): string {
  const rows = new Map<string, Found[]>();
  for (const p of found) {
    const key = label(p.a.arch, p.b.arch, by);
    rows.set(key, [...(rows.get(key) ?? []), p]);
  }
  return [...rows]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, list]) => {
      const worst = list.reduce((a, b) => (b.deep > a.deep ? b : a));
      return `${key} | ${list.length} | ${((list.length * 1000) / chunks).toFixed(1)} per 1000 chunks | ${list.filter((p) => p.deep > 0.3).length} deeper than 0.3 m | ${tell(worst)}`;
    })
    .join('\n');
}

describe('nothing is built inside anything else', () => {
  test('what the plan puts into a city', { timeout: 600_000 }, () => {
    const found: Found[] = [];
    const count = new Map<string, number>();
    let chunks = 0;
    for (const seed of SEEDS) chunks += survey(seed, found, count);
    const text = `${chunks} chunks: ${[...count].map(([k, n]) => `${k} ${n}`).join(', ')}\n${table(found, chunks)}`;
    if (TELL) console.log(text);
    if (TELL > 1) console.log(table(found, chunks, (a) => a.key));
    expect(found.length / chunks, text).toBeLessThan(PLACED);
  });
});

type Run = 'calm' | 'driving' | 'small' | 'sirens';
const RUNS = (process.env['RUNS']?.split(',') as Run[] | undefined) ?? ['calm', 'driving', 'small', 'sirens'];
const SECONDS = Number(process.env['SECONDS'] ?? 40);
/** Areas in which runs begin. `home` is wherever a run would start by itself. */
const STARTS = (process.env['STARTS'] ?? 'home,suburbs').split(',') as (Area | 'home')[];

/** The middle of the closest block of this kind. */
function place(seed: number, area: Area | 'home'): [number, number] | null {
  if (area === 'home') return null;
  const plan = new Plan(seed);
  for (let r = 0; r <= 4; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const f = plan.face(i, j);
        for (const b of f.net.blocks) if (f.area.get(b.id) === area && b.area > 2000) return centroid(b.pts);
      }
    }
  }
  return null;
}

/** A building goes up in flames, and somebody has an accident. */
function trouble(game: Game): void {
  const o = game.world.spawn(ARCH.factory, game.hole.x + 26, game.hole.z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
  game.services.collapse(o);
  game.world.destroy(o);
  const c = game.traffic.cars.find((k) => k.active && k.turn < 0 && !k.duty && !k.hunter && k.crash <= 0 && game.world.shown(k.obj.x, k.obj.z));
  if (!c) return;
  c.crash = 14;
  c.v = 0;
}

function play(run: Run, seed: number, area: Area | 'home', log: Log): void {
  const at = place(seed, area);
  if (!at && area !== 'home') return;
  const dt = 1 / 30;
  const r = run === 'driving' ? 3.5 : run === 'sirens' ? 2.4 : 1.1;
  const game = new Game({ seed, x: at?.[0], z: at?.[1], mass: massFor(r), mode: run !== 'sirens' ? 'sated' : 'hungry' });
  const look = (): void => {
    game.lens.follow(game.hole, dt, seed % 2 ? 390 / 844 : 844 / 390);
    game.range = game.lens.range;
  };
  look();
  game.prepare();
  // The last operation must not end the run before the time is up.
  game.crews.air.plugging = false;
  const auto = new Autoplayer(game);
  const watch = new Inside(game, log);
  watch.look(0);
  const drives = run === 'driving' || run === 'small';
  for (let k = 1; k <= SECONDS * 30; k++) {
    const t = k * dt;
    let [ix, iz] = [0, 0];
    if (drives) {
      auto.update(dt);
      ({ ix, iz } = auto);
    } else if (run === 'sirens') [ix, iz] = [0.3 * Math.sin(t / 7 + seed), 0.3 * Math.cos(t / 9 + seed * 2)];
    if (run === 'sirens' && k % 600 === 150) trouble(game);
    // A gulp now and then pulls at things that it does not get.
    if (run !== 'calm' && k % 180 === 0) game.gulp();
    game.hunger = 90;
    if (!drives) game.attention = run === 'sirens' ? 3.6 : 0;
    game.mass = massFor(r * (drives ? 1 + 0.4 * (t / SECONDS) : 1));
    game.update(dt, ix, iz);
    look();
    if (game.choice) game.decline();
    watch.look(dt);
  }
}

/** Deep enough to be noticed, and for longer than a moment. */
const bad = (m: Meeting): boolean => m.deep > 0.15 && m.time > 0.3;

function account(log: Log, by: (m: Meeting) => string): string {
  const rows = new Map<string, Meeting[]>();
  for (const m of log.meetings) rows.set(by(m), [...(rows.get(by(m)) ?? []), m]);
  const hourly = (list: readonly Meeting[]): string => (list.length / log.hours).toFixed(0);
  return [...rows]
    .map(([key, list]) => ({ key, list, noticed: list.filter(bad) }))
    .sort((a, b) => b.noticed.length - a.noticed.length || b.list.length - a.list.length)
    .map(({ key, list, noticed }) => {
      const w = list.reduce((p, q) => (q.deep > p.deep ? q : p));
      return `${key} | ${hourly(list)} an hour | ${hourly(noticed)} noticed | ${(list.reduce((s, m) => s + m.time, 0) / log.hours / 60).toFixed(1)} min | ${w.deep.toFixed(2)} m, ${w.time.toFixed(1)} s, second ${w.from.toFixed(0)} at ${w.x.toFixed(0)},${w.z.toFixed(0)} ${w.keys} (${w.doing})`;
    })
    .join('\n');
}

describe('nothing gets into anything else', () => {
  test.each(RUNS)('%s', { timeout: 3_600_000 }, (run) => {
    const log: Log = { meetings: [], hours: 0 };
    for (const seed of SEEDS) for (const area of STARTS) play(run, seed, area, log);
    const text = `${run}, ${log.hours.toFixed(2)} h\n${account(log, (m) => `${m.cause}: ${m.kinds}`)}`;
    if (TELL) console.log(text);
    if (TELL > 1) console.log(account(log, (m) => `${m.cause}, ${m.doing}: ${m.keys}`).split('\n').slice(0, 50).join('\n'));
    const noticed = log.meetings.filter(bad);
    expect(noticed.length / log.hours, text).toBeLessThan(MET);
    // Somebody or a car in a house is what everybody sees.
    expect(noticed.filter((m) => m.kinds === 'building + person' || m.kinds === 'building + vehicle').length / log.hours, text).toBeLessThan(HOUSED);
  });
});
