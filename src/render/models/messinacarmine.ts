/**
 * The Carmine in Messina: a pale grey church on a centred plan, under a great silver dome with a lantern, four lower
 * half domes between its four arms, red tiles on the arms, the front towards the south, the bell tower with a pink cap
 * and the convent behind. It comes in five pieces. Places and sizes are those of the aerial photo and the height model,
 * the looks those of free photos of 2019 and 2023. All look along z, the front of the church.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arches, at, disc, flat, on, type Wall } from './messinaunita';

type Key = Extract<ArchKey, 'carminefront' | 'carminecross' | 'carmineback' | 'carminetower' | 'carmineconvent'>;

const STUCCO = 0xd3d2d4;
const TRIM = 0xf0eee8;
const SHADE = 0xa9a7a6;
const LEAD = 0xa7b2c0;
const RIB = 0xe2e6ea;
const TILE = 0xc77a52;
const FLAT = 0xc4c2bd;
const PANE = 0x3c4d66;
const DOOR = 0x6b4230;
const CAP = 0xc58a74;
const SHUTTER = 0x5d9a78;
const IRON = 0x34383f;

/** The wall of `wide` metres that faces the direction `a` in degrees, `r` metres from a middle. */
function facing(x: number, z: number, a: number, r: number, wide: number): Wall {
  const [nx, nz] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
  const [px, pz, h] = [x + nx * r, z + nz * r, wide / 2];
  return [[px - nz * h, pz + nx * h], [px + nz * h, pz - nx * h]];
}

/** A round window in a white ring under a gable that curves over it. The wall is `wide` across. */
function oculus(g: Geo, w: Wall, wide: number, y: number, r: number): void {
  const u = wide / 2;
  disc(g, w, u, y, r * 1.55, r * 1.55, 0.03, TRIM);
  disc(g, w, u, y, r * 1.25, r * 1.25, 0.06, SHADE);
  disc(g, w, u, y, r, r, 0.09, PANE);
  flat(g, w, u, y, 0.12, [[-0.07, -r], [0.07, -r], [0.07, r], [-0.07, r]], SHADE);
  // The two halves of the broken gable above, and a keystone between them.
  for (const s of [-1, 1]) flat(g, w, u, y, 0.05, [[s * r * 1.9, r * 0.8], [s * r * 1.9, r * 1.35], [s * r * 0.45, r * 2.1], [s * r * 0.3, r * 1.6]], TRIM);
  on(g, w, u, y + r * 1.25, 0.6, r * 0.9, 0.2, TRIM);
}

/** A dome of lead: rings that lean in, and pale ribs down its sides. */
export function lead(g: Geo, x: number, y: number, z: number, r: number, h: number, sides: number, rings: number): void {
  for (let k = 0; k < rings; k++) {
    const [a, b] = [(k / rings) * (Math.PI / 2), ((k + 1) / rings) * (Math.PI / 2)];
    const [r0, r1] = [Math.cos(a) * r, k + 1 < rings ? Math.cos(b) * r : r * 0.12];
    g.cyl(x, y + Math.sin(a) * h, z, r0, r1, (Math.sin(b) - Math.sin(a)) * h, sides, LEAD, 0, 0, k + 1 === rings);
    for (let i = 0; i < sides; i += 2) {
      const t = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      g.limb(x + c * r0, y + Math.sin(a) * h, z + s * r0, x + c * r1 + 0.001, y + Math.sin(b) * h, z + s * r1, 0.1, RIB, 0.1);
    }
  }
}

/** A heavy cornice round a box. */
function cornice(g: Geo, x: number, y: number, z: number, w: number, d: number): void {
  g.box(x, y - 0.35, z, w + 0.3, 0.35, d + 0.3, SHADE).box(x, y, z, w + 0.9, 0.5, d + 0.9, TRIM);
}

/** One of the half domes in the corners: a round wall with a big round window, looking out at `a` degrees. */
function apse(g: Geo, x: number, z: number, a: number): void {
  const r = 5.4;
  g.cyl(x, 0, z, r + 0.25, r + 0.25, 1, 16, SHADE).cyl(x, 1, z, r, r, 8.6, 16, STUCCO, 0, 0, false);
  g.cyl(x, 9.6, z, r + 0.45, r + 0.45, 0.6, 16, TRIM);
  lead(g, x, 10.2, z, r - 0.1, 4.4, 16, 4);
  g.cyl(x, 14.5, z, 0.75, 0.75, 0.5, 8, TRIM).ball(x, 15.25, z, 0.35, 0.4, 0.35, SHADE);
  // The flat piece of wall that carries the window and breaks up into the dome.
  const w = facing(x, z, a, r + 0.15, 5.2);
  on(g, w, 2.6, 5.6, 5.2, 4.55, 0.2, STUCCO);
  disc(g, w, 2.6, 10.2, 2.6, 1.9, 0.18, STUCCO, 0, 1);
  oculus(g, [at(w, 0, 0.2), at(w, 5.2, 0.2)], 5.2, 8.7, 1.65);
  for (const side of [-34, 34]) on(g, facing(x, z, a + side, r, 0.8), 0.4, 1, 0.7, 8.6, 0.3, TRIM);
}

