/** The fishing village and the beach. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, ICE, LAMP, LIGHT, PLANK, RED, SLATE, STEEL, STONE, T, WHITE, WINDOWS, WOOD, YELLOW, awning, gable, lifebuoy, pitch, plate, type P } from './parts';

type Key = Extract<ArchKey, 'fishhall' | 'icehouse' | 'smokehouse' | 'fishhut' | 'stilthouse' | 'netrack' | 'nets' | 'pots' | 'fishbox' | 'cradle' | 'parasol' | 'towel' | 'deckchair' | 'beachhut' | 'lifeguard' | 'beachbar' | 'sandcastle' | 'volleynet' | 'surfboards' | 'beachball' | 'driftwood'>;

const SAND = 0xe3c98f;
const FISH = 0xe98a5b;
const FLOATS = 0xf08a2c;
/** What glows in the smokehouse. */
const EMBER = 0xff9a4a;

/** A fish seen from the side, looking at -x. */
function fish(g: Geo, x: number, y: number, z: number, s: number, hex: number): void {
  g.ball(x, y, z, s, s * 0.42, s * 0.22, hex).sheet([x + s * 0.8, y, z], [x + s * 1.45, y - s * 0.42, z], [x + s * 1.45, y + s * 0.42, z], hex);
}

/** One pot for lobsters, lying along z. */
function pot(g: Geo, x: number, y: number, z: number, hex: number): void {
  g.box(x, y, z, 0.76, 0.52, 1.05, hex, 0, 0, 0.6, 1);
  for (const s of [-0.38, 0.38]) g.box(x, y, z + s, 0.84, 0.58, 0.12, PLANK, 0, 0, 0.62, 1);
}

