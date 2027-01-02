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
import { ASPHALT, LAYER, PAVING, REPEAT, SURFACE, type Painter } from './ground';
import type { Block, Line } from './net';
import { broad, laneFor, motorLane } from './profile';
import { along, lengthOf, offset, slice, type Pts } from './shape';
import { FAR, WALK, clearance, direct, inner, junction, round, turning, type Arm, type Junction } from './streets';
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

/** White paint is worn by the place where it lies and by the same amount everywhere. So nothing is seen where the marks of two roads meet or cross. */
export const PAINT: Frame = { x: 0, z: 0, ux: 1, uz: 0, u: 0, side: 1, wide: 0.4, look: LOOK.mark };

export const look = (kind: number, own = 0): number => kind + LOOKS * own;

/** How a street is made in a part of the city. */
interface Make {
  look: number;
  colour: number;
  /** Metres between two repaired places, on average, and between two covers. 0 for none. */
  patches: number;
  covers: number;
  /** It is a pavement from wall to wall, for people alone. */
  foot?: boolean;
}

// They differ, but not by much: all of them are the streets of one city.
const CITY: Make = { look: LOOK.city, colour: 0x5e6067, patches: 55, covers: 34 };
const SETTS: Make = { look: LOOK.setts, colour: 0x777069, patches: 0, covers: 30 };
const SUBURB: Make = { look: LOOK.suburb, colour: 0x636569, patches: 19, covers: 38 };
const SLABS: Make = { look: LOOK.slabs, colour: 0x6a6a69, patches: 26, covers: 44 };
const COUNTRY: Make = { look: LOOK.country, colour: 0x656561, patches: 22, covers: 0 };

/** Colour of the pavement, and its pattern. */
const WALKS: Partial<Record<Area, readonly [number, number]>> = {
  oldtown: [0xcbbfa8, 1],
  fishing: [0xcbbfa8, 1],
  suburbs: [0xcfc9bd, 2],
  park: [0xcfc9bd, 2],
  industrial: [0xc5c0b5, 3],
  harbour: [0xc5c0b5, 3],
  village: [0xc9b799, 4],
};
const CITY_WALK = [0xcfcbc3, 0] as const;

/** The same stones for a street without cars, one for each kind. */
const ALONE = new Map<number, Make>();
function alone([colour, own]: readonly [number, number]): Make {
  let m = ALONE.get(own);
  if (!m) ALONE.set(own, (m = { look: look(LOOK.walk, own), colour, patches: 0, covers: 0, foot: true }));
  return m;
}
/** And of dark stone. The pavements beside it stay light. */
const LAVA: Make = { look: look(LOOK.walk, 1), colour: 0x77757a, patches: 0, covers: 0, foot: true };
/** And of the grey stone of a square. */
const GREY: Make = { look: look(LOOK.walk, 1), colour: 0xa3a39f, patches: 0, covers: 0, foot: true };
/** Large blue grey slabs, on a viale that belongs to people. Junctions with cars keep their asphalt. */
const PROMENADE: Make = { look: look(LOOK.walk, 5), colour: 0x9aa7b4, patches: 0, covers: 0, foot: true };
/** The pattern of a pavement begins with its kerb. Where there is none it begins so many metres further out. */
const OUT = 80;
const material = (m: Make): typeof SURFACE.asphalt | typeof SURFACE.paving => (m.foot ? SURFACE.paving : SURFACE.asphalt);

type AreaOf = (b: Block) => Area;
const at = (areaOf: AreaOf, b: Block | null): Area => (b ? areaOf(b) : 'fields');

