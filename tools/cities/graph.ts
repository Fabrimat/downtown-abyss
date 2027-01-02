/**
 * The streets of a real city as a drawing of lines that never cross, in the way the plan of the game wants it:
 * no short stumps, no dead ends, at most four roads at a junction, and one road where the map has two carriageways.
 * Where a place is wanted exactly as it is, all of that may stay, as long as cars and pavements still fit.
 */

export type XZ = [number, number];

export interface Knot {
  x: number;
  z: number;
  /** 0 is free. The higher, the less it may move: on the frame, at its corners, where the frame meets the water. */
  fixed: number;
}

export type Kind = 'street' | 'edge' | 'shore' | 'open' | 'rail';

export interface Edge {
  a: Knot;
  b: Knot;
  pts: XZ[];
  kind: Kind;
  /** How important a street is. */
  rank: number;
  /** It stands for two carriageways. */
  double?: boolean;
  /** Drawn by hand: the blocks beside it may be as narrow as they like. */
  own?: boolean;
}

/** One block: its lines in order, with the block on the right hand side. */
export type Ring = { e: Edge; ahead: boolean }[];

export const dist = (a: XZ, b: XZ): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function lengthOf(p: readonly XZ[]): number {
  let n = 0;
  for (let k = 1; k < p.length; k++) n += dist(p[k - 1]!, p[k]!);
  return n;
}

/** Metres from a place to a line. */
export function away(p: readonly XZ[], x: number, z: number): number {
  let best = Infinity;
  for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1]!;
    const dx = p[k]![0] - ax;
    const dz = p[k]![1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

export function inside(p: readonly XZ[], x: number, z: number): boolean {
  let r = false;
  for (let k = 0, j = p.length - 1; k < p.length; j = k++) {
    const [ax, az] = p[k]!;
    const [bx, bz] = p[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) r = !r;
  }
  return r;
}

/** Twice the signed area: above zero when the inside is on the right hand side. */
export function area2(p: readonly XZ[]): number {
  let n = 0;
  for (let k = 0; k < p.length; k++) {
    const a = p[k]!;
    const b = p[(k + 1) % p.length]!;
    n += a[0] * b[1] - b[0] * a[1];
  }
  return n;
}

/** West, north, east and south of a line. */
function around({ pts }: Edge): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of pts) {
    if (x < box[0]) box[0] = x;
    if (z < box[1]) box[1] = z;
    if (x > box[2]) box[2] = x;
    if (z > box[3]) box[3] = z;
  }
  return box;
}

/** Leaves out corners that are less than `by` metres off a straight line. */
export function simplify(p: readonly XZ[], by: number): XZ[] {
  if (p.length < 3) return p.slice();
  let far = 0;
  let at = 0;
  for (let k = 1; k < p.length - 1; k++) {
    const d = away([p[0]!, p[p.length - 1]!], p[k]![0], p[k]![1]);
    if (d > far) {
      far = d;
      at = k;
    }
  }
  if (far < by) return [p[0]!, p[p.length - 1]!];
  return [...simplify(p.slice(0, at + 1), by).slice(0, -1), ...simplify(p.slice(at), by)];
}

/** A line as it was, and two moments: its last change, and when it was compared with all others. */
interface Seen {
  a: Knot;
  b: Knot;
  pts: XZ[];
  box: [number, number, number, number];
  changed: number;
  done: number;
}

/** Junctions closer than this become one. */
const CLOSE = 15;
/** A block narrower than this is the space between two carriageways, and so is one without houses up to the second width. */
const THIN = 9.5;
const STRIP = 22;
/** A street from a junction to the water may be this short. */
const BANK = 9.5;
/** A block with fewer square metres than this belongs to the one beside it. */
const CRUMB = 40;
/** Cosine of the smallest angle between two streets. */
const SHARP = 0.93;
/** Where streets stay as they are: how close junctions may be, how narrow a strip between two carriageways, and metres that a dead end needs. */
const NEAR = 9.5;
const NARROW = 5;
/** The same beside a street that was drawn by hand. */
const TIGHT = 7;
const STUB = 16;
/** Where all streets stay but two carriageways become one: a strip without houses lies between two streets if it is wider than this. The beds of a small round square are 13. */
const LANES = 12;
/** Two streets between the same junctions are two carriageways, and not one street that the map has twice, if they lie so far apart. */
const TWO = 5;
/** In a city with such places, everywhere: how sharp a corner, and how many roads at one junction. */
const POINTED = 0.985;
const ARMS = 6;

