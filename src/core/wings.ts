/**
 * A bird says with its scale what its wings do, because the scale is sent to the graphics card
 * anyway: the height how far they are open, the width where they are in their beat, and the length
 * how large the bird is. The shader takes the message out again, see `wingsNow` in render/season.ts.
 */

/** How much the scale changes when the wings are all the way open, or all the way up. */
export const WINGS = 0.2;

export interface Winged {
  sx: number;
  sy: number;
  sz: number;
}

/** `open` from 0, folded, to 1, and `up` from -1 to 1. */
export function wing(o: Winged, open: number, up: number): void {
  o.sx = o.sz * (1 + WINGS * open * up);
  o.sy = o.sz * (1 + WINGS * open);
}
