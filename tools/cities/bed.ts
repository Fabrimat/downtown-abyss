/**
 * The bed of the streets: how high each of them is along its middle, and ground that is level from one pavement to the
 * other. A model of the terrain has the slope, and walls beside a street. What differs goes into a bank behind the pavement.
 */
import { dist, lengthOf, type XZ } from './graph.ts';
import type { Net, Split } from '../../src/cities/split.ts';

/** A line on the ground that needs a bed. `a` and `b` are the numbers of its ends: lines that share one meet at one height. */
export interface Way {
  a: number;
  b: number;
  pts: readonly XZ[];
  /** Metres from its middle that are level, on each side, and how many of them are the carriageway, which counts for more. */
  half: number;
  road: number;
  /** Metres up per metre that are usual. */
  most: number;
  /** It never gets steeper than that, whatever was measured. */
  strict?: boolean;
}

/** Metres between two places where the height of a line is told. */
const STEP = 4;
/** Lines longer than this may be as steep as they are on the whole, and up to here. */
const LONG = 30;
const STEEP = 0.4;
/** Close to a junction: this steep, or this part of what the line is allowed, whichever is more. */
const CALM = 0.06;
const PART = 0.6;
/** How much of a difference on the pavement is made good in one step, while the carriageway takes 0.9 of it. */
const PAVEMENT = 0.15;
/** Metres more than the widest line at a junction that count as close. */
const BESIDE = 3;

/** A line with its height at places that are as far from each other as possible, but not further than `STEP`. */
export class Profile {
  readonly way: Way;
  readonly length: number;
  readonly high: Float64Array;
  /** Metres along it from where to where it has walls beside it, and needs no bed. */
  walled: [from: number, to: number][] = [];
  constructor(way: Way) {
    this.way = way;
    this.length = lengthOf(way.pts);
    this.high = new Float64Array(Math.max(1, Math.ceil(this.length / STEP)) + 1);
  }

  /** Metres from one height to the next. */
  get step(): number {
    return this.length / (this.high.length - 1);
  }

  /** The place that is so far along, and the direction there. */
  at(s: number): [x: number, z: number, dx: number, dz: number] {
    const { pts } = this.way;
    let left = Math.min(this.length, Math.max(0, s));
    for (let k = 1; ; k++) {
      const [a, b] = [pts[k - 1]!, pts[k]!];
      const d = dist(a, b);
      if (left > d && k < pts.length - 1) {
        left -= d;
        continue;
      }
      const t = d ? Math.min(1, left / d) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, d ? (b[0] - a[0]) / d : 1, d ? (b[1] - a[1]) / d : 0];
    }
  }

  height(s: number): number {
    const u = Math.min(this.high.length - 1.000001, Math.max(0, s / this.step));
    const k = Math.floor(u);
    return this.high[k]! + (this.high[k + 1]! - this.high[k]!) * (u - k);
  }
}

const middleOf = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!;

/**
 * How high all lines are along their middle. `ground` is what was measured. Everywhere it is the middle of the highest and
 * the lowest that the limits allow, so a wall or a hole beside a street moves it only a little and no step is left.
 */
