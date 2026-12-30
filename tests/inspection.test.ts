/** The inspection at level 4: a warning, a way through for every hole, a way round, and an end by itself. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Box, cover, depth } from '../src/sim/boxes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { NOTICE_TIME, SHUT, TEAR, type Block, type InspectionEvent } from '../src/sim/inspection';
import { WATER } from '../src/sim/terrain';
import { State } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;
const CITIES = [7, 21, 11];
/**
 * An ordinary street close to the start. The hole stands still in here, and at the crossing where a run starts the
 * few streets in the picture are full of those who wait: no room for a barrier until the hole goes on.
 */
const PLACES: Record<number, { x: number; z: number }> = { 7: { x: 34, z: -132 }, 21: { x: -57, z: -117 } };

class Visit {
  readonly game: Game;
  readonly said: { e: InspectionEvent; t: number; x: number; z: number; points: number }[] = [];
  t = 0;

  constructor(
    seed: number,
    readonly r = 3,
    public attention = 4.5,
  ) {
    this.game = new Game({ seed, ...PLACES[seed], mass: massFor(r), hooks: { ...NO_HOOKS, inspection: (e, x, z, points) => void this.said.push({ e, t: this.t, x, z, points }) } });
    this.game.lens.follow(this.game.hole, 0, 390 / 844);
    this.game.range = this.game.lens.range;
    this.game.prepare();
  }

  get blocks(): readonly Block[] {
    return this.game.inspection.blocks;
  }

  count(e: InspectionEvent): number {
    return this.said.filter((s) => s.e === e).length;
  }

  step(ix = 0, iz = 0): void {
    const { game } = this;
    // Only what this is about: no lids, no cement, no growing, no hunger.
    game.crews.air.truce = 0;
    game.crews.heli.active = false;
    for (const p of game.crews.patches) p.active = false;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = this.attention;
    game.update(DT, ix, iz);
    game.lens.follow(game.hole, DT, 390 / 844);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += DT;
  }

  until(what: () => boolean, seconds: number, steer: () => readonly [number, number] = () => [0, 0]): boolean {
    for (const end = this.t + seconds; this.t < end; ) {
      if (what()) return true;
      this.step(...steer());
    }
    return what();
  }

  /** A street that is closed right now, or fails. */
  shut(): Block {
    expect(this.until(() => this.blocks.some((b) => b.phase === 'shut'), 110), 'a street is closed').toBe(true);
    return this.blocks.find((b) => b.phase === 'shut')!;
  }

  /** Puts the hole on the street in front of a block, `side` metres beside its middle. Not where the car is: without it there is no block. */
  before(b: Block, side = 0): void {
    const { hole, inspection } = this.game;
    const back = hole.r + 4;
    const car = inspection.visit.obj ?? hole;
    const way = (car.x - b.x) * b.ux + (car.z - b.z) * b.uz < 0 ? 1 : -1;
    hole.x = b.x + b.ux * back * way + b.uz * side;
    hole.z = b.z + b.uz * back * way - b.ux * side;
    hole.vx = hole.vz = 0;
  }
}

/** Straight at a block, along the street. */
const at = (v: Visit, b: Block): readonly [number, number] => {
  const way = (v.game.hole.x - b.x) * b.ux + (v.game.hole.z - b.z) * b.uz < 0 ? 1 : -1;
  return [b.ux * way, b.uz * way];
};
const behind = (v: Visit, b: { x: number; z: number; ux: number; uz: number }, from: number): boolean => ((v.game.hole.x - b.x) * b.ux + (v.game.hole.z - b.z) * b.uz) * from < -v.game.hole.r * 0.3;
const sideOf = (v: Visit, b: Block): number => Math.sign((v.game.hole.x - b.x) * b.ux + (v.game.hole.z - b.z) * b.uz);

