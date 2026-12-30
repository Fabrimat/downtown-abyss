/**
 * What there is to see on a street and between the rails when somebody comes near: kerbs, gutters,
 * setts, covers, patches, arrows. None of it stands on the ground, all of it is part of the ground.
 * This file only says where which look goes, as pieces of ground with a frame, see Painter. The
 * shader in render/street.ts draws it.
 *
 * Every line cuts its own end off the junctions along straight edges that its neighbours share. So no two
 * roads with a look of their own ever cover the same place.
 */
import { hash01 } from '../../core/rng';
import type { Area } from './face';
import { LAYER, REPEAT, SURFACE, type Painter } from './ground';
import type { Block, Line } from './net';
import { broad, laneFor, motorLane } from './profile';
import { along, offset, slice, type Pts } from './shape';
import { TURN, WALK, clearance, junction, turning, type Arm, type Junction } from './streets';
import { boxAt } from './waiting';

/** Numbers of the looks, as the shader knows them. The first ones are roads. */
export const LOOK = { none: 0, city: 1, setts: 2, suburb: 3, slabs: 4, country: 5, gravel: 6, walk: 7, cover: 8, drain: 9, patch: 10, drop: 11, duct: 12, sleeper: 13, bed: 14, mark: 15, boards: 16, pit: 17, weeds: 18, lid: 19, skirt: 20, ballast: 21, lane: 22 } as const;
/** There is room for so many. What is above is a number of its own for the piece, up to 255. */
export const LOOKS = 32;

/** The frame of a piece: where it starts, which way it runs, and what it looks like. */
export interface Frame {
  /** Here both coordinates are what `u` says, and 0. */
  x: number;
  z: number;
  /** Direction in which the first coordinate grows. */
  ux: number;
  uz: number;
  u: number;
  /** The second one grows to the right of it (1) or to the left (-1). */
  side: 1 | -1;
  /** Half of its width, or how large it is: what the look needs. */
  wide: number;
  look: number;
}

export const look = (kind: number, own = 0): number => kind + LOOKS * own;

/** How a street is made in a part of the city. */
interface Make {
  look: number;
  colour: number;
  /** Metres between two repaired places, on average, and between two covers. 0 for none. */
  patches: number;
  covers: number;
  /** How much of the paint is gone, 0 to 1. */
  worn: number;
}

const CITY: Make = { look: LOOK.city, colour: 0x565a66, patches: 55, covers: 34, worn: 0.25 };
const SETTS: Make = { look: LOOK.setts, colour: 0x86796c, patches: 0, covers: 30, worn: 0.6 };
const SUBURB: Make = { look: LOOK.suburb, colour: 0x5f626c, patches: 19, covers: 38, worn: 0.45 };
const SLABS: Make = { look: LOOK.slabs, colour: 0x777670, patches: 26, covers: 44, worn: 0.6 };
const COUNTRY: Make = { look: LOOK.country, colour: 0x64645f, patches: 22, covers: 0, worn: 0.5 };

/** Colour of the pavement, and its pattern. */
const WALKS: Partial<Record<Area, readonly [number, number]>> = {
  oldtown: [0xc9b797, 1],
  fishing: [0xc9b797, 1],
  suburbs: [0xd0c9bb, 2],
  park: [0xd0c9bb, 2],
  industrial: [0xbdb7a8, 3],
  harbour: [0xbdb7a8, 3],
  village: [0xc7ae86, 4],
};
const CITY_WALK = [0xd2cfc8, 0] as const;

type AreaOf = (b: Block) => Area;
const at = (areaOf: AreaOf, b: Block | null): Area => (b ? areaOf(b) : 'fields');

/** Which make a road is follows from what lies on both sides of it. */
export function makeOf(l: Line, areaOf: AreaOf): Make {
  const a = at(areaOf, l.right);
  const b = at(areaOf, l.left);
  const one = (...of: Area[]): boolean => of.includes(a) || of.includes(b);
  if (one('downtown')) return CITY;
  if (one('oldtown', 'fishing') && !broad(l)) return SETTS;
  if (one('industrial', 'harbour')) return SLABS;
  if (one('oldtown', 'suburbs', 'village', 'fishing', 'park', 'beach')) return SUBURB;
  return COUNTRY;
}

