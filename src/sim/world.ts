/** Streams chunks around the hole and owns every object in the city. */
import { hash } from '../core/rng';
import { ARCH, BIRDS, type ArchKey, type Archetype } from './archetypes';
import type { Feast } from './calendar';
import { signOf, type Sign } from './eateries';
import { Act, HOLD, SEATED, STEEP, cast, chill } from './folk';
import { WAIT, front } from './plan/bays';
import { furnishFeast } from './feasts';
import { sellerNear, serve, type Seller } from './food';
import { SEATS } from './plan/folk';
import { DRESSED, MEMORY, type Dressed, type Taken } from './frozen';
import { Halt } from './halts';
import { SLAB_LONG, WAIT_AT, platformOf } from './plan/platforms';
import { Lens } from './lens';
import { Cutter, type Item, type Tile } from './plan/chunk';
import { crowdAt } from './plan/crowds';
import { DRY, partsOf, poolOf, spotOf, type Dam } from './plan/dam';
import type { Area } from './plan/face';
import type { Site } from './plan/site';
import type { Land } from './plan/land';
import type { Node } from './plan/net';
import type { Need } from './plan/stands';
import type { Office } from './plan/offices';
import type { Odd, OddKey } from './plan/oddities';
import { Plan } from './plan/plan';
import { TERMINAL } from './plan/macro';
import { along } from './plan/shape';
import { WALK } from './plan/streets';
import { dress } from './seasonal';
import { Solids } from './solids';
import type { Whole } from './slices';
import { FROZEN, SEASONS, iceAt, newWeather, seasonAt, snowAt } from './seasons';
import { CH, WATER } from './terrain';
import type { Front } from './trades';
import { Wires } from './wires';

export const enum State {
  /** Standing in the city. */
  Still,
  /** Simulated by the rigid body solver. */
  Loose,
  /** Moved by traffic, trains or people. */
  Driven,
  /** Back in the pool. */
  Gone,
  /** On the roof of something else, see `base`. */
  Aloft,
}

const NO_FRONTS: readonly Front[] = [];

export class Obj {
  arch!: Archetype;
  state: State = State.Gone;
  x = 0;
  /** Height of the base above the ground at (x, z), whatever the height of the land is there. */
  y = 0;
  z = 0;
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  sx = 1;
  sy = 1;
  sz = 1;
  tint = 0xffffff;
  /** How far it follows the slope of the land: 0 stands upright, 1 lies flat on it. */
  lean = 0;
  /** Hole radius needed, including scale. */
  need = 0;
  /** Bounding radius of the footprint. */
  reach = 0;
  /** People inside a vehicle. They go down with it. */
  riders = 0;
  /** Up to three characters on the front of a public transport vehicle. */
  line = '';
  /** Parked with its engine and its lamps off, also when somebody sits in it. */
  idle = false;
  /** Stands there only for a moment: somebody comes back for it, so nobody may push it out of the way. */
  awaited = false;
  /** Another number each time that this object becomes something new, for whoever remembers it for longer than a step. */
  serial = 0;
  /** It came with an event of the year: something for the museum, and worth nothing else. */
  keepsake = false;
  /** One of a large crowd: drawn with the simple body, however near. */
  plain = false;
  /** People only, see folk.ts: the number that decides how they look, their job, what goes along, what they hold and do. */
  look = 0;
  job = 0;
  aid = 0;
  held = 0;
  act: Act = Act.Free;
  /** Businesses on its ground floor. */
  fronts: readonly Front[] = NO_FRONTS;
  /** The name over the door of a restaurant. It goes by the place where the house was built, and not by where it falls. */
  sign: Sign | null = null;
  /** The house this stands on, and what stands on this one. */
  base: Obj | null = null;
  top: Obj | null = null;
  /** The pair that this came along the road in, as the thing behind the car. Whoever finds this has found the pair as well. */
  pair: ArchKey | null = null;
  /** What carries this load, and how far in front of the middle of it. */
  carrier: Obj | null = null;
  offset = 0;
  /** What this is a piece of, how much of it that is, and whether it still stands or hangs where the whole thing did. */
  whole: Whole | null = null;
  share = 1;
  stands = false;
  /** Index inside its chunk, or -1. */
  index = -1;
  chunk: Chunk | null = null;
  /** Used by the renderer to find its instances. */
  slot = -1;
  shadowSlot = -1;

  setYaw(yaw: number): void {
    this.qx = 0;
    this.qy = Math.sin(yaw / 2);
    this.qz = 0;
    this.qw = Math.cos(yaw / 2);
  }
}

/** The place in its chunk of something that is away for a while. */
export interface Loan {
  readonly key: number;
  readonly index: number;
  /** How many things that chunk has. */
  readonly of: number;
}

export interface Chunk {
  key: number;
  cx: number;
  cz: number;
  data: Tile;
  /** The things of the plan first, then those of the season: see `dress`. */
  objs: (Obj | null)[];
  halts: Halt[];
  /** Animals and machines on the fields: their numbers among `objs`. */
  herd: number[];
  /** What marks the border of a real city. It is drawn, and nothing else knows of it. */
  marks: Obj[];
}

/** What the simulation tells whoever draws it. */
export interface Stage {
  /** Comes first: the land that everything else will stand on. */
  begin(land: Land): void;
  chunkAdded(chunk: Chunk): void;
  chunkRemoved(chunk: Chunk): void;
  added(o: Obj): void;
  moved(o: Obj): void;
  removed(o: Obj): void;
}

