/** What stands along the roads between the towns. All of it looks at +z, at those who arrive. */
import type { ArchKey } from '../../sim/archetypes';
import { ASPHALT } from '../../sim/plan/ground';
import { GLOW, type Geo } from '../geometry';
import { TAU } from '../../core/math';
import { CREAM, DARK, GLASS, LIGHT, RED, STEEL, STONE, T, WHITE, WOOD } from './parts';

type Key = Extract<ArchKey, 'roadpost' | 'routesign' | 'roadpier' | 'roadspan' | 'abutment' | 'crashrail' | 'jersey' | 'gallery' | 'signbridge' | 'tollgate' | 'servicehouse' | 'grillhall' | 'grillwing' | 'roadmast'>;

const CONCRETE = 0xbcb6aa;
const SHADED = 0xa39c8f;
/** As the roads on the ground, so that nobody sees where the slab begins. */
const ROAD = ASPHALT;
const GRASS = 0x5a723d;
const MEADOW = 0x5e7740;
const CLIFF = 0xaaa294;
const SCREE = 0x978f82;
const BUSH = 0x5f8a4c;
const PITCHED = 0x9c968a;
const MEDIAN = 0xcfc9bb;
const LINES = 0xf3efe2;
const GAP = 0x3a3d46;
const YELLOW = 0xf0b63c;
const NIGHT = 0x120d1c;
const GREEN = 0x2f7d4f;
const PLASTER = 0xf3eee2;
const FELT = 0x8c8a86;
const COFFEE = 0x5b3a29;
const STEAM = 0xf7f4ee;

/** The earth on the roof of a tunnel, from its front to where it goes down into the hill, and from one wing to the other. */
const AT_X = [-24, -19, -13.4, -6.2, 0.6, 7, 13.4, 19, 24] as const;
const AT_Z = [9.4, 3, -3, -8, -14] as const;
const RISE = [
  [3, 5.3, 7.3, 7.3, 7.3, 7.3, 7.3, 5.3, 3],
  [4, 6.2, 7.5, 7.7, 7.6, 7.8, 7.5, 6.1, 4],
  [5.2, 7, 7.9, 7.9, 8.1, 7.8, 7.8, 7.1, 5.3],
  [6.7, 7.8, 8.4, 8.6, 8.5, 8.6, 8.4, 7.8, 6.8],
  [7.6, 8.4, 8.8, 9, 8.9, 9, 8.8, 8.4, 7.7],
] as const;

function hillside(g: Geo): void {
  const p = (r: number, c: number): number[] => [AT_X[c]!, RISE[r]![c]!, AT_Z[r]!];
  const foot = (r: number, c: number): number[] => [AT_X[c]!, 0, AT_Z[r]!];
  const [rows, cols] = [AT_Z.length - 1, AT_X.length - 1];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) g.quad(p(r, c), p(r, c + 1), p(r + 1, c + 1), p(r + 1, c), (r + c) % 3 ? GRASS : MEADOW);
    // Below the ground, unless the land falls away there.
    g.quad(foot(r + 1, 0), foot(r, 0), p(r, 0), p(r + 1, 0), CLIFF).quad(foot(r, cols), foot(r + 1, cols), p(r + 1, cols), p(r, cols), CLIFF);
  }
  for (let c = 0; c < cols; c++) g.quad(foot(rows, c + 1), foot(rows, c), p(rows, c), p(rows, c + 1), CLIFF);
  g.ball(-16.5, 6.9, 5.6, 1.5, 1.1, 1.3, CLIFF).ball(9.4, 7.7, 5.2, 1.3, 0.9, 1.1, SCREE).ball(16, 7.1, 2.4, 1.2, 1, 1.5, CLIFF).ball(-4.2, 8, 3.2, 1, 0.7, 0.9, SCREE);
  g.ball(-9.6, 7.8, 6, 0.8, 0.7, 0.8, BUSH).ball(3.4, 7.7, 6.2, 0.9, 0.7, 0.8, BUSH).ball(18.2, 6.5, 6.4, 0.9, 0.8, 0.8, BUSH);
  for (const [x, y, z, s] of [[-11.4, 7.7, 0.6, 0.66], [1.8, 7.8, 1, 0.6], [11.6, 7.8, -0.6, 0.72]] as const) {
    g.cyl(x, y, z, 0.18 * s, 0.14 * s, 1.3 * s, 5, 0x7a553b, 0, 0, false).cyl(x, y + 1.1 * s, z, 1.35 * s, 0.5 * s, 2 * s, 7, 0x376f52).cyl(x, y + 2.7 * s, z, 1.1 * s, 0.35 * s, 1.9 * s, 7, 0x3e7a5a).cyl(x, y + 4.3 * s, z, 0.8 * s, 0, 2.6 * s, 7, 0x468462);
  }
}

