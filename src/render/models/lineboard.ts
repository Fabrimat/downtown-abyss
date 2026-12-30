/** Three columns of lights, five rows. Read each octal digit as one row from the top. */
import type { Geo } from '../geometry';
import { ALWAYS } from './parts';

const LETTER: Readonly<Record<string, number>> = {
  0: 0o75557, 1: 0o26227, 2: 0o71747, 3: 0o71717, 4: 0o55711,
  5: 0o74717, 6: 0o74757, 7: 0o71111, 8: 0o75757, 9: 0o75717,
  A: 0o25755, B: 0o65657, C: 0o74447, D: 0o65556, E: 0o74647,
  F: 0o74644, G: 0o74557, H: 0o55755, I: 0o72227, J: 0o11152,
  K: 0o55655, L: 0o44447, M: 0o57755, N: 0o57555, O: 0o25552,
  P: 0o75744, Q: 0o25571, R: 0o75655, S: 0o34216, T: 0o72222,
  U: 0o55557, V: 0o55552, W: 0o55775, X: 0o55255, Y: 0o55222,
  Z: 0o71247, '/': 0o11244,
};

export const FIRST_LIGHT = 64;

/** Fixed paint leaves the three tint channels free. One exact fraction per letter, below the lamp flag. */
export function lineLetter(line: string, slot: number): number {
  const i = line.length === 1 ? slot - 1 : slot;
  return (LETTER[line[i] ?? ''] ?? 0) / 32768;
}

/** One draw with the vehicle, even when each bus in the pool serves a different line. */
export function lineBoard(g: Geo, y: number, z: number, s = 1): void {
  g.box(0, y - 0.39 * s, z - 0.12, 1.94 * s, 0.78 * s, 0.24, 0x152934);
  for (let n = 0; n < 45; n++) {
    const x = s * ((Math.floor(n / 15) - 1) * 0.61 + (n % 3 - 1) * 0.16);
    const h = y + s * (2 - Math.floor((n % 15) / 3)) * 0.13;
    const [a, b] = [0.08 * s, 0.065 * s];
    g.quad([x - a, h - b, z + 0.025], [x + a, h - b, z + 0.025],
      [x + a, h + b, z + 0.025], [x - a, h + b, z + 0.025], 0xffc957, FIRST_LIGHT + n, ALWAYS);
  }
}
