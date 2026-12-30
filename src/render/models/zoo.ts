/** The zoo: its animals, their fences and signs, the gate, and the glass house. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'elephant' | 'giraffe' | 'lion' | 'zebra' | 'kangaroo' | 'penguin' | 'flamingo' | 'parrot' | 'zoofence' | 'zoowall' | 'zoomural' | 'zooservice' | 'zoogate' | 'zoosign' | 'birdhouse'>;

const WHITE = 0xffffff;
const CREAM = 0xf6efe0;
const DARK = 0x2f3340;
const WOOD = 0xb98556;
const BEAM = 0x7a5538;
const STONE = 0xcbbfa6;
const LEAF = 0x5f9e4a;
const COPING = 0xe4d8c0;
const BRICK = 0xc07a58;
const YELLOW = 0xf0b63c;
const PANE = 0xc4e6e0;
/** Part of the colour of the thing itself, and glows with the lamps at night. */
const T = 1;
const LAMP = 3;
const ALWAYS = 4;

/** Four legs: half of the distance between them, front and back, how thick and how long. */
function legs(g: Geo, x: number, front: number, back: number, w: number, h: number, hex: number, tint: number, hoof = DARK): void {
  // Two faces closer to each other than 2 cm would flicker.
  const foot = Math.max(w * 1.12, w + 0.044);
  for (const s of [-1, 1]) for (const z of [front, back]) g.box(s * x, 0, z, w, h, w, hex, tint).box(s * x, 0, z, foot, h * 0.12, foot, hoof);
}

/** Half a pillar at either end of a piece of the wall, so that two pieces make a whole one. */
function pillars(g: Geo, high = 2.6): void {
  for (const s of [-1, 1]) g.box(s * 1.825, 0, 0, 0.35, high, 0.62, WHITE, T).box(s * 1.8, high, 0, 0.4, 0.16, 0.7, COPING).box(s * 1.85, high + 0.16, 0, 0.3, 0.17, 0.5, COPING, 0, 0, 1, 0.4);
}

/** Bricks on a foot of stone, with a coping on top. */
function wall(g: Geo): void {
  pillars(g);
  g.box(0, 0, 0, 3.3, 0.45, 0.5, STONE).box(0, 0.45, 0, 3.3, 1.65, 0.36, WHITE, T).box(0, 2.1, 0, 3.3, 0.14, 0.56, COPING).box(0, 2.24, 0, 3.3, 0.14, 0.4, COPING, 0, 0, 1, 0.3);
}

