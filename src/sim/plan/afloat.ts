/**
 * What stands, floats or sits on the water of one chunk: jetties with their boats, buoys, birds,
 * anglers, water plants. Pure, like everything in the plan: it only depends on the place.
 *
 * Across the open sea run fairways, a bent lattice of free lanes with buoys on both sides. Ships that
 * are too long to find a way between all of this keep to them, see boats.ts.
 */
import { atan2, hypot } from '../../core/exact';
import { hash, hash01 } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { CH, ROADS, WATER } from '../terrain';
import { frameOf } from './dam';
import type { Area, Face } from './face';
import type { Item } from './fill';
import type { Land } from './land';
import type { Block, Line } from './net';
import type { Plan } from './plan';
import { crossing, type Ports, type Spot } from './port';
import { rounds } from './rounds';
import { along, away, dist, inside } from './shape';

export type Wet = 'sea' | 'lake' | 'river';

/** Cells along the side of a chunk, each with at most one thing or one flock in it. */
const CELLS = 4;
const CELL = CH / CELLS;
/** Metres between two fairways, how far they bend, over which length, and half of the width that stays free. */
const LANES = 252;
const SWAY = 14;
const BEND = 190;
export const FAIRWAY = 17;
/** Half of the width that stays free along the way of a ferry. */
const FERRYWAY = 10;
/** Metres between two buoys on the same side of a fairway. */
const BUOYS = 48;
/** The open sea begins this far from the coast. */
export const OFFING = 150;
/** Things in open water keep this far from the shore, where the moored boats and the jetties are. */
const MARGIN = 12;
/** Metres of shore for one jetty, and how far its middle lies from the bank. */
const PLOT = 52;
const REACH = 4.6;

const HULLS = [0xf2efe6, 0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a] as const;
const SAILS = [0xffffff, 0xf4d35e, 0xe4574c, 0xf2efe6, 0x7fb6c9] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const HOUSES = [0xb5473c, 0x2f6f8f, 0xf0c04a, 0xf2efe6, 0x4a7f6a, 0xd98a4e] as const;
const WEED = [0x6f7f3a, 0x7d8a45, 0x5d7440] as const;

/** Up and down once over a length of two, without a kink anywhere. */
function swing(t: number): number {
  const n = Math.floor(t);
  const f = t - n;
  return (n % 2 === 0 ? 4 : -4) * f * (1 - f);
}

/** The lattice of free lanes over the sea. Lanes have an axis, a number and a distance along it. */
export class Fairways {
  private readonly cos: number;
  private readonly sin: number;

  constructor(private readonly seed: number) {
    const t = (hash01(seed, 6, 0, 500) - 0.5) * 0.8;
    this.cos = (1 - t * t) / (1 + t * t);
    this.sin = (2 * t) / (1 + t * t);
  }

  /** Sideways position of a lane. */
  private middle(axis: number, n: number, s: number): number {
    return (n + 0.5) * LANES + (hash01(this.seed, axis, n, 901) - 0.5) * 60 + SWAY * swing(s / BEND + n * 0.37);
  }

  /** Position across and along the lanes of an axis. */
  private turned(axis: number, x: number, z: number): [number, number] {
    const u = x * this.cos + z * this.sin;
    const v = -x * this.sin + z * this.cos;
    return axis === 0 ? [u, v] : [v, u];
  }

  /** The closest lane of an axis: its number, the distance along it and how far away it is. */
  closest(axis: number, x: number, z: number): [n: number, s: number, gap: number] {
    const [u, s] = this.turned(axis, x, z);
    const k = Math.floor(u / LANES);
    let best = k;
    let gap = Infinity;
    for (let n = k - 1; n <= k + 1; n++) {
      const d = Math.abs(u - this.middle(axis, n, s));
      if (d >= gap) continue;
      gap = d;
      best = n;
    }
    return [best, s, gap];
  }

  /** Metres to the middle of the closest fairway of any direction. */
  gap(x: number, z: number): number {
    return Math.min(this.closest(0, x, z)[2], this.closest(1, x, z)[2]);
  }

