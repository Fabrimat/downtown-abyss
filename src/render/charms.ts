/**
 * How mutations look. Every one that does not already change the ground leaves something on
 * the rim: a charm standing around it, or a part that goes all the way round or points where
 * the hole is going. Whatever is worn is merged into two meshes, however much it is.
 *
 * All of this is off unless the settings say otherwise.
 */
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, RGBADepthPacking, SphereGeometry, type Material } from 'three';
import { TAU, damp } from '../core/math';
import type { Game } from '../sim/game';
import { MUTATIONS, type MutationId } from '../sim/mutations';
import type { Organs } from '../sim/organs';
import { Geo } from './geometry';
import { SURFACE, shared } from './materials';

const INK = 0x261a3f;
const BONE = 0xfff6df;
const GOLD = 0xffc93c;
const RED = 0xe4574c;
const PINK = 0xff8fab;
const GREEN = 0x7fc45a;
const BLUE = 0x5fc3e4;
const STEEL = 0xc9d3dc;
const WOOD = 0xb98556;
const ORANGE = 0xf2703a;
const VIOLET = 0x8a4bd6;

/** Runs f for n points on a circle. */
const ring = (n: number, r: number, f: (x: number, z: number, k: number) => void): void => {
  for (let k = 0; k < n; k++) f(Math.cos((k / n) * TAU) * r, Math.sin((k / n) * TAU) * r, k);
};

/**
 * Small things that stand on the rim and look at the camera. One unit is the radius of the
 * hole; each has about 0.4 to itself.
 */
