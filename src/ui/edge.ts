/**
 * Where something is told about that is out of the picture: on the side it is on, clear of the papers. On a phone that is
 * a ring around the hole, close to the edge anyway. On a larger screen the same ring would lie in the middle of the
 * picture, and whatever stands there would seem to belong to the things around it: so it is at the edge there.
 */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Spot {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

const GAP = 4;
/** Room for the arrow that goes round a tag at the edge. */
const ARROW = 14;
/** Phones have a shorter side than this, in pixels. */
const LARGE = 600;
/** On a large screen, from the sides and from the upper and lower edge to the middle of a tag. */
const SIDE = 64;
const LINE = 46;

const large = (w: number, h: number): boolean => Math.min(w, h) >= LARGE;

/** The first paper that this box would lie on. */
export const under = (box: Rect, papers: readonly Rect[]): Rect | undefined =>
  papers.find((p) => box.left < p.right + GAP && box.right > p.left - GAP && box.top < p.bottom + GAP && box.bottom > p.top - GAP);

/** Where a sign for that direction stands if nothing is in the way. */
export function seat(dx: number, dz: number, w: number, h: number): Spot & { turn: number } {
  const turn = Math.atan2(dz, dx);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  if (!large(w, h)) return { x: w / 2 + c * Math.min(w / 2 - 34, 300), y: h / 2 + s * Math.min(h * 0.24, 220), turn };
  // Along the edge, in the true direction, with round corners.
  const far = (Math.abs(c / (w / 2 - SIDE)) ** 10 + Math.abs(s / (h / 2 - LINE)) ** 10) ** -0.1;
  return { x: w / 2 + c * far, y: h / 2 + s * far, turn };
}

/** The middle of a tag for something out of sight: at the side it is on, as far out as the papers leave room. */
export function aside(dx: number, dz: number, { w: wide, h: high }: Size, w: number, h: number, papers: readonly Rect[]): Spot & { turn: number } {
  const s = seat(dx, dz, w, h);
  const half = { x: wide / 2 + ARROW, y: high / 2 + ARROW };
  const steps = large(w, h) ? 40 : 10;
  let best: Spot = s;
  let least = Infinity;
  // The free place closest to that, towards the middle of the picture but never onto the hole.
  for (let k = 0; k <= steps; k++)
    for (let m = 0; m <= steps; m++) {
      const x = Math.min(w - half.x, Math.max(half.x, s.x + ((w / 2 - s.x) * k) / steps));
      const y = s.y + ((h / 2 - s.y) * m) / steps;
      const off = Math.hypot(x - s.x, y - s.y);
      if (off >= least || Math.hypot(x - w / 2, y - h / 2) < 50) continue;
      if (under({ left: x - half.x, right: x + half.x, top: y - half.y, bottom: y + half.y }, papers)) continue;
      least = off;
      best = { x, y };
    }
  return { ...best, turn: s.turn };
}

/** The same for the sign of a sound. On a phone their ring is free of papers as it is. */
export const sounding = (dx: number, dz: number, size: Size, w: number, h: number, papers: readonly Rect[]): Spot & { turn: number } => (large(w, h) ? aside(dx, dz, size, w, h, papers) : seat(dx, dz, w, h));

/** Milliseconds between two looks at the papers. */
const LOOK = 300;

/** Where the papers of the play view lie. Asked in every frame, but only looked up now and then. */
export class Papers {
  private looked = -Infinity;
  private last: Rect[] = [];

  constructor(private readonly over: () => readonly Element[]) {}

  at(now: number): readonly Rect[] {
    if (now - this.looked > LOOK) {
      this.looked = now;
      this.last = this.over()
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.width > 0);
    }
    return this.last;
  }
}