/** Metres from a node at which the edges of two neighbouring roads meet, `by` metres behind the kerb: along the first and along the second. */
function meet(a: Arm, b: Arm, by: number): [number, number] | null {
  // The edge on the clockwise side of a, and the one on the other side of b.
  const ax = -a.dz * (a.half + by);
  const az = a.dx * (a.half + by);
  const bx = b.dz * (b.half + by);
  const bz = -b.dx * (b.half + by);
  const den = a.dx * b.dz - a.dz * b.dx;
  let s: number;
  let t: number;
  if (den > 0.2 || den < -0.2) {
    s = ((bx - ax) * b.dz - (bz - az) * b.dx) / den;
    t = ((bx - ax) * a.dz - (bz - az) * a.dx) / den;
  } else {
    // They run nearly straight on: the border is square to both.
    const qx = a.dx - b.dx;
    const qz = a.dz - b.dz;
    const p = a.dx * qx + a.dz * qz;
    const q = b.dx * qx + b.dz * qz;
    if (p < 0.5 || q > -0.5) return null;
    s = -(ax * qx + az * qz) / p;
    t = -(bx * qx + bz * qz) / q;
  }
  const most = (l: Line): number => Math.min(20, l.length * 0.52);
  return s < -12 || t < -12 || s > most(a.line) || t > most(b.line) ? null : [s, t];
}

/** Where a road begins at one of its ends, in metres from the node: at the kerb and behind the pavement, on the right and on the left of who leaves the node. */
interface End {
  right: readonly [number, number];
  left: readonly [number, number];
  /** Do the pavements on the right and on the left share no border with those of the next road, because the angle is too sharp? */
  sharp: readonly [boolean, boolean];
  /** From here on all of it is there. */
  full: number;
}

/** Half the length of the boards between and beside the rails where a road crosses a railway. */
export const BOARDS = 5.4;

const square = (s: number): End => ({ right: [s, s], left: [s, s], sharp: [false, false], full: s });

function endOf(l: Line, start: boolean): End {
  const node = start ? l.a : l.b;
  if (turning(node)) return square(Math.min(Math.sqrt(Math.max(0, TURN * TURN - l.half * l.half)), l.length * 0.42));
  const j = junction(node);
  const n = j.arms.length;
  const k = j.arms.findIndex((a) => a.line === l && a.start === start);
  // At a level crossing the road goes on up to the boards.
  if (j.rail && j.through) return square(Math.min(BOARDS, l.length * 0.42));
  if (j.rail || n < 2 || k < 0) return square(clearance(l, start));
  const a = j.arms[k]!;
  const next = j.arms[(k + 1) % n]!;
  const last = j.arms[(k + n - 1) % n]!;
  /** Roads that meet at a very sharp angle keep their distance on the side where they do, and both know it. */
  const side = (p: Arm, q: Arm, mine: 0 | 1): [number, number] => {
    const near = meet(p, q, 0);
    const far = meet(p, q, WALK);
    const away = j.through ? l.half : a.clear;
    return near && far ? [near[mine], far[mine]] : [away, away];
  };
  const right = side(a, next, 0);
  const left = side(last, a, 1);
  const least = Math.max(0, ...right, ...left);
  // Where the road bends on its first metres, a square cut there leans over to the neighbours. A little further on it does not reach them.
  let full = least;
  for (let i = 0; i < 2; i++) {
    const [x, z, dx, dz] = along(l.pts, start ? full : l.length - full);
    const turned = a.dx * dz - a.dz * dx;
    const aside = a.dx * (z - node.z) - a.dz * (x - node.x);
    full = Math.min(least + (l.half + WALK) * (turned < 0 ? -turned : turned) + (aside < 0 ? -aside : aside), Math.max(least, l.length * 0.45));
  }
  return { right, left, sharp: [!meet(a, next, WALK) || !meet(a, next, 0), !meet(last, a, WALK) || !meet(last, a, 0)], full };
}

/** A place near one end of a line, `o` metres to its right, as if it left the node there without a bend. The neighbours see it like that as well. */
function straight(l: Line, s: number, o: number): [number, number] {
  const from = s < l.length / 2 ? 0 : l.length;
  const [x, z, dx, dz] = along(l.pts, from);
  return [x + dx * (s - from) - dz * o, z + dz * (s - from) + dx * o];
}

