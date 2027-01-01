export const LEVELS = ['calm', 'normal', 'hard', 'merciless'] as const;
export type Difficulty = typeof LEVELS[number];
export function difficulty(value: unknown): Difficulty {
  return LEVELS.find(level => level === value) ?? 'normal';
}

// Multipliers unless expressed in seconds or additional crews.
const levels = {
  growth: [1.05, 1, 0.97, 0.94],
  score: [0.85, 1, 1.25, 1.6],
  drain: [0.7, 1, 1.28, 1.5],
  food: [1.25, 1, 0.86, 0.78],
  seconds: [9, 6, 5, 4],
  notice: [0.65, 1, 1.35, 1.7],
  forget: [1.4, 1, 0.9, 0.8],
  pace: [0.68, 1, 1.35, 1.7],
  reopening: [1, 1, 1, 1.8],
  crews: [-1, 0, 1, 2],
  force: [0.65, 1, 1.25, 1.4],
  recovery: [1.3, 1, 0.9, 0.8],
  warning: [1.4, 1, 0.85, 0.72],
  flee: [0.78, 1, 1.14, 1.3],
  hints: [1.5, 1, 1, 1],
  combine: [0, 0, 1, 1],
  // Seconds between becoming free and the next warning that may run out, see "After a hit" in docs/tuning.md.
  react: [1.6, 1.4, 1.2, 1],
} as const;

type Settings = Readonly<Record<keyof typeof levels, number>>;
export const tuning = Object.fromEntries(LEVELS.map((level, i) =>
  [level, Object.fromEntries(Object.entries(levels).map(([key, row]) => [key, row[i]]))]
)) as Record<Difficulty, Settings>;

export interface Source { readonly tuning: Settings }
export const defaults: Source = { tuning: tuning.normal };
