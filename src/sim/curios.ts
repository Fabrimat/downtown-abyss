/**
 * More of the odd things that a town is proud of, see oddities.ts, and what becomes of them once the hole is there:
 *
 * - the pan tips, and its pancake turns over in the air twice and comes down on whatever is there,
 * - the gnomes look at the hole, wherever it goes, and jump when the tall one is gone,
 * - the house on its roof turns over and stands the right way up, as it never did before,
 * - the smallest museum in the world closes, and far more people come out of it than there is room for.
 */
import { clamp } from '../core/math';
import { ARCH } from './archetypes';
import { Place, spotOf, type Ledger, type OddHooks, type Target } from './oddplace';
import type { People } from './people';
import { DISH, DOOR, GNOME, GNOMES, HOUSE, HOUSE_SIZE, PAN, PANCAKE, TINY, type Odd } from './plan/oddities';
import { localOf, siteOf, yawAt } from './plan/site';
import { State, type Obj, type World } from './world';

/** Half of the pan, and so close to it the edge of the hole may be before it tips. */
const RIM = 3.6;
const EDGY = 0.7;
/** How long the pancake is in the air, how high it goes, and how often it turns over. */
export const AIR = 2.4;
const HIGH = 9;
const TURNS = 2;
/** How far the pan tips, and for how long. */
const TIP = 0.3;
const TIPPED = 0.9;
/** Where it may come down: on the cars, on the lane, or on the lawn. */
const TARGETS = [[-5.05, 10.8], [-7.95, 10.8], [-10.85, 10.8], [-1, 5.3], [9.6, 6.6], [-4.6, 18.6]] as const;

export class Pan extends Place {
  phase: 'none' | 'ready' | 'air' | 'down' | 'done' = 'none';
  cake: Obj | null = null;
  private pan: Obj | null = null;
  private t = 0;
  private from: [number, number] = [0, 0];
  private to: [number, number] = [0, 0];
  private high = 0;
  /** The hole has got hold of it already. */
  private held = false;
  /** Where the pan tips to: the hole is on that side. */
  private lean: [number, number] = [0, 1];

  constructor(world: World, people: People, hooks: OddHooks) {
    super('pan', world, people, hooks);
  }

  protected reset(): void {
    this.phase = 'ready';
    this.pan = this.cake = null;
  }

  protected sight(): Obj | null | undefined {
    return this.piece('frypan', ...PAN);
  }

  update(dt: number, h: Target): void {
    if (this.phase === 'air') return this.fly(dt);
    const q = this.here(dt, h);
    if (!q) return;
    this.boast(q, h);
    if (this.phase !== 'ready') return;
    if (this.due()) {
      const o = this.sight();
      // Without its pancake it is a pan like all others.
      if (o === null || (o && !o.top)) {
        this.phase = 'done';
        return;
      }
      this.pan = o ?? null;
    }
    const [x, z] = siteOf(q, PAN[0] + DISH, PAN[1]);
    if (this.stands(this.pan, 'frypan') && this.pan.top && Math.hypot(x - h.x, z - h.z) < h.r + RIM + EDGY) this.flip(q, this.pan, h);
  }

  /** Throws the pancake. For the developer tools. False when there is none nearby. */
  toss(h: Target): boolean {
    if (!this.q || this.phase !== 'ready' || !this.stands(this.pan, 'frypan') || !this.pan.top) return false;
    this.flip(this.q, this.pan, h);
    return true;
  }

  private flip(q: Odd, pan: Obj, h: Target): void {
    const cake = pan.top!;
    // It leaves the plan and becomes something that lies around.
    this.world.detach(cake);
    this.world.abandon(cake);
    this.world.solids.remove(cake);
    this.cake = cake;
    this.from = [cake.x, cake.z];
    this.high = cake.y;
    this.to = this.aim(q, h);
    const d = Math.hypot(h.x - cake.x, h.z - cake.z) || 1;
    this.lean = [(h.x - cake.x) / d, (h.z - cake.z) / d];
    this.t = 0;
    this.held = false;
    this.phase = 'air';
    this.hooks.odd('flip', cake.x, cake.z, 0);
  }

