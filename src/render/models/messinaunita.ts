/**
 * Round the square of the Neptune in Messina: San Giovanni di Malta with the gate of its small court, the Government
 * Palace, and the small shrine on the lawn with what stands round it. Outlines are those of the map, heights those of
 * the height model. The wall, the ground floodlight and the tiled path are nothing of Messina alone. All look along z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { arcade, prism } from './messina';

type Key = Extract<
  ArchKey,
  'maltachurch' | 'maltagate' | 'prefettfront' | 'prefettend' | 'prefettcorner' | 'prefettwing' | 'prefettback' | 'altarino' | 'roughwall' | 'groundlamp' | 'tilepath'
>;

const FRAME = 0xd9d2c2;
const PINKISH = 0xc9968a;
const CORNICE = 0x7d766d;
const RECESS = 0x9a9082;
const PALE = 0xe8e1d0;
const ROOF = 0xc4764c;
const FLAT = 0xd6d2c8;
const PANE = 0x46596a;
const DOOR = 0x5a4436;
const IRON = 0x34383f;

const STONE = 0xd6d0c0;
const GROOVE = 0xb4ac9b;
const BRICK = 0xb8664c;
const ROUGH = 0xb3a892;
const CAP = 0xefe9da;

/** A point of a plan, and a wall from its left end to its right end as seen from outside. */
export type Spot = readonly [x: number, z: number];
export type Wall = readonly [Spot, Spot];

export const long = ([[ax, az], [bx, bz]]: Wall): number => Math.hypot(bx - ax, bz - az);
/** A point of a wall, `u` metres from its left end and `out` metres in front of it. */
export function at(w: Wall, u: number, out: number): Spot {
  const [[ax, az], [bx, bz]] = w;
  const [ux, uz] = [(bx - ax) / long(w), (bz - az) / long(w)];
  return [ax + ux * u - uz * out, az + uz * u + ux * out];
}
/** A box on a wall: its middle `u` metres from the left end, `wide` along the wall and `deep` out of it. */
export function on(g: Geo, w: Wall, u: number, y: number, wide: number, high: number, deep: number, hex: number): void {
  const [x, z] = at(w, u, deep / 2 - 0.04);
  const across = Math.abs(w[1][0] - w[0][0]) >= Math.abs(w[1][1] - w[0][1]);
  g.box(x, y, z, across ? wide : deep, high, across ? deep : wide, hex);
}
/** Arches flat on a wall around the point `u`. */
export function arches(g: Geo, w: Wall, u: number, y: number, wide: number, high: number, hex: number, out: number, top = 0.4): void {
  arcade(g, at(w, u - wide / 2, out), at(w, u + wide / 2, out), y, 1, high, hex, 1, top);
}
/** A flat figure with many corners on a wall, its corners as (along, up) from the point `u`, `y`. */
export function flat(g: Geo, w: Wall, u: number, y: number, out: number, pts: readonly (readonly [number, number])[], hex: number): void {
  const p = pts.map(([du, dv]) => {
    const [x, z] = at(w, u + du, out);
    return [x, y + dv, z];
  });
  for (let k = 1; k + 1 < p.length; k++) g.tri3(p[0]!, p[k]!, p[k + 1]!, hex, 0);
}
/** A round or oval disc on a wall. */
export function disc(g: Geo, w: Wall, u: number, y: number, rx: number, ry: number, out: number, hex: number, from = 0, to = 2): void {
  const n = Math.round((to - from) * 7);
  const p = Array.from({ length: n + 1 }, (_, k): [number, number] => {
    const a = (from + ((to - from) * k) / n) * Math.PI;
    return [Math.cos(a) * rx, Math.sin(a) * ry];
  });
  flat(g, w, u, y, out, [[0, 0], ...p], hex);
}

/** A niche with a round head in a frame of stone. */
function niche(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  arches(g, w, u, y, wide + 0.5, high + 0.35, PALE, 0.08);
  arches(g, w, u, y + 0.1, wide, high, RECESS, 0.11);
  on(g, w, u, y - 0.3, wide + 0.9, 0.3, 0.35, PALE);
}

