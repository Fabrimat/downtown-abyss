/**
 * What stands at a tram stop in Messina: the shelter, an open steel frame like a beak that lies on its side,
 * and the slim white lamps. The shelter faces +z, towards the track. At one end two strong posts that lean a
 * little, with a ladder of slats between them. From their top a pergola falls, from half their height a thin
 * roof rises, and the two meet at the far end, where one rod comes down. It is slim from front to back, so it
 * also stands on a narrow platform.
 */
import type { Geo } from '../geometry';
import { LAMP, STEEL } from './parts';

type At = readonly [x: number, y: number];

const METAL = 0x49505e;
const DEEP = 0x333945;
const SEAT = 0x2b2f38;
const WHITE = 0xf4f6fa;

/** A flat shape as a body from z0 to z1, with all its faces. Its corners go against the clock, seen from +z. */
function slab(g: Geo, at: readonly At[], z0: number, z1: number, hex: number, glow = 0): void {
  for (let k = 1; k + 1 < at.length; k++) {
    const [a, b, c] = [at[0]!, at[k]!, at[k + 1]!];
    g.tri3([a[0], a[1], z1], [b[0], b[1], z1], [c[0], c[1], z1], hex, glow);
    g.tri3([a[0], a[1], z0], [c[0], c[1], z0], [b[0], b[1], z0], hex, glow);
  }
  at.forEach((a, k) => {
    const b = at[(k + 1) % at.length]!;
    g.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], hex, 0, glow);
  });
}

/** A straight bar between two points, level at both ends. */
function bar(g: Geo, [x0, y0]: At, [x1, y1]: At, wide: number, z0: number, z1: number, hex: number): void {
  slab(g, [[x0 - wide / 2, y0], [x0 + wide / 2, y0], [x1 + wide / 2, y1], [x1 - wide / 2, y1]], z0, z1, hex);
}

/** A plate or a rail along a sloping line, from (x0, y0) to (x1, y1) at its lower face. */
function run(g: Geo, [x0, y0]: At, [x1, y1]: At, thick: number, z0: number, z1: number, hex: number): void {
  slab(g, [[x0, y0], [x1, y1], [x1, y1 + thick], [x0, y0 + thick]], z0, z1, hex);
}

/** The two posts: where their feet are, how high they reach and how far they lean for each metre. */
const [OUTER, INNER, TALL, LEAN] = [-2.4, -1.86, 3.66, 0.11];
/** Where the pergola and the roof meet. */
const TIP: At = [2.62, 2.92];

export const MESSINA_SHELTER = {
  straittramshelter: (g: Geo): void => {
    for (const x of [OUTER, INNER]) bar(g, [x, 0], [x + LEAN * TALL, TALL], 0.17, -0.62, -0.44, METAL);
    // The ladder between them: a few rungs below the bench, many above it.
    for (const y of [0.09, 0.2, 0.31, 0.66, 0.94, 1.22, 1.5, 1.78, 2.06, 2.34, 2.62, 2.9, 3.18]) {
      bar(g, [(OUTER + INNER) / 2 + LEAN * y, y], [(OUTER + INNER) / 2 + LEAN * (y + 0.1), y + 0.1], INNER - OUTER - 0.15, -0.58, -0.49, DEEP);
    }

    // The upper jaw: two rails that fall to the far end, and slats across them.
    const from: At = [OUTER + LEAN * TALL - 0.08, TALL - 0.06];
    const over = (x: number): number => from[1] + ((x - from[0]) * (TIP[1] - from[1])) / (TIP[0] - from[0]);
    for (const z of [-0.66, 0.36]) run(g, from, TIP, 0.11, z, z + 0.09, METAL);
    for (let x = -1.85; x < 2.3; x += 0.34) run(g, [x, over(x) + 0.1], [x + 0.13, over(x + 0.13) + 0.1], 0.06, -0.7, 0.49, METAL);

    // The lower jaw: a thin roof from half the height of the posts up to the tip.
    run(g, [INNER + LEAN * 1.86, 1.86], [TIP[0], TIP[1] - 0.04], 0.1, -0.65, 0.35, 0x5a6373);

    // One thin rod from the tip down to the platform.
    bar(g, [1.9, 0], [TIP[0] - 0.04, TIP[1] + 0.02], 0.07, -0.54, -0.47, METAL);

    // The bench starts at the posts, dark slats over a plate, and ends on one curved leg.
    const start = INNER + LEAN * 0.45;
    g.box((start + 0.65) / 2, 0.39, -0.24, 0.65 - start, 0.035, 0.37, DEEP);
    for (const z of [-0.37, -0.24, -0.11]) g.box((start + 0.65) / 2, 0.42, z, 0.65 - start + 0.05, 0.05, 0.11, SEAT);
    const leg: readonly At[] = [[0.56, 0], [0.34, 0.12], [0.3, 0.26], [0.45, 0.4]];
    for (let k = 0; k + 1 < leg.length; k++) bar(g, leg[k]!, leg[k + 1]!, 0.08, -0.34, -0.14, METAL);
    // The light under the roof.
    run(g, [-0.4, 2.14], [1.3, 2.51], 0.04, -0.2, -0.06, 0xffe9b0);
    run(g, [-0.38, 2.13], [1.28, 2.49], 0.015, -0.18, -0.08, WHITE);
  },
  // Slim and round: the lower third steel, then white glass that is lit at night.
  straittramlamp: (g: Geo): void => {
    g.cyl(0, 0, 0, 0.13, 0.13, 0.05, 8, DEEP).cyl(0, 0.05, 0, 0.085, 0.085, 0.95, 8, STEEL);
    g.cyl(0, 1.0, 0, 0.1, 0.1, 1.9, 8, WHITE, 0, LAMP).cyl(0, 2.9, 0, 0.1, 0.04, 0.1, 8, WHITE, 0, LAMP);
  },
};
