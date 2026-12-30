/**
 * The other holes in a shared city, as this page has them. It reports ten times a second where its own
 * hole is and what is gone, and lets things fall into the holes of the others. Whatever moves by itself
 * comes from the session as well, see cast.ts.
 */
import { packTaken, unpackTaken, type Frozen, type Taken } from '../sim/frozen';
import type { Game, GameOptions } from '../sim/game';
import type { Gap } from '../sim/gaps';
import { massForRadius } from '../sim/rules';
import { chunkKey, type Loan, type Obj } from '../sim/world';
import { LATE, Streets, TOW } from './cast';
import { unpackMoves, type Moves } from './moves';
import type { Called } from './names';
import { BEAT, Fate, MOST_BITES, PROTOCOL, REMEMBERED, STREETS, kindOf, nameOf, packReport, unpackPassed, unpackRefused, type Ask, type Bite, type Hello, type Mate, type News, type Spot, type Why } from './protocol';

/** Seconds for which a hole goes straight on when nothing is heard of it. */
const BLIND = 0.3;
/** Seconds until something that has come back tries again to do so where nobody looks. */
const AGAIN = 0.5;

export type Welcome = Extract<News, { t: 'welcome' }>;

/** As much of a WebSocket as is needed here. */
export interface Line {
  readonly readyState: number;
  onmessage: ((e: MessageEvent) => void) | null;
  onclose: ((e: CloseEvent) => void) | null;
  send(data: Uint8Array<ArrayBuffer> | string): void;
}
const OPEN = 1;

/** Seconds between two times that our points are told. */
const POINTS = 1;
/** Seconds that the big operation loses with every truck that a friend eats. */
export const HINDER = 10;
/** From here on somebody is highly wanted. Several of them get one common file. */
export const HIGH = 4;
/** How fast the corks come during a joint operation, for holes that are close to each other and for others. */
const PACE_CLOSE = 1.25;
const PACE_APART = 0.7;
/** Seconds after which a page that nobody looks at works off what it has heard. */
const ASLEEP = 1;

/** Not let in, or nobody has answered. */
export class Refused extends Error {
  constructor(readonly why: Why | 'away') {
    super(why);
  }
}

/** On the way in. */
export interface Visit {
  company: Promise<Company>;
  /** Without waiting for anybody else. */
  begin(): void;
  leave(): void;
}

/** Goes to the session. `waiting` is told the code while nobody else is there. */
export function knock(url: string, hello: Omit<Hello, 't' | 'protocol'>, waiting: (n: Extract<News, { t: 'waiting' }>) => void, now = (): number => performance.now() / 1000): Visit {
  const line = new WebSocket(url);
  line.binaryType = 'arraybuffer';
  const say = (a: Ask): void => {
    if (line.readyState === OPEN) line.send(JSON.stringify(a));
  };
  const company = new Promise<Company>((done, fail) => {
    line.onopen = () => line.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL, ...hello } satisfies Hello));
    line.onerror = line.onclose = () => fail(new Refused('away'));
    line.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      const n = JSON.parse(e.data) as News;
      if (n.t === 'waiting') waiting(n);
      else if (n.t === 'no') fail(new Refused(n.why));
      else if (n.t === 'welcome') {
        line.onerror = null;
        if (n.protocol === PROTOCOL && n.world === hello.world) return done(new Company(line, n, now));
        line.close();
        fail(new Refused('version'));
      }
    };
  });
  return {
    company,
    begin: () => say({ t: 'begin' }),
    leave: () => {
      say({ t: 'bye' });
      line.close();
    },
  };
}

interface Friend {
  name: Called;
  look: number;
  score: number;
  /** Its page has lost the connection. */
  away: boolean;
  /** When it opens again, by our clock. 0 while it is open. */
  opens: number;
  /** The Department has begun its big operation there. */
  siege: boolean;
  /** Where it was, and when that was heard. */
  path: { at: number; spot: Spot }[];
  gap: Gap | null;
}

