/**
 * Parts of things that are no part of their model, because they change while a run goes on: the lamps
 * of signals and the bar of a level crossing. The city and the museum both take them from here.
 */
import type { BufferGeometry } from 'three';
import type { ArchKey } from '../sim/archetypes';
import { Geo } from './geometry';

/** Height of the upper lamp of a signal, and of the bar of the tram's light. */
export const LAMPS = { signal: 3.9, railsignal: 4.6, tramlight: 2.95, walklight: 2.69 } as const satisfies Partial<Record<ArchKey, number>>;
/** The bar of the tram's light: its length and width as a part of a lamp, how far in front of the mast, and its colours. */
export const BARS = { long: 1.3, thin: 0.35, out: 0.17, white: [1, 1, 1], off: [0.05, 0.05, 0.06] } as const;
/** Width, depth, how far below the first the second one is, and how far in front of the mast. */
export const LAMP = { size: 0.26, deep: 0.08, step: 0.65, out: 0.2 } as const;

/**
 * The two fields of the head for people: how far below the first the second one is, how deep the lamps are, so that
 * they show on both faces, and the figures in them. A part: to the side, up, wide, high and how far it leans.
 */
export const WALKER = {
  step: 0.46,
  deep: 0.26,
  red: [
    [0, 0.14, 0.1, 0.09, 0],
    [0, 0.015, 0.2, 0.14, 0],
    [0, -0.12, 0.11, 0.13, 0],
  ],
  green: [
    [0.03, 0.14, 0.1, 0.09, 0],
    [0.005, 0.015, 0.11, 0.15, -0.25],
    [-0.065, -0.11, 0.07, 0.18, -0.6],
    [0.07, -0.11, 0.07, 0.18, 0.55],
  ],
} as const;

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
