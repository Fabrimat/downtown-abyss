/**
 * A church that one can look into, in its pieces, and what stands in there. From outside, all pieces together look like
 * the model `church` in geometry.ts, but for the open door. They are built in the frame of the whole building, with its
 * front towards +z. Up to `LOW` the walls are part of the foot and stay when the rest goes out of the picture.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { PieceName } from '../../sim/rooms';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, LAMP, LIGHT, STONE, T, WHITE, WOOD } from './parts';

type Key = Extract<ArchKey, 'pew' | 'candlestand' | 'font' | 'lectern' | 'pipeorgan'>;

const LOW = 0.9;
/** Where the walls end, and how thick they are. */
const EAVES = 7.4;
const THICK = 0.34;
const PLASTER = 0xf3ead8;
const OAK = 0x8a5a38;
const DOOR = 0x6b4a34;
const BRASS = 0xd9a93f;
const SLATES = 0x5f6f80;
const PANE = 0x7fb6c9;
/** Coloured glass, as the light falls through it. */
const COLOURS = [0xd9574a, 0x3d7fc0, 0xe8b23c, 0x5f9e6a] as const;
const ROWS = [-7, -3.8, -0.6, 2.6] as const;

/** A wall along z at `x`, from `y0` to `y1`, white outside and plastered inside. */
function side(g: Geo, s: number, y0: number, y1: number): void {
  const h = y1 - y0;
  g.box(s * (4.2 - THICK / 4), y0, -2, THICK / 2, h, 13.4, WHITE, T).box(s * (4.2 - THICK * 0.75), y0, -2, THICK / 2, h, 13.06, PLASTER);
}

function buttresses(g: Geo, s: number, y0: number, y1: number): void {
  for (const z of ROWS) g.box(s * 4.5, y0, z + 1.6, 0.7, y1 - y0, 0.6, STONE);
}

/** A window with a round top, on the inner side of a wall that looks along `turn`: 0 for x, 1 for z. */
function glass(g: Geo, x: number, y: number, z: number, wide: number, high: number, turn: 0 | 1, first: number): void {
  const put = (a: number, b: number, w: number, h: number, hex: number): void => {
    if (turn) g.box(x + a, y + b, z, w, h, 0.05, hex, 0, LAMP);
    else g.box(x, y + b, z + a, 0.05, h, w, hex, 0, LAMP);
  };
  const rows = 4;
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) put((s * wide) / 4, (i * high) / rows, wide / 2 - 0.06, high / rows - 0.06, COLOURS[(first + i + (s > 0 ? 2 : 0)) % COLOURS.length]!);
}

/** The four walls of the hall below the tower. The one towards the nave has an arch, and the one in front the door. */
function hall(g: Geo, y0: number, y1: number, arch: number, door: number): void {
  const h = y1 - y0;
  for (const s of [-1, 1]) {
    g.box(s * 2.43, y0, 6.2, THICK, h, 5, WHITE, T);
    // Beside the arch, beside the door, and the ends of the nave next to the tower.
    g.box(s * 1.93, y0, 3.87, 0.66, Math.min(h, arch - y0), THICK, PLASTER).box(s * 1.6, y0, 8.53, 1.32, Math.min(h, door - y0), THICK, WHITE, T);
    g.box(s * 3.4, y0, 4.53, 1.6, Math.min(h, EAVES - y0), THICK, WHITE, T);
  }
}

export const CHURCH_PIECES: Record<PieceName, (g: Geo) => void> = {
  foot: (g) => {
    for (const s of [-1, 1]) {
      side(g, s, 0, LOW);
      buttresses(g, s, 0, LOW);
      g.box(s * 4.3, 0, -2, 0.2, 0.8, 13.8, STONE);
    }
    g.box(0, 0, -8.53, 8.06, LOW, THICK, WHITE, T).box(0, 0, -8.8, 8.8, 0.8, 0.2, STONE);
    hall(g, 0, LOW, LOW, LOW);
    // Two steps, and the table.
    g.box(0, 0, -6.9, 4.6, 0.16, 2.6, STONE).box(0, 0.16, -7.2, 3.2, 0.16, 1.8, STONE);
    g.box(0, 0.32, -7.3, 1.7, 0.8, 0.75, STONE).box(0, 1.12, -7.3, 2.1, 0.1, 0.95, CREAM).box(0, 0.62, -6.81, 0.9, 0.5, 0.03, CREAM);
    // The door stands open.
    for (const s of [-1, 1]) g.box(s * 1.02, 0.05, 9.12, 0.1, 3.3, 0.92, DOOR);
  },
  left: (g) => wall(g, -1),
  right: (g) => wall(g, 1),
  back: (g) => {
    g.box(0, LOW, -8.6, 8.06, EAVES - LOW, THICK / 2, WHITE, T).box(0, LOW, -8.44, 8.06, EAVES - LOW, THICK / 2, PLASTER);
    glass(g, 0, 2.6, -8.33, 1.7, 3.6, 1, 0);
    for (const s of [-1, 1]) glass(g, s * 2.5, 2.6, -8.33, 1, 2.8, 1, 1);
    g.box(0, 6.5, -8.33, 0.14, 0.75, 0.08, OAK).box(0, 6.88, -8.33, 0.5, 0.14, 0.08, OAK);
  },
  tower: (g) => {
    hall(g, LOW, 12.6, 4.2, 3.4);
    g.box(0, 4.2, 3.87, 4.52, 8.4, THICK, PLASTER).box(0, 3.4, 8.53, 4.52, 9.2, THICK, WHITE, T);
    // Above the nave the tower is white on that side as well.
    g.box(0, EAVES, 3.68, 5.2, 5.2, 0.04, WHITE, T);
    g.box(0, 12.6, 6.2, 5.2, 0.4, 5, WHITE, T).box(0, 13, 6.2, 5.6, 0.5, 5.4, STONE).cyl(0, 13.5, 6.2, 3.3, 0, 6.2, 4, 0x4f8f80);
    g.box(0, 9.6, 8.74, 1.7, 1.7, 0.08, 0xfdf6e3, 0, LAMP);
  },
  roof: (g) => void g.box(0, EAVES, -2, 9.0, 4.0, 13.9, SLATES, 0, 0, 0.04, 1),
};

