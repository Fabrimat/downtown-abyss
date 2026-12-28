/**
 * What happens in a stadium. Twelve players and a referee are after one ball, and the stands follow it. Every ball that
 * goes down the hole counts for the hole, on the same board as the goals. After the last one, or when there is too
 * little left to play with, everybody goes home through the gates. When a part of the stands goes down they run.
 * A hole that is too large to play around and does not go away ends the match as well.
 *
 * The city knows what is missing, and everything follows from that. Only that a match is over has to be kept. The steps can be
 * taken in any order, and nothing waits for something that is gone.
 */
import { clamp, damp, turnTo } from '../core/math';
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { JOB, type Role } from './folk';
import type { People } from './people';
import { AWAY, HOME, SEATS } from './plan/stadiumyard';
import { localOf, siteOf, yawAt } from './plan/site';
import { FIELD, GATES, GOAL, GOALS, GOAL_HALF, GRASS, MASTS, MID, SHELLS, STANDS, type Spot, type Stadium } from './plan/stadium';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/**
 * `goal`: one of the teams has scored. `ball`: the hole has. `won`: it was the last ball. `dark`: the first mast is gone.
 * `off`: there is too little left to play with, or too much hole. `panic`: a part of the stands went down.
 */
export type MatchEvent = 'goal' | 'ball' | 'won' | 'dark' | 'off' | 'panic';

export interface MatchHooks {
  match(e: MatchEvent, x: number, z: number): void;
}

/** So many balls there are. */
export const BALLS = 3;
/** Fewer players than this do not go on. */
const LEAST = 5;
/** Nobody plays around a hole of this radius for longer than so many seconds. */
const WIDE = 7;
export const PATIENCE = 20;
/** Seconds until everybody has left, in order and in panic, and how much longer the streets are full after that. */
export const ORDER = 55;
export const PANIC = 20;
const AFTER = 40;
/** Seconds between two people at the same gate. */
const DRIP = [0.55, 0.2] as const;
/** Seconds until somebody throws the next ball back onto the pitch. */
const THROW = 3.2;
/** How often the parts are counted. */
const LOOK = 0.25;
/** So close to the stadium things are looked at. */
const NEAR = 420;
/** Metres per second: players, passes, and shots. */
const RUN = 5.4;
const PASS = 11;
const SHOT = 17;
/** How well the grass slows the ball down, and the pull of the earth. */
const ROLL = 3.4;
const FALL = 9.8;
/** Metres from a goal within which somebody shoots, and the share of shots that a keeper holds. */
const RANGE = 13;
const SAVED = 0.7;
/** The wave: seconds for a round, and between two of them. */
const ROUND = 9;
const PAUSE = [22, 45] as const;
/** So close one sees everybody leave, from so many metres away as a whole, and for so many seconds. */
const STANDS_BACK = 62;
const WHOLE = 118;
const SHOWN = 7;

/** Where a team stands when the ball is in the middle, seen by those who play towards +a. The keeper comes first. */
const LINEUP = [[-25.6, 0], [-14, -5.6], [-14, 5.6], [-3, 0], [7, -5], [7, 5]] as const;

export interface Player {
  obj: Obj;
  /** 0 at home, 1 the guests, -1 the referee. */
  team: -1 | 0 | 1;
  keeper: boolean;
  /** Its place in the line-up, its place now, both from the middle of the pitch, and its speed. */
  a0: number;
  b0: number;
  a: number;
  b: number;
  va: number;
  vb: number;
  yaw: number;
  /** Seconds until it decides again, and until it may touch the ball again. */
  mind: number;
  wait: number;
}

type Target = { x: number; z: number; r: number };

