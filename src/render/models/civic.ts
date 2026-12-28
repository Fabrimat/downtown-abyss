/** What keeps a city running: power, rubbish, building sites, hospitals, police, schools, and where it all ends. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<
  ArchKey,
  | 'turbinehall' | 'coolingtower' | 'powerpylon' |'transformer' | 'windturbine' | 'solarpanel' | 'solarrow' | 'inverter' | 'reactor'
  | 'trashheap' | 'compactor'
  | 'towercrane' | 'scaffold' | 'shellhouse' | 'excavator' | 'sitehut' | 'sandpile' | 'bricks'
  | 'hospital' | 'policestation' | 'firehouse' | 'school'
  | 'cellblock' | 'prisonwall' | 'watchpost' | 'prisongate' | 'visitors' | 'hoop' | 'basketball' | 'weights'
  | 'grandstand' | 'goal' | 'floodlight' | 'football' | 'scoreboard'
  | 'crypt' | 'grave' | 'ghost'
  | 'hangar' | 'lightplane' | 'controltower' | 'windsock'
>;

const WHITE = 0xffffff;
const CREAM = 0xf6f0e0;
const PALE = 0xe4e2da;
const DARK = 0x3b4252;
const GLASS = 0x35506b;
const LIGHT = 0xffe9b0;
const STEEL = 0x9aa3ad;
const IRON = 0x6f7883;
const STONE = 0xcfc8b8;
const CONCRETE = 0xbdb8ac;
const TYRE = 0x2b2f3a;
const RED = 0xd9382e;
const BLUE = 0x2f6fb5;
const YELLOW = 0xf0b23a;
const GREEN = 0x4f9a5c;
const WOOD = 0xb98556;
/** Glow kinds, as in geometry.ts, which imports this file. */
const WINDOWS = 1;
const PANES = 2;
const LAMP = 3;
const ALWAYS = 4;
const T = 1;

/** A flat roof with a rim. */
function top(g: Geo, x: number, y: number, z: number, w: number, d: number, hex = STONE): void {
  g.box(x, y, z, w + 0.4, 0.35, d + 0.4, hex).box(x, y + 0.35, z, w - 0.5, 0.05, d - 0.5, 0xa9a598);
}

/** Four legs that lean together, with crossbars. */
function mast(g: Geo, h: number, foot: number, head: number, hex: number, bars: number): void {
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.limb(x * foot, 0, z * foot, x * head, h, z * head, 0.15, hex, 0.09);
  for (let k = 1; k <= bars; k++) {
    const t = k / (bars + 0.6);
    const r = foot + (head - foot) * t;
    for (const s of [-1, 1]) g.box(0, h * t, s * r, r * 2, 0.1, 0.1, hex).box(s * r, h * t, 0, 0.1, 0.1, r * 2, hex);
  }
}

