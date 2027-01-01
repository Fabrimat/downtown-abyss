/**
 * What an old city garden has: its fence and gates, what stands at the way in, busts, a grotto with a bandstand, what
 * lives in its pond, a small house of fishes, a cage of birds and what children play on. The front is towards +z.
 */
import type { Geo } from '../geometry';

const BAR = 0x6d7f8c;
const STONE = 0xd6cfc0;
const ROUGH = [0xd3cbbb, 0xc6bdac, 0xddd6c8] as const;
const MARBLE = 0xeeeae0;
const BRONZE = 0x3f4a42;
const DARK = 0x39414a;
const WHITE = 0xf4f2ec;
const ORANGE = 0xe86a2a;
const GOLD = 0xe2b23c;
const GREEN = 0x3f7f6a;
const PALE = 0xe6dfcd;
const ROCK = [0xd9d5c8, 0xc4c0b2, 0xaeab9f] as const;
/** A number from 0 to 1 that looks like chance and is the same every time. */
const odd = (k: number, m = 0.618034): number => (k * m + 0.137) % 1;

/**
 * Straight bars between two places, on a rail at the top and one at the foot. Each has three sides and no ends:
 * a garden has a hundred lengths of them, and at this size nobody counts a fourth side.
 */
function bars(g: Geo, x0: number, x1: number, z: number, foot: number, high: number): void {
  const w = x1 - x0;
  const n = Math.max(2, Math.round(w / 0.36));
  for (let i = 0; i <= n; i++) g.cyl(x0 + (w * i) / n, foot, z, 0.034, 0.034, high, 3, BAR, 0, 0, false);
  g.box((x0 + x1) / 2, foot + 0.12, z, w, 0.06, 0.07, BAR).box((x0 + x1) / 2, foot + high - 0.14, z, w, 0.06, 0.07, BAR);
}

/** A bandstand: a low deck, thin posts and a flat pointed roof. */
function bandstand(g: Geo, y: number): void {
  g.cyl(0, y, -0.8, 2.5, 2.5, 0.3, 8, STONE);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const [c, s] = [Math.cos(a) * 2.2, Math.sin(a) * 2.2];
    g.box(c, y + 0.3, s - 0.8, 0.12, 2.4, 0.12, BAR);
    const b = a + Math.PI / 4;
    g.limb(c, y + 1.1, s - 0.8, Math.cos(b) * 2.2, y + 1.1, Math.sin(b) * 2.2 - 0.8, 0.05, BAR, 0.05);
  }
  g.cyl(0, y + 2.7, -0.8, 2.85, 2.85, 0.14, 8, WHITE).cyl(0, y + 2.84, -0.8, 2.75, 0.25, 1.1, 8, 0x8a9aa0, 0, 0, false).cyl(0, y + 3.9, -0.8, 0.09, 0.02, 0.6, 5, BAR);
}

/** Small or thin things of a garden: their soft patch is shade enough, and a cast shadow would be a draw of its own. */
export const SHADELESS: ReadonlySet<string> = new Set(['parkrail', 'parkgate', 'aviary', 'rodcluster', 'longplanter', 'noticeboard', 'camerapole', 'bust', 'papyrus', 'turtle', 'goldfish', 'pigeon', 'playslide', 'flowers', 'bloom', 'rampartgap', 'rampartcorner', 'polveriera', 'bifora', 'rovina']);