export function profiles(ways: readonly Way[], ground: (x: number, z: number) => number): Profile[] {
  const all = ways.map((w) => new Profile(w));
  const count = new Map<number, number>();
  const wide = new Map<number, number>();
  for (const { a, b, half } of ways) {
    for (const n of [a, b]) {
      count.set(n, (count.get(n) ?? 0) + 1);
      wide.set(n, Math.max(wide.get(n) ?? 0, half + BESIDE));
    }
  }
  // Every place has a number. The ends of lines that meet share theirs.
  const ends = new Map<number, number>();
  const found: number[][] = [];
  const numbers = all.map((p) => Array.from(p.high, (_, k) => {
    const n = k === 0 ? p.way.a : k === p.high.length - 1 ? p.way.b : null;
    let at = n === null ? undefined : ends.get(n);
    if (at === undefined) {
      at = found.push([]) - 1;
      if (n !== null) ends.set(n, at);
    }
    const [x, z, dx, dz] = p.at(k * p.step);
    // On the carriageway only, where nothing but the street was measured.
    const reach = Math.max(1.5, p.way.road * 0.6);
    for (const u of [-1.5, 0, 1.5]) for (const v of [-1, -0.5, 0, 0.5, 1]) found[at]!.push(ground(x + dx * u - dz * v * reach, z + dz * u + dx * v * reach));
    return at;
  }));
  const raw = Float64Array.from(found, middleOf);
  const links: [from: number, to: number, rise: number][] = [];
  all.forEach((p, n) => {
    const { way, step, length } = p;
    const own = numbers[n]!;
    const whole = Math.abs(raw[own[own.length - 1]!]! - raw[own[0]!]!) / Math.max(1, length);
    const usual = way.strict || length < LONG ? way.most : Math.min(STEEP, Math.max(way.most, whole * 1.1));
    const calm = way.strict ? way.most : Math.max(CALM, usual * PART);
    const near = [way.a, way.b].map((e) => (count.get(e)! > 2 ? Math.min(wide.get(e)!, length / 2) : 0)) as [number, number];
    // What is lost close to the junctions is made up for in between.
    const between = Math.max(1, length - near[0] - near[1]);
    const more = way.strict ? usual : Math.min(STEEP + 0.05, Math.max(usual, (Math.max(whole * 1.1, 0) * length - calm * (near[0] + near[1])) / between));
    for (let k = 1; k < own.length; k++) {
      const s = (k - 0.5) * step;
      links.push([own[k - 1]!, own[k]!, step * (s < near[0] || s > length - near[1] ? calm : more)]);
    }
  });
  const up = Float64Array.from(raw);
  const low = Float64Array.from(raw);
  for (let round = 0, moved = true; moved && round < 2000; round++) {
    moved = false;
    for (let q = 0; q < links.length; q++) {
      const [a, b, rise] = links[round % 2 ? links.length - 1 - q : q]!;
      for (const [m, n] of [[a, b], [b, a]] as const) {
        if (up[n]! > up[m]! + rise + 1e-6) [up[n], moved] = [up[m]! + rise, true];
        if (low[n]! < low[m]! - rise - 1e-6) [low[n], moved] = [low[m]! - rise, true];
      }
    }
  }
  all.forEach((p, n) => numbers[n]!.forEach((q, k) => (p.high[k] = (up[q]! + low[q]!) / 2)));
  return all;
}

/** Nothing in the net gets steeper than `most` from one place to the next: as much higher, or lower, as the closest others allow. */
export function limit(h: Float64Array, wide: number, most: number, side: 1 | -1, split?: Split): Float64Array {
  let moved: boolean;
  const go = (k: number, from: number): void => {
    if ((h[from]! + side * most - h[k]!) * side >= -1e-9) return;
    h[k] = h[from]! + side * most;
    moved = true;
  };
  const all = split ? split.net.wide * split.net.high : h.length;
  const { east, south, links = [] } = split ?? {};
  // Around the walls the way from one place to another is no straight one, so it takes a few turns.
  for (let turn = 0; turn < 40; turn++) {
    moved = false;
    for (let k = 0; k < all; k++) {
      if (k % wide > 0 && !east?.[k - 1]) go(k, k - 1);
      if (k >= wide && !south?.[k - wide]) go(k, k - wide);
    }
    for (let k = all - 1; k >= 0; k--) {
      if (k % wide < wide - 1 && !east?.[k]) go(k, k + 1);
      if (k + wide < all && !south?.[k]) go(k, k + wide);
    }
    for (const [a, b] of links) {
      go(a, b);
      go(b, a);
    }
    if (!split || !moved) break;
  }
  return h;
}

/**
 * Heights for a net of places, between which the ground is flat triangles, split from north west to south east as in the
 * game. `heights` is what was measured, and becomes what is to be built. Where `fixed` says so nothing moves, and where
 * `loose` says so nobody sees the ground, so it only follows what is beside it. Nothing gets
 * steeper than `slope` along each axis. First come the beds, then the ground between them as close to its own height as that
 * allows. Where two beds are too close to each other for what lies between them, both give way.
 * `split` has the walls, and `heights`, `fixed` and `loose` then have a place for each of its heights.
 */
