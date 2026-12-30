/**
 * Athletics: a race over one lap after the other, and inside of the track two who throw a javelin in turn, a long jump
 * and a high jump. The javelin is what the hole is after. Whoever wins a race scores for their team.
 */
import { TAU, clamp } from '../../core/math';
import { AWAY, FINISH, HOME, MID, PIT, THROWER, TRACK, type Stadium } from '../plan/stadium';
import { yawAt } from '../plan/site';
import { FALL, Play, type Field, type Player } from './play';

/** Metres per second in a race, before it and after it. */
const RACE = 7.4;
const JOG = 2.6;
/** Seconds between the last one at the finish and the next start, and until a race is over whoever is still on the track. */
const REST = 9;
const LONGEST = 45;
/** The javelin: where the run begins, seconds between two throws, and how fast it flies along the ground and upwards. */
const RUN_UP = 6;
const PAUSE = 5;
const THROW = [12, 15] as const;
const RISE = [5.4, 7] as const;

/** How long a lane is, all the way round. */
const lap = (r: number): number => 4 * TRACK.half + TAU * r;
export const radius = (lane: number): number => TRACK.inner + lane * TRACK.lane;

/**
 * A place on the track, so many metres after the beginning of the straight in front of the gates, and back again. They
 * run to the left there: seen from above against the clock, like everywhere.
 */
export function trackAt(d: number, r: number): [a: number, b: number] {
  const { half } = TRACK;
  const s = ((d % lap(r)) + lap(r)) % lap(r);
  if (s < 2 * half) return [half - s, -r];
  if (s < 2 * half + Math.PI * r) {
    const t = (s - 2 * half) / r;
    return [-half - Math.sin(t) * r, -Math.cos(t) * r];
  }
  if (s < 4 * half + Math.PI * r) return [-half + (s - 2 * half - Math.PI * r), r];
  const t = (s - 4 * half - Math.PI * r) / r;
  return [half + Math.sin(t) * r, Math.cos(t) * r];
}
export function along(a: number, b: number, r: number): number {
  const { half } = TRACK;
  if (Math.abs(a) <= half) return b < 0 ? half - a : 2 * half + Math.PI * r + a + half;
  if (a < 0) return 2 * half + Math.atan2(-a - half, -b) * r;
  return 4 * half + Math.PI * r + Math.atan2(a - half, b) * r;
}

interface Runner {
  p: Player;
  lane: number;
  /** Metres since the start, and how fast they are today. */
  gone: number;
  last: number;
  pace: number;
}

/** Somebody who runs up to a line and jumps: from where, where they leave the ground, where they land, and how high it goes. */
interface Jumper {
  p: Player;
  from: readonly [a: number, b: number];
  off: readonly [a: number, b: number];
  to: readonly [a: number, b: number];
  high: number;
  /** Where they have left the ground this time. */
  left: [a: number, b: number];
  /** Seconds in the air, or below 0 when on the ground, and until they run again. */
  air: number;
  wait: number;
}

const START = TRACK.half - FINISH;
/** Seconds after which whoever throws takes another javelin, for the hole keeps the judge away from this one. */
const LOST = 15;

export class Meeting extends Play {
  readonly least = 4;
  private readonly runners: Runner[] = [];
  private readonly jumpers: Jumper[] = [];
  private readonly throwers: Player[] = [];
  private judge: Player | null = null;
  /** Seconds since the start, or below 0 until the next one. */
  private clock = -3;
  private won = false;
  /** Whose turn it is with the javelin, who has it in their hands, and what comes next. */
  private turn = 0;
  private holder: Player | null = null;
  private state: 'wait' | 'run' | 'air' | 'lies' = 'wait';
  private wait = PAUSE;

  constructor(m: Field, q: Stadium) {
    super(m, q, 'javelin', [TRACK.half + radius(TRACK.lanes) - 0.6, radius(TRACK.lanes) - 0.6]);
  }

  begin(): void {
    const { rng, score, players } = this.m;
    score[0] = rng.int(3);
    score[1] = rng.int(3);
    for (let lane = 0; lane < TRACK.lanes; lane++) {
      const team = lane % 2 ? 1 : 0;
      const [a, b] = this.start(lane);
      const p = this.join(team ? 'guest' : 'home', team, a, b, team ? AWAY : HOME, { yaw: yawAt(this.q, -1, 0) });
      this.runners.push({ p, lane, gone: 0, last: 0, pace: 1 });
    }
    for (const team of [0, 1] as const) this.throwers.push(this.join(team ? 'guest' : 'home', team, THROWER[0] - RUN_UP, THROWER[1] + team * 3.4, team ? AWAY : HOME));
    const pit = PIT.b;
    this.jump('home', 0, [PIT.a0 - PIT.run, pit], [PIT.a0 - 0.6, pit], [PIT.a0 + 3.4, pit], 0.9);
    this.jump('guest', 1, [1.5, 8.4], [-6.2, 5.8], [-8.4, 5.2], 1.55);
    this.judge = this.join('referee', -1, 6, 6, 0x2c2f3a);
    this.serve(THROWER[0], THROWER[1], 1.5);
    for (const p of players) this.put(p);
  }

