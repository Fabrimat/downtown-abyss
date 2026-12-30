/**
 * What all sports in a stadium have in common: people on the grass who run somewhere and keep away from the hole, and
 * one ball that somebody throws in again when it is gone. The rules are in the other files here. Whoever sits in the
 * stands, the masts and the way home belong to the stadium, see `sim/stadium.ts`.
 *
 * All places are in metres from the middle of the pitch, `a` along it and `b` across, away from the road.
 */
import { clamp, damp, turnTo } from '../../core/math';
import type { Rng } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import type { Role } from '../folk';
import { siteOf, yawAt } from '../plan/site';
import { MID, type Stadium } from '../plan/stadium';
import { State, type Obj, type World } from '../world';

export interface Player {
  obj: Obj;
  /** 0 at home, 1 the guests, -1 the referee. */
  team: -1 | 0 | 1;
  keeper: boolean;
  /** Its place in the line-up, its place now, and its speed. */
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

/** What a sport gets from the stadium. */
export interface Field {
  readonly world: World;
  readonly rng: Rng;
  /** Those at home, their guests, and the hole. */
  readonly score: [number, number, number];
  readonly players: Player[];
  /** Whatever is put here goes away with the match, and tells it when the hole has got it. */
  readonly near: Obj[];
  readonly time: number;
  /** Is there a match, or is everybody on their way home? */
  readonly playing: boolean;
  cheer: number;
  /** The hole. */
  readonly ha: number;
  readonly hb: number;
  readonly hr: number;
  /** Somebody of this role comes in. */
  enter(role: Role, a: number, b: number, tint: number): Obj;
  /** One of the teams has scored, there. */
  scored(a: number, b: number): void;
}

/** Seconds until somebody throws the next ball back onto the pitch. */
const THROW = 3.2;
/** The pull of the earth. */
export const FALL = 9.8;

export abstract class Play {
  /** With fewer players than this nobody goes on. */
  abstract readonly least: number;
  ball: Obj | null = null;
  /** The ball: its place, its height, and its speed. */
  a = 0;
  b = 0;
  h = 0;
  protected va = 0;
  protected vb = 0;
  protected vh = 0;
  /** Seconds until there is another one. */
  protected next = 0;

  constructor(
    protected readonly m: Field,
    protected readonly q: Stadium,
    /** What the ball is, and how far those who play may go. */
    private readonly thing: ArchKey,
    protected readonly limit: readonly [a: number, b: number],
  ) {}

  /** Everybody takes their place. */
  abstract begin(): void;
  /** A moment of the match. */
  abstract step(dt: number): void;
  /** The ball goes on its way, also when nobody plays any more. */
  abstract fly(dt: number): void;
  /** Nobody has the ball any more. */
  abstract drop(): void;

  /** Are there enough on each side? */
  get enough(): boolean {
    return true;
  }

  /** Somebody is gone. */
  forget(p: Player): void {
    void p;
  }

  /** The hole has got something that belongs to the match. True if it was the ball. */
  taken(o: Obj): boolean {
    if (o !== this.ball) return false;
    this.ball = null;
    this.drop();
    this.next = THROW;
    return true;
  }

  clear(): void {
    this.ball = null;
    this.drop();
  }

  /** Another ball, at this place and height. */
  protected serve(a: number, b: number, h: number): void {
    const { world, near } = this.m;
    const [x, z] = siteOf(this.q, a, MID + b);
    const o = world.spawn(ARCH[this.thing], x, z, 0, 1, 1, 1, 0xffffff, State.Driven);
    this.ball = o;
    near.push(o);
    [this.a, this.b, this.h] = [a, b, h];
    this.va = this.vb = this.vh = 0;
    this.drop();
    o.y = h;
    world.stage.moved(o);
  }

  protected join(role: Role, team: Player['team'], a: number, b: number, tint: number, more: Partial<Player> = {}): Player {
    const p: Player = { obj: this.m.enter(role, a, b, tint), team, keeper: false, a0: a, b0: b, a, b, va: 0, vb: 0, yaw: 0, mind: 0, wait: 0, ...more };
    this.m.players.push(p);
    return p;
  }

