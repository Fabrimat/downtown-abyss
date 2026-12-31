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
import { officeLand, zoneAt, type Zone } from './zones';
import { hash, hash01, Rng } from '../../core/rng';
import { clamp, smoothstep } from '../../core/math';
import { FERRY, Ferries, LANDING, type Berth, type Jetty, type Pier, type Route } from './ferries';
import { Highways } from './highways';
import type { Profile } from './profile';
import type { Fast } from './ranks';
import { along, away, curve, dist, join, lengthOf, tightest, type Pts } from './shape';

/** Metres between two sites, more or less. */
export const M = 960;
/** Along a road that a motorway crosses: metres from there to its ramps, and to the first side street. */
export const RAMP_AT = 54;
const CLEAR = 84;
/** Distance of the railway from the road it follows. */
export const RAIL_OFF = 78;
/** Roads leave a site in a straight line for this long, railways a little longer. */
const STUB = 88;
const RAIL_STUB = 104;

const SLANT = Math.sqrt(0.5);
const COMPASS = [[1, 0], [SLANT, SLANT], [0, 1], [-SLANT, SLANT], [-1, 0], [-SLANT, -SLANT], [0, -1], [SLANT, -SLANT]] as const;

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
  /** street: a side street may join. rail: the railway crosses. bank: a road along water joins. river, coast: water. gate: the road along the land side of a terminal. */
  what: 'street' | 'rail' | 'bank' | 'river' | 'coast' | 'gate' | 'fast' | 'ramp';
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
  /** Part of a state road, which goes on from town to town. In a large town it is an avenue all the same. */
  state: boolean;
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
  /** With a container terminal, and a siding that leads there from site a. */
  large: boolean;
  /** On which side along the quay of the harbour the containers are: 1 or -1. The ferry is on the other. */
  hand: 1 | -1;
  slots: Slot[];
  /** The motorway or the expressway that crosses it. `ends`: it only comes from one side, and stops before it gets here. `joined`: there are ramps. */
  fast?: { rank: Fast; s: number; ends: boolean; joined: boolean };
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
  /** On which side along it a container terminal lies: 1 or -1, or 0 without one. */
  large: -1 | 0 | 1;
  /** On which side the containers are in any case. */
  hand: 1 | -1;
  /** The pier of the ferry, on the other side of a harbour or alone on a landing. */
  jetty: Jetty;
}

/**
 * The ground of a container terminal: length of its quay, metres from there to the road along its land side, and to
 * the middle of its siding, and where along the quay the railway turns into it.
 */
export const TERMINAL = { quay: 400, deep: 248, siding: 166, rail: RAIL_OFF } as const;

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
  /** The arm that only leads to the goods yard of a terminal, or -1. */
  yard: number;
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
/** Below this density there is no town: no roads along a river, but perhaps a way for cycles. */
export const RURAL = 0.16;
/** Above these densities a place is downtown, and an old town where the mood is right, see `classify` in face.ts. */
export const DOWNTOWN = 0.76;
export const OLDTOWN = 0.44;
export const QUAINT = -0.1;
/** Metres between two looks along a road at what lies around it. */
const LOOK = 40;
/** The longest river, in faces. */
const HOPS = 5;
/** How far the lattice is bent, and over what distance, in sites. */
const BEND = 0.62;
const WAVE = 5;

/** Railways with no more links than this are lonely, and look for a way of so many links to a larger one. */
const PIECE = 60;
const DETOUR = 7;

/** Railways that hang together, and the links that connect them with the network, once somebody asked: null if nothing leads there. */
interface Piece {
  readonly large: boolean;
  readonly sites: readonly [number, number][];
  links?: ReadonlySet<number> | null;
}

const NETWORK: Piece = { large: true, sites: [], links: new Set() };

/** A site as a number, and a link, which is known by its site in the north or the west. */
const key = (i: number, j: number): number => (i + 1048576) * 2097152 + (j + 1048576);
const name = (i: number, j: number, south: boolean): number => key(i, j) * 2 + (south ? 1 : 0);
/** The link that leaves a site to one of the four sides. */
const edge = (i: number, j: number, d: number): [i: number, j: number, south: boolean] => (d === 0 ? [i, j, false] : d === 1 ? [i, j, true] : d === 2 ? [i - 1, j, false] : [i, j - 1, true]);

