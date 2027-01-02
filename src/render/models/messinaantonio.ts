/**
 * The basilica of Sant'Antonio in Messina: a front of pale cream stone to the north-east, with a gallery of five arches
 * on paired columns under a gable with dark figures, a long nave under red tiles between two lower aisles, and a half
 * round apse under a grey half dome. It comes in three pieces. Places and sizes are those of the map and the aerial
 * photo, the looks those of one free photo of the front. All look along z, the front of the church.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { lead } from './messinacarmine';
import { arches, disc, flat, on, type Wall } from './messinaunita';

type Key = Extract<ArchKey, 'antoniofront' | 'antonionave' | 'antonioapse'>;

const STONE = 0xddd2ba;
const TRIM = 0xf1ead8;
const SHADE = 0xb7ab92;
const DEEP = 0x6f6759;
const TILE = 0xc77a52;
const FLAT = 0xc9c5bc;
const PANE = 0x44526a;
const DOOR = 0x4f3d2c;
const BRONZE = 0x46544c;
const IRON = 0x34383f;

/** A cornice round a box, with its dark shadow under it. */
function cornice(g: Geo, x: number, y: number, z: number, w: number, d: number): void {
  g.box(x, y - 0.3, z, w + 0.24, 0.3, d + 0.24, SHADE).box(x, y, z, w + 0.7, 0.45, d + 0.7, TRIM);
}

/** A flat gable that stands on a wall: its face, its two raking cornices and its foot. */
function gable(g: Geo, x: number, y: number, z: number, w: number, h: number, thick: number): void {
  const a = w / 2;
  g.tri3([x - a, y, z], [x + a, y, z], [x, y + h, z], STONE, 0);
  g.box(x, y, z, w + 0.4, 0.22, thick, TRIM);
  for (const s of [-1, 1]) g.limb(x + s * (a + 0.15), y + 0.2, z, x, y + h + 0.1, z, 0.2, TRIM, 0.2);
}

/** A column with its foot and capital. */
function column(g: Geo, x: number, y: number, z: number, h: number, r: number): void {
  g.box(x, y, z, r * 2.8, 0.25, r * 2.8, SHADE);
  g.cyl(x, y + 0.25, z, r, r * 0.85, h - 0.6, 6, TRIM, 0, 0, false);
  g.box(x, y + h - 0.35, z, r * 2.9, 0.35, r * 2.9, TRIM);
}

/** A tall window with a round head in a frame of stone. */
function tall(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  arches(g, w, u, y - 0.2, wide + 0.6, high + 0.55, TRIM, 0.07);
  arches(g, w, u, y, wide, high, PANE, 0.11);
  on(g, w, u, y - 0.4, wide + 0.9, 0.25, 0.3, TRIM);
}

