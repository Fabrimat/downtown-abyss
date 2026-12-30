/** Two teams, two goals and one ball: football on the grass, and ice hockey, which is the same but smaller and faster. */
import { clamp, damp } from '../../core/math';
import type { ArchKey } from '../archetypes';
import { HOLD, type Held, type Role } from '../folk';
import { yawAt } from '../plan/site';
import { AWAY, HOME, type Stadium } from '../plan/stadium';
import { Play, type Field, type Player } from './play';

export interface Rules {
  thing: ArchKey;
  /** Half of what the lines enclose, how far the ball goes beyond them, where the goals are, half of their width, and how high they are. */
  field: readonly [a: number, b: number];
  edge: readonly [a: number, b: number];
  goal: number;
  half: number;
  high: number;
  /** Metres per second: players, passes, and shots. */
  run: number;
  pass: number;
  shot: number;
  /** How well the ground slows the ball down, and how high it goes, at most: in a shot, and in a long pass. */
  roll: number;
  lift: readonly [shot: number, pass: number];
  /** Metres from a goal within which somebody shoots, and the share of shots that a keeper holds. */
  range: number;
  saved: number;
  /** Where a team stands when the ball is in the middle, seen by those who play towards +a. The keeper comes first. */
  lineup: readonly (readonly [a: number, b: number])[];
  /** Does the game go on behind the goals? And what do they play with, if not with their feet? */
  behind?: boolean;
  /** The radius of the corners, where the edge has round ones. */
  bend?: number;
  /** What they wear: at home, the guests, and in the goal. */
  dress: readonly [home: Role, guest: Role, keeper: Role];
  held?: Held;
}

/** Seconds that a ball may lie where nobody gets to, before somebody sends it back. */
const LYING = 3;

export class Goals extends Play {
  readonly least = 5;
  private owner: Player | null = null;
  private last: Player | null = null;
  /** Has the keeper made up their mind about this shot? */
  private judged = true;
  /** Seconds that nobody has had it and it has hardly moved. */
  private lying = 0;

  constructor(
    m: Field,
    q: Stadium,
    private readonly r: Rules,
  ) {
    super(m, q, r.thing, [r.field[0] - 0.3, Math.min(r.edge[1] - 0.6, r.field[1] + 1.4)]);
  }

  begin(): void {
    const { rng, score, players } = this.m;
    // It has gone on for a while.
    score[0] = rng.int(3);
    score[1] = rng.int(3);
    for (const team of [0, 1] as const) {
      for (const [k, [u, v]] of this.r.lineup.entries()) {
        const s = team === 0 ? 1 : -1;
        this.join(this.r.dress[k === 0 ? 2 : team], team, u * s, v * s, team === 0 ? HOME : AWAY, { keeper: k === 0, yaw: yawAt(this.q, s, 0), mind: rng.range(0.4, 1.5) });
      }
    }
    this.join('referee', -1, 1.5, 4, 0x2c2f3a, { a0: 0 });
    if (this.r.held) for (const p of players) if (p.team >= 0) p.obj.held = HOLD[this.r.held];
    this.serve(0, 0, 0);
    // Everybody is there from the first picture on.
    for (const p of players) this.put(p);
  }

  drop(): void {
    this.owner = this.last = null;
    this.judged = true;
  }

  override forget(p: Player): void {
    if (this.owner === p) this.owner = null;
    if (this.last === p) this.last = null;
  }

  step(dt: number): void {
    const { m, r } = this;
    if (this.ball) this.fly(dt);
    else if ((this.next -= dt) <= 0) {
      // Somebody in the stands had it, and throws it back in: away from the hole.
      const s = m.hb > 0 ? -1 : 1;
      const far = r.field[0] * (2 / 3);
      this.serve(clamp(m.ha > 0 ? m.ha - far : m.ha + far, -far, far), s * (r.edge[1] + 6.4), 4.4);
      this.vb = -s * 9;
      this.vh = 5.5;
    }
    const { owner } = this;
    for (const p of m.players) {
      p.wait = Math.max(0, p.wait - dt);
      this.run(p, this.aim(p), dt, r.run);
    }
    if (owner && this.ball) this.decide(owner, dt);
    // Loud when it gets close to a goal.
    m.cheer = Math.max(m.cheer, 0.45 * clamp((Math.abs(this.a) - r.field[0] * 0.52) / (r.field[0] * 0.37), 0, 1));
  }

