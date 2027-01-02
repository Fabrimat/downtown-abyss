/** The square in front of the town hall of Messina: the way up to it, and what stands and grows there. The front is towards +z. */
import type { Geo } from '../geometry';
import { DARK, LAMP, LIGHT } from './parts';

const WALL = 0xc4bcae;
const POST = 0x9d968b;
const PAVING = 0xd6cdbb;
const COPING = 0xe6dfd2;
const MARBLE = 0xfbf7ee;
const WATER = 0x7fc4d6;
const IRON = 0x3f4a55;
const BARK = 0x7d6350;
/** The bark of a ficus. */
const PALE = 0xb8a68c;
/** Leaves that stay on in winter: dark and light ones. */
const DEEP = 0x3f6b3c;
const LEAF = 0x4f7f45;
const FRESH = 0x6b9a4e;
const REED = 0x8aa552;

const ROOF = 0xb4533a;
const ROOFEDGE = 0x4c332c;

/** A field of the long pavilion, `wide` metres of wall with its middle at `at`. The roof is 8.8 m long, with a dark strip at both ends of the field. */
function pavilion(g: Geo, wide: number, at: number): void {
  g.box(at, 0, 0, wide, 2.95, 5.8, 0x35383d);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const x = at - wide / 2 + (wide / 4) * (k + 0.5);
      g.box(x, 0.2, side * 2.93, wide / 4 - 0.25, 2.3, 0.08, k === 2 ? 0x22252a : 0x5b7684, 0, LIGHT);
    }
    // A little longer than the roof and lower than its top, so that no two faces lie in one plane.
    g.box(0, 2.9, side * 4.62, 8.86, 0.42, 0.16, ROOFEDGE);
  }
  g.box(0, 2.95, 0, 8.8, 0.4, 9.2, ROOF);
  for (const x of [-4.28, 4.28]) g.box(x, 3.35, 0, 0.24, 0.05, 9.2, ROOFEDGE);
}

/** A round half, its flat side at the back, from the depth `z`. */
function half(g: Geo, y: number, z: number, r: number, h: number, hexes: readonly number[]): void {
  const n = 9;
  const p = (k: number, up: number): number[] => [-Math.cos((k / n) * Math.PI) * r, up, z + Math.sin((k / n) * Math.PI) * r];
  for (let k = 0; k < n; k++) {
    g.quad(p(k, y), p(k + 1, y), p(k + 1, y + h), p(k, y + h), hexes[k % hexes.length]!);
    g.tri3(p(k, y + h), p(k + 1, y + h), [0, y + h, z], hexes[0]!, 0).tri3(p(k + 1, y), p(k, y), [0, y, z], hexes[0]!, 0);
  }
  g.quad([r, y, z], [-r, y, z], [-r, y + h, z], [r, y + h, z], hexes[0]!);
}

/** The crown of a palm: leaves that rise and then hang down, each as two halves with a fold between them. */
function fronds(g: Geo, y: number, n: number, reach: number, rise: number, fall: number, wide: number, turn: number, hexes: readonly number[]): void {
  for (let k = 0; k < n; k++) {
    const a = ((k + turn) / n) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p = (out: number, up: number, side: number): number[] => [c * out - s * side, y + up, s * out + c * side];
    const hex = hexes[k % hexes.length]!;
    const [m, e] = [reach * 0.55, reach];
    for (const q of [-1, 1]) {
      const [root, fold, edge, tip] = [p(0.1, 0, 0), p(m, rise, 0), p(m * 0.95, rise - wide * 0.55, q * wide), p(e, -fall, 0)];
      g.sheet(root, fold, edge, hex).sheet(fold, tip, edge, hex);
    }
  }
}

