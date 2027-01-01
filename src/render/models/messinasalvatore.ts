/**
 * The co-cathedral of the Santissimo Salvatore in Messina: a tall salmon front of two floors with grey stone columns in
 * pairs, curved sides that sweep up to the narrower upper floor and a triangular top, then a long tiled nave between
 * flat aisles, the arms of the crossing and an eight sided grey dome. It comes in four pieces. Places and sizes are those
 * of the map, the aerial photo and the height model, the looks those of one free photo of the front.
 * All look along z, the front of the church.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arches, disc, flat, on, type Wall } from './messinaunita';

type Key = Extract<ArchKey, 'salvatorefront' | 'salvatorenave' | 'salvatoredome' | 'salvatoreback'>;

const PLASTER = 0xd8b196;
const TRIM = 0xe8ceb4;
const SHADE = 0xb28f78;
const COLUMN = 0x8f8b87;
const STONE = 0xbdb8b0;
const TILE = 0xc98559;
const FLAT = 0xc9c5bc;
const DOME = 0xb7bcc2;
const RIB = 0xd9dde0;
const PANE = 0x44526a;
const DOOR = 0x4e3325;
const DEEP = 0x6a5648;
const IRON = 0x34383f;

/** A cornice round a box, with its dark shadow under it. */
function cornice(g: Geo, x: number, y: number, z: number, w: number, d: number): void {
  g.box(x, y - 0.3, z, w + 0.2, 0.3, d + 0.2, SHADE).box(x, y, z, w + 0.6, 0.45, d + 0.6, TRIM);
}

/** A grey column on its pale foot, with a capital. */
function column(g: Geo, x: number, y: number, z: number, high: number, r: number): void {
  g.box(x, y, z, r * 2.6, 0.6, r * 2.6, STONE);
  g.cyl(x, y + 0.6, z, r, r * 0.85, high - 1.5, 7, COLUMN, 0, 0, false);
  g.cyl(x, y + high - 0.9, z, r * 0.9, r * 1.35, 0.6, 7, STONE, 0, 0, false);
  g.box(x, y + high - 0.3, z, r * 2.8, 0.3, r * 2.8, STONE);
}

/** A door in a frame under its gable: a triangle for the middle one, a bow for the others. */
function door(g: Geo, w: Wall, u: number, wide: number, high: number, pointed: boolean): void {
  on(g, w, u, 0, wide + 1.1, high + 0.5, 0.22, TRIM);
  on(g, w, u, 0, wide, high, 0.3, DOOR);
  on(g, w, u, 0, 0.1, high - 0.1, 0.34, DEEP);
  on(g, w, u, high + 0.9, wide + 1.8, 0.3, 0.55, TRIM);
  if (pointed) flat(g, w, u, high + 1.2, 0.4, [[-(wide / 2 + 0.9), 0], [wide / 2 + 0.9, 0], [0, 1.3]], TRIM);
  else disc(g, w, u, high + 1.2, wide / 2 + 0.8, 1, 0.4, TRIM, 0, 1);
  for (const s of [-1, 1]) on(g, w, u + s * (wide / 2 + 0.75), high - 0.5, 0.3, 1.4, 0.4, TRIM);
}