export class Company {
  readonly friends = new Map<number, Friend>();
  /** For measuring. Bytes are those of the messages, without what the network adds. */
  readonly stats = { sent: 0, sentBytes: 0, got: 0, gotBytes: 0, told: 0, heard: 0, refused: 0, strange: 0, moves: 0, movesBytes: 0 };
  open = true;
  /** When our own hole opens again, by our clock. 0 while it is open. */
  opens = 0;
  /** The points of those who have left. */
  past: number;
  /** How it went for all, when the city is over. */
  ended: { scores: [id: number, n: number][]; past: number } | null = null;
  /** Those who have one common file, and whether they are close to each other. */
  joint: { ids: readonly number[]; close: boolean } = { ids: [], close: false };
  /** Is told whatever happens to the players. */
  on: (n: News) => void = () => undefined;
  onlost: () => void = () => undefined;
  private told = 0;
  private toldAt = 0;
  private updated: number;
  /** Width of the picture, for a height of 1. Whoever draws it keeps it up to date. */
  aspect = 1.6;
  private game: Game | null = null;
  private wait = 0;
  private readonly bites: Bite[] = [];
  private readonly news: { id: number; bite: Bite; at: number }[] = [];
  streets: Streets | null = null;
  /** What was told before the run began. */
  private readonly early: Moves[] = [];
  /** What is only away for a while, and what is back but does not stand there yet. */
  private readonly lent = new Map<string, Bite>();
  private returning: Bite[] = [];
  private again = 0;
  /** What is taken out of the city right now is not our doing. */
  private hearing = false;
  private readonly since: number;

  constructor(
    private readonly line: Line,
    readonly welcome: Welcome,
    private readonly now: () => number,
  ) {
    this.since = this.updated = now();
    this.past = welcome.past;
    if (welcome.wait > 0) this.opens = this.since + welcome.wait;
    for (const m of welcome.mates) this.meet(m);
    for (const b of welcome.lent) this.lent.set(nameOf(b), b);
    line.onmessage = (e) => this.hear(e.data as unknown);
    line.onclose = () => {
      this.open = false;
      if (!this.ended) this.onlost();
    };
  }

  private meet({ id, name, look, score, away, wait, siege }: Mate): void {
    this.friends.set(id, { name, look, score, away, opens: wait > 0 ? this.now() + wait : 0, siege, path: [], gap: null });
  }

  private say(a: Ask): void {
    if (this.open && this.line.readyState === OPEN) this.line.send(JSON.stringify(a));
  }

  sign(sign: number): void {
    this.say({ t: 'sign', sign });
  }

  /** Our hole has closed. The session says when it opens again, or that it was the last one. */
  close(): void {
    if (this.opens) return;
    this.tell();
    this.say({ t: 'score', n: Math.round(this.game!.score) });
    this.say({ t: 'closed' });
    this.opens = Infinity;
  }

  /** For good. */
  leave(): void {
    this.say({ t: 'score', n: Math.round(this.game?.score ?? 0) });
    this.say({ t: 'bye' });
  }

  /** What all of them have together. */
  get total(): number {
    let n = this.past + Math.round(this.game?.score ?? 0);
    for (const f of this.friends.values()) n += f.score;
    return n;
  }

  /** The clock of the city, the same for all. */
  private get time(): number {
    return this.welcome.time + this.now() - this.since;
  }

  /** The run that begins here, or goes on: `run` is what was kept of it. */
  opening(run: Frozen | null = null): Pick<GameOptions, 'seed' | 'x' | 'z' | 'mass' | 'mode' | 'joined' | 'from'> & { seed: number } {
    const { seed, x, z, r, season, christmas, taken } = this.welcome;
    const joined = { time: this.time, season, christmas, taken: this.without(unpackTaken(taken, REMEMBERED)) };
    if (run?.seed === seed) return { seed, joined, from: { ...run, x, z, taken: '' } };
    return { seed, x, z, mass: massForRadius(r), mode: 'hungry', joined };
  }