/** The front: the doors below, the gallery above, the gable on top. */
function front(g: Geo): void {
  const face = 2.7;
  const w: Wall = [[-7.85, face], [7.85, face]];
  const mid = 7.85;
  g.box(0, 0, 0, 15.7, 9, 5.4, STONE);
  // The band with the inscription, between two cornices.
  g.box(0, 9, 0, 15.9, 0.9, 5.6, TRIM);
  for (let k = -12; k <= 12; k++) g.box(k * 0.56, 9.28, face + 0.13, 0.28, 0.36, 0.04, SHADE);
  cornice(g, 0, 9.9, 0, 15.7, 5.4);
  // Four tall pilasters on high feet.
  for (const x of [-7.3, -3.6, 3.6, 7.3]) {
    g.box(x, 0, face + 0.1, 1.25, 1.5, 0.45, SHADE).box(x, 1.5, face + 0.08, 0.95, 6.8, 0.34, TRIM);
    g.box(x, 8.3, face + 0.12, 1.25, 0.7, 0.45, TRIM);
  }
  // The middle door between two columns, under its curved hood.
  on(g, w, mid, 0, 4.4, 7, 0.14, TRIM);
  on(g, w, mid, 0, 3, 5.6, 0.2, DOOR);
  on(g, w, mid, 0, 0.1, 5.5, 0.24, SHADE);
  for (const x of [-2.15, 2.15]) column(g, x, 0.6, face + 0.55, 6, 0.28);
  on(g, w, mid, 6.6, 5.4, 0.45, 0.9, TRIM);
  disc(g, w, mid, 7.05, 2.5, 1.55, 0.86, TRIM, 0, 1);
  disc(g, w, mid, 7.05, 1.95, 1.15, 0.9, SHADE, 0, 1);
  disc(g, w, mid, 7.6, 0.45, 0.45, 0.94, BRONZE);
  // The side door on the left and the statue in its niche on the right, each under a little gable.
  on(g, w, mid - 5.45, 0, 2, 4.4, 0.14, TRIM);
  on(g, w, mid - 5.45, 0, 1.4, 4, 0.2, DOOR);
  arches(g, w, mid + 5.45, 1.3, 2.1, 3.7, SHADE, 0.12);
  g.box(5.45, 0, face + 0.5, 1.2, 1.5, 1, SHADE).cyl(5.45, 1.5, face + 0.5, 0.55, 0.28, 2.1, 7, BRONZE).ball(5.45, 3.9, face + 0.5, 0.3, 0.34, 0.3, BRONZE);
  for (const s of [-1, 1]) {
    on(g, w, mid + s * 5.45, 5.15, 2.7, 0.3, 0.45, TRIM);
    gable(g, s * 5.45, 5.45, face + 0.28, 2.4, 0.9, 0.4);
    on(g, w, mid + s * 5.45, 7, 2.2, 1.2, 0.1, TRIM);
    on(g, w, mid + s * 5.45, 7.2, 1.7, 0.8, 0.14, SHADE);
  }
  for (let k = 0; k < 3; k++) on(g, w, mid, 0, 7.4 - k * 0.6, 0.2 * (k + 1), 1.3 - k * 0.35, SHADE);
  // The wings that slope up from the ends of the lower floor to the upper one.
  for (const s of [-1, 1]) {
    const end = s * 7.8;
    const top = s * 5.3;
    const [a, b, c] = [[end, 10.35, face - 0.2], [top, 10.35, face - 0.2], [top, 12.6, face - 0.2]] as const;
    g.tri3(a, s < 0 ? b : c, s < 0 ? c : b, STONE, 0).tri3(a, s < 0 ? c : b, s < 0 ? b : c, STONE, 0);
    g.limb(end, 10.5, face - 0.2, top, 12.7, face - 0.2, 0.22, TRIM, 0.22);
  }
  // The upper floor: a deep dark gallery behind five arches on paired columns.
  g.box(0, 10.35, -0.45, 10.4, 5.25, 4.5, STONE);
  on(g, [[-4.6, 1.8], [4.6, 1.8]], 4.6, 10.7, 9.2, 4.7, 0.1, DEEP);
  g.box(0, 10.35, 2.25, 10.6, 0.45, 1.3, TRIM);
  for (const s of [-1, 1]) g.box(s * 4.85, 10.8, 2.25, 0.9, 4.8, 1.1, TRIM);
  for (let k = 0; k <= 5; k++) {
    const x = -4.4 + k * 1.76;
    for (const dx of [-0.17, 0.17]) column(g, x + dx, 10.8, 2.56, 3.4, 0.14);
    g.box(x, 14.2, 2.4, 0.7, 0.25, 0.9, TRIM);
  }
  // The arches: pale heads with the dark of the gallery in them.
  g.box(0, 14.45, 2.3, 8.8, 1.15, 0.8, STONE);
  for (let k = 0; k < 5; k++) {
    const u = 5.3 - 3.52 + k * 1.76;
    const a: Wall = [[-5.3, 2.72], [5.3, 2.72]];
    disc(g, a, u, 14.45, 0.75, 0.9, 0.02, TRIM, 0, 1);
    disc(g, a, u, 14.45, 0.55, 0.68, 0.05, DEEP, 0, 1);
  }
  // The heavy cornice with teeth, and the gable with its figures.
  cornice(g, 0, 15.6, 0, 10.6, 5.5);
  for (let k = -8; k <= 8; k++) g.box(k * 0.65, 15.38, 2.95, 0.3, 0.24, 0.3, TRIM);
  g.roofz(0, 16.05, -0.6, 10.2, 2.4, 4.2, TILE);
  gable(g, 0, 16.05, 2.6, 11, 3.3, 0.8);
  g.tri3([5.5, 16.05, 1.9], [-5.5, 16.05, 1.9], [0, 19.35, 1.9], STONE, 0);
  g.ball(0, 17.4, 2.7, 0.75, 0.9, 0.18, BRONZE).ball(0, 18.4, 2.7, 0.3, 0.32, 0.18, BRONZE);
  for (const s of [-1, 1]) {
    g.ball(s * 1.5, 17, 2.7, 0.9, 0.55, 0.16, BRONZE).ball(s * 2.9, 16.65, 2.7, 0.8, 0.35, 0.14, BRONZE);
    g.box(s * 5.4, 16.05, 2.5, 0.7, 0.7, 0.7, TRIM).ball(s * 5.4, 17, 2.5, 0.3, 0.4, 0.3, SHADE);
  }
  g.box(0, 19.3, 2.6, 0.5, 0.5, 0.5, TRIM).box(0, 19.8, 2.6, 0.16, 1.4, 0.16, IRON).box(0, 20.6, 2.6, 0.8, 0.16, 0.16, IRON);
}

