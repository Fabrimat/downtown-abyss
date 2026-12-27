/**
 * Takes the place of `shelf.ts` in the copy of the game that comes with the tools. As long as the session
 * counts, it is the same. Once it is marked, the game writes into thin air: it finds everything
 * that it has written, but the device keeps what it had. Only the settings still get through.
 */
import { SAVE_KEY } from '../save';
import { shelf as real, type Shelf } from '../shelf';
import { session } from './session';

/** What a marked session has written, null for what it has removed. */
const air = new Map<string, string | null>();

/** The parts of a save that say what somebody likes, and not what they have done. */
const TASTE = ['settings', 'settingsMark', 'look'] as const;

type Loose = Record<string, unknown>;
const loose = (text: string | null): Loose | null => {
  try {
    const v: unknown = JSON.parse(text ?? 'null');
    return typeof v === 'object' && v !== null ? (v as Loose) : null;
  } catch {
    return null;
  }
};

/** Settings on the device, with every single one that was changed here. */
function mixed(old: unknown, by: unknown, was: unknown): Loose {
  const out = { ...(old as Loose | undefined) };
  for (const [k, v] of Object.entries((by ?? {}) as Loose)) {
    // The limits of the camera distance are numbers that can be changed, so that one stays as it was.
    if (k !== 'distance' && JSON.stringify((was as Loose | undefined)?.[k]) !== JSON.stringify(v)) out[k] = v;
  }
  return out;
}

/**
 * The save on the device, with the settings of another one. Null if there is nothing to change. Only what
 * differs from `before` is taken: the rest may have been changed in another window since.
 */
export function withTaste(old: string | null, from: string, before: string | null): string | null {
  const save = loose(old);
  const by = loose(from);
  const was = loose(before);
  if (!save || !by) return null;
  let same = true;
  for (const k of TASTE) {
    if (JSON.stringify(was?.[k]) === JSON.stringify(by[k])) continue;
    const next = k === 'settings' ? mixed(save[k], by[k], was?.[k]) : by[k];
    if (JSON.stringify(save[k]) === JSON.stringify(next)) continue;
    save[k] = next;
    same = false;
  }
  return same ? null : JSON.stringify(save);
}

export const shelf: Shelf = {
  read: (key) => (session.marked && air.has(key) ? air.get(key)! : real.read(key)),
  write(key, text) {
    if (!session.marked) return real.write(key, text);
    const old = real.read(key);
    const next = key === SAVE_KEY ? withTaste(old, text, air.get(key) ?? old) : null;
    air.set(key, text);
    if (next !== null) real.write(key, next);
    return true;
  },
  remove(key) {
    if (session.marked) air.set(key, null);
    else real.remove(key);
  },
};
