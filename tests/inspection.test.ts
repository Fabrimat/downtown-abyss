/** The inspection at level 4: a warning, a way through for every hole, a way round, and an end by itself. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { NOTICE_TIME, SHUT, TEAR, type Block, type InspectionEvent } from '../src/sim/inspection';
import { WATER } from '../src/sim/terrain';
import { massFor } from './places';

const DT = 1 / 30;
const CITIES = [7, 21, 11];

class Visit {
  readonly game: Game;
  readonly said: { e: InspectionEvent; t: number; x: number; z: number; points: number }[] = [];
  t = 0;

  constructor(
    seed: number,
    readonly r = 3,
    relaxed = false,
    public attention = 4.5,
  ) {
    this.game = new Game({ seed, mass: massFor(r), relaxed, hooks: { ...NO_HOOKS, inspection: (e, x, z, points) => void this.said.push({ e, t: this.t, x, z, points }) } });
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
    [3.9, 3, false],
    [5, 1.1, false],
    [4.3, 3, true],
  ] as const)('stays away without a reason: file %f, %f m, relaxed %s', { timeout: 60_000 }, (attention, r, relaxed) => {
    const v = new Visit(7, r, relaxed, attention);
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

  test('pulling long enough opens it as well', { timeout: 120_000 }, () => {
    const v = new Visit(7, 1.4);
    const b = v.shut();
    b.t = SHUT;
    // Beside the trestle, where there is only concrete that does not fit.
    v.before(b, b.half * 0.6);
    const from = v.t;
    expect(v.until(() => v.count('forced') + v.count('open') > 0, 12, () => at(v, b))).toBe(true);
    if (v.count('forced')) expect(v.t - from).toBeGreaterThanOrEqual(TEAR);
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
    expect(v.count('mark')).toBeLessThanOrEqual(4);
  });
});