/** Remembers the latest results. */
class Memo<T> {
  private readonly map = new Map<number, T>();

  constructor(private readonly size: number) {}

  get(i: number, j: number): T | undefined;
  get(i: number, j: number, make: () => T): T;
  get(i: number, j: number, make?: () => T): T | undefined {
    const v = this.map.get(key(i, j));
    return v === undefined && make ? this.put(i, j, make()) : v;
  }

  put(i: number, j: number, v: T): T {
    if (this.map.size >= this.size) this.map.delete(this.map.keys().next().value!);
    this.map.set(key(i, j), v);
    return v;
  }
}

/** Where a motorway crosses this link: as close to its middle as the water and the railway allow. */
function overpass({ length, river, width }: Link): number {
  for (let d = 0; d < 0.3; d += 0.02) {
    for (const t of [0.5 + d, 0.5 - d]) {
      const s = length * t;
      if (s > RAIL_OFF + CLEAR + 30 && s < length - CLEAR - 30 && (river < 0 || Math.abs(s - river) > width / 2 + CLEAR + 34)) return s;
    }
  }
  return river > length / 2 ? length * 0.27 : length * 0.75;
}

export class Macro {
  private readonly sites = new Memo<Site>(900);
  private readonly spots = new Memo<[number, number]>(1200);
  private readonly links = [new Memo<Link>(300), new Memo<Link>(300)] as const;
  private readonly rails = [new Memo<boolean>(1500), new Memo<boolean>(1500)] as const;
  private readonly ships = [new Memo<boolean>(900), new Memo<boolean>(900)] as const;
  private readonly ferries = new Ferries(this);
  private readonly pieces =new Memo<Piece | null>(1500);
  readonly highways: Highways = new Highways(this);
  private readonly flows = new Memo<Flow>(900);
  private readonly sources = new Memo<number>(900);
  private readonly hubs = new Memo<Hub>(600);
  private readonly massifs = new Memo<Massif | null>(300);
  private readonly climbs = new Memo<Climb | null>(300);
  // More than the widest view of the map asks for, every frame: with fewer each listing builds all of them again.
  private readonly boxes = new Memo<[number, number, number, number]>(6000);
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

  anchor(i: number, j: number): Zone {
    return [(i * this.cos - j * this.sin) * M, (i * this.sin + j * this.cos) * M];
  }

