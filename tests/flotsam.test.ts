/** What falls into open water: it sinks with bubbles, or floats, drifts and can still be eaten. */
import { describe, expect, test } from 'vitest';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Bodies, type HoleShape } from '../src/sim/bodies';
import { draught } from '../src/sim/buoyancy';
import { Flotsam } from '../src/sim/flotsam';
import { slicesOf, Whole } from '../src/sim/slices';
import { WATER } from '../src/sim/terrain';
import { State, World, type Obj } from '../src/sim/world';
import { DT, waters } from './places';

const SEED = 3;
const FAR: HoleShape = { x: 1e6, z: 1e6, r: 1, vx: 0, vz: 0 };
const places = waters(SEED);
const [X, Z] = (places.offing ?? places.coast)!;

interface Sea {
  world: World;
  bodies: Bodies;
  flotsam: Flotsam;
  eaten: Obj[];
  splashes: number;
  bubbles: number;
}

/** Open water with nothing on it. */
function sea(x = X, z = Z): Sea {
  const world = new World(SEED);
  world.stream(x, z, 60, Infinity);
  for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o) world.destroy(o);
  const eaten: Obj[] = [];
  const bodies = new Bodies(world, (o) => eaten.push(o));
  const out: Sea = { world, bodies, flotsam: new Flotsam(world, bodies), eaten, splashes: 0, bubbles: 0 };
  bodies.onSplash = () => out.splashes++;
  bodies.onBubbles = () => out.bubbles++;
  return out;
}

function put(s: Sea, key: ArchKey, x = X, z = Z, y = 2): Obj {
  const o = s.world.spawn(ARCH[key], x, z, 0.4, 1, 1, 1, 0xffffff, State.Still);
  o.y = y;
  s.bodies.add(o);
  return o;
}

function run(s: Sea, seconds: number, hole = FAR, each: () => void = () => undefined): void {
  for (let t = 0; t < seconds; t += DT) {
    s.bodies.step(DT, hole, 1);
    s.flotsam.update(DT, null);
    each();
  }
}

/** Height of the middle of an object over the water. */
function middle(o: Obj): number {
  return o.y + (1 - 2 * (o.qx * o.qx + o.qz * o.qz)) * ((o.arch.h * o.sy) / 2);
}

test('the place is deep and open', () => {
  const { world } = sea();
  expect(world.land.ground(X, Z)).toBeLessThan(WATER - 5);
  expect(world.open(X, Z)).toBe(true);
});

describe('what is heavy goes down', () => {
  test.each<ArchKey>(['car', 'bus', 'lamp', 'house'])('%s', (key) => {
    const s = sea();
    const o = put(s, key);
    const deep = WATER - s.world.land.ground(X, Z);
    let fastest = 0;
    let last = middle(o);
    run(s, 26, FAR, () => {
      const y = middle(o);
      fastest = Math.max(fastest, Math.abs(y - last) / DT);
      last = y;
    });
    expect(s.splashes).toBe(1);
    expect(s.bubbles).toBeGreaterThan(5);
    expect(s.bodies.count, 'still in the solver').toBe(0);
    expect(o.state).toBe(State.Still);
    // On the bed, not in it and not above it.
    expect(middle(o)).toBeLessThan(-deep + Math.hypot(ARCH[key].w, ARCH[key].h, ARCH[key].d) / 2 + 0.2);
    expect(middle(o)).toBeGreaterThan(-deep - 0.2);
    expect(fastest).toBeLessThan(15);
    expect(s.flotsam.afloat).toBe(0);
  });

  test('a car swims for a moment first', () => {
    const s = sea();
    const o = put(s, 'car', X, Z, 0.5);
    run(s, 1.2);
    expect(middle(o)).toBeGreaterThan(-1.2);
  });
});

describe('what is light stays up', () => {
  test.each<ArchKey>(['container', 'crate', 'log', 'beachball', 'pallet'])('%s', (key) => {
    const s = sea();
    const o = put(s, key);
    run(s, 26);
    expect(s.splashes).toBe(1);
    expect(s.bubbles).toBe(0);
    expect(s.bodies.count).toBe(0);
    expect(s.flotsam.afloat).toBe(1);
    const size = Math.max(ARCH[key].w, ARCH[key].h, ARCH[key].d);
    expect(draught(ARCH[key])).toBeLessThan(1);
    expect(Math.abs(middle(o))).toBeLessThan(size / 2 + 0.1);
  });

  test('and drifts, slowly and without a jump', () => {
    const s = sea();
    const o = put(s, 'container');
    run(s, 26);
    const { x, z } = o;
    let last = [o.x, o.y, o.z] as const;
    let leap = 0;
    run(s, 20, FAR, () => {
      leap = Math.max(leap, Math.hypot(o.x - last[0], o.y - last[1], o.z - last[2]));
      last = [o.x, o.y, o.z];
    });
    expect(Math.hypot(o.x - x, o.z - z)).toBeGreaterThan(3);
    expect(leap).toBeLessThan(0.02);
    expect(s.world.land.ground(o.x, o.z)).toBeLessThan(WATER);
  });

  test('two of them do not end up in one another', () => {
    const s = sea();
    const a = put(s, 'container', X, Z);
    const b = put(s, 'container', X + 12, Z);
    run(s, 26);
    const apart = Math.hypot(a.x - b.x, a.z - b.z);
    run(s, 60);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(Math.min(apart, a.reach + b.reach) - 0.2);
  });
});

