/**
 * Every number of the game that can be changed. The files report theirs while they load, see
 * `scripts/tuning.ts`: nothing is listed here. A changed value is put in its place right then, so
 * whatever is worked out from it is right as well.
 */
import type { About, Line, When } from '../../scripts/tuning';
import { shelf } from '../shelf';
import { PREFIX, mark } from './session';

export type Value = number | boolean;

export interface Dial {
  /** File, name and way through the table, for example `sim/boats KINDS.tug.pace`. */
  readonly id: string;
  readonly file: string;
  /** The constant or the function it belongs to. */
  readonly of: string;
  /** The rest of its name. */
  readonly name: string;
  readonly doc: string;
  readonly when: When;
  readonly kind: 'number' | 'switch' | 'colour';
  readonly normal: Value;
  /** For a number in a formula: what stands before and after it. */
  readonly line: readonly [string, string] | null;
  /** It has been changed here. Otherwise it is the normal one, or follows from others. */
  mine: boolean;
  read(): Value;
  write(v: Value): void;
  /** Works it out from the others again. */
  readonly sum: (() => Value) | null;
}

export type Values = Record<string, Value>;

const VALUES = `${PREFIX}values`;
const ASIDE = `${PREFIX}aside`;
const TRIAL = `${PREFIX}trial`;

/** Takes only what can be a value. */
export function parseValues(v: unknown): Values {
  const out: Values = {};
  if (typeof v !== 'object' || v === null) return out;
  for (const [id, n] of Object.entries(v)) if (typeof n === 'boolean' || (typeof n === 'number' && Number.isFinite(n))) out[id] = n;
  return out;
}

function stored(key: string): Values {
  try {
    return parseValues(JSON.parse(shelf.read(key) ?? '{}'));
  } catch {
    return {};
  }
}

const filled = (v: Values): boolean => Object.keys(v).length > 0;

/** What a number may be at all, and how far its slider goes. */
export function limits(normal: number): { least: number; most: number; low: number; high: number } {
  const n = Math.abs(normal);
  if (n === 0) return { least: -1000, most: 1000, low: -10, high: 10 };
  return normal > 0 ? { least: 0, most: 100 * n, low: 0, high: 3 * n } : { least: -100 * n, most: 100 * n, low: -3 * n, high: 3 * n };
}

/** The value as it can be used, or null. */
export function checked(d: Pick<Dial, 'kind' | 'normal'>, v: Value): Value | null {
  if (d.kind === 'switch') return typeof v === 'boolean' ? v : null;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (d.kind === 'colour') return v >= 0 && v <= 0xffffff ? Math.round(v) : null;
  const { least, most } = limits(d.normal as number);
  return Math.min(most, Math.max(least, v));
}

/** Names that only count something. */
const COUNTERS: ReadonlySet<string> = new Set(['id', 'v', 'version']);
/** Longer lists of numbers are data, and longer tables are shapes. */
const LONGEST = 24;

const plain = (v: unknown): v is Record<string, unknown> | unknown[] => Array.isArray(v) || (typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype);

/** Names for 0, 1, 2 and so on. Changing one of them mixes things up and tunes nothing. */
function naming(v: Record<string, unknown> | unknown[]): boolean {
  if (Array.isArray(v)) return false;
  const all = Object.values(v);
  return all.length > 2 && new Set(all).size === all.length && all.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < all.length);
}

/** What an entry of a list is called: its own name if it has one. */
function labelOf(entry: unknown, k: number): string {
  if (Array.isArray(entry)) return typeof entry[0] === 'string' ? entry[0] : String(k);
  if (typeof entry !== 'object' || entry === null) return String(k);
  const { id, key, name } = entry as Record<string, unknown>;
  return [id, key, name].find((n): n is string => typeof n === 'string') ?? String(k);
}

class Numbers {
  readonly dials = new Map<string, Dial>();
  /** Values of the last visit that were not taken because the game did not get through its start with them. */
  aside: Values = {};
  /** Told after every change. */
  changed: () => void = () => undefined;
  private readonly values: Values;
  private readonly seen = new WeakSet<object>();
  private readonly sums: Dial[] = [];
  /** Seconds that the last change has worked without trouble, and what was there before it. */
  private proof = Infinity;
  private before: Values = {};

  constructor() {
    this.values = stored(VALUES);
    this.aside = stored(ASIDE);
    const trial = shelf.read(TRIAL);
    if (trial !== null) {
      // The page did not live to say that all is well. Whatever was new then is not tried again.
      shelf.remove(TRIAL);
      const old = stored(VALUES);
      let good: Values = {};
      try {
        good = parseValues(JSON.parse(trial));
      } catch {
        // Then nothing is known to be good.
      }
      this.aside = Object.fromEntries(Object.entries(old).filter(([id, v]) => good[id] !== v));
      this.values = good;
      this.store();
    }
    // With values from last time the start itself is a trial, with none of them as the way out.
    if (filled(this.values)) this.try({});
  }

  /** Called by the changed files for every constant. */
  readonly top = (file: string, name: string, value: unknown, set: ((v: Value) => void) | null, about: About, sum: (() => Value) | null = null): void => {
    if (typeof value === 'number' || typeof value === 'boolean') {
      if (!set) return;
      let now = value;
      this.add({ id: `${file} ${name}`, file, of: name, name: '', about, normal: value, sum, line: null, read: () => now, write: (v) => set((now = v as typeof now)) });
    } else if (plain(value)) this.walk(file, name, '', value, about, 0);
  };

