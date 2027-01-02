/**
 * Who works where inside a building. An interior only lists its crews: an area, what they wear, what they do and how
 * many. Everything else follows from what stands there: the chair before the desk, the free place before the furnace,
 * the way of whoever carries a crate. So the next interior needs a list and nothing more.
 */
import { Rng, hash } from '../../core/rng';
import { CELL, Ground, long, type Place } from './ground';
import { type AreaId, type Interior, type Thing, type ThingKind } from './layout';
import { THINGS } from './numbers';

/** What they wear. */
export type Kit = 'worker' | 'smith' | 'painter' | 'lab' | 'clerk' | 'guard' | 'boss' | 'cook' | 'cleaner' | 'visitor';

/** What they do, as one can see it. */
export type Job =
  // On a chair.
  | 'type' | 'eat' | 'meet' | 'read' | 'rest'
  // Lying on something.
  | 'sleep'
  // Standing at something.
  | 'press' | 'stoke' | 'hammer' | 'test' | 'paint' | 'serve' | 'coffee' | 'look' | 'boss'
  // One behind the other before something, and a few around nothing in particular or around a birthday.
  | 'queue' | 'chat' | 'party'
  // Anywhere.
  | 'guard' | 'list' | 'call' | 'dance' | 'idle'
  // On the way, there and back.
  | 'carry' | 'push' | 'mop'
  // Together and in line: visitors behind their guide, and a team with something long on the shoulder.
  | 'tour' | 'haul';

const SEATED: ReadonlySet<Job> = new Set<Job>(['type', 'eat', 'meet', 'read', 'rest']);
const ROAMING: ReadonlySet<Job> = new Set<Job>(['carry', 'push', 'mop']);
const LOOSE: ReadonlySet<Job> = new Set<Job>(['chat', 'guard', 'list', 'call', 'dance', 'idle']);

/**
 * `at`: the kinds of things they do it at, for a seat what stands before it, and none at all for any chair. `near`: those closest to this place, for
 * those in line where their way begins, and `to` where it ends. `size`: how many stand together in a group.
 */
export interface Crew {
  area: AreaId | 'way';
  kit: Kit;
  job: Job;
  n: number;
  at?: readonly ThingKind[];
  near?: readonly [number, number];
  to?: readonly [number, number];
  size?: number;
}

/** One person's place. */
export interface Post extends Place {
  area: AreaId | 'way';
  kit: Kit;
  job: Job;
  yaw: number;
  /** The thing they sit or lie on, by its number, or -1. */
  on: number;
  /** Where they stand when they are not on it: a free place. */
  exit: Place;
  /** The way of those who go to and fro. */
  way: readonly Place[] | null;
  /** Which of a group, or of a queue. */
  k: number;
  /** Of those who walk in line: the seconds from one setting out to the next. Otherwise 0. */
  leg: number;
  /** And the first of the line, by their number. */
  lead: number;
}

/** Nobody stands closer to another one than this. */
const APART = 0.95;
/** At a table one sits closer. */
const ELBOW = 0.6;
/** Metres between two who walk in line, and how they walk and wait. */
export const LINE = { tour: 1.15, haul: 1.35, speed: 1.25, pause: 2.5 } as const;
/** How far a place to go to may be, and how far it should be. */
const NEAR = 7;
const FAR = 26;
/** Places to run to. */
const HAVENS = 24;

export interface Haven extends Place {
  field: Uint8Array;
}

interface Spot extends Place {
  yaw: number;
  on: number;
  exit: Place;
}

/**
 * The places of a building, worked out piece by piece, so that nobody notices. The same for every building of a
 * kind, and only once.
 */
export class Posts {
  readonly list: Post[] = [];
  readonly havens: Haven[] = [];
  ground!: Ground;
  private open!: Uint8Array;
  /** The area of every cell, one more than its number. */
  private area!: Uint8Array;
  private readonly rng = new Rng(hash(7, 31));
  private readonly jobs: (() => void)[];
  private readonly things: readonly Thing[];

  constructor(private readonly interior: Interior) {
    const floor = interior.floors[0]!;
    this.things = floor.things;
    this.jobs = [
      () => void (this.ground = new Ground(floor)),
      () => {
        this.area = new Uint8Array(this.ground.block.length);
        floor.areas?.forEach(({ outline }, i) => this.ground.fill(outline, (c) => (this.area[c] = i + 1)));
      },
      () => void (this.open = this.ground.field(this.ground.near(floor.start.x, floor.start.z, 3))),
      ...(interior.crews ?? []).map((c) => () => this.man(c)),
      ...Array.from({ length: HAVENS }, () => () => this.haven()),
    ];
  }

  /** Does a little of it. True once there is nothing left to do. */
  step(): boolean {
    this.jobs.shift()?.();
    return this.jobs.length === 0;
  }