const CHARMS: Partial<Record<MutationId, (g: Geo) => void>> = {
  rim: (g) => {
    for (const [x, s] of [[-0.12, 0.08], [0.02, 0.12], [0.15, 0.07]] as const) g.ball(x, s, 0, s, s, s, BLUE).cyl(x, s * 1.5, 0, s * 0.75, 0, s * 1.3, 6, BLUE);
  },
  digestion: (g) => void g.box(0, 0, 0, 0.36, 0.22, 0.2, RED).box(0, 0.1, 0.1, 0.37, 0.03, 0.02, BONE).box(-0.08, 0.22, 0, 0.03, 0.08, 0.04, INK).box(0.08, 0.22, 0, 0.03, 0.08, 0.04, INK).box(0, 0.29, 0, 0.2, 0.03, 0.04, INK),
  lungs: (g) => void g.ball(-0.11, 0.17, 0, 0.1, 0.17, 0.09, PINK).ball(0.11, 0.17, 0, 0.1, 0.17, 0.09, PINK).cyl(0, 0.18, 0, 0.03, 0.03, 0.22, 6, BONE),
  echo: (g) => void g.box(-0.18, 0, 0, 0.04, 0.4, 0.05, WOOD).box(0.18, 0, 0, 0.04, 0.4, 0.05, WOOD).box(0, 0.38, 0, 0.42, 0.04, 0.05, WOOD).roll(0, 0.2, 0, 0.14, 0.04, 14, GOLD).roll(0, 0.2, 0.03, 0.05, 0.02, 10, ORANGE),
  trap: (g) => void g.box(0, 0, 0.03, 0.34, 0.03, 0.26, INK).box(0, 0.02, -0.12, 0.34, 0.3, 0.05, GOLD).box(0, 0.08, -0.09, 0.34, 0.05, 0.02, INK).box(0, 0.2, -0.09, 0.34, 0.05, 0.02, INK),
  helping: (g) => {
    g.box(0.1, 0, 0, 0.05, 0.22, 0.03, STEEL).box(0.1, 0.2, 0, 0.09, 0.2, 0.03, STEEL, 0, 0, 0.4);
    g.box(-0.1, 0, 0, 0.05, 0.24, 0.03, STEEL).box(-0.1, 0.22, 0, 0.16, 0.04, 0.03, STEEL);
    for (const x of [-0.165, -0.1, -0.035]) g.box(x, 0.25, 0, 0.03, 0.15, 0.03, STEEL);
  },
  fare: (g) => void g.cyl(0, 0.03, 0, 0.17, 0.2, 0.16, 12, 0x2f5f9d).box(0, 0.02, 0.17, 0.26, 0.03, 0.14, INK).cyl(0, 0.05, 0, 0.18, 0.185, 0.05, 12, GOLD).box(0, 0.1, 0.18, 0.09, 0.08, 0.03, BONE),
  green: (g) => void g.cyl(0, 0, 0, 0.08, 0.12, 0.13, 8, ORANGE).box(0, 0.13, 0, 0.03, 0.12, 0.03, WOOD).ball(-0.08, 0.27, 0, 0.1, 0.07, 0.07, GREEN).ball(0.09, 0.31, 0, 0.11, 0.08, 0.07, GREEN).ball(0, 0.38, 0, 0.06, 0.06, 0.06, PINK),
  rot: (g) => void g.box(0, 0, 0, 0.05, 0.36, 0.05, WOOD).box(0, 0.32, 0, 0.42, 0.07, 0.07, STEEL, 0, 0, 0.75).ball(-0.13, 0.05, 0.03, 0.08, 0.06, 0.07, 0x8d8577).ball(0.14, 0.04, 0, 0.07, 0.05, 0.06, 0x8d8577),
  crumbs: (g) => {
    g.box(0, 0.12, 0, 0.04, 0.32, 0.04, WOOD).box(0, 0, 0, 0.26, 0.15, 0.1, GOLD, 0, 0, 0.5);
    for (const x of [-0.08, 0, 0.08]) g.box(x, 0, 0.052, 0.02, 0.1, 0.02, WOOD);
  },
  acid: (g) => void g.cyl(0, 0, 0, 0.15, 0.13, 0.05, 10, INK).ball(0, 0.15, 0, 0.13, 0.13, 0.13, 0xa7f04c).cyl(0, 0.24, 0, 0.05, 0.05, 0.1, 8, BONE).ball(0.13, 0.32, 0, 0.04, 0.04, 0.04, 0xa7f04c).ball(0.04, 0.4, 0, 0.03, 0.03, 0.03, 0xa7f04c),
  breath: (g) => void g.ball(0, 0.11, 0, 0.14, 0.12, 0.12, BONE).cyl(0, 0.18, 0, 0.07, 0.01, 0.17, 7, BONE).ball(-0.15, 0.27, 0, 0.07, 0.05, 0.05, 0xb6c94f).ball(0.15, 0.31, 0, 0.09, 0.06, 0.05, 0xb6c94f),
  paperwork: (g) => {
    for (let k = 0; k < 5; k++) g.box((k % 2) * 0.03 - 0.015, k * 0.045, (k % 3) * 0.015, 0.3, 0.04, 0.22, [0xe2f1df, 0xf9c6d2, 0xffe07a][k % 3]!);
    g.cyl(0.02, 0.23, 0, 0.06, 0.03, 0.05, 8, INK).ball(0.02, 0.31, 0, 0.05, 0.05, 0.05, RED);
  },
  memory: (g) => void g.roll(0, 0.2, 0, 0.17, 0.08, 14, RED).roll(0, 0.2, 0.04, 0.135, 0.02, 14, BONE).box(0, 0.19, 0.055, 0.025, 0.12, 0.01, INK).box(0.04, 0.19, 0.055, 0.09, 0.025, 0.01, INK).ball(-0.12, 0.38, 0, 0.05, 0.05, 0.05, GOLD).ball(0.12, 0.38, 0, 0.05, 0.05, 0.05, GOLD),
  dish: (g) => void g.cyl(0, 0, 0, 0.2, 0.2, 0.04, 14, BONE).ball(0, 0.05, 0, 0.17, 0.16, 0.17, STEEL).ball(0, 0.23, 0, 0.035, 0.035, 0.035, GOLD),
  finale: (g) => {
    for (const [x, h, c] of [[-0.13, 0.2, BLUE], [0, 0.3, RED], [0.13, 0.22, GOLD]] as const) g.cyl(x, 0.06, 0, 0.05, 0.05, h - 0.06, 7, c).cyl(x, h, 0, 0.07, 0, 0.1, 7, BONE).box(x, 0, 0, 0.015, 0.08, 0.015, INK);
  },
  metabolism: (g) => {
    for (const [x, h] of [[-0.12, 0.22], [0.01, 0.36], [0.13, 0.25]] as const) g.cyl(x, 0, 0, 0.075, 0, h, 6, ORANGE).cyl(x, 0, 0.045, 0.045, 0, h * 0.6, 6, GOLD);
  },
  gluttony: (g) => void g.cyl(0, 0, 0, 0.17, 0.18, 0.06, 12, 0xe0a050).cyl(0, 0.06, 0, 0.19, 0.19, 0.05, 12, 0x7a4028).cyl(0, 0.11, 0, 0.21, 0.19, 0.03, 9, GREEN).cyl(0, 0.14, 0, 0.18, 0.18, 0.03, 12, RED).ball(0, 0.17, 0, 0.18, 0.12, 0.18, 0xe0a050),
  poster: (g) => void g.box(-0.11, 0, 0, 0.03, 0.3, 0.03, WOOD).box(0.11, 0, 0, 0.03, 0.3, 0.03, WOOD).box(0, 0.12, 0.02, 0.32, 0.3, 0.03, BONE).box(0, 0.34, 0.04, 0.26, 0.05, 0.01, RED).roll(0, 0.24, 0.035, 0.07, 0.015, 10, INK),
  lean: (g) => {
    g.box(0, 0.07, 0, 0.26, 0.07, 0.07, BONE);
    for (const x of [-0.15, 0.15]) g.ball(x, 0.06, 0, 0.06, 0.06, 0.05, BONE).ball(x, 0.15, 0, 0.06, 0.06, 0.05, BONE);
  },
  owl: (g) => {
    g.ball(0, 0.15, 0, 0.14, 0.17, 0.12, 0x6d5a8c).cyl(-0.09, 0.26, 0, 0.045, 0, 0.1, 4, 0x6d5a8c).cyl(0.09, 0.26, 0, 0.045, 0, 0.1, 4, 0x6d5a8c).cyl(0, 0.17, 0.12, 0.025, 0, 0.05, 4, ORANGE);
    for (const x of [-0.06, 0.06]) g.roll(x, 0.21, 0.11, 0.055, 0.03, 9, GOLD).roll(x, 0.21, 0.13, 0.025, 0.02, 7, INK);
  },
  sight: (g) => void g.box(0, 0, 0, 0.32, 0.2, 0.12, INK).box(-0.08, 0.2, 0, 0.1, 0.05, 0.08, STEEL).roll(0.03, 0.1, 0.09, 0.075, 0.08, 10, STEEL).roll(0.03, 0.1, 0.14, 0.05, 0.02, 10, BLUE).box(0.11, 0.2, 0, 0.05, 0.03, 0.05, RED),
  tremor: (g) => void g.box(-0.12, 0, 0, 0.14, 0.24, 0.14, 0x8c5a3a, 0, 0, 0.6).box(0.06, 0, 0.02, 0.17, 0.34, 0.15, 0xa8704a, 0, 0, 0.55).box(0.17, 0, 0, 0.1, 0.15, 0.12, 0x8c5a3a, 0, 0, 0.6),
  decoy: (g) => void g.cyl(0, 0, 0, 0.13, 0.15, 0.2, 10, STEEL).cyl(0, 0.2, 0, 0.13, 0.13, 0.015, 10, VIOLET).box(0.07, 0.17, 0, 0.035, 0.24, 0.035, WOOD).box(-0.11, 0.06, 0.09, 0.05, 0.14, 0.04, VIOLET),
  hiccups: (g) => void g.ball(-0.07, 0.09, 0, 0.09, 0.09, 0.09, 0xc6f0ff).ball(0.09, 0.2, 0, 0.065, 0.065, 0.065, 0xc6f0ff).ball(-0.03, 0.31, 0, 0.045, 0.045, 0.045, 0xc6f0ff).ball(0.06, 0.39, 0, 0.03, 0.03, 0.03, 0xc6f0ff),
  litter: (g) => {
    g.ball(0, 0.09, 0, 0.11, 0.09, 0.07, INK);
    for (const [x, y] of [[-0.13, 0.18], [-0.045, 0.24], [0.045, 0.24], [0.13, 0.18]] as const) g.ball(x, y, 0, 0.042, 0.05, 0.04, INK);
  },
  croc: (g) => {
    g.box(0, 0, 0.08, 0.2, 0.08, 0.3, GREEN).box(0, 0.12, 0.05, 0.2, 0.08, 0.32, GREEN);
    for (const x of [-0.07, 0, 0.07]) g.cyl(x, 0.12, 0.2, 0.025, 0, -0.05, 4, BONE);
    for (const x of [-0.07, 0.07]) g.ball(x, 0.23, -0.05, 0.05, 0.05, 0.05, BONE).ball(x, 0.23, -0.01, 0.022, 0.03, 0.022, INK);
  },
  joyride: (g) => {
    ring(12, 0.15, (x, y) => void g.ball(x, 0.2 + y, 0, 0.045, 0.045, 0.04, INK));
    g.box(0, 0.18, 0, 0.28, 0.04, 0.03, STEEL).box(0, 0.05, 0, 0.04, 0.15, 0.03, STEEL).roll(0, 0.2, 0.02, 0.045, 0.03, 8, RED);
  },
  glide: (g) => void g.ball(0, 0.1, 0, 0.17, 0.11, 0.12, GOLD).ball(0.1, 0.25, 0, 0.09, 0.09, 0.08, GOLD).box(0.2, 0.22, 0, 0.09, 0.03, 0.09, ORANGE).ball(0.12, 0.27, 0.075, 0.02, 0.025, 0.015, INK).ball(-0.16, 0.17, 0, 0.05, 0.06, 0.05, GOLD),
  seafood: (g) => void g.cyl(0, 0, 0, 0.2, 0.2, 0.035, 14, BONE).ball(0.03, 0.12, 0, 0.14, 0.08, 0.05, ORANGE).box(-0.15, 0.05, 0, 0.07, 0.15, 0.03, ORANGE).ball(0.11, 0.14, 0.045, 0.02, 0.02, 0.02, INK).ball(-0.04, 0.05, 0.12, 0.05, 0.04, 0.04, GOLD),
  haven: (g) => {
    g.ball(0, 0, 0, 0.21, 0.07, 0.16, 0xf3dca4).box(0, 0.03, 0, 0.045, 0.3, 0.045, WOOD);
    for (const [x, z] of [[0.11, 0.02], [-0.11, 0.02], [0.02, 0.1], [0, -0.1]] as const) g.ball(x, 0.34, z, 0.12, 0.035, 0.06, GREEN);
    g.box(0.12, 0.05, 0.08, 0.1, 0.07, 0.07, INK).box(0.12, 0.08, 0.118, 0.03, 0.03, 0.01, GOLD);
  },
  slide: (g) => void g.cyl(0, 0, 0, 0.21, 0.07, 0.24, 6, 0x8d8577).cyl(0, 0.24, 0, 0.075, 0, 0.12, 6, BONE).ball(0.15, 0.06, 0.1, 0.06, 0.06, 0.06, 0x6f675c).ball(-0.1, 0.05, 0.14, 0.05, 0.05, 0.05, 0x6f675c).ball(0.05, 0.035, 0.17, 0.035, 0.035, 0.035, 0x6f675c),
  horizon: (g) => {
    g.ball(0, 0.2, 0, 0.13, 0.13, 0.13, INK);
    ring(16, 0.22, (x, z) => void g.ball(x, 0.2 + z * 0.3, z, 0.035, 0.025, 0.035, x > 0 ? GOLD : ORANGE));
  },
  minefield: (g) => {
    g.ball(0, 0.14, 0, 0.13, 0.13, 0.13, INK).cyl(0, 0.26, 0, 0.03, 0.03, 0.05, 6, RED);
    for (const [x, y] of [[-0.14, 0.2], [0.14, 0.2], [-0.13, 0.07], [0.13, 0.07]] as const) g.ball(x, y, 0.03, 0.03, 0.03, 0.03, STEEL);
  },
  headliner: (g) => void g.cyl(0, 0, 0, 0.1, 0.1, 0.02, 10, INK).box(0, 0, 0, 0.03, 0.28, 0.03, STEEL).ball(0, 0.33, 0, 0.075, 0.085, 0.075, STEEL).cyl(0, 0.25, 0, 0.05, 0.075, 0.05, 8, RED),
  fault: (g) => void g.box(-0.11, 0, 0, 0.17, 0.3, 0.16, GREEN, 0, 0, 0.85).box(0.11, 0, 0, 0.17, 0.2, 0.16, GREEN, 0, 0, 0.85).box(0, 0, -0.03, 0.08, 0.16, 0.1, ORANGE),
  owngoal: (g) => {
    g.ball(0, 0.15, 0, 0.15, 0.15, 0.15, BONE);
    for (const [x, y, z] of [[0, 0.16, 0.13], [-0.1, 0.24, 0.07], [0.1, 0.24, 0.07], [-0.09, 0.06, 0.09], [0.09, 0.06, 0.09]] as const) g.ball(x, y, z, 0.04, 0.04, 0.025, INK);
  },
  licence: (g) => void g.ball(0.02, 0.2, 0, 0.17, 0.1, 0.05, BLUE).box(-0.18, 0.12, 0, 0.07, 0.17, 0.03, BLUE).ball(0.11, 0.23, 0.045, 0.022, 0.022, 0.02, INK).box(0.02, 0, 0, 0.03, 0.12, 0.03, STEEL),
  critic: (g) => {
    ring(5, 0.12, (x, z) => void g.ball(-z, 0.2 + x, 0, 0.065, 0.065, 0.035, GOLD));
    g.ball(0, 0.2, 0.01, 0.1, 0.1, 0.045, GOLD).box(-0.05, 0, 0, 0.07, 0.12, 0.02, RED).box(0.05, 0, 0, 0.07, 0.12, 0.02, RED);
  },
};

