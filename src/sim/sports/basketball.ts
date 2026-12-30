/**
 * Basketball: five on each side below the roof of a hall. Whoever has the ball bounces it, passes it on or throws, and
 * whoever is nearest gets what falls back from the ring. Everybody has somebody to look after.
 */
import { clamp } from '../../core/math';
import { AWAY, COURT, HOME, HOOP, RING, type Stadium } from '../plan/stadium';
import { yawAt } from '../plan/site';
import { Play, type Field, type Player } from './play';

const RUN = 5.6;
/** Seconds after which somebody has to throw, and that the ball takes from hand to hand for each metre. */
const PATIENT = 14;
const PASS = 0.085;
/** From how far they throw, how often it goes in from right below and from there, and how often a pass is taken away. */
const RANGE = 7.6;
const SURE = [0.72, 0.36] as const;
const STEAL = 0.12;
/** Seconds in which those who have just scored leave the ball to the others. */
const POLITE = 2.4;
/** The foot of a basket: where it begins, half its width, and how high it is. */
const FOOT = { from: COURT[0] + 0.35, half: 0.85, high: 1.9 } as const;

/** The closest place beside the foot of a basket, for somebody or something in it. */
function beside(a: number, b: number): [number, number] | null {
  const [deep, wide] = [Math.abs(a) - FOOT.from, FOOT.half - Math.abs(b)];
  if (deep <= 0 || wide <= 0) return null;
  return deep < wide ? [Math.sign(a) * FOOT.from, b] : [a, (Math.sign(b) || 1) * FOOT.half];
}

/** Where they stand when their team has the ball, seen by those who play towards +a: metres from the ring, and to the side. */
const PLACES: readonly (readonly [away: number, side: number])[] = [[8.4, 0], [6.2, 5.2], [6.2, -5.2], [2.2, 3.4], [2.6, -3]];

export class Basketball extends Play {
  readonly least = 5;
  private owner: Player | null = null;
  private last: Player | null = null;
  /** Who the ball is thrown to, and whether it is on its way to the ring, and will go in. */
  private to: Player | null = null;
  private shot = false;
  private good = false;
  /** Seconds that the same team has had it, and until those who scored may have it again. */
  private had = 0;
  private polite = 0;
  private scorers = -1;
  private bounce = 0;

  constructor(m: Field, q: Stadium) {
    super(m, q, 'basketball', [COURT[0] + 1.6, COURT[1] + 1.2]);
  }

  protected override bar(p: Player): void {
    const free = beside(p.a, p.b);
    if (free) [p.a, p.b] = free;
  }

  begin(): void {
    const { rng, score, players } = this.m;
    score[0] = rng.int(3);
    score[1] = rng.int(3);
    for (const team of [0, 1] as const) {
      for (const [k, [away, side]] of PLACES.entries()) {
        const s = team === 0 ? 1 : -1;
        this.join(team ? 'guest' : 'home', team, s * (3 - away), s * side, team ? AWAY : HOME, { yaw: yawAt(this.q, s, 0), mind: rng.range(0.6, 1.6), a0: away, b0: side, keeper: false, wait: k * 0.1 });
      }
    }
    this.join('referee', -1, 1, -COURT[1] - 0.6, 0x2c2f3a);
    this.serve(0, 0, 1);
    for (const p of players) this.put(p);
  }

  drop(): void {
    this.owner = this.last = this.to = null;
    this.shot = this.good = false;
    this.had = 0;
  }

  override forget(p: Player): void {
    if (this.owner === p) this.owner = null;
    if (this.last === p) this.last = null;
    if (this.to === p) this.to = null;
  }

  override get enough(): boolean {
    return [0, 1].every((t) => this.m.players.filter((p) => p.team === t).length >= 2);
  }

  step(dt: number): void {
    const { m } = this;
    this.polite = Math.max(0, this.polite - dt);
    if (this.ball) this.fly(dt);
    else if ((this.next -= dt) <= 0) {
      // From the side on which the hole is not.
      const s = m.hb > 0 ? -1 : 1;
      const a = clamp(m.ha > 0 ? m.ha - 9 : m.ha + 9, -10, 10);
      this.serve(a, s * (COURT[1] + 1.8), 2.4);
      this.lob(a * 0.8, s * 2, 1, 0.9);
    }
    for (const p of m.players) {
      p.wait = Math.max(0, p.wait - dt);
      this.run(p, this.aim(p), dt, RUN);
    }
    const { owner } = this;
    if (owner && this.ball) {
      this.had += dt;
      this.decide(owner, dt);
      m.cheer = Math.max(m.cheer, 0.4 * clamp(1 - (HOOP - Math.abs(owner.a)) / 7, 0, 1));
    }
  }