/** The two heavy cornices and the foot of a wall of the church. */
function courses(g: Geo, w: Wall): void {
  const [l, m] = [long(w), long(w) / 2];
  on(g, w, m, 0, l, 0.9, 0.22, RECESS);
  for (const y of [7.1, 13.7]) {
    on(g, w, m, y - 0.35, l, 0.35, 0.22, FRAME);
    on(g, w, m, y, l, 0.5, 0.55, CORNICE);
  }
}

/** A flat pilaster through both floors; the cornices bend forward over it. */
function pilaster(g: Geo, w: Wall, u: number, wide = 0.75): void {
  on(g, w, u, 0.9, wide, 12.45, 0.24, FRAME);
  for (const y of [7.1, 13.7]) {
    on(g, w, u, y - 0.35, wide + 0.2, 0.35, 0.4, PALE);
    on(g, w, u, y, wide + 0.35, 0.52, 0.72, CORNICE);
  }
}

/** A field of pink plaster on both floors, between two places of a wall. */
function panels(g: Geo, w: Wall, u0: number, u1: number): void {
  for (const [y, high] of [[1.2, 5.3], [8, 4.9]] as const) on(g, w, (u0 + u1) / 2, y, u1 - u0, high, 0.1, PINKISH);
}

/** The long side on the street, the older one: paired pilasters at the corners, niches in two rows, the arms at the top. */
function tribune(g: Geo, w: Wall): void {
  const l = long(w);
  courses(g, w);
  const pairs = [0.55, 1.75, l - 1.75, l - 0.55];
  const inner = [l * 0.3, l * 0.7];
  for (const u of [...pairs, ...inner, l * 0.39, l * 0.61]) pilaster(g, w, u);
  for (const [u0, u1] of [[2.5, inner[0]! - 0.7], [inner[0]! + 0.55, l * 0.39 - 0.55], [l * 0.61 + 0.55, inner[1]! - 0.55], [inner[1]! + 0.7, l - 2.5]] as const) panels(g, w, u0, u1);
  for (const u of [(2.5 + inner[0]!) / 2, (l - 2.5 + inner[1]!) / 2]) {
    niche(g, w, u, 2.3, 1.5, 3.6);
    niche(g, w, u, 9, 1.4, 3.2);
  }
  // The middle bay with its one large niche.
  on(g, w, l / 2, 1.2, l * 0.22 - 1, 5.3, 0.1, PINKISH);
  niche(g, w, l / 2, 7.9, 2.6, 4.9);
  niche(g, w, l / 2, 2, 2, 3.9);
  // The low attic, and in its middle the stepped piece with the carved arms.
  g.box(7.93, 14.1, 0, 0.5, 1.35, l - 0.1, PINKISH).box(7.93, 14.1, 0, 0.5, 3.45, 6.4, PINKISH);
  on(g, w, l / 2, 14.2, l, 1.3, 0.16, PINKISH);
  on(g, w, l / 2, 15.5, l, 0.25, 0.35, FRAME);
  on(g, w, l / 2, 14.2, 6.6, 3.4, 0.42, PINKISH);
  for (const s of [-1, 1]) on(g, w, l / 2 + s * 3, 14.2, 0.9, 3.8, 0.55, FRAME);
  on(g, w, l / 2, 17.6, 4.4, 0.35, 0.6, FRAME);
  disc(g, w, l / 2, 16.2, 1.15, 1.25, 0.46, PALE);
  disc(g, w, l / 2, 16.2, 0.6, 0.75, 0.49, RECESS);
  for (const s of [-1, 1]) flat(g, w, l / 2, 15, 0.47, [[0, -0.3], [s * 2.2, -0.4], [s * 1.9, 0.35], [s * 0.6, 0.2]], PALE);
}

/** The plainer walls, with windows on the upper floor. */
function plain(g: Geo, w: Wall, n: number): void {
  const l = long(w);
  courses(g, w);
  for (const u of [0.55, l - 0.55]) pilaster(g, w, u);
  panels(g, w, 1.3, l - 1.3);
  for (let k = 0; k < n; k++) niche(g, w, (l * (k + 0.5)) / n, 9, 1.3, 2.9);
}