  /** Rather onto a car, and never where the hole is already. */
  private aim(q: Odd, h: Target): [number, number] {
    let best = siteOf(q, ...TARGETS[0]);
    let most = -Infinity;
    for (const [a, b] of TARGETS) {
      const [x, z] = siteOf(q, a, b);
      const clear = Math.hypot(x - h.x, z - h.z) - h.r - PANCAKE;
      const car = this.around(x, z, 1.5).some((o) => o.arch.cat === 'vehicles');
      const score = Math.min(clear, 12) + (car && clear > 2 ? 20 : 0);
      if (score <= most) continue;
      most = score;
      best = [x, z];
    }
    return best;
  }

  private fly(dt: number): void {
    const o = this.cake;
    this.t += dt;
    this.rock();
    if (!o || o.arch !== ARCH.pancake || o.state === State.Gone) {
      this.end('done');
      return;
    }
    if (o.state === State.Loose) {
      this.held = true;
      return;
    }
    // It got away from the hole, and lies wherever that was.
    if (this.held) return this.end('down');
    const s = Math.min(1, this.t / AIR);
    if (s >= 1) return this.land();
    const [dx, dz] = [this.to[0] - this.from[0], this.to[1] - this.from[1]];
    const d = Math.hypot(dx, dz) || 1;
    o.x = this.from[0] + dx * s;
    o.z = this.from[1] + dz * s;
    o.y = this.high * (1 - s) + 4 * HIGH * s * (1 - s);
    // Forwards, over its own edge.
    const half = s * TURNS * Math.PI;
    o.qx = (dz / d) * Math.sin(half);
    o.qy = 0;
    o.qz = (-dx / d) * Math.sin(half);
    o.qw = Math.cos(half);
    this.world.stage.moved(o);
  }

  private land(): void {
    const o = this.cake;
    this.settle();
    this.end('down');
    if (!o || o.state !== State.Still || o.arch !== ARCH.pancake) return;
    [o.x, o.z] = this.to;
    o.y = 0;
    o.setYaw(0);
    this.squash(o.x, o.z, PANCAKE, (k) => k === o);
    this.world.solids.add(o);
    this.world.stage.moved(o);
    this.hooks.odd('flop', o.x, o.z, 0);
  }

  private end(phase: 'down' | 'done'): void {
    this.settle();
    this.phase = phase;
    this.cake = null;
  }

  /** The pan dips towards the hole and swings back. */
  private rock(): void {
    const o = this.pan;
    if (!this.stands(o, 'frypan')) {
      this.pan = null;
      return;
    }
    if (this.t >= TIPPED) return this.settle();
    const a = Math.sin((this.t / TIPPED) * Math.PI) * TIP;
    const yaw = yawAt(this.q!, -1, 0);
    lean(o, yaw, a, ...this.lean);
    o.y = Math.sin(a) * RIM;
    this.world.stage.moved(o);
  }

  private settle(): void {
    const o = this.pan;
    this.pan = null;
    if (!this.stands(o, 'frypan')) return;
    o.setYaw(yawAt(this.q!, -1, 0));
    o.y = 0;
    this.world.stage.moved(o);
  }

  /** Whoever stands below it catches it. */
  swallowed(o: Obj): void {
    if (o !== this.cake || this.phase !== 'air') return;
    this.end('done');
    this.hooks.odd('treat', o.x, o.z, 0);
  }
}

