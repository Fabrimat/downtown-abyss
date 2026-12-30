/**
 * What happens in a stadium. Those who play are after one ball, or whatever flies in their sport, and the stands follow
 * it. What they do is up to the rules in `sim/sports`, everything else is here and the same for all. Every ball that
 * goes down the hole counts for the hole, on the same board as the goals. After the last one, or when there is too
 * little left to play with, everybody goes home through the gates. When a part of the stands goes down they run.
 * A hole that is too large to play around and does not go away ends the match as well.
 *
 * The city knows what is missing, and everything follows from that. Only that a match is over has to be kept. The steps can be
 * taken in any order, and nothing waits for something that is gone.
 */
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import { JOB, type Role } from './folk';
import type { People } from './people';
import { SEATS } from './plan/stadiumyard';
import { localOf, siteOf } from './plan/site';
import { GATES, GRASS, GROUNDS, MID, sportOf, type Ground, type Sport, type Spot, type Stadium } from './plan/stadium';
import { Diamond } from './sports/baseball';
import { Basketball } from './sports/basketball';
import { FOOTBALL } from './sports/football';
import { Goals } from './sports/goals';
import { Gridiron } from './sports/gridiron';
import { HOCKEY } from './sports/hockey';
import type { Field, Play, Player } from './sports/play';
import { Meeting } from './sports/athletics';
import { Tennis } from './sports/tennis';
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
/** Nobody plays around a hole of this radius for longer than so many seconds. */
const WIDE = 7;
export const PATIENCE = 20;
/** Seconds until everybody has left, in order and in panic, and how much longer the streets are full after that. */
export const ORDER = 55;
export const PANIC = 20;
const AFTER = 40;
/** Seconds between two people at the same gate. */
const DRIP = [0.55, 0.2] as const;
/** How often the parts are counted. */
const LOOK = 0.25;
/** So close to the stadium things are looked at. */
const NEAR = 420;
/** The wave: seconds for a round, and between two of them. */
const ROUND = 9;
const PAUSE = [22, 45] as const;
/** So close one sees everybody leave, from so many metres away as a whole, and for so many seconds. */
const STANDS_BACK = 62;
const WHOLE = 118;
const SHOWN = 7;

const GAMES: Readonly<Record<Sport, (m: Field, q: Stadium) => Play>> = {
  football: (m, q) => new Goals(m, q, FOOTBALL),
  athletics: (m, q) => new Meeting(m, q),
  baseball: (m, q) => new Diamond(m, q),
  hockey: (m, q) => new Goals(m, q, HOCKEY),
  gridiron: (m, q) => new Gridiron(m, q),
  basketball: (m, q) => new Basketball(m, q),
  tennis: (m, q) => new Tennis(m, q),
};

type Target = { x: number; z: number; r: number };

export class Match implements Field {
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
  /** The chunks of the stadiums in which the match is over. The balls are not in the city, so it cannot know about them. */
  readonly ended: [cx: number, cz: number][] = [];
  readonly players: Player[] = [];
  /** Everything here that the hole may take and that has no place of its own in the city. */
  readonly near: Obj[] = [];
  /** Seconds in which the streets around are full of those on their way home. */
  busy = 0;
  private q: Stadium | null = null;
  private id = NaN;
  rng = new Rng(1);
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
  /** The hole, from the middle of the pitch. */
  ha = 0;
  hb = 0;
  hr = 0;
  /** What is played, and by whose rules. */
  private rules: Play | null = null;
  /** What is played in this city. */
  readonly sport: Sport;
  private readonly ground: Ground;

  constructor(
    readonly world: World,
    private readonly people: People,
    private readonly hooks: MatchHooks,
  ) {
    this.sport = sportOf(world.seed);
    this.ground = GROUNDS[this.sport];
  }

  /** How far away the camera has to be for a hole here to see everybody leave. 0 when nothing happens. */
  show(h: Target): number {
    if (!this.q || this.shown <= 0) return 0;
    const [x, z] = siteOf(this.q, 0, MID);
    return Math.hypot(x - h.x, z - h.z) < STANDS_BACK + h.r * 3 ? WHOLE : 0;
  }

  get playing(): boolean {
    return this.phase === 'play';
  }

  get ball(): Obj | null {
    return this.rules?.ball ?? null;
  }

  /** How much is going on, for the ears: 0 to 1. */
  get noise(): number {
    if (this.phase === 'none' || this.phase === 'empty') return 0;
    return this.share * (this.phase === 'play' ? 0.55 + 0.45 * this.cheer : this.phase === 'panic' ? 1 : 0.5);
  }

  /** How strong the light on the pitch is: a quarter for each mast. */
  get lamps(): number {
    // Without masts the lamps are below the roof.
    return this.lit ? 1 - this.dark / Math.max(1, this.ground.masts.length) : 0;
  }

  /** Half of what the lamps light up. */
  get bright(): readonly [a: number, b: number] {
    return this.ground.bright;
  }

  /** The middle of the pitch, or null when there is no stadium nearby. */
  get middle(): [number, number] | null {
    return this.q && this.phase !== 'none' ? siteOf(this.q, 0, MID) : null;
  }

