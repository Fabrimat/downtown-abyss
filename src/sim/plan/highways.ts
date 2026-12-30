/**
 * Where motorways and expressways run. Like rivers they live on the other lattice, from the middle of one face to the
 * middle of the next, and cross the link in between exactly once. So they pass between the towns and never through the
 * middle of one, and every face can tell on its own what passes through it.
 *
 * Motorways run from west to east, one in every band of rows, and expressways from north to south, closer to the
 * towns. A band is divided into stretches between two faces that everybody can find without knowing the rest, and
 * each stretch is the cheapest way between them that never turns back. Where water leaves no way there is none.
 *
 * The first and the last stretch in a row are cut short at a state road, where ramps lead down to it. What is too
 * short then is not built at all. The ramps need the side of that road where no
 * railway can run, which is the western or the northern one. So in the east a motorway ends before that road. In the
 * west it passes over it, and ends in the next face: its tail.
 */
import { hash01 } from '../../core/rng';
import type { Fast } from './ranks';

/** What has to be known about the land. */
export interface Ground {
  readonly seed: number;
  /** Corners of a face that are at sea. */
  wet(i: number, j: number): number;
  flow(i: number, j: number): { readonly lake: boolean };
  /** May there be a mountain in this face? */
  lofty(i: number, j: number): boolean;
  density(x: number, z: number): number;
  centre(i: number, j: number): [number, number];
  /** Does a state road follow this link? */
  trunk(i: number, j: number, south: boolean): boolean;
}

/** Faces from one band to the next, faces across in which a road may look for its way, and faces from one fixed place to the next. */
const BAND = 7;
const WIDE = 5;
const REACH = 6;
/** The first town keeps its middle face and those around it. A band begins right behind them, so that a road is not too far away. */
const HOME = 1;
const FIRST = HOME + 1;
/** What a face costs more for each row between it and the first town, up to so many of them. */
const FAR = 0.2;
const ROWS = 8;
/** Faces that a road has to pass through to be worth it. */
const LEAST = 5;

/** A road that passes through a face: over which border it comes in, and over which it leaves. North, east, south, west. */
export interface Pass {
  readonly rank: Fast;
  readonly from: number;
  readonly to: number;
  /** It only comes in over `to`, and ends soon after its ramps. */
  readonly tail: boolean;
}

/** What one stretch does in each of its columns: the row where it comes in from the west, and the one where it leaves to the east. Null where it was cut short. */
type Stretch = readonly (readonly [number, number, tail: boolean] | null)[];

export class Highways {
  private readonly ways = new Map<string, Stretch | null>();
  private readonly stretches = new Map<string, Stretch | null>();
  private readonly known = new Map<string, number>();
  private readonly led = new Map<string, boolean>();

  constructor(private readonly land: Ground) {}

  /** All that passes through a face. The motorway first, which lies on top. */
  passes(i: number, j: number): Pass[] {
    const out: Pass[] = [];
    const m = this.pass('motorway', i, j);
    if (m) out.push({ rank: 'motorway', from: m[0], to: m[1], tail: m[2] });
    // An expressway is a motorway on a mirrored map: north and west change places, and east and south.
    const e = this.pass('expressway', j, i);
    if (e) out.push({ rank: 'expressway', from: 3 - e[0], to: 3 - e[1], tail: e[2] });
    return out;
  }

  /** What crosses a link: the same for the faces on both sides. `ends` if it is only there on one of them, `tail` if not even that is left of it. */
  crossing(i: number, j: number, south: boolean): { rank: Fast; ends: boolean; tail: boolean } | null {
    // The faces on both sides, and which of their borders this is.
    const a = south ? this.passes(i - 1, j) : this.passes(i, j - 1);
    const b = this.passes(i, j);
    const [p, q] = south ? [1, 3] : [2, 0];
    for (const rank of ['motorway', 'expressway'] as const) {
      const one = a.find((c) => c.rank === rank && (c.from === p || c.to === p));
      const two = b.find((c) => c.rank === rank && (c.from === q || c.to === q));
      if (one || two) return { rank, ends: !one || !two, tail: (one?.tail === true && one.from === p) || (two?.tail === true && two.from === q) };
    }
    return null;
  }

