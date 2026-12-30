/**
 * The Department in the air. A helicopter carries a lid on a cable and tries to drop it on
 * the hole. The cable works both ways: whoever swallows the lid while it is still attached
 * can drag the helicopter down with it.
 *
 * At attention 5 the same machinery becomes Operation Cork: a heavy carrier with a plug that
 * is wider than the hole. It has to be bitten to pieces, or outlasted. In a mode where it can plug
 * the hole for good, every cork that hits is one step closer to the end of the run.
 */
import { TAU, clamp, damp, lerp, smoothstep } from '../core/math';
import type { Rng } from '../core/rng';
import { ARCH } from './archetypes';
import { DEPARTMENT } from './department';
import { speedFor } from './rules';
import { State, type Obj, type World } from './world';

export interface Target {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
}

export interface Lid {
  /**
   * idle: hanging under the helicopter. aim: the marker is on the ground. fall: on its way.
   * rest: on the ground with the cable still on. tug: swallowed, the cable is taut.
   * crash: the helicopter has lost.
   */
  phase: 'idle' | 'aim' | 'fall' | 'rest' | 'tug' | 'crash';
  /** Where it will land, or has landed. */
  x: number;
  z: number;
  r: number;
  /** Seconds left in this phase. */
  t: number;
  /** The cork instead of a lid. */
  big: boolean;
  /** Where the load hangs right now. */
  hx: number;
  hy: number;
  hz: number;
  /** 0 to 1: how far it has been winched up again, or a new one let down. */
  ready: number;
  /** A new one from inside, because the last one was lost. */
  fresh: boolean;
}

export type Landing = 'hit' | 'miss' | 'caught';

export interface AirHooks {
  lidAim(lid: Lid): void;
  lidLanded(lid: Lid, how: Landing): void;
  /** The hole has the cable. */
  hooked(big: boolean): void;
  /** The cable broke before the helicopter did. */
  snapped(big: boolean): void;
  /** It is coming down into the hole. */
  downed(big: boolean): void;
  /** A piece is gone from the cork. */
  corkBite(left: number): void;
  siege(event: SiegeEvent): void;
}

export type SiegeEvent = 'warn' | 'start' | 'won' | 'held' | 'lost';

/** What the player should do about the operation right now. */
export type Todo = 'move' | 'dodge' | 'bite' | 'pull';

export const LID_AIM = 1.9;
export const LID_FALL = 0.45;
/** Seconds a missed lid stays on the cable. */
export const LID_REST = 2.8;
/** Seconds the cable holds. */
export const CABLE = 6.5;
export const CABLE_BIG = 9;
const CRASH = 1.1;
/** Share of the winching that brings the empty cable in. */
export const REEL = 0.4;
/** Seconds before the Department finds another helicopter. */
export const REPLACEMENT = 50;

/** Operation Cork: seconds of warning, seconds the budget lasts, and the quiet afterwards. */
export const WARNING = 6;
export const BUDGET = 75;
/** More bites for the cork of an operation that gets reinforcements. */
export const REINFORCED = 2;
export const TRUCE_WON = 80;
export const TRUCE_HELD = 35;
/** Corks that plug the hole for good, in the first operation of a run, the second and so on. The last one stays. */
export const LIMITS = [5, 4, 3] as const;
/** Such a cork comes down where the hole is heading. Seconds to turn away from it, for the same operations. */
const SETTLED = [1.75, 1.5, 1.3] as const;
/** From here on the attention counts as 5. */
export const FULL_ATTENTION = 4.9;
/** Seconds without a helicopter after a run has been taken up again. */
const WELCOME = 8;

/** Without the heliport, and without the foundry: seconds until another helicopter, seconds of budget, and bites. */
export const LATE_REPLACEMENT = 110;
export const SCARCE_BUDGET = 40;
export const SCARCE_NEED = 2;

/** Size of the helicopter as drawn: it grows with the hole, so that it stays a worthy opponent. */
export const craftScale = (r: number, big: boolean): number => (0.45 + r * 0.11) * (big ? 1.2 : 1);
/** Half its length, rotors and swinging load included. */
export const craftReach = (r: number, big: boolean): number => craftScale(r, big) * 9 + (big ? r : 0);