function church(g: Geo): void {
  // The body along the street, the arm towards the palace, and the entrance set back from the corner pavilion.
  g.box(1.3, 0, -1.2, 13.8, 14.15, 23.6, FRAME).box(5.6, 0, 11.8, 5.2, 14.15, 2.4, FRAME).box(-7, 0, -0.35, 2.7, 14.15, 11.3, FRAME);
  const west: Wall = [[8.2, 13], [8.2, -13]];
  tribune(g, west);
  // The corner pavilion towards the court: an empty framed field above, a low window with a grating below.
  const nw: Wall = [[3, 13], [8.2, 13]];
  courses(g, nw);
  for (const u of [0.5, 4.7]) pilaster(g, nw, u);
  panels(g, nw, 1.1, 4.1);
  flat(g, nw, 2.6, 10.45, 0.16, [[-1.25, -1.6], [-0.85, -2], [0.85, -2], [1.25, -1.6], [1.25, 1.6], [0.85, 2], [-0.85, 2], [-1.25, 1.6]], PALE);
  flat(g, nw, 2.6, 10.45, 0.19, [[-0.95, -1.4], [-0.65, -1.7], [0.65, -1.7], [0.95, -1.4], [0.95, 1.4], [0.65, 1.7], [-0.65, 1.7], [-0.95, 1.4]], FRAME);
  arches(g, nw, 2.6, 2, 1.6, 1.5, PALE, 0.16, 0.45);
  arches(g, nw, 2.6, 2.1, 1.2, 1.2, PANE, 0.19, 0.45);
  for (const du of [-0.35, 0, 0.35]) on(g, nw, 2.6 + du, 2.1, 0.08, 1.1, 0.26, IRON);
  on(g, nw, 2.6, 3.75, 2.1, 0.22, 0.45, PALE);
  // The inner side of the pavilion.
  courses(g, [[3, 10.6], [3, 13]]);
  // The entrance front: tall pilasters, the door, the half round window and the wide gable with the arms.
  const front: Wall = [[-5.65, 10.6], [3, 10.6]];
  const m = long(front) / 2;
  courses(g, front);
  for (const u of [0.55, 1.75, 2 * m - 1.75, 2 * m - 0.55]) pilaster(g, front, u, 0.7);
  arches(g, front, m, 0, 3.2, 5.6, PALE, 0.21, 0.3);
  arches(g, front, m, 0, 2.4, 5, DOOR, 0.24, 0.3);
  disc(g, front, m, 8.6, 2.5, 2.7, 0.16, PALE, 0, 1);
  disc(g, front, m, 8.6, 2.05, 2.25, 0.19, PANE, 0, 1);
  for (const a of [0.25, 0.5, 0.75]) {
    const [x0, z0] = at(front, m, 0.24);
    const [x1, z1] = at(front, m + Math.cos(a * Math.PI) * 2.05, 0.24);
    g.limb(x0, 8.6, z0, x1 + 0.001, 8.6 + Math.sin(a * Math.PI) * 2.25, z1, 0.09, PALE, 0.09);
  }
  on(g, front, m, 8.3, 5.4, 0.3, 0.45, PALE);
  prism(g, [[-5.8, 14.2], [3.2, 14.2], [-1.3, 19]], 9.4, 10.75, FRAME);
  for (const s of [-1, 1]) g.limb(-1.3 + s * 4.75, 14.25, 10.8, -1.3 + 0.001, 19.15, 10.8, 0.26, CORNICE, 0.26);
  disc(g, front, m, 15.9, 1.05, 1.4, 0.24, PALE);
  disc(g, front, m, 15.9, 0.6, 0.85, 0.28, PINKISH);
  for (const s of [-1, 1]) flat(g, front, m, 15.3, 0.26, [[s * 0.8, -0.7], [s * 2.6, -0.8], [s * 1.9, 0], [s * 1, 0.5]], PALE);
  g.box(-1.3, 19, 10.2, 0.5, 0.5, 0.5, PALE).box(-1.3, 19.5, 10.2, 0.14, 1.3, 0.14, PALE).box(-1.3, 20.15, 10.2, 0.75, 0.14, 0.14, PALE);
  // The other walls.
  plain(g, [[-5.65, -13], [-5.65, -6]], 1);
  plain(g, [[-8.35, -6], [-8.35, 5.3]], 2);
  plain(g, [[-5.65, 5.3], [-5.65, 10.6]], 1);
  plain(g, [[8.2, -13], [-5.65, -13]], 2);
  courses(g, [[-5.65, -6], [-8.35, -6]]);
  courses(g, [[-8.35, 5.3], [-5.65, 5.3]]);
  // Red tiles: the long roof, the lower roof over the arm, and flat roofs at the two far corners.
  g.roofz(2.6, 14.2, -1.2, 10.4, 3.6, 23.4, ROOF).roof(-4, 14.2, -0.35, 8.6, 2.9, 11.3, ROOF, 0, FRAME);
  g.box(-4.1, 14.2, -9.6, 2.9, 0.35, 6.6, FLAT).box(-4.1, 14.2, 7.9, 2.9, 0.35, 5, FLAT).box(5.6, 14.2, 11.6, 5, 1.5, 2.6, PINKISH);
  g.box(5.6, 15.7, 11.6, 5.3, 0.25, 2.9, FRAME);
}

