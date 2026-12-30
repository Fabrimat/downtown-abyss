/**
 * Tennis with two on each side, on clay. A ball comes down in the other half, jumps once, and somebody has to be there to
 * send it back. Four points make a game, and the games are what the board counts.
 */
import { clamp } from '../../core/math';
import { HOLD } from '../folk';
import { AWAY, HOME, LAWN, NET, type Stadium } from '../plan/stadium';
import { yawAt } from '../plan/site';
import { FALL, Play, type Field, type Player } from './play';

const RUN = 7;
/** Seconds until somebody serves, at the latest, and after a point. */
const READY = 6;
const OVER = 1.8;
/** How often a ball goes out, and into the net. */
const OUT = 0.1;
const NETTED = 0.07;
/** Metres per second along the ground: a serve, and everything else. How much is left of it after it has jumped. */
const SERVE = 19;
const HIT = 14.5;
const KEPT = 0.72;
const JUMP = 0.74;
/** How far an arm with a racket reaches. */
const REACH = 1.7;
/** How far into its half a serve may go. */
const BOX = 6.4;
/** Nobody comes closer to the net than this. */
const CLOSE = 0.6;

export class Tennis extends Play {
  readonly least = 2;
  private state: 'ready' | 'rally' | 'over' = 'ready';
  private clock = 0;
  /** Whose turn it is to serve, who of the two, and the points of this game. */
  private side: 0 | 1 = 0;
  private turns = 0;
  private readonly points: [number, number] = [0, 0];
  /** The team that has hit last, who will get it, how often it has been on the ground since, and whether it will be out. */
  private by: 0 | 1 = 0;
  private to: Player | null = null;
  private jumps = 0;
  private netted = false;

  constructor(m: Field, q: Stadium) {
    super(m, q, 'tennisball', [LAWN[0] + 6.5, LAWN[1] + 4]);
  }

  begin(): void {
    const { rng, score, players } = this.m;
    score[0] = rng.int(4);
    score[1] = rng.int(4);
    this.side = rng.int(2) as 0 | 1;
    for (const team of [0, 1] as const) {
      const s = team === 0 ? -1 : 1;
      for (const [k, a] of [LAWN[0] + 0.6, 4].entries()) {
        const p = this.join(team ? 'fielderguest' : 'fielder', team, s * a, s * (k ? -2.8 : 2.4), team ? AWAY : HOME, { yaw: yawAt(this.q, -s, 0), mind: k });
        p.obj.held = HOLD.racket;
      }
    }
    this.join('referee', -1, 0, -LAWN[1] - 2.6, 0x2c2f3a);
    const first = this.server;
    this.serve(first?.a ?? 0, first?.b ?? 0, 1);
    for (const p of players) this.put(p);
  }

  drop(): void {
    this.to = null;
    if (this.state === 'rally') [this.state, this.clock] = ['over', 0];
  }

  override forget(p: Player): void {
    if (this.to === p) this.to = null;
  }

  override get enough(): boolean {
    return [0, 1].every((t) => this.m.players.some((p) => p.team === t));
  }

  private team(t: number): Player[] {
    return this.m.players.filter((p) => p.team === t);
  }

  /** The two of a team take turns. When one is gone the other serves every time. */
  private get server(): Player | null {
    const two = this.team(this.side);
    return two[(this.turns >> 1) % Math.max(1, two.length)] ?? null;
  }

  /** From the right and from the left in turn. */
  private get cross(): 1 | -1 {
    return (this.points[0] + this.points[1]) % 2 ? -1 : 1;
  }

  step(dt: number): void {
    const { m } = this;
    this.clock += dt;
    if (!this.ball) {
      if ((this.next -= dt) <= 0) {
        // The umpire has more of them. With the hole there, one comes from the other side, if that is further away.
        const [a, b] = [0.6, -LAWN[1] - 2.2];
        this.serve(a, m.hb < 0 && Math.hypot(a - m.ha, b - m.hb) < m.hr + 3 ? -b : b, 1.2);
        [this.state, this.clock] = ['ready', 0];
      }
    } else {
      const first = this.server;
      if (this.state === 'over' && this.clock > OVER) [this.state, this.clock] = ['ready', 0];
      else if (this.state === 'ready' && first) {
        const [a, b] = this.line(first);
        const there = Math.hypot(first.a - a, first.b - b) < 0.8 && Math.hypot(this.a - first.a, this.b - first.b) < 0.8;
        if ((there && this.clock > 1.6) || this.clock > READY) this.open(first);
      }
      this.fly(dt);
    }
    for (const p of m.players) {
      p.wait = Math.max(0, p.wait - dt);
      this.run(p, this.aim(p), dt, RUN);
    }
  }

