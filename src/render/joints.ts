/**
 * Where large things come apart when they fall into the hole. Only what is listed here breaks, everything else goes
 * down in one piece.
 *
 * A new kind needs one row: its parts, the most important one first. Every part takes what is left of the model within
 * its bounds, in metres of the model as it is built, and the last part is whatever nobody has taken. So where there is
 * room for fewer parts the first ones still come off, and the rest stays together.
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
  /** Only what not all of them carry: sand, logs, a car on the hook. */
  load?: true;
}

const MAX = Infinity;
const over = (y: number, more: Joint = {}): Joint => ({ y: [y, MAX], ...more });
const before = (z: number, more: Joint = {}): Joint => ({ z: [z, MAX], ...more });
const right = (x: number, more: Joint = {}): Joint => ({ x: [x, MAX], ...more });
const CUT = { cut: true } as const;
const FLOOR = { floor: true } as const;

/** A lorry with a closed body: the cab, the body in two halves, and the chassis with its wheels. */
const lorry = (cab: Joint, bed: number, middle: number): readonly Joint[] => [cab, { y: [bed, MAX], z: [middle, MAX], cut: true }, over(bed, CUT)];
/** Something long with windows: it breaks in the middle, and loses its roof. */
const long = (middle: number, roof: number): readonly Joint[] => [before(middle, CUT), over(roof, CUT)];
const HALVES: readonly Joint[] = [before(0, CUT)];
/** A board on two posts. */
const board = (y: number): readonly Joint[] => [over(y, CUT), right(0)];

