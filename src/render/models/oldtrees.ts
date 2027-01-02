/**
 * Very old and very tall trees of southern gardens, each in its own size and not the ordinary tree made larger. All of
 * them keep their leaves all year. The front is towards +z: seen from the south they show their trunks.
 */
import type { Geo } from '../geometry';

/** Grey-brown bark, pale where the light falls on it. */
const STEM = 0x7f7063;
const PALE = 0x94857a;
const SHADE = 0x5f5349;
/** Dark glossy leaves of a fig. */
const FIG = [0x2f5a32, 0x3a6a39, 0x335f36, 0x437440] as const;
/** The top of its crown catches more light. */
const LIT = 0x4d7f43;

/** The golden angle: what is placed by it never stands in rows. */
const GOLD = 2.39996;
/** A number from 0 to 1 that looks like chance and is the same every time. */
const odd = (k: number, m = 0.618034): number => (k * m + 0.137) % 1;
/** A colour with less light on it. */
const shaded = (hex: number, by: number): number => (((hex >> 16) * by) << 16) | ((((hex >> 8) & 255) * by) << 8) | ((hex & 255) * by);

/** A heavy root that leaves the trunk at `high` and runs out over the ground. */
function buttress(g: Geo, a: number, high: number, near: number, far: number, r: number): void {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const bend = near + (far - near) * 0.45;
  g.limb(c * near * 0.5, high, s * near * 0.5, c * bend, high * 0.3, s * bend, r, SHADE, r * 0.65).limb(c * bend, high * 0.3, s * bend, c * far, 0, s * far, r * 0.65, STEM);
}

/**
 * One flat clump of leaves, lumpy and like no other: a ring of seven corners below and one above, each a little in or
 * out, and turned by its number. The underside is darker.
 */
export function clump(g: Geo, x: number, y: number, z: number, r: number, high: number, k: number, hex: number = FIG[k % FIG.length]!): void {
  const ring = (up: number, far: number, twist: number): number[][] =>
    Array.from({ length: 7 }, (_, i) => {
      const a = ((i + twist) / 7) * Math.PI * 2 + k * GOLD;
      const out = r * far * (0.8 + 0.4 * odd(k * 7 + i * 3, 0.7549));
      return [x + Math.cos(a) * out, y + high * (up + 0.34 * (odd(k * 5 + i, 0.5698) - 0.5)), z + Math.sin(a) * out];
    });
  const [low, mid] = [ring(-0.35, 1.04, 0), ring(0.42, 0.76, 0.5)];
  const [foot, top] = [[x, y - high * 0.7, z], [x, y + high * (0.86 + 0.2 * odd(k)), z]];
  const dark = shaded(hex, 0.72);
  for (let i = 0; i < 7; i++) {
    const j = (i + 1) % 7;
    g.tri3(foot, low[i]!, low[j]!, dark, 0);
    g.tri3(low[j]!, low[i]!, mid[i]!, hex, 0).tri3(low[j]!, mid[i]!, mid[j]!, hex, 0);
    g.tri3(mid[j]!, mid[i]!, top, hex, 0);
  }
}

/**
 * As a clump, with fewer faces: one ring of `n` corners, up and down, between the foot and the top. For crowns of very
 * many. With eight corners it is round enough to close up with its neighbours.
 */
function tuft(g: Geo, x: number, y: number, z: number, r: number, high: number, k: number, hex: number = FIG[k % FIG.length]!, n = 6): void {
  const ring = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + k * GOLD;
    const out = r * (0.82 + 0.36 * odd(k * 7 + i * 3, 0.7549));
    return [x + Math.cos(a) * out, y + high * ((i % 2 ? 0.16 : -0.22) + 0.34 * (odd(k * 5 + i, 0.5698) - 0.5)), z + Math.sin(a) * out];
  });
  const [foot, top] = [[x, y - high * 0.7, z], [x, y + high * (0.86 + 0.2 * odd(k)), z]];
  const dark = shaded(hex, 0.72);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    g.tri3(foot, ring[i]!, ring[j]!, dark, 0).tri3(ring[j]!, ring[i]!, top, hex, 0);
  }
}