  /** Nobody gets through the net. */
  protected override bar(p: Player): void {
    const s = p.team === 0 ? -1 : 1;
    if (p.team < 0 || s * p.a >= CLOSE) return;
    p.a = s * CLOSE;
    p.va = 0;
  }

  private line(p: Player): [number, number] {
    const s = p.team === 0 ? -1 : 1;
    return [s * (LAWN[0] + 0.6), s * this.cross * 1.8];
  }

  private aim(p: Player): [number, number, number] {
    if (p.team < 0) return [0, -LAWN[1] - 2.6, 2];
    const s = p.team === 0 ? -1 : 1;
    const { state, to } = this;
    if (state === 'rally' && p === to) {
      const [a, b] = this.meet;
      return [s * Math.max(1.2, s * a), b, RUN];
    }
    if (state === 'ready' && p === this.server) return [...this.line(p), 3.4];
    const two = this.team(p.team);
    if (two.length < 2) return [s * (LAWN[0] - 1.4), 0, RUN * 0.7];
    // One at the back and one at the net, each on their own side. While they wait the two change over.
    const back = state === 'ready' ? (p.team === this.side ? p === this.server : p === two[(this.turns >> 1) % 2]) : Math.abs(p.a) >= Math.max(...two.map((o) => Math.abs(o.a))) - 0.01;
    if (state === 'ready') return [s * (back ? LAWN[0] : 4), s * this.cross * (back ? 2.6 : -2.6), 3.4];
    if (state === 'over') return [p.a, p.b, 1];
    const mate = two.find((o) => o !== p)!;
    return [s * (back ? LAWN[0] - 0.6 : 3.8), mate.b > 0 ? -2.7 : 2.7, RUN * 0.6];
  }

  /** Where somebody can reach it: a little behind the place where it jumps. */
  private get meet(): [number, number] {
    if (this.jumps > 0) return [this.a + this.va * 0.12, this.b + this.vb * 0.12];
    const t = 0.42 * KEPT;
    return [this.goal[0] + this.va * t, this.goal[1] + this.vb * t];
  }

  private open(p: Player): void {
    const s = p.team === 0 ? 1 : -1;
    const { rng } = this.m;
    this.h = 2.5;
    [this.state, this.clock] = ['rally', 0];
    // Across, into the box on the other side.
    this.send(p, s * rng.range(3.6, BOX - 0.4), s * this.cross * rng.range(0.8, 3.8), SERVE, 0.06, 0.06);
  }

  private send(p: Player, a: number, b: number, pace: number, out: number, netted: number): void {
    const { rng } = this.m;
    const s = p.team === 0 ? 1 : -1;
    this.by = p.team as 0 | 1;
    this.jumps = 0;
    p.wait = 0.5;
    if (rng.chance(out)) {
      if (rng.chance(0.5)) a = s * (LAWN[0] + rng.range(0.4, 1.8));
      else b = Math.sign(b || 1) * (LAWN[1] + rng.range(0.3, 1.2));
    }
    this.netted = rng.chance(netted);
    let t = Math.max(0.35, Math.hypot(a - this.a, b - this.b) / pace);
    // As flat as it can be and still get over the net.
    const h0 = this.h;
    for (let n = 0; n < 14; n++, t *= 1.08) {
      const at = (Math.abs(this.a) / Math.max(0.5, Math.abs(a - this.a))) * t;
      const over = h0 + (0.5 * FALL * t - h0 / t) * at - 0.5 * FALL * at * at;
      if (over > NET.high + 0.25) break;
    }
    this.lob(a, b, 0, t);
    // Whoever of the others is closest to where it will be.
    this.to = null;
    let least = Infinity;
    for (const o of this.team(1 - p.team)) {
      const [ma, mb] = this.meet;
      const d = Math.hypot(o.a - ma, o.b - mb);
      if (d < least) [least, this.to] = [d, o];
    }
  }

