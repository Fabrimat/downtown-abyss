/** Whoever is out there runs when the hole comes close, wherever they are and whatever they are doing. */
import { expect, test } from 'vitest';
import { Act } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { CH } from '../src/sim/terrain';
import { State, World } from '../src/sim/world';
import { DT, herds, massFor, mountain, shore, waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 3];
/** Radius of the hole: a young one, one that eats people easily, and a large one. */
const SIZES = [1.6, 4, 9];
/** How many of a kind are looked at in each city. More, and at every size, with SURVEY=2. */
const EACH = Number(process.env['SURVEY'] ?? 1);
/** Only for the messages. */
const ACTS = ['Free', 'Sit', 'Talk', 'Chat', 'Rest', 'Use', 'Sweep', 'Hoe', 'Fish', 'Dance', 'Wave', 'Point', 'Film', 'Shock', 'Back', 'Flee', 'Trip', 'Fall', 'Floor', 'Rise', 'Help', 'Fly', 'Flat'];

interface Case {
  kind: string;
  x: number;
  z: number;
}

/** People and animals that belong to a place, sorted by where they are and what they do. */
function cases(seed: number): Case[] {
  const out: Case[] = [];
  const count = new Map<string, number>();
  const { cutter } = new World(seed);
  const spots: [number, number][] = [[0, 0]];
  for (const find of [mountain, shore, herds]) {
    try {
      const p = find(seed);
      spots.push([p.x, p.z]);
    } catch {
      // Not every city has one of each.
    }
  }
  for (const p of Object.values(waters(seed))) spots.push([p[0], p[1]]);
  for (const [px, pz] of spots) {
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        for (const it of cutter.cut(Math.floor(px / CH) + i, Math.floor(pz / CH) + j).items) {
          if (it.arch.cat !== 'people' && it.arch.cat !== 'animals') continue;
          const area = cutter.areaAt(it.x, it.z) ?? 'road';
          const kind = `${it.arch.cat === 'animals' ? it.arch.key : `${it.folk?.role ?? it.arch.key} ${ACTS[it.folk?.act ?? Act.Free]}`} in ${area}`;
          const n = count.get(kind) ?? 0;
          if (n >= EACH) continue;
          count.set(kind, n + 1);
          out.push({ kind, x: it.x, z: it.z });
        }
      }
    }
  }
  return out;
}

test.each(SEEDS)('city %i: nobody stays where they are', { timeout: 240_000 }, (seed) => {
  const still: string[] = [];
  let seen = 0;
  const all = cases(seed);
  for (const [k, c] of all.entries()) {
    for (const r of EACH > 1 ? SIZES : [SIZES[k % SIZES.length]!]) {
      const gap = r + 3.2;
      const a = Math.abs(c.x * 7 + c.z * 13) % 6.28;
      const game = new Game({ seed, x: c.x + Math.cos(a) * gap, z: c.z + Math.sin(a) * gap, mass: massFor(r), mode: 'sated' });
      game.range = 60;
      game.prepare();
      const o = game.world.chunkAt(c.x, c.z)?.objs.find((q) => q && (q.arch.cat === 'people' || q.arch.cat === 'animals') && Math.hypot(q.x - c.x, q.z - c.z) < 0.6);
      if (!o) continue;
      seen++;
      // Up on a tower or a scaffold there is nowhere to run. They fall when it goes.
      if (o.state === State.Aloft) continue;
      const from = Math.hypot(o.x - game.hole.x, o.z - game.hole.z);
      let most = from;
      // Animals stay on their own ground, so what counts is that they run.
      let ran = 0;
      let jumps = false;
      for (let t = 0; t < 2.5 && o.state !== State.Gone; t += DT) {
        const [x, z] = [o.x, o.z];
        game.update(DT, 0, 0);
        ran += Math.hypot(o.x - x, o.z - z);
        jumps ||= o.y > 0.03;
        most = Math.max(most, Math.hypot(o.x - game.hole.x, o.z - game.hole.z));
      }
      // Between containers and walls they run along them, and get away from it more slowly.
      const away = ran > 6 ? 1 : 1.5;
      if (o.state === State.Gone || most > from + away || (o.arch.cat === 'animals' && (ran > 1.6 || jumps))) continue;
      // Hit by a car while running across the road.
      if (ran > 3 && (ACTS[o.act] === 'Flat' || ACTS[o.act] === 'Fly')) continue;
      still.push(`${c.kind}, r ${r}, at ${c.x.toFixed(0)},${c.z.toFixed(0)}: ${from.toFixed(1)} to ${most.toFixed(1)}, ran ${ran.toFixed(1)}, state ${o.state}, act ${ACTS[o.act]}`);
    }
  }
  if (process.env['REPORT']) console.log(all.length, seen, [...new Set(all.map((c) => c.kind))].join('; '));
  // Some have walked off before the hole opens beside them, but not many.
  expect(all.length).toBeGreaterThan(20);
  expect(seen).toBeGreaterThan(all.length * 0.8);
  expect(still).toEqual([]);
});