/** Metres from the kerb at which a pavement without one begins, for the pattern. */
const SEAMLESS = 3;

/** The road and both pavements of a street. False if it is too short for that: then it has to be painted plainly. */
export function pave(g: Painter, l: Line, areaOf: AreaOf, plain: (from: number, to: number) => void): boolean {
  const a = endOf(l, true);
  const b = endOf(l, false);
  if (l.length - a.full - b.full < 3) return false;
  const make = makeOf(l, areaOf);
  const from = a.full;
  const to = l.length - b.full;
  // Under the junctions there is what always was, and it reaches a little under the rest.
  if (from > 0) plain(0, from + 0.05);
  if (to < l.length) plain(to - 0.05, l.length);
  const mid = slice(l.pts, from, to);
  /** The same cracks at the same distances on every road would be seen. So the metres of each road, and of each of its pavements, begin somewhere else, but not so late that they would jump back to 0 before its end. */
  const begin = (salt: number): number => Math.floor(hash01(730 + salt, l.id % 4294967296, Math.floor(l.id / 4294967296)) * Math.max(0, REPEAT - 12 - l.length));
  const road = begin(0);
  if (!l.foot) g.ribbon(mid, -l.half, l.half, LAYER.top, SURFACE.asphalt, make.colour, { wide: l.half, look: make.look, u: road + from });
  /** From a slanted edge to a square one, between two distances from the middle. */
  const wedge = (s0: number, o0: number, s1: number, o1: number, full: number, layer: number, surface: typeof SURFACE.asphalt | typeof SURFACE.paving, colour: number, o: number, side: 1 | -1, w: number, kind: number, u: number): void => {
    // The same corners as those of the ribbon that goes on from here.
    const k = full === from ? 0 : mid.length - 2;
    const cut = (by: number): [number, number] => {
      const p = by === 0 ? mid : offset(mid, by);
      return [p[k]!, p[k + 1]!];
    };
    const [x, z] = cut(o);
    const [, , dx, dz] = along(l.pts, full);
    g.piece([...straight(l, s0, o0), ...straight(l, s1, o1), ...cut(o1), ...cut(o0)], layer, surface, colour, { x, z, ux: dx, uz: dz, u: u + full, side, wide: w, look: kind });
  };
  if (l.foot) {
    // The same stones from wall to wall. There is no kerb, so its first metres are left out.
    const [colour, own] = WALKS[at(areaOf, l.right)] ?? CITY_WALK;
    const [kind, o] = [look(LOOK.walk, own), -l.half - SEAMLESS];
    g.ribbon(mid, -l.half, l.half, LAYER.slab, SURFACE.paving, colour, { wide: WALK, look: kind, u: road + from, from: o });
    wedge(a.left[0], -l.half, a.right[0], l.half, from, LAYER.slab, SURFACE.paving, colour, o, 1, WALK, kind, road);
    wedge(l.length - b.right[0], -l.half, l.length - b.left[0], l.half, to, LAYER.slab, SURFACE.paving, colour, o, 1, WALK, kind, road);
  } else {
    wedge(a.left[0], -l.half, a.right[0], l.half, from, LAYER.top, SURFACE.asphalt, make.colour, 0, 1, l.half, make.look, road);
    wedge(l.length - b.right[0], -l.half, l.length - b.left[0], l.half, to, LAYER.top, SURFACE.asphalt, make.colour, 0, 1, l.half, make.look, road);
  }
  for (const side of [1, -1] as const) {
    const [colour, own] = WALKS[at(areaOf, side > 0 ? l.right : l.left)] ?? CITY_WALK;
    const kind = look(LOOK.walk, own);
    const near = side * l.half;
    const far = side * (l.half + WALK);
    const zero = l.foot ? near - side * SEAMLESS : near;
    const walk = begin(side);
    g.ribbon(mid, near, far, LAYER.slab, SURFACE.paving, colour, { wide: WALK, look: kind, u: walk + from, from: zero, side });
    const e = side > 0 ? a.right : a.left;
    const f = side > 0 ? b.left : b.right;
    wedge(e[0], near, e[1], far, from, LAYER.slab, SURFACE.paving, colour, zero, side, WALK, kind, walk);
    wedge(l.length - f[0], near, l.length - f[1], far, to, LAYER.slab, SURFACE.paving, colour, zero, side, WALK, kind, walk);
  }
  return true;
}

