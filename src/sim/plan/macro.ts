/**
 * The big plan: where the sea is, where people settled, and what connects them.
 *
 * Everything hangs on a bent lattice of sites. Between two neighbours runs a link: a road on
 * land, sometimes with a railway beside it. Four links enclose a face. Rivers live on the
 * other lattice, from the middle of one face to the middle of the next, and cross the link in
 * between exactly once. The coast crosses every link between a site on land and one at sea,
 * also once. So nothing can cross anywhere it was not meant to, and each link can be worked
 * out alone, from its two ends, in any order.
 */
import { hash, hash01 } from '../../core/rng';
import { clamp, smoothstep } from '../../core/math';
import type { Profile } from './profile';
import { along, away, curve, dist, join, lengthOf, tightest, type Pts } from './shape';

/** Metres between two sites, more or less. */
export const M = 960;
/** Distance of the railway from the road it follows. */
export const RAIL_OFF = 78;
/** Roads leave a site in a straight line for this long, railways a little longer. */
const STUB = 88;
const RAIL_STUB = 104;

export type SiteKind = 'sea' | 'core' | 'borough' | 'town' | 'village' | 'hamlet';

export interface Site {
  i: number;
  j: number;
  x: number;
  z: number;
  /** Its own east. Its south is (-uz, ux). */
  ux: number;
  uz: number;
  sea: boolean;
  /** 0 empty, 1 the middle of a big city. */
  pop: number;
  kind: SiteKind;
}

/** Something at a fixed place along a link. */
export interface Slot {
  s: number;
  /** street: a side street may join. rail: the railway crosses. bank: a road along water joins. river, coast: water. */
  what: 'street' | 'rail' | 'bank' | 'river' | 'coast';
}

export interface Link {
  i: number;
  j: number;
  /** False: to the next site east. True: to the next one south. */
  south: boolean;
  a: Site;
  b: Site;
  pts: Pts;
  length: number;
  /** Both ends on land, or one. */
  road: boolean;
  avenue: boolean;
  /** Out in the country not every link needs a road. */
  quiet: boolean;
  rail: boolean;
  /** Is there room for a railway or a street beside it? */
  beside: boolean;
  /** Middle of the river that crosses here, or -1, and its width. */
  river: number;
  width: number;
  /** Does the water flow towards the face with the higher number? */
  forward: boolean;
  /** Where the coast crosses, or -1. */
  coast: number;
  /** A big harbour lies where the coast crosses. */
  port: boolean;
  slots: Slot[];
}

/** A mountain. It fills one face and leaves the links around it alone. */
/** Where a big harbour lies: a place on the coast, along it (u) and out to sea (v). */
export interface Quay {
  id: number;
  x: number;
  z: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
}

export interface Massif {
  x: number;
  z: number;
  r: number;
  h: number;
}

/** Where the railways of a site meet. Arms are counted east, south, west, north, as the site sees them. */
export interface Hub {
  x: number;
  z: number;
  /** The site's own east. */
  ux: number;
  uz: number;
  /** Which arms carry a railway, and how many. */
  arms: readonly boolean[];
  count: number;
  /** Pairs of neighbouring arms that a curve connects. */
  curves: readonly (readonly [number, number])[];
}

/** A railway may end in a place of this size, not in a smaller one. */
const TERMINUS = 0.3;

/** Only places larger than this have trams. */
const TRAMS = 0.7;

/** Legs of the road up a mountain. */
const LEGS = 6;

export interface Climb {
  path: Pts;
  /** The hairpins. */
  turns: [x: number, z: number][];
  /** Where it begins: border of the face (north, east, south, west), and which slot of its link. */
  border: number;
  slot: number;
}

export interface Flow {
  /** Direction of the next face downstream: 0 east, 1 south, 2 west, 3 north, or -1. */
  down: number;
  /** The water ends here in a lake of its own. */
  lake: boolean;
}

