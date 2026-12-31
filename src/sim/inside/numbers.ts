/** Every number of the inside of a building, in one place. Metres and seconds. */
export const INSIDE = {
  /** Seconds under the building: to go in, and to bring a weakened one down. */
  enter: 3,
  fall: 10,
  /** The hole in there: at the start, fully grown, and never narrower than this. */
  r: 1.5,
  most: 2,
  least: 1,
  /** Metres a second, and how quickly it follows the steering (damp). */
  speed: 8,
  turn: 8,
  /** Share of the hall at which the boss's office opens. */
  open: 0.6,
  points: 10,
  boss: 500,
  /** Dent of the hole in the city for every second of being hit, and the most in all. */
  hurt: 0.02,
  dent: 0.1,
  /** Metres of width that come back every second. */
  heal: 0.04,
  /** Seconds to black and back. */
  fade: 0.3,
  /** Buildings that are kept in a save. */
  remembered: 20,
} as const;

export const SPRAYER = { warn: 1.2, spray: 2, rest: 2.5, range: 13, half: 0.35, narrow: 0.3, turn: 0.9 } as const;
//                       s          s         s          m          rad         m/s          rad/s

/** Weight in the percentage, seconds to eat at r = 1.5, half size in metres. */
export const THINGS = {
  crate: { w: 1, hold: 0, a: 0.6, b: 0.6 },
  desk: { w: 2, hold: 0.35, a: 1.1, b: 0.7 },
  shelf: { w: 2, hold: 0.35, a: 0.5, b: 1.6 },
  belt: { w: 2, hold: 0.25, a: 1.5, b: 0.7 },
  press: { w: 4, hold: 0.9, a: 1.6, b: 1.6 },
  furnace: { w: 8, hold: 1.6, a: 2.5, b: 2.5 },
  sprayer: { w: 6, hold: 0.8, a: 0.9, b: 0.9 },
  cabinet: { w: 2, hold: 0.35, a: 1, b: 0.5 },
  boss: { w: 12, hold: 3, a: 2.2, b: 1.2 },
} as const;
