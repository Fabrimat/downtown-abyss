/**
 * The inside of one building while somebody is in it, and what is kept of it. It knows nothing of the city, and it
 * takes a list of visitors and speaks in numbers of things, so that a second one could be in there too.
 */
import { clamp, damp } from '../../core/math';
import type { Source } from '../difficulty';
import type { Floor, Interior, Thing } from './layout';
import { INSIDE, REACH, THINGS } from './numbers';
import { PEOPLE, People } from './people';
import { boxed, keepIn, type Side } from './plan';
import { Sprayer } from './sprayer';

/** A hole in there. `ix` and `iz` are its steering, `eaten` the weight it has taken, `bonus` that of people, `hurt` the seconds it was hit. */
export interface Visitor {
  floor: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  ix: number;
  iz: number;
  eaten: number;
  bonus: number;
  hurt: number;
  out: boolean;
}

/** `all`: what was left has been counted as eaten, see `swept`. `person`: one was swallowed, by the number in `people`. */
export type RoomEvent = 'person' | 'alarm' | 'eaten' | 'open' | 'weak' | 'spray' | 'hit' | 'all';

/** `at`: the office. `v`: the layout the bits belong to. `gone`: hex, one bit a thing. */
export interface KeptRoom {
  at: number;
  v: number;
  gone: string;
  weak: boolean;
  /** Hex, one bit for each of the people. Left out while all of them are there. */
  away?: string;
}

/** How much of its radius a hole keeps between its middle and an outer wall. */
export const HUG = 0.6;

export class Room {
  readonly gone: Uint8Array;
  /** Seconds each thing has had a hole under it, at the width of the start. */
  readonly held: Float32Array;
  readonly sprayer = new Sprayer();
  share = 0;
  open = false;
  weak = false;
  time = 0;
  /** What the things that were counted at the end are worth, before the run's own factors. */
  swept = 0;
  readonly things: readonly Thing[];
  /** Where each thing is now: the last small ones slide. Not kept. */
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  private readonly levels: Uint8Array;
  /** Half of what each thing covers along x and along z. */
  private readonly wide: Float64Array;
  private readonly deep: Float64Array;
  /** The walls of each floor. */
  private readonly sides: readonly (readonly Side[])[];
  private readonly total: number;
  private eaten = 0;
  private staff: People | null = null;

  constructor(
    readonly interior: Interior,
    private readonly at: number,
    private readonly kept?: KeptRoom,
  ) {
    this.things = interior.floors.flatMap((f) => f.things);
    this.sides = interior.floors.map((f) => (f.shell ?? boxed(f.w, f.d)).flat());
    this.levels = Uint8Array.from(interior.floors.flatMap((f, k) => f.things.map(() => k)));
    this.xs = Float64Array.from(this.things, (t) => t.x);
    this.zs = Float64Array.from(this.things, (t) => t.z);
    this.wide = Float64Array.from(this.things, (t) => THINGS[t.kind][t.turn ? 'b' : 'a']);
    this.deep = Float64Array.from(this.things, (t) => THINGS[t.kind][t.turn ? 'a' : 'b']);
    this.gone = new Uint8Array(this.things.length);
    this.held = new Float32Array(this.things.length);
    this.total = this.things.reduce((n, t) => n + THINGS[t.kind].w, 0);
    if (!kept) return;
    // The bits of this hall say whether it is weakened. Of another hall only that is left.
    if (kept.v !== interior.layout) {
      this.weak = kept.weak;
      return;
    }
    if (!/^[0-9a-f]*$/i.test(kept.gone)) return;
    this.things.forEach((t, i) => {
      const byte = parseInt(kept.gone.slice(2 * (i >> 3), 2 * (i >> 3) + 2), 16);
      if (byte & (1 << (i & 7))) this.take(i, t);
    });
    this.open = this.share >= INSIDE.open;
  }

  /** Can this have been played: the boss goes only once the office is open. */
  sound(): boolean {
    const boss = this.things.reduce((n, t, i) => (t.kind === 'boss' && this.gone[i] ? n + THINGS.boss.w : n), 0);
    return !boss || (this.eaten - boss) / this.total >= INSIDE.open;
  }