const DI = [1, 0, -1, 0] as const;
const DJ = [0, 1, 0, -1] as const;
/** The longest river, in faces. */
const HOPS = 5;
/** How far the lattice is bent, and over what distance, in sites. */
const BEND = 0.62;
const WAVE = 5;

/** Remembers the latest results. */
class Memo<T> {
  private readonly map = new Map<number, T>();

  constructor(private readonly size: number) {}

  get(i: number, j: number, make: () => T): T {
    const k = (i + 1048576) * 2097152 + (j + 1048576);
    let v = this.map.get(k);
    if (v === undefined) {
      v = make();
      if (this.map.size >= this.size) this.map.delete(this.map.keys().next().value!);
      this.map.set(k, v);
    }
    return v;
  }
}

export class Macro {
  private readonly sites = new Memo<Site>(900);
  private readonly spots = new Memo<[number, number]>(1200);
  private readonly links = [new Memo<Link>(300), new Memo<Link>(300)] as const;
  private readonly rails = [new Memo<boolean>(900), new Memo<boolean>(900)] as const;
  private readonly flows = new Memo<Flow>(900);
  private readonly sources = new Memo<number>(900);
  private readonly hubs = new Memo<Hub>(600);
  private readonly massifs = new Memo<Massif | null>(300);
  private readonly climbs = new Memo<Climb | null>(300);
  private readonly boxes = new Memo<[number, number, number, number]>(600);
  /** The whole lattice is turned a little, so that nothing runs exactly east. */
  private readonly cos: number;
  private readonly sin: number;
  /** Which way the sea lies from the birthplace. */
  readonly seaward: number;

  constructor(readonly seed: number) {
    const t = (hash01(seed, 1, 0, 500) - 0.5) * 0.7;
    this.cos = (1 - t * t) / (1 + t * t);
    this.sin = (2 * t) / (1 + t * t);
    this.seaward = hash(seed, 2, 0, 500) % 4;
  }

  /** Smooth random field between -1 and 1. One unit is the size of its features. */
  private noise(x: number, z: number, layer: number): number {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = x - i;
    const v = z - j;
    const s = u * u * (3 - 2 * u);
    const t = v * v * (3 - 2 * v);
    const at = (a: number, b: number): number => hash01(this.seed, i + a, j + b, layer) * 2 - 1;
    const n = at(0, 0) * (1 - s) + at(1, 0) * s;
    return n + (at(0, 1) * (1 - s) + at(1, 1) * s - n) * t;
  }

  private spot(i: number, j: number): [number, number] {
    return this.spots.get(i, j, () => {
      const jx = (hash01(this.seed, i, j, 510) - 0.5) * 0.26;
      const jz = (hash01(this.seed, i, j, 511) - 0.5) * 0.26;
      const bx = BEND * this.noise(i / WAVE, j / WAVE, 512);
      const bz = BEND * this.noise(i / WAVE, j / WAVE, 513);
      const x = i - 0.5 + jx + bx;
      const z = j - 0.5 + jz + bz;
      return [(x * this.cos - z * this.sin) * M, (x * this.sin + z * this.cos) * M];
    });
  }

  /** Below zero there is sea. The lower, the further out. */
  private depth(i: number, j: number): number {
    const v = 0.24 + 0.72 * this.noise(i / 4.7 + 0.37, j / 4.7 + 0.11, 520) + 0.42 * this.noise(i / 1.9 + 0.21, j / 1.9 + 0.53, 521);
    // Coordinates seen from the sea: how far out, and how far along the coast.
    const s = this.seaward;
    const out = s === 0 ? i : s === 1 ? j : s === 2 ? 1 - i : 1 - j;
    const side = s === 0 || s === 2 ? j : i;
    const near = Math.max(Math.abs(i - 0.5), Math.abs(j - 0.5));
    if (near < 1) return 0.5 + 0.1 * v;
    if (out >= 2 && out <= 4 && side >= -1 && side <= 2) return -0.35 - 0.1 * out;
    if (near < 2) return 0.4 + 0.2 * v;
    return v;
  }