export const NULL_STAGE: Stage = {
  begin: () => undefined,
  chunkAdded: () => undefined,
  chunkRemoved: () => undefined,
  added: () => undefined,
  moved: () => undefined,
  removed: () => undefined,
};

const OFFSET = 1048576;
const SPAN = OFFSET * 2;

/** Chunks beyond this index would lose key uniqueness: about 58 000 km from the start. */
export function chunkKey(cx: number, cz: number): number {
  return (cx + OFFSET) * SPAN + (cz + OFFSET);
}

/** Height of the tallest thing that stands in each area, in metres. */
export const SKYLINE: Record<Area, number> = { water: 14, shore: 12, beach: 10, fishing: 24, fields: 16, meadow: 14, forest: 14, village: 24, suburbs: 12, oldtown: 24, park: 14, downtown: 75, harbour: 24, industrial: 28, mountain: 14, food: 16, camping: 12, power: 20, wind: 29, solar: 20, landfill: 28, site: 75, hospital: 17, precinct: 14, firestation: 17, prison: 14, school: 13, sports: 16, cemetery: 12, airfield: 17, walled: 27, alpine: 21, yule: 18, dam: 18, funfair: 27, launch: 28, mall: 14, bureau: 71, branch: 19, stadium: 25, zoo: 14 };
/** On a slope a building stands on its highest corner, which lifts it by a part of its width. */
const RAISED = 6;
/** The queue on a platform stands this far behind its middle, where the carriages will be. */
export const QUEUE = 5;
/** Runs start in the morning: time of day at the first step, see `dayPhase` of the game. */
export const DAWN_OFFSET = 0.12;

/** How large the buoys of the border are, how far outside of the line they are drawn, and metres between their floats. */
const BUOYED = 1.25;
const OUTSIDE = 1.2;
const FLOATS = 2;
/** Things without a home chunk that may lie around. More only while all of them are in view. */
const LITTER = 80;
/** Metres per second by which something slides out of a wall. */
const EASE = 5;
/** Seconds after which it stays where it is. Between two walls there may be no way out. */
const EASED = 4;
/** Metres the hole may move before the surroundings are looked over again. */
const STRIDE = 10;
/**
 * The plan is ready this many metres ahead. That is far more than can be seen: the stations of a face
 * depend on the tracks beyond all of its corners.
 */
export const AHEAD = 1700;

/** Pieces of a block to be filled for each chunk that may be loaded, and what part of the way to the edge has to be there at once. */
const PIECES = 6;
const CLOSE = 0.5;
/** So many metres beyond the radius the blocks of a real city are filled, as long as there is time. */
const YONDER = 72;

export class World {
  /** What the player can see. Nothing comes or goes in there. */
  readonly lens: Lens;
  readonly land: Land;
  readonly plan: Plan;
  readonly cutter: Cutter;
  /** The time of the year. The game keeps it up to date. */
  readonly weather;
  readonly chunks = new Map<number, Chunk>();
  /** Everything that stands still and is in the way of people. */
  readonly solids = new Solids();
  /** Objects without a home chunk: wrecks, lids, uncoupled carriages. */
  readonly strays: Obj[] = [];
  /** Ships that are longer than a chunk and lie at a quay. Whoever only looks at the chunks close by would miss them. */
  readonly liners: Obj[] = [];
  /** Those that lie inside something and are on their way out, and for how many more seconds they try. */
  private readonly easing = new Map<Obj, number>();
  private readonly pool: Obj[] = [];
  private readonly taken = new Map<number, Uint8Array>();
  private readonly kept = new Map<number, Tile>();
  readonly wires = new Wires(this, (cx, cz) => this.taken.get(chunkKey(cx, cz)));
  private readonly queue: number[] = [];
  /** Chunks of a real city a little farther away: in pairs like those of the queue, the closest last. */
  private readonly yonder: number[] = [];
  /** Where the traffic light for each arm of a junction stands. */
  private readonly lamps = new Map<number, { chunk: Chunk; item: number }>();
  private lastX = NaN;
  private lastZ = NaN;
  private lastRadius = 0;
  /** Where the hole is, for what there is only one of at a time. */
  private home = { x: NaN, z: NaN };
  /** The dam whose water `land.pool` is: the one closest by, of those the city has been built around. */
  dam: Dam | null = null;
  /** The amusement park, the launch site, the large shopping centre, the stadium and the zoo closest by, of those the city has been built around. */
  fair: Site | null = null;
  pad: Site | null = null;
  mall: Site | null = null;
  /** The places of the Department that the city has been built around so far, by their number. There are never more than four. */
  readonly offices = new Map<number, Office>();
  arena: Site | null = null;
  zoo: Site | null = null;
  /** And of the odd things that a town is proud of the closest one of each kind. */
  readonly odds: Partial<Record<OddKey, Odd>> = {};
  /** 0 by day, 1 in the middle of the night. */
  night = 0;
  /** Time of day, see `dayPhase` of the game. The game keeps it up to date. */
  hour = DAWN_OFFSET;
  /** As what each chunk has been dressed, see `extras`: the season of the ground and of the calendar. */
  readonly dressed = new Map<number, number>();
  /** The event of the year that the run began in. Set before the first chunk is loaded. */
  feast: Feast | null = null;
  /** Objects ever allocated, to verify pooling. */
  allocated = 0;
  /** Things made since the beginning: each has its own number, see Obj.serial. */
  private spawned = 0;