  /** Leaves out what is only away as well. It is given back later. */
  private without(taken: readonly Taken[]): Taken[] {
    const all = new Map(taken.map((t) => [chunkKey(t[0], t[1]), t]));
    for (const b of this.lent.values()) {
      const at = chunkKey(b.cx, b.cz);
      let t = all.get(at);
      if (!t) all.set(at, (t = [b.cx, b.cz, new Uint8Array((b.of + 7) >> 3)]));
      t[2][b.index >> 3]! |= 1 << (b.index & 7);
    }
    return [...all.values()];
  }

  /** Has the run begun? */
  get busy(): boolean {
    return !!this.game;
  }

  attach(game: Game): void {
    this.game = game;
    game.world.memory = REMEMBERED;
    game.score = Math.max(game.score, this.welcome.score);
    if (this.opens) game.over = true;
    game.world.onForfeit = (loan, o, runs) => this.lost(loan, o, runs);
    this.streets = new Streets(game, this.now, (id) => this.friends.get(id)?.gap ?? null, this.welcome.id);
    game.cast = this.streets;
    for (const m of this.early.splice(0)) this.streets.hear(m);
    this.share(this.joint);
  }

  /** Do we have one file together with somebody else? */
  get shares(): boolean {
    return this.joint.ids.includes(this.welcome.id);
  }

  private share(joint: Company['joint']): void {
    this.joint = joint;
    if (!this.game) return;
    const { air } = this.game.crews;
    air.pace = !this.shares ? 1 : joint.close ? PACE_CLOSE : PACE_APART;
    if (this.shares && !this.opens) air.call();
  }

