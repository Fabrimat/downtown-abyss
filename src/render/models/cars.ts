/**
 * Cars, small vans and caravans. Seen from above it is the roof that tells them apart, so every kind has
 * one of its own. Built from the same primitives as everything else, see geometry.ts.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, RED, STEEL, T, TYRE, WHITE, WOOD, YELLOW, type P } from './parts';

type Key = Extract<ArchKey, 'mini' | 'car' | 'sedan' | 'estate' | 'suv' | 'sports' | 'cabrio' | 'classic' | 'pickup' | 'electric' | 'van' | 'postvan' | 'icevan' | 'caravan' | 'tourer' | 'charger'>;

const MUD = 0x8a7256;
const PRIMER = 0x9a9da6;
const TAN = 0xc99a62;
const CHROME = 0xdfe5ea;
const STRAW = 0xe3c169;
const GREEN = 0x59d08a;
/** Skin, as in geometry.ts. */
const SKIN = 2;

export function tyres(g: Geo, w: number, r: number, at: readonly number[], thick = 0.26): void {
  for (const z of at) for (const s of [-1, 1]) g.roll(s * (w / 2 - thick / 2 + 0.03), r, z, r, thick, 6, TYRE, 0, true);
}

/** A flat patch on the front (`dir` 1) or the back (-1). */
export function patch(g: Geo, x: number, y: number, z: number, w: number, h: number, dir: number, hex: number, glow: number): void {
  const [a, b] = [x - (w / 2) * dir, x + (w / 2) * dir];
  g.tri3([a, y, z], [b, y, z], [b, y + h, z], hex, glow).tri3([a, y, z], [b, y + h, z], [a, y + h, z], hex, glow);
}

/** Two white lights in front and two red ones behind. `at` is how far out they are. */
export function lights(g: Geo, at: number, y: number, front: number, back: number, up = y, w = 0.36, h = 0.17): void {
  for (const s of [-1, 1]) {
    patch(g, s * at, y, front, w, h, 1, LIGHT, LAMP);
    patch(g, s * at, up, back, w * 0.9, h, -1, 0xe23b30, LAMP);
  }
}

/** Something flat on a roof or a bonnet, a triangle seen from above. */
export function flat(g: Geo, y: number, a: readonly [number, number], b: readonly [number, number], c: readonly [number, number], hex: number, glow = 0): Geo {
  const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
  const [p, q, r]: P[] = [[a[0], y, a[1]], up ? [b[0], y, b[1]] : [c[0], y, c[1]], up ? [c[0], y, c[1]] : [b[0], y, b[1]]];
  return g.tri3(p!, q!, r!, hex, glow);
}

/** Kits that several kinds have in common. `y` is the top of the roof, `z` its middle. */
export const KITS = { box: 1, bicycle: 2, mud: 3, patched: 4, sign: 5 } as const;

function roofBox(g: Geo, y: number, z: number): void {
  g.kit(KITS.box);
  for (const e of [-0.5, 0.5]) g.box(0, y, z + e, 1.36, 0.06, 0.08, STEEL);
  g.box(0.08, y + 0.05, z, 0.82, 0.3, 1.75, DARK, 0, 0, 0.84).kit(0);
}

/** Lies on its side: standing up it would be a line from above. */
function bicycle(g: Geo, y: number, z: number): void {
  g.kit(KITS.bicycle);
  for (const e of [-0.5, 0.5]) g.box(0, y, z + e, 1.4, 0.05, 0.08, STEEL);
  for (const e of [-0.56, 0.56]) g.cyl(-0.18, y + 0.07, z + e, 0.36, 0.36, 0.05, 8, TYRE).cyl(-0.18, y + 0.1, z + e, 0.25, 0.25, 0.05, 6, CREAM);
  const h = y + 0.2;
  g.limb(-0.18, h, z - 0.56, 0.24, h, z - 0.18, 0.06, 0xf0703a, 0.06).limb(0.24, h, z - 0.18, 0.2, h, z + 0.4, 0.06, 0xf0703a, 0.06).limb(-0.18, h, z + 0.56, 0.44, h, z + 0.36, 0.06, 0xf0703a, 0.06);
  g.box(0.46, h - 0.04, z + 0.34, 0.08, 0.08, 0.46, DARK).kit(0);
}

