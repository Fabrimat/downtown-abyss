/**
 * What people do in open water. Nobody walks on it: they wade where it is shallow and swim where it is deep,
 * away from the hole as long as that is close, and then to the nearest place where they can climb out.
 * Nobody drowns. When and why somebody goes into the water is decided in people.ts.
 */
import { damp, smoothstep, turnTo } from '../core/math';
import { hash01 } from '../core/rng';
import { BIRDS, FLAT } from './archetypes';
import { Box, cover, sunk } from './boxes';
import { AID, Act, CLIMB, DEEP } from './folk';
import { shoals } from './founder';
import type { Walker } from './people';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/** Water deeper than this has no ground for the feet. */
const AFLOAT = 1;
/** Metres per second at leisure and in a hurry, and how much a large hole adds. Running is at least twice as fast. */
const PACE = [0.95, 1.5, 0.08, 2.4] as const;
const WADE = [0.8, 1.7] as const;
/** Seconds of a jump into the water, and how high it goes. */
const LEAP = 0.5;
const ARC = 0.35;
/** From this height on somebody has to pull themselves up. */
const LEDGE = 0.4;
/** Half as wide as a person, with a little room. */
const BODY = 0.3;
/** Seconds between two looks for the shore, in a hurry and at leisure, and as far as they look. */
const LOOK = [0.7, 5] as const;
const FAR = 170;
/** Seconds between two small waves, and how wide they are. */
const WAVES = 1.15;
const RIPPLE = 0.24;
const PLUNGE = 0.8;

interface Hole {
  x: number;
  z: number;
  r: number;
}

export class Swimming {
  /** Somebody makes waves 2 r wide. */
  onSplash: (x: number, z: number, r: number) => void = () => undefined;
  /** Boats that are on their way. */
  hulls: readonly { readonly active: boolean; readonly obj: Obj }[] = [];
  /** The car ferries, which are only there while somebody can see them. */
  ships: readonly { readonly obj: Obj | null }[] = [];
  /** What the hole has left of large ships. */
  wrecks: readonly { readonly parts: readonly Obj[] }[] = [];
  private readonly box = new Box();

  constructor(
    private readonly world: World,
    /** Is there open water at this place? */
    private readonly wet: (x: number, z: number) => boolean,
  ) {}

  /** Jumps into the water, as far as possible along (dx, dz), or only `ahead`. False when there is none within reach. */
  leap(w: Walker, dx: number, dz: number, ahead = false): boolean {
    const { x, z } = w.obj;
    const a = Math.atan2(dx, dz);
    for (let k = 0; k < (ahead ? 5 : 13); k++) {
      const b = a + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.35;
      const [s, c] = [Math.sin(b), Math.cos(b)];
      for (const d of [0.7, 1.3, 2, 2.7]) {
        const [tx, tz] = [x + s * d, z + c * d];
        if (!this.wet(tx, tz) || !this.wet(tx + s * 0.5, tz + c * 0.5) || this.hull(w.obj, tx, tz)) continue;
        w.mode = 'leap';
        w.timer = 0;
        w.fx = x;
        w.fz = z;
        w.tx = tx;
        w.tz = tz;
        w.yaw = b;
        w.obj.act = Act.Flee;
        w.obj.setYaw(b);
        return true;
      }
    }
    return false;
  }

  /** Is in the water from now on, and goes under with some speed. */
  enter(w: Walker, fall = 1): void {
    const o = w.obj;
    w.mode = 'swim';
    w.over = null;
    w.dash = false;
    w.friend = null;
    w.under = null;
    w.deck = null;
    w.base = 0;
    w.via.length = 0;
    w.timer = w.looking = w.bent = 0;
    w.bend = hash01(o.look, 57) < 0.5 ? -1 : 1;
    w.dip = -fall;
    w.v = Math.min(w.v, 1);
    // Whatever has wheels is lost, and nobody swims with something in the hands. Dogs swim along.
    if (o.aid !== AID.dog) o.aid = AID.none;
    o.held = 0;
    o.y = Math.max(0, o.y);
    o.act = Act.Swim;
    o.setYaw(w.yaw);
    if (this.world.land.tide(o.x, o.z) - this.world.land.ground(o.x, o.z) > 0.3) this.onSplash(o.x, o.z, PLUNGE);
    this.world.stage.moved(o);
  }

