/**
 * Baseball: eight of one team in the field, eight of the other who bat in turn, and an umpire. A ball is thrown, missed
 * or hit, fetched and thrown to a base, and those who run are there in time or not. After three outs they change places.
 *
 * Whatever happens, the ball always comes back to whoever throws: somebody goes and gets it, and if nobody can, it is
 * there again after a while. So nothing waits for somebody who is gone.
 */
import { clamp } from '../../core/math';
import { HOLD, JOB } from '../folk';
import { AWAY, BASES, CLAY_OUT, FENCE, HOME, HOME_BASE, MID, beside, type Stadium } from '../plan/stadium';
import { FALL, Play, type Field, type Player } from './play';

type Place = readonly [a: number, b: number];
/** From the frame of the site to the middle of the pitch. */
const pitch = ([a, b]: Place): Place => [a, b - MID];
const PLATE = pitch([0, HOME_BASE]);
const ROUND: readonly Place[] = BASES.map(pitch);
/** So far out in the field, `t` from the left line to the right one. */
const out = (t: number, d: number): Place => pitch([Math.sin((t * Math.PI) / 4) * d, HOME_BASE - Math.cos((t * Math.PI) / 4) * d]);

/** Who throws, who catches behind home, one at each base, and three far out. */
const FIELD: readonly Place[] = [out(0, 10.6), pitch([0, HOME_BASE + 1.7]), out(0.82, 14.6), out(0.3, 19.6), out(-0.86, 15), out(-0.62, 30), out(0, 32), out(0.62, 30)];
/** At this base stands which of them. */
const KEEPS = [2, 3, 4, 1] as const;
const BATTER: Place = [PLATE[0] - 1, PLATE[1] + 0.2];

/** Metres per second. */
const RUN = 6.6;
const WALK = 2.4;
const PITCH = 15;
const TOSS = 16;
/** Share of the throws that are missed, and of those hit so far that nobody gets them. */
const MISSED = 0.3;
const FAR = 0.17;
/** Seconds until the ball comes back by itself, and how many it needs for that at most. */
const LOST = 9;
const BACK = 2;
/** One throws, one catches, one is at a base. With fewer than that in a team, nobody can bat or nobody can throw. */
const FEWEST = 3;

interface Runner {
  p: Player;
  /** The base they have come from, counted from home, and the one they go to. 4 is home again. */
  at: number;
  to: number;
}

export class Diamond extends Play {
  readonly least = 7;
  private readonly teams: [Player[], Player[]] = [[], []];
  /** Which team bats, how many are out, and how often the batter has missed. */
  private bats: 0 | 1 = 1;
  private outs = 0;
  private strikes = 0;
  private readonly runners: Runner[] = [];
  private batter: Player | null = null;
  private holder: Player | null = null;
  /** Who the ball is thrown to. */
  private to: Player | null = null;
  private state: 'change' | 'ready' | 'pitch' | 'hit' | 'hold' | 'toss' | 'loose' = 'change';
  private clock = 0;
  /** Has the ball touched the ground since it was hit? And the base it is thrown to. */
  private down = true;
  private base = -1;
  /** It went over the fence, so nobody can stop those who run. */
  private free = false;
  /** Somebody outside the fence has thrown it back, and it is still out there. */
  private outside = false;

  constructor(m: Field, q: Stadium) {
    super(m, q, 'baseball', [30, 25]);
  }

  begin(): void {
    const { rng, score, players } = this.m;
    score[0] = rng.int(4);
    score[1] = rng.int(4);
    for (const team of [0, 1] as const) {
      for (let k = 0; k < FIELD.length; k++) {
        const [a, b] = team === this.bats ? this.seat(team, k) : FIELD[k]!;
        this.teams[team].push(this.join(team ? 'fielderguest' : 'fielder', team, a, b, team ? AWAY : HOME, { mind: k }));
      }
    }
    this.join('referee', -1, PLATE[0] + 1.3, PLATE[1] + 3.1, 0x2c2f3a);
    const first = this.teams[1 - this.bats]![0]!;
    this.serve(first.a, first.b, 1.2);
    this.hold(first);
    for (const p of players) this.put(p);
  }

  /** In front of the dugout of their own team. */
  private seat(team: number, k: number): Place {
    const [a, b] = pitch(beside(team ? 1 : -1, 8 + k * 1.15, 0.5 + (k % 2) * 0.5));
    return [a, b];
  }

  drop(): void {
    this.holder = this.to = null;
    this.state = 'loose';
    this.clock = 0;
  }

  override forget(p: Player): void {
    for (const t of this.teams) {
      const k = t.indexOf(p);
      if (k >= 0) t.splice(k, 1);
    }
    const k = this.runners.findIndex((r) => r.p === p);
    if (k >= 0) this.runners.splice(k, 1);
    if (this.batter === p) this.batter = null;
    if (this.to === p) this.to = null;
    if (this.holder === p) {
      this.holder = null;
      this.state = 'loose';
      this.clock = 0;
    }
  }