  /** Those who work there. Made when somebody comes in, for most rooms are only asked how much of them is left. */
  get people(): People {
    if (this.staff) return this.staff;
    const { kept } = this;
    this.staff = new People(this.interior, this.at, this.gone, kept?.v === this.interior.layout ? kept.away : undefined);
    this.staff.watch((i) => this.gone[i] === 1);
    if (this.open) this.staff.unlock();
    return this.staff;
  }

  /** A new visitor, at the start. */
  admit(): Visitor {
    const { x, z } = this.interior.floors[0]!.start;
    return { floor: 0, x, z, vx: 0, vz: 0, r: INSIDE.r, ix: 0, iz: 0, eaten: 0, bonus: 0, hurt: 0, out: false };
  }

  update(
    dt: number,
    visitors: readonly Visitor[],
    tuning: Source['tuning'],
    on: (e: RoomEvent, thing: number, who: Visitor) => void,
  ): void {
    this.time += dt;
    for (const who of visitors) if (!who.out) this.move(dt, who);
    this.sprayer.update(dt, this, visitors, tuning, on);
    if (this.share >= INSIDE.last) this.gather(dt, visitors);
    this.eat(dt, visitors, on);
    this.sweep(visitors, on);
    this.meet(dt, visitors, on);
    for (const who of visitors) {
      const grown = this.grown(who.eaten + who.bonus);
      if (who.r < grown) who.r = Math.min(grown, who.r + INSIDE.heal * dt);
      who.r = clamp(who.r, INSIDE.least, INSIDE.most);
    }
  }

  freeze(): KeptRoom {
    const away = this.staff ? this.staff.freeze() : this.kept?.v === this.interior.layout ? this.kept.away : '';
    let gone = '';
    for (let i = 0; i < this.gone.length; i += 8) {
      let byte = 0;
      for (let k = 0; k < 8; k++) if (this.gone[i + k]) byte |= 1 << k;
      gone += byte.toString(16).padStart(2, '0');
    }
    return { at: this.at, v: this.interior.layout, gone, weak: this.weak, ...(away && { away }) };
  }

  /** How wide a hole is that has taken this weight: most of it comes early, so that a big building is not slow. */
  private grown(eaten: number): number {
    return INSIDE.r + (INSIDE.most - INSIDE.r) * Math.sqrt(Math.min(1, eaten / this.total));
  }

  private take(i: number, t: Thing): number {
    const { w } = THINGS[t.kind];
    this.gone[i] = 1;
    this.staff?.free(i);
    this.eaten += w;
    this.share = this.eaten / this.total;
    if (t.kind === 'boss') this.weak = true;
    return w;
  }

  /** People are a bonus: a hole grows a little by them, but the share of the building does not. */
  private meet(dt: number, visitors: readonly Visitor[], on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    if (!this.interior.crews) return;
    const { people } = this;
    if (this.open) people.unlock();
    people.update(dt, visitors, (i, k) => {
      const by = visitors[k]!;
      by.r = Math.min(INSIDE.most, by.r + this.grown(by.eaten + by.bonus + PEOPLE.w) - this.grown(by.eaten + by.bonus));
      by.bonus += PEOPLE.w;
      on('person', i, by);
    }, () => on('alarm', -1, visitors[0]!));
  }

  private move(dt: number, who: Visitor): void {
    const floor: Floor = this.interior.floors[who.floor]!;
    const push = Math.max(1, Math.hypot(who.ix, who.iz));
    const follow = damp(INSIDE.turn, dt);
    who.vx += ((who.ix / push) * INSIDE.speed - who.vx) * follow;
    who.vz += ((who.iz / push) * INSIDE.speed - who.vz) * follow;
    who.x += who.vx * dt;
    who.z += who.vz * dt;
    // A wide hole goes a little into the wall, or what stands in a corner would be out of its reach.
    keepIn(this.sides[who.floor]!, who, who.r * HUG);
    if (!this.open) this.keepOut(floor, who);
    const { door } = floor;
    if (door && Math.abs(who.x - door.x) < door.half && who.z >= door.z - who.r - 1e-6) who.out = true;
  }

