/**
 * Santa Caterina di Valverde in Messina: a grey stone front to the south-east with a huge arch under a triangular
 * pediment, a long nave and crossing under tiles, an eight sided tiled dome with pale ribs and a white lantern, lower
 * flat aisles and a stocky bell tower beside the front. It comes in five pieces. Places and sizes are those of the map,
 * the aerial photo and the height model, the looks those of one free photo of the front; the tower is the least sure.
 * All look along z, the front of the church.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arches, disc, flat, on, type Wall } from './messinaunita';

type Key = Extract<ArchKey, 'caterinafront' | 'caterinanave' | 'caterinadome' | 'caterinaback' | 'caterinatower'>;

const STONE = 0xbab6ad;
const TRIM = 0xd9d5ca;
const SHADE = 0x969188;
const WALL = 0xd3c9b4;
const DEEP = 0x5c564e;
const TILE = 0xc98559;
const RIB = 0xf0ece2;
const FLAT = 0xc9c5bc;
const PANE = 0x44526a;
const DOOR = 0x5c3b28;
const IRON = 0x34383f;

/** A cornice round a box, with its dark shadow under it. */
function cornice(g: Geo, x: number, y: number, z: number, w: number, d: number): void {
  g.box(x, y - 0.3, z, w + 0.24, 0.3, d + 0.24, SHADE).box(x, y, z, w + 0.7, 0.45, d + 0.7, TRIM);
}

/** A window with a round head in a pale frame. */
function tall(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  arches(g, w, u, y - 0.2, wide + 0.6, high + 0.55, TRIM, 0.07);
  arches(g, w, u, y, wide, high, PANE, 0.11);
  on(g, w, u, y - 0.4, wide + 0.9, 0.25, 0.3, TRIM);
}

/** An urn with a flame. */
function urn(g: Geo, x: number, y: number, z: number): void {
  g.box(x, y, z, 0.8, 0.5, 0.8, TRIM).cyl(x, y + 0.5, z, 0.25, 0.5, 0.7, 6, TRIM).ball(x, y + 1.55, z, 0.22, 0.45, 0.22, SHADE);
}

/** The front, 18 wide and 5 deep. */
function front(g: Geo): void {
  const face = 2.5;
  const w: Wall = [[-6.6, face], [6.6, face]];
  const mid = 6.6;
  g.box(0, 0, 0, 13.2, 15.4, 5, STONE);
  // The huge arch: its frame, the shaded half dome with its squares, and the hollow below.
  arches(g, w, mid, 0.8, 9, 13.6, TRIM, 0.04, 0.34);
  arches(g, w, mid, 0.8, 7.8, 12.9, SHADE, 0.08, 0.34);
  arches(g, w, mid, 0.8, 7.6, 9, DEEP, 0.12, 0.05);
  for (const [du, y] of [[-2.4, 10.5], [-0.8, 11.1], [0.8, 11.1], [2.4, 10.5], [-1.4, 12.3], [0, 12.6], [1.4, 12.3]] as const) on(g, w, mid + du, y, 0.75, 0.75, 0.2, STONE);
  disc(g, w, mid, 9.9, 1.9, 1.5, 0.18, PANE, 0, 1);
  on(g, w, mid, 9.4, 7.9, 0.5, 0.65, TRIM);
  // The two columns and the door under its little pediment.
  for (const x of [-3.2, -2.1, 2.1, 3.2]) {
    g.box(x, 0.8, face + 0.5, 0.85, 0.5, 0.85, SHADE).cyl(x, 1.3, face + 0.5, 0.32, 0.27, 7.5, 7, TRIM, 0, 0, false).box(x, 8.8, face + 0.5, 0.9, 0.6, 0.9, TRIM);
  }
  on(g, w, mid, 0, 3.1, 6.4, 0.24, TRIM);
  on(g, w, mid, 0.8, 2.3, 5, 0.3, DOOR);
  on(g, w, mid, 0.8, 0.1, 4.9, 0.34, SHADE);
  on(g, w, mid, 6.5, 3.5, 0.3, 0.6, TRIM);
  flat(g, w, mid, 6.8, 0.5, [[-1.75, 0], [1.75, 0], [0, 1]], TRIM);
  // The paired pilasters at the two ends.
  for (const x of [-6, -4.7, 4.7, 6]) {
    g.box(x, 0, face + 0.15, 1.1, 2.2, 0.55, SHADE).box(x, 2.2, face + 0.1, 0.85, 12.2, 0.4, TRIM).box(x, 14.4, face + 0.15, 1.15, 1, 0.55, TRIM);
  }
  // The five steps.
  for (let k = 0; k < 5; k++) on(g, w, mid, 0, 10.4 - k * 0.45, 0.16 * (k + 1), 1.9 - k * 0.32, SHADE);
  // The band with the inscription, the cornice, and the pediment with the coat of arms.
  g.box(0, 15.4, 0, 13.4, 1.5, 5.2, STONE);
  for (let k = -9; k <= 9; k++) g.box(k * 0.56, 15.9, face + 0.13, 0.28, 0.45, 0.04, DEEP);
  cornice(g, 0, 16.9, 0, 13.4, 5.2);
  g.tri3([-6.8, 17.35, face + 0.1], [6.8, 17.35, face + 0.1], [0, 20.8, face + 0.1], STONE, 0);
  g.tri3([6.8, 17.35, face - 0.7], [-6.8, 17.35, face - 0.7], [0, 20.8, face - 0.7], STONE, 0);
  for (const s of [-1, 1]) g.limb(s * 7, 17.5, face - 0.25, 0, 21, face - 0.25, 0.42, TRIM, 0.42);
  g.roofz(0, 17.35, -0.65, 12.8, 2.9, 3.6, TILE);
  disc(g, w, mid, 18.8, 0.85, 1.05, 0.12, TRIM);
  disc(g, w, mid, 18.8, 0.5, 0.65, 0.16, SHADE);
  for (const s of [-1, 1]) urn(g, s * 6.6, 17.35, face - 0.25);
  g.box(0, 20.9, face - 0.25, 0.7, 0.5, 0.7, TRIM).box(0, 21.4, face - 0.25, 0.18, 1.6, 0.18, IRON).box(0, 22.3, face - 0.25, 0.9, 0.18, 0.18, IRON);
  // The lower sides with their balustrades.
  for (const s of [-1, 1]) {
    g.box(s * 7.8, 0, -0.35, 2.4, 11, 4.3, STONE);
    g.box(s * 7.8, 11, -0.35, 2.6, 0.35, 4.5, TRIM);
    for (const du of [-0.9, -0.3, 0.3, 0.9]) g.box(s * 7.8 + du, 11.35, 1.6, 0.25, 0.9, 0.25, TRIM);
    g.box(s * 7.8, 12.25, 1.6, 2.4, 0.22, 0.4, TRIM);
    tall(g, [[s * 7.8 - 1.2, 1.8], [s * 7.8 + 1.2, 1.8]], 1.2, 4, 1.1, 4.6);
  }
}