  update(dt: number, h: Target, pull: number): void {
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
    } else if (this.phase === 'order' || this.phase === 'panic') this.leave(q, dt, h, pull);
    if (this.phase !== 'play') this.swell = Math.max(0, this.swell - dt);
  }

  /** The hole has got one of `near`. */
  eaten(o: Obj): void {
    const k = this.near.indexOf(o);
    if (k >= 0) this.near.splice(k, 1);
    if (this.rules?.taken(o)) {
      const [x, z] = [o.x, o.z];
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
    this.rules?.forget(this.players[p]!);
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
    this.rules = null;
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
    const { ground } = this;
    const masts = ground.masts.map((s) => this.piece('stadiummast', s));
    const goals = ground.gear.filter((s) => s.vital).map((s) => this.piece(s.key, s));
    const stands = ground.stands.map((s) => this.piece('stand', s));
    const walls = ground.shells.map((s) => this.piece(ground.shell, s));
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
      fell = k < ground.stands.length ? ground.stands[k]! : ground.shells[k - ground.stands.length]!;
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
      if (short || teams < (this.rules?.least ?? 1) || !this.rules?.enough || this.filled > PATIENCE) {
        this.hooks.match('off', ...siteOf(q, 0, MID));
        this.end('order');
      } else if (dark > this.dark) this.hooks.match('dark', ...siteOf(q, ...at(ground.masts[masts.indexOf(null)]!)));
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
  enter(role: Role, a: number, b: number, tint: number): Obj {
    const [x, z] = siteOf(this.q!, a, MID + b);
    const o = this.world.spawn(ARCH.person, x, z, 0, 1, 1, 1, tint, State.Driven);
    o.look = hash(this.world.seed, this.rng.int(1 << 30), 43);
    o.job = JOB[role];
    this.near.push(o);
    return o;
  }

  scored(a: number, b: number): void {
    this.hooks.match('goal', ...siteOf(this.q!, a, MID + b));
  }

  private begin(q: Stadium): void {
    this.phase = 'play';
    this.filled = 0;
    this.lit = true;
    this.share = 1;
    this.score.fill(0);
    this.rules = GAMES[this.sport](this, q);
    this.rules.begin();
  }

  private play(q: Stadium, dt: number, h: Target): void {
    const [ha, hb] = localOf(q, h.x, h.z);
    [this.ha, this.hb, this.hr] = [ha, hb - MID, h.r];
    const large = h.r >= WIDE && Math.abs(this.ha) < this.ground.field[0] && Math.abs(this.hb) < this.ground.field[1];
    this.filled = Math.max(0, this.filled + (large ? dt : -dt));
    this.rules!.step(dt);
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
      const gate = p.a < 0 ? 0 : 1;
      this.people.lead(w, [...this.ground.doors[gate]!.off.map(([a, b]) => siteOf(q, a, b)), ...this.route(q, gate, 0)]);
      p.team = -1;
    }
    for (let k = this.players.length - 1; k >= 0; k--) if (!this.near.includes(this.players[k]!.obj)) this.players.splice(k, 1);
    this.rules?.drop();
  }

  /** From the corner of the pitch through one of the gates, between two of its turnstiles, and past the cars to the road. */
  private route(q: Stadium, gate: number, lane: number): [number, number][] {
    const g = GATES[gate]!;
    const s = gate === 0 ? -1 : 1;
    const a = g.a + [-2.25, -0.75, 0.75, 2.25][lane % 4]!;
    const wide = 1.4 + (lane % 3) * 0.7;
    return [...this.ground.doors[gate]!.way, [a, g.b + 2], [a, g.b - 2], [s * wide * 1.6, 18.6], [s * wide, 12], [s * wide, 0.8]].map(([u, v]) => siteOf(q, u!, v!));
  }

  /** The stands empty themselves. As many as the streets can take are seen on their way, the rest is only seen to be gone. */
  private leave(q: Stadium, dt: number, h: Target, pull: number): void {
    const run = this.phase === 'panic';
    this.share = Math.max(0, this.share - dt / (run ? PANIC : ORDER));
    this.cheer = Math.max(this.cheer, run ? 0.75 * this.share : 0);
    if (this.ball) this.rules!.fly(dt);
    if ((this.drip -= dt) <= 0 && this.share > 0) {
      this.drip = DRIP[run ? 1 : 0] / 2;
      const gate = this.gate++ % 2;
      // They come out of the door at the end of a stand, if that is still there and even a gulp does not reach it: without it everybody would see them appear.
      const door = this.ground.doors[gate]!;
      const stand = this.piece('stand', this.ground.stands[door.from]!);
      if (stand && Math.hypot(stand.x - h.x, stand.z - h.z) > pull + stand.reach) this.people.comeOut(...siteOf(q, ...door.at), this.route(q, gate, this.gate >> 1), run);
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
}

const at = (s: Spot): [number, number] => [s.a, s.b];
const chunkOf = (q: Stadium): [cx: number, cz: number] => [Math.floor(q.x / CH), Math.floor(q.z / CH)];
