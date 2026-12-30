/**
 * The streets of a shared city, as the session has them: one city without a hole of its own, in which
 * everything drives, walks, sails and grazes around all players at once. It tells each page what moves
 * around its hole. No sockets in here, and nothing about who may have what, see referee.ts.
 */
import { ARCH } from '../sim/archetypes';
import type { Eye } from '../sim/around';
import type { Taken } from '../sim/frozen';
import { Game } from '../sim/game';
import { Lens } from '../sim/lens';
import type { Season } from '../sim/seasons';
import { CH } from '../sim/terrain';
import { NULL_STAGE, chunkKey, placeOf, type Loan, type Obj } from '../sim/world';
import { ALONE, Role, Sign, packMoves, rounded, ticked, type Known, type Look, type Moves } from './moves';
import { Fate, REMEMBERED, kindOf, nameOf, type Bite, type Own, type Spot } from './protocol';

/** Seconds of one step. Longer than on a page: nobody sees these, and they cost a third less. */
export const STEP = 1 / 20;
/** How many times as many cars and people as for one player there is room for. */
const ROOM = 3;
/** Seconds that a hole goes straight on when its page is silent. */
const BLIND = 0.3;
/** Seconds of silence after which nobody hunts it any more: its page is in the background. */
export const ASLEEP = 2;
/** Seconds between two operations that a page may report, or two times that it is highly wanted. */
const CALM = 10;
/** No operation lasts as long as this many seconds, and so long it is quiet after one that did. */
export const LONGEST = 300;
const QUIET = 60;
/** Seconds without an operation after which the next one is another one. */
const PAUSE = 30;
/** Milliseconds in each step for the plan of the city further out. */
const AHEAD = 5;
/** Metres beyond what a page sees in which it is told what moves, and more until it is no longer told. */
const EARLY = 25;
const LATER = 25;
/** So many metres may somebody be from where the page thinks, and more for each metre that the hole is away. */
const OFF = 0.12;
const OFF_FAR = 0.003;
/** Radians, and the cosine of half the angle of a tilted thing. */
const TURNED = 0.1;
const TIPPED = 0.9985;
/** Whatever leans less than this stands upright on the ground for a page. */
const UPRIGHT = 0.98;
/** Nothing drives as fast as this: it has been put somewhere else. */
const JUMP = 60;
/** The last ones that were eaten, for those who still show them. */
const RECENT = 400;
/** More barriers than there are around any hole. */
const BARRIERS = 200;

/** One of those who move, as it is now. */
interface Track extends Known {
  readonly o: Obj;
  look: Look;
  /** Goes up when a page has to be told anew who this is. */
  version: number;
  seen: number;
}

interface Seat extends Eye {
  /** When it may next report an operation, or that it is highly wanted, since when the operation is on, and when it was last over. */
  calm: { siege: number; high: number };
  since: number;
  ended: number;
  silent: number;
  aspect: number;
  /** What the page thinks. */
  readonly known: Map<number, Known & { version: number }>;
  shut: string;
}

const yawOf = (o: Obj): number => Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qx * o.qx + o.qy * o.qy));
const between = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Do both stand upright, or lean the same way? */
function alike(a: Known['turn'], b: Known['turn']): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) > TIPPED;
}

export class Street {
  readonly game: Game;
  /** What is only away for a while. */
  readonly lent = new Map<string, Bite>();
  /** What has changed in the chunks without any player, since the last time somebody asked. */
  private news: Bite[] = [];
  /** Everything that was lent and may still never come back. */
  private readonly loans = new Map<string, Bite>();
  private readonly seats = new Map<number, Seat>();
  private readonly tracks = new Map<Obj, Track>();
  private readonly ids = new Map<number, Track>();
  private readonly eaten = new Map<number, number>();
  /** Trucks of a site that a friend has eaten, since the last time somebody asked. */
  helps: { of: number[]; by: number; left: number }[] = [];
  private last = 0;
  private scans = 0;
  private scanned = 0;
  /** Players take these out, so nobody has to be told. */
  private hushed = false;

