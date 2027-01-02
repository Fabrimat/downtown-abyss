/**
 * The people inside a building. They work at their posts until a hole comes near, throw up their arms, run where it is
 * not, tell those they meet, and come back when it has been quiet for a while. Nobody is in the way of anything: a hole
 * goes through them as if they were not there, or takes them. Who is gone stays gone.
 */
import { clamp } from '../../core/math';
import { Rng, hash } from '../../core/rng';
import { Ground, type Place } from './ground';
import type { Interior } from './layout';
import { REACH } from './numbers';
import { LINE, postsOf, type Post } from './posts';

export const PEOPLE = {
  /** Weight for the growth of a hole. It counts neither for the office of the boss nor for an empty building. */
  w: 0.4,
  points: 15,
  /** From how far a hole is noticed, beyond its width, and from where on it is far enough. */
  notice: 7.5,
  safe: 21,
  /** Seconds with the hands up before the feet move, and of quiet before one goes back to work. */
  start: [0.15, 0.6],
  quiet: [5, 10],
  /** Metres a second: with a load, back to work, and away. */
  walk: LINE.speed,
  back: 1.7,
  run: [4.4, 5.8],
  /** How many of those who run tell others about it, and from how near. */
  herald: 0.45,
  tell: 4.5,
  /** Farther off than this they move on only every few steps. */
  far: 45,
  rare: 4,
  /** New ways looked for in a step, by all of them together. */
  searches: 3,
} as const;

export const enum Mood {
  /** At the post, or on the way that belongs to it. */
  Work,
  /** Arms up. */
  Start,
  Run,
  /** Out of breath at a safe place. */
  Hide,
  Back,
  /** Nowhere to go: it is hoped that the hole has not seen them. */
  Cower,
  /** Drawn by a hole, off the ground. */
  Pulled,
  Gone,
}

/** A hole, as far as people care. */
interface Threat extends Place {
  r: number;
  out: boolean;
}

export class Body {
  x: number;
  z: number;
  yaw: number;
  mood = Mood.Work;
  /** Seconds in this mood, and how many of them it takes. */
  t = 0;
  wait = 0;
  /** Sitting or lying on their thing. Otherwise the feet are on free floor. */
  settled: boolean;
  /** Between the seat and the free place next to it. */
  hop = false;
  /** Did they move in the last step? */
  moving = false;
  /** Tells others, if it runs. Whoever was told does not tell again. */
  herald = false;
  /** The trolley of whoever pushes one: it stays where it was let go. */
  cart: { x: number; z: number; yaw: number; held: boolean; gone: boolean } | null = null;
  /** Corners of the way under way, and the next of them. */
  way: readonly Place[] = [];
  next = 0;
  /** Of a way there and back: is this the way back? And the seconds to stand at its end. */
  home = false;
  pause = 0;
  /** Where the hole was that took them. */
  taken: Place | null = null;
  /** Seconds that were left out while far away. */
  owed = 0;
  readonly speed: number;

  constructor(
    readonly post: Post,
    readonly seed: number,
  ) {
    const u = new Rng(seed);
    this.x = post.x;
    this.z = post.z;
    this.yaw = post.yaw;
    this.settled = post.on >= 0;
    this.speed = PEOPLE.run[0] + (PEOPLE.run[1] - PEOPLE.run[0]) * u.next();
    if (!post.way) return;
    this.way = post.way;
    this.next = 1;
    // Not all of them set out at once, but those in line do.
    this.pause = post.leg ? 0 : u.next() * 4;
    if (post.job === 'push') this.cart = { x: post.x, z: post.z, yaw: post.yaw, held: true, gone: false };
  }
}

export class People {
  readonly list: readonly Body[];
  /** How many are still there. */
  left: number;
  private readonly ground: Ground;
  private readonly rng: Rng;
  private steps = 0;
  private clock = 0;
  private searches = 0;
  /** Before the next scream may be heard. */
  private hush = 0;
  private open = false;

  constructor(
    private readonly interior: Interior,
    at: number,
    gone: Uint8Array,
    away?: string,
  ) {
    const posts = postsOf(interior).finish();
    const floor = interior.floors[0]!;
    this.ground = new Ground(floor, posts.ground);
    floor.things.forEach((t, i) => gone[i] && this.ground.put(t, -1));
    this.rng = new Rng(hash(at, 41));
    this.list = posts.list.map((p, i) => new Body(p, hash(at, 42, i)));
    const bits = away?.length === 2 * Math.ceil(this.list.length / 8) && /^[0-9a-f]*$/i.test(away) ? away : null;
    this.left = this.list.length;
    if (!bits) return;
    this.list.forEach((b, i) => {
      if (!(parseInt(bits.slice(2 * (i >> 3), 2 * (i >> 3) + 2), 16) & (1 << (i & 7)))) return;
      b.mood = Mood.Gone;
      b.t = 99;
      if (b.cart) b.cart.gone = true;
      this.left--;
    });
  }

