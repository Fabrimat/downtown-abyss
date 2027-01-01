/**
 * Where long and high things that stand still come apart when they fall into the hole: masts, signs, boards, shelters.
 * Only what is listed here breaks. Whatever goes in as one lump goes down in one piece: vehicles above all, and stalls,
 * containers and round trees as well.
 *
 * A new kind needs one row: its parts, the most important one first. Every part takes what is left of the model within
 * its bounds, in metres of the model as it is built, and the last part is whatever nobody has taken. So where there is
 * room for fewer parts the first ones still come off, and the rest stays together.
 *
 * Nothing that moves by the clock may be listed, see `MOVES` in models/parts.ts: the shader would draw its parts
 * somewhere else than they are.
 */
import type { ArchKey } from '../sim/archetypes';

type Bounds = readonly [from: number, to: number];

export interface Joint {
  x?: Bounds;
  y?: Bounds;
  z?: Bounds;
  /** Sawn through at these bounds, with closed ends. Otherwise only shapes that lie apart from each other are told apart. */
  cut?: true;
  /** Nobody could see this from below until now: it gets a floor. */
  floor?: true;
}

const MAX = Infinity;
const over = (y: number, more: Joint = {}): Joint => ({ y: [y, MAX], ...more });
const right = (x: number, more: Joint = {}): Joint => ({ x: [x, MAX], ...more });
const CUT = { cut: true } as const;
const FLOOR = { floor: true } as const;

/** A board on two posts. */
const board = (y: number): readonly Joint[] => [over(y, CUT), right(0)];
/** Something wide and high: the upper half in two, and what carries it. */
const wide = (y: number, ...feet: readonly Joint[]): readonly Joint[] => [over(y, { x: [0, MAX], cut: true }), over(y, CUT), ...feet];

export const JOINTS: Readonly<Partial<Record<ArchKey, readonly Joint[]>>> = {
  // The top of the column goes first, then the middle: the foot stays whole.
  columnpine: [over(17.5, CUT), over(9.5, CUT)],
  // Along the street: what is at the top comes off, and the post breaks
  lamp: [over(4.6), over(2.6, CUT)],
  signal: [over(2.85), over(1.45, CUT)],
  sign: [over(1.65)],
  routesign: board(1.55),
  // A motorway: the deck in slices, the pier in its beam and its leg, and the rails in lengths that any hole can take.
  roadspan: [{ z: [3.4, MAX], cut: true }, { z: [-MAX, -3.4], cut: true }, { x: [0, MAX], cut: true }],
  roadpier: [over(3.7, { x: [0, MAX], cut: true }), over(3.7, CUT)],
  crashrail: [{ z: [2, MAX], cut: true }, { z: [-MAX, -2], cut: true }, { z: [0, MAX], cut: true }],
  // The hat of discs first, then the mast in two.
  roadmast: [over(15.6, CUT), over(8, CUT)],
  signbridge: [over(5.4, { x: [0, MAX], cut: true }), over(5.4, CUT), right(0)],
  jersey: [{ z: [2, MAX], cut: true }, { z: [-MAX, -2], cut: true }, { z: [0, MAX], cut: true }],
  cyclesign: [over(1.6, CUT)],
  stopsign: [over(2.1), over(1, CUT)],
  busstop: [over(2.35), { x: [-1.84, 1.84], y: [0.25, 2.2], z: [-MAX, -0.45] }, { x: [-1.4, 1.4], y: [0.3, 0.6] }, { x: [1.6, 1.8] }, right(0)],
  // The pole as that of any stop, and the shelter in its totem, its roof and what carries that.
  buspole: [over(2.45), over(1.1, CUT)],
  solarshelter: [over(2.38), right(1.15), { z: [-MAX, -0.45] }, { y: [0.3, 0.6] }],
  // Both posts, and the wire of lights between them tears beside the bulb in the middle.
  garland: [right(3.8), { x: [-MAX, -3.8] }, right(-0.2)],
  // Along the rails. The tram mast loses its arms one by one.
  trammast: [{ x: [0, MAX], y: [4.8, 6] }, { x: [-MAX, 0], y: [4.8, 6] }, over(3.2, CUT)],
  wirepole: [{ z: [0.2, MAX], y: [4.8, 6], cut: true }, over(3.2, CUT)],
  tramsign: [over(2.25), over(1.1, CUT)],
  tramlight: [over(2.4), over(1.2, CUT)],
  railsignal: [over(3.45, CUT), over(1.7, CUT)],
  stairs: [over(2.75, CUT), right(0, CUT)],
  straittramshelter: wide(2.09, right(0, CUT)),
  tramshelter: wide(2.09, right(0, CUT)),
  // Boards
  billboard: wide(2.99, right(0)),
  saleboard: wide(1.05, right(0)),
  priceboard: board(1.99),
  scoreboard: board(2.45),
  launchboard: board(1.95),
  pylon: wide(3.5, right(0, CUT)),
  // Masts and towers. Not the maypole: its wreaths are wider than the hole that it fits into, and would show beside it.
  floodlight: [over(11.2, CUT), over(5.6, CUT)],
  powerpylon: wide(9.4, over(4.7, CUT)),
  sirenmast: [over(5.25, CUT), over(2.6, CUT)],
  windsock: [{ x: [0.03, MAX], y: [4, MAX] }, over(2.4, CUT)],
  beacon: [over(3.8, CUT), over(1.95, CUT)],
  coasterpost: [over(3.2, CUT), over(1.4, CUT)],
  glasspost: [over(5.9, CUT), over(2.9, CUT)],
  chimney: [over(15), over(7.5, CUT)],
  // Cranes that work stay whole, those of the port and the one that turns. This one stands still. The end of its arm comes off with the load, then the rest of the top.
  towercrane: [{ y: [12, MAX], z: [4.9, MAX], cut: true }, over(17.1, CUT), over(9, CUT)],
  // Fences, roofs on posts and other frames
  fence: [right(0, CUT)],
  railing: [right(0, CUT)],
  zoofence: [right(0.12, CUT)],
  // The railings of a garden and the two leaves of its gate, and the lamps, the camera and the board that stand in it.
  parkrail: [right(0, CUT)],
  parkgate: [right(0)],
  triplelamp: [over(2.85), over(1.45, CUT)],
  camerapole: [over(5.4), over(2.7, CUT)],
  noticeboard: board(1.5),
  // One field after the other
  scaffold: [right(1.7, CUT), { x: [-MAX, -1.7], cut: true }, over(3.77, CUT)],
  fuelroof: wide(4.29, right(0)),
  // A tower on each side, and the beam. In two parts the other tower keeps the beam, so nothing hangs in the air.
  fairgate: [right(3.9, CUT), { x: [-MAX, -3.9], cut: true }],
  // Trees that are tall and thin
  poplar: [over(1.35, CUT)],
  pine: [over(4.65, FLOOR), over(3.2, FLOOR)],
};
