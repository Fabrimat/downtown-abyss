/** Long and high things that come apart in the hole: only for the eye, never more than allowed, and never left behind. */
import { Quaternion, Vector3, type BufferGeometry } from 'three';
import { describe, expect, test, vi } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Breaking } from '../src/render/breaking';
import { buildModel, type Parts } from '../src/render/geometry';
import { JOINTS } from '../src/render/joints';
import { LEVELS } from '../src/render/quality';
import { saw, sawing, type Piece } from '../src/render/saw';
import { CityStage } from '../src/render/stage';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { State, type Obj } from '../src/sim/world';
import { massFor } from './places';

const KINDS = Object.keys(JOINTS) as ArchKey[];
const DT = 1 / 30;

const area = (g: BufferGeometry): number => {
  const p = g.getAttribute('position');
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [ux, uy, uz] = [p.getX(i + 1) - p.getX(i), p.getY(i + 1) - p.getY(i), p.getZ(i + 1) - p.getZ(i)];
    const [vx, vy, vz] = [p.getX(i + 2) - p.getX(i), p.getY(i + 2) - p.getY(i), p.getZ(i + 2) - p.getZ(i)];
    sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return sum;
};
const box = (g: BufferGeometry): number[] => {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  return [...min.toArray(), ...max.toArray()];
};

describe('the parts of a model', () => {
  test.each(KINDS)('%s comes apart at its joints, and nothing of it is lost', (key) => {
    const { geometry } = buildModel(key);
    const joints = JOINTS[key]!;
    for (let n = 1; n <= joints.length; n++) {
      const parts = saw(geometry, joints.slice(0, n));
      // Every joint finds something, or the model has changed and the list has not.
      expect(parts.length, `${n} joints`).toBe(n + 1);
      const all = parts.map((p) => box(p.geometry));
      box(geometry).forEach((v, k) => expect(k < 3 ? Math.min(...all.map((b) => b[k]!)) : Math.max(...all.map((b) => b[k]!)), `side ${k}`).toBeCloseTo(v, 3));
      const whole = area(geometry);
      const sum = parts.reduce((s, p) => s + area(p.geometry), 0);
      expect(sum).toBeGreaterThan(whole - 0.01);
      expect(sum).toBeLessThan(whole * 2);
      for (const p of parts) {
        const { cold, leaves } = p.geometry.userData as Parts;
        expect(cold).toBeLessThanOrEqual(leaves);
        expect(leaves).toBeLessThanOrEqual(p.geometry.getAttribute('position').count);
        expect(Object.keys(p.geometry.attributes).sort()).toEqual(Object.keys(geometry.attributes).sort());
        for (const h of p.half) expect(h).toBeGreaterThan(0.005);
      }
    }
  });

  test('only long and high things that stand still are listed, and nothing that drives or carries a load', () => {
    // What goes in as one lump goes down as one.
    for (const key of ['container', 'containers', 'boxbay', 'kiosk', 'stall', 'marketstall', 'sitehut', 'ticketbooth', 'statue', 'playtower', 'fairstall', 'xmasstall', 'cocoastand', 'cheesestand', 'pretzelcart', 'icekiosk', 'flowerkiosk', 'tree', 'bigtree', 'appletree'] as const) expect(KINDS).not.toContain(key);
    const rails: ArchKey[] = ['trammast', 'wirepole', 'tramsign','tramlight', 'railsignal', 'stairs', 'tramshelter', 'straittramshelter', 'straittramlamp'];
    for (const key of KINDS) {
      const { cat, w, h, d } = ARCH[key];
      expect(cat, key).not.toBe('vehicles');
      if (cat === 'rail') expect(rails, key).toContain(key);
      const [thin, , long] = [w, h, d].sort((a, b) => a - b);
      expect(long, key).toBeGreaterThan(thin! * 1.5);
      expect((buildModel(key).geometry.userData as Parts).kits, key).toBe(false);
    }
  });

  test('what stands in a garden comes apart like its kin in the street', () => {
    for (const key of ['parkrail', 'parkgate', 'triplelamp', 'camerapole', 'noticeboard'] as const) expect(KINDS).toContain(key);
  });

  test('nothing comes apart that the shader moves by the clock', () => {
    const moves = (key: ArchKey): boolean => {
      const fx = buildModel(key).geometry.getAttribute('aFx');
      return Array.from({ length: fx.count }, (_, i) => fx.getZ(i)).some((part) => part > 0);
    };
    expect(moves('crane')).toBe(true);
    expect(KINDS.filter(moves)).toEqual([]);
  });
});

