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

test('the marina has its jetties, its long breakwater and its boats, and no boat lies across a jetty', () => {
  const floating = all('breakwater');
  const boats = [...all('yacht'), ...all('boat')].filter(([, x, z]) => x > 320 && x < 470 && z > -890 && z < -660);
  expect(boats.length).toBeGreaterThan(90);
  expect(floating.length).toBeGreaterThan(60);
  // The middle of no boat is on a piece of floating concrete.
  for (const [, bx, bz] of boats) {
    for (const [, x, z, turn, wide] of floating) {
      const [c, s] = [Math.cos((turn! * Math.PI) / 180), Math.sin((turn! * Math.PI) / 180)];
      const [dx, dz] = [bx - x, bz - z];
      const on = Math.abs(dx * c - dz * s) < 2 * wide! && Math.abs(dx * s + dz * c) < 10 * wide!;
      expect(on, `boat at ${bx},${bz} on the piece at ${x},${z}`).toBe(false);
    }
  }
});
