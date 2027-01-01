/** Finds, builds and remembers the pieces of the plan. */
import type { Lines } from './buses';
import { faults } from './check';
import { ATTEMPTS, FaceBuilder, type Area, type Border, type Face } from './face';
import { sightOf } from './finds';
import { Land } from './land';
import { Macro } from './macro';
import type { Block, Line, LineKind, Node } from './net';
import { posted, type Posted } from './offices';
import { Postings } from './postings';
import { HALF, motorLanes } from './profile';
import type { Fence } from './real';
import { inside, lengthOf, slice } from './shape';
import { forget } from './streets';

/** Faces to remember, and metres from which on they may be forgotten. */
const KEEP = 40;
const FAR = 2600;

function key(i: number, j: number): number {
  return (i + 32768) * 65536 + (j + 32768);
}

export class Plan {
  private readonly faces = new Map<number, Face>();
  private readonly borders = new Map<number, Border>();
  private readonly corners = new Map<number, Node>();
  /** The face that is being built bit by bit. */
  private job: { key: number; i: number; j: number; run: Generator<undefined, Face> } | null = null;

  /** Is it built from the map of a city that there is? */
  readonly real: boolean = false;

  /** Grows whenever faces are forgotten. Whoever remembers lines or nodes has to start over then. */
  version = 0;

  constructor(
    readonly seed: number,
    /** Is it Christmas? Then there are villages that live from it. In the rest of the year they are ordinary ones, and everything around them is the same. */
    readonly christmas = false,
    readonly macro = new Macro(seed),
  ) {}

  /** Where the Department is. */
  readonly postings = new Postings(this);

  /** Where the city ends. Null if it never does. */
  readonly fence: Fence | null = null;
  /** The number of the tram line. A city that is made up has none. */
  readonly tram: string = '';
  /** The bus lines of its map. Null if they are made up. */
  readonly buses: Lines | null = null;
  /** Metres of track that lie beyond a buffer stop. */
  readonly stub: number = 0;
  /** Do roads run close to its quays, and over the water between them? */
  readonly canals: boolean = false;

  /** Metres around the hole that are planned during a run. */
  readonly ahead: number = 1700;

  /** Is there what it takes to build a rectangle? The map of a real city may still be on its way. */
  here(...box: [x0: number, z0: number, x1: number, z1: number]): boolean {
    return box.length > 0;
  }

  /** The ground under it. */
  land(): Land {
    return new Land(this);
  }

  /** The same city once more, for whoever wants to look around in it without disturbing the run. */
  again(): Plan {
    return new Plan(this.seed, this.christmas);
  }

  private corner(i: number, j: number): Node {
    const k = key(i, j);
    let n = this.corners.get(k);
    if (!n) {
      const s = this.macro.site(i, j);
      n = { id: k * 16384 + 16000, x: s.x, z: s.z, lines: [] };
      this.corners.set(k, n);
    }
    return n;
  }

  /** The lines along a link. The same objects for the faces on both sides. */
  readonly border = (i: number, j: number, south: boolean): Border => {
    const k = key(i, j) * 2 + (south ? 1 : 0);
    let b = this.borders.get(k);
    if (b) return b;
    const link = this.macro.link(i, j, south);
    const profile = this.macro.profile(i, j, south);
    let id = key(i, j) * 16384 + (south ? 15500 : 15000);
    const nodes: Node[] = [this.corner(i, j)];
    const lines: Line[] = [];
    const ends = [...link.slots.map((s) => s.s), link.length];
    let from = 0;
    ends.forEach((to, n) => {
      const last = n === ends.length - 1;
      const pts = slice(link.pts, from, to);
      const e = pts.length;
      const node: Node = last ? this.corner(south ? i : i + 1, south ? j + 1 : j) : { id: id++, x: pts[e - 2]!, z: pts[e - 1]!, lines: [] };
      const a = nodes[nodes.length - 1]!;
      const mid = (from + to) / 2;
      const wet = !link.road || (link.coast >= 0 && mid > link.coast === link.b.sea);
      // Between the coast road and the water there is no road any more.
      const strand = !wet && link.coast >= 0 && Math.abs(mid - link.coast) < 40;
      const kind: LineKind = wet ? 'open' : strand || link.quiet ? 'edge' : 'link';
      const line: Line = {
        id: id++,
        a,
        b: node,
        pts,
        length: lengthOf(pts),
        kind,
        half: kind === 'link' ? HALF[profile] : 0,
        lanes: kind === 'link' ? motorLanes(profile) : 1,
        open: false,
        right: null,
        left: null,
      };
      if (kind === 'link') line.profile = profile;
      a.lines.push(line);
      node.lines.push(line);
      nodes.push(node);
      lines.push(line);
      from = to;
    });
    b = { link, nodes, lines };
    this.borders.set(k, b);
    return b;
  };