  constructor(
    readonly seed: number,
    public stage: Stage = NULL_STAGE,
    plan = new Plan(seed),
  ) {
    this.plan = plan;
    this.weather = newWeather(undefined, plan.snowLine);
    this.land = this.plan.land();
    this.cutter = new Cutter(this.plan, this.land);
    this.lens = new Lens(this.land);
    stage.begin(this.land);
  }

  spawn(arch: Archetype, x: number, z: number, yaw: number, sx: number, sy: number, sz: number, tint: number, state: State, fronts = NO_FRONTS): Obj {
    let o = this.pool.pop();
    if (!o) {
      o = new Obj();
      this.allocated++;
    }
    o.arch = arch;
    o.state = state;
    o.x = x;
    o.y = 0;
    o.z = z;
    o.setYaw(yaw);
    o.sx = sx;
    o.sy = sy;
    o.sz = sz;
    o.tint = tint;
    o.need = arch.need * Math.max(sx, sz);
    o.reach = Math.hypot(arch.w * sx, arch.d * sz) / 2;
    o.index = -1;
    o.chunk = null;
    o.riders = 0;
    o.line = '';
    o.idle = o.awaited = o.keepsake = o.plain = false;
    o.serial = ++this.spawned;
    o.look = o.job = o.aid = o.held = 0;
    o.act = Act.Free;
    o.fronts = fronts;
    o.sign = signOf(arch.key, x, z);
    o.carrier = o.base = o.top = o.pair = o.whole = null;
    o.share = 1;
    o.stands = false;
    o.lean = arch.upright ? 0 : 1;
    this.stage.added(o);
    return o;
  }

  /** Everything that was taken from the city, the chunks visited longest ago first. */
  *missing(): Generator<Taken> {
    for (const [key, bits] of this.taken) yield [Math.floor(key / SPAN) - OFFSET, (key % SPAN) - OFFSET, bits];
  }

  /** As what the chunks have been dressed, those seen longest ago first. */
  *worn(): Generator<Dressed> {
    for (const [key, as] of this.dressed) yield [Math.floor(key / SPAN) - OFFSET, (key % SPAN) - OFFSET, as];
  }

  /** Dresses them the same way again. Only before the first chunk is loaded. */
  wear(list: Iterable<Dressed>): void {
    for (const [cx, cz, as] of list) this.dressed.set(chunkKey(cx, cz), as);
  }

  /** Chunks that somebody has cut already and that are going to be loaded. */
  keep(tiles: readonly Tile[]): void {
    for (const t of tiles) this.kept.set(chunkKey(t.cx, t.cz), t);
  }

  /** Takes the same things out again. Only before the first chunk is loaded. */
  miss(list: Iterable<Taken>): void {
    for (const [cx, cz, bits] of list) this.taken.set(chunkKey(cx, cz), bits);
  }

  /** Where the power is out, for `t` more seconds. */
  readonly dark = { x: 0, z: 0, r: 0, t: 0 };

  /** Is the power out here? */
  dimmed(x: number, z: number): boolean {
    const { dark } = this;
    return dark.t > 0 && Math.hypot(x - dark.x, z - dark.z) < dark.r;
  }

  /** Does what a place cannot do without still stand there? */
  stands(n: Need): boolean {
    const objs = this.chunkAt(n.x, n.z)?.objs;
    if (objs) for (const o of objs) if (o && o.arch.key === n.key && Math.abs(o.x - n.x) < 0.5 && Math.abs(o.z - n.z) < 0.5) return true;
    return false;
  }

  /** Out of the picture for a while, like somebody who has gone into a shop. */
  hide(o: Obj): void {
    this.detach(o);
    this.stage.removed(o);
  }

  show(o: Obj): void {
    this.stage.added(o);
  }

  /** What was hidden will not come back. */
  scrap(o: Obj): void {
    o.state = State.Gone;
    this.pool.push(o);
  }

  /** Does the traffic light for this arm still stand, with power on it? Out of sight they all stand. */
  lit(node: Node, arm: number): boolean {
    if (this.dimmed(node.x, node.z) || this.cutter.junction(node).arms[arm]?.inner) return false;
    const l = this.lamps.get(node.id * 8 + arm);
    return !l || l.chunk.objs[l.item] !== null;
  }

  /** Removes an object for good. */
  destroy(o: Obj): void {
    if (o.state === State.Gone) return;
    // Nothing is left hanging in the air.
    if (o.top) this.destroy(o.top);
    this.detach(o);
    o.state = State.Gone;
    this.stage.removed(o);
    this.pool.push(o);
  }

  /** Puts something else in the place of what stands there, as the same thing to the chunk. */
  swap(chunk: Chunk, i: number, it: Item): void {
    const o = chunk.objs[i];
    if (!o) return;
    this.solids.remove(o);
    o.chunk = null;
    o.index = -1;
    o.state = State.Gone;
    this.stage.removed(o);
    this.pool.push(o);
    const q = this.spawn(it.arch, it.x, it.z, it.yaw, it.sx, it.sy, it.sz, it.tint, State.Still);
    q.chunk = chunk;
    q.index = i;
    chunk.objs[i] = q;
    this.solids.add(q);
  }