export class Airlift {
  readonly heli = { active: false, big: false, x: 0, z: 0, y: 60, yaw: 0, cooldown: 6 };
  readonly lid: Lid = { phase: 'idle', x: 0, z: 0, r: 1, t: 0, big: false, hx: 0, hy: 40, hz: 0, ready: 1, fresh: false };
  readonly siege = { phase: 'none' as 'none' | 'warn' | 'on', t: 0, bites: 0, need: 3, wave: 0, hits: 0, limit: 0 };
  /** Can the operation plug the hole for good? Then `siege.limit` is the number of hits that does it, otherwise it is 0. */
  plugging = false;
  /** 0 to 1: how far the helicopter has been dragged down. */
  strain = 0;
  /** Seconds in which the Department leaves the hole alone. */
  truce = 0;
  /** How fast one load follows the other: less than 1 when the Department has to divide itself. */
  pace = 1;
  /** Seconds until another helicopter is available. */
  grounded = 0;
  private obj: Obj | null = null;
  private bearing = 0;
  private gulping = false;
  /** Attention has been at 5, and the operation starts as soon as the lid is out of the way. */
  private pending = false;
  /** `call` has been heard already, for this operation. */
  private called = false;
  /** Seconds that they still lose because somebody is in their way. */
  private held = 0;
  /** Hits of an operation that was on when the run was put away. */
  private carried = 0;
  private readonly from = { x: 0, y: 0, z: 0 };
  /** Something the pilot takes for the hole. */
  bait: Target | null = null;
  /** One of the large events is on. The big operation begins after it, whatever the attention does until then. */
  wait = false;
  /** The heliport is gone: they come later, and another one takes longer. */
  late = false;
  /** The foundry is gone: what is left are a few corks that do not take much, and a small budget. */
  scarce = false;
  /** There is no Department any more. What hangs on the cable is still pulled, but nothing new begins. */
  dissolved = false;
  /** The lid was last aimed at that, and not at the hole. It stays so until the next aim. */
  fooled = false;
  /** The helicopter is on its way home, or comes down, and does not look for the hole any more. */
  away = false;
  /** Asked when a lid is about to hit: does it, does it bounce off, or does it stay on the hook? */
  shield: () => 'none' | 'bounce' | 'hook' = () => 'none';

  constructor(
    private readonly world: World,
    private readonly rng: Rng,
    private readonly hooks: AirHooks,
  ) {}

  /** How far the Department has got, for a run that is put away. An operation that was on begins again, but its hits stay. */
  freeze(): { truce: number; wave: number; siege: boolean; hits: number } {
    const { siege } = this;
    const on = siege.phase !== 'none';
    return { truce: this.truce, wave: siege.wave - (on ? 1 : 0), siege: this.final, hits: on ? siege.hits : this.carried };
  }

  /** The other way round. Whoever comes back gets a moment to look around first. */
  thaw(s: { truce: number; wave: number; siege: boolean; hits: number }): void {
    this.truce = s.truce;
    this.siege.wave = s.wave;
    this.pending = s.siege;
    this.carried = s.hits;
    // One that comes back has had its reinforcements.
    this.called = s.siege;
    this.grounded = WELCOME;
  }

  /** The hole has closed. The helicopter flies home, and there is some peace for whoever opens again. */
  quit(): void {
    const { lid, siege } = this;
    siege.phase = 'none';
    this.pending = false;
    this.carried = this.strain = this.held = 0;
    this.truce = Math.max(this.truce, TRUCE_HELD);
    this.obj = null;
    if (lid.phase !== 'idle') this.rewind(REPLACEMENT, false);
  }

  /**
   * The big operation comes at once, whatever the file says: it is about somebody else as well.
   * One that is on already gets reinforcements, once: all of its time again, and a larger cork.
   */
  call(): void {
    const { siege } = this;
    if (this.called || this.truce > 0) return;
    this.called = true;
    if (siege.phase === 'none') this.pending = true;
    else {
      siege.need += REINFORCED;
      if (siege.phase === 'on') siege.t = this.scarce ? SCARCE_BUDGET : BUDGET;
    }
  }

  /** Somebody else gets in their way: the next cork takes longer. */
  hinder(seconds: number): void {
    const { siege } = this;
    if (siege.phase === 'warn') siege.t += seconds;
    else if (siege.phase === 'on') this.held += seconds;
  }

  /** They have nothing left to go on with. What is on its way already still comes down. */
  abandon(): void {
    const { siege } = this;
    // Nobody can call them back.
    this.called = true;
    if (siege.phase === 'on') siege.t = 0;
    else if (siege.phase === 'warn') {
      siege.phase = 'none';
      this.truce = TRUCE_HELD;
      this.hooks.siege('held');
    }
  }