/** A flat aisle roof behind a low wall, with tall windows in its outer side. */
function aisle(g: Geo, x: number, wide: number, long: number, high: number): void {
  const s = Math.sign(x);
  g.box(x, 0, 0, wide, high, long, WALL);
  g.box(x, high, 0, wide + 0.4, 0.35, long - 0.1, TRIM);
  g.box(x, high + 0.35, 0, wide - 0.4, 0.12, long - 0.7, FLAT);
  g.box(x + s * (wide / 2 - 0.15), high + 0.35, 0, 0.3, 0.7, long - 0.3, WALL);
  const e = x + s * (wide / 2);
  const w: Wall = s < 0 ? [[e, -long / 2], [e, long / 2]] : [[e, long / 2], [e, -long / 2]];
  const n = Math.round(long / 5.5);
  for (let k = 0; k < n; k++) tall(g, w, (long * (k + 0.5)) / n, 3, 1.7, 5);
  for (let k = 1; k < n; k++) on(g, w, (long * k) / n, 0, 0.8, high, 0.35, TRIM);
}

/** The nave: 17 long, tiles on top, an aisle on each side. */
function nave(g: Geo): void {
  g.box(0, 0, 0, 13, 16.6, 17, WALL);
  g.box(0, 16.6, 0, 13.6, 0.35, 17, TRIM);
  g.roofz(0, 16.95, 0, 13.6, 3, 17, TILE);
  aisle(g, -8.4, 3.8, 16.8, 10);
  aisle(g, 9, 5, 16.8, 11);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z = -5.5 + k * 5.5;
      g.box(s * 6.54, 12.6, z, 0.1, 2.9, 2, TRIM).box(s * 6.6, 12.8, z, 0.1, 2.5, 1.5, PANE);
    }
  }
}

