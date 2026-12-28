/** Lorries, coaches and everything else that works on the road. Built like the cars, see cars.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { flat, lights, patch, tyres } from './cars';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, RED, STEEL, T, TYRE, WHITE, WOOD, YELLOW, type P } from './parts';

type Key = Extract<ArchKey, 'coach' | 'minibus' | 'schoolbus' | 'mover' | 'tipper' | 'tanker' | 'transporter' | 'refuse' | 'sweeper' | 'plough' | 'towtruck'>;

const AMBER = 0xffb347;

/** The cab of a lorry with its front at `z`, dark glass all around and the roof in its own colour. */
function cab(g: Geo, z: number, h = 2.1, hex = WHITE, tint = T): void {
  const [y, m] = [0.5, z - 0.88];
  g.box(0, y, m, 2.36, h * 0.52, 1.74, hex, tint).box(0, y + h * 0.52, m, 2.32, h * 0.38, 1.7, GLASS, 0, 0, 0.96, 0.88).box(0, y + h * 0.9, m - 0.03, 2.26, h * 0.12, 1.56, hex, tint);
}

function beacons(g: Geo, y: number, z: number, at = 0.75): void {
  for (const s of [-1, 1]) g.box(s * at, y, z, 0.34, 0.2, 0.3, AMBER, 0, ALWAYS);
}

/** What a car on a lorry looks like. */
function load(g: Geo, y: number, z: number, hex: number, d = 3): void {
  g.box(0, y, z, 1.72, 0.52, d, hex, 0, 0, 0.94).box(0, y + 0.5, z - d * 0.06, 1.5, 0.46, d * 0.62, GLASS, 0, 0, 0.84, 0.74).box(0, y + 0.95, z - d * 0.06, 1.24, 0.07, d * 0.44, hex);
}

/** A parallelogram on a roof: from x -w to w, `long` metres deep, and further forward on one side. */
function slash(g: Geo, y: number, z: number, w: number, long: number, skew: number, hex: number): void {
  flat(g, y, [-w, z], [w, z + skew], [w, z + skew + long], hex);
  flat(g, y, [-w, z], [w, z + skew + long], [-w, z + long], hex);
}