  /** One step in the water, on the way in or on the way out. True when somebody stands on land again. */
  step(w: Walker, dt: number, hole: Hole, danger: boolean): boolean {
    if (w.mode === 'leap') this.jump(w, dt);
    else if (w.mode === 'climb') return this.climb(w, dt);
    else this.swim(w, dt, hole, danger);
    return false;
  }

  private jump(w: Walker, dt: number): void {
    const o = w.obj;
    const { land } = this.world;
    const t = Math.min(1, (w.timer += dt / LEAP));
    const from = land.surface(w.fx, w.fz);
    o.x = w.fx + (w.tx - w.fx) * t;
    o.z = w.fz + (w.tz - w.fz) * t;
    // The ground ends on the way. What counts is the height above the sea.
    o.y = Math.max(0, from + (land.tide(w.tx, w.tz) - from) * t * t + ARC * 4 * t * (1 - t) - land.surface(o.x, o.z));
    this.world.stage.moved(o);
    if (t === 1) this.enter(w, 2.5);
  }

  private swim(w: Walker, dt: number, hole: Hole, danger: boolean): void {
    const o = w.obj;
    const { world } = this;
    if ((w.timer -= dt) <= 0) {
      this.choose(w, hole, danger);
      w.timer = LOOK[danger ? 0 : 1];
    }
    const depth = world.land.tide(o.x, o.z) - world.land.ground(o.x, o.z);
    const swims = depth > AFLOAT;
    const pace = !swims ? WADE[danger ? 1 : 0] : danger ? Math.min(PACE[3], PACE[1] + hole.r * PACE[2]) : PACE[0];
    w.v += (pace - w.v) * damp(3, dt);
    if ((w.bent -= dt) <= 0) w.face = Math.atan2(w.tx - o.x, w.tz - o.z);
    w.yaw += turnTo(w.yaw, w.face) * damp(4, dt);
    const [s, c] = [Math.sin(w.yaw), Math.cos(w.yaw)];
    const [x, z] = [o.x + s * w.v * dt, o.z + c * w.v * dt];
    if (!this.wet(x, z)) {
      if (this.out(w)) return;
      this.round(w);
    } else if (this.hull(o, x + s * 0.4, z + c * 0.4)) this.round(w);
    else {
      o.x = x;
      o.z = z;
    }
    // Up and down like a cork, and never into the ground.
    const rest = -Math.min(depth, DEEP);
    w.dip += (o.y > 0 ? -9.8 : (rest - o.y) * 14 - w.dip * 4.5) * dt;
    o.y = Math.max(-depth, -DEEP - 0.35, o.y + w.dip * dt);
    if (o.y === -depth) w.dip = 0;
    w.phase += dt * 4;
    if ((w.looking -= dt) < 0 && w.v > 0.3) {
      w.looking = WAVES;
      this.onSplash(o.x + s * 0.4, o.z + c * 0.4, RIPPLE);
    }
    o.act = swims ? Act.Swim : danger ? Act.Flee : Act.Free;
    o.setYaw(w.yaw);
    world.stage.moved(o);
  }

  /** Something is in the way, or there is no room to stand on the shore. Along it for a while. */
  private round(w: Walker): void {
    w.v *= 0.8;
    // Still turning into the new way.
    if (w.bent > 1) return;
    const o = w.obj;
    w.bent = 1.8;
    for (let k = 1; k <= 10; k++) {
      const b = w.yaw + w.bend * k * 0.32;
      const [x, z] = [o.x + Math.sin(b) * 1.1, o.z + Math.cos(b) * 1.1];
      if (!this.wet(x, z) || this.hull(o, x, z)) continue;
      w.face = b;
      return;
    }
    w.face = w.yaw + Math.PI;
    w.bend = -w.bend;
  }

