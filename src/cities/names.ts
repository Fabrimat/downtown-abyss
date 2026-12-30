/** The real cities, and what they are called in the languages around them. */
const NAMES = {
  messina: ['messina', 'messine', 'mesina'],
  gent: ['gent', 'ghent', 'gand', 'gante'],
} as const;

export type RealName = keyof typeof NAMES;

/**
 * The real city that a name stands for, or null for one that is made up. Capitals, accents and spaces around it make
 * no difference, but only the whole name counts: "New Gent" is a city like any other.
 */
export function realCityOf(name: string): RealName | null {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return (Object.keys(NAMES) as RealName[]).find((k) => (NAMES[k] as readonly string[]).includes(plain)) ?? null;
}
