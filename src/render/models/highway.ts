/** What stands along the roads between the towns. All of it looks at +z, at those who arrive. */
import type { ArchKey } from '../../sim/archetypes';
import { GLOW, type Geo } from '../geometry';
import { DARK, RED, STEEL, STONE, T, WHITE } from './parts';

type Key = Extract<ArchKey, 'roadpost' | 'routesign' | 'roadpier' | 'roadspan' | 'crashrail' | 'jersey' | 'gallery'>;

const CONCRETE = 0xbcb6aa;
const SHADED = 0xa39c8f;
const ROAD = 0x5c606c;
const GRASS = 0x6f8f4e;
const MEADOW = 0x789856;
const CLIFF = 0xaaa294;
const SCREE = 0x978f82;
const BUSH = 0x5f8a4c;
const YELLOW = 0xf0b63c;
const NIGHT = 0x120d1c;

/** The slope above a tunnel, from its front to the back. Both edges are alike, so that two of them side by side make one hill. */
const AT_X = [-6.7, -2.4, 2.1, 6.7] as const;
const AT_Z = [11.8, 7.5, 2, -4, -12.3] as const;
const RISE = [
  [6.9, 7.3, 7.1, 6.9],
  [8.3, 9.3, 8.7, 8.3],
  [9.6, 10.6, 11.1, 9.6],
  [10.2, 11.4, 10.7, 10.2],
  [8.6, 9.2, 9.5, 8.6],
] as const;

function hillside(g: Geo): void {
  const p = (r: number, c: number): number[] => [AT_X[c]!, RISE[r]![c]!, AT_Z[r]!];
  for (let r = 0; r + 1 < AT_Z.length; r++) {
    // Bare rock over the front, grass on the rest.
    for (let c = 0; c < 3; c++) g.quad(p(r, c), p(r, c + 1), p(r + 1, c + 1), p(r + 1, c), r === 0 ? (c === 1 ? CLIFF : SCREE) : (r + c) % 2 ? GRASS : MEADOW);
    const [a, b] = [AT_Z[r]!, AT_Z[r + 1]!];
    for (const [c, f] of [[0, -1], [3, 1]] as const) {
      const [x, u, v] = [AT_X[c], RISE[r]![c]!, RISE[r + 1]![c]!];
      if (f > 0) g.quad([x, 5.9, a], [x, 5.9, b], [x, v, b], [x, u, a], r % 2 ? CLIFF : SCREE);
      else g.quad([x, 5.9, b], [x, 5.9, a], [x, u, a], [x, v, b], r % 2 ? CLIFF : SCREE);
    }
  }
  for (let c = 0; c < 3; c++) {
    const last = AT_Z.length - 1;
    g.quad([AT_X[c + 1]!, 5.9, AT_Z[last]!], [AT_X[c]!, 5.9, AT_Z[last]!], p(last, c), p(last, c + 1), CLIFF);
  }
  // Boulders, two of them close to the edge, a bush and three young trees.
  g.ball(-4.2, 8.1, 8.6, 1.5, 1.3, 1.2, CLIFF).ball(3.9, 8.3, 7.6, 1.2, 1.1, 1.3, SCREE).ball(0.4, 10.6, 1.4, 1.7, 1.2, 1.4, CLIFF).ball(4.6, 10.2, -5.4, 1.4, 1.2, 1.5, SCREE);
  // Broken rock lies over both edges and the back, where the hill goes on.
  for (const [x, y, z, r] of [[6.3, 8.2, 8.4, 1.3], [6.5, 9, 3.6, 1.7], [6.2, 9.7, -1.6, 1.2], [6.4, 9.6, -6.2, 1.8], [6.1, 8.6, -11, 1.5]] as const) for (const f of [-1, 1]) g.ball(x * f, y, z + f * 0.7, r, r * 0.8, r * 1.2, f > 0 ? CLIFF : SCREE);
  g.ball(-2.6, 8.8, -11.6, 1.6, 1.2, 1.3, CLIFF).ball(2.2, 9.1, -11.4, 1.3, 1.1, 1.4, SCREE);
  g.ball(-1, 9.4, 6.4, 0.8, 0.7, 0.8, BUSH).ball(5, 9.9, 0.6, 0.9, 0.8, 0.8, BUSH);
  for (const [x, y, z, s] of [[-4, 9.7, 1.6, 0.62], [1.9, 10.5, -2.4, 0.72], [-3.3, 10.3, -7, 0.68]] as const) {
    g.cyl(x, y, z, 0.18 * s, 0.14 * s, 1.3 * s, 5, 0x7a553b, 0, 0, false).cyl(x, y + 1.1 * s, z, 1.35 * s, 0.5 * s, 2 * s, 7, 0x376f52).cyl(x, y + 2.7 * s, z, 1.1 * s, 0.35 * s, 1.9 * s, 7, 0x3e7a5a).cyl(x, y + 4.3 * s, z, 0.8 * s, 0, 2.6 * s, 7, 0x468462);
  }
}

