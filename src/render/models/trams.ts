/**
 * Trams and what stands along their tracks. The modern one is made of three objects: a cab at each end, the
 * second one turned round, and a middle part, so that it bends at the joints and can break there. All of them
 * look at +z. Built from the same primitives as everything else, see geometry.ts.
 */
import type { ArchKey } from '../../sim/archetypes';
import { ARM, WIRE } from '../../sim/wires';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, RED, SLATE, STEEL, STONE, T, TEAL, TYRE, WHITE, WOOD, YELLOW } from './parts';

type Key = Extract<ArchKey, 'oldtram' | 'tramcab' | 'tramcar' | 'worktram' | 'trammast' | 'wirepole' |'tramwire' | 'wirehang' | 'wireflat' | 'tramsign' | 'tramshelter' | 'tramdeck' | 'tramlight' | 'walklight'>;

const AMBER = 0xffb347;
const BRASS = 0xe0b45c;
const RUBBER = 0x2b2f3a;

/** Two axles close together, half hidden behind the skirt. */
function truck(g: Geo, z: number, r = 0.34): void {
  for (const a of [-0.8, 0.8]) for (const s of [-1, 1]) g.roll(s * 0.78, r, z + a, r, 0.16, 8, TYRE, 0, true);
}

/** The arm on the roof that touches the wire, folded like a knee. `y` is the height of the roof. */
export function arm(g: Geo, y: number, z: number): void {
  g.box(0, y, z, 1.1, 0.12, 1.3, DARK);
  for (const s of [-1, 1]) {
    g.limb(s * 0.4, y + 0.1, z - 0.5, s * 0.34, y + 0.85, z + 0.55, 0.035, STEEL, 0.035);
    g.limb(s * 0.34, y + 0.85, z + 0.55, s * 0.3, WIRE - 0.1, z - 0.3, 0.03, STEEL, 0.03);
  }
  g.box(0, WIRE - 0.12, z - 0.3, 1.5, 0.05, 0.14, DARK);
}

/** Windows on both sides, from z0 to z1, with a post between two of them. */
function windows(g: Geo, w: number, y: number, h: number, z0: number, z1: number, n: number, hex: number): void {
  const d = (z1 - z0) / n;
  g.box(0, y, (z0 + z1) / 2, w, h, z1 - z0, GLASS, 0, LAMP);
  for (let k = 0; k <= n; k++) g.box(0, y - 0.02, z0 + k * d, w + 0.06, h + 0.04, 0.12, hex);
}

/** A pair of doors on both sides. */
function doors(g: Geo, w: number, z: number, hex: number): void {
  g.box(0, 0.36, z, w + 0.08, 2.3, 1.3, hex).box(0, 1.1, z - 0.31, w + 0.14, 1.4, 0.46, GLASS, 0, LAMP).box(0, 1.1, z + 0.31, w + 0.14, 1.4, 0.46, GLASS, 0, LAMP);
}