  /** Who is gone, one bit each. Empty while all of them are there. */
  freeze(): string {
    if (this.left === this.list.length) return '';
    let out = '';
    for (let i = 0; i < this.list.length; i += 8) {
      let byte = 0;
      for (let k = 0; k < 8; k++) if (this.list[i + k]?.mood === Mood.Gone) byte |= 1 << k;
      out += byte.toString(16).padStart(2, '0');
    }
    return out;
  }

  /** A thing has been eaten: one can walk there now. */
  free(thing: number): void {
    const { things } = this.interior.floors[0]!;
    if (things[thing]) this.ground.put(things[thing], -1);
  }

  /** Is this free floor? */
  stands(x: number, z: number): boolean {
    return this.ground.free(x, z);
  }

  /** The office of the boss is open. */
  unlock(): void {
    if (this.open) return;
    this.open = true;
    this.ground.vault(this.interior.floors[0]!, -1);
  }

  /**
   * For whatever draws people in, like a gulp: `move` gets everybody who is there, shifts `x` and `z` of whom it
   * catches, and says whether it did. To be called in every step for as long as it lasts, before `update`. Who is let
   * go lands on the next free place and runs.
   */
  draw(move: (b: Body) => boolean): void {
    for (const b of this.list) {
      if (b.mood === Mood.Gone || !move(b)) continue;
      if (b.mood !== Mood.Pulled) this.drop(b);
      this.to(b, Mood.Pulled, 0.25);
      b.settled = b.hop = false;
    }
  }

  /** `swallowed` for everybody who falls into a hole, `alarm` when some begin to scream. */
  update(dt: number, holes: readonly Threat[], swallowed: (i: number, by: number) => void, alarm: () => void): void {
    this.steps++;
    this.clock += dt;
    this.searches = PEOPLE.searches;
    this.hush = Math.max(0, this.hush - dt);
    const { list } = this;
    for (let i = 0; i < list.length; i++) {
      const b = list[i]!;
      if (b.mood === Mood.Gone) {
        b.t += dt;
        continue;
      }
      let who = -1;
      let near = Infinity;
      holes.forEach((h, k) => {
        if (h.out) return;
        const d = Math.hypot(h.x - b.x, h.z - b.z) - h.r;
        if (d < near) {
          near = d;
          who = k;
        }
        if (b.cart && !b.cart.gone && Math.hypot(h.x - b.cart.x, h.z - b.cart.z) < h.r * REACH) b.cart.gone = true;
      });
      const hole = who < 0 ? null : holes[who]!;
      if (hole && near < hole.r * (REACH - 1)) {
        b.taken = { x: hole.x, z: hole.z };
        b.mood = Mood.Gone;
        b.t = 0;
        b.moving = false;
        this.left--;
        swallowed(i, who);
        continue;
      }
      b.owed += dt;
      if (near > PEOPLE.far && (i + this.steps) % PEOPLE.rare) continue;
      const step = b.owed;
      b.owed = 0;
      this.live(step, b, hole, near, alarm);
    }
  }

  private to(b: Body, mood: Mood, wait = 0): void {
    b.mood = mood;
    b.t = 0;
    b.wait = wait;
  }

  private between([lo, hi]: readonly [number, number]): number {
    return lo + (hi - lo) * this.rng.next();
  }

  private live(dt: number, b: Body, hole: Threat | null, near: number, alarm: () => void): void {
    b.t += dt;
    b.moving = false;
    const scared = !!hole && near < PEOPLE.notice && this.sees(b, hole);
    switch (b.mood) {
      case Mood.Work:
      case Mood.Back:
        if (scared) {
          this.startle(b, this.rng.chance(PEOPLE.herald));
          if (this.hush === 0) {
            this.hush = 1.6;
            alarm();
          }
        } else if (b.mood === Mood.Work) this.work(dt, b);
        else this.goBack(dt, b);
        return;
      case Mood.Start:
        if (hole) this.turn(b, Math.atan2(hole.x - b.x, hole.z - b.z), dt);
        if (b.t >= b.wait && hole && this.searches > 0) this.flee(b, hole);
        return;
      case Mood.Run:
        if (b.herald) this.warn(b);
        if (this.walk(dt, b, b.speed)) this.to(b, Mood.Hide, this.between(PEOPLE.quiet));
        // It has come round the other way.
        else if (hole && near < PEOPLE.notice && b.t > 0.9 && this.searches > 0 && this.towards(b, hole)) this.flee(b, hole);
        return;
      case Mood.Hide:
      case Mood.Cower:
        if (hole) this.turn(b, Math.atan2(hole.x - b.x, hole.z - b.z), dt);
        if (scared && b.t > (b.mood === Mood.Cower ? 0.8 : 0.2) && this.searches > 0) this.flee(b, hole!);
        // Only when it is quiet here and there.
        else if (near < PEOPLE.safe || (hole && Math.hypot(hole.x - b.post.x, hole.z - b.post.z) - hole.r < PEOPLE.safe)) b.t = Math.min(b.t, 1);
        else if (b.t >= b.wait && this.searches > 0) this.home(b);
        return;
      case Mood.Pulled:
        if (b.t < b.wait) return;
        this.land(b);
        this.startle(b, false);
        return;
      default:
    }
  }