  /** Out of the closed office, the shortest way, and without the speed that leads into it: so it slides along. */
  private keepOut({ vault }: Floor, who: Visitor): void {
    if (!vault) return;
    const cx = clamp(who.x, vault.x0, vault.x1);
    const cz = clamp(who.z, vault.z0, vault.z1);
    const d = Math.hypot(who.x - cx, who.z - cz);
    if (d >= who.r) return;
    let nx: number;
    let nz: number;
    if (d > 0) {
      nx = (who.x - cx) / d;
      nz = (who.z - cz) / d;
      who.x = cx + nx * who.r;
      who.z = cz + nz * who.r;
    } else {
      const left = who.x - vault.x0;
      const right = vault.x1 - who.x;
      const front = vault.z1 - who.z;
      nx = front <= Math.min(left, right) ? 0 : left < right ? -1 : 1;
      nz = nx === 0 ? 1 : 0;
      if (nx < 0) who.x = vault.x0 - who.r;
      else if (nx > 0) who.x = vault.x1 + who.r;
      else who.z = vault.z1 + who.r;
    }
    const into = Math.min(0, who.vx * nx + who.vz * nz);
    who.vx -= into * nx;
    who.vz -= into * nz;
  }

  /** The last small things come towards a hole that is near. */
  private gather(dt: number, visitors: readonly Visitor[]): void {
    for (let i = 0; i < this.things.length; i++) {
      if (this.gone[i] || THINGS[this.things[i]!.kind].w > INSIDE.small) continue;
      for (const who of visitors) {
        if (who.out || who.floor !== this.levels[i]) continue;
        const dx = who.x - this.xs[i]!;
        const dz = who.z - this.zs[i]!;
        const d = Math.hypot(dx, dz);
        if (d > who.r + INSIDE.reach || d === 0) continue;
        const step = Math.min(d, INSIDE.slide * dt) / d;
        this.xs[i] = this.xs[i]! + dx * step;
        this.zs[i] = this.zs[i]! + dz * step;
        break;
      }
    }
  }

  /** Almost nothing left: nobody has to hunt for it. */
  private sweep(visitors: readonly Visitor[], on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    if (this.share <= INSIDE.all || this.share >= 1) return;
    const who = visitors.find((v) => !v.out);
    if (!who) return;
    this.swept = 0;
    this.things.forEach((t, i) => {
      if (this.gone[i]) return;
      const w = this.take(i, t);
      who.eaten += w;
      this.swept += t.kind === 'boss' ? INSIDE.boss : w * INSIDE.points;
    });
    on('all', -1, who);
  }

  private eat(dt: number, visitors: readonly Visitor[], on: (e: RoomEvent, thing: number, who: Visitor) => void): void {
    const { gone, held, levels, xs, zs, wide, deep } = this;
    // Two thousand things a step, nearly all of them far away: those cost two comparisons and no more.
    for (let i = 0; i < gone.length; i++) {
      if (gone[i]) continue;
      let by: Visitor | null = null;
      for (const who of visitors) {
        if (who.out || who.floor !== levels[i] || (by && who.r <= by.r)) continue;
        const far = who.r * REACH;
        const dx = Math.max(0, Math.abs(who.x - xs[i]!) - wide[i]!);
        if (dx >= far) continue;
        const dz = Math.max(0, Math.abs(who.z - zs[i]!) - deep[i]!);
        if (dx * dx + dz * dz < far * far) by = who;
      }
      if (!by) {
        if (held[i]! > 0) held[i] = Math.max(0, held[i]! - dt);
        continue;
      }
      const t = this.things[i]!;
      const hold = t.thick ? INSIDE.thick * clamp((INSIDE.strong - by.r) / (INSIDE.strong - INSIDE.r), 0, 1) : THINGS[t.kind].hold;
      held[i] = held[i]! + (t.kind === 'sprayer' ? dt : (dt * by.r) / INSIDE.r);
      // A hair less, for thirty steps of a thirtieth are not quite one.
      if (held[i]! < hold - 1e-4) continue;
      const weak = this.weak;
      const w = this.take(i, t);
      by.r = Math.min(INSIDE.most, by.r + this.grown(by.eaten + by.bonus + w) - this.grown(by.eaten + by.bonus));
      by.eaten += w;
      on('eaten', i, by);
      if (!this.open && this.share >= INSIDE.open) {
        this.open = true;
        on('open', i, by);
      }
      if (this.weak && !weak) on('weak', i, by);
    }
  }
}