/** A high black fence on a low pale wall between two places of a plan, with spear points and scrolls. */
function ironfence(g: Geo, a: Spot, b: Spot): void {
  const w: Wall = [a, b];
  const l = long(w);
  g.limb(a[0], 0.3, a[1], b[0] + 0.001, 0.3, b[1], 0.3, PALE, 0.3);
  for (const y of [0.75, 2.5]) g.limb(a[0], y, a[1], b[0] + 0.001, y, b[1], 0.06, IRON, 0.06);
  const n = Math.max(1, Math.round(l / 0.32));
  for (let k = 0; k <= n; k++) {
    const [x, z] = at(w, (l * k) / n, 0);
    g.box(x, 0.55, z, 0.07, 2.35, 0.07, IRON).cyl(x, 2.9, z, 0.1, 0, 0.3, 4, IRON, 0, 0, false);
  }
}

function gate(g: Geo): void {
  // The fence curves inwards to the gate.
  const path: Spot[] = [[-5.7, 1.7], [-2.9, 1.7], [-2, 1.45], [-1.45, 0.8]];
  for (const s of [-1, 1]) {
    for (let k = 1; k < path.length; k++) ironfence(g, [s * path[k - 1]![0], path[k - 1]![1]], [s * path[k]![0], path[k]![1]]);
    // A post of the gate with its small lantern.
    g.box(s * 1.45, 0, 0.8, 0.56, 3, 0.56, PALE).box(s * 1.45, 3, 0.8, 0.12, 0.35, 0.12, IRON);
    g.box(s * 1.45, 3.35, 0.8, 0.34, 0.42, 0.34, 0xf3df9e, 0, 1).cyl(s * 1.45, 3.77, 0.8, 0.3, 0, 0.3, 4, IRON);
    // The leaf of the gate, and a scroll on it.
    for (let k = 0; k < 4; k++) g.box(s * (0.16 + k * 0.3), 0.1, 0.8, 0.07, 2.75 - k * 0.12, 0.07, IRON);
    g.limb(s * 0.05, 2.4, 0.8, s * 1.2, 2.9, 0.8, 0.08, IRON, 0.08).box(s * 0.62, 1.2, 0.8, 1.15, 0.08, 0.08, IRON);
  }
  // The small dense garden behind: an olive higher than the fence, climbers and broad leaves.
  g.box(-3.6, 0, -0.9, 4, 0.25, 2.6, 0x6d8a4d).box(3.6, 0, -0.9, 4, 0.25, 2.6, 0x6d8a4d);
  g.limb(3.4, 0, -0.9, 3.1, 2.2, -0.8, 0.22, 0x7c6a54, 0.15).limb(3.1, 2.2, -0.8, 3.9, 3.3, -1, 0.14, 0x7c6a54, 0.08);
  for (const [x, y, z, r] of [[2.9, 3.4, -0.7, 1.1], [4.1, 3.8, -1, 1], [3.3, 4.5, -1.1, 0.85], [2.3, 2.8, -1.1, 0.75]] as const) g.ball(x, y, z, r, r * 0.8, r, 0x9bab86);
  for (const [x, z, r, hex] of [[-5, -0.4, 0.7, 0x4f7a3f], [-3.9, -1.3, 0.95, 0x5f8c48], [-2.6, -0.5, 0.6, 0x76a352], [4.9, -0.2, 0.55, 0x4f7a3f], [1.9, -1.2, 0.6, 0x5f8c48]] as const) {
    g.ball(x, r * 0.7, z, r, r * 0.85, r, hex);
  }
  for (const x of [-5.4, -4.3, -3.2]) g.ball(x, 1.9, 1.45, 0.55, 0.4, 0.25, 0x58864a);
}

