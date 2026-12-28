/**
 * The rules of each game mode. A run gets its mode when it begins and keeps it. What the save and
 * the menu know about modes is in src/modes.ts, and docs/modes.md says how to add one.
 */
export const MODE_IDS = ['hungry', 'sated'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export interface Rules {
  id: ModeId;
  /** Off: nothing drains, and nothing speaks of hunger. */
  hunger: boolean;
  /** The Department comes later and less often, and warns for longer. */
  calm: boolean;
}

export const RULES: Readonly<Record<ModeId, Rules>> = {
  hungry: { id: 'hungry', hunger: true, calm: false },
  sated: { id: 'sated', hunger: false, calm: true },
};

export const isMode = (v: unknown): v is ModeId => MODE_IDS.includes(v as ModeId);

/** The mode of something that was written before there were modes, when hunger could only be switched off. */
export const formerMode = (relaxed: unknown): ModeId => (relaxed === true ? 'sated' : 'hungry');
