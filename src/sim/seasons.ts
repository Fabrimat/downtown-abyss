/**
 * The time of the year. Pure: everything follows from one number, the year position.
 * It runs from 0 to 4, one unit for each season: 0 is the first day of spring, 3 the first
 * day of winter, and 4 is spring again. Leaves, grass, snow, ice, light, clothes and what
 * falls out of the sky are read off curves along the year, so they never jump.
 */
import { mod, smoothstep } from '../core/math';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

/** Seconds of play from one season to the next. */
export const SEASON_LENGTH = 480;
/** Runs start a little into the season, when it is already in full swing. */
const SETTLED = 0.13;

/** Year position at which a run in this season starts. */
export const yearOf = (s: Season): number => SEASONS.indexOf(s) + SETTLED;
export const seasonAt = (year: number): Season => SEASONS[Math.floor(mod(year, 4))]!;
/** Nobody has played yet: the first run is a spring one. */
export const nextSeason = (last: Season | ''): Season => (last === '' ? 'spring' : SEASONS[(SEASONS.indexOf(last) + 1) % 4]!);

/** A place with weather of its own, for example a valley where it is always winter. */
export interface SnowSpot {
  x: number;
  z: number;
  r: number;
  /** Least snow cover in the middle of it, 0 to 1. */
  cover: number;
}

/** Everything that depends on the time of the year. All of it from 0 to 1. */
export interface Weather {
  year: number;
  /** Leaves on deciduous trees: 0 is bare. */
  leaf: number;
  /** The light green of new leaves, blossom, and autumn colours. */
  fresh: number;
  blossom: number;
  fall: number;
  /** Blossom in flower beds. */
  bloom: number;
  /** Petals or leaves lying on the ground. */
  petals: number;
  litter: number;
  /** Snow cover at street level. Ask `snowAt` for a place. */
  snow: number;
  /** Above this height of the land, in metres, there is snow. High in summer, low in winter. */
  snowLine: number;
  /** Fixed elevation for a mapped city, independent of seasonal street cover. */
  localSnowLine?: number;
  spots: SnowSpot[];
  /** Frozen lakes. How much of it reaches some water is up to `Land.still`. */
  ice: number;
  /** Coats and woolly hats; bare arms and legs. */
  cold: number;
  heat: number;
  /** Fields: how high they stand, 1 is ripe, how green they still are, and how much is only stubble. */
  crop: number;
  young: number;
  stubble: number;
  /** Apples, grapes and water lilies. */
  fruit: number;
  /** What drifts through the air: petals, leaves, flakes, and seeds that glow at night. */
  air: [petals: number, leaves: number, flakes: number, motes: number];
}

/** Pairs of year position and value, blended softly, and going round at the end of the year. */
type Curve = readonly number[];

const CURVES = {
  leaf: [0.08, 1, 2.35, 1, 2.6, 0.72, 2.92, 0, 3.84, 0],
  fresh: [0.05, 1, 0.75, 1, 1.05, 0, 3.8, 0],
  blossom: [0.06, 1, 0.6, 1, 0.9, 0, 3.86, 0],
  fall: [1.8, 0, 2.1, 1, 2.95, 1, 3.3, 0],
  bloom: [0.05, 1, 2.3, 1, 2.8, 0, 3.8, 0],
  petals: [0.1, 1, 0.75, 1, 1, 0, 3.95, 0],
  litter: [1.95, 0, 2.13, 0.75, 2.6, 1, 2.9, 1, 3.08, 0],
  snow: [2.86, 0, 3.09, 1, 3.7, 1, 3.97, 0],
  ice: [2.88, 0, 3.08, 1, 3.65, 1, 3.88, 0],
  cold: [0.12, 0, 2.1, 0, 2.3, 0.35, 2.8, 0.6, 3.05, 1, 3.75, 1],
  heat: [0.75, 0, 1.05, 1, 1.85, 1, 2.05, 0],
  crop: [0.1, 0.45, 1.05, 1, 2.3, 1, 2.55, 0.28, 3.8, 0.28],
  young: [0.05, 1, 0.7, 1, 1.25, 0, 3.75, 0],
  stubble: [2.3, 0, 2.5, 1, 3.7, 1, 3.95, 0],
  fruit: [1.1, 0, 1.4, 1, 2.45, 1, 2.7, 0],
} satisfies Record<string, Curve>;

