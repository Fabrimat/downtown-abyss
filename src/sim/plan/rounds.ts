import { hypot } from '../../core/exact';

/** Metres of length from which a ship gets more than one circle. */
const LONG = 40;

/**
 * The room that something takes on the water, as circles: one for most things, and a row of them along its length
 * for a large ship. `by` is how far ahead of its middle a circle lies.
 */
export function rounds(w: number, d: number, each: (by: number, r: number) => void): void {
  if (d < LONG) return each(0, hypot(w, d) / 2);
  const n = Math.ceil(d / w);
  const r = hypot(w, d / n) / 2;
  for (let k = 0; k < n; k++) each(((k + 0.5) / n - 0.5) * d, r);
}