export class Match {
  phase: 'none' | 'play' | 'order' | 'panic' | 'empty' = 'none';
  /** Goals of those at home, of their guests, and of the hole. */
  readonly score: [number, number, number] = [0, 0, 0];
  /** Share of the people who are still in the stands, how loud they are, and seconds that all of this has gone on. */
  share = 1;
  cheer = 0;
  time = 0;
  /** How far round the wave has come, from 0 to 1, and how high it is. */
  wave = 0;
  swell = 0;
  /** Are the lamps on? */
  lit = true;
  ball: Obj | null = null;
  /** The chunks of the stadiums in which the match is over. The balls are not in the city, so it cannot know about them. */
  readonly ended: [cx: number, cz: number][] = [];
  readonly players: Player[] = [];
  /** Everything here that the hole may take and that has no place of its own in the city. */
  readonly near: Obj[] = [];
  /** Seconds in which the streets around are full of those on their way home. */
  busy = 0;
  private q: Stadium | null = null;
  private id = NaN;
  private rng = new Rng(1);
  private look = 0;
  private seen = false;
  private dark = 0;
  private left = 0;
  private shown = 0;
  private quiet = 0;
  private drip = 0;
  /** Seconds that a hole too large to play around has been on the pitch. */
  private filled = 0;
  private gate = 0;
  private missing = new Set<number>();
  /** The ball: its place from the middle of the pitch, its height, its speed, and who has it. */
  private a = 0;
  private b = 0;
  private h = 0;
  private va = 0;
  private vb = 0;
  private vh = 0;
  /** The hole, from the middle of the pitch as well. */
  private ha = 0;
  private hb = 0;
  private hr = 0;
  private owner: Player | null = null;
  private last: Player | null = null;
  /** Seconds until there is another one. */
  private next = 0;
  /** Has the keeper made up their mind about this shot? */
  private judged = true;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly hooks: MatchHooks,
  ) {}

  /** How far away the camera has to be for a hole here to see everybody leave. 0 when nothing happens. */
  show(h: Target): number {
    if (!this.q || this.shown <= 0) return 0;
    const [x, z] = siteOf(this.q, 0, MID);
    return Math.hypot(x - h.x, z - h.z) < STANDS_BACK + h.r * 3 ? WHOLE : 0;
  }

  /** How much is going on, for the ears: 0 to 1. */
  get noise(): number {
    if (this.phase === 'none' || this.phase === 'empty') return 0;
    return this.share * (this.phase === 'play' ? 0.55 + 0.45 * this.cheer : this.phase === 'panic' ? 1 : 0.5);
  }

  /** How strong the light on the pitch is: a quarter for each mast. */
  get lamps(): number {
    return this.lit ? 1 - this.dark / MASTS.length : 0;
  }

  /** The middle of the pitch, or null when there is no stadium nearby. */
  get middle(): [number, number] | null {
    return this.q && this.phase !== 'none' ? siteOf(this.q, 0, MID) : null;
  }

  update(dt: number, h: Target): void {
    this.busy = Math.max(0, this.busy - dt);
    const q = this.world.arena;
    if (!q) return;
    if (this.id !== q.id) {
      this.clear();
      this.reset(q);
    }
    const [mx, mz] = siteOf(q, 0, MID);
    if (Math.hypot(mx - h.x, mz - h.z) > NEAR || !this.there(q)) return this.away();
    this.time += dt;
    this.shown = Math.max(0, this.shown - dt);
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      this.inspect(q);
    }
    this.cheer = Math.max(0, this.cheer - dt * 0.3);
    if (this.phase === 'play') {
      this.play(q, dt, h);
      this.round(dt);
    } else if (this.phase === 'order' || this.phase === 'panic') this.leave(q, dt);
    if (this.phase !== 'play') this.swell = Math.max(0, this.swell - dt);
  }

  /** The hole has got one of `near`. */
  eaten(o: Obj): void {
    const k = this.near.indexOf(o);
    if (k >= 0) this.near.splice(k, 1);
    if (o === this.ball) {
      const [x, z] = [o.x, o.z];
      this.ball = this.owner = null;
      this.next = THROW;
      if (this.phase !== 'play') return;
      this.score[2]++;
      this.cheer = 1;
      const won = this.score[2] >= BALLS;
      this.hooks.match(won ? 'won' : 'ball', x, z);
      if (won) this.end('order');
      return;
    }
    const p = this.players.findIndex((w) => w.obj === o);
    if (p < 0) return;
    if (this.owner === this.players[p]) this.owner = null;
    if (this.last === this.players[p]) this.last = null;
    this.players.splice(p, 1);
    this.cheer = Math.max(this.cheer, 0.7);
  }

  /** Sends everybody home, as if a part of the stands had gone down. For the developer tools. False when there is no match nearby. */
  alarm(): boolean {
    if (this.phase !== 'play' || !this.q) return false;
    this.hooks.match('panic', ...siteOf(this.q, 0, MID));
    this.end('panic');
    return true;
  }

  /** Is the ground there on which they play? */
  private there(q: Stadium): boolean {
    for (const a of [-GRASS[0], 0, GRASS[0]]) for (const b of [-GRASS[1], GRASS[1]]) if (!this.world.chunkAt(...siteOf(q, a, MID + b))) return false;
    return true;
  }

  /** Out of sight there is no match. Whoever comes back finds a new one, unless the last one had an end. */
  private away(): void {
    if (this.near.length > 0) this.clear();
    if (this.phase === 'play') this.phase = 'none';
    else if (this.phase === 'order' || this.phase === 'panic') this.over();
    this.seen = false;
  }

  private clear(): void {
    for (const o of this.near) this.world.destroy(o);
    this.near.length = this.players.length = 0;
    this.ball = this.owner = this.last = null;
  }

  private reset(q: Stadium): void {
    this.q = q;
    this.id = q.id;
    this.phase = 'none';
    this.score.fill(0);
    this.missing.clear();
    this.share = 1;
    this.cheer = this.swell = this.wave = this.look = this.dark = this.shown = this.filled = 0;
    this.lit = true;
    this.seen = false;
    this.rng = new Rng(hash(this.world.seed, q.id, 663));
    this.quiet = this.rng.range(6, 14);
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  private piece(key: ArchKey, { a, b }: Pick<Spot, 'a' | 'b'>): Obj | null | undefined {
    const [x, z] = siteOf(this.q!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** Looks what is left. */
  private inspect(q: Stadium): void {
    const masts = MASTS.map((s) => this.piece('stadiummast', s));
    const goals = GOALS.map((s) => this.piece('goal', s));
    const stands = STANDS.map((s) => this.piece('stand', s));
    const walls = SHELLS.map((s) => this.piece('stadiumwall', s));
    const parts = [...stands, ...walls];
    const all = ![...masts, ...goals, ...parts].includes(undefined);
    const dark = masts.filter((o) => o === null).length;
    // Those who have left do not go down with their seats.
    for (const o of stands) if (o) o.riders = Math.round(SEATS * this.share);
    this.shine(masts);
    if (!all) return;
    const news = this.seen;
    this.seen = true;
    let fell: Spot | null = null;
    for (const [k, o] of parts.entries()) {
      if (o !== null || this.missing.has(k)) continue;
      this.missing.add(k);
      fell = k < STANDS.length ? STANDS[k]! : SHELLS[k - STANDS.length]!;
    }
    const short = dark > 1 || goals.includes(null);
    if (!news) {
      this.dark = dark;
      if (this.phase !== 'none') return;
      // What was gone already when it came into the picture is no news. There is no match in a ruin, and no second one.
      if (this.missing.size > 0 || short || this.finished(q)) return this.over();
      return this.begin(q);
    }
    if (fell && (this.phase === 'play' || (this.phase === 'order' && this.share > 0.15))) {
      this.hooks.match('panic', ...siteOf(q, fell.a, fell.b));
      this.dark = dark;
      return this.end('panic');
    }
    if (this.phase === 'play') {
      const teams = this.players.length - (this.players.some((p) => p.team < 0) ? 1 : 0);
      if (short || teams < LEAST || this.filled > PATIENCE) {
        this.hooks.match('off', ...siteOf(q, 0, MID));
        this.end('order');
      } else if (dark > this.dark) this.hooks.match('dark', ...siteOf(q, ...at(MASTS[masts.indexOf(null)]!)));
    }
    this.dark = dark;
  }

  /** The masts light up the pitch, or do not. */
  private shine(masts: readonly (Obj | null | undefined)[]): void {
    for (const o of masts) {
      if (!o || o.look === (this.lit ? 0 : 1)) continue;
      o.look = this.lit ? 0 : 1;
      this.world.stage.moved(o);
    }
  }

  /** Somebody of this team, at this place. */
  private enter(q: Stadium, role: Role, a: number, b: number, tint: number): Obj {
    const [x, z] = siteOf(q, a, MID + b);
    const o = this.world.spawn(ARCH.person, x, z, 0, 1, 1, 1, tint, State.Driven);
    o.look = hash(this.world.seed, this.rng.int(1 << 30), 43);
    o.job = JOB[role];
    this.near.push(o);
    return o;
  }

  private begin(q: Stadium): void {
    this.phase = 'play';
    this.filled = 0;
    this.lit = true;
    this.share = 1;
    this.score.fill(0);
    const { rng } = this;
    // It has gone on for a while.
    this.score[0] = rng.int(3);
    this.score[1] = rng.int(3);
    for (const team of [0, 1] as const) {
      for (const [k, [u, v]] of LINEUP.entries()) {
        const s = team === 0 ? 1 : -1;
        const [a, b] = [u * s, v * s];
        const obj = this.enter(q, k === 0 ? 'keeper' : team === 0 ? 'home' : 'guest', a, b, team === 0 ? HOME : AWAY);
        this.players.push({ obj, team, keeper: k === 0, a0: a, b0: b, a, b, va: 0, vb: 0, yaw: yawAt(q, s, 0), mind: rng.range(0.4, 1.5), wait: 0 });
      }
    }
    const obj = this.enter(q, 'referee', 1.5, 4, 0x2c2f3a);
    this.players.push({ obj, team: -1, keeper: false, a0: 0, b0: 4, a: 1.5, b: 4, va: 0, vb: 0, yaw: 0, mind: 0, wait: 0 });
    this.serve(q, 0, 0, 0);
    // Everybody is on the pitch from the first picture on.
    for (const p of this.players) this.put(q, p);
  }

  /** Another ball, at this place and height. */
  private serve(q: Stadium, a: number, b: number, h: number): void {
    const [x, z] = siteOf(q, a, MID + b);
    const o = this.world.spawn(ARCH.matchball, x, z, 0, 1, 1, 1, 0xffffff, State.Driven);
    this.ball = o;
    this.near.push(o);
    [this.a, this.b, this.h] = [a, b, h];
    this.va = this.vb = this.vh = 0;
    this.owner = this.last = null;
    this.judged = true;
    o.y = h;
    this.world.stage.moved(o);
  }

  private finished(q: Stadium): boolean {
    const [cx, cz] = chunkOf(q);
    return this.ended.some((e) => e[0] === cx && e[1] === cz);
  }

  /** The last whistle, in one way or the other. */
  private end(how: 'order' | 'panic'): void {
    const q = this.q!;
    this.phase = how;
    this.shown = SHOWN;
    if (!this.finished(q)) this.ended.push(chunkOf(q));
    this.left = how === 'panic' ? PANIC : ORDER;
    this.busy = this.left + AFTER;
    this.cheer = how === 'panic' ? 1 : 0.6;
    this.drip = 0;
    for (const p of this.players) {
      // There is always room for one more on the streets, for they are in the picture already.
      const w = this.people.startle(p.obj, true, true);
      if (!w) continue;
      this.near.splice(this.near.indexOf(p.obj), 1);
      w.speed = how === 'panic' ? 4.4 : 1.7;
      this.people.lead(w, this.route(q, p.a < 0 ? 0 : 1, 0));
      p.team = -1;
    }
    for (let k = this.players.length - 1; k >= 0; k--) if (!this.near.includes(this.players[k]!.obj)) this.players.splice(k, 1);
    this.owner = this.last = null;
  }

  /** From the corner of the pitch through one of the gates, between two of its turnstiles, and past the cars to the road. */
  private route(q: Stadium, gate: number, lane: number): [number, number][] {
    const g = GATES[gate]!;
    const s = gate === 0 ? -1 : 1;
    const a = g.a + [-2.25, -0.75, 0.75, 2.25][lane % 4]!;
    const wide = 1.4 + (lane % 3) * 0.7;
    return [[s * 31, 35.2], [s * 33.2, 33.9], [a, g.b + 2], [a, g.b - 2], [s * wide * 1.6, 18.6], [s * wide, 12], [s * wide, 0.8]].map(([u, v]) => siteOf(q, u!, v!));
  }

  /** The stands empty themselves. As many as the streets can take are seen on their way, the rest is only seen to be gone. */
  private leave(q: Stadium, dt: number): void {
    const run = this.phase === 'panic';
    this.share = Math.max(0, this.share - dt / (run ? PANIC : ORDER));
    this.cheer = Math.max(this.cheer, run ? 0.75 * this.share : 0);
    if (this.ball) this.fly(q, dt);
    if ((this.drip -= dt) <= 0 && this.share > 0) {
      this.drip = DRIP[run ? 1 : 0] / 2;
      const gate = this.gate++ % 2;
      const s = gate === 0 ? -1 : 1;
      // They come out of the door at the end of the front stand, if that is still there.
      const door = STANDS[gate === 0 ? 0 : 3]!;
      if (this.piece('stand', door)) {
        const way = this.route(q, gate, this.gate >> 1).slice(1);
        way[0] = siteOf(q, s * 34, door.b);
        this.people.emerge(...siteOf(q, s * 31.5, door.b), way, run);
      }
    }
    if (this.share <= 0) this.over();
  }

  /** Nobody is left, and the lamps go out. */
  private over(): void {
    this.phase = 'empty';
    this.share = this.cheer = this.swell = 0;
    this.lit = false;
  }

  /** The wave that goes round now and then. */
  private round(dt: number): void {
    if (this.quiet > 0) {
      this.quiet -= dt;
      this.swell = Math.max(0, this.swell - dt * 1.5);
      if (this.quiet <= 0) this.wave = 0;
      return;
    }
    this.wave += dt / ROUND;
    this.swell = Math.min(1, this.swell + dt * 1.5);
    if (this.wave >= 2) this.quiet = this.rng.range(...PAUSE);
  }

  private play(q: Stadium, dt: number, h: Target): void {
    const [ha, hb0] = localOf(q, h.x, h.z);
    const hb = hb0 - MID;
    [this.ha, this.hb, this.hr] = [ha, hb, h.r];
    const large = h.r >= WIDE && Math.abs(ha) < FIELD[0] && Math.abs(hb) < FIELD[1];
    this.filled = Math.max(0, this.filled + (large ? dt : -dt));
    if (this.ball) this.fly(q, dt);
    else if ((this.next -= dt) <= 0) {
      // Somebody in the stands had it, and throws it back in: away from the hole.
      const s = hb > 0 ? -1 : 1;
      this.serve(q, clamp(ha > 0 ? ha - 18 : ha + 18, -18, 18), s * (GRASS[1] + 3.6), 4.4);
      this.vb = -s * 9;
      this.vh = 5.5;
    }
    const { owner } = this;
    for (const p of this.players) {
      p.wait = Math.max(0, p.wait - dt);
      const [ta, tb, pace] = this.goal(p);
      let wa = ta - p.a;
      let wb = tb - p.b;
      const d = Math.hypot(wa, wb);
      const k = d > 0.05 ? (pace * Math.min(1, d / 1.2)) / d : 0;
      wa *= k;
      wb *= k;
      // They play on, but around the hole. They keep off each other as well.
      const [ea, eb] = [p.a - ha, p.b - hb];
      const far = Math.max(0.1, Math.hypot(ea, eb));
      const fear = clamp((h.r + 2.4 - far) / 2, 0, 1.2) * RUN * 1.15;
      wa += (ea / far) * fear;
      wb += (eb / far) * fear;
      for (const o of this.players) {
        if (o === p) continue;
        const [da, db] = [p.a - o.a, p.b - o.b];
        const near = Math.hypot(da, db);
        if (near > 0.01 && near < 1.3) {
          wa += (da / near) * (1.3 - near) * 3;
          wb += (db / near) * (1.3 - near) * 3;
        }
      }
      const soft = damp(5, dt);
      p.va += (wa - p.va) * soft;
      p.vb += (wb - p.vb) * soft;
      p.a = clamp(p.a + p.va * dt, -FIELD[0] + 0.3, FIELD[0] - 0.3);
      p.b = clamp(p.b + p.vb * dt, -FIELD[1] - 1.4, FIELD[1] + 1.4);
      const [fa, fb] = Math.hypot(p.va, p.vb) > 0.6 ? [p.va, p.vb] : [this.a - p.a, this.b - p.b];
      p.yaw += turnTo(p.yaw, yawAt(q, fa, fb)) * damp(8, dt);
      this.put(q, p);
    }
    if (owner && this.ball) this.decide(owner, dt);
    // Loud when it gets close to a goal.
    this.cheer = Math.max(this.cheer, 0.45 * clamp((Math.abs(this.a) - 14) / 10, 0, 1));
  }

  private put(q: Stadium, p: Player): void {
    const o = p.obj;
    [o.x, o.z] = siteOf(q, p.a, MID + p.b);
    o.setYaw(p.yaw);
    this.world.stage.moved(o);
  }

  /** Where somebody wants to go, and how fast. */
  private goal(p: Player): [number, number, number] {
    const { owner } = this;
    if (p.team < 0) return [this.a * 0.8 - 2, this.b * 0.6 + 4, 3.6];
    const way = p.team === 0 ? 1 : -1;
    if (p.keeper) return [p.a0 + (owner === p ? way * 2 : 0), clamp(this.b * 0.5, -GOAL_HALF, GOAL_HALF), 3.8];
    if (!this.ball) return [p.a0, p.b0, 2];
    if (owner === p) return [way * (FIELD[0] - 6), clamp(p.b * 0.7, -6, 6), RUN * 0.82];
    // The one who is closest goes for the ball, unless it is with their own team.
    if (owner?.team !== p.team && this.closest(p.team) === p && !(owner?.keeper ?? false)) return [this.a + this.va * 0.25, this.b + this.vb * 0.25, RUN];
    const ahead = owner ? (owner.team === p.team ? 5 : -5) * way : 0;
    return [clamp(p.a0 + this.a * 0.5 + ahead, -FIELD[0] + 3, FIELD[0] - 3), clamp(p.b0 + this.b * 0.3, -FIELD[1] + 1, FIELD[1] - 1), RUN * 0.72];
  }

  private closest(team: number): Player | null {
    let best: Player | null = null;
    let least = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.keeper) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b) + p.wait * 6;
      if (d < least) [least, best] = [d, p];
    }
    return best;
  }

  /** Runs with it, passes it on, or shoots. */
  private decide(p: Player, dt: number): void {
    if ((p.mind -= dt) > 0) return;
    const { rng } = this;
    const way = p.team === 0 ? 1 : -1;
    if (!p.keeper && way * GOAL - way * p.a < RANGE && Math.abs(p.b) < 9) return this.shoot(p, way);
    let best: Player | null = null;
    let most = -Infinity;
    for (const o of this.players) {
      if (o === p || o.team !== p.team || o.keeper) continue;
      const d = Math.hypot(o.a - p.a, o.b - p.b);
      if (d < 3) continue;
      const free = Math.min(6, ...this.players.filter((w) => w.team === 1 - p.team).map((w) => Math.hypot(w.a - o.a, w.b - o.b)));
      // Nobody passes across a hole if there is another way.
      const t = clamp(((this.ha - p.a) * (o.a - p.a) + (this.hb - p.b) * (o.b - p.b)) / (d * d), 0, 1);
      const over = Math.hypot(p.a + (o.a - p.a) * t - this.ha, p.b + (o.b - p.b) * t - this.hb) < this.hr + 1.2 ? 14 : 0;
      const worth = way * (o.a - p.a) * 0.3 + free + rng.range(0, 5) - d * 0.15 - over;
      if (worth > most) [most, best] = [worth, o];
    }
    if (!best) {
      p.mind = 0.8;
      // With nobody left to pass to, one tries it from anywhere.
      if (!p.keeper) this.shoot(p, way);
      else this.kick(p, way * 14, rng.range(-6, 6), PASS);
      return;
    }
    this.kick(p, best.a + best.va * 0.5, best.b + best.vb * 0.5, PASS);
  }

  private shoot(p: Player, way: number): void {
    this.kick(p, way * GOAL, this.rng.range(-GOAL_HALF, GOAL_HALF) * 1.3, SHOT);
    this.judged = false;
  }

  private kick(p: Player, a: number, b: number, v: number): void {
    const [da, db] = [a - this.a, b - this.b];
    const d = Math.max(0.5, Math.hypot(da, db));
    // Just fast enough to get there, over the heads of the others when it is far.
    const by = v === SHOT ? v : Math.min(v * 1.3, Math.sqrt(9 + 2 * ROLL * d));
    this.va = (da / d) * by;
    this.vb = (db / d) * by;
    this.vh = v === SHOT ? this.rng.range(0.5, 3) : d > 11 ? 3.6 : 0;
    this.owner = null;
    this.last = p;
    this.judged = true;
    p.wait = 0.7;
    p.mind = this.rng.range(0.7, 1.9);
  }

  private hold(p: Player): void {
    this.owner = this.last = p;
    this.judged = true;
    p.mind = p.keeper ? this.rng.range(1.2, 2.2) : this.rng.range(0.6, 1.8);
  }

  /** The ball on its way, and whoever stops it. */
  private fly(q: Stadium, dt: number): void {
    const o = this.ball!;
    const { owner } = this;
    if (owner) {
      const [s, c] = [Math.hypot(owner.va, owner.vb), 0.62];
      const [fa, fb] = s > 0.3 ? [owner.va / s, owner.vb / s] : [owner.team === 0 ? 1 : -1, 0];
      const soft = damp(12, dt);
      this.a += (owner.a + fa * c - this.a) * soft;
      this.b += (owner.b + fb * c - this.b) * soft;
      this.h = Math.max(0, this.h - 6 * dt);
      this.va = owner.va;
      this.vb = owner.vb;
      this.vh = 0;
      // Somebody else puts a foot in between.
      for (const p of this.players) {
        if (p.team < 0 || p.team === owner.team || p.wait > 0 || owner.keeper || Math.hypot(p.a - this.a, p.b - this.b) > 0.9) continue;
        p.wait = 0.8;
        if (!this.rng.chance(0.4)) continue;
        owner.wait = 1.1;
        this.hold(p);
        break;
      }
    } else {
      this.vh -= FALL * dt;
      this.h += this.vh * dt;
      if (this.h <= 0) {
        this.h = 0;
        this.vh = this.vh < -1.5 ? -this.vh * 0.45 : 0;
      }
      const v = Math.hypot(this.va, this.vb);
      const k = v > 0 ? Math.max(0, v - (this.h > 0 ? 0.4 : ROLL) * dt) / v : 0;
      this.va *= k;
      this.vb *= k;
      this.a += this.va * dt;
      this.b += this.vb * dt;
      if (this.phase === 'play') this.catches(q);
      this.edges();
    }
    [o.x, o.z] = siteOf(q, this.a, MID + this.b);
    o.y = this.h;
    // It rolls along the way it goes.
    const v = Math.hypot(this.va, this.vb);
    if (v > 0.1) roll(o, yawAt(q, this.va, this.vb), this.time * 7);
    this.world.stage.moved(o);
  }

  private catches(q: Stadium): void {
    if (this.h > 2.1) return;
    for (const p of this.players) {
      if (p.team < 0 || p.wait > 0) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b);
      if (!this.judged && this.last && p.team !== this.last.team && p.keeper) {
        // One try for each shot, once it is close.
        if (d > 2.6) continue;
        this.judged = true;
        if (this.rng.chance(SAVED)) return this.hold(p);
        p.wait = 1;
        continue;
      }
      if (d < (p.keeper ? 1.1 : 0.75) && this.h < 1.2 && (this.judged || !p.keeper)) return this.hold(p);
    }
    // Behind the line, between the posts, and below the bar. On its way back it does not count again.
    if (this.a * this.va <= 0 || Math.abs(this.a) < FIELD[0] + 0.15 || Math.abs(this.b) > GOAL_HALF || this.h > 2) return;
    const by = this.a > 0 ? 0 : 1;
    this.va = this.vb = this.vh = 0;
    // The board has room for one digit.
    if (this.score[by] < 9) this.score[by]++;
    this.cheer = 1;
    this.hooks.match('goal', ...siteOf(q, this.a, MID + this.b));
    // The keeper gets it out of the net and starts again.
    const keeper = this.players.find((p) => p.keeper && p.team === 1 - by);
    if (keeper) {
      this.hold(keeper);
      keeper.mind = 3.4;
    } else this.back();
  }

  /** It does not leave the grass, once it is on it. */
  private edges(): void {
    const [la, lb] = [FIELD[0] + 0.6, FIELD[1] + 2];
    if (Math.abs(this.a) > la) {
      this.a = Math.sign(this.a) * la;
      this.va *= -0.4;
      const keeper = this.players.find((p) => p.keeper && Math.sign(p.a0) === Math.sign(this.a));
      if (keeper && this.phase === 'play') this.hold(keeper);
    }
    if (Math.abs(this.b) > lb && this.b * this.vb > 0) {
      this.b = Math.sign(this.b) * lb;
      this.vb *= -0.5;
    }
  }

  /** With an empty goal the ball comes back on its own. */
  private back(): void {
    this.va = -Math.sign(this.a) * 9;
    this.vb = this.rng.range(-3, 3);
    this.last = null;
  }
}

const at = (s: Spot): [number, number] => [s.a, s.b];
const chunkOf = (q: Stadium): [cx: number, cz: number] => [Math.floor(q.x / CH), Math.floor(q.z / CH)];

/** Turned by `yaw`, and over to the front by `by`. */
function roll(o: Obj, yaw: number, by: number): void {
  const [s, c, sy, cy] = [Math.sin(by / 2), Math.cos(by / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