interface Bite {
  key: ArchKey;
  points: number;
}

/** How far the sides of all parts go through the ground beside the opening. */
function outside(breaking: Breaking, hole: { x: number; z: number; r: number }): number {
  const { shards } = breaking as unknown as { shards: { obj: Obj; piece: Piece; px: number; py: number; pz: number }[] };
  const v = new Vector3();
  const q = new Quaternion();
  let worst = 0;
  for (const { obj: o, piece, px, py, pz } of shards) {
    const p = piece.geometry.getAttribute('position');
    q.set(o.qx, o.qy, o.qz, o.qw);
    const at = Array.from({ length: p.count }, (_, i) => {
      v.fromBufferAttribute(p, i);
      v.set((v.x - piece.mid[0]) * o.sx, (v.y - piece.mid[1]) * o.sy, (v.z - piece.mid[2]) * o.sz).applyQuaternion(q);
      return [px + v.x - hole.x, py + v.y, pz + v.z - hole.z] as const;
    });
    at.forEach(([x, y, z], i) => {
      const [u, w, t] = at[i % 3 === 2 ? i - 2 : i + 1]!;
      if ((y < 0) !== (w < 0)) worst = Math.max(worst, Math.hypot(x + ((u - x) * y) / (y - w), z + ((t - z) * y) / (y - w)) - hole.r);
    });
  }
  return worst;
}

/** It holds all models of the city, which takes a while, so there is only one of them. */
const shared = new CityStage();

/** A hole that stands still, and things that are put over it. */
class Table {
  readonly bites: Bite[] = [];
  readonly stage = shared;
  readonly game: Game;
  readonly breaking: Breaking;
  most = 0;

  constructor(readonly r: number, level: number | null, calm = false, city = false) {
    shared.clear();
    [shared.breaking.most, shared.breaking.each] = [0, 0];
    this.game = new Game({ seed: 12, stage: this.stage, mass: massFor(r), mode: 'sated', hooks: { ...NO_HOOKS, swallowed: (o, points) => void this.bites.push({ key: o.arch.key, points }) } });
    // Nothing else is needed for a fall, and a city takes its time.
    if (city) this.game.prepare();
    this.breaking = this.stage.breaking;
    if (level !== null) [this.breaking.most, this.breaking.each] = LEVELS[level]!.parts;
    this.breaking.calm = calm;
  }

  put(key: ArchKey, turn = 0.4, tint = 0xffffff): Obj {
    const { world, hole } = this.game;
    const o = world.spawn(ARCH[key], hole.x, hole.z, turn, 1, 1, 1, tint, State.Still);
    // Somebody has been in its street for a while.
    if (this.breaking.each >= 2 && ARCH[key].need >= hole.r * 0.2) for (let k = 0; k < 4000 && !this.breaking.ready(key); k++) this.breaking.update(0, [], { x: 0, z: 0, r: ARCH[key].need, vx: 0, vz: 0 });
    expect(this.game.claim(o, 0, 0)).toBe(true);
    return o;
  }

  step(seconds: number, each: () => void = () => undefined): void {
    const { game } = this;
    for (let t = 0; t < seconds; t += DT) {
      game.hole.vx = game.hole.vz = 0;
      game.bodies.step(DT, game.hole, 1);
      this.breaking.update(DT, game.bodies.list, game.hole);
      this.stage.flush(game.hole.r, true);
      this.most = Math.max(this.most, this.breaking.count);
      each();
    }
  }
}

