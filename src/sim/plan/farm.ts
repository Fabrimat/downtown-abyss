/**
 * What grows and lives on open land: crops in rows, orchards, vineyards, pastures with their
 * herds, and farms with everything that belongs to them. Pure, like the rest of the plan.
 */
import { ARCH, type ArchKey } from '../archetypes';
import { paint } from '../fleet';
import { drive, room } from './drives';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import type { Line } from './net';
import { TETHER } from '../animals';
import { lengthOf, onRound, type Round, type Spot } from '../rounds';
import { inside } from './shape';

const GREENS = [0x5f9e4a, 0x79b052, 0x4b8a55, 0x8db552] as const;
const WHEAT = [0xe6bf52, 0xdcae45, 0xeccb68] as const;
const CORN = [0x6f9f3f, 0x7fae48, 0x639239] as const;
const PETALS = [0xf2b8c6, 0xf4d35e, 0xffffff, 0xb79be0] as const;
const COATS = { cow: [0xf6f0e4, 0xb9774a, 0x5b4636, 0xe9d9bd], sheep: [0xf7f3e8, 0xf7f3e8, 0xefe6d2, 0x6b5d52], pig: [0xf0b1a6, 0xe9a196, 0xd9917f], hen: [0xf6efe0, 0xc9743c, 0x8a4f35, 0xf6efe0], horse: [0x8a5a3a, 0x5f4231, 0xc99a62, 0xe8dcc6] } as const;
const MACHINES = [0xd9483b, 0x3f8f4f, 0x2f7fa8, 0xf0a63a] as const;
const BARNS = [0xb24a3a, 0x9c4f3a, 0x7d5a44, 0xa9553f] as const;
const HOMES = [0xf3ead3, 0xe6d3b0, 0xf0e4d4, 0xd9b48c, 0xc9b9a6] as const;
const STRAW = [0xe3c169, 0xd8b45a] as const;
const DRESS = [0x3d5a80, 0xa9553f, 0x5b8e55, 0xc9964f] as const;

type Beast = keyof typeof COATS;

/** The direction of the longest side, which every row follows. */
function grain(l: Lot): [number, number] {
  let best = 0;
  let out: [number, number] = [1, 0];
  for (const { line } of l.block.ring) {
    const { a, b } = line;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= best) continue;
    best = d;
    out = [(b.x - a.x) / d, (b.z - a.z) / d];
  }
  return out;
}

/** Turns something so that its long side, the local x axis, runs along (ux, uz). */
const yawAlong = (ux: number, uz: number): number => Math.atan2(-uz, ux);

/**
 * Visits places in rows across the whole block, clear of its sides, of streets, water and
 * buildings. `r` is the room that is needed around a place.
 */
function rows(l: Lot, gap: number, step: number, r: number, visit: (x: number, z: number, row: number, k: number) => void): void {
  const [ux, uz] = grain(l);
  const p = l.block.pts;
  const n = p.length / 2;
  const us: number[] = [];
  const vs: number[] = [];
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < n; k++) {
    us.push(p[k * 2]! * ux + p[k * 2 + 1]! * uz);
    const v = -p[k * 2]! * uz + p[k * 2 + 1]! * ux;
    vs.push(v);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  /** Where a row enters and leaves the block. */
  const spans = (v: number): number[] => {
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n;
      if (vs[k]! > v !== vs[q]! > v) out.push(us[k]! + ((us[q]! - us[k]!) * (v - vs[k]!)) / (vs[q]! - vs[k]!));
    }
    return out.sort((a, b) => a - b);
  };
  const within = (s: number[], u: number): boolean => {
    for (let k = 0; k + 1 < s.length; k += 2) if (u > s[k]! + r && u < s[k + 1]! - r) return true;
    return false;
  };
  let row = 0;
  for (let v = lo + r + 0.6; v < hi - r - 0.6; v += gap, row++) {
    const mid = spans(v);
    const up = spans(v - r - 0.6);
    const down = spans(v + r + 0.6);
    for (let k = 0; k + 1 < mid.length; k += 2) {
      const from = mid[k]! + r + 1;
      const room = mid[k + 1]! - r - 1 - from;
      if (room < 0) continue;
      const m = Math.floor(room / step);
      // Rows are centred, so that both ends look alike.
      const first = from + (room - m * step) / 2;
      for (let i = 0; i <= m; i++) {
        const u = first + i * step;
        if (!within(up, u) || !within(down, u)) continue;
        const x = u * ux - v * uz;
        const z = u * uz + v * ux;
        // A row that is cut in two goes on with numbers of its own, so nobody takes it for one.
        if (l.free(x, z, r)) visit(x, z, row, i + k * 5000);
      }
    }
  }
}