/** Parts that go all the way round. */
const ROUND: Partial<Record<MutationId, (g: Geo, level: number) => void>> = {
  legs: (g) => ring(8, 1.24, (x, z) => void g.ball(x * 1.06, 0.08, z * 1.06 + 0.06, 0.13, 0.1, 0.19, ORANGE).ball(x * 1.06, 0.03, z * 1.06 + 0.06, 0.14, 0.05, 0.2, BONE).box(x, 0.1, z, 0.1, 0.2, 0.1, INK)),
  ice: (g) => ring(20, 1.12, (x, z, k) => void g.cyl(x * (1 + (k % 3) * 0.05), -0.01, z * (1 + (k % 3) * 0.05), 0.1 + (k % 2) * 0.03, 0, 0.2 + (k % 4) * 0.09, 4, k % 2 ? 0xeafaff : 0x8fd6f5)),
  jaw: (g, n) => ring(12, 0.98, (x, z) => void g.cyl(x, 0, z, 0.12, 0, 0.2 + n * 0.06, 4, BONE)),
  rubber: (g) => ring(24, 1.1, (x, z, k) => void g.ball(x, 0.04, z, 0.17, 0.12, 0.17, k % 4 < 2 ? 0x2b2f3a : GOLD)),
  // Eight arms that curl up out of the shaft, with pale suckers.
  kraken: (g) =>
    ring(8, 1, (x, z, k) => {
      const lean = k % 2 ? 0.09 : -0.09;
      for (let j = 0; j < 5; j++) {
        const out = 1.02 + 0.15 * j - 0.028 * j * j;
        const s = 0.125 - 0.02 * j;
        const px = x * out - z * lean * j;
        const pz = z * out + x * lean * j;
        g.ball(px, 0.04 + 0.13 * j, pz, s, 0.1, s, 0xc4516c);
        if (j < 4) g.ball(px + x * s * 0.8, 0.06 + 0.13 * j, pz + z * s * 0.8, 0.04, 0.04, 0.04, 0xffc7cf);
      }
    }),
};