/** The wings of the front of a tunnel. They hold the bank beside the road and get lower with it. */
function wings(g: Geo): void {
  for (const f of [-1, 1]) {
    const at = (x: number, y: number, z: number): number[] => [x * f, y, z];
    // Seen from the other side, all corners go round the other way.
    const face = (a: number[], b: number[], c: number[], d: number[], hex: number): void => void (f > 0 ? g.quad(a, b, c, d, hex) : g.quad(b, a, d, c, hex));
    face(at(13.4, -3, 9.9), at(24, -3, 9.9), at(24, 3.2, 9.9), at(13.4, 7.4, 9.9), STONE);
    face(at(13.4, 7.4, 9.9), at(24, 3.2, 9.9), at(24, 3.2, 9.2), at(13.4, 7.4, 9.2), WHITE);
  }
}

/** A low wall at the edge of a bridge, with the rail of the road running on along it. The road lies on the side of the middle. */
function parapet(g: Geo, x: number, y: number, z: number, h: number, d: number, glow = 0): void {
  const f = x > 0 ? -1 : 1;
  const top = y + h;
  g.box(x, y, z, 0.32, h, d, SHADED, 0, glow).box(x + f * 0.2, top - 0.46, z, 0.08, 0.34, d, WHITE, 0, glow).box(x + f * 0.27, top - 0.34, z, 0.06, 0.1, d, STEEL, 0, glow);
}