/** A few of the same kind, close together. */
function herd(l: Lot, key: Beast, n: number, x: number, z: number, spread: number): void {
  const { rng } = l;
  const a = ARCH[key];
  // Mostly one coat, as in any herd.
  const coat = rng.pick(COATS[key]);
  for (let k = 0; k < n; k++) {
    for (let t = 0; t < 4; t++) {
      const turn = rng.range(0, 6.283);
      const d = Math.sqrt(rng.next()) * spread;
      const young = rng.chance(0.18) ? 0.62 : rng.range(0.92, 1.08);
      if (l.place(key, x + Math.cos(turn) * d, z + Math.sin(turn) * d, rng.range(-1, 1), rng.range(-1, 1), rng.chance(0.7) ? coat : rng.pick(COATS[key]), young, young, young, a.d * 0.35)) {
        // How far it may go is known once everything else stands, see settle().
        l.out.at(-1)!.roam = 0;
        break;
      }
    }
  }
}

/** Gives every animal the ground around its place that is free of anything it could walk into. */
export function settle(l: Lot): void {
  const solid = l.out.filter((it) => it.arch.cat !== 'animals' && it.arch.cat !== 'people' && (it.arch.cat !== 'nature' || it.arch.h > 1.5) && Math.max(it.arch.w * it.sx, it.arch.d * it.sz) > 0.7);
  for (const it of l.out) {
    if (it.arch.cat !== 'animals') continue;
    const self = (it.arch.d * it.sz) / 2;
    // Whoever has a fence of its own around it only has to mind that one.
    let r = Math.min(l.fenced.has(it) ? Infinity : l.room(it.x, it.z) - self, TETHER * 0.7);
    for (const q of solid) {
      const dx = q.x - it.x;
      const dz = q.z - it.z;
      const most = r + self + (q.arch.w * q.sx + q.arch.d * q.sz) / 2;
      if (dx > most || dx < -most || dz > most || dz < -most) continue;
      const c = Math.cos(q.yaw);
      const s = Math.sin(q.yaw);
      // Nobody bumps into the crown of a tree, only into its trunk.
      const k = q.arch.cat === 'nature' && q.arch.key !== 'haystack' ? 0.3 : 0.5;
      const u = Math.max(0, Math.abs(dx * c - dz * s) - q.arch.w * q.sx * k);
      const v = Math.max(0, Math.abs(dx * s + dz * c) - q.arch.d * q.sz * k);
      r = Math.min(r, Math.hypot(u, v) - self);
    }
    it.roam = Math.max(0, r);
  }
}

/** Metres from the middle of a farmhouse to the track beside it, and its width. */
const TRACK = 8.6;
export const TRACK_WIDE = 3.6;
const GRAVEL = { surface: SURFACE.loose, colour: 0xb9a47e } as const;

