/**
 * Decides what is gone from a shared city. It knows the seed, the clock, where every hole is and what
 * was taken, and asks the plan whether a bite can be. Everything that moves by itself is in its
 * streets, see street.ts. Who the
 * players are is a matter of session.ts.
 */
import { packTaken, type Taken } from '../sim/frozen';
import type { Tile } from '../sim/plan/chunk';
import { LARGEST, START_RADIUS, speedFor } from '../sim/rules';
import type { Season } from '../sim/seasons';
import { CH } from '../sim/terrain';
import { chunkKey, type Obj } from '../sim/world';
import { Fate, MOST_BITES, STREETS, kindOf, nameOf, packPassed, packRefused, unpackReport, type Bite, type News, type Spot } from './protocol';
import { STEP, Street } from './street';

/** Chunks of which the plan stays in memory. */
const KNOWN = 200;
/** Most chunks a page can read at once, see `unpackTaken`. */
const TOLD = 600;
/** More things than any season adds to the plan of a chunk. */
const EXTRAS = 64;
/** Something may be taken from so many radii away, and so many metres more. */
const REACH = 2.6;
const SLACK = 16;
/** Metres from a hole to the middle of the furthest chunk where its page can knock something over. */
const FAR = 1200;
/** A gulp takes what is a little too large. */
const GULPED = 1.3;
/** Steps of the streets at once, when the last ones took too long, and seconds that are left out after more than that. */
const MOST_STEPS = 4;
const LOST = 0.5;
/** Seconds that a city has lived before its players come. */
const EARLIER = 10;
const NOBODY: Spot = { x: 0, z: 0, r: 0, vx: 0, vz: 0 };
/** A hole may be so many times as fast as usual, for so many seconds at once: messages come late, and then all together. */
const HURRY = 2.5;
const LATELY = 3;
/** Metres by which a radius may grow in a second. */
const GROWS = 1.5;
/** Things that a page may report as knocked over, in a second and at once. A dam or a shopping centre takes hundreds with it. */
const KNOCKS = 60;
const MOST_KNOCKS = 1500;
/** Bites that may wait until their chunk has been worked out, and steps between two such chunks. */
const MOST_WAITING = 2000;
const CUTS = 2;
/** Metres between two rims, when one opens beside the other. */
const BESIDE = 5;

interface Player {
  spot: Spot;
  /** When the last report came, and what is left of the metres and of the things that may be knocked over. */
  at: number;
  metres: number;
  knocks: number;
  /** In a chunk that has not been worked out yet. */
  waiting: Bite[];
  /** Settled since the pages were told the last time. */
  late: { good: Bite[]; bad: Bite[] };
  eaten: number;
  refused: number;
  /** How large it was when it closed. */
  largest: number;
}

export interface Answer {
  /** For everybody else. */
  others: Uint8Array<ArrayBuffer>;
  /** For whoever has sent it, when something does not count. */
  back: Uint8Array<ArrayBuffer> | null;
}

export class Referee {
  readonly players = new Map<number, Player>();
  readonly street: Street;
  private readonly taken = new Map<number, { cx: number; cz: number; bits: Uint8Array }>();
  private readonly tiles = new Map<number, Tile>();
  private readonly x: number;
  private readonly z: number;
  private began: number;
  private steps = 0;

  constructor(
    seed: number,
    /** Seconds. */
    private readonly now: () => number,
    season: Season = 'summer',
    christmas = false,
  ) {
    // Where a run in this city begins, and what is left out there.
    this.street = new Street(seed, season, christmas);
    const { hole } = this.street.game;
    this.x = hole.x;
    this.z = hole.z;
    for (const [cx, cz, bits] of this.street.missing()) this.taken.set(chunkKey(cx, cz), { cx, cz, bits: bits.slice() });
    // Never at the very start: only a run of its own begins with a breakfast.
    this.street.game.time = 1;
    this.began = now() - 1;
  }

  /** How many things are gone. */
  get gone(): number {
    let n = 0;
    for (const { bits } of this.taken.values()) for (const b of bits) for (let k = b; k; k &= k - 1) n++;
    return n;
  }

  private list(): Taken[] {
    return [...this.taken.values()].slice(-TOLD).map(({ cx, cz, bits }) => [cx, cz, bits]);
  }

  /** Seconds, the same for all. */
  private get time(): number {
    return this.now() - this.began;
  }

