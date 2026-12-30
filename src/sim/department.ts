/**
 * The Department can be closed. Without its motor pool it has few mixers, without its heliport the helicopter comes late,
 * and without its foundry the corks run out. Whoever begins with the headquarters gets everything that is left at once,
 * until all four of its buildings are gone. After that nobody hunts the hole any more, and the player decides whether the
 * run is complete or goes on.
 *
 * What is gone stays gone however far away one is, so unlike at the other places it is kept with the run.
 */
import { BRANCHES, KEYS, PARTS, type Branch, type Office } from './plan/offices';
import { siteOf } from './plan/site';
import { CH } from './terrain';
import type { Chunk, Obj, World } from './world';

/** The colours in which the Department sends its things. The models are white where these belong. */
export const DEPARTMENT = {
  mixer: 0xf08a2c,
  lid: 0xf0b63c,
  crawler: 0xf2a03a,
  stake: 0xf2703a,
  /** In a shared city: the trucks of a site, the vans that keep friends away, and their fences. */
  site: 0xf2a03a,
  guard: 0xf2703a,
} as const;

/** `branch`: an office is gone. `stand`: the headquarters are hit for the first time, or again after a while. `part`: one of its buildings is gone. `closed`: the last one is. */
export type DepartmentEvent = 'branch' | 'stand' | 'part' | 'closed';

export interface DepartmentHooks {
  department(e: DepartmentEvent, x: number, z: number, branch: Branch | null): void;
}

/** What is kept with a run. */
export interface Closed {
  gone: Branch[];
  /** The buildings of the headquarters that are gone, as bits in the order of PARTS. */
  parts: number;
  /** Seconds left of the last stand. */
  stand: number;
  /** Has the player been asked what comes next? */
  asked: boolean;
}

/** Seconds of the last stand after every building that goes. */
export const STAND = 60;
const MILD = 35;
export const BUILDINGS = PARTS.bureau.length;
const ALL = 2 ** BUILDINGS - 1;
/** How often the buildings are looked for. */
const LOOK = 0.25;

/** Attention during the last stand: with a cork, without one, and for those who have no hunger to fear. */
export const FURY = { cork: 5, none: 4, relaxed: 3 } as const;

export class Department {
  private readonly lost = new Set<Branch>();
  private parts = 0;
  /** Seconds left of the last stand. */
  stand = 0;
  asked = false;
  /** Was the place that is told about gone before this page had seen it? */
  found = false;
  private look = 0;
  /** What this page has seen standing. */
  private readonly seen = new Set<string>();

  constructor(
    private readonly world: World,
    private readonly hooks: DepartmentHooks,
    private readonly relaxed: boolean,
    /** In a shared city a friend may have been there long ago. That is no reason for a last stand here. */
    private readonly shared = false,
  ) {
    world.arrived = (c) => this.raze(c);
  }

  /** Is this branch office gone? */
  without(b: Branch): boolean {
    return this.lost.has(b);
  }

  /** How many of the branch offices are gone, and of the buildings of the headquarters. */
  get offices(): number {
    return this.lost.size;
  }
  get buildings(): number {
    let n = 0;
    for (let k = 0; k < BUILDINGS; k++) if (this.parts & (1 << k)) n++;
    return n;
  }

  get closed(): boolean {
    return this.parts === ALL;
  }

  /** The least attention there is right now. */
  get fury(): number {
    if (this.stand <= 0 || this.closed) return 0;
    return this.relaxed ? FURY.relaxed : this.lost.has('foundry') ? FURY.none : FURY.cork;
  }

  freeze(): Closed {
    return { gone: [...this.lost], parts: this.parts, stand: this.stand, asked: this.asked };
  }

  thaw(c: Closed): void {
    for (const b of c.gone) this.lost.add(b);
    this.parts = c.parts;
    this.stand = c.stand;
    this.asked = c.asked;
  }