export class Graph {
  edges: Edge[] = [];
  readonly log: string[] = [];

  /** `built` tells whether there are houses in an outline. */
  private readonly built: (p: readonly XZ[]) => boolean;
  /** Is there water inside, with bridges over it? Then streets may run close to it and across. */
  private readonly rivers: boolean;
  /** Do the streets stay as they are at this place? */
  private readonly exact: (x: number, z: number) => boolean;
  /** May junctions have many roads and sharp corners everywhere? */
  private readonly free: boolean;
  /** Do all streets stay at this place, but two carriageways become one? */
  private readonly faithful: (x: number, z: number) => boolean;

  constructor(built: (p: readonly XZ[]) => boolean, rivers = false, exact: (x: number, z: number) => boolean = () => false, free = false, faithful = exact) {
    this.built = built;
    this.rivers = rivers;
    this.exact = exact;
    this.free = free;
    this.faithful = faithful;
  }

  /** The same for a whole line: both of its ends. */
  private kept(e: Edge, at = this.faithful): boolean {
    return at(e.a.x, e.a.z) && at(e.b.x, e.b.z);
  }

  add(a: Knot, b: Knot, pts: XZ[], kind: Kind, rank: number): Edge {
    const e: Edge = { a, b, pts, kind, rank };
    e.pts[0] = [a.x, a.z];
    e.pts[e.pts.length - 1] = [b.x, b.z];
    this.edges.push(e);
    return e;
  }

  private drop(e: Edge, why?: string): void {
    this.edges.splice(this.edges.indexOf(e), 1);
    if (why) this.log.push(`${why} at ${e.pts[0]!.map(Math.round).join(',')}: street of ${lengthOf(e.pts).toFixed(0)} m left out`);
  }

  private at(): Map<Knot, Edge[]> {
    const m = new Map<Knot, Edge[]>();
    for (const e of this.edges) {
      for (const n of [e.a, e.b]) {
        const l = m.get(n);
        if (l) l.push(e);
        else m.set(n, [e]);
      }
    }
    return m;
  }

  /** Lines as they were when they were last compared with the others, and when that was. */
  private readonly seen = new WeakMap<Edge, Seen>();
  /** When a line last changed. */
  private latest = 0;

  /** Finds out which lines are not what they were. */
  private look(): Seen[] {
    const tick = this.latest + 1;
    return this.edges.map((e) => {
      const old = this.seen.get(e);
      if (old && old.a === e.a && old.b === e.b && old.pts.length === e.pts.length && old.pts.every((q, k) => q === e.pts[k])) return old;
      const now = { a: e.a, b: e.b, pts: e.pts.slice(), box: around(e), changed: tick, done: 0 };
      this.latest = tick;
      this.seen.set(e, now);
      return now;
    });
  }

  /** Makes a junction wherever two lines cross. */
  cross(): boolean {
    let found = false;
    let now = this.look();
    for (let i = 0; i < this.edges.length; i++) {
      const one = now[i]!;
      const fresh = one.changed > one.done;
      let hit: ReturnType<Graph['meet']> = null;
      let j = i;
      if (fresh || one.done < this.latest) {
        const p = one.box;
        while (!hit && ++j < now.length) {
          const two = now[j]!;
          if (!fresh && two.changed < one.done) continue;
          const q = two.box;
          if (p[2] < q[0] || q[2] < p[0] || p[3] < q[1] || q[3] < p[1]) continue;
          hit = this.meet(this.edges[i]!, this.edges[j]!);
        }
      }
      if (!hit) {
        one.done = this.latest + 0.5;
        continue;
      }
      const [e, f] = [this.edges[i]!, this.edges[j]!];
      const n: Knot = { x: hit.x, z: hit.z, fixed: this.rivers && (e.kind === 'shore' || f.kind === 'shore') ? 2 : Math.max(e.kind === 'street' ? 0 : 1, f.kind === 'street' ? 0 : 1) };
      this.split(e, hit.k, n);
      this.split(f, hit.q, n);
      found = true;
      now = this.look();
      i = -1;
    }
    return found;
  }