describe('the hole still gets it', () => {
  test.each<ArchKey>(['container', 'car'])('%s', (key) => {
    const s = sea();
    const o = put(s, key);
    run(s, 26);
    const hole: HoleShape = { x: o.x, z: o.z, r: ARCH[key].need * 1.5, vx: 0, vz: 0 };
    s.bodies.add(o);
    run(s, 5, hole);
    expect(s.eaten).toEqual([o]);
    expect(s.bodies.count).toBe(0);
    expect(s.flotsam.afloat).toBe(0);
  });
});

test.each<ArchKey>(['jetty', 'pontoon'])('what is left of a %s stands where it was, and does not drift away', (key) => {
  const s = sea();
  const [piece] = slicesOf(ARCH[key])!;
  const o = s.world.leave(s.world.spawn(piece!, X, Z, 0.4, 1, 1, 1, 0xffffff, State.Still), new Whole(), 0.25, ARCH[key].need);
  const { x, y, z } = o;
  run(s, 12);
  expect(s.bodies.count).toBe(0);
  expect([o.x, o.y, o.z, o.state]).toEqual([x, y, z, State.Still]);
});

describe('the edge of a quay', () => {
  /** A place in the water of the port, and the way from there straight at the wall. */
  function wall(): { x: number; z: number; dx: number; dz: number; far: number } {
    const [x, z] = places.port!;
    const { land } = new World(SEED);
    let best = { x, z, dx: 0, dz: 0, far: Infinity };
    for (let k = 0; k < 64; k++) {
      const dx = Math.cos((k * Math.PI) / 32);
      const dz = Math.sin((k * Math.PI) / 32);
      for (let far = 1; far < Math.min(best.far, 140); far += 0.5) {
        if (land.surface(x + dx * far, z + dz * far) <= WATER + 0.8) continue;
        // A wall, not a beach.
        if (land.ground(x + dx * (far - 2), z + dz * (far - 2)) < WATER - 2) best = { x, z, dx, dz, far };
        break;
      }
    }
    expect(best.far).toBeLessThan(140);
    return best;
  }

  test('is a wall for what floats against it', () => {
    const w = wall();
    const s = sea(w.x, w.z);
    const o = put(s, 'crate', w.x + w.dx * (w.far - 8), w.z + w.dz * (w.far - 8), 0);
    const b = s.bodies.list.find((k) => k.active && k.obj === o)!;
    let closest = Infinity;
    for (let t = 0; t < 8; t += DT) {
      b.vx = w.dx * 4;
      b.vz = w.dz * 4;
      s.bodies.step(DT, FAR, 1);
      expect(s.world.land.surface(b.px, b.pz)).toBe(WATER);
      closest = Math.min(closest, w.far - (b.px - w.x) * w.dx - (b.pz - w.z) * w.dz);
    }
    expect(closest, 'it did reach the wall').toBeLessThan(1);
  });

  test('stops a tree that lies on its side and drifts towards it, top first or foot first', () => {
    const w = wall();
    const wide = ARCH.poplar.h;
    for (const way of [1, -1]) {
      const s = sea(w.x, w.z);
      const o = put(s, 'poplar', w.x + w.dx * (w.far - 13), w.z + w.dz * (w.far - 13), 0);
      run(s, 26);
      expect(s.flotsam.afloat).toBe(1);
      // Laid down again so that it points at the wall or away from it, with a wind that blows there.
      const { x, z } = { x: w.x + w.dx * (w.far - 11), z: w.z + w.dz * (w.far - 11) };
      const a = Math.SQRT1_2;
      Object.assign(o, { x, z, qx: a * w.dz * way, qy: 0, qz: -a * w.dx * way, qw: a });
      const top = (): [number, number] => [o.x + 2 * (o.qx * o.qy - o.qw * o.qz) * wide, o.z + 2 * (o.qy * o.qz + o.qw * o.qx) * wide];
      expect((top()[0] - o.x) * w.dx + (top()[1] - o.z) * w.dz).toBeCloseTo(wide * way, 3);
      const flotsam = s.flotsam as unknown as { drift(o: Obj, r: unknown, dt: number, wind: number): void; rest: Map<Obj, unknown> };
      const wind = Math.atan2(w.dx, w.dz);
      const from = (o.x - w.x) * w.dx + (o.z - w.z) * w.dz;
      let dry = 0;
      for (let t = 0; t < 60; t += DT) {
        flotsam.drift(o, flotsam.rest.get(o), DT, wind);
        for (const [px, pz] of [[o.x, o.z], top()] as const) if (s.world.land.surface(px, pz) > WATER) dry++;
      }
      expect(dry, `on land for ${dry} steps, pointing ${way > 0 ? 'at the wall' : 'away'}`).toBe(0);
      expect((o.x - w.x) * w.dx + (o.z - w.z) * w.dz - from, 'it did drift').toBeGreaterThan(0.5);
    }
  });

  /** A tree that lies in the water with its foot at (x, z) and its top towards (dx, dz), and how it drifts. */
  function lay(x: number, z: number, dx: number, dz: number): { s: Sea; o: Obj; top(): [number, number]; drift(wind: number, phase: number): void } {
    const w = wall();
    const s = sea(w.x, w.z);
    const o = put(s, 'poplar', w.x + w.dx * (w.far - 13), w.z + w.dz * (w.far - 13), 0);
    run(s, 26);
    const a = Math.SQRT1_2;
    Object.assign(o, { x, z, qx: a * dz, qy: 0, qz: -a * dx, qw: a });
    const flotsam = s.flotsam as unknown as { drift(o: Obj, r: { phase: number }, dt: number, wind: number): void; rest: Map<Obj, { phase: number }> };
    const long = ARCH.poplar.h;
    return {
      s,
      o,
      top: () => [o.x + 2 * (o.qx * o.qy - o.qw * o.qz) * long, o.z + 2 * (o.qy * o.qz + o.qw * o.qx) * long],
      drift(wind, phase) {
        const r = flotsam.rest.get(o)!;
        r.phase = phase;
        flotsam.drift(o, r, DT, wind);
      },
    };
  }

  test.each([1, -1])('keeps a tree beside it from turning into it (%i)', (sense) => {
    const w = wall();
    // Along the wall, as close as the wind can press it.
    const back = w.far - 2.5;
    const t = lay(w.x + w.dx * back - w.dz * 4, w.z + w.dz * back + w.dx * 4, w.dz, -w.dx);
    let dry = 0;
    let turned = 0;
    const [x0, z0] = [t.top()[0] - t.o.x, t.top()[1] - t.o.z];
    for (let k = 0; k * DT < 90; k++) {
      t.drift(Math.atan2(w.dx, w.dz), (sense * Math.PI) / 6);
      const [x, z] = t.top();
      if (t.s.world.land.surface(x, z) > WATER || t.s.world.land.surface(t.o.x, t.o.z) > WATER) dry++;
      turned = Math.max(turned, Math.abs(Math.atan2((x - t.o.x) * z0 - (z - t.o.z) * x0, (x - t.o.x) * x0 + (z - t.o.z) * z0)));
    }
    expect(dry, 'steps with an end in the wall').toBe(0);
    expect(turned, 'it did turn as far as there was room').toBeGreaterThan(0.02);
  });

  test('lets go of a tree whose top came to lie on it', () => {
    const w = wall();
    const back = w.far - ARCH.poplar.h + 1.5;
    const t = lay(w.x + w.dx * back, w.z + w.dz * back, w.dx, w.dz);
    expect(t.s.world.land.surface(...t.top())).toBeGreaterThan(WATER);
    for (let k = 0; k * DT < 30; k++) t.drift(Math.atan2(-w.dx, -w.dz), 0);
    expect(t.s.world.land.surface(...t.top())).toBe(WATER);
  });

  test('is a step down for what is pushed over it', () => {
    const w = wall();
    const s = sea(w.x, w.z);
    const { land } = s.world;
    const o = put(s, 'crate', w.x + w.dx * (w.far + 2), w.z + w.dz * (w.far + 2), 0);
    const b = s.bodies.list.find((k) => k.active && k.obj === o)!;
    b.vx = -w.dx * 7;
    b.vz = -w.dz * 7;
    const height = (): number => land.surface(o.x, o.z) + middle(o);
    let last = height();
    let leap = 0;
    run(s, 10, FAR, () => {
      leap = Math.max(leap, Math.abs(height() - last));
      last = height();
    });
    expect(s.splashes).toBe(1);
    expect(leap, 'it falls, and is not moved').toBeLessThan(0.3);
    expect(land.surface(o.x, o.z)).toBe(WATER);
    expect(Math.abs(middle(o))).toBeLessThan(1);
  });
});

test('the same fall twice is the same fall', () => {
  const ends = [0, 1].map(() => {
    const s = sea();
    const o = put(s, 'container');
    run(s, 40);
    return [o.x, o.y, o.z, o.qx, o.qy, o.qz, o.qw];
  });
  expect(ends[0]).toEqual(ends[1]);
});
