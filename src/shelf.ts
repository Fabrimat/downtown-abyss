/**
 * Where saves are kept. Everything about reading and writing them goes through this, so that
 * another place can be added later. Storage can be missing or full, for example in private
 * windows. The game goes on.
 */
export interface Shelf {
  read(key: string): string | null;
  /** False when it could not be written. What was there before may still be. */
  write(key: string, text: string): boolean;
  remove(key: string): void;
}

/** The storage of the browser for this site. */
export const shelf: Shelf = {
  read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key, text) {
    try {
      localStorage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Then there was nothing either.
    }
  },
};
