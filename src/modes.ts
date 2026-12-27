/** The game modes as the menu sees them: the rules, and the results that belong to each. The names are in src/lang, as `mode.<id>`. */
import type { RunRecord, Save, Totals } from './save';
import { MODE_IDS, RULES, isMode, type Rules } from './sim/modes';

export { MODE_IDS, type ModeId } from './sim/modes';

export interface Mode extends Rules {
  /** The best runs in this mode, best first. */
  records(save: Save): readonly RunRecord[];
  /** What all runs in this mode add up to. */
  totals(save: Save): Totals;
}

/** In the order of the menu. New players get the first. */
export const MODES: readonly Mode[] = MODE_IDS.map((id) => ({ ...RULES[id], records: (save) => save.modes[id].records, totals: (save) => save.modes[id].totals }));

/** The first one for an id that this version does not know. */
export const modeOf = (id: string): Mode => MODES[isMode(id) ? MODE_IDS.indexOf(id) : 0]!;
