/**
 * Places to eat. Each of them carries what it sells on its roof, large enough to be read from
 * far above. Built from the same primitives as everything else, see geometry.ts.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  | 'pizzeria' | 'bakery' | 'cafe' | 'gelateria' | 'burgerbar' | 'kebabhouse' | 'sushibar' | 'noodlebar' | 'taqueria' | 'trattoria' | 'fishgrill' | 'brewery' | 'inn' | 'farmshop' | 'diner'
  | 'beertable' | 'menuboard' | 'scooter' | 'delivery' | 'garland'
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
/** Glow kinds, as in geometry.ts, which imports this file. */
const LAMP = 3;
const ALWAYS = 4;
const SHOP = 5;
const T = 1;
const SKIN = 2;

/** A shop: walls, a large window on the street with a door beside it, and a cornice. */
function shop(g: Geo, w: number, h: number, d: number, trim: number, floors = 1): void {
  const f = d / 2;
  g.box(0, 0, 0, w + 0.2, 0.3, d + 0.2, STONE).box(0, 0.3, 0, w, h - 0.3, d, WHITE, T).box(0, h, 0, w + 0.4, 0.35, d + 0.4, trim);
  g.box(-w * 0.14, 0.75, f + 0.03, w * 0.58, 1.75, 0.08, GLASS, 0, SHOP).box(w * 0.33, 0.3, f + 0.03, 1.3, 2.3, 0.08, LIGHT, 0, LAMP);
  for (let k = 1; k < floors; k++) for (const x of [-0.3, 0, 0.3]) g.box(x * w, 0.9 + k * 3, f + 0.03, 1.2, 1.5, 0.08, GLASS, 0, 1).box(x * w, 0.9 + k * 3, -f - 0.03, 1.2, 1.5, 0.08, GLASS, 0, 1);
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

/** A flat ring. */
function ring(g: Geo, x: number, y: number, z: number, r: number, thick: number, n: number, hex: number, stand = false): void {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    if (stand) g.ball(x + Math.cos(a) * r, y + Math.sin(a) * r, z, thick * 1.25, thick * 1.25, thick, hex);
    else g.ball(x + Math.cos(a) * r, y, z + Math.sin(a) * r, thick * 1.25, thick, thick * 1.25, hex);
  }
}

/** A chimney pot. View puts the smoke on it. */
const flue = (g: Geo, x: number, z: number, y: number, h: number): void => void g.box(x, y, z, 1, h, 1, BRICK).box(x, y + h, z, 1.25, 0.25, 1.25, STONE);

/** A whole pizza that lies there, or leans back so that the street can see it. */
function pie(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r, r * 0.97, r * 0.13, 12, CRUST).cyl(x, y + r * 0.1, z, r * 0.86, r * 0.84, r * 0.07, 12, CHEESE);
  for (let k = 0; k < 6; k++) g.cyl(x + Math.cos(k * 1.05 + 0.4) * r * 0.52, y + r * 0.15, z + Math.sin(k * 1.05 + 0.4) * r * 0.52, r * 0.17, r * 0.16, r * 0.06, 7, TOMATO);
  for (let k = 0; k < 4; k++) g.box(x + Math.cos(k * 1.6) * r * 0.27, y + r * 0.16, z + Math.sin(k * 1.6) * r * 0.27, r * 0.17, r * 0.05, r * 0.1, GREEN);
}

function bun(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r * 0.88, r, r * 0.32, 10, BUN).cyl(x, y + r * 0.32, z, r * 1.08, r * 1.08, r * 0.12, 10, 0x7fb352).cyl(x, y + r * 0.44, z, r, r, r * 0.26, 10, 0x6d3f2a);
  g.box(x, y + r * 0.68, z, r * 1.62, r * 0.08, r * 1.62, CHEESE).cyl(x, y + r * 0.74, z, r * 0.98, r * 0.98, r * 0.1, 10, TOMATO).ball(x, y + r * 0.84, z, r * 1.05, r * 0.62, r * 1.05, BUN);
  for (let k = 0; k < 6; k++) g.box(x + Math.cos(k * 1.1) * r * 0.5, y + r * 1.32, z + Math.sin(k * 1.1) * r * 0.5, r * 0.12, r * 0.08, r * 0.12, CREAM);
}