export const HIGHWAY: Record<Key, (g: Geo) => void> = {
  // White, with a dark band near the top and something in it that shines back.
  roadpost: (g) => {
    g.box(0, 0, 0, 0.14, 1.0, 0.09, WHITE).box(0, 0.7, 0, 0.16, 0.2, 0.11, DARK).box(0, 0.74, 0.055, 0.07, 0.12, 0.02, RED);
  },
  // A board on two posts: two places and how to get there.
  routesign: (g) => {
    for (const x of [-0.6, 0.6]) g.cyl(x, 0, -0.04, 0.05, 0.05, 2.5, 6, STEEL, 0, 0, false);
    g.box(0, 1.6, 0.04, 1.9, 1.1, 0.06, WHITE).box(0, 1.66, 0.06, 1.78, 0.98, 0.06, WHITE, T);
    // Lines of writing that nobody reads in time, and the arrows beside them.
    for (const [y, w, s] of [[2.28, 0.9, 1], [1.88, 0.7, -1]] as const) {
      g.box(s * 0.18, y, 0.095, w, 0.13, 0.02, WHITE);
      g.box(s * -0.62, y, 0.095, 0.34, 0.07, 0.02, WHITE).box(s * -0.72, y - 0.05, 0.095, 0.09, 0.17, 0.02, WHITE);
    }
  },
  // One leg, and a beam across its top like the letter T.
  roadpier: (g) => {
    g.box(0, 0, 0, 3.4, 4.5, 1.3, CONCRETE).box(0, 3.7, 0, 6.2, 0.8, 1.4, SHADED).box(0, 4.45, 0, 9.6, 0.85, 1.5, CONCRETE);
  },
  // The deck of one carriageway, with a wall at both edges and the lines that go on from the dam. +x is the outer edge.
  roadspan: (g) => {
    g.box(0, 0, 0, 11.4, 0.9, 20, CONCRETE).box(0, 0.86, 0, 10.9, 0.06, 20, ROAD);
    for (const x of [-5.6, 5.6]) g.box(x, 0.3, 0, 0.32, 1.45, 20, SHADED);
    for (const x of [-5.2, 2.2]) g.box(x, 0.9, 0, 0.2, 0.04, 20, WHITE);
    for (const z of [-6, 6]) g.box(-1.55, 0.9, z, 0.16, 0.04, 4, WHITE);
  },
  // A steel rail on posts. It looks at the road.
  crashrail: (g) => {
    for (const z of [-3, -1, 1, 3]) g.box(0.06, 0, z, 0.12, 0.7, 0.14, STEEL);
    g.box(-0.04, 0.42, 0, 0.12, 0.34, 8, WHITE).box(-0.1, 0.54, 0, 0.06, 0.1, 8, STEEL);
  },
  // The mouth of a tunnel, for one carriageway. Earth lies on it further back, and the dark begins a few metres behind the front.
  gallery: (g) => {
    for (const x of [-6.3, 6.3]) g.box(x, 0, 0, 0.7, 5.9, 25, CONCRETE);
    g.box(0, 5.9, 0, 13.3, 0.7, 25, SHADED);
    hillside(g);
    // The front stands a little proud of it.
    for (const x of [-6.25, 6.25]) g.box(x, 0, 12.4, 0.9, 5.9, 1.2, STONE);
    g.box(0, 5.7, 12.4, 13.4, 1.7, 1.2, STONE).box(0, 7.4, 12.4, 13.4, 0.3, 1.2, WHITE).box(0, 5.8, 13.02, 11.4, 0.24, 0.04, YELLOW);
    // A row of lamps on each side, up to where it gets dark.
    for (const x of [-4.4, 4.4]) g.box(x, 5.72, 9.4, 0.3, 0.14, 4.6, WHITE, 0, GLOW.lamp);
    g.box(0, 0, 6.4, 12, 5.9, 0.1, NIGHT);
  },
  // Concrete, wide at its foot.
  jersey: (g) => {
    g.box(0, 0, 0, 0.6, 0.28, 8, SHADED).box(0, 0.26, 0, 0.3, 0.64, 8, CONCRETE);
  },
};
