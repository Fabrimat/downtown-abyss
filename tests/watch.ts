/** Watches everybody who turns in at the yards of a game. */
import { expect } from 'vitest';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { away } from '../src/sim/plan/shape';
import type { Car } from '../src/sim/traffic';
import { NOWHERE, type Visit } from '../src/sim/visits';
import { State } from '../src/sim/world';
import { DT, massFor } from './places';
import { Slips, slides } from './slides';
import type { Ground } from './yards';

const TELL = process.env['TELL'] === '1';

interface Log {
  phases: string[];
  car: Car;
  obj: Car['obj'];
  from: number;
  /** Seconds in its place, and those in which it only let another one out. */
  parked: number;
  lent: number;
  left: number;
  held: number;
  /** Where it was last seen on its visit. */
  x: number;
  z: number;
}

export interface Seen {
  visits: Log[];
  wrong: Set<string>;
  /** Longest time that anybody stood in a yard outside of a place, and at the way in on the road. */
  stood: number;
  /** The same for whoever could not come out because a queue on the road stood across the way out. */
  queued: number;
  kerb: number;
  given: number;
}

/** A yard of this kind with a hole beside it that does nothing. */
export function beside(g: Ground, by = 48): Game {
  const [gate] = g.drives;
  const { yard } = g;
  // On the other side of the yard than the road, or along it if there is water.
  const f = Math.sign((yard.x - gate!.aisle[0]!) * -yard.uz + (yard.z - gate!.aisle[1]!) * yard.ux) || 1;
  const game = new Game({ seed: g.seed, x: yard.x - yard.uz * f * by, z: yard.z + yard.ux * f * by, mass: massFor(0.85), mode: 'sated' });
  game.range = 125;
  game.prepare();
  return game;
}

export function watch(game: Game, seconds: number, each: (t: number) => void = () => undefined, enough: (seen: Seen) => boolean = () => false): Seen {
  const logs = new Map<Visit, Log>();
  const wrong = new Set<string>();
  const seen: Seen = { visits: [], wrong, stood: 0, queued: 0, kerb: 0, given: 0 };
  const still = new Map<Car, number>();
  const queued = new Map<Car, number>();
  // What touched a car in the last step. Somebody may lay down a bicycle beside one that stands, and it is moved out of the way in the next step.
  const touched = new Map<Car, Set<unknown>>();
  const slid = slides();
  const slips = new Slips(game, slid);
  for (let t = 0; t < seconds && !enough(seen); t += DT) {
    game.attention = 0;
    game.update(DT, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    each(t);
    slips.look(DT);
    const taken = new Set<number>();
    for (const v of game.traffic.visits.list) {
      const { car: c } = v;
      if (!c.active || c.visit !== v) continue;
      let log = logs.get(v);
      if (!log) {
        logs.set(v, (log = { phases: [], car: c, obj: c.obj, from: t, parked: 0, lent: 0, left: 0, held: 0, x: 0, z: 0 }));
        seen.visits.push(log);
      }
      ({ x: log.x, z: log.z } = c.obj);
      const last = log.phases[log.phases.length - 1];
      if (last !== v.phase) {
        log.phases.push(v.phase);
        still.delete(c);
        queued.delete(c);
      }
      if (v.stand) {
        if (taken.has(v.stand.id)) wrong.add('two for one place');
        taken.add(v.stand.id);
      }
      // A queue at the next light that stands right across the way out is nobody's fault. It is counted apart.
      const counts = v.phase === 'go' && v.shut ? queued : still;
      if (c.v < 0.05) counts.set(c, (counts.get(c) ?? 0) + DT);
      else {
        still.delete(c);
        queued.delete(c);
      }
      if (v.phase === 'come') {
        // A queue on the road is no waiting for the way in.
        if (c.foe) still.delete(c);
        if (c.s > v.at - 1) seen.kerb = Math.max(seen.kerb, still.get(c) ?? 0);
        continue;
      }
      expect(c.line).toBe(NOWHERE);
      if (v.phase === 'stay') {
        // Whoever is done and only lets another one out first is not staying. How long that one may stand is looked at below.
        const lets = v.timer <= 0 && !v.driver && game.traffic.visits.list.some((o) => o !== v && o.phase === 'go' && o.car.active && o.car.visit === o && o.yard.x === v.yard.x && o.yard.z === v.yard.z);
        // Two minutes of that at most, or nobody would notice one that is passed over again and again.
        if (lets && log.lent < 120) log.lent += DT;
        else log.parked += DT;
        const s = v.stand!;
        if (v.looks === 0 && (Math.hypot(c.obj.x - s.x, c.obj.z - s.z) > 0.05 || Math.abs(c.box.fx * s.fx + c.box.fz * s.fz) < 0.9995)) wrong.add('beside its place');
      } else {
        seen.stood = Math.max(seen.stood, still.get(c) ?? 0);
        seen.queued = Math.max(seen.queued, queued.get(c) ?? 0);
      }
      const before = touched.get(c);
      const now = new Set<unknown>();
      touched.set(c, now);
      for (const w of game.world.solids.at(c.box.x, c.box.z)) {
        if (w.o.arch.cat === 'people' || depth(c.box, w) <= 0.05) continue;
        now.add(w.o);
        if (c.v < 0.05 && !before?.has(w.o)) continue;
        wrong.add(`inside a ${w.o.arch.key}, ${v.phase}`);
        if (TELL) console.log(`=${t.toFixed(2)} ${c.obj.arch.key} at ${c.box.x.toFixed(2)},${c.box.z.toFixed(2)} nose ${c.box.fx.toFixed(2)},${c.box.fz.toFixed(2)} v ${c.v.toFixed(2)} ${depth(c.box, w).toFixed(3)} m in ${w.o.arch.key} at ${w.x.toFixed(2)},${w.z.toFixed(2)} state ${w.o.state} idle ${w.o.idle} stand ${v.stand?.x.toFixed(2)},${v.stand?.z.toFixed(2)}`);
      }
      // Somebody who creeps up to a tail that stands in the lane still needs a hand's breadth to stop once they touch.
      for (const o of game.traffic.cars) if (o !== c && o.active && depth(c.box, o.box) > 0.14) wrong.add(`inside a car, ${v.phase}`);
    }
    for (const [v, log] of logs) {
      if (v.car.active && v.car.visit === v) continue;
      logs.delete(v);
      const last = log.phases[log.phases.length - 1];
      if (last === 'go' && v.car.active && v.car.obj === log.obj) {
        log.left = t;
        const { car: c } = v;
        if (away(c.line.pts, c.obj.x, c.obj.z) > c.line.half) wrong.add('not on the road when it is back');
        // One that is gone out of sight may be something else already, which stands in another place.
      } else if (last !== 'come' && log.obj.state === State.Still && Math.hypot(log.obj.x - log.x, log.obj.z - log.z) < 1) seen.given++;
    }
  }
  // The rear axle rolls and never slides, and nobody moves against the nose without being in reverse.
  const row = slid.causes.get('yard');
  if (TELL && row) console.log(`=yard: ${JSON.stringify(row)}`);
  if (row && (row.above > 0 || row.standing > 0.01 || row.back > 0)) wrong.add(`slides: ${row.note}`);
  return seen;
}