  /** Four sites around the birthplace are the city everybody starts in. */
  private settled(i: number, j: number): number {
    if (i >= 0 && i <= 1 && j >= 0 && j <= 1) {
      // The middle of town is not where the hole is born.
      const s = this.seaward;
      const front = s === 0 ? i === 1 : s === 1 ? j === 1 : s === 2 ? i === 0 : j === 0;
      return front ? ((i + j) % 2 === 0 ? 1 : 0.72) : 0.6;
    }
    const v = 0.36 + 0.62 * this.noise(i / 2.7 + 0.4, j / 2.7 + 0.7, 530) + 0.3 * (hash01(this.seed, i, j, 531) - 0.5);
    return clamp(v, 0.04, 1);
  }

  site(i: number, j: number): Site {
    return this.sites.get(i, j, () => {
      const [x, z] = this.spot(i, j);
      const e = this.spot(i + 1, j);
      const w = this.spot(i - 1, j);
      const s = this.spot(i, j + 1);
      const n = this.spot(i, j - 1);
      // East as the neighbours see it, averaged with south turned back by a right angle.
      const dx = e[0] - w[0] + (s[1] - n[1]);
      const dz = e[1] - w[1] - (s[0] - n[0]);
      const d = Math.sqrt(dx * dx + dz * dz);
      const sea = this.depth(i, j) < 0;
      const pop = sea ? 0 : this.settled(i, j);
      const kind: SiteKind = sea ? 'sea' : pop > 0.82 ? 'core' : pop > 0.56 ? 'borough' : pop > 0.4 ? 'town' : pop > 0.2 ? 'village' : 'hamlet';
      return { i, j, x, z, ux: dx / d, uz: dz / d, sea, pop, kind };
    });
  }

  /** Middle of the face south east of site (i, j). */
  centre(i: number, j: number): [number, number] {
    const a = this.spot(i, j);
    const b = this.spot(i + 1, j);
    const c = this.spot(i + 1, j + 1);
    const d = this.spot(i, j + 1);
    return [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4];
  }

  /** How many corners of a face are at sea. */
  wet(i: number, j: number): number {
    let n = 0;
    for (let k = 0; k < 4; k++) if (this.site(i + (k & 1), j + (k >> 1)).sea) n++;
    return n;
  }

  private level(i: number, j: number): number {
    return this.depth(i, j) + this.depth(i + 1, j) + this.depth(i, j + 1) + this.depth(i + 1, j + 1) + 0.3 * hash01(this.seed, i, j, 540);
  }

  /** Every face hands its water to its lowest neighbour. */
  flow(i: number, j: number): Flow {
    return this.flows.get(i, j, () => {
      if (this.wet(i, j) > 0) return { down: -1, lake: false };
      let low = this.level(i, j);
      let down = -1;
      for (let d = 0; d < 4; d++) {
        const v = this.level(i + DI[d]!, j + DJ[d]!);
        if (v < low) {
          low = v;
          down = d;
        }
      }
      const home = i === 0 && j === 0;
      return { down, lake: down < 0 || (!home && hash01(this.seed, i, j, 541) < 0.07) };
    });
  }

  /** Is there a spring in this face whose water reaches a lake or the sea? Then its size. */
  private spring(i: number, j: number): number {
    return this.sources.get(i, j, () => {
      if (hash01(this.seed, i, j, 542) > 0.4 || this.wet(i, j) > 0) return 0;
      let x = i;
      let z = j;
      for (let n = 0; n < HOPS; n++) {
        const f = this.flow(x, z);
        if (f.lake) return n > 0 ? 1 : 0;
        if (f.down < 0) return n > 0 ? 1 : 0;
        x += DI[f.down]!;
        z += DJ[f.down]!;
        if (this.wet(x, z) > 0) return 1;
      }
      return 0;
    });
  }

