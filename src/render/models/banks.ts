/**
 * What holds up a street that lies above its neighbour: a high wall of brick between pillars of dark stone, and a double
 * stair that stands in a hollow of it. Both have their back to the ground that they hold and their front towards +z.
 */
import { BANK } from '../../sim/plan/bank';
import type { Geo } from '../geometry';

const BRICK = 0xb56a50;
const WORN = 0xa85f48;
const PALE_BRICK = 0xc17a5c;
const LAVA = 0x55524f;
const DARK = 0x6a6560;
const PLASTER = 0xd9cdb6;
const COPING = 0xe6dfd2;
const MOSS = 0x7d9a4c;
const RUST = 0x5a4038;

export const BANKS = {
  // One panel, 4 m long, from the pavement to the top of its parapet. No gap to the next one: the pillar is at its left end.
  bankwall(g: Geo) {
    const { long, high, deep } = BANK;
    // The plastered foot, the brick, the band of dark blocks, the parapet and its coping.
    g.box(0, -0.2, 0, long, 0.75, deep + 0.08, PLASTER);
    g.box(0, 0.55, 0, long, 2.95, deep, BRICK);
    for (const [x, y, w, h, hex] of [[-0.7, 0.9, 1.1, 0.5, WORN], [0.9, 1.7, 0.9, 0.65, PALE_BRICK], [-0.2, 2.5, 1.3, 0.45, WORN], [1.2, 0.8, 0.6, 0.35, PALE_BRICK]] as const) g.box(x, y, deep / 2, w, h, 0.03, hex);
    g.box(0, 3.5, 0, long, 0.35, deep + 0.1, DARK);
    g.box(0, 3.85, 0, long, high - 3.97, deep - 0.08, PLASTER);
    g.box(0, high - 0.12, 0, long, 0.12, deep + 0.08, COPING);
    g.box(-long / 2 + 0.3, -0.2, 0.05, 0.6, 3.75, deep + 0.14, LAVA);
    g.box(-long / 2 + 0.3, 3.85, 0.02, 0.5, high - 3.97, deep + 0.02, LAVA);
    g.box(1.1, 2.9, deep / 2 + 0.02, 0.28, 0.2, 0.12, MOSS).box(-0.9, 0.55, deep / 2 + 0.05, 0.4, 0.22, 0.14, MOSS);
  },
  // The wall of an ordinary street: plaster or stone in the colour of its place, and pale on top. Hundreds of them can be in
  // view at once, each with its shadow, so it has no more than six faces.
  plainwall(g: Geo) {
    const { long, high, deep } = BANK;
    const at = (x: number, y: number, z: number): number[] => [(x * long) / 2, y ? high : -0.2, (z * deep) / 2];
    for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) g.quad(at(ax, 0, az), at(bx, 0, bz), at(bx, 1, bz), at(ax, 1, az), 0xffffff, 1);
    g.quad(at(-1, 0, -1), at(1, 0, -1), at(1, 0, 1), at(-1, 0, 1), 0xffffff, 1);
    g.quad(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1), COPING);
  },
  // Two flights, each from one end up to the landing in the middle, with half a landing on the way. Below them a brick wall
  // that is highest in the middle, and iron bars with rings along the edge.
  bankstair(g: Geo) {
    const { wide, rise, run } = BANK.stair;
    const front = run / 2;
    const top = wide / 2;
    const middle = 1.2;
    const flight = top - middle;
    /** Where a step is, from the foot (0) to the top (1), and how high. Half way it is level for a while. */
    const up = (f: number): number => (f < 0.42 ? f / 0.84 : f < 0.58 ? 0.5 : 0.5 + (f - 0.58) / 0.84);
    const steps = 18;
    for (const side of [-1, 1]) {
      for (let k = 0; k < steps; k++) {
        const x = side * (top - ((k + 0.5) * flight) / steps);
        const h = Math.max(0.2, rise * up((k + 1) / steps));
        g.box(x, -0.2, 0, flight / steps + 0.01, h + 0.08, run, BRICK);
        g.box(x, h - 0.12, 0, flight / steps + 0.01, 0.12, run + 0.08, k % 2 ? DARK : LAVA);
      }
      for (let k = 0; k <= 8; k++) {
        const f = k / 8;
        const [x, y] = [side * (top - f * flight), Math.max(0.2, rise * up(f))];
        g.box(x, y, front - 0.08, 0.07, 0.95, 0.07, RUST).box(x, y + 0.95, front - 0.08, 0.17, 0.17, 0.06, RUST);
        if (k === 0) continue;
        const b = (k - 1) / 8;
        const [px, py] = [side * (top - b * flight), Math.max(0.2, rise * up(b))];
        g.limb(px, py + 0.82, front - 0.08, x, y + 0.82, front - 0.08, 0.04, RUST, 0.04);
      }
      // A broad first step on the pavement.
      g.box(side * (top + 0.25), -0.2, 0.2, 0.5, 0.36, run + 0.3, LAVA);
    }
    g.box(0, -0.2, 0, middle * 2, rise + 0.08, run, BRICK);
    g.box(0, rise - 0.12, 0, middle * 2, 0.12, run + 0.08, DARK);
    // A dark panel in the middle of the brick, and the green that grows in the joints.
    g.box(0, rise * 0.45, front, 1.5, rise * 0.28, 0.06, LAVA).box(-3.4, rise * 0.2, front, 0.4, 0.2, 0.1, MOSS).box(2.6, rise * 0.34, front, 0.3, 0.18, 0.1, MOSS);
    for (const x of [-middle, -middle / 2, 0, middle / 2, middle]) g.box(x, rise, front - 0.08, 0.07, 0.95, 0.07, RUST).box(x, rise + 0.95, front - 0.08, 0.17, 0.17, 0.06, RUST);
    g.box(0, rise + 0.8, front - 0.08, middle * 2, 0.06, 0.06, RUST);
  },
};
