/**
 * Going inside. To the plan of the city a church is one thing, and it stays that. When a small hole comes close, it is
 * replaced by a hollow one in pieces that looks the same from outside: the lower part of its walls, which stands in its
 * place in the chunk, and the upper walls, the tower and the roof, which are only there to be seen. What stands inside
 * comes along. Once the hole is in, whatever is between the camera and the floor goes out of the picture, and what
 * stands there can be eaten one by one.
 *
 * For a large hole there is no inside: the church is one bite, as it always was. What was eaten in there is remembered
 * by the place of the building, and so it is still gone when the hole comes back.
 */
import { ARCH, ARCHETYPES, type ArchKey, type Archetype } from './archetypes';
import { SLICES } from './slices';
import { CH } from './terrain';
import { State, chunkKey, type Chunk, type Obj, type World } from './world';

export type PieceName = 'foot' | 'left' | 'right' | 'back' | 'tower' | 'roof';

/** A piece of a building with an inside, of a kind of its own and with the key of the whole. */
export interface Piece extends Archetype {
  readonly name: PieceName;
  readonly of: Archetype;
  /** Where its middle is, in metres of the building, whose front looks along +z. */
  readonly at: readonly [x: number, z: number];
  /** Which way it looks from outside, or null when it lies on top of everything. */
  readonly out: readonly [x: number, z: number] | null;
}

type Row = readonly [name: PieceName, x: number, z: number, w: number, h: number, d: number, out: readonly [number, number] | null];

const CHURCH: readonly Row[] = [
  ['foot', 0, 0, 10, 0.9, 18, null],
  ['left', -4.2, -2, 0.8, 7.4, 13.4, [-1, 0]],
  ['right', 4.2, -2, 0.8, 7.4, 13.4, [1, 0]],
  ['back', 0, -8.5, 8.4, 7.4, 0.4, [0, -1]],
  ['tower', 0, 6.2, 8.4, 20, 5.4, [0, 1]],
  ['roof', 0, -2.1, 9, 11.4, 13.9, null],
];

/** All pieces, numbered on from those of long things. Only the first one can be eaten, as the whole building. */
export const PIECES: readonly Piece[] = CHURCH.map(([name, x, z, w, h, d, out], k) => {
  const of = ARCH.church;
  return { ...of, name, of, at: [x, z], out, id: ARCHETYPES.length + SLICES.length + k, ...(name === 'foot' ? {} : { w, h, d, solid: false, need: Infinity }) };
});

type Place = readonly [key: ArchKey, x: number, z: number, yaw: number];

/** What stands in a church. The table at the far end belongs to the building and stays with it. */
export const INSIDE: readonly Place[] = [
  ...[2.5, 1.15, -0.2, -1.55, -2.9].flatMap((z): Place[] => [['pew', -2.25, z, 0], ['pew', 2.25, z, 0]]),
  ...[-1.75, 1.75].flatMap((x): Place[] => [['candlestand', x, -4.7, 0], ['candlestand', x, -7.3, 0]]),
  ['lectern', -2.9, -4.7, 0],
  ['font', 0, 4.1, 0],
  ['pipeorgan', 2.95, -6.6, -Math.PI / 2],
];

/** Radius up to which a hole can go in, and beyond which it is too large to stay. */
export const SMALL = { in: 2.6, out: 2.9 } as const;
/** So close to the walls everything is made ready, and so far away it is put away again. */
const NEAR = { in: 22, out: 34 } as const;
/** Inside is where the middle of the hole is within these walls: half of the width, from the back to the front. The second one is the hall below the tower. */
const FLOOR = [[3.9, -8.4, 4.5], [2.4, 4.5, 8.9]] as const;
/** Metres beyond them until it is outside again. */
const SILL = 0.5;
/** Seconds between two looks around, and from the last step inside until everything is put away: the roof has to be back. */
const LOOK = 0.2;
const CLOSING = 0.8;
/** A wall is in the way when it looks towards the camera by more than this. */
const FACING = 0.2;
/** Buildings of which something is remembered. */
export const REMEMBERED = 60;

/** Where a building stands in the city, and one bit for each thing that is gone from it. */
export type Eaten = readonly [cx: number, cz: number, index: number, gone: number];

/** Metres from a building to its walls, 0 inside, and where a place is in its frame. */
function local(o: Obj, x: number, z: number): [number, number] {
  const cos = 1 - 2 * o.qy * o.qy;
  const sin = 2 * o.qw * o.qy;
  const [dx, dz] = [x - o.x, z - o.z];
  return [(dx * cos - dz * sin) / o.sx, (dx * sin + dz * cos) / o.sz];
}

export class Rooms {
  /** What stands where the building did, or null when none is close. */
  private foot: Obj | null = null;
  private serial = 0;
  private chunk: Chunk | null = null;
  private index = 0;
  private readonly upper: Obj[] = [];
  /** What stands inside, by its number in `INSIDE`. */
  readonly things: (Obj | null)[] = [];
  /** Is the hole in there? */
  inside = false;
  /** What is out of the picture right now, and everything that never hides the hole on its own. */
  readonly lifted = new Set<Obj>();
  readonly shell = new Set<Obj>();
  private readonly gone = new Map<string, Eaten>();
  private wait = 0;
  private since = Infinity;

  constructor(private readonly world: World) {}

  save(): Eaten[] {
    return [...this.gone.values()];
  }

  load(list: readonly Eaten[]): void {
    for (const e of list) this.gone.set(`${e[0]} ${e[1]} ${e[2]}`, e);
  }

  update(dt: number, h: { x: number; z: number; r: number }): void {
    this.since += dt;
    if (this.foot) this.keep(h);
    else if ((this.wait -= dt) <= 0) {
      this.wait = LOOK;
      if (h.r <= SMALL.in) this.look(h);
    }
  }