  /** Springs whose water leaves this face. */
  private upstream(i: number, j: number, hops: number): number {
    const f = this.flow(i, j);
    if (f.lake || f.down < 0) return 0;
    let n = this.spring(i, j);
    if (hops > 1) {
      for (let d = 0; d < 4; d++) {
        const x = i + DI[d]!;
        const z = j + DJ[d]!;
        const g = this.flow(x, z);
        if (!g.lake && g.down === (d + 2) % 4) n += this.upstream(x, z, hops - 1);
      }
    }
    return n;
  }

  /** Railways follow every second row and every third column, and some links between them. */
  private railway(i: number, j: number, south: boolean): boolean {
    const trunk = south ? (((i + (hash(this.seed, 3, 0, 550) % 3)) % 3) + 3) % 3 === 0 : (((j + (hash(this.seed, 4, 0, 550) % 2)) % 2) + 2) % 2 === 0;
    return trunk || hash01(this.seed, i, j, south ? 552 : 551) < 0.16;
  }

  /** Is there a railway beside a link, as far as the land allows it? */
  private laid(i: number, j: number, south: boolean): boolean {
    return this.rails[south ? 1 : 0].get(i, j, () => {
      if (!this.railway(i, j, south)) return false;
      const a = this.site(i, j);
      const b = south ? this.site(i, j + 1) : this.site(i + 1, j);
      return !a.sea && !b.sea && this.roomy(this.railPath({ a, b, south }), this.way(a, b, south));
    });
  }

  /** Would a railway end at this site, in a place too small for that? */
  private pointless(i: number, j: number): boolean {
    if (this.site(i, j).pop >= TERMINUS) return false;
    let n = 0;
    for (const [a, b, south] of [[i, j, false], [i, j, true], [i - 1, j, false], [i, j - 1, true]] as const) if (this.laid(a, b, south)) n++;
    return n === 1;
  }

  /** The middle of the road from one site to the next. */
  private way(a: Site, b: Site, south: boolean): Pts {
    return south ? track(a.x, a.z, -a.uz, a.ux, b.x, b.z, -b.uz, b.ux, STUB, STUB) : track(a.x, a.z, a.ux, a.uz, b.x, b.z, b.ux, b.uz, STUB, STUB);
  }

  /** Only where a railway can keep clear of its road and bend gently. */
  private roomy(path: Pts, road: Pts): boolean {
    let clear = tightest(path) > 95;
    for (let k = 0; k < path.length && clear; k += 2) clear = away(road, path[k]!, path[k + 1]!) > RAIL_OFF * 0.6;
    return clear;
  }

  link(i: number, j: number, south: boolean): Link {
    return this.links[south ? 1 : 0].get(i, j, () => this.build(i, j, south));
  }

  /** The four links that meet at a site: east, south, west, north. */
  private around(i: number, j: number): [Link, Link, Link, Link] {
    return [this.link(i, j, false), this.link(i, j, true), this.link(i - 1, j, false), this.link(i, j - 1, true)];
  }

  /** Is this the middle of a network of trams? Only large places are, and only where a line can go somewhere. */
  trams(i: number, j: number): boolean {
    return this.site(i, j).pop > TRAMS && hash01(this.seed, i, j, 830) < 0.6 && this.around(i, j).filter((l) => l.avenue).length > 1;
  }

  /** Do people here like to ride? Cycle paths run between two places that do. */
  private rides(i: number, j: number): boolean {
    return hash01(this.seed, i, j, 831) < 0.6;
  }

  private railed(l: Link): boolean {
    return l.avenue && (this.trams(l.i, l.j) || this.trams(l.south ? l.i : l.i + 1, l.south ? l.j + 1 : l.j));
  }

  private ridden(l: Link): boolean {
    return l.road && !l.quiet && l.coast < 0 && this.rides(l.i, l.j) && this.rides(l.south ? l.i : l.i + 1, l.south ? l.j + 1 : l.j);
  }

