/** Where vehicles stand still in the plan of a city: never on a square, in a park, at a church or on a pavement, unless in a space of a car park there. */
import { appendFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AFLOAT, type Archetype } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import type { Area } from '../src/sim/plan/face';
import { away, inside } from '../src/sim/plan/shape';
import type { Stand } from '../src/sim/plan/stands';
import { WALK } from '../src/sim/plan/streets';
import { CH } from '../src/sim/terrain';
import { World, type Obj, type Stage } from '../src/sim/world';
import { massFor } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 21, 42];
const REPORT = process.env['REPORT'];
/** Chunks to every side of the start. */
const SPAN = 9;

/** Places for people. Nothing that has wheels is left there. */
const ON_FOOT: ReadonlySet<Area> = new Set<Area>(['oldtown', 'downtown', 'park', 'beach']);
/** Food is sold from the one, and the other waits in front of a station. */
const REASON: ReadonlySet<string> = new Set(['foodtruck', 'taxi']);

const wheels = ({ key, cat }: Archetype): boolean => (cat === 'vehicles' && !AFLOAT.has(key) && key !== 'cradle') || key === 'charger';

test('nobody parks on a square, in a park, at a church or on a pavement, except in a space of a car park', { timeout: 300_000 }, () => {
  const wrong = new Map<string, number>();
  let squares = 0;
  let coaches = 0;
  let parked = 0;
  let allowed = 0;
  for (const seed of SEEDS) {
    const { cutter } = new World(seed);
    const visited = new Map<number, boolean>();
    /** Number of the block that a place belongs to. */
    const home = (x: number, z: number): number => {
      for (const f of cutter.plan.around(x, z, x, z)) for (const b of f.net.blocks) if (inside(b.pts, x, z)) return b.id;
      return -1;
    };
    // Painted spaces for cars that have a way in from the road and a way out.
    const spaces = new Set<Stand>();
    const far = (SPAN + 1) * CH;
    for (const f of cutter.plan.around(-far, -far, far, far)) {
      for (const l of cutter.plan.lines(f)) {
        for (const d of cutter.drives(l)) {
          const yard = cutter.yard(d);
          if (!yard?.drives.some((q) => q.way !== 'out') || !yard.drives.some((q) => q.way !== 'in')) continue;
          for (const s of yard.stands) if (s.kind === 'space') spaces.add(s);
        }
      }
    }
    const marked = [...spaces];
    for (let i = -SPAN; i <= SPAN; i++) {
      for (let j = -SPAN; j <= SPAN; j++) {
        for (const it of cutter.cut(i, j).items) {
          const { key } = it.arch;
          const middle = key === 'church' || key === 'fountain' || key === 'statue';
          if (!middle && !wheels(it.arch)) continue;
          const area = cutter.areaAt(it.x, it.z);
          if (middle) {
            if (area === 'oldtown') visited.set(home(it.x, it.z), visited.get(home(it.x, it.z)) ?? false);
            continue;
          }
          parked++;
          if (key === 'coach' && area === 'oldtown') visited.set(home(it.x, it.z), true);
          const pavement = cutter.lines(it.x, it.z).some((l) => (l.kind === 'link' || l.kind === 'street') && away(l.pts, it.x, it.z) < l.half + WALK + (it.arch.w * it.sx) / 2);
          // Not even half on it. Coaches wait for the ferry, and nowhere else.
          const where = pavement ? 'a pavement' : ((!area || ON_FOOT.has(area)) && !REASON.has(key)) || (key === 'coach' && area !== 'harbour') ? (area ?? 'the water or its edge') : null;
          if (!where) continue;
          if (where !== 'a pavement' && marked.some((s) => Math.hypot(s.x - it.x, s.z - it.z) < 0.5 && Math.abs(Math.sin(it.yaw) * s.fx + Math.cos(it.yaw) * s.fz) > 0.95)) {
            allowed++;
            continue;
          }
          wrong.set(`${key} in ${where}`, (wrong.get(`${key} in ${where}`) ?? 0) + 1);
          if (REPORT) appendFileSync(REPORT, `city ${seed}: ${key} in ${where} at ${it.x.toFixed(0)}, ${it.z.toFixed(0)}\n`);
        }
      }
    }
    squares += visited.size;
    coaches += [...visited.values()].filter(Boolean).length;
  }
  if (REPORT) appendFileSync(REPORT, `${coaches} of ${squares} squares and churches with a coach, ${parked} parked in ${SEEDS.length} cities of ${(((2 * SPAN + 1) * CH) / 1000).toFixed(1)} km\n${JSON.stringify([...wrong].sort((a, b) => b[1] - a[1]))}\n`);
  expect(parked).toBeGreaterThan(400);
  expect(allowed).toBeGreaterThan(100);
  expect(Object.fromEntries(wrong)).toEqual({});
});

test.each([[3, 2], [5, 9]])('in city %i whoever goes away and comes back at another time of day never sees a parked car appear (radius %i)', { timeout: 120_000 }, (seed, r) => {
  const DT = 1 / 30;
  const fresh = new Set<Obj>();
  const seen: string[] = [];
  let loaded = 0;
  const stage: Stage = {
    begin: () => undefined,
    chunkAdded: () => undefined,
    chunkRemoved: () => undefined,
    added: (o) => void fresh.add(o),
    moved: () => undefined,
    removed: (o) => {
      if (!fresh.delete(o) && o.y > -0.3 && wheels(o.arch) && still.has(o) && lens.sees(o.x, o.z, o.reach, o.arch.h) && Math.hypot(o.x - game.hole.x, o.z - game.hole.z) > game.hole.r + 6) seen.push(`${o.arch.key} vanished at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`);
      still.delete(o);
    },
  };
  /** What belongs to the plan and stands where it was put. */
  const still = new Set<Obj>();
  const game: Game = new Game({ seed, stage, mass: massFor(r), mode: 'sated' });
  const { lens } = game;
  lens.cut(game.hole);
  lens.follow(game.hole, 0, 390 / 844);
  game.range = lens.range;
  game.prepare();
  game.update(DT, 0, 0);
  fresh.clear();
  // Out and back twice, each way a third of a day later than the one before.
  for (let leg = 0; leg < 4; leg++) {
    game.time += 60;
    for (let t = 0; t < 14; t += DT) {
      game.mass = massFor(r);
      game.traits.speed = 2;
      game.update(DT, leg % 2 ? -1 : 1, 0);
      if (game.choice) game.choose(game.choice[0]!);
      lens.follow(game.hole, DT, 390 / 844);
      game.range += (lens.range - game.range) * 0.05;
      for (const o of fresh) {
        if (!o.chunk || !wheels(o.arch)) continue;
        loaded++;
        still.add(o);
        if (lens.sees(o.x, o.z, o.reach, o.arch.h * o.sy)) seen.push(`${o.arch.key} appeared at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`);
      }
      fresh.clear();
    }
  }
  if (REPORT) appendFileSync(REPORT, `city ${seed}, radius ${r}: ${loaded} parked cars came and ${seen.length} were seen doing it\n`);
  expect(loaded).toBeGreaterThan(20);
  expect(seen).toEqual([]);
});