  get left(): number {
    return this.jobs.length;
  }

  finish(): this {
    while (!this.step());
    return this;
  }

  private areaOf(x: number, z: number): AreaId | 'way' {
    return this.areaIn(this.ground.cell(x, z));
  }

  private areaIn(c: number): AreaId | 'way' {
    return this.interior.floors[0]!.areas?.[(this.area[c] ?? 0) - 1]?.id ?? 'way';
  }

  /** Free, in this area, and with a way to the rest of the building. The closed office has none. */
  private cellAt(area: AreaId | 'way', x: number, z: number, most: number): number {
    return this.ground.near(x, z, most, (c) => (area === 'boss' || this.open[c]! > 0) && this.areaIn(c) === area);
  }

  private taken(p: Place, apart = APART): boolean {
    return this.list.some((q) => Math.abs(q.x - p.x) < apart && Math.abs(q.z - p.z) < apart && Math.hypot(q.x - p.x, q.z - p.z) < apart);
  }

  private add(crew: Crew, s: Spot, k = 0, way: readonly Place[] | null = null, leg = 0, lead = 0): void {
    this.list.push({ area: crew.area, kit: crew.kit, job: crew.job, x: s.x, z: s.z, yaw: s.yaw, on: s.on, exit: s.exit, way, k, leg, lead });
  }

  private man(crew: Crew): void {
    const { job } = crew;
    if (job === 'queue') return this.queue(crew);
    if (job === 'chat' || job === 'party') return this.chat(crew);
    if (job === 'tour' || job === 'haul') return this.line(crew, LINE[job]);
    if (ROAMING.has(job)) return this.roam(crew);
    const spots = SEATED.has(job) ? this.seats(crew) : job === 'sleep' ? this.beds(crew) : LOOSE.has(job) ? this.floor(crew) : this.stands(crew);
    for (let i = 0; i < crew.n; i++) {
      const s = this.choose(crew, spots, SEATED.has(job) ? ELBOW : APART);
      if (!s) return;
      this.add(crew, s, i);
    }
  }

  /** The one farthest from everybody who is there already, or the one closest to where it was asked for. */
  private choose<T extends Place>({ near }: Crew, spots: T[], apart = APART): T | null {
    let best = -1;
    let most = -Infinity;
    spots.forEach((s, i) => {
      if (this.taken(s, apart)) return;
      let room = 12;
      for (const q of this.list) room = Math.min(room, Math.hypot(q.x - s.x, q.z - s.z));
      const worth = near ? -Math.hypot(s.x - near[0], s.z - near[1]) : room + this.rng.next() * 2;
      if (worth > most) {
        most = worth;
        best = i;
      }
    });
    return best < 0 ? null : spots.splice(best, 1)[0]!;
  }

  private of(crew: Crew, kinds: readonly ThingKind[]): number[] {
    return this.things.flatMap((t, i) => (kinds.includes(t.kind) && this.areaOf(t.x, t.z) === crew.area ? [i] : []));
  }

  /** Towards the nearest part of a thing. */
  private facing(p: Place, t: Thing): number {
    const { a, b } = THINGS[t.kind];
    const [w, d] = t.turn ? [b, a] : [a, b];
    const x = Math.max(t.x - w, Math.min(t.x + w, p.x)) - p.x;
    const z = Math.max(t.z - d, Math.min(t.z + d, p.z)) - p.z;
    return Math.hypot(x, z) > 0.01 ? Math.atan2(x, z) : 0;
  }

  /** Chairs before one of these things. Without any: sofas and benches, looking where they look. */
  private seats(crew: Crew): Spot[] {
    const { at, area } = crew;
    const out: Spot[] = [];
    for (const i of this.of(crew, at ? ['chair'] : ['sofa', 'bench'])) {
      const t = this.things[i]!;
      const exit = this.cellAt(area, t.x, t.z, 2.2);
      if (exit < 0) continue;
      let yaw = (t.turn * Math.PI) / 2 + (t.yaw ?? 0);
      if (at?.length) {
        let least = 1.3;
        let before: Thing | null = null;
        for (const q of this.things) {
          if (!at.includes(q.kind)) continue;
          const { a, b } = THINGS[q.kind];
          const d = Math.hypot(Math.max(0, Math.abs(q.x - t.x) - (q.turn ? b : a)), Math.max(0, Math.abs(q.z - t.z) - (q.turn ? a : b)));
          if (d >= least) continue;
          least = d;
          before = q;
        }
        if (!before) continue;
        yaw = this.facing(t, before);
      }
      const where = this.ground.middle(exit);
      if (at) out.push({ x: t.x, z: t.z, yaw, on: i, exit: where });
      // Two have room on a sofa.
      else for (const s of [-0.55, 0.55]) out.push({ x: t.x + s * Math.cos(yaw), z: t.z - s * Math.sin(yaw), yaw, on: i, exit: where });
    }
    return out;
  }

