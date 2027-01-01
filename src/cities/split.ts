/**
 * Upright walls in the net of heights. The ground is flat triangles between places 7 metres apart, so it can only be a
 * slope. Where a wall goes through a triangle this cuts it in two, and each part goes on as if the ground on its side went
 * on beyond the wall: a place of the net then has one height for either side. Around the end of a wall the two are the same
 * ground again, so there the wall gets lower until nothing is left of it.
 */
type XZ = [x: number, z: number];

export interface Net {
  x: number;
  z: number;
  /** Metres between two places, how many there are to the east, and to the south. */
  step: number;
  wide: number;
  high: number;
}

/** Walls of a map: for each of them how many sides it meets, then which ones and where, in hundredths. After that the heights that the cut triangles need, in tenths of a metre. All as differences to the one before. */
export interface Packed { sides: number[]; heights: number[] }

/** Where a wall meets a side of a triangle: which one, and how far along it, 0 to 1. */
export interface Meet { side: number; t: number; x: number; z: number }
interface Corner { x: number; z: number }
/** A part of a triangle. `ids` are the numbers of the heights that make its plane, for the three places of the triangle. */
export interface Piece { corners: Corner[]; walls: boolean[]; ids: [number, number, number] }

/** A wall stays so far from the places of the net, as a part of the way to the next one, and two walls so far from each other. */
const CLEAR = 0.04;
const ASIDE = 0.15;

const cross = (ax: number, az: number, bx: number, bz: number, x: number, z: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);

export class Split {
  readonly net: Net;
  readonly walls: Meet[][] = [];
  readonly pieces = new Map<number, Piece[]>();
  /** Neighbours in the net with a wall in between, to the east and to the south, and pairs of heights that are neighbours instead. */
  readonly east: Uint8Array;
  readonly south: Uint8Array;
  links: [number, number][] = [];
  /** Heights in all: one for each place of the net, and those that a place has for the other side of a wall. */
  size: number;
  /** The place of the net that each of the added heights belongs to. */
  of: number[] = [];
  private readonly met = new Map<number, Meet[]>();
  private readonly chords = new Map<number, [Meet, Meet][]>();

  constructor(net: Net) {
    this.net = net;
    this.size = net.wide * net.high;
    this.east = new Uint8Array(this.size);
    this.south = new Uint8Array(this.size);
  }

  /** The three places of a triangle, clockwise from above. */
  nodes(tri: number): [number, number, number] {
    const [a, w] = [tri >> 1, this.net.wide];
    return tri & 1 ? [a, a + w + 1, a + w] : [a, a + 1, a + w + 1];
  }

  place(node: number): XZ {
    const { x, z, step, wide } = this.net;
    return [x + (node % wide) * step, z + Math.floor(node / wide) * step];
  }

  /** The two places of a side, and the triangles that share it. */
  private ends(side: number): [number, number] {
    const a = Math.floor(side / 3);
    return [a, a + [1, this.net.wide, this.net.wide + 1][side % 3]!];
  }
  private sharing(side: number): [number, number] {
    const [a, w] = [Math.floor(side / 3), this.net.wide];
    return side % 3 === 0 ? [a * 2, (a - w) * 2 + 1] : side % 3 === 1 ? [a * 2 + 1, (a - 1) * 2] : [a * 2, a * 2 + 1];
  }

  /** Where a line meets the sides of the triangles, without those that it only touches, and null wherever it is beyond the net. */
  private meets(line: readonly XZ[]): (Meet | null)[] {
    const { x: x0, z: z0, step, wide, high } = this.net;
    const out: (Meet | null)[] = [];
    for (let k = 1; k < line.length; k++) {
      const [ax, az] = [(line[k - 1]![0] - x0) / step, (line[k - 1]![1] - z0) / step];
      const [bx, bz] = [(line[k]![0] - x0) / step, (line[k]![1] - z0) / step];
      const here: [number, number, number][] = [];
      for (const [kind, p, q] of [[1, ax, bx], [0, az, bz], [2, ax - az, bx - bz]] as const) {
        for (let n = Math.floor(Math.min(p, q)) + 1; n <= Math.floor(Math.max(p, q)); n++) here.push([(n - p) / (q - p), kind, n]);
      }
      for (const [f, kind, n] of here.sort((a, b) => a[0] - b[0])) {
        const [u, v] = [ax + (bx - ax) * f, az + (bz - az) * f];
        const [i, j] = kind === 1 ? [n, Math.floor(v)] : kind === 0 ? [Math.floor(u), n] : [Math.floor(u), Math.floor(u) - n];
        if (i < 1 || j < 1 || i > wide - 3 || j > high - 3) {
          out.push(null);
          continue;
        }
        const t = Math.round(Math.min(1 - CLEAR, Math.max(CLEAR, kind === 1 ? v - j : u - i)) * 100) / 100;
        const side = (j * wide + i) * 3 + kind;
        if (out[out.length - 1]?.side === side) out.pop();
        else out.push(this.meet(side, t));
      }
    }
    return out;
  }