  /** The glass of the closed office hides nothing, but nobody runs from what cannot come in. */
  private sees(b: Body, hole: Threat): boolean {
    return b.post.area !== 'boss' || this.open || Math.hypot(hole.x - b.x, hole.z - b.z) - hole.r < 4;
  }

  private startle(b: Body, herald: boolean): void {
    this.drop(b);
    b.herald = herald;
    this.to(b, Mood.Start, this.between(PEOPLE.start));
  }

  /** Lets go of the trolley. */
  private drop(b: Body): void {
    if (b.cart) b.cart.held = false;
  }

  /** Those who sit at their work and have heard nothing yet. */
  private warn(b: Body): void {
    for (const o of this.list) {
      if (o.mood === Mood.Work && Math.abs(o.x - b.x) < PEOPLE.tell && Math.abs(o.z - b.z) < PEOPLE.tell && (o.post.area !== 'boss' || this.open)) this.startle(o, false);
    }
  }

  private turn(b: Body, yaw: number, dt: number): void {
    const off = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
    b.yaw += clamp(off, -8 * dt, 8 * dt);
  }

  /** Does the way under way lead nearer to it? */
  private towards(b: Body, hole: Threat): boolean {
    const to = b.way[b.next];
    return !!to && (to.x - b.x) * (hole.x - b.x) + (to.z - b.z) * (hole.z - b.z) > 0;
  }

  /** Where the feet are, or will be once out of the chair. */
  private foot(b: Body): Place {
    return b.settled || b.hop ? b.post.exit : b;
  }

  private follow(b: Body, way: readonly Place[]): void {
    // First off the chair. Otherwise from where one is: that lies in the cell where the way begins.
    b.hop = b.settled || b.hop;
    b.settled = false;
    b.way = b.hop ? [b.post.exit, ...way.slice(1)] : way;
    b.next = b.hop || way.length < 2 ? 0 : 1;
    const first = b.way[b.next];
    if (!b.hop && first && !this.ground.clear(b.x, b.z, first.x, first.z)) b.next = 0;
  }

  /** Away from a hole: to the haven whose way leads off from it, and best into another room. */
  private flee(b: Body, hole: Threat): void {
    this.searches--;
    const { ground } = this;
    const foot = this.foot(b);
    const from = ground.cell(foot.x, foot.z);
    const now = Math.hypot(foot.x - hole.x, foot.z - hole.z);
    let best: Uint8Array | null = null;
    let most = -Infinity;
    for (const h of postsOf(this.interior).havens) {
      const far = Math.hypot(h.x - hole.x, h.z - hole.z);
      if (!h.field[from] || far < hole.r + PEOPLE.safe * 0.7) continue;
      const cells = ground.follow(h.field, from, 40);
      let least = now;
      let end = now;
      for (let i = 0; i < cells.length; i += 3) {
        const p = ground.middle(cells[i]!);
        end = Math.hypot(p.x - hole.x, p.z - hole.z);
        least = Math.min(least, end);
      }
      const worth = (least - now) * 4 + (end - now) - Math.hypot(h.x - foot.x, h.z - foot.z) * 0.15 + this.rng.next() * 5;
      if (worth > most) {
        most = worth;
        best = h.field;
      }
    }
    if (!best) {
      // Out of the office of the boss no field leads, but there is a way once it is open.
      const out = this.open && b.mood !== Mood.Cower ? this.byHand(b, hole) : null;
      if (out) this.follow(b, out);
      this.to(b, out ? Mood.Run : Mood.Cower, 0.8);
      return;
    }
    const cells = ground.follow(best, from);
    // Not all of them to the very same place.
    const less = Math.min(cells.length - 1, this.rng.int(7));
    this.follow(b, ground.straight(less > 0 ? cells.slice(0, -less) : cells));
    this.to(b, Mood.Run);
  }