/** The front, 25 wide and 7 deep, its face 2.4 out. */
function front(g: Geo): void {
  const face = 2.4;
  const w: Wall = [[-12.3, face], [12.3, face]];
  const mid = 12.3;
  // The lower floor, a little forward in the middle.
  g.box(0, 0, -0.4, 24.6, 13, 5.6, PLASTER);
  g.box(0, 0, 0, 14.4, 13, 4.8, PLASTER);
  g.box(0, 0, face - 0.1, 24.4, 1, 0.5, STONE);
  // Two pairs of tall grey columns.
  for (const x of [-6, -4.1, 4.1, 6]) column(g, x, 0.4, face + 0.5, 12.2, 0.55);
  door(g, w, mid, 3, 6, true);
  for (const s of [-1, 1]) {
    door(g, w, mid + s * 9.6, 2.2, 4.8, false);
    // The framed panels above the side doors.
    on(g, w, mid + s * 9.6, 7.9, 3.2, 4, 0.18, TRIM);
    on(g, w, mid + s * 9.6, 8.4, 2.3, 3, 0.24, PLASTER);
    disc(g, w, mid + s * 9.6, 8.2, 0.55, 0.55, 0.3, SHADE);
    disc(g, w, mid + s * 9.6, 11.9, 0.45, 0.45, 0.3, SHADE);
    on(g, w, mid + s * 11.95, 0, 0.6, 13, 0.25, TRIM);
  }
  // The band with the long inscription, and the heavy cornice.
  g.box(0, 13, -0.4, 24.7, 2.4, 5.8, TRIM);
  g.box(0, 13, 0, 14.6, 2.4, 5.4, TRIM);
  for (let k = -20; k <= 20; k++) if (Math.abs(k) !== 13) g.box(k * 0.55, 13.8, face + (Math.abs(k) < 13 ? 0.33 : 0.13), 0.3, 0.6, 0.04, DEEP);
  cornice(g, 0, 15.4, -0.4, 24.6, 5.8);
  cornice(g, 0, 15.4, 0.1, 14.4, 5.4);
  // The narrower upper floor.
  const up = 15.85;
  g.box(0, up, -0.6, 13.2, 6.6, 5, PLASTER);
  const high: Wall = [[-6.6, 1.9], [6.6, 1.9]];
  for (const x of [-5.6, -3.9, 3.9, 5.6]) column(g, x, up, 2.35, 6.4, 0.45);
  // The arched window with its little balustrade and bowed gable.
  arches(g, high, 6.6, up + 1.3, 3.2, 3.9, TRIM, 0.06);
  arches(g, high, 6.6, up + 1.5, 2.3, 3.3, PANE, 0.1);
  disc(g, high, 6.6, up + 5.5, 2.1, 0.8, 0.16, TRIM, 0, 1);
  on(g, high, 6.6, up + 5.2, 4.2, 0.3, 0.4, TRIM);
  on(g, high, 6.6, up, 4.4, 0.25, 0.8, TRIM);
  for (let k = -3; k <= 3; k++) on(g, high, 6.6 + k * 0.55, up + 0.25, 0.22, 1, 0.65, STONE);
  on(g, high, 6.6, up + 1.25, 4.4, 0.25, 0.8, TRIM);
  // The two curved sides that sweep up to it, in slices.
  const sweep = (t: number): number => 0.5 + 4.6 * t * t;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const [a, b] = [k / 6, (k + 1) / 6];
      const [x0, x1] = [12.1 - a * 5.5, 12.1 - b * 5.5];
      const h = (sweep(a) + sweep(b)) / 2;
      g.box((s * (x0 + x1)) / 2, up, 0.9, x0 - x1 + 0.02, h, 1.2, PLASTER);
      g.limb(s * x0, up + sweep(a), 0.9, s * x1, up + sweep(b), 0.9, 0.35, TRIM, 0.35);
    }
    g.box(s * 11.9, up, 0.9, 0.9, 0.9, 1.5, TRIM);
  }
  // The top: its band, the cornice and the triangle with the carving.
  g.box(0, 22.45, -0.6, 13.4, 1.1, 5.2, TRIM);
  cornice(g, 0, 23.55, -0.6, 13.4, 5.2);
  g.tri3([-6.9, 24, 2], [6.9, 24, 2], [0, 27.2, 2], PLASTER, 0);
  g.tri3([6.9, 24, -2.6], [-6.9, 24, -2.6], [0, 27.2, -2.6], PLASTER, 0);
  for (const s of [-1, 1]) g.limb(s * 7.1, 24.1, 2.1, 0, 27.4, 2.1, 0.4, TRIM, 0.4);
  g.roofz(0, 24, -0.35, 13.2, 3, 4.4, TILE);
  const top: Wall = [[-6.9, 2], [6.9, 2]];
  disc(g, top, 6.9, 25.9, 0.6, 0.6, 0.12, STONE);
  flat(g, top, 6.9, 24.3, 0.08, [[-3.2, 0], [3.2, 0], [1.1, 1.3], [-1.1, 1.3]], TRIM);
}

/** A window with a round head in a pale frame. */
function tall(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  arches(g, w, u, y - 0.2, wide + 0.6, high + 0.5, TRIM, 0.06);
  arches(g, w, u, y, wide, high, PANE, 0.1);
}

/** The flat aisles on both sides, with a low wall and windows. */
function aisles(g: Geo, long: number): void {
  for (const s of [-1, 1]) {
    g.box(s * 8.65, 0, 0, 7.3, 11, long, PLASTER);
    g.box(s * 8.55, 11, 0, 7.1, 0.12, long - 0.5, FLAT);
    g.box(s * 12.15, 11, 0, 0.3, 0.9, long, TRIM);
    const e = s * 12.3;
    const w: Wall = s < 0 ? [[e, -long / 2], [e, long / 2]] : [[e, long / 2], [e, -long / 2]];
    const n = Math.max(1, Math.round(long / 5));
    for (let k = 0; k < n; k++) tall(g, w, (long * (k + 0.5)) / n, 4, 1.5, 4.4);
  }
}

