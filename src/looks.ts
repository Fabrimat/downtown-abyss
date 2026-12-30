/** What the inside of the abyss looks like, and how to earn each version. */
import type { LookColours } from './render/materials';
import { countStamps, golds, seals } from './permits';
import type { Save } from './save';

/** What a look can be earned with. */
export type Earned = Pick<Save, 'totals' | 'permits'>;

/** The words for each are in src/lang: a name, and how to earn it. */
export type LookId = 'clay' | 'basement' | 'boiler' | 'cake' | 'nightbus' | 'archive' | 'vintage' | 'blueprint' | 'redtape' | 'cabinet' | 'manhole' | 'wax' | 'marble' | 'vacancy';

export interface Look extends LookColours {
  id: LookId;
  progress(s: Earned): [have: number, need: number];
  /** Both of them are lengths. */
  unit?: 'metres';
  unlocked(s: Earned): boolean;
}

type Spec = Omit<Look, 'unlocked'>;

const SPECS: Spec[] = [
  {
    id: 'clay',
    strata: [0x6b6f7a, 0xd99a5b, 0xb5613f, 0x6e3b4e, 0x2c1b45],
    glow: 0x8a4bd6,
    eyes: 0xfff3c4,
    effect: 0,
    progress: () => [1, 1],
  },
  {
    id: 'basement',
    strata: [0x7a8a8c, 0xe6d3a3, 0x4fb0a5, 0x1f6f86, 0x0f2f52],
    glow: 0x38d6d0,
    eyes: 0xe9fff4,
    effect: 2,
    progress: ({ totals: t }) => [t.swallowed.vehicles, 60],
  },
  {
    id: 'boiler',
    strata: [0x5b5560, 0x8c4a3a, 0x4a2a30, 0x2b1a26, 0x1a0f18],
    glow: 0xff6a2b,
    eyes: 0xffd75e,
    effect: 3,
    progress: ({ totals: t }) => [Math.floor(t.bestRadius * 10) / 10, 6],
    unit: 'metres',
  },
  {
    id: 'cake',
    strata: [0xfdf1dc, 0xf49fb6, 0xfbe3b0, 0x9b5a45, 0x5c2f36],
    glow: 0xff8fb0,
    eyes: 0xffffff,
    effect: 0,
    progress: ({ totals: t }) => [t.meals, 12],
  },
  {
    id: 'nightbus',
    strata: [0x3f4a78, 0x2d3568, 0x232a58, 0x1a1f46, 0x0e1030],
    glow: 0x5f7dff,
    eyes: 0xcfe0ff,
    effect: 1,
    progress: ({ totals: t }) => [t.bestDay, 3],
  },
  {
    id: 'archive',
    strata: [0xe9e2c8, 0xc9d9b4, 0x8fb59a, 0x4f7f78, 0x21434a],
    glow: 0xb6ff9a,
    eyes: 0xf4ffd8,
    effect: 1,
    progress: ({ totals: t }) => [t.swallowed.buildings, 250],
  },
  {
    id: 'vintage',
    strata: [0xd9a066, 0x8c5a3a, 0x6d1f3c, 0x4a1030, 0x25081c],
    glow: 0xff5470,
    eyes: 0xffe3b8,
    effect: 2,
    progress: ({ totals: t }) => [t.corks, 1],
  },
  {
    id: 'blueprint',
    strata: [0xf2f6fb, 0x2f6fb8, 0xdbe8f6, 0x1f4f94, 0x0f2a5c],
    glow: 0x7fc0ff,
    eyes: 0xffffff,
    effect: 0,
    progress: ({ permits }) => [permits['pure'] ?? 0, 1],
  },
  {
    id: 'redtape',
    strata: [0xf3ead7, 0xd8404a, 0xf3ead7, 0xb8303c, 0x5a1420],
    glow: 0xff7a7a,
    eyes: 0xfff6e6,
    effect: 0,
    progress: ({ permits }) => [countStamps(permits), 10],
  },
  {
    id: 'cabinet',
    strata: [0x8f9b8a, 0x6f7f72, 0xe6d9b0, 0x4c5a52, 0x1e2823],
    glow: 0xf0d68a,
    eyes: 0xf7f1d8,
    effect: 1,
    progress: ({ permits }) => [countStamps(permits), 25],
  },
  {
    id: 'manhole',
    strata: [0xe9c46a, 0xb98532, 0x7d5522, 0x4a3018, 0x1f140c],
    glow: 0xffc94a,
    eyes: 0xfff0b8,
    effect: 3,
    progress: ({ permits }) => [countStamps(permits), 45],
  },
  {
    id: 'wax',
    strata: [0xc23a4b, 0x9a2238, 0x74152c, 0x4d0c20, 0x260410],
    glow: 0xff4a5e,
    eyes: 0xffd9b0,
    effect: 2,
    progress: ({ permits }) => [seals(permits), 1],
  },
  {
    id: 'marble',
    strata: [0xf7f5f0, 0xdcd8d2, 0xf2e6c4, 0xb9b4b8, 0x5d5a6b],
    glow: 0xffe9b0,
    eyes: 0xffffff,
    effect: 1,
    progress: ({ permits }) => golds(permits),
  },
  {
    id: 'vacancy',
    strata: [0xf4efe2, 0x3b4a6b, 0xf0b63c, 0x2c3854, 0x141a2c],
    glow: 0xf0b63c,
    eyes: 0xfff3c4,
    effect: 1,
    progress: ({ permits }) => [permits['closed'] ?? 0, 1],
  },
];

export const LOOKS: readonly Look[] = SPECS.map((s) => ({
  ...s,
  unlocked: (e) => {
    const [have, need] = s.progress(e);
    return have >= need;
  },
}));

export const lookById = (id: string): Look => LOOKS.find((l) => l.id === id) ?? LOOKS[0]!;
