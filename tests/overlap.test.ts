/**
 * Vehicles do not drive through each other. Counts every contact in long automatic runs: calm traffic, a hole
 * that drives about, and a day on which the Department and all sirens are out. SEEDS and SECONDS make them
 * longer, LONG=1 takes more cities and more time, TELL=1 prints the tables, TELL=2 every event as well.
 * RUNS=calm,sirens picks some of the runs.
 */
import { describe, expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { ARCH } from '../src/sim/archetypes';
import { ROADS } from '../src/sim/plan/net';
import { away } from '../src/sim/plan/shape';
import { State } from '../src/sim/world';
import { Watch, report, rows, tally, type Tally } from './overlaps';
import { massFor } from './places';

const DT = 1 / 30;
const LONG = process.env['LONG'] === '1';
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? (LONG ? [3, 7, 11, 21, 42, 77, 5, 14] : [7, 11, 21]);
/** With mutations the accidents of one city are anything from 70 to 800 an hour, so three of them say little. */
const MORE = process.env['SEEDS'] ? [] : [3, 42, 77, 5, 14, 8];
const SECONDS = Number(process.env['SECONDS'] ?? (LONG ? 600 : 100));
const TELL = Number(process.env['TELL'] ?? 0);

type Run = 'calm' | 'driving' | 'mutant' | 'sirens';

/** Everything that pulls from afar or opens the ground elsewhere. */
const MUTANT: [string, number][] = [['cone', 2], ['pup', 2], ['trap', 2], ['tremor', 2], ['seam', 2], ['legs', 2], ['finale', 2]];

/** A place well away from any road, not far from where a run would start. */
function aside(seed: number): [number, number] {
  const game = new Game({ seed, mode: 'sated' });
  let best = 0;
  let at: [number, number] = [game.hole.x, game.hole.z];
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const x = game.startX + i * 6;
      const z = game.startZ + j * 6;
      let d = 40;
      for (const l of game.world.cutter.lines(x, z)) if (ROADS[l.kind]) d = Math.min(d, away(l.pts, x, z) - l.half);
      d -= Math.hypot(i, j) * 0.2;
      if (d > best) {
        best = d;
        at = [x, z];
      }
    }
  }
  return at;
}

function play(run: Run, seed: number, seconds: number, out: Tally): void {
  const [x, z] = run === 'calm' ? aside(seed) : [undefined, undefined];
  const r = run === 'calm' ? 0.85 : run === 'sirens' ? 2.4 : 3;
  const game = new Game({ seed, x, z, mass: massFor(r), mode: run !== 'sirens' ? 'sated' : 'hungry' });
  // Two shapes of the picture: what comes and goes does so just outside of it.
  const aspect = seed % 2 ? 390 / 844 : 844 / 390;
  const look = (dt: number): void => {
    game.lens.follow(game.hole, dt, aspect);
    game.range = game.lens.range;
  };
  look(0);
  game.prepare();
  // The last operation must not end the run before the time is up.
  game.crews.air.plugging = false;
  if (run === 'mutant') game.wear(MUTANT);
  const auto = new Autoplayer(game);
  const watch = new Watch(game, out);
  const plays = run === 'driving' || run === 'mutant';
  let next = 6;
  for (let t = 0; t < seconds; t += DT) {
    let ix = 0;
    let iz = 0;
    if (plays) {
      auto.update(DT);
      ({ ix, iz } = auto);
    } else if (run === 'sirens') {
      ix = 0.3 * Math.sin(t / 7 + seed);
      iz = 0.3 * Math.cos(t / 9 + seed * 2);
      if (t > next && t < seconds - 30) {
        next += 24;
        trouble(game, Math.round(next / 24) % 2 === 0);
      }
    }
    game.hunger = 90;
    if (run === 'calm') game.attention = 0;
    if (run === 'sirens') game.attention = 3.6;
    game.mass = massFor(plays ? r * (1 + 0.5 * ((t / 100) % 1)) : r);
    game.update(DT, ix, iz);
    look(DT);
    if (game.choice) game.decline();
    watch.look(DT);
  }
}

/** Work for the fire brigade, or for an ambulance. */
function trouble(game: Game, fire: boolean): void {
  if (fire) {
    const o = game.world.spawn(ARCH.factory, game.hole.x + 26, game.hole.z + 6, 0, 1, 1, 1, 0xffffff, State.Still);
    game.services.collapse(o);
    game.world.destroy(o);
    return;
  }
  const c = game.traffic.cars.find((k) => k.active && k.turn < 0 && !k.duty && !k.hunter && k.crash <= 0 && game.world.shown(k.obj.x, k.obj.z));
  if (!c) return;
  c.crash = 14;
  c.v = 0;
}

/** Events an hour that nobody would take for an accident, in each of the runs. */
const LIMIT: Record<Run, number> = { calm: 13, driving: 80, mutant: 100, sirens: 100 };
/** Accidents an hour. In calm traffic they are rare, elsewhere the hole throws things about. */
const ACCIDENTS: Record<Run, number> = { calm: 13, driving: 250, mutant: 450, sirens: 250 };
const RUNS = (process.env['RUNS']?.split(',') as Run[] | undefined) ?? (Object.keys(LIMIT) as Run[]);

describe('vehicles do not drive through each other', () => {
  test.each(RUNS)('%s', { timeout: 3_600_000 }, (run) => {
    const out = tally();
    for (const seed of run === 'mutant' ? [...new Set([...SEEDS, ...MORE])] : SEEDS) {
      const n = out.events.length;
      const m = out.accidents.length;
      const w = out.waits.length;
      // The mutant throws so much about that a short run says little.
      play(run, seed, run === 'mutant' && SECONDS < 200 ? 200 : SECONDS, out);
      if (TELL > 1) for (const a of out.waits.slice(w)) console.log(`${run} ${seed} waits: ${a}`);
      if (TELL > 1) for (const a of out.accidents.slice(m)) console.log(`${run} ${seed} accident: ${a.note}`);
      if (TELL > 1) for (const e of out.events.slice(n)) console.log(`${run} ${seed} ${e.from.toFixed(1)} s${e.crash ? ' crash' : ''} ${e.what}: ${e.time.toFixed(1)} s, ${e.deep.toFixed(2)} m, slid ${e.slid.toFixed(1)}, at ${e.x.toFixed(0)},${e.z.toFixed(0)} | ${e.note}`);
    }
    if (TELL) console.log(report(run, out));
    const all = rows(out).at(-1)!;
    expect(all.perHour, report(run, out)).toBeLessThan(LIMIT[run]);
    expect(out.crashes / out.hours, report(run, out)).toBeLessThan(ACCIDENTS[run]);
    // Nor do they stand about because of it: the usual is 3.5 m/s and more, and half of that when the sirens are out.
    expect(out.metres / out.driven / 3600, report(run, out)).toBeGreaterThan(run === 'sirens' ? 1 : 2.4);
  });
});