  private beds(crew: Crew): Spot[] {
    return this.of(crew, crew.at ?? ['bale', 'sofa']).flatMap((i) => {
      const t = this.things[i]!;
      const exit = this.cellAt(crew.area, t.x, t.z, 2.2);
      return exit < 0 ? [] : [{ x: t.x, z: t.z, yaw: (t.turn * Math.PI) / 2 + (t.yaw ?? 0), on: i, exit: this.ground.middle(exit) }];
    });
  }

  /** Right before a thing: the sides of it that are free, its front first. */
  private before(crew: Crew, i: number): Spot[] {
    const t = this.things[i]!;
    const { a, b } = THINGS[t.kind];
    const front = (t.turn * Math.PI) / 2 + (t.yaw ?? 0);
    const out: Spot[] = [];
    for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const yaw = Math.round((front + turn) / (Math.PI / 2)) * (Math.PI / 2);
      const far = (Math.abs(turn) === Math.PI / 2 ? a : b) + 0.55;
      const c = this.cellAt(crew.area, t.x + Math.sin(yaw) * far, t.z + Math.cos(yaw) * far, 0.9);
      if (c < 0) continue;
      const p = this.ground.middle(c);
      out.push({ ...p, yaw: this.facing(p, t), on: -1, exit: p });
    }
    return out;
  }

  private stands(crew: Crew): Spot[] {
    // Several may look at the same thing, but at a machine there is one.
    const all = crew.job === 'look' || !!crew.near;
    return this.of(crew, crew.at ?? []).flatMap((i) => this.before(crew, i).slice(0, all ? 4 : 1));
  }

  /** Places on the free floor, with a little room around them. */
  private floor({ area }: Crew): Spot[] {
    const out: Spot[] = [];
    const { ground } = this;
    for (let c = 0; c < ground.block.length; c++) {
      if (ground.block[c] || !(area === 'boss' || this.open[c]) || (c * 7919) % 5 || this.areaIn(c) !== area) continue;
      const p = ground.middle(c);
      if (![[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]].every(([x, z]) => ground.free(p.x + x!, p.z + z!))) continue;
      // Mostly towards the eye, so that one sees who it is.
      out.push({ ...p, yaw: (this.rng.next() - 0.5) * 2.4, on: -1, exit: p });
    }
    return out;
  }

  private chat(crew: Crew): void {
    const spots = this.floor(crew);
    for (let n = 0; n < crew.n; ) {
      const s = this.choose(crew, spots);
      if (!s) return;
      const some = crew.size ? Math.min(crew.size, crew.n - n) : crew.n - n < 4 ? crew.n - n : 2 + this.rng.int(2);
      // The more they are, the wider they stand.
      const ring = Math.max(0.85, some * 0.2);
      const turn = this.rng.next() * 6;
      const group: Place[] = [];
      for (let k = 0; k < some; k++) {
        const a = turn + (k * 2 * Math.PI) / some;
        const p = { x: s.x + Math.sin(a) * ring, z: s.z + Math.cos(a) * ring };
        const c = this.cellAt(crew.area, p.x, p.z, 0.8);
        if (c < 0) continue;
        const on = this.ground.free(p.x, p.z) && this.areaOf(p.x, p.z) === crew.area ? p : this.ground.middle(c);
        if (!this.taken(on) && group.every((q) => Math.hypot(q.x - on.x, q.z - on.z) > APART)) group.push(on);
      }
      if (group.length < some) continue;
      n += some;
      group.forEach((p, k) => this.add(crew, { ...p, yaw: Math.atan2(s.x - p.x, s.z - p.z), on: -1, exit: p }, k));
    }
  }

  /** Along a way that is free, so the queue bends where it has to. */
  private queue(crew: Crew): void {
    const { ground } = this;
    const heads = this.of(crew, crew.at ?? ['vending']).flatMap((i) => this.before(crew, i).slice(0, 1));
    const head = this.choose(crew, heads);
    if (!head) return;
    // Towards the widest place nearby.
    let way: Place[] = [];
    for (let k = 0; k < 12; k++) {
      const a = head.yaw + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
      const c = this.cellAt(crew.area, head.x + Math.sin(a) * crew.n * 1.15, head.z + Math.cos(a) * crew.n * 1.15, 1);
      const found = c < 0 ? null : ground.find(ground.cell(head.x, head.z), c, crew.n * 1.8);
      if (!found) continue;
      way = ground.straight(found);
      break;
    }
    let gone = 0;
    let n = 0;
    let last: Place = head;
    this.add(crew, head, n++);
    for (let i = 1; i < way.length && n < crew.n; i++) {
      const [a, b] = [way[i - 1]!, way[i]!];
      const far = Math.hypot(b.x - a.x, b.z - a.z);
      for (let m = 0; m <= far && n < crew.n; m += 0.1) {
        gone += 0.1;
        if (gone < 1.15) continue;
        const p = { x: a.x + ((b.x - a.x) * m) / far, z: a.z + ((b.z - a.z) * m) / far };
        if (this.taken(p, 0.9) || !ground.free(p.x, p.z)) continue;
        this.add(crew, { ...p, yaw: Math.atan2(last.x - p.x, last.z - p.z), on: -1, exit: p }, n++);
        last = p;
        gone = 0;
      }
    }
  }

  /**
   * One behind the other, there and back. Everybody has a piece of the same way, each one `gap` behind the one before,
   * and all of the pieces are as long: so they stay in line without looking at each other.
   */
  private line(crew: Crew, gap: number): void {
    const { ground } = this;
    const [a, b] = [crew.near, crew.to].map((p) => (p ? this.cellAt(crew.area, p[0], p[1], 3) : -1));
    const found = a! < 0 || b! < 0 ? null : ground.find(a!, b!);
    if (!found) return;
    const way = ground.straight(found);
    const all = long(way);
    const walked = all - (crew.n - 1) * gap;
    if (walked < 4) return;
    const leg = walked / LINE.speed + LINE.pause;
    const lead = this.list.length;
    for (let k = 0; k < crew.n; k++) {
      const own = piece(way, (crew.n - 1 - k) * gap, all - k * gap);
      const [p, q] = [own[0]!, own[1]!];
      this.add(crew, { ...p, yaw: Math.atan2(q.x - p.x, q.z - p.z), on: -1, exit: p }, k, own, leg, lead);
    }
  }

  /** From one thing to another and back, or over the floor for whoever cleans it. */
  private roam(crew: Crew): void {
    const ends = crew.at ? this.of(crew, crew.at).flatMap((i) => this.before(crew, i).slice(0, 1)) : this.floor(crew);
    const { ground } = this;
    // Whoever finds nowhere to go from one place begins at another.
    for (let i = 0; i < crew.n; ) {
      const from = this.choose(crew, ends);
      if (!from) return;
      let best: Place[] | null = null;
      let most = 0;
      for (let k = 0; k < 12 && ends.length; k++) {
        const to = ends[this.rng.int(ends.length)]!;
        const d = Math.hypot(to.x - from.x, to.z - from.z);
        if (d < NEAR || d > FAR) continue;
        const found = ground.find(ground.cell(from.x, from.z), ground.cell(to.x, to.z), FAR * 1.5);
        if (!found) continue;
        const way = ground.straight(found);
        // The longest, for they should be seen to come from somewhere.
        if (long(way) > most) {
          most = long(way);
          best = way;
        }
      }
      if (best) this.add(crew, { ...best[0]!, yaw: from.yaw, on: -1, exit: best[0]! }, i++, best);
    }
  }

  /** As far as possible from all the others, so that there is one in every part of the building. */
  private haven(): void {
    const { ground, havens } = this;
    let best = -1;
    let most = 0;
    for (let c = 0; c < ground.block.length; c += 7) {
      if (!this.open[c] || ground.block[c]) continue;
      const p = ground.middle(c);
      let room = havens.length ? Infinity : 100 - Math.hypot(p.x, p.z);
      for (const h of havens) room = Math.min(room, Math.hypot(h.x - p.x, h.z - p.z));
      // Not into a narrow corner.
      if (room <= most || ![[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].every(([x, z]) => ground.clear(p.x, p.z, p.x + x!, p.z + z!))) continue;
      most = room;
      best = c;
    }
    if (best >= 0) havens.push({ ...ground.middle(best), field: ground.field(best) });
  }
}

/** The part of a way from `from` to `to` metres along it. */
function piece(way: readonly Place[], from: number, to: number): Place[] {
  const out: Place[] = [];
  let gone = 0;
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const at = (s: number): Place => ({ x: a.x + ((b.x - a.x) * (s - gone)) / d, z: a.z + ((b.z - a.z) * (s - gone)) / d });
    if (!out.length && from <= gone + d) out.push(at(from));
    if (out.length) {
      if (to <= gone + d) return [...out, at(to)];
      out.push(b);
    }
    gone += d;
  }
  return out;
}

const known = new WeakMap<Interior, Posts>();

/** The places of a building. They may not be worked out yet, see `step` and `finish`. */
export function postsOf(interior: Interior): Posts {
  let p = known.get(interior);
  if (!p) known.set(interior, (p = new Posts(interior)));
  return p;
}