export const LORRIES: Record<Key, (g: Geo) => void> = {
  // Dark glass from end to end, one colour up to the roof, and two slanting stripes across it.
  coach: (g) => {
    g.box(0, 0.42, 0, 2.5, 1.2, 9.5, WHITE, T).box(0, 1.62, 0, 2.46, 1.0, 9.4, 0x26384c, 0, 0, 0.97, 0.985).box(0, 2.6, -0.05, 2.46, 0.28, 9.1, WHITE, T, 0, 0.9, 0.97).box(0, 1.0, 4.74, 2.1, 1.5, 0.1, 0x26384c);
    slash(g, 2.905, 1.0, 1.08, 0.75, 1.1, CREAM);
    slash(g, 2.905, 2.2, 1.08, 0.36, 1.1, CREAM);
    for (const s of [-1, 1]) {
      const [a, b, c, d]: P[] = [[s * 1.275, 0.5, -1.4], [s * 1.275, 0.5, -0.4], [s * 1.275, 1.6, 1.2], [s * 1.275, 1.6, 0.2]];
      if (s > 0) g.tri3(a!, c!, b!, CREAM, 0).tri3(a!, d!, c!, CREAM, 0);
      else g.tri3(a!, b!, c!, CREAM, 0).tri3(a!, c!, d!, CREAM, 0);
      // The mirrors stick out in front like ears.
      g.box(s * 1.18, 2.25, 4.72, 0.16, 0.5, 0.16, DARK).box(s * 0.6, 2.86, -3.2, 0.72, 0.16, 1.3, 0x4c5a6b);
    }
    g.box(0, 2.86, -0.9, 1.3, 0.16, 1.5, 0x4c5a6b);
    tyres(g, 2.52, 0.48, [-3.35, -2.35, 3.1], 0.32);
    lights(g, 0.86, 0.62, 4.77, -4.77, 0.9, 0.44, 0.22);
  },
  // As wide as a van, with windows all along and a light band across its high roof.
  minibus: (g) => {
    g.box(0, 0.4, -0.35, 2.02, 0.98, 4.9, WHITE, T).box(0, 1.38, -0.35, 1.96, 0.66, 4.8, GLASS, 0, 0, 0.98).box(0, 2.02, -0.35, 2.0, 0.34, 4.8, WHITE, T, 0, 0.86, 0.94);
    for (const z of [-2.65, -1.55, -0.45, 0.65]) g.box(0, 1.38, z, 2.02, 0.66, 0.16, WHITE, T);
    g.box(0, 0.4, 2.34, 1.98, 0.66, 0.88, WHITE, T, 0, 0.96).box(0, 1.05, 2.12, 1.8, 0.98, 0.78, GLASS, 0, 0, 0.93, 0.3).box(0, 2.34, -1.3, 0.9, 0.14, 1.1, STEEL).box(0, 2.34, 0.75, 1.6, 0.05, 0.7, CREAM);
    tyres(g, 2.04, 0.38, [-1.75, 1.75]);
    lights(g, 0.68, 0.7, 2.79, -2.82, 0.8);
  },
  // Black lines along the sides, a bonnet, and a white roof against the sun.
  schoolbus: (g) => {
    g.box(0, 0.5, -0.72, 2.34, 1.12, 6.3, WHITE, T).box(0, 1.62, -0.72, 2.28, 0.64, 6.24, GLASS).box(0, 2.26, -0.72, 2.34, 0.3, 6.3, WHITE, T).box(0, 2.56, -0.72, 2.2, 0.24, 6.1, CREAM, 0, 0, 0.8, 0.96);
    for (const z of [-3.8, -2.7, -1.6, -0.5, 0.6, 1.7]) g.box(0, 1.62, z, 2.34, 0.64, 0.14, WHITE, T);
    g.box(0, 0.82, -0.72, 2.4, 0.09, 6.34, DARK).box(0, 1.36, -0.72, 2.4, 0.09, 6.34, DARK);
    g.box(0, 0.5, 3.12, 1.9, 0.98, 1.44, WHITE, T, 0, 0.92).box(0, 0.62, 3.82, 1.2, 0.6, 0.1, DARK).box(0, 1.62, 2.46, 2.1, 0.62, 0.1, GLASS);
    for (const s of [-1, 1]) g.box(s * 0.85, 2.4, 2.44, 0.34, 0.24, 0.14, RED, 0, LAMP).box(s * 0.85, 2.4, -3.88, 0.34, 0.24, 0.14, RED, 0, LAMP);
    g.box(0, 2.78, 1.2, 0.8, 0.09, 0.8, DARK).box(0, 2.78, -2.6, 0.8, 0.09, 0.8, DARK);
    tyres(g, 2.38, 0.46, [-2.3, 2.95], 0.3);
    lights(g, 0.78, 0.86, 3.865, -3.89, 0.95, 0.3, 0.24);
  },
  // The box reaches over the cab. A house on the roof and on both sides says what it is for.
  mover: (g) => {
    g.box(0, 0.5, -0.6, 2.2, 0.35, 5.8, DARK).box(0, 0.8, -0.95, 2.42, 2.35, 5.2, WHITE, T).box(0, 2.35, 2.34, 2.42, 0.72, 1.42, WHITE, T, 0, 0.98);
    g.box(0, 0.5, 2.62, 2.3, 0.95, 1.9, CREAM).box(0, 1.45, 2.5, 2.2, 0.9, 1.6, GLASS, 0, 0, 0.98, 0.9);
    const [y, z] = [3.18, -1.2];
    g.box(0, 3.1, z - 0.55, 1.2, 0.08, 1.1, CREAM).box(0.1, 3.12, z - 0.72, 0.36, 0.09, 0.6, DARK);
    flat(g, y, [-0.95, z], [0.95, z], [0, z + 0.95], CREAM);
    for (const s of [-1, 1]) {
      const x = s * 1.255;
      g.box(s * 1.21, 1.1, -1.2, 0.09, 0.8, 1.2, CREAM);
      const [a, b, c]: P[] = [[x, 1.9, -1.2 + s * 0.9], [x, 1.9, -1.2 - s * 0.9], [x, 2.6, -1.2]];
      g.tri3(a!, b!, c!, CREAM, 0);
    }
    g.box(0, 0.9, -3.56, 2.1, 2.1, 0.08, CREAM).box(0, 0.9, -3.58, 0.08, 2.1, 0.1, DARK);
    tyres(g, 2.4, 0.46, [-2.3, 2.5], 0.3);
    lights(g, 0.85, 0.72, 3.59, -3.65, 0.56, 0.38, 0.22);
  },
  // Open on top. Sand, rubble or logs, or nothing at all.
  tipper: (g) => {
    g.box(0, 0.5, -0.8, 2.1, 0.32, 5.2, TYRE);
    cab(g, 3.44);
    const steel = 0x6d7f91;
    g.box(0, 0.86, -0.98, 2.3, 0.12, 4.8, DARK);
    for (const s of [-1, 1]) {
      g.box(s * 1.18, 0.86, -0.98, 0.12, 1.15, 4.9, steel);
      for (const z of [-2.7, -1.5, -0.3, 0.9]) g.box(s * 1.21, 0.86, z, 0.11, 1.1, 0.14, DARK);
    }
    g.box(0, 0.86, -3.42, 2.24, 1.05, 0.1, steel).box(0, 0.86, 1.46, 2.24, 1.5, 0.12, steel).box(0, 2.34, 1.9, 2.3, 0.1, 0.9, steel);
    g.kit(1).box(0, 0.98, -0.98, 2.24, 0.75, 4.78, 0xe0b45c).box(0, 1.73, -0.98, 2.2, 0.65, 4.5, 0xe8c070, 0, 0, 0.3, 0.55);
    g.kit(2).box(0, 0.98, -0.98, 2.24, 0.7, 4.78, 0x8f8a84);
    for (const [x, z, r] of [[0.4, -2.5, 0.6], [-0.45, -1.7, 0.66], [0.45, -0.9, 0.7], [-0.4, 0, 0.62], [0.45, 0.6, 0.55]] as const) g.ball(x, 1.7, z, r, r * 0.8, r, z < -1 ? 0xb9b4aa : 0xa39d95);
    g.kit(3);
    for (const [x, y] of [[-0.72, 1.32], [0, 1.32], [0.72, 1.32], [-0.36, 1.92], [0.36, 1.92]] as const) g.roll(x, y, -1.0 + x * 0.12, 0.35, 4.66, 7, y > 1.5 ? 0x9a6b45 : WOOD);
    g.kit(0);
    tyres(g, 2.34, 0.48, [-2.55, -1.5, 2.5], 0.32);
    lights(g, 0.85, 0.74, 3.46, -3.45, 0.56, 0.4, 0.22);
  },
  // A long drum with a walkway on top.
  tanker: (g) => {
    g.box(0, 0.5, -0.9, 1.9, 0.34, 6.9, DARK);
    cab(g, 4.38);
    g.roll(0, 1.95, -0.98, 1.16, 6.7, 10, 0xdfe5ea);
    for (const z of [-2.9, 0.94]) g.roll(0, 1.95, z, 1.19, 0.9, 10, WHITE, T);
    g.box(0, 3.1, -0.98, 0.62, 0.08, 6.1, DARK);
    for (const z of [-2.2, 0.2]) g.box(0, 3.16, z, 0.5, 0.14, 0.5, YELLOW, 0, 0, 0.8);
    // The ladder, and the orange plate that such a load needs.
    g.box(-0.54, 0.9, -4.38, 0.36, 1.9, 0.07, STEEL);
    patch(g, 0.45, 1.0, -4.4, 0.8, 0.44, -1, 0xf08a2c, 0);
    tyres(g, 2.4, 0.48, [-3.5, -2.45, 3.45], 0.32);
    lights(g, 0.92, 0.74, 4.42, -4.37, 0.56, 0.34, 0.22);
  },
  // Three new cars on the upper deck, two below. None of them has been paid for.
  transporter: (g) => {
    g.box(0, 0.42, -0.8, 2.3, 0.26, 7.9, DARK);
    cab(g, 4.72, 1.78);
    g.box(0, 2.42, -0.05, 2.34, 0.12, 9.4, STEEL);
    for (const s of [-1, 1]) {
      g.box(s * 1.18, 2.42, -0.05, 0.1, 0.3, 9.5, WHITE, T);
      for (const z of [-4.5, 2.7]) g.box(s * 1.15, 0.5, z, 0.14, 2.0, 0.16, WHITE, T);
    }
    load(g, 2.56, 3.05, 0xf0b23a);
    load(g, 2.56, -0.05, 0x3a7ca5);
    load(g, 2.56, -3.15, 0xe9e6de);
    load(g, 0.76, 0.95, 0xc8443c);
    load(g, 0.76, -2.75, 0x6fae9a);
    tyres(g, 2.4, 0.42, [-3.0, 3.7], 0.3);
    lights(g, 0.86, 0.68, 4.75, -4.77, 0.5, 0.38, 0.2);
  },
  // A humped back, a dark mouth behind it, and two bins on their way up.
  refuse: (g) => {
    g.box(0, 0.5, -0.4, 2.1, 0.4, 6.4, TYRE);
    cab(g, 3.86, 2.1, CREAM, 0);
    g.box(0, 0.88, -0.45, 2.46, 1.5, 4.7, WHITE, T).box(0, 2.38, -0.45, 2.46, 0.62, 4.7, WHITE, T, 0, 0.74, 0.92);
    for (const z of [-1.6, 0.7]) g.box(0, 0.88, z, 2.52, 1.5, 0.16, CREAM);
    // Round and round it goes: three arrows on the roof.
    for (let k = 0; k < 3; k++) {
      const a = (k * 6.283) / 3;
      const at = (t: number, r: number): [number, number] => [Math.sin(a + t) * r, -0.45 + Math.cos(a + t) * r * 1.15];
      flat(g, 3.03, at(0, 0.88), at(0, 0.34), at(0.95, 0.62), CREAM);
      flat(g, 3.03, at(-0.75, 0.72), at(-0.75, 0.46), at(0.1, 0.6), CREAM);
    }
    g.box(0, 0.75, -3.02, 2.4, 1.75, 0.5, DARK).box(0, 2.0, -3.12, 2.36, 0.62, 0.72, YELLOW, 0, 0, 0.96).box(0, 0.62, -3.16, 2.46, 0.3, 0.4, RED);
    for (const s of [-1, 1]) g.box(s * 0.58, 0.98, -3.58, 0.72, 0.92, 0.56, 0x3f7d6e, 0, 0, 1.12).box(s * 0.58, 1.9, -3.58, 0.84, 0.09, 0.66, s > 0 ? YELLOW : 0x2f7fa8);
    beacons(g, 2.62, 3.0);
    beacons(g, 2.62, -3.05, 0.95);
    tyres(g, 2.36, 0.48, [-2.2, -1.2, 2.9], 0.32);
    lights(g, 0.85, 0.74, 3.89, -3.38, 0.66, 0.4, 0.22);
  },
  // Small, nearly all window, with two round brushes in front.
  sweeper: (g) => {
    g.box(0, 0.42, 0, 1.4, 0.4, 3.5, DARK).box(0, 0.8, -0.85, 1.6, 1.15, 2.1, WHITE, T, 0, 0.9, 0.86).box(0, 0.7, 1.0, 1.5, 0.42, 1.3, WHITE, T).box(0, 1.12, 0.96, 1.48, 0.86, 1.3, GLASS, 0, 0, 0.9, 0.86).box(0, 1.96, 0.94, 1.44, 0.12, 1.26, CREAM);
    for (const s of [-1, 1]) {
      g.cyl(s * 0.68, 0.02, 1.52, 0.44, 0.3, 0.2, 9, YELLOW).cyl(s * 0.68, 0.22, 1.52, 0.17, 0.17, 0.16, 6, RED).limb(s * 0.45, 0.62, 1.2, s * 0.68, 0.36, 1.52, 0.06, DARK, 0.06);
      g.box(s * 0.42, 0.95, -1.9, 0.5, 0.5, 0.06, s > 0 ? RED : CREAM);
    }
    // The hose that swallows the leaves.
    g.limb(0.45, 1.9, -0.1, 0.45, 2.02, -1.4, 0.2, DARK, 0.2).box(-0.3, 1.93, -0.9, 0.6, 0.06, 0.9, CREAM).box(0, 2.08, 0.9, 0.36, 0.2, 0.3, AMBER, 0, ALWAYS);
    tyres(g, 1.56, 0.36, [-1.15, 0.72], 0.24);
    lights(g, 0.52, 0.8, 1.67, -1.96, 0.62, 0.26, 0.16);
  },
  // Its blade is wider than itself, and it carries its own small mountain of salt.
  plough: (g) => {
    g.box(0, 0.5, -0.7, 2.1, 0.4, 5.9, TYRE);
    cab(g, 3.05);
    g.box(0, 0.88, -1.42, 2.1, 1.1, 4.3, WHITE, T, 0, 1.12, 1.03).box(0, 1.94, -1.42, 2.14, 0.6, 4.2, 0xf4f8fc, 0, 0, 0.35, 0.6).box(0, 0.45, -3.72, 0.6, 0.12, 0.6, STEEL);
    // It pushes the snow to the side of the kerb.
    for (let k = -2; k <= 2; k++) g.box(k * 0.58, 0.05, 3.62 + k * 0.1, 0.59, 1.0, 0.16, k % 2 ? DARK : YELLOW).box(k * 0.58, 1.0, 3.7 + k * 0.1, 0.59, 0.16, 0.32, k % 2 ? DARK : YELLOW);
    g.box(0, 0.5, 3.24, 1.0, 0.36, 0.6, STEEL);
    beacons(g, 2.62, 2.1, 0.7);
    tyres(g, 2.4, 0.5, [-2.7, -1.6, 2.05], 0.32);
    lights(g, 0.9, 1.22, 3.08, -3.68, 0.62, 0.4, 0.24);
  },
  // Somebody else's bad day on the back, or a boom with a hook.
  towtruck: (g) => {
    g.box(0, 0.5, -0.5, 2.1, 0.34, 6.1, TYRE);
    cab(g, 3.58);
    g.box(0, 0.86, -0.98, 2.34, 0.16, 5.2, STEEL).box(0, 1.0, 1.5, 2.2, 1.35, 0.16, DARK);
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) g.box(s * 1.19, 0.8, -3.13 + k * 0.86, 0.1, 0.28, 0.86, k % 2 ? DARK : YELLOW);
    beacons(g, 2.62, 2.7, 0.65);
    g.box(0, 2.6, 2.7, 0.8, 0.12, 0.26, DARK);
    g.kit(1);
    load(g, 1.24, -1.05, 0x6fae9a, 3.8);
    for (const z of [-2.2, 0.15]) for (const s of [-1, 1]) g.roll(s * 0.78, 1.32, z, 0.3, 0.24, 6, TYRE, 0, true);
    // Its nose has met something hard.
    g.box(0.35, 1.72, 0.5, 0.9, 0.08, 0.6, DARK, 0, 0, 0.6);
    g.kit(2).box(0, 1.02, 0.5, 1.1, 0.75, 0.9, YELLOW).limb(0, 1.6, 0.6, 0, 2.95, -3.0, 0.24, YELLOW, 0.18).box(0, 1.75, -3.02, 0.05, 1.05, 0.05, DARK).box(0, 1.45, -3.02, 0.34, 0.34, 0.16, RED);
    g.box(-0.7, 1.02, -1.4, 0.5, 0.35, 1.2, RED).cyl(0.7, 1.02, -1.6, 0.36, 0.36, 0.28, 8, TYRE).kit(0);
    tyres(g, 2.36, 0.46, [-2.3, 2.65], 0.3);
    lights(g, 0.85, 0.74, 3.61, -3.6, 0.55, 0.38, 0.2);
  },
};
