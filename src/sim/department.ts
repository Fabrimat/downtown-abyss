/**
 * The Department can be closed. Without its motor pool it has few mixers, without its heliport the helicopter comes late,
 * and without its foundry the corks run out. Only then can the hole take the headquarters, one building at a time,
 * four in all. After that nobody hunts the hole any more, and the player decides whether the
 * run is complete or goes on.
 *
 * What is gone stays gone however far away one is, so unlike at the other places it is kept with the run.
 */
import { Offices } from './office-state';
import type { ArchKey } from './archetypes';
import { BRANCHES, KEYS, PARTS, type Branch, type Office, type Posted } from './plan/offices';
import { siteOf } from './plan/site';
import { CH } from './terrain';
import type { Chunk, Obj, World } from './world';

/** The colours in which the Department sends its things. The models are white where these belong. */
export const DEPARTMENT = {
  mixer: 0xf08a2c,
  lid: 0xf0b63c,
  crawler: 0xf2a03a,
  stake: 0xf2703a,
} as const;

/** `branch`: an office is gone. `stand`: the headquarters are hit for the first time, or again after a while. `part`: one of its buildings is gone. `closed`: the last one is. */
export type DepartmentEvent = 'branch' | 'stand' | 'part' | 'closed';

export interface DepartmentHooks {
  department(e: DepartmentEvent, x: number, z: number, branch: Branch | null): void;
}

/** What is kept with a run. */
export interface Closed {
  gone: Branch[];
  /** Block ids of the actual losses, branches then bureau parts. Absent in old saves. */
  sites?: number[];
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
const HEADQUARTERS = new Set<string>(PARTS.bureau.map(([key]) => key));
const PLACES = [...BRANCHES, null];
const ALL = 2 ** BUILDINGS - 1;
/** How often the buildings are looked for. */
const LOOK = 0.25;

/** Attention during the last stand: with a cork, without one, and for those who have no hunger to fear. */
export const FURY = { cork: 5, none: 4, relaxed: 3 } as const;

export class Department {
  readonly battles = new Offices();
  private parts = 0;
  private sites: number[] = [];
  /** Seconds left of the last stand. */
  stand = 0;
  asked = false;
  private look = 0;

  constructor(
    private readonly world: World,
    private readonly hooks: DepartmentHooks,
    private readonly relaxed: boolean,
  ) {
    world.arrived = (c) => this.raze(c);
  }

  get attacking(): boolean {
    return this.stand > 0 || PLACES.some((b) => {
      const state = this.battles.state(b);
      return state === 'alarmed' || state === 'fighting';
    });
  }

  /** Is this branch office gone? */
  without(b: Branch): boolean {
    return this.battles.state(b) === 'won';
  }

  /** How many of the branch offices are gone, and of the buildings of the headquarters. */
  get offices(): number {
    let n = 0;
    for (const b of BRANCHES) if (this.without(b)) n++;
    return n;
  }

  get locked(): boolean {
    return !this.closed && this.offices < BRANCHES.length;
  }

  protects(key: string): boolean {
    return HEADQUARTERS.has(key) && this.locked;
  }

  get buildings(): number {
    let n = 0;
    for (let k = 0; k < BUILDINGS; k++) if (this.parts & (1 << k)) n++;
    return n;
  }

  get closed(): boolean {
    return this.parts === ALL;
  }

  /** The buildings of an office that still have to go. */
  standingAt(q: Pick<Office, 'branch'>): ArchKey[] {
    if (q.branch) return this.without(q.branch) ? [] : [KEYS[q.branch]];
    return PARTS.bureau.flatMap(([key], k) => (this.parts & (1 << k) ? [] : [key]));
  }

  /** The least attention there is right now. */
  get fury(): number {
    if (this.stand <= 0 || this.closed) return 0;
    return this.relaxed ? FURY.relaxed : this.without('foundry') ? FURY.none : FURY.cork;
  }

  freeze(): Closed {
    return { ...(this.sites.length ? { sites: [...this.sites] } : {}), gone: BRANCHES.filter((b) => this.without(b)), parts: this.parts, stand: this.stand, asked: this.asked };
  }

  thaw(c: Closed): void {
    for (const b of c.gone) this.battles.alarm(b);
    this.sites = c.sites?.slice() ?? [];
    this.parts = c.parts;
    if (this.closed) this.battles.alarm(null);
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
    if (this.offices === 0 && this.parts === 0) return;
    const clear = (q: Office, slot: number, key: string, x: number, z: number): void => {
      if (!this.lostAt(slot, q)) return;
      if (Math.floor(x / CH) !== c.cx || Math.floor(z / CH) !== c.cz) return;
      const o = this.standing(key, x, z);
      if (o) this.world.destroy(o);
    };
    for (const q of this.world.offices.values()) {
      if (q.branch) {
        if (this.without(q.branch)) clear(q, BRANCHES.indexOf(q.branch), KEYS[q.branch], ...siteOf(q, ...PARTS.branch));
      } else PARTS.bureau.forEach(([key, a, b], k) => this.parts & (1 << k) && clear(q, BRANCHES.length + k, key, ...siteOf(q, a, b)));
    }
  }

  /** Did a branch office fall at this very place, not at one of another group? */
  fell(q: Posted): boolean {
    return !!q.branch && this.without(q.branch) && this.lostAt(BRANCHES.indexOf(q.branch), q);
  }

  private lostAt(slot: number, q: Posted): boolean {
    // A real city has one group only.
    if (this.world.plan.fence) return true;
    const id = this.sites[slot];
    // Before there were groups every loss was in the original town.
    return id ? id === q.id : Math.hypot(q.x, q.z) <= 4000;
  }

  private remember(slot: number, q: Office): void {
    while (this.sites.length <= slot) this.sites.push(0);
    this.sites[slot] = q.id;
  }

  private visit(q: Office, b: Branch): void {
    const [x, z] = siteOf(q, ...PARTS.branch);
    if (this.without(b) || this.standing(KEYS[b], x, z) !== null) return;
    this.remember(BRANCHES.indexOf(b), q);
    this.battles.alarm(b);
    this.hooks.department('branch', x, z, b);
  }

  private inspect(q: Office): void {
    for (let k = 0; k < BUILDINGS; k++) {
      const [key, a, b] = PARTS.bureau[k]!;
      const [x, z] = siteOf(q, a, b);
      if (this.parts & (1 << k) || this.standing(key, x, z) !== null) continue;
      this.remember(BRANCHES.length + k, q);
      this.parts |= 1 << k;
      if (this.closed) {
        this.battles.alarm(null);
        this.stand = 0;
        return this.hooks.department('closed', x, z, null);
      }
      const began = this.stand <= 0;
      this.stand = this.relaxed ? MILD : STAND;
      this.hooks.department('part', x, z, null);
      if (began) this.hooks.department('stand', x, z, null);
    }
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
      if (!q.branch && this.locked) continue;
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
  const { gone, parts, stand, asked, sites } = v as Record<string, unknown>;
  if (!Array.isArray(gone) || !gone.every((b) => (BRANCHES as readonly unknown[]).includes(b))) return null;
  if (!whole(parts, ALL) || typeof asked !== 'boolean') return null;
  if (typeof stand !== 'number' || !(stand >= 0 && stand <= STAND)) return null;
  if (sites !== undefined && (!Array.isArray(sites) || sites.length > BRANCHES.length + BUILDINGS || !sites.every(Number.isSafeInteger))) return null;
  return { ...(sites ? { sites: [...sites] } : {}), gone: [...new Set(gone as Branch[])], parts, stand, asked };
}