  private walk(file: string, of: string, path: string, table: Record<string, unknown> | unknown[], about: About, depth: number): void {
    if (this.seen.has(table) || depth > 6 || naming(table) || (Array.isArray(table) && table.length > LONGEST && typeof table[0] === 'number')) return;
    this.seen.add(table);
    const at = table as Record<string, unknown>;
    for (const k of Object.keys(table)) {
      const v = at[k];
      if (COUNTERS.has(k)) continue;
      const name = `${path}${path ? '.' : ''}${Array.isArray(table) ? labelOf(v, Number(k)) : k}`;
      if (typeof v === 'number' || typeof v === 'boolean') this.add({ id: `${file} ${of}.${name}`, file, of, name, about, normal: v, sum: null, line: null, read: () => at[k] as Value, write: (n) => void (at[k] = n) });
      else if (plain(v)) this.walk(file, of, name, v, about, depth + 1);
    }
  }

  /** Called by the changed files for the numbers in their formulas. They read them from the list it gives back. */
  readonly lines = (file: string, lines: readonly Line[]): number[] => {
    const list = lines.map((l) => l[0]);
    lines.forEach(([normal, where, before, after, when], k) => {
      this.add({ id: `${file} ${where}() ${normal}`, file, of: `${where}()`, name: '', about: { doc: '', when, hex: false }, normal, sum: null, line: [before, after], read: () => list[k]!, write: (v) => void (list[k] = v as number) });
    });
    return list;
  };

  private add(d: Omit<Dial, 'kind' | 'mine' | 'doc' | 'when'> & { about: About }): void {
    const { about, ...rest } = d;
    if (typeof d.normal === 'number' && !Number.isFinite(d.normal)) return;
    let { id } = d;
    // The same number twice in a function, or two entries of one name.
    for (let n = 2; this.dials.has(id); n++) id = `${d.id} (${n})`;
    const kind = typeof d.normal === 'boolean' ? 'switch' : about.hex && d.normal > 0xffff && Number.isInteger(d.normal) ? 'colour' : 'number';
    const dial: Dial = { ...rest, id, kind, doc: about.doc, when: about.when, mine: false };
    this.dials.set(id, dial);
    if (dial.sum) this.sums.push(dial);
    const mine = this.values[id];
    const good = mine === undefined ? null : checked(dial, mine);
    if (good === null) return;
    dial.write(good);
    dial.mine = true;
    mark('changed values');
  }

  /** The values that have been changed, and nothing else. */
  get changes(): Values {
    const out: Values = {};
    for (const d of this.dials.values()) if (d.mine) out[d.id] = d.read();
    return out;
  }

  /** Changes some values. Gives back the names that this version does not know, or that do not fit. */
  set(values: Values): string[] {
    const wrong: string[] = [];
    const before = this.changes;
    const todo: [Dial, Value][] = [];
    for (const [id, v] of Object.entries(values)) {
      const d = this.dials.get(id);
      const good = d ? checked(d, v) : null;
      if (d && good !== null) todo.push([d, good]);
      else wrong.push(id);
    }
    if (todo.length === 0) return wrong;
    mark('changed values');
    for (const [d, v] of todo) {
      d.mine = v !== d.normal;
      d.write(v);
    }
    this.settle(before);
    return wrong;
  }

  /** Puts the normal values back. */
  reset(dials: Iterable<Dial>): void {
    const before = this.changes;
    for (const d of dials) {
      if (!d.mine) continue;
      d.mine = false;
      d.write(d.normal);
    }
    this.settle(before);
  }

  /** Exactly these changes and no others. */
  replace(values: Values): string[] {
    this.reset([...this.dials.values()].filter((d) => !(d.id in values)));
    return this.set(values);
  }

  private settle(before: Values): void {
    // In the order in which the files were loaded, so that a sum of sums comes out right too.
    for (const d of this.sums) if (!d.mine) d.write(d.sum!());
    this.try(before);
    this.store();
    this.changed();
  }

  private store(): void {
    const now = this.dials.size > 0 ? this.changes : this.values;
    for (const [key, v] of [[VALUES, now], [ASIDE, this.aside]] as const) {
      if (filled(v)) shelf.write(key, JSON.stringify(v));
      else shelf.remove(key);
    }
  }

  // A value that stops the game must not stop it again next time.

  private try(before: Values): void {
    // Several changes in a row are one trial.
    if (this.proof >= Infinity) this.before = before;
    this.proof = 0;
    shelf.write(TRIAL, JSON.stringify(this.before));
  }

  /** Is a change so new that it still has to show that it does no harm? */
  get trying(): boolean {
    return this.proof < Infinity;
  }

  /** The game has run for this long. */
  proven(dt: number): void {
    if (this.proof === Infinity) return;
    this.proof += dt;
    if (this.proof > 1.5) this.trust();
  }

  /** Nothing is wrong with the values, or the page is closed before anybody can tell. */
  trust(): void {
    if (this.proof === Infinity) return;
    this.proof = Infinity;
    shelf.remove(TRIAL);
  }

  /** Something has gone wrong: takes back what is new. Returns what that was. */
  takeBack(): Values {
    if (this.proof === Infinity) return {};
    const { before } = this;
    const bad = Object.fromEntries(Object.entries(this.changes).filter(([id, v]) => before[id] !== v));
    this.replace(before);
    this.trust();
    return bad;
  }

  forgetAside(): void {
    this.aside = {};
    this.store();
    this.changed();
  }
}

export const $tune = new Numbers();
