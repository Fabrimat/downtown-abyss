/** The port and the marina. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, MOVES, PANES, PLANK, RED, SLATE, STEEL, STONE, T, TEAL, TYRE, WHITE, WINDOWS, WOOD, YELLOW, plate, type P } from './parts';

type Key = Extract<ArchKey, 'gantry' | 'stacker' | 'mole' | 'lighthouse' | 'beacon' | 'ferryhall' | 'linkspan' | 'harbourmaster' | 'bollard' | 'pontoon' | 'breakwater' | 'yacht' | 'boatlift' | 'boulders' | 'tetrapods' | 'quayrestaurant' | 'parapetwall'>;

export const PORT: Record<Key, (g: Geo) => void> = {
  // The water is at +z. The legs stand on the pier, the arm reaches over the ships.
  gantry: (g) => {
    for (const x of [-4.5, 4.5]) {
      for (const z of [-8.4, 1.4]) g.box(x, 0, z, 2, 1, 1.3, DARK).box(x, 1, z, 1, 14.4, 1, WHITE, T).box(x * 0.66, 15.1, z, 1.1, 0.3, 0.7, LIGHT, 0, LAMP);
      g.box(x, 8, -3.5, 0.7, 0.9, 8.8, WHITE, T).box(x, 1.4, -3.5, 0.6, 0.6, 8.8, WHITE, T);
    }
    for (const z of [-8.4, 1.4]) g.box(0, 15.4, z, 10, 0.9, 1.1, WHITE, T).box(0, 8.1, z, 8, 0.7, 0.7, WHITE, T);
    // The arm: two girders, tied together at both ends.
    for (const x of [-1.4, 1.4]) {
      g.box(x, 16.3, 0, 0.7, 1, 21.2, WHITE, T).box(x, 17.3, 1.4, 0.6, 4.9, 0.7, WHITE, T);
      g.limb(x, 22, 1.4, x, 17.2, 9.8, 0.17, DARK, 0.17).limb(x, 22, 1.4, x, 17.2, -4.4, 0.17, DARK, 0.17);
    }
    for (const z of [-10.6, 10.6]) g.box(0, 16.4, z, 3.6, 0.8, 0.7, CREAM);
    g.box(0, 22.1, 1.4, 3.7, 0.6, 1, WHITE, T).box(0, 22.7, 1.4, 0.4, 0.35, 0.4, 0xff6b57, 0, ALWAYS).box(0, 17.2, 10.6, 0.4, 0.35, 0.4, 0xff6b57, 0, ALWAYS);
    // The engine house.
    g.box(0, 17.3, -7.2, 4.2, 2.3, 4.8, CREAM).box(0, 19.6, -7.2, 4.6, 0.35, 5.2, WHITE, T).box(0, 18.2, -4.78, 2.6, 0.8, 0.08, LIGHT, 0, LAMP).box(1, 19.95, -8, 1, 0.5, 1, STEEL);
    // The trolley, its driver, and what hangs from it.
    g.moving = () => MOVES.trolley;
    g.box(0, 14.7, 5.7, 3.4, 0.62, 4, DARK).box(1.1, 13.1, 4.3, 1.3, 1.6, 1.3, GLASS).box(1.1, 12.95, 4.3, 1.4, 0.2, 1.4, CREAM);
    for (const x of [-1.4, 1.4]) g.box(x, 15.32, 5.7, 0.3, 1, 3.4, DARK);
    // The ropes grow longer when it goes down.
    g.moving = (y) => (y > 13 ? MOVES.trolley : MOVES.load);
    for (const x of [-1.6, 1.6]) for (const z of [5.7, 7.1]) g.box(x, 12.1, z, 0.12, 2.6, 0.12, DARK);
    g.box(0, 11.7, 6.4, 5.2, 0.4, 1.8, YELLOW).box(0, 9.2, 6.4, 6, 2.5, 2.4, 0x4aa38a);
    for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) g.box(x, 9.35, 6.4, 0.35, 2.2, 2.52, 0x3f8f79);
  },
  stacker: (g) => {
    for (const s of [-1, 1]) g.roll(s * 1.18, 0.8, 1.5, 0.8, 0.75, 9, TYRE, 0, true).roll(s * 1.18, 0.8, 1.5, 0.36, 0.83, 6, YELLOW, 0, true).roll(s * 1.1, 0.6, -2.3, 0.6, 0.5, 8, TYRE, 0, true);
    g.box(0, 0.7, -0.6, 1.9, 1, 5.4, WHITE, T).box(0, 0.75, -3.2, 2.6, 1.4, 1.1, DARK);
    g.box(-0.6, 1.7, -0.5, 1.2, 1.3, 1.5, GLASS, 0, 0, 0.92).box(-0.6, 3, -0.5, 1.35, 0.14, 1.65, WHITE, T).box(-0.6, 3.14, -0.5, 0.3, 0.22, 0.3, 0xffb347, 0, ALWAYS);
    // The arm goes past the cabin, with the frame that grips a container.
    g.box(0.65, 1.7, -2.6, 0.8, 1.1, 0.9, WHITE, T).limb(0.65, 2.75, -2.9, 0.65, 3.95, 3.1, 0.4, CREAM, 0.34).box(0.65, 2.5, 3.05, 0.5, 1.8, 0.6, DARK).box(0, 2.1, 3.2, 3.2, 0.45, 1, YELLOW);
    for (const x of [-1.4, 1.4]) g.box(x, 1.75, 3.2, 0.3, 0.4, 1.1, DARK);
  },
  // Runs along z, so that one follows the other.
  mole: (g) => {
    g.box(0, 0, 0, 7, 2.6, 12.4, 0xb4b4b4, T, 0, 0.52, 1).box(0, 2.6, 0, 2.7, 0.35, 12.4, STONE);
    // Large rocks on both sides, no two alike.
    const rocks = [[3.2, 0.7, -4.9, 1.25], [2.4, 1.6, -2.9, 1.05], [3.3, 0.6, -1.4, 1.2], [2.5, 1.7, 0.7, 1.1], [3.4, 0.7, 2.3, 1.05], [2.6, 1.4, 4.1, 1.2], [3.3, 0.6, 5.2, 0.95]] as const;
    rocks.forEach(([x, y, z, r], k) => {
      g.ball(x, y, z, r, r * 0.85, r * 1.1, k % 3 ? WHITE : 0xe2e2e2, T).ball(-x, y + 0.1, -z, r * 1.05, r * 0.9, r, k % 3 === 1 ? 0xcfcfcf : WHITE, T);
    });
    g.box(0.9, 2.95, 0, 0.4, 0.45, 0.4, DARK);
  },
  lighthouse: (g) => {
    g.cyl(0, 0, 0, 2.8, 2.6, 1, 10, STONE);
    // Red and white, narrower towards the top.
    for (let k = 0; k < 5; k++) g.cyl(0, 1 + k * 2.5, 0, 2.15 - k * 0.16, 1.99 - k * 0.16, 2.5, 10, k % 2 ? CREAM : WHITE, k % 2 ? 0 : T, 0, false);
    g.box(0, 1, 1.95, 1.1, 2, 0.5, CREAM).box(0, 1, 2.05, 0.8, 1.75, 0.4, DARK).box(0, 5.4, 1.7, 0.7, 1, 0.3, LIGHT, 0, LAMP).box(0, 10.4, 1.36, 0.6, 0.9, 0.3, LIGHT, 0, LAMP);
    // The gallery and the light.
    g.cyl(0, 13.3, 0, 1.3, 2.1, 0.5, 10, DARK).cyl(0, 13.8, 0, 2.05, 2.05, 0.75, 10, CREAM, 0, 0, false).cyl(0, 13.8, 0, 1.15, 1.15, 2.1, 8, 0xffe07a, 0, ALWAYS);
    for (let k = 0; k < 4; k++) g.box(Math.cos(k * 1.571 + 0.785) * 1.1, 13.8, Math.sin(k * 1.571 + 0.785) * 1.1, 0.2, 2.1, 0.2, DARK);
    g.cyl(0, 15.9, 0, 1.65, 0.2, 1.7, 10, WHITE, T).ball(0, 17.75, 0, 0.35, 0.35, 0.35, CREAM).box(0, 18, 0, 0.12, 1, 0.12, DARK);
  },
  beacon: (g) => {
    g.cyl(0, 0, 0, 0.8, 0.7, 0.6, 8, STONE).cyl(0, 0.6, 0, 0.5, 0.42, 1.4, 8, WHITE, T, 0, false).cyl(0, 2, 0, 0.42, 0.37, 0.9, 8, CREAM, 0, 0, false).cyl(0, 2.9, 0, 0.37, 0.32, 1, 8, WHITE, T, 0, false);
    g.cyl(0, 3.9, 0, 0.4, 0.65, 0.2, 8, DARK).cyl(0, 4.1, 0, 0.36, 0.36, 0.7, 6, WHITE, T, ALWAYS).cyl(0, 4.8, 0, 0.55, 0.05, 0.6, 8, DARK);
  },
  ferryhall: (g) => {
    g.box(0, 0, 0, 22, 0.25, 11, STONE).box(-1.4, 0.25, -0.6, 18.2, 4.35, 8.8, WHITE, T).box(-1.4, 0.25, 3.8, 17.4, 4.1, 0.3, 0xbfdfe4, 0, PANES).box(-1.4, 0.6, -5.05, 16.4, 2.7, 0.16, 0xbfdfe4, 0, PANES);
    // Three waves for a roof, with glass below their crests.
    const [front, back, n] = [4.6, -5.4, 6];
    for (const bay of [-7.6, -1.4, 4.8]) {
      const at = (k: number, z: number, down = 0): P => [bay - 3.1 + (6.2 * k) / n, 4.6 + 2 * Math.sin((k / n) * Math.PI) - down, z];
      for (let k = 0; k < n; k++) {
        plate(g, at(k, front), at(k + 1, front), at(k + 1, back), at(k, back), TEAL);
        // A little under the roof, or its upper edge would show through as a broken line.
        for (const z of [front - 0.12, back + 0.12]) plate(g, at(k, z, 0.38), at(k + 1, z, 0.38), at(k + 1, z, 0.04), at(k, z, 0.04), CREAM);
        g.tri3([bay, 4.6, 3.75], at(k + 1, 3.75), at(k, 3.75), 0xbfe3e0, LAMP).tri3([bay, 4.6, -4.95], at(k, -4.95), at(k + 1, -4.95), 0xbfe3e0, LAMP);
      }
    }
    // The entrance, and a tower with a clock.
    g.box(-1.4, 3, 4.75, 9, 0.25, 1.4, DARK).box(-1.4, 0.25, 4, 2.6, 2.4, 0.24, LIGHT, 0, LAMP).box(-1.4, 3.25, 5.2, 5, 0.7, 0.16, LIGHT, 0, LAMP);
    for (const x of [-5.6, 2.8]) g.box(x, 0.25, 5.2, 0.24, 2.75, 0.24, DARK);
    g.box(9.3, 0.25, 1.2, 2.6, 7.6, 2.6, WHITE, T).box(9.3, 7.85, 1.2, 3.1, 0.35, 3.1, TEAL).box(9.3, 0.25, 2.52, 1.2, 2.2, 0.12, DARK).box(9.3, 8.2, 1.2, 0.3, 0.3, 0.3, 0xff6b57, 0, ALWAYS);
    g.roll(9.3, 6.1, 2.5, 0.95, 0.16, 12, DARK).roll(9.3, 6.1, 2.56, 0.8, 0.14, 12, 0xfdf6e3).box(9.12, 6.12, 2.66, 0.5, 0.12, 0.06, DARK).box(9.3, 6.1, 2.66, 0.12, 0.62, 0.06, DARK);
  },
  // Cars drive up from -z. At the other end lies the ferry.
  linkspan: (g) => {
    const y = (z: number): number => 0.55 + z * 0.1;
    const deck = (x0: number, x1: number, z0: number, z1: number, up: number, hex: number): void => {
      const [a, b, c, d] = [[x0, y(z1) + up, z1], [x1, y(z1) + up, z1], [x1, y(z0) + up, z0], [x0, y(z0) + up, z0]] as const;
      g.tri3(a, b, c, hex, 0).tri3(a, c, d, hex, 0);
    };
    deck(-2.7, 2.7, -4.4, 4.4, 0, 0x6b7380);
    // From below.
    deck(2.7, -2.7, -4.4, 4.4, -0.03, DARK);
    for (const z of [-4.4, 4.4]) plate(g, [-2.7, 0, z], [2.7, 0, z], [2.7, y(z), z], [-2.7, y(z), z], DARK);
    for (const z of [-3.4, -1.4, 0.6, 2.6]) deck(-0.12, 0.12, z, z + 1.1, 0.04, CREAM);
    deck(-2.7, 2.7, 3.95, 4.4, 0.04, YELLOW);
    g.box(0, 0, 4.15, 5.3, 0.9, 0.46, DARK);
    for (const s of [-1, 1]) {
      plate(g, [s * 2.7, 0, -4.4], [s * 2.7, 0, 4.4], [s * 2.7, y(4.4), 4.4], [s * 2.7, y(-4.4), -4.4], DARK);
      g.limb(s * 2.65, y(-4.4) + 0.35, -4.4, s * 2.65, y(4.4) + 0.5, 4.4, 0.22, YELLOW, 0.22);
      g.box(s * 2.65, 0, -4.4, 0.5, 0.75, 0.3, YELLOW).box(s * 2.65, 0.95, 4.4, 0.5, 0.85, 0.3, YELLOW);
      // The towers that lift it.
      g.box(s * 3.05, 0, 2.6, 0.82, 4, 1, 0x2f7fa8).box(s * 3.05, 0, 2.6, 0.9, 0.5, 1.1, STONE).box(s * 3.05, 1.7, 2.6, 0.88, 0.6, 1.06, CREAM);
    }
    g.box(0, 3.75, 2.6, 7, 0.75, 0.8, 0x2f7fa8).box(0, 3.55, 2.14, 2.6, 0.8, 0.12, DARK).box(-0.6, 3.75, 2.06, 0.45, 0.45, 0.08, 0x59d08a, 0, ALWAYS).box(0.6, 3.75, 2.06, 0.45, 0.45, 0.08, 0xff6b57, 0, ALWAYS);
  },
  harbourmaster: (g) => {
    g.box(0, 0, 0, 9, 0.3, 8, STONE).box(0, 0.3, 0, 8.4, 5.4, 7.2, WHITE, T, WINDOWS).box(0, 5.7, 0, 8.9, 0.4, 7.7, TEAL);
    for (const x of [-4, 4]) for (const z of [-3.4, 3.4]) g.box(x, 0.3, z, 0.7, 5.4, 0.7, CREAM);
    g.box(0, 0.3, 3.62, 1.6, 2.5, 0.12, CREAM).box(0, 0.3, 3.7, 1.15, 2.2, 0.12, 0x2f6f8f).box(0, 2.85, 3.8, 2.6, 0.18, 0.9, TEAL);
    // The room from which they see everything, and the ball that warns of a storm.
    g.box(2.1, 6.1, 0, 3.2, 2.9, 3.2, WHITE, T, WINDOWS).box(2.1, 9, 0, 4.8, 0.3, 4.8, CREAM).box(2.1, 9.3, 0, 3.8, 1.4, 3.8, 0x7fb6c9, 0, LAMP, 1.12).box(2.1, 10.7, 0, 4.8, 0.35, 4.8, TEAL);
    for (const x of [0.15, 4.05]) for (const z of [-1.95, 1.95]) g.box(x, 9.3, z, 0.26, 1.4, 0.26, CREAM);
    g.box(3, 11.05, -1, 0.16, 1.95, 0.16, DARK).ball(3, 12.2, -1, 0.5, 0.5, 0.5, DARK).cyl(1.2, 11.05, 0.8, 0.5, 0.35, 0.4, 7, CREAM);
    // A flag on the lower roof.
    g.cyl(-3, 6.1, 2, 0.1, 0.07, 4, 5, CREAM);
    plate(g, [-3, 8.8, 2], [-1.2, 8.7, 2.3], [-1.2, 9.8, 2.3], [-3, 9.9, 2], RED);
    g.box(-2, 6.1, -1.6, 1.8, 0.8, 1.6, STEEL);
  },
  bollard: (g) => void g.cyl(0, 0, 0, 0.3, 0.3, 0.14, 8, WHITE, T).cyl(0, 0.08,0, 0.19, 0.16, 0.38, 6, WHITE, T, 0, false).cyl(0, 0.46, 0, 0.16, 0.29, 0.14, 8, WHITE, T, 0, false).cyl(0, 0.6, 0, 0.29, 0.14, 0.1, 8, WHITE, T).cyl(0, 0.14, 0, 0.24, 0.24, 0.12, 6, 0xd8c08a),
  // The sea is at +z. From the edge of the land, a metre in front of the middle, down to the water and into it.
  boulders: (g) => {
    const stones = [[-3, 0.05, 2, 1.25], [-0.6, 0.1, 1.8, 1.05], [2.1, 0, 2.1, 1.35], [-2, -0.55, 3.7, 1.15], [0.6, -0.5, 3.5, 1.4], [3.3, -0.6, 3.6, 1.1], [-3.4, -0.35, 4.8, 0.9], [-0.9, -0.75, 5.2, 1], [1.9, -0.2, 4.6, 0.95]] as const;
    stones.forEach(([x, y, z, r], k) => void g.ball(x, y, z, r * 1.15, r * 0.8, r, [0xd8d2c4, 0xc4bfb3, 0xe6e0d2][k % 3]!, T, 0, k < 6 && 'shut'));
  },
  // Four legs of concrete each, thrown one against the other.
  tetrapods: (g) => {
    const lie = [[-2.7, 0.5, 2.6, 0.2], [0.2, 0.6, 2.4, 1.4], [3, 0.5, 2.7, 2.5], [-1.4, 0.35, 4.3, 0.9], [1.7, 0.1, 4.2, 1.9], [-3.4, -0.1, 4.6, 2.9]] as const;
    lie.forEach(([x, y, z, turn], k) => {
      const hex = k % 2 ? 0xb9bab6 : 0xa9aba8;
      for (let n = 0; n < 3; n++) {
        const a = turn + n * 2.094;
        g.limb(x, y + 0.2, z, x + Math.cos(a) * 1.35, y - 0.45, z + Math.sin(a) * 1.35, 0.55, hex, 0.3, T, 'tip');
      }
      g.limb(x, y + 0.2, z, x, y + 1.7, z, 0.55, hex, 0.3, T, 'tip');
    });
  },
  // Only its posts go down to the bottom, see PLINTH.
  pontoon: (g) => {
    for (const z of [-4.4, 0, 4.4]) g.box(0, 0.05, z, 1.9, 0.35, 2.6, SLATE);
    for (let k = 0; k < 6; k++) g.box(0, 0.4, -5 + k * 2, 2, 0.14, 1.92, k % 2 ? PLANK : 0xb98f62);
    for (const [x, z] of [[-0.95, -5.4], [0.95, 0], [-0.95, 5.4]] as const) g.cyl(x, 0, z, 0.15, 0.15, 0.8, 6, STEEL).cyl(x, 0.8, z, 0.19, 0.06, 0.12, 6, CREAM);
    for (const z of [-3, 3]) g.box(0.8, 0.54, z, 0.26, 0.26, 0.26, CREAM).box(0.8, 0.8, z, 0.2, 0.12, 0.2, LIGHT, 0, ALWAYS);
  },
  // Floating concrete, pale and plain: a long breakwater, and scaled down the arms of a jetty.
  breakwater: (g) => void g.box(0, 0, 0, 3.8, 0.45, 19.6, SLATE).box(0, 0.45, 0, 4, 0.2, 20, 0xd6d2c8),
  // One storey under a dark roof, and a white awning towards the water, at +z.
  quayrestaurant: (g) => {
    g.box(0, 0, -1, 12.6, 2.9, 4.6, 0xe4ded0, T).box(0, 0.5, 1.32, 11.4, 1.8, 0.06, GLASS).box(0, 2.9, -0.9, 13, 1.5, 5.2, 0x7d5a55, 0, 0, 0.97, 0.18);
    g.box(0, 2.45, 2.3, 12.4, 0.14, 2, WHITE, T);
    for (const x of [-6, -2, 2, 6]) g.box(x, 0, 3.2, 0.1, 2.45, 0.1, CREAM);
    for (const x of [-4, 0, 4]) g.box(x, 0.72, 2.5, 1.1, 0.08, 1.1, CREAM);
  },
  // Of stone, with its coping. No gap to the next one.
  parapetwall: (g) => void g.box(0, 0, 0, 6, 0.75, 0.35, 0xc9c1b0).box(0, 0.75, 0, 6, 0.18, 0.5, 0xe2dccd),
  yacht: (g) => {
    g.hull(-0.45, 3.2, 1.5, -5.3, 0.9, 5.5, WHITE, T, PLANK).box(0, 1.05, 0.7, 1.9, 0.6, 4.4, CREAM, 0, 0, 0.82, 0.9).box(0, 1.25, 0.7, 1.95, 0.2, 3.4, GLASS, 0, 0, 0.94);
    // The cockpit with two benches and a wheel.
    g.box(0, 1.05, -3.3, 1.5, 0.04, 2.6, 0x8a6244).box(-0.95, 1.05, -3.3, 0.45, 0.35, 2.6, CREAM).box(0.95, 1.05, -3.3, 0.45, 0.35, 2.6, CREAM).roll(0, 1.65, -3.7, 0.42, 0.08, 8, STEEL).box(0, 1.05, -3.6, 0.16, 0.6, 0.16, STEEL);
    // The sail is folded on the boom, the other one rolled up around its stay.
    g.cyl(0, 1.05, 1.3, 0.13, 0.08, 12.4, 6, CREAM).box(0, 7.6, 1.3, 1.9, 0.12, 0.16, CREAM).box(0, 2.35, -1.2, 0.16, 0.16, 4.9, STEEL).roll(0, 2.72, -1.2, 0.3, 4.5, 6, 0x2f5f8a).limb(0, 1.1, 5.2, 0, 12.6, 1.45, 0.12, 0x2f5f8a, 0.06);
    for (const s of [-1, 1]) for (const z of [-2.2, 0.8]) g.box(s * 1.62, 0.35, z, 0.22, 0.6, 0.3, z > 0 ? 0x2f5f8a : CREAM);
  },
  // Open at +z, where the boats come in.
  boatlift: (g) => {
    for (const s of [-1, 1]) {
      for (const z of [-2.9, 2.9]) g.box(s * 2.85, 1, z, 0.55, 5.5, 0.6, WHITE, T).roll(s * 2.85, 0.55, z, 0.55, 0.45, 8, TYRE, 0, true);
      g.box(s * 2.85, 1.1, 0, 0.45, 0.5, 5.4, WHITE, T).box(s * 2.85, 6.4, 0, 0.7, 0.7, 7.2, WHITE, T);
      for (const z of [-1.7, 1.5]) g.limb(s * 2.7, 6.5, z, s * 0.95, 1.36, z, 0.11, YELLOW, 0.11).box(s * 2.85, 7.06, z, 0.76, 0.14, 0.8, YELLOW);
    }
    g.box(0, 6.45, -3.1, 5.1, 0.6, 0.6, WHITE, T).box(-2.8, 2.2, -2.2, 0.8, 1, 0.8, CREAM);
    // Today's patient.
    for (const z of [-1.7, 1.5]) g.box(0, 1.28, z, 1.9, 0.12, 0.3, YELLOW);
    g.hull(1.35, 2.4, 1.6, -2.9, 0.7, 3.2, CREAM, 0, WOOD).box(0, 0.95, -0.4, 0.2, 0.42, 2.4, RED).box(0, 2.95, -0.6, 1.4, 0.8, 1.8, CREAM, 0, 0, 0.88).box(0, 3.2, -0.6, 1.44, 0.35, 1.6, GLASS, 0, 0, 0.94).box(0, 3.75, -0.6, 1.5, 0.12, 2, RED);
  },
};