/** A flat upright rectangle on a wall, `out` metres in front of it: two triangles. */
function sheet(g: Geo, w: Wall, u: number, y: number, wide: number, high: number, out: number, hex: number): void {
  flat(g, w, u, y, out, [[-wide / 2, 0], [wide / 2, 0], [wide / 2, high], [-wide / 2, high]], hex);
}

/** A flat window of the palace in its frame. */
function glazed(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  sheet(g, w, u, y - 0.15, wide + 0.35, high + 0.35, 0.06, PALE);
  sheet(g, w, u, y, wide, high, 0.09, PANE);
}

/** One face of the palace seen from the court or the side streets, all flat: rough base, main floor in brick red. */
function face(g: Geo, w: Wall, bays: number): void {
  const l = long(w);
  const step = l / bays;
  for (const y of [1.2, 2.5, 3.8]) sheet(g, w, l / 2, y, l - 0.05, 0.14, 0.02, GROOVE);
  sheet(g, w, l / 2, 9.9, l - 0.05, 0.5, 0.02, CORNICE);
  for (let k = 0; k < bays; k++) {
    const u = step * (k + 0.5);
    glazed(g, w, u, 1.5, 1.2, 2.1);
    sheet(g, w, u, 5.6, step - 0.8, 4.1, 0.035, BRICK);
    glazed(g, w, u, 6.3, 1.4, 2.8);
  }
}

/** A window of the street front, with a frame that stands out. */
function pane(g: Geo, w: Wall, u: number, y: number, wide: number, high: number): void {
  on(g, w, u, y - 0.15, wide + 0.35, high + 0.35, 0.14, PALE);
  on(g, w, u, y, wide, high, 0.2, PANE);
}

/** A face on the street: small windows in the rough base, tall ones in brick red panels between columns above. */
function facade(g: Geo, w: Wall, bays: number): void {
  const l = long(w);
  const step = l / bays;
  for (let y = 1; y < 5; y += 1) on(g, w, l / 2, y, l - 0.06, 0.16, 0.12, GROOVE);
  sheet(g, w, l / 2, 9.9, l - 0.05, 0.5, 0.02, CORNICE);
  for (let k = 0; k < bays; k++) {
    const u = step * (k + 0.5);
    pane(g, w, u, 1.5, Math.min(1.2, step - 1.4), 1.9);
    on(g, w, u, 5.5, step - 0.75, 4.35, 0.1, BRICK);
    pane(g, w, u, 6, Math.min(1.4, step - 1.5), 3.3);
    on(g, w, u, 9.55, Math.min(1.9, step - 0.9), 0.25, 0.35, PALE);
  }
  for (let k = 0; k <= bays; k++) {
    const u = Math.min(l - 0.22, Math.max(0.22, step * k));
    on(g, w, u, 5.3, 0.42, 5.1, 0.3, PALE);
  }
}

/** A body of the palace between two places across and two deep: rough dark base, pale above, the flat roof. */
function shell(g: Geo, x0: number, x1: number, z0: number, z1: number): void {
  const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  g.box(x, 0, z, w, 5, d, ROUGH).box(x, 5, z, w, 6.1, d, STONE);
  g.box(x, 4.95, z, w - 0.06, 0.45, d + 0.36, PALE).box(x, 10.4, z, w - 0.06, 0.7, d + 0.5, CAP);
  g.box(x, 11.1, z, w - 0.4, 0.15, d - 0.4, FLAT);
  for (const s of [-1, 1]) g.box(x, 11.1, z + s * (d / 2 - 0.25), w - 0.1, 0.8, 0.3, STONE);
}

function wing(g: Geo): void {
  shell(g, -8, 8, -6, 6);
  face(g, [[-7.9, 6], [7.9, 6]], 4);
  face(g, [[7.9, -6], [-7.9, -6]], 4);
}

