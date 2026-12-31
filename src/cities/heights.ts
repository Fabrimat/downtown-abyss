/**
 * Heights of a square of land as a text, which packs to half the size of a list of numbers. Of each place it says how far
 * it is from where the plane through its neighbours in the west, in the north and between them would be: mostly nothing.
 * The converter writes it and the game reads it, so it needs nothing else.
 */

/** Letters from here on, without the one that JSON would have to escape. */
const FIRST = 35;
const ESCAPED = 92;
/** Up to so far to both sides there is a letter. Beyond that it is a number between two of these signs. */
const MOST = 44;
const LONG = '~';

const letter = (v: number): string => {
  const c = FIRST + v + MOST;
  return String.fromCharCode(c < ESCAPED ? c : c + 1);
};

/** `v` has as many rows as places in a row. */
export function pack(v: readonly number[]): string {
  const n = Math.sqrt(v.length);
  let out = '';
  for (let k = 0; k < v.length; k++) {
    const d = v[k]! - plane(v, k, n);
    out += Math.abs(d) <= MOST ? letter(d) : LONG + d + LONG;
  }
  return out;
}

export function unpack(s: string, size: number): Int16Array {
  const v = new Int16Array(size);
  const n = Math.sqrt(size);
  let at = 0;
  for (let k = 0; k < size; k++) {
    let d: number;
    if (s[at] === LONG) {
      const end = s.indexOf(LONG, at + 1);
      d = Number(s.slice(at + 1, end));
      at = end + 1;
    } else {
      const c = s.charCodeAt(at++);
      d = (c < ESCAPED ? c : c - 1) - FIRST - MOST;
    }
    v[k] = plane(v, k, n) + d;
  }
  return v;
}

function plane(v: ArrayLike<number>, k: number, n: number): number {
  const west = k % n > 0;
  const north = k >= n;
  return (west ? v[k - 1]! : 0) + (north ? v[k - n]! : 0) - (west && north ? v[k - n - 1]! : 0);
}