  /** Back to where nobody stands. */
  private answer(p: Player): void {
    const { rng } = this.m;
    const s = p.team === 0 ? 1 : -1;
    let [ba, bb, most] = [s * 9, 0, -Infinity];
    for (let n = 0; n < 5; n++) {
      const [a, b] = [s * rng.range(5, LAWN[0] - 0.8), rng.range(-LAWN[1] + 0.6, LAWN[1] - 0.6)];
      const free = Math.min(7, ...this.team(1 - p.team).map((o) => Math.hypot(o.a - a, o.b - b)));
      const worth = free + rng.range(0, 6);
      if (worth > most) [ba, bb, most] = [a, b, worth];
    }
    this.h = Math.max(0.7, this.h);
    this.send(p, ba, bb, HIT, OUT, NETTED);
  }

  /** Somebody has made a point, and now and then a game with it. */
  private point(team: 0 | 1): void {
    const { m, points } = this;
    [this.state, this.clock, this.to] = ['over', 0, null];
    points[team]++;
    m.cheer = Math.max(m.cheer, 0.6);
    if (points[team] < 4) return;
    points.fill(0);
    if (m.score[team] < 9) m.score[team]++;
    m.cheer = 1;
    m.scored(team === 0 ? -6 : 6, 0);
    this.side = (1 - this.side) as 0 | 1;
    this.turns++;
  }

  fly(dt: number): void {
    const { m, state } = this;
    const first = this.server;
    if (m.playing && state === 'ready' && first) this.fetch(first.a, first.b, 1, 11, dt);
    else {
      const was = this.a;
      this.vh -= FALL * dt;
      this.a += this.va * dt;
      this.b += this.vb * dt;
      this.h += this.vh * dt;
      // Into the net, and down on this side of it.
      const low = this.h < NET.high && Math.abs(this.b) < NET.half;
      if (was * this.a <= 0 && was !== 0 && (low || (this.netted && state === 'rally' && this.jumps === 0))) {
        this.a = Math.sign(was) * 0.12;
        this.va *= -0.08;
        this.vb *= 0.2;
        this.h = Math.min(this.h, NET.high);
        this.vh = 0;
        if (state === 'rally' && m.playing) this.point((1 - this.by) as 0 | 1);
      }
      if (this.h <= 0) {
        this.h = 0;
        const hard = this.vh < -1;
        this.vh = hard ? -this.vh * JUMP : 0;
        const k = hard ? KEPT : Math.max(0, 1 - 1.6 * dt);
        this.va *= k;
        this.vb *= k;
        if (state === 'rally' && m.playing) {
          if (hard) this.down();
          // It only rolls: nobody can play it any more.
          else this.point(this.by);
        }
      } else if (this.state === 'rally' && m.playing) this.reach();
      this.edges();
    }
    this.show();
  }

  /** On the ground: outside of the lines on its first jump, or for the second time, it is a point. */
  private down(): void {
    const { by } = this;
    if (++this.jumps > 1) return this.point(by);
    const own = Math.sign(this.a) === (by === 0 ? -1 : 1);
    if (own || Math.abs(this.a) > LAWN[0] + 0.05 || Math.abs(this.b) > LAWN[1] + 0.05) this.point((1 - by) as 0 | 1);
  }

  private reach(): void {
    const { to } = this;
    if (!to || to.wait > 0 || this.h > 2.7) return;
    // One at the net does not wait for it to jump, unless it would be out.
    const early = this.jumps === 0;
    if (early && (Math.abs(to.a) > 6 || this.clock < 1.2 || Math.abs(this.goal[0]) > LAWN[0] || Math.abs(this.goal[1]) > LAWN[1])) return;
    if (!early && this.h < 0.4 && this.vh > 0) return;
    if (Math.hypot(to.a - this.a, to.b - this.b) < REACH && Math.sign(this.a) === (to.team === 0 ? -1 : 1)) this.answer(to);
  }

  private edges(): void {
    const [la, lb] = [LAWN[0] + 7.4, LAWN[1] + 4.6];
    if (Math.abs(this.a) > la) [this.a, this.va] = [clamp(this.a, -la, la), -this.va * 0.3];
    if (Math.abs(this.b) > lb) [this.b, this.vb] = [clamp(this.b, -lb, lb), -this.vb * 0.3];
  }
}
