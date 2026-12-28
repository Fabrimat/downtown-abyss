/** The renderer's copy of the city, checked without a graphics context. */
import { Mesh, type BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { CityStage } from '../src/render/stage';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game } from '../src/sim/game';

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
    expect(stage.instances).toBe(live);
    expect(stage.chunks.size).toBe(game.world.chunks.size);
  }
  expect(ranges).toBeGreaterThan(1000);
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
