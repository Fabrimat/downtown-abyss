import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FreeCamera } from '../src/dev/camera';
import { LAYERS, Overlay, type Layer } from '../src/dev/overlay';
import { GOING, inside, put, send, type Way } from '../src/dev/place';
import { PLACES, Search, type Place } from '../src/dev/search';
import { session } from '../src/dev/session';
import { describe as tell, everything, yawOf } from '../src/dev/things';
import type { View } from '../src/render/view';
import { ARCHETYPES } from '../src/sim/archetypes';
import { shared } from '../src/render/materials';
import { Game } from '../src/sim/game';
import { State } from '../src/sim/world';

/** Looks straight down from the hole: ten pixels to a metre. */
const eye = (g: Game): View => {
  const batch = { count: 1, place: { array: [g.hole.x + 1, g.hole.z + 2, 3, 4] }, shape: { array: [0, 1, 0, 0.5] }, tint: { array: [1, 0, 0, 0.4] } };
  return {
    stage: { decals: batch, bent: { ...batch, count: 0 } },
    project: (x: number, y: number, z: number, out: { x: number; y: number }) => {
      out.x = 200 + (x - g.hole.x) * 10;
      out.y = 400 + (z - g.hole.z) * 10 - y * 4;
      return true;
    },
  } as unknown as View;
};