  /** The same text as `Company.gone`, to compare the two. */
  sum(): string {
    return packTaken(this.list().filter(([, , bits]) => bits.some((b) => b > 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  }

  /** The clock starts now: until then the city has only been waiting. */
  begin(): void {
    this.began = this.now() - this.street.game.time;
    for (const p of this.players.values()) p.at = this.now();
  }

  /**
   * A moment of the time before anybody plays. The streets fill up and live for a few seconds: what is
   * slow the first time is done then, and not under the eyes of the players.
   */
  ahead(budget: number): void {
    if (this.street.game.time < EARLIER) this.street.step();
    this.street.ahead(this.x, this.z, budget);
  }

  /** The number of a new player, or 0 when there is no place. */
  join(places: number): number {
    let id = 1;
    while (this.players.has(id)) id++;
    if (id > places) return 0;
    const friend = [...this.players.values()].find((p) => p.spot.r > 0);
    const spot: Spot = friend ? this.beside(friend.spot, START_RADIUS) : { ...NOBODY, x: this.x, z: this.z, r: START_RADIUS };
    this.players.set(id, { spot, at: this.now(), metres: 0, knocks: MOST_KNOCKS, waiting: [], late: { good: [], bad: [] }, eaten: 0, refused: 0, largest: 0 });
    this.street.sit(id, spot);
    return id;
  }

  private beside({ x, z, r }: Spot, own: number): Spot {
    return { x: x + r + own + BESIDE, z, r: own, vx: 0, vz: 0 };
  }

  /** What somebody has to know who comes in, or comes back. */
  greet(id: number): Pick<Extract<News, { t: 'welcome' }>, 'x' | 'z' | 'r' | 'time' | 'taken' | 'lent'> {
    const { x, z, r } = this.players.get(id)!.spot;
    this.street.forget(id);
    return { x, z, r, time: this.time, taken: packTaken(this.list()), lent: [...this.street.lent.values()] };
  }

  leave(id: number): void {
    this.players.delete(id);
    this.street.leave(id);
  }

  /** Nothing is heard of this hole: it stays where it is. */
  still(id: number): void {
    const p = this.players.get(id);
    if (!p) return;
    p.spot = { ...p.spot, vx: 0, vz: 0 };
    this.street.put(id, p.spot);
  }

  /** The hole is gone, and whoever had it still looks at the city. */
  close(id: number): void {
    const p = this.players.get(id)!;
    p.waiting = [];
    p.largest = p.spot.r;
    p.spot = { ...p.spot, r: 0, vx: 0, vz: 0 };
    this.street.put(id, p.spot);
  }

  /** The hole opens again beside that of a friend, at most half as large. */
  reopen(id: number, friend: number): { x: number; z: number; r: number } {
    const p = this.players.get(id)!;
    const { spot } = this.players.get(friend)!;
    p.spot = this.beside(spot, Math.max(START_RADIUS, Math.min(p.largest, spot.r / 2)));
    p.at = this.now();
    p.metres = 0;
    this.street.put(id, p.spot);
    const { x, z, r } = p.spot;
    return { x, z, r };
  }

  /** Lets the streets go on until now. */
  step(): void {
    const { game } = this.street;
    for (let n = 0; n < MOST_STEPS && game.time + STEP <= this.time; n++) this.street.step();
    if (this.time - game.time > LOST) game.time = this.time;
    if (++this.steps % CUTS === 0) this.work();
  }

  /** Works out one of the chunks that somebody waits for. */
  private work(): void {
    // Everybody has their turn.
    const list = [...this.players.values()].filter((p) => p.waiting.length > 0);
    const p = list[Math.floor(this.steps / CUTS) % list.length];
    if (!p) return;
    const [first] = p.waiting as [Bite];
    this.cut(first.cx, first.cz);
    const now = p.waiting.filter((b) => b.cx === first.cx && b.cz === first.cz);
    p.waiting = p.waiting.filter((b) => !now.includes(b));
    for (const b of now) (this.settle(p, b) ? p.late.good : p.late.bad).push(b);
  }

  /** What the streets have to say to each player, the packed messages in the order in which they are sent. */
  tell(): Map<number, Uint8Array<ArrayBuffer>[]> {
    const { street } = this;
    const bites = street.changes();
    for (const b of bites) if (b.fate === Fate.Gone) this.mark(b);
    const all: Uint8Array<ArrayBuffer>[] = [];
    for (let k = 0; k < bites.length; k += MOST_BITES) all.push(packPassed(STREETS, { spot: NOBODY, bites: bites.slice(k, k + MOST_BITES) }));
    const back = new Map<number, Uint8Array<ArrayBuffer>[]>();
    for (const [id, p] of this.players) {
      const { good, bad } = p.late;
      p.late = { good: [], bad: [] };
      const own: Uint8Array<ArrayBuffer>[] = [];
      for (let k = 0; k < good.length; k += MOST_BITES) all.push(packPassed(id, { spot: p.spot, bites: good.slice(k, k + MOST_BITES) }));
      for (let k = 0; k < bad.length; k += MOST_BITES) own.push(packRefused(bad.slice(k, k + MOST_BITES)));
      back.set(id, own);
    }
    street.scan();
    const out = new Map<number, Uint8Array<ArrayBuffer>[]>();
    for (const id of this.players.keys()) {
      const m = street.tell(id);
      out.set(id, [...all, ...back.get(id)!, ...(m ? [m] : [])]);
    }
    return out;
  }

  /** Null when it is not a report, or from nobody. */
  report(id: number, bytes: Uint8Array): Answer | null {
    const player = this.players.get(id);
    const report = unpackReport(bytes);
    if (!player || !report) return null;
    const spot = this.follow(player, report.spot);
    const good: Bite[] = [];
    const bad: Bite[] = [];
    for (const b of report.bites) {
      // Before anything is worked out: no page has things so far from its hole.
      const far = Math.hypot((b.cx + 0.5) * CH - spot.x, (b.cz + 0.5) * CH - spot.z) > FAR + spot.r * REACH;
      if (!far && !this.known(b.cx, b.cz) && player.waiting.length < MOST_WAITING) player.waiting.push(b);
      else (!far && this.settle(player, b) ? good : bad).push(b);
    }
    this.street.look(id, { ...report, spot });
    const caught = this.street.caught(id, report.caught, (o) => fits(o, spot));
    player.eaten += caught;
    player.refused += report.caught.length - caught;
    return { others: packPassed(id, { spot, bites: good }), back: bad.length > 0 ? packRefused(bad) : null };
  }

  /** Where the hole can be by now, on the way to where its page says it is. */
  private follow(p: Player, to: Spot): Spot {
    const passed = Math.max(0, this.now() - p.at);
    p.at = this.now();
    const r = Math.min(to.r, LARGEST, p.spot.r + GROWS * Math.min(passed, LATELY) + 0.01);
    const pace = speedFor(r) * HURRY;
    p.metres = Math.min(pace * LATELY, p.metres + pace * passed);
    p.knocks = Math.min(MOST_KNOCKS, p.knocks + KNOCKS * passed);
    const far = Math.hypot(to.x - p.spot.x, to.z - p.spot.z);
    const part = far > p.metres ? p.metres / far : 1;
    p.metres -= far * part;
    const slow = Math.min(1, pace / Math.max(1, Math.hypot(to.vx, to.vz)));
    return (p.spot = { x: p.spot.x + (to.x - p.spot.x) * part, z: p.spot.z + (to.z - p.spot.z) * part, r, vx: to.vx * slow, vz: to.vz * slow });
  }

  private settle(p: Player, b: Bite): boolean {
    if (!this.take(p, b)) {
      p.refused++;
      return false;
    }
    if (b.fate === Fate.Fell) p.eaten++;
    this.street.take(b);
    return true;
  }

  private take(p: Player, b: Bite): boolean {
    const { spot } = p;
    // Only the streets lend something, and what is on its way to a ferry cannot be eaten here.
    if (b.fate > Fate.Fell || this.street.lent.has(nameOf(b))) return false;
    const chunk = this.street.game.world.chunks.get(chunkKey(b.cx, b.cz));
    const tile = this.known(b.cx, b.cz);
    if (!tile) return false;
    const { items } = tile;
    if (chunk ? b.of !== chunk.objs.length : b.of < items.length || b.of > items.length + EXTRAS) return false;
    const it = items[b.index];
    // What the season adds is not in the plan: that it is close has to do.
    if (it && kindOf(it.arch.key) !== b.kind) return false;
    if (b.fate === Fate.Fell) {
      const [x, z] = it ? [it.x, it.z] : [(b.cx + 0.5) * CH, (b.cz + 0.5) * CH];
      const wide = it ? Math.hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2 + (it.roam ?? 0) : CH;
      if (Math.hypot(x - spot.x, z - spot.z) > spot.r * REACH + wide + SLACK) return false;
      if (it && it.arch.need * Math.max(it.sx, it.sz) > spot.r * GULPED) return false;
    } else if (p.knocks < 1) return false;
    else p.knocks--;
    return this.mark(b);
  }

  /** From now on it is gone. False when it was before. */
  private mark(b: Bite): boolean {
    const at = chunkKey(b.cx, b.cz);
    let t = this.taken.get(at);
    if (!t) this.taken.set(at, (t = { cx: b.cx, cz: b.cz, bits: new Uint8Array((b.of + 7) >> 3) }));
    const bit = 1 << (b.index & 7);
    const had = t.bits[b.index >> 3];
    if (had === undefined || had & bit) return false;
    t.bits[b.index >> 3] = had | bit;
    return true;
  }

  /** The plan of a chunk, when it has been worked out. */
  private known(cx: number, cz: number): Tile | undefined {
    const at = chunkKey(cx, cz);
    return this.street.game.world.chunks.get(at)?.data ?? this.tiles.get(at);
  }

  private cut(cx: number, cz: number): void {
    if (this.known(cx, cz)) return;
    this.tiles.set(chunkKey(cx, cz), this.street.game.world.cutter.cut(cx, cz));
    if (this.tiles.size > KNOWN) {
      const [oldest] = this.tiles.keys();
      if (oldest !== undefined) this.tiles.delete(oldest);
    }
  }
}

/** Can somebody who is there have this? What it was on their page is a little older than what it is here. */
function fits(o: Obj, spot: Spot): boolean {
  return Math.hypot(o.x - spot.x, o.z - spot.z) <= spot.r * REACH + o.reach + SLACK && o.need <= spot.r * GULPED;
}