/** Which make a road is follows from what lies on both sides of it. */
export function makeOf(l: Line, areaOf: AreaOf): Make {
  if (l.profile === 'promenade') return PROMENADE;
  if (l.lava) return LAVA;
  if (l.grey) return GREY;
  if (l.foot) return alone(WALKS[at(areaOf, l.right)] ?? CITY_WALK);
  if (l.tarred) return CITY;
  const a = at(areaOf, l.right);
  const b = at(areaOf, l.left);
  const one = (...of: Area[]): boolean => of.includes(a) || of.includes(b);
  // Where the tram has no lane of its own in an old town, whatever stands beside it.
  if (l.profile === 'setts') return SETTS;
  if (one('downtown')) return CITY;
  if (one('oldtown', 'fishing') && !broad(l)) return SETTS;
  if (one('industrial', 'harbour')) return SLABS;
  if (one('oldtown', 'suburbs', 'village', 'fishing', 'park', 'beach')) return SUBURB;
  return COUNTRY;
}

/** Metres from the node at which a street that ends among people has its kerb, at least. */
const LAST = 0.6;
/** So many metres before the line at which cars stop there is still asphalt: on it they turn round. */
const ROUNDING = 5;

/**
 * The only road for cars at a junction with ways for people alone: this street really ends here. It ends in a straight
 * line with a kerb, and all around it is paving. A promenade is left out, across which the asphalt reaches on purpose.
 */
export function ended({ arms, rail, outer }: Junction): Arm | null {
  if (rail || arms.length < 2 || arms.some((a) => a.line.profile === 'promenade')) return null;
  const cars = (outer ?? arms).filter((a) => !a.line.foot);
  return cars.length === 1 && cars[0]!.line.kind !== 'lane' ? cars[0]! : null;
}

const endsAt = (l: Line, start: boolean): boolean => {
  const a = !l.foot && ended(junction(start ? l.a : l.b));
  return !!a && a.line === l && a.start === start;
};

/**
 * The surface of a junction: that of its most important road, which goes on over it. A main road counts before a street
 * and a wide one before a narrow one. Among equals it is what most of them have. A country road ends where the town begins.
 */
export function topOf(j: Junction, areaOf: AreaOf): Make | null {
  // Several nodes that are one crossing for cars have one surface. Where people are alone every node keeps the one of
  // its own roads, or the dark stone or asphalt of a street nearby would lie as a triangle where short ways meet on a
  // light square. A node whose own roads are all without cars is such a place, also when cars cross close by.
  const arms = j.outer && j.arms.some((a) => !a.line.foot) ? j.outer : j.arms;
  // Where a street ends, the ground belongs to the people.
  const drivers = ended(j) ? [] : arms.filter((a) => a.line.kind !== 'lane' && !a.line.foot);
  const all = drivers.length > 0 ? drivers : arms.filter((a) => a.line.kind !== 'lane' && (!ended(j) || a.line.foot));
  const town = all.filter((a) => makeOf(a.line, areaOf) !== COUNTRY);
  // A promenade that ends on a square ends in a straight line: the last junction is part of the square.
  const beyond = town.filter((a) => a.line.profile !== 'promenade');
  const ends = drivers.length === 0 && beyond.length > 0 && town.length - beyond.length === 1;
  const roads = ends ? beyond : town.length > 0 ? town : all;
  const rank = (l: Line): number => (l.kind === 'link' ? 100 : 0) + l.half;
  const most = Math.max(...roads.map((a) => rank(a.line)));
  const count = new Map<Make, number>();
  for (const a of roads) {
    const make = makeOf(a.line, areaOf);
    count.set(make, (count.get(make) ?? 0) + (rank(a.line) > most - 0.01 ? 10 : 1));
  }
  let top: Make | null = null;
  for (const [make, n] of count) if (!top || n > count.get(top)! || (n === count.get(top)! && make.look < top.look)) top = make;
  return top;
}

/** Where the surface of a junction ends on one of its roads that is made in another way: so many metres from the node, behind the line at which one stops. */
interface Joint {
  s: number;
  make: Make;
}

/** How far the edge between two surfaces runs to and fro, and how much room there is for it. */
const JAG = 0.75;
const JOINT = 1.7;
/** Metres behind it in which there are patches of the other surface. */
const FRAYED = 2.6;