  /** Takes an object out of its chunk. The chunk remembers that it is gone. */
  detach(o: Obj): void {
    if (o.base) o.base = o.base.top = null;
    this.solids.remove(o);
    this.easing.delete(o);
    if (o.chunk) {
      this.depart(o);
      // Not everything that is there comes from the plan.
      const it = o.chunk.data.items[o.index];
      this.forfeit(this.lend(o));
      if (SEATS.has(o.arch.key)) this.unseat(o.x, o.z);
      if (it?.holds) this.wires.lost(...it.holds);
      else if (o.arch === ARCH.trammast) this.wires.lost(o.x, o.z);
      else if (it?.hung) this.wires.parted(it);
      return;
    }
    const s = this.strays.indexOf(o);
    if (s >= 0) {
      this.strays[s] = this.strays[this.strays.length - 1]!;
      this.strays.pop();
    }
  }

  /** Takes something out of its chunk that will be back: it stands there again when the chunk is loaded the next time. */
  lend(o: Obj): Loan {
    const c = o.chunk!;
    const loan = { key: c.key, index: o.index, of: c.objs.length };
    this.solids.remove(o);
    c.objs[o.index] = null;
    o.chunk = null;
    o.index = -1;
    return loan;
  }

  /** What was lent will not come back. */
  forfeit({ key, index, of }: Loan): void {
    let bits = this.taken.get(key);
    if (!bits) {
      bits = new Uint8Array((of + 7) >> 3);
      this.taken.set(key, bits);
      if (this.taken.size > MEMORY) {
        for (const k of this.taken.keys()) {
          if (!this.chunks.has(k)) {
            this.taken.delete(k);
            break;
          }
        }
      }
    }
    // Whoever wrote down the first things did not count those of an event.
    if (index >> 3 >= bits.length) {
      const more = new Uint8Array(Math.max((of + 7) >> 3, (index >> 3) + 1));
      more.set(bits);
      this.taken.set(key, (bits = more));
    }
    bits[index >> 3]! |= 1 << (index & 7);
  }

  /** Is the place still empty? Not when its chunk has been away and has come back. */
  lends(loan: Loan): boolean {
    return this.chunks.get(loan.key)?.objs[loan.index] === null;
  }

  /** Puts back what was lent, if nobody sees it. True when there is nothing left to do. */
  restore(loan: Loan): boolean {
    if (!this.lends(loan)) return true;
    const c = this.chunks.get(loan.key)!;
    const it = c.data.items[loan.index]!;
    if (!this.hidden(it.x, it.z, Math.hypot(it.arch.w * it.sx, it.arch.d * it.sz) / 2, it.arch.h * it.sy)) return false;
    const o = this.stand(c, it, loan.index);
    c.objs[loan.index] = o;
    if (o && it.roam === undefined) this.solids.add(o);
    return true;
  }

  /** Whoever sat there has to stand now. */
  private unseat(x: number, z: number): void {
    for (let cx = Math.floor((x - SEATED) / CH); cx <= Math.floor((x + SEATED) / CH); cx++) {
      for (let cz = Math.floor((z - SEATED) / CH); cz <= Math.floor((z + SEATED) / CH); cz++) {
        const c = this.chunks.get(chunkKey(cx, cz));
        if (!c) continue;
        for (const q of c.objs) if (q && q.act === Act.Sit && q.arch.cat === 'people' && Math.hypot(q.x - x, q.z - z) < SEATED) q.act = Act.Free;
      }
    }
  }

  /** Leaves an object lying around, not owned by any chunk. */
  abandon(o: Obj): void {
    o.state = State.Still;
    if (!this.strays.includes(o)) this.strays.push(o);
    // What lies in open water drifts, or is on the bed. It is in nobody's way.
    if (!this.open(o.x, o.z)) this.solids.add(o);
    if (o.y < 0.5 && o.arch.key !== 'stake' && this.solids.of(o) && this.solids.sunk(o)) this.easing.set(o, EASED);
  }

  /**
   * Clears away what has been lying around out of sight for longest, when there is too much of it. Once in a step and
   * not in `abandon`: whoever leaves several things one after the other still has them in hand. `needed` are spared,
   * and so is the vehicle of somebody who is at a door and comes back for it.
   */
  tidy(needed: (o: Obj) => boolean = () => false): void {
    while (this.strays.length > LITTER) {
      const old = this.strays.find((k) => k.arch !== ARCH.woolball && !k.awaited && !needed(k) && this.hidden(k.x, k.z, k.reach, k.arch.h * k.sy));
      if (!old) return;
      this.destroy(old);
    }
  }

  /** Leaves a piece of something where it was. It is in nobody's way there, no more than the whole thing. */
  leave(o: Obj, whole: Whole, share: number, need: number): Obj {
    Object.assign(o, { whole, share, need });
    this.abandon(o);
    this.easing.delete(o);
    o.stands = true;
    return o;
  }

  /** A ship is not at its quay any more. */
  private depart(o: Obj): void {
    if (o.arch !== ARCH.containership) return;
    const k = this.liners.indexOf(o);
    if (k >= 0) this.liners.splice(k, 1);
  }

  /** Is there a piece of a platform left below this place? */
  ledge(x: number, z: number): boolean {
    return this.strays.some((q) => {
      if (!q.stands || q.arch.key !== 'platform') return false;
      const [sin, cos] = [2 * q.qw * q.qy, 1 - 2 * q.qy * q.qy];
      const [dx, dz] = [x - q.x, z - q.z];
      return Math.abs(dx * cos - dz * sin) < (q.arch.w * q.sx) / 2 && Math.abs(dx * sin + dz * cos) < (q.arch.d * q.sz) / 2;
    });
  }