  /** On a map where the road runs from west to east: the borders over which it comes into a face and leaves it, and whether that is its tail. */
  private pass(rank: Fast, u: number, v: number): [number, number, boolean] | null {
    const band = Math.floor((v - FIRST) / BAND);
    const last = Math.floor(u / REACH);
    for (const n of [last, last - 1]) {
      const run = this.stretch(rank, band, n)?.[u - this.fixed(rank, band, n)[0]];
      if (!run) continue;
      const [a, b, tail] = run;
      if (v < Math.min(a, b) || v > Math.max(a, b) || (tail && v !== b)) continue;
      return [v === a ? 3 : b > a ? 0 : 2, v === b ? 1 : b > a ? 2 : 0, tail];
    }
    return null;
  }

  /** The face where one stretch ends and the next begins. */
  private fixed(rank: Fast, band: number, n: number): [number, number] {
    const low = band * BAND + FIRST;
    let best: [number, number] = [n * REACH, low];
    let least = Infinity;
    for (let a = 0; a < 2; a++) {
      for (let b = 0; b < WIDE; b++) {
        const c = this.cost(rank, n * REACH + a, low + b);
        if (c >= least) continue;
        least = c;
        best = [n * REACH + a, low + b];
      }
    }
    return best;
  }

  /** What is built between one fixed face and the next. */
  private stretch(rank: Fast, band: number, n: number): Stretch | null {
    return this.keep(this.stretches, `${rank} ${band} ${n}`, () => {
      const way = this.way(rank, band, n);
      if (!way) return null;
      // What goes on there has to come to an end of its own somewhere, or this is the end.
      const before = this.leads(rank, band, n - 1, -1);
      const after = this.leads(rank, band, n + 1, 1);
      const [first, last] = [before ? 0 : this.first(rank, band, n, way), after ? way.length - 1 : this.last(rank, band, n, way)];
      if (first >= way.length || last < 0) return null;
      if (!before && !after) {
        let n = 0;
        for (let k = first; k <= last; k++) n += 1 + Math.abs(way[k]![0] - way[k]![1]);
        if (n < LEAST) return null;
      }
      return way.map((c, k) => (k > last || k < first - 1 ? null : !before && k === first - 1 ? [c![0], c![1], true] : c));
    });
  }

  /** Does this stretch, or one behind it in the same direction, come to a state road where it can end? */
  private leads(rank: Fast, band: number, n: number, by: 1 | -1): boolean {
    const key = `${rank} ${band} ${n} ${by}`;
    const old = this.led.get(key);
    if (old !== undefined) return old;
    const way = this.way(rank, band, n);
    const ends = way !== null && (by > 0 ? this.last(rank, band, n, way) >= 0 : this.first(rank, band, n, way) < way.length);
    const leads = way !== null && (ends || this.leads(rank, band, n + by, by));
    if (this.led.size > 400) this.led.clear();
    this.led.set(key, leads);
    return leads;
  }

  /** The first column behind a state road where a stretch can begin, or its length. */
  private first(rank: Fast, band: number, n: number, way: Stretch): number {
    let k = 1;
    while (k < way.length && !this.ends(rank, band, n, k, way[k]![0], k - 1)) k++;
    return k;
  }

  /** The last column before a state road where a stretch can end, or -1. */
  private last(rank: Fast, band: number, n: number, way: Stretch): number {
    let k = way.length - 1;
    while (k >= 0 && !this.ends(rank, band, n, k + 1, way[k]![1], k)) k--;
    return k;
  }

  /** Is there a state road along the western border of column k, and room for ramps in the one that they come to lie in? The road up a mountain would be in their way. */
  private ends(rank: Fast, band: number, n: number, k: number, v: number, ramps: number): boolean {
    const [u0] = this.fixed(rank, band, n);
    return rank === 'motorway' ? this.land.trunk(u0 + k, v, true) && !this.land.lofty(u0 + ramps, v) : this.land.trunk(v, u0 + k, false) && !this.land.lofty(v, u0 + ramps);
  }