  constructor(
    seed: number,
    season: Season,
    christmas: boolean,
  ) {
    this.game = new Game({ seed, season, christmas, room: ROOM, stage: { ...NULL_STAGE, removed: (o) => this.drop(o), chunkRemoved: (c) => this.unloaded(c.key) } });
    const { world } = this.game;
    world.memory = REMEMBERED;
    world.onForfeit = (loan, o) => {
      const b = this.bite(loan, o, Fate.Gone);
      const name = nameOf(b);
      // Its chunk may be far away by now.
      b.kind = this.loans.get(name)?.kind ?? b.kind;
      this.lent.delete(name);
      this.loans.delete(name);
      if (!this.hushed) this.news.push(b);
    };
    world.onLend = (loan, away) => {
      const b = this.bite(loan, null, away ? Fate.Lent : Fate.Back);
      const name = nameOf(b);
      this.news.push(b);
      if (away) {
        this.lent.set(name, b);
        this.loans.set(name, b);
      } else {
        this.lent.delete(name);
        this.loans.delete(name);
      }
    };
  }

  private bite({ key, index, of }: Loan, o: Obj | null, fate: Fate): Bite {
    const [cx, cz] = placeOf(key);
    return { cx, cz, index, of, kind: kindOf(this.game.world.chunks.get(key)?.data.items[index]?.arch.key ?? o?.arch.key ?? ''), fate };
  }

  /** What was lent from a chunk that nobody is close to stands there the next time. */
  private unloaded(key: number): void {
    for (const [name, b] of this.lent) {
      if (chunkKey(b.cx, b.cz) !== key) continue;
      this.lent.delete(name);
      this.news.push({ ...b, fate: Fate.Back });
    }
  }

  private drop(o: Obj): void {
    const t = this.tracks.get(o);
    if (!t) return;
    this.tracks.delete(o);
    this.ids.delete(t.id);
  }

  /** What is left out where the run begins. */
  missing(): Iterable<Taken> {
    return this.game.world.missing();
  }

  sit(id: number, spot: Spot): void {
    const { game } = this;
    const lens = new Lens(game.world.land);
    const seat: Seat = { ...spot, r: Math.max(spot.r, game.hole.r), lens, silent: 0, calm: { siege: 0, high: 0 }, since: 0, ended: -Infinity, aspect: 1.6, known: new Map(), shut: '-' };
    lens.cut(seat);
    lens.follow(seat, 0, seat.aspect);
    this.seats.set(id, seat);
    game.welcome([...this.seats.values()], seat);
  }

  /** The page of a player begins anew, and knows nobody. */
  forget(id: number): void {
    const s = this.seats.get(id);
    if (!s) return;
    s.known.clear();
    s.shut = '-';
  }

  /** The hole is here now, whatever its page has said. */
  put(id: number, spot: Spot): void {
    const s = this.seats.get(id);
    if (!s) return;
    const far = Math.hypot(spot.x - s.x, spot.z - s.z);
    Object.assign(s, spot);
    if (far < 1) return;
    s.lens.cut(s);
    s.lens.follow(s, 0, s.aspect);
  }

  /** The hole of a player, as the streets see it. */
  eye(id: number): Eye | undefined {
    return this.seats.get(id);
  }

  /** Nobody hunts a hole that cannot defend itself. */
  spare(id: number): void {
    const s = this.seats.get(id);
    if (!s) return;
    if (s.siege) s.ended = this.game.time;
    s.wanted = 0;
    s.siege = s.high = false;
    s.away = true;
  }

  /** The page of a player says that this mixer has had enough of its hole. */
  dismiss(id: number, n: number): void {
    const o = this.ids.get(n)?.o;
    const c = this.game.traffic.cars.find((k) => k.active && k.obj === o);
    if (c?.prey && c.prey === this.seats.get(id)) this.game.chase.dismiss(c);
  }

  private names(eyes: readonly Eye[]): number[] {
    return [...this.seats].filter(([, s]) => eyes.includes(s)).map(([id]) => id);
  }

