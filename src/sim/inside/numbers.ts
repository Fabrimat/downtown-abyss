/** Every number of the inside of a building, in one place. Metres and seconds. */
export const INSIDE = {
  /** Seconds under the building: to go in, and to bring a weakened one down. */
  enter: 3,
  fall: 10,
  /** The hole in there: at the start, fully grown, and never narrower than this. */
  r: 1.5,
  most: 5.5,
  least: 1,
  /** Metres a second, and how quickly it follows the steering (damp). */
  speed: 18,
  turn: 11,
  /** Seconds a thick wall takes at the width of the start, less with every metre, and none from this width on. */
  thick: 0.6,
  strong: 4,
  /** Share of the hall at which the boss's office opens. */
  open: 0.6,
  points: 2,
  boss: 500,
  /** Dent of the hole in the city for every second of being hit, and the most in all. */
  hurt: 0.02,
  dent: 0.1,
  /** Metres of width that come back every second. */
  heal: 0.04,
  /** Seconds to black and back. */
  fade: 0.3,
  /** Buildings of which a save keeps every destroyed thing. That one is weakened is kept of all. */
  remembered: 20,
  /** The ring runs back this much faster than it fills, and is empty after so many seconds away. */
  back: 3,
  away: 0.5,
  /**
   * The last scraps: from this share on, small things (up to this weight) slide to a hole that is this near beyond
   * its width, so fast in metres a second. Above `all` the rest counts as eaten.
   */
  last: 0.9,
  small: 2,
  reach: 7,
  slide: 5,
  all: 0.97,
} as const;

/** The machine before the anteroom: seconds, metres and radians. */
export const SPRAYER = {
  /** The warning, before the level of difficulty; then the blow, then the least it rests. */
  warn: 1.35,
  spray: 1.8,
  rest: 2.5,
  /** How far it reaches, and half the width of its cone. */
  range: 20,
  half: 0.38,
  /** Share of its width that a hole in the cone loses every second. */
  narrow: 0.22,
  /** Share of its radius by which a hole may reach into the cone before it counts. */
  skin: 0.35,
  /** Radians a second, unless the warning asks for more. */
  turn: 1.5,
  /** While a hole sits on the machine, the blow drives it off: metres a second for every metre of its radius. */
  push: 0.9,
} as const;

/** A thing is under a hole when the middle of the hole is closer than this much of its width. */
export const REACH = 0.93;

