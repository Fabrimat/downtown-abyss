/** The name that this device has in a shared city: one from our list, until somebody draws another. */
import { spoken, wanted } from '../lang';
import { NAMES, isListed, written, type Called } from '../net/names';
import { shelf } from '../shelf';

const KEY = 'downtown-abyss called';

const keep = (n: number): number => {
  shelf.write(KEY, String(n));
  return n;
};

/** Its number. The first time one is drawn. */
export function ownName(): number {
  const n = Number(shelf.read(KEY) ?? NaN);
  return isListed(n) ? n : keep(Math.floor(Math.random() * NAMES.length));
}

/** Another one than now. */
export const drawName = (): number => keep((ownName() + 1 + Math.floor(Math.random() * (NAMES.length - 1))) % NAMES.length);

/** What an account server says of somebody: a signed ticket for the session server, and the name in it. */
export interface Pass {
  ticket: string;
  name: string;
}

/** Where a build with accounts puts the way to get one, for the code of a city or '' for a new one. Without it everybody has a name from the list. */
export const account: { pass: ((code: string) => Promise<Pass | null>) | null } = { pass: null };

/** The pass for a city, if there is one. Whatever goes wrong with it, one gets in without. */
export const passFor = async (code: string): Promise<Pass | null> => {
  try {
    return (await account.pass?.(code)) ?? null;
  } catch {
    return null;
  }
};

/** In the language that the game speaks. */
export const nameText = (name: Called): string => written(name, wanted(spoken()));
