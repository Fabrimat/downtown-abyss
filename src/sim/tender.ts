import { defaults, type Source } from './difficulty';
/**
 * The Department on the water. To a harbour office a hole in the sea is a drain, and a drain needs a plug.
 * The tender stops at some distance and swings one around itself on its chain. The arc it will take is drawn
 * on the water first.
 *
 * The chain has one length. So there are two ways out of the arc: away from the boat, or towards it, where the
 * plug passes behind you. And whoever breathes in at the moment the plug arrives has the plug, and with it the
 * chain, and with that the boat.
 *
 * How the boat itself finds its way is in boats.ts.
 */
import { clamp, smoothstep } from '../core/math';
import type { Rng } from '../core/rng';
import type { Target } from './airlift';
import type { Boat, Boats, WaterEnv } from './boats';
import type { Obj, World } from './world';

export type PlugEvent = 'come' | 'aim' | 'swing' | 'hit' | 'miss' | 'caught' | 'sunk';

export interface TenderHooks {
  plug(e: PlugEvent, x: number, z: number): void;
  /** The boat arrives at the hole, on its own chain. */
  sink(o: Obj): void;
}

/** Seconds of warning, of the swing, until the plug is back, and until the boat is in the hole. */
export const AIM_TIME = 1.9;
const SWING = 1.7;
const REEL = 1.6;
const PULL = 1.5;
/** Half the angle of the arc, in radians. */
export const SWEEP = 1.15;
const FROM = 2;
const UNTIL = 1.2;
const NOTICE = 5;
const REST = 40;

export class Tender {
  settings: Source = defaults;
  boat: Boat | null = null;
  leaving = false;
  readonly plug = {
    phase: 'idle' as 'idle' | 'aim' | 'swing' | 'reel' | 'pull',
    x: 0,
    z: 0,
    /** Radius of the plug, and length of the chain. */
    r: 1,
    chain: 10,
    /** Direction from the boat to the middle of the arc, and which way round it goes: 1 or -1. */
    mid: 0,
    side: 1,
    t: 0,
    notice: AIM_TIME,
  };
  private afloat = 0;
  private rest = 6;
  private reload = 0;
  private struck = false;
  /** Asked before the plug is aimed: seconds that the hole still has to be left alone. */
  held: () => number = () => 0;

  constructor(
    private readonly world: World,
    private readonly boats: Boats,
    private readonly rng: Rng,
    private readonly hooks: TenderHooks,
  ) {}

  /** Angle of the plug as seen from the boat, at a point of the swing from 0 to 1. */
  angle(p: number): number {
    return this.plug.mid + this.plug.side * SWEEP * (2 * p - 1);
  }

  /** `busy` while a lid is on its way: one warning at a time is enough. */
  update(dt: number, h: Target, attention: number, quiet: boolean, busy: boolean, gulping: boolean, env: WaterEnv): void {
    const wet = this.world.land.ground(h.x, h.z) < this.world.land.tide(h.x, h.z) - 0.4 && !this.world.frozen(h.x, h.z);
    this.afloat = clamp(this.afloat + (wet ? dt : -2 * dt), 0, NOTICE + 4);
    this.rest = Math.max(0, this.rest - dt * this.settings.tuning.pace);
    const { boat } = this;
    if (!boat) {
      if (!quiet && attention >= FROM && this.afloat > NOTICE && this.rest <= 0 && h.r >= 1.3) {
        this.boat = this.boats.send(env, clamp(0.85 + h.r * 0.05, 0.9, 1.7));
        if (!this.boat) return;
        this.leaving = false;
        this.reload = 2;
        this.plug.phase = 'idle';
        this.hooks.plug('come', this.boat.obj.x, this.boat.obj.z);
      }
      return;
    }
    if (!boat.active || boat.kind.key !== 'tender') return this.release(false);
    if (quiet || attention < UNTIL || this.afloat <= 0) this.leaving = true;
    boat.hunting = !this.leaving;
    boat.stand = this.reach(h);
    this.swing(dt, h, busy, gulping, boat);
  }

  /** It is gone, one way or another. */
  release(eaten: boolean): void {
    this.boat = null;
    this.plug.phase = 'idle';
    this.rest = eaten ? REST * 1.5 : REST;
  }

  /** Where the boat likes to stand: as far from the middle of the hole as this. */
  private reach(h: Target): number {
    return h.r * 1.9 + 4.5 + (this.boat?.r ?? 5);
  }