/** The second wing at the back of the court, higher than the others, with red panels and tall windows. */
function backwing(g: Geo): void {
  g.box(0, 0, 0, 23, 5, 10, ROUGH).box(0, 5, 0, 23, 9.9, 10, STONE);
  g.box(0, 4.95, 0, 22.94, 0.45, 10.36, PALE).box(0, 14.3, 0, 22.94, 0.7, 10.6, CAP);
  g.box(0, 15, 0, 22.6, 0.15, 9.6, FLAT);
  for (const s of [-1, 1]) g.box(0, 15, s * 4.75, 22.9, 0.8, 0.3, STONE);
  for (const w of [[[-11.5, 5], [11.5, 5]], [[11.5, -5], [-11.5, -5]]] as Wall[]) {
    for (let k = 0; k < 5; k++) {
      const u = 2.3 + k * 4.6;
      glazed(g, w, u, 1.5, 1.3, 2.1);
      sheet(g, w, u, 5.7, 3.4, 8.3, 0.035, BRICK);
      sheet(g, w, u, 6.2, 2, 6.2, 0.06, PALE);
      sheet(g, w, u, 6.4, 1.6, 5.8, 0.09, PANE);
      disc(g, w, u, 12.2, 1, 1, 0.06, PALE, 0, 1);
      disc(g, w, u, 12.2, 0.8, 0.8, 0.09, PANE, 0, 1);
    }
  }
}

/** The end of the front that steps forward, with its upper part like a loggia behind a balcony. */
function loggia(g: Geo, x: number): void {
  g.box(x, 11.1, 4.9, 10, 2.9, 4, STONE).box(x, 14, 4.9, 10.6, 0.45, 4.6, CAP);
  const w: Wall = [[x - 5, 6.9], [x + 5, 6.9]];
  for (const u of [2, 5, 8]) arches(g, w, u, 11.6, 2.1, 2.1, DOOR, 0.04, 0.35);
  g.box(x, 11, 7, 10.8, 0.35, 1.2, PALE).box(x, 12.2, 7.5, 10.8, 0.14, 0.14, PALE);
  for (let k = 0; k <= 9; k++) g.box(x - 5.3 + k * 1.178, 11.35, 7.5, 0.16, 0.85, 0.12, PALE);
}

/** The north end of the front, with its side towards the north. */
function endpiece(g: Geo): void {
  shell(g, -11.95, 11.95, -7, 7);
  facade(g, [[-11.9, 7], [11.9, 7]], 6);
  face(g, [[11.9, -7], [-11.9, -7]], 5);
  face(g, [[11.95, 6.9], [11.95, -6.9]], 3);
  loggia(g, 0);
}

/** The south end: its corner towards Via San Giovanni di Malta is rounded, like a low tower with tall narrow windows. */
function corner(g: Geo): void {
  const [cx, cz, r] = [-9, 4.2, 3.1];
  shell(g, -9, 11.95, -7, 7);
  shell(g, -11.95, -9, -7, cz);
  facade(g, [[-8.4, 7], [11.9, 7]], 5);
  face(g, [[11.9, -7], [-11.9, -7]], 5);
  face(g, [[-11.95, -6.9], [-11.95, 3]], 2);
  g.cyl(cx, 0, cz, r, r, 5, 16, ROUGH).cyl(cx, 5, cz, r, r, 8.2, 16, STONE);
  for (const [y, high, out, hex] of [[4.95, 0.45, 0.18, PALE], [10.4, 0.7, 0.24, CAP], [13.2, 0.45, 0.24, CAP]] as const) g.cyl(cx, y, cz, r + out, r + out, high, 16, hex);
  for (const a of [101.25, 123.75, 146.25, 168.75]) {
    const [nx, nz] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    const [px, pz] = [cx + nx * r, cz + nz * r];
    const w: Wall = [[px - nz * 0.55, pz + nx * 0.55], [px + nz * 0.55, pz - nx * 0.55]];
    for (const [y, high] of [[1.3, 2.8], [6, 3.6]] as const) {
      sheet(g, w, 0.55, y - 0.12, 0.76, high + 0.24, 0.02, PALE);
      sheet(g, w, 0.55, y, 0.52, high, 0.05, PANE);
    }
    sheet(g, w, 0.55, 11.5, 0.52, 1.2, 0.02, PANE);
  }
  loggia(g, 2);
}