/** The middle of a junction, cut like a cake along the kerbs of its roads. */
export function knot(g: Painter, j: Junction, areaOf: AreaOf): void {
  const { node, arms } = j;
  const n = arms.length;
  if (j.rail || n < 3) return;
  const rim: Pts = [];
  let make: Make | null = null;
  for (const [k, a] of arms.entries()) {
    const m = meet(a, arms[(k + 1) % n]!, 0);
    if (!m) return;
    const b = arms[(k + 1) % n]!;
    rim.push(node.x + a.dx * m[0] - a.dz * a.half, node.z + a.dz * m[0] + a.dx * a.half);
    rim.push(node.x + b.dx * m[1] + b.dz * b.half, node.z + b.dz * m[1] - b.dx * b.half);
    if (a.line.kind === 'lane' || a.line.foot) continue;
    // The road that is made for the most traffic goes on over the junction.
    const own = makeOf(a.line, areaOf);
    if (!make || own.look < make.look) make = own;
  }
  // Where only people meet it is paved like their streets.
  const [first] = arms;
  const [tint, own] = WALKS[at(areaOf, first!.line.right)] ?? CITY_WALK;
  const foot = arms.every((a) => a.line.foot);
  if (!make && !foot) return;
  const [away, colour] = foot ? [80, tint] : [0, make!.colour];
  const frame: Frame = { x: node.x + first!.dz * away, z: node.z - first!.dx * away, ux: first!.dx, uz: first!.dz, u: away, side: 1, wide: 0, look: foot ? look(LOOK.walk, own) : make!.look };
  for (let k = 0; k < rim.length; k += 2) {
    const q = (k + 2) % rim.length;
    // Two edges that meet in a corner leave nothing between them.
    const [ax, az, bx, bz] = [rim[k]! - node.x, rim[k + 1]! - node.z, rim[q]! - node.x, rim[q + 1]! - node.z];
    if (ax * bz - az * bx > 0.01) g.piece([node.x, node.z, rim[k]!, rim[k + 1]!, rim[q]!, rim[q + 1]!], foot ? LAYER.slab : LAYER.top, foot ? SURFACE.paving : SURFACE.asphalt, colour, frame);
  }
}

/** A rectangle with a frame of its own, with its middle at `s` and `o` from the middle of a line. */
export function stamp(g: Painter, l: Line, s: number, o: number, hu: number, hv: number, layer: number, surface: (typeof SURFACE)[keyof typeof SURFACE], colour: number, kind: number, wide = hu, dir: 1 | -1 = 1): void {
  const [x0, z0, dx, dz] = along(l.pts, s);
  const x = x0 - dz * o;
  const z = z0 + dx * o;
  if (!g.near(x, z, hu + hv)) return;
  const c = (u: number, v: number): [number, number] => [x + dx * u - dz * v, z + dz * u + dx * v];
  g.piece([...c(-hu, -hv), ...c(hu, -hv), ...c(hu, hv), ...c(-hu, hv)], layer, surface, colour, { x, z, ux: dx * dir, uz: dz * dir, u: 0, side: 1, wide, look: kind });
}

/** Twelve corners of a circle. */
const ROUND: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.866, 0.5],
  [0.5, 0.866],
  [0, 1],
  [-0.5, 0.866],
  [-0.866, 0.5],
  [-1, 0],
  [-0.866, -0.5],
  [-0.5, -0.866],
  [0, -1],
  [0.5, -0.866],
  [0.866, -0.5],
];
/** Radius of a cover with the ring around it. */
const COVER = 0.46;
/** Metres between two drains at a kerb. */
const DRAINS = 24;