function cornet(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(x, y, z, r * 0.12, r * 0.92, r * 2.2, 8, CRUST).ball(x, y + r * 2.4, z, r, r * 0.86, r, 0xf7a8bd).ball(x + r * 0.1, y + r * 3.3, z, r * 0.84, r * 0.76, r * 0.84, 0xfff1cf).ball(x, y + r * 4.05, z, r * 0.6, r * 0.55, r * 0.6, 0x9fdcc0).ball(x + r * 0.1, y + r * 4.65, z, r * 0.2, r * 0.2, r * 0.2, TOMATO);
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
  g.cyl(x, y, z, r, r, r * 1.1, 10, 0x243b34).cyl(x, y + r * 1.1, z, r * 0.88, r * 0.86, r * 0.07, 10, WHITE).cyl(x, y + r * 1.15, z, r * 0.42, r * 0.4, r * 0.1, 7, 0xf5825a);
}

function doughnut(g: Geo, x: number, y: number, z: number, r: number): void {
  // Two rings, the upper one of icing.
  const n = 14;
  const belt = (y0: number, r0: number, r1: number, h: number, hex: number): void => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const b = ((k + 1) / n) * TAU;
      const at = (t: number, q: number, up: number): number[] => [x + Math.cos(t) * q, up, z + Math.sin(t) * q];
      const mid = (r0 + r1) / 2;
      for (const [p, q, u, v] of [[r1, r1, y0, y0 + h * 0.6], [r1, mid, y0 + h * 0.6, y0 + h], [mid, r0, y0 + h, y0 + h * 0.6], [r0, r0, y0 + h * 0.6, y0]] as const) {
        g.tri3(at(b, p, u), at(a, p, u), at(a, q, v), hex, 0).tri3(at(b, p, u), at(a, q, v), at(b, q, v), hex, 0);
      }
    }
  };
  belt(y - r * 0.4, r * 0.42, r * 1.4, r * 0.72, CRUST);
  belt(y - r * 0.02, r * 0.5, r * 1.3, r * 0.42, 0xf48fb1);
  for (let k = 0; k < 11; k++) {
    const a = k * 0.571 + 0.2;
    const q = r * (k % 2 ? 0.8 : 1);
    const c = [CHEESE, 0x6fc3df, WHITE][k % 3]!;
    g.box(x + Math.cos(a) * q, y + r * 0.34, z + Math.sin(a) * q, k % 2 ? r * 0.24 : r * 0.08, r * 0.09, k % 2 ? r * 0.08 : r * 0.24, c);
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
  // A round oven in the corner, and the largest pizza in town.
  pizzeria: (g) => {
    shop(g, 9.6, 4, 8, TOMATO);
    awning(g, 7.6, 2.75, 4, TOMATO);
    g.ball(3, 4.3, -2, 1.9, 1.7, 1.9, BRICK).box(3, 4.4, -0.2, 1.1, 0.8, 0.3, 0xff8a3c, 0, ALWAYS);
    flue(g, 3, -2.6, 5.2, 2.6);
    pie(g, -1.6, 4.5, 0.3, 3);
  },
  bakery: (g) => {
    shop(g, 8.6, 4.2, 7.4, BROWN);
    awning(g, 7, 2.75, 3.7, 0xe9a86a);
    // A pretzel would not hold still, so it is loaves.
    loaf(g, 0, 4.55, 1, 2.3);
    loaf(g, 0.4, 4.55, -1.7, 1.7);
    flue(g, 3.2, -2.6, 4.5, 2.4);
  },
  cafe: (g) => {
    shop(g, 8.4, 4, 7.2, 0x3f6f66);
    awning(g, 6.8, 2.75, 3.6, 0x3f8f86);
    g.cyl(0, 4.35, 0, 2.5, 2.7, 0.24, 12, CREAM).cyl(0, 4.6, 0, 1.2, 1.9, 2, 12, WHITE).cyl(0, 6.45, 0, 1.72, 1.7, 0.18, 12, 0x6b4330).cyl(0.2, 6.62, 0.1, 0.8, 0.6, 0.06, 8, CREAM);
    ring(g, 2.25, 5.6, 0, 0.55, 0.2, 7, WHITE, true);
  },
  gelateria: (g) => {
    shop(g, 7.6, 3.9, 6.6, 0xf7a8bd);
    awning(g, 6.4, 2.7, 3.3, 0x8fd3c3);
    cornet(g, 0, 4.1, 0.3, 1.15);
    for (const s of [-1, 1]) g.ball(s * 2.9, 4.5, 2.4, 0.5, 0.5, 0.5, s > 0 ? 0x9fdcc0 : 0xfff1cf);
  },
  burgerbar: (g) => {
    shop(g, 9.4, 3.8, 8, 0xf0b23a);
    awning(g, 7.4, 2.65, 4, 0xf0b23a, TOMATO);
    bun(g, 0, 4.15, 0, 2.5);
  },
  kebabhouse: (g) => {
    shop(g, 7.6, 4, 7, 0xd9574a);
    awning(g, 6.2, 2.75, 3.5, 0x3f8f86);
    g.cyl(0, 4.35, 0, 1.5, 1.5, 0.25, 10, DARK).cyl(0, 4.6, 0, 0.75, 1.25, 1.2, 10, 0xa8623a).cyl(0, 5.8, 0, 1.25, 1.6, 1.4, 10, 0x9a5532).cyl(0, 7.2, 0, 1.6, 1.1, 0.7, 10, 0xb8703f).cyl(0, 7.9, 0, 0.09, 0.09, 1, 5, 0xcfd6dd).ball(0, 8.6, 0, 0.45, 0.45, 0.45, TOMATO);
    g.box(-1.75, 4.6, 0, 0.12, 2.8, 1.8, 0xff7a3c, 0, ALWAYS);
  },
  sushibar: (g) => {
    shop(g, 9.4, 3.6, 7, DARK);
    g.box(0, 2.75, 4, 9.6, 0.16, 1.2, BROWN);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) g.ball(x, 2.3, 4.2, 0.36, 0.42, 0.36, TOMATO, 0, LAMP);
    // A board with two rolls and a prawn on rice.
    g.box(0, 3.95, 0, 8, 0.3, 4.4, WOOD).box(0, 3.95, 1.4, 7.6, 0.02, 0.4, BROWN);
    roll(g, -2.7, 4.25, 0.6, 1.05);
    roll(g, -0.6, 4.25, -0.7, 1.05);
    g.ball(2.3, 4.75, 0, 1.6, 0.75, 0.95, WHITE).ball(2.3, 5.4, 0, 1.75, 0.5, 0.85, 0xf5825a);
    for (const x of [1.4, 2.2, 3]) g.box(x, 5.55, 0, 0.18, 0.36, 1.5, CREAM, 0, 0, 1, 0.5);
  },
  noodlebar: (g) => {
    shop(g, 8.4, 3.9, 7, 0xb8324a);
    awning(g, 6.8, 2.7, 3.5, 0xb8324a, 0x2f3c4f);
    g.cyl(0, 4.25, 0, 1.1, 1.3, 0.35, 10, 0xb8324a).cyl(0, 4.6, 0, 1.4, 2.7, 1.5, 12, 0xb8324a).cyl(0, 5.95, 0, 2.5, 2.5, 0.2, 12, 0xe9b766).cyl(0, 5.5, 0, 2.6, 2.74, 0.35, 12, CREAM, 0, 0, false);
    for (let k = 0; k < 5; k++) g.ball(Math.cos(k * 1.26) * 1.2, 6.2, Math.sin(k * 1.26) * 1.2, 0.75, 0.26, 0.5, 0xffe08a);
    g.ball(-0.9, 6.35, 0.8, 0.62, 0.35, 0.62, WHITE).ball(-0.9, 6.6, 0.8, 0.27, 0.2, 0.27, 0xf5a13c);
    for (const z of [-0.3, 0.3]) g.limb(0.6, 6.1, z, 3.6, 8.3, z * 1.6, 0.14, BROWN, 0.1);
  },
  taqueria: (g) => {
    shop(g, 9, 3.8, 7, 0x2f8f9d);
    awning(g, 7.4, 2.65, 3.5, 0xe98a3c, 0x2f8f9d);
    shell(g, 0, 4, 0, 2.5);
    for (const s of [-1, 1]) g.cyl(s * 3.7, 4.1, 2.4, 0.32, 0.28, 1.3, 7, GREEN).ball(s * 3.7, 5.5, 2.4, 0.3, 0.3, 0.3, GREEN).cyl(s * 3.7 + 0.42, 4.7, 2.4, 0.14, 0.14, 0.6, 5, GREEN);
  },
  // A farmhouse in the middle of the town, with vines over the terrace.
  trattoria: (g) => {
    g.box(0, 0, 0, 11.6, 0.3, 8.4, STONE).box(0, 0.3, -0.9, 11, 5.4, 6.2, WHITE, T).roof(0, 5.7, -0.9, 11.8, 1.9, 7.2, 0xc7683f);
    for (const x of [-3.6, 0, 3.6]) g.box(x, 0.5, 2.24, 1.5, 2, 0.08, LIGHT, 0, LAMP).box(x, 3.5, 2.24, 1.1, 1.4, 0.08, GLASS, 0, 1).box(x - 0.85, 3.5, 2.28, 0.45, 1.4, 0.06, GREEN).box(x + 0.85, 3.5, 2.28, 0.45, 1.4, 0.06, GREEN);
    for (const x of [-5.2, 0, 5.2]) g.box(x, 0, 4, 0.18, 2.7, 0.18, BROWN);
    g.box(0, 2.65, 3.1, 11.1, 0.14, 2.2, BROWN);
    for (let k = 0; k < 7; k++) g.ball(-4.8 + k * 1.6, 2.95, 3.2 + (k % 2) * 0.4, 1, 0.36, 0.9, GREEN);
    flue(g, -3.8, -2.4, 5.8, 2.2);
    // A bottle in its basket.
    g.ball(3, 7.7, -0.9, 1.2, 1.2, 1.2, CRUST).cyl(3, 8.5, -0.9, 0.5, 0.25, 1.3, 7, 0x3e6b48).cyl(3, 9.8, -0.9, 0.24, 0.24, 0.3, 6, BROWN);
  },
  // A boat shed with the catch of the day on top.
  fishgrill: (g) => {
    g.box(0, 0, 0, 10.8, 0.3, 8.6, WOOD).box(0, 0.3, -0.6, 10, 3.6, 6.6, WHITE, T).roof(0, 3.9, -0.6, 10.8, 1.5, 7.4, 0x4f6d8a);
    g.box(-1.6, 1, 2.74, 5.2, 1.5, 0.08, GLASS, 0, SHOP).box(3.2, 0.3, 2.74, 1.3, 2.3, 0.08, LIGHT, 0, LAMP);
    awning(g, 8.4, 2.7, 2.7, 0x2f7fa8);
    g.ball(-0.3, 6.6, -0.6, 3, 1.25, 0.85, 0x6fb0cf).ball(-0.5, 6.2, -0.6, 2.5, 0.85, 0.8, CREAM);
    g.sheet([2.3, 6.6, -0.6], [4.4, 7.9, -0.6], [4.1, 5.5, -0.6], 0x3f7fa8).sheet([-0.9, 7.6, -0.6], [1.2, 8.7, -0.6], [1.3, 7.3, -0.6], 0x3f7fa8);
    for (const s of [-1, 1]) g.ball(-2.2, 6.9, -0.6 + s * 0.62, 0.3, 0.3, 0.18, WHITE).ball(-2.3, 6.9, -0.6 + s * 0.76, 0.14, 0.14, 0.1, DARK);
    flue(g, 4, -2.6, 4.2, 2.2);
  },
  // Copper kettles behind glass, and a mug as high as the house.
  brewery: (g) => {
    g.box(0, 0, 0, 13.6, 0.3, 10.4, STONE).box(-2.6, 0.3, 0, 8, 7, 9.6, WHITE, T).roof(-2.6, 7.3, 0, 8.8, 2.4, 10.4, 0x5a6b5a);
    g.box(4, 0.3, 0, 5.2, 4.2, 9.2, BRICK).box(4, 4.5, 0, 5.6, 0.3, 9.7, CREAM);
    for (const z of [-2.4, 2.4]) g.box(6.63, 1, z, 0.08, 2.6, 3, GLASS, 0, SHOP);
    for (const x of [-5, -2.6, -0.2]) g.box(x, 1, 4.83, 1.5, 2.2, 0.08, LIGHT, 0, LAMP).box(x, 4.4, 4.83, 1.3, 1.6, 0.08, GLASS, 0, 1);
    g.cyl(4, 4.8, 1, 1.7, 1.9, 4, 10, 0xf2b233).cyl(4, 4.8, 1, 1.95, 1.95, 0.4, 10, CREAM);
    for (let k = 0; k < 7; k++) g.ball(4 + Math.cos(k * 0.9) * 1.25, 8.95, 1 + Math.sin(k * 0.9) * 1.25, 0.8, 0.6, 0.8, WHITE);
    g.ball(4, 9.2, 1, 1.2, 0.7, 1.2, WHITE);
    ring(g, 4, 6.7, 3.2, 0.9, 0.26, 8, 0xf5cf7a, true);
    flue(g, -5, -3, 7.4, 4);
  },
  // Dark beams on white walls, and a sign with a bell on an arm.
  inn: (g) => {
    g.box(0, 0, 0, 12.6, 0.5, 9.2, 0xa9a49a).box(0, 0.5, 0, 12, 3, 8.4, WHITE, T).box(0, 3.5, 0, 12.6, 3, 9, WHITE, T).roof(0, 6.5, 0, 13, 3.6, 9.8, 0x8a4f3a);
    for (const y of [3.5, 6.3]) g.box(0, y, 4.52, 12.7, 0.24, 0.1, BROWN).box(0, y, -4.52, 12.7, 0.24, 0.1, BROWN);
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
    // An apple.
    g.ball(0, 5, 0, 1.25, 1.15, 1.25, TOMATO).limb(0, 5.9, 0, 0.2, 6.7, 0, 0.1, BROWN).sheet([0.2, 6.4, 0], [1.1, 6.8, 0.3], [0.8, 6.2, -0.2], GREEN);
  },
  // Rounded steel and pink light, for those who are only passing through.
  diner: (g) => {
    g.box(0, 0, 0, 15.6, 0.4, 8.4, STONE).box(0, 0.4, -0.3, 13, 3.2, 7, 0xd5dbe0);
    for (const s of [-1, 1]) g.cyl(s * 6.5, 0.4, -0.3, 1.3, 1.3, 3.2, 10, 0xd5dbe0).cyl(s * 6.5, 1.5, -0.3, 1.33, 1.33, 1.1, 10, GLASS, 0, LAMP, false);
    g.box(0, 1.5, 3.23, 12.6, 1.3, 0.08, GLASS, 0, SHOP).box(0, 0.8, 3.25, 13, 0.25, 0.1, WHITE, T).box(0, 3, 3.25, 13, 0.25, 0.1, 0xff6f91, 0, ALWAYS).box(0, 0.4, 3.5, 1.7, 2.5, 0.6, WHITE, T);
    g.box(0, 3.6, -0.3, 14.4, 0.4, 7.4, WHITE, T);
    doughnut(g, 0, 4.9, -0.3, 2);
  },
  // A long table with two benches.
  beertable: (g) => {
    g.box(0, 0.66, 0, 2.4, 0.08, 0.76, WOOD);
    for (const s of [-1, 1]) g.box(s * 0.9, 0, 0, 0.1, 0.66, 0.6, BROWN).box(0, 0.4, s * 0.72, 2.4, 0.07, 0.32, WOOD).box(s * 0.9, 0, 0.72, 0.1, 0.4, 0.26, BROWN).box(s * 0.9, 0, -0.72, 0.1, 0.4, 0.26, BROWN);
    for (const [x, z] of [[-0.6, 0.12], [0.2, -0.14], [0.8, 0.1]] as const) g.cyl(x, 0.74, z, 0.08, 0.08, 0.2, 6, 0xf2b233).cyl(x, 0.94, z, 0.09, 0.07, 0.06, 6, WHITE);
  },
  menuboard: (g) => void g.box(0, 0, 0.16, 0.66, 1.05, 0.06, BROWN).box(0, 0.12, 0.2, 0.54, 0.84, 0.04, 0x2f3c3a).box(0, 0, -0.16, 0.66, 1.05, 0.06, BROWN).box(-0.05, 0.7, 0.23, 0.34, 0.07, 0.02, CREAM).box(0.02, 0.5, 0.23, 0.4, 0.05, 0.02, CHEESE).box(-0.04, 0.34, 0.23, 0.3, 0.05, 0.02, CREAM),
  scooter: moped,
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
  // On its carton: lying flat on the street it would be as low as the soft patches there.
  pizza: (g) => {
    g.box(0, 0, 0, 1.16, 0.06, 1.16, 0xd8b88a);
    pie(g, 0, 0.06, 0, 0.55);
  },
  doughnut: (g) => doughnut(g, 0, 0.16, 0, 0.36),
  burger: (g) => bun(g, 0, 0, 0, 0.42),
  gelato: (g) => cornet(g, 0, 0, 0, 0.24),
  taco: (g) => shell(g, 0, 0, 0, 0.45),
  maki: (g) => roll(g, 0, 0, 0, 0.34),
  loaf: (g) => loaf(g, 0, 0, 0, 0.5),
};
