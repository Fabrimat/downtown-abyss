/** Traffic lights: pure functions of the node and the time. */
import { mod } from '../core/math';
import { hash } from '../core/rng';

/** The arms of a junction have green in two groups, and then everybody on foot has it. */
export const PHASE = { first: 0, second: 1, walk: 2, clear: 3 } as const;
const GREEN = 8;
export const CLEAR = 1.6;
const WALK = 5;
const CYCLE = 2 * (GREEN + CLEAR) + WALK + CLEAR;

function clock(seed: number, node: number, time: number): number {
  return mod(time + (hash(seed, node % 4294967296, Math.floor(node / 4294967296), 21) % 100) * 0.01 * CYCLE, CYCLE);
}

/** Traffic light phase of a node, given by its number. */
export function signalPhase(seed: number, node: number, time: number): number {
  let t = clock(seed, node, time);
  if (t < GREEN) return PHASE.first;
  t -= GREEN + CLEAR;
  if (t < 0) return PHASE.clear;
  if (t < GREEN) return PHASE.second;
  t -= GREEN + CLEAR;
  if (t < 0) return PHASE.clear;
  return t < WALK ? PHASE.walk : PHASE.clear;
}

/** Seconds until traffic may move again, or 0 when walkers have to wait. */
export function walkLeft(seed: number, node: number, time: number): number {
  const t = clock(seed, node, time) - 2 * (GREEN + CLEAR);
  return t >= 0 && t < WALK ? WALK + CLEAR - t : 0;
}
