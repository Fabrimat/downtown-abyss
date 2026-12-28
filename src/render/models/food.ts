/**
 * Places to eat. From above they are told apart by the colours of their awnings and of the edge of the
 * roof, and by what stands in front of them; the roof itself is a roof. What a few of them carry on it as
 * a sign is in figures.ts. Built from the same primitives as everything else, see geometry.ts.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { blade, cooler, extractor, nameboard, pot, rim, vents } from './parts';

type Key = Extract<
  ArchKey,
  | 'pizzeria' | 'bakery' | 'cafe' | 'gelateria' | 'burgerbar' | 'kebabhouse' | 'sushibar' | 'noodlebar' | 'taqueria' | 'trattoria' | 'fishgrill' | 'brewery' | 'inn' | 'farmshop' | 'diner'
  | 'beertable' | 'menuboard' | 'delivery' | 'garland'
  | 'pizza' | 'doughnut' | 'burger' | 'gelato' | 'taco' | 'maki' | 'loaf'
>;

const WHITE = 0xffffff;
const CREAM = 0xf8f0dc;
const DARK = 0x3b4252;
const GLASS = 0x35506b;
const LIGHT = 0xffe9b0;
const WOOD = 0xb98556;
const BROWN = 0x7a4f35;
const STONE = 0xd9d0bd;
const BRICK = 0xb5654a;
const CRUST = 0xd99a4e;
const CHEESE = 0xffd35c;
const TOMATO = 0xe0483a;
const GREEN = 0x5f9e4a;
const BUN = 0xe0a050;
const TYRE = 0x2b2f3a;
const INK = 0x2f3440;
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const ALWAYS = 4;
const SHOP = 5;
const T = 1;
const SKIN = 2;

/** A shop: walls, a large window on the street with a door beside it, and a flat roof with a coloured edge and its name on it. */
function shop(g: Geo, w: number, h: number, d: number, trim: number, ink = CREAM): void {
  const f = d / 2;
  g.box(0, 0, 0, w + 0.2, 0.3, d + 0.2, STONE).box(0, 0.3, 0, w, h - 0.3, d, WHITE, T).box(0, h, 0, w + 0.4, 0.35, d + 0.4, trim).box(0, h + 0.35, 0, w - 0.2, 0.04, d - 0.2, 0x9aa0a6);
  rim(g, 0, h + 0.35, 0, w + 0.4, d + 0.4, trim);
  nameboard(g, -w * 0.14, h + 0.14, f + 0.27, w * 0.46, INK, ink);
  g.box(-w * 0.14, 0.75, f + 0.03, w * 0.58, 1.75, 0.08, GLASS, 0, SHOP).box(w * 0.33, 0.3, f + 0.03, 1.3, 2.3, 0.08, LIGHT, 0, LAMP);
}

/** A striped awning that slopes down over the pavement. */
function awning(g: Geo, w: number, y: number, z: number, a: number, b = CREAM): void {
  const n = Math.max(4, Math.round(w / 1.1));
  const s = w / n;
  for (let k = 0; k < n; k++) {
    const x0 = -w / 2 + k * s;
    const c = k % 2 ? b : a;
    g.sheet([x0, y + 0.75, z], [x0, y, z + 1.5], [x0 + s, y, z + 1.5], c).sheet([x0, y + 0.75, z], [x0 + s, y, z + 1.5], [x0 + s, y + 0.75, z], c);
    g.box(x0 + s / 2, y - 0.24, z + 1.48, s, 0.26, 0.05, c);
  }
}

/** A chimney pot. View puts the smoke on it. */
const flue = (g: Geo, x: number, z: number, y: number, h: number): void => void g.box(x, y, z, 1, h, 1, BRICK).box(x, y + h, z, 1.25, 0.25, 1.25, STONE);