/** Along the sides, and what the wheels threw on the bonnet and the boot. */
function mud(g: Geo, w: number, d: number, y: number, bonnet: number, boot: number, top: number): void {
  g.kit(KITS.mud).box(0, y, 0, w + 0.1, 0.2, d * 0.93, MUD);
  g.box(w * 0.2, top, bonnet, w * 0.42, 0.03, 0.42, MUD, 0, 0, 0.8).box(-w * 0.24, top, bonnet + 0.16, w * 0.24, 0.03, 0.3, MUD, 0, 0, 0.7).box(-w * 0.1, top, boot, w * 0.6, 0.03, 0.26, MUD, 0, 0, 0.8).kit(0);
}

/** After an accident: a bonnet and a door from another car, still without paint. */
function patched(g: Geo, w: number, bonnet: number, long: number, top: number, y: number): void {
  g.kit(KITS.patched).box(0.05, top, bonnet, w * 0.8, 0.035, long, PRIMER).box(-w / 2, y, -0.2, 0.06, 0.4, 0.95, PRIMER).kit(0);
}

/** The small car that most people have, also in front of a caravan. */
function hatchback(g: Geo, z = 0): void {
  g.box(0, 0.32, z, 1.85, 0.55, 4.0, WHITE, T, 0, 0.96).box(0, 0.86, z - 0.3, 1.62, 0.6, 2.4, GLASS, 0, 0, 0.82, 0.76).box(0, 1.42, z - 0.32, 1.32, 0.07, 1.78, WHITE, T);
  tyres(g, 1.85, 0.34, [z - 1.25, z + 1.25]);
}

/** A white box on two wheels with a stripe in its own colour. `z` is the middle, `d` the length without the drawbar. */
function cabin(g: Geo, z: number, d: number): void {
  g.box(0, 0.45, z, 2.1, 0.66, d, CREAM).box(0, 1.08, z, 2.16, 0.26, d + 0.06, WHITE, T).box(0, 1.34, z, 2.1, 0.98, d, CREAM, 0, 0, 0.93, 0.86);
  // Windows on both sides and in front, the door on the side of the kerb, and a hatch in the roof.
  g.box(0, 1.48, z - d * 0.26, 2.12, 0.46, d * 0.22, GLASS).box(0, 1.48, z + d * 0.26, 2.12, 0.46, d * 0.2, GLASS).box(0, 1.48, z, 1.4, 0.44, d - 0.02, GLASS).box(-1.05, 0.52, z, 0.1, 1.5, 0.62, 0xb9d3d6);
  g.box(0.1, 2.32, z + d * 0.12, 0.72, 0.1, 0.72, 0x7fb6c9).box(-0.35, 2.32, z - d * 0.24, 0.6, 0.16, 0.5, STEEL);
  g.box(0, 0.42, z + d / 2 + 0.45, 0.12, 0.1, 0.9, DARK).box(0, 0.5, z + d / 2 + 0.2, 0.9, 0.42, 0.36, STEEL);
  tyres(g, 2.1, 0.34, [z - 0.15]);
}

