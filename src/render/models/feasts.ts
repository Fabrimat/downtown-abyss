/** What the events of the year bring, all of it made at home: for the visitors in April, for the launches in July, and for the Long Night. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LIGHT, RED, STEEL, T, TEAL, WHITE, WOOD, YELLOW, plate } from './parts';

type Key = Extract<ArchKey, 'wokdish' | 'starpost' | 'cardrocket' | 'stargazer' | 'moonlantern' | 'broomrack'>;

const CARD = 0xc9a273;
const CARD_OLD = 0xb78d5c;
const TAPE = 0xe6d3a8;
const STRAW = 0xd9b45a;
const NIGHT = 0x4a4478;

/** Three legs that meet at a height. */
function tripod(g: Geo, x: number, z: number, y: number, out: number, r: number, hex: number): void {
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.5;
    g.limb(x + Math.cos(a) * out, 0, z + Math.sin(a) * out, x, y, z, r, hex, r);
  }
}

/** A painted board that points somewhere, `up` metres higher at its tip. */
function arrow(g: Geo, y: number, z: number, side: number, long: number, up: number, hex: number, tint = 0): void {
  const h = 0.17;
  const at = (d: number, off: number): readonly [number, number, number] => [side * d, y + (up * d) / long + off, z];
  plate(g, at(-0.16, -h), at(long * 0.74, -h), at(long * 0.74, h), at(-0.16, h), hex, tint);
  g.sheet(at(long * 0.74, -h * 1.75), at(long, 0), at(long * 0.74, h * 1.75), hex, tint);
}

/** A folding chair with a seat of cloth, seen from the front. */
function chair(g: Geo, x: number, z: number): void {
  for (const s of [-1, 1]) {
    g.limb(x + s * 0.27, 0, z + 0.3, x + s * 0.27, 0.95, z - 0.3, 0.035, CREAM, 0.035);
    g.limb(x + s * 0.27, 0, z - 0.32, x + s * 0.27, 0.5, z + 0.28, 0.035, CREAM, 0.035);
  }
  g.box(x, 0.42, z + 0.02, 0.54, 0.06, 0.5, WHITE, T).box(x, 0.58, z - 0.17, 0.54, 0.36, 0.05, WHITE, T);
}

/** A broom that leans on nothing: the rack holds it, bristles up. */
function broom(g: Geo, x: number, z: number, top: number): void {
  g.box(x, 0.2, z, 0.06, top - 0.75, 0.06, WOOD);
  g.cyl(x, top - 0.56, z, 0.07, 0.11, 0.1, 6, RED).cyl(x, top - 0.46, z, 0.11, 0.2, 0.46, 7, STRAW);
}