function jointOf(l: Line, start: boolean, areaOf: AreaOf, make: Make): Joint | null {
  const node = start ? l.a : l.b;
  if (turning(node) || endsAt(l, start)) return null;
  const j = junction(node);
  // Between the two sides of a level crossing there are boards.
  if (j.rail || j.arms.length < 2) return null;
  const top = topOf(j, areaOf);
  if (!top || top === make) return null;
  const deep = boxAt(l, start);
  return { s: straightOn(l, start, Math.max(clearance(l, start) + JOINT + (deep > 0 ? deep + 0.2 : 0), endOf(l, start).full + JAG + 0.2)), make: top };
}

/** This far from the node, or a little further where the road bends just there: a cut across a bend would lean over it. */
function straightOn(l: Line, start: boolean, s: number): number {
  const p = l.pts;
  let d = 0;
  const n = p.length / 2;
  for (let i = 1; i + 1 < n; i++) {
    const [a, b, c] = (start ? [i - 1, i, i + 1] : [n - i, n - 1 - i, n - 2 - i]).map((k) => [p[k * 2]!, p[k * 2 + 1]!] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const [u, v] = [Math.sqrt(ux * ux + uz * uz) || 1, Math.sqrt(vx * vx + vz * vz) || 1];
    d += u;
    if (d > s + l.half) break;
    const turned = (ux * vz - uz * vx) / (u * v);
    const lean = l.half * (turned < 0 ? -turned : turned) + JAG + 0.1;
    if (turned > -0.001 && turned < 0.001) continue;
    if (d > s - lean && d < s + lean) s = d + lean;
  }
  return s;
}

/** The surface of a street inside of a junction. */
const within = (l: Line, areaOf: AreaOf): Make => topOf(junction(l.a), areaOf) ?? makeOf(l, areaOf);

/** What lies on a road, and the joints at its two ends. `bare` if there is no room for patches behind them. */
interface Surface {
  make: Make;
  joints: [Joint | null, Joint | null];
  bare: boolean;
}

/** A road that is too short for a surface of its own between two joints has that of a junction, with one joint or none. */
export function surfaceOf(l: Line, areaOf: AreaOf): Surface {
  const make = makeOf(l, areaOf);
  // The stones of a street without cars begin at the junction.
  if (l.foot) return { make, joints: [null, null], bare: true };
  if (inner(l)) return { make: within(l, areaOf), joints: [null, null], bare: true };
  const [a, b] = [jointOf(l, true, areaOf, make), jointOf(l, false, areaOf, make)];
  const [ea, eb] = [endOf(l, true).full, endOf(l, false).full];
  const rest = l.length - (a?.s ?? ea) - (b?.s ?? eb);
  if (rest >= (a && b ? 2 * FRAYED + 1 : FRAYED + 1)) return { make, joints: [a, b], bare: false };
  if (a && b) {
    if (a.make === b.make) return { make: a.make, joints: [null, null], bare: true };
    if (l.length - a.s - eb > 0.3) return { make: b.make, joints: [a, null], bare: true };
    if (l.length - b.s - ea > 0.3) return { make: a.make, joints: [null, b], bare: true };
  } else if (rest > 0.3) return { make, joints: [a, b], bare: true };
  return { make, joints: [null, null], bare: true };
}

/** Metres from a node at which the edges of two neighbouring roads meet, `by` metres behind the kerb: along the first and along the second. */
function meet(a: Arm, b: Arm, by: number): [number, number] | null {
  // The edge on the clockwise side of a, and the one on the other side of b.
  const ax = -a.dz * (a.half + by);
  const az = a.dx * (a.half + by);
  const bx = b.dz * (b.half + by);
  const bz = -b.dx * (b.half + by);
  const den = a.dx * b.dz - a.dz * b.dx;
  const free = a.line.free && b.line.free;
  // In a real city two roads may go the same way for a while before they part.
  const least = free && a.dx * b.dx + a.dz * b.dz > 0 ? 0.08 : 0.2;
  let s: number;
  let t: number;
  if (den > least || den < -least) {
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
  const most = (l: Line): number => (free ? Math.min(FAR, l.length * 0.45 - 1.6) : Math.min(20, l.length * 0.52));
  if (s < -12 || t < -12 || s > most(a.line) || t > most(b.line)) return null;
  // So far out a road may have a bend, and then its border is not where it would be without.
  return free && !(direct(a, s) && direct(b, t)) ? null : [s, t];
}

/**
 * Do the borders of all roads at a node meet, those of the kerbs and those of the pavements? Then nothing has to lie
 * under the junction but its own outline. A disc as wide as the widest road would reach over the pavement of a narrow one.
 */
export function joined({ node, arms, rail }: Junction): boolean {
  const n = arms.length;
  return !rail && n > 1 && !turning(node) && arms.every((a, k) => a.line.kind !== 'lane' && [0, WALK].every((by) => meet(a, arms[(k + 1) % n]!, by)));
}

/** Do roads of a real city lie over each other here, because their borders do not meet well? All of them begin at the node then, and what is there twice is cut away in the end, see carve.ts. */
export function loose(j: Junction): boolean {
  return !j.rail && j.arms.length > 1 && j.arms.every((a) => a.line.free && a.line.kind !== 'lane') && !joined(j);
}

/** The corners of a junction `by` metres behind its kerbs, two for each gap between neighbours. Empty if some of them do not meet. */
function outline({ node, arms }: Junction, by: number): Pts {
  const rim: Pts = [];
  for (const [k, a] of arms.entries()) {
    const b = arms[(k + 1) % arms.length]!;
    const m = meet(a, b, by);
    if (!m) return [];
    rim.push(node.x + a.dx * m[0] - a.dz * (a.half + by), node.z + a.dz * m[0] + a.dx * (a.half + by));
    rim.push(node.x + b.dx * m[1] + b.dz * (b.half + by), node.z + b.dz * m[1] - b.dx * (b.half + by));
  }
  return rim;
}

/** Cuts a junction like a cake. */
function cake({ node }: Junction, rim: Pts, slice: (p: Pts) => void): void {
  for (let k = 0; k < rim.length; k += 2) {
    const q = (k + 2) % rim.length;
    // Two edges that meet in a corner leave nothing between them.
    const [ax, az, bx, bz] = [rim[k]! - node.x, rim[k + 1]! - node.z, rim[q]! - node.x, rim[q + 1]! - node.z];
    if (ax * bz - az * bx > 0.01) slice([node.x, node.z, rim[k]!, rim[k + 1]!, rim[q]!, rim[q + 1]!]);
  }
}

/** What lies under a junction, so that nothing shines through where its pieces touch. False if its roads do not meet well enough for that. */
export function bed(g: Painter, j: Junction): boolean {
  if (!joined(j)) return false;
  if (j.arms.length < 3) return true;
  cake(j, outline(j, WALK), (p) => g.piece(p, LAYER.walk, SURFACE.paving, PAVING));
  if (j.arms.some((a) => !a.line.foot) && !ended(j)) cake(j, outline(j, 0), (p) => g.piece(p, LAYER.road, SURFACE.asphalt, ASPHALT));
  return true;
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
  if (turning(node)) return square(Math.min(Math.sqrt(Math.max(0, round(node) * round(node) - l.half * l.half)), l.length * 0.42));
  const j = junction(node);
  if (loose(j)) return { ...square(0), sharp: [true, true] };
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
    full = Math.min(least + (l.half + WALK) * (turned < 0 ? -turned : turned) + (aside < 0 ? -aside : aside), Math.max(least, l.length * 0.45 - (l.free ? 1.6 : 0)));
  }
  return { right, left, sharp: [!meet(a, next, WALK) || !meet(a, next, 0), !meet(last, a, WALK) || !meet(last, a, 0)], full };
}

/** A place near one end of a line, `o` metres to its right, as if it left the node there without a bend. The neighbours see it like that as well. */
function straight(l: Line, s: number, o: number): [number, number] {
  const from = s < l.length / 2 ? 0 : l.length;
  const [x, z, dx, dz] = along(l.pts, from);
  return [x + dx * (s - from) - dz * o, z + dz * (s - from) + dx * o];
}

/** The road and both pavements of a street. False if it is too short for that: then it has to be painted plainly. */
export function pave(g: Painter, l: Line, areaOf: AreaOf, plain: (from: number, to: number) => void): boolean {
  const a = endOf(l, true);
  const b = endOf(l, false);
  const dead = [endsAt(l, true), endsAt(l, false)] as const;
  // Under the ends there is something plain, and it reaches a little under the rest. Only as far as the borders with the neighbours, if they are known.
  const under = (start: boolean, { left, right, full }: End): void => {
    const at = (s: number): number => (start ? s : l.length - s);
    const w = start ? 1 : -1;
    const [x, z, dx, dz] = along(l.pts, at(full + 0.3));
    for (const [k, by, layer, surface, colour] of [[1, WALK, LAYER.walk, SURFACE.paving, PAVING], [0, 0, LAYER.road, SURFACE.asphalt, ASPHALT]] as const) {
      if (k === 0 && (l.foot || dead[start ? 0 : 1])) continue;
      const o = (l.half + by) * w;
      g.piece([...straight(l, at(left[k] - 0.1), -o), ...straight(l, at(right[k] - 0.1), o), x - dz * o, z + dx * o, x + dz * o, z - dx * o], layer, surface, colour);
    }
  };
  const [ja, jb] = [joined(junction(l.a)), joined(junction(l.b))];
  if (l.length - a.full - b.full < 3) {
    // The neighbours still rely on it as far as the borders with them.
    if (ja) under(true, a);
    if (jb) under(false, b);
    if (l.free) {
      // Too short for ends of its own, but in the middle of a junction one would see another grey.
      const make = l.foot ? makeOf(l, areaOf) : within(l, areaOf);
      g.ribbon(l.pts, -l.half, l.half, LAYER.top, material(make), make.colour, { wide: 0, look: make.look, ...(make.foot ? { from: -OUT } : {}) });
      for (const side of [1, -1] as const) {
        const [colour, own] = WALKS[at(areaOf, side > 0 ? l.right : l.left)] ?? CITY_WALK;
        g.ribbon(l.pts, side * l.half, side * (l.half + WALK), LAYER.slab, SURFACE.paving, colour, { wide: WALK, look: look(LOOK.walk, own), from: l.foot ? -side * OUT : side * l.half, side });
      }
    }
    return false;
  }
  const { make, joints, bare } = surfaceOf(l, areaOf);
  const from = a.full;
  const to = l.length - b.full;
  if (ja) under(true, a);
  else if (from > 0) plain(0, from + 0.05);
  if (jb) under(false, b);
  else if (to < l.length) plain(to - 0.05, l.length);
  const mid = slice(l.pts, from, to);
  /** The same cracks at the same distances on every road would be seen. So the metres of each road, and of each of its pavements, begin somewhere else, but not so late that they would jump back to 0 before its end. */
  const begin = (salt: number): number => Math.floor(hash01(730 + salt, l.id % 4294967296, Math.floor(l.id / 4294967296)) * Math.max(0, REPEAT - 12 - l.length));
  const road = begin(0);
  // The surface of the junction goes on as far as the joint.
  const [sa, sb] = [joints[0]?.s ?? from, l.length - (joints[1]?.s ?? l.length - to)];
  const long = lengthOf(mid);
  // Cut from the same line as everything else here, so that both parts end at the same edge.
  const lay = (s0: number, s1: number, m: Make, wide: number): void => g.ribbon(slice(mid, s0 - from, s1 < to ? s1 - from : long), -l.half, l.half, LAYER.top, material(m), m.colour, { wide, look: m.look, u: road + s0, ...(m.foot ? { from: -OUT } : {}) });
  // Where roads lie over each other, their gutters would run across the junction. They begin where one stops, as at every other junction.
  const inside = !l.foot && inner(l);
  const [ga, gb] = inside ? [to, to] : [loose(junction(l.a)) ? clearance(l, true) : from, loose(junction(l.b)) ? l.length - clearance(l, false) : to];
  const wide = inside ? 0 : l.half;
  const top = (s0: number, s1: number, m: Make): void => {
    const [g0, g1] = [Math.max(s0, ga), Math.min(s1, gb)];
    if (g0 > s0) lay(s0, g0, m, 0);
    if (g1 > g0) lay(g0, g1, m, l.half);
    if (g1 < s1) lay(g1, s1, m, 0);
  };
  top(sa, sb, make);
  if (joints[0]) top(from, sa, joints[0].make);
  if (joints[1]) top(sb, to, joints[1].make);
  joints.forEach((j, k) => j && fray(g, l, k === 0, j, make, road, bare));
  const [first, last] = [joints[0]?.make ?? make, joints[1]?.make ?? make];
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
  if (!dead[0]) wedge(a.left[0], -l.half, a.right[0], l.half, from, LAYER.top, material(first), first.colour, first.foot ? -OUT : 0, 1, wide, first.look, road);
  if (!dead[1]) wedge(l.length - b.right[0], -l.half, l.length - b.left[0], l.half, to, LAYER.top, material(last), last.colour, last.foot ? -OUT : 0, 1, wide, last.look, road);
  // A street that ends among people: asphalt up to a straight line, and a kerb along it. It lies over the paving of the junction.
  dead.forEach((d, k) => {
    if (!d) return;
    const start = k === 0;
    const end = Math.min(Math.max(LAST, clearance(l, start) - ROUNDING), start ? from : l.length - to);
    const full = start ? from : l.length - to;
    const [s0, s1] = start ? [end, full + 0.05] : [to - 0.05, l.length - end];
    g.ribbon(slice(l.pts, s0, s1), -l.half, l.half, LAYER.patch, material(make), make.colour, { wide: l.half, look: make.look, u: road + s0 });
    stamp(g, l, start ? end : l.length - end, 0, STONE, l.half, LAYER.mark, SURFACE.paving, STONES, LOOK.duct);
  });
  for (const side of [1, -1] as const) {
    const [colour, own] = WALKS[at(areaOf, side > 0 ? l.right : l.left)] ?? CITY_WALK;
    const kind = look(LOOK.walk, own);
    const near = side * l.half;
    const far = side * (l.half + WALK);
    const zero = l.foot ? -side * OUT : near;
    const walk = begin(side);
    g.ribbon(mid, near, far, LAYER.slab, SURFACE.paving, colour, { wide: WALK, look: kind, u: walk + from, from: zero, side });
    const e = side > 0 ? a.right : a.left;
    const f = side > 0 ? b.left : b.right;
    wedge(e[0], near, e[1], far, from, LAYER.slab, SURFACE.paving, colour, zero, side, WALK, kind, walk);
    wedge(l.length - f[0], near, l.length - f[1], far, to, LAYER.slab, SURFACE.paving, colour, zero, side, WALK, kind, walk);
  }
  return true;
}

/** Colour of what a joint is closed with. */
const TAR = 0x4a4b4f;

/** The worn edge between two surfaces: it runs to and fro, is closed with tar, and beyond it there are a few patches of the other one. */
function fray(g: Painter, l: Line, start: boolean, { s, make: other }: Joint, make: Make, road: number, bare: boolean): void {
  const at = (d: number): number => (start ? d : l.length - d);
  const [mx, mz, dx, dz] = along(l.pts, at(s));
  if (!g.near(mx, mz, l.half + 5)) return;
  const die = (k: number, salt: number): number => hash01(760 + salt + (start ? 0 : 20), l.id % 4294967296, Math.floor(l.id / 4294967296), k);
  /** A place `d` metres from the node and `o` beside the middle, along the bends of the road. */
  const place = (d: number, o: number): [number, number] => {
    const [x, z, ux, uz] = along(l.pts, at(d));
    return [x - uz * o, z + ux * o];
  };
  const frame = (m: Make): Frame => ({ x: mx, z: mz, ux: dx, uz: dz, u: road + at(s), side: 1, wide: l.half, look: m.look });
  const n = Math.max(5, Math.round((l.half * 2) / 0.9));
  const across = Array.from({ length: n + 1 }, (_, k) => -l.half + (l.half * 2 * (k + (k > 0 && k < n ? 0.6 * (die(k, 1) - 0.5) : 0))) / n);
  // Now a step and now a slant, as where one has worked on it more than once.
  const deep = across.map((_, k) => 0.12 + (JAG - 0.22) * die(k, 2));
  const seam = (k: number): number => 0.06 + 0.06 * die(k, 4);
  const flat = (k: number): boolean => die(k, 3) < 0.4;
  for (let k = 0; k < n; k++) {
    const [o0, o1] = [across[k]!, across[k + 1]!];
    const [d0, d1] = [deep[k]!, flat(k) ? deep[k]! : deep[k + 1]!];
    g.piece([...place(s, o0), ...place(s, o1), ...place(s - d1, o1), ...place(s - d0, o0)], LAYER.patch, SURFACE.asphalt, make.colour, frame(make));
    const w = seam(k);
    g.piece([...place(s - d0, o0), ...place(s - d1, o1), ...place(s - d1 - w, o1), ...place(s - d0 - w, o0)], LAYER.patch, SURFACE.asphalt, TAR);
    if (!flat(k) || k === n - 1) continue;
    // Along the side of a step, on the lower one of the two.
    const [here, next] = [d1 + w, deep[k + 1]! + seam(k + 1)];
    const lower = here < next;
    const o = o1 + (lower ? -w : w);
    const to = lower ? here : next + ((flat(k + 1) ? deep[k + 1]! : deep[k + 2]!) - deep[k + 1]!) * (w / (across[k + 2]! - o1));
    const [low, high] = [lower ? here : next, lower ? next : here];
    if (high - low > 0.03 && high - to > 0.03) g.piece([...place(s - low, o1), ...place(s - to, o), ...place(s - high, o), ...place(s - high, o1)], LAYER.patch, SURFACE.asphalt, TAR);
  }
  for (const side of bare ? [] : [-1, 1]) {
    if (die(side, 5) < 0.25) continue;
    const hu = 0.3 + 0.45 * die(side, 6);
    const hv = 0.35 + 0.4 * die(side, 7);
    const d = s + 0.25 + hu + (FRAYED - 0.6 - 2 * hu) * die(side, 8);
    const o = side * (hv + 0.3 + (l.half - 2 * hv - 0.8) * die(side, 9));
    g.piece([...place(d - hu, o - hv), ...place(d + hu, o - hv), ...place(d + hu, o + hv), ...place(d - hu, o + hv)], LAYER.patch, SURFACE.asphalt, other.colour, frame(other));
  }
}

/** Colour of the stones between two pavements, and half of their width. */
const STONES = 0xaaa69c;
const STONE = 0.14;

/** Where one kind of pavement ends and another one begins there is a row of stones across it. */
export function thresholds(g: Painter, { node, arms, rail }: Junction, areaOf: AreaOf): void {
  if (rail || arms.length < 2) return;
  const walk = (b: Block | null): number => (WALKS[at(areaOf, b)] ?? CITY_WALK)[1];
  for (const [k, a] of arms.entries()) {
    const b = arms[(k + 1) % arms.length]!;
    if (a.line.kind === 'lane' || b.line.kind === 'lane') continue;
    // What lies on the right of who leaves on the first road, and on the left on the next one.
    const [p, q] = [a.start ? a.line.right : a.line.left, b.start ? b.line.left : b.line.right];
    if (walk(p) === walk(q)) continue;
    const [near, far] = [meet(a, b, 0), meet(a, b, WALK)];
    if (!near || !far) continue;
    const place = (s: number, o: number): [number, number] => [node.x + a.dx * s - a.dz * o, node.z + a.dz * s + a.dx * o];
    const [x0, z0] = place(near[0], a.half);
    const [x1, z1] = place(far[0], a.half + WALK);
    const d = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0)) || 1;
    const [nx, nz] = [(-(z1 - z0) / d) * STONE, ((x1 - x0) / d) * STONE];
    g.piece([x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz], LAYER.weeds, SURFACE.paving, STONES, { x: x0, z: z0, ux: (x1 - x0) / d, uz: (z1 - z0) / d, u: 0, side: 1, wide: STONE, look: LOOK.duct });
  }
}

