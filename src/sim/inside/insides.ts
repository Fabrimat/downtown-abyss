/**
 * Between the city and the rooms: who gets in and how, which building may not be taken in the meantime, and what
 * is kept of each of them. While somebody is inside the city does not move, see Game.update.
 */
import { canSwallow } from '../rules';
import { KEYS, PARTS } from '../plan/offices';
import { siteOf } from '../plan/site';
import { State, type Obj } from '../world';
import type { Game } from '../game';
import { INTERIORS } from './layout';
import { INSIDE, THINGS } from './numbers';
import { Room, type KeptRoom, type RoomEvent, type Visitor } from './room';

/** `t` from 0 to 1, `x` and `z` of the building. */
export interface Ring {
  kind: 'enter' | 'fall';
  t: number;
  /** Seconds since the hole was last where it fills. */
  away: number;
  x: number;
  z: number;
}

export type InsideEvent = 'enter' | 'leave' | 'fall' | RoomEvent;

/** What the game does for this that nobody else may ask of it. */
export interface Host {
  /** How far from its middle the hole takes things without a gulp. */
  pull(): number;
  take(o: Obj): boolean;
  dent(): number;
  setDent(dent: number): void;
  tell(e: InsideEvent, thing: number, points: number): void;
}

const INTERIOR = INTERIORS[KEYS.foundry]!;
/** No two of these buildings are closer than this. */
const APART = 20;

interface Found {
  id: number;
  o: Obj;
  x: number;
  z: number;
}

export class Insides {
  /** Off for the autoplayer: then a building is a building. */
  allowed = true;
  room: Room | null = null;
  me: Visitor | null = null;
  ring: Ring | null = null;
  private readonly rooms = new Map<number, KeptRoom>();
  /** The offices whose building is weakened: all of them, however long ago. */
  private readonly weakened = new Set<number>();
  /** The office of the room, and of the ring. */
  private at = 0;
  private ringAt = 0;
  /** The office that was just left: not again before the hole has been out from under it. */
  private spent: number | null = null;
  /** Where the building stands whose time is up. Nothing holds it any more. */
  private falling: { x: number; z: number } | null = null;

  constructor(
    private readonly game: Game,
    private readonly host: Host,
  ) {}

  private get on(): boolean {
    return this.allowed && !this.game.plan.fence;
  }

  /** May this not be taken from outside? */
  holds(o: Obj): boolean {
    const { falling } = this;
    return o.arch.key === KEYS.foundry && this.on && !(falling && Math.hypot(o.x - falling.x, o.z - falling.z) < APART);
  }

  /** The share of the building of an office that has gone. */
  share(at: number): number {
    if (this.room && this.at === at) return this.room.share;
    const kept = this.rooms.get(at);
    return kept ? new Room(INTERIOR, at, kept).share : 0;
  }

  weak(at: number): boolean {
    if (this.room && this.at === at) return this.room.weak;
    return this.weakened.has(at);
  }

  /** Where a weakened building still stands, if one does near the start of the city that is planned. */
  weakSite(): { x: number; z: number } | null {
    if (!this.on) return null;
    const { game } = this;
    for (const q of game.world.offices.values()) {
      if (q.branch !== 'foundry' || !this.weak(q.id)) continue;
      const [x, z] = siteOf(q, ...PARTS.branch);
      if (game.department.standing(KEYS.foundry, x, z)) return { x, z };
    }
    return null;
  }

  /** Looks what is under the hole, once a step, and lets the ring run. */
  watch(dt: number): void {
    if (!this.on) {
      this.ring = null;
      return;
    }
    const { game } = this;
    const found = this.below();
    if (this.spent !== null && found?.id !== this.spent) this.spent = null;
    const weak = !!found && this.weak(found.id);
    const fits =
      !!found && (weak || this.spent !== found.id) && canSwallow(found.o.need, game.hole.r, game.bite) &&
      !game.fasting && game.stun <= 0 && game.stuck <= 0 && !game.choice && !game.verdict && !game.over;
    let { ring } = this;
    if (fits) {
      const kind = weak ? 'fall' : 'enter';
      if (!ring || ring.kind !== kind || this.ringAt !== found.id) {
        ring = this.ring = { kind, t: 0, away: 0, x: found.x, z: found.z };
        this.ringAt = found.id;
      }
      ring.away = 0;
      ring.t = Math.min(1, ring.t + dt / INSIDE[kind]);
    } else if (ring) {
      ring.away += dt;
      ring.t -= (INSIDE.back * dt) / INSIDE[ring.kind];
      if (ring.t <= 0 || ring.away >= INSIDE.away - 1e-6) this.ring = null;
      return;
    }
    // A hair less, for ninety steps of a thirtieth are not quite three.
    if (!fits || !ring || ring.t < 1 - 1e-6) return;
    if (ring.kind === 'enter') this.enter(found.id);
    else this.bring(found);
  }