/** Two white pilasters side by side with their capitals. */
function pilasters(g: Geo, w: Wall, u: number, high: number): void {
  for (const du of [-0.5, 0.5]) {
    on(g, w, u + du, 0, 0.85, 1.4, 0.75, SHADE);
    on(g, w, u + du, 1.4, 0.65, high - 1.4, 0.5, TRIM);
    on(g, w, u + du, high - 0.9, 0.95, 0.9, 0.7, TRIM);
  }
}

/** The front: the south arm with its huge arch, the door and the broken gable, and a half dome at either side. */
function front(g: Geo): void {
  g.box(0, 0, 0, 11.6, 14.4, 12.6, STUCCO);
  cornice(g, 0, 14.4, 0, 11.6, 12.6);
  g.roofz(0, 15, -0.5, 9.4, 2.4, 11.4, TILE);
  apse(g, -8.4, -2.6, -45);
  apse(g, 8.4, -2.6, 45);
  const w: Wall = [[-5.8, 6.3], [5.8, 6.3]];
  for (const u of [1.35, 10.25]) pilasters(g, w, u, 14.2);
  // The huge arch with its deep white frame, the window in it, the door below.
  arches(g, w, 5.8, 7, 7.2, 7.4, TRIM, 0.08, 0.48);
  arches(g, w, 5.8, 7.4, 5.8, 6.4, SHADE, 0.12, 0.48);
  arches(g, w, 5.8, 7.8, 3, 4.9, PANE, 0.16, 0.34);
  flat(g, w, 5.8, 7.8, 0.19, [[-0.08, 0], [0.08, 0], [0.08, 4.7], [-0.08, 4.7]], TRIM);
  on(g, w, 5.8, 6.5, 7.4, 0.6, 0.55, TRIM);
  on(g, w, 5.8, 0, 4.4, 6, 0.25, TRIM);
  on(g, w, 5.8, 0, 3, 5.3, 0.3, DOOR);
  on(g, w, 5.8, 0, 0.12, 5.3, 0.34, SHADE);
  on(g, w, 5.8, 6, 4.8, 0.4, 0.7, TRIM);
  // Steps.
  for (let k = 0; k < 3; k++) on(g, w, 5.8, 0, 7 - k * 0.7, 0.2 * (k + 1), 1.5 - k * 0.4, SHADE);
  // The attic and the gable broken in the middle, curling at its ends.
  g.box(0, 15, 5.9, 11.8, 1.3, 1, STUCCO).box(0, 16.3, 5.9, 12.2, 0.3, 1.2, TRIM);
  for (const s of [-1, 1]) {
    g.limb(s * 5.3, 16.9, 6.2, s * 1.9, 19.2, 6.2, 0.55, TRIM, 0.55);
    g.ball(s * 5.3, 17, 6.2, 0.6, 0.6, 0.45, TRIM).ball(s * 1.8, 19.2, 6.2, 0.6, 0.6, 0.45, TRIM);
    g.box(s * 5.5, 16.6, 5.9, 0.8, 1.4, 0.9, STUCCO);
  }
  // The carved piece in the gap.
  g.box(0, 16.6, 6, 2.6, 2.2, 0.7, STUCCO).box(0, 18.8, 6, 3, 0.35, 1, TRIM);
  disc(g, [[-1.3, 6.35], [1.3, 6.35]], 1.3, 17.7, 0.8, 0.95, 0.04, TRIM);
  g.box(0, 19.15, 6, 0.16, 1.4, 0.16, IRON).box(0, 20, 6, 0.8, 0.16, 0.16, IRON);
}

