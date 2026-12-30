/**
 * One shared city from the first player to the last: who is in it, who has lost the connection, who is
 * closed for a moment, the points and the signs. Whatever has to do with the city itself is asked of
 * the referee. A line is a connection, by a number of whoever runs this; there are no sockets in here.
 * Nothing that a line sends may make this throw, or do more work than one player causes.
 */
import type { Season } from '../sim/seasons';
import { distinct, type Called } from './names';
import { BEAT, MOST_PLAYERS, PROTOCOL, SIGNS, readAsk, type Guest, type Mate, type News } from './protocol';
import { Referee } from './referee';
import { STEP } from './street';

/** Seconds until a hole that has closed opens again, and for which the place of a lost connection is kept: in the city, and before it has begun. */
export const REOPEN = 15;
export const HOLD = 120;
const HOLD_BEFORE = 300;
/** Seconds after which a city without any sign of life ends, and the longest that one can last. */
const IDLE = 900;
const LONGEST = 6 * 3600;
/** Messages a second from one line, and how many may come at once after a pause. */
const RATE = 16;
const BURST = 160;
/** Seconds between two signs, and between two times that the points are passed on. */
const SIGN = 1.5;
const POINTS = 1;
const MOST_POINTS = 1e9;
/** Seconds between two calls of `tick`. */
export const TICK = STEP;
/** Milliseconds in each step for a city that waits for its players. */
const WAITING = 8;

type Out = Uint8Array<ArrayBuffer> | string;

export interface Outlet {
  post(line: number, m: Out): void;
  /** Breaks the connection. The session has forgotten the line already. */
  shut(line: number): void;
}

export interface City {
  seed: number;
  season: Season;
  christmas: boolean;
}

interface Member {
  readonly name: Called;
  readonly look: number;
  readonly token: string;
  /** 0 while the connection is lost. */
  line: number;
  /** When it was lost. */
  lost: number;
  score: number;
  told: number;
  toldAt: number;
  signed: number;
  /** When the hole opens again. 0 while it is open. */
  opens: number;
  /** What the others know about the big operation there. */
  siege: boolean;
}