  /** Is a boat, a jetty or something that floats in the way there? Whoever is inside of it already may get out. */
  private hull(o: Obj, x: number, z: number): boolean {
    const { world } = this;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const chunk = world.chunkAt(x + i * CH, z + j * CH);
        if (!chunk) continue;
        for (const n of chunk.data.floats) {
          const q = chunk.objs[n];
          if (q && q.state === State.Still && !FLAT.has(q.arch.key) && !BIRDS.has(q.arch.key) && this.into(q, o, x, z)) return true;
        }
      }
    }
    for (const b of this.hulls) if (b.active && this.into(b.obj, o, x, z)) return true;
    for (const s of this.ships) if (s.obj && this.into(s.obj, o, x, z)) return true;
    for (const w of this.wrecks) for (const q of w.parts) if (shoals(q) && this.into(q, o, x, z)) return true;
    return false;
  }

  private into(q: Obj, o: Obj, x: number, z: number): boolean {
    const far = q.reach + 1;
    if (Math.abs(q.x - x) > far || Math.abs(q.z - z) > far) return false;
    const next = sunk(cover(q, this.box), x, z, BODY);
    if (next <= 0) return false;
    const now = sunk(this.box, o.x, o.z, BODY);
    return now < BODY && next >= now;
  }

  /** At the edge of the water: climbs out where there is room to stand. */
  private out(w: Walker): boolean {
    const o = w.obj;
    const { land, solids } = this.world;
    for (const off of [0, 0.5, -0.5, 1, -1]) {
      const [s, c] = [Math.sin(w.yaw + off), Math.cos(w.yaw + off)];
      for (const d of [0.45, 0.8, 1.2]) {
        const [x, z] = [o.x + s * d, o.z + c * d];
        if (this.wet(x, z) || solids.hit(x, z, BODY)) continue;
        w.mode = 'climb';
        w.timer = 0;
        w.fx = o.x;
        w.fz = o.z;
        w.tx = x;
        w.tz = z;
        w.yaw += off;
        // The height it starts from.
        w.dip = o.y;
        const high = land.surface(x, z) - land.tide(o.x, o.z) > LEDGE;
        w.v = high ? 0 : 1;
        o.act = high ? Act.Climb : Act.Free;
        return true;
      }
    }
    return false;
  }

  /** Up over the edge, first with the hands and then with the rest. On a beach they simply walk on. */
  private climb(w: Walker, dt: number): boolean {
    const o = w.obj;
    const { land } = this.world;
    const high = o.act === Act.Climb;
    const t = Math.min(1, (w.timer += dt / (high ? CLIMB : 0.6)));
    const on = high ? smoothstep(0.4, 1, t) : t;
    const up = high ? smoothstep(0.05, 0.7, t) : t;
    o.x = w.fx + (w.tx - w.fx) * on;
    o.z = w.fz + (w.tz - w.fz) * on;
    const from = land.tide(w.fx, w.fz) + w.dip;
    o.y = from + (land.surface(w.tx, w.tz) - from) * up - land.surface(o.x, o.z);
    if (t === 1) o.y = 0;
    o.setYaw(w.yaw);
    this.world.stage.moved(o);
    return t === 1;
  }

  /**
   * Where to swim: to the nearest place on land that has room, best not on a road. While the hole is close
   * neither towards it nor to a place beside it. With no land in sight straight on, or away from the hole.
   */
  private choose(w: Walker, hole: Hole, danger: boolean): void {
    const { x, z } = w.obj;
    const { world } = this;
    const [hx, hz] = [hole.x - x, hole.z - z];
    const gap = Math.max(0.01, Math.hypot(hx, hz));
    let best = Infinity;
    for (let d = 1; d < FAR && d < best; d *= 1.28) {
      for (let k = 0; k < 24; k++) {
        const a = w.yaw + k * 0.2618;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        const [px, pz] = [x + s * d, z + c * d];
        if (!world.chunkAt(px, pz) || this.wet(px, pz)) continue;
        let cost = d + (world.cutter.onRoad(px, pz, 0.6) ? 14 : 0) + (world.solids.hit(px, pz, BODY) ? 5 : 0);
        if (danger) cost += 14 * Math.max(0, (hx * s + hz * c) / gap) + 3 * Math.max(0, hole.r + 5 - Math.hypot(px - hole.x, pz - hole.z));
        if (cost >= best) continue;
        best = cost;
        w.tx = px;
        w.tz = pz;
      }
    }
    // Far better into the open than past the hole.
    if (best < (danger ? 30 + hole.r : Infinity)) return;
    const a = danger ? Math.atan2(-hx, -hz) : w.yaw;
    w.tx = x + Math.sin(a) * 60;
    w.tz = z + Math.cos(a) * 60;
  }
}