export const HIGHWAY: Record<Key, (g: Geo) => void> = {
  // White, with a dark band near the top and something in it that shines back.
  roadpost: (g) => {
    g.box(0, 0, 0, 0.14, 1.0, 0.09, WHITE).box(0, 0.7, 0, 0.18, 0.2, 0.13, DARK).box(0, 0.74, 0.075, 0.07, 0.12, 0.03, RED);
  },
  // A board on two posts: two places and how to get there.
  routesign: (g) => {
    for (const x of [-0.6, 0.6]) g.cyl(x, 0, -0.04, 0.05, 0.05, 2.5, 6, STEEL, 0, 0, false);
    g.box(0, 1.6, 0.04, 1.9, 1.1, 0.06, WHITE).box(0, 1.66, 0.06, 1.78, 0.98, 0.06, WHITE, T);
    // Lines of writing that nobody reads in time, and the arrows beside them.
    for (const [y, w, s] of [[2.28, 0.9, 1], [1.88, 0.7, -1]] as const) {
      g.box(s * 0.18, y, 0.1, w, 0.13, 0.03, WHITE);
      g.box(s * -0.62, y, 0.1, 0.34, 0.07, 0.03, WHITE).box(s * -0.72, y - 0.05, 0.1, 0.09, 0.17, 0.03, WHITE);
    }
  },
  // One leg, and a beam across its top like the letter T.
  roadpier: (g) => {
    g.box(0, 0, 0, 3.4, 4.5, 1.3, CONCRETE).box(0, 3.7, 0, 6.2, 0.8, 1.4, SHADED).box(0, 4.45, 0, 9.6, 0.85, 1.5, CONCRETE);
  },
  // The deck of one carriageway, as wide as the road on the dam and with the same lines. +x is the outer edge, and the
  // other one lies in the middle of the motorway, with its half of the barrier there.
  roadspan: (g) => {
    g.box(-0.29, 0, 0, 12.58, 0.9, 20, CONCRETE);
    // The joints. They reach below the next deck, so that no gap opens in a bend.
    g.box(-0.29, 0.9, 0, 12.5, 0.03, 20.9, GAP);
    g.box(0, 0.93, 0, 11.4, 0.03, 19.8, ROAD).box(-6.14, 0.93, 0, 0.88, 0.03, 19.8, MEDIAN);
    for (const x of [-5.35, 2.15]) g.box(x, 0.96, 0, 0.2, 0.02, 19.8, LINES);
    for (const z of [-5, 5]) g.box(-1.55, 0.96, z, 0.16, 0.02, 4, LINES);
    parapet(g, 5.86, 0.9, 0, 0.94, 20);
    g.box(-6.44, 0.96, 0, 0.28, 0.28, 20, SHADED).box(-6.51, 1.24, 0, 0.14, 0.62, 20, CONCRETE);
  },
  // The end of a dam: a wall with a seat for the decks, a slab behind it that carries the road, and paved slopes on both
  // sides. +z is where the bridge is.
  abutment: (g) => {
    g.box(0, 0, 4.5, 25.3, 4.05, 3.4, CONCRETE).box(0, 0, -1.7, 26, 5, 9, SHADED);
    for (const f of [-1, 1]) {
      g.box(f * 12.825, 0, 4.5, 0.35, 5, 3.4, CONCRETE);
      // They end behind the wall, where the slope of the dam begins to fall.
      const [x, o, a, b] = [f * 13, f * 17.5, 3, -6.2];
      const face = (p: number[], q: number[], r: number[], s: number[], hex: number): void => void (f > 0 ? g.quad(p, q, r, s, hex) : g.quad(s, r, q, p, hex));
      // A little below the grass at the top, or it shows here and there.
      face([x, 4.6, a], [o, 2.45, a], [o, 2.45, b], [x, 4.6, b], PITCHED);
      face([x, 0, a], [o, 0, a], [o, 2.45, a], [x, 4.6, a], CONCRETE);
      face([x, 0, b], [o, 0, b], [o, 0, a], [x, 0, a], SHADED);
      face([o, 0, a], [o, 0, b], [o, 2.45, b], [o, 2.45, a], SHADED);
      face([o, 0, b], [x, 0, b], [x, 4.6, b], [o, 2.45, b], SHADED);
      // The road, its lines, and the rail that goes over into the parapet.
      g.box(f * 6.6, 5, -2.1, 11.4, 0.06, 9.6, ROAD, 0, GLOW.road);
      for (const [o, z, w, d] of [[1.25, -2.1, 0.2, 9.4], [8.75, -2.1, 0.2, 9.4], [5.05, -2.2, 0.16, 4]] as const) g.box(f * o, 5.06, z, w, 0.02, d, LINES, 0, GLOW.road);
      parapet(g, f * 12.46, 5, -1.7, 0.94, 9, GLOW.road);
    }
    g.box(0, 5, -2.1, 1.8, 0.06, 9.6, MEDIAN, 0, GLOW.road).box(0, 5, 2.75, 24.6, 0.04, 0.1, GAP);
    g.box(0, 5.06, -1.7, 0.6, 0.28, 9, SHADED, 0, GLOW.road).box(0, 5.34, -1.7, 0.3, 0.62, 9, CONCRETE, 0, GLOW.road);
  },
  // A steel rail on posts. It looks at the road.
  crashrail: (g) => {
    for (const z of [-3, -1, 1, 3]) g.box(0.06, 0, z, 0.12, 0.7, 0.14, STEEL);
    g.box(-0.04, 0.42, 0, 0.12, 0.34, 8, WHITE).box(-0.1, 0.54, 0, 0.06, 0.1, 8, STEEL);
  },
  // The mouth of a tunnel, for both carriageways. The land goes on over its roof, and the dark begins a few metres behind the front.
  gallery: (g) => {
    for (const x of [-13, 0, 13]) g.box(x, 0, 6, x ? 0.7 : 1.3, 5.9, 7, CONCRETE);
    g.box(0, 5.9, 6, 26.6, 0.7, 7, SHADED);
    hillside(g);
    wings(g);
    // The front stands a little proud of it.
    for (const x of [-12.95, 0, 12.95]) g.box(x, 0, 9.4, x ? 0.9 : 1.5, 5.9, 1.2, STONE);
    g.box(0, 5.7, 9.4, 26.8, 1.7, 1.2, STONE).box(0, 7.4, 9.4, 26.8, 0.3, 1.2, WHITE);
    for (const f of [-1, 1]) {
      g.box(f * 6.6, 5.8, 10.02, 11.4, 0.24, 0.04, YELLOW);
      // A row of lamps on each side, up to where it gets dark.
      for (const x of [2.2, 11]) g.box(f * x, 5.72, 6.6, 0.3, 0.14, 4.6, WHITE, 0, GLOW.lamp);
      g.box(f * 6.6, 0, 3.6, 12.2, 5.9, 0.1, NIGHT);
    }
  },
  // Two legs, a beam across the carriageway, and a board for each of two directions. White lines instead of names.
  signbridge: (g) => {
    for (const x of [-6.5, 6.5]) g.box(x, 0, 0, 0.34, 7.6, 0.4, STEEL);
    for (const y of [5.75, 7.35]) g.box(0, y, -0.05, 13.3, 0.22, 0.26, STEEL);
    for (const x of [-3.1, 3.1]) {
      g.box(x, 5.65, 0.16, 5.2, 2.5, 0.1, WHITE).box(x, 5.73, 0.2, 5.02, 2.34, 0.1, WHITE, T);
      g.box(x - 0.6, 7.3, 0.27, 2.9, 0.26, 0.02, WHITE).box(x - 0.9, 6.75, 0.27, 2.3, 0.26, 0.02, WHITE);
      g.box(x + 1.9, 6.95, 0.27, 0.6, 0.6, 0.02, YELLOW);
      // The arrow: down to the lane, or out to the right.
      if (x < 0) g.box(x, 6.05, 0.27, 0.16, 0.5, 0.02, WHITE).box(x, 5.95, 0.27, 0.46, 0.14, 0.02, WHITE);
      else g.box(x, 6.15, 0.27, 0.8, 0.14, 0.02, WHITE).box(x + 0.42, 6.02, 0.27, 0.14, 0.4, 0.02, WHITE);
    }
  },
  // A toll gate for one lane: a roof on two walls, a booth on the left, and a bar that is up.
  tollgate: (g) => {
    g.box(-3.6, 0, 0, 1.5, 0.24, 6.8, CONCRETE).box(3.6, 0, 0, 1.5, 0.24, 6.8, CONCRETE);
    g.box(-3.65, 0.24, 0.2, 1.2, 2.3, 2.2, WHITE, 0, GLOW.shop).box(-3.65, 2.54, 0.2, 1.4, 0.14, 2.4, STEEL);
    for (const x of [-3.7, 3.7]) for (const z of [-2.6, 2.6]) g.box(x, 0.24, z, 0.3, 4.4, 0.3, STEEL);
    g.box(3.6, 0.24, 0.6, 0.6, 1.5, 0.7, YELLOW);
    g.box(0, 4.6, 0, 9.2, 0.7, 6.8, WHITE).box(0, 4.72, 0, 9.3, 0.3, 6.9, GREEN);
    for (const f of [-1, 1]) g.box(0, 5.3, f * 2.9, 3.4, 1.0, 0.2, GREEN).box(0, 5.55, f * 3.02, 2.4, 0.4, 0.03, WHITE);
    g.box(2.7, 0.24, -1.8, 0.3, 1.0, 0.3, STEEL).box(2.7, 1.2, -1.8, 0.12, 3.0, 0.08, RED);
  },
  // The small house of a service area: glass all round below a flat roof that reaches far out, a counter at the end where
  // the terrace is, and the door of the shop. Both ends are alike, so it fits both ways round.
  servicehouse: (g) => {
    g.box(0, 0, 0, 15.8, 0.18, 9.2, STONE).box(0, 0.18, -0.9, 13.6, 3, 6.6, PLASTER);
    g.box(0, 0.5, 2.44, 13, 2.4, 0.08, GLASS, 0, GLOW.shop);
    for (const f of [-1, 1]) {
      g.box(f * 6.83, 0.5, 0.45, 0.08, 2.3, 3.2, GLASS, 0, GLOW.shop);
      // The counter: a shelf, and cloth above it.
      g.box(f * 7.05, 0.18, -2.4, 0.5, 1, 2.6, WOOD).box(f * 7.1, 1.18, -2.4, 0.7, 0.08, 2.8, WHITE).box(f * 6.84, 1.3, -2.4, 0.08, 1.2, 2.4, LIGHT, 0, GLOW.shop);
      g.box(f * 7.3, 2.62, -2.4, 0.9, 0.12, 2.9, WHITE, T).box(f * 7.72, 2.36, -2.4, 0.06, 0.28, 2.9, WHITE, T);
      for (const z of [4.1, -4.1]) g.limb(f * 7.2, 0.18, z, f * 6.6, 3.36, z, 0.1, STEEL, 0.1);
      g.box(f * 4.9, 0.18, 2.52, 1.7, 2.5, 0.12, DARK).box(f * 4.9, 0.3, 2.6, 1.4, 2.2, 0.04, GLASS, 0, GLOW.shop).box(f * 4.9, 2.78, 2.9, 2.1, 0.12, 0.8, WHITE, T);
    }
    for (const x of [-4, -2, 0, 2, 4]) g.box(x, 0.5, 2.5, 0.12, 2.4, 0.06, WHITE);
    // The roof, thin at its edge, with a band in the colour of the house.
    g.box(0, 3.36, 0, 15.8, 0.22, 9.2, WHITE).box(0, 3.58, 0, 16, 0.4, 9.4, WHITE, T).box(0, 3.98, 0, 15.2, 0.16, 8.6, FELT);
    // A cup above it, with steam.
    g.cyl(0, 4.14, 2.6, 0.5, 0.78, 0.86, 10, WHITE).cyl(0, 4.92, 2.6, 0.68, 0.68, 0.05, 10, COFFEE).box(0.92, 4.4, 2.6, 0.34, 0.12, 0.14, WHITE).box(1.05, 4.44, 2.6, 0.12, 0.4, 0.14, WHITE).box(0.92, 4.76, 2.6, 0.34, 0.12, 0.14, WHITE);
    g.cyl(0, 4.12, 2.6, 0.95, 0.95, 0.06, 10, WHITE, T).ball(0.12, 5.2, 2.6, 0.14, 0.16, 0.12, STEAM).ball(-0.1, 5.44, 2.6, 0.1, 0.12, 0.1, STEAM);
    g.box(-4.6, 4.14, -2, 2.2, 0.8, 1.6, STEEL).box(4.4, 4.14, -2.2, 1.4, 0.6, 1.4, STEEL);
  },
  // The middle of the large one: twice as high as the rest, all glass, below two wings of roof that rise from the middle.
  grillhall: (g) => {
    g.box(0, 0, 0, 12, 0.18, 9.4, STONE).box(0, 0.18, -1, 11.8, 6.4, 6.6, PLASTER);
    g.box(0, 0.4, 2.36, 11.4, 6, 0.08, GLASS, 0, GLOW.shop);
    for (const x of [-5.6, -3.4, -1.4, 1.4, 3.4, 5.6]) g.box(x, 0.18, 2.44, 0.14, 6.4, 0.1, WHITE);
    g.box(0, 3.1, 2.46, 11.4, 0.34, 0.12, WHITE, T);
    // The door, with a thin canopy.
    g.box(0, 0.18, 2.5, 2.5, 2.7, 0.14, DARK).box(-0.6, 0.3, 2.6, 1, 2.4, 0.04, GLASS, 0, GLOW.shop).box(0.6, 0.3, 2.6, 1, 2.4, 0.04, GLASS, 0, GLOW.shop).box(0, 2.9, 3.4, 4.4, 0.14, 2.2, WHITE, T);
    for (const f of [-1, 1]) {
      g.cyl(f * 2, 0.18, 4.3, 0.07, 0.07, 2.74, 6, STEEL, 0, 0, false);
      // Roof: low in the middle, high at its outer edges, and the same from below.
      const [y0, y1] = [6.7, 9.1];
      const slab = (z0: number, z1: number, u: number, hex: number, tint: number): void => {
        if (f > 0) g.quad([0, y0 + u, z1], [6, y1 + u, z1], [6, y1 + u, z0], [0, y0 + u, z0], hex, tint);
        else g.quad([-6, y1 + u, z1], [0, y0 + u, z1], [0, y0 + u, z0], [-6, y1 + u, z0], hex, tint);
      };
      slab(-4.6, 4.7, 0.36, WHITE, T);
      if (f > 0) g.quad([0, y0, -4.6], [6, y1, -4.6], [6, y1, 4.7], [0, y0, 4.7], WHITE);
      else g.quad([-6, y1, -4.6], [0, y0, -4.6], [0, y0, 4.7], [-6, y1, 4.7], WHITE);
      // Its edges: in front, behind, and at the end.
      const edge = f > 0 ? [[0, y0], [6, y1]] as const : [[-6, y1], [0, y0]] as const;
      const [[xa, ya], [xb, yb]] = edge;
      g.quad([xa, ya, 4.7], [xb, yb, 4.7], [xb, yb + 0.36, 4.7], [xa, ya + 0.36, 4.7], CREAM).quad([xb, yb, -4.6], [xa, ya, -4.6], [xa, ya + 0.36, -4.6], [xb, yb + 0.36, -4.6], CREAM);
      if (f > 0) g.quad([6, y1, 4.7], [6, y1, -4.6], [6, y1 + 0.36, -4.6], [6, y1 + 0.36, 4.7], CREAM);
      else g.quad([-6, y1, -4.6], [-6, y1, 4.7], [-6, y1 + 0.36, 4.7], [-6, y1 + 0.36, -4.6], CREAM);
      // Glass between the wall and the roof, and struts in front like an open hand.
      g.box(f * 4.4, 6.58, -1, 2.9, 1.1, 6.4, GLASS, 0, GLOW.shop);
      g.limb(f * 3.4, 0.18, 4.2, f * 5.6, 8.9, 4.3, 0.11, WHITE, 0.09).limb(f * 3.4, 0.18, 4.2, f * 1.6, 7.3, 4.3, 0.11, WHITE, 0.09);
    }
    // Lamps like balls below the canopy, seen through the glass.
    for (const x of [-4.4, -2.4, 2.4, 4.4]) g.ball(x, 4.9, 2.7, 0.24, 0.24, 0.2, LIGHT, 0, GLOW.lamp);
  },
  // One side of it: a long window, a flat roof that reaches out, and a counter at the end. Both ends are alike.
  grillwing: (g) => {
    g.box(0, 0, 0, 12, 0.18, 9.4, STONE).box(0, 0.18, -1, 11.6, 4.1, 6.6, PLASTER);
    g.box(0, 0.7, 2.36, 11.2, 3.1, 0.08, GLASS, 0, GLOW.shop).box(0, 0.18, 2.4, 11.6, 0.55, 0.14, WHITE, T);
    for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) g.box(x, 0.18, 2.44, 0.12, 4.1, 0.1, WHITE);
    for (const f of [-1, 1]) {
      g.box(f * 5.84, 0.5, 0.2, 0.06, 3.2, 3.4, GLASS, 0, GLOW.shop);
      g.box(f * 5.86, 1.18, -2.4, 0.2, 0.1, 2.8, WHITE).box(f * 5.85, 1.3, -2.4, 0.08, 1.2, 2.4, LIGHT, 0, GLOW.shop).box(f * 5.88, 2.62, -2.4, 0.22, 0.4, 2.9, WHITE, T);
      g.limb(f * 4.6, 0.18, 4.2, f * 5.5, 4.4, 4.3, 0.09, WHITE, 0.08).limb(f * 4.6, 0.18, 4.2, f * 3.7, 4.4, 4.3, 0.09, WHITE, 0.08);
      // The door of the shop.
      g.box(f * 2.9, 0.18, 2.5, 1.5, 2.5, 0.1, DARK).box(f * 2.9, 0.3, 2.56, 1.2, 2.2, 0.04, GLASS, 0, GLOW.shop);
    }
    g.box(0, 4.4, 0, 11.98, 0.24, 9.3, WHITE).box(0, 4.64, 0, 12, 0.36, 9.4, WHITE, T).box(0, 5, -0.2, 11.4, 0.12, 8.4, FELT);
    // What a kitchen needs on its roof.
    g.box(-2.8, 5.12, -2, 2.6, 1, 1.8, STEEL).box(-2.8, 6.12, -2, 1.8, 0.12, 1.2, DARK).cyl(2.4, 5.12, -2.4, 0.36, 0.36, 1.7, 8, STEEL).cyl(2.4, 6.82, -2.4, 0.56, 0.4, 0.3, 8, DARK).box(4.2, 5.12, -1.4, 1.4, 0.5, 1.4, STEEL);
  },
  // Seen from far away: three legs that lean together, and discs on them, the largest one on top.
  roadmast: (g) => {
    for (const k of [0, 1, 2]) {
      const a = (k * TAU) / 3 + 0.52;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      g.cyl(s * 1.9, 0, c * 1.9, 0.36, 0.36, 0.3, 8, CONCRETE).limb(s * 1.9, 0.2, c * 1.9, s * 0.2, 16.4, c * 0.2, 0.17, WHITE, 0.12);
    }
    for (const y of [5, 10]) g.cyl(0, y, 0, 1.36 - y * 0.085, 1.36 - y * 0.085, 0.14, 9, STEEL);
    g.cyl(0, 15.6, 0, 0.16, 0.16, 6, 8, STEEL);
    for (const [y, r, hex, tint] of [[16.2, 1.2, WHITE, T], [17.7, 1.7, CREAM, 0], [19.2, 2.25, WHITE, T]] as const) {
      g.cyl(0, y, 0, r * 0.82, r, 0.34, 14, hex, tint).cyl(0, y + 0.34, 0, r, r, 0.42, 14, LIGHT, 0, GLOW.always, false).cyl(0, y + 0.76, 0, r, r * 0.82, 0.3, 14, hex, tint);
    }
    g.ball(0, 21.72, 0, 0.26, 0.26, 0.26, RED, 0, GLOW.always);
  },
  // Concrete, wide at its foot.
  jersey: (g) => {
    g.box(0, 0, 0, 0.6, 0.28, 8, SHADED).box(0, 0.28, 0, 0.3, 0.62, 8, CONCRETE);
  },
};