  /** A place on a lane, `off` metres beside its middle. */
  at(axis: number, n: number, s: number, off = 0): [number, number] {
    const u = this.middle(axis, n, s) + off;
    const [a, b] = axis === 0 ? [u, s] : [s, u];
    return [a * this.cos - b * this.sin, a * this.sin + b * this.cos];
  }
}

/** Is there open water at this place, and of which kind? The faces have to be there. */
export function wetAt(plan: Plan, land: Land, x: number, z: number): Wet | null {
  if (land.ground(x, z) >= WATER) return null;
  // Below a dam it is dry, or rubble drifts about. Behind the wall it is the lake.
  const q = land.dam(x, z);
  if (q) return frameOf(q, x, z)[1] > q.deep ? 'lake' : null;
  return kindAt(basins(plan, plan.around(x, z, x, z)), x, z);
}

interface Basin {
  block: Block;
  sea: boolean;
}

function basins(plan: Plan, faces: readonly Face[]): Basin[] {
  const out: Basin[] = [];
  for (const f of faces) for (const b of f.net.blocks) if (f.area.get(b.id) === 'water') out.push({ block: b, sea: plan.macro.wet(f.i, f.j) > 0 });
  return out;
}

/** Water that is not part of a lake or of the sea is a river. */
function kindAt(wet: readonly Basin[], x: number, z: number): Wet {
  for (const b of wet) if (inside(b.block.pts, x, z)) return b.sea ? 'sea' : 'lake';
  return 'river';
}

/** What a cell of open water holds: a share for each, out of 1. The rest stays empty. */
type Mix = readonly (readonly [what: 'gulls' | 'swans' | 'shoal' | 'weed' | 'lilies' | 'buoy' | 'angler' | 'sailor' | 'boat' | 'perch', share: number])[];

const COAST: Mix = [['gulls', 0.23], ['shoal', 0.12], ['weed', 0.12], ['buoy', 0.05], ['angler', 0.045], ['sailor', 0.03], ['boat', 0.025], ['perch', 0.02]];
const OFFSHORE: Mix = [['gulls', 0.24], ['shoal', 0.14], ['weed', 0.08], ['buoy', 0.05], ['angler', 0.01], ['sailor', 0.015]];
/**
 * Out on the sea of a real city it is calm: wide stretches of bare water, a boat now and then, and grounds where the
 * shoals keep together. They are all that feeds a small hole there, so most squares of so many cells have one.
 */
const SHOALS: Mix = [['shoal', 0.8], ['gulls', 0.08], ['angler', 0.06]];
const BARE: Mix = [['sailor', 0.006], ['boat', 0.004]];
/** Nearer the shore, where a small hole sets out from, there are shoals everywhere, but little else. */
const NEAR: Mix = [['shoal', 0.48], ['gulls', 0.05], ['angler', 0.05]];
/** The grounds begin this far from the shore. */
const CALM = 200;
/** Cells along the side of a square that may have a ground, and the share of squares that do. */
const SQUARE = 4;
const GROUNDS = 0.85;
/** Metres from the middle of a ground to its edge. */
const GATHER = 26;
const LAKE: Mix = [['swans', 0.18], ['gulls', 0.08], ['shoal', 0.1], ['lilies', 0.12], ['buoy', 0.03], ['angler', 0.06], ['sailor', 0.03], ['perch', 0.025]];

