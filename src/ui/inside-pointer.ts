/** Where the marker of the next goal inside a building stands on the screen. Only numbers, no page. */

/** Half the width of the marker, and how far its tip reaches beyond it. */
export const MARK = 28;
const TIP = 12;

export interface At {
  x: number;
  y: number;
}

/** The picture, the height down to which the bar reaches, and from which the news at the bottom begins. */
export interface Frame {
  w: number;
  h: number;
  top: number;
  news?: number;
  /** A button that is in there too. */
  button?: { x0: number; y0: number; x1: number; y1: number };
}

/** `a`: where its tip points, radians on the screen. `over`: it floats at the goal, and not at the edge. */
export interface Mark {
  x: number;
  y: number;
  a: number;
  over: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * `goal` is the goal on the floor and `head` a place above it, on the screen. `seen` is false where the goal is
 * behind the eye. `way` is the direction to it on the ground, which is the direction on the screen. `hole` and
 * `wide` are the middle and the radius of the hole. Null where there is nothing to show: one is there.
 */
export function place(frame: Frame, goal: At, head: At, seen: boolean, way: number, hole: At, wide: number): Mark | null {
  const side = MARK + TIP;
  const [left, right] = [side, frame.w - side];
  const top = frame.top + side;
  const low = frame.news ?? frame.h;
  const bottom = Math.max(top, Math.min(frame.h - 60, low - MARK - 8));
  const clear = wide + MARK;
  const { button } = frame;
  const covers = (x: number, y: number): boolean => !!button && x + MARK > button.x0 && x - MARK < button.x1 && y + MARK > button.y0 && y - MARK < button.y1;
  const free = (x: number, y: number): boolean => !covers(x, y) && x >= left && x <= right && y >= top && y <= bottom && Math.hypot(x - hole.x, y - hole.y) >= clear;
  const over = seen && goal.x > left && goal.x < right && goal.y > frame.top && goal.y < Math.min(frame.h, low) - MARK;
  if (over) {
    if (Math.hypot(goal.x - hole.x, goal.y - hole.y) < wide * 1.5) return null;
    // Above it, under it, and beside it: the first that is neither in the bar nor on the hole.
    const sides = [
      [goal.x, head.y - side, Math.PI / 2],
      [goal.x, goal.y + side, -Math.PI / 2],
      [goal.x - side, goal.y, 0],
      [goal.x + side, goal.y, Math.PI],
    ] as const;
    const found = sides.find(([x, y]) => free(x, y));
    if (found) return { x: found[0], y: found[1], a: found[2], over };
  }
  const cos = Math.cos(way);
  const sin = Math.sin(way);
  const from = { x: clamp(hole.x, left, right), y: clamp(hole.y, top, bottom) };
  const across = cos > 0 ? right - from.x : from.x - left;
  const along = sin > 0 ? bottom - from.y : from.y - top;
  const k = Math.max(0, Math.min(Math.abs(cos) > 1e-6 ? across / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? along / Math.abs(sin) : Infinity));
  // The edge, and if the hole sits there: round the hole, as near to the right direction as there is room.
  const edge: [number, number] = [from.x + cos * k, from.y + sin * k];
  // Along the edge it steps up over the button.
  if (covers(...edge)) edge[1] = button!.y0 - MARK;
  const tries = [edge];
  for (let turn = 0; turn <= 12; turn++) {
    const round = way + (turn % 2 ? -1 : 1) * Math.ceil(turn / 2) * (Math.PI / 6);
    tries.push([clamp(hole.x + Math.cos(round) * (clear + 1), left, right), clamp(hole.y + Math.sin(round) * (clear + 1), top, bottom)]);
  }
  const found = tries.find(([x, y]) => free(x, y));
  return found ? { x: found[0], y: found[1], a: way, over: false } : null;
}