export const MESSINASQUARE = {
  // It holds up the street above, with round posts and two rails along its edge. It stands on the middle of a slope, 0.9 m below
  // the street and 0.9 m above the square, so its foot reaches below the ground. No gap to the next piece.
  squarewall(g: Geo) {
    g.box(0, -1.15, -0.1, 6, 1.85, 6.8, WALL).box(0, 0.7, 3.18, 6, 0.24, 0.64, COPING).box(0, 0.7, -0.32, 6, 0.2, 6.36, PAVING);
    g.box(0, -1.15, 0.05, 5.92, 0.5, 6.7, POST);
    // Where the rain runs down.
    g.box(-1.9, -0.25, 3.05, 0.5, 0.95, 0.55, 0xb0a798).box(1.2, 0.05, 3.05, 0.8, 0.65, 0.55, 0xd2cabb);
    for (const x of [-2, 0, 2]) g.cyl(x, 0.94, 3.2, 0.22, 0.22, 0.66, 8, POST).cyl(x, 1.6, 3.2, 0.22, 0.1, 0.18, 8, POST);
    for (const y of [1.18, 1.46]) g.roll(0, y, 3.2, 0.05, 6, 5, IRON, 0, true);
  },
  // Along the edge of a yard below the street, see `Yard` in terrain.ts: a kerb of pale stone and iron bars. No gap to the next one.
  yardrail(g: Geo) {
    g.box(0, 0, 0, 4, 0.16, 0.4, COPING);
    for (const x of [-1.98, 0]) g.box(x + 0.02, 0.16, 0, 0.07, 0.94, 0.07, IRON);
    for (let k = 1; k < 16; k++) if (k !== 8) g.box(-2 + k * 0.25, 0.26, 0, 0.025, 0.74, 0.025, IRON);
    for (const y of [0.24, 0.98]) g.box(0, y, 0, 3.98, 0.05, 0.05, IRON);
  },
  // One flight along the wall, which is at its back, from the floor of the yard up to the street. It goes up towards +x.
  yardsteps(g: Geo) {
    const n = 14;
    for (let k = 0; k < n; k++) g.box(-3.5 + ((k + 0.5) * 6) / n, 0, 0, 6 / n, (3 * (k + 1)) / (n + 1), 1.5, k % 2 ? WALL : PAVING);
    g.box(3, 0, 0, 1, 3, 1.5, WALL);
    for (let k = 0; k < 5; k++) g.box(-3.3 + k * 1.4, 0.2 + k * 0.66, 0.68, 0.06, 0.95, 0.06, IRON);
    g.limb(-3.3, 1.12, 0.68, 2.3, 3.76, 0.68, 0.035, IRON, 0.035);
  },
  // Half round, against the wall: rough stones, a thick edge, one jet, and reeds at both ends.
  wallfountain(g: Geo) {
    half(g, 0, -2.1, 4.2, 0.18, [COPING]);
    half(g, 0.18, -2.1, 3.3, 0.36, [0xc9b18e, 0xb99f7c, 0xd4bf9d]);
    half(g, 0.54, -2.1, 3.36, 0.32, [0xb99f7c, 0xd4bf9d, 0xc9b18e, 0xc0a886]);
    half(g, 0.86, -2.1, 3.5, 0.14, [COPING]);
    half(g, 1, -2.1, 3.1, 0.03, [WATER]);
    g.ball(0, 1.05, -0.9, 0.5, 0.3, 0.42, 0xb99f7c).cyl(0, 1.2, -0.9, 0.1, 0.24, 0.6, 6, 0xdff5f5);
    for (const [x, z, s] of [[-3.55, -1.6, 1], [-3.3, -1, 0.75], [3.5, -1.5, 0.9], [3.2, -0.9, 0.65], [3.75, -1.75, 0.6]] as const) {
      for (let k = 0; k < 4; k++) g.limb(x, 0.1, z, x + Math.cos(k * 1.6 + x) * 0.35 * s, 1.8 * s, z + Math.sin(k * 1.6 + x) * 0.25 * s, 0.1, k % 2 ? REED : FRESH, 0.03);
    }
  },
  // One lies on a block on each side of the avenue: pale, round and worn by many hands.
  stonelion(g: Geo) {
    g.box(0, 0, 0, 1.3, 0.2, 1.9, POST).box(0, 0.2, 0, 1.1, 0.9, 1.7, IRON).box(0, 1.1, 0, 1.24, 0.14, 1.84, POST);
    g.box(0, 1.24, -0.25, 0.62, 0.55, 1.05, MARBLE, 0, 0, 0.8).ball(0, 1.62, -0.5, 0.38, 0.34, 0.36, MARBLE);
    // The mane in locks of darker stone all around the face and down the chest, the ears low in it, and the paws in front.
    g.ball(0, 1.84, 0.2, 0.42, 0.46, 0.34, 0xcdbd9c);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + Math.PI / 2;
      g.ball(Math.cos(a) * 0.4, 1.86 + Math.sin(a) * 0.42, 0.36, 0.2, 0.2, 0.17, k % 2 ? 0xd8c9a8 : 0xc2b08d);
    }
    g.ball(0, 1.42, 0.42, 0.26, 0.3, 0.18, 0xc2b08d);
    g.box(0, 1.66, 0.56, 0.4, 0.44, 0.3, MARBLE, 0, 0, 0.8).box(0, 1.66, 0.76, 0.24, 0.2, 0.24, MARBLE).box(0, 1.6, 0.72, 0.2, 0.07, 0.2, 0xcdbd9c);
    for (const s of [-1, 1]) g.box(s * 0.24, 1.24, 0.5, 0.2, 0.2, 0.7, MARBLE).ball(s * 0.24, 2.1, 0.52, 0.08, 0.08, 0.06, MARBLE).box(s * 0.11, 1.93, 0.7, 0.07, 0.06, 0.06, DARK);
    g.box(0, 1.8, 0.875, 0.12, 0.08, 0.06, DARK).limb(0.3, 1.32, -0.7, 0.44, 1.32, 0.1, 0.07, MARBLE, 0.09).ball(0.45, 1.33, 0.16, 0.1, 0.1, 0.13, 0xc2b08d);
  },
  // Dark iron with two white globes.
  globelamp(g: Geo) {
    g.cyl(0, 0, 0, 0.28, 0.2, 0.5, 8, IRON).cyl(0, 0.5, 0, 0.13, 0.13, 0.7, 8, IRON).cyl(0, 1.2, 0, 0.17, 0.17, 0.1, 8, IRON).cyl(0, 1.3, 0, 0.09, 0.07, 2.7, 6, IRON, 0, 0, false).cyl(0, 4, 0, 0.12, 0.05, 0.4, 6, IRON);
    for (const s of [-1, 1]) g.limb(0, 3.7, 0, s * 0.42, 3.95, 0, 0.06, IRON, 0.05).limb(s * 0.4, 3.95, 0, s * 0.62, 3.95, 0, 0.05, IRON, 0.05).cyl(s * 0.62, 3.9, 0, 0.07, 0.13, 0.26, 6, IRON).ball(s * 0.62, 4.45, 0, 0.27, 0.3, 0.27, LIGHT, 0, LAMP);
  },
  // Broad, round and dark all year, with a few large white flowers.
  magnolia(g: Geo) {
    g.cyl(0, 0, 0, 0.42, 0.3, 1.9, 6, BARK, 0, 0, false).limb(0, 1.4, 0, 1.3, 2.8, 0.4, 0.2, BARK, 0.12).limb(0, 1.4, 0, -1.2, 2.9, -0.5, 0.2, BARK, 0.12);
    g.ball(0, 3.3, 0, 2.7, 1.6, 2.7, DEEP).ball(1.05, 4.4, 0.5, 1.7, 1.4, 1.7, LEAF).ball(-1.1, 4.3, -0.4, 1.7, 1.5, 1.7, 0x46753f).ball(0.1, 5.1, -0.2, 1.4, 1.05, 1.4, LEAF).ball(-0.3, 2.9, 1.5, 1.5, 1, 1.2, LEAF);
    for (const [x, y, z] of [[1.5, 5.5, 1.2], [-1.6, 5.4, 0.7], [2.2, 3.9, -0.9], [-0.6, 3.6, 2.5], [0.4, 6.05, 0.1], [-2.2, 4.1, -1.3]] as const) g.ball(x, y, z, 0.2, 0.15, 0.2, 0xfaf4e4);
  },
  // Huge and dark all year, as high as three floors: the crowns of a row grow together. Few faces, for there are many.
  evergreen(g: Geo) {
    g.cyl(0, 0, 0, 0.55, 0.42, 3.4, 6, BARK, 0, 0, false);
    g.ball(0, 6, 0, 4.7, 3.4, 4.7, 0x2b4a2e).ball(1.7, 8.4, 0.9, 3.2, 2.8, 3.2, 0x345636).ball(-1.8, 8.2, -0.9, 3.2, 2.8, 3.2, 0x2f5032).ball(0.1, 10.2, -0.2, 2.6, 2, 2.6, 0x3a5f3a);
  },
  // Very large: a short pale trunk that divides at once, and a dark crown as broad as a street.
  ficus(g: Geo) {
    g.cyl(0, 0, 0, 0.75, 0.5, 0.5, 7, PALE, 0, 0, false).cyl(0, 0.5, 0, 0.5, 0.62, 1.1, 7, PALE);
    for (const [x, y, z, r] of [[2.1, 4.4, 0.7, 0.3], [-2, 4.6, 1, 0.3], [0.4, 4.8, -2, 0.28], [-0.5, 4.6, 2.1, 0.26], [1.1, 5.4, -0.6, 0.24]] as const) g.limb(x * 0.12, 1.3, z * 0.12, x * 0.55, 2.7, z * 0.55, r, PALE, r * 0.8).limb(x * 0.53, 2.6, z * 0.53, x, y, z, r * 0.8, PALE, r * 0.5);
    g.ball(1.9, 5.3, 0.9, 2.2, 1.6, 2.2, DEEP).ball(-1.9, 5.5, 0.8, 2.2, 1.7, 2.2, LEAF).ball(0.2, 5.6, -1.8, 2.3, 1.7, 2.2, 0x46753f).ball(-0.2, 5.2, 2.2, 1.9, 1.4, 1.8, 0x46753f);
    g.ball(0.9, 7.1, 0.2, 2, 1.5, 2, LEAF).ball(-1.1, 7.2, -0.3, 1.8, 1.4, 1.8, 0x5a8c4b);
  },
  // Tall, with a thick round dark crown that stays all year.
  darktree(g: Geo) {
    g.cyl(0, 0, 0, 0.45, 0.3, 4.6, 6, BARK, 0, 0, false).limb(0, 3.4, 0, 1.6, 6, 0.5, 0.2, BARK, 0.12).limb(0, 3.4, 0, -1.5, 6.2, -0.4, 0.2, BARK, 0.12);
    g.ball(0.9, 6.9, 0.5, 2.7, 2.2, 2.7, 0x35592f).ball(-1, 7.4, -0.6, 2.7, 2.3, 2.7, 0x3a6338).ball(0.1, 9, 0.1, 2.5, 2, 2.5, 0x416c3c);
  },
  // Clipped into a dense low dome on a short trunk. Several grow together.
  clipfig(g: Geo) {
    g.cyl(0, 0, 0, 0.36, 0.28, 1.7, 7, PALE, 0, 0, false);
    g.ball(0, 3.1, 0, 2.9, 1.7, 2.9, DEEP).ball(1.2, 3.6, 0.6, 1.8, 1.25, 1.8, 0x46753f).ball(-1.1, 3.7, -0.55, 1.8, 1.25, 1.8, 0x3a6338).ball(-0.2, 4.0, 0.9, 1.6, 1.0, 1.6, 0x46753f);
  },
  // A block of white stone to sit on.
  // One of the flat white discs that stand about in the grass of the park on the seafront, on a short stem.
  whitedisc(g: Geo) {
    g.cyl(0, 0, 0, 0.22, 0.16, 0.42, 8, 0xd9d7d0).cyl(0, 0.38, 0, 0.52, 0.72, 0.1, 12, 0xf7f6f2).cyl(0, 0.48, 0, 0.72, 0.4, 0.09, 12, 0xffffff);
  },
  stonebench(g: Geo) {
    for (const x of [-0.8, 0.8]) g.box(x, 0, 0, 0.35, 0.3, 0.5, 0xcfccc4);
    g.box(0, 0.3, 0, 2.4, 0.2, 0.65, 0xeeece5);
  },
  // One field of the long flat pavilion: glass in the shade below a red roof that stands out.
  pavbay(g: Geo) {
    pavilion(g, 8.8, 0);
  },
  // The same where the pavilion ends, at +x: there the walls stand back as well.
  pavend(g: Geo) {
    pavilion(g, 7.4, -0.7);
  },
  // Small and square: a broad red rim on posts, open to the sky in the middle.
  squarepav(g: Geo) {
    for (const x of [-2.6, 0, 2.6]) for (const z of [-2.6, 0, 2.6]) if (x || z) g.box(x, 0, z, 0.24, 3, 0.24, DARK);
    g.box(0, 0, -2.6, 5.2, 2.4, 0.12, 0x5d7d8c, 0, LIGHT).box(-2.6, 0, 0, 0.12, 2.4, 5.2, 0x5d7d8c, 0, LIGHT);
    for (const s of [-1, 1]) {
      g.box(0, 3, s * 2.7, 7.4, 0.55, 2, ROOF).box(s * 2.7, 3, 0, 2, 0.55, 3.4, ROOF);
      g.box(0, 2.95, s * 3.72, 7.5, 0.3, 0.1, ROOFEDGE).box(s * 3.72, 2.95, 0, 0.1, 0.3, 7.5, ROOFEDGE);
    }
  },
  // Round and old, with a pointed hat.
  oldkiosk(g: Geo) {
    g.cyl(0, 0, 0, 1.6, 1.6, 1.1, 10, 0x2f4f45).cyl(0, 1.1, 0, 1.45, 1.45, 1.3, 10, 0xd8c9a0, 0, LAMP, false);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      g.box(Math.cos(a) * 1.46, 1.1, Math.sin(a) * 1.46, 0.14, 1.3, 0.14, 0x2f4f45);
    }
    g.cyl(0, 2.4, 0, 1.6, 1.6, 0.25, 10, 0x2f4f45).cyl(0, 2.65, 0, 2.1, 0.25, 1.15, 10, 0x3f6a5a).ball(0, 3.95, 0, 0.22, 0.3, 0.22, 0xc9a24a);
  },
  // A tall slim trunk with a small swelling under a full crown, where old leaves were cut.
  datepalm(g: Geo) {
    g.cyl(0, 0, 0, 0.34, 0.25, 0.5, 8, 0x96785a, 0, 0, false).cyl(0, 0.5, 0, 0.25, 0.23, 7, 8, 0x96785a, 0, 0, false);
    for (let k = 0; k < 6; k++) g.cyl(0, 1.3 + k * 1.05, 0, 0.25, 0.29, 0.14, 8, 0x7f6348);
    g.cyl(0, 7.5, 0, 0.26, 0.48, 0.7, 8, 0xa8834f, 0, 0, false).cyl(0, 8.2, 0, 0.48, 0.28, 0.4, 8, 0x8b6b45);
    fronds(g, 8.55, 11, 3.2, 1.25, 0.6, 0.44, 0, [LEAF, FRESH, DEEP]);
    fronds(g, 8.7, 9, 2.7, 1.95, -0.6, 0.4, 0.4, [FRESH, LEAF, DEEP]);
    fronds(g, 8.8, 5, 1.5, 2.1, -2.1, 0.32, 0.2, [0x86b05c, FRESH]);
    // Dates.
    for (const a of [0.6, 2.7, 4.7]) g.ball(Math.cos(a) * 0.55, 8.2, Math.sin(a) * 0.55, 0.18, 0.34, 0.18, 0xd98a35);
  },
  // Low, several trunks from one root, each with a tuft of fans.
  fanpalm(g: Geo) {
    for (const [x, z, h, lean] of [[0, 0, 1.5, 0], [0.55, 0.3, 0.9, 0.2], [-0.5, 0.35, 0.6, -0.2], [-0.1, -0.6, 1, 0]] as const) {
      g.limb(x * 0.4, 0.12, z * 0.4, x + lean + 0.02, h, z, 0.17, BARK, 0.15).cyl(x * 0.4, 0, z * 0.4, 0.24, 0.2, 0.24, 6, BARK);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + h * 3;
        const up = [0.9, 0.55, 0.2][k % 3]!;
        const p = (out: number, y: number, side: number): number[] => [x + lean + Math.cos(a) * out - Math.sin(a) * side, h + y, z + Math.sin(a) * out + Math.cos(a) * side];
        const hex = [LEAF, FRESH, DEEP][(k + Math.round(h * 10)) % 3]!;
        g.sheet(p(0, 0, 0), p(0.5, up, 0.4), p(0.82, up * 0.9, 0), hex).sheet(p(0, 0, 0), p(0.82, up * 0.9, 0), p(0.5, up, -0.4), hex);
      }
    }
  },
  // A light crown with gaps, and clouds of violet flowers on its edges.
  jacaranda(g: Geo) {
    g.cyl(0, 0, 0, 0.28, 0.2, 2.1, 6, BARK, 0, 0, false).limb(0, 1.8, 0, 1.4, 3.8, 0.5, 0.17, BARK, 0.1).limb(0, 1.8, 0, -1.3, 4, 0.3, 0.17, BARK, 0.1).limb(0, 1.8, 0, 0.1, 4.2, -1.2, 0.17, BARK, 0.1);
    for (const [x, y, z, r, hex] of [[1.35, 4.1, 0.6, 1.15, FRESH], [-1.4, 4.3, 0.4, 1.15, 0x7bae58], [0.1, 4.5, -1.3, 1.15, FRESH], [0.1, 5.1, 0.2, 1.2, 0x7bae58]] as const) g.ball(x, y, z, r, r * 0.8, r, hex);
    for (const [x, y, z, r] of [[1.9, 4.8, 1, 0.68], [2.05, 3.8, -0.1, 0.55], [-2, 4.9, 0.9, 0.62], [-2.05, 4, -0.3, 0.55], [0.6, 5.2, -1.9, 0.66], [-0.6, 5.7, -0.4, 0.66], [0.7, 5.75, 0.8, 0.6], [-0.4, 4.6, 1.5, 0.7]] as const) g.ball(x, y, z, r, r * 0.8, r, r > 0.6 ? 0x9a83d8 : 0x8570c9);
  },
};