/** Adds what is on the water to the things of a chunk. `standing` are those along a shore already. */
export function fillWater(out: Item[], cx: number, cz: number, plan: Plan, land: Land, ways: Fairways, faces: readonly Face[], near: readonly Line[], areaOf: (b: Block | null) => Area, standing: (l: Line) => readonly Item[], ports: Ports): void {
  if (land.low(cx, cz) >= WATER - 0.3) return;
  const { seed } = plan;
  const wet = basins(plan, faces);
  const shores = near.filter((l) => l.kind === 'shore');
  const here = (x: number, z: number): boolean => Math.floor(x / CH) === cx && Math.floor(z / CH) === cz;
  const deep = (x: number, z: number): number => WATER - land.ground(x, z);
  let n = 0;
  const put = (key: ArchKey, x: number, z: number, yaw: number, tint: number, scale = 1, more: Partial<Item> = {}): void => {
    if (!here(x, z) || (plan.fence && (key === 'lilies' || !plan.fence.clear(x, z)))) return;
    out.push({ arch: ARCH[key], x, z, yaw, sx: scale, sy: scale, sz: scale, tint, ...more });
    n++;
  };
  const bird = (key: 'gull' | 'swan', x: number, z: number, h: number, y = 0): void => put(key, x, z, (h % 628) / 100, 0xffffff, 1, { y });

  // The ships, pontoons and breakwaters of a port come before everything else.
  const berths: { x: number; z: number; r: number }[] = [];
  const port = ports.around(cx * CH, cz * CH, (cx + 1) * CH, (cz + 1) * CH, 240);
  if (port) {
    // A long ship reaches into the next chunk but one.
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        for (const s of port.afloat.get((cx + a) * 67108864 + cz + b) ?? []) {
          if (!berth(s)) continue;
          const { w, d } = ARCH[s.key];
          rounds(w * s.scale, d * s.scale, (by, r) => berths.push({ x: s.x + s.fx * by, z: s.z + s.fz * by, r }));
          put(s.key, s.x, s.z, atan2(s.fx, s.fz), s.tint, s.scale, s.riders ? { riders: s.riders } : {});
        }
      }
    }
  }

  for (const l of near) {
    if (l.kind === 'river') banks(l);
    else if (l.kind === 'shore') shore(l);
  }

  // Two rows of buoys along every fairway.
  const mx = (cx + 0.5) * CH;
  const mz = (cz + 0.5) * CH;
  const sea = wet.some((b) => b.sea);
  const courses = sea ? plan.macro.routes(mx, mz).filter((r) => away(r.pts, mx, mz) < CH + FERRYWAY) : [];
  if (sea) {
    for (const axis of [0, 1]) {
      const [lane, s, gap] = ways.closest(axis, mx, mz);
      if (gap > CH + FAIRWAY) continue;
      for (let k = Math.floor((s - CH) / BUOYS); k <= (s + CH) / BUOYS; k++) {
        for (const side of [-1, 1]) {
          const [x, z] = ways.at(axis, lane, (k + (side > 0 ? 0.5 : 0)) * BUOYS, side * (FAIRWAY + 2));
          if (!here(x, z) || deep(x, z) < 2.5 || kindAt(wet, x, z) !== 'sea' || ways.closest(1 - axis, x, z)[2] < FAIRWAY + 5 || close(x, z) < MARGIN + 1 || moored(x, z, 2) || ferried('buoy', x, z)) continue;
          put('buoy', x, z, k, side > 0 ? 0xd9483b : 0x3f9a5f);
        }
      }
    }
  }

  // One cell after the other. The first one that can be used always holds something when nothing else came along.
  const off = land.offshore(mx, mz);
  const open = plan.fence !== null && off > ROADS;
  const spare: [number, number, number, Wet][] = [];
  for (let a = 0; a < CELLS; a++) {
    for (let b = 0; b < CELLS; b++) {
      const i = cx * CELLS + a;
      const j = cz * CELLS + b;
      // Far enough from the edge of the cell that neighbours never touch.
      const x = (i + 0.24 + 0.52 * hash01(seed, i, j, 920)) * CELL;
      const z = (j + 0.24 + 0.52 * hash01(seed, i, j, 921)) * CELL;
      const d = deep(x, z);
      if (d < 1.4) continue;
      const kind = kindAt(wet, x, z);
      if (kind === 'river' || close(x, z) < MARGIN + 1.5 || moored(x, z, 5) || (plan.canals && bridged(x, z))) continue;
      const h = hash(seed, i, j, 922);
      spare.push([x, z, h, kind]);
      let roll = hash01(seed, i, j, 923);
      // The sea of a real city feeds a hole sooner: it swims out to the border and back.
      for (const [what, share] of kind === 'lake' ? LAKE : open ? (off > CALM ? grounds(i, j, x, z) : NEAR) : off > OFFING ? OFFSHORE : COAST) {
        roll -= share;
        if (roll > 0) continue;
        cell(what, x, z, h, d, kind);
        break;
      }
    }
  }
  // Not out in the open there: bare water is what makes it calm.
  if (n === 0 && spare.length > 0 && !open) {
    const [x, z, h, kind] = spare[hash(seed, cx, cz, 924) % spare.length]!;
    flock(kind === 'lake' ? 'swan' : 'gull', x, z, h);
  }

  /** Is this place on a ground of shoals? */
  function grounds(i: number, j: number, x: number, z: number): Mix {
    const [a, b] = [Math.floor(i / SQUARE), Math.floor(j / SQUARE)];
    if (hash01(seed, a, b, 925) >= GROUNDS) return BARE;
    // Its middle is not that of the square, or the grounds would stand in rows.
    const u = (a + 0.25 + 0.5 * hash01(seed, a, b, 926)) * SQUARE * CELL;
    const v = (b + 0.25 + 0.5 * hash01(seed, a, b, 927)) * SQUARE * CELL;
    return dist(x, z, u, v) < GATHER ? SHOALS : BARE;
  }

  /** Would a mast stick up through a bridge here? */
  function bridged(x: number, z: number): boolean {
    return near.some((l) => l.kind === 'street' && away(l.pts, x, z) < l.half + 8);
  }

  /** Is there a ship or a pontoon of the port within `by` metres? */
  function moored(x: number, z: number, by: number): boolean {
    return berths.some((b) => dist(b.x, b.z, x, z) < b.r + by) || (port !== null && crossing(port.berth, x, z, by));
  }

  /** Would any part of this be in the way of a ferry? */
  function ferried(key: ArchKey, x: number, z: number): boolean {
    const by = FERRYWAY + hypot(ARCH[key].w, ARCH[key].d) / 2;
    return courses.some((r) => away(r.pts, x, z) < by);
  }

  /** Has this thing water below all of it, and is it out of the way of the ships? */
  function berth(s: Spot): boolean {
    const { w, d } = ARCH[s.key];
    const need = s.key === 'containership' ? 5 : s.key === 'ferry' || s.key === 'freighter' ? 3 : 0.9;
    for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1]] as const) {
      const x = s.x + ((s.fz * a * w + s.fx * b * d) * s.scale) / 2;
      const z = s.z + ((-s.fx * a * w + s.fz * b * d) * s.scale) / 2;
      if (deep(x, z) < need * (a === 0 ? 1 : 0.6) || kindAt(wet, x, z) !== 'sea') return false;
    }
    return land.offshore(s.x, s.z) < 14 || ways.gap(s.x, s.z) > FAIRWAY + (hypot(w, d) * s.scale) / 2 + 1;
  }

  /** Metres to the closest shore, as far as that matters here. */
  function close(x: number, z: number): number {
    let d = Infinity;
    for (const l of shores) d = Math.min(d, away(l.pts, x, z));
    return d;
  }

  /** Two to four birds that sit together. */
  function flock(key: 'gull' | 'swan', x: number, z: number, h: number): void {
    const count = key === 'gull' ? 2 + (h % 3) : 1 + (h % 2);
    for (let k = 0; k < count; k++) {
      const [u, v] = RING[(h + k) % 4]!;
      const far = key === 'gull' ? 1.1 + (((h >> (4 + k * 3)) & 7) / 7) * 0.9 : 1.3;
      bird(key, x + u * far, z + v * far, (h >> 3) + k * 97);
    }
  }

  function cell(what: Mix[number][0], x: number, z: number, h: number, d: number, kind: Wet): void {
    const yaw = (h % 628) / 100;
    // Fairways and the ways of ferries are for ships: only what makes room or lies flat may be there.
    const free = kind !== 'sea' || (ways.gap(x, z) > FAIRWAY + 8 && !ferried('sailboat', x, z));
    const solid = free && !(what === 'perch' && d > 6);
    switch (what) {
      case 'swans':
        return flock('swan', x, z, h);
      case 'shoal':
        return put('shoal', x, z, yaw, 0xffffff, 0.8 + (h % 5) * 0.1);
      case 'weed':
        return put('lilies', x, z, yaw, WEED[h % 3]!, 0.8 + (h % 4) * 0.15);
      case 'lilies':
        return put('lilies', x, z, yaw, LEAVES[h % 3]!, 0.9 + (h % 4) * 0.12);
      case 'gulls':
        return flock('gull', x, z, h);
      default:
    }
    if (!solid) return flock('gull', x, z, h);
    if (what === 'buoy') put('buoy', x, z, yaw, [0xf0b63c, 0xe07f3a, 0xd9483b][h % 3]!, 0.7 + (h % 4) * 0.1);
    else if (what === 'angler') put('rowboat', x, z, yaw, HULLS[h % 5]!, 1, { riders: 1 });
    else if (what === 'sailor') put('sailboat', x, z, yaw, SAILS[h % 5]!, 0.85, { riders: 1 + (h % 3) });
    else if (what === 'boat') put('boat', x, z, yaw, HULLS[h % 4]!, 0.8);
    else perch(x, z, h);
  }

  /** A post, and mostly somebody on top of it. The bird comes right after its post, see birds.ts. */
  function perch(x: number, z: number, h: number): void {
    put('post', x, z, yaw0(h), 0xffffff);
    if (h % 5 > 0) bird('gull', x, z, h >> 4, ARCH.post.h);
  }

  /** Lilies, swans and posts in the shallow water beside a river. The middle stays free. */
  function banks(l: Line): void {
    const steps = Math.floor(l.length / 11);
    for (let k = 1; k < steps; k++) {
      const h = lineHash(seed, l, k, 930);
      if (h % 100 > 62) continue;
      const side = (h >> 8) % 2 ? 1 : -1;
      const [px, pz, dx, dz] = along(l.pts, (k + ((h >> 10) % 40) / 100) * 11);
      const o = side * (l.half - 1.5);
      const x = px - dz * o;
      const z = pz + dx * o;
      // Where the river has arrived in the sea or in a lake, others look after it.
      if (!here(x, z) || deep(x, z) < 0.35 || land.deck(x, z) || kindAt(wet, x, z) !== 'river') continue;
      if (h % 100 < 34) put('lilies', x, z, yaw0(h), LEAVES[h % 3]!, 0.65 + ((h >> 6) % 4) * 0.1);
      else if (h % 100 < 52) bird('swan', x, z, h);
      else perch(x, z, h);
    }
  }

  /** Houses on stilts to both sides of a jetty. */
  function stilts(l: Line, s: number, side: number, h: number): void {
    [-17.8, -9.6, 9.6, 17.8, 26].forEach((t, k) => {
      const at = s + t;
      if ((h >> (k * 3 + 2)) % 5 === 0 || at < 12 || at > l.length - 12) return;
      const [px, pz, dx, dz] = along(l.pts, at);
      const [nx, nz] = [-dz * side, dx * side];
      const [x, z] = [px + nx * 5.4, pz + nz * 5.4];
      if (!here(x, z) || land.deck(x, z)) return;
      for (const [a, b] of [[0, 0], [-3, 4], [3, 4], [-3, -3.4], [3, -3.4]] as const) if (deep(x + dx * a + nx * b, z + dz * a + nz * b) < 0.25) return;
      if (standing(l).some((o) => dist(o.x, o.z, x, z) < 5 + o.arch.d * 0.5)) return;
      // The door looks back at the bank.
      put('stilthouse', x, z, atan2(-nx, -nz), HOUSES[(h >> k) % HOUSES.length]!, 1);
    });
  }

  /** Jetties and water plants along a natural shore. */
  function shore(l: Line): void {
    const right = areaOf(l.right) === 'water';
    const home = right ? l.right : l.left;
    const bank = areaOf(right ? l.left : l.right);
    // Quays have their moorings already.
    if (bank === 'harbour' || bank === 'industrial' || bank === 'downtown' || !home) return;
    const sea = wet.find((b) => b.block === home)?.sea ?? true;
    const side = right ? 1 : -1;
    const village = bank === 'fishing';
    const slots = Math.floor((l.length - 36) / PLOT);
    const jetties: number[] = [];
    const items = standing(l);
    for (let k = 0; k < slots; k++) {
      const h = lineHash(seed, l, k, 931);
      const s = 18 + (k + (village ? 0.5 : 0.25 + ((h >> 12) % 50) / 100)) * PLOT;
      if (village) stilts(l, s, side, h);
      const [px, pz, dx, dz] = along(l.pts, s);
      const nx = -dz * side;
      const nz = dx * side;
      const x = px + nx * REACH;
      const z = pz + nz * REACH;
      if (x < cx * CH - 26 || x > (cx + 1) * CH + 26 || z < cz * CH - 26 || z > (cz + 1) * CH + 26) continue;
      const lively = bank === 'park' || bank === 'suburbs' || bank === 'village' || bank === 'oldtown';
      if (h % 100 >= (village ? 96 : bank === 'beach' ? 6 : lively ? 75 : sea ? 40 : 60)) continue;
      // Water in front and on both sides, firm ground behind.
      const spot = (o: number, t: number): number => deep(px + nx * o + dx * t, pz + nz * o + dz * t);
      if (spot(-5, 0) > -0.1 || spot(13, 0) < 1.6 || spot(20, 0) < 1.6 || spot(9, 5) < 1 || spot(9, -5) < 1 || spot(4, 4) < 0.3 || spot(4, -4) < 0.3) continue;
      if (items.some((o) => dist(o.x, o.z, x, z) < 7.5 + o.arch.d * 0.5)) continue;
      jetties.push(s);
      const yaw = atan2(nx, nz);
      put('jetty', x, z, yaw, 0xffffff);
      for (const t of [-1, 1]) {
        const g = h >> (t > 0 ? 7 : 9);
        if (g % 4 === 0) continue;
        const o = REACH + 2.4;
        if (village && g % 3 === 1) {
          put('trawler', px + nx * (o + 1) + dx * t * 3.1, pz + nz * (o + 1) + dz * t * 3.1, yaw, HULLS[(h >> 5) % 5]!, 0.9, { riders: g % 2 });
          continue;
        }
        const rowing = g % 3 === 0;
        put(rowing ? 'rowboat' : 'boat', px + nx * o + dx * t * 2.6, pz + nz * o + dz * t * 2.6, t > 0 ? yaw : yaw + Math.PI, HULLS[(h >> 3) % 5]!, rowing ? 1 : 0.72, rowing ? { riders: 1 } : {});
      }
    }
    for (let s = 6, k = 0; s < l.length - 6; s += 7, k++) {
      const h = lineHash(seed, l, k, 932);
      if (h % 100 >= (sea ? 22 : 46)) continue;
      const o = side * (2 + ((h >> 8) % 10) / 10);
      const [px, pz, dx, dz] = along(l.pts, s);
      const x = px - dz * o;
      const z = pz + dx * o;
      if (!here(x, z) || deep(x, z) < 0.3 || land.deck(x, z) || jetties.some((j) => Math.abs(j - s) < 7) || items.some((q) => dist(q.x, q.z, x, z) < 1.6 + q.arch.d * 0.5)) continue;
      if (h % 100 < (sea ? 6 : 10)) bird(sea ? 'gull' : 'swan', x, z, h);
      else put('lilies', x, z, yaw0(h), (sea ? WEED : LEAVES)[h % 3]!, 0.6 + ((h >> 6) % 5) * 0.1);
    }
  }
}

const RING = [[1, 0.2], [-0.3, 1], [-0.9, -0.5], [0.5, -0.9]] as const;

const yaw0 = (h: number): number => ((h >> 5) % 628) / 100;

/** A hash for a piece of a line, without a sign bit so that it can be shifted. */
function lineHash(seed: number, l: Line, k: number, layer: number): number {
  return hash(hash(seed, l.id % 4294967296, Math.floor(l.id / 4294967296), layer), k) >>> 1;
}
