/**
 * What floats, and what stands on the bottom although there is water around it: houses on stilts, jetties, posts,
 * breakwaters, and whatever else is built or grows. Only what floats goes along with the water around the hole.
 * Large ships float, but they are far longer than the dip around the hole is wide, and stay level above it.
 */
import type { InstancedBufferAttribute } from 'three';
import { describe, expect, test } from 'vitest';
import { ANCHORED, FOOTING } from '../src/render/materials';
import { CityStage, floats } from '../src/render/stage';
import { AFLOAT, ARCH, ARCHETYPES, FOOTED, type ArchKey, type Archetype } from '../src/sim/archetypes';
import { LARGE } from '../src/sim/founder';
import { ROOTED } from '../src/sim/plan/dam';
import { CH, WATER } from '../src/sim/terrain';
import { State, World, type Obj } from '../src/sim/world';
import { DT, empty, shore, waters } from './places';

const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [1, 2, 3];
/** Built or grown over water in some city, or close to it. None of this may ever go along with the water. */
const BUILT: readonly ArchKey[] = ['stilthouse', 'jetty', 'post', 'mole', 'fishhut', 'beachhut', 'lifeguard', 'cabin', 'lighthouse', 'beacon', 'linkspan', 'boatlift', 'gantry', 'windmill', 'lamp', 'tree'];
const SWIMS: readonly ArchKey[] = ['boat', 'barge', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'tender', 'yacht', 'pontoon', 'buoy', 'gull', 'swan', 'lilies', 'shoal', 'dolphin', 'whale'];

const SPOT = shore(7);
const stage = new CityStage();
const world = new World(7, stage);
const put = (arch: Archetype, y = 0): Obj => {
  const o = world.spawn(arch, SPOT.wet[0], SPOT.wet[1], 0.4, 1, 1, 1, 0xffffff, State.Still);
  o.y = y;
  stage.moved(o);
  return o;
};
/** What the shader reads about the place under it. */
const read = (o: Obj): { ground: number; drop: number } => {
  const a = stage.pools[o.arch.id]!.mesh.geometry.getAttribute('aLand') as InstancedBufferAttribute;
  return { ground: a.getX(o.slot), drop: a.getW(o.slot) };
};
/** The same as FLOAT in materials.ts: how much of the way down it goes with the water. */
const along = (o: Obj): number => read(o).ground <= WATER + FOOTING - ANCHORED ? 0 : Math.min(1, Math.max(0, (WATER + FOOTING - read(o).ground) / FOOTING));

describe('over open water', () => {
  test('every kind of thing either floats or stands on the bottom', () => {
    expect(world.land.surface(...SPOT.wet)).toBe(WATER);
    const wrong: string[] = [];
    for (const arch of ARCHETYPES) {
      // People are drawn as figures, and swim or walk by rules of their own.
      if (stage.pools[arch.id]!.ghost) continue;
      const o = put(arch);
      const stands = arch.key === 'hedge' || (arch.cat !== 'animals' && arch.upright && (!AFLOAT.has(arch.key) || FOOTED.has(arch.key)));
      const share = along(o);
      if (LARGE.has(arch.key)) {
        if (share !== 0) wrong.push(`${arch.key} leans into the dip`);
        world.destroy(o);
        continue;
      }
      if (Math.abs(share - (stands ? 0 : 1)) > 0.01) wrong.push(`${arch.key} goes ${share.toFixed(2)} of the way with the water`);
      // A dam is as high as its lake is deep: it stands on the bottom itself, without a foundation.
      if (ROOTED.has(arch.key)) {
        if (stage.pools[arch.id]!.mesh.instanceMatrix.array[o.slot * 16 + 13]! > world.land.ground(o.x, o.z) + 0.01) wrong.push(`${arch.key} hangs over the bottom`);
        world.destroy(o);
        continue;
      }
      // And what stands there reaches down to the bottom.
      if (stands && arch.upright && arch.key !== 'crag' && arch.key !== 'portal' && read(o).drop < Math.min(11.9, WATER - world.land.ground(o.x, o.z))) wrong.push(`${arch.key} hangs over the bottom`);
      // Once it has fallen over nothing holds it any more.
      o.lean = 1;
      stage.moved(o);
      if (arch.key !== 'hedge' && along(o) < 0.99) wrong.push(`${arch.key} still stands when it lies in the water`);
      world.destroy(o);
    }
    expect(wrong).toEqual([]);
  });

  test('the lists say what everybody would say', () => {
    for (const key of BUILT) expect(floats(put(ARCH[key])), key).toBe(0);
    for (const key of SWIMS) expect(floats(put(ARCH[key])), key).toBe(1);
    for (const key of FOOTED) expect(AFLOAT.has(key), key).toBe(true);
  });

  test('a gull stays on top of its post, and one on the water goes down with it', () => {
    expect(along(put(ARCH.gull, ARCH.post.h))).toBeCloseTo(0, 2);
    expect(along(put(ARCH.gull))).toBeCloseTo(1, 2);
  });
});