/** House, barn and yard beside a road, or only a barn. Fields without a road have neither: nobody could get there. */
function farmyard(l: Lot): boolean {
  const { rng } = l;
  let done = false;
  const yard = (x: number, z: number, fx: number, fz: number, line: Line, ahead: boolean, s: number): void => {
    // (a, b): metres to the right along the road and away from it.
    const at = (a: number, b: number): [number, number] => [x + fz * a - fx * b, z - fx * a - fz * b];
    const put = (key: ArchKey, a: number, b: number, tint: number, s = 1, dx = fx, dz = fz): boolean => {
      const [px, pz] = at(a, b);
      return l.place(key, px, pz, dx, dz, tint, s, s, s, 0.2);
    };
    let side = rng.chance(0.5) ? 1 : -1;
    // A gravel track between the house and the barn, on the side where it can open onto the road.
    const place = (k: number): number => s - (ahead ? 1 : -1) * k * TRACK;
    const opens = (k: number): boolean => room(line, ahead ? 1 : -1, place(k), TRACK_WIDE, l.berths(line), l.drives);
    if (!opens(side) && opens(-side)) side = -side;
    const track = opens(side) && l.fits(...at(side * TRACK, 2), fz, -fx, TRACK_WIDE / 2, 7, 0);
    if (track) {
      l.drives.push({ ...drive(l.block.id, line, ahead ? 1 : -1, place(side), TRACK_WIDE, [...at(side * TRACK, -6), ...at(side * TRACK, 8.4)]), ground: GRAVEL });
      const [ax, az, bx, bz] = [...at(side * TRACK - TRACK_WIDE / 2, -7), ...at(side * TRACK + TRACK_WIDE / 2, 9.6)] as const;
      const [cx, cz] = at(side * TRACK + TRACK_WIDE / 2, -7);
      const [ex, ez] = at(side * TRACK - TRACK_WIDE / 2, 9.6);
      l.pads.push({ layer: 0, pts: [ax, az, ex, ez, bx, bz, cx, cz], ...GRAVEL });
      l.hold(...at(side * TRACK, 1.3), fz, -fx, TRACK_WIDE / 2 + 0.5, 8.6);
    }
    // The largest barn just has room beside the track.
    const out = track ? 1 : 0;
    put('barn', side * (17 + out), 5, rng.pick(BARNS), rng.range(0.9, 1.1));
    put('silo', side * (26 + out), 5, 0xd9dde0, 0.75);
    if (rng.chance(0.5)) put('silo', side * (26 + out), 10, 0xe8e2d2, 0.75);
    const third = rng.next();
    if (third < 0.3) put('windmill', -side * 15, 6, rng.pick([0xf4efe2, 0xd9b48c, 0xb5654a]));
    else if (third < 0.62) for (let k = 0; k < 3; k++) put('greenhouse', -side * (11 + k * 7.6), 6, 0xffffff);
    else put('barn', -side * 16, 6, rng.pick(BARNS), 0.8);
    // The yard behind the house.
    put('tractor', side * 8, 12, rng.pick(MACHINES), 1, fz, -fx);
    put('trailer', side * 14, 14, rng.pick(MACHINES), 1, fz, -fx);
    if (rng.chance(0.6)) {
      const tint = paint(rng, 'pickup');
      // Behind the house, with its nose to the track.
      if (track) put('pickup', side * 2, 7, tint, 1, fz * side, -fx * side);
      else put('pickup', side * 8, 3, tint);
    }
    put('coop', -side * 7, 13, rng.pick([0x9c4f4a, 0x4f6d7a, 0xc9964f]));
    herd(l, 'hen', 9, ...at(-side * 6, 18), 5);
    if (rng.chance(0.6)) {
      herd(l, 'pig', 5, ...at(side * 20, 21), 5);
      put('trough', side * 20, 16, 0x8d95a3);
    }
    for (let k = 0; k < 5; k++) put('bale', side * (9 + k * 1.8), 18 + (k % 2) * 1.7, rng.pick(STRAW));
    for (let k = 0; k < 4; k++) put('churn', side * (track ? 5.6 : 5.6 + k * 0.6), track ? 6.2 + k * 0.7 : 6.2, 0xcfd6da);
    for (let k = 0; k < 3; k++) put(rng.pick(['crate', 'barrel', 'pallet'] as const), side * (track ? 5.2 : 5.8), track ? 9.7 + k * 1.4 : 8 + k * 1.5, 0xc9964f, 0.9);
    put('farmer', side * 5, 14, rng.pick(DRESS));
    put('farmer', -side * 4, 11, rng.pick(DRESS));
    for (const [a, b] of [[-side * 24, 14], [side * 32, 12], [0, 17]] as const) put('bigtree', a, b, rng.pick(GREENS), 0.75);
  };
  const lonely = rng.chance(0.3);
  if (rng.chance(0.55)) {
    l.front((place, left, line, ahead, from) => {
      if (done || left < 34) return left;
      const t = 17 + rng.range(0, left - 34);
      const [x, z, fx, fz] = place(t, 7);
      done = l.place('house', x, z, fx, fz, rng.pick(HOMES), 1.05);
      if (done) yard(x, z, fx, fz, line, ahead, ahead ? from + t : line.length - from - t);
      return left;
    });
  } else if (lonely) {
    l.front((place, left) => {
      if (done || left < 30) return left;
      const [x, z, fx, fz] = place(14 + rng.range(0, left - 28), 12);
      done = l.place('barn', x, z, fx, fz, rng.pick(BARNS));
      if (done) for (let k = 0; k < 6; k++) l.place('bale', x + fz * (8 + (k % 3) * 1.7) - fx * (k > 2 ? 1.6 : 0), z - fx * (8 + (k % 3) * 1.7) - fz * (k > 2 ? 1.6 : 0), fz, -fx, rng.pick(STRAW), 1, 1, 1, 0.05);
      return left;
    });
  }
  return done;
}