  private aim(p: Player): [number, number, number] {
    const { owner, m } = this;
    if (p.team < 0) return [clamp(this.a * 0.7, -9, 9), -COURT[1] - 0.6, RUN * 0.7];
    const way = p.team === 0 ? 1 : -1;
    if (!this.ball) return [way * (3 - p.a0), way * p.b0, 2];
    if (this.to === p) return [this.goal[0], this.goal[1], RUN];
    if (owner === p) {
      // Towards the ring, but not through somebody who stands there.
      const foe = this.mark(p);
      const side = foe && Math.hypot(foe.a - p.a, foe.b - p.b) < 1.8 ? (p.b >= foe.b ? 1 : -1) * 2.4 : 0;
      return [way * (HOOP - 1.6), clamp(p.b * 0.75 + side, -6.4, 6.4), RUN * 0.7];
    }
    if (!owner && !this.to && this.nearest(p.team) === p && !(this.polite > 0 && this.scorers === p.team)) return [this.a + this.va * 0.2, this.b + this.vb * 0.2, RUN];
    const theirs = owner ? owner.team !== p.team : this.to ? this.to.team !== p.team : this.last ? this.last.team !== p.team : false;
    if (theirs) {
      const own = this.mark(p);
      const ring = -way * HOOP;
      // Between the ring and whoever they look after, and closer to those who have the ball.
      if (own) return [own.a + (ring - own.a) * (own === owner ? 0.16 : 0.3), own.b * (own === owner ? 0.9 : 0.74), RUN * 0.94];
      return [ring - Math.sign(ring) * 3, 0, RUN * 0.8];
    }
    // They keep moving, each around a place of their own.
    const t = m.time * 0.7 + p.a0 * 2.1 + p.b0;
    return [way * (HOOP - p.a0 + Math.sin(t) * 1.3), way * p.b0 + Math.cos(t * 1.3) * 1.1, RUN * 0.8];
  }

  /** Whom they look after: the one of the others with the same place. */
  private mark(p: Player): Player | null {
    let best: Player | null = null;
    let least = Infinity;
    for (const o of this.m.players) {
      if (o.team !== 1 - p.team) continue;
      const d = Math.hypot(o.a0 - p.a0, o.b0 - p.b0);
      if (d < least) [least, best] = [d, o];
    }
    return best;
  }