  /** The foundry is gone, perhaps in the middle of an operation. What has been bitten off counts, and one more bite is always needed. */
  ration(): void {
    this.scarce = true;
    const { siege } = this;
    if (siege.phase === 'none') return;
    siege.need = Math.max(siege.bites + (siege.bites < siege.need ? 1 : 0), Math.min(siege.need, SCARCE_NEED));
    if (siege.phase === 'on') siege.t = Math.min(siege.t, SCARCE_BUDGET);
  }

  /** The lid went down while it was still on the cable. */
  eaten(o: Obj): void {
    if (o !== this.obj || this.lid.phase !== 'rest') return;
    this.obj = null;
    this.hook();
  }

  update(dt: number, h: Target, attention: number, gulping: boolean): void {
    const gulped = gulping && !this.gulping;
    this.gulping = gulping;
    this.truce = Math.max(0, this.truce - dt);
    this.campaign(dt, attention);
    const { heli, lid, siege } = this;
    // Once in the air it stays a little longer than it took to call it.
    const small = siege.phase === 'none' && this.truce <= 0 && attention >= (heli.active ? 2.6 : 3) + (this.late ? 1 : 0);
    const wanted = siege.phase === 'on' || small;
    if (!heli.active) {
      this.grounded = Math.max(0, this.grounded - dt);
      if (!wanted || this.grounded > 0) return;
      this.arrive(h, siege.phase === 'on');
    }
    const leaving = lid.phase === 'idle' && (!wanted || heli.big !== (siege.phase === 'on'));
    this.away = leaving || lid.phase === 'crash';
    if (lid.phase === 'tug') this.tug(dt, h, gulped);
    else if (lid.phase === 'crash') this.crash(dt, h);
    else {
      this.hover(dt, h, leaving);
      if (leaving && Math.hypot(heli.x - h.x, heli.z - h.z) > 120 + h.r * 9 && this.world.hidden(heli.x, heli.z, craftReach(h.r, heli.big), heli.y + 4 * craftScale(h.r, heli.big))) {
        heli.active = false;
        return;
      }
      this.work(dt, h, leaving, gulping);
    }
  }

  private campaign(dt: number, attention: number): void {
    const { siege, lid } = this;
    if (this.dissolved) {
      this.pending = false;
      // Not while something is in the air: that comes down first.
      if (siege.phase === 'warn' || lid.phase === 'idle') siege.phase = 'none';
      return;
    }
    if (siege.phase === 'none') {
      if (this.truce > 0) {
        this.called = false;
        return;
      }
      this.pending ||= attention >= FULL_ATTENTION;
      if (!this.pending || this.wait || lid.phase !== 'idle') return;
      this.pending = false;
      siege.phase = 'warn';
      siege.t = WARNING;
      siege.bites = 0;
      siege.need = Math.min(this.scarce ? SCARCE_NEED : 5, 3 + siege.wave);
      siege.limit = this.plugging ? LIMITS[Math.min(siege.wave, LIMITS.length - 1)]! : 0;
      siege.hits = Math.min(this.carried, Math.max(0, siege.limit - 1));
      this.carried = 0;
      siege.wave++;
      this.held = 0;
      this.hooks.siege('warn');
    } else if (siege.phase === 'warn') {
      siege.t -= dt;
      if (siege.t > 0) return;
      siege.phase = 'on';
      siege.t = this.scarce ? SCARCE_BUDGET : BUDGET;
      this.grounded = 0;
      this.hooks.siege('start');
    } else {
      if (lid.phase !== 'tug' && lid.phase !== 'crash') siege.t -= dt;
      if (siege.t > 0 || lid.phase !== 'idle') return;
      siege.phase = 'none';
      this.truce = TRUCE_HELD;
      this.hooks.siege('held');
    }
  }

  private arrive(h: Target, big: boolean): void {
    const { heli, lid } = this;
    heli.active = true;
    heli.big = lid.big = big;
    heli.y = this.height(h);
    let far = 60 + h.r * 6;
    do {
      heli.x = h.x + far;
      heli.z = h.z - far;
      far += 20;
    } while (far < 600 && !this.world.hidden(heli.x, heli.z, craftReach(h.r, big), heli.y + 4 * craftScale(h.r, big)));
    heli.cooldown = big ? 3.5 : 6;
    lid.phase = 'idle';
    lid.ready = 1;
    lid.fresh = false;
    lid.r = this.size(h);
    this.hang();
  }