/** Parts that point where the hole is going, which is along +x. */
const AHEAD: Partial<Record<MutationId, (g: Geo) => void>> = {
  octane: (g) => {
    for (const z of [-0.26, 0.26]) g.roll(-1.4, 0.15, z, 0.13, 0.5, 9, STEEL, 0, true).roll(-1.655, 0.15, z, 0.085, 0.02, 9, INK, 0, true);
  },
  // A spoiler: two stripes and a wing.
  runup: (g) => {
    for (const z of [-0.5, 0.5]) g.box(-1.35, 0, z, 0.16, 0.3, 0.08, INK);
    g.box(-1.38, 0.3, 0, 0.34, 0.07, 1.5, RED).box(-1.38, 0.33, 0, 0.12, 0.05, 1.52, BONE);
    for (const z of [-0.76, 0.76]) g.box(-1.38, 0.2, z, 0.42, 0.26, 0.06, INK);
  },
  cone: (g) => {
    for (let k = 0; k < 4; k++) g.roll(1.2 + k * 0.15, 0.19 + k * 0.02, 0, 0.15 + k * 0.05, 0.16, 10, k % 2 ? 0xd8452f : ORANGE, 0, true);
    g.roll(1.732, 0.25, 0, 0.25, 0.02, 10, INK, 0, true);
  },
};