/** Covers, drains, repaired places, ramps at the crossings, arrows and words on the lanes of a street. `built` tells where something else lies along the kerb on that side of the road. */
export function detail(g: Painter, l: Line, areaOf: AreaOf, built: (s: number, side: number) => boolean = () => false): void {
  const a = clearance(l, true);
  const b = l.length - clearance(l, false);
  if (b - a < 6) return;
  const make = makeOf(l, areaOf);
  const lane = motorLane(l, 0);
  /** A number of its own for everything on this line. */
  const die = (k: number, salt: number): number => hash01(740 + salt, l.id % 4294967296, Math.floor(l.id / 4294967296), k);
  for (const side of [1, -1]) {
    const mid = side * (l.profile ? lane.at : l.half / 2);
    if (make.covers > 0) {
      const n = Math.round((b - a) / make.covers);
      for (let k = 0; k < n; k++) {
        if (die(k, side) < 0.35) continue;
        const s = a + 4 + ((b - a - 8) * (k + 0.2 + 0.6 * die(k, side + 2))) / n;
        const [x0, z0, dx, dz] = along(l.pts, s);
        const o = mid + 0.5 * (die(k, side + 4) - 0.5);
        const x = x0 - dz * o;
        const z = z0 + dx * o;
        if (!g.near(x, z, 1)) continue;
        const p: Pts = [];
        for (const [c, q] of ROUND) p.push(x + c * COVER, z + q * COVER);
        const own = Math.floor(die(k, side + 6) * 4);
        g.piece(p, LAYER.stamp, SURFACE.asphalt, make.colour, { x, z, ux: dx, uz: dz, u: 0, side: 1, wide: COVER, look: look(LOOK.cover, own) });
      }
    }
    if (make.look !== LOOK.country) {
      const n = Math.floor((b - a - 6) / DRAINS);
      for (let k = 0; k <= n; k++) {
        const s = a + 3.4 + ((b - a - 6.8) * (k + 0.5)) / (n + 1);
        if (!built(s, side)) stamp(g, l, s, side * (l.half - 0.24), 0.32, 0.17, LAYER.stamp, SURFACE.asphalt, make.colour, look(LOOK.drain));
      }
      // Lids of cables and water on the pavement.
      const lid = a + (b - a) * (0.15 + 0.7 * die(1, side + 10));
      if (die(0, side + 10) < 0.7 && !built(lid, side)) stamp(g, l, lid, side * (l.half + 1.5), 0.42, 0.3, LAYER.drop, SURFACE.paving, WALKS[at(areaOf, side > 0 ? l.right : l.left)]?.[0] ?? CITY_WALK[0], look(LOOK.lid), 0.42);
    }
    if (make.patches > 0) {
      const n = Math.round((b - a) / make.patches);
      /** Those on this side so far: the middle and half of the length. */
      const done: [number, number][] = [];
      for (let k = 0; k < n; k++) {
        const s = a + 5 + (b - a - 10) * die(k, side + 12);
        const roll = die(k, side + 14);
        // Mostly a rectangle, now and then a long trench along the lane.
        const hu = roll < 0.25 ? 3 + 8 * roll : 0.6 + 1.5 * roll;
        const hv = roll < 0.25 ? 0.32 : 0.5 + 0.7 * die(k, side + 16);
        const room = (l.profile ? lane.wide / 2 : l.half / 2) - hv - 0.15;
        if (s - hu < a + 1 || s + hu > b - 1 || done.some(([o, h]) => Math.abs(o - s) < h + hu + 0.2)) continue;
        done.push([s, hu]);
        stamp(g, l, s, mid + room * (2 * die(k, side + 18) - 1), hu, hv, LAYER.patch, SURFACE.asphalt, make.colour, look(LOOK.patch, Math.round(hv * 40)), hu);
      }
    }
  }
}

/** Colour of the ramps at a crossing: the pavement of a big city. */
const RAMP = 0xd2cfc8;
/** How far a ramp reaches into the pavement. */
const DROP = 1.3;