  /** What the road along a link is used for, or null for a narrow one. Everybody who asks gets the same answer. */
  profile(i: number, j: number, south: boolean): Exclude<Profile, 'path'> | null {
    const l = this.link(i, j, south);
    if (this.railed(l)) return 'tram';
    // A path that leads nowhere is no use to anybody.
    const goes = this.ridden(l) && [...this.around(i, j), ...(south ? this.around(i, j + 1) : this.around(i + 1, j))].some((q) => q !== l && (this.ridden(q) || this.railed(q)));
    if (!l.avenue) return goes ? 'road' : null;
    if (goes) return 'cycle';
    return hash01(this.seed, i, j, south ? 833 : 832) < 0.6 ? 'bus' : 'avenue';
  }

  private build(i: number, j: number, south: boolean): Link {
    const a = this.site(i, j);
    const b = south ? this.site(i, j + 1) : this.site(i + 1, j);
    const pts = this.way(a, b, south);
    const length = lengthOf(pts);
    const both = !a.sea && !b.sea;
    const layer = south ? 561 : 560;
    const r01 = (k: number): number => hash01(this.seed, i, j, layer + k * 2);
    let river = -1;
    let width = 0;
    let forward = true;
    if (both) {
      // The faces on both sides: north and south of an east link, west and east of a south link.
      const fi = south ? i - 1 : i;
      const fj = south ? j : j - 1;
      const there = south ? 0 : 1;
      const f = this.flow(fi, fj);
      const g = this.flow(i, j);
      let n = 0;
      if (f.down === there && !f.lake) n = this.upstream(fi, fj, HOPS);
      else if (g.down === there + 2 && !g.lake) {
        n = this.upstream(i, j, HOPS);
        forward = false;
      }
      if (n > 0) {
        river = length * (0.42 + 0.2 * r01(0));
        width = Math.min(30, 11 + 4.5 * n);
      }
    }
    const coast = a.sea === b.sea ? -1 : length * (a.sea ? 0.5 + 0.1 * r01(0) : 0.4 + 0.1 * r01(0));
    const link: Link = {
      i,
      j,
      south,
      a,
      b,
      pts,
      length,
      road: !a.sea || !b.sea,
      quiet: both && Math.max(a.pop, b.pop) < 0.42 && r01(1) < 0.4,
      avenue: Math.min(a.pop, b.pop) > 0.5,
      rail: both && this.laid(i, j, south) && !this.pointless(i, j) && !this.pointless(south ? i : i + 1, south ? j + 1 : j),
      beside: false,
      river,
      width,
      forward,
      coast,
      port: coast >= 0 && this.harboured(a.sea ? b : a, a.sea ? a : b, i, j, layer),
      slots: [],
    };
    if (both) link.beside = this.roomy(this.railPath(link), pts);
    this.cut(link);
    return link;
  }

  /** Big towns by the sea have a harbour, and the first town always does. */
  private harboured(land: Site, sea: Site, i: number, j: number, layer: number): boolean {
    if (land.i >= 0 && land.i <= 1 && land.j >= 0 && land.j <= 1) return land.pop === 1 && [land.i + DI[this.seaward]!, land.j + DJ[this.seaward]!].join() === [sea.i, sea.j].join();
    return land.pop > 0.5 && hash01(this.seed, i, j, layer + 7) < 0.25;
  }

  /** Metres to the closest big harbour, if there is one around. */
  harbour(x: number, z: number): number {
    const q = this.quay(x, z);
    return q ? dist(x, z, q.x, q.z) : Infinity;
  }

  /** The closest big harbour, if there is one around. */
  quay(x: number, z: number): Quay | null {
    const [gi, gj] = this.nearest(x, z);
    let best = Infinity;
    let at: Quay | null = null;
    for (let j = gj - 1; j <= gj + 1; j++) {
      for (let i = gi - 1; i <= gi + 1; i++) {
        for (const south of [false, true]) {
          const l = this.link(i, j, south);
          if (!l.port) continue;
          const [px, pz, dx, dz] = along(l.pts, l.coast);
          const d = dist(x, z, px, pz);
          if (d >= best) continue;
          best = d;
          const f = l.a.sea ? -1 : 1;
          at = { id: ((i + 1048576) * 2097152 + j + 1048576) * 2 + (south ? 1 : 0), x: px, z: pz, ux: -dz, uz: dx, vx: dx * f, vz: dz * f };
        }
      }
    }
    return at;
  }

