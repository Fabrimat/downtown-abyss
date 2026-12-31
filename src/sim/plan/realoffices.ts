/**
 * The offices of the Department in a real city. Nobody looks for a place for them there: `src/cities/offices.ts` says
 * where they are, so the map of the city knows them before any of its blocks is there. The ground they stand on is
 * cleared of whatever else the city has there, and made level.
 */
import { cos, sin } from '../../core/exact';
import { smoothstep } from '../../core/math';
import { ROADS, type Block } from './net';
import { sizeOf, type Office, type Posted, type Posting } from './offices';
import type { Given } from './real';
import { away, inside, locate } from './shape';
import { localOf, outside, siteOf } from './site';

/** Metres around an office that the houses of the city keep free, and to both sides of the way to it. */
const FREE = 1.5;
/** So many metres around it are level as well: heights are only known at the corners of large squares, and none of those under an office may have one on the slope. */
const FLAT = 8;
/** So far from it the ground is again what it is elsewhere. */
export const EASE = 24;
/** Trees keep their crowns out of the way as well. */
const CROWN = 2.8;
/** The ground is measured at so many places along each side. */
const PROBES = [0, 0.25, 0.5, 0.75, 1] as const;

const RAD = Math.PI / 180;

/** What everybody may know about them from the beginning. */
export const postedAt = (all: readonly Posting[]): readonly Posted[] => all.map(({ branch, x, z, turn }) => ({ branch, x, z, dx: cos(turn * RAD), dz: sin(turn * RAD) }));

/** The office that stands in this block, with its way in from the road in front of it. */
export function settle(b: Block, all: readonly Posted[]): Office | null {
  const q = all.find((p) => inside(b.pts, ...siteOf(p, 0, sizeOf(p).deep / 2)));
  if (!q) return null;
  let best: Office | null = null;
  for (const { line, ahead } of b.ring) {
    if (!ROADS[line.kind] || line.foot) continue;
    const verge = away(line.pts, q.x, q.z) - line.half;
    if (best && best.verge <= verge) continue;
    best = { ...q, id: b.id, line, side: ahead ? 1 : -1, s: locate(line.pts, q.x, q.z)[1], verge };
  }
  return best;
}

/** Does the ground of an office, or the way to it, need this place? */
export function wanted(q: Office, x: number, z: number, by = FREE): boolean {
  const { half, deep, way } = sizeOf(q);
  if (outside(q, half, deep, x, z) < by) return true;
  const [a, b] = localOf(q, x, z);
  return b < 0 && b > -q.verge && Math.abs(a) < way / 2 + by;
}

/** What is left of a block once an office stands there. */
export function without(given: Given, q: Office): Given {
  const houses: number[] = [];
  for (let k = 0; k < given.houses.length; k += 7) {
    const [x, z, turn, wide, deep] = given.houses.slice(k, k + 5) as [number, number, number, number, number];
    const [c, s] = [cos(turn * RAD), sin(turn * RAD)];
    // Its corners, the middles of its sides and its own middle: every house is smaller than an office.
    const hit = [-0.5, 0, 0.5].some((u) => [-0.5, 0, 0.5].some((v) => wanted(q, x + c * u * wide + s * v * deep, z - s * u * wide + c * v * deep)));
    if (!hit) houses.push(...given.houses.slice(k, k + 7));
  }
  const keep = (list: readonly number[], step: number, at: number, by?: number): number[] => list.filter((_, k) => {
    const first = k - (k % step) + at;
    return !wanted(q, list[first]!, list[first + 1]!, by);
  });
  return { ...given, houses, trees: keep(given.trees, 2, 0, CROWN), ...(given.things ? { things: keep(given.things, 4, 1) } : {}) };
}

/** Makes the ground of the offices level. */
export class Levels {
  private readonly high = new Map<Posted, number>();

  /** `known`: whether the heights of a place have arrived. */
  constructor(private readonly all: readonly Posted[], private readonly known: (x: number, z: number) => boolean) {}

  /** Height of a place, if `bare` tells it for the ground as it was. */
  at(x: number, z: number, bare: (x: number, z: number) => number): number {
    for (const q of this.all) {
      if (Math.abs(x - q.x) > 90 || Math.abs(z - q.z) > 90) continue;
      const { half, deep } = sizeOf(q);
      const d = outside(q, half, deep, x, z);
      if (d >= EASE) continue;
      const level = this.level(q, bare);
      return d <= FLAT ? level : level + (bare(x, z) - level) * smoothstep(FLAT, EASE, d);
    }
    return bare(x, z);
  }

  /** As much is taken away on one side as is filled up on the other. */
  private level(q: Posted, bare: (x: number, z: number) => number): number {
    const old = this.high.get(q);
    if (old !== undefined) return old;
    const { half, deep } = sizeOf(q);
    let sum = 0;
    for (const u of PROBES) for (const v of PROBES) sum += bare(...siteOf(q, (u * 2 - 1) * half, v * deep));
    const level = sum / (PROBES.length * PROBES.length);
    if (this.known(q.x, q.z)) this.high.set(q, level);
    return level;
  }
}