/** The crossing: the east and west arms, the drum with its round windows, the great dome and the lantern. */
function cross(g: Geo): void {
  g.box(0, 0, 0, 13, 16.6, 13, STUCCO);
  for (const s of [-1, 1]) {
    g.box(s * 10.2, 0, 0, 7.6, 14.4, 10, STUCCO);
    cornice(g, s * 10.1, 14.4, 0, 7.4, 10);
    g.roof(s * 9.6, 15, 0, 8.4, 2.4, 8.4, TILE, 0, STUCCO);
    const end: Wall = s < 0 ? [[-14, -5], [-14, 5]] : [[14, 5], [14, -5]];
    for (const u of [0.6, 9.4]) on(g, end, u, 0, 0.9, 14.1, 0.4, TRIM);
    arches(g, end, 5, 7, 4.4, 5.8, TRIM, 0.08, 0.45);
    arches(g, end, 5, 7.4, 3.2, 4.8, PANE, 0.12, 0.45);
    // The short gable that stands up at the end of the arm.
    g.box(s * 13.6, 15, 0, 0.8, 1.8, 7, STUCCO).box(s * 13.6, 16.8, 0, 1, 0.35, 7.4, TRIM);
    for (const z of [-3.2, 3.2]) g.ball(s * 13.6, 17.4, z, 0.5, 0.55, 0.5, TRIM);
  }
  g.cyl(0, 16.2, 0, 8.6, 8.6, 0.6, 16, TRIM).cyl(0, 16.8, 0, 7.6, 7.6, 5, 16, STUCCO, 0, 0, false);
  g.cyl(0, 21.8, 0, 8.1, 8.1, 0.5, 16, TRIM);
  // Eight round windows in frames that stand out of the drum and rise above it.
  for (let k = 0; k < 8; k++) {
    const a = k * 45;
    const w = facing(0, 0, a, 7.75, 4.2);
    on(g, w, 2.1, 16.8, 4, 4.4, 0.2, STUCCO);
    disc(g, w, 2.1, 21.2, 2, 1.9, 0.17, STUCCO, 0, 1);
    oculus(g, [at(w, 0, 0.2), at(w, 4.2, 0.2)], 4.2, 19.4, 1.15);
  }
  lead(g, 0, 22.3, 0, 7.5, 4.6, 16, 5);
  // The lantern with tall windows, its little gallery, the cap and the cross.
  g.cyl(0, 26.7, 0, 2.2, 2.2, 0.4, 8, TRIM).cyl(0, 27.1, 0, 1.6, 1.6, 2.8, 8, TRIM, 0, 0, false);
  for (let k = 0; k < 8; k++) on(g, facing(0, 0, k * 45, 1.5, 0.8), 0.4, 27.5, 0.55, 1.8, 0.12, PANE);
  g.cyl(0, 29.9, 0, 2, 2, 0.25, 8, TRIM);
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    g.box(Math.cos(t) * 1.85, 30.15, Math.sin(t) * 1.85, 0.1, 0.7, 0.1, IRON);
  }
  g.cyl(0, 30.15, 0, 1.05, 0.5, 1.1, 8, LEAD).cyl(0, 31.25, 0, 0.5, 0, 0.9, 8, TRIM);
  g.box(0, 32, 0, 0.16, 1.8, 0.16, IRON).box(0, 33, 0, 0.9, 0.16, 0.16, IRON);
}

/** The porch on the east side: two arches, a terrace above with two white statues. */
function porch(g: Geo): void {
  g.box(11.6, 0, -6.4, 4.4, 6, 7.4, STUCCO);
  g.box(11.6, 6, -6.4, 5, 0.5, 8, TRIM);
  const w: Wall = [[13.8, -2.7], [13.8, -10.1]];
  for (const u of [1.9, 5.5]) {
    arches(g, w, u, 0, 3, 5.2, TRIM, 0.05, 0.4);
    arches(g, w, u, 0, 2.4, 4.7, 0x55504c, 0.09, 0.4);
  }
  for (const z of [-4.4, -8.4]) {
    g.box(13.4, 6.5, z, 0.7, 0.5, 0.7, SHADE).cyl(13.4, 7, z, 0.45, 0.22, 1.6, 6, TRIM).ball(13.4, 8.8, z, 0.24, 0.28, 0.24, TRIM);
  }
}

/** The north arm and the two half domes behind. */
function back(g: Geo): void {
  g.box(0, 0, 0.8, 11, 14.4, 8.4, STUCCO);
  cornice(g, 0, 14.4, 0.8, 11, 8.4);
  g.roofz(0, 15, 0.8, 9, 2.2, 8, TILE);
  apse(g, -8.4, 1, -45 - 90);
  apse(g, 8.4, 1, 45 + 90);
  porch(g);
}