  override get enough(): boolean {
    return this.teams.every((t) => t.length >= FEWEST);
  }

  /** Whoever has this place in the field. When they are gone, somebody else takes it. */
  private who(slot: number): Player | null {
    const field = this.teams[1 - this.bats]!;
    const own = field.find((p) => p.mind === slot);
    if (own) return own;
    // The one whose own place matters least: those furthest out.
    const spare = field.reduce<Player | null>((x, p) => (!x || p.mind > x.mind ? p : x), null);
    if (spare && spare.mind > slot) spare.mind = slot;
    return spare;
  }

  step(dt: number): void {
    const { m } = this;
    this.clock += dt;
    if (!this.ball) {
      const first = this.who(0);
      if ((this.next -= dt) <= 0 && first) {
        this.serve(first.a, first.b, 1.2);
        this.hold(first);
        this.state = 'ready';
        this.clock = 0;
      }
    } else this.think();
    this.move(dt);
    if (this.ball) this.fly(dt);
    m.cheer = Math.max(m.cheer, this.state === 'hit' ? 0.45 : 0);
  }

  private think(): void {
    const { m } = this;
    const { rng } = m;
    const field = this.teams[1 - this.bats]!;
    const first = this.who(0);
    switch (this.state) {
      case 'change':
        if (this.clock > 7) {
          this.state = 'ready';
          this.clock = 0;
        }
        return;
      case 'ready': {
        if (this.holder !== first) {
          if (first && this.holder && this.clock > 0.6) this.toss(first, -1);
          else if (!this.holder) this.loosen();
          return;
        }
        this.batter ??= this.next1();
        if (!this.batter) return this.change();
        const there = Math.hypot(this.batter.a - BATTER[0], this.batter.b - BATTER[1]) < 0.9;
        if ((this.clock > 2.6 && there && first && this.settled()) || this.clock > 20) {
          this.holder = null;
          this.state = 'pitch';
          this.free = false;
          this.clock = 0;
          this.aim(PLATE[0], PLATE[1], PITCH, 0.9);
        }
        return;
      }
      case 'pitch':
        if (Math.hypot(this.a - PLATE[0], this.b - PLATE[1]) > 0.8 && this.clock < 1.6) return;
        if (this.batter && this.clock < 1.6 && !rng.chance(MISSED)) return this.hit();
        this.strikes++;
        if (this.strikes >= 3) {
          this.strikes = 0;
          if (this.batter) this.sit(this.batter);
          this.batter = null;
          this.count();
        }
        // Whoever stands behind home has it, and throws it back.
        if (this.state !== 'pitch') return;
        this.to = this.who(1);
        if (this.to && Math.hypot(this.to.a - this.a, this.to.b - this.b) < 3.4) this.hold(this.to);
        else this.loosen();
        return;
      case 'hit':
      case 'loose': {
        const near = field.reduce<Player | null>((x, p) => (!x || this.off(p) < this.off(x) ? p : x), null);
        if (near && this.off(near) < 1.1 && this.h < 2.3) {
          if (this.state === 'hit' && !this.down) {
            // Out of the air: whoever has hit it is out.
            const k = this.runners.findIndex((r) => r.at === 0);
            if (k >= 0) {
              this.sit(this.runners[k]!.p);
              this.runners.splice(k, 1);
              this.hold(near);
              return this.count();
            }
          }
          return this.hold(near);
        }
        // Nobody gets there, for there is a hole in between: it comes back in another way.
        if (this.clock > LOST && first) this.back(first);
        return;
      }
      case 'hold': {
        if (this.clock < 0.7) return;
        // To the base that somebody runs to, the furthest one first. If nobody does, back to the one who throws.
        const run = [...this.runners].filter((r) => r.at < r.to).sort((x, y) => y.at - x.at)[0];
        const keeper = run && !this.free ? this.who(KEEPS[Math.min(run.at, 3)]!) : null;
        if (run && keeper && keeper !== this.holder && this.clock < 5) return this.toss(keeper, run.at);
        if (first && first !== this.holder) return this.toss(first, -1);
        this.state = 'ready';
        this.clock = 0;
        return;
      }
      case 'toss': {
        const { to } = this;
        if (!to) return this.loosen();
        if (Math.hypot(this.a - to.a, this.b - to.b) < 1.3 && this.h < 2.8) {
          const { base } = this;
          this.hold(to);
          const k = this.runners.findIndex((r) => r.at === base && r.at < r.to);
          // The ball was there first, and so was a foot on the base.
          if (base >= 0 && k >= 0) {
            const r = this.runners[k]!;
            const [a, b] = ROUND[base]!;
            if (Math.hypot(r.p.a - a, r.p.b - b) > 1.2 && Math.hypot(to.a - a, to.b - b) < 2.6) {
              this.sit(r.p);
              this.runners.splice(k, 1);
              this.count();
            }
          }
        } else if (this.clock > 2.4) this.loosen();
      }
    }
  }

