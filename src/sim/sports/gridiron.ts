/**
 * American football: seven on each side, four tries to get ten metres further, and points at the far end. Everybody lines
 * up, the ball goes back to the one who throws, and then somebody runs with it or catches it. The board counts how often
 * a team has scored, for it has room for one digit.
 *
 * As in baseball everybody has a number instead of a name: when somebody is gone, the one whose place matters least takes
 * over. No step waits for a person, only for the clock.
 */
import { clamp } from '../../core/math';
import { AWAY, FIELD, HOME, POSTS, type Stadium } from '../plan/stadium';
import { yawAt } from '../plan/site';
import { Play, type Field, type Player } from './play';

type Place = readonly [a: number, b: number];

/** Where the points are, from the middle, and how many metres have to be gained in four tries. */
export const GOAL_LINE = FIELD[0] - 5;
const GAIN = 10;
const TRIES = 4;
/** With fewer than this on one side nobody goes on. */
const FEWEST = 3;
const RUN = 6.2;
/** Seconds: to line up at the most, to stand still, until the throw at the latest, and after a try. */
const LINE_UP = 5;
const STILL = 0.9;
const LATEST = 2.6;
const OVER = 1.3;
/** How often a try is a run, a catch works out, and somebody is stopped by whoever gets hold of them. */
const RUSH = 0.42;
const CATCH = 0.86;
const TACKLE = 0.4;
/** From how far they kick for points, how often that works out, and how fast a ball flies. */
const RANGE = 27;
const KICK = 0.75;
const SPEED = 15;

/**
 * Where they stand before a try, ahead of the ball and to the side. Those with the ball: who throws, three in the line,
 * who runs, and two who catch. The others: three in the line, one behind them, two at the sides and one far back.
 */
const OWN: readonly Place[] = [[-3.6, 0], [-0.9, 0], [-1, 1.7], [-1, -1.7], [-5.4, 1.6], [-1.1, 8.4], [-1.1, -8.4]];
const OTHER: readonly Place[] = [[1, 0], [1.1, 2.1], [1.1, -2.1], [4.6, 0.6], [3.6, 8.1], [3.6, -8.1], [10, 0]];

export class Gridiron extends Play {
  readonly least = 8;
  private readonly teams: [Player[], Player[]] = [[], []];
  private state: 'line' | 'still' | 'back' | 'carry' | 'pass' | 'kick' | 'over' = 'line';
  private clock = 0;
  /** Who has the ball, where the try begins, which one it is, and up to where they have to come. */
  private own: 0 | 1 = 0;
  private from: [a: number, b: number] = [-10, 0];
  private tries = 1;
  private mark = 0;
  private holder: Player | null = null;
  private target: Player | null = null;
  /** Is this one a run? When will it be thrown? And does the kick go between the posts? */
  private rush = false;
  private wait = 0;
  private good = false;

  constructor(m: Field, q: Stadium) {
    super(m, q, 'gridball', [FIELD[0] + 1.4, FIELD[1] + 1.6]);
  }

  begin(): void {
    const { rng, score, players } = this.m;
    score[0] = rng.int(3);
    score[1] = rng.int(3);
    this.own = rng.int(2) as 0 | 1;
    this.turn(this.own, -this.way * 8);
    for (const team of [0, 1] as const) {
      for (let k = 0; k < OWN.length; k++) {
        const [a, b] = this.place(team, k);
        this.teams[team].push(this.join(team ? 'skaterguest' : 'skater', team, a, b, team ? AWAY : HOME, { mind: k }));
      }
    }
    this.join('referee', -1, this.from[0] - this.way * 9, -4, 0x2c2f3a);
    this.serve(this.from[0], this.from[1], 0);
    for (const p of players) {
      p.yaw = yawAt(this.q, p.team === this.own ? this.way : -this.way, 0);
      this.put(p);
    }
  }

  /** The side towards which those with the ball play. */
  private get way(): 1 | -1 {
    return this.own === 0 ? 1 : -1;
  }

  private place(team: number, k: number): Place {
    const [u, v] = (team === this.own ? OWN : OTHER)[k]!;
    const b = this.from[1] * 0.6 + v;
    // Close to the end there is no room for the one far back.
    return [clamp(this.from[0] + this.way * u, -FIELD[0], FIELD[0]), clamp(b, -FIELD[1] + 0.8, FIELD[1] - 0.8)];
  }

  drop(): void {
    this.holder = this.target = null;
    if (this.state !== 'line') this.end();
  }

