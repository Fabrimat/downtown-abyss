import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const map = JSON.parse(readFileSync('src/cities/messina.json', 'utf8')) as { landmarks: [string, number, number, ...number[]][] };
const all = (what: string): [string, number, number, ...number[]][] => map.landmarks.filter((m) => m[0] === what);

test('the fountain on the headland stays where the map has it', () => {
  expect(all('fountain').filter(([, x, z]) => Math.hypot(x - 455, z + 1008) < 15)).toHaveLength(1);
});

test('the headland has boulders, and tetrapods lie north of it', () => {
  const [boulders, tetrapods] = [all('boulders'), all('tetrapods')];
  expect(boulders.length).toBeGreaterThan(18);
  expect(tetrapods.length).toBeGreaterThan(30);
  // Boulders from the corner of the bay northwards, the tetrapods behind them.
  for (const [, , z] of boulders) expect(z).toBeLessThan(-915);
  for (const [, , z] of tetrapods) expect(z).toBeLessThan(-1115);
  // Every piece looks out to the sea, which lies in the east.
  for (const [, , , turn] of [...boulders, ...tetrapods]) expect(Math.sin((turn! * Math.PI) / 180)).toBeGreaterThan(0.4);
});