/** The part of a convex piece that lies on the same side of the line from a to b as a third place. */
function beyond(p: Pts, [ax, az]: readonly [number, number], [bx, bz]: readonly [number, number], [cx, cz]: readonly [number, number]): Pts {
  const over = (x: number, z: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const f = over(cx, cz) < 0 ? -1 : 1;
  const q: Pts = [];
  for (let k = 0; k < p.length; k += 2) {
    const [x, z] = [p[k]!, p[k + 1]!];
    const [x2, z2] = [p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
    const u = over(x, z) * f;
    const v = over(x2, z2) * f;
    if (u >= 0) q.push(x, z);
    if (u >= 0 !== v >= 0) q.push(x + ((x2 - x) * u) / (u - v), z + ((z2 - z) * u) / (u - v));
  }
  return q;
}

/** Where a crossing meets the pavement its kerb is let down, and the ground tells people who cannot see. `d` is how far the middle of the crossing is from the node. */
export function ramps(g: Painter, l: Line, start: boolean, d: number): void {
  const [x0, z0, dx, dz] = along(l.pts, start ? d : l.length - d);
  if (!g.near(x0, z0, l.half + WALK + 2)) return;
  const end = endOf(l, start);
  /** Towards the node. */
  const f = start ? -1 : 1;
  for (const side of [1, -1] as const) {
    const c = (u: number, v: number): [number, number] => [x0 + dx * u - dz * side * (l.half + v), z0 + dz * u + dx * side * (l.half + v)];
    const [x, z] = c(0, 0);
    // At a corner it ends where the pavement of the next road begins, which may have a ramp there as well.
    if (end.sharp[side * f < 0 ? 0 : 1]) continue;
    const [near, far] = side * f < 0 ? end.right : end.left;
    const on = (s: number, o: number): [number, number] => straight(l, start ? s : l.length - s, side * (l.half + o));
    const ramp = beyond([...c(-1.5, 0), ...c(1.5, 0), ...c(1.5, DROP), ...c(-1.5, DROP)], on(near, 0), on(far, WALK), on(Math.max(near, far) + 10, WALK / 2));
    if (ramp.length < 6) continue;
    g.piece(ramp, LAYER.drop, SURFACE.paving, RAMP, { x, z, ux: dx, uz: dz, u: 0, side, wide: 1.5, look: look(LOOK.drop) });
  }
}

type Draw = (pts: Pts) => void;

/** Draws on a lane in metres: ahead for who drives there, and to their right. */
function onLane(g: Painter, l: Line, s: number, o: number, dir: number, colour: number): Draw {
  const [x0, z0, ex, ez] = along(l.pts, s);
  const x = x0 - ez * o;
  const z = z0 + ex * o;
  const dx = ex * dir;
  const dz = ez * dir;
  if (!g.near(x, z, 5)) return () => undefined;
  return (p) => {
    const q: Pts = [];
    for (let k = 0; k < p.length; k += 2) q.push(x + dx * p[k]! - dz * p[k + 1]!, z + dz * p[k]! + dx * p[k + 1]!);
    g.piece(q, LAYER.mark, SURFACE.plain, colour, g.worn);
  };
}

const bar = (draw: Draw, s0: number, s1: number, o0: number, o1: number): void => draw([s0, o0, s1, o0, s1, o1, s0, o1]);

/** Ways that go on from a junction for somebody who arrives: to the left, straight on, to the right. */
function goes(j: Junction, a: Arm): [boolean, boolean, boolean] {
  const out: [boolean, boolean, boolean] = [false, false, false];
  for (const b of j.arms) {
    if (b === a) continue;
    if (a.dx * b.dx + a.dz * b.dz < -0.7) out[1] = true;
    else out[a.dz * b.dx - a.dx * b.dz > 0 ? 2 : 0] = true;
  }
  return out;
}

/** An arrow with up to three heads. */
function arrow(draw: Draw, [left, on, right]: readonly [boolean, boolean, boolean]): void {
  bar(draw, -1.5, on ? 0.7 : 0.1, -0.08, 0.08);
  if (on) draw([0.7, -0.32, 1.7, 0, 0.7, 0.32]);
  for (const f of [left ? -1 : 0, right ? 1 : 0]) {
    if (f === 0) continue;
    draw([-0.35, 0, -0.1, 0, 0.2, f * 0.45, -0.05, f * 0.45]);
    draw([-0.35, f * 0.42, 0.5, f * 0.42, 0.08, f * 0.95]);
  }
}

const NOWHERE = [false, false, false] as const;

/** Arrows before the lights, and the word on the lane of the buses. `kept` tells where a bus stops on that side of the road. */
export function signs(g: Painter, l: Line, colour: number, kept: (s: number, side: number) => boolean): void {
  for (const start of [true, false]) {
    const j = junction(start ? l.a : l.b);
    const a = clearance(l, start);
    const open = l.length - a - clearance(l, !start);
    const arm = j.arms.find((q) => q.line === l && q.start === start);
    if (!j.signal || !arm || open < 18) continue;
    const way = goes(j, arm);
    // Traffic keeps right, and drives towards the node.
    const dir = start ? -1 : 1;
    const inner = laneFor(l, 'car');
    if (!inner) continue;
    const two = l.lanes > 1 && l.profile !== 'tram';
    // Behind the box in which cyclists wait.
    const back = boxAt(l, start);
    for (const d of open > 44 ? [6 + back, 21 + back] : [6 + back]) {
      const s = start ? a + d : l.length - a - d;
      if (kept(s, dir)) continue;
      if (!two) arrow(onLane(g, l, s, dir * (l.profile ? inner.at : l.half / 2), dir, colour), way);
      else {
        const [left, on, right] = way;
        for (const n of [0, 1]) {
          const to: readonly [boolean, boolean, boolean] = n === 0 ? [left, on || !left, false] : right || on ? [false, on, right] : NOWHERE;
          if (to !== NOWHERE) arrow(onLane(g, l, s, dir * motorLane(l, n).at, dir, colour), to);
        }
      }
    }
  }
  const bus = laneFor(l, 'bus');
  if (!bus) return;
  const from = clearance(l, true) + 30;
  const to = l.length - clearance(l, false) - 30;
  const n = Math.floor((to - from) / 48);
  if (to <= from) return;
  for (let k = 0; k <= n; k++) {
    const s = from + ((to - from) * (k + 0.5)) / (n + 1);
    for (const dir of [1, -1]) if (!kept(s, dir)) word(onLane(g, l, s, dir * bus.at, dir, colour));
  }
}

/** BUS, long enough to be read from a seat. */
function word(draw: Draw): void {
  const h = 1.15;
  const w = 0.62;
  const t = 0.13;
  for (const [k, c] of ['B', 'U', 'S'].entries()) {
    const x = (k - 1) * 0.86 - w / 2;
    if (c !== 'S') bar(draw, -h, h, x, x + t);
    if (c === 'U') bar(draw, -h, h, x + w - t, x + w);
    if (c === 'B') for (const f of [-1, 1]) bar(draw, f > 0 ? 0.22 : -h + 0.2, f > 0 ? h - 0.2 : -0.22, x + w - t, x + w);
    if (c === 'S') {
      bar(draw, 0.12, h - 0.24, x, x + t);
      bar(draw, -h + 0.24, -0.12, x + w - t, x + w);
    }
    const inner = c === 'S' ? 0 : t;
    for (const m of c === 'U' ? [-h + 0.12] : [-h + 0.12, 0, h - 0.12]) bar(draw, m - 0.12, m + 0.12, x + inner, x + w - (c === 'U' ? t : c === 'B' ? 0.06 : 0));
  }
}

/** The ways of carts and tractors on a dirt road: two ruts with grass between them. */
export function ruts(g: Painter, l: Line, colour: number, own: number): void {
  const a = endOf(l, true).full;
  const b = l.length - endOf(l, false).full;
  if (b - a < 4) return;
  g.ribbon(slice(l.pts, a, b), -l.half, l.half, LAYER.rut, SURFACE.loose, colour, { wide: l.half, look: look(LOOK.gravel, own), u: a });
}

/** The trough for the cables beside a railway, with a lid every metre. */
export function duct(g: Painter, l: Line, from: number, to: number): void {
  if (to - from < 8) return;
  // Always on the same side, whichever way the line was drawn.
  const f = l.b.x - l.a.x + (l.b.z - l.a.z) * 0.5 > 0 ? 1 : -1;
  const p = offset(slice(l.pts, from, to), f * (l.half - 0.42));
  g.ribbon(p, -0.2, 0.2, LAYER.bed, SURFACE.concrete, 0xa7a498, { wide: 0.2, look: look(LOOK.duct), u: from });
}