/** Counts what is drawn, and never takes a place that is no number. */
function paper(): { strokes: number } {
  const seen = { strokes: 0 };
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (own, k: string) =>
      k === 'measureText'
        ? () => ({ width: 10 })
        : (own[k] ??
          ((...a: unknown[]) => {
            if (['stroke', 'fill', 'fillText'].includes(k)) seen.strokes++;
            for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${k} with ${v}`);
          })),
  });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, setAttribute: () => undefined, getContext: () => pen, width: 0, height: 0 }) });
  vi.stubGlobal('innerWidth', 400);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('devicePixelRatio', 1);
  return seen;
}

let g: Game;
beforeAll(() => {
  g = new Game({ seed: 7, mass: 60 });
  g.prepare();
  for (let k = 0; k < 90; k++) g.update(1 / 30, 0, 0);
});

describe('drawings over the city', () => {
  it('reach for things in the renderer that are still there', () => {
    const view = readFileSync('src/render/view.ts', 'utf8');
    for (const part of ['this.eye?.(game);', 'this.scene.fog = this.fog;']) expect(view).toContain(part);
    const stage = readFileSync('src/render/stage.ts', 'utf8');
    for (const part of ['readonly decals: Decals', ' bent: Decals', 'private readonly place:', 'private readonly shape:', 'private readonly tint:']) expect(stage).toContain(part);
  });

  it('draw something for every layer, and nothing once they are off', () => {
    const seen = paper();
    // Beside a station there is something for everybody.
    const [x, z] = new Search(() => 0).next(g.world, 'station', 0, 0)!;
    const g2 = new Game({ seed: 7, x, z, mass: 60 });
    g2.prepare();
    for (let k = 0; k < 90; k++) g2.update(1 / 30, 0, 0);
    send(g2, 'rail', 'passenger');
    g2.world.lens.follow(g2.hole, 0, 0.5);
    const o = new Overlay(eye(g2));
    for (const k of Object.keys(LAYERS) as Layer[]) {
      o.on.clear();
      o.on.add(k);
      seen.strokes = 0;
      o.draw(g2, true);
      expect(seen.strokes, k).toBeGreaterThan(0);
    }
    o.on.clear();
    seen.strokes = 0;
    o.draw(g2, true);
    expect(seen.strokes).toBe(0);
  });

  it('find the thing under a finger, and let go of it when it is gone', () => {
    paper();
    const o = new Overlay(eye(g));
    const car = put(g, 'bus');
    o.pick(g, 200, 400 + (car.z - g.hole.z) * 10 - 5);
    expect(o.picked).toBe(car);
    const text = tell(g, car).join('\n');
    expect(text).toContain('Bus (bus, vehicles)');
    expect(text).toContain('stands');
    g.world.destroy(car);
    o.draw(g, true);
    expect(o.picked).toBeNull();
  });

  it('do not take a stranger for the thing that was tapped', () => {
    paper();
    const o = new Overlay(eye(g));
    const first = put(g, 'person');
    o.take(g, first);
    g.world.destroy(first);
    // Whatever is destroyed is used again for the next one, here even of the same kind.
    const second = put(g, 'person');
    expect(second).toBe(first);
    o.draw(g, true);
    expect(o.picked).toBeNull();
    g.world.destroy(second);
  });
});

describe('the free camera', () => {
  it('stays where it is while the hole moves, and goes along with a jump and a new run', () => {
    const camera = { position: { set: () => undefined }, rotation: { set: () => undefined }, updateProjectionMatrix: () => undefined, updateMatrixWorld: () => undefined };
    const view = { eye: null, camera, scene: { fog: {} }, stage: { land: { surface: () => 0 } } } as unknown as View;
    vi.spyOn(shared.uEye.value, 'copy').mockImplementation(() => shared.uEye.value);
    const free = new FreeCamera(view);
    const run = (x: number, z: number): Game => ({ hole: { x, z }, lens: { dist: 60, pitch: 1 } }) as unknown as Game;
    const game = run(10, 20);
    free.take(game);
    view.eye!(game);
    game.hole.x = 12;
    view.eye!(game);
    expect([free.x, free.z]).toEqual([10, 20]);
    Object.assign(game.hole, { x: 900, z: -300 });
    view.eye!(game);
    expect([free.x, free.z]).toEqual([900, -300]);
    view.eye!(run(5, 6));
    expect([free.x, free.z]).toEqual([5, 6]);
  });
});

describe('putting things into the city', () => {
  it('works for every kind of thing, and marks the session', () => {
    for (const a of ARCHETYPES) {
      const o = put(g, a.key);
      expect(o.state).toBe(State.Still);
      expect(g.hole.z - o.z).toBeGreaterThan(g.hole.r);
      expect(tell(g, o).every((t) => !/undefined|NaN/.test(t)), a.key).toBe(true);
      g.world.destroy(o);
    }
    expect(session.marked).toBe(true);
    expect(yawOf({ qx: 0, qy: Math.sin(0.35), qz: 0, qw: Math.cos(0.35) })).toBeCloseTo(0.7);
  });

  it('sends somebody on their way who then moves by themselves', () => {
    const { people, boats, game } = inside(g);
    expect([people.slot, people.paths, people.create, people.stroll, boats.spawn, game.env].every((f) => typeof f === 'function')).toBe(true);
    for (const way of ['road', 'walk'] as const) {
      const all = GOING[way].flatMap((k) => send(g, way, k) ?? []);
      expect(all.length, way).toBeGreaterThan(0);
      const from = all.map((o) => [o.x, o.z] as const);
      for (let k = 0; k < 60; k++) g.update(1 / 30, 0, 0);
      // One or the other may stop to look at the hole.
      expect(Math.max(...all.map((o, k) => Math.hypot(o.x - from[k]![0], o.z - from[k]![1]))), way).toBeGreaterThan(0.5);
    }
    expect([...everything(g)].length).toBeGreaterThan(100);
  });

  it('sends what was asked for, or nobody', () => {
    const search = new Search(() => 0);
    // Where the bus of a line is already, no other one of that line comes. So the road is cleared of them first.
    const stops = Array.from({ length: 4 }, () => {
      const [x, z] = search.next(g.world, 'busstop', 0, 0)!;
      const there = new Game({ seed: 7, x, z });
      there.prepare();
      for (const c of there.traffic.cars) {
        if (!c.active || c.obj.arch.key !== 'bus') continue;
        there.world.destroy(c.obj);
        there.traffic.release(c);
      }
      return there;
    });
    let buses = 0;
    for (const at of [g, ...stops])
      // The bus first: of every line there is only one close by, and it needs a free place on its own way.
      for (const k of [...GOING.road].sort((a, b) => Number(b === 'bus') - Number(a === 'bus')))
        for (let n = 0; n < (k === 'bus' ? 12 : 4); n++) {
          const cars = at.traffic.cars.filter((c) => c.active).length;
          const o = send(at, 'road', k);
          if (o) expect(o.arch.key).toBe(k);
          else expect(at.traffic.cars.filter((c) => c.active).length).toBe(cars);
          if (o?.arch.key === 'bus' && at !== g) buses++;
        }
    expect(buses).toBeGreaterThan(0);
  });
});

describe('the next place of a kind', () => {
  it('is found for every kind, and is another one the second time', () => {
    const search = new Search(() => 0);
    const missing: string[] = [];
    // Of those that take long only some that are close by.
    for (const k of (Object.keys(PLACES) as Place[]).filter((p) => !['camp', 'ferry', 'lighthouse', 'marina', 'port', 'skyscraper', 'windmill'].includes(p))) {
      const first = search.next(g.world, k, 0, 0);
      if (!first) {
        missing.push(k);
        continue;
      }
      const second = search.next(g.world, k, 0, 0);
      if (second) expect(Math.hypot(first[0] - second[0], first[1] - second[1]), k).toBeGreaterThan(90);
    }
    expect(missing).toEqual([]);
  });

  it('begins again with the closest one when the time is up, and in another city', () => {
    let now = 0;
    const search = new Search(() => now);
    const first = search.next(g.world, 'downtown', 0, 0)!;
    expect(search.late).toBe(false);
    // From here on every look at the clock is a long time later.
    const hurry = vi.spyOn(search as unknown as { now(): number }, 'now').mockImplementation(() => (now += 5000));
    for (const k of ['downtown', 'lighthouse'] as const) expect([search.next(g.world, k, 0, 0), search.late]).toEqual([null, true]);
    hurry.mockImplementation(() => 0);
    expect(search.next(g.world, 'downtown', 0, 0)).toEqual(first);
    expect(search.next(g.world, 'downtown', 0, 0)).not.toEqual(first);
    const there = new Game({ seed: 8 }).world;
    const other = search.next(there, 'downtown', 0, 0);
    expect(other).toEqual(new Search(() => 0).next(there, 'downtown', 0, 0));
    expect(search.next(g.world, 'downtown', 0, 0)).toEqual(first);
  });

  it('lies where such a thing is', () => {
    const search = new Search(() => 0);
    const [x, z] = search.next(g.world, 'water', 0, 0)!;
    expect(g.world.land.ground(x, z)).toBeLessThan(0);
  });

  it('has a place for boats and trains', () => {
    const search = new Search(() => 0);
    for (const [kind, way] of [['water', 'water'], ['station', 'rail']] as [Place, Way][]) {
      const [x, z] = search.next(g.world, kind, 0, 0)!;
      const there = new Game({ seed: 7, x, z });
      there.prepare();
      expect(GOING[way].some((k) => send(there, way, k) !== null), way).toBe(true);
    }
  });
});