  private height(h: Target): number {
    return (10 + h.r * 1.9) * (this.heli.big ? 0.92 : 1);
  }

  private size(h: Target): number {
    return h.r * (this.heli.big ? 1.25 : 0.85);
  }

  /** Height of the load, which gets shorter with every bite. */
  get tall(): number {
    const { lid, siege } = this;
    return lid.big ? lid.r * (1.15 - (0.75 * siege.bites) / siege.need) : 1 + lid.r * 0.3;
  }

  /** The lid in the street that is still on the cable. Only a hole that comes for it, or gulps, gets it. */
  get tethered(): Obj | null {
    return this.lid.phase === 'rest' ? this.obj : null;
  }

  /** The best thing to do while the operation is on. */
  get todo(): Todo {
    // The last lid from before may still lie around.
    const phase = this.lid.big ? this.lid.phase : 'idle';
    return phase === 'aim' || phase === 'fall' ? 'dodge' : phase === 'rest' ? 'bite' : phase === 'tug' ? 'pull' : 'move';
  }

  /** Is the Department going all in, or about to? */
  get final(): boolean {
    return this.pending || this.siege.phase !== 'none';
  }

  /** The load hangs below the helicopter, or is on its way there. */
  private hang(): void {
    const { heli, lid, from } = this;
    const t = smoothstep(0, 1, lid.ready);
    // Clear of the wheels, however tall it is.
    const low = lid.big ? heli.y - 1.8 * craftScale(lid.r / 1.25, true) - this.tall - 1 : heli.y * 0.6;
    if (lid.fresh) {
      // First the empty cable comes in, then a new load goes out.
      const up = smoothstep(0, REEL, lid.ready);
      lid.hx = lerp(from.x, heli.x, up);
      lid.hy = lid.ready < REEL ? lerp(from.y, heli.y * 0.9, up) : lerp(heli.y * 0.9, low, smoothstep(REEL, 1, lid.ready));
      lid.hz = lerp(from.z, heli.z, up);
      return;
    }
    lid.hx = lerp(from.x, heli.x, t);
    lid.hy = lerp(from.y, low, t);
    lid.hz = lerp(from.z, heli.z, t);
  }

  private hover(dt: number, h: Target, leaving: boolean): void {
    const { heli, lid } = this;
    const busy = lid.phase !== 'idle';
    const goalX = leaving ? heli.x + 90 : busy ? lid.x : h.x + h.r * 1.4;
    const goalZ = leaving ? heli.z - 90 : busy ? lid.z : h.z - h.r * 1.2;
    const k = damp(leaving ? 0.5 : busy ? 2.2 : 1.3, dt);
    const mx = (goalX - heli.x) * k;
    const mz = (goalZ - heli.z) * k;
    heli.x += mx;
    heli.z += mz;
    heli.y += (this.height(h) - heli.y) * damp(2, dt);
    if (mx * mx + mz * mz > 1e-5) heli.yaw = Math.atan2(mx, mz);
  }

  /** Seconds before it lands that the circle of a cork that counts stops following the hole. */
  private get settled(): number {
    return SETTLED[Math.min(this.siege.wave, SETTLED.length) - 1]!;
  }

  /** Moves the circle towards where the hole will be if it goes on like this for `lead` seconds. */
  private aim(h: Target, lead: number, share: number): void {
    const { lid } = this;
    const at = this.bait ?? h;
    this.fooled = this.bait !== null;
    lid.x += (at.x + at.vx * lead - lid.x) * share;
    lid.z += (at.z + at.vz * lead - lid.z) * share;
  }

