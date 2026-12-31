/** The real cities, and what they are called in the languages around them. */
const NAMES = {
  messina: ['messina', 'messine', 'mesina'],
  gent: ['gent', 'ghent', 'gand', 'gante'],
} as const;

export type RealName = keyof typeof NAMES;

/** What stands under the name of the game, and what the address of a city chooses. */
export const CITY_NAMES: Record<RealName, string> = { messina: 'Messina', gent: 'Gent' };

/** Where a run can begin in a large city, in metres east and south of its middle. The first one is that of the title. */
export const PLACES = {
  duomo: [0, 0],
  cairoli: [130, 700],
  neptune: [283, -789],
  station: [520, 690],
  falcata: [1420, -354],
} as const;

export type PlaceName = keyof typeof PLACES;

/** The places of a city, if there is a choice. */
export const placesOf = (name: RealName): readonly PlaceName[] => (name === 'messina' ? (Object.keys(PLACES) as PlaceName[]) : []);

/**
 * The real city that a name stands for, or null for one that is made up. Capitals, accents and spaces around it make
 * no difference, but only the whole name counts: "New Gent" is a city like any other.
 */
export function realCityOf(name: string): RealName | null {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return (Object.keys(NAMES) as RealName[]).find((k) => (NAMES[k] as readonly string[]).includes(plain)) ?? null;
}

/** Where one knows at once which city it is, for the title. In Messina the fountain in front of the Duomo, in Gent the front of Saint Nicholas at the Korenmarkt. */
export const SQUARES: Record<RealName, readonly [x: number, z: number]> = { messina: [-8, 2], gent: [21, 67] };