  /** Those who have one common file, and whether they are close to each other. */
  joint(): { ids: number[]; close: boolean } {
    const { chase } = this.game;
    return { ids: this.names([...chase.joint.keys()]), close: chase.close };
  }

  /** Works on the city around a place, for some milliseconds. */
  ahead(x: number, z: number, budget: number): void {
    this.game.world.prepare(x, z, budget, () => performance.now());
  }

  leave(id: number): void {
    this.seats.delete(id);
  }

  /** Where a player is now, and what the page of that player shows. */
  look(id: number, { spot, aspect, zoom, wanted, siege, high }: Own): void {
    const s = this.seats.get(id);
    if (!s) return;
    const { time } = this.game;
    // A page can say what it likes, and the others are told.
    const may = (what: 'siege' | 'high', on: boolean): boolean => {
      if (!on || s[what]) return on;
      if (time < s.calm[what]) return false;
      s.calm[what] = time + CALM;
      if (what === 'siege' && time - s.ended > PAUSE) s.since = time;
      return true;
    };
    if (s.siege && !siege) s.ended = time;
    Object.assign(s, spot, { silent: 0, away: false, aspect, wanted, siege: may('siege', siege), high: may('high', high) });
    if (s.siege && time - s.since > LONGEST) {
      s.siege = s.high = false;
      s.ended = time;
      s.calm = { siege: time + QUIET, high: time + QUIET };
    }
    s.lens.wish = zoom;
  }

  /** A page has let these fall into its hole. `fits` says whether that can be, by where and how large they are here. Returns how many count. */
  caught(id: number, list: readonly number[], fits: (o: Obj) => boolean): number {
    const seat = this.seats.get(id);
    if (!seat) return 0;
    let n = 0;
    for (const k of list) {
      const t = this.ids.get(k);
      if (!t) continue;
      if (t.look.role === Role.Animal || !fits(t.o)) {
        // As if the page had never heard of it: so it is told, and has it back.
        seat.known.delete(k);
        continue;
      }
      n++;
      this.eaten.set(k, id);
      if (this.eaten.size > RECENT) {
        const [oldest] = this.eaten.keys();
        this.eaten.delete(oldest!);
      }
      const c = this.game.traffic.cars.find((k) => k.active && k.obj === t.o);
      const help = c && this.game.chase.eaten(c, seat);
      if (help) this.helps.push({ of: this.names(help.of), by: id, left: help.left });
      this.game.surrender(t.o);
    }
    return n;
  }

  /** A player has taken something out of a chunk. */
  take(b: Bite): void {
    const { world } = this.game;
    const key = chunkKey(b.cx, b.cz);
    const c = world.chunks.get(key);
    this.hushed = true;
    const o = c?.objs[b.index];
    if (o) world.destroy(o);
    else if (!c || c.objs.length === b.of) world.forfeit({ key, index: b.index, of: b.of });
    this.hushed = false;
  }

  step(): void {
    const { game } = this;
    const eyes = [...this.seats.values()];
    game.plan.others = eyes;
    for (const [id, s] of this.seats) {
      s.silent += STEP;
      if (s.silent > ASLEEP) this.spare(id);
      if (s.silent < BLIND) {
        s.x += s.vx * STEP;
        s.z += s.vz * STEP;
      }
      s.lens.follow(s, STEP, s.aspect);
      this.ahead(s.x, s.z, AHEAD / eyes.length);
    }
    game.tend(STEP, eyes);
  }

  /** What has changed in the chunks. */
  changes(): Bite[] {
    const { news } = this;
    this.news = [];
    return news;
  }