  private at(boat: Boat, a: number): void {
    const { plug } = this;
    plug.x = boat.obj.x + Math.sin(a) * plug.chain;
    plug.z = boat.obj.z + Math.cos(a) * plug.chain;
  }

  private swing(dt: number, h: Target, wait: boolean, gulping: boolean, boat: Boat): void {
    const { plug } = this;
    const o = boat.obj;
    plug.t -= dt;
    if (plug.phase === 'idle') {
      this.reload -= dt * this.settings.tuning.pace;
      const tx = h.x + h.vx * 0.8;
      const tz = h.z + h.vz * 0.8;
      const d = Math.hypot(tx - o.x, tz - o.z);
      const want = this.reach(h);
      if (this.leaving || wait || this.reload > 0 || !this.world.shown(o.x, o.z) || d > want * 1.35 + 3 || d < h.r + boat.r + 1) return;
      if (this.held() > AIM_TIME * this.settings.tuning.warning) return;
      // The arc is only true from a boat that stands still.
      boat.rest = Math.max(boat.rest, 0.3);
      if (boat.v > 0.15) return;
      plug.mid = Math.atan2(tx - o.x, tz - o.z);
      plug.chain = d;
      plug.r = h.r * 0.85;
      plug.side = this.rng.chance(0.5) ? 1 : -1;
      // The whole arc has to be on the water.
      for (let k = 0; k <= 8; k++) {
        this.at(boat, this.angle(k / 8));
        if (this.world.land.ground(plug.x, plug.z) < this.world.land.tide(plug.x, plug.z) && !this.world.land.deck(plug.x, plug.z)) continue;
        this.reload = 0.6;
        return;
      }
      plug.phase = 'aim';
      plug.t = plug.notice = AIM_TIME * this.settings.tuning.warning;
      this.at(boat, this.angle(0));
      this.hooks.plug('aim', tx, tz);
      return;
    }
    // While the plug is out, the boat stays where it is.
    boat.rest = Math.max(boat.rest, 0.3);
    if (plug.phase === 'aim') {
      this.at(boat, this.angle(0));
      if (plug.t > 0) return;
      plug.phase = 'swing';
      plug.t = SWING;
      this.struck = false;
      this.hooks.plug('swing', plug.x, plug.z);
    } else if (plug.phase === 'swing') {
      const p = 1 - Math.max(0, plug.t) / SWING;
      this.at(boat, this.angle(p * p * (2 - p)));
      const d = Math.hypot(plug.x - h.x, plug.z - h.z);
      if (gulping && d < h.r + plug.r * 0.7) {
        plug.phase = 'pull';
        plug.t = PULL;
        this.hooks.plug('caught', plug.x, plug.z);
        return;
      }
      if (!this.struck && d < h.r * 0.8) {
        this.struck = true;
        this.hooks.plug('hit', plug.x, plug.z);
        this.back();
        return;
      }
      if (plug.t > 0) return;
      this.hooks.plug('miss', plug.x, plug.z);
      this.back();
    } else if (plug.phase === 'reel') {
      const a = Math.atan2(plug.x - o.x, plug.z - o.z);
      const d = plug.chain * smoothstep(0, 1, plug.t / REEL);
      plug.x = o.x + Math.sin(a) * Math.max(0.5, d);
      plug.z = o.z + Math.cos(a) * Math.max(0.5, d);
      if (plug.t <= 0) plug.phase = 'idle';
    } else {
      // The plug is down there, and the chain follows. So does the boat.
      plug.x = h.x;
      plug.z = h.z;
      const k = clamp(dt / Math.max(dt, plug.t), 0, 1);
      o.x += (h.x - o.x) * k;
      o.z += (h.z - o.z) * k;
      boat.yaw = Math.atan2(o.x - h.x, o.z - h.z) || boat.yaw;
      o.setYaw(boat.yaw);
      this.world.stage.moved(o);
      if (plug.t > 0) return;
      this.boats.release(boat);
      this.release(true);
      this.hooks.sink(o);
      this.hooks.plug('sunk', h.x, h.z);
    }
  }

  /** The hole has been stunned by somebody else: the plug is hauled in. */
  callOff(): void {
    if (this.plug.phase === 'aim' || this.plug.phase === 'swing') this.back();
  }

  private back(): void {
    this.plug.phase = 'reel';
    this.plug.t = REEL;
    this.reload = 4.5;
  }
}