/** A whole pizza. */
function pie(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r, r * 0.97, r * 0.13, 12, CRUST).cyl(x, y + r * 0.1, z, r * 0.86, r * 0.84, r * 0.07, 12, CHEESE);
  for (let k = 0; k < 6; k++) g.cyl(x + Math.cos(k * 1.05 + 0.4) * r * 0.52, y + r * 0.15, z + Math.sin(k * 1.05 + 0.4) * r * 0.52, r * 0.17, r * 0.16, r * 0.06, 7, TOMATO);
  for (let k = 0; k < 4; k++) g.box(x + Math.cos(k * 1.6) * r * 0.27, y + r * 0.16, z + Math.sin(k * 1.6) * r * 0.27, r * 0.17, r * 0.05, r * 0.1, GREEN);
}

/** `glow` lights up the figures of the signs. */
export function bun(g: Geo, x: number, y: number, z: number, r: number, glow = 0): void {
  g.cyl(x, y, z, r * 0.88, r, r * 0.32, 10, BUN, 0, glow).cyl(x, y + r * 0.32, z, r * 1.08, r * 1.08, r * 0.12, 10, 0x7fb352, 0, glow).cyl(x, y + r * 0.44, z, r, r, r * 0.26, 10, 0x6d3f2a, 0, glow);
  g.box(x, y + r * 0.68, z, r * 1.62, r * 0.08, r * 1.62, CHEESE, 0, glow).cyl(x, y + r * 0.74, z, r * 0.98, r * 0.98, r * 0.1, 10, TOMATO, 0, glow).ball(x, y + r * 0.84, z, r * 1.05, r * 0.62, r * 1.05, BUN, 0, glow);
  for (let k = 0; k < 6; k++) g.box(x + Math.cos(k * 1.1) * r * 0.5, y + r * 1.32, z + Math.sin(k * 1.1) * r * 0.5, r * 0.12, r * 0.08, r * 0.12, CREAM, 0, glow);
}

export function cornet(g: Geo, x: number, y: number, z: number, r: number, glow = 0): void {
  g.cyl(x, y, z, r * 0.12, r * 0.92, r * 2.2, 8, CRUST, 0, glow).ball(x, y + r * 2.4, z, r, r * 0.86, r, 0xf7a8bd, 0, glow).ball(x + r * 0.1, y + r * 3.3, z, r * 0.84, r * 0.76, r * 0.84, 0xfff1cf, 0, glow).ball(x, y + r * 4.05, z, r * 0.6, r * 0.55, r * 0.6, 0x9fdcc0, 0, glow).ball(x + r * 0.1, y + r * 4.65, z, r * 0.2, r * 0.2, r * 0.2, TOMATO, 0, glow);
}

function shell(g: Geo, x: number, y: number, z: number, r: number): void {
  // Half a disc on its back, with the filling between two sides.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const a = Math.PI + (k / 6) * Math.PI;
      const b = Math.PI + ((k + 1) / 6) * Math.PI;
      g.sheet([x, y + r, z + s * r * 0.34], [x + Math.cos(a) * r, y + r + Math.sin(a) * r, z + s * r * 0.1], [x + Math.cos(b) * r, y + r + Math.sin(b) * r, z + s * r * 0.1], k % 2 ? 0xf2b84a : 0xe9a93c);
    }
  }
  for (let k = -3; k <= 3; k++) g.ball(x + k * r * 0.24, y + r * (1.02 - Math.abs(k) * 0.015), z, r * 0.2, r * 0.2, r * 0.27, [GREEN, TOMATO, CHEESE][(k + 3) % 3]!);
}

function roll(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r, r, r * 1.1, 10, 0x243b34).cyl(x, y + r * 1.1, z, r * 0.88, r * 0.86, r * 0.07, 10, WHITE).cyl(x, y + r * 1.17, z, r * 0.42, r * 0.4, r * 0.09, 7, 0xf5825a);
}