  /** What has come to rest inside something else slides out of it, by the shortest way. */
  ease(dt: number): void {
    const { easing, solids } = this;
    if (easing.size === 0) return;
    for (const [o, left] of easing) {
      const out = left > 0 && o.state === State.Still && solids.of(o) ? solids.sunk(o) : null;
      if (!out) {
        easing.delete(o);
        continue;
      }
      easing.set(o, left - dt);
      const by = Math.min(out.d, EASE * dt);
      o.x += out.x * by;
      o.z += out.z * by;
      solids.add(o);
      this.stage.moved(o);
    }
  }

  /** Is this place out of the picture, with some room to spare? Only there may things come and go. */
  hidden(x: number, z: number, reach: number, height: number): boolean {
    return !this.lens.sees(x, z, reach, height, this.lens.margin);
  }

  /** The same for something in the air, which may also be above the camera. */
  aloft(o: Obj): boolean {
    const y = this.land.surface(o.x, o.z) + o.y;
    return !this.lens.seesBox(o.x, o.z, o.x, o.z, y, y + o.arch.h * o.sy, o.reach + this.lens.margin);
  }

  /** Is this place in the picture, and not only just? */
  shown(x: number, z: number): boolean {
    return this.lens.sees(x, z, -1, 0);
  }

  private readonly over = new Map<number, number>();

  /** How far something may reach beyond the chunk that its middle is in: a ship at a terminal does so by a good part of its length. */
  private overhang(cx: number, cz: number): number {
    const key = chunkKey(cx, cz);
    let by = this.over.get(key);
    if (by === undefined) {
      const [x, z] = [(cx + 0.5) * CH, (cz + 0.5) * CH];
      const q = this.plan.macro.quay(x, z);
      by = q?.large && Math.hypot(x - q.x, z - q.z) < TERMINAL.quay + CH ? ARCH.containership.d / 2 : 0;
      if (this.over.size > 6000) this.over.clear();
      this.over.set(key, by);
    }
    return by;
  }

  /** Can any part of a chunk be seen, or soon? Towers show long before the ground they stand on. */
  private inView(cx: number, cz: number, margin: number): boolean {
    const top = this.cutter.tallest(cx, cz, SKYLINE) + (this.land.level(cx, cz) ? 0 : RAISED);
    const over = this.overhang(cx, cz);
    return this.lens.seesBox(cx * CH, cz * CH, (cx + 1) * CH, (cz + 1) * CH, this.land.low(cx, cz), this.land.high(cx, cz) + top, this.lens.margin + margin + over);
  }

  /** Works on the plan and on the blocks further out for some milliseconds, so that streaming never has to wait. */
  prepare(x: number, z: number, budget: number, now: () => number): void {
    const end = now() + budget;
    const { plan } = this;
    const { ahead } = plan;
    const box = [x - ahead, z - ahead, x + ahead, z + ahead] as const;
    // Where a part of the map is still on its way, the blocks of the others need not wait for it.
    if ((plan.prepare(x, z, ahead, budget, now) && plan.postings.work(end - now(), now)) || (plan.arrived(...box) && !plan.here(...box))) {
      while (now() < end && this.queue.length > 0 && this.cutter.warm(this.queue));
      const { yonder } = this;
      while (now() < end && yonder.length > 0) if (!this.cutter.advance(yonder[yonder.length - 2]!, yonder[yonder.length - 1]!)) yonder.length -= 2;
    }
  }

  private glanced = 0;

  /** Measures the ground of one more chunk around a new place: `stream` wants to know it of all of them at once. False when there is none left. */
  glance(x: number, z: number, radius: number): boolean {
    const n = Math.ceil(radius / CH) + 2;
    const side = 2 * n + 1;
    if (this.glanced >= side * side) return false;
    this.land.level(Math.floor(x / CH) - n + (this.glanced % side), Math.floor(z / CH) - n + Math.floor(this.glanced / side));
    this.glanced++;
    return true;
  }

  /** Fills one block for the chunks that are waiting. False when there is none. */
  warm(): boolean {
    return this.cutter.warm(this.queue);
  }

  chunkAt(x: number, z: number): Chunk | undefined {
    return this.chunks.get(chunkKey(Math.floor(x / CH), Math.floor(z / CH)));
  }

  /**
   * Keeps every chunk within `radius` of (x, z) loaded. Builds at most `budget`
   * chunks per call, closest first. The place can be another one than that of the hole.
   */
  stream(x: number, z: number, radius: number, budget: number, hole = { x, z }): void {
    if (this.cutter.renew() || !(Math.hypot(x - this.lastX, z - this.lastZ) < STRIDE && Math.abs(radius - this.lastRadius) < 4)) {
      this.lastX = x;
      this.lastZ = z;
      this.home.x = hole.x;
      this.home.z = hole.z;
      this.lastRadius = radius;
      this.plan_(x, z, radius);
    }
    let pieces = budget * PIECES;
    while (budget > 0 && this.queue.length > 0) {
      const kz = this.queue.pop()!;
      const kx = this.queue.pop()!;
      if (this.chunks.has(chunkKey(kx, kz))) continue;
      // Blocks of a real city may have hundreds of houses. Those a little farther away are filled over several frames.
      if (this.plan.fence && pieces < Infinity && World.distance(kx, kz, x, z) > radius * CLOSE) {
        while (pieces > 0 && this.cutter.advance(kx, kz)) pieces--;
        if (pieces <= 0) {
          this.queue.push(kx, kz);
          return;
        }
      }
      this.load(kx, kz);
      budget--;
    }
  }

