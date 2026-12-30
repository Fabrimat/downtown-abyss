/** A crossing that is closed for inspection: less that moves in there, no trap, no jam, and an end by itself. */
import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { away } from '../src/sim/plan/shape';
import { GATES, HUSH, LAST, type QuietEvent } from '../src/sim/quiet';
import { UNSEEN } from '../src/sim/watch';
import { State } from '../src/sim/world';
import { massFor } from './places';

const DT = 1 / 30;
/** Cities with a crossing near the start that will do. */
const CITIES = [7, 11, 5];
/** Where the hole stands, if not at the start: there the way out of the zone is full of those who wait beside the hole. */
const PLACES: Record<number, { x: number; z: number }> = { 7: { x: 34, z: -132 } };

class Zone {
  readonly game: Game;
  readonly said: { e: QuietEvent; t: number }[] = [];
  t = 0;

  constructor(
    seed: number,
    public attention = 4.5,
    readonly r = 3,
  ) {
    this.game = new Game({ seed, ...PLACES[seed], mass: massFor(r), hooks: { ...NO_HOOKS, quiet: (e) => void this.said.push({ e, t: this.t }) } });
    this.game.lens.follow(this.game.hole, 0, 390 / 844);
    this.game.range = this.game.lens.range;
    this.game.prepare();
  }

  step(): void {
    const { game } = this;
    game.crews.air.truce = 0;
    game.crews.heli.active = false;
    for (const p of game.crews.patches) p.active = false;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = this.attention;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    if (this.phase === 'shut') for (const w of game.people.list) if (w.active && w.mode === 'flee') this.ran.add(w.n);
    this.t += DT;
  }

  until(what: () => boolean, seconds: number): boolean {
    for (const end = this.t + seconds; this.t < end; this.step()) if (what()) return true;
    return what();
  }

  get phase(): string {
    return this.game.quiet.zone.phase;
  }

  /** The streets that are closed right now. */
  get lines(): { id: number; half: number; pts: Parameters<typeof away>[0] }[] {
    return (this.game.quiet as unknown as { lines: { id: number; half: number; pts: Parameters<typeof away>[0] }[] }).lines;
  }

  /** Who ran away while the zone was up. They get their breath back wherever that is, also in there. */
  readonly ran = new Set<number>();

  /** People on foot who came in by themselves or did not leave, and cars in there. */
  moving(): { people: number; cars: number } {
    const on = (o: { x: number; z: number }): boolean => this.lines.some((l) => away(l.pts, o.x, o.z) < l.half + 4);
    const { people, traffic } = this.game;
    return { people: people.list.filter((w) => w.active && !this.ran.has(w.n) && this.lines.some((l) => l.id === w.line?.id)).length, cars: traffic.cars.filter((c) => c.active && !c.hunter && !c.duty && on(c.obj)).length };
  }
}

describe('closed for inspection', () => {
  test('not without a reason', { timeout: 60_000 }, () => {
    const z = new Zone(7, 3.9);
    expect(z.until(() => z.phase !== 'none', 45)).toBe(false);
  });

  test.each(CITIES)('empties by itself, holds nobody and ends, city %i', { timeout: 120_000 }, (seed) => {
    const z = new Zone(seed);
    expect(z.until(() => z.phase === 'shut', 60), 'there is one').toBe(true);
    const { quiet, hole, world } = z.game;
    expect(quiet.gates.length).toBeGreaterThanOrEqual(3);
    expect(quiet.gates.length).toBeLessThanOrEqual(GATES);
    expect(quiet.holds(hole.x, hole.z), 'the hole stands outside').toBe(false);
    // At the edge of what is loaded a mast goes with its chunk, and something else gets its place in the pool.
    const masts = quiet.gates.flatMap((g) => g.masts).filter((o) => o && quiet.stands(o));
    expect(masts.length).toBeGreaterThan(2);
    for (const o of masts) expect(world.cutter.onRoad(o!.x, o!.z), 'the masts stand beside the asphalt').toBe(false);
    z.until(() => false, 24);
    // Mixers and those who are called may still drive in. A few on foot take their time.
    const later = z.moving();
    expect(later.people, 'on foot').toBeLessThanOrEqual(3);
    expect(later.cars, 'cars').toBeLessThanOrEqual(2);
    expect(z.until(() => z.phase === 'none', LAST), 'it ends').toBe(true);
    expect(z.said.at(-1)!.e).toBe('open');
    expect(world.strays.filter((o) => o.arch === ARCH.zonepost && o.state === State.Still).length, 'nothing of it stays behind').toBe(0);
    expect(z.lines.length).toBe(0);
  });

  test('a meal in there counts for half in the file', { timeout: 60_000 }, () => {
    const gain = (inside: boolean, seen = true): number => {
      const z = new Zone(7);
      expect(z.until(() => z.phase === 'shut', 60)).toBe(true);
      const { game } = z;
      const at = inside ? game.quiet.zone : game.hole;
      game.quiet.holds = () => inside;
      const o = game.world.spawn(ARCH.sedan, at.x, at.z, 0, 1, 1, 1, 0xffffff, State.Loose);
      // Somebody outside would tell, so only the place makes a difference.
      (game as unknown as { reported(o: unknown): boolean }).reported = () => seen;
      const before = (game.attention = 4);
      (game as unknown as { swallow(o: unknown): void }).swallow(o);
      return game.attention - before;
    };
    const out = gain(false);
    expect(out).toBeGreaterThan(0);
    expect(gain(true) / out).toBeCloseTo(HUSH, 3);
    expect(gain(false, false) / out).toBeCloseTo(UNSEEN, 3);
    expect(gain(true, false) / out, 'both at once, and no less').toBeCloseTo(Math.min(HUSH, UNSEEN), 3);
  });

  test('a mast that lies on the ground has no tape and stays where it is', { timeout: 60_000 }, () => {
    const z = new Zone(7);
    expect(z.until(() => z.phase === 'shut', 60)).toBe(true);
    const { quiet } = z.game;
    const [a, b] = quiet.gates[0]!.masts;
    a!.qx = Math.SQRT1_2;
    a!.qw = Math.SQRT1_2;
    expect(quiet.stands(a!)).toBe(false);
    expect(quiet.stands(b!)).toBe(true);
    z.attention = 2.5;
    expect(z.until(() => z.phase === 'none', 2)).toBe(true);
    expect(a!.state).toBe(State.Still);
    expect(a!.sy).toBe(1);
    expect(b!.state).toBe(State.Gone);
  });

  test('ends when the file gets thinner', { timeout: 60_000 }, () => {
    const z = new Zone(11);
    expect(z.until(() => z.phase === 'shut', 60)).toBe(true);
    z.attention = 2.5;
    expect(z.until(() => z.phase === 'none', 2)).toBe(true);
  });
});
