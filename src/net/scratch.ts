import type { Shelf } from '../shelf';

/** Reads what is really there and writes nothing: a shared city must not touch the run or the records of the player. */
export function scratch(own: Shelf): Shelf {
  const changed = new Map<string, string | null>();
  return {
    read: (name) => (changed.has(name) ? changed.get(name)! : own.read(name)),
    write(name, text) {
      changed.set(name, text);
      return true;
    },
    remove: (name) => void changed.set(name, null),
  };
}