interface Part {
  g: Geo;
  x: number;
  z: number;
  s: number;
}

/** Merges geometries that Geo has built, each moved to its place. */
function merge(parts: Part[]): BufferGeometry {
  const built = parts.map(({ g }) => g.build());
  const n = built.reduce((k, b) => k + b.getAttribute('position').count, 0);
  const pos = new Float32Array(n * 3);
  const nor = new Int8Array(n * 3);
  const col = new Uint16Array(n * 3);
  let at = 0;
  built.forEach((b, k) => {
    const p = b.getAttribute('position').array;
    const { x, z, s } = parts[k]!;
    for (let i = 0; i < p.length; i += 3) {
      pos[at + i] = p[i]! * s + x;
      pos[at + i + 1] = p[i + 1]! * s;
      pos[at + i + 2] = p[i + 2]! * s + z;
    }
    nor.set(b.getAttribute('normal').array, at);
    col.set(b.getAttribute('color').array, at);
    at += p.length;
  });
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3, true));
  out.setAttribute('color', new BufferAttribute(col, 3, true));
  return out;
}

/** Every point is lifted by the land right under it, or by the water, so the whole ring follows a slope. */
const LIFTED = /* glsl */ `
#include <begin_vertex>
transformed.y += (surface((modelMatrix * vec4(position, 1.)).xz) - uLift) / length(modelMatrix[1].xyz);
`;

