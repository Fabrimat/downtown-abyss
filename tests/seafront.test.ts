import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const map = JSON.parse(readFileSync('src/cities/messina.json', 'utf8')) as { landmarks: [string, number, number, ...number[]][] };
const all = (what: string): [string, number, number, ...number[]][] => map.landmarks.filter((m) => m[0] === what);

test('the school at Piazza Vittoria is low wings with arched windows, and pines in its court', () => {
  expect(all('archwing')).toHaveLength(7);
  for (const [, x, z] of all('archwing')) expect(Math.hypot(x - 375, z + 1057)).toBeLessThan(40);
  // Others stand along the tram beside the Fiera.
  expect(all('stonepine').filter(([, x, z]) => Math.hypot(x - 375, z + 1057) < 40)).toHaveLength(7);
});

test('the oval place of the headland has its own fountain, and a low step around it', () => {
  const near = (what: string, far: number): number => all(what).filter(([, x, z]) => Math.hypot(x - 451, z + 1011) < far).length;
  expect(near('seafountain', 2)).toBe(1);
  expect(near('fountain', 30)).toBe(0);
  expect(near('parapetwall', 25)).toBeGreaterThan(9);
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

test('the Fiera park has its fountain, palms, discs, playground and fence', () => {
  const inPark = (what: string): number => all(what).filter(([, x, z]) => x > 455 && x < 740 && z > -1440 && z < -1140).length;
  expect(inPark('senatefountain')).toBe(1);
  expect(inPark('datepalm')).toBe(9);
  expect(inPark('whitedisc')).toBe(7);
  expect(inPark('playtower')).toBe(1);
  expect(inPark('stonepine')).toBeGreaterThan(8);
  expect(inPark('railing')).toBeGreaterThan(70);
  expect(inPark('pigeon')).toBeGreaterThan(20);
  // Nothing of the old exhibition halls.
  expect(inPark('casa')).toBe(0);
  expect(all('senatefountain').length).toBeGreaterThan(0);
});

test('the south end of the Fiera has its tower, walkway, building on the water, platform and pavilion', () => {
  for (const [what, n] of [['fieratower', 1], ['fierahall', 2], ['fieracanopy', 1], ['fierawalk', 4], ['fierahouse', 3], ['fieradeck', 1], ['fierapavilion', 1]] as const) expect(all(what), what).toHaveLength(n);
  const [[, tx, tz]] = all('fieratower') as [[string, number, number]];
  const [[, dx, dz]] = all('fieradeck') as [[string, number, number]];
  // No dark rocks and no tetrapods run through the platform, and the tower has food around it for a small hole.
  for (const [, x, z] of [...all('boulders'), ...all('tetrapods')]) expect(Math.hypot(x - dx, z - dz)).toBeGreaterThan(18);
  expect(['bench', 'bin', 'bike', 'pigeon', 'cup', 'apple'].flatMap(all).filter(([, x, z]) => Math.hypot(x - tx, z - tz) < 35).length).toBeGreaterThan(20);
  // Nothing of a row stands inside the pavilion.
  const [[, px, pz]] = all('fierapavilion') as [[string, number, number]];
  for (const m of map.landmarks) if (m[0] !== 'fierapavilion') expect(Math.hypot(m[1] - px, m[2] - pz), m[0]).toBeGreaterThan(3.5);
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