/** One of the four giant piers of the middle part, ending as a small tower above the roof. */
function pier(g: Geo, x: number): void {
  g.box(x, 0, 6.9, 1.35, 16.2, 1.15, PALE);
  g.box(x, 16.2, 6.8, 1.75, 0.35, 1.35, CAP).box(x, 16.55, 6.8, 1.3, 1.35, 1.1, STONE).box(x, 17.9, 6.8, 1.7, 0.3, 1.35, CAP);
  g.cyl(x, 18.2, 6.8, 0.75, 0, 1, 4, CAP);
  sheet(g, [[x - 0.5, 7.35], [x + 0.5, 7.35]], 0.5, 16.8, 0.45, 0.85, 0.02, DOOR);
}

/** The middle of the front on Via Garibaldi, towards the Neptune: it steps forward and is higher than all the rest. */
function frontage(g: Geo): void {
  shell(g, -14, 14, -7, 5.9);
  face(g, [[13.9, -7], [-13.9, -7]], 7);
  for (const s of [-1, 1]) facade(g, s < 0 ? [[-13.95, 5.9], [-7, 5.9]] : [[7, 5.9], [13.95, 5.9]], 2);
  g.box(0, 0, 5.5, 13.6, 5, 3.2, ROUGH).box(0, 5, 5.5, 13.6, 9.4, 3.2, STONE);
  g.box(0, 4.95, 5.6, 13.8, 0.45, 3.45, PALE).box(0, 13.7, 5.6, 14, 0.75, 3.6, CAP);
  g.box(0, 14.45, 5.3, 12.8, 1.35, 2.6, STONE).box(0, 15.8, 5.3, 13.1, 0.3, 2.9, CAP);
  g.box(0, 14.75, 6.62, 7.4, 0.7, 0.1, 0x8a5a48);
  const w: Wall = [[-6.8, 7.1], [6.8, 7.1]];
  for (const u of [2.6, 6.8, 11]) {
    // A very tall window with a round head, over a dark arched gate.
    arches(g, w, u, 5.7, 2.75, 7.8, PALE, 0.03, 0.35);
    arches(g, w, u, 5.95, 2.25, 7.3, PANE, 0.06, 0.35);
    for (const y of [8.4, 11]) sheet(g, w, u, y, 2.25, 0.14, 0.09, PALE);
    sheet(g, w, u, 5.95, 0.14, 7.25, 0.12, PALE);
    arches(g, w, u, 0, 2.75, 4.7, PALE, 0.09, 0.4);
    arches(g, w, u, 0, 2.2, 4.3, DOOR, 0.12, 0.4);
  }
  for (const x of [-6.35, -2.1, 2.1, 6.35]) pier(g, x);
  // The row of dark solar panels on the flat roof behind the middle part.
  for (const z of [-4.6, -2.4, -0.2]) {
    for (const x of [-6.3, 0.1]) g.quad([x, 11.4, z + 0.75], [x + 6.2, 11.4, z + 0.75], [x + 6.2, 12.1, z - 0.55], [x, 12.1, z - 0.55], 0x25324f);
  }
}