  /** Adds a wall, but not where `barred` says no to a place of the net beside it, where `free` says no to a place on it, or where it would touch another wall. */
  add(line: readonly XZ[], barred: (node: number) => boolean, free: (x: number, z: number) => boolean = () => true): Meet[][] {
    const done: Meet[][] = [];
    let run: Meet[] = [];
    const end = (): void => {
      if (run.length > 2) {
        done.push(run);
        this.walls.push(run);
      } else {
        // Too short: as if it had never been there.
        for (const m of run) this.met.set(m.side, this.met.get(m.side)!.filter((o) => o !== m));
        for (const [tri, all] of this.chords) if (all.some(([a]) => run.includes(a))) this.chords.set(tri, all.filter(([a]) => !run.includes(a)));
      }
      run = [];
    };
    for (const m of this.meets(line)) {
      if (!m) {
        end();
        continue;
      }
      const last = run[run.length - 1];
      const tri = last && this.sharing(last.side).find((t) => this.sharing(m.side).includes(t));
      const chords = tri === undefined ? [] : this.chords.get(tri) ?? [];
      const over = last && chords.some(([a, b]) => cross(a.x, a.z, b.x, b.z, last.x, last.z) * cross(a.x, a.z, b.x, b.z, m.x, m.z) < 0 && cross(last.x, last.z, m.x, m.z, a.x, a.z) * cross(last.x, last.z, m.x, m.z, b.x, b.z) < 0);
      const held = last && [0.25, 0.5, 0.75].some((f) => !free(last.x + (m.x - last.x) * f, last.z + (m.z - last.z) * f));
      if (last && (tri === undefined || over || held)) end();
      if (!free(m.x, m.z) || this.ends(m.side).some(barred) || this.met.get(m.side)?.some((o) => Math.abs(o.t - m.t) < ASIDE || run.includes(o))) {
        end();
        continue;
      }
      if (run.length > 0) this.chords.set(tri!, [...chords, [run[run.length - 1]!, m]]);
      this.met.set(m.side, [...(this.met.get(m.side) ?? []), m]);
      run.push(m);
    }
    end();
    return done;
  }

  /** The numbers of all heights that the cut triangles need, in the order in which they come. */
  private needed(): number[] {
    return [...new Set([...this.pieces.values()].flatMap((all) => all.flatMap((p) => p.ids)))];
  }

  pack(h: ArrayLike<number>): Packed {
    let [side, high] = [0, 0];
    const sides = this.walls.flatMap((w) => [w.length, ...w.flatMap((m) => {
      const more = m.side - side;
      side = m.side;
      return [more, Math.round(m.t * 100)];
    })]);
    return { sides, heights: this.needed().map((n) => {
      const v = Math.round(h[n]! * 10);
      const more = v - high;
      high = v;
      return more;
    }) };
  }

  /** The strips of a map, see `pack`. */
  static unpack(net: Net, { sides, heights }: Packed): number[][] {
    const split = new Split(net);
    let side = 0;
    for (let k = 0; k < sides.length; ) {
      const wall: Meet[] = [];
      for (let n = sides[k++]!; n > 0; n--) {
        side += sides[k++]!;
        wall.push(split.meet(side, sides[k++]! / 100));
      }
      wall.forEach((m, q) => {
        split.met.set(m.side, [...(split.met.get(m.side) ?? []), m]);
        const last = wall[q - 1];
        if (!last) return;
        const tri = split.sharing(last.side).find((t) => split.sharing(m.side).includes(t))!;
        split.chords.set(tri, [...(split.chords.get(tri) ?? []), [last, m]]);
      });
      split.walls.push(wall);
    }
    split.finish();
    const h: number[] = [];
    let high = 0;
    split.needed().forEach((n, k) => (h[n] = (high += heights[k]!) / 10));
    return split.strips(h);
  }

  private meet(side: number, t: number): Meet {
    const [[ax, az], [bx, bz]] = this.ends(side).map((n) => this.place(n)) as [XZ, XZ];
    return { side, t, x: Math.round((ax + (bx - ax) * t) * 100) / 100, z: Math.round((az + (bz - az) * t) * 100) / 100 };
  }

