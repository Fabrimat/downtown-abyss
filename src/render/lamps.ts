/**
 * Parts of things that are no part of their model, because they change while a run goes on: the lamps
 * of signals and the bar of a level crossing. The city and the museum both take them from here.
 */
import type { BufferGeometry } from 'three';
import type { ArchKey } from '../sim/archetypes';
import { Geo } from './geometry';

/** Height of the upper lamp of a signal. */
export const LAMPS = { signal: 3.9, railsignal: 4.6 } as const satisfies Partial<Record<ArchKey, number>>;
/** Width, depth, how far below the first the second one is, and how far in front of the mast. */
export const LAMP = { size: 0.26, deep: 0.08, step: 0.65, out: 0.2 } as const;

const OFF = [0.05, 0.05, 0.06] as const;
const RED = [1, 0.12, 0.08] as const;
const GREEN = [0.1, 0.85, 0.45] as const;
/** Red on top, green below: their place tells them apart as well. */
export const lampLight = (lower: boolean, on: boolean): readonly [number, number, number] => (!on ? OFF : lower ? GREEN : RED);

/** The bar of a level crossing, along x from its post, and at which height it turns. */
export const BAR = { long: 8, high: 1.1 } as const;
export function barGeometry(): BufferGeometry {
  const bar = new Geo();
  for (let k = 0; k < BAR.long; k++) bar.box(0.5 + k, -0.08, 0, 1, 0.16, 0.12, k % 2 ? 0xe4574c : 0xf4f0e4);
  return bar.build();
}