  zone(x: number, z: number): Zone {
    return zoneAt((x * this.cos + z * this.sin) / M, (z * this.cos - x * this.sin) / M);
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
    return v < 0 && officeLand(i, j) ? 0.4 : v;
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
    return clamp(v, officeLand(i, j) ? 0.65 : 0.04, 1);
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

  /** State roads follow every third row and every third column, whatever lies there. So each of them goes on until the sea. */
  trunk(i: number, j: number, south: boolean): boolean {
    const n = south ? i + (hash(this.seed, 6, 0, 835) % 3) : j + (hash(this.seed, 7, 0, 835) % 3);
    return n % 3 === 0;
  }

  /** Railways follow every second row and every third column, and some links between them. */
  private railway(i: number, j: number, south: boolean): boolean {
    const trunk = south ? (((i + (hash(this.seed, 3, 0, 550) % 3)) % 3) + 3) % 3 === 0 : (((j + (hash(this.seed, 4, 0, 550) % 2)) % 2) + 2) % 2 === 0;
    return trunk || hash01(this.seed, i, j, south ? 552 : 551) < 0.16;
  }

  /** Does the land allow a railway beside a link? */
  private free(i: number, j: number, south: boolean): boolean {
    return this.rails[south ? 1 : 0].get(i, j, () => {
      const a = this.site(i, j);
      const b = south ? this.site(i, j + 1) : this.site(i + 1, j);
      return !a.sea && !b.sea && this.roomy(this.railPath({ a, b, south }), this.way(a, b, south));
    });
  }

  /** Is there a railway beside a link, as far as the land allows it? */
  private laid(i: number, j: number, south: boolean): boolean {
    return this.railway(i, j, south) && this.free(i, j, south);
  }

  /** And if it does not end in the middle of nowhere? */
  private kept(i: number, j: number, south: boolean): boolean {
    return this.laid(i, j, south) && !this.pointless(i, j) && !this.pointless(south ? i : i + 1, south ? j + 1 : j);
  }

  /**
   * The railways that hang together with those of a site. Sea and hills leave short pieces alone, and such a
   * piece is small enough to look at as a whole: whoever asks, from any of its sites, gets the same one. It is
   * connected with the network by the shortest way that the land allows, or not built at all.
   */
  private piece(i: number, j: number): Piece | null {
    const known = this.pieces.get(i, j);
    if (known !== undefined) return known;
    const sites: [number, number][] = [[i, j]];
    const seen = new Set([key(i, j)]);
    let ways = 0;
    for (let k = 0; k < sites.length && ways <= PIECE * 2; k++) {
      const [x, z] = sites[k]!;
      for (let d = 0; d < 4; d++) {
        if (!this.kept(...edge(x, z, d))) continue;
        ways++;
        const a = x + DI[d]!;
        const b = z + DJ[d]!;
        if (seen.has(key(a, b))) continue;
        seen.add(key(a, b));
        sites.push([a, b]);
      }
    }
    if (ways === 0) return this.pieces.put(i, j, null);
    // Each link was counted from both of its ends.
    if (ways > PIECE * 2) {
      for (const [x, z] of sites) this.pieces.put(x, z, NETWORK);
      return NETWORK;
    }
    const piece: Piece = { large: false, sites };
    for (const [x, z] of sites) this.pieces.put(x, z, piece);
    return piece;
  }

  /** What connects a piece with the network. */
  private tie(piece: Piece): ReadonlySet<number> | null {
    if (piece.links === undefined) piece.links = this.join(piece.sites);
    return piece.links;
  }

  /** The shortest way from a lonely piece to the network, link by link. Null if there is none. */
  private join(sites: readonly [number, number][]): Set<number> | null {
    // In the same order from wherever somebody asks.
    let last = [...sites].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
    const from = new Map<number, [number, number, number] | null>();
    for (const [x, z] of last) from.set(key(x, z), null);
    for (let step = 0; step < DETOUR && last.length > 0; step++) {
      const next: [number, number][] = [];
      for (const [x, z] of last) {
        for (let d = 0; d < 4; d++) {
          const a = x + DI[d]!;
          const b = z + DJ[d]!;
          if (from.has(key(a, b)) || !this.free(...edge(x, z, d))) continue;
          from.set(key(a, b), [x, z, d]);
          if (!this.piece(a, b)?.large) {
            next.push([a, b]);
            continue;
          }
          const links = new Set<number>();
          for (let at = from.get(key(a, b)); at; at = from.get(key(at[0], at[1]))) links.add(name(...edge(at[0], at[1], at[2])));
          return links;
        }
      }
      last = next;
    }
    return null;
  }

  /** Is there a railway beside a link, now that all of them belong to one network? */
  private connected(i: number, j: number, south: boolean): boolean {
    if (this.kept(i, j, south)) return this.tie(this.piece(i, j)!) !== null;
    if (!this.free(i, j, south)) return false;
    // Or a lonely piece somewhere around needs it.
    const me = name(i, j, south);
    for (let b = -DETOUR; b <= DETOUR; b++) {
      for (let a = -DETOUR; a <= DETOUR; a++) {
        if (Math.abs(a) + Math.abs(b) > DETOUR) continue;
        const piece = this.piece(i + a, j + b);
        if (piece && this.tie(piece)?.has(me)) return true;
      }
    }
    return false;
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
    if (tightest(path) <= 95) return false;
    // Whoever is far away cannot be close a few steps further on, so most points need no look.
    let spare = 0;
    for (let k = 0; k < path.length; k += 2) {
      if (k > 0) spare -= dist(path[k - 2]!, path[k - 1]!, path[k]!, path[k + 1]!);
      if (spare > 0.01) continue;
      spare = away(road, path[k]!, path[k + 1]!) - RAIL_OFF * 0.6;
      if (spare <= 0) return false;
    }
    return true;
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

  /**
   * Does the tram have to share the lane on the road between two places? In an old town there is no room for tracks of its own.
   * Never where a line ends: there trams change over from one track to the other. In a centre with its short blocks and many
   * cars that turn off, everybody would wait behind everybody.
   */
  private shares(l: Link): boolean {
    const { i, j, south, pts } = l;
    for (const [a, b] of [[i, j], south ? [i, j + 1] : [i + 1, j]] as const) if (!this.around(a, b).some((q) => q !== l && this.railed(q))) return false;
    let old = 0;
    let dense = 0;
    let all = 0;
    for (let s = 0; s <= l.length; s += LOOK) {
      const [x, z] = along(pts, s);
      const d = this.density(x, z);
      all++;
      if (d > DOWNTOWN) dense++;
      else if (d > OLDTOWN && this.mood(x, z, 0) > QUAINT) old++;
    }
    return old + dense >= all * 0.8 && old > dense;
  }

  /** What the road along a link is used for. Everybody who asks gets the same answer. */
  profile(i: number, j: number, south: boolean): Exclude<Profile, 'path'> {
    const l = this.link(i, j, south);
    if (this.railed(l)) return this.shares(l) ? 'setts' : 'tram';
    // A path that leads nowhere is no use to anybody.
    const goes = this.ridden(l) && [...this.around(i, j), ...(south ? this.around(i, j + 1) : this.around(i + 1, j))].some((q) => q !== l && (this.ridden(q) || this.railed(q)));
    // Between two such places a state road leaves its room to the cycles.
    if (!l.avenue) return goes ? 'road' : l.state ? 'state' : 'provincial';
    if (goes) return 'cycle';
    return hash01(this.seed, i, j, south ? 833 : 832) < 0.6 ? 'bus' : 'avenue';
  }

  /** Between two small places there may be no road at all, if both of them can do without it. */
  private bare(i: number, j: number, south: boolean): boolean {
    if (this.trunk(i, j, south)) return false;
    const a = this.site(i, j);
    const b = south ? this.site(i, j + 1) : this.site(i + 1, j);
    return !a.sea && !b.sea && Math.max(a.pop, b.pop) < 0.42 && hash01(this.seed, i, j, south ? 563 : 562) < 0.4;
  }

  /** Roads that lead away from a place whatever happens. With one alone it would end in nothing. */
  private open(i: number, j: number): number {
    let n = 0;
    for (let d = 0; d < 4; d++) if (!this.bare(...edge(i, j, d))) n++;
    return n;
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
    const large = this.shipping(i, j, south);
    // A terminal needs land behind it.
    const coast = a.sea === b.sea ? -1 : length * (large ? 0.52 + 0.04 * r01(0) : a.sea ? 0.5 + 0.1 * r01(0) : 0.4 + 0.1 * r01(0));
    const state = this.trunk(i, j, south);
    const link: Link = {
      i,
      j,
      south,
      a,
      b,
      pts,
      length,
      road: !a.sea || !b.sea,
      state,
      quiet: this.bare(i, j, south) && [a, b].every((s) => this.open(s.i, s.j) > 1),
      avenue: Math.min(a.pop, b.pop) > 0.5,
      rail: both && this.connected(i, j, south),
      beside: false,
      river,
      width,
      forward,
      coast,
      port: this.seaport(i, j, south),
      large,
      hand: large ? (south ? -1 : 1) : new Rng(hash(this.seed, name(i, j, south) % 4294967296, Math.floor(name(i, j, south) / 4294967296), 960)).chance(0.5) ? 1 : -1,
      slots: [],
    };
    if (both) link.beside = this.roomy(this.railPath(link), pts);
    this.cut(link);
    return link;
  }

  /** The links around a face: north, east, south, west. */
  private sides(i: number, j: number): [Link, Link, Link, Link] {
    return [this.link(i, j, false), this.link(i + 1, j, true), this.link(i, j + 1, false), this.link(i, j, true)];
  }

  /** The borders (north, east, south, west) over which a river comes into a face and leaves it, if one passes through in the country. */
  private passes(i: number, j: number): readonly [number, number] | null {
    if (this.wet(i, j) > 0 || this.flow(i, j).lake) return null;
    const all = this.sides(i, j);
    let from = -1;
    let to = -1;
    all.forEach((l, k) => {
      if (l.river < 0) return;
      if (k === 1 || k === 2 ? l.forward : !l.forward) to = k;
      // The widest one is the river, the others join it.
      else if (from < 0 || l.width > all[from]!.width) from = k;
    });
    if (from < 0 || to < 0) return null;
    // The railways along the northern and the western border lie in this face, and would cross the way.
    if ([from, to].some((k) => (k === 0 || k === 3) && all[k]!.rail)) return null;
    const [x, z] = this.centre(i, j);
    return this.density(x, z) < RURAL ? [from, to] : null;
  }

  /** Can one go on where a route leaves a face over border k: on a road, or on a route that itself comes to one? */
  private leads(i: number, j: number, k: number): boolean {
    const l = this.sides(i, j)[k]!;
    if (l.road && !l.quiet) return true;
    // Border k faces the neighbour in direction k - 1: north, east, south, west.
    const a = i + DI[(k + 3) % 4]!;
    const b = j + DJ[(k + 3) % 4]!;
    const p = this.passes(a, b);
    const back = (k + 2) % 4;
    return p !== null && p.includes(back) && this.leads(a, b, p[0] === back ? p[1] : p[0]);
  }

  /** Does a way for cycles follow the river through this face? Only where one can go on at both of its ends. */
  route(i: number, j: number): boolean {
    const p = this.passes(i, j);
    return p !== null && p.every((k) => this.leads(i, j, k));
  }

  /** The bank on which those ways are, looking downstream: 1 is the right one. It is the same everywhere, so that one begins where another ends. */
  get bank(): 1 | -1 {
    return hash01(this.seed, 5, 0, 834) < 0.5 ? 1 : -1;
  }

  /** Is there a big harbour at this link? */
  seaport(i: number, j: number, south: boolean): boolean {
    const a = this.site(i, j);
    const b = south ? this.site(i, j + 1) : this.site(i + 1, j);
    if (a.sea === b.sea) return false;
    return this.harboured(a.sea ? b : a, a.sea ? a : b, i, j, south ? 561 : 560) || this.shipping(i, j, south);
  }

  /** Does no river end in this face? */
  calm(i: number, j: number): boolean {
    const f = this.flow(i, j);
    if (f.lake || (f.down >= 0 && this.upstream(i, j, HOPS) > 0)) return false;
    for (let d = 0; d < 4; d++) {
      const g = this.flow(i + DI[d]!, j + DJ[d]!);
      if (!g.lake && g.down === (d + 2) % 4 && this.upstream(i + DI[d]!, j + DJ[d]!, HOPS) > 0) return false;
    }
    return true;
  }

  /** The ferry pier at a link, in a harbour or alone. */
  pier(l: Link): Pier | null {
    return l.coast < 0 ? null : this.ferries.pier(l.i, l.j, l.south);
  }

  /** Prepares `pier` for a link, in small steps. */
  foresee(l: Link): Generator<undefined> {
    return this.ferries.foresee(l.i, l.j, l.south);
  }

  /** Where ferries land around a place. */
  berths(x: number, z: number): Berth[] {
    return this.ferries.berths(...this.nearest(x, z), 2);
  }

  /** The ways of ferries that may pass around a place, with their berths at both ends. */
  routes(x: number, z: number): Route[] {
    return this.ferries.routes(...this.nearest(x, z));
  }

  /** Big towns by the sea have a harbour, and the first town always does. */
  private harboured(land: Site, sea: Site, i: number, j: number, layer: number): boolean {
    if (land.i >= 0 && land.i <= 1 && land.j >= 0 && land.j <= 1) return land.pop === 1 && [land.i + DI[this.seaward]!, land.j + DJ[this.seaward]!].join() === [sea.i, sea.j].join();
    return land.pop > 0.5 && hash01(this.seed, i, j, layer + 7) < 0.25;
  }

  /**
   * Is there a container terminal where the coast crosses this link? It lies on the side of the link where railways
   * run, and its siding begins at the junction of the site, so there have to be railways that meet or pass there.
   * The harbour of the first town stays as everybody knows it.
   */
  private shipping(i: number, j: number, south: boolean): boolean {
    return this.ships[south ? 1 : 0].get(i, j, () => this.deepwater(i, j, south));
  }

  private deepwater(i: number, j: number, south: boolean): boolean {
    const land = this.site(i, j);
    const at = (a: number, b: number): boolean => this.site(a, b).sea;
    if (land.sea || land.pop < 0.12 || !at(south ? i : i + 1, south ? j + 1 : j) || (i >= 0 && i <= 1 && j >= 0 && j <= 1)) return false;
    // One for each town, because both would need the same ground, and none on a tip of land or where a river comes to the sea.
    if ((south && at(i + 1, j)) || this.wet(i, j) > 2 || !this.calm(i, j)) return false;
    if (lengthOf(this.way(land, south ? this.site(i, j + 1) : this.site(i + 1, j), south)) * 0.52 < TERMINAL.deep + 220) return false;
    let n = 0;
    for (let d = 0; d < 4; d++) if (d !== (south ? 1 : 0) && this.connected(...edge(i, j, d))) n++;
    return n > 1;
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
          const [px, pz] = along(l.pts, l.coast);
          const d = dist(x, z, px, pz);
          if (d >= best) continue;
          best = d;
          at = this.front(l, l.hand, FERRY);
        }
      }
    }
    return at;
  }

  /** The closest landing of a ferry outside of the harbours, if there is one around, seen like a quay. */
  jetty(x: number, z: number): Quay | null {
    const [gi, gj] = this.nearest(x, z);
    let best = Infinity;
    let at: Quay | null = null;
    for (let j = gj - 1; j <= gj + 1; j++) {
      for (let i = gi - 1; i <= gi + 1; i++) {
        for (const south of [false, true]) {
          const p = this.ferries.pier(i, j, south);
          if (p?.jetty !== LANDING) continue;
          const [px, pz] = along(p.link.pts, p.link.coast);
          const d = dist(x, z, px, pz);
          if (d >= best) continue;
          best = d;
          at = this.front(p.link, p.side === 1 ? -1 : 1, LANDING);
        }
      }
    }
    return at;
  }

  private front(l: Link, hand: 1 | -1, jetty: Jetty): Quay {
    const [x, z, dx, dz] = along(l.pts, l.coast);
    const f = l.a.sea ? -1 : 1;
    return { id: name(l.i, l.j, l.south), x, z, ux: -dz, uz: dx, vx: dx * f, vz: dz * f, large: l.large ? hand : 0, hand, jetty };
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
    if (l.large) fixed.push({ s: l.coast - TERMINAL.deep, what: 'gate' });
    const cross = l.coast < 0 && l.road ? this.highways.crossing(l.i, l.j, l.south) : null;
    if (cross) {
      const s = overpass(l);
      l.fast = { rank: cross.rank, s, ends: cross.ends, joined: !cross.tail && !l.quiet && (l.state || l.avenue || cross.ends) };
      fixed.push({ s, what: 'fast' });
      if (l.fast.joined) fixed.push({ s: s - RAMP_AT, what: 'ramp' }, { s: s + RAMP_AT, what: 'ramp' });
    }
    const lo = l.a.sea ? l.coast : 0;
    const hi = l.b.sea ? l.coast : length;
    const n = Math.round((hi - lo) / 72);
    for (let k = 1; k < n; k++) {
      const s = lo + ((hi - lo) * k) / n;
      if (fixed.every((f) => Math.abs(f.s - s) > (f.what === 'fast' ? CLEAR : 30))) slots.push({ s, what: 'street' });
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
      // The siding of a terminal is a railway as well.
      const links = [0, 1, 2, 3].map((d) => this.link(...edge(i, j, d)));
      const arms = links.map((l) => l.rail || l.large);
      const yard = links.findIndex((l) => l.large);
      const count = arms.filter(Boolean).length;
      const curves: [number, number][] = [];
      if (count === 4) {
        // Who comes straight towards a goods yard needs another way out.
        const k = yard < 0 ? hash(this.seed, i, j, 553) % 4 : (yard + 1 + (hash(this.seed, i, j, 553) % 2)) % 4;
        curves.push([k, (k + 1) % 4]);
      } else {
        // Whoever cannot go straight on turns, to both sides if there is a railway on both.
        for (let k = 0; k < 4; k++) if (arms[k] && arms[(k + 1) % 4] && !(arms[(k + 2) % 4] && arms[(k + 3) % 4])) curves.push([k, (k + 1) % 4]);
      }
      return { x, z, ux: s.ux, uz: s.uz, arms, count, yard, curves };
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

  /** The way to the nearest houses that are worth a cable, as a unit vector, or [0, 0] if there are none for a kilometre. */
  towards(x: number, z: number): [number, number] {
    let best = 0.1;
    let to: [number, number] = [0, 0];
    for (const d of [260, 520, 900]) {
      for (const [dx, dz] of COMPASS) {
        const v = this.density(x + dx * d, z + dz * d) * (1 - d / 1800);
        if (v <= best) continue;
        best = v;
        to = [dx, dz];
      }
    }
    return to;
  }

  /** Wealth, greenery and the like: a slow field from -1 to 1. */
  mood(x: number, z: number, layer: number): number {
    return this.noise(x / 900, z / 900, 570 + layer);
  }

  /**
   * May there be a mountain in this face? Known without asking the links, because they ask where motorways run, and
   * those keep away from here.
   */
  lofty(i: number, j: number): boolean {
    if (Math.max(Math.abs(i), Math.abs(j)) < 2 || this.wet(i, j) > 0 || this.flow(i, j).lake) return false;
    let high = 0;
    for (let k = 0; k < 4; k++) {
      const a = i + (k & 1);
      const b = j + (k >> 1);
      if (this.site(a, b).pop > 0.45) return false;
      high += this.depth(a, b);
    }
    return hash01(this.seed, i, j, 580) <= 0.25 + 0.6 * smoothstep(0.8, 3, high);
  }

  /** The mountain in a face, if there is one: far from the sea, from rivers and from big towns. */
  massif(i: number, j: number): Massif | null {
    return this.massifs.get(i, j, () => {
      if (!this.lofty(i, j)) return null;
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
      const path = join(way, up);
      // Its hairpins would run into the dam of a motorway. Then nobody drives up there.
      for (const { from: a, to: b } of this.highways.passes(i, j)) {
        const course = this.course(i, j, a, b);
        for (let k = 0; course && k < path.length; k += 2) if (away(course, path[k]!, path[k + 1]!) < 32) return null;
      }
      return { path, turns, border: from.border, slot: from.slot };
    });
  }

  /** The middle of a motorway from one border of a face to another, or null where nothing crosses them. */
  course(i: number, j: number, from: number, to: number): Pts | null {
    const at = (k: number): [number, number, number, number] | null => {
      const l = k === 0 ? this.link(i, j, false) : k === 1 ? this.link(i + 1, j, true) : k === 2 ? this.link(i, j + 1, false) : this.link(i, j, true);
      if (!l.fast) return null;
      const [x, z, dx, dz] = along(l.pts, l.fast.s);
      return k < 2 ? [x, z, -dz, dx] : [x, z, dz, -dx];
    };
    const [a, b] = [at(from), at(to)];
    return a && b && curve(a[0], a[1], a[2], a[3], b[0], b[1], -b[2], -b[3], 1.25);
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