  get pending(): number {
    return this.queue.length / 2;
  }

  static distance(cx: number, cz: number, x: number, z: number): number {
    const dx = Math.max(cx * CH - x, 0, x - (cx + 1) * CH);
    const dz = Math.max(cz * CH - z, 0, z - (cz + 1) * CH);
    return Math.hypot(dx, dz);
  }

  private plan_(x: number, z: number, radius: number): void {
    for (const c of this.chunks.values()) {
      if (World.distance(c.cx, c.cz, x, z) > radius + CH * 1.3 && !this.inView(c.cx, c.cz, 40)) this.unload(c);
    }
    // Towers can be seen from further away than the ground below them, and valleys from further away than plains.
    const { fence } = this.plan;
    const n = Math.ceil(Math.max(fence ? radius + YONDER : radius, this.lens.open ? this.lens.range : 0) / CH) + 2;
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    // Back at a place whose streets never went away, while another of its kind was closer.
    const [hx, hz] = [Math.floor(this.home.x / CH), Math.floor(this.home.z / CH)];
    this.fair = this.land.fairsAt(hx, hz)[0] ?? this.fair;
    this.pad = this.land.padsAt(hx, hz)[0] ?? this.pad;
    this.mall = this.land.mallsAt(hx, hz)[0] ?? this.mall;
    this.arena = this.land.arenasAt(hx, hz)[0] ?? this.arena;
    this.zoo = this.land.zoosAt(hx, hz)[0] ?? this.zoo;
    for (const q of this.land.oddsAt(hx, hz)) this.odds[q.kind] = q;
    const wanted: [number, number, number][] = [];
    const later: [number, number, number][] = [];
    const want = radius + CH * 0.8;
    for (let i = cx - n; i <= cx + n; i++) {
      for (let j = cz - n; j <= cz + n; j++) {
        if (this.chunks.has(chunkKey(i, j))) continue;
        const d = World.distance(i, j, x, z);
        const soon = d < want || this.inView(i, j, 24);
        if (!soon && !(fence && d < want + YONDER)) continue;
        if (this.plan.here(i * CH, j * CH, (i + 1) * CH, (j + 1) * CH)) (soon ? wanted : later).push([d, i, j]);
      }
    }
    wanted.sort((a, b) => b[0] - a[0]);
    this.queue.length = 0;
    for (const w of wanted) this.queue.push(w[1], w[2]);
    later.sort((a, b) => b[0] - a[0]);
    this.yonder.length = 0;
    for (const w of later) this.yonder.push(w[1], w[2]);
  }

  /** Told about every chunk as soon as its things are there, and before anybody sees them. */
  arrived: (chunk: Chunk) => void = () => undefined;

  private load(cx: number, cz: number): void {
    for (const q of this.land.damsAt(cx, cz)) this.regulate(q);
    for (const q of this.land.fairsAt(cx, cz)) if (this.fair?.id !== q.id && !(this.fair && this.nearer(this.fair, q))) this.fair = q;
    for (const q of this.land.padsAt(cx, cz)) if (this.pad?.id !== q.id && !(this.pad && this.nearer(this.pad, q))) this.pad = q;
    for (const q of this.land.mallsAt(cx, cz)) if (this.mall?.id !== q.id && !(this.mall && this.nearer(this.mall, q))) this.mall = q;
    for (const q of this.land.officesAt(cx, cz)) this.offices.set(q.id, q);
    for (const q of this.land.arenasAt(cx, cz)) if (this.arena?.id !== q.id && !(this.arena && this.nearer(this.arena, q))) this.arena = q;
    for (const q of this.land.zoosAt(cx, cz)) if (this.zoo?.id !== q.id && !(this.zoo && this.nearer(this.zoo, q))) this.zoo = q;
    for (const q of this.land.oddsAt(cx, cz)) {
      const old = this.odds[q.kind];
      if (old?.id !== q.id && !(old && this.nearer(old, q))) this.odds[q.kind] = q;
    }
    const key = chunkKey(cx, cz);
    const data = this.kept.get(key) ?? this.cutter.cut(cx, cz);
    this.kept.delete(key);
    const chunk: Chunk = { key, cx, cz, data, objs: [], halts: [], herd: [], marks: [] };
    this.chunks.set(key, chunk);
    this.stage.chunkAdded(chunk);
    const bits = this.taken.get(key);
    if (bits) {
      // Back to the end of the queue: the chunks visited longest ago are forgotten first.
      this.taken.delete(key);
      this.taken.set(key, bits);
    }
    this.furnish(chunk, data.items, bits);
    this.furnish(chunk, this.extras(data), bits);
    this.arrived(chunk);
    if (bits) data.items.forEach((it, i) => SEATS.has(it.arch.key) && !chunk.objs[i] && this.unseat(it.x, it.z));
    for (const s of data.signals) this.lamps.set(s.node.id * 8 + s.arm, { chunk, item: s.item });
    for (const s of data.stops) {
      if (!chunk.objs[s.item]) continue;
      // Between the kerb and the shelter. Traffic keeps right, so that side of the line runs with it.
      const b = this.cutter.bays(s.line).find((q) => q.side === s.side) ?? null;
      // On the platform of a real city, where it is wide enough to stand on.
      const raised = s.tram ? platformOf(s.line, s.s) : null;
      const o = s.side * (b?.island ? front(s.line, b) + WAIT : raised && !raised.narrow ? raised.from + WAIT_AT : s.line.half + WALK * 0.36);
      const [x, z, dx, dz] = along(s.line.pts, s.s);
      chunk.halts.push(new Halt(chunk, s.tram ? 'tram' : 'bus', s.item, s.side, x - dz * o, z + dx * o, dx, dz, 6, s.side > 0 ? s.s : s.line.length - s.s, s.line, 0, b, raised && !raised.narrow && !b?.island ? (raised.slabs * SLAB_LONG) / 2 : 0));
    }
    for (const s of data.platforms) {
      if (!chunk.objs[s.item]) continue;
      // The queue stands where the carriages will be, behind the locomotive.
      const [x, z, dx, dz] = along(s.line.pts, s.s - s.side * QUEUE);
      const o = s.side * 6.1;
      chunk.halts.push(new Halt(chunk, 'rail', s.item, s.side, x - dz * o, z + dx * o, dx, dz, 12, s.side > 0 ? s.s : s.line.length - s.s, s.line, s.way && s.way + s.side * QUEUE));
    }
  }