export const JOINTS: Readonly<Partial<Record<ArchKey, readonly Joint[]>>> = {
  // Street
  busstop: [over(2.35), { x: [-1.84, 1.84], y: [0.25, 2.2], z: [-MAX, -0.45] }, { x: [-1.4, 1.4], y: [0.3, 0.6] }, { x: [1.6, 1.8] }, right(0)],
  billboard: [over(2.99, { x: [0, MAX], cut: true }), over(2.99, CUT), right(0)],
  priceboard: board(1.99),
  pylon: [over(3.5, CUT), right(0, CUT)],
  kiosk: [over(2.39), { y: [0, 2.3], z: [0.97, MAX] }, right(0, CUT)],
  icekiosk: [over(2.59), over(2.05), right(0, CUT)],
  flowerkiosk: [over(2.1), before(0.36), right(0, CUT)],
  marketstall: [over(2), over(0.92, { x: [-1.4, 1.4], floor: true }), right(0, CUT)],
  stall: [over(1.9), over(0.95, { x: [-1.32, 1.32], floor: true }), right(0, CUT)],
  xmasstall: [over(2.25), over(1, FLOOR), right(0, CUT)],
  statue: [over(2.09), over(0.41)],
  container: [right(0, CUT)],
  containers: [over(2.58, { z: [0.02, MAX], cut: true }), over(2.58, CUT), before(0.02, CUT)],
  fence: [right(0, CUT)],
  railing: [right(0, CUT)],
  fuelroof: [over(4.29, { x: [0, MAX], cut: true }), over(4.29, CUT), right(0)],
  chimney: [over(15), over(7.5, CUT)],
  // The hook, the cabin with its jib, the frame, and two pairs of legs
  crane: [{ y: [6, 13.1], z: [5.4, MAX] }, over(10.19), over(8.5, CUT), right(0, CUT)],
  // The Department: what is on the roof first, then the roof, then the walls
  motorhall: [{ x: [-5.5, 2.2], y: [6.15, MAX], z: [-2.2, 1], floor: true }, over(3, { x: [0, MAX], cut: true }), over(3, CUT), right(0, CUT)],
  helihangar: [over(6.59, { x: [3.1, MAX], floor: true }), over(5.5, CUT), right(0, CUT)],
  corkworks: [{ x: [4.5, MAX], y: [5.9, MAX], z: [-5.5, -2.5], floor: true }, { x: [3.2, MAX], y: [6.15, MAX], z: [0, 4.8], floor: true }, over(3.2, CUT), right(0, CUT)],
  hqwing: [over(8.1, { z: [0, MAX], cut: true }), over(8.1, CUT), before(0, CUT)],
  hqarchive: [over(9.2, { x: [0, MAX], cut: true }), over(9.2, CUT), right(0, CUT)],
  hqtower: [over(53.24, FLOOR), over(33.2, CUT), over(18.8, CUT), over(10.5, CUT)],
  // The middle of the bridge with everything that hangs from it, and the two pairs of legs
  yardcrane: [{ z: [-9, 9], cut: true }, before(0)],
  // The arm over the ship, the rest of what is up there, and the legs
  quaycrane: [before(4, CUT), over(28.9, CUT), right(0, CUT)],
  towercrane: [{ y: [12, MAX], z: [1.3, MAX], cut: true }, over(17.1, CUT), over(9, CUT)],
  boxbay: [over(5.16, { x: [0, MAX], cut: true }), over(5.16, CUT), right(0, CUT)],
  sitehut: [over(2.58, CUT), right(0, CUT)],
  scoreboard: board(2.45),
  launchboard: board(1.95),
  floodlight: [over(11.2, CUT), over(5.6, CUT)],
  powerpylon: [over(9.4, CUT), over(4.7, CUT)],
  playtower: [over(2.35, CUT), right(0.01)],
  pretzelcart: [over(2.15, CUT), right(0, CUT)],
  cheesestand: [over(2.15, CUT), right(0, CUT)],
  cocoastand: [over(2.25, CUT), right(0, CUT)],
  fairstall: [over(2.3, CUT), right(0, CUT)],
  ticketbooth: [over(2.25, CUT), right(0, CUT)],
  // Both halves of the beam, and a tower on each side
  fairgate: [over(3.95, { x: [0, 3.9], cut: true }), over(3.95, { x: [-3.9, 0], cut: true }), right(0)],
  // The tip with the window, the tank above the orange ring, and the engines
  fallenrocket: [before(3.55, CUT), before(-2.15, CUT)],
  // Trees
  tree: [over(2, CUT)],
  poplar: [over(1.35, CUT)],
  appletree: [over(1.25, CUT)],
  bigtree: [over(3.05, CUT)],
  pine: [over(4.65, FLOOR), over(3.2, FLOOR)],
  // Cars with something behind them
  tourer: [before(0.1), over(1.33, CUT)],
  caravan: [over(1.33, CUT)],
  trailer: [over(0.72, { x: [-0.99, 0.99], z: [-2.24, 1.64], floor: true })],
  motorhome: lorry(before(1.42, CUT), 0.95, -1.1),
  campervan: long(0.6, 1.95),
  // Both wings and the tail
  lightplane: [right(1.7, CUT), { x: [-MAX, -1.7], cut: true }, { z: [-MAX, -1.35], cut: true }],
  // What works on a site, a tip, a quay or a launch pad
  excavator: [before(1.45, CUT), over(0.78, FLOOR), right(0)],
  compactor: [before(2.7), over(1.98, { z: [-0.9, 0.9], floor: true }), before(0, CUT)],
  straddle: [{ x: [-1.3, 1.3], y: [2.7, 9.35], cut: true, floor: true }, over(9.35, CUT), right(0)],
  rocketcarrier: [over(1.29, { z: [0, MAX], cut: true }), over(1.29, CUT), before(0), right(0)],
  // Lorries
  truck:lorry(before(1.7), 1.02, -1.05),
  mover: lorry({ y: [0, 2.345], z: [1.66, MAX] }, 0.98, -1.2),
  tipper: [before(1.6), { load: true, floor: true }, over(1, CUT)],
  tanker: lorry(before(2.5), 0.98, -1),
  transporter: [
    { y: [0, 2.4], z: [2.9, MAX] },
    { y: [2.55, MAX], z: [1.5, MAX], floor: true },
    { y: [2.55, MAX], z: [-1.6, 1.5], floor: true },
    over(2.55, { x: [-0.95, 0.95], floor: true }),
    { x: [-0.88, 0.88], y: [0.75, 1.9], z: [-0.6, 2.6], floor: true },
    { x: [-0.88, 0.88], y: [0.75, 1.9], z: [-4.3, -0.6], floor: true },
  ],
  refuse: [before(2.05), { y: [0.9, MAX], z: [-MAX, -3.28] }, over(1, CUT)],
  plough: [before(3.4), { y: [0.6, MAX], z: [1.2, 3.3] }, over(1.93, { z: [-MAX, 0.9], floor: true }), over(1.03, CUT)],
  towtruck: [before(1.75), { load: true, floor: true }],
  mixer: [before(1.6), over(1, CUT)],
  engine: [before(1.42), over(2.65, { z: [-MAX, 1.4] }), over(1.02, CUT)],
  foodtruck: [before(1.58), { x: [1.22, MAX], y: [2.1, MAX] }, before(-0.4, CUT)],
  harvester: [{ y: [0, 1.3], z: [2.3, MAX] }, { y: [1.56, MAX], z: [1.15, MAX] }, over(2.58)],
  // Buses
  bus: long(0, 2.5),
  coach: long(0.2, 2.6),
  schoolbus: long(-0.5, 2.26),
  minibus: long(-0.35, 2.02),
  // Trams. The modern one is three of them already, one behind the other.
  oldtram: long(0, 2.62),
  tramcab: long(-0.5, 2.55),
  tramcar: long(0, 2.55),
  worktram: [before(1.2, CUT), over(2.45, { z: [-1.5, 0.5] }), { y: [0.8, MAX], z: [-MAX, -1.6] }],
  // Trains
  loco: HALVES,
  carriage: HALVES,
  gravy: HALVES,
  flatcar: HALVES,
  express: HALVES,
  expresscar: HALVES,
  railcar: HALVES,
  railcoach: HALVES,
  steamer: HALVES,
  oldcoach: HALVES,
  boxcar: HALVES,
  tankcar: HALVES,
  hopper: HALVES,
  shunter: HALVES,
};
