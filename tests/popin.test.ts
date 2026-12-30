/**
 * Nothing may appear or vanish in the picture. Watches everything that is added to or
 * removed from the city while the hole races through it, seen by the real camera.
 * SECONDS and SEEDS make the runs longer. POPIN=<file> writes the counts instead of failing.
 */
import { appendFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/rng';
import { SPILL } from '../src/sim/aftermath';
import { craftScale } from '../src/sim/airlift';
import { Box, cover, sunk } from '../src/sim/boxes';
import { INSIDE } from '../src/sim/deliveries';
import { DISH } from '../src/sim/eateries';
import { CRUMB, Game } from '../src/sim/game';
import { Lens, ZOOM } from '../src/sim/lens';
import { CH } from '../src/sim/terrain';
import { State, type Chunk, type Obj, type Stage } from '../src/sim/world';
import { WIRE } from '../src/sim/wires';
import { herds, hillTown, kickOff, massFor, mountain, shore, waters } from './places';

const SECONDS = Number(process.env['SECONDS'] ?? 45);
const SEEDS = process.env['SEEDS']?.split(',').map(Number) ?? [4, 11];
const REPORT = process.env['POPIN'];
/** Where the runs start. Far out there are more towers, which are seen from further away. */
const START = process.env['AT'] === undefined ? undefined : Number(process.env['AT']);

const sizes = [
  ['small', 0.85],
  ['medium', 5],
  ['very large', 16],
] as const;
const screens = [
  ['portrait', 390 / 844],
  ['landscape', 844 / 390],
] as const;

test('a pause does not hurry a camera that is on its way', () => {
  const lens = new Lens();
  const hole = { x: 0, z: 0, r: 2, vx: 0, vz: 0 };
  lens.cut(hole);
  lens.follow(hole, 0, 0.46);
  const before = lens.dist;
  lens.wish = ZOOM.max;
  lens.follow(hole, 1 / 60, 0.46);
  const going = lens.dist;
  expect(going).toBeGreaterThan(before);
  for (let k = 0; k < 9; k++) lens.follow(hole, 0, 0.46);
  expect(lens.dist).toBeCloseTo(going, 6);
  for (let k = 0; k < 600; k++) lens.follow(hole, 1 / 60, 0.46);
  expect(lens.dist / before).toBeCloseTo(ZOOM.max / ZOOM.usual, 2);
});

/** Everything that opens the ground elsewhere, pulls from far away or throws the hole about. */
const MUTANT: [string, number][] = [
  ...['legs', 'octane', 'ice', 'runup', 'grin', 'pup', 'seam', 'trap', 'cone', 'echo', 'tremor', 'finale', 'hiccups', 'rot', 'crowd'].map((id): [string, number] => [id, 2]),
  ...['litter', 'croc', 'horizon', 'minefield', 'joyride', 'fault'].map((id): [string, number] => [id, 1]),
  ['jaw', 3],
];

test('the lens agrees with the camera that draws the picture', () => {
  const rng = new Rng(5);
  let inside = 0;
  for (const [, aspect] of screens) {
    for (const [, r] of sizes) {
      const lens = new Lens();
      const hole = { x: 500, z: -300, r, vx: 9, vz: -6 };
      lens.follow(hole, 0, aspect);
      const cam = new PerspectiveCamera(lens.fov, aspect, 1, 5000);
      cam.position.set(lens.x, lens.y, lens.z);
      cam.rotation.set(-lens.pitch, 0, 0);
      cam.updateMatrixWorld();
      for (let k = 0; k < 2000; k++) {
        const x = hole.x + rng.range(-1, 1) * lens.range * 1.3;
        const z = hole.z + rng.range(-1, 1) * lens.range * 1.3;
        const p = new Vector3(x, 0, z).project(cam);
        const shown = Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
        if (shown) {
          inside++;
          expect(Math.hypot(x - hole.x, z - hole.z)).toBeLessThan(lens.range + 6);
        }
        expect(lens.sees(x, z, 0, 0)).toBe(shown);
      }
    }
  }
  expect(inside).toBeGreaterThan(500);
});

/** Where each city starts a run, and in city 7 a town on a hill, the flank of a mountain and the shore of open water. */
const PLACES: readonly (readonly [seed: number, place: string, x: number | undefined, z: number | undefined])[] = [
  ...SEEDS.map((s) => [s, START === undefined ? 'its birthplace' : `${START}, ${START}`, START, START] as const),
  ...(
    [
      ['a town on a hill', hillTown(7)],
      ['a mountain', mountain(7)],
      ['the water', shore(7)],
      ['farms and herds', herds(7)],
      ['a match', kickOff(7)],
      ...(['port', 'lake', 'offing', 'river'] as const).map((k) => [k, { x: waters(7)[k]![0], z: waters(7)[k]![1] }] as const),
    ] as const
  ).map(([place, p]) => [7, place, p.x, p.z] as const),
];

/** What hangs between the masts of the trams, in its three shapes. */
const WIRES: ReadonlySet<string> = new Set(['tramwire', 'wirehang', 'wireflat']);

/** What turns into another shape of itself where it is, and how far its middle moves by that. */
const TURNS: Readonly<Record<string, readonly [into: string, by: number]>> = {
  ferriswheel: ['loosewheel', 1],
  loosewheel: ['wheelwreck', 12],
  rocket: ['fallenrocket', 14],
  stagedrop: ['rocketstage', 0.5],
  woolball: ['woolball', 0.5],
  topsyhouse: ['feethouse', 0.5],
};

/** What comes out of something that is in view already: the thread of a ball of wool, and the bird of a clock. */
const OUT_OF: ReadonlySet<string> = new Set(['yarn', 'cuckoobird']);

/** Stands for the usual distance, with events. */
const EVENT = -1;

describe.each(PLACES)('city %i at %s',(seed, _place, atX, atZ) => {
  // Slow phones take longer steps.
  const DT = seed % 2 ? 1 / 30 : 1 / 60;
  const views = sizes.flatMap(([size, r]) => screens.map(([screen, aspect]) => [size, r, screen, aspect, ZOOM.usual as number] as const));
  // The same with the camera as far out as it goes.
  const far = [views[1]!, views[2]!, views[5]!].map(([size, r, screen, aspect]) => [size, r, `${screen}, far out`, aspect, ZOOM.max] as const);
  // And with a device that changes its mind about how far that is.
  const torn = [views[3]!].map(([size, r, screen, aspect]) => [size, r, `${screen}, in and out`, aspect, 0] as const);
  // And when something large goes on now and then, for which the camera steps back.
  const event = [views[1]!, views[2]!].map(([size, r, screen, aspect]) => [size, r, `${screen}, with events`, aspect, EVENT] as const);
  const cases = [...views, ...far, ...torn, ...event].map((v) => [...v, false] as const);
  // Wearing everything that moves things, where there is something to see.
  const dressed = views.filter(([size, , screen]) => size !== 'small' && screen === 'portrait').map(([size, r, screen, aspect, zoom]) => [size, r, `${screen}, mutated`, aspect, zoom, true] as const);
  for (const [size, r, screen, aspect, zoom, dress] of [...cases, ...dressed]) {
    test(`${size}, ${screen}`, { timeout: 300_000 }, () => {
      const added = new Set<Obj>();
      const removed: { o: Obj; kind: string; cat: string; need: number; x: number; y: number; z: number; reach: number; h: number; whole: unknown; share: number }[] = [];
      const last = new Map<Obj, { x: number; z: number; tick: number }>();
      const moved = new Set<Obj>();
      let step = 0;
      const ground: Chunk[] = [];
      const stage: Stage = {
        begin: () => undefined,
        chunkAdded: (c) => void ground.push(c),
        chunkRemoved: (c) => void ground.push(c),
        added: (o) => {
          added.add(o);
          last.set(o, { x: o.x, z: o.z, tick: 0 });
        },
        moved: (o) => void moved.add(o),
        removed: (o) => {
          // Never seen by anybody: added and removed in the same step.
          if (added.delete(o)) return;
          removed.push({ o, kind: o.arch.key, cat: o.arch.cat, need: o.need, x: o.x, y: o.y, z: o.z, reach: o.reach, h: o.arch.h * o.sy, whole: o.whole, share: o.share });
        },
      };
      const game = new Game({ seed, stage, x: atX, z: atZ, mass: massFor(r), mode: 'sated' });
      // Nobody plays here: the last operation must not end the run before the time is up.
      game.crews.air.plugging = false;
      // Older builds have no lens of their own.
      const lens = (game as { lens?: Lens }).lens ?? new Lens();
      lens.wish = zoom === EVENT ? ZOOM.usual : zoom || ZOOM.max;
      lens.cut(game.hole);
      lens.follow(game.hole, 0, aspect);
      game.range = lens.range;
      game.prepare();
      // The first step puts traffic in its lanes, before anything is drawn.
      game.update(DT, 0, 0);
      added.clear();
      for (const [o, p] of last) Object.assign(p, { x: o.x, z: o.z });
      if (dress) game.wear(MUTANT);
      const rng = new Rng(seed * 7 + 1);
      const found: Record<string, number> = {};
      const examples: string[] = [];
      const fail = (what: string, kind: string, x: number, z: number): void => {
        found[what] = (found[what] ?? 0) + 1;
        if (examples.length < 12) examples.push(`${game.time.toFixed(2)} s: ${kind} ${what} ${Math.hypot(x - game.hole.x, z - game.hole.z).toFixed(0)} m from the hole`);
      };
      const doors: [x: number, z: number, r?: number][] = [];
      const spaces: [number, number][] = [];
      const shops: [number, number][] = [];
      // Where somebody gets out of a car with a delivery, or opens the door of a house for it, and the boxes that can break open.
      const steps: [number, number][] = [];
      const boxes: [number, number][] = [];
      let heli = false;
      let cars = 0;
      let people = 0;
      let turn = 0;
      let ix = 1;
      let iz = 0;
      for (let t = 0; t < SECONDS; t += DT) {
        if (t >= turn) {
          const a = rng.range(0, 6.283);
          ix = Math.cos(a);
          iz = Math.sin(a);
          turn = t + rng.range(1.5, 6);
        }
        game.traits.speed = 1.3;
        game.mass = massFor(r);
        // The helicopter first, then the cork.
        game.attention = t < SECONDS / 3 ? 4.5 : 5;
        const lost = game.crews.lid.phase === 'crash';
        added.clear();
        moved.clear();
        removed.length = ground.length = 0;
        doors.length = spaces.length = shops.length = steps.length = boxes.length = 0;
        // The largest reach: whatever is pulled in must still go down through the opening.
        game.gulp();
        // Stakes land where they were seen flying to, see view.dart.
        // Things that hatch from something in the picture: passengers from doors and wrecks, lids from the helicopter.
        const collect = (): void => {
          for (const c of game.world.chunks.values()) for (const h of c.halts) if (h.openAt >= game.tick - 1) for (let k = 0; k < h.doors; k++) doors.push([h.doorX[k]!, h.doorZ[k]!]);
          // Large stations have stairs, or a hall, that people come from and go to.
          for (const c of game.world.chunks.values()) for (const h of c.halts) if (h.way !== 0) doors.push([h.x + h.ux * (h.way - Math.sign(h.way) * 1.2), h.z + h.uz * (h.way - Math.sign(h.way) * 1.2)]);
          for (const o of game.world.strays) if (o.arch.cat === 'rail' && !o.stands) doors.push([o.x, o.z]);
          for (const q of game.trains.list) if (q.active) for (const o of q.cars) if (q.v < 0.5) doors.push([o.x, o.z]);
          // Whoever parks or fills up gets out of the car, and in again.
          for (const v of game.traffic.visits.list) if (v.phase === 'stay') spaces.push([v.car.obj.x, v.car.obj.z]);
          for (const q of game.trams.list) if (q.v < 0.5) for (const { obj: o } of q.coaches) doors.push([o.x, o.z]);
          // Those who have parked at a shop go in and come out behind its door.
          for (const w of game.people.list) {
            const d = w.outing?.shop?.door;
            if (d) shops.push([d.x + d.dx * d.deep, d.z + d.dz * d.deep]);
          }
        };
        // Whoever has just come out of a stand of a stadium has, even if the hole takes that stand in the same step.
        const stands: Box[] = [];
        // Down the stairs of a station, or into its hall. And whoever sits in the car of the ministry gets out before it is gone.
        const exits = (): void => {
          for (const c of game.world.chunks.values()) for (const o of c.objs) if (o && (o.arch.key === 'stairs' || o.arch.key === 'terminus')) doors.push([o.x, o.z, o.arch.key === 'terminus' ? o.reach : 9]);
          for (const c of game.world.chunks.values()) for (const o of c.objs) if (o?.arch.key === 'stand') stands.push(cover(o, new Box()));
          for (const c of game.traffic.cars) if (c.active && c.obj.arch.key === 'official') doors.push([c.obj.x, c.obj.z]);
        };
        const deliver = (): void => {
          const { rounds, hosts } = game.deliveries;
          for (const r of rounds) {
            if (!r.open && r.door) steps.push([r.x, r.z]);
            boxes.push([r.obj.x, r.obj.z]);
            if (r.who) boxes.push([r.who.obj.x, r.who.obj.z]);
          }
          for (const { door: d } of hosts) steps.push([d.x - d.nx * 1.95, d.z - d.nz * 1.95]);
          for (const o of (game.deliveries as unknown as { full: Map<Obj, unknown> }).full.keys()) boxes.push([o.x, o.z]);
        };
        deliver();
        if (typeof (game as { aboard?: number }).aboard === 'number') collect();
        exits();
        const coupled = game.trams.list.flatMap((q) => q.coaches.map((k) => k.obj));
        game.update(DT, ix, iz);
        // People also climb out of a coach that is wrecked and goes down in the same step.
        const still = new Set(game.trams.list.flatMap((q) => q.coaches.map((k) => k.obj)));
        for (const o of coupled) if (!still.has(o)) doors.push([o.x, o.z]);
        if (game.choice) game.choose(game.choice[0]!);
        if (!zoom) lens.wish = game.time % 11 < 5.5 ? ZOOM.max : 1.25;
        if (zoom === EVENT) lens.event = game.time % 14 < 8 ? 145 : 0;
        lens.follow(game.hole, DT, aspect);
        game.range += (lens.range - game.range) * 0.05;
        if (typeof (game as { aboard?: number }).aboard === 'number') collect();
        deliver();
        // A kitchen that goes down throws its dishes out of the hole.
        // What somebody drops starts in the hand of a person who has been there before.
        for (const o of added) if (o.held > 0 && o.arch.cat !== 'people') {
          // Whoever stood still until now has not moved yet, so only the list of those who walk knows them.
          for (const q of [...last.keys(), ...game.people.list.filter((w) => w.active).map((w) => w.obj)]) if (q.arch.cat === 'people' && q.look === o.look && q.held === 0 && !added.has(q) && Math.hypot(q.x - o.x, q.z - o.z) < 1.5) added.delete(o);
        }
        // Something long comes apart: all of its pieces are there at once, within the place where it was, and together they are all of it.
        const pieces = new Map<unknown, Obj[]>();
        for (const o of added) if (o.whole) pieces.set(o.whole, [...(pieces.get(o.whole) ?? []), o]);
        for (const list of pieces.values()) {
          if (Math.abs(list.reduce((n, o) => n + o.share, 0) - 1) > 0.01) continue;
          const k = removed.findIndex((q) => list.every((o) => q.kind === o.arch.key && Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) + Math.max(o.arch.w * o.sx, o.arch.d * o.sz) / 2 < q.reach + 0.5));
          if (k < 0) continue;
          for (const o of list) added.delete(o);
          removed.splice(k, 1);
        }
        // A wire that has come down lies there from now on: another shape of the same thing, but only once it is down.
        for (const o of added) {
          if (!WIRES.has(o.arch.key)) continue;
          // The end of a torn one is the same piece of the same wire. It is short, and has swung down around its mast.
          const down = removed.map((q) => WIRES.has(q.kind) && (o.arch.key === 'wirehang' || q.y < -4));
          const same = o.whole ? removed.findIndex((q, n) => down[n] && q.whole === o.whole && q.share === o.share && Math.hypot(q.x - o.x, q.z - o.z) < o.reach + WIRE) : -1;
          const k = same >= 0 ? same : removed.findIndex((q, n) => down[n] && Math.hypot(q.x - o.x, q.z - o.z) < o.reach);
          if (k < 0) continue;
          added.delete(o);
          removed.splice(k, 1);
        }
        for (const o of added) {
          const k = removed.findIndex((q) => {
            // A caravan that has lost its car stands on its own legs from then on, in the very same place.
            if (q.kind === 'caravan' && o.arch.key === 'caravan') return Math.hypot(q.x - o.x, q.z - o.z) < 0.5;
            const into = q.kind === o.arch.key ? [q.kind, 0.5] as const : TURNS[q.kind];
            return TURNS[q.kind] && into && into[0] === o.arch.key && Math.hypot(q.x - o.x, q.z - o.z) <= into[1];
          });
          if (k < 0) continue;
          added.delete(o);
          removed.splice(k, 1);
        }
        // Behind the door of a station, on its stairs, or below the seats of a stadium.
        const indoors = (x: number, z: number): boolean => {
          if (stands.some((b) => sunk(b, x, z, 0) > 0)) return true;
          for (const c of game.world.chunks.values()) for (const o of c.objs) if (o && (o.arch.key === 'terminus' || o.arch.key === 'stairs' || o.arch.key === 'stand') && sunk(cover(o, new Box()), x, z, o.arch.key === 'stairs' ? 1.5 : 0) > 0) return true;
          return false;
        };
        // Large stations have a way in, stairs or a hall, where people go and come from, see way() in people.ts.
        const ways = [...game.world.chunks.values()].flatMap((c) => c.halts.filter((h) => h.way !== 0).map((h) => {
          const along = h.way - Math.sign(h.way) * 1.2;
          return [h.x + h.ux * along, h.z + h.uz * along] as const;
        }));
        const hatched = (x: number, z: number): boolean => doors.some((d) => Math.hypot(d[0] - x, d[1] - z) < (d[2] ?? 9)) || spaces.some((d) => Math.hypot(d[0] - x, d[1] - z) < 2) || shops.some((d) => Math.hypot(d[0] - x, d[1] - z) < 1) || steps.some((d) => Math.hypot(d[0] - x, d[1] - z) < 1) || ways.some((d) => Math.hypot(d[0] - x, d[1] - z) < 1.5);
        for (const o of added) {
          // So do a cart full of pretzels and a pile of presents. Only what flies: those that stand somewhere belong to a chunk.
          if (!o.chunk && Object.values(SPILL).includes(o.arch.key)) continue;
          // What was in the box of somebody who fell flies out of it, 0.7 m from its middle. When too much is on the move already it lies on the ground at once, 1.5 m further on.
          if (!o.chunk && Object.values(INSIDE).includes(o.arch.key) && boxes.some((d) => Math.hypot(d[0] - o.x, d[1] - o.z) < (o.state === State.Still ? 2.4 : 1.5))) continue;
          // The next ball comes out of the hands of somebody in the stands.
          if (o.arch.key === 'matchball') continue;
          if (OUT_OF.has(o.arch.key) || ['lid', 'chopper', 'carrier', 'stake', 'riser', 'trestle', 'zonepost', 'balloon', ...Object.values(DISH)].includes(o.arch.key) || (o.arch.cat === 'people' && (hatched(o.x, o.z) || indoors(o.x, o.z)))) continue;
          if (lens.sees(o.x, o.z, o.reach, o.arch.h * o.sy)) fail(`${o.chunk ? 'scenery' : o.arch.cat} appeared`, o.arch.key, o.x, o.z);
        }
        for (const k of removed) {
          // Down the hole, or too small to be drawn at all.
          if (k.kind === 'cuckoobird' || k.y < -0.3 || Math.hypot(k.x - game.hole.x, k.z - game.hole.z) < game.hole.r || k.need < game.hole.r * CRUMB) continue;
          if (k.cat === 'people' && (hatched(k.x, k.z) || indoors(k.x, k.z))) continue;
          // A balloon leaves over the camera, not along the ground, or shrinks until it fits into its crawler.
          const up = game.world.land.surface(k.x, k.z) + k.y;
          if (k.kind === 'balloon' ? k.h > 0.3 && lens.seesBox(k.x, k.z, k.x, k.z, up, up + k.h, k.reach) : lens.sees(k.x, k.z, k.reach, k.h)) fail(`${k.cat} vanished`, k.kind, k.x, k.z);
        }
        for (const c of ground) if (lens.seesBox(c.cx * CH, c.cz * CH, (c.cx + 1) * CH, (c.cz + 1) * CH, game.world.land.low(c.cx, c.cz), game.world.land.high(c.cx, c.cz))) fail('ground changed', 'chunk', (c.cx + 0.5) * CH, (c.cz + 0.5) * CH);
        step++;
        for (const c of game.traffic.cars) if (c.active && lens.sees(c.obj.x, c.obj.z, 1, 1)) cars++;
        for (const w of game.people.list) if (w.active && lens.sees(w.obj.x, w.obj.z, 0.4, 1)) people++;
        const h = game.crews.heli;
        if (h.active !== heli && !lost && lens.sees(h.x, h.z, craftScale(game.hole.r, h.big) * 6, h.y + 3)) fail('helicopter changed', 'heli', h.x, h.z);
        heli = h.active;
        // A jump is as bad as a disappearance. Only what tips over the rim may move that fast: the foot of a lamp swings.
        const track = (o: Obj): void => {
          const p = last.get(o);
          // Half of what swings around the edge: a wire on the ground is long and not high.
          const half = Math.max(o.arch.h * o.sy, WIRES.has(o.arch.key) ? o.arch.d * o.sz : 0) / 2;
          // On its way down, and more than half of it out of sight already.
          const falling = dress && (o.y < -0.5 * o.arch.h * o.sy || game.organs.gaps.list.some((g) => g.active && Math.hypot(o.x - game.organs.gaps.at(g, o.x, o.z).x, o.z - game.organs.gaps.at(g, o.x, o.z).z) < g.r + (o.arch.h * o.sy) / 2));
          if (p && !falling && !added.has(o) && Math.hypot(o.x - game.hole.x, o.z - game.hole.z) > game.hole.r + half && Math.hypot(o.x - p.x, o.z - p.z) > (96 + (dress ? Math.hypot(game.hole.vx, game.hole.vz) : 0)) * DT && lens.sees(o.x, o.z, o.reach, 2)) fail(`${o.arch.cat} jumped`, o.arch.key, o.x, o.z);
          if (p) {
            p.x = o.x;
            p.z = o.z;
            p.tick = step;
          } else last.set(o, { x: o.x, z: o.z, tick: step });
        };
        for (const k of removed) if (!added.has(k.o)) last.delete(k.o);
        for (const o of moved) if (last.has(o)) track(o);
        // Where somebody was put, not where they were made.
        for (const o of added) Object.assign(last.get(o) ?? {}, { x: o.x, z: o.z });
      }
      const total = Object.values(found).reduce((n, k) => n + k, 0);
      if (REPORT) appendFileSync(REPORT, `${seed} ${size} ${screen}: ${total} ${JSON.stringify(found)} | in view on average ${(cars / step).toFixed(1)} cars, ${(people / step).toFixed(1)} people | ${examples.slice(0, 4).join('; ')}\n`);
      else expect(found, examples.join('\n')).toEqual({});
    });
  }
});