/** The bell tower: plain below, the bells in open arches above, a pink cap. */
function tower(g: Geo): void {
  g.box(0, 0, 0, 6, 12.6, 6, STUCCO);
  cornice(g, 0, 12.6, 0, 6, 6);
  g.box(0, 13.1, 0, 5, 0.7, 5, STUCCO);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      g.box(x * 2, 13.8, z * 2, 1.2, 6.6, 1.2, STUCCO);
      // The pots of stone at the corners.
      g.cyl(x * 2.8, 13.1, z * 2.8, 0.3, 0.3, 2.4, 6, TRIM).ball(x * 2.8, 15.9, z * 2.8, 0.45, 0.55, 0.45, TRIM);
    }
  }
  for (const a of [0, 90, 180, 270]) {
    const w = facing(0, 0, a, 2.6, 5.2);
    // The round head of the opening, the rail before it and the little window below.
    on(g, w, 2.6, 18.6, 5.2, 1.8, 0.1, STUCCO);
    disc(g, w, 2.6, 18.6, 1.65, 1.5, 0.08, TRIM, 0, 1);
    disc(g, w, 2.6, 18.6, 1.35, 1.2, 0.11, 0x2c2a2a, 0, 1);
    on(g, w, 2.6, 13.8, 3, 0.25, 0.7, TRIM);
    on(g, w, 2.6, 15, 3, 0.2, 0.7, TRIM);
    for (const du of [-1, -0.33, 0.33, 1]) on(g, w, 2.6 + du, 14.05, 0.18, 0.95, 0.65, TRIM);
    const low = facing(0, 0, a, 3, 5.2);
    on(g, low, 2.6, 7.2, 1.9, 3.2, 0.14, TRIM);
    on(g, low, 2.6, 7.5, 1.2, 2.6, 0.2, PANE);
    for (const u of [0.35, 4.85]) on(g, low, u, 0, 0.6, 12.2, 0.18, TRIM);
    flat(g, w, 2.6, 20.9, 0.1, [[-2.7, 0], [2.7, 0], [0, 1.2]], TRIM);
  }
  // The bell.
  g.cyl(0, 15.6, 0, 1.15, 0.6, 1.5, 10, 0x4a4438).box(0, 17.1, 0, 0.3, 1.5, 0.3, 0x4a4438).box(0, 18.4, 0, 3, 0.25, 0.25, IRON);
  cornice(g, 0, 20.4, 0, 5.4, 5.4);
  g.box(0, 20.9, 0, 4.6, 1.2, 4.6, STUCCO);
  for (let k = 0; k < 4; k++) {
    const [a, b] = [(k / 4) * (Math.PI / 2), ((k + 1) / 4) * (Math.PI / 2)];
    g.cyl(0, 22.1 + Math.sin(a) * 2.1, 0, Math.cos(a) * 2.2, k < 3 ? Math.cos(b) * 2.2 : 0.15, (Math.sin(b) - Math.sin(a)) * 2.1, 12, CAP, 0, 0, false);
  }
  g.box(0, 24.1, 0, 0.16, 1.7, 0.16, IRON).box(0, 25, 0, 0.8, 0.16, 0.16, IRON);
}

/** A window of the convent with its white frame and, mostly, green shutters. */
function shutters(g: Geo, w: Wall, u: number, y: number): void {
  on(g, w, u, y - 0.2, 1.9, 3.1, 0.12, TRIM);
  on(g, w, u, y, 1.3, 2.6, 0.17, SHUTTER);
  on(g, w, u, y, 0.08, 2.55, 0.2, TRIM);
  on(g, w, u, y + 2.95, 2.1, 0.25, 0.3, TRIM);
}

/** The house of the friars behind the church, two floors round a small court, and the low link to the church. */
function convent(g: Geo): void {
  g.box(-0.2, 0, -7, 21.5, 10.4, 14, STUCCO);
  g.box(-0.2, 10.4, -7, 22, 0.4, 14.5, TRIM).box(-0.2, 10.8, -7, 21.2, 0.15, 13.7, FLAT);
  g.box(1, 10.9, -7, 4.4, 0.1, 4.4, 0x3f3d3c);
  for (const [x, z, w, d] of [[-0.2, -0.2, 21.9, 0.4], [-0.2, -13.8, 21.9, 0.4], [10.5, -7, 0.4, 14], [-10.9, -7, 0.4, 14]] as const) g.box(x, 10.8, z, w, 0.8, d, STUCCO);
  const east: Wall = [[10.55, 0], [10.55, -14]];
  const north: Wall = [[10.55, -14], [-10.95, -14]];
  const west: Wall = [[-10.95, -14], [-10.95, 0]];
  for (const [w, l, n] of [[east, 14, 3], [north, 21.5, 5], [west, 14, 3]] as const) {
    on(g, w, l / 2, 5.1, l - 0.1, 0.3, 0.22, TRIM);
    for (let k = 0; k < n; k++) for (const y of [1.4, 6.2]) shutters(g, w, (l * (k + 0.5)) / n, y);
  }
  // The link: one floor with a flat roof.
  g.box(-1, 0, 7, 14, 5.6, 14, STUCCO).box(-1, 5.6, 7, 14.4, 0.35, 14.2, TRIM).box(-1, 5.95, 7, 13.4, 0.12, 13.4, FLAT);
}

export const MESSINACARMINE: Record<Key, (g: Geo) => void> = {
  carminefront: front,
  carminecross: cross,
  carmineback: back,
  carminetower: tower,
  carmineconvent: convent,
};

