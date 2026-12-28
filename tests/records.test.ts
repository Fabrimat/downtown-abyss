/** The records page takes its numbers from `split` and `together`: a dash for what nobody has counted, and never a wrong zero. */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { split } from '../src/modes';
import { parseSave } from '../src/save';
import { known } from '../src/ui/pages';

test('what nobody has counted for a mode is a dash, and what was counted as nothing is a zero', () => {
  const save = parseSave(JSON.stringify({ version: 1 }));
  expect(known(split(save, 'sated').runs)).toBe('0');
  save.totals.runs = 41;
  save.modes.hungry.totals.runs = 10;
  expect(known(split(save, 'sated').runs)).toBe('-');
  expect(known(split(save, 'hungry').runs)).toBe('10');
});

test('the records page reads no sums past split and together', () => {
  const page = readFileSync('src/ui/pages.ts', 'utf8').split('export function recordPage')[1]!;
  expect(page).toContain('split(save, m.id)');
  expect(page).toContain('together(save)');
  expect(page).not.toMatch(/save\.totals|\.totals\(/);
});
