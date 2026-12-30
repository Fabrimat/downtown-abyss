/**
 * Tells whether two things stand inside each other. It measures what is drawn: every model is cut into layers
 * by height, and each layer is the outline of whatever the model has there. So a crown may hang over a car, and
 * a parked car may stand under an awning, but not in the wall behind it.
 */
import { buildModel } from '../src/render/geometry';
import { ARCHETYPES, type Archetype, type ArchKey } from '../src/sim/archetypes';
import { Act } from '../src/sim/folk';
import { SEATS } from '../src/sim/plan/folk';

/** Metres that two things may be inside each other. */
export const SLACK = 0.05;
/** Heights between the layers, in metres. */
const CUTS = [0, 0.2, 0.45, 0.7, 1, 1.3, 1.6, 1.9, 2.2, 2.5, 2.77, 3.2, 3.8, 5, 7, 10, 15, 25, 60] as const;

/** Outline as x, z pairs, anticlockwise when z points up. */
export type Outline = readonly number[];
interface Layer {
  low: number;
  high: number;
  hull: Outline;
}

/** What is asked of a thing: an item of the plan has all of it. */
export interface Solid {
  arch: Archetype;
  x: number;
  z: number;
  y?: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  /** Stands on the thing right before it. */
  on?: boolean;
}

/** The smallest convex outline around some points. */
export function hull(points: [number, number][]): Outline {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2]!, out[out.length - 1]!, p) <= 1e-7) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())].flat();
}

/** Two posts with nothing between them up to this height: people walk through there, below the lights. */
const PARTED: Readonly<Partial<Record<ArchKey, number>>> = { garland: 2.5 };

/** What guests of a party carry above their heads gives way to an awning: only this much of them counts. */
const HEADS: Readonly<Partial<Record<ArchKey, number>>> = { reveller: 1.9 };

const models = new Map<ArchKey, Layer[]>();

/** A model cut into layers. */
export function layers(key: ArchKey): Layer[] {
  let out = models.get(key);
  if (out) return out;
  out = [];
  const p = buildModel(key).geometry.getAttribute('position');
  for (let c = 0; c + 1 < CUTS.length; c++) {
    const [low, high] = [CUTS[c]!, CUTS[c + 1]!];
    if (low >= (HEADS[key] ?? Infinity)) break;
    const points: [number, number][] = [];
    // The model may begin above the lower edge of the layer, or end below the upper one.
    let [from, to] = [Infinity, -Infinity];
    const add = (x: number, y: number, z: number): void => {
      points.push([x, z]);
      from = Math.min(from, y);
      to = Math.max(to, y);
    };
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const a = i + k;
        const b = i + ((k + 1) % 3);
        const [ya, yb] = [p.getY(a), p.getY(b)];
        if (ya >= low && ya <= high) add(p.getX(a), ya, p.getZ(a));
        for (const y of [low, high]) {
          if (ya < y === yb < y) continue;
          const t = (y - ya) / (yb - ya);
          add(p.getX(a) + (p.getX(b) - p.getX(a)) * t, y, p.getZ(a) + (p.getZ(b) - p.getZ(a)) * t);
        }
      }
    }
    for (const part of high <= (PARTED[key] ?? 0) ? [points.filter((q) => q[0] < 0), points.filter((q) => q[0] >= 0)] : [points]) {
      if (part.length < 3) continue;
      const h = hull(part);
      if (h.length >= 6) out.push({ low: from, high: to, hull: h });
    }
  }
  models.set(key, out);
  return out;
}

const SIZE = new Map(ARCHETYPES.map((a) => [a.key, 0]));
/** How far a model reaches from its middle. Some reach out of the box in the catalogue. */
export function reach(s: Solid): number {
  const { key } = s.arch;
  let r = SIZE.get(key)!;
  if (r === 0) {
    for (const l of layers(key)) for (let k = 0; k < l.hull.length; k += 2) r = Math.max(r, Math.hypot(l.hull[k]!, l.hull[k + 1]!));
    SIZE.set(key, r);
  }
  return r * Math.max(s.sx, s.sz);
}

/** The outline of a layer where the thing stands. */
export function stand(h: Outline, s: Solid): Outline {
  const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)];
  const out: number[] = [];
  for (let k = 0; k < h.length; k += 2) {
    const [u, v] = [h[k]! * s.sx, h[k + 1]! * s.sz];
    out.push(s.x + u * cos + v * sin, s.z - u * sin + v * cos);
  }
  return out;
}