  private meet(e: Edge, f: Edge): { x: number; z: number; k: number; q: number } | null {
    for (let k = 1; k < e.pts.length; k++) {
      const [ax, az] = e.pts[k - 1]!;
      const [bx, bz] = e.pts[k]!;
      for (let q = 1; q < f.pts.length; q++) {
        const [cx, cz] = f.pts[q - 1]!;
        const [dx, dz] = f.pts[q]!;
        if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx) || Math.max(az, bz) < Math.min(cz, dz) || Math.max(cz, dz) < Math.min(az, bz)) continue;
        const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
        if (den === 0) continue;
        const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
        const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        // Where both end anyway.
        if ([e.a, e.b].some((n) => (n === f.a || n === f.b) && Math.hypot(n.x - x, n.z - z) < 0.05)) continue;
        return { x, z, k, q };
      }
    }
    return null;
  }

  /** Divides a line at a knot that lies on its piece `k`. */
  split(e: Edge, k: number, n: Knot): void {
    const p: XZ = [n.x, n.z];
    const head = [...e.pts.slice(0, k), p];
    const tail = [p, ...e.pts.slice(k)];
    if (lengthOf(head) < 0.05 || lengthOf(tail) < 0.05) {
      // It crosses right at one end: that end is the knot.
      const end = lengthOf(head) < 0.05 ? e.a : e.b;
      this.join(end, n);
      return;
    }
    const b = e.b;
    e.b = n;
    e.pts = head;
    const t = this.add(n, b, tail, e.kind, e.rank);
    if (e.double) t.double = true;
    if (e.own) t.own = true;
  }

  /** Everything that ended at `from` ends at `to`. */
  private join(from: Knot, to: Knot): void {
    to.fixed = Math.max(to.fixed, from.fixed);
    for (const e of this.edges) {
      if (e.a === from) {
        e.a = to;
        e.pts[0] = [to.x, to.z];
      }
      if (e.b === from) {
        e.b = to;
        e.pts[e.pts.length - 1] = [to.x, to.z];
      }
    }
    this.edges = this.edges.filter((e) => e.a !== e.b || lengthOf(e.pts) > 60);
  }

  /** Two knots become one, where the less movable of them is, or in the middle. */
  private contract(e: Edge): void {
    this.edges.splice(this.edges.indexOf(e), 1);
    this.weld(e.a, e.b);
  }

  private weld(a: Knot, b: Knot): void {
    const [from, to] = a.fixed > b.fixed ? [b, a] : [a, b];
    if (from.fixed === to.fixed && to.fixed < 2) {
      to.x = (from.x + to.x) / 2;
      to.z = (from.z + to.z) / 2;
    }
    this.join(from, to);
    // Those that ended there already move with it. Corners right beside it would make a kink.
    for (const q of this.edges) {
      if (q.a === to) q.pts[0] = [to.x, to.z];
      if (q.b === to) q.pts[q.pts.length - 1] = [to.x, to.z];
      if (q.kind !== 'street' || (q.a !== to && q.b !== to)) continue;
      const last = q.pts.length - 1;
      q.pts = q.pts.filter((p, k) => k === 0 || k === last || dist(p, [to.x, to.z]) > 9);
    }
  }

  /** Where only two streets meet there is no junction. */
  private melt(): boolean {
    for (const [n, l] of this.at()) {
      if (l.length !== 2 || n.fixed > 0) continue;
      const [e, f] = l as [Edge, Edge];
      if (e === f || e.kind !== f.kind) continue;
      const head = e.b === n ? e.pts : e.pts.slice().reverse();
      const tail = f.a === n ? f.pts : f.pts.slice().reverse();
      const [a, b] = [e.b === n ? e.a : e.b, f.a === n ? f.b : f.a];
      if (a === b) continue;
      const long = lengthOf(e.pts) > lengthOf(f.pts) ? e : f;
      this.drop(e);
      this.drop(f);
      const m = this.add(a, b, [...head, ...tail.slice(1)], e.kind, long.rank);
      if (long.double) m.double = true;
      if (long.own) m.own = true;
      return true;
    }
    return false;
  }

  /** Streets that lead nowhere. */
  private prune(): boolean {
    const at = this.at();
    const dead = this.edges.find((e) => e.kind === 'street' && [e.a, e.b].some((n) => at.get(n)!.length === 1) && !(this.kept(e) && lengthOf(e.pts) > STUB));
    if (dead) this.drop(dead, lengthOf(dead.pts) > 60 ? 'dead end' : undefined);
    return !!dead;
  }

  /** The closest junctions first. */
  private gather(): boolean {
    let best: Edge | null = null;
    let least = CLOSE;
    const own = new Set(this.edges.flatMap((e) => (e.own ? [e.a, e.b] : [])));
    for (const e of this.edges) {
      const n = lengthOf(e.pts);
      if (n >= (own.has(e.a) || own.has(e.b) ? TIGHT : NEAR) && this.kept(e)) continue;
      const free = e.kind === 'street' || e.kind === 'edge';
      if (this.rivers && (e.a.fixed > 1 || e.b.fixed > 1) && n >= BANK) continue;
      if (!free || n >= least || (e.a.fixed > 1 && e.b.fixed > 1) || e.a === e.b) continue;
      least = n;
      best = e;
    }
    if (best) this.contract(best);
    return !!best;
  }

  /** Two carriageways become one street. */
  private narrow(): boolean {
    for (const ring of this.blocks()) {
      const p = outline(ring);
      const streets = ring.map((s) => s.e).filter((e) => e.kind === 'street');
      let around = 0;
      for (const { e } of ring) around += lengthOf(e.pts);
      const wide = area2(p) / around;
      if (this.rivers && ring.some(({ e }) => e.kind === 'shore')) continue;
      if (streets.length === 0 || wide > STRIP || (wide > THIN && this.built(p))) continue;
      if (wide > NARROW && ring.every(({ e }) => this.kept(e, this.exact))) continue;
      if (wide > LANES && ring.every(({ e }) => this.kept(e))) continue;
      if (ring.some(({ e }) => e.own)) continue;
      if (ring.length > 2) {
        const short = streets.filter((e) => e.a !== e.b && (e.a.fixed < 2 || e.b.fixed < 2)).sort((a, b) => lengthOf(a.pts) - lengthOf(b.pts))[0];
        if (short && lengthOf(short.pts) < 24) {
          this.contract(short);
          return true;
        }
      }
      if (ring.length > 2 && this.across(ring)) return true;
      const [least, ...rest] = streets.sort((a, b) => a.rank - b.rank || lengthOf(b.pts) - lengthOf(a.pts));
      for (const e of rest) if (e.rank === least!.rank) e.double = true;
      this.drop(least!, ring.length > 2 ? 'thin block' : undefined);
      return true;
    }
    return false;
  }

  /** A street that only reaches one of two carriageways reaches both from now on. */
  private across(ring: Ring): boolean {
    let best: { n: Knot; e: Edge; k: number; x: number; z: number; d: number } | null = null;
    for (const s of ring) {
      const n = s.ahead ? s.e.a : s.e.b;
      if (n.fixed > 1) continue;
      for (const { e } of ring) {
        if (e.a === n || e.b === n || e.kind !== 'street') continue;
        for (let k = 1; k < e.pts.length; k++) {
          const [a, b] = [e.pts[k - 1]!, e.pts[k]!];
          const q = Math.min(1, Math.max(0, ((n.x - a[0]) * (b[0] - a[0]) + (n.z - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1)));
          const [x, z] = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
          const d = Math.hypot(x - n.x, z - n.z);
          if (d < (best?.d ?? 26)) best = { n, e, k, x, z, d };
        }
      }
    }
    if (!best) return false;
    const { n, e, k, x, z } = best;
    const end = Math.hypot(e.a.x - x, e.a.z - z) < 10 ? e.a : Math.hypot(e.b.x - x, e.b.z - z) < 10 ? e.b : null;
    const m: Knot = end ?? { x, z, fixed: 0 };
    if (!end) this.split(e, k, m);
    this.weld(n, m);
    return true;
  }

  /** Too many streets at one place, or two that leave it side by side. */
  private open(): boolean {
    for (const [n, l] of this.at()) {
      const roads = l.filter((e) => e.kind === 'street');
      const worst = (some: Edge[]): Edge => some.sort((a, b) => a.rank - b.rank || lengthOf(a.pts) - lengthOf(b.pts))[0]!;
      if (roads.length > (this.free ? ARMS : 4)) {
        this.drop(worst(roads), 'too many streets');
        return true;
      }
      const ways = l.map((e): [Edge, number, number] => {
        const p = e.a === n ? e.pts : e.pts.slice().reverse();
        const d = dist(p[0]!, p[1]!) || 1;
        return [e, (p[1]![0] - p[0]![0]) / d, (p[1]![1] - p[0]![1]) / d];
      });
      for (let i = 0; i < ways.length; i++) {
        for (let j = i + 1; j < ways.length; j++) {
          const [e, ax, az] = ways[i]!;
          const [f, bx, bz] = ways[j]!;
          if (ax * bx + az * bz < (this.free ? POINTED : SHARP)) continue;
          const some = [e, f].filter((q) => q.kind === 'street');
          if (some.length === 0 || (this.rivers && (e.kind === 'shore' || f.kind === 'shore'))) continue;
          const less = worst(some);
          const more = less === e ? f : e;
          // The other carriageway stands for both.
          const mid = less.pts.length > 2 ? less.pts[less.pts.length >> 1]! : ([(less.a.x + less.b.x) / 2, (less.a.z + less.b.z) / 2] as XZ);
          if (some.length === 2 && [more.a, more.b].every((q) => q === less.a || q === less.b) && away(more.pts, ...mid) > TWO) more.double = true;
          this.drop(less, 'sharp corner');
          return true;
        }
      }
    }
    return false;
  }

  /** Only what hangs together with the frame. */
  private whole(): boolean {
    const at = this.at();
    const seen = new Set<Knot>();
    const todo = this.edges.filter((e) => e.kind !== 'street').map((e) => e.a);
    while (todo.length > 0) {
      const n = todo.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      for (const e of at.get(n)!) todo.push(e.a, e.b);
    }
    const lost = this.edges.filter((e) => !seen.has(e.a));
    for (const e of lost) this.drop(e, 'not connected');
    return lost.length > 0;
  }

  /** Ends of a bank that stick out of the frame, and banks that cut off next to nothing. */
  private trim(): boolean {
    const at = this.at();
    const stub = this.edges.find((e) => e.kind === 'shore' && [e.a, e.b].some((n) => at.get(n)!.length === 1));
    const crumbs = stub ? [] : this.blocks().filter((r) => Math.abs(area2(outline(r))) / 2 < CRUMB);
    const bank = stub ?? crumbs.flatMap((r) => r.map((s) => s.e)).find((e) => e.kind === 'shore');
    if (!bank) return false;
    this.drop(bank);
    // Without the bank it may be an ordinary bend of a street.
    for (const n of [bank.a, bank.b]) if (at.get(n)!.every((e) => e === bank || e.kind === 'street')) n.fixed = 0;
    return true;
  }

  /** Until nothing is left to do. */
  tidy(): void {
    for (let guard = 0; guard < 20000; guard++) {
      if (this.cross() || this.prune() || this.melt() || this.gather()) continue;
      for (const e of this.edges) if (e.kind === 'street') e.pts = simplify(e.pts, 0.8);
      if (this.whole() || this.narrow() || this.open()) continue;
      if (this.cross() || (this.rivers && this.trim())) continue;
      return;
    }
    throw new Error('the streets do not come to rest');
  }

  /** All blocks between the lines. */
  blocks(): Ring[] {
    interface Half { e: Edge; ahead: boolean; turn: number; back: number }
    const out = new Map<Knot, Half[]>();
    const halves: Half[] = [];
    for (const e of this.edges) {
      for (const ahead of [true, false]) {
        const p = ahead ? e.pts : e.pts.slice().reverse();
        const n = p.length;
        const h: Half = { e, ahead, turn: Math.atan2(p[1]![1] - p[0]![1], p[1]![0] - p[0]![0]), back: Math.atan2(p[n - 2]![1] - p[n - 1]![1], p[n - 2]![0] - p[n - 1]![0]) };
        halves.push(h);
        const from = ahead ? e.a : e.b;
        const l = out.get(from);
        if (l) l.push(h);
        else out.set(from, [h]);
      }
    }
    const used = new Set<Half>();
    const rings: Ring[] = [];
    for (const first of halves) {
      if (used.has(first)) continue;
      const ring: Ring = [];
      let h = first;
      while (!used.has(h)) {
        used.add(h);
        ring.push({ e: h.e, ahead: h.ahead });
        // The sharpest way to the right: the next one before the way back.
        const { back } = h;
        let best = Infinity;
        let next = h;
        for (const o of out.get(h.ahead ? h.e.b : h.e.a)!) {
          let d = back - o.turn;
          while (d <= 1e-9) d += Math.PI * 2;
          if (d < best) {
            best = d;
            next = o;
          }
        }
        h = next;
      }
      if (area2(outline(ring)) > 0) rings.push(ring);
    }
    return rings;
  }
}

export function outline(ring: Ring): XZ[] {
  return ring.flatMap(({ e, ahead }) => (ahead ? e.pts : e.pts.slice().reverse()).slice(0, -1));
}