  /** Metres to the closest place where the coast crosses the way from a site to the next, harbour or not. */
  landing(x: number, z: number): number {
    const [gi, gj] = this.nearest(x, z);
    let best = Infinity;
    for (let j = gj - 1; j <= gj + 1; j++) {
      for (let i = gi - 1; i <= gi + 1; i++) {
        for (const south of [false, true]) {
          const l = this.link(i, j, south);
          if (l.coast < 0) continue;
          const [px, pz] = along(l.pts, l.coast);
          best = Math.min(best, dist(x, z, px, pz));
        }
      }
    }
    return best;
  }

  /** Decides once and for all where other things may meet a link. */
  private cut(l: Link): void {
    const { slots, length } = l;
    const fixed: Slot[] = [];
    // The railway line of site a, or whatever takes its place, always crosses here.
    if (!l.a.sea) fixed.push({ s: RAIL_OFF, what: 'rail' });
    if (l.river >= 0) {
      const bank = l.width / 2 + 17;
      fixed.push({ s: l.river - bank, what: 'bank' }, { s: l.river, what: 'river' }, { s: l.river + bank, what: 'bank' });
    }
    if (l.coast >= 0) fixed.push({ s: l.coast + (l.a.sea ? 40 : -40), what: 'bank' }, { s: l.coast, what: 'coast' });
    const lo = l.a.sea ? l.coast : 0;
    const hi = l.b.sea ? l.coast : length;
    const n = Math.round((hi - lo) / 72);
    for (let k = 1; k < n; k++) {
      const s = lo + ((hi - lo) * k) / n;
      if (fixed.every((f) => Math.abs(f.s - s) > 30)) slots.push({ s, what: 'street' });
    }
    slots.push(...fixed);
    slots.sort((p, q) => p.s - q.s);
  }

  /** Where the two railway lines of a site meet. */
  junction(s: Site): [number, number] {
    return [s.x + (s.ux - s.uz) * RAIL_OFF, s.z + (s.uz + s.ux) * RAIL_OFF];
  }

  /** What the railways do at a site. Asks nobody but the links, so it is known before any face is drawn. */
  hub(i: number, j: number): Hub {
    return this.hubs.get(i, j, () => {
      const s = this.site(i, j);
      const [x, z] = this.junction(s);
      const arms = [this.link(i, j, false).rail, this.link(i, j, true).rail, this.link(i - 1, j, false).rail, this.link(i, j - 1, true).rail];
      const count = arms.filter(Boolean).length;
      const curves: [number, number][] = [];
      if (count === 4) {
        const k = hash(this.seed, i, j, 553) % 4;
        curves.push([k, (k + 1) % 4]);
      } else {
        // Whoever cannot go straight on turns, to both sides if there is a railway on both.
        for (let k = 0; k < 4; k++) if (arms[k] && arms[(k + 1) % 4] && !(arms[(k + 2) % 4] && arms[(k + 3) % 4])) curves.push([k, (k + 1) % 4]);
      }
      return { x, z, ux: s.ux, uz: s.uz, arms, count, curves };
    });
  }

  /** The railway beside a link, from junction to junction. Also a street where no railway runs. */
  railPath(l: Pick<Link, 'a' | 'b' | 'south'>): Pts {
    const { a, b, south } = l;
    const p = this.junction(a);
    const q = this.junction(b);
    return south
      ? track(p[0], p[1], -a.uz, a.ux, q[0], q[1], -b.uz, b.ux, RAIL_STUB, RAIL_STUB)
      : track(p[0], p[1], a.ux, a.uz, q[0], q[1], b.ux, b.uz, RAIL_STUB, RAIL_STUB);
  }

