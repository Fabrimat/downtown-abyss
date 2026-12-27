/** The records page takes its numbers from `split` and `together`: a dash for what nobody has counted, and never a wrong zero. */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the records page reads no sums past split and together', () => {
  const page = readFileSync('src/ui/pages.ts', 'utf8').split('export function recordPage')[1]!;
  expect(page).toContain('split(save, m.id)');
  expect(page).toContain('together(save)');
  expect(page).not.toMatch(/save\.totals|\.totals\(/);
});