export const SHORE: Record<Key, (g: Geo) => void> = {
  fishhall: (g) => {
    g.box(0, 0, 0, 18, 0.3, 10, STONE).box(0, 0.3, -0.6, 17, 3.9, 8, WHITE, T).roof(0, 4.2, -0.6, 17.8, 2.1, 8.8, SLATE, 0, WHITE, T);
    // Stalls with fish on ice, under a striped awning.
    g.box(0, 0.5, 3.42, 15.6, 2.8, 0.08, LIGHT, 0, LAMP);
    for (const x of [-7.9, -2.6, 2.6, 7.9]) g.box(x, 0.3, 3.5, 0.5, 3.4, 0.3, CREAM);
    for (const x of [-5.25, 0, 5.25]) g.box(x, 0.3, 4.2, 4, 0.75, 1, 0x3a7ca5).box(x, 1.05, 4.2, 3.8, 0.14, 0.85, ICE).box(x - 0.9, 1.19, 4.2, 1, 0.14, 0.4, FISH, 0, 0, 0.7).box(x + 0.7, 1.19, 4.2, 1.2, 0.14, 0.4, STEEL, 0, 0, 0.7);
    awning(g, 0, 3.95, 3.45, 16.8, 1.5, 0.75, 8, RED);
    // The largest fish of the port has never been in the water.
    g.box(-1.1, 4.4, 3.2, 0.25, 0.9, 0.25, DARK).box(1.1, 4.4, 3.2, 0.25, 0.9, 0.25, DARK);
    fish(g, 0, 5.75, 3.2, 2.2, FISH);
    g.box(-1.35, 5.85, 3.52, 0.3, 0.3, 0.12, CREAM).box(-1.35, 5.92, 3.6, 0.15, 0.15, 0.08, DARK);
    for (const x of [-5, 5]) g.box(x, 5.9, -0.6, 1.9, 0.7, 1.5, CREAM).roof(x, 6.6, -0.6, 2.3, 0.4, 1.9, RED);
  },
  icehouse: (g) => {
    g.box(0, 0, 0, 5.4, 0.4, 5.4, STONE).box(0, 0.4, -0.2, 4.6, 6.6, 4.6, WHITE, T).box(0, 3, -0.2, 4.68, 0.5, 4.68, 0x5fa3bf).box(0, 7, -0.2, 5.1, 0.3, 5.1, 0x5fa3bf).box(0, 7.3, -0.2, 4.7, 1.3, 4.7, ICE, 0, 0, 0.35);
    g.cyl(0, 8.5, -0.2, 0.55, 0.55, 0.7, 7, STEEL).cyl(0, 9.2, -0.2, 0.75, 0.1, 0.3, 7, 0x5fa3bf);
    // A star of ice above the door.
    const [y, z, r, t] = [5.1, 2.16, 1.15, 0.14];
    for (let k = 0; k < 3; k++) {
      const [u, v] = [Math.cos(k * 1.0472 + 0.5236), Math.sin(k * 1.0472 + 0.5236)];
      const at = (a: number, b: number): P => [u * a - v * b, y + v * a + u * b, z];
      plate(g, at(-r, -t), at(r, -t), at(r, t), at(-r, t), 0x3a7ca5);
    }
    g.box(0, 0.4, 2.14, 1.9, 2.3, 0.1, 0x3a7ca5).box(0, 0.6, 2.22, 0.14, 1.9, 0.08, CREAM).box(1.6, 2.1, 2.16, 0.5, 0.5, 0.12, LIGHT, 0, LAMP);
    // The goods.
    g.box(-1.7, 0.4, 2.25, 0.9, 0.8, 0.8, ICE).box(1.75, 0.4, 2.3, 0.8, 0.75, 0.7, ICE).box(-1.65, 1.2, 2.25, 0.6, 0.55, 0.6, 0xe4f3f7);
  },
  smokehouse: (g) => {
    g.box(0, 0, 0, 4.2, 0.35, 4.2, STONE).box(0, 0.35, 0, 3.7, 2.5, 3.7, WHITE, T);
    gable(g, 0, 2.85, 0, 4.4, 1.9, 4.2, DARK);
    // The smoke leaves through a small house of its own.
    g.box(0, 3.9, -0.2, 1.3, 1.9, 1.7, 0x7d583f).box(0, 4.95, -0.2, 1.36, 0.25, 1.4, EMBER, 0, LAMP).box(0, 5.35, -0.2, 1.36, 0.2, 1.4, EMBER, 0, LAMP);
    pitch(g, 0, 5.8, -0.2, 1.9, 0.75, 2.2, DARK);
    g.box(-0.5, 0.35, 1.87, 1.3, 2.1, 0.1, 0x6b4a34).box(-0.5, 0.5, 1.93, 0.9, 0.3, 0.06, EMBER, 0, LAMP).box(-0.5, 1.5, 1.93, 1.3, 0.16, 0.06, DARK);
    // Today's catch hangs by the door.
    g.box(1.1, 2.25, 2, 1.3, 0.1, 0.14, WOOD);
    for (const x of [0.65, 1.1, 1.55]) g.box(x, 1.45, 2, 0.22, 0.8, 0.12, YELLOW, 0, 0, 0.5);
  },
  fishhut: (g) => {
    g.box(0, 0, 0, 5.4, 0.35, 6.6, PLANK).box(0, 0.35, -0.2, 5.2, 2.65, 5.8, WHITE, T, WINDOWS);
    for (const x of [-2.5, 2.5]) for (const z of [-3, 2.6]) g.box(x, 0.35, z, 0.34, 2.65, 0.34, CREAM);
    gable(g, 0, 3, -0.2, 5.6, 2.1, 6.2, SLATE);
    g.box(0, 0.35, 2.74, 1.5, 2.45, 0.1, CREAM).box(0, 0.35, 2.82, 1.1, 2.15, 0.1, 0x7d4a3c).box(0.9, 2.3, 2.86, 0.26, 0.34, 0.26, LIGHT, 0, LAMP);
    lifebuoy(g, 0, 3.75, 3.02, 0.42);
    g.cyl(1.4, 3.6, -1.7, 0.2, 0.2, 1.6, 6, DARK).cyl(1.4, 5.2, -1.7, 0.34, 0.08, 0.22, 6, DARK);
    g.box(-1.7, 0.35, 2.95, 0.8, 0.5, 0.45, 0x3a7ca5).box(-1.7, 0.85, 2.95, 0.66, 0.07, 0.32, ICE);
  },
  // Its legs go down to the bottom, see PLINTH. The door looks at the bank.
  stilthouse: (g) => {
    for (const x of [-2.8, 2.8]) for (const z of [-3.8, 0, 3.8]) g.box(x, 0, z, 0.36, 2.4, 0.36, 0x7d5f44);
    for (let k = 0; k < 4; k++) g.box(0, 2.4, -3.225 + k * 2.15, 6.6, 0.32, 2.12, k % 2 ? PLANK : 0xb98f62);
    g.box(0, 2.72, -1.05, 5.2, 3, 5.3, WHITE, T, WINDOWS);
    for (const x of [-2.5, 2.5]) for (const z of [-3.6, 1.5]) g.box(x, 2.72, z, 0.34, 3, 0.34, CREAM);
    gable(g, 0, 5.72, -1.05, 6, 1.85, 6, 0x8a4f3c);
    g.box(0, 2.72, 1.64, 1.4, 2.4, 0.1, CREAM).box(0, 2.72, 1.72, 1.05, 2.1, 0.1, 0x2f5f7a).box(0.95, 4.5, 1.72, 0.26, 0.36, 0.26, LIGHT, 0, LAMP).box(1.6, 6.3, -2.4, 0.6, 1.25, 0.6, 0x9c6b52);
    // A terrace with a rail, and steps down to the boat.
    for (const s of [-1, 1]) g.box(s * 3.15, 3.5, 2.85, 0.16, 0.16, 2.4, CREAM).box(s * 3.15, 2.72, 4.1, 0.2, 1, 0.2, CREAM).box(s * 2.15, 3.5, 4.12, 1.9, 0.16, 0.14, CREAM).box(s * 1.15, 2.72, 4.1, 0.2, 1, 0.2, CREAM);
    plate(g, [-0.7, 0.3, 4.34], [0.7, 0.3, 4.34], [0.7, 2.4, 4.3], [-0.7, 2.4, 4.3], WOOD);
    g.box(-2.3, 2.72, 2.7, 0.9, 0.55, 0.9, FLOATS, 0, 0, 0.8).box(2.2, 2.72, 2.5, 0.8, 0.45, 1.3, WOOD);
  },
  netrack: (g) => {
    for (const x of [-2.4, 0, 2.4]) g.limb(x, 0, -0.4, x, 2.25, 0.05, 0.09, WOOD, 0.08).limb(x, 0, 0.4, x, 2.25, -0.05, 0.09, WOOD, 0.08);
    g.box(0, 2.14, 0, 5, 0.14, 0.14, WOOD);
    // The net hangs over the bar in folds, longer in some places.
    const low = [0.75, 0.4, 0.85, 0.35, 0.7];
    for (let k = 0; k < 4; k++) {
      const [a, b] = [-2.25 + k * 1.125, -1.125 + k * 1.125];
      for (const s of [-1, 1]) plate(g, [a, low[k]!, s * 0.42], [b, low[k + 1]!, s * 0.42], [b, 2.3, s * 0.05], [a, 2.3, s * 0.05], k % 2 ? 0xd2d2d2 : WHITE, T);
    }
    for (const [x, y] of [[-1.125, 0.4], [1.125, 0.35]] as const) g.box(x, y - 0.12, 0.42, 0.24, 0.24, 0.2, FLOATS);
  },
  nets: (g) => {
    g.ball(-0.15, 0.22, 0, 0.82, 0.42, 0.86, WHITE, T).ball(0.45, 0.18, 0.24, 0.52, 0.34, 0.62, 0xd2d2d2, T).ball(-0.1, 0.5, -0.1, 0.42, 0.28, 0.42, 0xe8e8e8, T);
    for (const [x, y, z] of [[0.2, 0.62, 0.15], [-0.55, 0.42, 0.42], [0.62, 0.38, -0.1], [-0.3, 0.55, -0.5]] as const) g.box(x, y, z, 0.2, 0.18, 0.2, FLOATS);
  },
  pots: (g) => {
    pot(g, -0.42, 0, 0, 0x6fa892);
    pot(g, 0.43, 0, 0.04, 0xd98a4e);
    pot(g, 0.02, 0.58, 0, 0x5b9aa8);
    g.ball(0.7, 0.62, 0.35, 0.16, 0.2, 0.16, RED);
  },
  fishbox: (g) => {
    g.box(0, 0, 0, 1.25, 0.42, 0.85, 0x3a7ca5, 0, 0, 1.04).box(0.04, 0.42, 0.02, 1.2, 0.4, 0.8, FLOATS, 0, 0, 1.04).box(0.04, 0.82, 0.02, 1.08, 0.06, 0.68, ICE);
    for (const x of [-0.3, 0.05, 0.4]) g.box(x, 0.88, 0.02 + x * 0.1, 0.2, 0.1, 0.56, x > 0.3 ? FISH : 0x6f8796, 0, 0, 0.6);
  },
  cradle: (g) => {
    // Two trestles with arms that hold the hull.
    for (const z of [-1.8, 1.4]) {
      g.box(0, 0, z, 2.7, 0.24, 0.4, WOOD);
      for (const s of [-1, 1]) g.limb(s * 1.25, 0.1, z, s * 1.12, 1.55, z, 0.12, WOOD, 0.1);
    }
    g.box(0, 0.24, -0.3, 0.26, 0.6, 4, DARK).hull(0.75, 2.6, 1.5, -3.2, 0.8, 3.4, WHITE, T, PLANK).box(0, 2.25, 0.2, 1.5, 1, 1.9, CREAM, 0, 0, 0.88).box(0, 2.55, 0.25, 1.52, 0.42, 1.76, GLASS, 0, 0, 0.94).box(0, 3.25, 0.2, 1.65, 0.12, 2.1, WHITE, T);
    g.box(0, 2.25, -1.9, 1.7, 0.2, 0.4, WOOD).box(0, 1.5, -3.1, 0.4, 1.1, 0.5, DARK).box(0.45, 3.37, -0.4, 0.1, 0.4, 0.1, DARK);
  },
  parasol: (g) => {
    g.cyl(0, 0, 0, 0.05, 0.05, 2.4, 5, CREAM, 0, 0, false).ball(0, 2.52, 0, 0.09, 0.09, 0.09, CREAM);
    // Eight panels, every other one in its colour.
    const at = (n: number, y: number): P => [Math.cos((n * Math.PI) / 4) * 1.3, y, Math.sin((n * Math.PI) / 4) * 1.3];
    for (let k = 0; k < 8; k++) {
      const [hex, tint] = k % 2 ? [CREAM, 0] : [WHITE, T];
      g.sheet(at(k + 1, 1.95), at(k, 1.95), [0, 2.48, 0], hex, tint);
      plate(g, at(k + 1, 1.78), at(k, 1.78), at(k, 1.95), at(k + 1, 1.95), hex, tint);
    }
  },
  towel: (g) => void g.box(0, 0, 0, 1, 0.05, 2, WHITE, T).box(0, 0, 0.5, 1.05, 0.075, 0.24, CREAM).box(0, 0, 0, 1.05, 0.075, 0.24, CREAM).box(0, 0.05, -0.78, 0.7, 0.075, 0.34, CREAM, 0, 0, 0.8),
  // Whoever sits in it looks at +z.
  deckchair: (g) => {
    for (const s of [-1, 1]) g.limb(s * 0.42, 0, 0.68, s * 0.42, 0.98, -0.66, 0.055, WOOD, 0.055).limb(s * 0.36, 0, -0.62, s * 0.36, 0.52, 0.5, 0.055, WOOD, 0.055);
    g.box(0, 0.92, -0.66, 0.9, 0.07, 0.07, WOOD).box(0, 0.44, 0.52, 0.86, 0.07, 0.07, WOOD);
    for (const [x, w, hex, tint] of [[-0.25, 0.22, WHITE, T], [0, 0.28, CREAM, 0], [0.25, 0.22, WHITE, T]] as const) {
      const [a, b] = [x - w / 2, x + w / 2];
      plate(g, [a, 0.32, -0.02], [b, 0.32, -0.02], [b, 0.98, -0.62], [a, 0.98, -0.62], hex, tint);
      plate(g, [a, 0.5, 0.52], [b, 0.5, 0.52], [b, 0.32, -0.02], [a, 0.32, -0.02], hex, tint);
    }
  },
  beachhut: (g) => {
    for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.85]) g.box(x, 0, z, 0.24, 0.3, 0.24, WOOD);
    g.box(0, 0.3, 0, 2.5, 0.14, 2.7, PLANK).box(0, 0.44, -0.15, 2.2, 1.9, 2.2, CREAM);
    // Painted boards all around, and a roof to match.
    for (const x of [-0.88, 0.88]) g.box(x, 0.44, -0.15, 0.36, 1.9, 2.26, WHITE, T);
    for (const z of [-0.85, -0.15, 0.55]) g.box(0, 0.44, z, 2.26, 1.9, 0.35, WHITE, T);
    pitch(g, 0, 2.34, -0.1, 2.6, 1.15, 2.6, WHITE, T);
    pitch(g, 0, 2.34, -0.1, 2.1, 0.92, 2.66, CREAM);
    g.box(0, 0.44, 0.97, 0.95, 1.65, 0.1, 0x2f5f7a).box(0, 1.35, 1.02, 0.42, 0.42, 0.06, LIGHT, 0, LAMP).roll(0, 2.72, 1.22, 0.2, 0.12, 8, WHITE, T).box(0, 0, 1.3, 0.9, 0.18, 0.2, PLANK);
  },
  // Looks out to sea.
  lifeguard: (g) => {
    for (const x of [-1.15, 1.15]) for (const z of [-1.35, 0.8]) g.box(x, 0, z, 0.24, 2.1, 0.24, CREAM);
    g.box(0, 2.1, -0.2, 2.9, 0.18, 2.8, PLANK).box(0, 1.05, -1.35, 2.1, 0.16, 0.14, CREAM);
    g.box(0, 2.28, -0.6, 2.2, 1.6, 1.8, CREAM).box(0, 2.28, -0.6, 2.26, 0.5, 1.86, WHITE, T).box(0, 2.95, -0.6, 1.8, 0.7, 1.88, 0x7fb6c9, 0, LAMP).box(0, 2.95, -0.6, 2.28, 0.7, 1.4, 0x7fb6c9, 0, LAMP);
    g.box(0, 3.88, -0.5, 3, 0.16, 2.6, CREAM).box(0, 4.04, -0.5, 2.8, 0.5, 2.4, WHITE, T, 0, 0.3);
    // The ladder, the ring, and the flag that says whether to swim.
    plate(g, [-0.42, 0, 1.7], [0.42, 0, 1.7], [0.42, 2.2, 1.2], [-0.42, 2.2, 1.2], WOOD);
    for (const y of [0.4, 0.9, 1.4, 1.9]) g.box(0, y, 1.72 - y * 0.227, 0.9, 0.12, 0.16, CREAM);
    for (const s of [-1, 1]) g.box(s * 1.38, 2.28, 0.7, 0.12, 0.75, 0.9, CREAM).box(s * 0.97, 2.28, 1.12, 0.94, 0.75, 0.12, CREAM);
    lifebuoy(g, -0.95, 2.66, 1.22, 0.34);
    g.box(1.1, 4.04, -1.3, 0.1, 0.96, 0.1, DARK);
    plate(g, [1.1, 4.55, -1.3], [0.3, 4.5, -1.2], [0.3, 4.95, -1.2], [1.1, 5, -1.3], YELLOW);
  },
  beachbar: (g) => {
    g.box(0, 0, -0.1, 6.2, 0.2, 4.8, PLANK).box(0, 0.2, -1.9, 5.2, 2.3, 0.2, WHITE, T);
    for (const x of [-2.6, 2.6]) for (const z of [-1.9, 1.5]) g.box(x, 0.2, z, 0.24, 2.4, 0.24, 0x8a6244);
    // The counter, the bottles behind it and the stools in front.
    g.box(0, 0.2, 1.3, 5, 0.95, 0.5, WHITE, T).box(0, 1.15, 1.35, 5.4, 0.12, 0.8, CREAM);
    for (const s of [-1, 1]) g.box(s * 2.45, 0.2, -0.3, 0.4, 0.95, 2.8, WHITE, T).box(s * 2.45, 1.15, -0.4, 0.6, 0.12, 2.68, CREAM);
    g.box(0, 1.5, -1.7, 4.2, 0.1, 0.3, CREAM);
    [0x4aa38a, RED, YELLOW, 0x3a7ca5, 0xe98a9b].forEach((hex, k) => g.box(-1.6 + k * 0.8, 1.6, -1.68, 0.24, 0.5, 0.16, hex, 0, 0, 0.6));
    for (const x of [-1.7, 0, 1.7]) g.cyl(x, 0, 2.2, 0.08, 0.08, 0.7, 4, DARK, 0, 0, false).cyl(x, 0.7, 2.2, 0.27, 0.27, 0.12, 7, RED);
    // Straw in two layers, and a lamp for every guest.
    g.box(0, 2.45, -0.1, 6.4, 0.95, 5, 0xd9b45f, 0, 0, 0.66).box(0, 3.25, -0.1, 4.7, 0.9, 3.6, 0xe6c67a, 0, 0, 0.5, 0.14).box(0, 4.05, -0.1, 2.6, 0.32, 0.6, WHITE, T, 0, 0.9);
    for (const x of [-2, -0.7, 0.7, 2]) g.box(x, 2.2, 2.2, 0.24, 0.3, 0.24, 0xffc76b, 0, ALWAYS);
    // A drink with a straw, much enlarged.
    g.cyl(2.35, 1.27, 1.35, 0.12, 0.2, 0.42, 6, FLOATS).box(2.42, 1.69, 1.35, 0.06, 0.3, 0.06, RED);
  },
  sandcastle: (g) => {
    g.box(0, 0, 0, 1.5, 0.12, 1.5, 0xd2b578, 0, 0, 0.88).box(0, 0.12, 0, 0.95, 0.24, 0.95, SAND, 0, 0, 0.95);
    for (const x of [-0.46, 0.46]) for (const z of [-0.46, 0.46]) g.cyl(x, 0.1, z, 0.2, 0.15, 0.38, 4, SAND, 0, 0, false).cyl(x, 0.48, z, 0.19, 0, 0.2, 4, 0xc9a566);
    g.cyl(0, 0.36, 0, 0.27, 0.21, 0.32, 6, SAND).box(0, 0.12, 0.49, 0.2, 0.18, 0.04, 0x8a6f45).box(0, 0.68, 0, 0.04, 0.32, 0.04, WOOD).sheet([0, 0.82, 0], [0.28, 0.9, 0.05], [0, 1, 0], RED);
  },
  volleynet: (g) => {
    for (const x of [-4.4, 4.4]) g.cyl(x, 0, 0, 0.08, 0.08, 2.5, 5, YELLOW).cyl(x, 0, 0, 0.2, 0.17, 0.9, 8, 0x3a7ca5);
    // From far away a net is one pale surface between two bands.
    g.box(0, 1.5, 0, 8.6, 0.8, 0.05, 0x9fb9c4).box(0, 2.26, 0, 8.65, 0.16, 0.1, CREAM).box(0, 1.4, 0, 8.65, 0.13, 0.1, CREAM);
    for (const x of [-2.6, 0, 2.6]) g.box(x, 1.53, 0, 0.09, 0.73, 0.1, CREAM);
  },
  surfboards: (g) => {
    for (const x of [-0.95, 0.95]) g.box(x, 0, -0.12, 0.1, 1.1, 0.12, WOOD);
    g.box(0, 1, -0.12, 2, 0.12, 0.14, WOOD).box(0, 0, 0, 2.06, 0.08, 0.7, PLANK);
    for (const [x, h, hex, tint, line] of [[-0.62, 1.3, WHITE, T, CREAM], [0, 1.4, CREAM, 0, RED], [0.62, 1.22, YELLOW, 0, 0x2f7fa8]] as const) g.ball(x, h * 0.85, 0.12, 0.35, h, 0.12, hex, tint).box(x, h * 0.25, 0.12, 0.1, h * 1.2, 0.25, line);
  },
  beachball: (g) => {
    const at = (n: number, a: number): P => [Math.cos((n * Math.PI) / 4) * Math.cos(a) * 0.25, 0.25 + Math.sin(a) * 0.25, Math.sin((n * Math.PI) / 4) * Math.cos(a) * 0.25];
    for (let k = 0; k < 8; k++) {
      const [hex, tint] = k % 2 ? [CREAM, 0] : [WHITE, T];
      g.sheet(at(k + 1, 0.45), at(k, 0.45), [0, 0.5, 0], hex, tint).sheet(at(k, -0.45), at(k + 1, -0.45), [0, 0, 0], hex, tint);
      plate(g, at(k + 1, -0.45), at(k, -0.45), at(k, 0.45), at(k + 1, 0.45), hex, tint);
    }
  },
  driftwood: (g) => {
    g.roll(-0.1, 0.18, 0, 0.18, 2, 7, 0xb5a58f, 0, true).roll(-0.1, 0.18, 0, 0.11, 2.05, 6, 0xd9cbb2, 0, true);
    for (const [x0, x, y, z, r] of [[0.7, 1.3, 0.55, 0.3, 0.1], [0.2, 0.55, 0.66, -0.4, 0.09], [-0.5, -1.25, 0.5, 0.42, 0.1], [-0.2, -0.5, 0.45, -0.42, 0.07]] as const) g.limb(x0, 0.22, 0, x, y, z, r, 0xa3947f, 0.02);
  },
};