/** Metres between the two rows of a machine, at least: less is too tight for the bend. */
const BOW = 7;
/** Metres of a row that are worth it. */
const WORTH = 6;
/** Metres that stay free around a machine. */
const SPARE = 0.35;

/** Free lanes between the crops, collected while the rows are laid out. */
class Lanes {
  private readonly runs: { x: number; z: number; row: number; k: number; n: number; ex: number; ez: number }[] = [];

  /** Whatever is sown from here on makes way for a machine. */
  private readonly from: number;

  /** `gap`: metres from one row to the next. */
  constructor(
    private readonly l: Lot,
    private readonly gap: number,
  ) {
    this.from = l.out.length;
  }

  add(x: number, z: number, row: number, k: number): void {
    if (!this.l.free(x, z, 3.1)) return;
    const last = this.runs.at(-1);
    if (last && last.row === row && last.k + last.n === k) {
      last.n++;
      last.ex = x;
      last.ez = z;
    } else this.runs.push({ x, z, row, k, n: 1, ex: x, ez: z });
  }

  /** Puts machines on the longest of them. They drive up there and down a second row beside it, and the crops there and at both ends make way. */
  drive(...keys: ('tractor' | 'harvester')[]): void {
    this.runs.sort((a, b) => b.n - a.n || a.row - b.row);
    const { l } = this;
    const over = Math.ceil(BOW / this.gap) * this.gap;
    for (const key of keys) for (let n = 0; n < this.runs.length; n++) {
      const r = this.runs[n]!;
      const x = (r.x + r.ex) / 2;
      const z = (r.z + r.ez) / 2;
      const yaw = Math.atan2(r.ex - r.x, r.ez - r.z);
      const most = Math.hypot(r.ex - r.x, r.ez - r.z) / 2;
      const [one, other] = [this.longest(key, x, z, yaw, most, over), this.longest(key, x, z, yaw, most, -over)];
      const way = one.half >= other.half ? one : other;
      // No room to turn here: perhaps on the next row. The next machine may be shorter, so it looks at this one again.
      if (way.half < WORTH) continue;
      this.runs.splice(n, 1);
      this.clear(key, x, z, yaw, way);
      const { rng } = l;
      l.put(key, x, z, yaw, rng.pick(MACHINES), 1, 1, 1, false);
      const it = l.out.at(-1)!;
      it.round = way;
      it.roam = 0;
      this.along(key, x, z, yaw, way, 1, (s) => void (it.roam = Math.max(it.roam!, Math.hypot(s.x - x, s.z - z))));
      // Nobody pitches a tent there, and the next machine stays away from this one.
      const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
      const wide = Math.abs(way.over) / 2 + ARCH[key].w / 2 + SPARE;
      l.hold(x + (fz * way.over) / 2, z - (fx * way.over) / 2, fz, -fx, wide, way.half + Math.abs(way.over) / 2 + ARCH[key].d / 2 + SPARE);
      break;
    }
  }

  /** The longest round that hits nothing but crops, stays in the block and is not too far from its place. */
  private longest(key: 'tractor' | 'harvester', x: number, z: number, yaw: number, most: number, over: number): Round {
    for (let half = Math.min(most, TETHER - Math.abs(over)); half >= WORTH; half -= 2) {
      const way = { half, over };
      let good = true;
      this.along(key, x, z, yaw, way, 2, (s) => {
        good &&= Math.hypot(s.x - x, s.z - z) <= TETHER && this.open(key, s);
      });
      if (good) return way;
    }
    return { half: 0, over };
  }