  private byHand(b: Body, hole: Threat): Place[] | null {
    const { ground } = this;
    const foot = this.foot(b);
    const far = [...postsOf(this.interior).havens].filter((h) => Math.hypot(h.x - hole.x, h.z - hole.z) > hole.r + PEOPLE.safe * 0.7);
    far.sort((p, q) => Math.hypot(p.x - foot.x, p.z - foot.z) - Math.hypot(q.x - foot.x, q.z - foot.z));
    const found = far[0] && ground.find(ground.cell(foot.x, foot.z), ground.cell(far[0].x, far[0].z));
    return found ? ground.straight(found) : null;
  }

  /** Back to the post, or to the trolley that was left behind. */
  private home(b: Body): void {
    this.searches--;
    const { ground } = this;
    const foot = this.foot(b);
    const goal = b.cart && !b.cart.gone ? b.cart : b.post.exit;
    const found = ground.find(ground.cell(foot.x, foot.z), ground.cell(goal.x, goal.z));
    if (!found) {
      this.to(b, Mood.Hide, 20);
      return;
    }
    this.follow(b, ground.straight(found));
    this.to(b, Mood.Back);
  }

  private goBack(dt: number, b: Body): void {
    if (!this.walk(dt, b, PEOPLE.back)) return;
    const { post } = b;
    if (post.way && b.cart && !b.cart.gone) {
      // From wherever it stands on with it to the beginning.
      b.cart.held = true;
      b.cart.x = b.x;
      b.cart.z = b.z;
    }
    if (post.leg) {
      // In line: wait for the next time the whole line sets out from here.
      b.way = post.way!;
      b.next = 1;
      b.home = false;
      b.pause = 2 * post.leg - (this.clock % (2 * post.leg));
    } else if (post.way) {
      const { ground } = this;
      const found = ground.find(ground.cell(b.x, b.z), ground.cell(post.way[0]!.x, post.way[0]!.z));
      b.way = found ? ground.straight(found) : [b];
      b.next = Math.min(1, b.way.length - 1);
      b.home = true;
      b.pause = 0.5;
    } else if (post.on >= 0 && this.seat(post.on)) {
      b.x = post.x;
      b.z = post.z;
      b.settled = true;
    }
    this.to(b, Mood.Work);
  }

  private taken: ((thing: number) => boolean) | null = null;
  /** Tells whether a thing is gone. */
  watch(gone: (thing: number) => boolean): void {
    this.taken = gone;
  }

  private seat(thing: number): boolean {
    return !this.taken?.(thing);
  }

  private work(dt: number, b: Body): void {
    const { post } = b;
    // What they sat on was eaten from under them, and they were not.
    if (b.settled && !this.seat(post.on)) {
      b.settled = false;
      b.x = post.exit.x;
      b.z = post.exit.z;
    }
    if (!post.way) {
      this.turn(b, post.yaw, dt);
      return;
    }
    if (b.pause > 0) {
      b.pause -= dt;
      b.t = 0;
      return;
    }
    // Who cleans stops every few steps to do it.
    if (post.job === 'mop' && b.t > 2) {
      b.t = 0;
      b.pause = 4;
      return;
    }
    if (!this.walk(dt, b, PEOPLE.walk)) return;
    b.home = !b.home;
    b.way = b.home ? [...post.way].reverse() : post.way;
    b.next = 1;
    b.pause = post.leg ? post.leg - (this.clock % post.leg) : 1 + this.rng.next() * 2.5;
  }

  /** Along the way, corner by corner. True at its end. */
  private walk(dt: number, b: Body, speed: number): boolean {
    let left = speed * dt;
    while (b.next < b.way.length) {
      const to = b.way[b.next]!;
      const dx = to.x - b.x;
      const dz = to.z - b.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01) this.turn(b, Math.atan2(dx, dz), dt);
      b.moving = true;
      if (d > left) {
        b.x += (dx / d) * left;
        b.z += (dz / d) * left;
        break;
      }
      b.x = to.x;
      b.z = to.z;
      left -= d;
      b.hop = false;
      b.next++;
    }
    if (b.cart?.held) {
      b.cart.x = b.x;
      b.cart.z = b.z;
      b.cart.yaw = b.yaw;
    }
    return b.next >= b.way.length;
  }

  /** Down on the next free place. */
  private land(b: Body): void {
    const { ground } = this;
    if (ground.free(b.x, b.z)) return;
    for (const most of [1.5, 4, 10, 40]) {
      const c = ground.near(b.x, b.z, most);
      if (c < 0) continue;
      Object.assign(b, ground.middle(c));
      return;
    }
  }
}
