/**
 * Those who bring things to a door: from the road to the kerb, to the door and back, and what is left when the hole
 * takes one of them. TELL=1 prints how many there were, SEEDS=1,2 takes other cities.
 */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { Round } from '../src/sim/deliveries';
import { Game } from '../src/sim/game';
import { locate } from '../src/sim/traffic';
import { State } from '../src/sim/world';
import { massFor } from './places';
import { yardsOf } from './yards';

const DT = 1 / 30;
const TELL = process.env['TELL'] === '1';
const SEEDS = (process.env['SEEDS'] ?? '3,5,8').split(',').map(Number);

function start(seed: number, r = 0.85): Game {
  const game = new Game({ seed, mass: massFor(r), relaxed: true, cards: false });
  game.range = 90;
  game.prepare();
  return game;
}

/** On two wheels, and all of them. */
const WHEELS: readonly ArchKey[] = ['delivery', 'cycle', 'cargobike'];
const ALL: readonly ArchKey[] = [...WHEELS, 'car', 'van', 'postvan'];

/** Metres by which the ground under a vehicle reaches over the kerb. Below zero it is all on the road. */
function over(r: Round): number {
  const { obj, ride } = r;
  const [, off] = locate(ride.line, obj.x, obj.z);
  return Math.abs(off) + obj.arch.w / 2 - ride.line.half;
}

/** What is wrong with a round right now, or null. */
function wrong(game: Game, r: Round): string | null {
  const { obj, ride, who } = r;
  const { solids, cutter } = game.world;
  const on = game.traffic.saddles.riders.filter((p) => p.carrier === obj).length;
  if (!r.away) return ride.active && ride.obj === obj && WHEELS.includes(obj.arch.key) && on !== 1 ? `${on} people on it` : null;
  if (r.yard) return ride.active && !obj.idle ? 'drives off without anybody in it' : null;
  if (obj.state !== State.Still || !who) return null;
  if (!r.open && r.out > 25) return 'stands at the kerb for too long';
  if (on > 0) return 'somebody sits on it, and it stands there alone';
  if (ride.active || !ride.kept || !obj.idle) return 'its place is not kept, or its lamps are on';
  if (over(r) > 0.03) return `stands ${over(r).toFixed(2)} m on the pavement`;
  if (!who.active || who.n !== r.n || !who.sent) return null;
  const { x, z } = who.obj;
  if (r.phase !== 'off' && r.phase !== 'on') {
    if (cutter.onRoad(x, z)) return `${r.phase}: walks on the road`;
    const wall = solids.hit(x, z, 0.1);
    if (wall) return `${r.phase}: inside ${wall.o.arch.key}`;
  }
  return null;
}

describe('a round', () => {
  const served = new Map<ArchKey, number>();
  const phases = new Set<string>();

  test.each(SEEDS)('in city %i everybody keeps to the kerb, the pavement and their own feet', (seed) => {
    const game = start(seed);
    const bad = new Map<string, number>();
    const done = new Map<Round, number>();
    for (let k = 0; k < 240 * 30; k++) {
      game.update(DT, 0, 0);
      for (const r of game.deliveries.rounds) {
        const w = wrong(game, r);
        if (w) bad.set(`${r.obj.arch.key}: ${w}`, (bad.get(`${r.obj.arch.key}: ${w}`) ?? 0) + 1);
        phases.add(r.phase);
        // Nobody is at the same door for ever.
        expect(r.away && r.t > 40, `${r.phase} for ${r.t} s`).toBe(false);
        if (r.done > (done.get(r) ?? 0)) served.set(r.obj.arch.key, (served.get(r.obj.arch.key) ?? 0) + 1);
        done.set(r, r.done);
      }
    }
    if (TELL) console.log(seed, game.deliveries.begun, 'rounds', game.deliveries.served, 'doors', [...served], [...bad]);
    expect([...bad]).toEqual([]);
    expect(game.deliveries.served).toBeGreaterThan(3);
    expect(game.deliveries.hosts.length).toBeLessThan(6);
  });

  test('has been seen from the road to the door and back, with every kind of vehicle', () => {
    expect([...phases].sort()).toEqual(['back', 'door', 'go', 'off', 'on', 'ride', 'stop', 'wait']);
    expect([...served.keys()].sort()).toEqual([...ALL].sort());
  });

  test('goes on after a door: the same person rides on, on the same vehicle', () => {
    const game = start(SEEDS[0]!);
    let one: Round | null = null;
    let who = null;
    for (let k = 0; k < 240 * 30 && !(one && one.phase === 'ride'); k++) {
      game.update(DT, 0, 0);
      one ??= game.deliveries.rounds.find((r) => r.phase === 'go' && r.open) ?? null;
      if (one?.phase === 'go') who = one.who!.obj;
    }
    expect(one).not.toBeNull();
    const { obj, ride } = one!;
    expect(ride.active && !ride.kept && !obj.idle && obj.state === State.Driven).toBe(true);
    expect(game.traffic.saddles.riders.find((p) => p.carrier === obj)).toBe(who);
    expect(game.world.strays).not.toContain(obj);
    const { x, z } = obj;
    for (let k = 0; k < 90; k++) game.update(DT, 0, 0);
    expect(Math.hypot(obj.x - x, obj.z - z)).toBeGreaterThan(3);
  });
});

describe('a car park', () => {
  test('whoever stands in a space close to a door walks there and back, and the car waits for them', () => {
    const g = yardsOf(1).find((k) => k.block.use === 'retail')!;
    const { yard } = g;
    const [gate] = g.drives;
    const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
    const game = new Game({ seed: 1, x: yard.x - yard.uz * f * 48, z: yard.z + yard.ux * f * 48, mass: massFor(0.85), relaxed: true, cards: false });
    game.range = 110;
    game.prepare();
    let one: Round | null = null;
    const phases: string[] = [];
    for (let k = 0; k < 150 * 30 && !(one && one.done > 0 && !one.away); k++) {
      game.update(DT, 0, 0);
      const c = game.traffic.cars.find((q) => q.active && q.visit?.phase === 'stay' && q.visit.stand?.kind === 'space');
      const { rounds } = game.deliveries;
      // That one had no time for a door.
      if (one?.phase === 'ride' && one.done === 0 && one.ride !== c) one = null;
      if (c && !one && !rounds.some((r) => r.ride === c)) {
        one = new Round(c, c.obj, 'pizza', 2, c.top, true);
        one.line = c.line;
        rounds.push(one);
        phases.length = 0;
      }
      if (!one) continue;
      if (phases[phases.length - 1] !== one.phase) phases.push(one.phase);
      expect(wrong(game, one)).toBeNull();
      if (one.away) {
        expect(one.yard).toBe(true);
        expect(one.ride.active && one.ride.v === 0).toBe(true);
      }
    }
    expect(phases).toEqual(['ride', 'off', 'go', 'door', 'back', 'wait', 'on', 'ride']);
    expect(one!.load).toBe(1);
  });
});

describe('the time of day', () => {
  test('nobody brings a parcel in the dark', () => {
    const game = start(SEEDS[0]!);
    game.time = 0.6 * 180;
    const goods = new Set<string>();
    for (let k = 0; k < 40 * 30; k++) {
      game.update(DT, 0, 0);
      // Those of the first picture were there when it was still light.
      for (const r of game.deliveries.rounds) if (k > 0) goods.add(r.goods);
    }
    expect(goods.has('parcels') || goods.has('bread')).toBe(false);
  });
});