  override forget(p: Player): void {
    for (const t of this.teams) {
      const k = t.indexOf(p);
      if (k >= 0) t.splice(k, 1);
    }
    if (this.target === p) this.target = null;
    if (this.holder !== p) return;
    this.holder = null;
    if (this.state === 'carry' || this.state === 'back') this.end();
  }

  override get enough(): boolean {
    return this.teams.every((t) => t.length >= FEWEST);
  }

  /** Whoever has this number. If they are gone, the one with the highest takes it. */
  private who(team: 0 | 1, k: number): Player | null {
    const list = this.teams[team];
    const found = list.find((p) => p.mind === k);
    if (found) return found;
    const spare = list.reduce<Player | null>((x, p) => (!x || p.mind > x.mind ? p : x), null);
    if (!spare || spare.mind < k) return null;
    spare.mind = k;
    return spare;
  }

  /** The other team has it, or the same one from the beginning. */
  private turn(team: 0 | 1, a: number, b = 0): void {
    this.own = team;
    this.tries = 1;
    this.spot(a, b);
    this.mark = this.from[0] + this.way * GAIN;
  }

  /** The next try begins here: on the field, and not in the hole. */
  private spot(a: number, b: number): void {
    const { ha, hb, hr } = this.m;
    const end = GOAL_LINE - 1.5;
    const side = clamp(b, -5, 5);
    let at = clamp(a, -end, end);
    if (Math.hypot(at - ha, side - hb) < hr + 2.5) {
      at = ha - this.way * (hr + 4);
      if (Math.abs(at) > end) at = ha + this.way * (hr + 4);
    }
    this.from = [clamp(at, -end, end), side];
  }

  /** This try is over. The clock goes on in `step`. */
  private end(): void {
    this.state = 'over';
    this.clock = 0;
    // Whoever is stopped lies on it, so it does not roll far.
    if (this.holder) this.va = this.vb = 0;
    this.holder = this.target = null;
  }

  /** Stopped here, or not caught: the next try, or it is the turn of the others. */
  private stop(a: number, b: number): void {
    this.end();
    if (this.way * (a - this.mark) >= 0) {
      this.tries = 1;
      this.spot(a, b);
      this.mark = this.from[0] + this.way * GAIN;
      this.m.cheer = Math.max(this.m.cheer, 0.55);
    } else if (++this.tries > TRIES) this.turn((1 - this.own) as 0 | 1, a, b);
    else this.spot(a, b);
  }

  private points(a: number, b: number): void {
    const { m } = this;
    if (m.score[this.own] < 9) m.score[this.own]++;
    m.cheer = 1;
    m.scored(a, b);
    const other = (1 - this.own) as 0 | 1;
    this.end();
    this.turn(other, other === 0 ? -9 : 9);
  }

  step(dt: number): void {
    const { m } = this;
    this.clock += dt;
    if (!this.ball) {
      if ((this.next -= dt) <= 0) {
        this.spot(this.from[0], this.from[1]);
        // The referee has another one.
        const r = m.players.find((p) => p.team < 0);
        this.serve(r?.a ?? this.from[0], r?.b ?? FIELD[1], 1.2);
        this.state = 'line';
        this.clock = 0;
      }
    } else {
      this.think();
      this.fly(dt);
    }
    for (const p of m.players) {
      p.wait = Math.max(0, p.wait - dt);
      this.run(p, this.aim(p), dt, RUN);
    }
    const near = GOAL_LINE - Math.abs(this.a);
    if (this.state === 'carry' || this.state === 'pass') m.cheer = Math.max(m.cheer, 0.5 * clamp(1 - near / 14, 0, 1));
  }

  private think(): void {
    const { m, way } = this;
    const { rng } = m;
    const passer = this.who(this.own, 0);
    switch (this.state) {
      case 'over':
        if (this.clock > OVER) [this.state, this.clock] = ['line', 0];
        return;
      case 'line': {
        const ready = m.players.every((p) => {
          if (p.team < 0) return true;
          const [a, b] = this.place(p.team, p.mind);
          return Math.hypot(p.a - a, p.b - b) < 0.9;
        });
        if ((ready && this.clock > 1.6 && Math.hypot(this.a - this.from[0], this.b - this.from[1]) < 0.3) || this.clock > LINE_UP) [this.state, this.clock] = ['still', 0];
        return;
      }
      case 'still':
        if (this.clock < STILL || !passer) return;
        this.clock = 0;
        this.holder = passer;
        this.state = 'back';
        this.rush = this.tries < TRIES && rng.chance(RUSH);
        this.wait = this.rush || this.tries === TRIES ? 0.7 : rng.range(1.3, LATEST);
        return;
      case 'back': {
        if (!this.holder) return this.stop(this.a, this.b);
        if (this.caught(this.holder)) return this.stop(this.holder.a, this.holder.b);
        if (this.clock < this.wait) return;
        if (this.rush) {
          // Handed over to the one who runs, if they are where they should be.
          const r = this.who(this.own, 4);
          if (r && Math.hypot(r.a - this.holder.a, r.b - this.holder.b) < 3) this.holder = r;
          [this.state, this.clock] = ['carry', 0];
          return;
        }
        return this.tries === TRIES ? this.boot(this.holder) : this.pass(this.holder);
      }
      case 'carry': {
        const p = this.holder;
        if (!p) return this.stop(this.a, this.b);
        if (way * p.a > GOAL_LINE) return this.points(p.a, p.b);
        // Stopped, over the side line, or going round in circles.
        if (this.caught(p) || Math.abs(p.b) > FIELD[1] || this.clock > 12) this.stop(p.a, p.b);
        return;
      }
      case 'pass':
      case 'kick':
        // Nothing comes down later than this.
        if (this.clock > 6) this.stop(this.from[0], this.from[1]);
    }
  }

