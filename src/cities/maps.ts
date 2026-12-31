/**
 * Gets the maps of real cities. Nobody has one until they open that city: it is not part of the game that is loaded at
 * the start, nor of the copy for playing offline. Once it is here, the worker keeps it as well. A large city comes in
 * sheets: a run begins when those around its start are here, and the others follow while it is played.
 */
import { Parts, type Sheet } from '../sim/plan/parts';
import type { CityMap, Timetable } from '../sim/plan/real';
import type { Around } from '../ui/around';
import gent from './gent.json?url';
import messina from './messina.json?url';
import type { RealName } from './names';

const FILES: Record<RealName, string> = { messina, gent };
const SHEETS = import.meta.glob<string>('./*_*.json', { query: '?url', import: 'default', eager: true });

/** Metres around the start that have to be there. */
const START = 260;
/** A signal that gives up after some time. Older browsers have none of their own. */
function patience(ms: number): AbortSignal {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}

/** Milliseconds after which a file that hangs is given up, so that it can be asked for again. */
const PATIENCE = 60_000;

/** `lost`: no connection. `host`: there is an answer, but it is not the map. */
export type NoMap = 'lost' | 'host';

/** A map with those of its sheets that have arrived. */
export interface Held {
  map: CityMap;
  parts: Parts;
}

/** Gets one file, and has it kept for playing offline. */
async function get<T>(url: string, right: (file: Partial<T>) => boolean): Promise<T | NoMap> {
  let r: Response;
  try {
    r = await fetch(url, { signal: patience(PATIENCE) });
  } catch {
    return 'lost';
  }
  if (!r.ok) return 'host';
  let text: string;
  try {
    text = await r.text();
  } catch {
    // It broke off on the way.
    return 'lost';
  }
  let file: Partial<T>;
  try {
    file = JSON.parse(text) as Partial<T>;
  } catch {
    return 'host';
  }
  if (!right(file)) return 'host';
  if ('serviceWorker' in navigator) void navigator.serviceWorker.ready.then(({ active }) => active?.postMessage({ keep: new URL(url, document.baseURI).href }));
  return file as T;
}

export class Maps {
  /** Maps that have arrived, also those whose timetable has not. */
  private readonly maps = new Map<RealName, CityMap>();
  private readonly here = new Map<RealName, Held>();
  private readonly seen = new Map<RealName, Around>();
  /** Those that are on their way. */
  private readonly under = new Map<RealName, Promise<Held | NoMap>>();

  /** The map, if everything for a start at this place is here already. */
  get(name: RealName, [x, z]: readonly [number, number] = [0, 0]): Held | null {
    const held = this.here.get(name);
    return held?.parts.here(x - START, z - START, x + START, z + START) ? held : null;
  }

  /** Brings what is needed for a start at a place. Never fails: says why it did not come. */
  async load(name: RealName, at: readonly [number, number] = [0, 0]): Promise<Held | NoMap> {
    let held = this.here.get(name);
    if (!held) {
      // Whoever asks while the map is on its way waits for the same one.
      let way = this.under.get(name);
      if (!way) this.under.set(name, (way = this.bring(name).finally(() => this.under.delete(name))));
      const got = await way;
      if (typeof got === 'string') return got;
      held = got;
    }
    return (await held.parts.around(at[0], at[1], START)) ? held : this.why;
  }

  private async bring(name: RealName): Promise<Held | NoMap> {
    const map = this.maps.get(name) ?? (await get<CityMap>(FILES[name], (m) => m.name === name));
    if (typeof map === 'string') return map;
    this.maps.set(name, map);
    const buses = SHEETS[`./${name}_buses.json`];
    if (buses && !map.timetable) {
      const file = await get<Timetable>(buses, (q) => Array.isArray(q.lines) && Array.isArray(q.ways) && Array.isArray(q.stops));
      if (typeof file === 'string') return file;
      map.timetable = file;
    }
    const parts: Parts = new Parts(map.sheets, async (n) => {
      const sheet = await get<Sheet>(SHEETS[`./${name}_${n}.json`]!, (q) => Array.isArray(q.blocks));
      if (sheet === 'lost' || sheet === 'host') this.why = sheet;
      parts.refused = sheet === 'host';
      return typeof sheet === 'string' ? null : sheet;
    });
    const held = { map, parts };
    this.here.set(name, held);
    return held;
  }

  /** What lies around the city, for its map. Null if it does not come: then it is asked for again the next time. */
  async around(name: RealName): Promise<Around | null> {
    const had = this.seen.get(name);
    if (had) return had;
    const file = await get<Around>(SHEETS[`./${name}_around.json`]!, (q) => q.name === name && Array.isArray(q.roads));
    if (typeof file === 'string') return null;
    this.seen.set(name, file);
    return file;
  }

  /** What was wrong with the last sheet that did not come. */
  private why: NoMap = 'lost';
}