  private work(dt: number, h: Target, leaving: boolean, gulping: boolean): void {
    const { heli, lid, siege } = this;
    if (lid.phase === 'idle') {
      lid.ready = Math.min(1, lid.ready + dt * 0.7);
      lid.r = this.size(h);
      this.hang();
      // What they lose they lose in full, whatever they were doing when it happened.
      if (this.held > 0 && lid.big && lid.ready >= 1 && !leaving) return void (this.held -= dt);
      heli.cooldown -= dt * this.pace;
      if (heli.cooldown > 0 || leaving || lid.ready < 1) return;
      lid.phase = 'aim';
      lid.t = heli.big ? Math.max(1.5, 2.1 - 0.2 * siege.wave) : LID_AIM;
      this.aim(h, lid.big && siege.limit > 0 ? this.settled : 0.6, 1);
      this.hooks.lidAim(lid);
      return;
    }
    lid.t -= dt;
    if (lid.phase === 'aim') {
      if (lid.big && siege.limit > 0 && lid.t + LID_FALL > this.settled) this.aim(h, this.settled, damp(8, dt));
      this.hang();
      if (lid.t > 0) return;
      lid.phase = 'fall';
      lid.t = LID_FALL;
      this.from.x = lid.hx;
      this.from.y = lid.hy;
      this.from.z = lid.hz;
    } else if (lid.phase === 'fall') {
      const t = 1 - Math.max(0, lid.t / LID_FALL);
      lid.hx = lerp(this.from.x, lid.x, t);
      lid.hy = this.from.y * (1 - t * t);
      lid.hz = lerp(this.from.z, lid.z, t);
      if (lid.t <= 0) this.land(h, gulping);
    } else {
      if (lid.big) {
        // Closer than where it would have hit: nobody gets a bite by standing still.
        if (lid.t < LID_REST - 0.3 && Math.hypot(lid.x - h.x, lid.z - h.z) < h.r) return this.bite(1);
      } else {
        const o = this.obj;
        if (o && o.state !== State.Gone && o.arch === ARCH.lid) {
          lid.hx = o.x;
          lid.hy = o.y;
          lid.hz = o.z;
          // Already tipping in: the cable waits.
          if (o.state === State.Loose && Math.hypot(o.x - h.x, o.z - h.z) < h.r) return;
        } else lid.t = 0;
      }
      if (lid.t > 0) return;
      this.obj = null;
      this.rewind(lid.big ? 2.2 : 9, !lid.big);
    }
  }

  /** Back to hanging. A lid that is lost is replaced from inside, anything else is winched up again. */
  private rewind(wait: number, lost: boolean): void {
    const { lid, from } = this;
    lid.phase = 'idle';
    lid.ready = 0;
    lid.fresh = lost;
    from.x = lid.hx;
    from.y = Math.max(0, lid.hy);
    from.z = lid.hz;
    this.heli.cooldown = wait;
  }

  private land(h: Target, gulping: boolean): void {
    const { lid, siege } = this;
    const d = Math.hypot(lid.x - h.x, lid.z - h.z);
    let hit = d < h.r * (lid.big ? 1.1 : 0.95);
    if (hit && !gulping) {
      const how = this.shield();
      if (how === 'hook' && !lid.big) return this.hook();
      if (how !== 'none') {
        // Off the rim and into the street next to it.
        const a = d > 0.1 ? Math.atan2(lid.z - h.z, lid.x - h.x) : this.rng.range(0, TAU);
        lid.x = lid.hx = h.x + Math.cos(a) * (h.r + lid.r * 1.2);
        lid.z = lid.hz = h.z + Math.sin(a) * (h.r + lid.r * 1.2);
        hit = false;
      }
    }
    if (lid.big) {
      if (hit && gulping) {
        this.hooks.lidLanded(lid, 'caught');
        return this.bite(2);
      }
      // Whoever has outlasted the budget, or the Department, is safe, even from the one that is still on its way.
      if (hit && siege.limit > 0 && siege.t > 0 && !this.dissolved) siege.hits++;
      this.hooks.lidLanded(lid, hit ? 'hit' : 'miss');
      if (hit) {
        if (siege.limit === 0 || siege.hits < siege.limit) return this.rewind(2.6, false);
        // This one stays where it is.
        lid.x = lid.hx = h.x;
        lid.z = lid.hz = h.z;
        lid.hy = 0;
        lid.phase = 'rest';
        lid.t = LID_REST;
        return this.hooks.siege('lost');
      }
      lid.phase = 'rest';
      lid.t = LID_REST;
      lid.hy = 0;
      return;
    }
    if (hit && !gulping) {
      this.hooks.lidLanded(lid, 'hit');
      return this.rewind(9, false);
    }
    // On the street, or right in the mouth of a hole that breathes in at the right moment.
    const s = lid.r;
    const o = this.world.spawn(ARCH.lid, hit ? h.x : lid.x, hit ? h.z : lid.z, this.rng.range(0, 3), s, 1 + s * 0.4, s, DEPARTMENT.lid, State.Still);
    o.need = lid.r * 0.8;
    this.world.abandon(o);
    this.obj = o;
    lid.phase = 'rest';
    lid.t = LID_REST;
    this.hooks.lidLanded(lid, hit ? 'caught' : 'miss');
  }

