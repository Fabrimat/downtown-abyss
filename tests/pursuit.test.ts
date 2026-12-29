/** The Department in a shared city: each hole has a file and pursuers of its own. */
import { expect, test } from 'vitest';
import { REOPEN } from '../src/net/session';
import { Table } from './table';

/** Two pages, of which the first one is wanted. */
function wanted(attention = 3): { table: Table; a: Table['pages'][0]; b: Table['pages'][0]; play(seconds: number): void } {
  const table = new Table();
  table.sit(0.7);
  table.sit(3.8);
  const [a, b] = table.pages as [Table['pages'][0], Table['pages'][0]];
  const play = (seconds: number): void => {
    for (let k = 0; k < seconds * 2; k++) {
      for (const p of [a, b]) p.game.hunger = 90;
      if (!a.game.over) a.game.attention = attention;
      b.game.attention = 0;
      table.play(0.5);
    }
  };
  return { table, a, b, play };
}
const after = (t: Table, id: number): number => t.referee.street.game.traffic.cars.filter((c) => c.active && c.hunter && c.prey === t.referee.street.eye(id)).length;

test('the mixers follow the one they were sent for, and nobody else', () => {
  const { table, a, b, play } = wanted();
  let most = 0;
  let poured = false;
  for (let k = 0; k < 60 && !(most > 1 && poured); k++) {
    play(1);
    most = Math.max(most, a.game.crews.mixers);
    poured ||= a.game.crews.patches.some((p) => p.active);
    expect(b.game.crews.mixers).toBe(0);
    expect(after(table, b.id)).toBe(0);
    expect(after(table, a.id)).toBeLessThanOrEqual(3);
  }
  expect(most).toBeGreaterThan(1);
  expect(poured).toBe(true);
  // One of them has had enough, and drives on like everybody else, for all.
  const c = a.game.traffic.cars.find((q) => q.active && q.hunter)!;
  const n = after(table, a.id);
  a.game.crews.dismiss(c);
  table.play(0.5);
  expect(c.hunter).toBe(false);
  expect(after(table, a.id)).toBe(n - 1);
  // Nobody is left when the case is closed.
  a.game.attention = 0;
  table.play(1);
  expect(a.game.crews.mixers).toBe(0);
  expect(after(table, a.id)).toBe(0);
});

test('a hole that closes, or whose page is away, is not hunted', () => {
  const { table, a, play } = wanted(4);
  for (let k = 0; k < 40 && after(table, a.id) === 0; k++) play(1);
  expect(after(table, a.id)).toBeGreaterThan(0);
  a.game.over = true;
  a.company.close();
  table.play(1);
  expect(after(table, a.id)).toBe(0);
  expect(a.game.crews.lid.phase).toBe('idle');
  table.play(REOPEN);
  expect(a.game.over).toBe(false);
  expect(a.game.attention).toBeLessThan(1);
  // There is some peace at first.
  expect(a.game.crews.air.truce).toBeGreaterThan(0);
  a.game.crews.air.truce = 0;
  for (let k = 0; k < 60 && after(table, a.id) === 0; k++) play(1);
  expect(after(table, a.id)).toBeGreaterThan(0);
  table.session.lost(a.line);
  table.session.tick();
  table.time += 0.1;
  table.session.tick();
  expect(after(table, a.id)).toBe(0);
});