export const TRAMS: Record<Key, (g: Geo) => void> = {
  // A single car with a platform at both ends, a raised roof and a round lamp.
  oldtram: (g) => {
    g.box(0, 0.45, 0, 2.1, 0.3, 9.0, DARK).box(0, 0.7, 0, 2.3, 0.95, 6.6, WHITE, T);
    for (const s of [-1, 1]) {
      g.box(0, 0.6, s * 3.95, 2.2, 1.1, 1.5, WHITE, T, 0, 0.96, 0.92).box(0, 1.72, s * 3.95, 2.06, 0.9, 1.3, GLASS, 0, LAMP);
      for (const x of [-1.02, 0, 1.02]) g.box(x, 1.68, s * 4.62, 0.1, 0.98, 0.1, CREAM);
      g.roll(0, 1.18, s * 4.72, 0.17, 0.12, 10, BRASS).box(0, 1.08, s * 4.8, 0.2, 0.2, 0.03, LIGHT, 0, LAMP);
      g.box(0, 0.4, s * 4.68, 1.9, 0.14, 0.24, DARK).box(0, 2.95, s * 4.42, 0.9, 0.24, 0.1, AMBER, 0, ALWAYS);
    }
    windows(g, 2.2, 1.7, 0.92, -3.2, 3.2, 6, CREAM);
    g.box(0, 1.5, 0, 2.38, 0.08, 6.7, BRASS).box(0, 2.64, 0, 2.5, 0.2, 9.5, SLATE, 0, 0, 0.92, 0.98).box(0, 2.84, 0, 1.4, 0.32, 6.4, CREAM, 0, 0, 0.9).box(0, 3.16, 0, 1.5, 0.1, 6.6, SLATE);
    truck(g, 0, 0.4);
    arm(g, 3.26, 0);
  },
  // The end of a modern tram, with the driver behind a large leaning window.
  tramcab: (g) => {
    g.box(0, 0.22, -0.3, 2.46, 0.5, 6.0, SLATE).box(0, 0.72, -0.6, 2.5, 0.75, 5.6, WHITE, T);
    windows(g, 2.42, 1.47, 1.1, -3.3, 1.4, 4, RUBBER);
    g.box(0, 2.57, -0.75, 2.5, 0.4, 5.3, WHITE, T).box(0, 2.97, -0.8, 2.1, 0.26, 4.9, CREAM, 0, 0, 0.9, 0.96);
    // The nose, narrower towards the top.
    g.box(0, 0.3, 2.65, 2.42, 1.15, 1.1, WHITE, T, 0, 0.98, 0.86).box(0, 1.45, 2.35, 2.36, 1.3, 1.5, 0x35506b, 0, 0, 0.86, 0.62).box(0, 2.75, 2.1, 2.1, 0.2, 0.9, WHITE, T);
    g.box(0, 2.3, 2.92, 1.3, 0.28, 0.1, AMBER, 0, ALWAYS);
    for (const s of [-1, 1]) g.box(s * 0.85, 0.72, 3.2, 0.42, 0.16, 0.06, LIGHT, 0, LAMP).box(s * 0.85, 0.94, 3.18, 0.42, 0.08, 0.05, 0xe23b30, 0, LAMP);
    doors(g, 2.5, 0.6, CREAM);
    // Half of the bellows.
    g.box(0, 0.5, -3.4, 2.2, 2.3, 0.3, RUBBER);
    truck(g, -1.4);
  },
  tramcar: (g) => {
    g.box(0, 0.22, 0, 2.46, 0.5, 5.6, SLATE).box(0, 0.72, 0, 2.5, 0.75, 5.8, WHITE, T);
    windows(g, 2.42, 1.47, 1.1, -2.85, 2.85, 5, RUBBER);
    g.box(0, 2.57, 0, 2.5, 0.4, 5.8, WHITE, T).box(0, 2.97, 0, 2.1, 0.26, 5.4, CREAM, 0, 0, 0.9, 0.96);
    for (const z of [-1.6, 1.6]) doors(g, 2.5, z, CREAM);
    for (const s of [-1, 1]) g.box(0, 0.5, s * 3.05, 2.2, 2.3, 0.3, RUBBER);
    truck(g, 0);
    arm(g, 3.23, 0);
  },
  // Grinds the rails and mends the wire: a cab, a flat bed, a cage on a lift.
  worktram: (g) => {
    g.box(0, 0.45, 0, 2.3, 0.35, 8.2, DARK).box(0, 0.8, 2.6, 2.4, 1.3, 2.6, WHITE, T).box(0, 2.1, 2.6, 2.26, 0.85, 2.4, GLASS, 0, LAMP).box(0, 2.95, 2.6, 2.5, 0.18, 2.8, CREAM);
    for (const x of [-1.1, 1.1]) for (const z of [1.42, 3.78]) g.box(x, 2.06, z, 0.12, 0.92, 0.12, CREAM);
    // Stripes in front, a turning light on the roof.
    for (let k = 0; k < 5; k++) g.box(-0.92 + k * 0.46, 0.5, 4.12, 0.24, 0.32, 0.06, k % 2 ? DARK : YELLOW);
    g.box(0, 3.13, 3.4, 0.3, 0.26, 0.3, AMBER, 0, ALWAYS);
    for (const s of [-1, 1]) g.box(s * 0.8, 1.1, 3.93, 0.34, 0.2, 0.06, LIGHT, 0, LAMP).box(s * 1.12, 0.8, -1.6, 0.08, 0.4, 4.6, YELLOW);
    g.box(0, 0.8, -3.3, 1.5, 0.7, 0.9, WOOD).roll(0, 1.1, -2.2, 0.4, 1.3, 9, STEEL, 0, true);
    g.box(0, 0.8, -0.5, 1.0, 0.3, 1.0, STEEL).limb(-0.4, 1.1, -0.9, 0.4, 2.5, -0.1, 0.06, YELLOW, 0.06).limb(0.4, 1.1, -0.1, -0.4, 2.5, -0.9, 0.06, YELLOW, 0.06);
    g.box(0, 2.5, -0.5, 1.7, 0.1, 1.7, STEEL).box(0, 2.6, 0.32, 1.7, 0.75, 0.06, YELLOW).box(0, 2.6, -1.32, 1.7, 0.75, 0.06, YELLOW).box(-0.82, 2.6, -0.5, 0.06, 0.75, 1.56, YELLOW).box(0.82, 2.6, -0.5, 0.06, 0.75, 1.56, YELLOW);
    truck(g, 2.2, 0.36);
    truck(g, -2.2, 0.36);
    arm(g, 3.13, 2.2);
  },
  // Stands between the tracks and holds both wires.
  trammast: (g) => {
    g.cyl(0, 0, 0, 0.22, 0.2, 0.4, 7, STONE).cyl(0, 0.4, 0, 0.11, 0.08, 5.7, 6, WHITE, T, 0, false).ball(0, 6.16, 0, 0.13, 0.13, 0.13, BRASS);
    for (const s of [-1, 1]) {
      g.box(s * 1.05, WIRE + 0.34, 0, 2.0, 0.08, 0.08, WHITE, T).limb(0, WIRE - 0.35, 0, s * 1.3, WIRE + 0.34, 0, 0.03, WHITE, 0.03, T);
      g.box(s * 1.8, WIRE + 0.02, 0, 0.09, 0.32, 0.09, CREAM);
    }
  },
  // Stands on the pavement and holds one wire over the lane, at the end of a long arm.
  wirepole: (g) => {
    g.cyl(0, 0, 0, 0.2, 0.18, 0.4, 7, STONE).cyl(0, 0.4, 0, 0.11, 0.08, 5.7, 6, WHITE, T, 0, false).ball(0, 6.16, 0, 0.13, 0.13, 0.13, BRASS);
    g.box(0, WIRE + 0.34, ARM / 2 + 0.1, 0.08, 0.08, ARM, WHITE, T).limb(0, WIRE + 0.8, 0, 0, WIRE + 0.4, 2.7, 0.025, WHITE, 0.025, T);
    g.box(0, WIRE + 0.02, ARM, 0.09, 0.32, 0.09, CREAM);
  },
  // Ten metres of it, made longer or shorter to reach from mast to mast.
  // The clamps at both ends hang on the arms of the masts.
  tramwire: (g) => {
    g.box(0, WIRE - 0.03, 0, 0.05, 0.05, 10, DARK);
    for (const s of [-1, 1]) g.box(0, WIRE + 0.02, s * 4.8, 0.09, 0.1, 0.22, DARK);
  },
  // One end came down with its mast. The other one, at the back, still hangs on its arm.
  wirehang: (g) => {
    const line = [[-5, WIRE], [-4.75, 3], [-4.3, 1.2], [-3.6, 0.3], [-2.6, 0.045], [-0.8, 0.04], [0.9, 0.04]] as const;
    for (let k = 1; k < line.length; k++) g.limb(k % 2 === 0 ? 0.08 : 0, line[k - 1]![1], line[k - 1]![0], k % 2 === 0 ? 0 : 0.08, line[k]![1], line[k]![0], 0.035, DARK, 0.035);
    g.box(0, WIRE + 0.02, -4.8, 0.09, 0.1, 0.22, DARK);
  },
  // Without any mast.
  wireflat: (g) => {
    const at = [0, 0.14, -0.1, 0.12, -0.14, 0.05, 0];
    for (let k = 1; k < at.length; k++) g.limb(at[k - 1]!, 0.04, -5 + ((k - 1) * 10) / 6, at[k]!, 0.04, -5 + (k * 10) / 6, 0.035, DARK, 0.035);
  },
  // A round sign on a post, with the timetable below it.
  tramsign: (g) => {
    g.cyl(0, 0, 0, 0.06, 0.05, 2.9, 6, DARK, 0, 0, false).roll(0, 2.65, 0, 0.34, 0.08, 12, WHITE, T).roll(0, 2.65, 0, 0.24, 0.14, 12, CREAM).box(0, 2.6, 0, 0.3, 0.1, 0.2, RED);
    g.box(0, 1.15, 0, 0.42, 0.62, 0.12, DARK).box(0, 1.2, 0, 0.34, 0.52, 0.18, LIGHT, 0, LAMP);
  },
  // Long and low, on two posts: a pale roof that rises towards the track, glass at the back, a bench and a board with the next trams.
  tramshelter: (g) => {
    for (const x of [-1.75, 1.75]) g.box(x, 0, -0.36, 0.14, 2.5, 0.14, TEAL).limb(x, 2.05, -0.36, x, 2.62, 0.4, 0.05, TEAL, 0.05);
    g.box(0, 2.5, -0.28, 5.4, 0.12, 0.54, CREAM).box(0, 2.62, 0.18, 5.4, 0.12, 0.64, CREAM).box(0, 2.6, 0.51, 5.4, 0.18, 0.07, TEAL);
    g.box(0, 2.74, 0, 4.6, 0.08, 0.5, 0x7fae6a);
    g.box(0, 0.35, -0.45, 4.9, 1.75, 0.05, 0xa9cfd6).box(0, 2.1, -0.45, 5.0, 0.08, 0.09, TEAL).box(0, 0.28, -0.45, 5.0, 0.08, 0.09, TEAL);
    g.box(-0.9, 0.42, -0.2, 2.2, 0.08, 0.38, WOOD);
    for (const x of [-1.8, 0]) g.box(x, 0, -0.2, 0.08, 0.42, 0.3, DARK);
    g.box(1.3, 2.12, 0.2, 1.2, 0.34, 0.12, DARK).box(1.3, 2.17, 0.2, 1.06, 0.24, 0.16, AMBER, 0, ALWAYS);
    g.box(0, 2.46, 0.1, 3.6, 0.04, 0.12, LIGHT, 0, LAMP);
  },
  // A piece of a platform. The track is in front of it: a light edge, then the strip that one feels under the feet.
  tramdeck: (g) => {
    // Side by side, so that no two of them share a face.
    for (const [z0, z1, hex] of [[-1.0, -0.86, CREAM], [-0.86, 0.46, 0xc6bfb1], [0.46, 0.72, YELLOW], [0.72, 0.84, 0xc6bfb1], [0.84, 1.0, CREAM]] as const) g.box(0, 0, (z0 + z1) / 2, 3.88, 0.15, z1 - z0, hex);
  },
  // Its bars are drawn on top, as the lamps of the other lights are.
  tramlight: (g) => {
    g.cyl(0, 0, 0, 0.08, 0.07, 2.5, 5, DARK, 0, 0, false).box(0, 2.45, 0, 0.4, 0.98, 0.3, 0x2c3140).box(0, 3.43, 0.06, 0.46, 0.06, 0.44, 0x2c3140);
  },
  // For people: a short post with two dark fields. The figures in them are lamps, drawn by the view.
  walklight: (g) => {
    g.cyl(0, 0, 0, 0.06, 0.05, 2.05, 5, DARK, 0, 0, false).box(0, 2.0, 0, 0.48, 0.92, 0.22, 0x2c3140);
  },
};