  /** How built up a place is, from 0 to 1. */
  density(x: number, z: number): number {
    const [gi, gj] = this.nearest(x, z);
    let empty = 1;
    for (let j = gj - 1; j <= gj + 1; j++) {
      for (let i = gi - 1; i <= gi + 1; i++) {
        const s = this.site(i, j);
        if (s.pop < 0.12) continue;
        const r = (0.3 + 0.72 * s.pop) * M;
        const t = dist(x, z, s.x, s.z) / r;
        if (t < 1) empty *= 1 - s.pop * (1 - t * t) * (1 - t * t * 0.4);
      }
    }
    return 1 - empty;
  }

  /** Wealth, greenery and the like: a slow field from -1 to 1. */
  mood(x: number, z: number, layer: number): number {
    return this.noise(x / 900, z / 900, 570 + layer);
  }

  /** The mountain in a face, if there is one: far from the sea, from rivers and from big towns. */
  massif(i: number, j: number): Massif | null {
    return this.massifs.get(i, j, () => {
      if (Math.max(Math.abs(i), Math.abs(j)) < 2 || this.wet(i, j) > 0 || this.flow(i, j).lake) return null;
      let high = 0;
      for (let k = 0; k < 4; k++) {
        const a = i + (k & 1);
        const b = j + (k >> 1);
        if (this.site(a, b).pop > 0.45) return null;
        high += this.depth(a, b);
      }
      if (hash01(this.seed, i, j, 580) > 0.25 + 0.6 * smoothstep(0.8, 3, high)) return null;
      const around = [this.link(i, j, false), this.link(i, j, true), this.link(i + 1, j, true), this.link(i, j + 1, false)];
      if (around.some((l) => l.river >= 0)) return null;
      // As far from everything around it as possible.
      const s = this.site(i, j);
      const lines = around.map((l) => l.pts);
      for (const l of around.slice(0, 2)) if (l.beside) lines.push(this.railPath(l));
      const [cx, cz] = this.centre(i, j);
      let best: Massif | null = null;
      for (let a = -1; a <= 3; a++) {
        for (let b = -1; b <= 3; b++) {
          const x = cx + (s.ux * a - s.uz * b) * 28;
          const z = cz + (s.uz * a + s.ux * b) * 28;
          let r = Infinity;
          for (const p of lines) r = Math.min(r, away(p, x, z));
          if (!best || r > best.r) best = { x, z, r, h: 0 };
        }
      }
      best!.r -= 34;
      if (best!.r < 250) return null;
      best!.h = best!.r * (0.25 + 0.04 * hash01(this.seed, i, j, 581));
      return best;
    });
  }

