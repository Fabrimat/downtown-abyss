/**
 * The land under the plan: hills away from the towns, a mountain in some of the empty faces,
 * valleys along rivers and a floor under every water. Roads, quays and bridges near water all
 * lie on level 0, a step above the water, so a bridge is simply a part that does not go down.
 */
import { clamp, smoothstep } from '../../core/math';
import { hash } from '../../core/rng';
import { CH, STEEPEST, Terrain, WATER } from '../terrain';
import { BASIN, REALM, beyond, frameOf, gorge, owner, type Dam } from './dam';
import { LEVEL, bare, collect, hood, lift, type Earth } from './earth';
import { DEEP as PARK_DEEP, HALF as PARK_HALF } from './funfair';
import { DEEP as PAD_DEEP, HALF as PAD_HALF } from './launch';
import { DEEP as ARENA_DEEP, HALF as ARENA_HALF } from './stadium';
import { DEEP as ZOO_DEEP, HALF as ZOO_HALF } from './zoo';
import { TERMINAL, type Quay } from './macro';
import { DEEP as MALL_DEEP, HALF as MALL_HALF } from './mall';
import { wheeled, type Line, type Node } from './net';
import { SIZES, type Odd } from './oddities';
import { sizeOf, type Office } from './offices';
import type { Plan } from './plan';
import { along, inside, slice, type Pts, flank } from './shape';
import { outside, type Site } from './site';
import { WALK } from './streets';

/** Hills begin this far from water, and have their full height this far. */
const BANK = 16;
const VALLEY = 185;
/** Width of a beach, and of the paved strip along a quay. */
const BEACH = 12;
export const QUAY = 11;
/** This far from a river the land is level again, on all corners of a square. */
export const SLOPE = 24;
/** The ground is measured at corners of squares, so water is felt this much further. */
const LATTICE = 10;
/** Length of the pieces of a bridge, more or less. */
const STEP = 5;
const DEEPEST = -9;
/** The city around the birthplace is level up to here, and hilly from there. */
const CALM = 900;
const ROLLING = 1700;
/** Metres from one terrace of a mountain to the next. */
const TERRACE = 15;
/** Chunks to remember. */
const KEEP = 500;

const D = Math.SQRT1_2;
const GRAD_X = [1, D, 0, -D, -1, -D, 0, D] as const;
const GRAD_Z = [0, D, 1, D, 0, -D, -1, -D] as const;

/** A strip that stays on level 0 above the water. */
export interface Deck {
  pts: Pts;
  half: number;
}

/** What shapes the ground in and around one chunk. */
interface Around {
  /** ax, az, bx, bz, half of the width: pieces of rivers, natural shores and quays. */
  rivers: number[];
  shores: number[];
  quays: number[];
  /** Those of the quays where the largest ships lie. */
  wharves: number[];
  /** Outlines of lakes and seas, and those of the lakes alone. */
  wet: Pts[];
  lakes: Pts[];
  decks: Deck[];
  dams: Dam[];
  fairs: Site[];
  pads: Site[];
  malls: Site[];
  offices: Office[];
  arenas: Site[];
  zoos: Site[];
  odds: Odd[];
  /** The dams of motorways. */
  earth: Earth;
}

/** Is this a place where ships land? */
export function docks(area: string): boolean {
  return area === 'harbour' || area === 'industrial' || area === 'downtown';
}

/** Does this place lie on the edge of the quay of a container terminal? */
function berthed(q: Quay, x: number, z: number): boolean {
  const a = ((x - q.x) * q.ux + (z - q.z) * q.uz) * q.large;
  return a > 0 && a < TERMINAL.quay && Math.abs((x - q.x) * q.vx + (z - q.z) * q.vz) < 1;
}

function gap(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l = dx * dx + dz * dz;
  const t = l > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1) : 0;
  const ex = ax + dx * t - x;
  const ez = az + dz * t - z;
  return Math.sqrt(ex * ex + ez * ez);
}

/** What is left of a distance beside level ground that reaches `by` metres. All of it from VALLEY on, for no chunk knows what lies further away. */
const beside = (d: number, by: number): number => Math.max(0, ((d - by) * VALLEY) / (VALLEY - by));

