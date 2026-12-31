/**
 * The wires of the trams hang between two masts. When one of these is gone, that end falls to the ground and the
 * other one stays up. Without both, the wire lies there. What it looks like follows from what was taken alone, so it is
 * right again whenever somebody comes back or takes up a run again.
 *
 * A hole below a wire tears it. What is above the hole falls in, and each end swings down from its mast. To the city the
 * wire is gone from then on, so the ends are only there for as long as somebody is near, see `World.leave`.
 */
import { clamp } from '../core/math';
import { ARCH, type Archetype } from './archetypes';
import type { Item } from './plan/fill';
import { Whole } from './slices';
import { CH } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/** Metres from the end of a wire to the middle of the mast that holds it, at most. */
export const HELD = 2.2;
/** Length of the arm of a mast on the pavement. */
export const ARM = 4.2;
/** Metres above the rails, and the longest piece from its middle to a mast at its end. */
export const WIRE = 5.2;
const FAR = 30;
const GRAVITY = 9.8;
/** Squares of the city whose masts are remembered. */
const KNOWN = 200;
/** Metres: nothing shorter than this is torn off, and no shorter end stays behind. */
const SCRAP = 1.2;

/** `turn` is what has to be added to its direction, so that the end that is still up is at the back. */
export interface Sag {
  readonly arch: Archetype;
  readonly turn: number;
}

const UP: Sag = { arch: ARCH.tramwire, turn: 0 };
const FLAT: Sag = { arch: ARCH.wireflat, turn: 0 };
const BACK: Sag = { arch: ARCH.wirehang, turn: 0 };
const FRONT: Sag = { arch: ARCH.wirehang, turn: Math.PI };

/** The end of a torn wire, and the place of the mast that holds it, if any does. */
interface End {
  o: Obj;
  it: Item;
  readonly whole: Whole;
  readonly mast: readonly [number, number] | null;
}

export class Wires {
  /** Those on their way down, for how many seconds, and what becomes of them, also when the other mast goes in the meantime. */
  private readonly falling: { o: Obj; it: Item; s: Sag; t: number; end?: End }[] = [];
  /** Ends that hang from a mast. */
  private ends: End[] = [];
  private readonly known = new Map<string, readonly (readonly [number, Item])[]>();
  /** Another number whenever a mast or a wire has gone. */
  version = 0;

  constructor(
    private readonly world: World,
    /** What was taken from a square of the city, or nothing. */
    private readonly taken: (cx: number, cz: number) => Uint8Array | undefined,
  ) {}

  /** Is there power in it? Not when an end of it is down, nor when somebody has taken it away. */
  live(it: Item): boolean {
    return this.sag(it) === UP && !this.gone(it.x, it.z, 0.01, true);
  }

  /** How it hangs, now that some of the masts may be gone. */
  sag(it: Item): Sag {
    const h = it.hung;
    if (!h) return UP;
    const a = this.held(h[0], h[1]);
    const b = this.held(h[2], h[3]);
    // In a curve it consists of two pieces. Where they meet there is no mast, only the other piece.
    const [back, front] = this.masted(it);
    if (a && b && ((back && front) || !this.alone(it))) return UP;
    if (a && back) return BACK;
    if (b && front) return FRONT;
    return FLAT;
  }

  /** Is there a mast at its back, and at its front, as it was built? */
  private masted(it: Item): readonly [back: boolean, front: boolean] {
    const h = it.hung!;
    const half = (it.sz * it.arch.d) / 2;
    const [sx, sz] = [Math.sin(it.yaw) * half, Math.cos(it.yaw) * half];
    return [Math.hypot(it.x - sx - h[0], it.z - sz - h[1]) < 0.1, Math.hypot(it.x + sx - h[2], it.z + sz - h[3]) < 0.1];
  }

  /** Has the other piece of a curve been taken? */
  private alone(it: Item): boolean {
    for (let cx = Math.floor((it.x - FAR) / CH); cx <= Math.floor((it.x + FAR) / CH); cx++) {
      for (let cz = Math.floor((it.z - FAR) / CH); cz <= Math.floor((it.z + FAR) / CH); cz++) {
        const bits = this.taken(cx, cz);
        if (bits && this.parts(cx, cz).some(([i, q]) => twins(it, q) && bits[i >> 3]! & (1 << (i & 7)))) return true;
      }
    }
    return false;
  }

  /** Does the mast at this end of a wire still stand? */
  private held(x: number, z: number): boolean {
    return !this.gone(x, z, HELD, false);
  }

  /** Has a mast, or a wire, been taken from this place? */
  private gone(x: number, z: number, by: number, wire: boolean): boolean {
    // A mast on the pavement stands further away than the place where it holds the wire.
    const r = wire ? by : by + ARM;
    for (let cx = Math.floor((x - r) / CH); cx <= Math.floor((x + r) / CH); cx++) {
      for (let cz = Math.floor((z - r) / CH); cz <= Math.floor((z + r) / CH); cz++) {
        // Where nothing was taken all of them stand, and there is no need to look.
        const bits = this.taken(cx, cz);
        if (!bits) continue;
        for (const [i, it] of this.parts(cx, cz)) {
          if ((it.hung !== undefined) !== wire || !(bits[i >> 3]! & (1 << (i & 7)))) continue;
          const [mx, mz] = it.holds ?? [it.x, it.z];
          if (Math.hypot(mx - x, mz - z) < by) return true;
        }
      }
    }
    return false;
  }