if (process.env['REPORT'])
  for (const key of KINDS) {
    const model = buildModel(key).geometry;
    const began = performance.now();
    saw(model, JOINTS[key]!);
    // The best of five, for the machine does other things as well.
    const long = Array.from({ length: 5 }, () => {
      let [longest, last] = [0, performance.now()];
      for (const steps = sawing(model, JOINTS[key]!); !steps.next().done; last = performance.now()) longest = Math.max(longest, performance.now() - last);
      return longest;
    });
    console.log(`${key} longest step ${Math.min(...long).toFixed(2)}`);
    console.log(`${key} cut in ${(performance.now() - began).toFixed(1)} ms`);
    const { geometry, triangles } = buildModel(key);
    console.log(key, triangles, '=', saw(geometry, JOINTS[key]!).map((p) => `${p.half.map((h) => (2 * h).toFixed(1)).join('x')} ${p.triangles}`).join(' | '));
  }

describe('in the hole', () => {
  test('everything on the list falls in parts, counts once, and is gone after a moment', { timeout: 60_000 }, () => {
    const waiting = [...KINDS].sort((a, b) => ARCH[a].need - ARCH[b].need);
    while (waiting.length > 0) {
      // As many as are large enough for one hole.
      const r = ARCH[waiting[0]!].need * 2.4;
      const keys = waiting.splice(0, waiting.filter((k) => ARCH[k].need < r / 1.25).length);
      const fall = (level: number | null): unknown => {
        const t = new Table(r, level);
        for (const key of keys) {
          t.most = 0;
          t.put(key);
          t.step(4);
          if (level === null) expect(t.most).toBe(0);
          else expect(t.most, key).toBeGreaterThan(1);
          expect(t.breaking.count, `${key}: parts that are left`).toBe(0);
          expect(t.game.bodies.count, key).toBe(0);
        }
        expect(t.bites.map((b) => b.key)).toEqual(keys);
        return [t.bites, t.game.mass, t.game.score, t.game.meals];
      };
      expect(fall(3)).toEqual(fall(null));
    }
  });

  test('the whole thing is not drawn any more once its parts are', () => {
    for (const key of ['lamp', 'busstop', 'poplar'] as const) {
      const table = new Table(ARCH[key].need * 1.5, 3);
      const o = table.put(key);
      expect(o.slot, key).toBeGreaterThanOrEqual(0);
      let both = 0;
      table.step(3, () => {
        if (table.breaking.count === 0) return;
        if (table.game.bodies.count > 0) both++;
        expect(o.slot, key).toBe(-1);
        expect(o.shadowSlot, key).toBe(-1);
      });
      // Or it had been eaten already, and nothing would have been shown.
      expect(both, key).toBeGreaterThan(0);
    }
  });

  test('a real run is the same with and without', { timeout: 60_000 }, () => {
    const run = (level: number | null): string => {
      const table = new Table(3.4, level, false, true);
      const { game } = table;
      for (let k = 0; k < 30 * 25; k++) {
        if (game.choice) game.decline();
        if (k % 90 === 45) table.put((['billboard', 'busstop', 'scaffold', 'pine'] as const)[((k - 45) / 90) % 4]!, k);
        game.update(DT, Math.cos(k * 0.013), Math.sin(k * 0.021));
        table.breaking.update(DT, game.bodies.list, game.hole);
        table.stage.flush(game.hole.r, true);
        table.most = Math.max(table.most, table.breaking.count);
      }
      if (level !== null) expect(table.most).toBeGreaterThan(1);
      return JSON.stringify([game.freeze(1), game.score, table.bites]);
    };
    expect(run(2)).toBe(run(null));
  });

  test.each(LEVELS.map((l, k) => [l.name, k] as const))('%s: never more parts than allowed, also when much falls at once', { timeout: 60_000 }, (_, level) => {
    const [all, each] = LEVELS[level]!.parts;
    const table = new Table(9, level);
    const keys: ArchKey[] = ['billboard', 'scaffold', 'powerpylon', 'chimney', 'towercrane', 'fuelroof'];
    for (let k = 0; k < 40; k++) {
      table.put(keys[k % keys.length]!, k);
      table.step(0.05);
    }
    expect(table.most).toBeLessThanOrEqual(all);
    expect(table.most).toBeGreaterThan(all - each);
    table.step(5);
    expect(table.breaking.count).toBe(0);
    expect(table.bites.length).toBe(40);
    // What had no room fell as a whole, and nothing is drawn that is not there any more.
    for (const p of table.stage.pools) for (const o of p.objs) expect(o.state).not.toBe(State.Gone);
  });

  test('with reduced motion a thing falls in two', () => {
    const table = new Table(4, 3, true);
    table.put('busstop');
    table.step(4);
    expect(table.most).toBe(2);
  });

  test('no part stays beside the opening', { timeout: 60_000 }, () => {
    const seen = { far: 0, high: 0 };
    for (const [key, r] of [['lamp', 1.2], ['trammast', 1.3], ['busstop', 1.8], ['billboard', 3.4], ['scaffold', 3.1], ['fuelroof', 6.2], ['towercrane', 4]] as const) {
      const table = new Table(r, 3);
      table.put(key, 1);
      let out = 0;
      table.step(4, () => {
        const parts = table.breaking.places();
        const beside = parts.some(([d, y]) => d > r && y > -0.5);
        out = beside ? out + DT : 0;
        for (const [d, y] of parts) if (d > r) seen.high = Math.max(seen.high, y);
        seen.far = Math.max(seen.far, out);
        expect(out, `${key}: seconds beside the opening`).toBeLessThan(0.5);
      });
      expect(table.most, key).toBeGreaterThan(1);
    }
    console.info(`parts were beside the opening for up to ${seen.far.toFixed(2)} s, and up to ${seen.high.toFixed(1)} m high`);
  });

  test.each([['moves fast', 14, 1], ['shrinks', 0, 0.45]] as const)('nor when the hole %s', { timeout: 60_000 }, (_, speed, left) => {
    for (const key of ['billboard', 'scaffold', 'towercrane'] as const) {
      const table = new Table(6, 3);
      const { game, breaking } = table;
      const { hole } = game;
      const o = table.put(key, 1);
      let out = 0;
      for (let t = 0; t < 5; t += DT) {
        // To and fro, and never slower.
        hole.vx = Math.floor(t / 0.5) % 2 ? -speed : speed;
        hole.x += hole.vx * DT;
        if (breaking.count > 0) hole.r = Math.max(6 * left, hole.r * 0.97);
        game.bodies.step(DT, hole, 1);
        breaking.update(DT, game.bodies.list, hole);
        table.most = Math.max(table.most, breaking.count);
        out = breaking.places().some(([d, y]) => d > hole.r && y > -0.5) ? out + DT : 0;
        expect(out, `${key}: seconds beside the opening`).toBeLessThan(0.3);
      }
      expect(table.most, key).toBeGreaterThan(1);
      expect(breaking.count, key).toBe(0);
      expect(hole.r < 6, key).toBe(left < 1);
      // Either it is gone, or it lies there for everybody to see.
      expect(table.bites.length, key).toBe(o.state === State.Gone ? 1 : 0);
      if (o.state !== State.Gone) expect(o.slot, key).toBeGreaterThanOrEqual(0);
    }
  });

  test('nothing is invisible on a rim that has become too small for it', () => {
    const table = new Table(6, 2);
    const { game, breaking } = table;
    const o = table.put('fuelroof');
    for (let k = 0; k < 60 && breaking.count === 0; k++) table.step(DT);
    expect(o.slot).toBe(-1);
    game.hole.r = 1.5;
    table.step(5);
    expect(breaking.count).toBe(0);
    expect(table.bites).toEqual([]);
    expect(table.stage.pools[o.arch.id]!.objs).toEqual([o]);
  });

  test('they are ready before the first one falls', () => {
    const table = new Table(3.61, 1);
    const { breaking, game } = table;
    game.world.spawn(ARCH.launchboard, game.hole.x + 30, game.hole.z, 0, 1, 1, 1, 0xffffff, State.Still);
    expect(breaking.ready('launchboard')).toBe(false);
    for (let k = 0; k < 400 && !breaking.ready('launchboard'); k++) breaking.update(DT, game.bodies.list, game.hole);
    expect(breaking.ready('launchboard')).toBe(true);
    // Nor is anything prepared that is not there.
    expect(breaking.ready('fairgate')).toBe(false);
  });

  test('they come apart in sight, move away from each other, and can be seen for a while', () => {
    const cracks: number[] = [];
    shared.breaking.crack = (_x, y) => void cracks.push(y);
    for (const key of ['lamp', 'busstop', 'billboard'] as const) {
      const r = (ARCH[key].need * 1.3) / 0.85;
      const table = new Table(r, 1);
      table.put(key);
      cracks.length = 0;
      let [first, seen, wide] = [NaN, 0, 0];
      table.step(4, () => {
        const parts = table.breaking.places();
        if (parts.length === 0) return;
        if (Number.isNaN(first)) first = Math.max(...parts.map(([, y]) => y));
        // Down to here one can look into the hole from above.
        if (parts.some(([, y]) => y > -r)) seen += DT;
        const at = parts.map(([, y]) => y);
        if (Math.max(...at) > -r) wide = Math.max(wide, Math.max(...at) - Math.min(...at));
      });
      console.info(`${key}: the crack is ${first.toFixed(1)} m high, parts in sight for ${seen.toFixed(2)} s, up to ${wide.toFixed(1)} m between them, in a hole of ${r.toFixed(1)} m`);
      expect(first, key).toBeGreaterThan(0.3);
      expect(seen, key).toBeGreaterThan(0.6);
      expect(wide, key).toBeGreaterThan(r * 0.6);
      expect(cracks.length, key).toBe(table.most - 1);
      expect(Math.max(...cracks), key).toBeGreaterThan(0.3);
    }
    shared.breaking.crack = () => undefined;
  });

  test('what the hole loses again is whole again', () => {
    const table = new Table(4, 2);
    const { game, breaking } = table;
    const o = table.put('billboard');
    for (let k = 0; k < 60 && breaking.count === 0; k++) table.step(DT);
    expect(breaking.count).toBeGreaterThan(1);
    expect(o.slot).toBe(-1);
    // Thrown away from under it.
    game.hole.x += 40;
    table.step(DT * 2);
    expect(breaking.count).toBe(0);
    expect(o.slot).toBeGreaterThanOrEqual(0);
    expect(o.shadowSlot).toBeGreaterThanOrEqual(0);
    expect(table.bites).toEqual([]);
    game.hole.x -= 40;
    table.step(5);
    expect(table.bites.map((b) => b.key)).toEqual(['billboard']);
    expect(o.state).toBe(State.Gone);
  });

  test('nobody waits for the saw: the first of its kind falls whole when it comes too early', () => {
    const table = new Table(4, 2);
    const { game, breaking } = table;
    const fall = (): void => {
      const o = game.world.spawn(ARCH.scoreboard, game.hole.x, game.hole.z, 0.4, 1, 1, 1, 0xffffff, State.Still);
      expect(game.claim(o, 0, 0)).toBe(true);
      table.most = 0;
    };
    expect(breaking.ready('scoreboard')).toBe(false);
    fall();
    // A slow picture, and it is half gone.
    const body = game.bodies.list.find((b) => b.active)!;
    while (body.py > 0) game.bodies.step(DT, game.hole, 1);
    table.step(3);
    expect(table.most).toBe(0);
    expect(breaking.ready('scoreboard')).toBe(true);
    fall();
    table.step(3);
    expect(table.most).toBeGreaterThan(1);
    expect(table.bites.length).toBe(2);
  });

  test('a new run begins without them', () => {
    const table = new Table(4, 2);
    table.put('billboard');
    table.step(4, () => {
      if (table.breaking.count === 0) return;
      table.stage.clear();
      expect(table.breaking.count).toBe(0);
    });
    expect(table.most).toBeGreaterThan(1);
    expect(table.breaking.count).toBe(0);
  });

  test('what is too wide for a hole that has shrunk does not shake', () => {
    // The turns come by chance, but by the same one each time.
    const dice = new Rng(5);
    const chance = vi.spyOn(Math, 'random').mockImplementation(() => dice.next());
    const table = new Table(6, 2);
    const { breaking, game } = table;
    table.put('scaffold', 1);
    for (let k = 0; k < 60 && breaking.count === 0; k++) table.step(DT);
    expect(breaking.count).toBeGreaterThan(1);
    game.hole.r = 1.6;
    const { shards } = breaking as unknown as { shards: { px: number; pz: number }[] };
    // How often a part turns back by more than a few centimetres.
    const was = new Map(shards.map((s) => [s, { x: s.px, z: s.pz, dx: 0, dz: 0, back: 0 }]));
    table.step(2, () => {
      for (const [s, p] of was) {
        if (!shards.includes(s)) continue;
        const [dx, dz] = [s.px - p.x, s.pz - p.z];
        if (dx * p.dx + dz * p.dz < -0.0025) p.back++;
        Object.assign(p, { x: s.px, z: s.pz, dx, dz });
      }
    });
    chance.mockRestore();
    expect(Math.max(...[...was.values()].map((p) => p.back))).toBeLessThan(4);
  });

  // The last one, for afterwards everything has been taken apart.
  test('no end of a part goes through the ground beside the opening', { timeout: 240_000 }, () => {
    let longest = 0;
    const wrong: string[] = [];
    const calmly: string[] = [];
    // The turns come by chance, but by the same one each time.
    const dice = new Rng(5);
    const chance = vi.spyOn(Math, 'random').mockImplementation(() => dice.next());
    // One game for all of them, for a new one takes longer than a fall.
    const table = new Table(1, 2);
    const { breaking, game } = table;
    for (const key of KINDS)
      // The smallest hole that it fits into, with many parts, with few, and with less movement, and a larger one.
      for (const [size, level, calm] of [[1.01, 2, false], [1.01, 0, false], [1.01, 2, true], [1.3, 2, false]] as const) {
        let [worst, when, most] = [0, 0, 0];
        for (const turn of [0, 1.9]) {
          game.hole.r = (ARCH[key].need * size) / 0.85;
          [breaking.most, breaking.each] = LEVELS[level]!.parts;
          breaking.calm = calm;
          table.most = 0;
          const o = table.put(key, turn);
          let [age, before] = [0, 0];
          table.step(4, () => {
            if (breaking.count === 0) return;
            longest = Math.max(longest, (age += DT));
            // The whole one may have stood beside the opening when it cracked, and its parts need a moment to get away from there.
            if (age < 0.2) return;
            const now = outside(breaking, game.hole);
            // In few parts all of the garland's wire is one of them, almost eight metres long, and shows for a single picture. Only that is let pass.
            const out = key === 'garland' && level === 0 ? Math.min(now, before) : now;
            before = now;
            if (out > worst) [worst, when] = [out, age];
            expect(age, `${key}: seconds until all parts are gone`).toBeLessThan(3);
          });
          expect(table.most, `${key} at level ${level}, turned by ${turn}`).toBeGreaterThan(1);
          expect([o.state, breaking.count, game.bodies.count], `${key}: all of it is gone before the next one`).toEqual([State.Gone, 0, 0]);
          most = Math.max(most, table.most);
        }
        // Two parts are not enough for everything, but still better than one.
        if (worst > 0.1) (calm ? calmly : wrong).push(`${key} in ${most} parts at ${size}: ${worst.toFixed(2)} m after ${when.toFixed(1)} s`);
      }
    chance.mockRestore();
    console.info(`the last parts are gone after ${longest.toFixed(1)} s. Through the ground beside the opening: ${wrong.join(', ') || 'nothing'}. With less movement: ${calmly.join(', ') || 'nothing'}`);
    expect(wrong.filter((w) => Number(/: ([\d.]+) m/.exec(w)![1]) >= 0.25)).toEqual([]);
  });
});