export const FEAST_THINGS: Record<Key, (g: Geo) => void> = {
  // A wok on three broomsticks listens to the sky, and an umbrella keeps the wireless dry.
  wokdish: (g) => {
    tripod(g, -0.35, 0, 1.15, 0.62, 0.045, WOOD);
    g.cyl(-0.35, 1.1, 0, 0.26, 0.68, 0.32, 12, DARK).cyl(-0.35, 1.42, 0, 0.6, 0.6, 0.025, 12, STEEL).cyl(-0.35, 1.445, 0, 0.3, 0.3, 0.025, 10, CREAM);
    g.box(-0.35, 1.47, 0, 0.05, 0.5, 0.05, STEEL).ball(-0.35, 2.02, 0, 0.12, 0.12, 0.12, LIGHT, 0, ALWAYS);
    // The handle of the wok.
    g.box(-0.35, 1.3, 0.8, 0.12, 0.08, 0.3, WOOD);
    g.box(0.55, 0, -0.1, 0.05, 2.1, 0.05, WOOD).cyl(0.55, 1.98, -0.1, 0.5, 0.04, 0.38, 8, WHITE, T).cyl(0.55, 2.36, -0.1, 0.03, 0.03, 0.12, 4, WOOD);
    g.box(0.55, 0, 0.28, 0.56, 0.4, 0.32, WOOD).box(0.44, 0.1, 0.45, 0.22, 0.2, 0.03, CREAM).box(0.7, 0.18, 0.45, 0.1, 0.1, 0.03, YELLOW).limb(0.36, 0.4, 0.2, 0.2, 0.95, 0.1, 0.02, STEEL, 0.02);
  },
  // Every arrow points up. Which star it is was left open.
  starpost: (g) => {
    g.cyl(0, 0, 0, 0.26, 0.22, 0.16, 8, STEEL).box(0, 0.16, 0, 0.13, 2.64, 0.13, WOOD);
    arrow(g, 1.05, 0.1, 1, 0.72, 0.3, CREAM);
    arrow(g, 1.55, 0.13, -1, 0.72, 0.36, WHITE, T);
    arrow(g, 2.02, 0.1, 1, 0.7, 0.4, YELLOW);
    // A star of two balls, always lit.
    g.ball(0, 2.92, 0, 0.17, 0.17, 0.17, LIGHT, 0, ALWAYS);
  },
  // Four boxes, a good deal of tape and a great deal of hope.
  cardrocket: (g) => {
    g.box(0, 0.14, 0, 0.98, 0.74, 0.98, CARD).box(0.02, 0.88, 0, 0.9, 0.72, 0.9, CARD_OLD).box(-0.02, 1.6, 0.01, 0.84, 0.66, 0.84, CARD);
    // Tape around the seams, and a painted band.
    g.box(0, 0.82, 0, 1.02, 0.12, 1.02, TAPE).box(0, 1.54, 0, 1, 0.12, 0.97, TAPE).box(-0.02, 2.06, 0.01, 0.89, 0.16, 0.89, WHITE, T);
    g.cyl(-0.02, 2.26, 0.01, 0.6, 0.02, 0.9, 8, WHITE, T).ball(-0.02, 3.2, 0.01, 0.1, 0.1, 0.1, YELLOW);
    // The window, and somebody has drawn a second one.
    g.box(0.02, 1.12, 0.46, 0.44, 0.34, 0.05, CREAM).box(0.02, 1.16, 0.49, 0.34, 0.26, 0.04, GLASS);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      plate(g, [x * 0.48, 0.14, z * 0.48], [x * 0.88, 0, z * 0.88], [x * 0.88, 0.34, z * 0.88], [x * 0.48, 1.0, z * 0.48], WHITE, T);
    }
    // Two buckets are the engines.
    for (const s of [-1, 1]) g.cyl(s * 0.22, 0, 0, 0.2, 0.15, 0.16, 8, STEEL);
  },
  // Two chairs and a telescope, for as long as it takes.
  stargazer: (g) => {
    chair(g, -0.95, -0.1);
    chair(g, 0.95, -0.1);
    tripod(g, 0, 0, 1.05, 0.5, 0.035, DARK);
    g.limb(0.02, 0.9, 0.34, -0.03, 1.5, -0.4, 0.09, TEAL, 0.13).limb(0.03, 0.8, 0.44, 0.02, 0.92, 0.32, 0.05, DARK, 0.05).ball(0, 1.05, 0, 0.09, 0.09, 0.09, DARK);
    // The lens, and the end that somebody looks into.
    g.ball(-0.03, 1.5, -0.4, 0.14, 0.14, 0.1, GLASS).ball(0.03, 0.8, 0.44, 0.06, 0.06, 0.06, DARK);
    // Something for the long wait.
    g.box(-0.42, 0, 0.42, 0.34, 0.26, 0.24, RED).box(-0.42, 0.26, 0.42, 0.36, 0.05, 0.26, CREAM).cyl(0.42, 0, 0.42, 0.07, 0.07, 0.3, 8, STEEL);
  },
  // The moon, of paper and fast asleep.
  moonlantern: (g) => {
    g.cyl(0.55, 0, 0, 0.3, 0.24, 0.14, 8, NIGHT).box(0.55, 0.14, 0, 0.1, 3.06, 0.1, NIGHT).box(0.12, 3.2, 0, 0.98, 0.09, 0.09, NIGHT);
    g.box(-0.28, 2.98, 0, 0.03, 0.24, 0.03, DARK).ball(-0.28, 2.42, 0, 0.56, 0.56, 0.42, LIGHT, 0, ALWAYS);
    for (const s of [-1, 1]) g.box(-0.28 + s * 0.19, 2.42, 0.4, 0.17, 0.045, 0.06, NIGHT).box(-0.28 + s * 0.26, 2.46, 0.38, 0.045, 0.06, 0.06, NIGHT);
    g.box(-0.28, 2.2, 0.38, 0.12, 0.05, 0.06, NIGHT);
    // A little lamp of coloured paper on the other end.
    g.box(0.75, 1.7, 0, 0.32, 0.05, 0.05, NIGHT).box(0.72, 1.42, 0.12, 0.22, 0.28, 0.22, WHITE, T).box(0.72, 1.38, 0.12, 0.26, 0.05, 0.26, NIGHT).box(0.72, 1.68, 0.12, 0.26, 0.05, 0.26, NIGHT);
  },
  // Take one, and bring it back before sunrise.
  broomrack: (g) => {
    g.box(0, 0, 0, 2.5, 0.16, 0.8, STEEL).box(0.3, 0.72, -0.02, 1.8, 0.08, 0.16, NIGHT);
    for (const x of [-0.55, 1.15]) g.box(x, 0.16, -0.02, 0.08, 0.6, 0.08, NIGHT);
    broom(g, -0.25, 0.02, 1.86);
    broom(g, 0.2, 0.02, 1.98);
    broom(g, 0.65, 0.02, 1.82);
    // One is out. The post with the lamp and the price list.
    g.box(-0.95, 0.16, 0, 0.42, 1.29, 0.26, WHITE, T).box(-0.95, 0.95, 0.14, 0.3, 0.36, 0.03, CREAM).box(-0.95, 0.62, 0.14, 0.2, 0.16, 0.04, DARK).cyl(-0.95, 1.45, 0, 0.13, 0.13, 0.24, 8, LIGHT, 0, ALWAYS).cyl(-0.95, 1.69, 0, 0.3, 0.02, 0.5, 8, NIGHT);
  },
};