/** Weight in the percentage, seconds to eat at r = 1.5, half size in metres. */
export const THINGS = {
  crate: { w: 1, hold: 0.08, a: 0.6, b: 0.6 },
  pallet: { w: 1, hold: 0.08, a: 0.8, b: 0.8 },
  forklift: { w: 4, hold: 1.1, a: 1.1, b: 1.8 },
  truck: { w: 8, hold: 2.6, a: 1.7, b: 3.6 },
  bale: { w: 2, hold: 0.45, a: 1, b: 0.8 },
  rack: { w: 4, hold: 1.25, a: 0.7, b: 2.2 },
  shelf: { w: 2, hold: 0.65, a: 0.5, b: 1.6 },
  belt: { w: 2, hold: 0.35, a: 1.5, b: 0.7 },
  press: { w: 4, hold: 1.45, a: 1.6, b: 1.6 },
  furnace: { w: 8, hold: 2.6, a: 2.5, b: 2.5 },
  barrel: { w: 1, hold: 0.08, a: 0.5, b: 0.5 },
  stock: { w: 2, hold: 0.35, a: 1.6, b: 0.5 },
  stamp: { w: 4, hold: 1.1, a: 1.1, b: 1.1 },
  bench: { w: 1, hold: 0.08, a: 1.2, b: 0.3 },
  workbench: { w: 2, hold: 0.45, a: 1.4, b: 0.6 },
  labbench: { w: 2, hold: 0.45, a: 1.4, b: 0.6 },
  rig: { w: 2, hold: 0.35, a: 1, b: 1 },
  table: { w: 2, hold: 0.45, a: 1.8, b: 0.8 },
  chair: { w: 1, hold: 0.08, a: 0.35, b: 0.35 },
  counter: { w: 4, hold: 1.1, a: 2.6, b: 0.7 },
  vending: { w: 2, hold: 0.55, a: 0.7, b: 0.55 },
  locker: { w: 2, hold: 0.45, a: 1.2, b: 0.4 },
  desk: { w: 2, hold: 0.55, a: 1.1, b: 0.7 },
  workdesk: { w: 2, hold: 0.45, a: 1, b: 0.6 },
  console: { w: 2, hold: 0.55, a: 1.4, b: 0.7 },
  plant: { w: 1, hold: 0.08, a: 0.45, b: 0.45 },
  copier: { w: 2, hold: 0.55, a: 0.8, b: 0.6 },
  meeting: { w: 8, hold: 2.15, a: 3.2, b: 1.4 },
  plan: { w: 2, hold: 0.45, a: 1.4, b: 0.3 },
  cabinet: { w: 2, hold: 0.45, a: 1, b: 0.5 },
  boxes: { w: 1, hold: 0.08, a: 0.6, b: 0.45 },
  lamp: { w: 1, hold: 0.08, a: 0.3, b: 0.3 },
  papers: { w: 1, hold: 0.08, a: 0.45, b: 0.45 },
  tools: { w: 1, hold: 0.08, a: 0.55, b: 0.35 },
  sofa: { w: 2, hold: 0.55, a: 1.5, b: 0.65 },
  trophy: { w: 2, hold: 0.45, a: 0.6, b: 0.6 },
  // Partitions, all as thick as a wall one can see from above: half high, a short piece of it, and of glass.
  wall: { w: 1, hold: 0, a: 2, b: 0.28 },
  stub: { w: 1, hold: 0, a: 1, b: 0.28 },
  pane: { w: 1, hold: 0, a: 2, b: 0.28 },
  // The wall behind a room, twice as high: bare, with pictures, with shelves, with tools. And the post of a doorway.
  backwall: { w: 1, hold: 0, a: 2, b: 0.28 },
  gallery: { w: 1, hold: 0, a: 2, b: 0.28 },
  shelfwall: { w: 1, hold: 0, a: 2, b: 0.28 },
  toolwall: { w: 1, hold: 0, a: 2, b: 0.28 },
  // A piece at a slant: its box is what it covers of the two directions, corner to corner with the next one.
  slope: { w: 1, hold: 0, a: 1.03, b: 1.03 },
  jamb: { w: 1, hold: 0.3, a: 0.29, b: 0.29 },
  // What the two places of the main way are built around. At first they take their time.
  giant: { w: 12, hold: 5, a: 3, b: 3 },
  greatcork: { w: 12, hold: 5, a: 2.6, b: 2.6 },
  // What only one or two of the rooms have.
  shower: { w: 2, hold: 0.45, a: 0.9, b: 0.9 },
  basin: { w: 2, hold: 0.45, a: 1.2, b: 0.45 },
  trolley: { w: 2, hold: 0.35, a: 1.1, b: 0.6 },
  wreck: { w: 8, hold: 2.5, a: 3.2, b: 2.2 },
  heap: { w: 2, hold: 0.45, a: 1.2, b: 1.1 },
  coffee: { w: 2, hold: 0.45, a: 1.3, b: 0.5 },
  pigeon: { w: 2, hold: 0.45, a: 1.4, b: 0.45 },
  testbed: { w: 6, hold: 1.8, a: 2.2, b: 2.2 },
  stove: { w: 2, hold: 0.55, a: 1.3, b: 0.65 },
  spill: { w: 2, hold: 0.45, a: 1.5, b: 1.2 },
  // The small things that tell what a room is for, and who has left it.
  rope: { w: 1, hold: 0.9, a: 1.1, b: 0.2 },
  cake: { w: 1, hold: 0.9, a: 1, b: 1 },
  mugs: { w: 1, hold: 0.9, a: 0.8, b: 0.8 },
  slippers: { w: 1, hold: 0.9, a: 0.85, b: 0.75 },
  helmet: { w: 1, hold: 0.9, a: 0.85, b: 0.85 },
  corkcase: { w: 1, hold: 0.9, a: 0.9, b: 0.9 },
  fan: { w: 1, hold: 0.9, a: 0.85, b: 0.6 },
  bucket: { w: 1, hold: 0.9, a: 0.85, b: 0.85 },
  // Its seconds are the same for every width: going over it is a duel, see sprayer.ts.
  sprayer: { w: 6, hold: 1.5, a: 0.9, b: 0.9 },
  boss: { w: 12, hold: 3, a: 2.2, b: 1.2 },
} as const;