  /** Is the first of them closer to the hole than the other one? */
  private nearer(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    const { x, z } = this.home;
    return Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z);
  }

  /** Looks after the water of a dam, before anything is put down there. */
  private regulate(q: Dam): void {
    const { dam, land } = this;
    if (dam?.id === q.id || (dam && this.nearer(dam, q))) return;
    this.dam = q;
    land.pool = poolOf(q, partsOf(q).some(([key, a, d]) => key === 'damwall' && this.gone(key, ...spotOf(q, a, d))) ? WATER : DRY);
  }

  /** Has the thing of this kind that the plan has put here been taken from the city? */
  gone(key: ArchKey, x: number, z: number): boolean {
    const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
    const bits = this.taken.get(chunkKey(cx, cz));
    if (!bits) return false;
    const items = this.chunks.get(chunkKey(cx, cz))?.data.items ?? this.cutter.cut(cx, cz).items;
    const i = items.findIndex((it) => it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1);
    return i >= 0 && (bits[i >> 3]! & (1 << (i & 7))) !== 0;
  }

  /** Puts things into a chunk, except those that were taken from it. Their numbers go on from those before. */
  private furnish(chunk: Chunk, items: readonly Item[], bits: Uint8Array | undefined): void {
    // Snowmen need snow. Once it has melted, winter is over for them.
    const melted = !this.snowy(chunk.data);
    for (const it of items) {
      const i = chunk.objs.length;
      // It keeps its number, so that runs of before still find everything else, also those that took it.
      if (it.mark) {
        this.mark(chunk, it);
        chunk.objs.push(null);
        continue;
      }
      if ((melted && it.arch === ARCH.snowman) || (bits && bits[i >> 3]! & (1 << (i & 7)))) {
        chunk.objs.push(null);
        continue;
      }
      const o = this.stand(chunk, it, i, items);
      chunk.objs.push(o);
      if (!o) continue;
      if (it.roam === undefined) {
        this.solids.add(o);
        continue;
      }
      chunk.herd.push(i);
      if (it.arch.cat !== 'vehicles') continue;
      // Somebody is at the wheel, so the lamps are on.
      o.riders = 1;
      this.stage.moved(o);
    }
  }

  /**
   * A barrier of the border, or a buoy with the floats that link it to the next ones. The buoys are drawn a little
   * outside of the line, or the rim of a hole that slides along it would run through them.
   */
  private mark(chunk: Chunk, it: Item): void {
    const add = (x: number, z: number, sx: number, sy: number, tint: number): void => void chunk.marks.push(this.spawn(it.arch, x, z, it.yaw, sx, sy, sx, tint, State.Still));
    if (it.arch !== ARCH.buoy) return add(it.x, it.z, it.sx, it.sy, it.tint);
    const [sin, cos] = [Math.sin(it.yaw), Math.cos(it.yaw)];
    const [x, z] = [it.x - sin * OUTSIDE, it.z - cos * OUTSIDE];
    add(x, z, BUOYED, BUOYED, it.tint);
    // Halfway to the next buoy each way, red and white in turn like the barriers.
    for (let k = -3; k <= 4; k++) {
      if (k === 0) continue;
      const [fx, fz] = [x + cos * k * FLOATS, z - sin * k * FLOATS];
      if (this.land.ground(fx, fz) < -0.2 && !this.land.deck(fx, fz)) add(fx, fz, 0.5, 0.3, k % 2 ? 0xffffff : it.tint);
    }
  }

  /** Puts one thing in its place, or nobody when they are asleep at home. `items`: what it stands among. */
  private stand(chunk: Chunk, it: Item, i: number, items: readonly Item[] = chunk.data.items): Obj | null {
    const folk = it.arch.cat === 'people';
    // From the place alone, so that the same person stands there next time.
    const look = folk ? hash(this.seed, Math.round(it.x * 8), Math.round(it.z * 8), 41) : 0;
    if (it.folk?.day && this.night > 0.5 && look % 8 !== 0) return null;
    if (it.busy && it.busy[1] >= crowdAt(it.busy[0], this.hour)) return null;
    const base = it.on ? (chunk.objs[i - 1] ?? null) : null;
    // The house is gone, and its sign fell with it.
    if (it.on && !base) return null;
    const sag = it.hung ? this.wires.sag(it) : null;
    const o = this.spawn(sag?.arch ?? it.arch, it.x, it.z, it.yaw + (sag?.turn ?? 0), it.sx, it.sy, it.sz, it.tint, base ? State.Aloft : State.Still, it.fronts);
    o.base = base;
    if (base) base.top = o;
    o.riders = it.riders ?? 0;
    o.keepsake = it.keepsake ?? false;
    // Nobody drives what is parked, not even when people live in it.
    o.idle = it.roam === undefined && it.arch.cat === 'vehicles';
    // A bird comes right after its post. Without the post it is on the water.
    if (it.y && !(BIRDS.has(it.arch.key) && !chunk.objs[i - 1])) {
      o.y = it.y;
      this.stage.moved(o);
    }
    o.chunk = chunk;
    o.index = i;
    if (it.arch === ARCH.containership) this.liners.push(o);
    if (folk) {
      o.look = look;
      cast(o, this.cutter.areaAt(o.x, o.z) ?? 'suburbs', 0, it.folk?.role, true, this.weather.cold, it.folk?.act, this.steep(o.x, o.z));
      if (it.folk?.held !== undefined) o.held = HOLD[it.folk.held];
      else serve(o, sellerNear([chunk.data.items, items], o.x, o.z), this.hour, this.weather.cold, this.weather.heat);
      o.act = it.folk?.act ?? Act.Free;
    }
    return o;
  }

  /** Is there open water at this place: no bridge over it, and no ice? */
  open(x: number, z: number): boolean {
    return this.land.surface(x, z) === this.land.tide(x, z) && !this.frozen(x, z);
  }

  /** Does the land slope too much here for somebody on wheels? */
  steep(x: number, z: number): boolean {
    this.land.slope(x, z);
    return Math.hypot(this.land.gx, this.land.gz) > STEEP;
  }

  /** Who sells food close to a place, by what stands in its chunk and has not been eaten. */
  sellerAt(x: number, z: number): Seller | undefined {
    const c = this.chunkAt(x, z);
    return c && sellerNear([c.objs], x, z);
  }

  /** Is this place on the ice of a lake? */
  frozen(x: number, z: number): boolean {
    return iceAt(this.weather, x, z) >= FROZEN && this.land.surface(x, z) === this.land.tide(x, z) && this.land.still(x, z) === 1;
  }

  /**
   * What the season adds to a chunk: the season in which it was first seen, so that no stalls are put up on ground that
   * has been there without them. What melts is left out later on, see `furnish`.
   */
  private extras(data: Tile): Item[] {
    const key = chunkKey(data.cx, data.cz);
    const season = seasonAt(this.weather.year);
    const as = this.dressed.get(key) ?? SEASONS.indexOf(this.snowy(data) ? 'winter' : season === 'winter' ? 'spring' : season) * 4 + SEASONS.indexOf(season);
    const out = dress(data, this.cutter, SEASONS[as >> 2]!, SEASONS[as & 3]!);
    // Only where there is something to remember. The chunks seen longest ago are forgotten first.
    if (out.length > 0) {
      this.dressed.delete(key);
      this.dressed.set(key, as);
      if (this.dressed.size > DRESSED) this.dressed.delete(this.dressed.keys().next().value!);
    }
    // Last of all, so that everything else has the same number as in a year without events.
    return this.feast ? [...out, ...furnishFeast(data, this.cutter, this.feast, out)] : out;
  }

  private snowy(data: Tile): boolean {
    const x = (data.cx + 0.5) * CH;
    const z = (data.cz + 0.5) * CH;
    return snowAt(this.weather, x, this.land.ground(x, z), z) > 0.5;
  }

  /** Leaves out what an event would put within `r` metres. Only before the first chunk is loaded: a run begins in the open. */
  vacate(x: number, z: number, r: number): void {
    if (!this.feast) return;
    for (let cx = Math.floor((x - r) / CH); cx <= Math.floor((x + r) / CH); cx++) {
      for (let cz = Math.floor((z - r) / CH); cz <= Math.floor((z + r) / CH); cz++) {
        const key = chunkKey(cx, cz);
        const data = this.kept.get(key) ?? this.cutter.cut(cx, cz);
        this.kept.set(key, data);
        const extras = this.extras(data);
        const of = data.items.length + extras.length;
        extras.forEach((it, k) => it.keepsake && Math.hypot(it.x - x, it.z - z) < r && this.forfeit({ key, index: data.items.length + k, of }));
      }
    }
  }

  /** Swaps the things of the season in all loaded chunks at once. Only while nobody is playing: it happens in view. */
  redress(): void {
    this.dressed.clear();
    for (const c of this.chunks.values()) {
      const first = c.data.items.length;
      for (const o of c.objs.splice(first)) {
        if (!o) continue;
        o.chunk = null;
        o.index = -1;
        this.destroy(o);
      }
      this.furnish(c, this.extras(c.data), this.taken.get(c.key));
      for (const o of c.objs) if (o && o.arch.cat === 'people') chill(o, this.weather.cold);
    }
  }

  private unload(c: Chunk): void {
    this.chunks.delete(c.key);
    for (const h of c.halts) h.gone = true;
    for (const s of c.data.signals) this.lamps.delete(s.node.id * 8 + s.arm);
    for (const o of c.objs) {
      if (!o) continue;
      this.depart(o);
      this.solids.remove(o);
      o.chunk = null;
      o.index = -1;
      o.state = State.Gone;
      this.stage.removed(o);
      this.pool.push(o);
    }
    for (const o of c.marks) {
      o.state = State.Gone;
      this.stage.removed(o);
      this.pool.push(o);
    }
    this.stage.chunkRemoved(c);
  }
}