  private along(key: 'tractor' | 'harvester', x: number, z: number, yaw: number, way: Round, step: number, look: (s: Spot) => void): void {
    const spot: Spot = { x: 0, z: 0, yaw: 0, bend: false };
    const n = Math.ceil(lengthOf(way) / step);
    for (let k = 0; k < n; k++) look(onRound(spot, key, way, x, z, yaw, (k / n) * lengthOf(way)));
  }

  /** Is there room for a machine at this spot, all around its edge? */
  private open(key: 'tractor' | 'harvester', s: Spot): boolean {
    const { l } = this;
    const [hw, hd] = [ARCH[key].w / 2, ARCH[key].d / 2];
    const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    for (const [i, j] of [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) {
      const px = s.x + c * hw * i + n * hd * j;
      const pz = s.z - n * hw * i + c * hd * j;
      if (!inside(l.block.pts, px, pz) || !l.free(px, pz, i === 0 && j === 0 ? Math.min(hw, hd) : SPARE)) return false;
    }
    return true;
  }

  /** Takes away the crops that a machine would drive over. */
  private clear(key: 'tractor' | 'harvester', x: number, z: number, yaw: number, way: Round): void {
    const { out } = this.l;
    const gone = new Set<number>();
    const [hw, hd] = [ARCH[key].w / 2 + SPARE, ARCH[key].d / 2 + SPARE];
    this.along(key, x, z, yaw, way, 1, (s) => {
      const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
      for (let i = this.from; i < out.length; i++) {
        const it = out[i]!;
        const dx = it.x - s.x;
        const dz = it.z - s.z;
        if (dx * dx + dz * dz > 64 || gone.has(i) || it.roam !== undefined || it.arch.cat === 'people') continue;
        const turn = Math.abs(Math.cos(it.yaw - s.yaw));
        const across = Math.sqrt(Math.max(0, 1 - turn * turn));
        const [w, d] = [(it.arch.w * it.sx) / 2, (it.arch.d * it.sz) / 2];
        if (Math.abs(dx * c - dz * n) < hw + w * turn + d * across && Math.abs(dx * n + dz * c) < hd + w * across + d * turn) gone.add(i);
      }
    });
    let kept = this.from;
    for (let i = this.from; i < out.length; i++) if (!gone.has(i)) out[kept++] = out[i]!;
    out.length = kept;
  }
}

/** Something larger here and there: haystacks and old trees, for a hole that has outgrown the crops. */
function stacks(l: Lot, per: number): void {
  const n = Math.round(l.block.area / per);
  l.scatter('haystack', Math.ceil(n * 0.6), STRAW, 0.85, 1.2, 0.4);
  l.scatter('bigtree', Math.floor(n * 0.4), GREENS, 0.75, 1, 0.4);
}

/** Patches of flowers in the grass: a first meal for the smallest hole. */
function flowers(l: Lot, n: number): void {
  const { rng } = l;
  for (let k = 0; k < n; k++) {
    const x = rng.range(l.x0, l.x1);
    const z = rng.range(l.z0, l.z1);
    const tint = rng.pick(PETALS);
    if (!inside(l.block.pts, x, z) || !l.free(x, z, 1)) continue;
    for (let i = 3 + rng.int(5); i > 0; i--) {
      const a = rng.range(0, 6.283);
      const d = 0.8 + rng.next() * 3.4;
      const s = rng.range(0.7, 1.2);
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (inside(l.block.pts, px, pz) && l.free(px, pz, 0.6)) l.put('bloom', px, pz, a, rng.chance(0.8) ? tint : rng.pick(PETALS), s, s, s, false);
    }
  }
}

/** Grass with a herd on it, and what else is found there. */
function pasture(l: Lot, wild: boolean): void {
  const { rng } = l;
  const groups = Math.max(1, Math.round(l.block.area / 9000));
  const main = rng.pick(wild ? (['sheep', 'sheep', 'horse', 'cow'] as const) : (['cow', 'cow', 'sheep', 'pig', 'horse'] as const));
  for (let k = 0; k < groups; k++) {
    const key = rng.chance(0.75) ? main : rng.pick(['cow', 'sheep', 'horse'] as const);
    herd(l, key, key === 'sheep' ? 9 + rng.int(8) : key === 'horse' ? 3 + rng.int(3) : 6 + rng.int(5), rng.range(l.x0, l.x1), rng.range(l.z0, l.z1), key === 'horse' ? 9 : 12);
  }
  stacks(l, wild ? 2600 : 1700);
  flowers(l, Math.round(l.block.area / 1500));
  l.scatter('trough', groups, [0x8d95a3], 1, 1, 0.8);
  if (wild) {
    if (rng.chance(0.4)) {
      const x = rng.range(l.x0, l.x1);
      const z = rng.range(l.z0, l.z1);
      for (let k = 0; k < 6; k++) l.place('beehive', x + (k % 3) * 1.6, z + (k > 2 ? 1.7 : 0), 0, 1, rng.pick([0xf4d35e, 0xf6efe0, 0x8fb7c9]));
    }
    return;
  }
  // The rest in a loose grid, which is quicker than looking for free spots.
  rows(l, 6.4, 6.4, 1.2, (x, z) => {
    const roll = rng.next();
    const px = x + rng.range(-2.4, 2.4);
    const pz = z + rng.range(-2.4, 2.4);
    if (roll > 0.78 || !l.free(px, pz, 1)) return;
    const s = rng.range(0.75, 1.2);
    const [key, tint]: [ArchKey, number] = roll < 0.42 ? ['bloom', rng.pick(PETALS)] : roll < 0.6 ? ['bush', rng.pick(GREENS)] : roll < 0.68 ? ['rock', 0xb9b4aa] : roll < 0.73 ? ['tree', rng.pick(GREENS)] : ['bale', rng.pick(STRAW)];
    l.put(key, px, pz, rng.range(0, 6.283), tint, s, s, s, false);
  });
}

/** One field: a farm if there is room for one, and something that grows in rows or grazes. */
export function field(l: Lot): void {
  const { rng } = l;
  farmyard(l);
  const [ux, uz] = grain(l);
  const lie = yawAlong(ux, uz);
  const roll = rng.next();
  const sow = (key: ArchKey, tints: readonly number[], x: number, z: number, lo = 0.94, hi = 1.06): void => {
    const s = rng.range(lo, hi);
    l.put(key, x, z, lie + (rng.chance(0.5) ? Math.PI : 0), rng.pick(tints), s, s, s, false);
  };
  const people = (n: number): void => l.scatter('farmer', n, DRESS, 0.95, 1.05, 0.2);
  if (l.block.area < 2200 || roll < 0.24) return pasture(l, false);
  stacks(l, roll < 0.46 ? 1500 : 2200);
  if (roll < 0.46) {
    // Half of it is mown, with the bales still lying there.
    people(2);
    const lanes = new Lanes(l, 4.8);
    const mown = rng.range(0.3, 0.6);
    const total = (l.z1 - l.z0 + l.x1 - l.x0) / 8;
    rows(l, 4.8, 4.5, 1.6, (x, z, row, k) => {
      if (row < total * mown) {
        if (row % 2 === 0 && k % 2 === 0 && rng.chance(0.75)) sow('bale', STRAW, x, z);
      } else if (row % 5 !== 4) sow('wheat', WHEAT, x, z);
      else lanes.add(x, z, row, k);
    });
    lanes.drive('harvester', 'tractor');
    return;
  }
  if (roll < 0.6) {
    l.scatter('scarecrow', 2, DRESS);
    people(2);
    const lanes = new Lanes(l, 4.6);
    rows(l, 4.6, 4.2, 1.4, (x, z, row, k) => {
      if (row % 5 !== 4) sow('corn', CORN, x, z);
      else lanes.add(x, z, row, k);
    });
    lanes.drive('tractor');
    return;
  }
  if (roll < 0.74) {
    // Vegetables in beds of two rows, and the water for them.
    l.scatter('sprinkler', Math.max(1, Math.round(l.block.area / 11000)), [0xffffff], 1, 1, 0.5);
    l.scatter('scarecrow', 2, DRESS);
    people(4);
    const lanes = new Lanes(l, 2.6);
    l.scatter('crate', 5, [0xffffff], 0.7, 0.9);
    const squash = rng.chance(0.4);
    rows(l, 2.6, 2.2, 0.7, (x, z, row, k) => {
      if (row % 12 === 4) lanes.add(x, z, row, k);
      if (row % 6 > 1) return;
      if (squash && row % 12 > 5) sow('pumpkin', [0xe88a34, 0xf09a3e, 0xd97a2c], x, z, 0.7, 1.2);
      else sow('cabbage', [0x9cc46a, 0x86b45c, 0xb9a3c9], x, z, 0.85, 1.15);
    });
    lanes.drive('tractor');
    return;
  }
  if (roll < 0.82) {
    l.scatter('beehive', 4, [0xf4d35e, 0xf6efe0]);
    people(2);
    return rows(l, 4.4, 3.2, 1.2, (x, z, row) => {
      if (row % 5 < 2) sow('sunflower', [0xf4c430, 0xf7cf4a], x, z);
      else if (row % 5 === 3 && rng.chance(0.3)) sow('bloom', PETALS, x, z);
    });
  }
  if (roll < 0.92) {
    people(3);
    l.scatter('crate', 8, [0xffffff], 0.7, 0.9);
    l.scatter('trailer', 1, MACHINES);
    herd(l, rng.pick(['hen', 'sheep'] as const), 8, rng.range(l.x0, l.x1), rng.range(l.z0, l.z1), 10);
    const lanes = new Lanes(l, 7.2);
    rows(l, 7.2, 6.6, 1.5, (x, z, row, k) => {
      if (row % 6 !== 5) sow('appletree', GREENS, x, z, 0.85, 1.1);
      else lanes.add(x, z, row, k);
    });
    lanes.drive('tractor');
    return;
  }
  people(4);
  l.scatter('barrel', 5, [0x9d6b45]);
  l.scatter('crate', 5, [0xffffff], 0.7, 0.9);
  const lanes = new Lanes(l, 5);
  rows(l, 5, 4.4, 1.2, (x, z, row, k) => {
    if (row % 5 < 3) sow('vine', GREENS, x, z);
    else if (row % 5 === 3) lanes.add(x, z, row, k);
    else if (rng.chance(0.35)) sow('bloom', PETALS, x, z);
  });
  lanes.drive('tractor');
}

/** Open grass. Most of what grows there comes from `wild`. */
export function meadow(l: Lot): void {
  if (l.rng.chance(0.4)) farmyard(l);
  pasture(l, true);
}

/** Now and then somebody has pitched a tent far from everything: a fire, something to sit on, and their things. */
export function camp(l: Lot, chance: number): void {
  const { rng } = l;
  if (l.block.area < 2500 || !rng.chance(chance)) return;
  for (let t = 0; t < 16; t++) {
    const x = rng.range(l.x0, l.x1);
    const z = rng.range(l.z0, l.z1);
    // Out of sight of the road.
    if (l.room(x, z) < 14 || !l.place('campfire', x, z, 0, 1, 0xffffff)) continue;
    const from = rng.range(0, 6.283);
    const round = (key: ArchKey, a: number, d: number, tint: number, s = 1): boolean => l.place(key, x + Math.cos(from + a) * d, z + Math.sin(from + a) * d, -Math.cos(from + a), -Math.sin(from + a), tint, s, s, s, 0.1);
    const n = 1 + rng.int(3);
    const cloth = [0xe98a3c, 0x2f8f9d, 0xd9574a, 0x6f9f4a, 0xf0c04a] as const;
    for (let k = 0; k < n; k++) {
      const a = (k * 6.283) / Math.max(3, n);
      // The entrance is on its narrow side, which looks at the fire.
      const px = x + Math.cos(from + a) * 5;
      const pz = z + Math.sin(from + a) * 5;
      l.place('tent', px, pz, -Math.sin(from + a), Math.cos(from + a), rng.pick(cloth), 1, 1, 1, 0.1);
      round('backpack', a + 0.55, 4.2, rng.pick(cloth));
    }
    // Some prefer a proper bed.
    if (rng.chance(0.4)) round('caravan', 3.6, 8, paint(rng, 'caravan'));
    round('log', 1.05, 2.3, 0xa9744a, 0.7);
    round('log', 3.1, 2.3, 0xa9744a, 0.7);
    for (const a of [0.1, 2.1, 4.2, 5.3]) if (rng.chance(0.7)) round('person', a, 1.7, rng.pick(cloth));
    round('crate', 5.0, 3.6, 0x8fc7d6, 0.45);
    if (rng.chance(0.6)) round('washline', 5.6, 7, 0xf2b8c6);
    if (rng.chance(0.5)) round('bike', 2.6, 6.4, rng.pick(cloth));
    return;
  }
}