  /** The cheapest way from one fixed face to the next. */
  private way(rank: Fast, band: number, n: number): Stretch | null {
    return this.keep(this.ways, `${rank} ${band} ${n}`, () => this.search(rank, band, n));
  }

  private keep(all: Map<string, Stretch | null>, key: string, make: () => Stretch | null): Stretch | null {
    const old = all.get(key);
    if (old !== undefined) return old;
    const made = make();
    if (all.size > 200) all.delete(all.keys().next().value!);
    all.set(key, made);
    return made;
  }

  /** Column by column: what it costs to be in each row at the western border, and which row that came from. */
  private search(rank: Fast, band: number, n: number): Stretch | null {
    const [u0, v0] = this.fixed(rank, band, n);
    const [u1, v1] = this.fixed(rank, band, n + 1);
    const low = band * BAND + FIRST;
    let now = Array.from({ length: WIDE }, (_, k) => (low + k === v0 ? 0 : Infinity));
    const back: number[][] = [];
    for (let u = u0; u < u1; u++) {
      const own = Array.from({ length: WIDE }, (_, k) => this.cost(rank, u, low + k));
      // Beside a motorway there is no room for a second road across the same links.
      const taken = own.map((_, k) => rank === 'expressway' && this.pass('motorway', low + k, u) !== null);
      const next = new Array<number>(WIDE).fill(Infinity);
      const from = new Array<number>(WIDE).fill(-1);
      for (let a = 0; a < WIDE; a++) {
        for (let b = 0; b < WIDE; b++) {
          let c = now[a]! + Math.abs(a - b) * 1.5;
          for (let k = Math.min(a, b); k <= Math.max(a, b); k++) c += a !== b && taken[k] ? Infinity : own[k]!;
          if (c >= next[b]!) continue;
          next[b] = c;
          from[b] = a;
        }
      }
      back.push(from);
      now = next;
    }
    let v = v1 - low;
    if (!(now[v]! < Infinity)) return null;
    const out: [number, number, boolean][] = [];
    for (let k = back.length - 1; k >= 0; k--) {
      const a = back[k]![v]!;
      out.unshift([low + a, low + v, false]);
      v = a;
    }
    return out;
  }

  /** What a face costs. Infinity where there is no way through it. */
  private cost(rank: Fast, u: number, v: number): number {
    const [i, j] = rank === 'motorway' ? [u, v] : [v, u];
    const key = `${rank} ${i} ${j}`;
    const old = this.known.get(key);
    if (old !== undefined) return old;
    const c = this.weigh(rank, i, j);
    if (this.known.size > 4000) this.known.clear();
    this.known.set(key, c);
    return c;
  }

  private weigh(rank: Fast, i: number, j: number): number {
    const { land } = this;
    if (i >= -HOME && i <= HOME && j >= -HOME && j <= HOME) return Infinity;
    if (land.wet(i, j) > 0 || land.flow(i, j).lake) return Infinity;
    const d = land.density(...land.centre(i, j));
    // Nobody builds one through the middle of a large town.
    if (d > 0.8) return Infinity;
    // Where a motorway turns to the north or the south it takes the links that an expressway would cross.
    const m = rank === 'expressway' ? this.pass('motorway', i, j) : null;
    if (m && (m[0] !== 3 || m[1] !== 1)) return Infinity;
    const town = rank === 'motorway' ? d * d * 9 : (d < 0.35 ? 0.35 - d : d - 0.35) * 3;
    return 1 + town + (land.lofty(i, j) ? (m ? 40 : 5) : 0) + FAR * Math.min(Math.abs(rank === 'motorway' ? j : i), ROWS) + 0.4 * hash01(land.seed, i, j, rank === 'motorway' ? 850 : 851);
  }
}