  private jump(role: 'home' | 'guest', team: 0 | 1, from: Jumper['from'], off: Jumper['off'], to: Jumper['to'], high: number): void {
    const p = this.join(role, team, from[0], from[1], team ? AWAY : HOME);
    this.jumpers.push({ p, from, off, to, high, left: [...off], air: -1, wait: this.m.rng.range(1, 5) });
  }

  /** On the outer lanes they start further ahead, so that all of them run the same distance. */
  private start(lane: number): [number, number] {
    return trackAt(START + lap(radius(lane)) - lap(radius(0)), radius(lane));
  }

  drop(): void {
    this.holder = null;
    this.state = 'wait';
    this.wait = PAUSE;
  }

  override forget(p: Player): void {
    if (this.holder === p) {
      this.holder = null;
      if (this.state === 'run') this.state = 'air';
    }
    if (this.judge === p) this.judge = null;
    for (const list of [this.runners, this.jumpers] as { p: Player }[][]) {
      const k = list.findIndex((r) => r.p === p);
      if (k >= 0) list.splice(k, 1);
    }
    const k = this.throwers.indexOf(p);
    if (k >= 0) this.throwers.splice(k, 1);
    if (this.throwers.length > 0) return;
    // Somebody has to throw: those who jump first, and then whoever runs on the outside.
    const next = (this.jumpers.pop() ?? this.runners.pop())?.p;
    if (!next) return;
    next.obj.y = 0;
    this.throwers.push(next);
  }

  step(dt: number): void {
    this.race(dt);
    for (const j of this.jumpers) this.leap(j, dt);
    this.javelin(dt);
  }

  private race(dt: number): void {
    const { m, runners } = this;
    const { rng } = m;
    this.clock += dt;
    if (this.clock < 0) {
      for (const r of runners) this.run(r.p, [...this.start(r.lane), JOG], dt, RACE);
      return;
    }
    if (this.clock < dt) {
      this.won = false;
      for (const r of runners) {
        r.gone = 0;
        r.last = along(r.p.a, r.p.b, radius(r.lane));
        r.pace = rng.range(0.9, 1.06);
      }
    }
    let left = 0;
    const far = lap(radius(0));
    for (const r of runners) {
      const own = radius(r.lane);
      const now = along(r.p.a, r.p.b, own);
      const step = now - r.last;
      const round = lap(own);
      r.last = now;
      r.gone += step < -round / 2 ? step + round : step > round / 2 ? step - round : step;
      const done = r.gone >= far;
      if (!done) left++;
      else if (!this.won) {
        this.won = true;
        const { team } = r.p;
        if (team >= 0 && m.score[team as 0 | 1] < 9) m.score[team as 0 | 1]++;
        m.cheer = 1;
        m.scored(r.p.a, r.p.b);
      }
      // Tired towards the end, and out of breath after it.
      const tired = r.gone > far * 0.6 ? 1 + (r.pace - 0.98) * 1.6 : r.pace;
      this.run(r.p, [...trackAt(now + 3.2, own), done ? JOG : RACE * tired], dt, RACE);
      if (!this.won) m.cheer = Math.max(m.cheer, 0.7 * clamp((r.gone - far * 0.72) / (far * 0.25), 0, 1));
    }
    if (left === 0 || this.clock > LONGEST) this.clock = -REST;
  }

  private leap(j: Jumper, dt: number): void {
    const { p } = j;
    const o = p.obj;
    if (j.air >= 0) {
      // As long in the air as it takes to get that high and down again.
      const long = 2 * Math.sqrt((2 * j.high) / FALL);
      j.air += dt;
      const t = clamp(j.air / long, 0, 1);
      p.a = j.left[0] + (j.to[0] - j.left[0]) * t;
      p.b = j.left[1] + (j.to[1] - j.left[1]) * t;
      o.y = 4 * j.high * t * (1 - t);
      if (t >= 1) {
        j.air = -1;
        j.wait = 1.4;
        o.y = 0;
        p.va = p.vb = 0;
        this.m.cheer = Math.max(this.m.cheer, 0.35);
      }
      return this.put(p);
    }
    j.wait -= dt;
    const back = Math.hypot(p.a - j.from[0], p.b - j.from[1]);
    if (p.mind === 0) {
      // On the way back to where the run begins.
      this.run(p, j.wait <= 0 ? [...j.from, JOG] : [p.a, p.b, 0], dt, RACE);
      if (back < 0.7 && j.wait < -1) {
        p.mind = 1;
        j.wait = this.m.rng.range(2, 6);
      }
      return;
    }
    if (j.wait > 0) return this.run(p, [...j.from, JOG], dt, RACE);
    // Nobody jumps when there is a hole where they would land.
    const { ha, hb, hr } = this.m;
    if (Math.hypot(j.to[0] - ha, j.to[1] - hb) < hr + 2.5 || Math.hypot(j.off[0] - ha, j.off[1] - hb) < hr + 2.5) return this.run(p, [...j.from, JOG], dt, RACE);
    const [da, db] = [j.off[0] - p.a, j.off[1] - p.b];
    const d = Math.hypot(da, db);
    this.run(p, [j.off[0] + (da / Math.max(d, 0.1)) * 2, j.off[1] + (db / Math.max(d, 0.1)) * 2, 6.6], dt, RACE);
    if (Math.hypot(p.a - j.off[0], p.b - j.off[1]) < 0.7) {
      j.air = 0;
      j.left = [p.a, p.b];
      p.mind = 0;
    } else if (j.wait < -8) p.mind = 0;
  }

