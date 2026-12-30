/**
 * Which unit a length is shown in, and how exactly. The game itself only knows metres: this is the
 * one place where they become something else. The words for the units come from `Intl`, see src/lang.
 */
export const SYSTEMS = ['metric', 'imperial'] as const;
export type System = (typeof SYSTEMS)[number];

export interface Shown {
  n: number;
  unit: 'meter' | 'kilometer' | 'inch' | 'foot' | 'mile';
  /** The least and the most digits after the point. */
  digits: readonly [least: number, most: number];
}

const INCH = 0.0254;
export const FOOT = 0.3048;
export const MILE = 1609.344;

const WHOLE = [0, 0] as const;
const TENTH = [1, 1] as const;
const UP_TO_TENTH = [0, 1] as const;

const floor = (n: number): number => Math.floor(n * 10 + 1e-9) / 10;
const ceil = (n: number, step: number): number => Math.ceil(n / step - 1e-9) * step;

/** How large something is: inches, then feet with a tenth, and from ten feet on nobody needs one. */
function feet(m: number): Shown {
  const inches = m / INCH;
  if (Math.round(inches) < 24) return { n: inches, unit: 'inch', digits: inches < 0.95 ? TENTH : WHOLE };
  const n = m / FOOT;
  return { n, unit: 'foot', digits: n < 9.95 ? TENTH : WHOLE };
}

/** Every way in which the game shows a length, in both systems. */
export const LENGTHS = {
  /** The size of a hole. */
  size: { metric: (m) => ({ n: m, unit: 'meter', digits: TENTH }), imperial: feet },
  /** The size of a thing. */
  thing: { metric: (m) => (m < 9.95 ? { n: m, unit: 'meter', digits: TENTH } : { n: m, unit: 'meter', digits: WHOLE }), imperial: feet },
  /** What has been reached of a goal: never rounded up. */
  reached: {
    metric: (m) => ({ n: floor(m), unit: 'meter', digits: UP_TO_TENTH }),
    imperial: (m) => (m / FOOT < 10 ? { n: floor(m / FOOT), unit: 'foot', digits: UP_TO_TENTH } : { n: Math.floor(m / FOOT + 1e-9), unit: 'foot', digits: WHOLE }),
  },
  /** A goal: a round number, and never less than what it takes. Whoever has got that far has certainly reached it. */
  goal: {
    metric: (m) => (m < 1000 ? { n: m, unit: 'meter', digits: UP_TO_TENTH } : { n: m / 1000, unit: 'kilometer', digits: UP_TO_TENTH }),
    imperial: (m) => (m < MILE ? { n: ceil(m / FOOT, m / FOOT < 100 ? 1 : 10), unit: 'foot', digits: WHOLE } : { n: ceil(m / MILE, 0.1), unit: 'mile', digits: UP_TO_TENTH }),
  },
  /** A distance on the map: rounded, so that it does not flicker. */
  distance: {
    metric: (m) => (m < 995 ? { n: Math.round(m / 10) * 10, unit: 'meter', digits: WHOLE } : { n: m / 1000, unit: 'kilometer', digits: m < 9950 ? TENTH : WHOLE }),
    imperial: (m) => {
      const n = Math.round(m / FOOT / 50) * 50;
      if (n < 1000) return { n, unit: 'foot', digits: WHOLE };
      return { n: m / MILE, unit: 'mile', digits: m / MILE < 9.95 ? TENTH : WHOLE };
    },
  },
} satisfies Record<string, Record<System, (m: number) => Shown>>;

/** Lengths for the bar of the scale on the map, in metres. */
export const BARS: Record<System, readonly number[]> = {
  metric: [50, 100, 200, 500, 1000, 2000],
  imperial: [200 * FOOT, 500 * FOOT, 0.2 * MILE, 0.5 * MILE, MILE, 2 * MILE],
};