/** Tells nobody anything about another one. */
export function token(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class Session {
  readonly referee: Referee;
  private readonly members = new Map<number, Member>();
  private readonly lines = new Map<number, { id: number; left: number; at: number }>();
  private readonly born: number;
  private heard: number;
  private begun = false;
  private ended = false;
  private toldAt = -1;
  /** The points of those who have left. */
  private past = 0;
  /** What all of them know about a common file. */
  private joint: Extract<News, { t: 'joint' }> = { t: 'joint', ids: [], close: false };

  constructor(
    private readonly city: City,
    private readonly world: number,
    /** Seconds. */
    private readonly now: () => number,
    private readonly out: Outlet,
    /** What the friends have to know to get in. */
    private readonly code: string,
    private readonly places = 2,
  ) {
    this.referee = new Referee(city.seed, now, city.season, city.christmas);
    this.born = this.heard = now();
  }

  /** Nobody can come back any more. */
  get over(): boolean {
    return this.ended;
  }

  /** How many places are taken. */
  get size(): number {
    return this.members.size;
  }

  /** A new line, or an old player on another one. A name that is a text has been checked by whoever runs this. */
  enter(line: number, key: string, { name, look }: Guest = { name: 0, look: 0 }): void {
    if (this.ended) return this.refuse(line, 'over');
    let id = 0;
    if (key) {
      for (const [k, m] of this.members) if (m.token === key) id = k;
      if (!id) return this.refuse(line, 'gone');
      const m = this.members.get(id)!;
      // The same player in another window, or the old line has not been missed yet.
      if (m.line) this.cut(m.line);
      m.line = line;
    } else {
      id = this.referee.join(Math.min(this.places, MOST_PLAYERS));
      if (!id) return this.refuse(line, 'full');
      this.members.set(id, { name: distinct(name, [...this.members.values()].map((m) => m.name)), look, token: token(), line, lost: 0, score: 0, told: 0, toldAt: 0, signed: -Infinity, opens: 0, siege: false });
    }
    this.heard = this.now();
    this.lines.set(line, { id, left: BURST, at: this.now() });
    if (!this.begun) {
      const here = [...this.members.values()].filter((m) => m.line);
      if (here.length < 2) return this.post(line, { t: 'waiting', code: this.code, token: this.members.get(id)!.token });
      return this.begin();
    }
    this.greet(id);
    const m = this.members.get(id)!;
    this.tell(key ? { t: 'back', id } : { t: 'joined', id, name: m.name, look: m.look }, id);
  }

  /** The line may stay: false when it has been broken off. */
  hear(line: number, data: Uint8Array | string): boolean {
    const l = this.lines.get(line);
    if (!l) return false;
    const now = this.now();
    l.left = Math.min(BURST, l.left + (now - l.at) * RATE) - 1;
    l.at = now;
    if (l.left < 0 || !(typeof data === 'string' ? this.ask(l.id, data) : this.report(l.id, data))) {
      this.drop(line);
      return false;
    }
    return true;
  }

  /** The connection is gone, and perhaps it comes back. */
  lost(line: number): void {
    const l = this.lines.get(line);
    if (!l) return;
    this.lines.delete(line);
    const m = this.members.get(l.id);
    if (m?.line !== line) return;
    m.line = 0;
    m.lost = this.now();
    this.referee.still(l.id);
    if (this.begun) this.tell({ t: 'away', id: l.id }, l.id);
  }

  /** Every `TICK` seconds, or as soon as there is time for it. */
  tick(): void {
    if (this.ended) return;
    const now = this.now();
    for (const [id, m] of this.members) if (!m.line && now - m.lost > (this.begun ? HOLD : HOLD_BEFORE)) this.leave(id);
    if (this.members.size === 0 || now - this.heard > IDLE || now - this.born > LONGEST) return this.end();
    if (!this.begun) return this.referee.ahead(WAITING);
    for (const [id, m] of this.members) if (m.opens && now >= m.opens) this.open(id, m);
    this.referee.step();
    // A little early is better than a whole step late.
    if (now - this.toldAt < BEAT - TICK / 4) return;
    this.toldAt = now;
    for (const [id, list] of this.referee.tell()) for (const m of list) this.send(id, m);
    const { street } = this.referee;
    for (const { of, by, left } of street.helps.splice(0)) this.tell({ t: 'helped', ids: of, by, left });
    // First what is over, then who is in it together, then what begins: so nobody is called to help in between.
    this.sieges(false);
    const joint = street.joint();
    if (joint.close !== this.joint.close || joint.ids.join() !== this.joint.ids.join()) this.tell((this.joint = { t: 'joint', ...joint }));
    this.sieges(true);
    for (const [id, m] of this.members) {
      if (m.score === m.told || now - m.toldAt < POINTS) continue;
      m.told = m.score;
      m.toldAt = now;
      this.tell({ t: 'score', id, n: m.score }, id);
    }
  }

  /** Tells the others around whom the big operation has begun, or is over. */
  private sieges(on: boolean): void {
    for (const [id, m] of this.members) {
      if (m.siege === on || (this.referee.street.eye(id)?.siege ?? false) !== on) continue;
      m.siege = on;
      this.tell({ t: 'siege', id, on }, id);
    }
  }

  /** Everybody goes. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.tell({ t: 'over', scores: this.scores(), past: this.past });
    for (const line of [...this.lines.keys()]) this.cut(line);
  }

  private begin(): void {
    this.begun = true;
    this.referee.begin();
    for (const [id, m] of this.members) if (m.line) this.greet(id);
  }

  private report(id: number, data: Uint8Array): boolean {
    // Sent before the page knew that it has to wait.
    if (!this.begun || this.members.get(id)!.opens) return true;
    const answer = this.referee.report(id, data);
    if (!answer) return false;
    this.heard = this.now();
    for (const other of this.members.keys()) if (other !== id) this.send(other, answer.others);
    if (answer.back) this.send(id, answer.back);
    return true;
  }

  private ask(id: number, text: string): boolean {
    const a = readAsk(text);
    const m = this.members.get(id)!;
    if (!a) return false;
    if (a.t === 'begin') {
      if (!this.begun) this.begin();
    } else if (a.t === 'bye') {
      this.leave(id);
      return false;
    } else if (!this.begun) return false;
    else if (a.t === 'score') m.score = Math.max(0, Math.min(MOST_POINTS, a.n));
    else if (a.t === 'sign') {
      if (a.sign >= SIGNS.length) return false;
      if (this.now() - m.signed < SIGN) return true;
      m.signed = this.now();
      this.tell({ t: 'sign', id, sign: a.sign }, id);
    } else if (a.t === 'home') this.referee.street.dismiss(id, a.n);
    else if (!m.opens) {
      m.opens = this.now() + REOPEN;
      this.referee.close(id);
      if ([...this.members.values()].every((o) => o.opens)) this.end();
      else this.tell({ t: 'closed', id, wait: REOPEN });
    }
    return true;
  }

  private open(id: number, m: Member): void {
    const others = [...this.members].filter(([k, o]) => k !== id && !o.opens);
    // Beside somebody who is there, if there is anybody.
    const [friend] = others.sort(([, a], [, b]) => Number(!a.line) - Number(!b.line))[0] ?? [];
    if (friend === undefined) return this.end();
    m.opens = 0;
    this.tell({ t: 'open', id, ...this.referee.reopen(id, friend) });
  }

  private leave(id: number): void {
    const m = this.members.get(id);
    if (!m) return;
    this.members.delete(id);
    this.referee.leave(id);
    this.past += m.score;
    if (this.begun) this.tell({ t: 'left', id, past: this.past });
    // Whoever is closed has nobody left to come back to.
    if (this.members.size === 0 || (this.begun && [...this.members.values()].every((o) => o.opens))) this.end();
  }

  private greet(id: number): void {
    const now = this.now();
    const m = this.members.get(id)!;
    const { seed, season, christmas } = this.city;
    const mates = [...this.members].filter(([k]) => k !== id).map(([k, o]): Mate => ({ id: k, name: o.name, look: o.look, score: o.score, away: !o.line, wait: o.opens ? Math.max(0, o.opens - now) : 0, siege: o.siege }));
    this.post(m.line, { t: 'welcome', protocol: PROTOCOL, world: this.world, id, code: this.code, token: m.token, name: m.name, seed, season, christmas, ...this.referee.greet(id), score: m.score, wait: m.opens ? Math.max(0, m.opens - now) : 0, mates, past: this.past });
    if (this.joint.ids.length > 0) this.post(m.line, this.joint);
  }

  private scores(): [number, number][] {
    return [...this.members].map(([id, m]) => [id, m.score]);
  }

  private refuse(line: number, why: Extract<News, { t: 'no' }>['why']): void {
    this.post(line, { t: 'no', why });
    this.out.shut(line);
  }

  /** Whoever sends nonsense is treated like somebody who has lost the connection. */
  private drop(line: number): void {
    this.lost(line);
    this.out.shut(line);
  }

  private cut(line: number): void {
    this.lines.delete(line);
    this.out.shut(line);
  }

  private post(line: number, n: News): void {
    if (line) this.out.post(line, JSON.stringify(n));
  }

  private send(id: number, m: Uint8Array<ArrayBuffer>): void {
    const line = this.members.get(id)?.line;
    if (line) this.out.post(line, m);
  }

  private tell(n: News, but = 0): void {
    const text = JSON.stringify(n);
    for (const [id, m] of this.members) if (id !== but && m.line) this.out.post(m.line, text);
  }
}