  update(dt: number): void {
    this.stand = Math.max(0, this.stand - dt);
    if ((this.look -= dt) > 0) return;
    this.look = LOOK;
    for (const q of this.world.offices.values()) {
      if (q.branch) this.visit(q, q.branch);
      else if (!this.closed) this.inspect(q);
    }
  }

  /** The city forgets after a long journey what was eaten. What is closed stays closed all the same. */
  private raze(c: Chunk): void {
    if (this.lost.size === 0 && this.parts === 0) return;
    const clear = (key: string, x: number, z: number): void => {
      if (Math.floor(x / CH) !== c.cx || Math.floor(z / CH) !== c.cz) return;
      const o = this.standing(key, x, z);
      if (o) this.world.destroy(o);
    };
    for (const q of this.world.offices.values()) {
      if (q.branch) {
        if (this.lost.has(q.branch)) clear(KEYS[q.branch], ...siteOf(q, ...PARTS.branch));
      } else PARTS.bureau.forEach(([key, a, b], k) => this.parts & (1 << k) && clear(key, ...siteOf(q, a, b)));
    }
  }

  private visit(q: Office, b: Branch): void {
    const [x, z] = siteOf(q, ...PARTS.branch);
    if (this.lost.has(b) || !this.gone(KEYS[b], x, z)) return;
    this.lost.add(b);
    this.hooks.department('branch', x, z, b);
  }

  private inspect(q: Office): void {
    for (let k = 0; k < BUILDINGS; k++) {
      const [key, a, b] = PARTS.bureau[k]!;
      const [x, z] = siteOf(q, a, b);
      if (this.parts & (1 << k) || !this.gone(key, x, z)) continue;
      this.parts |= 1 << k;
      if (this.closed) {
        this.stand = 0;
        return this.hooks.department('closed', x, z, null);
      }
      if (this.found) continue;
      const began = this.stand <= 0;
      this.stand = this.relaxed ? MILD : STAND;
      this.hooks.department('part', x, z, null);
      if (began) this.hooks.department('stand', x, z, null);
    }
  }

  /** Is this building gone? Remembers whether it was ever seen here. */
  private gone(key: string, x: number, z: number): boolean {
    const o = this.standing(key, x, z);
    const id = `${key} ${x.toFixed()} ${z.toFixed()}`;
    if (o) this.seen.add(id);
    this.found = this.shared && !this.seen.has(id);
    return o === null;
  }

  /** The building at this place: null if it is gone, and undefined if that part of the city is not there. */
  private standing(key: string, x: number, z: number): Obj | null | undefined {
    const c = this.world.chunkAt(x, z);
    if (!c) return undefined;
    const i = c.data.items.findIndex((it) => it.arch.key === key && Math.abs(it.x - x) < 0.1 && Math.abs(it.z - z) < 0.1);
    return i < 0 ? undefined : (c.objs[i] ?? null);
  }

  /** For the developer tools: takes a branch office, or the next building of the headquarters, out of the run. */
  *targets(): Generator<Obj> {
    for (const q of this.world.offices.values()) {
      const all = q.branch ? [[KEYS[q.branch], ...PARTS.branch] as const] : PARTS.bureau;
      for (const [key, a, b] of all) {
        const o = this.standing(key, ...siteOf(q, a, b));
        if (o) yield o;
      }
    }
  }
}

const whole = (v: unknown, most: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= most;

/** Reads what was kept. Runs from before one could close the Department have nothing, and all of it stands. */
export function parseClosed(v: unknown): Closed | null {
  if (v === undefined) return { gone: [], parts: 0, stand: 0, asked: false };
  if (typeof v !== 'object' || v === null) return null;
  const { gone, parts, stand, asked } = v as Record<string, unknown>;
  if (!Array.isArray(gone) || !gone.every((b) => (BRANCHES as readonly unknown[]).includes(b))) return null;
  if (!whole(parts, ALL) || typeof asked !== 'boolean') return null;
  if (typeof stand !== 'number' || !(stand >= 0 && stand <= STAND)) return null;
  return { gone: [...new Set(gone as Branch[])], parts, stand, asked };
}
