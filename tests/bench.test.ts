/**
 * Measures the processor time of a run, with the buffers of the renderer but without a
 * graphics card. Only runs when asked: BENCH=1 AT="28,28;4000,900" MASS=0,300,20000 npx vitest run tests/bench.test.ts
 */
import { test } from 'vitest';
import { CityStage } from '../src/render/stage';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { CH } from '../src/sim/terrain';

const AT = (process.env['AT'] ?? '28,28').split(';').map((p) => p.split(',').map(Number) as [number, number]);
const MASS = (process.env['MASS'] ?? '0,300,20000').split(',').map(Number);
const SEED = Number(process.env['SEED'] ?? 7);
const SECONDS = Number(process.env['SECONDS'] ?? 60);
const DT = 1 / 60;

const spread = (list: number[]): string => {
  const s = [...list].sort((a, b) => a - b);
  const mean = s.reduce((n, v) => n + v, 0) / s.length;
  return `mean ${mean.toFixed(3)} p99 ${s[Math.floor(s.length * 0.99)]!.toFixed(3)} max ${s.at(-1)!.toFixed(2)} ms`;
};

test.runIf(process.env['BENCH'] === '1')('processor time', { timeout: 600_000 }, () => {
  for (const [x, z] of AT) {
    const plan = new Plan(SEED);
    const cutter = new Cutter(plan, new Land(plan));
    const build: number[] = [];
    const fill: number[] = [];
    // Warm up on other chunks first.
    for (let k = 0; k < 600; k++) {
      const cx = Math.floor(x / CH) + (k % 20) - 10;
      const cz = Math.floor(z / CH) + Math.floor(k / 20) - 10;
      const t = performance.now();
      cutter.cut(cx, cz);
      if (k >= 200) build.push(performance.now() - t);
    }
    console.log(`at ${x}, ${z}: chunk plan ${spread(build)}`);
    for (const mass of MASS) {
      const stage = new CityStage();
      const added = stage.chunkAdded.bind(stage);
      stage.chunkAdded = (c) => {
        const t = performance.now();
        added(c);
        fill.push(performance.now() - t);
      };
      const game = new Game({ seed: SEED, stage, x, z, mass, mode: 'sated' });
      const { lens } = game;
      lens.cut(game.hole);
      lens.follow(game.hole, 0, 390 / 844);
      game.range = lens.range;
      game.prepare();
      const auto = new Autoplayer(game);
      const steps: number[] = [];
      const draws: number[] = [];
      const ahead: number[] = [];
      let chunks = 0;
      for (let t = 0; t < SECONDS; t += DT) {
        auto.update(DT);
        game.mass = mass;
        // As in the frame loop: the plan is built ahead, a little in every frame.
        const w = performance.now();
        game.world.prepare(game.hole.x, game.hole.z, 2.5, () => performance.now());
        const a = performance.now();
        game.update(DT, auto.ix, auto.iz);
        const b = performance.now();
        lens.follow(game.hole, DT, 390 / 844);
        game.range += (lens.range - game.range) * 0.05;
        stage.flush(game.hole.r, true);
        const c = performance.now();
        if (game.choice) game.choose(game.choice[0]!);
        if (t < 5) continue;
        ahead.push(a - w);
        steps.push(b - a);
        draws.push(c - b);
        chunks = Math.max(chunks, game.world.chunks.size);
      }
      let tris = 0;
      for (const p of stage.pools) if (p.arch.need > game.hole.r * 0.0155) tris += p.objs.length * p.triangles;
      const moved = Math.round(Math.hypot(game.hole.x - x, game.hole.z - z));
      console.log(`  mass ${mass}: step ${spread(steps)} (over 8 ms: ${steps.filter((v) => v > 8).length}) | ahead ${spread(ahead)} | camera and flush ${spread(draws)} | chunks ${chunks} | object triangles ${tris} | moved ${moved} m, range ${game.range.toFixed(0)}`);
    }
    console.log(`  ground mesh of a chunk ${spread(fill)}`);
  }
  console.log(`heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
});