export const PARK = {
  // Three metres of straight grey-blue bars on a low wall of pale rough stone.
  parkrail(g: Geo) {
    for (let i = 0; i < 3; i++) g.box(-1 + i, 0, 0, 1, 0.52 + 0.08 * odd(i), 0.4, ROUGH[i]!);
    g.box(0, 0.58, 0, 3, 0.08, 0.46, STONE);
    bars(g, -1.45, 1.45, 0, 0.66, 1.35);
  },
  // A wide gate of two leaves that stand open towards the inside, between two stone posts.
  parkgate(g: Geo) {
    for (const s of [-1, 1]) {
      g.box(s * 3.2, 0, 0, 0.55, 2.3, 0.55, ROUGH[0]).box(s * 3.2, 2.3, 0, 0.7, 0.16, 0.7, STONE);
      // Each leaf swung in, a little more than square to the fence.
      for (let i = 0; i <= 9; i++) g.box(s * (2.85 + i * 0.025), 0.1, -0.25 - i * 0.28, 0.06, 2.0, 0.06, BAR);
      g.limb(s * 2.85, 0.25, -0.25, s * 3.08, 0.25, -2.75, 0.045, BAR, 0.045).limb(s * 2.85, 1.95, -0.25, s * 3.08, 1.95, -2.75, 0.045, BAR, 0.045);
    }
  },
  // A long pale concrete box with low plants, that keeps cars out.
  longplanter(g: Geo) {
    g.box(0, 0, 0, 2.8, 0.55, 0.8, 0xd4d1c8).box(0, 0.55, 0, 2.6, 0.06, 0.6, 0x6e5a46);
    for (let i = 0; i < 6; i++) g.ball(-1.05 + i * 0.42, 0.7, 0.06 * (i % 2 ? 1 : -1), 0.26, 0.2, 0.26, [0x4d7f43, 0x5d8f4c, 0x3f7040][i % 3]!);
  },
  // A white board with the rules, on two posts.
  noticeboard(g: Geo) {
    g.box(-0.7, 0, 0, 0.08, 2.1, 0.08, DARK).box(0.7, 0, 0, 0.08, 2.1, 0.08, DARK).box(0, 0.95, 0.026, 1.53, 1.1, 0.07, WHITE);
    g.box(0, 1.8, 0.072, 1.2, 0.14, 0.02, 0x2f6db0);
    for (let i = 0; i < 4; i++) g.box(-0.05 * (i % 2), 1.55 - i * 0.14, 0.072, 1.1 - 0.12 * (i % 3), 0.04, 0.02, 0x8b9096);
  },
  // A high white pole with a small camera.
  camerapole(g: Geo) {
    g.cyl(0, 0, 0, 0.1, 0.07, 5.6, 6, WHITE, 0, 0, false).box(0, 5.45, 0.16, 0.18, 0.18, 0.4, WHITE).box(0, 5.48, 0.37, 0.1, 0.1, 0.06, DARK);
  },
  // A sculpture: many thin straight dark rods of different heights, like a stand of reeds.
  rodcluster(g: Geo) {
    g.cyl(0, 0, 0, 0.95, 0.9, 0.14, 9, 0x77736a);
    for (let k = 0; k < 34; k++) {
      const a = k * 2.39996;
      const r = 0.82 * Math.sqrt(odd(k, 0.5698));
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      g.limb(x, 0.1, z, x * 1.14, 3.6 + 2.6 * odd(k), z * 1.14, 0.035, k % 4 ? 0x3b3d40 : 0x55514a, 0.028);
    }
  },
  // Head and shoulders of dark bronze on a tall white pedestal in steps.
  bust(g: Geo) {
    g.box(0, 0, 0, 1.1, 0.25, 1.1, MARBLE).box(0, 0.25, 0, 0.86, 0.25, 0.86, MARBLE).box(0, 0.5, 0, 0.58, 1.3, 0.58, MARBLE).box(0, 1.8, 0, 0.74, 0.14, 0.74, MARBLE);
    g.box(0, 1.1, 0.3, 0.36, 0.4, 0.02, 0xbdb8ac);
    g.box(0, 1.94, 0, 0.7, 0.34, 0.38, BRONZE, 0, 0, 0.6).cyl(0, 2.28, 0, 0.1, 0.1, 0.12, 6, BRONZE).ball(0, 2.56, 0.02, 0.19, 0.23, 0.2, BRONZE);
  },
  // Rockwork of pale grey stone that hangs like stalactites over dark hollows, with the bandstand on top of it.
  rockgrotto(g: Geo) {
    // The hollow behind.
    g.box(0, 0, -0.9, 5.2, 1.9, 3, 0x2b3433);
    // Piers of rock around it, leaving the front open.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      if (Math.sin(a) > 0.8) continue;
      const [x, z] = [Math.cos(a) * 3.2, Math.sin(a) * 2.5 - 0.8];
      const h = 1.7 + 0.7 * odd(k);
      g.limb(x * 1.08, 0, z * 1.05, x * 0.9, h, z * 0.95, 0.75 + 0.3 * odd(k, 0.414), ROCK[k % 3]!, 0.5, 0, 'foot');
      g.ball(x, 0.3, z + 0.2, 0.8, 0.55, 0.75, ROCK[(k + 1) % 3]!);
    }
    // The overhang, lumpy, and what hangs from it.
    for (let k = 0; k < 26; k++) {
      const a = k * 2.39996;
      const r = 3.1 * Math.sqrt((k + 0.5) / 26);
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r * 0.82 - 0.8];
      g.ball(x, 2.05 + 0.3 * odd(k) + (k % 3) * 0.024, z, 0.95, 0.55 + 0.2 * odd(k, 0.414), 0.9, ROCK[k % 3]!);
    }
    for (let k = 0; k < 22; k++) {
      const a = 0.15 + (k / 21) * (Math.PI - 0.3);
      const [x, z] = [Math.cos(a) * (2.6 + 0.6 * odd(k)), Math.sin(a) * 2.2 - 0.8];
      const h = 0.45 + 0.9 * odd(k, 0.732);
      g.cyl(x, 2.0 - h, z, 0.02, 0.22 + 0.1 * odd(k), h, 5, ROCK[k % 3]!, 0, 0, false);
    }
    // Green that has found a hold.
    for (let k = 0; k < 3; k++) g.ball(Math.cos(k * 2.1) * 3, 2.35, Math.sin(k * 2.1) * 2.3 - 0.8, 0.5, 0.32, 0.5, [0x4d7f43, 0x5d8f4c][k % 2]!);
    bandstand(g, 2.5);
  },
  // A rock in the water with a tuft of papyrus.
  papyrus(g: Geo) {
    g.ball(0, 0.1, 0, 0.75, 0.28, 0.65, ROCK[1]).ball(0.3, 0.2, -0.15, 0.35, 0.22, 0.3, ROCK[0]);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.39996;
      const r = 0.12 + 0.34 * odd(k);
      const [x, z, h] = [Math.cos(a) * r, Math.sin(a) * r, 0.9 + 0.8 * odd(k, 0.414)];
      g.limb(x * 0.4, 0.25, z * 0.4, x, h, z, 0.03, 0x6b8f45, 0.02).ball(x, h + 0.05, z, 0.22, 0.09, 0.22, k % 2 ? 0x8fb052 : 0x7a9d48);
    }
  },
  turtle(g: Geo) {
    g.ball(0, 0.14, 0, 0.26, 0.15, 0.32, 0x4f6b3a).ball(0, 0.23, -0.02, 0.17, 0.09, 0.22, 0x6d8246).ball(0, 0.18, 0.37, 0.09, 0.08, 0.11, 0x8a9a54);
    for (const [x, z] of [[-0.24, 0.18], [0.24, 0.18], [-0.22, -0.2], [0.22, -0.2]] as const) g.box(x, 0.005, z, 0.12, 0.06, 0.14, 0x8a9a54);
  },
  // An orange fish just at the surface.
  goldfish(g: Geo) {
    g.ball(0, 0.1, 0.02, 0.09, 0.07, 0.2, ORANGE).sheet([0, 0.1, -0.14], [-0.11, 0.11, -0.34], [0.11, 0.11, -0.34], 0xf29a4a);
  },
  pigeon(g: Geo) {
    g.ball(0, 0.16, 0, 0.11, 0.1, 0.18, 0x8d96a6).ball(0, 0.27, 0.13, 0.07, 0.07, 0.07, 0x5f6c80).box(0, 0.25, 0.21, 0.03, 0.03, 0.07, 0xc9a070);
    g.box(-0.04, 0, 0.02, 0.02, 0.08, 0.02, 0xc0645a).box(0.04, 0, 0.02, 0.02, 0.08, 0.02, 0xc0645a).sheet([0, 0.18, -0.12], [-0.07, 0.17, -0.32], [0.07, 0.17, -0.32], 0x4d5768);
  },
  // A low pale house of one and a half floors with a green front, its door shut; a flat roof with dark skylights.
  aquarium(g: Geo) {
    g.box(0, 0, -1, 20, 5, 19, PALE).box(0, 5, -1, 20.6, 0.35, 19.6, WHITE).box(0, 5.35, -1, 19, 0.1, 18, 0xd9d6cc);
    for (const [x, z, w, d] of [[-5, -5, 3, 5], [5, -5, 3, 5], [-5, 3, 3, 2.4], [5, 3, 3, 2.4]] as const) g.box(x, 5.4, z, w, 0.35, d, 0x46535f);
    g.box(0, 5.4, -3, 3, 0.9, 3, PALE).box(0, 6.3, -3, 3.4, 0.14, 3.4, WHITE);
    // The porch that stands forward, green, with the shut door.
    g.box(0, 0, 10, 12, 4.2, 3, GREEN).box(0, 4.2, 10, 12.6, 0.3, 3.5, WHITE);
    for (const x of [-5.6, -2.2, 2.2, 5.6]) g.box(x, 0, 11.55, 0.5, 4.2, 0.2, PALE);
    g.box(0, 0, 11.52, 2.6, 3, 0.1, 0x25453c).box(0, 0, 11.58, 0.08, 3, 0.04, PALE).box(0, 3.25, 11.55, 6, 0.55, 0.1, 0xf0ead8);
    for (const x of [-3.9, 3.9]) g.box(x, 1.1, 11.52, 2.2, 1.9, 0.08, 0x2e4a55).box(x, 1.1, 11.57, 0.08, 1.9, 0.02, PALE);
    // Tall windows along the sides, in green frames.
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.box(s * 10.03, 1, -8 + i * 4.6, 0.12, 2.8, 2, GREEN).box(s * 10.08, 1.15, -8 + i * 4.6, 0.08, 2.5, 1.6, 0x2e4a55);
    for (let i = 0; i < 4; i++) g.box(-7 + i * 4.6, 1.2, -10.53, 2, 2.4, 0.1, 0x2e4a55);
  },
  // A round cage of thin bars under a pointed cap of mesh.
  aviary(g: Geo) {
    g.cyl(0, 0, 0, 2.6, 2.6, 0.5, 10, STONE);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const [c, s] = [Math.cos(a) * 2.4, Math.sin(a) * 2.4];
      g.box(c, 0.5, s, 0.05, 2.8, 0.05, DARK);
      if (i % 3 === 0) g.limb(c, 3.3, s, 0, 4.7, 0, 0.035, DARK, 0.035);
    }
    for (const y of [1.6, 3.25]) for (let i = 0; i < 10; i++) {
      const [a, b] = [(i / 10) * Math.PI * 2, ((i + 1) / 10) * Math.PI * 2];
      g.limb(Math.cos(a) * 2.42, y, Math.sin(a) * 2.42, Math.cos(b) * 2.42, y, Math.sin(b) * 2.42, 0.05, DARK, 0.05);
    }
    g.ball(0, 4.75, 0, 0.18, 0.18, 0.18, DARK).limb(-1.2, 0.5, 0.2, -0.6, 2.2, 0, 0.12, 0x7f6450, 0.07).limb(-0.6, 1.7, 0, 0.9, 2.1, 0.4, 0.07, 0x7f6450, 0.04);
    for (const [x, y, z, hex] of [[0.5, 2.15, 0.35, 0xf0c04a], [-0.55, 2.3, 0, 0x4f9d6a], [0.9, 0.62, -0.8, 0xf4f2ec]] as const) g.ball(x, y, z, 0.14, 0.14, 0.2, hex).ball(x, y + 0.16, z + 0.12, 0.09, 0.09, 0.09, hex);
  },
  // A small tower to climb into, with a yellow and a red pointed roof.
  playtower2(g: Geo) {
    for (const [x, roof] of [[-0.95, 0xf0c23c], [0.95, 0xd8463a]] as const) {
      for (const px of [-0.6, 0.6]) for (const pz of [-0.6, 0.6]) g.box(x + px, 0, pz, 0.14, 2.9, 0.14, 0x3f6fb0);
      g.box(x, 1.2, 0, 1.4, 0.14, 1.4, 0xc58a52).box(x, 1.34, -0.65, 1.3, 0.7, 0.08, roof === 0xf0c23c ? 0x4f9d6a : 0xf0c23c);
      g.cyl(x, 2.9, 0, 1.05, 0.02, 1.5, 4, roof, 0, 0, false);
    }
    g.box(0, 1.2, 0, 0.6, 0.12, 1, 0xc58a52).box(0, 1.75, 0.45, 0.6, 0.08, 0.06, 0xd8463a);
    for (let i = 0; i < 4; i++) g.box(-0.95, 0.25 + i * 0.28, 0.7 + (3 - i) * 0.14, 0.8, 0.06, 0.16, DARK);
  },
  // An orange slide that runs down towards +z, with its ladder behind.
  playslide(g: Geo) {
    g.box(0, 1.7, -1.1, 0.9, 0.12, 0.8, 0x3f6fb0);
    for (const x of [-0.4, 0.4]) g.box(x, 0, -1.35, 0.1, 2.4, 0.1, 0x3f6fb0).box(x, 0, -0.85, 0.1, 1.7, 0.1, 0x3f6fb0);
    for (let i = 0; i < 5; i++) g.box(0, 0.25 + i * 0.3, -1.9 + i * 0.12, 0.7, 0.05, 0.14, DARK);
    g.quad([-0.35, 1.8, -0.75], [-0.35, 0.32, 1.35], [0.35, 0.32, 1.35], [0.35, 1.8, -0.75], ORANGE).quad([-0.35, 0.32, 1.35], [-0.35, 0.3, 1.9], [0.35, 0.3, 1.9], [0.35, 0.32, 1.35], ORANGE);
    // And its underside.
    g.quad([0.35, 1.8, -0.75], [0.35, 0.32, 1.35], [-0.35, 0.32, 1.35], [-0.35, 1.8, -0.75], ORANGE).quad([0.35, 0.32, 1.35], [0.35, 0.3, 1.9], [-0.35, 0.3, 1.9], [-0.35, 0.32, 1.35], ORANGE);
    for (const x of [-0.4, 0.4]) g.limb(x, 1.9, -0.75, x, 0.45, 1.35, 0.07, 0xf29a4a, 0.07).limb(x, 0.45, 1.35, x, 0.4, 1.9, 0.07, 0xf29a4a, 0.07);
    g.box(0, 0, 1.6, 0.1, 0.3, 0.1, DARK);
  },
  // A children's ride in orange and gold under a pointed top.
  kidride(g: Geo) {
    g.cyl(0, 0, 0, 2.4, 2.4, 0.35, 12, GOLD).cyl(0, 0.35, 0, 0.3, 0.3, 2.6, 8, GOLD, 0, 0, false);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.box(c * 2.15, 0.35, s * 2.15, 0.08, 2.6, 0.08, WHITE);
      // Little cars and horses going round.
      const hex = [0xd8463a, 0x3f6fb0, 0x4f9d6a][i % 3]!;
      g.box(c * 1.45, 0.45, s * 1.45, 0.5, 0.4, 0.5, hex).ball(c * 1.45, 1.05, s * 1.45, 0.2, 0.25, 0.2, WHITE);
    }
    for (let i = 0; i < 12; i++) {
      const [a, b] = [(i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2];
      g.tri3([Math.cos(a) * 2.6, 2.95, Math.sin(a) * 2.6], [0, 4.5, 0], [Math.cos(b) * 2.6, 2.95, Math.sin(b) * 2.6], i % 2 ? ORANGE : GOLD, 0);
      g.quad([Math.cos(a) * 2.6, 2.65, Math.sin(a) * 2.6], [Math.cos(a) * 2.6, 2.95, Math.sin(a) * 2.6], [Math.cos(b) * 2.6, 2.95, Math.sin(b) * 2.6], [Math.cos(b) * 2.6, 2.65, Math.sin(b) * 2.6], i % 2 ? GOLD : ORANGE);
    }
    // The tent from underneath.
    const eave = (i: number): number[] => [Math.cos((i / 12) * Math.PI * 2) * 2.6, 2.65, Math.sin((i / 12) * Math.PI * 2) * 2.6];
    for (let i = 1; i < 11; i++) g.tri3(eave(0), eave(i), eave(i + 1), GOLD, 0);
    g.ball(0, 4.65, 0, 0.2, 0.2, 0.2, GOLD);
  },
  // Three white globes on a dark post.
  triplelamp(g: Geo) {
    g.cyl(0, 0, 0, 0.16, 0.1, 0.5, 6, DARK).cyl(0, 0.5, 0, 0.07, 0.05, 2.9, 5, DARK, 0, 0, false);
    g.ball(0, 3.75, 0, 0.24, 0.24, 0.24, WHITE);
    for (const s of [-1, 1]) g.limb(0, 2.9, 0, s * 0.45, 3.1, 0, 0.035, DARK, 0.035).ball(s * 0.45, 3.32, 0, 0.21, 0.21, 0.21, WHITE);
  },
};