/** The body: the nave with its tiled roof, a tiled aisle on one side and a flat one on the other. */
function nave(g: Geo): void {
  // The middle of the nave is the middle of the piece, which is 23.3 long.
  const long = 23.3;
  const end = long / 2;
  g.box(0, 0, 0, 9.6, 15.2, long, STONE);
  g.box(0, 15.2, 0, 10.2, 0.35, long + 0.3, TRIM);
  g.roofz(0, 15.55, 0, 10.2, 2.3, long + 0.3, TILE);
  g.box(0, 17.78, 0, 0.35, 0.2, long + 0.2, 0xd8916a);
  // Gable wall at the back, pale under the tiles.
  g.tri3([4.9, 15.55, -end - 0.17], [-4.9, 15.55, -end - 0.17], [0, 17.75, -end - 0.17], STONE, 0);
  // The aisle to the north-west (+x): lower, under a lean-to roof of tiles.
  g.box(6.3, 0, -0.4, 3, 9.8, long - 0.8, STONE);
  g.box(6.45, 9.8, -0.4, 3.3, 0.3, long - 0.5, TRIM);
  const [z0, z1] = [-end + 0.2, end];
  g.quad([8.1, 10.1, z1], [8.1, 10.1, z0], [4.8, 12.4, z0], [4.8, 12.4, z1], TILE);
  g.tri3([4.8, 10.1, z0], [4.8, 12.4, z0], [8.1, 10.1, z0], STONE, 0);
  g.tri3([4.8, 10.1, z1], [8.1, 10.1, z1], [4.8, 12.4, z1], STONE, 0);
  // The aisle to the south-east (-x): a flat roof behind a low wall.
  g.box(-6.33, 0, 0, 3.05, 10.6, long, STONE);
  cornice(g, -6.33, 10.6, -0.4, 2.9, long - 1.2);
  g.box(-6.33, 11.05, -0.4, 3, 0.12, long - 1.4, FLAT);
  g.box(-7.9, 11.05, -0.4, 0.3, 0.75, long - 1.2, STONE);
  const southeast: Wall = [[-7.85, -end], [-7.85, end]];
  const northwest: Wall = [[7.8, end - 0.8], [7.8, -end]];
  for (let k = 0; k < 4; k++) {
    const u = 3 + k * 5.6;
    tall(g, southeast, u, 3.4, 1.8, 5.4);
    tall(g, northwest, u, 3.4, 1.5, 4.8);
  }
  for (let k = 0; k <= 4; k++) {
    const u = Math.min(long - 0.5, Math.max(0.5, 0.2 + k * 5.6));
    on(g, southeast, u, 0, 0.8, 10.3, 0.35, TRIM);
  }
  // Small windows high in the nave, over both aisle roofs.
  for (let k = 0; k < 5; k++) {
    const z = -9 + k * 4.5;
    for (const s of [-1, 1]) {
      g.box(s * 4.84, 12.7, z, 0.1, 1.9, 1.3, TRIM).box(s * 4.9, 12.9, z, 0.1, 1.5, 0.9, PANE);
    }
  }
}

/** The apse behind, with its grey half dome, and the small house with a tiled cap beside it. */
function apse(g: Geo): void {
  const [x, z, r] = [-4.6, 0.75, 3.4];
  g.cyl(x, 0, z, r + 0.2, r + 0.2, 1.2, 14, SHADE).cyl(x, 1.2, z, r, r, 10, 14, STONE, 0, 0, false);
  g.cyl(x, 11.2, z, r + 0.4, r + 0.4, 0.5, 14, TRIM);
  lead(g, x, 11.7, z, r - 0.1, 3.1, 14, 4);
  g.cyl(x, 14.7, z, 0.4, 0.4, 0.45, 6, TRIM).ball(x, 15.4, z, 0.25, 0.3, 0.25, SHADE);
  // Three windows round the back of it.
  for (const a of [140, 180, 220]) {
    const t = (a * Math.PI) / 180;
    const [nx, nz] = [Math.sin(t), Math.cos(t)];
    const [px, pz] = [x + nx * (r + 0.01), z + nz * (r + 0.01)];
    const w: Wall = [[px - nz * 0.7, pz + nx * 0.7], [px + nz * 0.7, pz - nx * 0.7]];
    tall(g, w, 0.7, 5.4, 0.9, 3.6);
  }
  // The little house at the corner.
  g.box(5.5, 0, 0, 4.5, 11.4, 5, STONE);
  cornice(g, 5.5, 11.4, 0, 4.4, 4.9);
  g.cyl(5.5, 11.85, 0, 3.3, 0, 1.8, 4, TILE);
  const back: Wall = [[7.75, -2.5], [3.25, -2.5]];
  for (const y of [2.2, 7]) {
    on(g, back, 2.25, y, 1.5, 2.4, 0.1, TRIM);
    on(g, back, 2.25, y + 0.2, 1.1, 2, 0.14, PANE);
  }
  flat(g, back, 2.25, 10, 0.06, [[-1.6, 0], [1.6, 0], [0, 0.7]], TRIM);
}

export const MESSINAANTONIO: Record<Key, (g: Geo) => void> = {
  antoniofront: front,
  antonionave: nave,
  antonioapse: apse,
};
