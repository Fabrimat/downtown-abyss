/** Homes on wheels and what belongs to a camp site. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  'motorhome' | 'campervan' | 'caravan' | 'awning' | 'powerpost' | 'pitchsign' | 'reception' | 'washhouse' | 'campbar' | 'gasbottle' | 'canoe' | 'coolbox' | 'playtower' | 'bigtent' | 'grill'
>;

const WHITE = 0xffffff;
const CREAM = 0xf6f0e0;
const DARK = 0x3b4252;
const GLASS = 0x35506b;
const LIGHT = 0xffe9b0;
const WOOD = 0xb98556;
const BROWN = 0x7a4f35;
const STEEL = 0x9aa3ad;
const TYRE = 0x2b2f3a;
const RED = 0xe4574c;
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const ALWAYS = 4;
const T = 1;

function wheels(g: Geo, w: number, axles: readonly number[], r = 0.4): void {
  for (const z of axles) for (const s of [-1, 1]) g.roll(s * (w / 2 - 0.12), r, z, r, 0.26, 8, TYRE, 0, true);
}

/** Lamps and lights at the nose of a vehicle. */
function lamps(g: Geo, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) g.box(s * x, y, z, 0.34, 0.2, 0.05, LIGHT, 0, LAMP);
}

export const CAMPING: Record<Key, (g: Geo) => void> = {
  // The bed is above the cab.
  motorhome: (g) => {
    g.box(0, 0.4, -0.95, 2.3, 2.35, 4.7, CREAM).box(0, 1.0, -0.95, 2.34, 0.4, 4.74, WHITE, T).box(0, 2.0, 1.85, 2.26, 0.95, 1.5, CREAM, 0, 0, 0.94, 0.8);
    g.box(0, 0.4, 2.35, 2.1, 0.95, 1.9, WHITE, T).box(0, 1.35, 1.95, 2, 0.66, 1.1, GLASS, 0, 0, 0.94, 0.7);
    for (const s of [-1, 1]) g.box(s * 1.16, 1.55, -1.9, 0.05, 0.6, 1.2, GLASS, 0, LAMP).box(s * 1.16, 1.55, 0.3, 0.05, 0.6, 0.9, GLASS, 0, LAMP);
    g.box(1.17, 0.5, -0.7, 0.05, 1.8, 0.75, 0xe3dccb).box(0, 1.6, -3.32, 1.4, 0.7, 0.05, GLASS, 0, LAMP);
    g.box(0.4, 2.75, -1.6, 0.8, 0.18, 1, STEEL).box(-0.5, 2.75, 0, 0.7, 0.14, 0.7, 0xb9cbd6).box(1.2, 2.55, -0.9, 0.2, 0.22, 3.4, WHITE, T);
    // Bicycles at the back.
    for (const x of [-0.5, 0.45]) g.roll(x, 0.95, -3.38, 0.3, 0.05, 8, DARK);
    wheels(g, 2.36, [-1.9, 2.2]);
    lamps(g, 0.75, 0.72, 3.32);
  },
  // Rounded, in two colours, with the roof up and a board on top.
  campervan: (g) => {
    g.box(0, 0.38, 0, 2, 0.85, 4.9, WHITE, T).box(0, 1.23, -0.05, 1.96, 0.75, 4.7, CREAM, 0, 0, 0.93, 0.95).box(0, 1.98, -0.05, 1.8, 0.14, 4.3, CREAM, 0, 0, 0.94);
    g.box(0, 1.28, 2.24, 1.6, 0.58, 0.12, GLASS).box(0, 1.28, -2.36, 1.4, 0.5, 0.08, GLASS, 0, LAMP);
    for (const s of [-1, 1]) for (const z of [-1.5, -0.1, 1.3]) g.box(s * 0.98, 1.3, z, 0.05, 0.5, 1.05, GLASS, 0, z < 1 ? LAMP : 0);
    g.cyl(0, 0.95, 2.47, 0.24, 0.24, 0.04, 8, CREAM).ball(0.35, 2.24, -0.2, 0.28, 0.07, 1.4, 0xf0b23a).ball(-0.35, 2.24, -0.4, 0.28, 0.07, 1.4, RED);
    wheels(g, 2.05, [-1.5, 1.5]);
    lamps(g, 0.68, 0.85, 2.47);
  },
  caravan: (g) => {
    g.box(0, 0.42, -0.4, 2.2, 0.75, 4, CREAM, 0, 0, 1, 1.04).box(0, 1.17, -0.4, 2.2, 1.2, 4.16, CREAM, 0, 0, 0.94, 0.86).box(0, 0.95, -0.4, 2.24, 0.26, 4.2, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 1.1, 1.35, -1.4, 0.06, 0.6, 1, GLASS, 0, LAMP);
    g.box(1.12, 0.5, 0.2, 0.06, 1.65, 0.7, 0xe3dccb).box(-1.1, 1.35, 0.5, 0.06, 0.6, 1.1, GLASS, 0, LAMP).box(0, 1.35, 1.6, 1.4, 0.55, 0.12, GLASS, 0, LAMP);
    g.box(0, 0.4, 2, 0.12, 0.1, 1.2, STEEL).cyl(0, 0, 2.4, 0.09, 0.09, 0.42, 6, DARK);
    wheels(g, 2.26, [-0.6]);
  },
  // Striped cloth on two poles. Its high side stands against the wagon, at the back.
  awning: (g) => {
    for (let k = 0; k < 6; k++) {
      const x = -1.6 + k * 0.533;
      const c = k % 2 ? CREAM : WHITE;
      const t = k % 2 ? 0 : T;
      g.sheet([x, 2.4, -1.15], [x, 2.05, 1.15], [x + 0.533, 2.05, 1.15], c, t).sheet([x, 2.4, -1.15], [x + 0.533, 2.05, 1.15], [x + 0.533, 2.4, -1.15], c, t);
    }
    for (const s of [-1, 1]) g.box(s * 1.55, 0, 1.12, 0.06, 2.06, 0.06, STEEL);
    g.box(0, 0.02, 0, 3, 0.03, 2.2, 0x6f9f8a).ball(0, 1.9, 0.9, 0.12, 0.15, 0.12, LIGHT, 0, LAMP);
  },
  powerpost: (g) => void g.box(0, 0, 0, 0.26, 1, 0.26, 0x4a7f6a).box(0, 1, 0, 0.32, 0.1, 0.32, LIGHT, 0, LAMP).box(0, 0.55, 0.14, 0.16, 0.24, 0.04, 0xf0b23a),
  pitchsign: (g) => void g.box(0, 0, 0, 0.1, 0.6, 0.04, WOOD).box(0, 0.55, 0, 0.5, 0.4, 0.08, CREAM).box(0, 0.62, 0.05, 0.2, 0.26, 0.02, 0x4a7f6a),
  reception: (g) => {
    for (let k = 0; k < 5; k++) g.box(0, k * 0.58, -0.6, 6.4, 0.54, 4.4, k % 2 ? 0xb98a5e : 0xc49a6c);
    g.roof(0, 2.9, 0, 7, 1.7, 6, 0x4a7f6a).box(-1.4, 1, 1.63, 2, 1.1, 0.08, LIGHT, 0, LAMP).box(1.4, 0, 1.63, 1.2, 2.2, 0.08, BROWN);
    for (const s of [-1, 1]) g.box(s * 3.2, 0, 2.55, 0.18, 2.9, 0.18, BROWN);
    g.box(0, 0, 2, 6.46, 0.2, 1.4, WOOD);
    // A tent on a round sign, so that nobody drives past.
    g.cyl(-2.2, 3.4, 1.6, 0.08, 0.08, 1.6, 5, BROWN).roll(-2.2, 5.2, 1.6, 1, 0.16, 12, 0x4a7f6a).tri3([-2.75, 4.85, 1.7], [-1.65, 4.85, 1.7], [-2.2, 5.75, 1.7], CREAM, LAMP);
  },
  washhouse: (g) => {
    g.box(0, 0, 0, 8.6, 2.9, 5.2, WHITE, T).box(0, 2.9, 0, 9, 0.25, 5.8, 0x4a7f6a).box(0, 2.04, 2.63, 7.8, 0.5, 0.06, LIGHT, 0, LAMP);
    for (const x of [-2.6, 2.6]) g.box(x, 0, 2.63, 1.1, 2, 0.08, x < 0 ? 0x2f7fa8 : RED).cyl(x, 2.2, 2.7, 0.06, 0.06, 0.1, 5, DARK);
    // Sinks along the front, and hot water from the sun.
    g.box(0, 0.75, 2.8, 2.6, 0.2, 0.55, STEEL).box(-1.6, 3.15, 0, 3.2, 0.5, 2.2, 0x2f4a6b, 0, 0, 1, 0.2).box(2.6, 3.1, -0.4, 1.3, 1, 1.3, STEEL);
  },
  campbar: (g) => {
    g.box(-2.3, 0, 0, 0.36, 1.05, 0.36, 0x4a7f6a).box(2.3, 0, 0, 0.14, 0.95, 0.18, DARK);
    for (let k = 0; k < 6; k++) g.box(-1.85 + k * 0.78, 0.85, 0, 0.78, 0.13, 0.12, k % 2 ? CREAM : RED);
  },
  gasbottle: (g) => void g.cyl(0, 0, 0, 0.18, 0.2, 0.5, 8, WHITE, T).cyl(0, 0.5, 0, 0.2, 0.08, 0.12, 8, WHITE, T).cyl(0, 0.62, 0, 0.1, 0.1, 0.14, 6, STEEL),
  canoe: (g) => {
    g.hull(0, 0.8, 0.42, -0.2, 0.2, 2.2, WHITE, T, BROWN);
    g.box(0, 0, -1, 0.56, 0.39, 1.7, WHITE, T, 0, 1.25, 1.1).box(0, 0.42, -1, 0.5, 0.02, 1.7, BROWN).limb(0.1, 0.48, -1.6, -0.12, 0.5, 1, 0.04, WOOD, 0.04);
  },
  coolbox: (g) => void g.box(0, 0, 0, 0.62, 0.36, 0.4, WHITE, T).box(0, 0.36, 0, 0.66, 0.1, 0.44, CREAM),
  playtower: (g) => {
    for (const x of [-1.4, -0.1]) for (const z of [-0.7, 0.7]) g.box(x, 0, z, 0.14, 2.4, 0.14, WOOD);
    g.box(-0.75, 1.2, 0, 1.5, 0.12, 1.6, WOOD).roof(-0.75, 2.4, 0, 1.8, 1, 1.9, WHITE, T);
    g.sheet([0, 1.3, -0.32], [0, 1.3, 0.32], [1.65, 0.12, 0.32], 0xf0b23a).sheet([0, 1.3, -0.32], [1.65, 0.12, 0.32], [1.65, 0.12, -0.32], 0xf0b23a);
    for (let k = 1; k < 5; k++) g.box(-1.5, k * 0.27, 0, 0.1, 0.07, 0.8, BROWN);
  },
  // For a whole family: two rooms and a porch.
  bigtent: (g) => {
    g.roofz(0, 0.9, 0, 3.6, 1.1, 4.6, 0xf3e6c4).box(0, 0, 0, 3.6, 0.9, 4.6, WHITE, T, 0, 0.98).box(0, 0.05, 2.32, 1.3, 1.5, 0.06, LIGHT, 0, LAMP).box(1.81, 0.3, -0.8, 0.05, 0.5, 0.9, LIGHT, 0, LAMP).box(-1.81, 0.3, -0.8, 0.05, 0.5, 0.9, LIGHT, 0, LAMP);
  },
  grill: (g) => {
    for (const [x, z] of [[-0.2, 0.15], [0.2, 0.15], [0, -0.22]] as const) g.box(x, 0, z, 0.05, 0.6, 0.05, DARK);
    g.cyl(0, 0.58, 0, 0.18, 0.34, 0.24, 8, RED).cyl(0, 0.8, 0, 0.3, 0.3, 0.04, 8, 0xff8a3c, 0, ALWAYS).box(-0.08, 0.85, 0.05, 0.3, 0.06, 0.08, 0x8a4f3a).box(0.06, 0.85, -0.1, 0.3, 0.06, 0.08, 0x8a4f3a);
  },
};