export const CIVIC: Record<Key, (g: Geo) => void> = {
  turbinehall: (g) => {
    g.box(0, 0, 0, 19, 8, 11, WHITE, T).box(0, 0, 0, 19.3, 1, 11.3, CONCRETE);
    // Roof in teeth, with light from the north.
    for (let k = 0; k < 5; k++) g.box(-7.6 + k * 3.8, 8, 0, 3.7, 1.7, 11, STEEL, 0, 0, 0.35, 1);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) g.box(-7.75 + k * 3.1, 2.4, s * 5.53, 1.8, 4.2, 0.08, GLASS, 0, LAMP);
    g.box(0, 0, 5.63, 3, 3.6, 0.12, IRON).box(9.6, 1, 0, 0.6, 3.4, 5, IRON);
    for (const z of [-3, 0, 3]) g.cyl(-9.7, 0, z, 0.5, 0.5, 6.5, 7, STEEL).box(-9.4, 6.3, z, 1, 0.6, 0.6, STEEL);
    // A yellow bolt, large enough to be read from above.
    g.box(1.1, 9.75, -1.2, 1.6, 0.25, 3.2, YELLOW, 0, ALWAYS).box(-0.3, 9.75, 0.2, 3.4, 0.25, 0.9, YELLOW, 0, ALWAYS).box(-1.1, 9.75, 1.7, 1.6, 0.25, 3.2, YELLOW, 0, ALWAYS);
  },
  coolingtower: (g) => {
    const p = [[0, 6.4], [3, 5.6], [7, 4.7], [11, 4.2], [14, 4.15], [17.5, 4.6]] as const;
    for (let k = 1; k < p.length; k++) g.cyl(0, p[k - 1]![0], 0, p[k - 1]![1], p[k]![1], p[k]![0] - p[k - 1]![0], 16, k === 4 ? WHITE : PALE, k === 4 ? T : 0, 0, false);
    g.cyl(0, 17.5, 0, 4.7, 4.7, 0.4, 16, CONCRETE, 0, 0, false).cyl(0, 17.1, 0, 4.45, 4.45, 0.3, 16, 0x5b636e);
    for (let k = 0; k < 12; k++) g.box(Math.cos(k * 0.5236) * 6.35, 0, Math.sin(k * 0.5236) * 6.35, 0.6, 1.4, 0.6, DARK);
  },
  powerpylon: (g) => {
    mast(g, 17, 1.9, 0.35, STEEL, 5);
    for (const [y, w] of [[10.4, 5.4], [13, 6.6], [15.6, 4.6]] as const) {
      g.box(0, y, 0, w, 0.22, 0.34, STEEL);
      for (const s of [-1, 1]) g.box(s * (w / 2 - 0.15), y - 0.8, 0, 0.18, 0.8, 0.18, 0x8a5a44);
    }
    g.cyl(0, 17, 0, 0.3, 0, 1, 4, STEEL).box(0, 2.6, 1.72, 0.7, 0.6, 0.05, YELLOW);
  },
  transformer: (g) => {
    g.box(0, 0, 0, 3, 0.25, 2.4, CONCRETE).box(0, 0.25, 0, 2, 1.9, 1.5, WHITE, T).box(0, 2.15, 0, 2.2, 0.14, 1.7, DARK);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) g.box(-0.8 + k * 0.4, 0.5, s * 0.92, 0.1, 1.4, 0.36, IRON);
    for (const x of [-0.6, 0, 0.6]) g.cyl(x, 2.29, 0, 0.16, 0.12, 0.8, 6, 0x8a5a44).ball(x, 3.15, 0, 0.12, 0.12, 0.12, STEEL);
    g.box(0, 0.8, 0.77, 0.6, 0.5, 0.04, YELLOW);
  },
  windturbine: (g) => {
    g.cyl(0, 0, 0, 0.95, 0.45, 19, 9, CREAM, 0, 0, false).cyl(0, 0, 0, 1.4, 1.3, 0.4, 9, CONCRETE).cyl(0, 14.5, 0, 0.602, 0.584, 0.7, 9, RED, 0, 0, false);
    g.box(0, 18.8, -0.4, 1.1, 1.2, 2.8, CREAM).ball(0, 19.4, 1.3, 0.6, 0.6, 0.6, WHITE, T).box(0, 20, -1.4, 0.2, 0.3, 0.2, 0xff5a4a, 0, ALWAYS);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.35;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // `l` metres out along the blade, `w` across it. Broad enough for a phone, and with a second sheet for whoever looks along the first.
      const at = (l: number, w: number, z: number): number[] => [c * l - s * w, 19.4 + s * l + c * w, z];
      const [root, back, tip, end] = [at(0.3, 0.8, 1.7), at(0.3, -0.45, 1.5), at(5.8, 0.38, 1.7), at(5.8, -0.24, 1.6)];
      g.sheet(root, back, end, WHITE).sheet(root, end, tip, WHITE).sheet(tip, end, at(7.4, 0, 1.65), RED);
      g.sheet(at(0.3, 0.1, 1), at(0.3, 0.1, 2.1), at(6.4, 0.05, 1.65), WHITE);
    }
  },
  solarpanel: (g) => {
    for (const x of [-1.4, 1.4]) g.box(x, 0, -0.5, 0.12, 1.45, 0.12, STEEL).box(x, 0, 0.7, 0.12, 0.55, 0.12, STEEL);
    const [a, b, c, d] = [[-2, 0.5, 1], [2, 0.5, 1], [2, 1.75, -0.95], [-2, 1.75, -0.95]] as const;
    g.sheet(a, b, c, 0x274a7c).sheet(a, c, d, 0x274a7c);
    for (const t of [0.05, 0.35, 0.65, 0.95]) g.box(0, 0.52 + t * 1.25, 1 - t * 1.95, 4, 0.05, 0.07, 0xaac3dd);
    for (const x of [-1.96, -0.65, 0.65, 1.96]) for (let k = 0; k < 4; k++) g.box(x, 0.68 + k * 0.31, 0.76 - k * 0.49, 0.06, 0.05, 0.5, 0xaac3dd);
  },
  // Three of the small ones and a bit, on one frame.
  solarrow: (g) => {
    for (const x of [-4.8, -1.6, 1.6, 4.8]) g.box(x, 0, -0.5, 0.14, 1.45, 0.14, STEEL).box(x, 0, 0.7, 0.14, 0.55, 0.14, STEEL);
    const [a, b, c, d] = [[-5.9, 0.5, 1], [5.9, 0.5, 1], [5.9, 1.75, -0.95], [-5.9, 1.75, -0.95]] as const;
    g.sheet(a, b, c, 0x274a7c).sheet(a, c, d, 0x274a7c);
    for (const t of [0.04, 0.5, 0.96]) g.box(0, 0.52 + t * 1.25, 1 - t * 1.95, 11.8, 0.05, 0.08, 0xaac3dd);
    for (let k = 0; k < 7; k++) for (const [y, z] of [[0.83, 0.52], [1.45, -0.45]] as const) g.box(-5.86 + k * 1.953, y, z, 0.07, 0.05, 0.94, 0xaac3dd);
  },
  // Where it gets out of the field and into the wires. It hums.
  inverter: (g) => {
    g.box(0, 0, 0, 3.2, 0.2, 2.4, CONCRETE).box(0, 0.2, 0, 2.9, 2.2, 2, 0x8fa889).box(0, 2.4, 0, 3.1, 0.16, 2.2, WHITE, T).box(-0.7, 0.3, 1.02, 1, 1.9, 0.06, 0x7a9475);
    for (let k = 0; k < 4; k++) g.box(0.75, 0.6 + k * 0.32, 1.03, 1, 0.12, 0.06, DARK);
    g.box(-0.7, 1.3, 1.07, 0.5, 0.45, 0.04, YELLOW).box(0.75, 2, 1.05, 0.5, 0.16, 0.06, LIGHT, 0, LAMP).box(0.6, 2.56, -0.3, 1, 0.19, 0.8, STEEL);
  },
  // A dome as thick as it looks. Somebody was allowed to choose the colours, and somebody else painted a flower on it.
  reactor: (g) => {
    const dome = [[0, 6.4], [2, 6.2], [3.8, 5.4], [5.2, 4], [6, 2.2], [6.3, 0.5]] as const;
    g.cyl(0, 0, 0, 7, 7, 0.8, 20, CONCRETE).cyl(0, 0.8, 0, 6.4, 6.4, 9.4, 20, WHITE, T, 0, false);
    for (let k = 1; k < dome.length; k++) g.cyl(0, 10.2 + dome[k - 1]![0], 0, dome[k - 1]![1], dome[k]![1], dome[k]![0] - dome[k - 1]![0], 20, k === 1 ? 0x9ccfd6 : WHITE, k === 1 ? 0 : T, 0, k === dome.length - 1);
    g.cyl(0, 9.6, 0, 6.55, 6.55, 0.6, 20, CREAM, 0, 0, true).cyl(0, 16.4, 0, 0.5, 0.5, 0.5, 8, STEEL).box(0, 16.9, 0, 0.3, 0.3, 0.3, 0xff5a4a, 0, ALWAYS);
    // The house of those who look at the dials.
    g.box(0, 0, 5.2, 8.4, 4, 4, CREAM).box(0, 4, 5.2, 8.7, 0.3, 4, 0x9ccfd6).box(-2.4, 1.6, 7.2, 2.8, 1.4, 0.06, LIGHT, 0, LAMP).box(2.4, 1.6, 7.2, 2.8, 1.4, 0.06, LIGHT, 0, LAMP).box(0, 0, 7.2, 1.3, 2.5, 0.06, GLASS);
    for (let k = 0; k < 8; k++) g.ball(Math.cos(k * 0.785) * 1.25, 7 + Math.sin(k * 0.785) * 1.25, 6.36, 0.62, 0.62, 0.16, YELLOW);
    g.ball(0, 7, 6.42, 0.8, 0.8, 0.24, 0xc9744a);
    for (const s of [-1, 1]) g.cyl(s * 6.1, 0.8, -2.4, 0.5, 0.5, 8, 8, STEEL);
  },

  trashheap: (g) => {
    g.ball(0, 0.2, 0, 3.4, 1.7, 2.9, 0x8f8266).ball(-1.2, 1, 0.5, 1.9, 1.4, 1.7, 0x9a8b6c).ball(1.3, 0.7, -0.6, 1.9, 1.3, 1.8, 0x857a61);
    // Whatever people threw away.
    const c = [0xd9574a, 0x3a7ca5, 0xf4efe2, 0xf0b23a, 0x4aa38a, 0x2b2f3a, 0xe98a6b, 0xb8c4cc];
    for (let k = 0; k < 22; k++) {
      const a = k * 2.399;
      const r = 0.5 + 2.5 * Math.sqrt(k / 22);
      const s = 0.34 + (k % 4) * 0.12;
      g.box(Math.cos(a) * r, Math.max(0.1, 2 - r * 0.62), Math.sin(a) * r * 0.86, s, s * 0.8, s * 1.3, c[k % 8]!, 0, 0, 0.8);
    }
    g.roll(2, 1.3, 1, 0.5, 0.24, 9, TYRE).roll(-2.2, 1.1, -0.9, 0.5, 0.24, 9, TYRE, 0, true);
    // A bath and a fridge, there is always one.
    g.box(-0.4, 2, -0.5, 0.8, 0.5, 1.5, WHITE, 0, 0, 1.1).box(1, 1.75, 0.7, 0.8, 1.5, 0.75, CREAM);
  },
  // Rolls to and fro on the heap, on spiked wheels.
  compactor: (g) => {
    for (const z of [-1.7, 1.7]) for (const s of [-1, 1]) {
      g.roll(s * 0.95, 0.78, z, 0.78, 0.8, 9, IRON, 0, true);
      for (let k = 0; k < 6; k++) g.box(s * 0.95, 0.72 + Math.sin(k * 1.047) * 0.8, z + Math.cos(k * 1.047) * 0.8, 0.7, 0.16, 0.16, DARK);
    }
    g.box(0, 0.8, -0.8, 1.5, 1.2, 2.6, WHITE, T).box(0, 0.8, 1.3, 1.3, 0.7, 1.6, WHITE, T).box(0, 2, 0, 1.4, 1.2, 1.4, GLASS, 0, LAMP).box(0, 3.1, 0, 1.6, 0.12, 1.6, WHITE, T);
    g.box(0, 0.35, 3, 2.9, 1.2, 0.18, WHITE, T).box(0, 1.55, 3, 2.9, 0.3, 0.08, IRON).box(0.5, 2, -1.7, 0.16, 0.9, 0.16, DARK).box(0, 3.22, 0, 0.24, 0.16, 0.24, 0xffa32e, 0, ALWAYS);
  },

  towercrane: (g) => {
    g.box(0, 0, 0, 3, 0.8, 3, CONCRETE);
    for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) g.box(x, 0.8, z, 0.18, 18, 0.18, WHITE, T);
    for (let k = 0; k < 9; k++) {
      const y = 1.4 + k * 2;
      g.limb(-0.6, y, 0.6, 0.6, y + 1.8, 0.6, 0.07, YELLOW, 0.07).limb(0.6, y, -0.6, -0.6, y + 1.8, -0.6, 0.07, YELLOW, 0.07).box(0, y, 0, 1.3, 0.1, 1.3, WHITE, T);
    }
    g.box(0.9, 17.2, 0.5, 1.1, 1.5, 1.3, CREAM).box(0.9, 17.7, 1.17, 0.9, 0.7, 0.06, GLASS, 0, LAMP);
    // The arm, its counterweight, and something on the hook.
    g.box(0, 18.8, 2, 0.8, 0.7, 13, WHITE, T).cyl(0, 19.5, 0, 0.5, 0.05, 2.6, 4, WHITE, T).box(0, 17.7, -3.9, 1.5, 1.2, 1.1, CONCRETE);
    g.limb(0, 22, 0, 0, 19.5, 7.6, 0.05, DARK, 0.05).limb(0, 22, 0, 0, 19.5, -4, 0.05, DARK, 0.05);
    g.box(0, 13.2, 6.4, 0.07, 5.6, 0.07, DARK).box(0, 12.4, 6.4, 2.2, 0.24, 0.5, 0xc9744a).box(0, 12.64, 6.4, 2.2, 0.24, 0.5, 0xb5653f).box(0, 21.9, 0, 0.24, 0.3, 0.24, 0xff5a4a, 0, ALWAYS);
  },
  scaffold: (g) => {
    for (const x of [-3.3, -1.1, 1.1, 3.3]) for (const z of [-0.6, 0.6]) g.box(x, 0, z, 0.1, 7.6, 0.1, STEEL);
    for (const y of [1.9, 3.8, 5.7]) g.box(0, y, 0, 6.8, 0.12, 1.35, WOOD).box(0, y + 1, 0.62, 6.8, 0.07, 0.07, STEEL);
    g.limb(-3.3, 0, 0.62, -1.1, 1.9, 0.62, 0.05, STEEL, 0.05).limb(1.1, 1.9, 0.62, 3.3, 3.8, 0.62, 0.05, STEEL, 0.05).limb(-1.1, 3.8, 0.62, 1.1, 5.7, 0.62, 0.05, STEEL, 0.05);
    // Netting on two of the fields.
    g.box(-2.2, 2.05, 0.68, 2.1, 1.7, 0.03, WHITE, T).box(2.2, 5.85, 0.68, 2.1, 1.6, 0.03, WHITE, T).box(-1.6, 5.82, 0, 0.6, 0.45, 0.5, 0xc9744a);
  },
  // Floors and pillars, and the first walls at the bottom.
  shellhouse: (g) => {
    for (const y of [0, 3.2, 6.4]) {
      g.box(0, y, 0, 11.6, 0.35, 9.6, CONCRETE);
      for (const x of [-5.3, -1.8, 1.8, 5.3]) for (const z of [-4.3, 4.3]) g.box(x, y + 0.35, z, 0.5, 2.85, 0.5, STONE);
      g.box(0, y + 0.35, 0, 2.6, 2.85, 2.6, 0xaaa598);
    }
    g.box(0, 9.6, 0, 11.6, 0.35, 9.6, CONCRETE).box(-3.5, 0.35, 4.3, 2.9, 2.3, 0.35, WHITE, T).box(3.5, 0.35, 4.3, 2.9, 1.3, 0.35, WHITE, T).box(5.3, 0.35, 0, 0.35, 2.8, 8, WHITE, T).box(-5.3, 3.55, 0, 0.35, 1.9, 8, WHITE, T);
    for (const x of [-5.3, -1.8, 1.8, 5.3]) for (const z of [-4.3, 4.3]) g.box(x - 0.12, 9.95, z, 0.07, 0.9, 0.07, 0x9c5a3c).box(x + 0.12, 9.95, z, 0.07, 0.7, 0.07, 0x9c5a3c);
    g.box(2.6, 9.95, -1.5, 1.4, 0.8, 1, 0xc9744a).box(-3, 9.95, 1.6, 0.9, 0.5, 1.8, WOOD);
  },
  excavator: (g) => {
    for (const s of [-1, 1]) g.box(s * 0.95, 0, -0.3, 0.55, 0.75, 3.4, DARK).box(s * 0.95, 0.2, -0.3, 0.6, 0.3, 2.6, IRON);
    g.box(0, 0.8, -0.7, 2.2, 1.1, 2.4, WHITE, T).box(-0.55, 1.9, -0.2, 0.95, 1.15, 1.3, GLASS, 0, LAMP).box(-0.55, 3.05, -0.2, 1.05, 0.1, 1.4, WHITE, T).box(0.2, 1, -1.95, 1.9, 0.85, 0.3, IRON);
    g.limb(0.35, 1.5, 0.3, 0.35, 3.5, 2, 0.24, YELLOW, 0.2).limb(0.35, 3.5, 2, 0.35, 1.2, 3.1, 0.2, YELLOW, 0.14).box(0.35, 0.5, 3.0, 0.95, 0.75, 0.6, IRON, 0, 0, 1.1);
  },
  sitehut: (g) => {
    g.box(0, 0.2, 0, 4.8, 2.4, 2.2, WHITE, T).box(0, 2.6, 0, 4.9, 0.12, 2.3, CREAM).box(0, 0, 0, 4.4, 0.2, 1.8, DARK).box(-1.4, 0.3, 1.12, 0.85, 2, 0.06, PALE).box(0.8, 1.1, 1.12, 1.7, 0.9, 0.06, LIGHT, 0, LAMP);
    for (let k = 0; k < 6; k++) g.box(-2.1 + k * 0.84, 2.66, 0, 0.06, 0.1, 2.2, STEEL);
  },
  sandpile: (g) => void g.cyl(0, 0, 0, 1.95, 0.15, 1.75, 10, WHITE, T).cyl(0.7, 0, 0.7, 1.2, 0.1, 0.95, 8, WHITE, T).box(-0.9, 0.7, 0.6, 0.07, 1.4, 0.07, WOOD).box(-0.9, 0.5, 0.6, 0.35, 0.4, 0.06, STEEL),
  bricks: (g) => {
    g.box(0, 0, 0, 1.3, 0.14, 1.1, WOOD);
    for (let k = 0; k < 3; k++) g.box(0, 0.14 + k * 0.3, 0, 1.2 - k * 0.06, 0.3, 1, k % 2 ? 0xb5553c : 0xc9684a);
    g.box(0.3, 1.04, 0.1, 0.5, 0.16, 0.24, 0xd07a58);
  },

  // Two wings, a glass entrance, and a place to land on the roof.
  hospital: (g) => {
    g.box(-5.2, 0, -1.4, 10.6, 8.6, 9.8, WHITE, T, WINDOWS).box(6.6, 0, -1.4, 9.6, 12.4, 9.8, WHITE, T, WINDOWS).box(0, 0, -1.4, 23.6, 0.7, 10.1, STONE);
    top(g, -5.2, 8.6, -1.4, 10.6, 9.8, CREAM);
    top(g, 6.6, 12.4, -1.4, 9.6, 9.8, CREAM);
    g.box(-1, 0, 4.6, 7.4, 3.4, 2.8, 0x9ccfd6, 0, PANES).box(-1, 3.4, 4.9, 8.4, 0.3, 3.8, CREAM).box(-4.8, 0, 6.4, 0.22, 3.4, 0.22, STEEL).box(2.8, 0, 6.4, 0.22, 3.4, 0.22, STEEL);
    // A green heart with a plaster on it.
    for (const s of [-1, 1]) g.box(6.6 + s * 0.75, 9.8, 3.56, 1.5, 1.1, 0.14, GREEN, 0, ALWAYS);
    g.box(6.6, 9, 3.56, 2.3, 0.8, 0.14, GREEN, 0, ALWAYS).box(6.6, 8.3, 3.56, 1.1, 0.7, 0.14, GREEN, 0, ALWAYS).box(6.6, 9.35, 3.66, 1.8, 0.5, 0.06, CREAM);
    g.cyl(-5.2, 9, -1.4, 4, 4, 0.24, 14, 0x5c606c).cyl(-5.2, 9.24, -1.4, 3.5, 3.5, 0.02, 14, 0x6d7280);
    for (const s of [-1, 1]) g.box(-5.2 + s * 1.1, 9.26, -1.4, 0.5, 0.04, 3.2, CREAM);
    g.box(-5.2, 9.26, -1.4, 1.8, 0.04, 0.5, CREAM);
    for (let k = 0; k < 4; k++) g.box(-5.2 + Math.cos(k * 1.571 + 0.785) * 3.7, 9.24, -1.4 + Math.sin(k * 1.571 + 0.785) * 3.7, 0.24, 0.2, 0.24, 0xffd23f, 0, ALWAYS);
    g.box(8, 12.8, -3, 2.4, 1.3, 2, STEEL).box(4.6, 12.8, 0.6, 1.4, 0.9, 1.4, STEEL);
  },
  policestation: (g) => {
    g.box(0, 0, -0.8, 17, 6.6, 9, WHITE, T, WINDOWS).box(0, 0, -0.8, 17.3, 0.8, 9.3, 0x8b95a5).box(0, 5.6, -0.8, 17.1, 0.6, 9.1, BLUE);
    top(g, 0, 6.6, -0.8, 17, 9, 0x8b95a5);
    g.box(0, 0, 4.1, 5, 4.8, 1.6, PALE).box(0, 4.8, 4.1, 5.4, 0.4, 2, BLUE).box(0, 0, 4.94, 1.8, 2.6, 0.06, GLASS, 0, LAMP);
    // A blue lamp on either side of the door, and a badge above it.
    for (const s of [-1, 1]) g.box(s * 1.7, 2.4, 5, 0.2, 0.2, 0.3, DARK).ball(s * 1.7, 2.9, 5.1, 0.3, 0.34, 0.3, 0x5ab4ff, 0, ALWAYS);
    g.cyl(0, 7, 2.6, 1.3, 1.3, 0.2, 5, YELLOW).box(0, 5.3, 4.95, 1.5, 1.5, 0.12, YELLOW).box(0, 5.6, 5.02, 0.9, 0.9, 0.08, BLUE);
    g.box(5.8, 7, -2.4, 0.16, 5, 0.16, STEEL).box(5.8, 9.4, -2.4, 1.8, 0.1, 0.1, STEEL).box(5.8, 10.6, -2.4, 1.2, 0.1, 0.1, STEEL).box(-5.4, 7, -2, 2.4, 1.1, 2, STEEL);
  },
  // Red doors, and a tower where the hoses dry.
  firehouse: (g) => {
    g.box(-2, 0, 0, 13, 6.4, 10, WHITE, T).box(-2, 0, 0, 13.3, 0.6, 10.3, STONE);
    top(g, -2, 6.4, 0, 13, 10, CREAM);
    for (let k = 0; k < 3; k++) {
      g.box(-6 + k * 4, 0, 5.02, 3.3, 4, 0.1, RED).box(-6 + k * 4, 2.6, 5.08, 2.7, 0.7, 0.05, LIGHT, 0, LAMP);
      for (const y of [1, 1.9]) g.box(-6 + k * 4, y, 5.08, 3.3, 0.07, 0.04, 0x9c2a22);
    }
    g.box(-2, 4.6, 5.06, 12, 0.9, 0.08, CREAM).box(6.8, 0, -1.6, 4, 12.4, 4, WHITE, T);
    for (const s of [-1, 1]) g.box(6.8, 9.6, -1.6 + s * 2.02, 2, 2, 0.06, DARK).box(6.8 + s * 2.02, 9.6, -1.6, 0.06, 2, 2, DARK);
    g.cyl(6.8, 12.4, -1.6, 3.1, 0, 2, 4, RED).box(6.8, 0, 2.2, 3, 3, 3.6, CREAM).ball(-2, 7.4, 3.8, 0.7, 0.6, 0.7, YELLOW).cyl(-2, 6.8, 3.8, 0.75, 0.75, 0.2, 8, YELLOW);
    // A ladder on the roof.
    for (const s of [-1, 1]) g.box(-2, 6.85, -2 + s * 0.4, 8, 0.12, 0.12, STEEL);
    for (let k = 0; k < 9; k++) g.box(-5.6 + k * 0.9, 6.85, -2, 0.1, 0.1, 0.8, STEEL);
  },
  school: (g) => {
    g.box(0, 0, -1, 22, 6.2, 8.4, WHITE, T, WINDOWS).box(0, 0, -1, 22.3, 0.7, 8.7, STONE).roof(0, 6.2, -1, 23, 2.4, 9.4, 0xb5553c, 0, WHITE, T);
    g.box(0, 0, 3.2, 5, 7.4, 2.4, WHITE, T).box(0, 7.4, 3.2, 5.4, 0.3, 2.8, CREAM).box(0, 7.7, 3.2, 1.8, 1.6, 1.8, CREAM).cyl(0, 9.3, 3.2, 1.6, 0, 1.6, 4, 0xb5553c).ball(0, 8.4, 4.1, 0.34, 0.4, 0.2, YELLOW);
    g.box(0, 5, 4.42, 1.7, 1.7, 0.08, CREAM, 0, LAMP).box(0, 5.8, 4.48, 0.12, 0.7, 0.04, DARK).box(0.22, 5.8, 4.48, 0.5, 0.12, 0.04, DARK).box(0, 0, 4.44, 2, 2.6, 0.08, 0x2f7fa8);
    // A pencil on the roof that nobody took down.
    g.roll(6.4, 8.3, 0.4, 0.32, 4.2, 6, YELLOW, 0, true).roll(4.1, 8.3, 0.4, 0.26, 0.5, 6, 0xf0c9a4, 0, true).roll(8.7, 8.3, 0.4, 0.34, 0.4, 6, 0xf2a7b8, 0, true);
    for (const [x, c] of [[-8, RED], [-6.4, YELLOW], [6.4, GREEN], [8, 0x3a7ca5]] as const) g.box(x, 0.9, 3.24, 0.9, 0.9, 0.06, c);
  },

  cellblock: (g) => {
    g.box(0, 0, 0, 21, 8, 9, WHITE, T).box(0, 0, 0, 21.3, 1, 9.3, CONCRETE);
    top(g, 0, 8, 0, 21, 9, CONCRETE);
    for (const s of [-1, 1]) for (const y of [1.8, 4, 6.2]) for (let k = 0; k < 9; k++) g.box(-9.2 + k * 2.3, y, s * 4.52, 0.8, 0.9, 0.06, LIGHT, 0, LAMP).box(-9.2 + k * 2.3, y, s * 4.57, 0.08, 0.9, 0.05, DARK).box(-9.45 + k * 2.3, y, s * 4.57, 0.08, 0.9, 0.05, DARK).box(-8.95 + k * 2.3, y, s * 4.57, 0.08, 0.9, 0.05, DARK);
    g.box(-7, 8.4, 0, 3, 1.4, 3, STEEL).cyl(6, 8.4, 0, 1.3, 1.3, 1.5, 8, STEEL);
  },
  prisonwall: (g) => {
    g.box(0, 0, 0, 8.1, 4.6, 0.6, CONCRETE).box(0, 0, 0, 8.06, 0.5, 0.9, 0x9d988c).box(0, 4.6, 0, 8.1, 0.2, 0.8, 0x9d988c);
    // Rolls of wire along the top.
    for (let k = 0; k < 9; k++) g.roll(-3.6 + k * 0.9, 5.12, 0, 0.3, 0.05, 7, STEEL, 0, true);
    for (const x of [-2.6, 0, 2.6]) g.box(x, 0.5, 0.31, 0.1, 4.1, 0.04, 0x9d988c).box(x, 0.5, -0.31, 0.1, 4.1, 0.04, 0x9d988c);
  },
  watchpost: (g) => {
    mast(g, 6, 1.3, 0.95, IRON, 3);
    // Open all around: whoever stands on it sees everything, and is seen.
    g.box(0, 6, 0, 3.3, 0.24, 3.3, CONCRETE).box(0, 6.24, 0, 2.5, 0.8, 2.5, WHITE, T).cyl(0, 8.3, 0, 2.3, 0, 1.1, 4, IRON).box(0.8, 8.12, 0.8, 0.4, 0.18, 0.4, LIGHT, 0, LAMP);
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * 1.14, 7.04, z * 1.14, 0.14, 1.3, 0.14, IRON);
    g.box(0, 6.5, 1.5, 0.5, 0.5, 0.4, DARK).box(0, 6.52, 1.72, 0.4, 0.44, 0.05, 0xfff0b8, 0, ALWAYS);
  },
  prisongate: (g) => {
    for (const s of [-1, 1]) g.box(s * 3.1, 0, 0, 1.7, 6, 2.4, CONCRETE).box(s * 3.1, 6, 0, 1.9, 0.3, 2.6, 0x9d988c);
    g.box(0, 4.4, 0, 4.6, 1.5, 2, CONCRETE).box(0, 5.9, 0, 4.6, 0.2, 2.2, 0x9d988c).box(0, 0, 0, 4.6, 4.4, 0.4, 0x4c6a86);
    for (let k = 0; k < 5; k++) g.box(-1.8 + k * 0.9, 0, 0.24, 0.12, 4.4, 0.06, DARK).box(-1.8 + k * 0.9, 0, -0.24, 0.12, 4.4, 0.06, DARK);
    g.box(0, 4.75, 1.03, 3.4, 0.8, 0.06, CREAM).box(0, 6.1, 0.6, 0.4, 0.3, 0.4, 0xffa32e, 0, ALWAYS);
  },
  // Two windows to talk through, and a roof for those who wait.
  visitors: (g) => {
    g.box(0, 0, -0.35, 5, 2.6, 1.5, WHITE, T).box(0, 0, -0.35, 5.1, 0.35, 1.6, CONCRETE).box(0, 2.6, 0, 5.2, 0.18, 2.2, 0x4c6a86);
    for (const x of [-1.2, 0.2]) g.box(x, 1.05, 0.43, 1, 0.95, 0.06, LIGHT, 0, LAMP).box(x, 0.95, 0.5, 1.2, 0.08, 0.2, STEEL);
    g.box(1.75, 0, 0.45, 0.9, 2.1, 0.08, 0x4c6a86).box(0, 2.78, 0.9, 2.6, 0.4, 0.08, CREAM).ball(-1.05, 2.98, 0.94, 0.12, 0.12, 0.05, RED).ball(-0.7, 2.98, 0.94, 0.12, 0.12, 0.05, BLUE).box(0.4, 2.92, 0.95, 1.4, 0.1, 0.03, DARK);
    for (const s of [-1, 1]) g.box(s * 2.5, 0, 1, 0.1, 2.6, 0.1, STEEL);
  },
  // The net is on order.
  hoop: (g) => {
    g.cyl(0, 0, -0.55, 0.4, 0.34, 0.2, 7, CONCRETE).box(0, 0, -0.55, 0.16, 3.3, 0.16, IRON).box(0, 3, -0.3, 0.12, 0.12, 0.6, IRON);
    g.box(0, 2.7, -0.02, 1.8, 1.15, 0.08, CREAM).box(0, 2.95, 0.03, 0.6, 0.06, 0.03, RED).box(0, 3.4, 0.03, 0.6, 0.06, 0.03, RED).box(-0.3, 2.95, 0.03, 0.06, 0.5, 0.03, RED).box(0.3, 2.95, 0.03, 0.06, 0.5, 0.03, RED);
    for (const s of [-1, 1]) g.box(s * 0.24, 2.92, 0.32, 0.05, 0.05, 0.52, 0xf0702a).box(0, 2.92, 0.32 + s * 0.24, 0.52, 0.05, 0.05, 0xf0702a);
  },
  basketball: (g) => void g.ball(0, 0.2, 0, 0.2, 0.2, 0.2, 0xe07b35).box(0, 0.19, 0, 0.415, 0.025, 0.415, DARK, 0, 0, 0.7),
  weights: (g) => {
    // A bench, and a bar in its rest above one end of it.
    g.box(0, 0.42, 0.15, 0.42, 0.1, 1.15, 0x8c3b35).box(0, 0, 0.55, 0.1, 0.42, 0.1, IRON).box(0, 0, -0.3, 0.1, 0.42, 0.1, IRON);
    for (const s of [-1, 1]) g.box(s * 0.42, 0, -0.45, 0.08, 1, 0.08, IRON).roll(s * 0.72, 1, -0.45, 0.3, 0.1, 9, DARK, 0, true).roll(s * 0.6, 1, -0.45, 0.22, 0.08, 9, IRON, 0, true);
    g.box(0, 0.97, -0.45, 1.66, 0.06, 0.06, STEEL);
  },

  grandstand: (g) => {
    for (let k = 0; k < 5; k++) for (let i = 0; i < 9; i++) g.box(-7.6 + i * 1.9, 0.5 + k * 0.75, 1.9 - k * 1.05, 1.7, 0.4, 0.6, (i + k) % 5 === 0 ? CREAM : WHITE, (i + k) % 5 === 0 ? 0 : T);
    for (let k = 0; k < 5; k++) g.box(0, 0, 2 - k * 1.05, 17.4, 0.5 + k * 0.75, 1.05, CONCRETE);
    g.box(0, 0, -2.7, 17.5, 6.2, 0.3, STONE).box(0, 6.1, -0.6, 18, 0.24, 4.7, CREAM, 0, 0, 1).box(0, 6.05, 1.75, 18.1, 0.5, 0.12, WHITE, T);
    for (const x of [-8.5, 0, 8.5]) g.box(x, 0, -2.4, 0.3, 6.1, 0.3, STEEL);
  },
  goal: (g) => {
    for (const s of [-1, 1]) g.box(s * 2.4, 0, 0.6, 0.14, 2.1, 0.14, WHITE).box(s * 2.4, 0, -0.7, 0.08, 1.4, 0.08, STEEL);
    g.box(0, 2, 0.6, 4.94, 0.14, 0.14, WHITE);
    for (let k = 0; k < 9; k++) g.box(-2 + k * 0.5, 0, -0.7, 0.03, 1.5, 0.03, PALE);
    for (const y of [0.4, 0.8, 1.2]) g.box(0, y, -0.7, 4.8, 0.03, 0.03, PALE);
  },
  floodlight: (g) => {
    g.cyl(0, 0, 0, 0.3, 0.18, 11.6, 7, STEEL, 0, 0, false).cyl(0, 0, 0, 0.6, 0.55, 0.4, 7, CONCRETE).box(0, 11.4, 0.1, 3, 1.9, 0.3, IRON);
    for (const x of [-1, 0, 1]) for (const y of [11.6, 12.5]) g.box(x, y, 0.28, 0.8, 0.65, 0.08, 0xfff5d0, 0, LAMP);
  },
  football: (g) => void g.ball(0, 0.2, 0, 0.2, 0.2, 0.2, WHITE).box(0, 0.33, 0, 0.16, 0.08, 0.16, DARK).box(0.13, 0.12, 0.1, 0.1, 0.12, 0.1, DARK).box(-0.13, 0.12, -0.08, 0.1, 0.12, 0.1, DARK),
  scoreboard: (g) => {
    for (const x of [-2, 2]) g.box(x, 0, 0, 0.24, 2.6, 0.24, STEEL);
    g.box(0, 2.5, 0, 5.6, 2.4, 0.5, 0x24314a).box(0, 4.9, 0, 5.8, 0.2, 0.6, WHITE, T);
    // One hole to nil.
    g.box(-1.3, 3, 0.27, 0.25, 1.3, 0.05, 0xffb02e, 0, ALWAYS).box(0, 3.3, 0.27, 0.2, 0.2, 0.05, 0xffb02e, 0, ALWAYS).box(0, 3.8, 0.27, 0.2, 0.2, 0.05, 0xffb02e, 0, ALWAYS);
    for (const s of [-1, 1]) g.box(1.4 + s * 0.38, 3, 0.27, 0.2, 1.3, 0.05, 0xffb02e, 0, ALWAYS).box(1.4, 3.65 + s * 0.6 - 0.06, 0.27, 0.8, 0.18, 0.05, 0xffb02e, 0, ALWAYS);
  },

  crypt: (g) => {
    g.box(0, 0, 0, 4.4, 0.5, 5.2, STONE).box(0, 0.5, -0.4, 3.6, 2.6, 3.8, WHITE, T).roofz(0, 3.1, 0, 4.2, 1.3, 5, 0x7d8791);
    for (const x of [-1.6, -0.6, 0.6, 1.6]) g.cyl(x, 0.5, 2.1, 0.2, 0.17, 2.6, 7, STONE, 0, 0, false);
    g.box(0, 0.5, 1.52, 1.1, 2, 0.08, 0x4f6a5c).box(0, 3.35, 2.53, 0.5, 0.5, 0.06, 0x7d8791).ball(0, 4.6, 2.3, 0.2, 0.24, 0.2, STONE);
  },
  grave: (g) => void g.box(0, 0, 0, 0.8, 0.8, 0.22, WHITE, T).cyl(0, 0.8, 0, 0.4, 0.28, 0.2, 7, WHITE, T).box(0, 0, 0.75, 0.8, 0.16, 1.2, 0x6f8f55).ball(0, 0.24, 0.85, 0.2, 0.14, 0.2, 0xf2b8c6).box(0, 0.42, 0.12, 0.5, 0.05, 0.02, DARK).box(0, 0.56, 0.12, 0.34, 0.05, 0.02, DARK),
  ghost: (g) => {
    g.ball(0, 0.95, 0, 0.42, 0.5, 0.36, 0xf2f6ff, 0, ALWAYS).cyl(0, 0.2, 0, 0.5, 0.4, 0.8, 8, 0xe4ecff, 0, ALWAYS, false);
    for (let k = 0; k < 5; k++) g.cyl(Math.cos(k * 1.257) * 0.32, 0, Math.sin(k * 1.257) * 0.28, 0, 0.18, 0.24, 4, 0xe4ecff, 0, ALWAYS, false);
    for (const s of [-1, 1]) g.box(s * 0.14, 0.96, 0.32, 0.11, 0.18, 0.08, DARK).box(s * 0.46, 0.7, 0.12, 0.2, 0.18, 0.2, 0xf2f6ff, 0, ALWAYS);
    g.box(0, 0.76, 0.34, 0.12, 0.12, 0.06, DARK);
  },

  hangar: (g) => {
    // A round roof out of flat pieces.
    const p = [[9.6, 0], [9.2, 3.2], [7.2, 6], [3.8, 7.9], [0, 8.4]] as const;
    for (const s of [-1, 1]) for (let k = 1; k < p.length; k++) {
      const [x0, y0] = p[k - 1]!;
      const [x1, y1] = p[k]!;
      const c = k % 2 ? WHITE : CREAM;
      const t = k % 2 ? T : 0;
      g.sheet([s * x0, y0, 7.6], [s * x1, y1, 7.6], [s * x1, y1, -7.6], c, t).sheet([s * x0, y0, 7.6], [s * x1, y1, -7.6], [s * x0, y0, -7.6], c, t);
      g.sheet([0, 0, -7.6], [s * x0, y0, -7.6], [s * x1, y1, -7.6], STEEL).sheet([0, 5.2, 7.5], [s * Math.min(x0, 9.2), Math.max(y0, 5.2), 7.5], [s * x1, Math.max(y1, 5.2), 7.5], STEEL);
    }
    // The doors stand open, and a light burns inside.
    for (const s of [-1, 1]) g.box(s * 7.7, 0, 7.4, 2.8, 5.2, 0.2, IRON);
    g.box(0, 0.02, 0, 18, 0.04, 14.6, 0x8b8f96).box(0, 5, 0, 3, 0.2, 0.5, LIGHT, 0, LAMP).box(0, 5.9, 7.62, 5, 1.2, 0.08, YELLOW);
  },
  lightplane: (g) => {
    g.box(0, 0.8, 0.5, 1.1, 1.1, 3.6, WHITE, T, 0, 0.85).box(0, 1, -2.2, 0.7, 0.7, 2.6, WHITE, T, 0, 0.8).box(0, 1.6, 0.4, 0.96, 0.72, 1.5, GLASS).box(0, 0.95, 2.5, 0.9, 0.8, 0.7, CREAM, 0, 0, 0.8);
    g.box(0, 2.3, 0.5, 9.6, 0.16, 1.5, CREAM).box(-4.1, 2.32, 0.5, 1.2, 0.17, 1.56, RED).box(4.1, 2.32, 0.5, 1.2, 0.17, 1.56, RED).box(0, 1.4, -3.2, 3.2, 0.1, 0.9, CREAM).box(0, 1.45, -3.3, 0.12, 1.35, 0.9, WHITE, T, 0, 1, 0.7);
    for (const s of [-1, 1]) g.limb(s * 0.5, 1, 0.6, s * 2.4, 2.32, 0.6, 0.06, STEEL, 0.05).roll(s * 0.85, 0.3, 0.8, 0.3, 0.18, 8, TYRE, 0, true).limb(s * 0.4, 0.9, 0.8, s * 0.85, 0.35, 0.8, 0.06, STEEL, 0.05);
    g.roll(0, 0.24, 2.3, 0.24, 0.16, 8, TYRE, 0, true).box(0, 0.35, 2.95, 0.14, 1.9, 0.06, DARK).ball(0, 1.32, 2.95, 0.18, 0.18, 0.2, RED);
  },
  controltower: (g) => {
    g.box(0, 0, 0, 5.4, 3, 5.4, CREAM, 0, WINDOWS).box(0, 3, 0, 3, 6.6, 3, WHITE, T).cyl(0, 9.6, 0, 1.9, 2.9, 0.9, 8, CREAM).cyl(0, 10.5, 0, 2.5, 2.9, 1.9, 8, 0x4f8c9c, 0, LAMP).cyl(0, 12.4, 0, 3, 2.7, 0.4, 8, CREAM);
    g.box(0, 12.8, 0, 0.12, 1.7, 0.12, STEEL).box(0.8, 12.8, 0.4, 0.2, 0.5, 0.2, DARK).box(0.8, 13.2, 0.4, 1.7, 0.3, 0.12, STEEL).box(0, 14.4, 0, 0.24, 0.24, 0.24, 0xff5a4a, 0, ALWAYS);
  },
  windsock: (g) => {
    g.cyl(0, 0, 0, 0.09, 0.06, 4.9, 5, CREAM);
    for (let k = 0; k < 4; k++) g.roll(0.25 + k * 0.42, 4.6 - k * 0.06, 0, 0.34 - k * 0.05, 0.42, 7, k % 2 ? CREAM : 0xf2703a, 0, true);
  },
};
