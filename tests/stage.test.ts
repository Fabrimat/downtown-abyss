/** The renderer's copy of the city, checked without a graphics context. */
import { Mesh, type BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { DECAL } from '../src/render/materials';
import { BENT, CityStage } from '../src/render/stage';
import { AFLOAT, ARCH } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';
import { State, type Obj } from '../src/sim/world';
import { linesAround } from './places';

test('buffers mirror the simulation and upload ranges stay in bounds', { timeout: 60_000 }, () => {
  const stage = new CityStage();
  const game = new Game({ seed: 12, stage, mass: 900 });
  const auto = new Autoplayer(game);
  game.prepare();
  let ranges = 0;
  for (let k = 0; k < 30 * 60 && !game.over; k++) {
    auto.update(1 / 30);
    game.update(1 / 30, auto.ix, auto.iz);
    stage.flush(game.hole.r, true);
    if (k === 700) stage.rebase(560, -560);
    if (k % 5 !== 0) continue;
    stage.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const list: BufferAttribute[] = Object.values((o as Mesh).geometry.attributes) as BufferAttribute[];
      if ('instanceMatrix' in o) list.push(o.instanceMatrix as BufferAttribute);
      for (const a of list) {
        for (const r of a.updateRanges) {
          ranges++;
          if (r.start < 0 || r.count <= 0 || r.start + r.count > a.array.length) throw new Error(`bad range ${r.start}+${r.count} of ${a.array.length}`);
        }
      }
    });
    if (k % 100 !== 0) continue;
    let live = game.world.strays.length + game.bodies.count + game.people.count + game.boats.active + game.cycles.count + game.traffic.saddles.riders.length;
    for (const c of game.world.chunks.values()) for (const o of c.objs) if (o) live++;
    for (const c of game.traffic.cars) if (c.active) live++;
    for (const t of game.trains.list) if (t.active) live += t.cars.length + t.loads.length;
    for (const t of game.trams.list) live += t.coaches.length;
    expect(stage.instances).toBe(live);
    expect(stage.chunks.size).toBe(game.world.chunks.size);
  }
  expect(ranges).toBeGreaterThan(1000);
});

test('lamps are on where somebody is at the wheel, and off in whatever is parked', { timeout: 60_000 }, () => {
  const stage = new CityStage();
  const game = new Game({ seed: 3, stage, mass: 900, mode: 'sated' });
  game.prepare();
  const lit = (o: Obj): boolean => (stage.pools[o.arch.id]!.mesh.instanceColor!.array[o.slot * 3 + 2] ?? 0) < 1.5;
  /** The light of its lamps on the road. */
  const beam = (o: Obj): boolean => {
    const batch = (o.shadowSlot >= BENT ? stage.bent : stage.decals).mesh.geometry.getAttribute('aShape');
    return batch.array[(o.shadowSlot % BENT) * 4 + 2] === DECAL.car;
  };
  const wrong = new Set<string>();
  let parked = 0;
  let driven = 0;
  for (let k = 0; k < 30 * 20; k++) {
    game.update(1 / 30, k % 300 < 150 ? 1 : -1, 0);
    stage.flush(game.hole.r, true);
    if (k % 60 !== 59) continue;
    for (const c of game.world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.arch.cat !== 'vehicles' || c.herd.includes(o.index) || AFLOAT.has(o.arch.key) || o.arch.key === 'foodtruck') continue;
        parked++;
        // Some have people in them, like the campers of a campsite. That lights no lamp, also when it is drawn anew.
        if (parked % 3 === 0) {
          o.riders = 2;
          stage.moved(o);
        }
        if (lit(o) || beam(o)) wrong.add(`${o.arch.key} parked with its lamps on`);
      }
    }
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      if (c.obj.idle) {
        if (lit(c.obj) || beam(c.obj)) wrong.add(`${c.obj.arch.key} stands in a space with its lamps on`);
        continue;
      }
      driven++;
      if (!lit(c.obj) || !beam(c.obj)) wrong.add(`${c.obj.arch.key} drives without lamps`);
    }
  }
  // What has no lamps throws no light, whoever sits in it.
  const trailer = game.world.spawn(ARCH.trailer, game.hole.x + 30, game.hole.z, 0, 1, 1, 1, 0x2f8f9d, State.Driven);
  trailer.riders = 1;
  stage.moved(trailer);
  expect(beam(trailer)).toBe(false);
  game.world.destroy(trailer);
  for (const key of ['car', 'van', 'bus', 'harvester', 'tractor', 'scooter'] as const) expect(stage.pools[ARCH[key].id]!.lamps, key).toBe(true);
  // An engine in a siding of the plan, and one with a train.
  const siding = game.world.spawn(ARCH.loco, game.hole.x + 30, game.hole.z, 0, 1, 1, 1, 0x2f8f9d, State.Still);
  expect(lit(siding)).toBe(false);
  game.world.destroy(siding);
  const track = [...linesAround(game.world, game.hole.x, game.hole.z)].find((l) => l.kind === 'rail' && !l.layout && l.length > 60)!;
  for (const kind of ['passenger', 'freight'] as const) {
    const train = game.trains.launch(kind, track, 1, track.length - 5, 2)!;
    expect(lit(train.cars[0]!), kind).toBe(true);
  }
  expect(parked).toBeGreaterThan(100);
  expect(driven).toBeGreaterThan(100);
  expect([...wrong]).toEqual([]);
  // Whoever gets out turns them off.
  const { obj } = game.traffic.cars.find((c) => c.active && c.obj.arch.key !== 'foodtruck')!;
  obj.riders = 0;
  stage.moved(obj);
  expect([lit(obj), beam(obj)], 'driven by somebody who sits on it').toEqual([true, true]);
  // Parked, and a passenger has stayed in it.
  obj.idle = true;
  obj.riders = 1;
  stage.moved(obj);
  expect([lit(obj), beam(obj)]).toEqual([false, false]);
  obj.idle = false;
  stage.moved(obj);
  expect([lit(obj), beam(obj)]).toEqual([true, true]);
});