/** The shore of the first fishing villages of a city that have houses on stilts. */
function village(world: World): [x: number, z: number] | null {
  const { cutter } = world;
  for (let r = 0; r < 3; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const f = cutter.plan.face(i, j);
        for (const b of f.net.blocks) {
          if (f.area.get(b.id) !== 'fishing') continue;
          for (const { line } of b.ring) {
            if (line.kind !== 'shore') continue;
            const p = line.pts;
            for (let k = 0; k < p.length; k += 6) if (cutter.cut(Math.floor(p[k]! / CH), Math.floor(p[k + 1]! / CH)).items.some((o) => o.arch === ARCH.stilthouse)) return [p[k]!, p[k + 1]!];
          }
        }
      }
    }
  }
  return null;
}

describe('in the cities', () => {
  const count = new Map<ArchKey, number>();
  test.each(SEEDS)('houses on stilts, jetties and breakwaters stand on the bottom: city %i', { timeout: 60_000 }, (seed) => {
    const wrong: string[] = [];
    const stage = new CityStage();
    const world = new World(seed, stage);
    const { cutter, land } = world;
    const { port, coast } = waters(seed);
    for (const spot of [village(world), port, coast]) {
      if (!spot) continue;
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          for (const it of cutter.cut(Math.floor(spot[0] / CH) + i, Math.floor(spot[1] / CH) + j).items) {
            if (it.y || land.surface(it.x, it.z) !== WATER || (AFLOAT.has(it.arch.key) && !FOOTED.has(it.arch.key)) || !it.arch.upright) continue;
            const o = world.spawn(it.arch, it.x, it.z, it.yaw, it.sx, it.sy, it.sz, it.tint, State.Still);
            const { mesh } = stage.pools[o.arch.id]!;
            const under = mesh.geometry.getAttribute('aLand') as InstancedBufferAttribute;
            const name = `${o.arch.key} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`;
            count.set(o.arch.key, (count.get(o.arch.key) ?? 0) + 1);
            if (under.getX(o.slot) < WATER + FOOTING * 0.9) wrong.push(`${name} floats`);
            if (mesh.instanceMatrix.array[o.slot * 16 + 13]! - under.getW(o.slot) > land.ground(o.x, o.z) + 0.01) wrong.push(`${name} does not reach the bottom`);
            world.destroy(o);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('and there were enough of them to tell', () => {
    expect(count.get('stilthouse') ?? 0, 'houses on stilts').toBeGreaterThan(2);
    expect(count.get('jetty') ?? 0, 'jetties').toBeGreaterThan(2);
  });
});

describe('a house on stilts and the hole', () => {
  /** Eats the house in the middle of nothing else: does it go, how long does that take, how much is it worth, how far does it move and how high does it rise? */
  const eat = (x: number, z: number, r: number, away: number, seconds: number, seed = 7): { gone: boolean; took: number; gain: number; moved: number; rose: number } => {
    // What it is worth by itself, whatever else fell in just before.
    let gain = 0;
    const game = empty({ seed, x: x + away, z, r, mode: 'sated', hooks: { swallowed: (q, points, many) => void (q === o && (gain = points / many)) } });
    for (const c of game.world.chunks.values()) for (const o of [...c.objs]) if (o && Math.hypot(o.x - x, o.z - z) < 40) game.world.destroy(o);
    const o: Obj = game.world.spawn(ARCH.stilthouse, x, z, 0, 1, 1, 1, 0xffffff, State.Still);
    // Part of the city, like any other house, and not rubble.
    const home = game.world.chunkAt(x, z)!;
    [o.chunk, o.index] = [home, home.objs.push(o) - 1];
    game.world.solids.add(o);
    let moved = 0;
    let took = 0;
    let rose = 0;
    for (let t = 0; t < seconds; t += DT) {
      game.update(DT, 0, 0);
      if (o.state === State.Gone) break;
      took = t;
      rose = Math.max(rose, o.y);
      moved = Math.max(moved, Math.hypot(o.x - x, o.y, o.z - z), Math.abs(o.qx), Math.abs(o.qz));
    }
    return { gone: o.state === State.Gone, took, gain, moved, rose };
  };

  test('it does not stir while the whirl of a hole that is too small turns below it', () => {
    const { gone, moved } = eat(SPOT.wet[0], SPOT.wet[1], ARCH.stilthouse.need * 0.8, 1, 5);
    expect(gone).toBe(false);
    expect(moved).toBe(0);
  });

  test.each([['right below it', 0.2], ['at its side', 1.1]] as const)('it falls in like the same house on land, for the same size and the same points: the hole %s', (_, off) => {
    const r = ARCH.stilthouse.need * 1.1;
    const wet = eat(SPOT.wet[0], SPOT.wet[1], r, r * off, 12);
    const dry = eat(20, 20, r, r * off, 12);
    expect([wet.gone, dry.gone]).toEqual([true, true]);
    expect(wet.gain).toBeGreaterThan(0);
    expect(Math.abs(wet.gain / dry.gain - 1)).toBeLessThan(0.02);
    // Nor does it bob about first.
    expect(Math.abs(wet.took - dry.took)).toBeLessThan(0.3);
    expect(Math.abs(wet.rose - dry.rose)).toBeLessThan(0.1);
  });
});