export const CARS: Record<Key, (g: Geo) => void> = {
  // Hardly longer than wide, with a white roof.
  mini: (g) => {
    g.box(0, 0.3, 0, 1.62, 0.58, 2.88, WHITE, T, 0, 0.95).box(0, 0.86, -0.2, 1.5, 0.52, 2.05, GLASS, 0, 0, 0.86, 0.82).box(0, 1.37, -0.2, 1.34, 0.09, 1.72, CREAM);
    tyres(g, 1.64, 0.3, [-0.95, 0.95]);
    lights(g, 0.52, 0.55, 1.45, -1.45, 0.6, 0.3, 0.2);
    mud(g, 1.64, 2.88, 0.32, 1.12, -1.26, 0.87);
  },
  car: (g) => {
    hatchback(g);
    lights(g, 0.6, 0.55, 2.01, -2.01, 0.6);
    roofBox(g, 1.49, -0.32);
    bicycle(g, 1.49, -0.32);
    mud(g, 1.85, 4, 0.34, 1.4, -1.68, 0.86);
    patched(g, 1.85, 1.42, 0.86, 0.86, 0.4);
    // Something hot is on its way: the lit sign of a kitchen.
    g.kit(KITS.sign).box(0, 1.49, -0.1, 1.0, 0.42, 0.4, CREAM, 0, LAMP, 1, 0.3).box(0, 1.49, -0.1, 1.06, 0.12, 0.5, RED).kit(0);
  },
  sedan: (g) => {
    g.box(0, 0.32, 0, 1.9, 0.52, 4.6, WHITE, T, 0, 0.96).box(0, 0.83, -0.15, 1.64, 0.55, 2.5, GLASS, 0, 0, 0.82, 0.66).box(0, 1.35, -0.15, 1.34, 0.07, 1.6, WHITE, T);
    tyres(g, 1.9, 0.34, [-1.45, 1.45]);
    lights(g, 0.62, 0.52, 2.31, -2.31, 0.58, 0.4);
    roofBox(g, 1.42, -0.15);
    mud(g, 1.9, 4.6, 0.34, 1.66, -1.8, 0.83);
    patched(g, 1.9, 1.66, 1.0, 0.83, 0.38);
  },
  // The roof goes all the way back, with rails along it.
  estate: (g) => {
    g.box(0, 0.32, 0, 1.88, 0.52, 4.7, WHITE, T, 0, 0.96).box(0, 0.83, -0.68, 1.66, 0.55, 3.24, GLASS, 0, 0, 0.84, 0.88).box(0, 1.36, -0.7, 1.4, 0.07, 2.88, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.62, 1.43, -0.7, 0.07, 0.07, 2.5, DARK);
    tyres(g, 1.88, 0.34, [-1.5, 1.45]);
    lights(g, 0.62, 0.52, 2.36, -2.36, 0.6, 0.38);
    roofBox(g, 1.5, -0.55);
    bicycle(g, 1.5, -0.6);
    mud(g, 1.88, 4.7, 0.34, 1.62, 1.1, 0.83);
    patched(g, 1.88, 1.62, 1.1, 0.83, 0.38);
  },
  // Tall, dark along the bottom, a spare wheel on its back.
  suv: (g) => {
    g.box(0, 0.36, 0.08, 1.98, 0.3, 4.42, DARK).box(0, 0.6, 0.08, 1.92, 0.5, 4.3, WHITE, T, 0, 0.97).box(0, 1.09, -0.32, 1.78, 0.5, 3.1, GLASS, 0, 0, 0.88, 0.86).box(0, 1.58, -0.36, 1.56, 0.08, 2.66, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.7, 1.66, -0.36, 0.08, 0.08, 2.3, DARK);
    g.roll(0, 0.98, -2.18, 0.36, 0.22, 7, TYRE).roll(0, 0.98, -2.24, 0.2, 0.2, 6, STEEL);
    tyres(g, 1.98, 0.42, [-1.35, 1.42], 0.3);
    lights(g, 0.66, 0.78, 2.27, -2.12, 0.8, 0.4, 0.2);
    roofBox(g, 1.67, -0.4);
    mud(g, 1.98, 4.5, 0.4, 1.7, 1.42, 1.1);
    g.kit(KITS.sign).box(0, 1.66, 0.6, 1.3, 0.16, 0.14, LIGHT, 0, LAMP).kit(0);
  },
  // Low and wide with a wing. Some have stripes.
  sports: (g) => {
    g.box(0, 0.2, 0, 1.9, 0.4, 4.3, WHITE, T, 0, 0.93).box(0, 0.58, -1.05, 1.8, 0.2, 1.9, WHITE, T, 0, 0.9).box(0, 0.6, -0.3, 1.5, 0.45, 2.1, GLASS, 0, 0, 0.72, 0.46).box(0, 1.03, -0.34, 1.12, 0.07, 1.0, WHITE, T);
    g.box(0, 0.77, -1.45, 1.0, 0.03, 0.55, DARK).box(0, 1.0, -1.98, 1.76, 0.07, 0.36, DARK).box(-0.62, 0.7, -1.95, 0.1, 0.31, 0.2, DARK).box(0.62, 0.7, -1.95, 0.1, 0.31, 0.2, DARK);
    for (const s of [-1, 1]) flat(g, 0.64, [s * 0.86, 1.0], [s * 0.5, 1.9], [s * 0.82, 1.75], DARK);
    tyres(g, 1.92, 0.3, [-1.35, 1.32], 0.3);
    lights(g, 0.62, 0.36, 2.16, -2.16, 0.4, 0.42, 0.13);
    g.kit(1);
    for (const s of [-1, 1]) g.box(s * 0.2, 0.59, 1.36, 0.22, 0.035, 1.3, CREAM).box(s * 0.2, 1.08, -0.34, 0.22, 0.045, 1.04, CREAM);
    g.kit(2).box(0, 0.59, 1.36, 1.0, 0.035, 1.2, DARK, 0, 0, 0.8).kit(0);
  },
  // Open, with somebody in it when it drives, or with its roof up.
  cabrio: (g) => {
    g.box(0, 0.32, 0, 1.8, 0.5, 4.1, WHITE, T, 0, 0.96).box(0, 0.8, -0.5, 1.42, 0.045, 2.0, DARK).box(0, 0.8, -1.62, 1.44, 0.17, 0.36, 0x6b4f45, 0, 0, 0.92);
    for (const s of [-1, 1]) g.box(s * 0.36, 0.84, -0.05, 0.54, 0.1, 0.5, TAN).box(s * 0.36, 0.84, -0.36, 0.54, 0.4, 0.14, TAN);
    g.box(0, 0.84, -1.12, 1.24, 0.24, 0.42, TAN).box(0, 0.8, 0.58, 1.46, 0.4, 0.07, GLASS, 0, 0, 0.9).box(0, 1.19, 0.58, 1.36, 0.05, 0.12, CHROME);
    tyres(g, 1.8, 0.33, [-1.28, 1.28]);
    lights(g, 0.58, 0.54, 2.06, -2.06, 0.58);
    g.kit(1).box(0, 0.8, -0.52, 1.54, 0.56, 2.26, 0x4b4454, 0, 0, 0.82, 0.68).box(0, 0.93, -1.42, 0.9, 0.2, 0.36, GLASS).kit(2);
    g.box(0.36, 0.94, -0.12, 0.44, 0.44, 0.26, 0xe4574c).box(0.36, 1.38, -0.12, 0.28, 0.27, 0.27, WHITE, SKIN).box(0.36, 1.6, -0.18, 0.32, 0.1, 0.32, 0x4a3428);
    g.box(-0.36, 0.94, -0.12, 0.42, 0.42, 0.26, CREAM).box(-0.36, 1.36, -0.12, 0.27, 0.26, 0.27, WHITE, SKIN).box(-0.36, 1.58, -0.12, 0.56, 0.06, 0.56, STRAW).box(-0.36, 1.62, -0.12, 0.3, 0.1, 0.3, STRAW).kit(0);
  },
  // A long narrow bonnet between round wings, lamps on stalks and a spare wheel at the back.
  classic: (g) => {
    g.box(0, 0.44, 0.98, 0.92, 0.52, 1.72, WHITE, T, 0, 0.84, 1).box(0, 0.4, -0.72, 1.42, 0.62, 2.1, WHITE, T).box(0, 1.0, -0.66, 1.34, 0.42, 1.7, GLASS, 0, 0, 0.95).box(0, 1.41, -0.68, 1.46, 0.16, 1.98, CREAM, 0, 0, 0.84, 0.88);
    for (const z of [-1.2, 1.18]) g.box(0, 0.46, z, 1.74, 0.3, 1.1, DARK, 0, 0, 0.96, 0.5);
    for (const s of [-1, 1]) {
      g.box(s * 0.42, 0.86, 1.7, 0.24, 0.24, 0.2, LIGHT, 0, LAMP);
      patch(g, s * 0.52, 0.62, -1.8, 0.2, 0.18, -1, 0xe23b30, LAMP);
    }
    g.box(0, 0.36, 0, 1.74, 0.08, 1.6, DARK).box(0, 0.44, 1.86, 0.68, 0.58, 0.08, CHROME).box(0, 0.34, 1.93, 1.5, 0.1, 0.06, CHROME).roll(0, 0.88, -1.84, 0.32, 0.16, 7, TYRE);
    tyres(g, 1.6, 0.36, [-1.2, 1.2], 0.18);
  },
  // A cab in front, an open bed behind. What lies in it is up to its kit.
  pickup: (g) => {
    g.box(0, 0.4, 0, 1.94, 0.42, 5.1, WHITE, T, 0, 0.99).box(0, 0.82, 0.98, 1.88, 0.24, 2.96, WHITE, T, 0, 0.95).box(0, 1.05, 0.35, 1.72, 0.55, 1.68, GLASS, 0, 0, 0.86, 0.74).box(0, 1.58, 0.33, 1.48, 0.08, 1.26, WHITE, T);
    g.box(0, 0.8, -1.52, 1.62, 0.05, 1.92, DARK).box(0, 0.82, -2.47, 1.92, 0.34, 0.1, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 0.89, 0.82, -1.46, 0.12, 0.34, 1.92, WHITE, T);
    tyres(g, 1.98, 0.42, [-1.55, 1.6], 0.3);
    lights(g, 0.68, 0.62, 2.57, -2.57, 0.6, 0.38, 0.19);
    g.kit(1).box(0.36, 0.84, -1.0, 0.74, 0.5, 0.74, WOOD).box(-0.4, 0.84, -0.96, 0.6, 0.4, 0.62, YELLOW).cyl(-0.38, 0.84, -1.85, 0.3, 0.3, 0.62, 7, 0x2f7fa8).box(0.38, 0.84, -1.88, 0.66, 0.34, 0.66, 0xd9574a);
    g.kit(2).box(0, 0.84, -1.06, 1.5, 0.48, 0.76, STRAW).box(0.03, 0.84, -1.9, 1.46, 0.48, 0.76, 0xd8b45a).box(0, 1.32, -1.46, 1.36, 0.42, 0.72, STRAW).kit(0);
    mud(g, 1.98, 5.1, 0.42, 1.9, -1.4, 1.05);
    g.kit(5);
    for (let k = 0; k < 4; k++) g.box(-0.54 + k * 0.36, 0.84 + (k % 2) * 0.05, -1.55, 0.32, 0.34, 1.86, k % 2 ? 0xc9a273 : WOOD);
    g.kit(0);
  },
  // One smooth line, all glass on top, a bar of light from side to side, and a flash on the bonnet.
  electric: (g) => {
    g.box(0, 0.3, 0, 1.88, 0.5, 4.4, WHITE, T, 0, 0.94).box(0, 0.79, -0.18, 1.68, 0.6, 3.2, 0x2f4660, 0, 0, 0.74, 0.46).box(0, 1.38, -0.2, 1.1, 0.04, 1.3, 0x6d9dbb);
    for (const s of [-1, 1]) g.box(s * 0.61, 1.36, -0.2, 0.09, 0.09, 1.7, WHITE, T);
    flat(g, 0.83, [-0.06, 1.98], [0.3, 1.98], [-0.26, 1.62], GREEN, LAMP);
    flat(g, 0.83, [0.06, 1.34], [-0.3, 1.7], [0.28, 1.7], GREEN, LAMP);
    tyres(g, 1.88, 0.35, [-1.42, 1.42]);
    patch(g, 0, 0.56, 2.19, 1.6, 0.11, 1, 0xf2fbff, LAMP);
    patch(g, 0, 0.6, -2.19, 1.6, 0.11, -1, 0xe23b30, LAMP);
    mud(g, 1.88, 4.4, 0.32, 1.5, -1.96, 0.82);
  },
  // Four trades and a clean one.
  van: (g) => {
    g.box(0, 0.38, -0.5, 2.05, 1.95, 4.0, WHITE, T).box(0, 0.38, 2.0, 2.05, 0.85, 1.1, WHITE, T).box(0, 1.23, 1.85, 1.95, 1.0, 0.9, GLASS, 0, 0, 0.92, 0.35);
    tyres(g, 2.1, 0.4, [-1.6, 1.6]);
    lights(g, 0.7, 0.75, 2.57, -2.52, 0.9, 0.36, 0.2);
    // The ladder of a painter, with pots.
    g.kit(1).box(0, 2.33, 0.6, 1.8, 0.09, 0.1, STEEL).box(0, 2.33, -1.8, 1.8, 0.09, 0.1, STEEL);
    for (const x of [0.1, 0.66]) g.box(x, 2.42, -0.6, 0.09, 0.1, 3.7, YELLOW);
    for (let z = -2.2; z < 1.2; z += 0.55) g.box(0.38, 2.44, z, 0.5, 0.05, 0.09, YELLOW);
    for (const z of [-1.5, -0.9, -0.3]) g.cyl(-0.5, 2.33, z, 0.22, 0.22, 0.3, 6, z < -1 ? RED : z < -0.5 ? CREAM : 0x2f7fa8);
    // The pipes of a plumber.
    g.kit(2).box(0, 2.33, 0.6, 1.8, 0.09, 0.1, DARK).box(0, 2.33, -1.8, 1.8, 0.09, 0.1, DARK);
    for (let k = 0; k < 4; k++) g.roll(-0.58 + k * 0.34, 2.55, -0.6 + (k % 2) * 0.2, 0.14, 3.5, 6, k % 2 ? 0xd98a4e : 0xb9c4cc);
    // The bread of a baker, larger than life.
    g.kit(3).ball(0, 2.5, -0.6, 0.55, 0.42, 1.35, 0xc98a45);
    for (const z of [-1.25, -0.6, 0.05]) g.box(0, 2.72, z, 0.62, 0.17, 0.16, 0xf0cf8e, 0, 0, 0.7);
    // And flowers, from the shop to the door.
    g.kit(4).box(0, 2.33, -0.6, 1.5, 0.2, 2.6, 0x5f9e4a);
    for (let k = 0; k < 4; k++) g.cyl(k % 2 ? 0.36 : -0.36, 2.5, -1.45 + k * 0.56, 0.3, 0.42, 0.16, 6, [0xf2a7b8, 0xf4d35e, 0xe4574c][k % 3]!).cyl(k % 2 ? 0.36 : -0.36, 2.64, -1.45 + k * 0.56, 0.16, 0.13, 0.06, 5, CREAM);
    g.kit(0);
  },
  // An envelope on every side.
  postvan: (g) => {
    g.box(0, 0.38, -0.42, 1.96, 1.8, 3.72, WHITE, T, 0, 0.94, 0.97).box(0, 0.38, 1.78, 1.96, 0.8, 1.02, WHITE, T, 0, 0.98).box(0, 1.17, 1.56, 1.86, 0.84, 0.98, GLASS, 0, 0, 0.9, 0.35);
    g.box(0, 2.16, -0.62, 1.56, 0.05, 1.12, CREAM);
    flat(g, 2.235, [-0.76, -1.16], [0.76, -1.16], [0, -0.44], 0xb7a98c);
    for (const s of [-1, 1]) {
      g.box(s * 0.97, 0.95, -0.62, 0.08, 0.72, 1.12, CREAM);
      const [a, b, c]: P[] = [[s * 1.035, 1.65, -0.62 + s * 0.53], [s * 1.035, 1.65, -0.62 - s * 0.53], [s * 1.035, 1.2, -0.62]];
      g.tri3(a!, c!, b!, 0xb7a98c, 0);
    }
    tyres(g, 2.0, 0.36, [-1.4, 1.45]);
    lights(g, 0.66, 0.68, 2.315, -2.305, 0.75);
  },
  // A cone on the roof that nobody can miss, and a counter on the side of the kerb.
  icevan: (g) => {
    g.box(0, 0.4, -0.5, 2.1, 1.05, 4.1, WHITE, T).box(0, 1.45, -0.5, 2.1, 1.0, 4.1, CREAM).box(0, 0.4, 2.02, 2.1, 0.95, 1.12, WHITE, T).box(0, 1.35, 1.86, 2.0, 0.95, 0.88, GLASS, 0, 0, 0.9, 0.35).box(0, 2.45, -0.5, 2.2, 0.12, 4.2, WHITE, T);
    g.box(-1.06, 1.35, -0.6, 0.06, 0.8, 2.0, LIGHT, 0, LAMP).box(-1.12, 1.2, -0.6, 0.26, 0.08, 2.1, CREAM);
    for (let k = 0; k < 6; k++) g.box(-1.17, 2.16, -1.5 + k * 0.36, 0.26, 0.08, 0.36, k % 2 ? CREAM : RED);
    g.limb(0, 2.95, -0.55, 0, 2.72, -2.4, 0.5, 0xd99a4e).ball(0, 3.0, -0.3, 0.58, 0.46, 0.56, 0xf59ab5).ball(0, 3.02, 0.42, 0.5, 0.42, 0.5, 0xfff3d6).ball(0, 3.02, 0.98, 0.2, 0.2, 0.2, RED);
    tyres(g, 2.14, 0.4, [-1.6, 1.65]);
    lights(g, 0.72, 0.75, 2.605, -2.575, 0.8);
  },
  caravan: (g) => {
    cabin(g, -0.42, 4.1);
    lights(g, 0.8, 0.6, 1.655, -2.495, 0.7, 0.24);
    g.kit(1);
    for (const s of [-1, 1]) g.box(s * 0.8, 0, 1.3, 0.12, 0.46, 0.12, STEEL);
    g.kit(0);
  },
  // Car and caravan in one piece.
  tourer: (g) => {
    hatchback(g, 2.42);
    cabin(g, -2.48, 3.9);
    lights(g, 0.6, 0.55, 4.43, -4.45, 0.7);
  },
  charger: (g) => {
    g.box(0, 0, 0, 0.56, 0.12, 0.42, 0xd9d2c2).box(0, 0.12, 0, 0.4, 1.3, 0.28, WHITE, T, 0, 0.9).box(0, 1.42, 0, 0.46, 0.26, 0.34, GREEN, 0, ALWAYS).box(0, 0.95, 0.13, 0.26, 0.3, 0.06, LIGHT, 0, LAMP);
    g.limb(0.16, 1.2, 0, 0.27, 0.42, 0.08, 0.04, DARK, 0.04).limb(0.27, 0.42, 0.08, 0.2, 0.86, 0.16, 0.04, DARK, 0.04);
  },
};
