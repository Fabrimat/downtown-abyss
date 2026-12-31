import { defaults, type Source } from './difficulty';
/**
 * What happens at the shopping centre. A field of its glass comes down once one of the two posts below it is gone, or
 * both shops beside it. The first thing that breaks sets off the alarm: people leave, the sprinklers come on, and on the
 * wet floor everything that is loose slides towards the hole. Whoever takes the board in the middle of the hall starts
 * the sale, and for half a minute everything counts double. Once most of the shops are gone the rest cannot stand.
 *
 * As at the other places nothing has to be kept: everything follows from what is missing in the city. The sale and the
 * sprinklers end with the run.
 */
import type { ArchKey } from './archetypes';
import type { People } from './people';
import { BOARD, BROAD, EAVES, FIELD, FIELDS, HALL, POST, POSTS, SHELL, SHOPS, type Mall } from './plan/mall';
import { localOf, siteOf } from './plan/site';
import { State, type Obj, type World } from './world';

/**
 * `glass`: a field of the roof came down. `alarm`: the first damage. `wet`: the sprinklers run. `sale`: everything counts
 * double. `over`: no longer. `creak`: the rest will not stand much longer. `down`: it did not.
 */
export type MallEvent = 'glass' | 'alarm' | 'wet' | 'sale' | 'over' | 'creak' | 'down';

export interface MallHooks {
  mall(e: MallEvent, x: number, z: number): void;
  /** Something is crushed. */
  crushed(o: Obj): void;
  /** Something slides over the wet floor towards the hole, in this direction. False when there is no room for it. */
  slid(o: Obj, dx: number, dz: number): boolean;
}

/** Seconds from the alarm to the water, and how long that runs. */
const PIPES = 3;
export const SPRAY = 24;
/** Seconds that the sale lasts, and what everything counts meanwhile. */
export const SALE = 30;
export const DOUBLE = 2;
/** So many shops have to be gone before the rest gives way, and seconds until it does. */
export const ENOUGH = 8;
export const WARNING = 4;
const PATIENT = 4;
/** Seconds between two things that slide, and how far away from the edge of the hole they may be. */
const SLIP = 0.35;
const RANGE = 26;
/** What stands firmly, or hangs above the floor. */
const FIRM: ReadonlySet<ArchKey> = new Set<ArchKey>(['glassroof', 'glasspost', 'escalator', 'mallfountain', 'saleboard', 'mallend', 'mallgate']);
/** How often the parts are counted. */
const LOOK = 0.25;
/** So close to the place things are looked at. */
const NEAR = 420;

type Target = { x: number; z: number; r: number };

export class Shopping {
  settings: Source = defaults;
  phase: 'none' | 'open' | 'warn' | 'done' = 'none';
  /** Seconds left of the warning before the rest comes down. */
  t = 0;
  /** Seconds left of the sale, and of the water. Before the water comes this is below 0. */
  sale = 0;
  spray = 0;
  /** Which fields of the glass are still there. */
  readonly glass = FIELDS.map(() => true);
  private pipes = 0;
  private alarmed = false;
  private id = NaN;
  private look = 0;
  private seen = false;
  private board = true;
  private next = 0;

  constructor(
    private readonly world: World,
    private readonly people: People,
    private readonly hooks: MallHooks,
    private readonly relaxed: boolean,
  ) {}

  /** What everything counts at the moment. */
  get factor(): number {
    return this.sale > 0 ? DOUBLE : 1;
  }

  /** The block of the last one it has looked at, if the alarm has rung there: nobody goes shopping any more. */
  get shut(): number {
    return this.alarmed ? this.id : NaN;
  }