  /** One of the things inside is on its way down. */
  eaten(o: Obj): void {
    const k = this.things.indexOf(o);
    if (k < 0 || !this.chunk) return;
    this.things[k] = null;
    const { cx, cz } = this.chunk;
    const key = `${cx} ${cz} ${this.index}`;
    const was = this.gone.get(key)?.[3] ?? 0;
    this.gone.delete(key);
    this.gone.set(key, [cx, cz, this.index, was | (1 << k)]);
    if (this.gone.size > REMEMBERED) this.gone.delete(this.gone.keys().next().value!);
  }

  private look(h: { x: number; z: number }): void {
    const { world } = this;
    const far = NEAR.in + 12;
    for (let cx = Math.floor((h.x - far) / CH); cx <= Math.floor((h.x + far) / CH); cx++) {
      for (let cz = Math.floor((h.z - far) / CH); cz <= Math.floor((h.z + far) / CH); cz++) {
        const c = world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!c) continue;
        for (let i = 0; i < c.data.items.length; i++) {
          const o = c.objs[i];
          if (o?.arch === ARCH.church && o.state === State.Still && Math.hypot(o.x - h.x, o.z - h.z) < NEAR.in + o.reach && this.level(o)) return this.open(c, i, o);
        }
      }
    }
  }

  /** On a slope it stands on a foundation, and nobody gets in over that. */
  private level({ x, z, reach }: Obj): boolean {
    const { land } = this.world;
    const at = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => land.ground(x + a! * reach * 0.7, z + b! * reach * 0.7));
    return Math.max(...at) - Math.min(...at) < 0.05;
  }

  private open(c: Chunk, i: number, o: Obj): void {
    const { world } = this;
    const { x, z, sx, sy, sz, tint } = o;
    const yaw = 2 * Math.atan2(o.qy, o.qw);
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    world.swap(c, i, { ...c.data.items[i]!, arch: PIECES[0]! });
    const foot = (this.foot = c.objs[i]!);
    this.serial = foot.serial;
    this.chunk = c;
    this.index = i;
    this.shell.add(foot);
    const put = (arch: Archetype, a: number, b: number, turn: number, wide: number, high: number, deep: number, colour: number, state: State): Obj =>
      world.spawn(arch, x + a * sx * cos + b * sz * sin, z + b * sz * cos - a * sx * sin, yaw + turn, wide, high, deep, colour, state);
    for (const p of PIECES.slice(1)) {
      const q = put(p, p.at[0], p.at[1], 0, sx, sy, sz, tint, State.Aloft);
      // As high as the rest of the building. Nobody else has to know that there is something on top of it.
      q.base = foot;
      world.stage.moved(q);
      this.upper.push(q);
      this.shell.add(q);
    }
    const gone = this.gone.get(`${c.cx} ${c.cz} ${i}`)?.[3] ?? 0;
    INSIDE.forEach(([key, a, b, turn], k) => this.things.push(gone & (1 << k) ? null : put(ARCH[key], a, b, turn, sx, sx, sx, 0xffffff, State.Still)));
  }

  private keep(h: { x: number; z: number; r: number }): void {
    const { world } = this;
    const foot = this.foot!;
    if (foot.serial !== this.serial || foot.state !== State.Still || foot.chunk !== this.chunk) {
      // Somebody else has brought it down, and then what stood inside stands in the open. Or the hole is far away.
      const { cx, cz } = this.chunk!;
      this.clear(world.chunks.get(chunkKey(cx, cz)) === this.chunk);
      return;
    }
    const [a, b] = local(foot, h.x, h.z);
    const more = this.inside ? SILL : 0;
    const within = FLOOR.some(([half, from, to]) => Math.abs(a) < half + more && b > from - more && b < to + more);
    const was = this.inside;
    this.inside = within && h.r <= (was ? SMALL.out : SMALL.in);
    if (was && !this.inside) this.since = 0;
    this.lift(foot, a, b);
    if (this.inside || this.since < CLOSING) return;
    if (h.r > SMALL.out || Math.hypot(foot.x - h.x, foot.z - h.z) > NEAR.out + foot.reach) this.close(foot);
  }

  /** The roof goes, the walls on the side of the camera, and the tower when the hole is below it. */
  private lift(foot: Obj, a: number, b: number): void {
    const { lifted } = this;
    lifted.clear();
    if (!this.inside) return;
    const cos = 1 - 2 * foot.qy * foot.qy;
    const sin = 2 * foot.qw * foot.qy;
    const { yaw } = this.world.lens;
    const [cx, cz] = [Math.sin(yaw), Math.cos(yaw)];
    for (const q of this.upper) {
      const { out, name } = q.arch as Piece;
      // Its direction on the map against that of the camera.
      if (!out || (out[0] * cos + out[1] * sin) * cx + (out[1] * cos - out[0] * sin) * cz > FACING || (name === 'tower' && b > 1.5 && Math.abs(a) < 4)) lifted.add(q);
    }
  }

  /** Puts the building back as it was, in one piece. */
  private close(foot: Obj): void {
    const { index } = this;
    const chunk = this.chunk!;
    this.clear(false);
    if (chunk.objs[index] === foot) this.world.swap(chunk, index, chunk.data.items[index]!);
  }

  private clear(stays: boolean): void {
    const { world } = this;
    for (const q of this.upper) {
      q.base = null;
      world.destroy(q);
    }
    for (const o of this.things) {
      if (!o || o.state !== State.Still) continue;
      if (stays) world.abandon(o);
      else world.destroy(o);
    }
    this.upper.length = this.things.length = 0;
    this.lifted.clear();
    this.shell.clear();
    this.foot = this.chunk = null;
    this.inside = false;
    this.since = Infinity;
  }
}