  private javelin(dt: number): void {
    const { m, throwers } = this;
    const own = throwers[this.turn % Math.max(1, throwers.length)] ?? null;
    if (!this.ball) {
      if ((this.next -= dt) <= 0 && own) this.serve(own.a, own.b, 1.5);
    } else if (this.state === 'wait' && !this.holder) this.holder = own;
    this.wait -= dt;
    for (const [k, p] of throwers.entries()) {
      const mine = p === own;
      if (mine && this.state === 'run' && this.holder === p) {
        this.run(p, [THROWER[0] + 2, THROWER[1], 5.6], dt, RACE);
        if (p.a > THROWER[0] - 0.4 || this.wait < -5) this.launch(p);
      } else this.run(p, [THROWER[0] - RUN_UP, THROWER[1] + (mine ? 0 : 3.4 * (k ? 1 : -1)), JOG], dt, RACE);
    }
    const { judge } = this;
    if (judge) {
      // Goes there, measures, and brings it back.
      const fetch = this.ball && this.state === 'lies';
      const bring = this.holder === judge && own;
      this.run(judge, fetch ? [this.a, this.b, 3.4] : bring ? [own.a + 1, own.b, 3.4] : [judge.a0, judge.b0, JOG], dt, RACE);
      if (fetch && this.wait < 0 && Math.hypot(judge.a - this.a, judge.b - this.b) < 1.3) {
        this.holder = judge;
        this.state = 'wait';
        this.wait = PAUSE;
      } else if ((bring && Math.hypot(judge.a - own.a, judge.b - own.b) < 1.8) || ((fetch || bring) && own && this.wait < -LOST)) this.give(own);
    } else if (this.ball && own && this.state === 'lies' && this.wait < -4) this.give(own);
    // Whoever has it, begins to run once it is their turn, unless the hole is in the way.
    if (this.ball && own && this.holder === own && this.state === 'wait' && this.wait <= 0 && Math.hypot(own.a - THROWER[0] + RUN_UP, own.b - THROWER[1]) < 1.6) {
      const clear = m.hb < THROWER[1] - m.hr - 2 || m.hb > THROWER[1] + m.hr + 2 || m.ha < THROWER[0] - RUN_UP - m.hr || m.ha > THROWER[0] + m.hr + 2;
      if (clear) {
        this.state = 'run';
        this.wait = 0;
      }
    }
    if (this.ball) this.fly(dt);
  }

  private give(p: Player): void {
    this.holder = p;
    this.state = 'wait';
    this.wait = PAUSE;
    p.va = p.vb = 0;
  }

  private launch(p: Player): void {
    const { rng } = this.m;
    this.holder = null;
    this.state = 'air';
    this.a = p.a;
    this.b = p.b;
    this.h = 1.8;
    this.va = rng.range(...THROW);
    this.vb = rng.range(-1.6, 1.6);
    this.vh = rng.range(...RISE);
    this.turn++;
  }

  fly(dt: number): void {
    const { holder } = this;
    if (holder) {
      // Over the shoulder.
      this.a = holder.a;
      this.b = holder.b;
      this.h = 1.45;
      this.va = Math.max(0.2, holder.va);
      this.vb = holder.va > 0.4 ? holder.vb : 0;
    } else if (this.h > 0 || this.vh > 0) {
      this.vh -= FALL * dt;
      this.h += this.vh * dt;
      this.a += this.va * dt;
      this.b += this.vb * dt;
      if (this.h <= 0) {
        // It sticks in the grass.
        this.h = this.vh = 0;
        this.state = 'lies';
        this.wait = 1.6;
        this.m.cheer = Math.max(this.m.cheer, 0.4);
      }
    } else if (this.m.playing && this.state === 'air') this.state = 'lies';
    this.show();
  }

  protected override show(): void {
    super.show();
    // It points to where it flies.
    this.ball!.setYaw(yawAt(this.q, this.va, this.vb));
    this.m.world.stage.moved(this.ball!);
  }
}

/** Where the finish is, for the pictures and the tests. */
export const LINE = [FINISH, MID] as const;