  /** Where somebody wants to go, and how fast. */
  private aim(p: Player): [number, number, number] {
    const { owner, r } = this;
    const [fa, fb] = r.field;
    if (p.team < 0) return [this.a * 0.8 - 2, clamp(this.b * 0.6 + 4, -fb, fb), r.run * 0.67];
    const way = p.team === 0 ? 1 : -1;
    if (p.keeper) return [p.a0 + (owner === p ? way * 2 : 0), clamp(this.b * 0.5, -r.half, r.half), r.run * 0.7];
    if (!this.ball) return [p.a0, p.b0, 2];
    if (owner === p) return [way * (fa - 6), clamp(p.b * 0.7, -6, 6), r.run * 0.82];
    // The one who is closest goes for the ball, unless it is with their own team.
    if (owner?.team !== p.team && this.closest(p.team) === p && !(owner?.keeper ?? false)) return [this.a + this.va * 0.25, this.b + this.vb * 0.25, r.run];
    const ahead = owner ? (owner.team === p.team ? 5 : -5) * way : 0;
    return [clamp(p.a0 + this.a * 0.5 + ahead, -fa + 3, fa - 3), clamp(p.b0 + this.b * 0.3, -fb + 1, fb - 1), r.run * 0.72];
  }

  private closest(team: number): Player | null {
    let best: Player | null = null;
    let least = Infinity;
    for (const p of this.m.players) {
      if (p.team !== team || p.keeper) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b) + p.wait * 6;
      if (d < least) [least, best] = [d, p];
    }
    return best;
  }

  /** Runs with it, passes it on, or shoots. */
  private decide(p: Player, dt: number): void {
    if ((p.mind -= dt) > 0) return;
    const { m, r } = this;
    const { rng, players } = m;
    const way = p.team === 0 ? 1 : -1;
    if (!p.keeper && r.goal - way * p.a < r.range && Math.abs(p.b) < r.field[1] * 0.72) return this.shoot(p, way);
    let best: Player | null = null;
    let most = -Infinity;
    for (const o of players) {
      if (o === p || o.team !== p.team || o.keeper) continue;
      const d = Math.hypot(o.a - p.a, o.b - p.b);
      if (d < 3) continue;
      const free = Math.min(6, ...players.filter((w) => w.team === 1 - p.team).map((w) => Math.hypot(w.a - o.a, w.b - o.b)));
      // Nobody passes across a hole if there is another way.
      const t = clamp(((m.ha - p.a) * (o.a - p.a) + (m.hb - p.b) * (o.b - p.b)) / (d * d), 0, 1);
      const over = Math.hypot(p.a + (o.a - p.a) * t - m.ha, p.b + (o.b - p.b) * t - m.hb) < m.hr + 1.2 ? 14 : 0;
      const worth = way * (o.a - p.a) * 0.3 + free + rng.range(0, 5) - d * 0.15 - over;
      if (worth > most) [most, best] = [worth, o];
    }
    if (!best) {
      p.mind = 0.8;
      // With nobody left to pass to, one tries it from anywhere.
      if (!p.keeper) this.shoot(p, way);
      else this.kick(p, way * r.field[0] * 0.52, rng.range(-6, 6), false);
      return;
    }
    this.kick(p, best.a + best.va * 0.5, best.b + best.vb * 0.5, false);
  }

  private shoot(p: Player, way: number): void {
    const { goal, half } = this.r;
    this.kick(p, way * goal, this.m.rng.range(-half, half) * 1.3, true);
    this.judged = false;
  }

  private kick(p: Player, a: number, b: number, shot: boolean): void {
    const { m, r } = this;
    const [da, db] = [a - this.a, b - this.b];
    const d = Math.max(0.5, Math.hypot(da, db));
    // Just fast enough to get there, over the heads of the others when it is far.
    const by = shot ? r.shot : Math.min(r.pass * 1.3, Math.sqrt(9 + 2 * r.roll * d));
    this.va = (da / d) * by;
    this.vb = (db / d) * by;
    this.vh = shot ? m.rng.range(r.lift[0] / 6, r.lift[0]) : d > 11 ? r.lift[1] : 0;
    this.owner = null;
    this.last = p;
    this.judged = true;
    p.wait = 0.7;
    p.mind = m.rng.range(0.7, 1.9);
  }

  private hold(p: Player): void {
    this.owner = this.last = p;
    this.judged = true;
    p.mind = p.keeper ? this.m.rng.range(1.2, 2.2) : this.m.rng.range(0.6, 1.8);
  }

  /** The ball on its way, and whoever stops it. */
  fly(dt: number): void {
    const { owner, m } = this;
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
      for (const p of m.players) {
        if (p.team < 0 || p.team === owner.team || p.wait > 0 || owner.keeper || Math.hypot(p.a - this.a, p.b - this.b) > 0.9) continue;
        p.wait = 0.8;
        if (!m.rng.chance(0.4)) continue;
        owner.wait = 1.1;
        this.hold(p);
        break;
      }
    } else {
      this.glide(dt, this.r.roll);
      if (m.playing) this.catches();
      this.edges();
      this.lying = this.owner || Math.hypot(this.va, this.vb) > 0.3 ? 0 : this.lying + dt;
      if (this.lying > LYING && m.playing) this.free();
    }
    this.show();
  }

  private catches(): void {
    const { m, r } = this;
    if (this.h > r.high + 0.1) return;
    for (const p of m.players) {
      if (p.team < 0 || p.wait > 0) continue;
      const d = Math.hypot(p.a - this.a, p.b - this.b);
      if (!this.judged && this.last && p.team !== this.last.team && p.keeper) {
        // One try for each shot, once it is close.
        if (d > 2.6) continue;
        this.judged = true;
        if (m.rng.chance(r.saved)) return this.hold(p);
        p.wait = 1;
        continue;
      }
      if (d < (p.keeper ? 1.1 : 0.75) && this.h < 1.2 && (this.judged || !p.keeper)) return this.hold(p);
    }
    // Behind the line, between the posts, and below the bar. On its way back it does not count again.
    if (this.a * this.va <= 0 || Math.abs(this.a) < r.goal - 0.55 || Math.abs(this.a) > r.goal + 1.2 || Math.abs(this.b) > r.half || this.h > r.high) return;
    const by = this.a > 0 ? 0 : 1;
    this.va = this.vb = this.vh = 0;
    // The board has room for one digit.
    if (m.score[by] < 9) m.score[by]++;
    m.cheer = 1;
    m.scored(this.a, this.b);
    // The keeper gets it out of the net and starts again.
    const keeper = m.players.find((p) => p.keeper && p.team === 1 - by);
    if (keeper) {
      this.hold(keeper);
      keeper.mind = 3.4;
    } else {
      // With an empty goal it comes back on its own.
      this.va = -Math.sign(this.a) * 9;
      this.vb = m.rng.range(-3, 3);
      this.last = null;
    }
  }

  /** Between the boards and those who play there is a strip that no stick reaches: back to the middle with it. */
  private free(): void {
    const d = Math.max(1, Math.hypot(this.a, this.b));
    this.va = (-this.a / d) * 6;
    this.vb = (-this.b / d) * 6;
    this.lying = 0;
  }

  /** It does not leave the field, once it is on it. */
  private edges(): void {
    const { m } = this;
    const [la, lb] = this.r.edge;
    const { bend } = this.r;
    if (bend) {
      const [sa, sb] = [Math.sign(this.a), Math.sign(this.b)];
      const [ca, cb] = [Math.abs(this.a) - la + bend, Math.abs(this.b) - lb + bend];
      const d = Math.hypot(ca, cb);
      if (ca > 0 && cb > 0 && d > bend) {
        // Along the boards and off them, as from a wall that stands across.
        const [na, nb] = [(sa * ca) / d, (sb * cb) / d];
        this.a = sa * (la - bend) + na * bend;
        this.b = sb * (lb - bend) + nb * bend;
        const into = this.va * na + this.vb * nb;
        if (into > 0) {
          this.va -= 1.6 * into * na;
          this.vb -= 1.6 * into * nb;
        }
        return;
      }
    }
    if (Math.abs(this.a) > la) {
      this.a = Math.sign(this.a) * la;
      this.va *= this.r.behind ? -0.6 : -0.4;
      if (this.r.behind) return;
      const keeper = m.players.find((p) => p.keeper && Math.sign(p.a0) === Math.sign(this.a));
      if (keeper && m.playing) this.hold(keeper);
    }
    if (Math.abs(this.b) > lb && this.b * this.vb > 0) {
      this.b = Math.sign(this.b) * lb;
      this.vb *= -0.5;
    }
  }
}