export const ZOO: Record<Key, (g: Geo) => void> = {
  elephant: (g) => {
    legs(g, 0.52, 0.85, -0.95, 0.52, 1.25, WHITE, T, CREAM);
    g.ball(0, 1.85, -0.15, 0.92, 0.95, 1.5, WHITE, T).ball(0, 2.3, 1.35, 0.6, 0.68, 0.62, WHITE, T);
    // The ears stand off, and the trunk comes down in three pieces.
    for (const s of [-1, 1]) {
      g.box(s * 0.74, 1.72, 1.12, 0.42, 1.1, 0.12, WHITE, T, 0, 0.8).box(s * 0.28, 1.45, 1.86, 0.1, 0.12, 0.5, CREAM);
      g.box(s * 0.42, 2.42, 1.82, 0.1, 0.12, 0.08, DARK);
    }
    g.box(0, 1.45, 1.86, 0.34, 0.75, 0.32, WHITE, T).box(0, 0.85, 1.94, 0.26, 0.65, 0.26, WHITE, T).box(0, 0.5, 1.98, 0.2, 0.4, 0.2, WHITE, T).box(0, 1.1, -1.68, 0.08, 0.95, 0.08, WHITE, T);
  },
  giraffe: (g) => {
    legs(g, 0.28, 0.75, -0.65, 0.18, 2.1, WHITE, T, 0x6b4a34);
    g.box(0, 2, 0.05, 0.75, 0.85, 1.75, WHITE, T, 0, 0.88);
    g.limb(0, 2.5, 0.75, 0, 4.7, 1.3, 0.28, WHITE, 0.17, T);
    g.box(0, 4.55, 1.45, 0.32, 0.36, 0.72, WHITE, T, 0, 0.85).box(0, 4.55, 1.78, 0.27, 0.22, 0.12, 0x8a5a3a);
    for (const s of [-1, 1]) g.box(s * 0.1, 4.88, 1.28, 0.06, 0.34, 0.06, 0x6b4a34).box(s * 0.24, 4.72, 1.22, 0.22, 0.1, 0.06, WHITE, T).box(s * 0.17, 4.74, 1.55, 0.04, 0.08, 0.08, DARK);
    // Patches, a little proud of the skin.
    for (const s of [-1, 1]) for (const [y, z, w] of [[2.2, 0.5, 0.42], [2.45, -0.05, 0.4], [2.15, -0.45, 0.46], [2.6, 0.55, 0.3]] as const) g.box(s * 0.365, y, z, 0.05, 0.34, w, 0xa3683a);
    for (const [y, z] of [[2.86, -0.4], [2.88, 0.1], [2.86, 0.5]] as const) g.box(0.1, y - 0.03, z, 0.4, 0.05, 0.34, 0xa3683a);
    for (let k = 0; k < 3; k++) g.box(0, 3 + k * 0.5, 0.96 + k * 0.125, 0.5 - k * 0.06, 0.24, 0.3, 0xa3683a);
    g.box(0, 1.6, -0.86, 0.07, 0.9, 0.07, 0x6b4a34);
  },
  lion: (g) => {
    legs(g, 0.24, 0.6, -0.65, 0.2, 0.55, WHITE, T, CREAM);
    g.box(0, 0.48, -0.08, 0.6, 0.56, 1.6, WHITE, T, 0, 0.9);
    // Mostly mane.
    g.ball(0, 0.95, 0.72, 0.46, 0.46, 0.34, 0x9a5a2c).box(0, 0.78, 0.95, 0.42, 0.42, 0.36, WHITE, T, 0, 0.9).box(0, 0.76, 1.16, 0.26, 0.2, 0.14, CREAM).box(0, 0.92, 1.2, 0.12, 0.08, 0.08, DARK);
    for (const s of [-1, 1]) g.box(s * 0.12, 1.02, 1.13, 0.06, 0.07, 0.04, DARK).box(s * 0.26, 1.24, 0.8, 0.14, 0.14, 0.08, WHITE, T);
    g.limb(0, 0.95, -0.85, 0, 0.55, -1.15, 0.05, WHITE, 0.04, T).ball(0, 0.5, -1.17, 0.09, 0.12, 0.09, 0x9a5a2c);
  },
  zebra: (g) => {
    legs(g, 0.2, 0.6, -0.65, 0.15, 0.9, CREAM, 0);
    g.box(0, 0.84, -0.05, 0.6, 0.62, 1.55, CREAM, 0, 0, 0.9).box(0, 1.2, 0.72, 0.27, 0.66, 0.38, CREAM, 0, 0, 0.85).box(0, 1.62, 0.92, 0.25, 0.28, 0.56, CREAM, 0, 0, 0.9).box(0, 1.62, 1.18, 0.2, 0.2, 0.1, DARK);
    for (let k = 0; k < 5; k++) g.box(0, 0.86, -0.68 + k * 0.29, 0.65, 0.56, 0.11, DARK, 0, 0, 0.9, 1);
    for (let k = 0; k < 2; k++) g.box(0, 1.34 + k * 0.24, 0.73, 0.28, 0.09, 0.4, DARK);
    for (const s of [-1, 1]) for (const z of [0.6, -0.65]) for (const y of [0.3, 0.58]) g.box(s * 0.2, y, z, 0.194, 0.09, 0.194, DARK);
    g.box(0, 1.3, 0.5, 0.08, 0.72, 0.16, DARK).box(0, 0.6, -0.9, 0.08, 0.72, 0.08, DARK);
    for (const s of [-1, 1]) g.box(s * 0.09, 1.88, 0.76, 0.07, 0.16, 0.06, CREAM);
  },
  kangaroo: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.2, 0, 0.16, 0.13, 0.14, 0.62, WHITE, T).box(s * 0.21, 0.08, -0.06, 0.17, 0.5, 0.36, WHITE, T).limb(s * 0.19, 1.02, 0.2, s * 0.15, 0.72, 0.5, 0.06, WHITE, 0.05, T).box(s * 0.09, 1.5, 0.2, 0.08, 0.3, 0.06, WHITE, T).box(s * 0.09, 1.38, 0.4, 0.03, 0.06, 0.06, DARK);
    g.ball(0, 0.62, -0.06, 0.33, 0.42, 0.38, WHITE, T).box(0, 0.7, 0.08, 0.36, 0.55, 0.34, WHITE, T, 0, 0.75).box(0, 0.5, 0.22, 0.32, 0.4, 0.12, CREAM).box(0, 1.24, 0.24, 0.23, 0.26, 0.3, WHITE, T, 0, 0.9).box(0, 1.24, 0.43, 0.15, 0.15, 0.16, WHITE, T);
    g.limb(0, 0.5, -0.3, 0, 0.1, -0.85, 0.15, WHITE, 0.07, T);
  },
  penguin: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.11, 0, 0.06, 0.13, 0.05, 0.24, 0xf09a3c).box(s * 0.24, 0.32, 0, 0.05, 0.38, 0.18, DARK).box(s * 0.08, 0.85, 0.12, 0.03, 0.04, 0.04, WHITE);
    g.ball(0, 0.42, 0, 0.23, 0.4, 0.2, DARK).ball(0, 0.4, 0.05, 0.18, 0.33, 0.18, CREAM).ball(0, 0.83, 0, 0.14, 0.15, 0.14, DARK).box(0, 0.79, 0.16, 0.06, 0.05, 0.14, 0xf09a3c).box(0, 0.66, 0.12, 0.2, 0.06, 0.08, YELLOW);
  },
  flamingo: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.08, 0, 0, 0.04, 0.72, 0.04, 0xe8798c);
    g.ball(0, 0.85, -0.05, 0.2, 0.2, 0.34, WHITE, T).box(0, 0.82, -0.38, 0.16, 0.1, 0.16, WHITE, T);
    g.limb(0, 0.92, 0.2, 0, 1.12, 0.34, 0.05, WHITE, 0.045, T).limb(0, 1.12, 0.34, 0, 1.38, 0.2, 0.045, WHITE, 0.04, T);
    g.ball(0, 1.42, 0.24, 0.08, 0.08, 0.11, WHITE, T).box(0, 1.33, 0.37, 0.05, 0.08, 0.12, DARK);
  },
  // With its wings spread, seen mostly from above.
  parrot: (g) => {
    g.ball(0, 0.16, 0, 0.11, 0.11, 0.2, WHITE, T).ball(0, 0.22, 0.2, 0.08, 0.08, 0.09, WHITE, T).box(0, 0.17, 0.28, 0.05, 0.07, 0.06, DARK).box(0, 0.13, -0.26, 0.1, 0.03, 0.24, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.2, 0.18, 0, 0.24, 0.03, 0.2, WHITE, T).box(s * 0.37, 0.18, -0.03, 0.14, 0.03, 0.16, YELLOW);
  },
  zoofence: (g) => {
    g.box(0, 0, 0, 4, 0.28, 0.22, STONE);
    for (const x of [-1.88, 0]) g.box(x, 0.2, 0, 0.18, 1.3, 0.16, BEAM);
    for (const y of [0.55, 0.92, 1.28]) g.box(0, y, 0, 4, 0.13, 0.09, WHITE, T);
  },
  zoowall: wall,
  zoomural: (g) => {
    // The tint is the ground of the picture. An elephant, a giraffe and a flamingo walk across it.
    for (const s of [-1, 1]) g.box(s * 1.825, 0, 0, 0.35, 2.6, 0.62, BRICK).box(s * 1.8, 2.6, 0, 0.4, 0.16, 0.7, COPING).box(s * 1.85, 2.76, 0, 0.3, 0.17, 0.5, COPING, 0, 0, 1, 0.4);
    g.box(0, 0, 0, 3.3, 0.45, 0.5, STONE).box(0, 0.45, 0, 3.3, 1.65, 0.36, BRICK).box(0, 2.1, 0, 3.3, 0.14, 0.56, COPING).box(0, 2.24, 0, 3.3, 0.14, 0.4, COPING, 0, 0, 1, 0.3);
    g.box(0, 0.55, 0.19, 3.1, 1.45, 0.06, CREAM).box(0, 0.62, 0.21, 2.96, 1.31, 0.06, WHITE, T);
    const flat = (x: number, y: number, w: number, h: number, hex: number): void => void g.box(x, y, 0.235, w, h, 0.05, hex);
    flat(-0.95, 1.12, 0.62, 0.42, CREAM);
    flat(-0.52, 1.2, 0.28, 0.4, CREAM);
    flat(-0.36, 0.8, 0.09, 0.42, CREAM);
    for (const x of [-1.16, -0.78]) flat(x, 0.72, 0.16, 0.42, CREAM);
    flat(0.28, 1.14, 0.42, 0.2, DARK);
    flat(0.42, 1.32, 0.1, 0.42, DARK);
    flat(0.5, 1.72, 0.24, 0.1, DARK);
    for (const x of [0.12, 0.44]) flat(x, 0.72, 0.06, 0.44, DARK);
    flat(1.08, 1.12, 0.32, 0.2, 0xe4574c);
    flat(1.2, 1.3, 0.07, 0.32, 0xe4574c);
    flat(1.27, 1.6, 0.18, 0.08, 0xe4574c);
    flat(1.08, 0.72, 0.04, 0.42, 0xe4574c);
  },
  zooservice: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.825, 0, 0, 0.35, 2.75, 0.62, BRICK).box(s * 1.8, 2.75, 0, 0.4, 0.16, 0.7, COPING).box(s * 1.82, 2.91, 0, 0.26, 0.26, 0.26, YELLOW, 0, LAMP);
    // Two wings of boards, closed. Only keepers have the key.
    for (const s of [-1, 1]) {
      g.box(s * 0.825, 0.06, 0, 1.63, 2.2, 0.12, WHITE, T);
      for (const y of [0.35, 1.8]) g.box(s * 0.825, y, 0, 1.54, 0.16, 0.2, BEAM);
      g.box(s * 0.12, 1, 0, 0.08, 0.3, 0.26, DARK);
    }
    g.box(0.85, 1.05, 0.08, 0.8, 0.5, 0.05, CREAM).box(0.85, 1.2, 0.11, 0.5, 0.18, 0.04, DARK);
  },
  zoosign: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.38, 0, 0, 0.09, 1.1, 0.09, BEAM);
    g.box(0, 0.95, 0, 1, 0.68, 0.14, WHITE, T).box(0, 1.03, 0.08, 0.86, 0.52, 0.03, CREAM);
    // The print of a paw.
    g.box(0, 1.1, 0.105, 0.22, 0.17, 0.03, DARK);
    for (const [x, y] of [[-0.17, 1.27], [-0.06, 1.35], [0.06, 1.35], [0.17, 1.27]] as const) g.box(x, y, 0.105, 0.08, 0.09, 0.03, DARK);
  },
  zoogate: (g) => {
    // Two towers of stone with green on top, and between them a board on which three of those who live here walk.
    for (const s of [-1, 1]) {
      g.box(s * 5.3, 0, 0, 2.2, 0.5, 1.6, STONE).box(s * 5.3, 0.5, 0, 1.9, 4.4, 1.3, CREAM, 0, 0, 0.94).box(s * 5.3, 4.9, 0, 2.3, 0.25, 1.6, WHITE, T);
      g.ball(s * 5.3, 5.5, 0, 1, 0.65, 0.75, LEAF).ball(s * 4.9, 5.9, 0.1, 0.55, 0.5, 0.5, 0x79b052);
      g.box(s * 5.3, 2.9, 0.62, 0.9, 1, 0.12, YELLOW, 0, LAMP).box(s * 5.3, 2.9, -0.62, 0.9, 1, 0.12, YELLOW, 0, LAMP);
    }
    g.box(0, 4.6, 0, 8.8, 0.3, 0.5, BEAM).box(0, 4.9, 0, 8.4, 0.95, 0.3, WHITE, T);
    for (const s of [-1, 1]) {
      for (const x of [-1.5, 0, 1.5]) g.cyl(x, 5.02, s * 0.13, 0.36, 0.36, 0.7, 8, CREAM, 0, ALWAYS);
    }
    // An elephant, a giraffe and a lion.
    g.box(-2.6, 6.15, 0, 1.3, 0.6, 0.3, DARK).box(-3.3, 6.25, 0, 0.5, 0.55, 0.3, DARK).box(-3.6, 5.85, 0, 0.14, 0.6, 0.2, DARK);
    for (const x of [-3, -2.2]) g.box(x, 5.85, 0, 0.24, 0.35, 0.28, DARK);
    g.box(0.1, 6.2, 0, 0.9, 0.35, 0.25, DARK).box(-0.28, 6.5, 0, 0.14, 0.75, 0.2, DARK).box(-0.42, 7.1, 0, 0.36, 0.15, 0.2, DARK);
    for (const x of [-0.22, 0.42]) g.box(x, 5.85, 0, 0.1, 0.4, 0.2, DARK);
    g.box(2.8, 6.08, 0, 1, 0.36, 0.25, DARK).box(2.2, 6.1, 0, 0.5, 0.55, 0.28, DARK);
    for (const x of [2.5, 3.2]) g.box(x, 5.85, 0, 0.14, 0.28, 0.24, DARK);
  },
  birdhouse: (g) => {
    g.box(0, 0, 0, 12.6, 0.7, 14.6, STONE);
    // Glass between white ribs, a round roof in four slopes, and a lantern on top of that.
    // At night there is light below the roof and in the lantern. Glass that shines as a whole would be one white block.
    g.box(0, 0.7, 0, 12, 3.4, 14, PANE).box(0, 3.4, 0, 12.06, 0.5, 14.06, 0xf6dfa4, 0, LAMP).box(0, 4.1, 0, 12.2, 1.9, 14.2, PANE, 0, 0, 0.74, 0.8).box(0, 6, 0, 9, 1.2, 11.3, PANE, 0, 0, 0.5, 0.62).box(0, 7.2, 0, 3.6, 0.7, 5.6, 0xf6dfa4, 0, LAMP).box(0, 7.9, 0, 4, 0.2, 6, LEAF);
    for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) g.box(s * 6.02, 0.7, -7 + k * 3.5, 0.16, 3.5, 0.2, WHITE);
    for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) g.box(-6 + k * 3, 0.7, s * 7.02, 0.2, 3.5, 0.16, WHITE);
    g.box(0, 4.05, 0, 12.4, 0.16, 14.4, WHITE);
    // What grows inside leans against the panes, and who lives there sits in it.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const z = -5.2 + k * 3.5;
        g.box(s * 6.02, 0.8, z, 0.08, 1.3 + (k % 3) * 0.55, 2.2 - (k % 2) * 0.7, k % 2 ? LEAF : 0x4b8a55, 0, 0, 1, 0.6);
        g.box(s * 6.05, 2.3 + (k % 2) * 0.6, z + 0.5, 0.08, 0.36, 0.26, [0xe4483c, 0x2f9fd0, YELLOW, 0x3fae6a][k]!);
      }
      for (const x of [-4.4, 4.4]) g.box(x, 0.8, s * 7.02, 1.8, 1.9, 0.08, LEAF, 0, 0, 0.6, 1).box(x + 0.4, 2.6, s * 7.05, 0.26, 0.36, 0.08, s > 0 ? 0xe4483c : 0x2f9fd0);
    }
    // The door looks at whoever comes along the path.
    g.box(0, 0, 7.2, 3, 3.1, 0.7, WHITE).box(0, 0.05, 7.52, 2.2, 2.5, 0.1, 0x35506b, 0, LAMP).box(0, 3.1, 7.3, 3.6, 0.3, 1, WOOD);
  },
};