/** Turns something by `yaw`, and then tips it over by `a` towards (sx, sz). */
function lean(o: Obj, yaw: number, a: number, sx: number, sz: number): void {
  const [s, c, ys, yc] = [Math.sin(a / 2), Math.cos(a / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  const [nx, nz] = [sz * s, -sx * s];
  o.qx = nx * yc - nz * ys;
  o.qy = c * ys;
  o.qz = nx * ys + nz * yc;
  o.qw = c * yc;
}

/** So far they see, how long a hop takes, how far they turn with one, and how much they do not care about. */
const SEES = 30;
const HOP = 0.26;
const STEP = 1.1;
const LAZY = 0.45;
/** Seconds between two of them. */
const NEXT = 0.09;
/** So many have to be left for it to be worth a word. */
const BAND = 5;

const around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (o: Obj): number => 2 * Math.atan2(o.qy, o.qw);

export class Gnomes extends Place {
  phase: 'none' | 'ready' | 'done' = 'none';
  /** The tall one comes first. */
  private readonly all: (Obj | null)[] = [null, ...GNOMES.map(() => null)];
  /** Of those that hop: how far they are, and which way they looked before and will look afterwards. */
  private readonly hops = this.all.map(() => ({ t: -1, from: 0, to: 0 }));
  private wait = 0;
  private turn = 0;
  private moved = false;
  private stared = false;

  constructor(world: World, people: People, hooks: OddHooks) {
    super('gnome', world, people, hooks);
  }

  protected reset(): void {
    this.forget();
    this.phase = 'ready';
    this.moved = this.stared = false;
  }

  protected sight(): Obj | null | undefined {
    return this.piece('tallgnome', ...GNOME);
  }

  private forget(): void {
    this.all.fill(null);
    for (const k of this.hops) k.t = -1;
  }

  private there(k: number): Obj | null {
    const o = this.all[k];
    return this.stands(o, k === 0 ? 'tallgnome' : 'gnome') ? o : null;
  }

  update(dt: number, h: Target): void {
    const q = this.here(dt, h);
    if (!q) return this.forget();
    this.boast(q, h);
    if (this.phase === 'done') return;
    const tall = this.all[0];
    if (tall && !this.there(0)) {
      if (tall.state === State.Loose && tall.arch === ARCH.tallgnome) return this.mourn(tall);
      // Its part of the city has been away.
      this.forget();
      this.look = 0;
    }
    const [x, z] = siteOf(q, ...GNOME);
    const far = Math.hypot(x - h.x, z - h.z) - h.r > SEES;
    if (this.due() && !far) this.inspect();
    this.hopping(dt);
    this.wait -= dt;
    if (far || this.wait > 0) return;
    this.wait = NEXT;
    this.stir(h);
  }

  private inspect(): void {
    const tall = this.sight();
    if (tall === null) {
      this.phase = 'done';
      return this.forget();
    }
    this.all[0] = tall ?? null;
    GNOMES.forEach(([a, b], k) => (this.all[k + 1] = this.piece('gnome', a, b) ?? null));
  }

  /** The next one that does not look at the hole yet turns round. */
  private stir(h: Target): void {
    const n = this.all.length;
    let [left, busy] = [0, false];
    for (let k = 0; k < n; k++) {
      const i = (this.turn + k) % n;
      const o = this.there(i);
      if (!o) continue;
      left++;
      const hop = this.hops[i]!;
      const by = around(Math.atan2(h.x - o.x, h.z - o.z) - yawOf(o));
      if (hop.t < 0 && Math.abs(by) < LAZY) continue;
      if (hop.t < 0 && !busy) {
        const from = yawOf(o);
        Object.assign(hop, { t: 0, from, to: from + clamp(by, -STEP, STEP) });
        this.turn = i + 1;
        this.moved = true;
        // One hears only the tall one.
        if (i === 0) this.hooks.odd('hop', o.x, o.z, 1);
      }
      busy = true;
    }
    if (busy || !this.moved || this.stared || left < BAND || !this.there(0)) return;
    this.stared = true;
    this.hooks.odd('stare', h.x, h.z, 0);
  }

  private hopping(dt: number): void {
    this.hops.forEach((hop, k) => {
      if (hop.t < 0) return;
      const o = this.there(k);
      if (!o) {
        hop.t = -1;
        return;
      }
      hop.t += dt / HOP;
      const s = Math.min(1, hop.t);
      o.setYaw(hop.from + (hop.to - hop.from) * s);
      o.y = Math.sin(s * Math.PI) * (k === 0 ? 0.5 : 0.35);
      if (s >= 1) {
        hop.t = -1;
        o.y = 0;
        this.world.solids.add(o);
      }
      this.world.stage.moved(o);
    });
  }

  /** The tall one is on his way down. All others jump, and none of them lands on his feet. */
  private mourn(tall: Obj): void {
    let n = 0;
    for (let k = 1; k < this.all.length; k++) {
      const o = this.there(k);
      if (!o) continue;
      const d = Math.hypot(o.x - tall.x, o.z - tall.z) || 1;
      // There may be no room for all of them among what falls, and nobody stays in the air.
      if (this.hops[k]!.t >= 0) {
        o.y = 0;
        this.world.solids.add(o);
        this.world.stage.moved(o);
      }
      this.hooks.thrown(o, ((o.x - tall.x) / d) * 1.6, ((o.z - tall.z) / d) * 1.6, 4 + (k % 3) * 0.7);
      n++;
    }
    this.phase = 'done';
    this.forget();
    if (n >= BAND) this.hooks.odd('mourn', tall.x, tall.z, 0);
  }
}

/** So close to the wall the edge of the hole may be before the house turns over, and seconds that it takes. */
const NUDGE = 0.8;
export const ROLL = 2.2;
/** So many people were inside. */
const INSIDE = 4;

export class Topsy extends Place {
  phase: 'none' | 'ready' | 'turn' | 'done' = 'none';
  house: Obj | null = null;
  private t = 0;
  private side = 1;

  constructor(
    world: World,
    people: People,
    hooks: OddHooks,
    /** Those that stand the right way up, or are about to. */
    private readonly ledger: Ledger,
  ) {
    super('topsy', world, people, hooks);
  }

  protected reset(q: Odd): void {
    this.phase = this.ledger.has(spotOf(q)) ? 'done' : 'ready';
    this.house = null;
  }

  protected sight(): Obj | null | undefined {
    return this.phase === 'done' ? null : this.piece('topsyhouse', ...HOUSE);
  }

  update(dt: number, h: Target): void {
    const q = this.here(dt, h);
    if (!q) return;
    if (this.phase === 'turn') return this.turning(q, dt);
    this.boast(q, h);
    if (this.due()) {
      const o = this.piece('topsyhouse', ...HOUSE);
      this.house = o ?? null;
      if (o === null) this.phase = 'done';
      // Its part of the city has been away. It does not turn back.
      else if (this.phase === 'done' && this.ledger.has(spotOf(q)) && this.stands(o, 'topsyhouse')) this.right(o);
    }
    const o = this.house;
    if (this.phase !== 'ready' || !this.stands(o, 'topsyhouse')) return;
    if (Math.hypot(o.x - h.x, o.z - h.z) < h.r + HOUSE_SIZE.w / 2 + NUDGE) this.start(q, h);
  }

  /** Turns it over. For the developer tools. False when there is none nearby. */
  push(h: Target): boolean {
    if (!this.q || this.phase !== 'ready' || !this.stands(this.house, 'topsyhouse')) return false;
    this.start(this.q, h);
    return true;
  }

  private start(q: Odd, h: Target): void {
    const o = this.house!;
    this.phase = 'turn';
    this.t = 0;
    // From now on, or a run that is put away while it turns would pay for it again.
    this.ledger.set(spotOf(q), 1);
    // Its roof goes to the side where the hole is not.
    this.side = localOf(q, h.x, h.z)[0] > HOUSE[0] ? -1 : 1;
    for (const w of this.around(o.x, o.z, 8)) if (w.arch.cat === 'people') this.people.startle(w);
    this.hooks.odd('tilt', o.x, o.z, 0);
  }

  private turning(q: Odd, dt: number): void {
    const o = this.house;
    if (!o || !this.stands(o, 'topsyhouse')) {
      // Its part of the city has gone, or the hole was faster. If it comes back it stands on its feet.
      this.phase = 'done';
      this.house = null;
      return;
    }
    this.t += dt;
    const s = Math.min(1, this.t / ROLL);
    const { w, h } = HOUSE_SIZE;
    const [x, z] = siteOf(q, ...HOUSE);
    if (s >= 1) {
      this.phase = 'done';
      this.house = this.right(o);
      const { house } = this;
      this.squash(x, z, w / 2 + 0.6, (k) => k === house);
      // Whoever was inside has had enough.
      for (let k = 0; k < INSIDE; k++) this.people.comeOut(...siteOf(q, HOUSE[0] + (k - 1.5) * 0.7, HOUSE[1] - 4.2), [siteOf(q, HOUSE[0] + (k - 1.5) * 1.2, 8.2), siteOf(q, 1.6, 5), siteOf(q, 1.6, 0.8)], true);
      this.hooks.odd('upright', x, z, 0);
      return;
    }
    // Slowly at first, then with all of its weight, and always with its lowest corner on the ground.
    const a = Math.PI * Math.pow(s, 1.8);
    const [sx, sz] = [q.dx * this.side, q.dz * this.side];
    lean(o, yawAt(q, 0, -1), a, sx, sz);
    const [up, out] = [Math.cos(a), Math.sin(a)];
    o.x = x - (sx * out * h) / 2;
    o.z = z - (sz * out * h) / 2;
    o.y = (Math.abs(up) * h + out * w) / 2 - (up * h) / 2;
    this.world.stage.moved(o);
  }

  /** The same house, as others are. */
  private right(o: Obj): Obj | null {
    const { chunk, index } = o;
    if (!chunk) return null;
    this.world.swap(chunk, index, { ...chunk.data.items[index]!, arch: ARCH.feethouse });
    const now = chunk.objs[index]!;
    this.world.stage.moved(now);
    return now;
  }
}

/** So close to its door the alarm goes off, how many people come out at most, and seconds between two of them. */
const ALERT = 6;
export const GUESTS = 24;
const EACH = 0.24;
/** So many are far too many already. */
const MANY = 6;

export class Museum extends Place {
  phase: 'none' | 'ready' | 'out' | 'done' = 'none';
  /** So many have come out so far. */
  out = 0;
  private house: Obj | null = null;
  private tries = 0;
  private wait = 0;

  constructor(
    world: World,
    people: People,
    hooks: OddHooks,
    /** Those that are empty. */
    private readonly ledger: Ledger,
  ) {
    super('tiny', world, people, hooks);
  }

  protected reset(q: Odd): void {
    this.phase = this.ledger.has(spotOf(q)) ? 'done' : 'ready';
    this.house = null;
    this.out = this.tries = 0;
  }

  protected sight(): Obj | null | undefined {
    return this.piece('tinymuseum', ...TINY);
  }

  update(dt: number, h: Target): void {
    const q = this.here(dt, h);
    if (!q) return;
    this.boast(q, h);
    if (this.phase === 'done') return;
    if (this.due()) this.house = this.sight() ?? null;
    if (!this.stands(this.house, 'tinymuseum')) {
      if (this.phase === 'out') this.close(q);
      return;
    }
    if (this.phase === 'ready' && Math.hypot(this.house.x - h.x, this.house.z - h.z) < h.r + ALERT) this.alarm(q);
    if (this.phase === 'out') this.empty(q, dt);
  }

  /** Sets the alarm off. For the developer tools. False when there is none nearby. */
  ring(): boolean {
    if (!this.q || this.phase !== 'ready' || !this.stands(this.house, 'tinymuseum')) return false;
    this.alarm(this.q);
    return true;
  }

  private alarm(q: Odd): void {
    this.phase = 'out';
    this.out = this.tries = 0;
    this.wait = 0.6;
    this.ledger.set(spotOf(q), 1);
    const [x, z] = siteOf(q, ...TINY);
    // Whoever is in the queue does not get in any more.
    for (const o of this.around(x, z, 11)) if (o.arch.cat === 'people') this.people.startle(o);
    this.hooks.odd('alarm', x, z, 0);
  }

  private empty(q: Odd, dt: number): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = EACH;
    const [a, b] = TINY;
    const side = this.tries++ % 2 ? 1 : -1;
    const way = [[a + side * 0.7, b - 3], [a + side * 0.7, 7.6], [side * 1.8, 5], [side * 1.8, 0.8]].map(([u, v]) => siteOf(q, u!, v!));
    const at = siteOf(q, a, b - DOOR);
    if (this.people.comeOut(...at, way, true)) this.hooks.odd('guest', ...at, ++this.out);
    if (this.tries >= GUESTS) this.close(q);
  }

  private close(q: Odd): void {
    this.phase = 'done';
    if (this.out >= MANY) this.hooks.odd('crowd', ...siteOf(q, ...TINY), 0);
  }
}