/** The middle of a junction, cut like a cake along the kerbs of its roads. */
export function knot(g: Painter, j: Junction, areaOf: AreaOf): void {
  const { node, arms } = j;
  const n = arms.length;
  if (j.rail || n < 3) return;
  const rim = outline(j, 0);
  const make = topOf(j, areaOf);
  if (!make) return;
  const [{ dx, dz }] = arms as [Arm];
  const out = make.foot ? OUT : 0;
  const frame: Frame = { x: node.x + dz * out, z: node.z - dx * out, ux: dx, uz: dz, u: 0, side: 1, wide: 0, look: make.look };
  cake(j, rim, (p) => g.piece(p, LAYER.top, material(make), make.colour, frame));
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
  const { make, joints } = surfaceOf(l, areaOf);
  /** What lies there: before a joint it is the surface of the junction. */
  const ground = (s: number): number => (joints[0] && s < joints[0].s ? joints[0].make : joints[1] && s > l.length - joints[1].s ? joints[1].make : make).colour;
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
        g.piece(p, LAYER.stamp, SURFACE.asphalt, ground(s), { x, z, ux: dx, uz: dz, u: 0, side: 1, wide: COVER, look: look(LOOK.cover, own) });
      }
    }
    if (make.look !== LOOK.country) {
      const n = Math.floor((b - a - 6) / DRAINS);
      for (let k = 0; k <= n; k++) {
        const s = a + 3.4 + ((b - a - 6.8) * (k + 0.5)) / (n + 1);
        if (!built(s, side)) stamp(g, l, s, side * (l.half - 0.24), 0.32, 0.17, LAYER.stamp, SURFACE.asphalt, ground(s), look(LOOK.drain));
      }
      // Lids of cables and water on the pavement.
      const lid = a + (b - a) * (0.15 + 0.7 * die(1, side + 10));
      if (die(0, side + 10) < 0.7 && !built(lid, side)) stamp(g, l, lid, side * (l.half + 1.5), 0.42, 0.3, LAYER.drop, SURFACE.paving, WALKS[at(areaOf, side > 0 ? l.right : l.left)]?.[0] ?? CITY_WALK[0], look(LOOK.lid), 0.42);
    }
    if (make.patches > 0) {
      const n = Math.round((b - a) / make.patches);
      /** Those on this side so far: the middle and half of the length. */
      const done: [number, number][] = [];
      const [low, high] = [joints[0] ? joints[0].s + FRAYED : a + 1, joints[1] ? l.length - joints[1].s - FRAYED : b - 1];
      for (let k = 0; k < n; k++) {
        const s = a + 5 + (b - a - 10) * die(k, side + 12);
        const roll = die(k, side + 14);
        // Mostly a rectangle, now and then a long trench along the lane.
        const hu = roll < 0.25 ? 3 + 8 * roll : 0.6 + 1.5 * roll;
        const hv = roll < 0.25 ? 0.32 : 0.5 + 0.7 * die(k, side + 16);
        const room = (l.profile ? lane.wide / 2 : l.half / 2) - hv - 0.15;
        if (s - hu < low || s + hu > high || done.some(([o, h]) => Math.abs(o - s) < h + hu + 0.2)) continue;
        done.push([s, hu]);
        stamp(g, l, s, mid + room * (2 * die(k, side + 18) - 1), hu, hv, LAYER.patch, SURFACE.asphalt, make.colour, look(LOOK.patch, Math.round(hv * 40)), hu);
      }
    }
  }
}

/** Colour of the ramps at a crossing: the pavement of a big city. */
const RAMP = 0xcfcbc3;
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
    g.piece(q, LAYER.mark, SURFACE.plain, colour);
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
