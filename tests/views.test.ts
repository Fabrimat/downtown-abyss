import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LAYERS, Overlay, type Layer } from '../src/dev/overlay';
import { GOING, inside, put, send, type Way } from '../src/dev/place';
import { PLACES, Search, type Place } from '../src/dev/search';
import { session } from '../src/dev/session';
import { describe as tell, everything, yawOf } from '../src/dev/things';
import type { View } from '../src/render/view';
import { ARCHETYPES } from '../src/sim/archetypes';
import { Game } from '../src/sim/game';
import { State } from '../src/sim/world';

/** Looks straight down from the hole: ten pixels to a metre. */
const eye = (g: Game): View => {
  const batch = { count: 1, place: { array: [1, 2, 3, 4] }, shape: { array: [0, 1, 0, 0.5] }, tint: { array: [1, 0, 0, 0.4] } };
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
    for (const part of ['private aim(game: Game, dt: number): void', 'this.camera', 'private readonly fog = ']) expect(view).toContain(part);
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
      const o = GOING[way].map((k) => send(g, way, k)).find((k) => k !== null)!;
      expect(o, way).toBeTruthy();
      const [x, z] = [o.x, o.z];
      for (let k = 0; k < 60; k++) g.update(1 / 30, 0, 0);
      expect(Math.hypot(o.x - x, o.z - z), way).toBeGreaterThan(0.5);
    }
    expect([...everything(g)].length).toBeGreaterThan(100);
  });
});

describe('the next place of a kind', () => {
  it('is found for every kind, and is another one the second time', () => {
    const search = new Search(() => 0);
    const missing: string[] = [];
    // Of those that take long only some that are close by.
    for (const k of (Object.keys(PLACES) as Place[]).filter((p) => !Search.slow(p) || ['busstop', 'church', 'farm', 'lights'].includes(p))) {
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
