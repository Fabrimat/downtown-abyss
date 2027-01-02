/**
 * What is planted in a town garden of the south, and the seat beside it: an umbrella pine, a yucca, a young tree between
 * its stakes and a bench of dark iron. All of them look along z.
 */
import type { Geo } from '../geometry';
import { clump } from './oldtrees';

/** The red brown bark of a pine, and the darker side of it. */
const RUST = 0x9a5f45;
const UMBER = 0x7a4a39;
/** Its needles: dark below, lit on top. */
const NEEDLES = [0x35603c, 0x3f6e43, 0x3a6640] as const;
const SUNNY = 0x54804a;
const BARK = 0x8a7056;
const BLADE = [0x6f9a5c, 0x5f8a52, 0x83a96a] as const;
const WOOD = 0xb98556;
const IRON = 0x34393f;

export const PLANTING = {
  // A leaning trunk that stays bare, a few limbs that spread from high up, and one broad flat crown. 12 across, 14 high.
  umbrellapine(g: Geo) {
    g.limb(0, 0, 0, 0.5, 4.6, 0.1, 0.48, UMBER, 0.38).limb(0.5, 4.5, 0.1, 1.3, 9, 0.2, 0.38, RUST, 0.3);
    for (const [x, y, z] of [[5, 11.4, 1], [-2.6, 11.6, 1.6], [0.6, 11.8, -3.4], [1.8, 11.2, 3.8], [-1, 11, -2]] as const) g.limb(1.3, 8.9, 0.2, x * 0.82, y, z * 0.82, 0.22, RUST, 0.12);
    for (let k = 0; k < 7; k++) {
      const a = k * 0.898 + 0.3;
      clump(g, 1.1 + Math.cos(a) * 3.8, 11.6 + (k % 2) * 0.35, 0.2 + Math.sin(a) * 3.8, 2.5, 1.1, k, NEEDLES[k % 3]!);
    }
    clump(g, 1.2, 12.5, 0.2, 3.6, 1.2, 8, SUNNY);
  },
  // Two or three thin trunks that lean apart, each with a head of stiff pointed leaves.
  yucca(g: Geo) {
    for (const [x, z, h] of [[0.9, 0.1, 4.2], [-0.5, 0.4, 3.1], [-0.1, -0.6, 2.2]] as const) {
      g.limb(x * 0.2, 0, z * 0.2, x, h, z, 0.16, BARK, 0.12, 0, 'foot');
      for (let k = 0; k < 10; k++) {
        const a = k * 2.39996;
        const [out, up] = [[0.9, 0.15], [0.65, 0.7], [0.3, 1]][k % 3]!;
        g.limb(x, h, z, x + Math.cos(a) * out!, h + up!, z + Math.sin(a) * out!, 0.1, BLADE[k % 3]!, 0.01);
      }
    }
  },
  // Just planted: a slim trunk and a small crown, held between three stakes and a ring of wood.
  youngtree(g: Geo) {
    g.cyl(0, 0, 0, 0.1, 0.08, 2.3, 5, BARK, 0, 0, false);
    for (let k = 0; k < 3; k++) {
      const [c, s] = [Math.cos(k * 2.094), Math.sin(k * 2.094)];
      g.limb(c * 0.55, 0, s * 0.55, c * 0.4, 1.7, s * 0.4, 0.055, WOOD, 0.05).limb(c * 0.42, 1.5, s * 0.42, Math.cos((k + 1) * 2.094) * 0.42, 1.5, Math.sin((k + 1) * 2.094) * 0.42, 0.03, WOOD, 0.03);
    }
    clump(g, 0, 2.9, 0, 0.95, 0.75, 4, 0x6b9a4e);
  },
  // Dark iron from end to end: two feet with a curve, a seat and a back of slats.
  ironbench(g: Geo) {
    for (const x of [-0.85, 0.85]) g.box(x, 0, 0.2, 0.1, 0.45, 0.1, IRON).box(x, 0, -0.22, 0.1, 0.95, 0.1, IRON).box(x, 0.62, 0.02, 0.1, 0.06, 0.5, IRON);
    for (const z of [-0.1, 0.06, 0.22]) g.box(0, 0.43, z, 1.8, 0.05, 0.12, IRON);
    for (const y of [0.6, 0.78]) g.box(0, y, -0.24, 1.8, 0.12, 0.05, IRON);
  },
};