  /** Looks at everybody once, before the pages are told. */
  scan(): void {
    const { game } = this;
    const { traffic, cycles, trains, trams, boats, ferries, people, bodies, world } = game;
    const dt = Math.max(STEP, game.time - this.scanned);
    this.scanned = game.time;
    this.scans++;
    const note = (o: Obj, role: Role, sign = 0, of = 0, offset = 0, home: Look['home'] = null): void => this.note(o, role, sign, of, null, offset, home, dt);
    const names = new Map<Eye | null, number>([...this.seats].map(([id, s]) => [s, id]));
    for (const c of traffic.cars) {
      if (!c.active) continue;
      const doors = Math.round(Math.max(0, Math.min(1, c.doors)) * 7) << 5;
      note(c.obj, Role.Car, doors | (c.crash > 0 ? Sign.Crash : 0) | (c.duty ? Sign.Siren : 0) | (c.duty?.there ? Sign.There : 0) | (c.gear < 0 ? Sign.Reverse : 0) | (c.dwell >= 0 ? Sign.Stop : 0), names.get(c.prey) ?? 0);
      if (c.tow) note(c.tow.obj, Role.Tow);
    }
    for (const c of cycles.list) if (c.active) note(c.obj, Role.Cycle);
    for (const b of boats.list) if (b.active) note(b.obj, Role.Boat);
    for (const s of ferries.ships) {
      if (s.obj) note(s.obj, Role.Boat);
      for (const f of s.flaps) if (f) note(f, Role.Thing);
    }
    for (const m of ferries.boarding.movers) note(m.obj, m.walks ? Role.Walker : Role.Thing);
    trains.list.forEach((t, of) => {
      if (t.active) t.cars.forEach((o, k) => note(o, Role.Rail, (t.dwell >= 0 ? Sign.Stop : 0) | (t.v < 0 ? Sign.Reverse : 0), of, k));
    });
    trams.list.forEach((t, of) => {
      if (t.active) t.coaches.forEach(({ obj }, k) => note(obj, Role.Tram, t.dwell >= 0 ? Sign.Stop : 0, of, k));
    });
    for (const w of people.list) if (w.active) note(w.obj, Role.Walker);
    for (const o of world.strays) note(o, Role.Thing);
    for (const b of bodies.list) if (b.active) note(b.obj, Role.Thing);
    for (const c of world.chunks.values()) {
      for (const index of c.herd) {
        const o = c.objs[index];
        if (o) note(o, Role.Animal, 0, 0, 0, { cx: c.cx, cz: c.cz, index });
      }
    }
    // Last, when what they sit on is known.
    const ride = (o: Obj): void => {
      if (o.carrier && this.tracks.has(o.carrier)) this.note(o, Role.Rider, 0, 0, o.carrier, o.offset, null, dt);
    };
    for (const o of traffic.saddles.riders) ride(o);
    for (const t of trains.list) if (t.active) for (const o of t.loads) ride(o);
    for (const [o, t] of this.tracks) if (t.seen !== this.scans) this.drop(o);
  }

  private note(o: Obj, role: Role, sign: number, of: number, on: Obj | null, offset: number, home: Look['home'], dt: number): void {
    const carrier = on ? this.tracks.get(on)!.id : 0;
    let t = this.tracks.get(o);
    if (t?.seen === this.scans) return;
    const old = t?.look;
    if (!old || old.role !== role || old.carrier !== carrier || old.of !== of || old.offset !== offset || old.riders !== o.riders || old.arch !== o.arch.id) {
      const look: Look = { arch: o.arch.id, tint: o.tint >>> 0, look: o.look >>> 0, sx: o.sx, sy: o.sy, sz: o.sz, job: o.job, riders: o.riders, pair: o.pair ? ARCH[o.pair].id : ALONE, role, of, carrier, offset, home };
      if (t) {
        t.look = look;
        t.version++;
      } else {
        t = { id: this.name(), time: 0, o, look, version: 0, seen: 0, x: o.x, z: o.z, y: 0, yaw: 0, vx: 0, vz: 0, turn: null, act: 0, held: 0, aid: 0, sign: 0 };
        this.tracks.set(o, t);
        this.ids.set(t.id, t);
      }
    }
    if (!t) return;
    const vx = (o.x - t.x) / dt;
    const vz = (o.z - t.z) / dt;
    const steady = !on && t.seen === this.scans - 1 && Math.hypot(vx, vz) < JUMP;
    t.seen = this.scans;
    t.x = o.x;
    t.z = o.z;
    t.vx = steady ? vx : 0;
    t.vz = steady ? vz : 0;
    // Seen from what it sits on, if there is anything. The small jumps of animals are left to the page.
    t.y = role === Role.Animal ? 0 : o.y - (on?.y ?? 0);
    t.yaw = yawOf(o) - (on ? yawOf(on) : 0);
    t.turn = !on && role !== Role.Animal && 1 - 2 * (o.qx * o.qx + o.qz * o.qz) < UPRIGHT ? [o.qx, o.qy, o.qz, o.qw, o.lean] : null;
    t.act = o.act;
    t.held = o.held;
    t.aid = o.aid;
    t.sign = sign;
  }