  /** Does one of the others get hold of them? */
  private caught(p: Player): boolean {
    for (const o of this.m.players) {
      if (o.team < 0 || o.team === p.team || o.wait > 0 || Math.hypot(o.a - p.a, o.b - p.b) > 1.15) continue;
      o.wait = 1.3;
      if (this.m.rng.chance(TACKLE)) return true;
    }
    return false;
  }

  /** To the one who is most free and has come furthest. */
  private pass(p: Player): void {
    const { m, way } = this;
    let best: Player | null = null;
    let most = -Infinity;
    for (const o of this.teams[this.own]) {
      if (o === p || o.mind < 4) continue;
      const free = Math.min(5, ...this.teams[1 - this.own]!.map((w) => Math.hypot(w.a - o.a, w.b - o.b)));
      const over = Math.hypot(o.a + o.va - m.ha, o.b + o.vb - m.hb) < m.hr + 1.5 ? 20 : 0;
      const worth = free * 1.5 + way * (o.a - this.from[0]) * 0.35 + m.rng.range(0, 3) - over;
      if (worth > most) [most, best] = [worth, o];
    }
    // With nobody there one runs oneself.
    if (!best) {
      [this.state, this.clock] = ['carry', 0];
      return;
    }
    const d = Math.hypot(best.a - p.a, best.b - p.b);
    const t = clamp(d / SPEED, 0.45, 1.5);
    this.target = best;
    this.holder = null;
    this.lob(clamp(best.a + best.va * t, -FIELD[0], FIELD[0]), clamp(best.b + best.vb * t, -FIELD[1], FIELD[1]), 1.3, t);
    [this.state, this.clock] = ['pass', 0];
  }

  /** The last try: for points from close enough, and otherwise far away from the own end. */
  private boot(p: Player): void {
    const { m, way } = this;
    const { rng } = m;
    const d = POSTS - way * p.a;
    this.holder = this.target = null;
    [this.state, this.clock] = ['kick', 0];
    this.good = d < RANGE && rng.chance(KICK);
    if (d < RANGE) this.lob(way * (POSTS + 0.6), this.good ? rng.range(-1.4, 1.4) : (rng.chance(0.5) ? 1 : -1) * rng.range(3.4, 5), 4.6, clamp(d / 17, 0.7, 1.7));
    else this.lob(clamp(p.a + way * 24, -GOAL_LINE + 2, GOAL_LINE - 2), rng.range(-6, 6), 0.4, 2);
  }