  /**
   * The road up the mountain in a face: from a road around it to the top, in hairpins. It begins
   * where a side street may join, so that it gets a proper junction. A mountain without any road
   * around it stays wild.
   */
  climb(i: number, j: number): Climb | null {
    return this.climbs.get(i, j, () => {
      const m = this.massif(i, j);
      if (!m) return null;
      let foot: { border: number; slot: number; x: number; z: number; dx: number; dz: number; rail: boolean } | null = null;
      let best = Infinity;
      // In the order of the borders of a face.
      [this.link(i, j, false), this.link(i + 1, j, true), this.link(i, j + 1, false), this.link(i, j, true)].forEach((l, border) => {
        // A quiet link has no road at all.
        if (!l.road || l.quiet || l.coast >= 0) return;
        // The railway runs beside its link on the side of the higher number.
        const rail = l.beside && (border === 0 || border === 3);
        l.slots.forEach(({ s, what }, slot) => {
          if (what !== 'street') return;
          const [x, z, dx, dz] = along(l.pts, s);
          // Rather a longer way than a level crossing.
          const d = dist(x, z, m.x, m.z) + (rail ? 700 : 0);
          if (d >= best) return;
          best = d;
          const f = border < 2 ? 1 : -1;
          foot = { border, slot, x, z, dx: -dz * f, dz: dx * f, rail };
        });
      });
      const from = foot as { border: number; slot: number; x: number; z: number; dx: number; dz: number; rail: boolean } | null;
      if (!from) return null;
      const d = dist(from.x, from.z, m.x, m.z);
      const ux = (from.x - m.x) / d;
      const uz = (from.z - m.z) / d;
      const up: Pts = [];
      const turns: Climb['turns'] = [];
      const first = hash01(this.seed, i, j, 582) < 0.5 ? 1 : -1;
      const steps = LEGS * 14;
      for (let k = 0; k <= steps; k++) {
        const leg = k / 14;
        const n = Math.floor(leg + 0.5);
        // From side to side, slowing down at the hairpins.
        const t = (leg + 0.5 - n) * 2 - 1;
        const swing = (n % 2 ? -1 : 1) * first * (1.5 * t - 0.5 * t * t * t);
        const r = m.r * (0.95 - (0.88 * k) / steps);
        const side = swing * 0.62;
        const w = Math.sqrt(1 + side * side);
        up.push(m.x + ((ux - uz * side) / w) * r, m.z + ((uz + ux * side) / w) * r);
        if (k % 14 === 7) turns.push([up[up.length - 2]!, up[up.length - 1]!]);
      }
      const [, , dx, dz] = along(up, 0);
      const way = track(from.x, from.z, from.dx, from.dz, up[0]!, up[1]!, dx, dz, from.rail ? RAIL_OFF + 24 : 20, 4);
      return { path: join(way, up), turns, border: from.border, slot: from.slot };
    });
  }

  /** The rectangle around a face: west, north, east, south. */
  box(i: number, j: number): readonly [number, number, number, number] {
    return this.boxes.get(i, j, () => {
      const out: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const { pts } of [this.link(i, j, false), this.link(i, j, true), this.link(i + 1, j, true), this.link(i, j + 1, false)]) {
        for (let k = 0; k < pts.length; k += 2) {
          out[0] = Math.min(out[0], pts[k]!);
          out[1] = Math.min(out[1], pts[k + 1]!);
          out[2] = Math.max(out[2], pts[k]!);
          out[3] = Math.max(out[3], pts[k + 1]!);
        }
      }
      return out;
    });
  }

  /** Indices of the site closest to a place. */
  nearest(x: number, z: number): [number, number] {
    const u = (x * this.cos + z * this.sin) / M + 0.5;
    const v = (-x * this.sin + z * this.cos) / M + 0.5;
    // Undo the bend: good enough after three rounds, as it is gentle.
    let gu = u;
    let gv = v;
    for (let k = 0; k < 3; k++) {
      const du = BEND * this.noise(gu / WAVE, gv / WAVE, 512);
      const dv = BEND * this.noise(gu / WAVE, gv / WAVE, 513);
      gu = u - du;
      gv = v - dv;
    }
    let bi = Math.round(gu);
    let bj = Math.round(gv);
    let best = Infinity;
    for (let j = bj - 1, j1 = bj + 1; j <= j1; j++) {
      for (let i = Math.round(gu) - 1, i1 = i + 2; i <= i1; i++) {
        const s = this.spot(i, j);
        const d = dist(x, z, s[0], s[1]);
        if (d < best) {
          best = d;
          bi = i;
          bj = j;
        }
      }
    }
    return [bi, bj];
  }

  /** Where a river crosses a link: place and direction of the link there. */
  at(l: Link, s: number): [number, number, number, number] {
    return along(l.pts, s);
  }
}

/** Straight for a while at both ends, a smooth curve in between. */
function track(ax: number, az: number, adx: number, adz: number, bx: number, bz: number, bdx: number, bdz: number, sa: number, sb: number): Pts {
  const px = ax + adx * sa;
  const pz = az + adz * sa;
  const qx = bx - bdx * sb;
  const qz = bz - bdz * sb;
  return join(join([ax, az, px, pz], curve(px, pz, adx, adz, qx, qz, bdx, bdz)), [qx, qz, bx, bz]);
}
