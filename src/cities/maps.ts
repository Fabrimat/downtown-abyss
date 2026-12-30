/**
 * Gets the maps of real cities. Nobody has one until they open that city: it is not part of the game that is loaded at
 * the start, nor of the copy for playing offline. Once it is here, the worker keeps it as well.
 */
import type { CityMap } from '../sim/plan/real';
import gent from './gent.json?url';
import messina from './messina.json?url';
import type { RealName } from './names';

const FILES: Record<RealName, string> = { messina, gent };

/** `lost`: no connection. `host`: there is an answer, but it is not the map. */
export type NoMap = 'lost' | 'host';

export class Maps {
  private readonly here = new Map<RealName, CityMap>();

  /** The map, if it is here already. */
  get(name: RealName): CityMap | null {
    return this.here.get(name) ?? null;
  }

  /** Brings the map. Never fails: says why it did not come. */
  async load(name: RealName): Promise<CityMap | NoMap> {
    const old = this.here.get(name);
    if (old) return old;
    let r: Response;
    try {
      r = await fetch(FILES[name]);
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
    let map: CityMap;
    try {
      map = JSON.parse(text) as CityMap;
    } catch {
      return 'host';
    }
    if (map.name !== name) return 'host';
    this.here.set(name, map);
    if ('serviceWorker' in navigator) void navigator.serviceWorker.ready.then(({ active }) => active?.postMessage({ keep: new URL(FILES[name], location.href).href }));
    return map;
  }
}