  /** A number that nobody has had for a long time. */
  private name(): number {
    do this.last = (this.last % 65535) + 1;
    while (this.ids.has(this.last));
    return this.last;
  }

  /** Everything that a page does not know yet, or has wrong. After `scan`. */
  tell(id: number): Uint8Array<ArrayBuffer> | null {
    const seat = this.seats.get(id);
    if (!seat) return null;
    const time = ticked(this.game.time);
    const ox = Math.round(seat.x);
    const oz = Math.round(seat.z);
    const reach = seat.lens.range * 1.25 + EARLY;
    const { known } = seat;
    const gone: Moves['gone'] = [];
    const added: Moves['added'] = [];
    const moved: Parameters<typeof packMoves>[6][number][] = [];
    const close = new Set<number>();
    for (const t of this.tracks.values()) {
      const { carrier } = t.look;
      const k = known.get(t.id);
      const far = Math.hypot(t.x - seat.x, t.z - seat.z);
      if (carrier ? !close.has(carrier) : far > reach + (k ? LATER : 0)) continue;
      close.add(t.id);
      const off = OFF + far * OFF_FAR;
      const parts = {
        y: !k || (t.y === 0 ? k.y !== 0 : Math.abs(k.y - t.y) > off),
        turn: !k || !alike(k.turn, t.turn),
        act: !k || k.act !== t.act || k.held !== t.held || k.aid !== t.aid,
        sign: !k || k.sign !== t.sign,
      };
      const fresh = k?.version !== t.version;
      if (fresh) {
        // Whoever is new begins with everything.
        added.push({ id: t.id, ...t.look });
        parts.y = parts.turn = parts.act = parts.sign = true;
      } else if (k && !parts.y && !parts.turn && !parts.act && !parts.sign && between(k.yaw, t.yaw) < TURNED) {
        const dt = time - k.time;
        if (carrier || Math.hypot(k.x + k.vx * dt - t.x, k.z + k.vz * dt - t.z) < off) continue;
      }
      const { y, yaw, vx, vz, turn, act, held, aid, sign, version } = t;
      const now = { id: t.id, time, x: carrier ? ox : t.x, z: carrier ? oz : t.z, y: parts.y ? y : k!.y, yaw, vx, vz, turn: parts.turn ? turn : k!.turn, act, held, aid, sign, version };
      rounded(now, ox, oz);
      known.set(t.id, now);
      moved.push({ of: now, parts });
    }
    for (const k of known.keys()) {
      if (close.has(k)) continue;
      known.delete(k);
      gone.push({ id: k, by: this.eaten.get(k) ?? 0 });
    }
    const shut = this.barriers(seat, reach);
    const text = shut.join();
    const news = text !== seat.shut;
    seat.shut = text;
    return packMoves(time, ox, oz, news ? shut : null, gone, added, moved);
  }

  /** Level crossings with closed barriers around a page. */
  private barriers(seat: Seat, reach: number): number[] {
    const { trains, world } = this.game;
    if (!trains.list.some((t) => t.active)) return [];
    const out = new Set<number>();
    for (const c of world.chunks.values()) {
      if (Math.hypot((c.cx + 0.5) * CH - seat.x, (c.cz + 0.5) * CH - seat.z) > reach + CH) continue;
      for (const { node } of c.data.gates) if (out.size < BARRIERS && trains.closed(node)) out.add(node.id);
    }
    return [...out].sort((a, b) => a - b);
  }
}