/** The crossing: arms to both sides under tiles, the eight sided drum, the dome and the lantern. */
function dome(g: Geo): void {
  g.box(0, 0, 0, 13, 17, 16, WALL);
  g.box(0, 17, 0, 13.6, 0.35, 16, TRIM);
  g.roofz(0, 17.35, 0, 13.6, 2.6, 16, TILE);
  for (const s of [-1, 1]) {
    g.box(s * 8.3, 0, 0, 3.8, 15.4, 12, WALL);
    g.box(s * 8.4, 15.4, 0, 3.8, 0.35, 12.4, TRIM);
    g.roof(s * 8.2, 15.75, 0, 4.2, 2.4, 12.4, TILE, 0, WALL);
    const end: Wall = s < 0 ? [[-10.2, -6], [-10.2, 6]] : [[10.2, 6], [10.2, -6]];
    disc(g, end, 6, 11.8, 2, 2, 0.07, TRIM);
    disc(g, end, 6, 11.8, 1.5, 1.5, 0.11, PANE);
    for (const u of [0.6, 11.4]) on(g, end, u, 0, 0.9, 15.4, 0.35, TRIM);
  }
  // The drum with a window in each of its eight sides.
  const [r, turn] = [6.8, Math.PI / 8];
  g.cyl(0, 18.4, 0, r, r, 4.8, 8, WALL, 0, 0, false);
  g.cyl(0, 23.2, 0, r + 0.5, r + 0.5, 0.5, 8, RIB);
  for (let k = 0; k < 8; k++) {
    const a = turn + (k * Math.PI) / 4;
    const apothem = r * Math.cos(Math.PI / 8) + 0.01;
    const [nx, nz] = [Math.cos(a), Math.sin(a)];
    const [px, pz] = [nx * apothem, nz * apothem];
    const w: Wall = [[px - nz * -1.2, pz - nx * 1.2], [px + nz * -1.2, pz + nx * 1.2]];
    tall(g, w, 1.2, 19.9, 1.4, 2.6);
  }
  // The dome of tiles and the pale ribs on its eight corners.
  const [h, base] = [4.8, r - 0.1];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [(k / 4) * 1.25, ((k + 1) / 4) * 1.25];
    const [r0, r1] = [Math.cos(a) * base, Math.cos(b) * base];
    const [y0, y1] = [23.7 + (Math.sin(a) / Math.sin(1.25)) * h, 23.7 + (Math.sin(b) / Math.sin(1.25)) * h];
    g.cyl(0, y0, 0, r0, r1, y1 - y0, 8, TILE, 0, 0, k === 3);
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4;
      g.limb(Math.cos(t) * r0, y0, Math.sin(t) * r0, Math.cos(t) * r1, y1, Math.sin(t) * r1, 0.2, RIB, 0.2);
    }
  }
  // The white lantern and its cross.
  g.cyl(0, 28.5, 0, 2, 2, 0.4, 8, RIB).cyl(0, 28.9, 0, 1.4, 1.4, 2, 8, RIB, 0, 0, false);
  for (let k = 0; k < 8; k++) {
    const t = turn + (k * Math.PI) / 4;
    g.box(Math.cos(t) * 1.32, 29.2, Math.sin(t) * 1.32, 0.4, 1.3, 0.4, DEEP);
  }
  g.cyl(0, 30.9, 0, 1.7, 1.7, 0.25, 8, RIB).cyl(0, 31.15, 0, 1.4, 0.15, 1.3, 8, RIB);
  g.box(0, 32.4, 0, 0.18, 1.6, 0.18, IRON).box(0, 33.3, 0, 0.9, 0.18, 0.18, IRON);
}

/** The end of the church behind the crossing: lower, under tiles. */
function back(g: Geo): void {
  g.box(0, 0, 0, 13, 15, 5, WALL);
  g.box(0, 15, 0, 13.4, 0.35, 5.2, TRIM);
  g.roofz(0, 15.35, 0, 13.4, 2.4, 5.2, TILE);
  aisle(g, -8.4, 3.8, 5, 10);
  aisle(g, 9, 5, 5, 11);
  tall(g, [[4, -2.5], [-4, -2.5]], 4, 7, 2.2, 5);
}

/** The bell tower: stocky, with open arches above and a low cap. */
function tower(g: Geo): void {
  g.box(0, 0, 0, 6.4, 16.4, 6.4, STONE);
  cornice(g, 0, 16.4, 0, 6.4, 6.4);
  g.box(0, 16.85, 0, 5.6, 5.4, 5.6, STONE);
  const faces: Wall[] = [[[-2.8, 2.8], [2.8, 2.8]], [[2.8, 2.8], [2.8, -2.8]], [[2.8, -2.8], [-2.8, -2.8]], [[-2.8, -2.8], [-2.8, 2.8]]];
  for (const w of faces) {
    arches(g, w, 2.8, 17.5, 2.9, 4.1, TRIM, 0.05);
    arches(g, w, 2.8, 17.7, 2.2, 3.5, DEEP, 0.09);
    for (const u of [0.4, 5.2]) on(g, w, u, 16.85, 0.7, 5.05, 0.25, TRIM);
    disc(g, w, 2.8, 12.6, 0.9, 0.9, 0.05, TRIM);
    disc(g, w, 2.8, 12.6, 0.6, 0.6, 0.09, PANE);
  }
  cornice(g, 0, 22.25, 0, 5.8, 5.8);
  for (const x of [-2.8, 2.8]) for (const z of [-2.8, 2.8]) urn(g, x, 22.7, z);
  g.cyl(0, 22.7, 0, 2.3, 2.3, 0.8, 8, TRIM).cyl(0, 23.5, 0, 2.2, 1.6, 1, 8, SHADE, 0, 0, false).cyl(0, 24.5, 0, 1.6, 0.2, 1, 8, SHADE);
  g.box(0, 25.4, 0, 0.16, 1.4, 0.16, IRON).box(0, 26.2, 0, 0.8, 0.16, 0.16, IRON);
}

export const MESSINACATERINA: Record<Key, (g: Geo) => void> = {
  caterinafront: front,
  caterinanave: nave,
  caterinadome: dome,
  caterinaback: back,
  caterinatower: tower,
};