  /** The masts and the wires of a square with their numbers. What the plan puts there never changes, and cutting a square is slow. */
  private parts(cx: number, cz: number): readonly (readonly [number, Item])[] {
    const key = `${cx} ${cz}`;
    let out = this.known.get(key);
    if (out) return out;
    const { items } = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH)?.data ?? this.world.cutter.cut(cx, cz);
    out = [...items.entries()].filter(([, it]) => it.hung !== undefined || it.holds !== undefined || it.arch === ARCH.trammast);
    if (this.known.size >= KNOWN) this.known.clear();
    this.known.set(key, out);
    return out;
  }

  /** A mast has gone that held wires at this place. Whatever hung on it comes down. */
  lost(x: number, z: number): void {
    this.version++;
    this.around(x, z, (it) => Math.hypot(it.hung![0] - x, it.hung![1] - z) < HELD || Math.hypot(it.hung![2] - x, it.hung![3] - z) < HELD);
    for (let k = this.ends.length - 1; k >= 0; k--) {
      const end = this.ends[k]!;
      if (Math.hypot(end.mast![0] - x, end.mast![1] - z) >= HELD) continue;
      this.ends.splice(k, 1);
      if (this.hangs(end)) this.falling.push({ o: end.o, it: end.it, s: FLAT, t: 0, end: { ...end, mast: null } });
    }
  }

  /** A wire has gone. In a curve the other piece hung on it. */
  parted(it: Item): void {
    this.version++;
    if (this.masted(it).includes(false)) this.around(it.x, it.z, (q) => twins(it, q));
  }

  /** Lets go of those that have lost what held them. */
  private around(x: number, z: number, which: (it: Item) => boolean): void {
    for (let cx = Math.floor((x - FAR) / CH); cx <= Math.floor((x + FAR) / CH); cx++) {
      for (let cz = Math.floor((z - FAR) / CH); cz <= Math.floor((z + FAR) / CH); cz++) {
        const chunk = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!chunk) continue;
        const { items } = chunk.data;
        for (let i = 0; i < items.length; i++) {
          const it = items[i]!;
          const o = chunk.objs[i];
          if (!it.hung || !o || !which(it)) continue;
          // Up on one side only, or on neither: is there anything left that can fall?
          const s = this.sag(it);
          if (o.arch === s.arch) continue;
          if (!this.falling.some((f) => f.o === o)) this.falling.push({ o, it, s, t: 0 });
        }
      }
    }
  }

  /** Is this still the end of a wire that was left there? It may have been eaten, and be something else by now. */
  private hangs({ o, whole }: End): boolean {
    return o.state === State.Still && o.stands && o.whole === whole;
  }

  /**
   * Tears a wire where an opening is below it, and returns the piece above that. Returns null when hardly anything would
   * be left at the ends: then it goes down as a whole.
   */
  tear(o: Obj, x: number, z: number, r: number): Obj | null {
    const it = o.chunk?.data.items[o.index];
    if (!it?.hung || o.arch !== ARCH.tramwire || this.falling.some((f) => f.o === o)) return null;
    const { world } = this;
    const { need } = o;
    const long = it.sz * it.arch.d;
    const [sin, cos] = [Math.sin(it.yaw), Math.cos(it.yaw)];
    const beside = (x - it.x) * cos - (z - it.z) * sin;
    const wide = Math.max(SCRAP / 2, Math.sqrt(Math.max(0, r * r - beside * beside)));
    const at = clamp((x - it.x) * sin + (z - it.z) * cos, (SCRAP - long) / 2, (long - SCRAP) / 2);
    const from = at - wide < SCRAP - long / 2 ? -long / 2 : at - wide;
    const to = at + wide > long / 2 - SCRAP ? long / 2 : at + wide;
    if (to - from >= long) return null;
    const [back, front] = this.masted(it);
    const whole = new Whole();
    const cut = (a: number, b: number): readonly [Obj, Item] => {
      const by = (a + b) / 2;
      const piece: Item = { arch: it.arch, x: it.x + sin * by, z: it.z + cos * by, yaw: it.yaw, sx: it.sx, sy: it.sy, sz: (b - a) / it.arch.d, tint: it.tint };
      return [this.leave(piece, whole, (b - a) / long, need), piece];
    };
    world.destroy(o);
    if (from > -long / 2) this.drop(...cut(-long / 2, from), whole, back ? BACK : FLAT, back ? [it.hung[0], it.hung[1]] : null);
    if (to < long / 2) this.drop(...cut(to, long / 2), whole, front ? FRONT : FLAT, front ? [it.hung[2], it.hung[3]] : null);
    return cut(from, to)[0];
  }

  /**
   * An opening gets to the end of a torn wire. That is drawn into it and gets shorter, until hardly more is left than
   * what hangs on the mast. Returns false when it may be taken.
   */
  draw(o: Obj, x: number, z: number, r: number): boolean {
    // On its way down nothing can get hold of it.
    if (this.falling.some((f) => f.o === o)) return true;
    const end = this.ends.find((e) => e.o === o && this.hangs(e));
    if (!end) return false;
    const { it } = end;
    const long = it.sz * it.arch.d;
    const [sin, cos] = [Math.sin(it.yaw), Math.cos(it.yaw)];
    // It is held at its back.
    const [bx, bz] = [it.x - (sin * long) / 2, it.z - (cos * long) / 2];
    const beside = (x - bx) * cos - (z - bz) * sin;
    if (Math.abs(beside) >= r) return false;
    const left = (x - bx) * sin + (z - bz) * cos - Math.sqrt(r * r - beside * beside);
    if (left >= long) return true;
    if (left < SCRAP * 2) return false;
    end.it = { ...it, x: bx + (sin * left) / 2, z: bz + (cos * left) / 2, sz: left / it.arch.d };
    ({ x: o.x, z: o.z, sz: o.sz } = end.it);
    o.reach = Math.hypot(it.arch.w * o.sx, left) / 2;
    this.world.solids.add(o);
    this.world.stage.moved(o);
    return true;
  }

  private leave(it: Item, whole: Whole, share: number, need: number): Obj {
    return this.world.leave(this.world.spawn(it.arch, it.x, it.z, it.yaw, it.sx, it.sy, it.sz, it.tint, State.Still), whole, share, need);
  }

  private drop(o: Obj, it: Item, whole: Whole, s: Sag, mast: End['mast']): void {
    this.falling.push({ o, it, s, t: 0, end: { o, it, whole, mast } });
  }

  /** How many are on their way down. */
  get busy(): number {
    return this.falling.length;
  }

  update(dt: number): void {
    const { falling, world } = this;
    for (let k = falling.length - 1; k >= 0; k--) {
      const f = falling[k]!;
      const { o, it, s, end } = f;
      // Swallowed on the way, or out of sight.
      const lost = end ? !this.hangs(end) : o.state !== State.Still || o.chunk?.data.items[o.index] !== it;
      f.t += dt;
      const down = (GRAVITY * f.t * f.t) / 2;
      if (lost || down >= WIRE) {
        falling.splice(k, 1);
        if (lost) continue;
        if (end) this.rest(end, s);
        else this.settle(o.chunk!, o.index, it, s);
        continue;
      }
      const half = (it.sz * it.arch.d) / 2;
      if (s.arch === ARCH.wirehang) {
        // Around the end that is still up. The model has the wire at its full height.
        const end = s.turn === 0 ? -half : half;
        const pitch = -Math.sign(end) * Math.asin(Math.min(0.95, down / (half * 2)));
        lean(o, it.yaw, pitch);
        const by = end - WIRE * Math.sin(pitch) - end * Math.cos(pitch);
        o.x = it.x + Math.sin(it.yaw) * by;
        o.z = it.z + Math.cos(it.yaw) * by;
        o.y = WIRE - WIRE * Math.cos(pitch) + end * Math.sin(pitch);
      } else o.y = -down;
      world.stage.moved(o);
    }
  }

  /** The end of a torn wire is down, and hangs from its mast or lies there. */
  private rest({ o, it, whole, mast }: End, s: Sag): void {
    const { share, need } = o;
    const now: Item = { ...it, arch: s.arch, yaw: it.yaw + s.turn };
    this.world.destroy(o);
    const end = { o: this.leave(now, whole, share, need), it: now, whole, mast };
    if (!mast) return;
    this.ends = this.ends.filter((e) => this.hangs(e));
    if (this.held(...mast)) this.ends.push(end);
    // It has gone in the meantime.
    else this.falling.push({ o: end.o, it: now, s: FLAT, t: 0, end: { ...end, mast: null } });
  }

  private settle(chunk: Chunk, i: number, it: Item, s: Sag): void {
    this.world.swap(chunk, i, { ...it, arch: s.arch, yaw: it.yaw + s.turn });
    // The other mast went while it swung down: now the rest of it falls.
    const now = this.sag(it);
    const o = chunk.objs[i];
    if (o && now.arch !== s.arch) this.falling.push({ o, it, s: now, t: 0 });
  }
}

/** Are these the two pieces of one curve? */
const twins = (a: Item, b: Item): boolean => b.hung !== undefined && a.hung!.every((v, k) => v === b.hung![k]) && Math.hypot(a.x - b.x, a.z - b.z) > 0.01;

/** Turned by `yaw`, with the front down by `pitch`. */
function lean(o: Obj, yaw: number, pitch: number): void {
  const [s, c, sy, cy] = [Math.sin(pitch / 2), Math.cos(pitch / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