/** The high wall of the nave with its windows, under the tiles. */
function vessel(g: Geo, long: number): void {
  g.box(0, 0, 0, 10, 16.4, long, PLASTER);
  g.box(0, 16.4, 0, 10.5, 0.35, long, TRIM);
  g.roofz(0, 16.75, 0, 10.5, 2.4, long, TILE);
  const n = Math.max(1, Math.round(long / 4.5));
  for (const s of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const z = -long / 2 + (long * (k + 0.5)) / n;
      g.box(s * 5.03, 12.6, z, 0.1, 2.8, 1.8, TRIM).box(s * 5.09, 12.8, z, 0.1, 2.4, 1.3, PANE);
    }
  }
}

/** The nave, 14.4 long. */
function nave(g: Geo): void {
  vessel(g, 14.4);
  aisles(g, 14.4);
}

/** The crossing with its two arms, the eight sided drum and the grey dome. */
function dome(g: Geo): void {
  g.box(0, 0, 0, 10.4, 17, 10.4, PLASTER);
  for (const s of [-1, 1]) {
    // The arms reach over the aisles.
    g.box(s * 8.1, 0, 0, 6.2, 16.4, 9.2, PLASTER);
    g.box(s * 8.15, 16.4, 0, 6.3, 0.35, 9.6, TRIM);
    g.roof(s * 8.1, 16.75, 0, 6.4, 2.2, 9.6, TILE, 0, PLASTER);
    const e = s * 11.2;
    const end: Wall = s < 0 ? [[e, -4.6], [e, 4.6]] : [[e, 4.6], [e, -4.6]];
    tall(g, end, 4.6, 7.5, 2.4, 5.6);
    g.box(s * 11.75, 0, 0, 1.1, 11, 10.4, PLASTER).box(s * 11.75, 11, 0, 1.1, 0.12, 10, FLAT);
  }
  const [r, turn] = [4.95, Math.PI / 8];
  g.cyl(0, 17, 0, r, r, 3.6, 8, PLASTER, 0, 0, false);
  g.cyl(0, 20.6, 0, r + 0.35, r + 0.35, 0.4, 8, TRIM);
  const apothem = r * Math.cos(turn) + 0.01;
  for (let k = 0; k < 8; k++) {
    const a = turn + (k * Math.PI) / 4;
    const [nx, nz] = [Math.cos(a), Math.sin(a)];
    const [px, pz] = [nx * apothem, nz * apothem];
    tall(g, [[px + nz * 1.2, pz - nx * 1.2], [px - nz * 1.2, pz + nx * 1.2]], 1.2, 17.9, 1.2, 2);
  }
  const [h, base] = [4.4, r - 0.15];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [(k / 4) * 1.4, ((k + 1) / 4) * 1.4];
    const [r0, r1] = [Math.cos(a) * base, Math.cos(b) * base];
    const [y0, y1] = [21 + (Math.sin(a) / Math.sin(1.4)) * h, 21 + (Math.sin(b) / Math.sin(1.4)) * h];
    g.cyl(0, y0, 0, r0, r1, y1 - y0, 8, DOME, 0, 0, k === 3);
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4;
      g.limb(Math.cos(t) * r0, y0, Math.sin(t) * r0, Math.cos(t) * r1, y1, Math.sin(t) * r1, 0.15, RIB, 0.15);
    }
  }
  g.cyl(0, 25.4, 0, 0.7, 0.5, 0.7, 8, RIB).ball(0, 26.4, 0, 0.35, 0.4, 0.35, DOME);
  g.box(0, 26.7, 0, 0.15, 1.2, 0.15, IRON).box(0, 27.4, 0, 0.7, 0.15, 0.15, IRON);
}

/** Behind the crossing: the choir under tiles, flat rooms beside it. */
function back(g: Geo): void {
  g.box(0, 0, 1.1, 10, 16.4, 9.6, PLASTER);
  g.box(0, 16.4, 1.1, 10.5, 0.35, 9.6, TRIM);
  g.roofz(0, 16.75, 1.1, 10.5, 2.4, 9.6, TILE);
  for (const s of [-1, 1]) {
    g.box(s * 8.65, 0, 0, 7.3, 10, 11.8, PLASTER).box(s * 8.65, 10, 0, 7.1, 0.12, 11.4, FLAT);
  }
  g.box(0, 0, -4.8, 10, 11, 2.2, PLASTER).box(0, 11, -4.8, 9.8, 0.12, 2, FLAT);
  tall(g, [[5, -5.9], [-5, -5.9]], 5, 4, 2, 4.6);
}

export const MESSINASALVATORE: Record<Key, (g: Geo) => void> = {
  salvatorefront: front,
  salvatorenave: nave,
  salvatoredome: dome,
  salvatoreback: back,
};