  /** Runs there at this speed, around the hole, and off the feet of the others. Looks at the ball when standing still. */
  protected run(p: Player, [ta, tb, pace]: readonly [number, number, number], dt: number, quick: number): void {
    const { ha, hb, hr, players } = this.m;
    let wa = ta - p.a;
    let wb = tb - p.b;
    const d = Math.hypot(wa, wb);
    const k = d > 0.05 ? (pace * Math.min(1, d / 1.2)) / d : 0;
    wa *= k;
    wb *= k;
    // They play on, but around the hole. They keep off each other as well.
    const [ea, eb] = [p.a - ha, p.b - hb];
    const far = Math.max(0.1, Math.hypot(ea, eb));
    const fear = clamp((hr + 2.4 - far) / 2, 0, 1.2) * quick * 1.15;
    wa += (ea / far) * fear;
    wb += (eb / far) * fear;
    for (const o of players) {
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
    p.a = clamp(p.a + p.va * dt, -this.limit[0], this.limit[0]);
    p.b = clamp(p.b + p.vb * dt, -this.limit[1], this.limit[1]);
    this.bar(p);
    const [fa, fb] = Math.hypot(p.va, p.vb) > 0.6 ? [p.va, p.vb] : [this.a - p.a, this.b - p.b];
    p.yaw += turnTo(p.yaw, yawAt(this.q, fa, fb)) * damp(8, dt);
    this.put(p);
  }

  /** Something that nobody runs through, not even away from the hole: whoever is in it is put back beside it. */
  protected bar(p: Player): void {
    void p;
  }

  protected put(p: Player): void {
    const o = p.obj;
    [o.x, o.z] = siteOf(this.q, p.a, MID + p.b);
    o.setYaw(p.yaw);
    this.m.world.stage.moved(o);
  }

  /** The ball is where it is now. */
  protected show(): void {
    const o = this.ball!;
    [o.x, o.z] = siteOf(this.q, this.a, MID + this.b);
    o.y = this.h;
    // It only spins. Things turn over their lowest point: rolling, it would be below the grass half of the time.
    if (Math.hypot(this.va, this.vb) > 0.1) o.setYaw(this.m.time * 7);
    this.m.world.stage.moved(o);
  }

  /** The place that somebody has thrown it to. */
  protected readonly goal: [a: number, b: number] = [0, 0];

  /** Off to that place, where it will be `h` metres high after `t` seconds. */
  protected lob(a: number, b: number, h: number, t: number): void {
    this.goal[0] = a;
    this.goal[1] = b;
    this.va = (a - this.a) / t;
    this.vb = (b - this.b) / t;
    this.vh = (h - this.h) / t + 0.5 * FALL * t;
  }

  /** In the hands of somebody, `ahead` metres in front of them. */
  protected carried(p: Player, h: number, ahead: number, dt: number): void {
    const s = Math.hypot(p.va, p.vb);
    const [fa, fb] = s > 0.3 ? [p.va / s, p.vb / s] : [0, 0];
    const soft = damp(14, dt);
    this.a += (p.a + fa * ahead - this.a) * soft;
    this.b += (p.b + fb * ahead - this.b) * soft;
    this.h += (h - this.h) * damp(18, dt);
    this.va = p.va;
    this.vb = p.vb;
    this.vh = 0;
  }

  /** Somebody at the side throws it back to this place, at this speed. */
  protected fetch(a: number, b: number, h: number, pace: number, dt: number): void {
    const [da, db] = [a - this.a, b - this.b];
    const d = Math.hypot(da, db);
    const k = d > 0 ? Math.min(1, (pace * dt) / d) : 1;
    this.a += da * k;
    this.b += db * k;
    this.va = this.vb = this.vh = 0;
    this.h += (h + Math.min(1.4, d * 0.2) - this.h) * damp(8, dt);
    if (d < 0.05 && Math.abs(this.h - h) < 0.03) this.h = h;
  }

  /** Falls, bounces, and rolls out. `roll` is how well the ground slows it down. */
  protected glide(dt: number, roll: number): void {
    this.vh -= FALL * dt;
    this.h += this.vh * dt;
    if (this.h <= 0) {
      this.h = 0;
      this.vh = this.vh < -1.5 ? -this.vh * 0.45 : 0;
    }
    const v = Math.hypot(this.va, this.vb);
    const k = v > 0 ? Math.max(0, v - (this.h > 0 ? Math.min(roll, 0.4) : roll) * dt) / v : 0;
    this.va *= k;
    this.vb *= k;
    this.a += this.va * dt;
    this.b += this.vb * dt;
  }
}