/** Lying, or standing with its icing towards +z. */
export function doughnut(g: Geo, x: number, y: number, z: number, r: number, stands = false, glow = 0): void {
  // From a place on the lying ring: a quarter turn around x puts it up.
  const put = (u: number, up: number, v: number): [number, number, number] => (stands ? [x + u, y - v, z + up] : [x + u, y + up, z + v]);
  // Two rings, the upper one of icing.
  const n = 14;
  const belt = (y0: number, r0: number, r1: number, h: number, hex: number): void => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const b = ((k + 1) / n) * TAU;
      const at = (t: number, q: number, up: number): number[] => put(Math.cos(t) * q, up, Math.sin(t) * q);
      const mid = (r0 + r1) / 2;
      for (const [p, q, u, v] of [[r1, r1, y0, y0 + h * 0.6], [r1, mid, y0 + h * 0.6, y0 + h], [mid, r0, y0 + h, y0 + h * 0.6], [r0, r0, y0 + h * 0.6, y0], [r0, r1, y0, y0]] as const) {
        g.tri3(at(b, p, u), at(a, p, u), at(a, q, v), hex, glow).tri3(at(b, p, u), at(a, q, v), at(b, q, v), hex, glow);
      }
    }
  };
  belt(-r * 0.4, r * 0.42, r * 1.4, r * 0.72, CRUST);
  belt(-r * 0.02, r * 0.5, r * 1.3, r * 0.42, 0xf48fb1);
  for (let k = 0; k < 11; k++) {
    const a = k * 0.571 + 0.2;
    const q = r * (k % 2 ? 0.8 : 1);
    const c = [CHEESE, 0x6fc3df, WHITE][k % 3]!;
    const [w, d] = k % 2 ? [r * 0.24, r * 0.08] : [r * 0.08, r * 0.24];
    const [px, py, pz] = put(Math.cos(a) * q, r * 0.34, Math.sin(a) * q);
    if (stands) g.box(px, py - d / 2, pz + r * 0.045, w, d, r * 0.09, c, 0, glow);
    else g.box(px, py, pz, w, r * 0.09, d, c, 0, glow);
  }
}

function loaf(g: Geo, x: number, y: number, z: number, s: number): void {
  g.ball(x, y + s * 0.42, z, s * 1.35, s * 0.5, s * 0.55, CRUST);
  for (const k of [-0.7, -0.05, 0.6]) g.box(x + k * s, y + s * 0.8, z, s * 0.16, s * 0.16, s * 0.62, CREAM, 0, 0, 0.6, 0.8);
}

/** A scooter with a box for the food. */
function moped(g: Geo): void {
  for (const z of [-0.62, 0.66]) g.roll(0, 0.24, z, 0.24, 0.14, 8, TYRE, 0, true);
  g.box(0, 0.28, 0.02, 0.36, 0.12, 0.9, DARK).box(0, 0.34, -0.5, 0.4, 0.42, 0.75, WHITE, T, 0, 0.85).box(0, 0.32, 0.55, 0.42, 0.62, 0.14, WHITE, T).box(0, 0.94, 0.52, 0.7, 0.07, 0.08, DARK).box(0, 0.8, 0.64, 0.2, 0.16, 0.06, LIGHT, 0, LAMP);
  g.box(0, 0.76, -0.36, 0.34, 0.1, 0.5, DARK).box(0, 0.86, -0.72, 0.56, 0.46, 0.5, CREAM).box(0, 1.3, -0.72, 0.6, 0.06, 0.54, WHITE, T).cyl(0, 0.98, -0.44, 0.15, 0.15, 0.04, 6, TOMATO);
}