describe('the inspection', () => {
  test.each([
    [3.9, 3],
    [4.5, 1.1],
  ] as const)('stays away without a reason: file %f, %f m', { timeout: 60_000 }, (attention, r) => {
    const v = new Visit(7, r, attention);
    expect(v.until(() => v.game.inspection.visit.car !== null, 25)).toBe(false);
  });

  test.each(CITIES)('warns before it closes a street, on the street, and only for a while, city %i', { timeout: 120_000 }, (seed) => {
    const v = new Visit(seed);
    const b = v.shut();
    const mark = v.said.find((s) => s.e === 'mark')!;
    const shut = v.said.find((s) => s.e === 'shut')!;
    expect(shut.t - mark.t).toBeGreaterThanOrEqual(NOTICE_TIME);
    expect(Math.hypot(mark.x - v.game.hole.x, mark.z - v.game.hole.z), 'not on top of the hole').toBeGreaterThan(v.r + 3);
    expect(v.game.world.land.ground(b.x, b.z)).toBeGreaterThan(WATER);
    // The barriers stay between the kerbs: beside the street there is always a way round.
    for (const p of b.pieces) {
      const o = p.obj!;
      const off = Math.abs((o.x - b.x) * b.uz - (o.z - b.z) * b.ux) + (o.arch.w * o.sx) / 2;
      expect(off).toBeLessThan(b.line!.half);
    }
    const from = v.t;
    expect(v.until(() => b.phase === 'none', SHUT + 4)).toBe(true);
    expect(v.t - from).toBeLessThan(SHUT + 2);
    expect(v.game.world.strays.filter((o) => o.arch === ARCH.riser || o.arch === ARCH.trestle).length, 'nothing of it stays behind').toBe(v.blocks.reduce((n, k) => n + k.pieces.length, 0));
  });

  test.each([1.4, 3, 7])('the old trestle opens the street, %f m', { timeout: 120_000 }, (r) => {
    const v = new Visit(7, r);
    const b = v.shut();
    b.t = SHUT;
    v.before(b);
    const side = sideOf(v, b);
    const place = { x: b.x, z: b.z, ux: b.ux, uz: b.uz };
    expect(v.until(() => v.count('open') > 0, 8, () => at(v, b)), 'it goes in').toBe(true);
    expect(v.said.find((s) => s.e === 'open')!.points).toBeGreaterThan(0);
    expect(v.until(() => behind(v, place, side), 6, () => [-side * place.ux, -side * place.uz]), 'and the hole gets through').toBe(true);
  });

  test('holds the hole back, and pulling long enough opens it as well', { timeout: 120_000 }, () => {
    const v = new Visit(7, 1.4);
    const b = v.shut();
    b.t = SHUT;
    // Beside the trestle, where there is only concrete that does not fit.
    v.before(b, b.half - 0.2);
    const side = sideOf(v, b);
    // The edge has to reach the line first.
    expect(v.until(() => b.tear > 0, 6, () => at(v, b)), 'it reaches the barrier').toBe(true);
    const from = v.t;
    const { x, z } = v.game.hole;
    expect(v.until(() => v.count('forced') + v.count('open') > 0, 12, () => at(v, b))).toBe(true);
    expect(v.count('forced'), 'nothing went in').toBe(1);
    expect(v.t - from).toBeGreaterThanOrEqual(TEAR - DT * 2);
    expect(sideOf(v, b), 'still on the same side').toBe(side);
    expect(Math.hypot(v.game.hole.x - x, v.game.hole.z - z), 'hardly any further').toBeLessThan(2);
  });

  test('a street is not closed any more once the inspection is over', { timeout: 120_000 }, () => {
    const v = new Visit(7);
    expect(v.until(() => v.blocks.some((b) => b.phase === 'mark'), 110)).toBe(true);
    v.attention = 2.4;
    v.until(() => false, NOTICE_TIME + 1);
    expect(v.count('leave')).toBe(1);
    expect(v.count('shut')).toBe(0);
    expect(v.blocks.every((b) => b.phase === 'none')).toBe(true);
  });

  test('a truce opens the streets', { timeout: 120_000 }, () => {
    const v = new Visit(7);
    v.shut();
    v.game.crews.air.truce = 5;
    v.game.update(DT, 0, 0);
    expect(v.blocks.some((b) => b.phase === 'mark' || b.phase === 'shut')).toBe(false);
  });

  test('the wreck of the car counts as well', { timeout: 120_000 }, () => {
    const v = new Visit(7, 5);
    v.shut();
    const { inspection, traffic, hole } = v.game;
    const { car, obj } = inspection.visit;
    traffic.release(car!);
    traffic.shove(obj!, 0.5, 0);
    v.until(() => inspection.visit.car === null, 8);
    expect(v.count('caught')).toBe(0);
    hole.x = obj!.x;
    hole.z = obj!.z;
    expect(v.until(() => v.count('caught') > 0, 5)).toBe(true);
  });

  test('an old wreck that goes down leaves no car behind that waits for orders', { timeout: 120_000 }, () => {
    const v = new Visit(7, 5);
    v.shut();
    const { game } = v;
    const { car } = game.inspection.visit;
    expect(car!.duty).not.toBeNull();
    const old = game.world.spawn(ARCH.official, game.hole.x, game.hole.z, 0, 1, 1, 1, 0x23262e, State.Still);
    game.world.abandon(old);
    expect(v.until(() => v.count('caught') > 0, 5)).toBe(true);
    expect(car!.duty).toBeNull();
  });

  test('the others wait while a street is being closed', { timeout: 120_000 }, () => {
    const v = new Visit(7);
    expect(v.until(() => v.blocks.some((b) => b.phase === 'mark'), 110)).toBe(true);
    const { field, tender } = v.game;
    const told: boolean[] = [];
    const [f, t] = [field.update.bind(field), tender.update.bind(tender)];
    field.update = (dt, h, a, quiet, busy, range) => (told.push(busy), f(dt, h, a, quiet, busy, range));
    tender.update = (dt, h, a, quiet, busy, snap, env) => (told.push(busy), t(dt, h, a, quiet, busy, snap, env));
    v.step();
    expect(told).toEqual([true, true]);
  });

  test.each(CITIES)('nobody drives through a closed street, city %i', { timeout: 180_000 }, (seed) => {
    const v = new Visit(seed);
    const box = new Box();
    let looked = 0;
    const inside = new Set<string>();
    v.until(() => {
      for (const b of v.blocks) {
        if (b.phase !== 'shut') continue;
        for (const p of b.pieces) {
          if (!p.obj) continue;
          cover(p.obj, box);
          looked++;
          for (const c of v.game.traffic.cars) if (c.active && depth(c.box, box) > 0.15) inside.add(`${c.obj.arch.key} in ${p.obj.arch.key} at ${v.t.toFixed(1)}`);
        }
      }
      return v.count('shut') >= 4;
    }, 110);
    expect(looked).toBeGreaterThan(0);
    expect([...inside]).toEqual([]);
  });

  test.each(CITIES)('without the car there are no orders and no barriers, city %i', { timeout: 120_000 }, (seed) => {
    const v = new Visit(seed, 5);
    v.shut();
    const o = v.game.inspection.visit.obj!;
    v.game.hole.x = o.x;
    v.game.hole.z = o.z;
    expect(v.until(() => v.count('caught') > 0, 5)).toBe(true);
    expect(v.said.find((s) => s.e === 'caught')!.points).toBeGreaterThan(0);
    const n = v.count('mark');
    v.until(() => false, 3);
    expect(v.blocks.every((b) => b.phase === 'none')).toBe(true);
    v.until(() => false, 20);
    expect(v.count('mark')).toBe(n);
  });

  test('no barrier comes up under a parked car', { timeout: 120_000 }, () => {
    const v = new Visit(7);
    expect(v.until(() => v.blocks.some((b) => b.phase === 'mark'), 110)).toBe(true);
    const b = v.blocks.find((k) => k.phase === 'mark')!;
    const { world } = v.game;
    const chunk = world.chunkAt(b.x, b.z)!;
    const car = world.spawn(ARCH.sedan, b.x + b.uz * (b.half - 0.8), b.z - b.ux * (b.half - 0.8), Math.atan2(b.ux, b.uz), 1, 1, 1, 0x2f3c4f, State.Still);
    chunk.objs.push(car);
    const place = { x: b.x, z: b.z };
    v.until(() => b.phase !== 'mark', 8);
    expect(b.phase).toBe('none');
    expect(v.said.some((s) => s.e === 'shut' && s.x === place.x && s.z === place.z)).toBe(false);
  });

  test('a barrier waits for a car that cannot stop any more', { timeout: 120_000 }, () => {
    const v = new Visit(7);
    expect(v.until(() => v.blocks.some((b) => b.phase === 'mark'), 110)).toBe(true);
    const b = v.blocks.find((k) => k.phase === 'mark')!;
    const { inspection, traffic } = v.game;
    for (const c of traffic.cars) c.active = false;
    const c = traffic.cars[0]!;
    c.active = true;
    const put = (away: number, speed: number): void => {
      Object.assign(c.box, { x: b.x - b.ux * away, z: b.z - b.uz * away, fx: b.ux, fz: b.uz, hw: 0.9, hd: 2.1 });
      c.v = speed;
    };
    const rolling = (): boolean => (inspection as unknown as { rolling(b: Block): boolean }).rolling(b);
    put(9, 10);
    expect(rolling(), 'too fast and too near').toBe(true);
    put(30, 10);
    expect(rolling(), 'far enough to stop').toBe(false);
    put(6, 0);
    expect(rolling(), 'it stands already').toBe(false);
    put(-6, 10);
    expect(rolling(), 'it is past the line').toBe(false);
  });

  test('a visit ends by itself, and at once when the file gets thinner', { timeout: 180_000 }, () => {
    const v = new Visit(7);
    v.shut();
    expect(v.until(() => v.count('leave') > 0, 75), 'by itself').toBe(true);
    const w = new Visit(7);
    w.shut();
    w.attention = 2.4;
    expect(w.until(() => w.count('leave') > 0, 1), 'thinner').toBe(true);
    expect(w.until(() => w.blocks.every((b) => b.phase === 'none'), SHUT + 2)).toBe(true);
  });

  test('closes one street after the other, never two with one warning', { timeout: 120_000 }, () => {
    const v = new Visit(21);
    let most = 0;
    v.until(() => {
      most = Math.max(most, v.blocks.filter((b) => b.phase === 'mark' || b.phase === 'rise').length);
      return v.count('leave') > 0;
    }, 100);
    expect(most).toBe(1);
    // A street that was marked but never closed, because somebody stood on the line, does not count as one of the four.
    expect(v.count('shut')).toBeGreaterThan(0);
    expect(v.count('shut')).toBeLessThanOrEqual(4);
  });
});
