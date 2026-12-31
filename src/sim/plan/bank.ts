/**
 * The sizes of the pieces of a high wall, see src/render/models/banks.ts. A map says how long and how high each one is as
 * a factor of these.
 */
export const BANK = {
  /** A panel of the wall: metres along it, up to the top of its parapet, and through it. */
  long: 4,
  high: 5,
  deep: 0.5,
  /** How far the parapet stands above the ground that the wall holds. */
  parapet: 0.8,
  /** The double stair: metres along the wall, up to the higher ground, and from the wall to its front. */
  stair: { wide: 14, rise: 4, run: 2 },
} as const;