  private bite(n: number): void {
    const { siege } = this;
    siege.bites = Math.min(siege.need, siege.bites + n);
    this.hooks.corkBite(siege.need - siege.bites);
    if (siege.bites >= siege.need) this.hook();
    else this.rewind(1.8, false);
  }

  /** Catches the cable while the lid still hangs on it. */
  grab(): void {
    if (this.heli.active && !this.lid.big && this.lid.phase === 'aim') this.hook();
  }

  private hook(): void {
    const { lid } = this;
    lid.phase = 'tug';
    lid.t = lid.big ? CABLE_BIG : CABLE;
    this.strain = 0;
    this.bearing = NaN;
    this.hooks.hooked(lid.big);
  }

  /** Direction from the hole to the helicopter, in radians. The other way is the way to pull. */
  get pullFrom(): number {
    return this.bearing;
  }

  private tug(dt: number, h: Target, gulped: boolean): void {
    const { heli, lid } = this;
    if (Number.isNaN(this.bearing)) {
      // Straight above there is no direction to pull in: it picks one and runs for it.
      const dx = heli.x - h.x;
      const dz = heli.z - h.z;
      this.bearing = Math.hypot(dx, dz) > h.r * 0.5 ? Math.atan2(dz, dx) : this.rng.range(0, TAU);
    }
    lid.t -= dt;
    this.bearing += Math.sin(lid.t * 1.3) * 0.25 * dt;
    const c = Math.cos(this.bearing);
    const s = Math.sin(this.bearing);
    const pull = clamp(-(h.vx * c + h.vz * s) / speedFor(h.r), 0, 1);
    const weight = lid.big ? 0.7 : 1;
    this.strain += dt * weight * (pull > 0.15 ? 0.04 + 0.36 * pull : -0.06);
    if (gulped) this.strain += 0.3 * weight;
    this.strain = clamp(this.strain, 0, 1);
    const out = (4 + h.r * 2.2) * lerp(1, 0.55, this.strain);
    const k = damp(5, dt);
    heli.x += (h.x + c * out - heli.x) * k;
    heli.z += (h.z + s * out - heli.z) * k;
    heli.y += (lerp(this.height(h), 3 + h.r * 0.9, this.strain) - heli.y) * k;
    // Nose away from the hole, trying to leave.
    heli.yaw = Math.atan2(c, s) + Math.sin(lid.t * 7) * 0.12;
    // Down it goes, and the cable with it.
    const f = damp(9, dt);
    lid.hx += (h.x - lid.hx) * f;
    lid.hy += (-h.r * 0.5 - lid.hy) * f;
    lid.hz += (h.z - lid.hz) * f;
    if (this.strain >= 1) {
      lid.phase = 'crash';
      lid.t = CRASH;
      this.from.x = heli.x - h.x;
      this.from.y = heli.y;
      this.from.z = heli.z - h.z;
    } else if (lid.t <= 0) {
      this.strain = 0;
      if (lid.big) this.siege.bites = this.siege.need - 1;
      this.rewind(lid.big ? 2.5 : 8, true);
      this.hooks.snapped(lid.big);
    }
  }

  private crash(dt: number, h: Target): void {
    const { heli, lid, siege } = this;
    lid.t -= dt;
    const t = clamp(1 - lid.t / CRASH, 0, 1);
    // A spiral into the hole, wherever that has gone in the meantime.
    const a = t * 4;
    const k = 1 - t * t;
    const { x, y, z } = this.from;
    heli.x = h.x + (x * Math.cos(a) - z * Math.sin(a)) * k;
    heli.z = h.z + (x * Math.sin(a) + z * Math.cos(a)) * k;
    heli.y = lerp(y, 1, t * t);
    heli.yaw += dt * (3 + 9 * t);
    if (lid.t > 0) return;
    const big = heli.big;
    heli.active = false;
    lid.phase = 'idle';
    this.strain = 0;
    this.grounded = this.late ? LATE_REPLACEMENT : REPLACEMENT;
    this.hooks.downed(big);
    if (!big) return;
    siege.phase = 'none';
    this.truce = TRUCE_WON;
    this.hooks.siege('won');
  }
}