/** The shortest way out of each other for two outlines, 0 when they do not touch. */
export function apart(a: Outline, b: Outline): number {
  let least = Infinity;
  for (const o of [a, b]) {
    for (let k = 0; k < o.length; k += 2) {
      const n = (k + 2) % o.length;
      const [ex, ez] = [o[n]! - o[k]!, o[n + 1]! - o[k + 1]!];
      const l = Math.hypot(ex, ez);
      if (l < 1e-6) continue;
      const [nx, nz] = [ez / l, -ex / l];
      let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < a.length; i += 2) {
        const d = a[i]! * nx + a[i + 1]! * nz;
        a0 = Math.min(a0, d);
        a1 = Math.max(a1, d);
      }
      for (let i = 0; i < b.length; i += 2) {
        const d = b[i]! * nx + b[i + 1]! * nz;
        b0 = Math.min(b0, d);
        b1 = Math.max(b1, d);
      }
      least = Math.min(least, a1 - b0, b1 - a0);
      if (least <= 0) return 0;
    }
  }
  return least;
}

/** How deep two things are inside each other, in metres, at the height where it is worst. */
export function inside(a: Solid, b: Solid): number {
  const r = reach(a) + reach(b);
  if (Math.hypot(a.x - b.x, a.z - b.z) >= r) return 0;
  let worst = 0;
  const [ya, yb] = [a.y ?? 0, b.y ?? 0];
  for (const p of layers(a.arch.key)) {
    const [p0, p1] = [ya + p.low * a.sy, ya + p.high * a.sy];
    let own: Outline | null = null;
    for (const q of layers(b.arch.key)) {
      if (p1 <= yb + q.low * b.sy + SLACK || p0 >= yb + q.high * b.sy - SLACK) continue;
      own ??= stand(p.hull, a);
      worst = Math.max(worst, apart(own, stand(q.hull, b)));
    }
  }
  return worst;
}

export type Kind = 'person' | 'animal' | 'vehicle' | 'building' | 'tree' | 'plant' | 'prop' | 'rail' | 'boat';

const CROWNED: ReadonlySet<ArchKey> = new Set<ArchKey>(['tree', 'pine', 'poplar', 'bigtree', 'appletree']);
/** Low and soft: walking through them is what they are there for. */
const SOFT: ReadonlySet<ArchKey> = new Set<ArchKey>(['bloom', 'flowers', 'wheat', 'corn', 'cabbage', 'sunflower', 'vine', 'pumpkin', 'bush', 'lilies', 'shoal', 'leafpile']);
const WET: ReadonlySet<ArchKey> = new Set<ArchKey>(['boat', 'barge', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'yacht', 'buoy', 'post', 'jetty', 'pontoon', 'gull', 'swan', 'dolphin', 'whale', 'tender', 'mole']);

export function kindOf(a: Archetype): Kind {
  if (WET.has(a.key)) return 'boat';
  if (a.cat === 'people') return 'person';
  if (a.cat === 'animals') return 'animal';
  if (a.cat === 'buildings') return 'building';
  if (a.cat === 'vehicles' || a.key === 'mixer' || a.key === 'crawler') return 'vehicle';
  if (a.cat === 'rail') return 'rail';
  if (CROWNED.has(a.key)) return 'tree';
  if (SOFT.has(a.key)) return 'plant';
  return 'prop';
}

/** So low and small that people step over it and cars drive over it. */
export const trifle = (a: Archetype): boolean => a.h < 0.45 && a.w * a.d < 0.4;

/** What somebody does is written in the plan or, in play, on the object. */
type Being = Solid & { act?: Act; folk?: { act?: Act } };