/** Distance to the closest of many pieces, less half of its width. */
function closest(p: readonly number[], x: number, z: number): number {
  let best = VALLEY;
  for (let k = 0; k < p.length; k += 5) best = Math.min(best, gap(p[k]!, p[k + 1]!, p[k + 2]!, p[k + 3]!, x, z) - p[k + 4]!);
  return best;
}

export class Land extends Terrain {
  private readonly near = new Map<number, Around>();
  private last: Around | null = null;
  private lastKey = NaN;

  constructor(readonly plan: Plan) {
    super(plan.seed);
  }

  /** Smooth noise from -1 to 1 with waves about one unit wide. */
  private wave(x: number, z: number, layer: number): number {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = x - i;
    const v = z - j;
    const at = (a: number, b: number): number => {
      const k = hash(this.seed, i + a, j + b, 800 + layer) & 7;
      return GRAD_X[k]! * (u - a) + GRAD_Z[k]! * (v - b);
    };
    const s = u * u * u * (u * (u * 6 - 15) + 10);
    const t = v * v * v * (v * (v * 6 - 15) + 10);
    const n = at(0, 0) + (at(1, 0) - at(0, 0)) * s;
    return (n + (at(0, 1) + (at(1, 1) - at(0, 1)) * s - n) * t) * Math.SQRT2;
  }

  override known(x: number, z: number, size: number): boolean {
    const far = VALLEY + CH;
    return this.plan.ready(x - far, z - far, x + size + far, z + size + far) !== null;
  }

  override forget(): void {
    super.forget();
    this.near.clear();
    this.last = null;
    this.lastKey = NaN;
  }

  /** Everything about water in a chunk. The faces around it are built if they are missing. */
  private around(cx: number, cz: number): Around {
    const key = cx * 67108864 + cz;
    if (key === this.lastKey) return this.last!;
    let a = this.near.get(key);
    if (!a) {
      a = this.gather(cx * CH, cz * CH);
      if (this.near.size >= KEEP) this.near.delete(this.near.keys().next().value!);
      this.near.set(key, a);
    }
    this.lastKey = key;
    this.last = a;
    return a;
  }

  private gather(x: number, z: number): Around {
    const { plan } = this;
    const out: Around = { rivers: [], shores: [], quays: [], wharves: [], wet: [], lakes: [], decks: [], dams: [], fairs: [], pads: [], malls: [], offices: [], arenas: [], zoos: [], odds: [], earth: bare() };
    const nodes = new Set<Node>();
    const x0 = x - VALLEY;
    const z0 = z - VALLEY;
    const x1 = x + CH + VALLEY;
    const z1 = z + CH + VALLEY;
    const seen = new Set<Line>();
    const cut = (l: Line, to: number[]): void => {
      const p = l.pts;
      const h = l.kind === 'river' ? l.half : 0;
      for (let k = 2; k < p.length; k += 2) {
        const ax = p[k - 2]!;
        const az = p[k - 1]!;
        const bx = p[k]!;
        const bz = p[k + 1]!;
        if (Math.max(ax, bx) + h > x0 && Math.min(ax, bx) - h < x1 && Math.max(az, bz) + h > z0 && Math.min(az, bz) - h < z1) to.push(ax, az, bx, bz, h);
      }
    };
    for (const f of plan.around(x0, z0, x1, z1)) {
      for (const l of plan.lines(f)) {
        if (seen.has(l)) continue;
        seen.add(l);
        if (l.kind === 'fast' || l.kind === 'ramp') {
          const p = l.pts;
          let near = false;
          for (let k = 2; k < p.length && !near; k += 2) near = Math.max(p[k - 2]!, p[k]!) > x0 && Math.min(p[k - 2]!, p[k]!) < x1 && Math.max(p[k - 1]!, p[k + 1]!) > z0 && Math.min(p[k - 1]!, p[k + 1]!) < z1;
          if (near) collect(l, out.earth, nodes);
        } else if (l.kind === 'river') {
          cut(l, out.rivers);
        } else if (l.kind === 'shore') {
          const land = plan.areaOf(l.right) === 'water' ? l.left : l.right;
          const quay = docks(plan.areaOf(land));
          cut(l, quay ? out.quays : out.shores);
          if (!quay) continue;
          const [mx, mz] = along(l.pts, l.length / 2);
          const q = plan.macro.quay(mx, mz);
          if (q && berthed(q, mx, mz)) cut(l, out.wharves);
        }
      }
      const { lake } = plan.macro.flow(f.i, f.j);
      for (const b of f.net.blocks) {
        if (b.dam) out.dams.push(b.dam);
        if (b.fair) out.fairs.push(b.fair);
        if (b.pad) out.pads.push(b.pad);
        if (b.mall) out.malls.push(b.mall);
        if (b.office) out.offices.push(b.office);
        if (b.arena) out.arenas.push(b.arena);
        if (b.zoo) out.zoos.push(b.zoo);
        if (b.odd) out.odds.push(b.odd);
        if (f.area.get(b.id) !== 'water') continue;
        out.wet.push(b.pts);
        if (lake) out.lakes.push(b.pts);
      }
    }
    if (out.rivers.length + out.shores.length > 0 || (plan.canals && out.quays.length > 0)) for (const l of seen) if (wheeled(l) || l.kind === 'rail') this.raise(l, out, x, z);
    return out;
  }

