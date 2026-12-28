/** What the case file says about a run: its state from calm to alarm, and how near the next stamp is. No page in here. */
import { FULL_ATTENTION } from '../sim/airlift';
import { clamp } from '../core/math';

export const STATES = ['calm', 'noticed', 'watched', 'wanted', 'hunted', 'cork'] as const;
/** Closed is after an operation: nobody may come, however much is eaten. */
export type CaseState = (typeof STATES)[number] | 'closed';

export interface CaseStatus {
  state: CaseState;
  /** Stamps in the file, 0 to 5. */
  stamps: number;
  /** How far the next stamp is, 0 to 1. Always 0 when none can come. */
  near: number;
  /** How loud it looks: 0 is calm, 1 is a warning, 2 is danger, 3 is the operation. Each has a shape of its own. */
  alarm: 0 | 1 | 2 | 3;
}

/**
 * `stamps` is the step the game has announced. It stays for a while when attention falls,
 * so that it does not flicker, and then the next stamp is simply far away.
 */
export function caseStatus(attention: number, stamps: number, truce: number): CaseStatus {
  if (truce > 0) return { state: 'closed', stamps, near: 0, alarm: 0 };
  // The last stamp falls a little before a full five.
  const next = stamps === 4 ? FULL_ATTENTION : stamps + 1;
  const near = stamps >= 5 ? 0 : clamp((attention - stamps) / (next - stamps), 0, 1);
  return { state: STATES[stamps]!, stamps, near, alarm: stamps === 0 ? 0 : stamps < 3 ? 1 : stamps < 5 ? 2 : 3 };
}