export function lay(net: Net, heights: Float64Array, fixed: Uint8Array, beds: readonly Profile[], slope: number, loose = new Uint8Array(heights.length), rounds = 12, split?: Split): void {
  const { x: x0, z: z0, step, wide, high } = net;
  const wished = Float64Array.from(heights);
  /** Three corners, how much each of them counts, and the height that should be there. */
  const corners: number[] = [];
  const parts: number[] = [];
  const wants: number[] = [];
  const firm: number[] = [];
  const onBed = new Uint8Array(heights.length);
  /** The lowest and the highest that is wished for right around a place. */
  const least = new Float64Array(heights.length).fill(Infinity);
  const greatest = new Float64Array(heights.length).fill(-Infinity);
  for (const p of beds) {
    const across = Math.ceil((p.way.half * 2) / 2.4);
    const n = Math.max(1, Math.ceil(p.length / 2.4));
    for (let k = 0; k <= n; k++) {
      const s = (p.length * k) / n;
      if (p.walled.some(([from, to]) => s > from && s < to)) continue;
      const [x, z, dx, dz] = p.at(s);
      for (let q = 0; q <= across; q++) {
        const o = p.way.half * ((2 * q) / across - 1);
        // What is beyond a wall is no part of the street.
        if (split && Math.abs(o) > p.way.road && split.between([x - dz * p.way.road * Math.sign(o), z + dx * p.way.road * Math.sign(o)], [x - dz * o, z + dx * o])) continue;
        const [u, v] = [(x - dz * o - x0) / step, (z + dx * o - z0) / step];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        if (i < 0 || j < 0 || i >= wide - 1 || j >= high - 1) continue;
        const [fx, fz, a] = [u - i, v - j, j * wide + i];
        const three = split ? split.at(x - dz * o, z + dx * o)! : fx > fz ? [[a, 1 - fx], [a + 1, fx - fz], [a + wide + 1, fz]] as const : [[a, 1 - fz], [a + wide, fz - fx], [a + wide + 1, fx]] as const;
        for (const [c, w] of three) {
          corners.push(c);
          parts.push(w);
          if (w > 0.02) onBed[c] = 1;
          if (w < 0.3) continue;
          least[c] = Math.min(least[c]!, p.height(s));
          greatest[c] = Math.max(greatest[c]!, p.height(s));
        }
        wants.push(p.height(s));
        firm.push(Math.abs(o) <= p.way.road + 0.1 ? 0.9 : PAVEMENT);
      }
    }
  }
  const most = slope * step;
  const bound = (keep: (k: number) => boolean, side: 1 | -1): Float64Array => limit(Float64Array.from(heights, (h, k) => (keep(k) ? h : side * Infinity)), wide, most, side, split);
  const [roof, floor] = ([1, -1] as const).map((side) => bound((k) => fixed[k] === 1, side)) as [Float64Array, Float64Array];
  const within = (k: number, h: number): number => Math.min(roof[k]!, Math.max(floor[k]!, h));
  // Begin as high as the closest bed.
  for (let q = 0; q < wants.length; q++) for (let c = q * 3; c < q * 3 + 3; c++) if (!fixed[corners[c]!] && parts[c]! > 0.3) heights[corners[c]!] = wants[q]!;
  for (let round = 0; round < rounds; round++) {
    for (let turn = 0; turn < 30; turn++) {
      for (let q = 0; q < wants.length; q++) {
        const at = turn % 2 ? wants.length - 1 - q : q;
        let [now, all] = [0, 0];
        for (let c = at * 3; c < at * 3 + 3; c++) {
          now += parts[c]! * heights[corners[c]!]!;
          if (!fixed[corners[c]!]) all += parts[c]! ** 2;
        }
        if (all < 1e-3) continue;
        const f = (firm[at]! * (wants[at]! - now)) / all;
        for (let c = at * 3; c < at * 3 + 3; c++) if (!fixed[corners[c]!]) heights[corners[c]!]! += f * parts[c]!;
      }
    }
    // Beside places that are fixed one of them alone would have to make up for all that is missing, and stick out.
    for (let k = 0; k < heights.length; k++) {
      if (fixed[k] || greatest[k]! < least[k]!) continue;
      const more = 0.3 + (greatest[k]! - least[k]!) / 2;
      heights[k] = Math.min(greatest[k]! + more, Math.max(least[k]! - more, heights[k]!));
    }
    const [up, low] = ([1, -1] as const).map((side) => bound((k) => onBed[k] === 1, side)) as [Float64Array, Float64Array];
    for (let k = 0; k < heights.length; k++) if (onBed[k] && !fixed[k]) heights[k] = within(k, (up[k]! + low[k]!) / 2);
  }
  // What is left lies between what the beds allow.
  const held = (k: number): boolean => onBed[k] === 1 || fixed[k] === 1;
  const [up, low] = ([1, -1] as const).map((side) => bound(held, side)) as [Float64Array, Float64Array];
  const [top, bottom] = ([1, -1] as const).map((side) => limit(Float64Array.from(wished, (h, k) => (loose[k] ? side * Infinity : h)), wide, most, side, split)) as [Float64Array, Float64Array];
  for (let k = 0; k < heights.length; k++) if (!held(k)) heights[k] = Math.min(up[k]!, Math.max(low[k]!, (top[k]! + bottom[k]!) / 2));
}
