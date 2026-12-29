/**
 * The wires of the trams hang between two masts. When one of these is gone, that end falls to the ground and the
 * other one stays up. Without both, the wire lies there. What it looks like follows from the masts alone, so it is
 * right again whenever somebody comes back or takes up a run again.
 */
import { ARCH, type Archetype } from './archetypes';
import type { Item } from './plan/fill';
import { CH } from './terrain';
import { State, type Chunk, type Obj, type World } from './world';

/** Metres from the end of a wire to the middle of the mast that holds it, at most. */
export const HELD = 2.2;
/** Metres above the rails, and the longest piece from its middle to a mast at its end. */
export const WIRE = 5.2;
const FAR = 30;
const GRAVITY = 9.8;
/** Squares of the city whose masts are remembered. */
const KNOWN = 200;

/** `turn` is what has to be added to its direction, so that the end that is still up is at the back. */
export interface Sag {
  readonly arch: Archetype;
  readonly turn: number;
}

const UP: Sag = { arch: ARCH.tramwire, turn: 0 };
const FLAT: Sag = { arch: ARCH.wireflat, turn: 0 };
const BACK: Sag = { arch: ARCH.wirehang, turn: 0 };
const FRONT: Sag = { arch: ARCH.wirehang, turn: Math.PI };

export class Wires {
  /** Those on their way down, for how many seconds, and what becomes of them, also when the other mast goes in the meantime. */
  private readonly falling: { o: Obj; it: Item; s: Sag; t: number }[] = [];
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
    if (a && b) return UP;
    const half = (it.sz * it.arch.d) / 2;
    const [sx, sz] = [Math.sin(it.yaw) * half, Math.cos(it.yaw) * half];
    // In a curve it consists of two pieces. Where they meet there is no mast.
    if (a && Math.hypot(it.x - sx - h[0], it.z - sz - h[1]) < 0.1) return BACK;
    if (b && Math.hypot(it.x + sx - h[2], it.z + sz - h[3]) < 0.1) return FRONT;
    return FLAT;
  }

  /** Does the mast at this end of a wire still stand? */
  private held(x: number, z: number): boolean {
    return !this.gone(x, z, HELD, false);
  }

  /** Has a mast, or a wire, been taken from this place? */
  private gone(x: number, z: number, by: number, wire: boolean): boolean {
    for (let cx = Math.floor((x - by) / CH); cx <= Math.floor((x + by) / CH); cx++) {
      for (let cz = Math.floor((z - by) / CH); cz <= Math.floor((z + by) / CH); cz++) {
        // Where nothing was taken all of them stand, and there is no need to look.
        const bits = this.taken(cx, cz);
        if (!bits) continue;
        for (const [i, it] of this.parts(cx, cz)) {
          if ((it.hung !== undefined) === wire && bits[i >> 3]! & (1 << (i & 7)) && Math.hypot(it.x - x, it.z - z) < by) return true;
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
    out = [...items.entries()].filter(([, it]) => it.hung !== undefined || it.arch === ARCH.trammast);
    if (this.known.size >= KNOWN) this.known.clear();
    this.known.set(key, out);
    return out;
  }

  /** A mast has gone. Whatever hung on it comes down. */
  lost(x: number, z: number): void {
    this.version++;
    for (let cx = Math.floor((x - FAR) / CH); cx <= Math.floor((x + FAR) / CH); cx++) {
      for (let cz = Math.floor((z - FAR) / CH); cz <= Math.floor((z + FAR) / CH); cz++) {
        const chunk = this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!chunk) continue;
        const { items } = chunk.data;
        for (let i = 0; i < items.length; i++) {
          const it = items[i]!;
          const o = chunk.objs[i];
          if (!it.hung || !o || (Math.hypot(it.hung[0] - x, it.hung[1] - z) >= HELD && Math.hypot(it.hung[2] - x, it.hung[3] - z) >= HELD)) continue;
          // Up on one side only, or on neither: is there anything left that can fall?
          const s = this.sag(it);
          if (o.arch === s.arch) continue;
          if (!this.falling.some((f) => f.o === o)) this.falling.push({ o, it, s, t: 0 });
        }
      }
    }
  }

  /** How many are on their way down. */
  get busy(): number {
    return this.falling.length;
  }

  update(dt: number): void {
    const { falling, world } = this;
    for (let k = falling.length - 1; k >= 0; k--) {
      const f = falling[k]!;
      const { o, it, s } = f;
      const chunk = o.chunk;
      // Swallowed on the way, or out of sight.
      const lost = o.state !== State.Still || !chunk || chunk.data.items[o.index] !== it;
      f.t += dt;
      const down = (GRAVITY * f.t * f.t) / 2;
      if (lost || down >= WIRE) {
        falling.splice(k, 1);
        if (!lost) this.settle(chunk, o.index, it, s);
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

  private settle(chunk: Chunk, i: number, it: Item, s: Sag): void {
    this.world.swap(chunk, i, { ...it, arch: s.arch, yaw: it.yaw + s.turn });
    // The other mast went while it swung down: now the rest of it falls.
    const now = this.sag(it);
    const o = chunk.objs[i];
    if (o && now.arch !== s.arch) this.falling.push({ o, it, s: now, t: 0 });
  }
}

/** Turned by `yaw`, with the front down by `pitch`. */
function lean(o: Obj, yaw: number, pitch: number): void {
  const [s, c, sy, cy] = [Math.sin(pitch / 2), Math.cos(pitch / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
  o.qx = cy * s;
  o.qy = sy * c;
  o.qz = -sy * s;
  o.qw = cy * c;
}