test('nothing that is parked has its lamps on in any of several cities, also when it is drawn anew', { timeout: 120_000 }, () => {
  const wrong = new Set<string>();
  let parked = 0;
  // Keep the models between runs, just as when starting another game.
  const stage = new CityStage();
  for (let seed = 1; seed <= 6; seed++) {
    const game = new Game({ seed, stage, mass: 900, mode: 'sated' });
    game.prepare();
    for (const [x, z] of [[0, 0], [280, 280]] as const) {
      game.hole.x = x;
      game.hole.z = z;
      for (let k = 0; k < 4; k++) game.update(1 / 30, 0, 0);
      stage.rebase(x - (x % 56), z - (z % 56));
      stage.flush(game.hole.r, true);
      for (const c of game.world.chunks.values()) {
        for (const o of c.objs) {
          if (!o || o.arch.cat !== 'vehicles' || c.herd.includes(o.index) || AFLOAT.has(o.arch.key) || o.arch.key === 'foodtruck') continue;
          parked++;
          const batch = (o.shadowSlot >= BENT ? stage.bent : stage.decals).mesh.geometry.getAttribute('aShape');
          const beam = o.shadowSlot >= 0 && batch.array[(o.shadowSlot % BENT) * 4 + 2] === DECAL.car;
          if (beam || stage.pools[o.arch.id]!.mesh.instanceColor!.array[o.slot * 3 + 2]! < 1.5) wrong.add(`${o.arch.key} in city ${seed}`);
        }
      }
    }
    stage.clear();
  }
  expect(parked).toBeGreaterThan(80);
  expect([...wrong]).toEqual([]);
});

test('the ground is drawn after the city and roughly from its top layer down, so that little of it is painted twice', () => {
  const stage = new CityStage();
  const game = new Game({ seed: 12, stage });
  game.prepare();
  let grounds = 0;
  let first = 0;
  let last = 0;
  stage.group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const g = (o as Mesh).geometry;
    if (!g.getAttribute('aKind')) return expect(o.renderOrder === 0 || o.renderOrder > 1).toBe(true);
    grounds++;
    expect(o.renderOrder).toBe(1);
    // The layer is kept in the fourth part of the colour.
    const layer = g.getAttribute('color');
    const { count } = g.drawRange;
    expect(count % 3).toBe(0);
    for (let k = 0; k < count; k++) {
      if (k < count / 2) first += layer.getW(g.index!.getX(k)) / count;
      else last += layer.getW(g.index!.getX(k)) / count;
    }
  });
  expect(grounds).toBeGreaterThan(5);
  expect(first).toBeGreaterThan(last * 1.1);
});

test('something added and removed in the same frame does not upload anything odd', () => {
  const stage = new CityStage();
  const game = new Game({ seed: 12, stage });
  game.prepare();
  stage.flush(1, true);
  const cans = stage.pools.find((p) => p.arch.key === 'can')!;
  const chunk = [...game.world.chunks.values()].find((c) => c.objs.some((o) => o?.arch.key === 'can'))!;
  const o = chunk.objs.find((q) => q?.arch.key === 'can')!;
  const extra = game.world.spawn(o.arch, 0, 0, 0, 1, 1, 1, 0, 0);
  game.world.abandon(extra);
  game.world.destroy(extra);
  stage.flush(1, true);
  for (const r of cans.mesh.instanceMatrix.updateRanges) expect(r.count).toBeGreaterThan(0);
});