  /** A step inside, which is all that happens then. */
  run(dt: number, ix: number, iz: number): void {
    const room = this.room!;
    const me = this.me!;
    me.ix = ix;
    me.iz = iz;
    room.update(dt, [me], this.game.tuning, (e, thing) => {
      let points = 0;
      if (e === 'eaten') {
        const { kind } = room.things[thing]!;
        points = this.game.reward(kind === 'boss' ? INSIDE.boss : THINGS[kind].w * INSIDE.points);
      } else if (e === 'all') points = this.game.reward(room.swept);
      this.host.tell(e, thing, points);
    });
    if (me.out) this.leave();
  }

  /** The dent of the hole in the city, as it would be if one left now. */
  dented(): number {
    const dent = this.host.dent();
    return this.me ? Math.max(dent, Math.min(INSIDE.dent, dent + this.me.hurt * INSIDE.hurt)) : dent;
  }

  freeze(): KeptRoom[] {
    const all = new Map(this.rooms);
    if (this.room) {
      all.delete(this.at);
      all.set(this.at, this.room.freeze());
    }
    const full = [...all.values()].slice(-INSIDE.remembered);
    // Weakened ones that have no record saying so: only the flag, under a hall that there never was.
    const flags = [...this.weakened].filter((at) => !full.some((k) => k.at === at && k.weak));
    return [...flags.map((at) => ({ at, v: 0, gone: '', weak: true })), ...full];
  }

  thaw(list: readonly KeptRoom[]): void {
    this.rooms.clear();
    this.weakened.clear();
    for (const k of list) this.keep(k);
  }

  private keep(k: KeptRoom): void {
    if (k.weak) this.weakened.add(k.at);
    if (k.v !== INTERIOR.layout) return;
    // The last one seen is the last one forgotten.
    this.rooms.delete(k.at);
    this.rooms.set(k.at, k);
    if (this.rooms.size > INSIDE.remembered) this.rooms.delete(this.rooms.keys().next().value!);
  }

  private below(): Found | null {
    const { game } = this;
    const { hole } = game;
    for (const q of game.world.offices.values()) {
      if (q.branch !== 'foundry') continue;
      const [x, z] = siteOf(q, ...PARTS.branch);
      if (Math.hypot(x - hole.x, z - hole.z) > hole.r + APART) continue;
      const o = game.department.standing(KEYS.foundry, x, z);
      if (o && o.state === State.Still && game.under(o, this.host.pull())) return { id: q.id, o, x, z };
    }
    return null;
  }

  private enter(at: number): void {
    this.at = at;
    this.room = new Room(INTERIOR, at, this.rooms.get(at));
    this.me = this.room.admit();
    this.ring = null;
    this.host.tell('enter', -1, 0);
  }

  private leave(): void {
    this.host.setDent(this.dented());
    this.keep(this.room!.freeze());
    this.spent = this.at;
    this.me = this.room = null;
    this.host.tell('leave', -1, 0);
  }

  /** The time of a weakened building is up: it goes down like any other. */
  private bring({ o, x, z }: Found): void {
    if (!this.falling || this.falling.x !== x || this.falling.z !== z) {
      this.falling = { x, z };
      this.host.tell('fall', -1, 0);
    }
    // There may be no room for it just now.
    if (this.host.take(o)) this.ring = null;
  }
}

/** A record of the hall as it is now, checked and with what follows from its bits. Null when it cannot be true. */
function checked(at: number, gone: string): KeptRoom | null {
  const things = INTERIOR.floors.reduce((n, f) => n + f.things.length, 0);
  if (gone.length !== 2 * Math.ceil(things / 8) || !/^[0-9a-f]*$/i.test(gone)) return null;
  // No bits beyond the last thing.
  if (things % 8 && parseInt(gone.slice(-2), 16) >> things % 8) return null;
  const room = new Room(INTERIOR, at, { at, v: INTERIOR.layout, gone, weak: false });
  return room.sound() ? { at, v: INTERIOR.layout, gone, weak: room.weak } : null;
}

/** The rooms of a kept run. A bad one is left out, and never refuses the run. */
export function parseRooms(v: unknown): KeptRoom[] {
  if (!Array.isArray(v)) return [];
  const flags: KeptRoom[] = [];
  const full: KeptRoom[] = [];
  for (const e of v) {
    if (typeof e !== 'object' || e === null) continue;
    const { at, v: layout, gone, weak } = e as Record<string, unknown>;
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(layout) || typeof weak !== 'boolean') continue;
    if (typeof gone !== 'string') continue;
    if (layout === INTERIOR.layout) {
      const k = checked(at as number, gone);
      if (k) full.push(k);
    } else if ((layout as number) < INTERIOR.layout && weak) flags.push({ at: at as number, v: 0, gone: '', weak });
  }
  return [...flags, ...full.slice(-INSIDE.remembered)];
}
