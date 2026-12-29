/**
 * Decides what is gone from a shared city. It knows the seed, the clock, where every hole is and what
 * was taken, and asks the plan whether a bite can be. Everything that moves by itself is in its
 * streets, see street.ts. No sockets in here, see scripts/session.ts.
 */
import { packTaken, type Taken } from '../sim/frozen';
import type { Tile } from '../sim/plan/chunk';
import type { Season } from '../sim/seasons';
import { CH } from '../sim/terrain';
import { chunkKey, type Obj } from '../sim/world';
import { Fate, MOST_BITES, MOST_PLAYERS, PROTOCOL, STREETS, kindOf, nameOf, packPassed, packRefused, unpackReport, type Bite, type News, type Spot } from './protocol';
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
const NOBODY: Spot = { x: 0, z: 0, r: 0, vx: 0, vz: 0 };

interface Player {
  spot: Spot;
  eaten: number;
  refused: number;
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
  private readonly began: number;

  constructor(
    private readonly seed: number,
    /** WORLD in save.ts. */
    private readonly version: number,
    /** Seconds. */
    private readonly now: () => number,
    private readonly season: Season = 'summer',
    private readonly christmas = false,
  ) {
    // Where a run in this city begins, and what is left out there.
    this.street = new Street(seed, season, christmas, now);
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

  join(): News {
    let id = 1;
    while (this.players.has(id)) id++;
    if (id > MOST_PLAYERS) return { t: 'full' };
    // One beside the other.
    const x = this.x + (id - 1) * 4;
    const others = [...this.players.keys()];
    const spot = { x, z: this.z, r: 0, vx: 0, vz: 0 };
    this.players.set(id, { spot, eaten: 0, refused: 0 });
    this.street.sit(id, spot);
    return { t: 'welcome', protocol: PROTOCOL, world: this.version, id, seed: this.seed, x, z: this.z, time: this.time, season: this.season, christmas: this.christmas, taken: packTaken(this.list()), lent: [...this.street.lent.values()], others };
  }

  leave(id: number): void {
    this.players.delete(id);
    this.street.leave(id);
  }

  /** Lets the streets go on until now. */
  step(): void {
    const { game } = this.street;
    for (let n = 0; n < MOST_STEPS && game.time + STEP <= this.time; n++) this.street.step();
    if (this.time - game.time > LOST) game.time = this.time;
  }

  /** What the streets have to say to each player, the packed messages in the order in which they are sent. */
  tell(): Map<number, Uint8Array<ArrayBuffer>[]> {
    const { street } = this;
    const bites = street.changes();
    for (const b of bites) if (b.fate === Fate.Gone) this.mark(b);
    const all: Uint8Array<ArrayBuffer>[] = [];
    for (let k = 0; k < bites.length; k += MOST_BITES) all.push(packPassed(STREETS, { spot: NOBODY, bites: bites.slice(k, k + MOST_BITES) }));
    street.scan();
    const out = new Map<number, Uint8Array<ArrayBuffer>[]>();
    for (const id of this.players.keys()) {
      const m = street.tell(id);
      out.set(id, m ? [...all, m] : all);
    }
    return out;
  }

  /** Null when it is not a report, or from nobody. */
  report(id: number, bytes: Uint8Array): Answer | null {
    const player = this.players.get(id);
    const report = unpackReport(bytes);
    if (!player || !report) return null;
    player.spot = report.spot;
    const good: Bite[] = [];
    const bad: Bite[] = [];
    for (const b of report.bites) (this.take(b, report.spot) ? good : bad).push(b);
    for (const b of good) {
      if (b.fate === Fate.Fell) player.eaten++;
      this.street.take(b);
    }
    this.street.look(id, report);
    const { spot } = report;
    const caught = this.street.caught(id, report.caught, (o) => fits(o, spot));
    player.eaten += caught;
    player.refused += report.caught.length - caught;
    player.refused += bad.length;
    return { others: packPassed(id, { spot: report.spot, bites: good }), back: bad.length > 0 ? packRefused(bad) : null };
  }

  private take(b: Bite, spot: Spot): boolean {
    // Only the streets lend something, and what is on its way to a ferry cannot be eaten here.
    if (b.fate > Fate.Fell || this.street.lent.has(nameOf(b))) return false;
    // Before anything is worked out: no page has things so far from its hole.
    if (Math.hypot((b.cx + 0.5) * CH - spot.x, (b.cz + 0.5) * CH - spot.z) > FAR + spot.r * REACH) return false;
    const { items } = this.tile(b.cx, b.cz);
    if (b.of < items.length || b.of > items.length + EXTRAS) return false;
    const it = items[b.index];
    // What the season adds is not in the plan: that it is close has to do.
    if (it && kindOf(it.arch.key) !== b.kind) return false;
    if (b.fate === Fate.Fell) {
      const [x, z] = it ? [it.x, it.z] : [(b.cx + 0.5) * CH, (b.cz + 0.5) * CH];
      const wide = it ? Math.hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2 + (it.roam ?? 0) : CH;
      if (Math.hypot(x - spot.x, z - spot.z) > spot.r * REACH + wide + SLACK) return false;
      if (it && it.arch.need * Math.max(it.sx, it.sz) > spot.r * GULPED) return false;
    }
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

  private tile(cx: number, cz: number): Tile {
    const at = chunkKey(cx, cz);
    let t = this.tiles.get(at);
    if (t) return t;
    t = this.street.game.world.cutter.cut(cx, cz);
    this.tiles.set(at, t);
    if (this.tiles.size > KNOWN) {
      const [oldest] = this.tiles.keys();
      if (oldest !== undefined) this.tiles.delete(oldest);
    }
    return t;
  }
}

/** Can somebody who is there have this? What it was on their page is a little older than what it is here. */
function fits(o: Obj, spot: Spot): boolean {
  return Math.hypot(o.x - spot.x, o.z - spot.z) <= spot.r * REACH + o.reach + SLACK && o.need <= spot.r * GULPED;
}