  private nearest(team: number): Player | null {
    let best: Player | null = null;
    let least = Infinity;
    for (const p of this.m.players) {
      if (p.team !== team) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b) + p.wait * 5;
      if (d < least) [least, best] = [d, p];
    }
    return best;
  }

  private decide(p: Player, dt: number): void {
    if ((p.mind -= dt) > 0) return;
    const { m } = this;
    const { rng } = m;
    const way = p.team === 0 ? 1 : -1;
    const d = Math.hypot(way * HOOP - p.a, p.b);
    if ((d < RANGE && rng.chance(0.62)) || (this.had > PATIENT && d < 14)) return this.throws(p, d, way);
    let best: Player | null = null;
    let most = 0;
    for (const o of m.players) {
      if (o === p || o.team !== p.team) continue;
      const far = Math.hypot(o.a - p.a, o.b - p.b);
      if (far < 2.4) continue;
      const free = Math.min(4, ...m.players.filter((w) => w.team === 1 - p.team).map((w) => Math.hypot(w.a - o.a, w.b - o.b)));
      const over = Math.hypot(o.a - m.ha, o.b - m.hb) < m.hr + 1.4 ? 20 : 0;
      const worth = free + way * (o.a - p.a) * 0.25 + rng.range(0, 4) - far * 0.1 - over;
      if (worth > most) [most, best] = [worth, o];
    }
    p.mind = rng.range(0.5, 1.4);
    if (!best) return;
    const t = 0.18 + Math.hypot(best.a - p.a, best.b - p.b) * PASS;
    this.lob(clamp(best.a + best.va * t, -COURT[0], COURT[0]), clamp(best.b + best.vb * t, -COURT[1], COURT[1]), 1.25, t);
    this.let(p);
    this.to = best;
  }

  /** Up, and down through the ring, or onto its edge. */
  private throws(p: Player, d: number, way: number): void {
    const { rng } = this.m;
    this.good = rng.chance(SURE[0] + (SURE[1] - SURE[0]) * clamp((d - 1) / RANGE, 0, 1));
    this.h = 2.1;
    const off = this.good ? 0 : rng.chance(0.5) ? 0.42 : -0.42;
    this.lob(way * HOOP - way * Math.abs(off) * 0.4, off, RING, 0.75 + d * 0.055);
    this.let(p);
    this.shot = true;
  }

  private let(p: Player): void {
    this.owner = null;
    this.last = p;
    this.shot = false;
    p.wait = 0.6;
  }

  private hold(p: Player): void {
    if (this.last?.team !== p.team || !this.last) this.had = 0;
    this.owner = this.last = p;
    this.to = null;
    this.shot = false;
    this.polite = 0;
    p.mind = this.m.rng.range(0.5, 1.5);
  }

  fly(dt: number): void {
    const { owner, m } = this;
    if (owner && m.playing) {
      // Down to the floor and up to the hand again.
      this.bounce += dt * 1.7;
      this.carried(owner, 0.08 + 0.92 * Math.abs(Math.cos(this.bounce * Math.PI)), 0.5, dt);
      // The one who is next to them gets a hand on it now and then.
      for (const p of m.players) {
        if (p.team < 0 || p.team === owner.team || p.wait > 0 || Math.hypot(p.a - this.a, p.b - this.b) > 0.8) continue;
        p.wait = 1.4;
        if (!m.rng.chance(STEAL)) continue;
        owner.wait = 1;
        this.hold(p);
        break;
      }
    } else {
      const falling = this.vh < 0;
      this.glide(dt, 1.4);
      // It jumps higher than one on grass.
      if (falling && this.vh > 0) this.vh *= 1.5;
      if (this.shot && this.vh < 0 && this.h <= RING) this.ring();
      else if (m.playing && !this.shot) this.catches();
      this.edges();
    }
    this.show();
  }

  /** It has come down to the ring. */
  private ring(): void {
    const { m } = this;
    this.shot = false;
    const s = Math.sign(this.a) || 1;
    if (!this.good || !m.playing) {
      // Back into the field, and somebody jumps for it.
      this.va = -s * m.rng.range(1.2, 4);
      this.vb = m.rng.range(-2.6, 2.6);
      this.vh = m.rng.range(1.4, 3);
      this.last = null;
      return;
    }
    const by = s > 0 ? 0 : 1;
    [this.a, this.b, this.va, this.vb, this.vh] = [s * HOOP, 0, 0, 0, -1];
    // Counted like goals: the hall has no board, and nobody asks how much each was worth.
    if (m.score[by] < 9) m.score[by]++;
    m.cheer = 1;
    m.scored(this.a, this.b);
    [this.polite, this.scorers, this.last] = [POLITE, by, null];
  }

  private catches(): void {
    const { m, to, last } = this;
    if (this.h > 2.5) return;
    for (const p of m.players) {
      if (p.team < 0 || p.wait > 0 || (this.polite > 0 && p.team === this.scorers)) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b);
      if (d > (p === to ? 1.1 : 0.85)) continue;
      if (to && p.team !== to.team) {
        // On its way past somebody else: one try each.
        p.wait = 0.8;
        if (!m.rng.chance(STEAL * 2)) continue;
      }
      if (p === last && to) continue;
      return this.hold(p);
    }
    // Nobody was there: it is anybody's.
    if (to && this.h <= 0) this.to = null;
  }

  private edges(): void {
    // Nor does the ball lie in there, where nobody could pick it up.
    const free = this.h < FOOT.high ? beside(this.a, this.b) : null;
    if (free) {
      if (free[0] !== this.a) this.va = -Math.sign(this.a) * Math.max(1, Math.abs(this.va) * 0.5);
      else this.vb = Math.sign(free[1]) * Math.max(1, Math.abs(this.vb) * 0.5);
      [this.a, this.b] = free;
    }
    const [la, lb] = [COURT[0] + 2, COURT[1] + 2];
    if (Math.abs(this.a) > la) [this.a, this.va] = [Math.sign(this.a) * la, -Math.sign(this.a) * Math.max(1.5, Math.abs(this.va) * 0.5)];
    if (Math.abs(this.b) > lb) [this.b, this.vb] = [Math.sign(this.b) * lb, -Math.sign(this.b) * Math.max(1.5, Math.abs(this.vb) * 0.5)];
  }
}
