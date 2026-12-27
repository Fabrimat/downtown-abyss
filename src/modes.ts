/**
 * The ways to play. One is chosen in the menu before a run and stays for all of it. Another one is
 * an entry in MODES, two texts in src/lang and a sign in src/ui/title.ts.
 */
import type { RunRecord, Save, Settings } from './save';

export const MODE_IDS = ['hungry', 'sated'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export interface Mode {
  id: ModeId;
  hunger: boolean;
  /** The best runs, the best one first. */
  records(save: Save): readonly RunRecord[];
}

/** In the order of the menu. The first one is for new players. */
export const MODES: readonly Mode[] = [
  { id: 'hungry', hunger: true, records: (save) => save.records },
  { id: 'sated', hunger: false, records: (save) => save.relaxed },
];

export const modeOf = (id: string): Mode => MODES.find((m) => m.id === id) ?? MODES[0]!;

/** The mode of the next run, as the settings have it. */
export const chosenMode = (s: Settings): ModeId => (s.hunger ? 'hungry' : 'sated');
export function chooseMode(s: Settings, id: ModeId): void {
  s.hunger = modeOf(id).hunger;
}