const AIR: readonly Curve[] = [
  [0.02, 1, 0.65, 1, 0.92, 0, 3.92, 0],
  [2.0, 0, 2.12, 0.8, 2.5, 1, 2.85, 0.5, 3.0, 0],
  [2.88, 0, 3.08, 1, 3.65, 1, 3.85, 0],
  [0.85, 0, 1.08, 1, 1.8, 1, 1.98, 0],
];

/**
 * Metres above which there is snow, whatever the weather in the streets. In winter it comes down
 * to the foot of the hills before the first snow falls in the city, and it goes back up last.
 */
const SNOW_LINE: Curve = [0.1, 50, 1.05, 74, 1.8, 74, 2.5, 54, 2.95, 4, 3.75, 4];

export function along(c: Curve, year: number): number {
  const n = c.length;
  let i = 0;
  while (i < n && c[i]! <= year) i += 2;
  // Before the first and after the last point the year goes round.
  const a = i === 0 ? n - 2 : i - 2;
  const b = i === n ? 0 : i;
  const t0 = i === 0 ? c[a]! - 4 : c[a]!;
  const t1 = i === n ? c[b]! + 4 : c[b]!;
  return c[a + 1]! + (c[b + 1]! - c[a + 1]!) * smoothstep(t0, t1, year);
}

export function newWeather(year = yearOf('summer'), localSnowLine?: number): Weather {
  const w: Weather = { year: 0, leaf: 1, fresh: 0, blossom: 0, fall: 0, bloom: 1, petals: 0, litter: 0, snow: 0, snowLine: 1e6, spots: [], ice: 0, cold: 0, heat: 1, crop: 1, young: 0, stubble: 0, fruit: 1, air: [0, 0, 0, 0] };
  if (localSnowLine !== undefined) w.localSnowLine = localSnowLine;
  return weatherAt(year, w);
}

const KEYS = Object.keys(CURVES) as (keyof typeof CURVES)[];

/** Fills in the weather of this moment of the year. Leaves the spots alone. */
export function weatherAt(year: number, out: Weather): Weather {
  const y = mod(year, 4);
  out.year = y;
  for (const k of KEYS) out[k] = along(CURVES[k], y);
  for (let k = 0; k < 4; k++) out.air[k] = along(AIR[k]!, y);
  out.snowLine = out.localSnowLine ?? along(SNOW_LINE, y);
  return out;
}

/** Metres over which the snow line and the edge of a spot fade. */
export const SNOW_FADE = 12;
/** Most spots the shaders can take. */
export const MAX_SPOTS = 2;

/**
 * Snow cover at a place, 0 to 1: the one answer to "is there snow here". It joins the season,
 * the height of the land `y` (white mountain tops, see `SNOW_LINE`) and the area (a valley in
 * eternal winter: add to `spots`). Never pass the height of a roof: towers are no mountains.
 * `SNOW_AT` in render/season.ts is the same function for the shaders; change both together.
 */
export function snowAt(w: Weather, x: number, y: number, z: number): number {
  let s = Math.max(w.snow, smoothstep(w.snowLine, w.snowLine + SNOW_FADE, y));
  for (const p of w.spots) s = Math.max(s, p.cover * (1 - smoothstep(p.r - SNOW_FADE, p.r, Math.hypot(x - p.x, z - p.z))));
  return s;
}

/**
 * Ice on a lake, 0 to 1: from the season, or from a spot with a winter of its own. From `FROZEN` on
 * it reaches from shore to shore, and everybody treats it as solid. `iceAt` in render/season.ts is the same for the shader.
 */
export function iceAt(w: Weather, x: number, z: number): number {
  let s = w.ice;
  for (const p of w.spots) s = Math.max(s, p.cover * (1 - smoothstep(p.r - SNOW_FADE, p.r, Math.hypot(x - p.x, z - p.z))));
  return s;
}
export const FROZEN = 0.3;

/** People outside, compared with a mild day. */
export const crowdOf = (w: Weather): number => 1 + 0.2 * w.heat - 0.2 * w.cold;