export const FOOD: Record<Key, (g: Geo) => void> = {
  // The chimney of its oven smokes.
  pizzeria: (g) => {
    shop(g, 9.6, 4, 8, TOMATO, 0xffe08a);
    awning(g, 7.6, 2.75, 4, TOMATO);
    flue(g, 3, -2.6, 4.35, 2.2);
    cooler(g, -2.6, 4.39, -2.2);
    vents(g, -0.4, 4.39, -2.8);
    blade(g, 4.4, 3.8, 4, CHEESE, TOMATO);
    for (const x of [1.9, 4.5]) pot(g, x, 4.7, GREEN, 0.38);
  },
  bakery: (g) => {
    shop(g, 8.6, 4.2, 7.4, BROWN, 0xffd9a0);
    awning(g, 7, 2.75, 3.7, 0xe9a86a);
    flue(g, 3.2, -2.6, 4.55, 1.8);
    extractor(g, -2.8, 4.59, -2.2, 0.7);
    blade(g, 3.9, 3.9, 3.7, BROWN, 0xe9b065);
    // Baskets with bread beside the door.
    for (const x of [-3.4, -2.3]) {
      g.box(x, 0, 4.3, 0.9, 0.7, 0.7, WOOD).box(x, 0.7, 4.3, 0.96, 0.08, 0.76, BROWN);
      for (const k of [-0.24, 0.04, 0.3]) g.ball(x + k, 0.86, 4.3, 0.13, 0.12, 0.34, CRUST);
    }
  },
  cafe: (g) => {
    shop(g, 8.4, 4, 7.2, 0x3f6f66);
    awning(g, 6.8, 2.75, 3.6, 0x3f8f86);
    cooler(g, 2.2, 4.39, -2);
    extractor(g, -2.6, 4.39, -2.2, 0.7);
    // A cup on the sign.
    blade(g, 3.8, 3.8, 3.6, 0x3f6f66, WHITE);
    for (const x of [-3.9, 1.7, 3.9]) pot(g, x, 4.2, 0x4b8a55, 0.4);
  },
  gelateria: (g) => {
    shop(g, 7.6, 3.9, 6.6, 0xf7a8bd, 0x9fdcc0);
    awning(g, 6.4, 2.7, 3.3, 0x8fd3c3);
    cooler(g, 2, 4.29, -1.8, 1.1);
    cooler(g, -0.4, 4.29, -1.8, 0.9);
    vents(g, -2.8, 4.29, -2);
    // The counter on the street, with all flavours.
    g.box(-1.1, 0, 3.75, 3.6, 0.95, 0.7, WHITE).box(-1.1, 0.95, 3.75, 3.7, 0.1, 0.8, 0xf7a8bd);
    for (let k = 0; k < 6; k++) g.ball(-2.6 + k * 0.6, 1.08, 3.75, 0.24, 0.16, 0.26, [0xf7a8bd, 0xfff1cf, 0x9fdcc0, 0x8a5a3c, CHEESE, 0xe0559a][k]!);
  },
  burgerbar: (g) => {
    shop(g, 9.4, 3.8, 8, 0xf0b23a, 0xffd23f);
    awning(g, 7.4, 2.65, 4, 0xf0b23a, TOMATO);
    cooler(g, 2.8, 4.19, -2.4, 1.1);
    extractor(g, -2.6, 4.19, -2.4, 0.9);
    extractor(g, -1.2, 4.19, -2.6, 0.6);
    vents(g, 0.4, 4.19, -2.9);
    // A red band around the house.
    for (const s of [-1, 1]) g.box(s * 4.73, 3.1, 0, 0.08, 0.35, 8.02, TOMATO);
  },
  kebabhouse: (g) => {
    shop(g, 7.6, 4, 7, 0xd9574a, 0xffd23f);
    awning(g, 6.2, 2.75, 3.5, 0x3f8f86);
    extractor(g, -2, 4.39, -1.9, 1.3);
    cooler(g, 1.8, 4.39, -2, 0.9);
    // The spit turns at the window, in front of its fire.
    g.box(-3, 0, 3.85, 1.1, 0.95, 0.75, 0xaab3bb).box(-3, 0.95, 3.6, 0.9, 1.3, 0.12, 0xff7a3c, 0, ALWAYS).cyl(-3, 0.95, 3.95, 0.2, 0.32, 0.95, 8, 0x9a5532).cyl(-3, 1.9, 3.95, 0.32, 0.2, 0.2, 8, 0xb8703f);
    blade(g, 3.5, 3.8, 3.5, 0xd9574a, 0xb8703f);
  },
  // Dark wood, cloths over the door and red lanterns.
  sushibar: (g) => {
    shop(g, 9.4, 3.6, 7, DARK, 0xff8f6a);
    g.box(0, 2.75, 4, 9.6, 0.16, 1.2, BROWN);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) g.ball(x, 2.3, 4.2, 0.36, 0.42, 0.36, TOMATO, 0, LAMP);
    for (let k = 0; k < 4; k++) g.box(2.6 + k * 0.38, 1.95, 3.62, 0.34, 0.75, 0.05, 0x2f4f7f);
    cooler(g, 2.6, 3.99, -1.9);
    vents(g, -3.4, 3.99, -2.2, 3);
    // Slats keep the sun off the roof.
    for (let k = 0; k < 7; k++) g.box(-3.6 + k * 0.62, 4.6, 0.4, 0.2, 0.12, 3, WOOD);
    for (const x of [-3.8, 0.3]) for (const z of [-0.9, 1.7]) g.box(x, 3.99, z, 0.12, 0.61, 0.12, BROWN);
    for (const x of [-4.3, 4.3]) g.cyl(x, 0, 4, 0.3, 0.34, 0.5, 8, 0x3f4a48).limb(x, 0.5, 4, x + 0.15, 1.9, 4.05, 0.1, 0x6f9e4a, 0.05).limb(x, 0.5, 4, x - 0.2, 1.6, 3.9, 0.1, 0x7fae55, 0.05);
  },
  noodlebar: (g) => {
    shop(g, 8.4, 3.9, 7, 0xb8324a, 0xffe08a);
    awning(g, 6.8, 2.7, 3.5, 0xb8324a, 0x2f3c4f);
    // Steam from the kettles comes out here.
    extractor(g, -2.2, 4.29, -2, 1);
    extractor(g, -0.9, 4.29, -2, 1);
    cooler(g, 2.4, 4.29, -2);
    // One lantern below the other beside the door.
    for (const x of [-3.9, 3.9]) g.box(x, 3.5, 3.9, 0.06, 0.06, 0.9, DARK);
    for (const x of [-3.9, 3.9]) for (const y of [1.7, 2.4, 3.1]) g.ball(x, y, 4.2, 0.28, 0.32, 0.28, 0xf08a2c, 0, LAMP);
  },
  taqueria: (g) => {
    shop(g, 9, 3.8, 7, 0x2f8f9d, 0xffd35c);
    awning(g, 7.4, 2.65, 3.5, 0xe98a3c, 0x2f8f9d);
    extractor(g, -2.6, 4.19, -2, 0.8);
    cooler(g, 2.4, 4.19, -2);
    // Paper flags along the front, and cactuses in pots.
    for (let k = 0; k < 11; k++) g.box(-4 + k * 0.8, 3.55 - (k % 2) * 0.06, 3.62, 0.5, 0.32, 0.04, [0xe0559a, CHEESE, GREEN, 0xf08a2c][k % 4]!);
    for (const x of [-4.1, 1.8, 4.1]) g.cyl(x, 0, 4.1, 0.24, 0.32, 0.45, 8, 0xc7683f).cyl(x, 0.45, 4.1, 0.2, 0.18, 1.1, 7, GREEN).ball(x, 1.55, 4.1, 0.18, 0.18, 0.18, GREEN).cyl(x + 0.3, 0.95, 4.1, 0.09, 0.09, 0.45, 5, GREEN).box(x + 0.2, 0.92, 4.1, 0.25, 0.12, 0.12, GREEN);
  },
  // A farmhouse in the middle of the town, with vines over the terrace.
  trattoria: (g) => {
    g.box(0, 0, 0, 11.6, 0.3, 8.4, STONE).box(0, 0.3, -0.9, 11, 5.4, 6.2, WHITE, T).roof(0, 5.7, -0.9, 11.8, 1.9, 7.2, 0xc7683f);
    for (const x of [-3.6, 0, 3.6]) g.box(x, 0.5, 2.24, 1.5, 2, 0.08, LIGHT, 0, LAMP).box(x, 3.5, 2.24, 1.1, 1.4, 0.08, GLASS, 0, 1).box(x - 0.85, 3.5, 2.28, 0.45, 1.4, 0.06, GREEN).box(x + 0.85, 3.5, 2.28, 0.45, 1.4, 0.06, GREEN);
    for (const x of [-5.2, 0, 5.2]) g.box(x, 0, 4, 0.18, 2.7, 0.18, BROWN);
    g.box(0, 2.65, 3.1, 11.15, 0.14, 2.2, BROWN);
    for (let k = 0; k < 7; k++) g.ball(-4.8 + k * 1.6, 2.95, 3.2 + (k % 2) * 0.4, 1, 0.36, 0.9, GREEN);
    flue(g, -3.8, -2.4, 5.8, 2.2);
    for (const x of [-1.8, 1.8]) pot(g, x, 3.7, 0x8fae6a, 0.36);
    for (const x of [-2.6, 2.6]) g.ball(x, 2.35, 4, 0.2, 0.26, 0.2, LIGHT, 0, LAMP);
    nameboard(g, 0, 5.02, 2.3, 3.4, 0x4b6b45, CREAM);
  },
  // A boat shed at the water, with nets and a lifebuoy.
  fishgrill: (g) => {
    g.box(0, 0, 0, 10.8, 0.3, 8.6, WOOD).box(0, 0.3, -0.6, 10, 3.6, 6.6, WHITE, T).roof(0, 3.9, -0.6, 10.8, 1.5, 7.4, 0x4f6d8a);
    g.box(-1.6, 1, 2.74, 5.2, 1.5, 0.08, GLASS, 0, SHOP).box(3.2, 0.3, 2.74, 1.3, 2.3, 0.08, LIGHT, 0, LAMP);
    awning(g, 8.4, 2.7, 2.7, 0x2f7fa8);
    flue(g, 4, -2.6, 4.2, 2.2);
    // A fish on a board above the entrance, as long as the door is high.
    g.box(-0.4, 3.55, 3.12, 3.2, 1.05, 0.12, CREAM).ball(-0.65, 4.07, 3.2, 0.85, 0.32, 0.08, 0x3f7fa8).box(0.55, 3.8, 3.2, 0.42, 0.54, 0.1, 0x3f7fa8, 0, 0, 0.5);
    for (const x of [-5, 5]) g.cyl(x, 0.3, 3.4, 0.34, 0.34, 0.8, 8, 0x9d6b45);
    for (const [x, z] of [[-4.2, 3.6], [4.2, 3.5]] as const) g.box(x, 0.3, z, 0.8, 0.45, 0.6, 0x3f8f86);
  },
  // Copper kettles behind glass.
  brewery: (g) => {
    g.box(0, 0, 0, 13.6, 0.3, 10.4, STONE).box(-2.6, 0.3, 0, 8, 7, 9.6, WHITE, T).roof(-2.6, 7.3, 0, 8.8, 2.4, 10.4, 0x5a6b5a);
    g.box(4, 0.3, 0, 5.2, 4.2, 9.2, BRICK).box(4, 4.5, 0, 5.6, 0.3, 9.66, CREAM);
    rim(g, 4.06, 4.8, 0, 5.48, 9.54, CREAM);
    for (const z of [-2.4, 2.4]) g.box(6.63, 1, z, 0.08, 2.6, 3, GLASS, 0, SHOP);
    // Two of the kettles can be seen from the garden.
    for (const x of [2.7, 5.1]) g.box(x, 0.6, 4.62, 2, 3, 0.08, LIGHT, 0, LAMP).cyl(x, 0.9, 4.55, 0.7, 0.7, 1.3, 9, 0xc97b45).cyl(x, 2.2, 4.55, 0.7, 0.12, 0.6, 9, 0xd98a50).cyl(x, 2.8, 4.55, 0.1, 0.1, 0.6, 6, 0xd98a50);
    for (const x of [-5, -2.6, -0.2]) g.box(x, 1, 4.83, 1.5, 2.2, 0.08, LIGHT, 0, LAMP).box(x, 4.4, 4.83, 1.3, 1.6, 0.08, GLASS, 0, 1);
    cooler(g, 4.6, 4.8, -2.8, 1.2);
    extractor(g, 3, 4.8, -2.6, 1.2);
    vents(g, 5, 4.8, -0.6, 3);
    nameboard(g, -2.6, 3.4, 4.88, 5, 0x3f4a3f, 0xffd35c);
    blade(g, 1.15, 4, 4.8, 0x5a6b5a, 0xf2b233);
    for (const x of [0.6, 1.4]) g.cyl(x, 0.3, 5.05, 0.34, 0.34, 0.85, 9, 0x9d6b45);
    flue(g, -5, -3, 7.4, 4);
  },
  // Dark beams on white walls, and a sign with a bell on an arm.
  inn: (g) => {
    g.box(0, 0, 0, 12.6, 0.5, 9.2, 0xa9a49a).box(0, 0.5, 0, 12, 3, 8.4, WHITE, T).box(0, 3.5, 0, 12.6, 3, 9, WHITE, T).roof(0, 6.5, 0, 13, 3.6, 9.8, 0x8a4f3a);
    for (const y of [3.5, 6.3]) g.box(0, y, 4.52, 12.66, 0.24, 0.1, BROWN).box(0, y, -4.52, 12.66, 0.24, 0.1, BROWN);
    for (let k = 0; k < 7; k++) g.box(-6 + k * 2, 3.6, 4.52, 0.22, 2.8, 0.1, BROWN).box(-6 + k * 2, 3.6, -4.52, 0.22, 2.8, 0.1, BROWN);
    for (const x of [-5, -1, 3, 5]) g.box(x, 4.4, 4.54, 1.1, 1.3, 0.08, GLASS, 0, 1);
    for (const x of [-4, -1.4, 4]) g.box(x, 1.4, 4.24, 1.5, 1.4, 0.08, LIGHT, 0, LAMP).box(x, 1.1, 4.42, 1.7, 0.3, 0.4, 0xd9574a);
    g.box(1.4, 0.5, 4.24, 1.4, 2.3, 0.08, BROWN);
    g.box(6.2, 5.6, 5, 0.12, 0.12, 1.4, DARK).box(6.2, 4.3, 5.3, 0.14, 1.2, 1, 0xf0b23a).ball(6.2, 5, 5.3, 0.3, 0.32, 0.3, CHEESE);
    flue(g, 3.6, -1.6, 7.6, 3);
  },
  farmshop: (g) => {
    g.box(0, 0, -0.6, 7.6, 3, 4.4, WHITE, T).roof(0, 3, 0, 8, 1.4, 6, 0x9c4f4a).box(0, 0, 2.1, 7.2, 0.9, 0.9, WOOD).box(0, 1.1, 1.62, 5, 1.5, 0.08, LIGHT, 0, LAMP);
    for (const x of [-3.8, 3.8]) g.box(x, 0, 2.7, 0.16, 3, 0.16, WOOD);
    for (let k = 0; k < 6; k++) g.ball(-3 + k * 1.2, 1.05, 2.1, 0.5, 0.36, 0.4, [TOMATO, GREEN, 0xf08a2c][k % 3]!);
    // An apple on the board over the counter.
    g.box(0, 2.62, 3.04, 3, 0.72, 0.1, WOOD).ball(0, 2.96, 3.11, 0.24, 0.22, 0.06, TOMATO).box(0.05, 3.15, 3.12, 0.06, 0.14, 0.05, GREEN);
  },
  // Rounded steel and pink light, for those who are only passing through.
  diner: (g) => {
    g.box(0, 0, 0, 15.6, 0.4, 8.4, STONE).box(0, 0.4, -0.3, 13, 3.2, 7, 0xd5dbe0);
    for (const s of [-1, 1]) g.cyl(s * 6.5, 0.4, -0.3, 1.3, 1.3, 3.2, 10, 0xd5dbe0).cyl(s * 6.5, 1.5, -0.3, 1.33, 1.33, 1.1, 10, GLASS, 0, LAMP, false);
    g.box(0, 1.5, 3.23, 12.6, 1.3, 0.08, GLASS, 0, SHOP).box(0, 0.8, 3.25, 13, 0.25, 0.1, WHITE, T).box(0, 3, 3.25, 13, 0.25, 0.1, 0xff6f91, 0, ALWAYS).box(0, 0.4, 3.5, 1.7, 2.5, 0.6, WHITE, T);
    g.box(0, 3.6, -0.3, 14.4, 0.4, 7.4, WHITE, T);
    nameboard(g, -3.6, 4, 3.24, 4.4, INK, 0xff8fb0);
    cooler(g, 4.6, 4, -2.2, 1.1);
    cooler(g, 2.4, 4, -2.2, 1.1);
    extractor(g, -4.6, 4, -2, 1);
    vents(g, -2.8, 4, -2.4, 3);
  },
  // A long table with two benches.
  beertable: (g) => {
    g.box(0, 0.66, 0, 2.4, 0.08, 0.76, WOOD);
    for (const s of [-1, 1]) g.box(s * 0.9, 0, 0, 0.1, 0.66, 0.6, BROWN).box(0, 0.4, s * 0.72, 2.4, 0.07, 0.32, WOOD).box(s * 0.9, 0, 0.72, 0.1, 0.4, 0.26, BROWN).box(s * 0.9, 0, -0.72, 0.1, 0.4, 0.26, BROWN);
    for (const [x, z] of [[-0.6, 0.12], [0.2, -0.14], [0.8, 0.1]] as const) g.cyl(x, 0.74, z, 0.08, 0.08, 0.2, 6, 0xf2b233).cyl(x, 0.94, z, 0.09, 0.07, 0.06, 6, WHITE);
  },
  menuboard: (g) => void g.box(0, 0, 0.16, 0.66, 1.05, 0.06, BROWN).box(0, 0.12, 0.2, 0.54, 0.84, 0.04, 0x2f3c3a).box(0, 0, -0.16, 0.66, 1.05, 0.06, BROWN).box(-0.05, 0.7, 0.23, 0.34, 0.07, 0.02, CREAM).box(0.02, 0.5, 0.23, 0.4, 0.05, 0.02, CHEESE).box(-0.04, 0.34, 0.23, 0.3, 0.05, 0.02, CREAM),
  delivery: (g) => {
    moped(g);
    g.box(0, 0.86, -0.3, 0.42, 0.56, 0.3, WHITE, T, 0, 0.9).ball(0, 1.56, -0.26, 0.19, 0.2, 0.2, 0xb98a6b, SKIN).ball(0, 1.64, -0.32, 0.22, 0.2, 0.23, WHITE, T);
    for (const s of [-1, 1]) g.limb(s * 0.22, 1.34, -0.28, s * 0.3, 1, 0.46, 0.07, 0x3a4256, 0.06).limb(s * 0.14, 0.84, -0.2, s * 0.18, 0.42, 0.24, 0.09, 0x3a4256, 0.07);
  },
  // Two posts and bulbs on a slack wire.
  garland: (g) => {
    for (const s of [-1, 1]) g.box(s * 3.9, 0, 0, 0.1, 3.8, 0.1, BROWN);
    const at = (x: number): number => 3.7 - 0.75 * (1 - (x / 3.9) ** 2);
    for (let k = 0; k < 8; k++) {
      const x = -3.9 + k * 0.975;
      g.limb(x, at(x), 0, x + 0.975, at(x + 0.975), 0, 0.025, DARK, 0.025);
      if (k > 0) g.ball(x, at(x) - 0.14, 0, 0.13, 0.15, 0.13, [LIGHT, 0xffb46b, LIGHT, 0xff9aa2][k % 4]!, 0, LAMP);
    }
  },
  // On its board, clear of the soft patches on the ground.
  pizza: (g) => pie(g.cyl(0, 0, 0, 0.6, 0.6, 0.055, 12, 0xa9764a), 0, 0.055, 0, 0.55),
  doughnut: (g) => doughnut(g, 0, 0.16, 0, 0.36),
  burger: (g) => bun(g, 0, 0, 0, 0.42),
  gelato: (g) => cornet(g, 0, 0, 0, 0.24),
  taco: (g) => shell(g, 0, 0, 0, 0.45),
  maki: (g) => roll(g, 0, 0, 0, 0.34),
  loaf: (g) => loaf(g, 0, 0, 0, 0.5),
};