  /** Everything that is gone, to compare with others in the city. */
  gone(): string {
    const back = (key: number, bits: Uint8Array): Uint8Array => {
      const out = bits.slice();
      for (const b of this.lent.values()) if (chunkKey(b.cx, b.cz) === key) out[b.index >> 3]! &= ~(1 << (b.index & 7));
      return out;
    };
    const all = [...this.game!.world.missing()].map(([cx, cz, bits]): Taken => [cx, cz, back(chunkKey(cx, cz), bits)]);
    return packTaken(all.filter(([, , bits]) => bits.some((b) => b > 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  }

  private lost({ key: at, index, of }: Loan, o: Obj | null, runs: boolean): void {
    if (this.hearing || !this.open) return;
    const { hole, world } = this.game!;
    const c = world.chunks.get(at);
    if (!c) return;
    // People who run away are gone from their place as well.
    const fell = o && !runs && Math.hypot(o.x - hole.x, o.z - hole.z) < hole.r * 2.5 + o.reach + 4 && o.need <= hole.r * 1.12;
    this.bites.push({ cx: c.cx, cz: c.cz, index, of, kind: kindOf(c.data.items[index]?.arch.key ?? ''), fate: fell ? Fate.Fell : Fate.Gone });
  }

  update(dt: number): void {
    const { game } = this;
    if (!game || !this.open) return;
    this.updated = this.now();
    // A page that draws slowly falls behind, and it would be another time of the day there.
    game.time = Math.max(game.time, this.time);
    // What the streets did is shown together with those who move there, a moment later.
    while (this.news[0] && this.news[0].at <= this.now()) {
      const { id, bite } = this.news.shift()!;
      this.apply(id, bite);
    }
    this.restore(dt);
    for (const f of this.friends.values()) this.follow(f);
    game.site = this.needy();
    if (this.opens) return;
    this.wait -= dt;
    if (this.wait > 0 || this.line.readyState !== OPEN) return;
    this.wait = Math.max(0, this.wait + BEAT);
    this.tell();
    const score = Math.round(game.score);
    if (score === this.told || this.now() - this.toldAt < POINTS) return;
    this.told = score;
    this.toldAt = this.now();
    this.say({ t: 'score', n: score });
  }

  private tell(): void {
    const game = this.game!;
    if (!this.open || this.line.readyState !== OPEN) return;
    const bites = this.bites.splice(0, MOST_BITES);
    const { air } = game.crews;
    const siege = air.siege.phase !== 'none';
    const high = game.attention >= HIGH && air.truce <= 0;
    const m = packReport({ spot: game.hole, bites, aspect: this.aspect, zoom: game.lens.wish, caught: this.streets!.caught(), wanted: game.crews.wanted(game.attention), siege, high });
    this.line.send(m);
    this.stats.sent++;
    this.stats.sentBytes += m.length;
    this.stats.told += bites.length;
    for (const n of this.streets!.dismissed()) this.say({ t: 'home', n });
  }

  private hear(data: unknown): void {
    this.stats.got++;
    if (typeof data === 'string') {
      this.stats.gotBytes += data.length;
      return this.happen(JSON.parse(data) as News);
    }
    if (!(data instanceof ArrayBuffer)) return;
    // Nobody draws a hidden page, and what it hears must not pile up.
    if (this.game && this.now() - this.updated > ASLEEP) this.doze();
    const b = new Uint8Array(data);
    this.stats.gotBytes += b.length;
    const moves = unpackMoves(b);
    if (moves) {
      this.stats.moves++;
      this.stats.movesBytes += b.length;
      if (this.streets) this.streets.hear(moves);
      else this.early.push(moves);
      return;
    }
    const refused = unpackRefused(b);
    if (refused) {
      this.stats.refused += refused.length;
      return;
    }
    const r = unpackPassed(b);
    if (!r) return;
    const at = this.now() + LATE;
    if (r.id === STREETS) {
      for (const bite of r.bites) this.news.push({ id: STREETS, bite, at });
      return;
    }
    const f = this.friends.get(r.id);
    if (!f) return;
    if (!f.opens) f.path.push({ at: this.now(), spot: r.spot });
    if (f.path.length > 20) f.path.shift();
    for (const bite of r.bites) this.news.push({ id: r.id, bite, at });
    this.stats.heard += r.bites.length;
  }

  private doze(): void {
    this.updated = this.now();
    while (this.news[0] && this.news[0].at <= this.now()) {
      const { id, bite } = this.news.shift()!;
      this.apply(id, bite);
    }
    this.streets!.update();
  }

  private happen(n: News): void {
    if (n.t === 'joined') this.meet({ id: n.id, name: n.name, look: n.look, score: 0, away: false, wait: 0, siege: false });
    else if (n.t === 'left') {
      this.past = n.past;
      this.part(n.id);
    } else if (n.t === 'over') this.ended = { scores: n.scores, past: n.past };
    else if (n.t === 'open' && n.id === this.welcome.id) {
      this.opens = 0;
      this.game?.reopen(n.x, n.z, n.r);
    } else if (n.t === 'closed' && n.id === this.welcome.id) this.opens = this.now() + n.wait;
    else if (n.t === 'joint') this.share({ ids: n.ids, close: n.close });
    else if (n.t === 'helped') {
      const { air } = this.game!.crews;
      if (n.ids.includes(this.welcome.id)) {
        if (n.left > 0) air.hinder(HINDER);
        else air.abandon();
      }
    } else if ('id' in n) {
      const f = this.friends.get(n.id);
      if (!f) return;
      if (n.t === 'score') f.score = n.n;
      else if (n.t === 'siege') f.siege = n.on;
      else if (n.t === 'away' || n.t === 'back') f.away = n.t === 'away';
      else if (n.t === 'closed' || n.t === 'open') {
        f.opens = n.t === 'closed' ? this.now() + n.wait : 0;
        f.path.length = 0;
        f.siege = false;
        if (f.gap) f.gap.life = 0;
        f.gap = null;
        if (n.t === 'open') f.path.push({ at: this.now(), spot: { x: n.x, z: n.z, r: n.r, vx: 0, vz: 0 } });
      }
    }
    this.on(n);
  }

  /** Where a friend is, as it is shown here. */
  where(id: number): { x: number; z: number; r: number } | null {
    const f = this.friends.get(id);
    return f && !f.opens ? (f.gap ?? f.path[0]?.spot ?? null) : null;
  }

  /** The closest friend around whom the big operation is on. */
  private needy(): { x: number; z: number; r: number } | null {
    const { hole } = this.game!;
    let best = null;
    let least = Infinity;
    for (const [id, f] of this.friends) {
      const at = f.siege && !this.opens ? this.where(id) : null;
      const d = at ? Math.hypot(at.x - hole.x, at.z - hole.z) : Infinity;
      if (d < least) [best, least] = [at, d];
    }
    return best;
  }

  private part(id: number): void {
    const f = this.friends.get(id);
    if (f?.gap) f.gap.life = 0;
    this.friends.delete(id);
  }

  /** Moves the opening of a friend to where it was a moment ago. */
  private follow(f: Friend): void {
    const { path } = f;
    const at = this.now() - LATE;
    while (path.length > 1 && path[1]!.at <= at) path.shift();
    const a = path[0];
    if (!a) return;
    const b = path[1];
    const g = (f.gap ??= this.game!.organs.gaps.open('friend', a.spot.x, a.spot.z, a.spot.r));
    if (!g) return;
    g.look = f.look;
    if (b) {
      const k = Math.max(0, Math.min(1, (at - a.at) / Math.max(0.001, b.at - a.at)));
      g.x = a.spot.x + (b.spot.x - a.spot.x) * k;
      g.z = a.spot.z + (b.spot.z - a.spot.z) * k;
      g.full = a.spot.r + (b.spot.r - a.spot.r) * k;
    } else {
      const t = Math.max(0, Math.min(BLIND, at - a.at));
      g.x = a.spot.x + a.spot.vx * t;
      g.z = a.spot.z + a.spot.vz * t;
      g.full = a.spot.r;
    }
    g.r = g.full;
    g.vx = a.spot.vx;
    g.vz = a.spot.vz;
  }

  /** Puts back what is no longer away, as soon as nobody looks. */
  private restore(dt: number): void {
    this.again -= dt;
    if (this.again > 0 || this.returning.length === 0) return;
    this.again = AGAIN;
    this.returning = this.returning.filter((b) => !this.game!.world.giveBack({ key: chunkKey(b.cx, b.cz), index: b.index, of: b.of }));
  }

  /** Somebody else has taken this, or it has left by itself: here it goes as well. */
  private apply(id: number, b: Bite): void {
    const game = this.game!;
    const { world } = game;
    const at = chunkKey(b.cx, b.cz);
    const c = world.chunks.get(at);
    const it = c?.data.items[b.index];
    if (c && (c.objs.length !== b.of || (it && kindOf(it.arch.key) !== b.kind))) {
      this.stats.strange++;
      return;
    }
    const name = nameOf(b);
    // Whatever it is now, it does not come back as it was announced before.
    this.returning = this.returning.filter((q) => nameOf(q) !== name);
    if (b.fate === Fate.Lent) this.lent.set(name, b);
    else if (this.lent.delete(name) && b.fate === Fate.Back) this.returning.push(b);
    if (b.fate === Fate.Back) return;
    this.hearing = true;
    const o = c?.objs[b.index];
    if (!o) world.forfeit({ key: at, index: b.index, of: b.of });
    else {
      const gap = this.friends.get(id)?.gap;
      const seen = !world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy);
      if (b.fate === Fate.Fell && gap && seen) {
        // It has fitted there, whatever this page thinks.
        o.need = Math.min(o.need, gap.r * 0.95);
        if (!game.claim(o, 0, 0, gap, TOW)) world.destroy(o);
      } else if (b.fate !== Fate.Gone || id === STREETS || !seen || o.arch.cat === 'people' || !game.claim(o, 0, 0)) world.destroy(o);
    }
    this.hearing = false;
  }
}
