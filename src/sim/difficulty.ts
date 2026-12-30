export const LEVELS = ['normal'] as const;
export type Difficulty = typeof LEVELS[number];

export const tuning = {
  normal: { growth: 1, score: 1, drain: 1, food: 1 },
} as const;