  private off(p: Player): number {
    return Math.hypot(p.a - this.a, p.b - this.b);
  }

  private settled(): boolean {
    return this.runners.every((r) => r.at >= r.to);
  }

  private loosen(): void {
    this.holder = this.to = null;
    this.state = 'loose';
    this.clock = 0;
  }

  private next1(): Player | null {
    const team = this.teams[this.bats];
    const free = team.filter((p) => !this.runners.some((r) => r.p === p));
    // The one who has not been there for the longest time.
    const p = free.reduce<Player | null>((x, y) => (!x || y.wait < x.wait ? y : x), null);
    if (!p) return null;
    p.wait = this.m.time;
    p.obj.held = HOLD.bat;
    return p;
  }

  private sit(p: Player): void {
    p.obj.held = HOLD.none;
  }

  private count(): void {
    if (++this.outs >= 3) this.change();
  }

  /** They change places. */
  private change(): void {
    for (const r of this.runners) this.sit(r.p);
    if (this.batter) this.sit(this.batter);
    this.runners.length = this.outs = this.strikes = 0;
    this.batter = null;
    this.bats = this.bats ? 0 : 1;
    for (const p of this.teams[1 - this.bats]!) p.obj.held = HOLD.none;
    // Whoever has it keeps it, and throws it to the next one who needs it.
    this.to = null;
    this.state = 'change';
    this.clock = 0;
  }

  private hit(): void {
    const { m, batter } = this;
    const { rng } = m;
    const far = rng.chance(FAR);
    const t = rng.range(-0.85, 0.85);
    const d = far ? FENCE + 9 : rng.chance(0.5) ? rng.range(9, 20) : rng.range(CLAY_OUT, FENCE - 5);
    const [a, b] = out(t, d);
    [this.a, this.b, this.h] = [PLATE[0], PLATE[1], 1];
    const by = far ? 18 : d < 21 ? rng.range(11, 15) : rng.range(13, 17);
    this.aim(a, b, by, 0);
    // The short ones go along the ground.
    if (d < 21) this.vh = rng.range(0, 1.4);
    this.state = 'hit';
    this.down = false;
    this.clock = 0;
    this.strikes = 0;
    this.free = far;
    this.sit(batter!);
    this.batter = null;
    this.runners.push({ p: batter!, at: 0, to: 0 });
    const more = far ? 4 : d > 27 ? 2 : 1;
    for (const r of this.runners) r.to = Math.min(4, r.to + more);
    m.cheer = Math.max(m.cheer, far ? 1 : 0.55);
  }

  /** On its way to this place, so that it comes down there at this height. */
  private aim(a: number, b: number, by: number, high: number): void {
    const d = Math.max(0.5, Math.hypot(a - this.a, b - this.b));
    const t = d / by;
    this.va = (a - this.a) / t;
    this.vb = (b - this.b) / t;
    this.vh = (high - this.h) / t + (FALL * t) / 2;
  }

  private toss(p: Player, base: number): void {
    this.holder = null;
    this.to = p;
    this.base = base;
    this.state = 'toss';
    this.clock = 0;
    this.h = Math.max(this.h, 1.4);
    // To the base itself, for that is where they are going.
    const [a, b] = base >= 0 && Math.hypot(p.a - ROUND[base]![0], p.b - ROUND[base]![1]) < 4 ? ROUND[base]! : [p.a, p.b];
    this.aim(a, b, TOSS, 1.3);
  }

  /** From wherever it is to the one who throws, however far that is. */
  private back(p: Player): void {
    this.toss(p, -1);
    this.aim(p.a, p.b, Math.max(TOSS, Math.hypot(p.a - this.a, p.b - this.b) / BACK), 1.3);
  }

  private hold(p: Player): void {
    this.holder = p;
    this.to = null;
    this.down = true;
    this.va = this.vb = this.vh = 0;
    this.state = 'hold';
    this.clock = 0;
  }