/** Pairs that belong together, or that nobody would call a mistake. */
export function meant(a: Being, b: Being): boolean {
  const [p, q] = [kindOf(a.arch), kindOf(b.arch)];
  // Whatever grows may grow into its neighbours, and soft things are walked through.
  if (p === 'plant' || q === 'plant' || (p === 'tree' && q === 'tree')) return true;
  const [k, l] = [a.arch.key, b.arch.key];
  const both = (one: (key: ArchKey) => boolean, two: (key: ArchKey) => boolean): boolean => (one(k) && two(l)) || (one(l) && two(k));
  // Rocks and crags are heaps of stone.
  if (both((x) => x === 'crag', (x) => x === 'crag' || x === 'rock') || (k === 'rock' && l === 'rock')) return true;
  // The large sign on the roof of a restaurant. The roof of a petrol station has open sides.
  if ((a.on || b.on) && (p === 'building' || q === 'building')) return true;
  if (both((x) => x === 'fuelroof', (x) => x === 'pump') || (k === 'fuelroof' && (q === 'vehicle' || q === 'person')) || (l === 'fuelroof' && (p === 'vehicle' || p === 'person'))) return true;
  // Somebody who sits on a seat, or stands in the shelter. Whoever walks through a bench does not belong there.
  if (p === 'person' && (((SEATS.has(l) || l === 'beertable') && (a.act ?? a.folk?.act) === Act.Sit) || l === 'busstop' || l === 'tramshelter')) return true;
  if (q === 'person' && (((SEATS.has(k) || k === 'beertable') && (b.act ?? b.folk?.act) === Act.Sit) || k === 'busstop' || k === 'tramshelter')) return true;
  // Somebody up on the scaffold, at work.
  if ((p === 'person' && a.on && l === 'scaffold') || (q === 'person' && b.on && k === 'scaffold')) return true;
  // A platform in the middle of the road carries people and furniture, but nothing drives onto it.
  if ((k === 'tramdeck' && q !== 'vehicle') || (l === 'tramdeck' && p !== 'vehicle')) return true;
  // Stairs stand on their platform, a gantry reaches over the ship it unloads, and the parts of a railing meet.
  if (both((x) => x === 'platform', (x) => x === 'stairs') || both((x) => x === 'gantry', (x) => x === 'freighter') || (k === 'railing' && l === 'railing')) return true;
  // A wall is made of pieces that meet in its towers and gates, and a crane holds its load above the house that it builds.
  const walls = (x: ArchKey): boolean => x === 'townwall' || x === 'walltower' || x === 'roundtower' || x === 'towngate';
  const zoo = (x: ArchKey): boolean => x === 'zoowall' || x === 'zoomural' || x === 'zooservice' || x === 'zoogate';
  if ((walls(k) && walls(l)) || (zoo(k) && zoo(l)) || (k === 'prisonwall' && l === 'prisonwall') || (k === 'zoofence' && l === 'zoofence') || both((x) => x === 'towercrane', (x) => x === 'shellhouse')) return true;
  // The track of a coaster lies on its posts and its cars run on it. Arms and hoses hold on to the rocket.
  if (both((x) => x === 'coaster', (x) => x === 'coasterpost' || x === 'coastercar') || both((x) => x === 'launcharm', (x) => x === 'launchtower' || x === 'rocket') || both((x) => x === 'fuelhose', (x) => x === 'rocket')) return true;
  // Wires hang from their masts, and run together where two lines meet.
  if (both((x) => x === 'tramwire', (x) => x === 'tramwire' || x === 'trammast')) return true;
  // What the water carries: berths, posts and birds.
  if (p === 'boat' && q === 'boat') return true;
  return false;
}

export interface Pair<T extends Solid> {
  a: T;
  b: T;
  deep: number;
}

/** All pairs that stand inside each other by more than SLACK and are not meant to. */
export function pairs<T extends Solid>(list: readonly T[], slack = SLACK, but: (a: T, b: T) => boolean = meant): Pair<T>[] {
  const CELL = 12;
  const cells = new Map<string, number[]>();
  const out: Pair<T>[] = [];
  const seen = new Set<number>();
  list.forEach((s, k) => {
    const r = reach(s);
    for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) {
      for (let j = Math.floor((s.z - r) / CELL); j <= Math.floor((s.z + r) / CELL); j++) {
        const key = `${i} ${j}`;
        const cell = cells.get(key);
        if (!cell) {
          cells.set(key, [k]);
          continue;
        }
        for (const o of cell) {
          const id = o * list.length + k;
          if (seen.has(id)) continue;
          seen.add(id);
          const t = list[o]!;
          if (Math.hypot(s.x - t.x, s.z - t.z) >= r + reach(t) || but(t, s)) continue;
          const deep = inside(t, s);
          if (deep > slack) out.push({ a: t, b: s, deep });
        }
        cell.push(k);
      }
    }
  });
  return out;
}

/** The two kinds of a pair in a fixed order. */
export function label(a: Archetype, b: Archetype, by: (x: Archetype) => string = kindOf): string {
  return [by(a), by(b)].sort().join(' + ');
}