  update(dt: number, h: Target): void {
    const q = this.world.mall;
    // The sale goes on wherever one takes it.
    if (this.sale > 0 && (this.sale -= dt) <= 0) {
      this.sale = 0;
      this.hooks.mall('over', h.x, h.z);
    }
    if (!q) return;
    if (this.id !== q.id) this.reset(q);
    const [mx, mz] = siteOf(q, 0, HALL);
    if (Math.hypot(mx - h.x, mz - h.z) > NEAR) return;
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      this.inspect(q);
    }
    if (this.pipes > 0 && (this.pipes -= dt) <= 0) {
      this.spray = SPRAY;
      this.hooks.mall('wet', mx, mz);
    }
    if (this.spray > 0) {
      this.spray -= dt / this.settings.tuning.force;
      this.slide(q, dt, h);
    }
    if (this.phase === 'warn' && (this.t -= dt) <= 0) this.fall(q);
  }

  /** Lets the rest of the building give way. For the developer tools. False when there is none nearby. */
  collapse(): boolean {
    const q = this.world.mall;
    if (!q || q.id !== this.id || this.phase !== 'open' || !SHELL.some(([key, a, b]) => this.piece(key, a, b))) return false;
    this.warn(q);
    return true;
  }

  private reset(q: Mall): void {
    this.id = q.id;
    this.phase = 'open';
    this.seen = this.alarmed = false;
    this.board = true;
    this.glass.fill(true);
    this.look = this.t = this.spray = this.pipes = this.next = 0;
  }

  /** What the plan has put at this place: null if it is gone, and undefined if that part of the city is not there. */
  private piece(key: ArchKey, a: number, b: number, y = 0): Obj | null | undefined {
    const [x, z] = siteOf(this.world.mall!, a, b);
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const { items } = c.data;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1 && Math.abs((it.y ?? 0) - y) < 0.1) return c.objs[i] ?? null;
    }
    return null;
  }

  /** Looks what is left. */
  private inspect(q: Mall): void {
    const roof = FIELDS.map((a) => this.piece('glassroof', a, HALL, EAVES));
    const posts = FIELDS.map((a) => POSTS.map((b) => this.piece('glasspost', a + POST, b)));
    const shops = SHOPS.map(([key, a, b]) => this.piece(key, a, b));
    const shell = SHELL.map(([key, a, b]) => this.piece(key, a, b));
    const board = this.piece('saleboard', ...BOARD);
    if (board === undefined || [...roof, ...posts.flat(), ...shops, ...shell].includes(undefined)) {
      this.seen = false;
      return;
    }
    // What was gone already when it came into the picture is no news.
    const news = this.seen;
    this.seen = true;
    if (board === null && this.board && news) {
      this.sale = SALE;
      this.hooks.mall('sale', ...siteOf(q, ...BOARD));
    }
    this.board = board !== null;
    const large = [...SHOPS, ...SHELL];
    const standing = [...shops, ...shell];
    for (let k = 0; k < FIELDS.length; k++) {
      const a = FIELDS[k]!;
      const o = roof[k];
      const beside = large.filter(([, u], i) => u === a && standing[i] !== null).length;
      if (o && (posts[k]!.includes(null) || beside === 0)) this.shatter(q, k, o, news);
      else if (!o && this.glass[k] && news) this.broken(q, k);
      this.glass[k] = this.glass[k]! && o !== null && !posts[k]!.includes(null) && beside > 0;
    }
    const left = shops.filter((o) => o !== null).length;
    if (!this.alarmed && (left < SHOPS.length || this.glass.includes(false) || shell.includes(null))) this.alarm(q, news);
    if (this.phase !== 'open' || SHOPS.length - left < ENOUGH) return;
    if (shell.some((o) => o !== null) || roof.some((o) => o !== null)) return this.warn(q);
    // Nothing is left that could fall. Whoever took the last of it piece by piece has done it all the same.
    this.phase = 'done';
    if (news) this.hooks.mall('down', ...siteOf(q, 0, HALL));
  }

  private shatter(q: Mall, k: number, o: Obj, news: boolean): void {
    this.hooks.crushed(o);
    if (news) this.broken(q, k);
  }

  private broken(q: Mall, k: number): void {
    const a = FIELDS[k]!;
    this.hooks.mall('glass', ...siteOf(q, a, HALL));
    this.clear(q, a - FIELD / 2 - 1, a + FIELD / 2 + 1, HALL - BROAD, HALL + BROAD, false);
  }

  private alarm(q: Mall, news: boolean): void {
    this.alarmed = true;
    if (!news) return;
    this.pipes = PIPES;
    this.hooks.mall('alarm', ...siteOf(q, 0, HALL));
    // Whoever is not close to it walks out, as the signs say.
    this.clear(q, FIELDS[0] - FIELD, FIELDS[5] + FIELD, HALL - BROAD, HALL + BROAD, true);
  }

  private warn(q: Mall): void {
    this.phase = 'warn';
    this.t = (WARNING + (this.relaxed ? PATIENT : 0)) * this.settings.tuning.warning;
    this.hooks.mall('creak', ...siteOf(q, 0, HALL));
    this.clear(q, FIELDS[0] - FIELD, FIELDS[5] + FIELD, HALL - BROAD - 14, HALL + BROAD + 10, false);
  }

  /** Whatever is left of the walls and the glass comes down. */
  private fall(q: Mall): void {
    this.phase = 'done';
    let any = false;
    const crush = (o: Obj | null | undefined): void => {
      if (!o) return;
      any = true;
      this.hooks.crushed(o);
    };
    for (const a of FIELDS) {
      crush(this.piece('glassroof', a, HALL, EAVES));
      for (const b of POSTS) crush(this.piece('glasspost', a + POST, b));
    }
    for (const [key, a, b] of SHELL) crush(this.piece(key, a, b));
    this.glass.fill(false);
    // The hole may have taken all of it during the warning, and then it is just as gone.
    if (any || this.seen) this.hooks.mall('down', ...siteOf(q, 0, HALL));
  }

  /** Everybody between these lines leaves, in order or not. */
  private clear(q: Mall, a0: number, a1: number, b0: number, b1: number, calm: boolean): void {
    for (const o of this.within(q, a0, a1, b0, b1)) if (o.arch.cat === 'people') this.people.startle(o, false, calm);
  }

  /** What stands between these lines, in the city or without a place of its own. */
  private within(q: Mall, a0: number, a1: number, b0: number, b1: number): Obj[] {
    const out: Obj[] = [];
    const look = (o: Obj | null): void => {
      if (!o || o.state !== State.Still) return;
      const [a, b] = localOf(q, o.x, o.z);
      if (a > a0 && a < a1 && b > b0 && b < b1) out.push(o);
    };
    for (const c of this.world.chunks.values()) if (this.world.land.mallsAt(c.cx, c.cz).some((k) => k.id === q.id)) c.objs.forEach(look);
    this.world.strays.forEach(look);
    return out;
  }

  /** One thing after the other loses its hold on the wet floor, the closest first. */
  private slide(q: Mall, dt: number, h: Target): void {
    if ((this.next -= dt) > 0) return;
    this.next = SLIP;
    const [a, b] = localOf(q, h.x, h.z);
    // From behind a wall nothing gets to the hole.
    if (a < FIELDS[0] - FIELD / 2 || a > FIELDS[5] + FIELD / 2 || Math.abs(b - HALL) > BROAD + h.r) return;
    let best: Obj | null = null;
    let most = h.r + RANGE;
    for (const o of this.within(q, FIELDS[0] - FIELD / 2, FIELDS[5] + FIELD / 2, HALL - BROAD, HALL + BROAD)) {
      if (o.arch.cat === 'people' || FIRM.has(o.arch.key) || o.need > h.r * 0.9) continue;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      if (d > most || d < h.r) continue;
      most = d;
      best = o;
    }
    if (best) this.hooks.slid(best, (h.x - best.x) / most, (h.z - best.z) / most);
  }
}

/** So many shops there are. */
export const COUNT = SHOPS.length;