  /** Everybody goes where they have to. */
  private move(dt: number): void {
    const { m, runners } = this;
    const batting = this.teams[this.bats];
    const field = this.teams[1 - this.bats]!;
    const chase = this.ball && !this.holder && (this.state === 'hit' || this.state === 'loose');
    // Where it will be in a moment.
    const [ba, bb] = [this.a + this.va * 0.5, this.b + this.vb * 0.5];
    const near = chase ? field.reduce<Player | null>((x, p) => (!x || Math.hypot(p.a - ba, p.b - bb) < Math.hypot(x.a - ba, x.b - bb) ? p : x), null) : null;
    for (const p of field) {
      if (p === near) {
        this.run(p, [ba, bb, RUN * 1.1], dt, RUN);
        continue;
      }
      const k = KEEPS.indexOf(p.mind as 1);
      const [a, b] = k >= 0 && k < 3 && (this.state === 'hit' || this.state === 'hold' || this.state === 'toss') ? ROUND[k]! : FIELD[p.mind]!;
      this.run(p, [a, b, this.state === 'change' ? RUN * 0.8 : this.state === 'ready' ? WALK * 1.6 : RUN], dt, RUN);
    }
    for (let k = runners.length - 1; k >= 0; k--) {
      const r = runners[k]!;
      const goal = ROUND[Math.min(r.at, 3)]!;
      if (r.at >= r.to) {
        // On the base, ready for the next one.
        const [a, b] = ROUND[r.at - 1] ?? PLATE;
        this.run(r.p, [a, b, WALK], dt, RUN);
        continue;
      }
      this.run(r.p, [goal[0] + (goal[0] - r.p.a) * 0.3, goal[1] + (goal[1] - r.p.b) * 0.3, RUN], dt, RUN);
      if (Math.hypot(r.p.a - goal[0], r.p.b - goal[1]) > Math.max(0.9, m.hr + 3 - Math.hypot(goal[0] - m.ha, goal[1] - m.hb))) continue;
      if (++r.at < 4) continue;
      runners.splice(k, 1);
      if (m.score[this.bats] < 9) m.score[this.bats]++;
      m.cheer = 1;
      m.scored(...PLATE);
    }
    for (const [k, p] of batting.entries()) {
      if (runners.some((r) => r.p === p)) continue;
      const [a, b] = p === this.batter ? BATTER : this.seat(this.bats, k);
      this.run(p, [a, b, p === this.batter ? WALK * 1.7 : WALK * 1.3], dt, RUN);
    }
    // A helmet for whoever bats or runs, and for the one who catches. Caps for the others.
    for (const p of batting) this.cover(p, p === this.batter || runners.some((r) => r.p === p));
    for (const p of field) this.cover(p, p.mind === 1);
    for (const p of m.players) if (p.team < 0) this.run(p, [p.a0, p.b0, WALK], dt, RUN);
  }

  private cover({ obj, team }: Player, helmet: boolean): void {
    obj.job = JOB[helmet ? (team ? 'batterguest' : 'batter') : team ? 'fielderguest' : 'fielder'];
  }

  fly(dt: number): void {
    const { holder } = this;
    if (holder) {
      // In the glove, which is on the side.
      const s = Math.hypot(holder.va, holder.vb);
      const [fa, fb] = s > 0.3 ? [holder.va / s, holder.vb / s] : [0, 1];
      this.a = holder.a + fa * 0.35 - fb * 0.3;
      this.b = holder.b + fb * 0.35 + fa * 0.3;
      this.h = 0.95;
    } else {
      const before = this.h;
      this.glide(dt, 5);
      if (this.h <= 0 && before > 0) this.down = true;
      this.edge();
    }
    this.show();
  }

  /** The fence holds what comes along the ground. What goes over it is thrown back. */
  private edge(): void {
    const [a, b] = [this.a - PLATE[0], this.b - PLATE[1]];
    // Behind home it stays in front of the seats.
    if (b > 3.8) {
      this.b = PLATE[1] + 3.8;
      if (this.vb > 0) this.vb *= -0.3;
      return;
    }
    const d = Math.hypot(a, b);
    if (d < FENCE - 0.8) {
      this.outside = false;
      return;
    }
    if (this.outside) return;
    if (this.state === 'hit' && this.free) {
      // Somebody out there gets it, and throws it back.
      const first = this.who(0);
      if (d < FENCE + 3 || !first) return;
      this.outside = true;
      this.back(first);
      return;
    }
    const k = (FENCE - 0.8) / d;
    this.a = PLATE[0] + a * k;
    this.b = PLATE[1] + b * k;
    // Back from it, but tired.
    const into = (this.va * a + this.vb * b) / d;
    if (into > 0) {
      this.va -= (1.4 * into * a) / d;
      this.vb -= (1.4 * into * b) / d;
    }
  }

  /** Nobody leaves the field over the fence, nor into the stands behind home. */
  protected override put(p: Player): void {
    const [a, b] = [p.a - PLATE[0], p.b - PLATE[1]];
    const d = Math.hypot(a, b);
    const most = FENCE - 1.2;
    if (d > most) {
      p.a = PLATE[0] + (a * most) / d;
      p.b = PLATE[1] + (b * most) / d;
    }
    p.b = clamp(p.b, -26, PLATE[1] + 3.6);
    super.put(p);
  }
}
