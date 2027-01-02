/**
 * A real city keeps its streets tidy. Where the pavements of the other one are strewn with cans, boxes and bags, it has
 * small things that belong there, just as many and just as large: a hole finds as much to eat at its first bites.
 */
import type { ArchKey } from '../archetypes';
import type { TradeKey } from '../trades';

/** What it is, how much of its usual size, and its colour. */
export type Small = readonly [key: ArchKey, scale: number, tint: number];

const CUP: Small = ['cup', 1.8, 0xffffff];
/** A flower pot, a small one and a larger one. */
const POT: Small = ['planter', 0.31, 0x4b8a55];
const TUB: Small = ['planter', 0.54, 0x3f7a4a];
const BLOOMS: Small = ['flowers', 0.62, 0xf2b8c6];
const FRUIT: Small = ['crate', 0.58, 0xffffff];
const BALL: Small = ['beachball', 1.25, 0xd9574a];
const APPLE: Small = ['apple', 2.2, 0xd9574a];
export const POST: Small = ['bollard', 1, 0x3b4148];

/** What stands by the door of a business, small and larger. */
const BY_DOOR: Partial<Record<TradeKey, readonly [Small, Small]>> = {
  grocer: [APPLE, FRUIT],
  minimarket: [APPLE, FRUIT],
  cafe: [CUP, TUB],
  bar: [CUP, TUB],
  bakery: [CUP, TUB],
  gelateria: [CUP, BALL],
  pizzeria: [CUP, TUB],
  trattoria: [CUP, TUB],
  florist: [BLOOMS, BLOOMS],
  toys: [BALL, BALL],
  sports: [BALL, BALL],
};

export const byDoor = (trade: TradeKey, large: boolean): Small => (BY_DOOR[trade] ?? [POT, TUB])[large ? 1 : 0];
/** Beside a bench: a coffee that somebody has put down, or a ball. */
export const byBench = (large: boolean): Small => (large ? BALL : CUP);
/** Along the wall of a house. */
export const byWall = (large: boolean): Small => (large ? TUB : POT);

/** What lies before the hole when the run begins, in place of each of the usual rubbish. */
export const BREAKFAST: readonly Small[] = [CUP, TUB, POT, BALL, POST, CUP];
