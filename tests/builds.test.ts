/**
 * What mutations are worth, measured with the automatic player. Both probes are slow and only
 * run when asked for; see docs/tuning.md.
 */
import { expect, test } from 'vitest';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';
import { MUTATIONS } from '../src/sim/mutations';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2];

/** What somebody with a plan would pick, most wanted first. */
const BUILDS: Record<string, string[]> = {
  none: [],
  anything: [],
  runner: ['joyride', 'legs', 'octane', 'runup', 'ice', 'sight', 'acid'],
  mouths: ['croc', 'litter', 'grin', 'pup', 'jaw', 'rim', 'seam', 'crumbs'],
  gulper: ['horizon', 'helping', 'cone', 'echo', 'lungs', 'gluttony', 'legs'],
  miner: ['minefield', 'fault', 'trap', 'seam', 'rot', 'tremor', 'finale'],
  host: ['headliner', 'crowd', 'memory', 'owl', 'grin', 'dish'],
  rebel: ['licence', 'owngoal', 'tongue', 'rubber', 'acid', 'breath', 'decoy', 'paperwork'],
  quiet: ['green', 'paperwork', 'decoy', 'breath', 'owngoal', 'acid', 'critic', 'eye', 'dish'],
  larder: ['digestion', 'crumbs', 'rim', 'paperwork', 'green', 'tremor', 'finale', 'owl'],
  gambler: ['metabolism', 'gluttony', 'poster', 'lean', 'helping', 'digestion'],
  scorer: ['critic', 'eye', 'dish', 'memory', 'poster', 'finale', 'fare'],
};

interface Result {
  time: number;
  r2: number;
  r5: number;
  score5: number;
  /** After ten minutes, or 0 if it did not last that long. */
  score10: number;
  score: number;
  r: number;
  level: number;
  /** Mean attention from minute 3 on. */
  heat: number;
  /** Minutes with less than 40 fullness. */
  hungry: number;
  hits: number;
  downs: number;
  corks: number;
  ms: number;
}

function play(seed: number, seconds: number, build: string[], worn: [string, number][] | null): Result {
  let hits = 0;
  const game = new Game({ seed, hooks: { ...NO_HOOKS, lidLanded: (_l, how) => void (how === 'hit' && hits++) } });
  const auto = new Autoplayer(game, 0.7, build);
  // CARELESS=1: somebody who does not look out for the Department.
  auto.careless = process.env['CARELESS'] === '1';
  game.range = 78;
  game.prepare();
  if (worn) game.wear(worn);
  let heat = 0;
  let steps = 0;
  let hungry = 0;
  let r2 = 0;
  let r5 = 0;
  let score5 = 0;
  let score10 = 0;
  let spent = 0;
  for (let i = 0; i < 30 * seconds && !game.over; i++) {
    game.range = 70 + 8.5 * game.hole.r;
    if (worn) game.choice = null;
    auto.update(1 / 30);
    const a = performance.now();
    game.update(1 / 30, auto.ix, auto.iz);
    spent += performance.now() - a;
    if (game.time > 180) {
      heat += game.attention;
      steps++;
    }
    if (game.hunger < 40) hungry += 1 / 1800;
    if (i === 3600) r2 = game.hole.r;
    if (i === 18000) score10 = game.score;
    if (i === 9000) {
      r5 = game.hole.r;
      score5 = game.score;
    }
  }
  return { time: game.time, r2, r5, score5, score10, score: game.score, r: game.hole.r, level: game.level, heat: heat / Math.max(1, steps), hungry, hits, downs: game.downs, corks: game.corks, ms: spent / game.time / 30 };
}

const mean = (list: Result[], f: (r: Result) => number): number => list.reduce((n, r) => n + f(r), 0) / list.length;

function line(name: string, all: Result[]): string {
  const f = (g: (r: Result) => number, d = 1): string => mean(all, g).toFixed(d);
  return `${name.padEnd(12)} | ends ${f((r) => r.time, 0)} s (${all.map((r) => r.time.toFixed(0)).join(' ')}) | r2 ${f((r) => r.r2)} r5 ${f((r) => r.r5)} end ${f((r) => r.r)} level ${f((r) => r.level, 0)} | score5 ${f((r) => r.score5 / 1000, 0)}k score10 ${f((r) => r.score10 / 1e6)}M end ${f((r) => r.score / 1e6)}M | attention ${f((r) => r.heat)} | hungry ${f((r) => r.hungry)} min | hits ${f((r) => r.hits)} downs ${f((r) => r.downs)} corks ${f((r) => r.corks)} | ${f((r) => r.ms, 3)} ms`;
}

/** BUILDS=1, or a list of names, plays whole runs with a plan for each seed. */
const builds = process.env['BUILDS'];
test.runIf(builds)('no build makes hunger or the Department pointless', { timeout: 3_600_000 }, () => {
  for (const [name, build] of Object.entries(BUILDS)) {
    if (builds !== '1' && !builds!.split(',').includes(name)) continue;
    const all = SEEDS.map((s) => play(s, 2400, build, name === 'none' ? [] : null));
    console.log(line(name, all));
    expect.soft(mean(all, (r) => r.time), name).toBeLessThan(2000);
    if (name !== 'none') expect.soft(mean(all, (r) => r.heat), name).toBeGreaterThan(1.2);
  }
});

/** SINGLES=1, or a list of ids, wears one mutation at its highest level for SECONDS and compares. */
const singles = process.env['SINGLES'];
test.runIf(singles)('every mutation is worth something on its own', { timeout: 3_600_000 }, () => {
  const seconds = Number(process.env['SECONDS'] ?? 301);
  console.log(line('nothing', SEEDS.map((s) => play(s, seconds, [], []))));
  for (const m of MUTATIONS) {
    if (singles !== '1' && !singles!.split(',').includes(m.id)) continue;
    const worn: [string, number][] = [...(m.from ?? []).map((k): [string, number] => [k, 1]), [m.id, m.max]];
    console.log(line(m.id, SEEDS.map((s) => play(s, seconds, [], worn))));
  }
});