function wall(g: Geo, s: number): void {
  side(g, s, LOW, EAVES);
  buttresses(g, s, LOW, 5.6);
  ROWS.forEach((z, k) => {
    g.box(s * 4.22, 2.4, z, 0.08, 3.4, 1.0, PANE, 0, LAMP);
    glass(g, s * (4.2 - THICK - 0.02), 2.4, z, 1, 3.4, 0, k);
  });
}

function candle(g: Geo, x: number, y: number, z: number, h: number): void {
  g.cyl(x, y, z, 0.05, 0.05, h, 6, CREAM).ball(x, y + h + 0.07, z, 0.04, 0.09, 0.04, LIGHT, 0, ALWAYS);
}

export const INTERIOR: Record<Key, (g: Geo) => void> = {
  // One sits on it with the face to the table at the far end, towards -z.
  pew: (g) => {
    g.box(0, 0.38, -0.04, 2.6, 0.07, 0.42, WOOD).box(0, 0.45, 0.2, 2.6, 0.5, 0.07, WOOD).box(0, 0.95, 0.2, 2.6, 0.06, 0.12, OAK);
    for (const x of [-1.32, 1.32]) g.box(x, 0, 0, 0.09, 0.8, 0.56, OAK).box(x, 0.8, 0.12, 0.09, 0.24, 0.3, OAK);
  },
  candlestand: (g) => {
    g.cyl(0, 0, 0, 0.24, 0.16, 0.09, 8, BRASS).cyl(0, 0.09, 0, 0.045, 0.045, 1.05, 6, BRASS).ball(0, 0.62, 0, 0.09, 0.09, 0.09, BRASS).cyl(0, 1.14, 0, 0.1, 0.15, 0.06, 8, BRASS);
    candle(g, 0, 1.2, 0, 0.42);
  },
  font: (g) => {
    g.cyl(0, 0, 0, 0.46, 0.4, 0.14, 8, STONE).cyl(0, 0.14, 0, 0.2, 0.2, 0.5, 8, STONE).cyl(0, 0.64, 0, 0.26, 0.52, 0.34, 8, STONE).cyl(0, 0.98, 0, 0.42, 0.42, 0.02, 8, 0x8fc6d8);
  },
  lectern: (g) => {
    g.cyl(0, 0, 0, 0.26, 0.2, 0.1, 8, OAK).box(0, 0.1, 0, 0.12, 0.95, 0.12, OAK).box(0, 1.05, 0, 0.62, 0.07, 0.46, WOOD);
    for (const s of [-1, 1]) g.box(s * 0.14, 1.12, 0, 0.26, 0.05, 0.36, CREAM);
  },
  // Keys and a bench in front, and the pipes above, the longest in the middle.
  pipeorgan: (g) => {
    g.box(0, 0, -0.2, 2.2, 1.5, 0.7, OAK).box(0, 0.8, 0.24, 1.2, 0.08, 0.3, CREAM).box(0, 0.36, 0.5, 1, 0.08, 0.26, WOOD);
    for (const s of [-1, 1]) g.box(s * 0.42, 0, 0.5, 0.08, 0.36, 0.22, OAK).box(s * 1.05, 1.5, -0.2, 0.1, 2.1, 0.6, OAK);
    for (let k = -4; k <= 4; k++) g.cyl(k * 0.22, 1.5, -0.12, 0.085, 0.085, 2.7 - Math.abs(k) * 0.24, 6, k % 2 ? 0xe3e6ea : 0xcfd5dc);
  },
};