  private aim(p: Player): [number, number, number] {
    const { way, holder, state } = this;
    // The referee runs along behind them.
    if (p.team < 0) return [clamp(this.a - way * 7, -FIELD[0], FIELD[0]), clamp(this.b * 0.5 - 5, -FIELD[1], FIELD[1]), RUN * 0.6];
    const [a, b] = this.place(p.team, p.mind);
    if (state === 'line' || state === 'still' || !this.ball) return [a, b, state === 'still' ? 1 : 4.2];
    if (state === 'over') return [p.a, p.b, 1];
    const mine = p.team === this.own;
    if (p === holder) {
      if (state === 'back') return [this.from[0] - way * 6, p.b, RUN * 0.6];
      // Forward, and away from whoever is in front.
      let side = 0;
      for (const o of this.teams[1 - this.own]!) {
        const [da, db] = [way * (o.a - p.a), p.b - o.b];
        if (da > -0.5 && da < 6 && Math.abs(db) < 3.5) side += (db >= 0 ? 1 : -1) * (3.5 - Math.abs(db));
      }
      return [p.a + way * 6, clamp(p.b + clamp(side, -4, 4), -FIELD[1] + 1, FIELD[1] - 1), RUN];
    }
    if (mine) {
      if (p === this.target) return [this.goal[0], this.goal[1], RUN];
      // Those who catch run far out and turn in, the one who runs comes for the ball, the others stand in the way.
      if (p.mind >= 5 && state !== 'carry') return [this.from[0] + way * (this.clock < 1.1 ? 8 : 15), b * (this.clock < 1.1 ? 1 : 0.45), RUN * 0.98];
      if (p.mind === 4 && state === 'back') return this.rush && holder ? [holder.a, holder.b, RUN * 0.8] : [this.from[0] + way * 4, 4.5, RUN * 0.8];
      const foe = this.nearest(1 - this.own, p);
      return foe ? [foe.a - way * 0.7, foe.b, RUN * 0.75] : [a, b, 2];
    }
    // Held up by whoever stands in front.
    const busy = state !== 'pass' && p.mind < 3 && this.teams[this.own].some((o) => o !== holder && Math.hypot(o.a - p.a, o.b - p.b) < 1.7);
    if (state === 'back' && p.mind >= 4) {
      // At the side of the one they look after, and always between them and the end.
      const own = p.mind === 6 ? null : this.teams[this.own].find((o) => o.mind === p.mind + 1);
      return own ? [own.a + way * 1.6, own.b, RUN * 0.93] : [this.from[0] + way * 13, 0, RUN * 0.6];
    }
    if (state === 'pass') return p.mind < 3 ? [p.a, p.b, 2] : [this.goal[0], this.goal[1], RUN * 0.9];
    if (state === 'kick') return [p.a, p.b, 1];
    return [this.a + this.va * 0.2, this.b + this.vb * 0.2, RUN * (busy ? 0.3 : 0.94)];
  }

  private nearest(team: number, p: Player): Player | null {
    let best: Player | null = null;
    let least = Infinity;
    for (const o of this.teams[team]!) {
      const d = Math.hypot(o.a - p.a, o.b - p.b);
      if (d < least) [least, best] = [d, o];
    }
    return best;
  }

  fly(dt: number): void {
    const { holder, m, state } = this;
    if (holder && m.playing) this.carried(holder, 1, 0.35, dt);
    else if (m.playing && state === 'line') {
      // From one to the next until it lies where the try begins.
      this.fetch(this.from[0], this.from[1], 0, 9, dt);
    } else {
      const before = this.h;
      this.glide(dt, 5);
      if (m.playing && state === 'pass') this.arrive(before);
      else if (m.playing && state === 'kick') this.land();
      this.inside();
    }
    this.show();
  }

  /** A throw comes down: caught, taken by one of the others, or neither. */
  private arrive(before: number): void {
    const { m, target } = this;
    const d = Math.hypot(this.goal[0] - this.a, this.goal[1] - this.b);
    if (d > 1 && this.h > 0) return;
    if (this.h > 2.3 || before <= 0) return;
    const foe = this.nearest(1 - this.own, { a: this.a, b: this.b } as Player);
    const close = foe ? Math.hypot(foe.a - this.a, foe.b - this.b) : 9;
    if (this.h > 0 && target && Math.hypot(target.a - this.a, target.b - this.b) < 1.8 && m.rng.chance(CATCH - (close < 1.6 ? 0.3 : 0))) {
      this.holder = target;
      this.target = null;
      [this.state, this.clock] = ['carry', 0];
      return;
    }
    if (this.h > 0 && foe && close < 1.4 && m.rng.chance(0.3)) {
      m.cheer = Math.max(m.cheer, 0.7);
      this.end();
      this.turn((1 - this.own) as 0 | 1, foe.a, foe.b);
      return;
    }
    this.stop(this.from[0], this.from[1]);
  }

  /** A kick: through the posts, past them, or somewhere far away. */
  private land(): void {
    const { way } = this;
    if (way * this.a > POSTS) {
      if (this.good) return this.points(this.a, this.b);
      return this.turnover(way * 12);
    }
    if (this.h <= 0) this.turnover(this.a);
  }

  private turnover(a: number): void {
    this.end();
    this.turn((1 - this.own) as 0 | 1, a);
  }

  private inside(): void {
    const [la, lb] = [FIELD[0] + 3.4, FIELD[1] + 3];
    if (Math.abs(this.a) > la) [this.a, this.va] = [Math.sign(this.a) * la, 0];
    if (Math.abs(this.b) > lb) [this.b, this.vb] = [Math.sign(this.b) * lb, 0];
  }
}
