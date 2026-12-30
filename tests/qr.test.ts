/** The picture of the link. What is expected here has been compared with another encoder, and read by a camera's reader. */
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { qr } from '../src/coop/qr';

const drawn = (text: string): string[] => qr(text)!.map((row) => row.map((on) => (on ? '#' : '.')).join(''));

test('a short text is the picture it has to be', () => {
  expect(drawn('#play=ABC234')).toEqual([
    '#######.#...#.#######',
    '#.....#.##.#..#.....#',
    '#.###.#.#####.#.###.#',
    '#.###.#.#.#.#.#.###.#',
    '#.###.#..####.#.###.#',
    '#.....#.#.#.#.#.....#',
    '#######.#.#.#.#######',
    '.....................',
    '##..###.....#..#.####',
    '.#...#...#..###...#..',
    '###.#.##....#.#.##.#.',
    '.#.#.#.....###..#..##',
    '.#.#..#...##.##....##',
    '........##..###..#.#.',
    '#######...##.##.##...',
    '#.....#.#..#....#....',
    '#.###.#.##.##..##....',
    '#.###.#..#.#.####.###',
    '#.###.#..#.#..###....',
    '#.....#.#...#...#....',
    '#######.#.#.#...##..#',
  ]);
});

test('links of every length', () => {
  const known = { 33: 'c20ad0187b2102e2', 60: '34e6c28b19acd6f9', 154: 'b787504742ba50ca', 231: '461ad0e1abc48ed1', 271: '7c65465df8eba3f8' };
  for (const [n, sum] of Object.entries(known)) {
    const text = 'https://game.example/#play=ABC234'.padEnd(Number(n), '/');
    expect(createHash('sha256').update(drawn(text).join('\n')).digest('hex').slice(0, 16), n).toBe(sum);
  }
  expect(qr('x'.repeat(272))).toBeNull();
});