  /** Cuts the triangles, and finds out which parts are the same ground. */
  finish(): void {
    const { wide, high } = this.net;
    const first = wide * high;
    this.pieces.clear();
    this.links = [];
    this.of = [];
    this.east.fill(0);
    this.south.fill(0);
    const root: number[] = [];
    const owner: number[] = [];
    const find = (n: number): number => {
      if (n < first) return n;
      while (root[n - first] !== n) {
        n = root[n - first]!;
        if (n < first) return n;
      }
      return n;
    };
    const join = (a: number, b: number): void => {
      const [p, q] = [find(a), find(b)];
      if (p !== q) root[Math.max(p, q) - first] = Math.min(p, q);
    };
    for (const [tri, chords] of [...this.chords].sort((a, b) => a[0] - b[0])) {
      if (chords.length === 0) continue;
      const nodes = this.nodes(tri);
      const at = nodes.map((n) => { const [x, z] = this.place(n); return { x, z }; });
      const outline: Corner[] = [];
      for (let k = 0; k < 3; k++) {
        const a = at[k]!;
        const pair = [nodes[k]!, nodes[(k + 1) % 3]!];
        const on = chords.flat().filter((m) => this.ends(m.side).every((n) => pair.includes(n)));
        outline.push(a, ...on.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z)));
      }
      let parts: { corners: Corner[]; walls: boolean[] }[] = [{ corners: outline, walls: outline.map(() => false) }];
      for (const [a, b] of chords) {
        parts = parts.flatMap((p) => {
          const [i, j] = [p.corners.indexOf(a), p.corners.indexOf(b)].sort((u, v) => u - v) as [number, number];
          if (i < 0) return [p];
          return [
            { corners: p.corners.slice(i, j + 1), walls: [...p.walls.slice(i, j), true] },
            { corners: [...p.corners.slice(j), ...p.corners.slice(0, i + 1)], walls: [...p.walls.slice(j), ...p.walls.slice(0, i), true] },
          ];
        });
      }
      this.pieces.set(tri, parts.map((p) => ({
        ...p,
        ids: nodes.map((n, k) => {
          if (p.corners.includes(at[k]!)) return n;
          owner.push(n);
          root.push(first + root.length);
          return first + root.length - 1;
        }) as [number, number, number],
      })));
    }
    // Parts on both sides of a side of the net are the same ground, wherever no wall stands between them.
    const pairs: [number, number][] = [];
    for (const [side, met] of this.met) {
      if (met.length === 0) continue;
      const [a, b] = this.ends(side);
      if (side % 3 === 0) this.east[a] = 1;
      if (side % 3 === 1) this.south[a] = 1;
      const cuts = [0, ...met.map((m) => m.t).sort((p, q) => p - q), 1];
      for (let k = 1; k < cuts.length; k++) {
        const [one, other] = this.sharing(side).map((tri) => this.over(tri, a, b, (cuts[k - 1]! + cuts[k]!) / 2)) as [[number, number], [number, number]];
        join(one[0], other[0]);
        join(one[1], other[1]);
        if (side % 3 !== 2) pairs.push(one);
      }
    }
    // Sides without a wall of a triangle that has one.
    for (const tri of this.pieces.keys()) {
      const nodes = this.nodes(tri);
      for (let k = 0; k < 3; k++) {
        const [a, b] = [nodes[k]!, nodes[(k + 1) % 3]!].sort((p, q) => p - q) as [number, number];
        const kind = b - a === 1 ? 0 : b - a === wide ? 1 : 2;
        if (!this.met.get(a * 3 + kind)?.length) {
          const [one, other] = this.sharing(a * 3 + kind).map((t) => this.over(t, a, b, 0.5)) as [[number, number], [number, number]];
          join(one[0], other[0]);
          join(one[1], other[1]);
        }
        if (kind !== 2) for (const p of this.pieces.get(tri)!) pairs.push([p.ids[nodes.indexOf(a)]!, p.ids[nodes.indexOf(b)]!]);
      }
    }
    const numbers = new Map<number, number>();
    const final = (n: number): number => {
      const r = find(n);
      if (r < first) return r;
      if (!numbers.has(r)) {
        numbers.set(r, first + numbers.size);
        this.of.push(owner[r - first]!);
      }
      return numbers.get(r)!;
    };
    for (const all of this.pieces.values()) for (const p of all) p.ids = p.ids.map(final) as [number, number, number];
    this.links = pairs.map(([a, b]) => [final(a), final(b)]);
    this.size = first + numbers.size;
  }

  /** The heights of the two places of a side, for the part of a triangle that lies at `t` of it. */
  private over(tri: number, a: number, b: number, t: number): [number, number] {
    const pieces = this.pieces.get(tri);
    if (!pieces) return [a, b];
    const nodes = this.nodes(tri);
    const [[ax, az], [bx, bz]] = [this.place(a), this.place(b)];
    const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
    const p = this.best(pieces, x, z);
    return [p.ids[nodes.indexOf(a)]!, p.ids[nodes.indexOf(b)]!];
  }

  /** The part that a place is in, or closest to. */
  private best(pieces: readonly Piece[], x: number, z: number): Piece {
    const depth = ({ corners }: Piece): number => Math.min(...corners.map((c, k) => {
      const n = corners[(k + 1) % corners.length]!;
      return cross(c.x, c.z, n.x, n.z, x, z) / (Math.hypot(n.x - c.x, n.z - c.z) || 1);
    }));
    return pieces.length === 1 ? pieces[0]! : pieces.reduce((p, q) => (depth(q) > depth(p) ? q : p));
  }

  /** The three heights at a place and how much each of them counts, or null beyond the net. */
  at(x: number, z: number): [number, number][] | null {
    const { x: x0, z: z0, step, wide, high } = this.net;
    const [u, v] = [(x - x0) / step, (z - z0) / step];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || j < 0 || i >= wide - 1 || j >= high - 1) return null;
    const [fx, fz, tri] = [u - i, v - j, (j * wide + i) * 2 + (u - i > v - j ? 0 : 1)];
    const pieces = this.pieces.get(tri);
    const [a, b, c] = pieces ? this.best(pieces, x, z).ids : this.nodes(tri);
    return tri & 1 ? [[a, 1 - fz], [b, fx], [c, fz - fx]] : [[a, 1 - fx], [b, fx - fz], [c, fz]];
  }

  height(h: ArrayLike<number>, x: number, z: number): number {
    return (this.at(x, z) ?? []).reduce((sum, [k, f]) => sum + h[k]! * f, 0);
  }

  /** Does a wall stand between two places that are a few metres apart? */
  between([ax, az]: XZ, [bx, bz]: XZ): boolean {
    const { x: x0, z: z0, step, wide } = this.net;
    for (let i = Math.floor((Math.min(ax, bx) - x0) / step); i <= Math.floor((Math.max(ax, bx) - x0) / step); i++) {
      for (let j = Math.floor((Math.min(az, bz) - z0) / step); j <= Math.floor((Math.max(az, bz) - z0) / step); j++) {
        for (const half of [0, 1]) {
          for (const [p, q] of this.chords.get((j * wide + i) * 2 + half) ?? []) {
            if (cross(ax, az, bx, bz, p.x, p.z) * cross(ax, az, bx, bz, q.x, q.z) <= 0 && cross(p.x, p.z, q.x, q.z, ax, az) * cross(p.x, p.z, q.x, q.z, bx, bz) < 0) return true;
          }
        }
      }
    }
    return false;
  }

  /** The parts as the game wants them, see `stripOf` in src/sim/terrain.ts. */
  strips(h: ArrayLike<number>): number[][] {
    const out: number[][] = [];
    for (const [tri, pieces] of this.pieces) {
      const [a, b, c] = this.nodes(tri).map((n) => this.place(n)) as [XZ, XZ, XZ];
      const all = cross(...a, ...b, ...c);
      for (const { corners, walls, ids } of pieces) {
        // The wall comes first, from the first corner to the second.
        const from = Math.max(0, walls.indexOf(true));
        const n = corners.length;
        const turn = corners.map((_, k) => corners[(k + from) % n]!);
        const wall = walls.map((_, k) => walls[(k + from) % n]!);
        const at = ({ x, z }: Corner): number[] => {
          const [v, w] = [cross(...c, ...a, x, z) / all, cross(...a, ...b, x, z) / all];
          return [x, z, Math.round((h[ids[0]]! * (1 - v - w) + h[ids[1]]! * v + h[ids[2]]! * w) * 100) / 100];
        };
        for (let k = 1; k < n - 1; k++) {
          const [p, q, r] = [turn[0]!, turn[k]!, turn[k + 1]!];
          if (cross(p.x, p.z, q.x, q.z, r.x, r.z) < 0.02) continue;
          out.push([(k === 1 && wall[0] ? 1 : 0) + (wall[k] ? 2 : 0) + (k === n - 2 && wall[n - 1] ? 4 : 0), ...at(p), ...at(q), ...at(r)]);
        }
      }
    }
    return out;
  }
}
