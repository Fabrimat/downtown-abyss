/** The game modes as the menu sees them: the rules, and the results that belong to each. The names are in src/lang, as `mode.<id>`. */
import type { RunRecord, Save, Totals } from './save';
import { MODE_IDS, RULES, isMode, type ModeId, type Rules } from './sim/modes';

export { MODE_IDS, type ModeId } from './sim/modes';

export interface Mode extends Rules {
  /** The best runs in this mode, best first. */
  records(save: Save): readonly RunRecord[];
  /** What all runs in this mode add up to. */
  totals(save: Save): Totals;
}

/** In the order of the menu. New players get the first. */
export const MODES: readonly Mode[] = MODE_IDS.map((id) => ({ ...RULES[id], records: (save) => save.modes[id].records, totals: (save) => save.modes[id].totals }));

const ADDED = ['runs', 'time', 'meals', 'downs', 'corks'] as const;
type Added = (typeof ADDED)[number];

/** The sums of one mode as they can be shown. Null: some are known, but not of which mode. */
export type Split = Record<Added, number | null> & {
  bestRadius: number;
  /** Runs from before there were modes are missing here: they are only in the sum of all. */
  since: boolean;
};

const inAll = (save: Save, k: Added): number => MODE_IDS.reduce((n, id) => n + save.modes[id].totals[k], 0);

export function split(save: Save, id: ModeId): Split {
  const own = save.modes[id].totals;
  // Seconds are not whole numbers.
  const open = (k: Added): boolean => save.totals[k] - inAll(save, k) >= 1;
  const shown = Object.fromEntries(ADDED.map((k) => [k, own[k] === 0 && open(k) ? null : own[k]])) as Record<Added, number | null>;
  return { ...shown, bestRadius: own.bestRadius, since: ADDED.some(open) };
}

/** The sums of all modes as they can be shown: also the size of runs that unlock nothing with it. */
export function together(save: Save): Totals {
  return {
    ...save.totals,
    runs: Math.max(save.totals.runs, inAll(save, 'runs')),
    time: Math.max(save.totals.time, inAll(save, 'time')),
    bestRadius: Math.max(save.totals.bestRadius, ...MODE_IDS.map((id) => save.modes[id].totals.bestRadius)),
  };
}

/** The first one for an id that this version does not know. */
export const modeOf = (id: string): Mode => MODES[isMode(id) ? MODE_IDS.indexOf(id) : 0]!;