  face(i: number, j: number): Face {
    const k = key(i, j);
    let f = this.faces.get(k);
    if (!f) {
      // Finish what was begun, if it is this one.
      const job = this.job?.key === k ? this.job.run : this.begin(i, j);
      let step = job.next();
      while (!step.done) step = job.next();
      f = step.value;
      if (this.job?.key === k) this.job = null;
      this.faces.set(k, f);
    }
    return f;
  }

  /** Here all offices of the Department have to be found first. */
  settled(): readonly Posted[] {
    return [];
  }

  /** The faces with an office of the Department. One group at a time. */
  posts(a = 0, b = 0): [i: number, j: number][] {
    const out: [number, number][] = [];
    for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) if (posted(this.macro, i, j)) out.push([i, j]);
    return out;
  }

  planned(i: number, j: number): Face | undefined {
    return this.faces.get(key(i, j));
  }

  /** Builds one face bit by bit, after what has been begun already. Null when the time is over before it is done. */
  bring(i: number, j: number, end: number, now: () => number): Face | null {
    for (;;) {
      const f = this.planned(i, j);
      if (f) return f;
      this.job ??= { key: key(i, j), i, j, run: this.begin(i, j) };
      this.advance();
      if (now() >= end) return this.planned(i, j) ?? null;
    }
  }

  /** One step of the face that is being built. */
  private advance(): void {
    const step = this.job!.run.next();
    if (!step.done) return;
    this.faces.set(this.job!.key, step.value);
    this.job = null;
  }

  /** The numbers of the faces that may touch a rectangle, built or not. */
  cells(x0: number, z0: number, x1: number, z1: number): [i: number, j: number][] {
    const out: [number, number][] = [];
    this.each(x0, z0, x1, z1, (i, j) => out.push([i, j]));
    return out;
  }

  /** The faces that may touch a rectangle, or null if some of them are not there yet. */
  ready(x0: number, z0: number, x1: number, z1: number): Face[] | null {
    const out: Face[] = [];
    let all = true;
    this.each(x0, z0, x1, z1, (i, j) => {
      const f = this.faces.get(key(i, j));
      if (f) out.push(f);
      else all = false;
    });
    return all ? out : null;
  }

  /** The west, north, east and south end of the face with these numbers. */
  box(i: number, j: number): Readonly<[number, number, number, number]> {
    return this.macro.box(i, j);
  }

  /** Asks for the map around a place, if it comes in parts. Call it often. */
  wish(...at: [x: number, z: number]): void {
    void at;
  }

  /** Is something for a rectangle still on its way? */
  waiting(...box: [x0: number, z0: number, x1: number, z1: number]): boolean {
    void box;
    return false;
  }

  /** The same, but of a map that is still on its way only what has arrived. */
  arrived(x0: number, z0: number, x1: number, z1: number): Face[] | null {
    return this.ready(x0, z0, x1, z1);
  }

  /** Was the last part of the map that did not come refused by its host, and not only out of reach? */
  get refused(): boolean {
    return false;
  }

  /** How many parts of the map have arrived. Whoever remembers the ground where one was missing has to look again. */
  get parcels(): number {
    return 0;
  }

  /** A step of the work on a block. What it asks for stays until `release`. */
  work<T>(step: () => T): T {
    return step();
  }

  /** No block is being worked on. */
  release(): void {
    // A city that is made up drops nothing that a block needs.
  }

  /** The face a place belongs to. */
  at(x: number, z: number): Face {
    const [a, b] = this.macro.nearest(x, z);
    for (let j = b - 1; j <= b; j++) {
      for (let i = a - 1; i <= a; i++) {
        const f = this.face(i, j);
        for (const c of f.net.blocks) if (inside(c.pts, x, z)) return f;
      }
    }
    return this.face(a, b);
  }

  /** One face in a thousand does not come out well at first. Then it is taken back and drawn again. */
  private *begin(i: number, j: number): Generator<undefined, Face> {
    const required = Math.max(Math.abs(i), Math.abs(j)) > 1 && posted(this.macro, i, j);
    for (let attempt = 0; ; attempt++) {
      // The four borders are work too. They are kept, so the builder finds them.
      for (const [a, b, south] of [[i, j, false], [i + 1, j, true], [i, j + 1, false], [i, j, true]] as const) {
        this.border(a, b, south);
        yield;
      }
      const f = yield* new FaceBuilder(this.macro, i, j, key(i, j) * 16384, this.border, attempt, this.christmas).build();
      yield;
      if (attempt === ATTEMPTS - 1 || ((!required || f.net.blocks.some((b) => b.office)) && faults(f).length === 0)) return f;
      this.drop(f);
    }
  }

  /** Visits the indices of all faces that may touch a rectangle. */
  private each(x0: number, z0: number, x1: number, z1: number, visit: (i: number, j: number) => void): void {
    const [a, b] = this.macro.nearest((x0 + x1) / 2, (z0 + z1) / 2);
    const n = 2 + Math.floor(Math.max(x1 - x0, z1 - z0) / 1000);
    for (let j = b - n; j < b + n; j++) {
      for (let i = a - n; i < a + n; i++) {
        const q = this.macro.box(i, j);
        if (q[0] <= x1 && q[2] >= x0 && q[1] <= z1 && q[3] >= z0) visit(i, j);
      }
    }
  }

  /** All faces that may touch a rectangle. Builds those that are missing. */
  around(x0: number, z0: number, x1: number, z1: number): Face[] {
    const out: Face[] = [];
    this.each(x0, z0, x1, z1, (i, j) => out.push(this.face(i, j)));
    return out;
  }

  /**
   * Builds ahead, for some milliseconds. `now` tells the time. True when everything within
   * `reach` metres is there, or within `deep` metres to the north and south.
   */
  prepare(x: number, z: number, reach: number, budget: number, now: () => number, deep = reach): boolean {
    const end = now() + budget;
    for (;;) {
      if (!this.job) {
        let best = Infinity;
        let next: [number, number] | null = null;
        this.each(x - reach, z - deep, x + reach, z + deep, (i, j) => {
          if (this.faces.has(key(i, j))) return;
          const q = this.macro.box(i, j);
          const dx = Math.max(q[0] - x, 0, x - q[2]);
          const dz = Math.max(q[1] - z, 0, z - q[3]);
          const d = dx * dx + dz * dz;
          if (d < best) {
            best = d;
            next = [i, j];
          }
        });
        if (!next) {
          this.sweep(x, z, Math.max(FAR, reach * 1.6, deep * 1.6));
          return true;
        }
        const [i, j] = next as [number, number];
        this.job = { key: key(i, j), i, j, run: this.begin(i, j) };
      }
      this.advance();
      if (now() >= end) return false;
    }
  }

  /** Forgets faces that are far away. They come back the same. */
  sweep(x: number, z: number, far = FAR): void {
    if (this.faces.size <= KEEP) return;
    for (const [k, f] of this.faces) {
      const q = f.bounds;
      if (Math.max(q[0] - x, 0, x - q[2]) < far && Math.max(q[1] - z, 0, z - q[3]) < far) continue;
      this.drop(f);
      this.faces.delete(k);
    }
  }

  private drop(f: Face): void {
    this.version++;
    const blocks = new Set<Block>(f.net.blocks);
    const own = new Set<Line>(f.net.lines);
    const { i, j } = f;
    for (const [a, b, south] of [[i, j, false], [i + 1, j, true], [i, j + 1, false], [i, j, true]] as const) {
      const { lines, nodes } = this.border(a, b, south);
      for (const l of lines) {
        if (l.right && blocks.has(l.right)) l.right = null;
        if (l.left && blocks.has(l.left)) l.left = null;
      }
      for (const n of nodes) {
        n.lines = n.lines.filter((l) => !own.has(l));
        forget(n);
      }
    }
  }

  /** Lines on the border of a face and inside it. */
  lines(f: Face): Line[] {
    const { i, j } = f;
    return [...this.border(i, j, false).lines, ...this.border(i + 1, j, true).lines, ...this.border(i, j + 1, false).lines, ...this.border(i, j, true).lines, ...f.net.lines];
  }

  /** All lines of the link that a line is part of, in order. Its number tells which link that is. */
  linesAlong(l: Line): readonly Line[] {
    const k = Math.floor(l.id / 16384);
    return this.border(Math.floor(k / 65536) - 32768, (k % 65536) - 32768, l.id % 16384 >= 15500).lines;
  }

  /** What a block is. Its number tells which face it belongs to. */
  readonly areaOf = (b: Block | null): Area => {
    if (!b) return 'fields';
    const f = this.faces.get(Math.floor(b.id / 16384));
    return f?.area.get(b.id) ?? 'fields';
  };

  /** The rare places in the regions on both sides of a line. */
  sights(l: Line): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    const keys = new Set([l.right, l.left].flatMap((b) => (b ? [Math.floor(b.id / 16384)] : [])));
    for (const k of keys) {
      for (const b of this.faces.get(k)?.net.blocks ?? []) {
        const q = sightOf(b);
        if (q) out.push(q);
      }
    }
    return out;
  }

  get size(): number {
    return this.faces.size;
  }
}