  /**
   * Roads and railways stay on level 0 wherever the ground would let them down: over rivers, along
   * the water and out on a jetty. Judged piece by piece, so that all chunks agree.
   */
  private raise(l: Line, a: Around, x0: number, z0: number): void {
    // Most streets are nowhere near.
    let [w, n0, e, s] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < l.pts.length; k += 2) {
      const [x, z] = [l.pts[k]!, l.pts[k + 1]!];
      if (x < w) w = x;
      if (x > e) e = x;
      if (z < n0) n0 = z;
      if (z > s) s = z;
    }
    if (e <= x0 - 20 || w >= x0 + CH + 20 || s <= z0 - 20 || n0 >= z0 + CH + 20) return;
    const half = l.half + (l.kind === 'link' || l.kind === 'street' ? WALK : 0.7);
    const n = Math.max(1, Math.ceil(l.length / STEP));
    let from = -1;
    for (let k = 0; k <= n; k++) {
      let low = false;
      if (k < n) {
        const [x, z] = along(l.pts, ((k + 0.5) * l.length) / n);
        if (x > x0 - 20 && x < x0 + CH + 20 && z > z0 - 20 && z < z0 + CH + 20) {
          low = Math.min(closest(a.rivers, x, z), closest(a.shores, x, z)) < BEACH + half + LATTICE;
          if (this.plan.canals) low ||= closest(a.quays, x, z) < half + LATTICE || a.wet.some((w) => inside(w, x, z));
        }
      }
      if (low && from < 0) from = k;
      if (!low && from >= 0) {
        a.decks.push({ pts: slice(l.pts, (from * l.length) / n, (k * l.length) / n), half });
        from = -1;
      }
    }
  }

  /** The strips above water that touch a chunk or lie close to it. */
  decks(cx: number, cz: number): readonly Deck[] {
    return this.around(cx, cz).decks;
  }

  /** Is this place on a bridge or on a quay? */
  deck(x: number, z: number): boolean {
    const a = this.around(Math.floor(x / CH), Math.floor(z / CH));
    for (const d of a.decks) {
      const p = d.pts;
      for (let k = 2; k < p.length; k += 2) if (gap(p[k - 2]!, p[k - 1]!, p[k]!, p[k + 1]!, x, z) <= d.half) return true;
    }
    return a.quays.length > 0 && closest(a.quays, x, z) < Math.min(QUAY, closest(a.rivers, x, z)) && !a.wet.some((w) => inside(w, x, z));
  }

  /** The dam whose gorge or basin this place lies in, or null. There the ground may be low without any water. */
  dam(x: number, z: number): Dam | null {
    const { dams } = this.around(Math.floor(x / CH), Math.floor(z / CH));
    return dams.length > 0 ? owner(dams, x, z) : null;
  }

  /** All dams that shape the land of a chunk, or of one close to it. */
  damsAt(cx: number, cz: number): readonly Dam[] {
    return this.around(cx, cz).dams;
  }

  /** All amusement parks in or close to a chunk, all launch sites, all stadiums and all zoos. */
  fairsAt(cx: number, cz: number): readonly Site[] {
    return this.around(cx, cz).fairs;
  }

  padsAt(cx: number, cz: number): readonly Site[] {
    return this.around(cx, cz).pads;
  }

  /** And all large shopping centres. */
  mallsAt(cx: number, cz: number): readonly Site[] {
    return this.around(cx, cz).malls;
  }

  /** And all places of the Department. */
  officesAt(cx: number, cz: number): readonly Office[] {
    return this.around(cx, cz).offices;
  }

  arenasAt(cx: number, cz: number): readonly Site[] {
    return this.around(cx, cz).arenas;
  }

  zoosAt(cx: number, cz: number): readonly Site[] {
    return this.around(cx, cz).zoos;
  }

  /** And all odd things that a town is proud of. */
  oddsAt(cx: number, cz: number): readonly Odd[] {
    return this.around(cx, cz).odds;
  }

  /** Metres to the closest shore or quay, at most VALLEY. */
  offshore(x: number, z: number): number {
    const a = this.around(Math.floor(x / CH), Math.floor(z / CH));
    return Math.min(closest(a.shores, x, z), closest(a.quays, x, z));
  }

  /** How still the water is here or right beside: 1 on a lake, half of that on a river, 0 at sea. Still water freezes. */
  override still(x: number, z: number): number {
    const a = this.around(Math.floor(x / CH), Math.floor(z / CH));
    // What has run through a dam does not come to rest so soon.
    for (const q of a.dams) {
      const [u, v] = frameOf(q, x, z);
      if (Math.abs(u) < REALM && v > 0 && v < q.deep) return 0;
      // Between the wall and the old shore it is the lake as well.
      if (v >= q.deep && v < q.deep + BASIN + 20 && gorge(q, u, v) < 0) return 1;
    }
    if (a.lakes.some((w) => inside(w, x, z))) return 1;
    if (a.wet.length > 0 && a.wet.some((w) => inside(w, x, z))) return 0;
    if (a.rivers.length > 0 && closest(a.rivers, x, z) < Math.min(closest(a.shores, x, z), closest(a.quays, x, z))) return 0.5;
    return a.lakes.length > 0 ? 1 : 0;
  }

  /** How much of the hills there is, from 0 to 1. */
  private rolling(x: number, z: number): number {
    const far = Math.sqrt(x * x + z * z);
    if (far <= CALM) return 0;
    const v = smoothstep(CALM, ROLLING, far) * smoothstep(-0.25, 0.3, this.wave(x / 2300, z / 2300, 1));
    return v === 0 ? 0 : v * (1 - 0.7 * this.plan.macro.density(x, z));
  }

  /** Height of the hills, `v` of them. */
  private swell(x: number, z: number, v: number): number {
    return v * (18 + 13 * this.wave(x / 820, z / 820, 2) + 5 * this.wave(x / 215, z / 215, 3));
  }

  /** How high the hills are here if there is no water around. Needs no face of the plan. */
  crest(x: number, z: number): number {
    const v = this.rolling(x, z);
    return v > 0 ? this.swell(x, z, v) : 0;
  }

  /** Height that a mountain adds here. */
  override rise(x: number, z: number): number {
    const { macro } = this.plan;
    const [a, b] = macro.nearest(x, z);
    for (let j = b - 1; j <= b; j++) {
      for (let i = a - 1; i <= a; i++) {
        const m = macro.massif(i, j);
        if (!m) continue;
        const d = Math.sqrt((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z)) / m.r;
        if (d >= 1) continue;
        // Bent, so that it does not look turned on a lathe. Not at its foot, where the roads are.
        const bend = 32 * (1 - d);
        const dx = x + bend * this.wave(x / 240, z / 240, 5) - m.x;
        const dz = z + bend * this.wave(x / 240, z / 240, 6) - m.z;
        const f = flank(Math.sqrt(dx * dx + dz * dz) / m.r);
        const y = m.h * f * (1 + 0.08 * this.wave(x / 190, z / 190, 7));
        // Terraces: gentle steps with steeper faces between them, where the rock comes out.
        const u = y / TERRACE - Math.floor(y / TERRACE);
        return y - 0.62 * smoothstep(6, 22, y) * TERRACE * u * (1 - u) * (1 - 2 * u);
      }
    }
    return 0;
  }

  override height(x: number, z: number): number {
    const a = this.around(Math.floor(x / CH), Math.floor(z / CH));
    let y = this.raised(a, x, z);
    const { mouths } = a.earth;
    for (let k = 0; k < mouths.length; k += 4) {
      const up = hood(mouths, k, x, z);
      // As high above the road as a tunnel needs it, whatever the mountain does there.
      if (up > -Infinity) y = Math.max(y, this.raised(this.around(Math.floor(mouths[k]! / CH), Math.floor(mouths[k + 1]! / CH)), mouths[k]!, mouths[k + 1]!) + up);
    }
    for (const q of a.dams) {
      const [u, v] = frameOf(q, x, z);
      if (Math.abs(u) < REALM && v > 0) y = Math.min(y, gorge(q, u, v));
    }
    return y;
  }

  /** The land with the dams of motorways and their ramps. */
  private raised(a: Around, x: number, z: number): number {
    return this.natural(a, x, z) + (a.earth.fast.length + a.earth.ramps.length > 0 ? lift(a.earth, x, z) : 0);
  }

  /** The land without any gorge, but level where a dam needs it. */
  private natural(a: Around, x: number, z: number): number {
    const river = closest(a.rivers, x, z);
    const shore = closest(a.shores, x, z);
    const quay = closest(a.quays, x, z);
    const d = Math.min(river, shore, quay);
    if (a.wet.length > 0 && a.wet.some((w) => inside(w, x, z))) {
      // Large ships need deep water right beside the quay of a terminal.
      const steep = a.wharves.length > 0 && closest(a.wharves, x, z) <= quay ? 6 : 1.2;
      return Math.max(DEEPEST, WATER - 0.3 * shore, WATER - 0.6 - steep * quay);
    }
    // Hills keep away from a dam just as they do from water, and from places that need level ground.
    let level = VALLEY;
    for (const q of a.dams) level = Math.min(level, beyond(q, ...frameOf(q, x, z)));
    for (const q of a.fairs) level = Math.min(level, outside(q, PARK_HALF, PARK_DEEP, x, z));
    for (const q of a.pads) level = Math.min(level, outside(q, PAD_HALF, PAD_DEEP, x, z));
    for (const q of a.malls) level = Math.min(level, outside(q, MALL_HALF, MALL_DEEP, x, z));
    for (const q of a.offices) level = Math.min(level, outside(q, sizeOf(q).half, sizeOf(q).deep, x, z));
    for (const q of a.arenas) level = Math.min(level, outside(q, ARENA_HALF, ARENA_DEEP, x, z));
    for (const q of a.zoos) level = Math.min(level, outside(q, ZOO_HALF, ZOO_DEEP, x, z));
    for (const q of a.odds) level = Math.min(level, outside(q, SIZES[q.kind].half, SIZES[q.kind].deep, x, z));
    // Where a motorway passes over something the land is level, and all its bridges lie equally high.
    const { over } = a.earth;
    for (let k = 0; k < over.length; k += 5) level = Math.min(level, beside(gap(over[k]!, over[k + 1]!, over[k]!, over[k + 1]!, x, z), Math.max(LEVEL, over[k + 4]! + 4)));
    const { flat } = a.earth;
    for (let k = 0; k < flat.length; k += 5) level = Math.min(level, beside(gap(flat[k]!, flat[k + 1]!, flat[k + 2]!, flat[k + 3]!, x, z), flat[k + 4]!));
    const off = Math.min(d, level + BANK);
    let y = 0;
    if (off > BANK) {
      const fade = smoothstep(BANK, VALLEY, off);
      const roll = this.rolling(x, z);
      const rise = this.rise(x, z);
      // The hills end where a mountain begins, or its flanks would be too steep.
      if (roll > 0) y += this.swell(x, z, roll * (1 - 0.85 * smoothstep(0, 30, rise)));
      y = (y + rise) * fade;
    }
    const soft = Math.min(river, shore);
    if (soft < 0) y = Math.max(DEEPEST, WATER + 0.4 * soft);
    else if (soft < BEACH) y = WATER * (1 - soft / BEACH) * smoothstep(0, 9, level);
    return y;
  }

  override surface(x: number, z: number): number {
    const y = this.ground(x, z);
    if (y >= 0) return y;
    return this.deck(x, z) ? 0 : Math.max(y, this.tide(x, z));
  }

  override slope(x: number, z: number): void {
    super.slope(x, z);
    if (this.gx === 0 && this.gz === 0) return;
    if (this.ground(x, z) < 0 && this.deck(x, z)) this.gx = this.gz = 0;
    // The edge of a quay is a wall, not a slope.
    this.gx = clamp(this.gx, -STEEPEST, STEEPEST);
    this.gz = clamp(this.gz, -STEEPEST, STEEPEST);
  }
}