/**
 * Drawn in front of whatever hides the hole, because that is only seen through. Among themselves
 * they keep their depth. Their shadows only need the land.
 */
function upFront<T extends Material>(m: T, front = true): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uLift;\nuniform vec4 uHole;\n${SURFACE}`).replace('#include <begin_vertex>', LIFTED);
    if (front) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.z * .05 - gl_Position.w * .9;');
  };
  return m;
}

/** Charms are drawn larger while there are few of them. */
const CHARM_SIZE = 1.75;
const CHARM_AT = 1.62;
/** The eye of the craving, behind the hole: where it stands, and how high its middle is. */
const EYE_AT = -1.2;
const EYE_UP = 0.4;
const SHAFT = 0x6e3b4e;

export class Charms {
  /** Moves and grows with the hole. */
  readonly group = new Group();
  private readonly material = upFront(new MeshLambertMaterial({ vertexColors: true }));
  private readonly rim = new Mesh(new BufferGeometry(), this.material);
  private readonly ahead = new Mesh(new BufferGeometry(), this.material);
  private readonly pupil = new Mesh(new SphereGeometry(0.13, 12, 10), upFront(new MeshBasicMaterial({ color: INK })));
  private readonly shadow = upFront(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), false);
  /** What it is dressed for. */
  private organs: Organs | null = null;
  private fits = 0;
  private full = false;
  private fresh = 0;
  private stretch = 0;

  constructor() {
    for (const m of [this.rim, this.ahead, this.pupil]) {
      m.frustumCulled = false;
      m.castShadow = m !== this.pupil;
      m.customDepthMaterial = this.shadow;
      this.group.add(m);
    }
    // Before the first mutation there is nothing to draw. This never shows, it is there for the rehearsal.
    const double = new Mesh(merge([{ g: new Geo().box(0, 0, 0, 1, 1, 1, INK), x: 0, z: 0, s: 1 }]), this.material);
    double.visible = false;
    double.castShadow = true;
    double.customDepthMaterial = this.shadow;
    this.group.add(double);
  }

  private dress(game: Game, full: boolean): void {
    const { level } = game.organs;
    const round = new Geo();
    const parts: Part[] = [{ g: round, x: 0, z: 0, s: 1 }];
    const front = new Geo();
    for (const m of MUTATIONS) {
      const id = m.id as MutationId;
      if (!full || !level[id]) continue;
      ROUND[id]?.(round, level[id]);
      AHEAD[id]?.(front);
      const charm = CHARMS[id];
      if (!charm) continue;
      const g = new Geo();
      // Evolved ones stand on gold.
      if (m.tier === 4) g.cyl(0, 0, 0, 0.21, 0.19, 0.035, 14, GOLD);
      charm(g);
      parts.push({ g, x: 0, z: 0, s: 1 });
    }
    // The first one stands at the back, where it is seen best, and the others on both sides of it.
    // The eye of the craving takes that place for itself.
    const eye = full && level.eye > 0;
    const n = parts.length - 1 + (eye ? 1 : 0);
    const apart = Math.min(0.48, TAU / Math.max(1, n));
    parts.slice(1).forEach((p, i) => {
      const k = eye ? i + 1 : i;
      const a = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * apart;
      p.x = Math.cos(a) * CHARM_AT;
      p.z = Math.sin(a) * CHARM_AT;
      p.s = Math.max(0.8, (CHARM_SIZE * apart) / 0.48);
    });
    if (full && level.crowd) for (const s of [-1, 1]) round.ball(s * 0.24, 0.12, 1.08, 0.28, 0.13, 0.12, 0x4a3428).ball(s * 0.52, 0.2, 1.08, 0.13, 0.08, 0.08, 0x4a3428).ball(s * 0.62, 0.3, 1.08, 0.07, 0.07, 0.06, 0x4a3428);
    if (full && level.tongue) round.box(0.3, -0.02, 1.15, 0.36, 0.05, 0.62, PINK).ball(0.3, 0.005, 1.46, 0.18, 0.05, 0.16, PINK).box(0.3, 0.03, 1.12, 0.03, 0.012, 0.5, 0xd85f80);
    // It grows out of the rim, and its lid is behind it, or it would hide the eye from above.
    if (eye) round.cyl(0, -0.03, EYE_AT, 0.24, 0.13, 0.22, 10, SHAFT).ball(0, EYE_UP, EYE_AT, 0.32, 0.31, 0.31, BONE).ball(0, EYE_UP, EYE_AT - 0.2, 0.35, 0.33, 0.24, SHAFT);
    for (const [mesh, geo] of [
      [this.rim, merge(parts)],
      [this.ahead, merge([{ g: front, x: 0, z: 0, s: 1 }])],
    ] as const) {
      mesh.geometry.dispose();
      mesh.geometry = geo;
      mesh.visible = geo.getAttribute('position').count > 0;
    }
    this.pupil.visible = eye;
  }

  update(game: Game, dt: number, calm: boolean, full: boolean): void {
    const { organs, hole } = game;
    if (organs !== this.organs || organs.fits !== this.fits || full !== this.full) {
      this.dress(game, full);
      this.fresh = organs !== this.organs || calm ? 0 : 1;
      this.organs = organs;
      this.fits = organs.fits;
      this.full = full;
    }
    this.fresh = Math.max(0, this.fresh - dt * 2);
    // Something new pops up with a little bounce, and the jaw really drops.
    const pop = 1 + Math.sin(this.fresh * Math.PI) * 0.22;
    this.rim.scale.set(1 + organs.gape * 0.06, pop * (1 + organs.gape * 0.9), 1 + organs.gape * 0.06);
    this.ahead.rotation.y = -Math.atan2(organs.dz, organs.dx);
    this.stretch += ((game.gulpTime > 0 ? 1 : 0) - this.stretch) * damp(12, dt);
    this.ahead.scale.set(1 + this.stretch * 0.25, 1 + this.stretch * 0.3, 1 + this.stretch * 0.12);
    if (this.pupil.visible) {
      const g = organs.gaze;
      const dx = g ? g.x - hole.x : organs.dx;
      const dz = g ? g.z - hole.z + hole.r * 1.5 : organs.dz;
      const d = Math.hypot(dx, dz) || 1;
      // On the side of the ball that the player sees, from above and in front, and from there towards the choice.
      const x = (dx / d) * 0.75;
      const z = 0.73 + (dz / d) * 0.75;
      const k = 0.24 / Math.hypot(x, 0.68, z);
      this.pupil.position.set(x * k, (EYE_UP + 0.68 * k) * pop, EYE_AT + z * k);
    }
  }
}