/** The small shrine: a slim pillar of pale blocks, a niche with the icon, a small stone dome and a cross. */
function shrine(g: Geo): void {
  const [BLOCK, BLOCK2, EDGE, TILE] = [0xded6c2, 0xcfc5ae, 0xa8503c, 0x9c5a47];
  g.box(0, 0, 0, 1.6, 0.14, 1.6, TILE);
  // Courses of blocks, a shade apart.
  for (let k = 0; k < 6; k++) g.box(0, 0.14 + k * 0.2, 0, k % 2 ? 0.86 : 0.9, 0.2, k % 2 ? 0.86 : 0.9, k % 2 ? BLOCK2 : BLOCK);
  g.box(0, 0.62, 0.464, 0.09, 0.34, 0.02, EDGE).box(0, 0.76, 0.465, 0.26, 0.09, 0.02, EDGE);
  g.box(0, 1.34, 0, 1.08, 0.09, 1.08, EDGE);
  for (let k = 0; k < 4; k++) g.box(0, 1.43 + k * 0.23, 0, k % 2 ? 0.82 : 0.86, 0.23, k % 2 ? 0.82 : 0.86, k % 2 ? BLOCK2 : BLOCK);
  const face: Wall = [[-0.45, 0.43], [0.45, 0.43]];
  arches(g, face, 0.45, 1.46, 0.58, 0.68, BLOCK, 0.022);
  arches(g, face, 0.45, 1.5, 0.46, 0.6, 0x3d332c, 0.044);
  // The icon, and the red bar in the shape of a cross on its frame.
  flat(g, face, 0.45, 1.53, 0.066, [[-0.15, 0], [0.15, 0], [0.15, 0.36], [-0.15, 0.36]], 0xd9ad48);
  flat(g, face, 0.45, 1.53, 0.088, [[-0.09, 0], [0.09, 0], [0.06, 0.22], [-0.06, 0.22]], 0x7a2f2a);
  disc(g, face, 0.45, 1.8, 0.055, 0.06, 0.11, 0xe2b79a);
  g.box(0, 1.5, 0.555, 0.035, 0.56, 0.02, EDGE).box(0, 1.79, 0.556, 0.44, 0.035, 0.02, EDGE);
  // A line of letters, only as strokes.
  for (let k = 0; k < 9; k++) g.box(-0.32 + k * 0.08, 2.19, 0.45, k % 3 ? 0.035 : 0.05, k % 2 ? 0.07 : 0.09, 0.012, 0x4a3b33);
  g.box(0, 2.35, 0, 1.08, 0.05, 1.08, EDGE).box(0, 2.4, 0, 1.02, 0.07, 1.02, BLOCK);
  for (let k = 0; k < 4; k++) {
    const [a, b] = [(k / 4) * (Math.PI / 2), ((k + 1) / 4) * (Math.PI / 2)];
    g.cyl(0, 2.47 + Math.sin(a) * 0.36, 0, Math.cos(a) * 0.44, Math.cos(b) * 0.44, (Math.sin(b) - Math.sin(a)) * 0.36, 10, k % 2 ? BLOCK2 : BLOCK);
  }
  g.box(0, 2.81, 0, 0.14, 0.42, 0.09, PALE).box(0, 2.97, 0, 0.38, 0.14, 0.09, PALE);
}

export const MESSINAUNITA: Record<Key, (g: Geo) => void> = {
  maltachurch: church,
  maltagate: gate,
  prefettfront: frontage,
  prefettend: endpiece,
  prefettcorner: corner,
  prefettwing: wing,
  prefettback: backwing,
  altarino: shrine,
  // A low wall of rough brown stone, its stones uneven.
  roughwall: (g) => {
    const stones = [0x93765a, 0x7f6650, 0xa28566, 0x8a6e54];
    g.box(0, 0, 0, 3.9, 0.55, 0.36, 0x7f6650);
    for (let k = 0; k < 9; k++) {
      const x = -1.78 + k * 0.445;
      g.box(x, 0.02, 0, 0.42, 0.34, 0.44, stones[k % 4]!);
      if (k < 8) g.box(x + 0.22, 0.38, 0, 0.4, 0.3 + ((k * 7) % 3) * 0.06, 0.42, stones[(k + 2) % 4]!);
    }
  },
  groundlamp: (g) => {
    g.cyl(0, 0, 0, 0.12, 0.1, 0.12, 8, 0x3a3f46).ball(0, 0.27, 0, 0.2, 0.2, 0.2, 0x3a3f46);
    g.box(0, 0.2, 0.21, 0.2, 0.14, 0.06, 0xf6e6ad, 0, 1);
  },
  // Red brown tiles from the pavement, along z, and the pale kerb at its far end.
  tilepath: (g) => {
    for (let k = 0; k < 11; k++) g.box(0, 0, -2.5 + k * 0.5, 0.9, 0.05, 0.46, k % 2 ? 0x9c5a47 : 0x8d4f40);
    g.box(0, 0, 2.95, 2.8, 0.14, 0.24, 0xd8d3c6);
  },
};
