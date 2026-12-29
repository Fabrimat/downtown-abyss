/**
 * The colours that a run gives to things which are not part of the plan of a city: whatever drives,
 * floats or is sent by the Department. Everybody who shows one of them outside of a run asks here,
 * so that it looks the same. What stands in the city from the beginning gets its colour from the
 * plan; tests/museum.test.ts compares the museum with that.
 */
import type { ArchKey } from './archetypes';
import { KINDS as BOATS } from './boats';
import { COUNTRY, TOWN } from './cycles';
import { DEPARTMENT } from './department';
import { paints } from './fleet';
import { LIVERY } from './plan/buses';
import { LOOKS as SERVICES } from './services';
import { GOODS, MAKES } from './trains';
import { TRAM_MAKES } from './trams';

/** Wagons that get a colour of their own, whatever pulls them. */
const LOADED: readonly ArchKey[] = ['boxcar', 'tankcar', 'hopper'];

/** The colours that a run gives to this kind, empty if it gives none. Not in it: what only leaves a ship or a wagon, that has a colour in PAINT, see render/sitters.ts. */
export function tints(key: ArchKey): readonly number[] {
  const out = new Set<number>();
  const add = (list: readonly number[]): void => list.forEach((c) => out.add(c));
  if (key in DEPARTMENT) out.add(DEPARTMENT[key as keyof typeof DEPARTMENT]);
  for (const s of Object.values(SERVICES)) if (s.key === key) out.add(s.tint);
  for (const b of Object.values(BOATS)) if (b.key === key) add(b.tints);
  for (const r of [...TOWN, ...COUNTRY]) if (r.key === key) add(r.tints);
  if (LOADED.includes(key)) add(GOODS);
  else
    for (const { engine, cars, tints: all } of [...Object.values(MAKES), ...Object.values(TRAM_MAKES).map((m) => ({ engine: null, ...m }))]) {
      if (engine === key || (cars as readonly ArchKey[]).includes(key)) add(all);
    }
  add(key === 'bus' ? LIVERY : paints(key));
  return [...out];
}