export const OLDTREES = {
  // The umbrella pine: a bare leaning trunk that forks high up, under a flat and dark dome. 9 across, 11 high.
  stonepine(g: Geo) {
    g.cyl(0, 0, 0, 0.36, 0.28, 3.2, 6, 0x6d5140, 0, 0, false).limb(0, 3.1, 0, 0.35, 7, 0.1, 0.28, 0x7a5a44, 0.2);
    for (const [x, z] of [[-2.4, -0.6], [2.6, 0.8], [0.2, -2.4], [0, 2.3]] as const) g.limb(0.3, 6.4, 0.1, x, 8.9, z, 0.19, 0x8a6248, 0.1);
    const hex = [0x2d5a36, 0x3b6b3e, 0x336140] as const;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      tuft(g, Math.cos(a) * 2.9, 9.1 + 0.4 * odd(k), Math.sin(a) * 2.9, 1.9, 0.9, k, hex[k % 3]!);
    }
    tuft(g, 0, 10, 0, 2.9, 1, 7, 0x46794a);
  },
  // Many stems grown into one another, a curtain of roots that came down from the limbs, and a low flat crown as wide
  // as a square. 28 metres across, 21 high.
  banyan(g: Geo) {
    // The stems in the middle: none of them upright, none like its neighbour.
    for (let k = 0; k < 9; k++) {
      const a = k * GOLD;
      const near = 0.5 + 2.3 * odd(k);
      const [x, z] = [Math.cos(a) * near, Math.sin(a) * near];
      const r = 0.95 - 0.45 * odd(k, 0.414);
      g.limb(x * 1.15, 0, z * 1.15, x * 0.8, 3.4, z * 0.8, r * 1.15, k % 3 ? STEM : PALE, r, 0, 'foot').limb(x * 0.8, 3.3, z * 0.8, x * 2, 7.6 + 2 * odd(k, 0.732), z * 2, r, STEM, r * 0.6);
    }
    g.cyl(0, 0, 0, 2.1, 1.3, 3.4, 8, SHADE, 0, 0, false).cyl(0, 3.4, 0, 1.3, 1.7, 3, 8, STEM);
    // A lid below the crown: or one would look down into an empty trunk when the crown is open.
    g.cyl(0, 2, 0, 1.68, 0, 0.1, 8, SHADE, 0, 0, false);
    for (let k = 0; k < 11; k++) buttress(g, k * 0.571 + 0.2, 1.5 + odd(k), 2.4, 6 + 2.2 * odd(k, 0.414), 0.5);
    // Great limbs that run almost level.
    for (let k = 0; k < 9; k++) {
      const a = k * 0.698 + 0.35;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [mid, end] = [5.4, 10.2 + 1.4 * odd(k)];
      const y = 5 + 1.6 * odd(k, 0.414);
      g.limb(c * 1.2, y - 0.8, s * 1.2, c * mid, y + 1.3, s * mid, 0.62, STEM, 0.45).limb(c * mid, y + 1.3, s * mid, c * end, y + 2.4, s * end, 0.45, PALE, 0.2);
    }
    // All that is thin goes with the crown that it hangs from, or it would stand there with nothing on it.
    g.airy(() => {
      // The curtain: roots that came down from the limbs. Where they are old several have grown into one.
      for (let k = 0; k < 17; k++) {
        // More of them on the side that is looked at.
        const a = k < 11 ? k * GOLD : 0.4 + (k - 11) * 0.45;
        const far = 3.4 + 3.2 * odd(k, 0.5698);
        const [x, z] = [Math.cos(a) * far, Math.sin(a) * far];
        const waist = 2.2 + 2.4 * odd(k, 0.414);
        const r = 0.19 + 0.24 * odd(k);
        for (let i = 0; i < 3; i++) {
          // Turned a little, or two of the three would mirror each other and share a plane.
          // Turned, and each a little further out than the one before, or their sides would meet in one plane.
          const high = waist + (i === 0 ? 0.5 : 0);
          const b = i * 2.094 + k + 1.01;
          const [c, s] = [Math.cos(b) * (1 + i * 0.05), Math.sin(b) * (1 + i * 0.05)];
          // Spread at the foot and under the limb, and close together in between.
          g.limb(x + c * r * 1.6, 0, z + s * r * 1.6, x + c * r * 0.5, high, z + s * r * 0.5, r, [STEM, PALE, SHADE][(k + i) % 3]!, r * 0.8);
          g.limb(x + c * r * 0.5, high, z + s * r * 0.5, x * 0.9 + c * r * 2.6, 6.8 + 1.4 * odd(k + i), z * 0.9 + s * r * 2.6, r * 0.8, [STEM, SHADE, PALE][(k + i) % 3]!, r * 0.55);
        }
      }
      for (let k = 0; k < 46; k++) {
        const a = k < 24 ? k * GOLD : 0.3 + odd(k, 0.7549) * 2.55;
        const far = 2.4 + 5 * Math.sqrt(odd(k, 0.5698));
        const [x, z] = [Math.cos(a) * far, Math.sin(a) * far];
        const hangs = k % 4 === 3;
        const thick = 0.07 + 0.11 * odd(k);
        const [lean, side] = [1.8 * (odd(k, 0.3247) - 0.5), 1.8 * (odd(k, 0.8191) - 0.5)];
        g.limb(x + lean, hangs ? 1.9 + 2.6 * odd(k) : 0, z + side, x, 6 + 2.4 * odd(k, 0.414), z, thick, [STEM, PALE, SHADE][k % 3]!, hangs ? thick * 1.3 : thick * 0.7);
      }
      // Roots that reach out to the front, past the edge of the crown: a tree is known by them from above.
      for (let k = 0; k < 9; k++) {
        const a = 0.42 + k * 0.29;
        const far = 7.2 + 2.2 * odd(k, 0.414);
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const top = 5.4 + 1.6 * odd(k);
        g.limb(c * (far + 0.4), 0, s * (far + 0.4), c * far, top, s * far, 0.34 + 0.2 * odd(k, 0.732), k % 2 ? PALE : STEM, 0.2, 0, 'foot').limb(c * far, top, s * far, c * 4.6, top + 1.6, s * 4.6, 0.28, STEM, 0.4);
        buttress(g, a + 0.14, 1, far - 2, far + 2.4, 0.3);
      }
    });
    // Where it hangs lowest it reaches below the height at which a crown begins.
    g.airy(() => {
      // The crown, a ring of clumps after another. Towards the front it begins higher, so that the roots are seen.
      let k = 0;
      for (const [far, n, y, r, high] of [[11.4, 21, 7, 2.7, 1.5], [9.4, 16, 9.6, 3, 1.7], [7.2, 12, 12, 3.3, 1.9], [4.8, 9, 14.4, 3.4, 2], [2.4, 5, 16.6, 3.4, 2]] as const) {
        for (let i = 0; i < n; i++, k++) {
          const a = (i / n) * Math.PI * 2 + far;
          const front = far > 4 ? Math.max(0, Math.sin(a)) ** 2 : 0;
          // Towards the front the crown ends sooner, the more the farther out, so that the roots stand out below it.
          const out = far + 1.3 * (odd(k) - 0.5) - front * (far > 7 ? 3.4 : 1);
          // At the sides and behind it hangs down low.
          const low = far > 11 && front < 0.15 ? (i % 2 === 0 ? 3.1 : 1.2) : 0;
          clump(g, Math.cos(a) * out, y - low + front * (far > 9 ? 4.2 : 2.2) + 1.3 * (odd(k, 0.414) - 0.5), Math.sin(a) * out, r - front * 0.9, high, k);
        }
      }
      clump(g, 0, 18.8, 0, 4.2, 2, k++, LIT);
      clump(g, 3.2, 17.8, -2.4, 2.8, 1.6, k++, LIT);
      clump(g, -3.6, 17, 2, 3, 1.5, k++, FIG[3]);
      clump(g, 0.4, 11.8, 0, 6.5, 2.6, k, FIG[0]);
    });
  },

  // One huge trunk, fluted like a bundle, that divides low into seven limbs, and a broad dense crown. 18 across, 20 high.
  greatfig(g: Geo) {
    g.cyl(0, 0, 0, 1.45, 1.1, 2, 9, STEM, 0, 0, false).cyl(0, 2, 0, 1.1, 1.35, 1.6, 9, STEM);
    // A lid below the crown, as on the banyan.
    g.cyl(0, 2.2, 0, 1.14, 0, 0.1, 9, PALE, 0, 0, false);
    for (let k = 0; k < 7; k++) {
      const a = k * 0.898;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // The flutes of the trunk, and the roots that they end in.
      g.limb(c * 1.35, 0, s * 1.35, c * 0.95, 3.2, s * 0.95, 0.42, k % 2 ? PALE : SHADE, 0.3);
      buttress(g, a + 0.3, 1.2, 1.9, 3.2 + 1.2 * odd(k), 0.34);
      const far = 4.2 + 1.8 * odd(k, 0.414);
      g.limb(c * 0.7, 2.8, s * 0.7, c * 2.6, 6.4, s * 2.6, 0.6, STEM, 0.45);
      // Further out only those in front can be seen between the leaves.
      if (s > 0) g.limb(c * 2.6, 6.4, s * 2.6, c * far, 10.4 + 2 * odd(k), s * far, 0.45, STEM, 0.2);
    }
    let k = 0;
    for (const [far, n, y, r, high] of [[6.8, 13, 7.6, 2.3, 1.6], [6, 11, 10, 2.5, 1.7], [4.6, 8, 12.8, 2.8, 1.9], [2.9, 6, 15.2, 2.9, 1.9], [1.4, 3, 17, 2.8, 1.8]] as const) {
      for (let i = 0; i < n; i++, k++) {
        const a = (i / n) * Math.PI * 2 + far;
        const front = far > 4 ? Math.max(0, Math.sin(a)) ** 2 : 0;
        const out = far + (odd(k) - 0.5) - front * 1.8;
        // At the sides and behind, the branches hang down towards the ground.
        const low = far > 6.5 && front < 0.15 && i % 2 === 0 ? 3.4 : 0;
        tuft(g, Math.cos(a) * out, y - low + front * 3 + 1.2 * (odd(k, 0.414) - 0.5), Math.sin(a) * out, r - front * 0.5 * 1.12, high, k, undefined, 8);
      }
    }
    tuft(g, 0.2, 18, -0.2, 3.3, 1.8, k++, LIT, 8);
    tuft(g, 0, 11.6, 0, 5.2, 2.6, k, FIG[0], 8);
  },

  // A column pine: a straight trunk, bare at the foot, and short level branches in whorls all the way up, with light
  // between them. As wide high up as low down: a narrow column, and not a cone. 26 metres high, 5 across.
  columnpine(g: Geo) {
    g.cyl(0, 0, 0, 0.55, 0.4, 2.4, 7, SHADE, 0, 0, false).cyl(0, 2.4, 0, 0.4, 0.18, 22.4, 6, SHADE, 0, 0, false);
    for (let k = 0; k < 20; k++) {
      const y = 4.2 + k * 1.04;
      const r = (k < 2 ? 1.5 + k * 0.3 : k > 16 ? 1.9 - (k - 16) * 0.3 : 2.05) * (0.8 + 0.36 * odd(k));
      const hex = [0x2c5c41, 0x397049, 0x31654a][k % 3]!;
      clump(g, 0.3 * (odd(k, 0.414) - 0.5), y, 0.3 * (odd(k, 0.732) - 0.5), r, 0.55, k, hex);
      // The tips of the branches stand out, turned up at their ends.
      for (let i = 0; i < 3; i++) {
        const a = k * GOLD + i * 2.094;
        const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
        g.limb(0, y - 0.1, 0, c * 1.22, y, s * 1.22, 0.2, hex, 0.12).limb(c * 1.22, y, s * 1.22, c * 1.3, y + 0.55, s * 1.3, 0.12, hex);
      }
    }
    clump(g, 0, 25, 0, 0.7, 0.9, 3, 0x397049);
  },

  // A soft weeping crown of narrow grey-green leaves, that hangs down around a short trunk. 11 across, 16 high.
  podocarp(g: Geo) {
    g.cyl(0, 0, 0, 0.62, 0.45, 2.6, 8, STEM, 0, 0, false);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.257 + 0.4;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.limb(0, 2.2, 0, c * 1.5, 7, s * 1.5, 0.34, PALE, 0.22).limb(c * 1.5, 7, s * 1.5, c * 2.6, 11.4, s * 2.6, 0.22, STEM, 0.1);
      buttress(g, a + 0.5, 0.8, 0.8, 1.5, 0.22);
    }
    const SOFT = [0x5d8660, 0x6c9668, 0x537b58, 0x779f6c] as const;
    clump(g, 0, 11.8, 0, 3.8, 2.6, 1, SOFT[2]);
    clump(g, 0.3, 14.3, -0.2, 2.5, 1.6, 2, SOFT[1]);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + 0.2;
      clump(g, Math.cos(a) * 2.7, 11.2 + 1.6 * odd(k), Math.sin(a) * 2.7, 2.1, 1.4, k + 3, SOFT[k % 4]!);
    }
    // What hangs: long narrow tufts, lower at the edge.
    for (let k = 0; k < 38; k++) {
      const a = k * GOLD;
      const far = k < 24 ? 3.6 + 1.3 * odd(k) : 1.9 + 1.5 * odd(k);
      const top = k < 24 ? 9 + 3 * odd(k, 0.414) : 11.5 + 3 * odd(k, 0.414);
      const low = top - (2.6 + 2.6 * odd(k, 0.732));
      const [x, z] = [Math.cos(a) * far, Math.sin(a) * far];
      const hex = SOFT[k % 4]!;
      g.cyl(x * 1.04, low, z * 1.04, 0, 0.62, (top - low) * 0.66, 5, hex, 0, 0, false).cyl(x * 1.04, low + (top - low) * 0.66, z * 1.04, 0.62, 0, (top - low) * 0.34 + 0.5, 5, hex, 0, 0, false);
    }
  },
};
